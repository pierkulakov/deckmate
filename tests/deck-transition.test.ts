import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { openHeadlessBrowser, type HeadlessPage } from '../tools/layout-capture.ts';
import { requireBrowser } from './browser-environment.ts';
import { browserFixtureUrl } from './browser-fixture.ts';
import { expectPageStateDuring, waitForLayout } from './browser-layout.ts';
import { untilMotionReady } from './helpers/motion-sampling.ts';

const browserPath = requireBrowser();
const faceOpacities = `scope => Object.fromEntries([...scope.querySelectorAll('[data-deck-cover]')].map(cover =>
  [cover.dataset.deckCover, Number(getComputedStyle(cover.querySelector('.catalog-cover-backdrop'), '::after').opacity)]))`;

interface Frame {
  time: number;
  x: number;
  y: number;
  width: number;
  height: number;
  titleY: number | null;
  scroll: number;
  stage: boolean;
  paused: boolean;
  overflow: boolean;
  progress: number | null;
  parts: Record<string, { x: number; y: number; bottom: number }>;
  port: { top: number; bottom: number };
  chrome: Record<string, number>;
  open: boolean;
  topCut: number | null;
  bottomCut: number;
  shelfBottom: number | null;
  liveReveal: number | null;
  galleryEntrance: boolean;
}

describe.skipIf(!browserPath)('deck transition continuity (browser)', () => {
  let page: HeadlessPage;
  beforeAll(async () => { page = await openHeadlessBrowser({ width: 1280, height: 800, scale: 1 }); });
  afterAll(async () => { await page?.close(); });

  async function load(deck?: string, pulseTest = false, extra: Record<string, string> = {}) {
    const url = new URL(browserFixtureUrl('deck-transition'));
    url.search = new URLSearchParams({ view: 'deck', catalogSource: 'sandbox', ...(deck ? { deck } : {}), ...(pulseTest ? { pulseTest: '1' } : {}), ...extra }).toString();
    await page.send('Page.navigate', { url: url.href });
    await page.evaluate(`new Promise((resolve, reject) => {
      const deadline = performance.now() + 10000;
      function check() {
        if (document.querySelector('.first-screen[data-state="ready"] [data-deck-cover]')) return resolve(true);
        if (performance.now() > deadline) return reject(new Error('Deck did not load'));
        requestAnimationFrame(check);
      }
      check();
    })`);
    await waitForLayout(page.evaluate, '.deck-view');
  }

  async function transition(direction: 'open' | 'close', deck: string, action: 'click' | 'pointer' | 'Enter' | 'Escape' | 'back' | 'forward' = 'click'): Promise<Frame[]> {
    await page.callFunction(`(direction, deck) => { window.deckTransitionFrames = new Promise((resolve, reject) => {
      const frames = [];
      const start = performance.now();
      let stable = 0;
      function sample() {
        const ghost = document.querySelector('.deck-transition-ghost');
        const scope = ghost || document.querySelector('.deck-view');
        const cover = scope.querySelector('[data-deck-cover="' + deck + '"]');
        const face = cover.closest('.catalog-cover-item') || cover.querySelector('.catalog-deck-cover') || cover;
        const rect = face.getBoundingClientRect();
        const title = scope.querySelector('.deck-gallery-header h1');
        const travel = ghost?.getAnimations().find(a => a.effect.getKeyframes().some(key => key.transform));
        const parts = {};
        for (const selector of ['.deck-gallery-header h1', '.deck-gallery-header button', '.deck-gallery-header input',
          '.deck-gallery-header select', '.catalog-source', '.catalog-source-part']) {
          scope.querySelectorAll(selector).forEach((el, index) => {
            const r = el.getBoundingClientRect(); parts[selector + index] = { x:r.x, y:r.y, bottom:r.bottom };
          });
        }
        scope.querySelectorAll('[data-deck-cover]').forEach(button => {
          const face = button.closest('.catalog-cover-item') || button.querySelector('.catalog-deck-cover') || button;
          const r = face.getBoundingClientRect();
          parts['cover:' + button.dataset.deckCover] = { x:r.x, y:r.y, bottom:r.bottom };
        });
        const chrome = {};
        for (const selector of ['.deck-neighbor-rail', '.deck-open-toolbar', '.catalog-workbench', '.deck-action-rail']) {
          const el = document.querySelector('.workspace-main > .deck-view')?.querySelector(selector);
          if (el) chrome[selector] = el.getBoundingClientRect().y;
        }
        const scrollport = document.querySelector('.workspace-main');
        const layer = document.querySelector('.deck-transition-layer');
         const animations = scope.getAnimations({subtree:true});
         const live = document.querySelector('.workspace-main > .is-deck-open');
         const reveal = live?.querySelector('.catalog-workbench')?.getAnimations()[0];
         let topCut = null, bottomCut = 0;
        if (layer) {
          const clip = getComputedStyle(layer).clipPath;
           const inset = clip.startsWith('inset(') ? parseFloat(clip.slice(6)) : 0;
           const edges = clip.slice(6, -1).split(' ').map(parseFloat);
           bottomCut = edges[2] ?? edges[0];
          const ghostStyle = getComputedStyle(ghost);
          const ghostInset = ghostStyle.clipPath.startsWith('inset(') ? parseFloat(ghostStyle.clipPath.slice(6)) : 0;
          const scale = new DOMMatrixReadOnly(ghostStyle.transform).a;
          const portTop = scrollport.getBoundingClientRect().top;
          topCut = Math.max(portTop, layer.getBoundingClientRect().top + inset, ghost.getBoundingClientRect().top + ghostInset * scale) - portTop;
        }
        frames.push({ time: performance.now() - start, x: rect.x, y: rect.y, width: rect.width, height: rect.height,
          titleY: title?.getBoundingClientRect().y ?? null, scroll: scrollport.scrollTop, stage: !!ghost,
           paused: animations.some(a => a.playState === 'paused'), galleryEntrance: animations.some(a => a.animationName === 'gallery-reveal'),
          overflow: scrollport.scrollWidth > scrollport.clientWidth,
          progress: travel?.effect.getComputedTiming().progress ?? null, parts, chrome,
           open: !!live, port: scrollport.getBoundingClientRect().toJSON(), topCut, bottomCut,
            shelfBottom: live?.querySelector('.deck-neighbor-rail').getBoundingClientRect().bottom ?? null,
           liveReveal: reveal?.effect.getComputedTiming().progress ?? null });
      }
      sample();
      function tick() {
        sample();
        const navigating = document.getAnimations().some(a => a.playState === 'running' && a.effect.getComputedTiming().iterations !== Infinity);
        const arrived = !!document.querySelector('.workspace-main > .is-deck-open') === (direction === 'open');
        stable = arrived && !document.querySelector('.deck-transition-layer') && !navigating ? stable + 1 : 0;
        if (stable >= 3) return resolve(frames);
        if (performance.now() - start > 5000) return reject(new Error('Transition did not finish'));
        requestAnimationFrame(tick);
      }
      requestAnimationFrame(tick);
    }); }`, direction, deck);
    if (action === 'click' || action === 'pointer') {
      await page.callFunction(`(direction, deck, pointer) => {
        const selector = direction === 'open' ? '.catalog-cover-item [data-deck-cover="' + deck + '"]' : '.deck-open-toolbar button';
        const button = document.querySelector(selector);
        if (pointer) button.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
        button.click();
      }`, direction, deck, action === 'pointer');
    } else if (action === 'back' || action === 'forward') {
      await page.callFunction(`action => history[action]()`, action);
    } else {
      for (const type of ['keyDown', 'keyUp']) await page.send('Input.dispatchKeyEvent', { type, key: action, code: action,
        windowsVirtualKeyCode: action === 'Enter' ? 13 : 27, text: type === 'keyDown' && action === 'Enter' ? '\r' : undefined });
    }
    return page.evaluate('window.deckTransitionFrames');
  }

  function expectContinuous(frames: Frame[], direction: 'open' | 'close') {
    const positions = new Set(frames.map(frame => `${frame.x.toFixed(1)},${frame.y.toFixed(1)},${frame.width.toFixed(1)}`));
    expect(positions.size).toBeGreaterThanOrEqual(4);
    expect(frames.some(frame => frame.overflow)).toBe(false);
    const first = frames[0];
    const last = frames.at(-1)!;
    const titles = frames.filter(frame => frame.titleY !== null);
    const titleSign = Math.sign((titles.at(-1)?.titleY ?? 0) - (titles[0]?.titleY ?? 0));
    expect(Math.abs(last.y - first.y)).toBeGreaterThan(30);
    expect(Math.abs(frames[1].x - first.x)).toBeLessThanOrEqual(1);
    expect(Math.abs(frames[1].y - first.y)).toBeLessThanOrEqual(1);
    expect(Math.abs(frames[1].width - first.width)).toBeLessThanOrEqual(1);
    // 2026-11-13: cold layers may prepare at frame zero, but preparation must never interrupt travel.
    for (const frame of frames.filter(frame => frame.paused)) expect(frame.progress).toBe(0);
    const home = direction === 'open' ? first : last;
    const shelf = direction === 'open' ? last : first;
    const shelfScale = shelf.width / home.width;
    // 2026-11-10: the larger shelf reverses the old shrink: opening grows the row by 9/8, closing shrinks it back.
    expect(shelfScale).toBeCloseTo(9 / 8, 3);
    const stages = frames.filter(frame => frame.stage);
    expect(frames.some(frame => frame.galleryEntrance)).toBe(false);
    // 2026-11-26: a correctly timed fade is still invisible behind an opaque, viewport-height stage.
    if (direction === 'open') for (const frame of stages) {
      if (frame.liveReveal !== null && frame.liveReveal > 0) {
        expect(Math.abs(frame.port.bottom - frame.bottomCut - frame.shelfBottom!)).toBeLessThanOrEqual(1);
      }
    }
    const homeHandoff = direction === 'open' ? stages[0] : stages.at(-1)!;
    expect(homeHandoff.topCut, 'the stage must include the home padding at handoff').not.toBeNull();
    expect(homeHandoff.topCut!).toBeLessThanOrEqual(1);
    // 2026-11-10: subtract only the intended shared travel/scale. A padding or header reflow can be monotonic too,
    // so direction checks alone miss it; every header part and cover in the moving row must stay within one pixel.
    const previousErrors = new Map<string, { x: number; y: number }>();
    for (const frame of frames) {
      if (frame.progress === null) continue;
      const progress = direction === 'open' ? frame.progress : 1 - frame.progress;
      const scale = 1 + (shelfScale - 1) * progress;
      const x = home.x + (shelf.x - home.x) * progress;
      const y = home.y + (shelf.y - home.y) * progress;
      for (const [name, part] of Object.entries(home.parts)) {
        const actual = frame.parts[name];
        // 2026-11-26: only the intersecting part of the gallery is frozen; the opening slice ends at its row.
        const bottom = direction === 'open' ? home.y + home.height : home.port.bottom;
        if (direction === 'open' && name.startsWith('cover:') && (part.y >= bottom || part.bottom <= home.port.top)) expect(actual, name).toBeUndefined();
        if (!actual && (part.y >= bottom - .1 || part.bottom <= home.port.top + .1)) continue;
        expect(actual, name).toBeDefined();
        const error = { x: actual.x - (x + (part.x - home.x) * scale), y: actual.y - (y + (part.y - home.y) * scale) };
        const previous = previousErrors.get(name) ?? { x: 0, y: 0 };
        for (const axis of ['x', 'y'] as const) {
          expect(Math.abs(error[axis]), `${name} ${axis} at ${frame.time} ms`).toBeLessThanOrEqual(1);
          expect(Math.abs(error[axis] - previous[axis]), `${name} ${axis} step at ${frame.time} ms`).toBeLessThanOrEqual(1);
        }
        previousErrors.set(name, error);
      }
    }
    // 2026-11-10: sample the snapshot/live handoffs too, not just the middle of the WAAPI animation.
    // Normal fast ease-out travel may be large; a reversal or a sideways first-frame snap may not.
    for (let index = 1; index < frames.length; index++) {
      const previous = frames[index - 1];
      const frame = frames[index];
      const sign = direction === 'open' ? -1 : 1;
      expect((frame.y - previous.y) * sign, `vertical reversal at ${frame.time} ms`).toBeGreaterThanOrEqual(-1);
      if (frame.topCut !== null && previous.topCut !== null) {
        expect((frame.topCut - previous.topCut) * -sign, `clipping reversal at ${frame.time} ms`).toBeGreaterThanOrEqual(-1);
      }
      if (frame.titleY !== null && previous.titleY !== null) {
        expect((frame.titleY - previous.titleY) * titleSign, `title reversal at ${frame.time} ms`).toBeGreaterThanOrEqual(-1);
      }
      if (!frame.stage && !previous.stage && frame.open === previous.open) {
        for (const [name, part] of Object.entries(frame.parts)) {
          if (previous.parts[name]) expect(Math.abs(part.y - previous.parts[name].y), `${name} settled step`).toBeLessThanOrEqual(1);
        }
      }
      for (const [name, y] of Object.entries(frame.chrome)) {
        if (name in previous.chrome) expect(Math.abs(y - previous.chrome[name]), `${name} drift at ${frame.time} ms`).toBeLessThanOrEqual(1);
      }
    }
  }

  it.each([1440, 375])('prepares a delayed nonzero pulse before the first return from a direct deck link at %s px', async width => {
    await page.send('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: false });
    await load('top', true);
    expect(await page.evaluate('window.pulseRequests.count')).toBe(1);
    expect(await page.evaluate(`document.querySelector('.project-pulse').getBoundingClientRect().height`)).toBe(0);
    await page.evaluate(`window.pulseRequests.release(); new Promise(resolve => { function check() { if (document.querySelector('.project-pulse-grid')) resolve(true); else requestAnimationFrame(check); } check(); })`);
    expectContinuous(await transition('close', 'top'), 'close');
    expect(await page.evaluate(`document.querySelector('[data-pulse=started] .project-pulse-value').textContent`)).toContain('3');
    expect(await page.evaluate('window.pulseRequests.count')).toBe(1);
  });

  it('returns immediately while the initial pulse is pending without freezing an obsolete loading layout', async () => {
    await page.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
    await load('top', true);
    const frames = await transition('close', 'top');
    expect(frames.some(frame => frame.stage)).toBe(false);
    expect(await page.evaluate(`document.activeElement.matches('.deck-view [data-deck-cover="top"]')`)).toBe(true);
    await page.evaluate('window.pulseRequests.release()');
    await waitForLayout(page.evaluate, '.project-pulse');
  });

  it.each([{ width: 1700, height: 1000, rate: 1 }, { width: 1700, height: 1000, rate: 4 },
    { width: 760, height: 1000, rate: 1 }, { width: 760, height: 1000, rate: 4 },
    { width: 375, height: 812, rate: 1 }, { width: 375, height: 812, rate: 4 }])(
    'animates first close and restores top/lower gallery at $width px, CPU ×$rate', async ({ width, height, rate }) => {
      await page.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
      await page.send('Emulation.setCPUThrottlingRate', { rate });
      await load('top');
      expectContinuous(await transition('close', 'top'), 'close');
      await load();
      for (const deck of ['top', 'lower']) {
        if (deck === 'lower') await page.evaluate(`document.querySelector('.catalog-cover-item [data-deck-cover="lower"]').scrollIntoView({block:'center',behavior:'instant'})`);
        await waitForLayout(page.evaluate, '.deck-view');
        const before = await page.evaluate(`document.querySelector('.workspace-main').scrollTop`);
        if (deck === 'lower') expect(before).toBeGreaterThan(100);
        expectContinuous(await transition('open', deck), 'open');
        expectContinuous(await transition('close', deck), 'close');
        expect(await page.evaluate(`document.querySelector('.workspace-main').scrollTop`)).toBeCloseTo(before, 0);
        // 2026-11-28: the flight holds focus out of the page under it; the landed page takes it again.
        expect(await page.evaluate(`(() => { const cover = document.querySelector('.deck-view [data-deck-cover="${deck}"]'); cover.focus(); return document.activeElement === cover; })()`)).toBe(true);
      }
      expect(page.consoleErrors).toEqual([]);
    }, 30000);

  it.each([1700, 760, 375])('keeps keyboard focus and animates Escape, Close and browser Back/Forward at %s px', async width => {
    await page.send('Emulation.setDeviceMetricsOverride', { width, height: 1000, deviceScaleFactor: 1.5, mobile: false });
    await page.send('Emulation.setCPUThrottlingRate', { rate: 1 });
    await load();
    for (const action of ['Escape', 'click', 'back'] as const) {
      await page.evaluate(`document.querySelector('.catalog-cover-item [data-deck-cover="top"]').focus({preventScroll:true})`);
      expectContinuous(await transition('open', 'top', 'Enter'), 'open');
      // 2026-11-10: opening focuses the deck title quietly, so no tooltip pops up on Close.
      expect(await page.evaluate(`document.activeElement === document.querySelector('.deck-open-toolbar .page-title') && !document.activeElement.matches(':focus-visible') && !document.querySelector('.deck-header-hint')`)).toBe(true);
      expectContinuous(await transition('close', 'top', action), 'close');
      // 2026-11-13: closing restores the cover quietly; the next Tab resumes visible navigation.
      expect(await page.evaluate(`document.activeElement === document.querySelector('.catalog-cover-item [data-deck-cover="top"]') && getComputedStyle(document.activeElement).outlineStyle === 'none'`)).toBe(true);
    }
    expectContinuous(await transition('open', 'top', 'forward'), 'open');
    expect(await page.evaluate(`document.activeElement === document.querySelector('.deck-open-toolbar .page-title')`)).toBe(true);
    expectContinuous(await transition('close', 'top'), 'close');
    await page.evaluate(`document.querySelector('.catalog-cover-item [data-deck-cover="top"]').focus({preventScroll:true})`);
    expectContinuous(await transition('open', 'top', 'Enter'), 'open');
    expectContinuous(await transition('close', 'top', 'pointer'), 'close');
    expect(await page.evaluate(`document.activeElement === document.querySelector('.catalog-cover-item [data-deck-cover="top"]') && !document.activeElement.matches(':focus-visible')`)).toBe(true);
  }, 30000);

  it.each(['Escape', 'Back', 'click'])('reverses a traveling cover at its painted position on %s', async action => {
    await page.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
    await load();
    const result = await page.callFunction(`async action => {
      const next = () => new Promise(resolve => requestAnimationFrame(resolve));
      const cover = scope => scope.querySelector('[data-deck-cover="top"]').closest('.catalog-cover-item');
      document.querySelector('[data-deck-cover="top"]').click();
      let flight;
      while (!flight || flight.effect.getComputedTiming().progress < .2) {
        await next(); flight = document.querySelector('.deck-transition-ghost')?.getAnimations().find(a => a.effect.getKeyframes().some(k => k.transform));
      }
      // Freeze a real intermediate frame so differences in input delivery do not enter the distance assertion.
      flight.pause(); await flight.ready;
      const before = cover(document.querySelector('.deck-transition-ghost')).getBoundingClientRect();
      const layer = document.querySelector('.deck-transition-layer');
      if (action === 'Back') history.back();
      else if (action === 'click') layer.dispatchEvent(new MouseEvent('click', {bubbles:true, clientX:before.left+before.width/2, clientY:before.bottom-8}));
      else window.dispatchEvent(new KeyboardEvent('keydown', {key:'Escape',code:'Escape',bubbles:true}));
      while (layer.isConnected) await next();
      const ghost = document.querySelector('.deck-transition-ghost');
      const after = cover(ghost).getBoundingClientRect();
      return Math.max(...['left','top','width'].map(key => Math.abs(before[key]-after[key])));
    }`, action);
    expect(result).toBeLessThanOrEqual(1);
    await waitForLayout(page.evaluate, '.deck-gallery');
    expect(await page.evaluate(`document.activeElement.matches('[data-deck-cover="top"]')`)).toBe(true);
  });

  it('hands a late grid to the reader with its faces and keyboard opener intact', async () => {
    await load();
    const state = await page.evaluate(`(async () => {
      const raf = window.requestAnimationFrame.bind(window), next = () => new Promise(raf);
      let hold = true;
      // Hold frame callbacks from the reserved grid, not the compositor or the ResizeObserver landing clock.
      window.requestAnimationFrame = callback => raf(function tick(time) {
        if (hold && document.querySelector('.is-deck-open .catalog-results') && !document.querySelector('.deck-card-open')) raf(tick);
        else callback(time);
      });
      try {
        document.querySelector('[data-deck-cover="top"]').click();
        let travel;
        while (!travel) { await next(); travel = document.querySelector('.is-traveling')?.getAnimations()[0]; }
        await travel.finished; await next(); await next();
        const layer = document.querySelector('.deck-transition-layer');
        const state = { stage: !!layer, cut: layer && getComputedStyle(layer).clipPath,
          ghostPaint: (${faceOpacities})(layer), shelfPaint: (${faceOpacities})(document.querySelector('.deck-neighbor-rail')),
          tiles: document.querySelectorAll('.deck-card-open').length, faces: document.querySelectorAll('.deck-neighbor-rail .catalog-cover-title').length };
        document.querySelector('.catalog-results').dispatchEvent(new KeyboardEvent('keydown', {key:'j',code:'KeyJ',bubbles:true}));
        while (!document.querySelector('aside.card-preview')) await next();
        return state;
      } finally { hold = false; window.requestAnimationFrame = raf; }
    })()`);
    expect(state).toMatchObject({ stage: true, tiles: 0, faces: 2 });
    expect(state.shelfPaint).toEqual({ top: 1, neighbor: .34 });
    expect(state.ghostPaint).toEqual(state.shelfPaint);
    expect(state.cut).toMatch(/^inset\([\d.]+px(?: 0px(?: 0px)?)?\)$/);
    await untilMotionReady(page, `!document.querySelector('.deck-transition-layer') && document.querySelector('.card-preview-title[tabindex]')`);
    await waitForLayout(page.evaluate, '.catalog-results');
    await page.evaluate(`document.querySelector('.card-preview-title[tabindex]').focus(); deckTest.refresh()`);
    await waitForLayout(page.evaluate, '.card-preview');
    expect(await page.evaluate(`!!document.activeElement.closest('.catalog-preview-slot')`)).toBe(true);
    const opened = await page.evaluate(`new URLSearchParams(location.search).get('card')`);
    await page.evaluate(`document.querySelector('.card-preview-tools button').click()`);
    await untilMotionReady(page, `!document.querySelector('aside.card-preview')`);
    expect(await page.evaluate(`document.activeElement.closest('[data-card-id]')?.dataset.cardId`)).toBe(opened);
  });

  it.each([false, true])('uses settled cover positions for the first reorder after return (fold=%s)', async fold => {
    await page.send('Emulation.setDeviceMetricsOverride', { width: 1500, height: 1000, deviceScaleFactor: 1, mobile: false });
    await load('top');
    await transition('close', 'top');
    if (fold) {
      await page.evaluate(`document.querySelector('#space-heading-top button').click()`);
      await waitForLayout(page.evaluate, '.catalog-spaces');
    }
    const delta = await page.callFunction(`async fold => {
      const id = fold ? 'middle' : 'top', cover = document.querySelector('.catalog-cover-item[data-card-id="' + id + '"]');
      const before = cover.getBoundingClientRect();
      await deckTest.moveFirst(fold ? 'last' : 'neighbor', id);
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      const motion = cover.getAnimations().find(a => a.effect.getKeyframes()[0].transform);
      if (!motion) return null;
      const matrix = new DOMMatrixReadOnly(motion.effect.getKeyframes()[0].transform);
      motion.finish(); const after = cover.getBoundingClientRect();
      return [Math.abs(before.x - after.x - matrix.e), Math.abs(before.y - after.y - matrix.f)];
    }`, fold);
    expect(delta).not.toBeNull();
    expect(Math.max(...delta)).toBeLessThanOrEqual(1);
  });

  it('covers both sticky controls from the press through the closing commit', async () => {
    await load('top');
    const intercepts = await page.evaluate(`(() => {
      const points = ['.deck-open-toolbar button', '.catalog-resize-line'].map(s => {
        const b = document.querySelector(s).getBoundingClientRect(); return [b.x+b.width/2, b.top+10];
      });
      document.querySelector('.deck-open-toolbar button').click();
      return points.map(([x,y]) => !!document.elementFromPoint(x,y)?.closest('.deck-transition-layer'));
    })()`);
    expect(intercepts).toEqual([true, true]);
  });

  it.each([false, true])('reveals only a still-mounted cover when its shared decode finishes (cancel=%s)', async cancel => {
    await load();
    const initial = await page.evaluate(`(async () => {
      const pixel = "data:image/svg+xml," + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"/>');
      for (const id of ['top','neighbor','lower']) {
        const img = new Image(); img.src = pixel+'#'+id; img.className = 'decoded-image'; img.dataset.imageState = 'loading';
        document.querySelector('[data-deck-cover="'+id+'"] .catalog-cover-art').append(img);
      }
      await deckTest.cacheImage(pixel+'#top');
      const decode = HTMLImageElement.prototype.decode;
      window.decodeCalls = [];
      HTMLImageElement.prototype.decode = function () {
        if (!this.src.startsWith(pixel)) return decode.call(this);
        decodeCalls.push(this.src.split('#').pop());
        return new Promise(resolve => { window.finishDecode = () => decode.call(this).then(resolve); });
      };
      document.querySelector('[data-deck-cover="top"]').click();
      const ghost = document.querySelector('.deck-transition-ghost');
      window.lateImage = ghost.querySelector('[data-deck-cover="neighbor"] img');
      return [ghost.querySelector('[data-deck-cover="top"] img').dataset.imageState, lateImage.dataset.imageState];
    })()`);
    expect(initial).toEqual(['ready', 'loading']);
    if (cancel) {
      await untilMotionReady(page, `document.querySelector('.is-traveling')`);
      await page.evaluate(`window.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',code:'Escape',bubbles:true}))`);
      await untilMotionReady(page, `!document.querySelector('.deck-transition-layer,.is-deck-open')`);
    }
    await page.evaluate(`finishDecode()`);
    expect(await page.evaluate('decodeCalls')).toEqual(['neighbor']);
    expect(await page.evaluate('lateImage.dataset.imageState')).toBe(cancel ? 'loading' : 'ready');
  });

  it.each(['open', 'close'])('preserves partly faded shelf glass, Add and neighbor color when reversing %s', async direction => {
    await load(direction === 'close' ? 'top' : undefined);
    const result = await page.callFunction(`async direction => {
      const next = () => new Promise(requestAnimationFrame);
      document.querySelector(direction === 'open' ? '[data-deck-cover="top"]' : '.deck-open-toolbar button').click();
      let surface;
      while (!(surface = document.querySelector('.is-traveling, .deck-transition-live'))) await next();
      for (const a of surface.getAnimations({subtree:true})) {
        if (!Number.isFinite(a.effect.getComputedTiming().duration)) continue;
        a.pause(); a.currentTime = a.effect.getComputedTiming().duration / 2;
      }
      const faces = ${faceOpacities};
      const alpha = s => [Number(getComputedStyle(s.querySelector('.catalog-spaces > .catalog-space'),'::before').opacity), Number(getComputedStyle(s.querySelector('.catalog-add-deck')).opacity), faces(s).neighbor];
      const before = alpha(surface);
      const b = surface.querySelector('.catalog-cover-item[data-card-id="top"]').getBoundingClientRect();
      document.querySelector('.deck-transition-layer').dispatchEvent(new MouseEvent('click',{bubbles:true, clientX:b.left+b.width/2, clientY:b.bottom-8}));
      const after = alpha(document.querySelector('.deck-transition-layer .deck-transition-ghost'));
      let resumed;
      while (!(resumed = document.querySelector(direction === 'open' ? '.deck-transition-live' : '.is-traveling'))) await next();
      const face = resumed.querySelector('[data-deck-cover="neighbor"] .catalog-cover-backdrop');
      const fade = face.getAnimations({subtree:true}).find(a => a.effect.pseudoElement === '::after');
      fade.pause(); fade.currentTime = 0;
      const start = faces(resumed);
      fade.finish(); return { before, after, start, end: faces(resumed) };
    }`, direction);
    for (const [i, opacity] of result.before.entries()) {
      expect(opacity).toBeGreaterThan(0); expect(opacity).toBeLessThan(1);
      expect(result.after[i]).toBeCloseTo(opacity, 2);
    }
    expect(result.before[2]).toBeGreaterThan(.34);
    expect(result.start.neighbor).toBeCloseTo(result.before[2], 4);
    expect(result.start.top).toBe(1);
    expect(result.end.neighbor).toBe(direction === 'open' ? 1 : .34);
    await waitForLayout(page.evaluate, '.deck-view');
    expect(await page.evaluate(`(${faceOpacities})(document.querySelector('.deck-view'))`)).toEqual(direction === 'open'
      ? { top: 1, neighbor: 1, middle: 1, lower: 1, last: 1 } : { top: 1, neighbor: .34 });
  });

  it('ignores the second press of a real double click where the scrolled cover overlaps its flight', async () => {
    await page.send('Emulation.setDeviceMetricsOverride', { width: 760, height: 520, deviceScaleFactor: 1, mobile: false });
    await load();
    const point = await page.evaluate(`(() => {
      const port = document.querySelector('.workspace-main'), button = document.querySelector('[data-deck-cover="top"]');
      port.scrollTop += button.getBoundingClientRect().top - port.getBoundingClientRect().top - 40;
      window.addEventListener('click', e => {
        if (e.detail !== 2) return;
        const layer = e.target.closest('.deck-transition-layer'), b = layer?.querySelector('[data-deck-cover="top"]')?.getBoundingClientRect();
        window.secondHitCover = !!b && e.clientX >= b.left && e.clientX <= b.right && e.clientY >= b.top && e.clientY <= b.bottom;
      }, true);
      const b = button.getBoundingClientRect(); return { x:b.x+b.width/2, y:b.top+30 };
    })()`);
    const click = async (clickCount: number) => {
      for (const type of ['mousePressed', 'mouseReleased']) await page.send('Input.dispatchMouseEvent', { type, ...point, button: 'left', clickCount });
    };
    await click(1);
    await untilMotionReady(page, `document.querySelector('.deck-transition-layer .is-traveling')`);
    await click(2);
    expect(await page.evaluate('window.secondHitCover')).toBe(true);
    await waitForLayout(page.evaluate, '.deck-view');
    expect(await page.evaluate(`!!document.querySelector('.workspace-main > .is-deck-open')`)).toBe(true);
  });

  it.each([
    ['preview', '.deck-card-open', '.card-preview'], ['composer', '.deck-action-rail button[aria-label="New card"]', '.card-composer'],
    ['journey', '.deck-journey-button', '[role="dialog"]'],
  ])('keeps the old deck interactive until %s is ready and lets Escape cancel just that intent', async (resource, button, panel) => {
    await page.send('Emulation.setDeviceMetricsOverride', { width: 1500, height: 1000, deviceScaleFactor: 1, mobile: false });
    await load('top', false, { coldSurfaces: '1' });
    const trigger = `document.querySelector(${JSON.stringify(button)})`;
    const showing = `document.querySelector(${JSON.stringify(panel)})`;
    await page.evaluate(`${trigger}.focus(); ${trigger}.click()`);
    await expectPageStateDuring(page.evaluate, `!${showing} && !document.querySelector('.lazy-section-panel,.lazy-section-dialog') && document.activeElement === ${trigger}`, 180);
    await page.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
    await page.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
    await page.callFunction(`name => deckTest.release(name)`, resource);
    await expectPageStateDuring(page.evaluate, `!${showing} && !!document.querySelector('.is-deck-open')`, 200);
    await page.evaluate(`${trigger}.click()`);
    await untilMotionReady(page, showing);
  });

  it('holds a linked Journey on the deck until its panel is installed', async () => {
    await load('top', false, { coldSurfaces: '1', journey: 'route' });
    await expectPageStateDuring(page.evaluate, `!document.querySelector('.lazy-section-dialog,[role="dialog"]') && !document.querySelector('.deck-open-toolbar button').disabled`, 180);
    await page.evaluate(`deckTest.release('journey')`);
    await untilMotionReady(page, `document.querySelector('[role="dialog"]')`);
  });

  it('does not replace a newer editor with an earlier cold reader', async () => {
    await load('top', false, { coldSurfaces: '1' });
    await page.evaluate(`document.querySelector('.deck-card-open').click(); document.querySelector('.deck-action-rail button[aria-label="New card"]').click(); deckTest.release('composer')`);
    await untilMotionReady(page, `document.querySelector('.card-composer textarea')`);
    await page.evaluate(`document.querySelector('.card-composer textarea').focus(); deckTest.release('preview')`);
    await expectPageStateDuring(page.evaluate, `!!document.activeElement.closest('.card-composer') && !new URLSearchParams(location.search).has('card')`, 200);
  });

  it('drops a cold reader request if its target disappears from the catalog', async () => {
    await load('top', false, { coldSurfaces: '1' });
    const id = await page.evaluate(`(async () => {
      const trigger = document.querySelector('.deck-card-open'), id = trigger.closest('[data-card-id]').dataset.cardId;
      trigger.click(); await deckTest.removeCard(id); return id;
    })()`);
    await untilMotionReady(page, `!document.querySelector('[data-card-id="${id}"]')`);
    await page.evaluate(`deckTest.release('preview')`);
    await expectPageStateDuring(page.evaluate, `!document.querySelector('.card-preview,.lazy-section-panel') && !new URLSearchParams(location.search).has('card')`, 200);
  });

  it('paints final neighbor color on the first reduced-motion layout in each direction', async () => {
    await page.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
    try {
      await load();
      const paint = await page.evaluate(`(async () => {
        async function firstPaint(trigger, destination) {
          document.querySelector(trigger).click();
          let scope; while (!(scope = document.querySelector(destination))) await new Promise(requestAnimationFrame);
          return (${faceOpacities})(scope);
        }
        return [await firstPaint('[data-deck-cover="top"]', '.deck-neighbor-rail'), await firstPaint('.deck-open-toolbar button', '.deck-gallery')];
      })()`);
      expect(paint).toEqual([{ top: 1, neighbor: .34 }, { top: 1, neighbor: 1, middle: 1, lower: 1, last: 1 }]);
    } finally { await page.send('Emulation.setEmulatedMedia', { features: [] }); }
  });

  it.each([1700, 760, 375])('restores a lower gallery instantly without layout settling with reduced motion at %s px', async width => {
    await page.send('Emulation.setDeviceMetricsOverride', { width, height: 1000, deviceScaleFactor: 1.5, mobile: false });
    await page.send('Emulation.setCPUThrottlingRate', { rate: 1 });
    await page.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
    try {
      await load();
      await page.evaluate(`document.querySelector('.catalog-cover-item [data-deck-cover="lower"]').scrollIntoView({block:'center',behavior:'instant'})`);
      const scroll = await page.evaluate(`document.querySelector('.workspace-main').scrollTop`);
      expect(scroll).toBeGreaterThan(100);
      await page.evaluate(`document.querySelector('.catalog-cover-item [data-deck-cover="lower"]').focus({ preventScroll: true })`);
      const opening = await transition('open', 'lower', 'Enter');
      const closing = await transition('close', 'lower', 'Escape');
      expect([...opening, ...closing].some(frame => frame.stage)).toBe(false);
      for (const frames of [opening, closing]) {
        const last = frames.at(-1)!;
        for (const frame of frames.filter(frame => frame.open === last.open)) {
          expect(Math.abs(frame.y - last.y)).toBeLessThanOrEqual(1);
          for (const [name, part] of Object.entries(frame.parts)) expect(Math.abs(part.y - last.parts[name].y), name).toBeLessThanOrEqual(1);
          expect(frame.chrome).toEqual(last.chrome);
        }
      }
      expect(closing.at(-1)!.scroll).toBeCloseTo(scroll, 0);
      expect(await page.evaluate(`getComputedStyle(document.querySelector('.deck-view')).visibility`)).toBe('visible');
      expect(await page.evaluate(`document.activeElement === document.querySelector('.catalog-cover-item [data-deck-cover="lower"]') && getComputedStyle(document.activeElement).outlineStyle === 'none'`)).toBe(true);
    } finally { await page.send('Emulation.setEmulatedMedia', { features: [] }); }
  });
});
