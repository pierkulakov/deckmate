import { describe, expect, it } from 'vitest';
import { openHeadlessBrowser } from '../tools/headless-browser.ts';
import { browserFixtureUrl } from './browser-fixture.ts';
import { requireBrowser } from './browser-environment.ts';
import { waitForLayout } from './browser-layout.ts';
import { lateRevealError, lateReveals, motionMetrics, replayPathError, sampleMotion, untilMotionReady, withoutClocks, type MotionSample } from './helpers/motion-sampling.ts';
import { handSlotDrag } from './helpers/cold-motion-actions.ts';

const browserPath = requireBrowser();
// 2026-12-08: actions are page code that also runs inside sampled frames, so the page owns one click helper and every
// action names its target as constant text; a missing or disabled target throws instead of sampling a page that did not move.
const installMotionClick = `window.motionClick = selector => {
  const element = document.querySelector(selector);
  if (!element || element.matches(':disabled')) throw Error('Motion action is not ready: ' + selector);
  element.click();
}`;
const cover = '.deck-transition-ghost [data-deck-cover="top"] || .deck-view [data-deck-cover="top"] .catalog-deck-cover || .deck-view [data-deck-cover="top"]';

async function coldPage(rate: number, query = '') {
  const page = await openHeadlessBrowser({ width: 1700, height: 1000, scale: 1 });
  await page.send('Network.enable');
  await page.send('Network.setCacheDisabled', { cacheDisabled: true });
  await page.send('Emulation.setCPUThrottlingRate', { rate });
  await page.send('Page.navigate', { url: browserFixtureUrl('cold-motion') + '?view=deck&catalogSource=sandbox' + query });
  await untilMotionReady(page, `document.querySelector('${query.includes('entrance') ? '#show' : '.first-screen[data-state="ready"] [data-deck-cover]'}')`);
  await page.evaluate(installMotionClick);
  return page;
}

function expectSameLanding(first: MotionSample, repeat: MotionSample) {
  const a = motionMetrics(first), b = motionMetrics(repeat);
  expect(a.frames).toBeGreaterThan(3);
  expect(b.frames).toBeGreaterThan(3);
  for (let axis = 0; axis < 4; axis++) expect(Math.abs(a.lastBox![axis] - b.lastBox![axis])).toBeLessThanOrEqual(2);
  expect(replayPathError(first, repeat)).toBeLessThanOrEqual(2);
}

function expectDeckPath(sample: MotionSample, rate: number) {
  const from = sample.frames[0].box!, to = sample.frames.at(-1)!.box!;
  const moving = sample.frames.filter(frame => frame.progress !== null && frame.progress > 0 && frame.progress < 1);
  // 2026-12-08: the travel lasts 200 to 300 ms. How many frames a processor slowed fourfold draws in that time belongs
  // to the machine: a small one without a graphics card draws between two and five. The unslowed run holds the floor
  // that tells this path from any other; a slowed run must still show the travel between its ends rather than a cut,
  // and every frame it does draw is checked on the path below.
  expect(moving.length).toBeGreaterThanOrEqual(rate === 1 ? 5 : 1);
  for (const frame of moving) for (let axis = 0; axis < 4; axis++) {
    const expected = from[axis] + (to[axis] - from[axis]) * frame.progress!;
    expect(Math.abs(frame.box![axis] - expected), `axis ${axis} at ${frame.time}ms`).toBeLessThanOrEqual(2);
  }
  const late = lateReveals(sample);
  expect(motionMetrics(withoutClocks(sample, late)).clockErrorMs).toBeLessThanOrEqual(.01);
  // 2026-12-08: a late fade takes its start from the frame in which the compositor first draws it, while its bounds
  // here are frame times read on the main thread. The two clocks have differed by a tenth of a millisecond; a fade
  // held back or cut short loses a frame, 16.7 ms or more.
  for (const id of late) expect(lateRevealError(sample, id)).toBeLessThanOrEqual(1);
  // 2026-11-26: the frozen, already painted row doesn't depend on any document-wide font or decode barrier.
  expect(sample.frames.some(frame => frame.clocks.some(clock => clock.playState === 'paused'))).toBe(false);
  for (const frame of moving) {
    const travel = frame.clocks.find(clock => clock.role === 'target')!;
    const clip = frame.clocks.find(clock => clock.role === 'clip')!;
    expect(clip).toBeDefined();
    expect(clip.duration).toBe(travel.duration);
    expect(clip.easing).toBe(travel.easing);
    expect(clip.progress).toBeCloseTo(travel.progress!, 5);
  }
}

describe.skipIf(!browserPath)('cold motion matches replay (browser)', () => {
  it.each([1, 4])('keeps deck travel, clipping and reveal on one prepared clock, CPU ×%s', async rate => {
    const page = await coldPage(rate);
    try {
      await waitForLayout(page.evaluate, '.deck-view');
      await page.evaluate(`document.documentElement.style.setProperty('--motion-feedback', '.15s')`);
      const opening: MotionSample[] = [], closing: MotionSample[] = [];
      for (let replay = 0; replay < 2; replay++) {
        const opened = await sampleMotion(page, cover, `motionClick('.catalog-cover-item [data-deck-cover="top"]')`, 800,
          { synchronized: { clip: '.deck-transition-layer', reveal: '.catalog-workbench' } });
        opening.push(opened);
        const reveals = opened.frames.flatMap(frame => frame.clocks.filter(clock => clock.role === 'reveal'));
        expect(reveals.length).toBeGreaterThan(0);
        const travel = opened.frames.flatMap(frame => frame.clocks).find(clock => clock.role === 'target')!;
        for (const reveal of reveals) {
          expect(reveal.duration).toBe(150);
          expect(reveal.delay).toBe(Math.round(travel.duration * .8));
          if (reveal.currentTime! <= reveal.delay) expect(reveal.progress).toBe(0);
        }
        closing.push(await sampleMotion(page, cover, `motionClick('.deck-open-toolbar button')`, 800, { synchronized: { clip: '.deck-transition-layer' } }));
      }
      for (const sample of [...opening, ...closing]) expectDeckPath(sample, rate);
      expectSameLanding(...opening as [MotionSample, MotionSample]);
      expectSameLanding(...closing as [MotionSample, MotionSample]);
      expect(page.consoleErrors).toEqual([]);
    } finally { await page.close(); }
  }, 30000);

  it.each([1, 4])('keeps preview layout, section columns and Hero return stable from first use, CPU ×%s', async rate => {
    const page = await coldPage(rate, '&deck=top&layout=cards');
    try {
      await untilMotionReady(page, `document.querySelector('[data-card-id="card:0"] .deck-card-open')`);
      await waitForLayout(page.evaluate, '.catalog-results');
      expect(await page.evaluate(`getComputedStyle(document.querySelector('.catalog-results-body')).display`)).toBe('contents');
      const previous = new Map<string, MotionSample>();
      async function record(name: string, selector: string, action: string, ready = 'true') {
        const sample = await sampleMotion(page, selector, action, 800, { ready });
        const last = previous.get(name);
        if (last) expectSameLanding(last, sample);
        previous.set(name, sample);
        return sample;
      }
      for (let replay = 0; replay < 2; replay++) {
        const preview = await record('preview', '.card-preview-panel[data-panel="content"]', `motionClick('[data-card-id="card:0"] .deck-card-open')`);
        const frames = preview.frames.filter(frame => frame.box);
        const landing = frames.at(-1)!.box!;
        for (const frame of frames) {
          expect(Math.abs(frame.box![0] - landing[0])).toBeLessThanOrEqual(.1);
          expect(frame.progress).toBeNull();
          expect(Math.abs(frame.box![1] - landing[1])).toBeLessThanOrEqual(2);
        }
        expect(await page.evaluate(`document.querySelector('section.card-preview-panel').hasAttribute('data-entrance')`)).toBe(false);
        await untilMotionReady(page, `document.querySelector('.card-title-edit:not(:disabled)')`);
        for (const [panel, action] of [
          ['properties', `motionClick('.card-preview-action-rail button[aria-controls$="-properties"]')`],
          ['attachments', `motionClick('.card-preview-action-rail button[aria-controls$="-attachments"]')`],
          ['dependencies', `motionClick('.card-preview-action-rail button[aria-controls$="-dependencies"]')`],
          ['questions', `motionClick('.card-preview-action-rail button[aria-controls$="-questions"]')`],
          ['history', `motionClick('.card-preview-action-rail button[aria-controls$="-history"]')`],
        ]) {
          const sample = await record(panel, '.card-properties-slot:not([hidden])', action);
          const boxes = sample.frames.flatMap(frame => frame.box ? [frame.box] : []);
          for (const box of boxes) expect(Math.max(...box.map((value, index) => Math.abs(value - boxes.at(-1)![index])))).toBeLessThanOrEqual(2);
          await page.evaluate(action);
        }
        // 2026-11-13: the shell jumps by the parent strip; the content panel owns the entrance and comparable progress.
        await page.evaluate(`void (window.readerShell = document.querySelector('aside.card-preview'))`);
        const child = await record('child', '.card-preview-panel[data-entrance]', `motionClick('[data-journey-card-id="card:1"]')`,
          `document.querySelector('.card-preview-task')`);
        expect(await page.evaluate(`document.querySelector('aside.card-preview') === window.readerShell`)).toBe(true);
        const returned = await record('return', '.card-preview-panel[data-entrance]', `motionClick('.card-preview-parent')`,
          `document.querySelector('.card-preview-hero')`);
        for (const [name, sample] of [['child', child], ['return', returned]] as const) {
          expect(sample.frames.flatMap(frame => frame.clocks).every(clock => clock.duration === 150)).toBe(true);
          expect(sample.frames.filter(frame => frame.progress !== null && frame.progress > 0 && frame.progress < 1).length,
            `${name}: ${JSON.stringify(sample.frames.filter(frame => frame.clocks.length))}`).toBeGreaterThanOrEqual(5);
        }
        await page.evaluate(`Object.defineProperty(navigator, 'clipboard', {configurable:true, value:{writeText: async () => {}}})`);
        const toast = await record('toast', '.card-id-feedback:not(:empty)', `motionClick('.card-id-chip')`);
        expect(toast.frames.filter(frame => frame.progress !== null && frame.progress > 0 && frame.progress < 1).length).toBeGreaterThanOrEqual(5);
        expect(motionMetrics(toast).clockErrorMs).toBeLessThanOrEqual(.01);
        // 2026-11-26: the very same Sub Card reached through its tile is a plain switch, even just after a Hero return.
        const switched = await record('tile', '.card-preview-panel[data-panel="content"]', `motionClick('[data-card-id="card:1"] .deck-card-open')`,
          `document.querySelector('.card-preview-task')`);
        expect(switched.frames.every(frame => frame.progress === null)).toBe(true);
        expect(await page.evaluate(`document.querySelector('section.card-preview-panel').hasAttribute('data-entrance')`)).toBe(false);
        await page.evaluate(`motionClick('.card-preview-tools button')`);
        await waitForLayout(page.evaluate, '.catalog-results');
      }
      expect(page.consoleErrors).toEqual([]);
    } finally { await page.close(); }
  }, 30000);

  it('holds the actual animated layer until a cold font is ready, then restores its layer hint', async () => {
    const page = await coldPage(4, '&entrance');
    try {
      await page.send('Network.emulateNetworkConditions', { offline: false, latency: 25, downloadThroughput: 50_000_000, uploadThroughput: 1_000_000 });
      const sample = await sampleMotion(page, '#entrance-target', `motionClick('#show')`, 1200);
      expect(sample.frames.some(frame => frame.box && !frame.fontsReady)).toBe(true);
      const moving = sample.frames.filter(frame => frame.progress !== null && frame.progress > 0 && frame.progress < 1);
      expect(moving.length).toBeGreaterThan(5);
      expect(moving.every(frame => frame.fontsReady)).toBe(true);
      const width = moving.at(-1)!.box![2];
      expect(moving.every(frame => Math.abs(frame.box![2] - width) <= 2)).toBe(true);
      expect(await page.evaluate(`document.querySelector('#entrance-target').style.willChange`)).toBe('');
      expect(await page.evaluate(`document.querySelector('#entrance-root').style.willChange`)).toBe('');
    } finally { await page.close(); }
  });

  it('releases the entrance on its overall deadline without decoding a clipped image or cancelling the slow font', async () => {
    const page = await coldPage(1, '&entrance&images');
    try {
      await page.send('Network.emulateNetworkConditions', { offline: false, latency: 450, downloadThroughput: 1_000_000, uploadThroughput: 1_000_000 });
      await page.evaluate(`window.decoded = []; const decode = HTMLImageElement.prototype.decode;
        HTMLImageElement.prototype.decode = function () { if (!this.dataset.probeImage) return decode.call(this);
          decoded.push(this.dataset.probeImage); return new Promise(() => {}); }`);
      const sample = await sampleMotion(page, '#entrance-target', `motionClick('#show')`, 1000);
      const moving = sample.frames.filter(frame => frame.progress !== null && frame.progress > 0 && frame.progress < 1);
      expect(moving.some(frame => !frame.fontsReady)).toBe(true);
      expect(moving[0].time).toBeLessThan(250);
      expect(await page.evaluate('decoded')).toEqual(['visible']);
      expect(await page.evaluate(`document.fonts.check('24px "Motion probe font"') && !document.querySelector('#entrance-target').style.willChange`)).toBe(true);
    } finally { await page.close(); }
  });

  it('keeps sampling a retained panel until its replacement commits and animates', async () => {
    const page = await coldPage(1, '&entrance');
    try {
      await page.evaluate(`motionClick('#show')`);
      await waitForLayout(page.evaluate, '#entrance-target');
      const sample = await sampleMotion(page, '#entrance-target', `
        window.previousEntrance = document.querySelector('#entrance-target');
        setTimeout(() => { motionClick('#hide'); requestAnimationFrame(() => { motionClick('#show'); }); }, 200);
      `, 50, { ready: `document.querySelector('#entrance-target') && document.querySelector('#entrance-target') !== window.previousEntrance` });
      expect(sample.frames.some(frame => frame.progress !== null && frame.progress > 0 && frame.progress < 1)).toBe(true);
      expect(motionMetrics(sample).clockErrorMs).toBeLessThanOrEqual(.01);
      expect(page.consoleErrors).toEqual([]);
    } finally { await page.close(); }
  });

  it.each([1, 4])('replays the Hand lift and expansion without a new path, CPU ×%s', async rate => {
    const page = await coldPage(rate);
    try {
      await page.evaluate(`motionClick('.global-tabs button:first-child')`);
      await untilMotionReady(page, `document.querySelector('.hand-slot.is-filled')`);
      await waitForLayout(page.evaluate, '.hand-panel');
      const lift: MotionSample[] = [], expansion: MotionSample[] = [];
      for (let replay = 0; replay < 2; replay++) {
        expansion.push(await sampleMotion(page, '.hand-done-list', `motionClick('.hand-slot-done')`));
        await page.evaluate(`motionClick('.hand-slot-done')`);
        lift.push(await sampleMotion(page, '.hand-slot.is-filled .deck-card', `
          const element = document.querySelector('.hand-slot.is-filled .deck-card-space'), box = element.getBoundingClientRect();
          element.dispatchEvent(new PointerEvent('pointermove', {bubbles:true, pointerType:'mouse', clientX:box.right - 10, clientY:box.top + 10}));`));
        await page.evaluate(`document.querySelector('.hand-slot.is-filled .deck-card-space').dispatchEvent(new PointerEvent('pointerout', {bubbles:true, pointerType:'mouse'}))`);
        await waitForLayout(page.evaluate, '.hand-panel');
      }
      expectSameLanding(...lift as [MotionSample, MotionSample]);
      expectSameLanding(...expansion as [MotionSample, MotionSample]);
      for (const sample of lift) expect(motionMetrics(sample).clockErrorMs).toBeLessThanOrEqual(.01);
      expect(page.consoleErrors).toEqual([]);
    } finally { await page.close(); }
  }, 20000);

  it('cancels preparation on unmount and honors reduced motion on the first opening', async () => {
    const page = await coldPage(1, '&entrance');
    try {
      await page.send('Network.emulateNetworkConditions', { offline: false, latency: 350, downloadThroughput: 1_000_000, uploadThroughput: 1_000_000 });
      await page.evaluate(`motionClick('#show')`);
      await untilMotionReady(page, `document.querySelector('#entrance-target')`);
      await page.evaluate(`window.removedEntrance = document.querySelector('#entrance-target'); motionClick('#hide')`);
      await untilMotionReady(page, `!document.querySelector('#entrance-target') && document.fonts.status === 'loaded'`);
      expect(await page.evaluate(`window.removedEntrance.style.willChange`)).toBe('');
      expect(await page.evaluate(`window.removedEntrance.getAnimations().some(a => a.playState === 'running')`)).toBe(false);
      await page.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
      const sample = await sampleMotion(page, '#entrance-target', `motionClick('#show')`);
      expect(sample.frames.some(frame => frame.progress !== null && frame.progress > 0 && frame.progress < 1)).toBe(false);
      expect(await page.evaluate(`document.querySelector('#entrance-target').style.willChange`)).toBe('');
      expect(page.consoleErrors).toEqual([]);
    } finally { await page.close(); }
  });

  it.each([1, 4])('keeps the first Hand drag/drop on its replay path, CPU ×%s', async rate => {
    const page = await coldPage(rate);
    try {
      await page.evaluate(`motionClick('.global-tabs button:first-child')`);
      await untilMotionReady(page, `document.querySelector('.hand-slot.is-filled')`);
      await waitForLayout(page.evaluate, '.hand-panel');
      const samples: MotionSample[] = [];
      for (let replay = 0; replay < 2; replay++) {
        const sample = await sampleMotion(page, '.card-drag-face || .hand-slot [data-card-id="card:2"]', handSlotDrag, 1200);
        samples.push(sample);
        expect(await page.evaluate('window.dragSeen')).toBe(true);
        const drop = sample.frames.filter(frame => frame.progress !== null && frame.progress > 0 && frame.progress < 1);
        expect(drop.length).toBeGreaterThanOrEqual(5);
        for (const frame of drop) {
          const expected = sample.frames[0].box![0] + 30 * (1 - frame.progress!);
          expect(Math.abs(frame.box![0] - expected)).toBeLessThanOrEqual(2);
        }
        expect(motionMetrics(sample).clockErrorMs).toBeLessThanOrEqual(.01);
        await waitForLayout(page.evaluate, '.hand-panel');
      }
      expectSameLanding(...samples as [MotionSample, MotionSample]);
      expect(page.consoleErrors).toEqual([]);
    } finally { await page.close(); }
  }, 20000);
});
