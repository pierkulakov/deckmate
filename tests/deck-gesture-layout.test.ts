import { describe, expect, it } from 'vitest';
import { connectToHeadlessBrowser, openHeadlessBrowser, startSharedHeadlessBrowser, type HeadlessPage } from '../tools/headless-browser.ts';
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

/** The 216-card deck at rest with its summary collapsed by a real press. Returns the press of a mouse. */
async function collapsedLargeDeck(page: HeadlessPage) {
  await page.send('Page.navigate', { url: browserFixtureUrl('initial-load') + '?view=deck&catalogSource=sandbox&deck=world&large=1&parallel=1' });
  await untilMotionReady(page, `document.querySelector('.first-screen[data-state="ready"] [data-virtual-card-grid] .deck-card-open')`);
  await waitForLayout(page.evaluate, '.catalog-results');
  const press = async (point: { x: number; y: number }) => {
    await page.send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...point });
    for (const type of ['mousePressed', 'mouseReleased']) await page.send('Input.dispatchMouseEvent', { type, ...point, button: 'left', clickCount: 1 });
  };
  await press(await page.evaluate(`(() => { const box = document.querySelector('.deck-overview-collapse').getBoundingClientRect(); return { x: box.x + box.width / 2, y: box.y + box.height / 2 }; })()`));
  await untilMotionReady(page, `!document.querySelector('.deck-overview-collapse')`);
  await waitForLayout(page.evaluate, '.catalog-results, [data-virtual-card-cell]');
  return press;
}

/** The cards drawn for wider rows leave a little after the travel. Until then a closing finds all its cards drawn and has nothing to fill in. */
const untilRowsTrimmed = (page: HeadlessPage) => untilMotionReady(page, `![...document.querySelectorAll('[data-virtual-card-cell]')].some(cell => cell.getBoundingClientRect().top > innerHeight + 2 * 163)`);

const pressKey = async (page: HeadlessPage, key: 'Escape' | 'Enter') => {
  for (const type of ['keyDown', 'keyUp']) await page.send('Input.dispatchKeyEvent', { type, key, code: key, windowsVirtualKeyCode: key === 'Enter' ? 13 : 27, text: type === 'keyDown' && key === 'Enter' ? '\r' : undefined });
};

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
      // 2026-12-25: nothing travels when a width changes by itself, so a wider grid shows all its cards in that frame too.
      await untilRowsTrimmed(page);
      const widened = await page.evaluate(`new Promise(resolve => requestAnimationFrame(() => {
        const grid = document.querySelector('[data-virtual-card-grid]');
        grid.parentElement.style.width = '';
        new ResizeObserver((entries, observer) => {
          observer.disconnect();
          resolve([...grid.querySelectorAll('.deck-card')].map(card => card.getBoundingClientRect())
            .filter(box => box.bottom > 0 && box.top < innerHeight).map(box => [Math.round(box.x), Math.round(box.y), Math.round(box.width)]));
        }).observe(grid);
      }))`);
      expect(widened).toEqual(frames.before);
      expect(page.consoleErrors).toEqual([]);
    } finally { await page.close(); }
  }, 30_000);

  // 2026-12-07: with the summary collapsed a card opens in a column of its own, fewer cards fit in a row and every card
  // below the first row lands elsewhere. The cards travel there from where they were, so nothing is measured as a layout
  // shift and the change is laid out once. Where the deck's header is pinned the opened card's row keeps its place on
  // the screen; at the top of the deck, where a scroll would carry the header along, the page does not move. The checks
  // count what the earlier, instant re-wrap did in passing and what no machine load changes: tiles squeezed past the
  // new width, a page that scrolled sideways for a frame and so changed the scrollport's height, and the restyle of
  // the whole deck that followed that height.
  it('opens and closes a card beside a collapsed summary as one travel of the cards, laid out once', async () => {
    const browser = await startSharedHeadlessBrowser();
    try {
      const url = new URL(browser.connection.url);
      const page = await connectToHeadlessBrowser(Number(url.port));
      try {
        url.pathname = '/devtools/page/' + (await page.send('Target.getTargetInfo')).result.targetInfo.targetId;
        await page.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
        // 2026-12-24: an idle page loads the chunks of other surfaces, and their style sheets restyle every tile once at
        // a moment of their own. Save-Data holds that back; what a card itself needs comes with the first, uncounted round.
        await page.send('Emulation.setDataSaverOverride', { dataSaverEnabled: true });
        const press = await collapsedLargeDeck(page);
        const watchTravels = () => page.evaluate(`(() => {
          const port = document.querySelector('.workspace-main');
          const probe = window.reflowProbe = { shifts: [], sideways: 0, heights: [], narrowest: Infinity, moving: 0, travels: 0, jump: 0, arrived: 0 };
          new PerformanceObserver(list => probe.shifts.push(...list.getEntries().map(entry => entry.value))).observe({ type: 'layout-shift' });
          const results = document.querySelector('.catalog-results');
          let drawn = new Map(), travelling = false;
          const sample = () => {
            probe.sideways = Math.max(probe.sideways, port.scrollWidth - port.clientWidth);
            if (!probe.heights.includes(port.clientHeight)) probe.heights.push(port.clientHeight);
            for (const cell of document.querySelectorAll('[data-virtual-card-cell]')) probe.narrowest = Math.min(probe.narrowest, cell.offsetWidth);
            probe.moving = Math.max(probe.moving, document.querySelectorAll('[data-card-id][data-card-layout-moving]').length);
            // The browser counts no layout shift in the frame an element starts to animate, so the first frame of each
            // travel is compared with the frame before it here: every card in view is drawn where it was, and none is new.
            const starts = results.hasAttribute('data-card-layout-moving') && !travelling;
            travelling = results.hasAttribute('data-card-layout-moving');
            if (starts) probe.travels += 1;
            const view = port.getBoundingClientRect(), bar = document.querySelector('.deck-open-toolbar').getBoundingClientRect().bottom;
            const now = new Map();
            for (const card of results.querySelectorAll('[data-card-id]')) {
              const box = card.getBoundingClientRect();
              now.set(card, box);
              if (!starts || !box.height || box.bottom < bar + 4 || box.top > view.bottom - 4 || box.right < view.left + 4 || box.left > view.right - 4) continue;
              const was = drawn.get(card);
              if (was) probe.jump = Math.max(probe.jump, Math.abs(was.x - box.x), Math.abs(was.y - box.y));
              else probe.arrived += 1;
            }
            drawn = now;
            requestAnimationFrame(sample);
          };
          requestAnimationFrame(sample);
        })()`);
        type CellState = { columns: number; top: number; scrolled: number; point: { x: number; y: number }; title: string };
        const state = `(() => {
          const cell = window.reflowCell, box = cell.getBoundingClientRect();
          return { columns: Number(cell.parentElement.dataset.cardWindow.split(':')[2]), top: box.top, scrolled: document.querySelector('.workspace-main').scrollTop,
            point: { x: box.x + box.width / 2, y: box.y + box.height / 2 }, title: cell.querySelector('.deck-card-title').textContent };
        })()`;
        // Opens the chosen card with a real press and closes it with Escape, reading its cell at rest each time.
        const openAndClose = async (choose: string) => {
          await page.evaluate(`(() => { window.reflowCell = ${choose}; })()`);
          const before = await page.evaluate(state) as CellState;
          let open = before, closed = before;
          const events = await traceLayouts(url, async () => {
            await press(before.point);
            await untilMotionReady(page, `document.querySelector('.card-preview-panel .card-preview-title')?.textContent === ${JSON.stringify(before.title)}`);
            await waitForLayout(page.evaluate, '.catalog-results, .card-preview-panels, [data-virtual-card-cell]');
            open = await page.evaluate(state) as CellState;
            await pressKey(page, 'Escape');
            await untilMotionReady(page, `!document.querySelector('.card-preview')`);
            await waitForLayout(page.evaluate, '.catalog-results, [data-virtual-card-cell]');
            closed = await page.evaluate(state) as CellState;
          });
          const restyled = Math.max(0, ...events.filter(event => event.name === 'UpdateLayoutTree').map(event => event.args?.elementCount ?? 0));
          return { before, open, closed, restyled };
        };
        // At the top of the deck: a card in the middle of the widest lane's second row lands at least a row lower.
        const secondRow = `(() => {
          const lane = [...document.querySelectorAll('[data-virtual-card-grid]')].sort((a, b) => b.children.length - a.children.length)[0];
          const columns = Number(lane.dataset.cardWindow.split(':')[2]);
          return lane.querySelectorAll('[data-virtual-card-cell]')[columns + Math.floor(columns / 2)];
        })()`;
        await openAndClose(secondRow);
        await watchTravels();
        const top = await openAndClose(secondRow);
        // Past the header: the card under the middle of the scrollport.
        await page.send('Input.dispatchMouseEvent', { type: 'mouseWheel', ...top.before.point, deltaX: 0, deltaY: 700 });
        await untilMotionReady(page, `document.querySelector('.workspace-main').scrollTop >= 700`);
        await waitForLayout(page.evaluate, '.catalog-results, [data-virtual-card-cell]');
        // The quiet time of the wheel restyles the tiles when it ends; that belongs to the scroll, not to the press.
        await untilMotionReady(page, `!document.querySelector('.workspace-main[data-scrolling]')`);
        const pinned = await openAndClose(`[...document.querySelectorAll('[data-virtual-card-cell]')].map(cell => ({ cell, box: cell.getBoundingClientRect() }))
          .filter(({ box }) => box.top > innerHeight / 2 - 163 && box.top <= innerHeight / 2).at(-1).cell`);
        const probe = await page.evaluate(`({ ...window.reflowProbe, tile: parseFloat(getComputedStyle(document.querySelector('[data-virtual-card-grid]')).getPropertyValue('--tile-width')),
          workspace: document.querySelectorAll('.workspace-main *').length,
          left: document.querySelectorAll('[data-card-layout-moving], [data-card-reflow], .is-landing').length })`) as { shifts: number[]; sideways: number; heights: number[]; narrowest: number; moving: number;
          travels: number; jump: number; arrived: number; tile: number; workspace: number; left: number };
        const detail = JSON.stringify({ top, pinned, probe });
        for (const { before, open, closed, restyled } of [top, pinned]) {
          expect(restyled, detail).toBeLessThan(probe.workspace / 2);
          expect(open.columns, detail).toBeLessThan(before.columns);
          expect(closed.columns, detail).toBe(before.columns);
          expect(closed.scrolled, detail).toBe(before.scrolled);
          expect(Math.abs(closed.top - before.top), detail).toBeLessThanOrEqual(1);
        }
        expect(top.open.scrolled, detail).toBe(top.before.scrolled);
        expect(top.open.top, detail).toBeGreaterThan(top.before.top + 1);
        expect(pinned.open.scrolled, detail).toBeGreaterThan(pinned.before.scrolled);
        expect(Math.abs(pinned.open.top - pinned.before.top), detail).toBeLessThanOrEqual(1);
        expect(probe.moving, detail).toBeGreaterThan(0);
        // Two openings and two closings, each begun from the picture before it.
        expect(probe.travels, detail).toBe(4);
        expect(probe.jump, detail).toBeLessThanOrEqual(2);
        expect(probe.arrived, detail).toBe(0);
        // At rest nothing is marked as travelling, clipped for the travel or landing any more.
        expect(probe.left, detail).toBe(0);
        expect(probe.shifts.reduce((total, value) => total + value, 0), detail).toBeLessThanOrEqual(0.00001);
        expect(probe.narrowest, detail).toBeGreaterThanOrEqual(probe.tile - .5);
        expect(probe.sideways, detail).toBeLessThanOrEqual(1);
        expect(probe.heights, detail).toHaveLength(1);
        expect(page.consoleErrors).toEqual([]);
      } finally { await page.close(); }
    } finally { await browser.close(); }
  }, 45_000);

  // 2026-12-24: a press that is not about a card, such as New Card, holds the first row in view: the person goes on
  // looking at the cards they were looking at, both when the form takes its column and when it gives it back.
  it('keeps the first row in view in place while New Card opens beside a collapsed summary and closes', async () => {
    const page = await openHeadlessBrowser({ width: 1440, height: 900, scale: 1 });
    try {
      const press = await collapsedLargeDeck(page);
      await page.send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: 900, y: 600, deltaX: 0, deltaY: 1100 });
      await untilMotionReady(page, `document.querySelector('.workspace-main').scrollTop >= 1100`);
      await waitForLayout(page.evaluate, '.catalog-results, [data-virtual-card-cell]');
      type Row = { ids: string[]; top: number; columns: number; scroll: number };
      // The first row that shows at least half of itself below the pinned header, which lies 8px above the cards.
      const firstRow = () => page.evaluate(`(() => {
        const header = document.querySelector('.deck-open-toolbar').getBoundingClientRect().bottom + 8, cells = [...document.querySelectorAll('[data-virtual-card-cell]')];
        const first = cells.find(cell => { const box = cell.getBoundingClientRect(); return (box.top + box.bottom) / 2 > header; }), top = first.getBoundingClientRect().top;
        return { ids: cells.filter(cell => Math.abs(cell.getBoundingClientRect().top - top) < 1).map(cell => cell.dataset.virtualCardCell), top,
          columns: Number(first.parentElement.dataset.cardWindow.split(':')[2]), scroll: document.querySelector('.workspace-main').scrollTop };
      })()`) as Promise<Row>;
      // Rows 163px apart leave a whole row behind the header at about a third of all scroll offsets.
      const hideRow = () => page.evaluate(`(() => {
        const port = document.querySelector('.workspace-main'), header = document.querySelector('.deck-open-toolbar').getBoundingClientRect().bottom;
        const cell = [...document.querySelectorAll('[data-virtual-card-cell]')].find(cell => cell.getBoundingClientRect().bottom > header);
        port.scrollTop += cell.getBoundingClientRect().bottom - header + 12;
      })()`);
      for (const [place, prepare] of [['a row cut by the header', async () => {}], ['a row behind the header', hideRow]] as const) {
        await prepare();
        await waitForLayout(page.evaluate, '.catalog-results, [data-virtual-card-cell]');
        const before = await firstRow();
        await press(await page.evaluate(`(() => { const box = document.querySelector('.deck-action-rail button').getBoundingClientRect(); return { x: box.x + box.width / 2, y: box.y + box.height / 2 }; })()`));
        await untilMotionReady(page, `document.querySelector('.card-composer')`);
        await waitForLayout(page.evaluate, '.catalog-results, [data-virtual-card-cell]');
        // The cards of one row spread over two at another width: the row keeps its place where one of its cards does.
        const open = await firstRow();
        expect(open.columns, place + ': the cards gave the form its column').toBeLessThan(before.columns);
        expect(Math.abs(open.top - before.top), place + ': a row stands where the first one stood').toBeLessThanOrEqual(1);
        expect(open.ids.filter(id => before.ids.includes(id)), place + ': with cards of that row').not.toEqual([]);
        await pressKey(page, 'Escape');
        await untilMotionReady(page, `!document.querySelector('.card-composer')`);
        await waitForLayout(page.evaluate, '.catalog-results, [data-virtual-card-cell]');
        expect(await firstRow(), place + ': the page is back where it stood').toEqual(before);
      }
      expect(page.consoleErrors).toEqual([]);
    } finally { await page.close(); }
  }, 30_000);

  // 2026-12-25: the sheet lands before the cards set off, on a slow processor well before. The second press of a double
  // click falls in between; the row of the card it opened still keeps its place. A scroll in between is the person's own.
  it.each(['press', 'scroll'])('keeps the row of the opened card, or a scroll made since, when a %s comes before the cards set off', async input => {
    const page = await openHeadlessBrowser({ width: 1440, height: 900, scale: 1 });
    try {
      const press = await collapsedLargeDeck(page);
      await page.send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: 900, y: 600, deltaX: 0, deltaY: 1100 });
      await untilMotionReady(page, `document.querySelector('.workspace-main').scrollTop >= 1100`);
      await waitForLayout(page.evaluate, '.catalog-results, [data-virtual-card-cell]');
      const before = await page.evaluate(`(() => {
        const cell = [...document.querySelectorAll('[data-virtual-card-cell]')].filter(cell => cell.getBoundingClientRect().bottom < innerHeight - 163).at(-1), box = cell.getBoundingClientRect();
        window.pressedCell = cell; window.landings = 0;
        new MutationObserver(() => {
          if (!document.querySelector('.is-landing')) return;
          window.landings += 1;
          if (${input === 'scroll'}) document.querySelector('.workspace-main').scrollTop += 40;
          else for (const event of [new PointerEvent('pointerdown', { bubbles: true }), new KeyboardEvent('keydown', { key: 'Shift', bubbles: true })]) document.body.dispatchEvent(event);
        }).observe(document.querySelector('.catalog-content-layout'), { attributes: true, attributeFilter: ['class'] });
        return { top: box.top, scroll: document.querySelector('.workspace-main').scrollTop, x: box.x + box.width / 2, y: box.y + box.height / 2 };
      })()`) as { top: number; scroll: number; x: number; y: number };
      await press({ x: before.x, y: before.y });
      await untilMotionReady(page, `document.querySelector('.card-preview-panel .card-preview-title')`);
      await waitForLayout(page.evaluate, '.catalog-results, [data-virtual-card-cell]');
      const after = await page.evaluate(`({ top: window.pressedCell.getBoundingClientRect().top, scroll: document.querySelector('.workspace-main').scrollTop, landings: window.landings })`) as { top: number; scroll: number; landings: number };
      expect(after.landings).toBe(1);
      if (input === 'scroll') expect(after.scroll).toBeCloseTo(before.scroll + 40, 0);
      else expect(Math.abs(after.top - before.top)).toBeLessThanOrEqual(1);
      expect(page.consoleErrors).toEqual([]);
    } finally { await page.close(); }
  }, 30_000);

  // 2026-12-25: a lane whose new place is out of view wants no cards there, but the ones a person sees leave by
  // travelling out. Each card's last drawn place is known when it is removed, so a removal in view is told from the
  // cells that leave after the travel.
  it('lets a lane that ends up out of view travel out with its cards', async () => {
    const page = await openHeadlessBrowser({ width: 1440, height: 900, scale: 1 });
    try {
      const press = await collapsedLargeDeck(page);
      // The second lane's first row stands at the bottom edge of the view, under the last rows of the first lane.
      await page.evaluate(`(() => {
        const port = document.querySelector('.workspace-main'), lane = document.querySelectorAll('[data-virtual-card-grid]')[1];
        port.scrollTop += lane.getBoundingClientRect().top + 163 - port.getBoundingClientRect().bottom;
      })()`);
      await waitForLayout(page.evaluate, '.catalog-results, [data-virtual-card-cell]');
      const point = await page.evaluate(`(() => {
        const port = document.querySelector('.workspace-main'), header = document.querySelector('.deck-open-toolbar').getBoundingClientRect().bottom;
        const inView = cell => { const box = cell.getBoundingClientRect(), view = port.getBoundingClientRect(); return box.bottom > view.top && box.top < view.bottom; };
        const lane = document.querySelectorAll('[data-virtual-card-grid]')[1], probe = window.leaving = { shown: [...lane.children].filter(inView).length, lost: 0 };
        let drawn = new Map();
        const look = () => { drawn = new Map([...document.querySelectorAll('[data-virtual-card-cell]')].map(cell => [cell, inView(cell)])); requestAnimationFrame(look); };
        look();
        new MutationObserver(records => { for (const { removedNodes } of records) for (const node of removedNodes) if (!node.isConnected && drawn.get(node)) probe.lost += 1; })
          .observe(document.querySelector('.catalog-results'), { childList: true, subtree: true });
        const box = [...document.querySelectorAll('[data-virtual-card-grid]')][0].querySelectorAll('[data-virtual-card-cell]');
        const first = [...box].map(cell => cell.getBoundingClientRect()).find(rect => rect.top > header + 8);
        return { x: first.x + first.width / 2, y: first.y + first.height / 2 };
      })()`) as { x: number; y: number };
      await press(point);
      await untilMotionReady(page, `document.querySelector('.card-preview-panel .card-preview-title')`);
      await waitForLayout(page.evaluate, '.catalog-results, .card-preview-panels, [data-virtual-card-cell]');
      const probe = await page.evaluate(`({ ...window.leaving, below: document.querySelectorAll('[data-virtual-card-grid]')[1].getBoundingClientRect().top - document.querySelector('.workspace-main').getBoundingClientRect().bottom })`) as { shown: number; lost: number; below: number };
      expect(probe.shown, 'the lane was in view').toBeGreaterThan(0);
      expect(probe.below, 'and is not any more').toBeGreaterThanOrEqual(0);
      expect(probe.lost, 'cards removed while they were in view').toBe(0);
      expect(page.consoleErrors).toEqual([]);
    } finally { await page.close(); }
  }, 30_000);

  // 2026-12-24: a grid that gets wider fills in over several frames behind the travelling cards. With reduced motion
  // nothing travels, so every painted frame has to show all the cards its rows in view hold, at the top of the deck and
  // where the page scrolls to keep the row of the card in place.
  it('shows no empty places with reduced motion when a card opens beside a collapsed summary and closes', async () => {
    const page = await openHeadlessBrowser({ width: 1440, height: 900, scale: 1 });
    try {
      await page.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
      const press = await collapsedLargeDeck(page);
      await page.evaluate(`(() => {
        const port = document.querySelector('.workspace-main'), probe = window.filledProbe = { frames: 0, columns: [], empty: [] };
        const sample = () => {
          const view = port.getBoundingClientRect();
          for (const [lane, grid] of [...document.querySelectorAll('[data-virtual-card-grid]')].entries()) {
            const box = grid.getBoundingClientRect(), style = getComputedStyle(grid);
            if (box.bottom <= view.top || box.top >= view.bottom) continue;
            const [start, end, columns] = grid.dataset.cardWindow.split(':').map(Number);
            const row = parseFloat(style.gridAutoRows) + parseFloat(style.rowGap), top = box.top + parseFloat(style.paddingTop);
            // The lane's own height says how many rows it has; the last of them may be short.
            const rows = Math.round((box.bottom - parseFloat(style.paddingBottom) - top + parseFloat(style.rowGap)) / row);
            const first = Math.max(0, Math.floor((view.top - top) / row)), last = Math.min(rows, Math.ceil((view.bottom - top) / row));
            if (start > first * columns || end <= (last - 1) * columns || (last < rows && end < last * columns)) probe.empty.push([lane, start, end, columns, first, last, rows].join(' '));
            if (!probe.columns.includes(columns)) probe.columns.push(columns);
          }
          probe.frames += 1;
          requestAnimationFrame(sample);
        };
        requestAnimationFrame(sample);
      })()`);
      for (const scroll of [0, 1100]) {
        if (scroll) await page.send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: 900, y: 600, deltaX: 0, deltaY: scroll });
        await untilMotionReady(page, `document.querySelector('.workspace-main').scrollTop >= ${scroll}`);
        await waitForLayout(page.evaluate, '.catalog-results, [data-virtual-card-cell]');
        // A wheel step draws its rows a frame later, as every scroll does; only the change of width is checked here.
        await page.evaluate('Object.assign(window.filledProbe, { frames: 0, columns: [], empty: [] })');
        await press(await page.evaluate(`(() => { const box = [...document.querySelectorAll('[data-virtual-card-cell]')].map(cell => cell.getBoundingClientRect())
          .filter(box => box.top > innerHeight / 2 - 163 && box.top <= innerHeight / 2).at(-1); return { x: box.x + box.width / 2, y: box.y + box.height / 2 }; })()`));
        await untilMotionReady(page, `document.querySelector('.card-preview-panel .card-preview-title')`);
        await waitForLayout(page.evaluate, '.catalog-results, .card-preview-panels, [data-virtual-card-cell]');
        await untilRowsTrimmed(page);
        await pressKey(page, 'Escape');
        await untilMotionReady(page, `!document.querySelector('.card-preview')`);
        await waitForLayout(page.evaluate, '.catalog-results, [data-virtual-card-cell]');
        const probe = await page.evaluate('window.filledProbe') as { frames: number; columns: number[]; empty: string[] };
        expect(probe.columns.length, 'the cards re-wrapped').toBeGreaterThan(1);
        expect(probe.empty, `scrolled to ${scroll}, ${probe.frames} frames`).toEqual([]);
      }
      // Two presses before the browser draws a frame: the page comes back to where it stood.
      const scrolls = await page.evaluate(`(async () => {
        const port = document.querySelector('.workspace-main'), button = document.querySelector('.deck-action-rail button[aria-pressed]:nth-child(2 of [aria-pressed])');
        const task = () => new Promise(resolve => { const { port1, port2 } = new MessageChannel(); port1.onmessage = resolve; port2.postMessage(0); });
        const scrolls = [port.scrollTop];
        for (let press = 0; press < 2; press += 1) { button.click(); await task(); await task(); scrolls.push(port.scrollTop); }
        return scrolls;
      })()`) as number[];
      expect(scrolls[1], 'the first press kept its row by a scroll').not.toBe(scrolls[0]);
      expect(scrolls[2], 'and the second one took it back').toBeCloseTo(scrolls[0], 0);
      expect(page.consoleErrors).toEqual([]);
    } finally { await page.close(); }
  }, 30_000);

  // 2026-12-24: the travel is slowed down here so that the grids fill in well before it ends on any machine, and the
  // press that turns the cards back comes while the drawn ones are still fading in.
  it('fades in the cards a wider grid draws on the way, and lets the fade finish when a press turns the cards back', async () => {
    const page = await openHeadlessBrowser({ width: 1440, height: 900, scale: 1 });
    try {
      await page.send('Page.addScriptToEvaluateOnNewDocument', { source: `addEventListener('DOMContentLoaded', () => {
        for (const [token, value] of [['--motion-material', '900ms'], ['--motion-feedback', '600ms']]) document.documentElement.style.setProperty(token, value);
      })` });
      const press = await collapsedLargeDeck(page);
      await page.evaluate(`(() => {
        const probe = window.arrivals = { drawn: new Set(), faded: new Map() };
        const animate = Element.prototype.animate;
        Element.prototype.animate = function (frames, timing) {
          const animation = animate.call(this, frames, timing);
          if (this.matches('.catalog-results [data-card-id]') && Array.isArray(frames) && frames[0].opacity === 0) probe.faded.set(this.dataset.cardId, animation);
          return animation;
        };
        new MutationObserver(records => {
          if (!document.querySelector('.catalog-results[data-card-layout-moving]')) return;
          for (const { addedNodes } of records) for (const node of addedNodes) if (node.matches?.('[data-virtual-card-cell]')) probe.drawn.add(node.dataset.virtualCardCell);
        }).observe(document.querySelector('.catalog-results'), { childList: true, subtree: true });
      })()`);
      await press(await page.evaluate(`(() => { const box = document.querySelectorAll('[data-virtual-card-cell]')[1].getBoundingClientRect(); return { x: box.x + box.width / 2, y: box.y + box.height / 2 }; })()`));
      await untilMotionReady(page, `document.querySelector('.card-preview-panel .card-preview-title')`);
      await waitForLayout(page.evaluate, '.catalog-results, .card-preview-panels, [data-virtual-card-cell]');
      await untilRowsTrimmed(page);
      await page.evaluate('window.arrivals.drawn.clear(); window.arrivals.faded.clear()');
      await pressKey(page, 'Escape');
      await untilMotionReady(page, 'window.arrivals.faded.size');
      await pressKey(page, 'Enter');
      await untilMotionReady(page, `document.querySelector('.card-preview-panel .card-preview-title')`);
      await waitForLayout(page.evaluate, '.catalog-results, .card-preview-panels, [data-virtual-card-cell]');
      const seen = await page.evaluate(`({ plain: [...window.arrivals.drawn].filter(id => !window.arrivals.faded.has(id)), faded: window.arrivals.faded.size,
        cut: [...window.arrivals.faded].filter(([id, animation]) => animation.effect.target.isConnected && animation.playState === 'idle').map(([id]) => id) })`) as { plain: string[]; faded: number; cut: string[] };
      expect(seen.faded).toBeGreaterThan(0);
      expect(seen.plain, 'drawn on the way without a fade').toEqual([]);
      expect(seen.cut, 'fades that ended at once').toEqual([]);
      expect(page.consoleErrors).toEqual([]);
    } finally { await page.close(); }
  }, 30_000);
});
