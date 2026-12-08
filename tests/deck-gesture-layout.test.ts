import { describe, expect, it } from 'vitest';
import { connectToHeadlessBrowser, openHeadlessBrowser, startSharedHeadlessBrowser } from '../tools/headless-browser.ts';
import { entranceTileStep } from '../client/useDeckEntrance.ts';
import { browserFixtureUrl } from './browser-fixture.ts';
import { requireBrowser } from './browser-environment.ts';
import { waitForLayout } from './browser-layout.ts';
import { untilMotionReady } from './helpers/motion-sampling.ts';

type TraceEvent = { name: string; ts: number; pid: number; tid: number; args?: { beginData?: { stackTrace?: { functionName: string }[] }; elementCount?: number } };

// 2026-11-26: count synchronous layouts in Chromium, rather than timing rAF on a contended test runner.
// The trace needs its own CDP event stream; the normal page channel continues to own input and assertions.
async function traceLayouts(url: URL, exercise: () => Promise<void>) {
  const socket = new WebSocket(url);
  try {
    await new Promise<void>((resolve, reject) => { socket.onopen = () => resolve(); socket.onerror = reject; });
    const events: TraceEvent[] = [];
    let started!: () => void, ended!: () => void;
    const start = new Promise<void>(resolve => { started = resolve; });
    const end = new Promise<void>(resolve => { ended = resolve; });
    socket.onmessage = ({ data }) => {
      const message = JSON.parse(String(data));
      if (message.id === 1) started();
      if (message.method === 'Tracing.tracingComplete') ended();
      if (message.method === 'Tracing.dataCollected') for (const event of message.params.value as TraceEvent[]) {
        if (event.name === 'Layout' || event.name === 'UpdateLayoutTree' || event.name.startsWith('gesture:')) events.push(event);
      }
    };
    socket.send(JSON.stringify({ id: 1, method: 'Tracing.start', params: { categories: 'blink.user_timing,devtools.timeline,disabled-by-default-devtools.timeline.stack', transferMode: 'ReportEvents' } }));
    await start;
    await exercise();
    socket.send(JSON.stringify({ id: 2, method: 'Tracing.end' }));
    await end;
    return events;
  } finally { socket.close(); }
}

const browserPath = requireBrowser();

describe.skipIf(!browserPath)('deck input layout budget (browser)', () => {
  it('does at most one synchronous layout before the first destination frame of each warm gesture at CPU ×4', async () => {
    const browser = await startSharedHeadlessBrowser();
    try {
      const url = new URL(browser.connection.url);
      const page = await connectToHeadlessBrowser(Number(url.port));
      try {
        url.pathname = '/devtools/page/' + (await page.send('Target.getTargetInfo')).result.targetInfo.targetId;
        await page.send('Emulation.setDeviceMetricsOverride', { width: 1500, height: 1000, deviceScaleFactor: 1.5, mobile: false });
        await page.send('Emulation.setCPUThrottlingRate', { rate: 4 });
        await page.send('Page.navigate', { url: browserFixtureUrl('deck-transition') + '?view=deck&catalogSource=sandbox' });
        await untilMotionReady(page, `document.querySelector('.first-screen[data-state="ready"] .catalog-cover-item [data-deck-cover="top"]')`);
        // 2026-12-08: a person's press, release and key each reach a page laid out since its last change. Input sent
        // through the protocol can share a frame with an unrelated late commit, and the gesture's first read then pays
        // for that commit's layout. Every input event starts from a laid-out page; a layout forced here is the page
        // catching up, not the gesture's own, and is told apart by this listener's name.
        await page.evaluate(`for (const type of ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click', 'keydown', 'keyup']) {
          addEventListener(type, function settleBeforeInput() { void document.documentElement.offsetHeight; }, true);
        }`);
        const steps = [
          ['open-deck', '[data-deck-cover="top"]', `document.querySelector('.is-deck-open .deck-card-open')`],
          ['open-card', '.deck-card-open', `document.querySelector('.card-preview')`],
          ['close-card', '', `!document.querySelector('.card-preview')`],
          ['close-deck', '.deck-open-toolbar button', `document.querySelector('.deck-gallery:not(.deck-transition-ghost)') || document.querySelector('.deck-transition-live')`],
        ];
        const tour = async () => {
          for (const [name, selector, arrived] of steps) {
            // 2026-11-26: a fitted shell can paint before the document. Its deferred mount and heading focus
            // belong to opening; wait for them before measuring a warm Escape from the reader.
            if (name === 'close-card') {
              await untilMotionReady(page, `document.querySelector('.card-preview-panel .card-preview-title')`);
              await waitForLayout(page.evaluate, '.card-preview-panels');
            }
            await waitForLayout(page.evaluate, '.workspace-main > .deck-view');
            const point = selector && await page.callFunction(`s => { const b = document.querySelector(s).getBoundingClientRect(); return {x:b.x+b.width/2,y:b.y+b.height/2}; }`, selector);
            if (point) await page.send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...point });
            // 2026-11-26: mark the destination in its first rAF. A CDP round trip after detecting it can
            // include later document/summary commits in what should be the input layout budget.
            await page.evaluate(`performance.mark('gesture:${name}:start')`);
            const firstFrame = untilMotionReady(page, `(${arrived}) && performance.mark('gesture:${name}:end')`);
            if (point) {
              for (const type of ['mousePressed', 'mouseReleased']) await page.send('Input.dispatchMouseEvent', { type, ...point, button: 'left', clickCount: 1 });
            } else {
              for (const type of ['keyDown', 'keyUp']) await page.send('Input.dispatchKeyEvent', { type, key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
            }
            await firstFrame;
          }
        };
        await tour();
        const events = await traceLayouts(url, tour);
        for (const [name] of steps) {
          const first = events.find(event => event.name === `gesture:${name}:start`)!;
          const last = events.find(event => event.name === `gesture:${name}:end`)!;
          expect(last.ts, name).toBeGreaterThan(first.ts);
          const forced = events.filter(event => event.name === 'Layout' && event.pid === first.pid && event.tid === first.tid
            && event.ts >= first.ts && event.ts < last.ts && event.args?.beginData?.stackTrace?.length
            && event.args.beginData.stackTrace[0].functionName !== 'settleBeforeInput');
          expect(forced.length, name + ': ' + JSON.stringify(forced.map(event => event.args?.beginData?.stackTrace?.slice(0, 3)))).toBeLessThanOrEqual(1);
        }
      } finally { await page.close(); }
    } finally { await browser.close(); }
  }, 30_000);

  it('fills an opening deck one step of tiles per lane a frame, never the whole first screen of cards at once', async () => {
    const page = await openHeadlessBrowser({ width: 1440, height: 900, scale: 1 });
    try {
      await page.send('Page.navigate', { url: browserFixtureUrl('initial-load') + '?view=deck&catalogSource=sandbox&large=1&parallel=1' });
      await untilMotionReady(page, `document.querySelector('.first-screen[data-state="ready"] [data-deck-cover="world"]')`);
      await waitForLayout(page.evaluate, '.workspace-main > .deck-view');
      const frames = await page.evaluate(`new Promise(resolve => {
        const frames = []; let settled = 0;
        const tick = () => {
          const lanes = [...document.querySelectorAll('.is-deck-open .catalog-card-grid')].map(grid => grid.querySelectorAll('.deck-card-open').length);
          settled = lanes.length && JSON.stringify(lanes) === JSON.stringify(frames.at(-1)) && !document.querySelector('.deck-transition-layer') ? settled + 1 : 0;
          frames.push(lanes);
          if (settled < 12 && frames.length < 600) requestAnimationFrame(tick); else resolve(frames);
        };
        document.querySelector('[data-deck-cover="world"]').click();
        requestAnimationFrame(tick);
      })`) as number[][];
      const last = frames.at(-1)!;
      expect(Math.max(...last), JSON.stringify(last)).toBeGreaterThan(entranceTileStep);
      for (let index = 1; index < frames.length; index++) for (const [lane, count] of frames[index].entries()) {
        expect(count - (frames[index - 1][lane] ?? 0), `lane ${lane}, frame ${index}`).toBeLessThanOrEqual(entranceTileStep);
      }
      expect(page.consoleErrors).toEqual([]);
    } finally { await page.close(); }
  }, 30_000);

  it('restyles the quiet tiles, not the whole workspace, when a wheel gesture starts and ends', async () => {
    const browser = await startSharedHeadlessBrowser();
    try {
      const url = new URL(browser.connection.url);
      const page = await connectToHeadlessBrowser(Number(url.port));
      try {
        url.pathname = '/devtools/page/' + (await page.send('Target.getTargetInfo')).result.targetInfo.targetId;
        await page.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
        await page.send('Page.navigate', { url: browserFixtureUrl('initial-load') + '?view=deck&catalogSource=sandbox&deck=world&order=title&large=1&parallel=1' });
        await untilMotionReady(page, `document.querySelector('.first-screen[data-state="ready"] [data-virtual-card-grid] .deck-card-open')`);
        await waitForLayout(page.evaluate, '.catalog-results');
        const states = ['start', 'end'];
        const events = await traceLayouts(url, async () => {
          for (const state of states) await page.evaluate(`(() => {
            const port = document.querySelector('.workspace-main');
            document.body.offsetWidth;
            performance.mark('gesture:${state}:start');
            port.toggleAttribute('data-scrolling', ${state === 'start'});
            const quiet = getComputedStyle(port.querySelector('.deck-card-open')).pointerEvents;
            performance.mark('gesture:${state}:end');
            return quiet;
          })()`);
        });
        const workspace = await page.evaluate(`document.querySelectorAll('.workspace-main *').length`) as number;
        for (const state of states) {
          const first = events.find(event => event.name === `gesture:${state}:start`)!;
          const last = events.find(event => event.name === `gesture:${state}:end`)!;
          const restyled = events.filter(event => event.name === 'UpdateLayoutTree' && event.pid === first.pid && event.tid === first.tid
            && event.ts >= first.ts && event.ts < last.ts).reduce((total, event) => total + (event.args?.elementCount ?? 0), 0);
          expect(restyled, `${state}: ${restyled} of ${workspace}`).toBeGreaterThan(0);
          expect(restyled, `${state}: ${restyled} of ${workspace}`).toBeLessThan(workspace);
        }
      } finally { await page.close(); }
    } finally { await browser.close(); }
  }, 30_000);

  it('paints a card grid that changes width in its new columns in the frame of the change, with no later shift', async () => {
    const page = await openHeadlessBrowser({ width: 1440, height: 900, scale: 1 });
    try {
      await page.send('Page.navigate', { url: browserFixtureUrl('initial-load') + '?view=deck&catalogSource=sandbox&deck=world&order=title&large=1&parallel=1' });
      await untilMotionReady(page, `document.querySelector('.first-screen[data-state="ready"] [data-virtual-card-grid] .deck-card-open')`);
      await waitForLayout(page.evaluate, '.catalog-results');
      // An observer created after the grid's runs after it in the same rendering step, so it reads the painted layout.
      const frames = await page.evaluate(`new Promise(resolve => requestAnimationFrame(() => {
        const grid = document.querySelector('[data-virtual-card-grid]');
        const tile = parseFloat(getComputedStyle(grid).getPropertyValue('--tile-width'));
        const read = () => [...grid.querySelectorAll('.deck-card')].map(card => card.getBoundingClientRect())
          .filter(box => box.bottom > 0 && box.top < innerHeight).map(box => [Math.round(box.x), Math.round(box.y), Math.round(box.width)]);
        const before = read();
        requestAnimationFrame(() => {
          grid.parentElement.style.width = Math.round(grid.getBoundingClientRect().width * .6) + 'px';
          new ResizeObserver((entries, observer) => {
            observer.disconnect();
            const painted = read();
            requestAnimationFrame(() => resolve({ tile, before, painted, next: read() }));
          }).observe(grid);
        });
        // Opening a card moves focus too: the grid then measures the new width in that frame's callbacks, before the
        // resize is observed and before its own commit.
        document.dispatchEvent(new FocusEvent('focusin'));
      }))`) as { tile: number; before: number[][]; painted: number[][]; next: number[][] };
      expect(frames.painted).not.toEqual(frames.before);
      expect(Math.min(...frames.painted.map(([, , width]) => width)), JSON.stringify(frames.painted)).toBeGreaterThanOrEqual(frames.tile - .5);
      expect(frames.next).toEqual(frames.painted);
      expect(page.consoleErrors).toEqual([]);
    } finally { await page.close(); }
  }, 30_000);
});
