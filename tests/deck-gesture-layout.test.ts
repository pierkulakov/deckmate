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
        const press = await collapsedLargeDeck(page);
        await page.evaluate(`(() => {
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
        const restyles: number[] = [];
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
            for (const type of ['keyDown', 'keyUp']) await page.send('Input.dispatchKeyEvent', { type, key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
            await untilMotionReady(page, `!document.querySelector('.card-preview')`);
            await waitForLayout(page.evaluate, '.catalog-results, [data-virtual-card-cell]');
            closed = await page.evaluate(state) as CellState;
          });
          restyles.push(...events.filter(event => event.name === 'UpdateLayoutTree').map(event => event.args?.elementCount ?? 0));
          return { before, open, closed };
        };
        // At the top of the deck: a card in the middle of the widest lane's second row lands at least a row lower.
        const top = await openAndClose(`(() => {
          const lane = [...document.querySelectorAll('[data-virtual-card-grid]')].sort((a, b) => b.children.length - a.children.length)[0];
          const columns = Number(lane.dataset.cardWindow.split(':')[2]);
          return lane.querySelectorAll('[data-virtual-card-cell]')[columns + Math.floor(columns / 2)];
        })()`);
        // Past the header: the card under the middle of the scrollport.
        await page.send('Input.dispatchMouseEvent', { type: 'mouseWheel', ...top.before.point, deltaX: 0, deltaY: 700 });
        await untilMotionReady(page, `document.querySelector('.workspace-main').scrollTop >= 700`);
        await waitForLayout(page.evaluate, '.catalog-results, [data-virtual-card-cell]');
        const pinned = await openAndClose(`[...document.querySelectorAll('[data-virtual-card-cell]')].map(cell => ({ cell, box: cell.getBoundingClientRect() }))
          .filter(({ box }) => box.top > innerHeight / 2 - 163 && box.top <= innerHeight / 2).at(-1).cell`);
        const probe = await page.evaluate(`({ ...window.reflowProbe, tile: parseFloat(getComputedStyle(document.querySelector('[data-virtual-card-grid]')).getPropertyValue('--tile-width')),
          workspace: document.querySelectorAll('.workspace-main *').length,
          left: document.querySelectorAll('[data-card-layout-moving], [data-card-reflow], .is-landing').length })`) as { shifts: number[]; sideways: number; heights: number[]; narrowest: number; moving: number;
          travels: number; jump: number; arrived: number; tile: number; workspace: number; left: number };
        const detail = JSON.stringify({ top, pinned, probe, restyles: Math.max(0, ...restyles) });
        for (const { before, open, closed } of [top, pinned]) {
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
        expect(Math.max(0, ...restyles), detail).toBeLessThan(probe.workspace / 2);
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
      type Row = { id: string; top: number };
      const firstRow = () => page.evaluate(`(() => {
        const header = document.querySelector('.deck-open-toolbar').getBoundingClientRect().bottom;
        const cell = [...document.querySelectorAll('[data-virtual-card-cell]')].find(cell => cell.getBoundingClientRect().bottom > header + 4);
        return { id: cell.dataset.virtualCardCell, top: cell.getBoundingClientRect().top };
      })()`) as Promise<Row>;
      const topOf = (id: string) => page.callFunction(`id => document.querySelector('[data-virtual-card-cell="' + CSS.escape(id) + '"]')?.getBoundingClientRect().top ?? null`, id) as Promise<number | null>;
      const opening = await firstRow();
      await press(await page.evaluate(`(() => { const box = document.querySelector('.deck-action-rail button').getBoundingClientRect(); return { x: box.x + box.width / 2, y: box.y + box.height / 2 }; })()`));
      await untilMotionReady(page, `document.querySelector('.card-composer')`);
      await waitForLayout(page.evaluate, '.catalog-results, [data-virtual-card-cell]');
      expect(Math.abs((await topOf(opening.id) ?? Infinity) - opening.top), 'after New Card opened').toBeLessThanOrEqual(1);
      const closing = await firstRow();
      for (const type of ['keyDown', 'keyUp']) await page.send('Input.dispatchKeyEvent', { type, key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
      await untilMotionReady(page, `!document.querySelector('.card-composer')`);
      await waitForLayout(page.evaluate, '.catalog-results, [data-virtual-card-cell]');
      expect(Math.abs((await topOf(closing.id) ?? Infinity) - closing.top), 'after New Card closed').toBeLessThanOrEqual(1);
      expect(page.consoleErrors).toEqual([]);
    } finally { await page.close(); }
  }, 30_000);
});
