import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createBrowserSession } from './browser-session.ts';
import { requireBrowser } from './browser-environment.ts';
import { waitForLayout } from './browser-layout.ts';
import { browserFixtureUrl } from './browser-fixture.ts';

const browserPath = requireBrowser();
const delay = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

// 2026-11-09: exercise pointer transfer with the real Deck and trusted CDP mouse input.
describe.skipIf(!browserPath)('card drag layout (browser)', () => {
  const session = createBrowserSession({ attempts: 200 });
  const { send, evaluate } = session;
  const until = (expression: string, attempts = 200) => session.until(`Boolean(${expression})`, attempts);
  async function move(point: { x: number; y: number }, buttons: 0 | 1) {
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...point, button: buttons ? 'left' : 'none', buttons, pointerType: 'mouse' });
  }

  beforeAll(async () => {
    await session.open(browserPath!, { viewport: { width: 800, height: 850, scale: 1 }, extraArgs: ['--disable-features=OverlayScrollbar'] });
    await session.navigate('card-drag-layout', `Boolean(document.querySelector('.card-preview') && document.querySelector('[data-card-id="card:ferry"]'))`, 600);
    await waitForLayout(evaluate, '.card-preview, .catalog-card-group, .workspace-main');
  }, 90000);

  afterAll(async () => {
    await session.close();
  }, 20000);

  it('keeps CardPreview and every scroll ancestor stationary from High to the empty part of Low', async () => {
    const contentHeight = await evaluate(`document.querySelector('.workspace-main').scrollHeight`);
    await send('Emulation.setDeviceMetricsOverride', { width: 800, height: contentHeight + 20, deviceScaleFactor: 1, mobile: false });
    await until(`innerHeight === ${contentHeight + 20}`);
    await waitForLayout(evaluate, '.card-preview, .catalog-card-group, .workspace-main');
    const points = await evaluate(`(() => {
      const source = document.querySelector('[data-card-id="card:ferry"][data-card-transfer-enabled]').getBoundingClientRect();
      const low = document.querySelector('.catalog-card-group[aria-label="Low"]').getBoundingClientRect();
      return { start: { x: source.x + source.width / 2, y: source.y + source.height / 2 },
        end: { x: low.right - 24, y: low.bottom - 12 } };
    })()`);
    await evaluate(`(() => {
      const preview = document.querySelector('.card-preview');
      const initial = preview.getBoundingClientRect();
      const origins = [preview, document.querySelector('[data-card-id="card:ferry"]'), document.querySelector('.catalog-card-group[aria-label="Low"]')];
      const scrollers = new Set([document.scrollingElement]);
      for (const origin of origins) for (let node = origin?.parentElement; node; node = node.parentElement) scrollers.add(node);
      const scrollInitial = [...scrollers].map(element => [element, element?.scrollLeft ?? 0, element?.scrollTop ?? 0]);
      const recorder = window.dragLayoutRecorder = { maximum: 0, scrollMaximum: 0, initial: initial.toJSON(), worst: null, running: true,
        initialWorkspace: { width: document.querySelector('.workspace-main').clientWidth, gutter: getComputedStyle(document.querySelector('.workspace-main')).scrollbarGutter } };
      const sample = () => {
        if (!recorder.running) return;
        const box = preview.getBoundingClientRect();
        for (const key of ['left', 'top', 'width', 'height']) {
          const delta = Math.abs(box[key] - initial[key]);
          if (delta > recorder.maximum) { recorder.maximum = delta; recorder.worst = { key, before: initial[key], after: box[key] }; }
        }
        for (const [element, left, top] of scrollInitial) {
          if (!element) continue;
          recorder.scrollMaximum = Math.max(recorder.scrollMaximum, Math.abs(element.scrollLeft - left), Math.abs(element.scrollTop - top));
        }
        requestAnimationFrame(sample);
      };
      sample();
    })()`);
    await move(points.start, 0);
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', ...points.start, button: 'left', buttons: 1, clickCount: 1, pointerType: 'mouse' });
    for (let step = 1; step <= 16; step++) {
      await move({ x: points.start.x + (points.end.x - points.start.x) * step / 16,
        y: points.start.y + (points.end.y - points.start.y) * step / 16 }, 1);
      await delay(25);
    }
    await until(`document.querySelector('.catalog-card-group[aria-label="Low"]').classList.contains('is-drop-over')`);
    await waitForLayout(evaluate, '.card-preview, .catalog-card-group');
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...points.end, button: 'left', buttons: 0, clickCount: 1, pointerType: 'mouse' });
    await until(`document.querySelector('.catalog-card-group[aria-label="Low"] [data-card-id="card:ferry"]')`);
    await until(`!document.querySelector('.is-drop-over, .is-dragging')`);
    await waitForLayout(evaluate, '.card-preview, .catalog-card-group, .workspace-main');
    const result = await evaluate(`(() => { const recorder = window.dragLayoutRecorder; recorder.running = false;
      return { maximum: recorder.maximum, scrollMaximum: recorder.scrollMaximum, initial: recorder.initial, initialWorkspace: recorder.initialWorkspace, worst: recorder.worst,
        final: document.querySelector('.card-preview').getBoundingClientRect().toJSON(),
        workspace: { width: document.querySelector('.workspace-main').clientWidth, scrollWidth: document.querySelector('.workspace-main').scrollWidth,
          height: document.querySelector('.workspace-main').clientHeight, scrollHeight: document.querySelector('.workspace-main').scrollHeight } }; })()`);
    expect(result.workspace.scrollHeight, JSON.stringify(result)).toBeGreaterThan(result.workspace.height);
    expect(result.scrollMaximum, JSON.stringify(result)).toBeLessThanOrEqual(1);
    expect(result.maximum, JSON.stringify(result)).toBeLessThanOrEqual(1);
  }, 20000);

  it.each([false, true])('marks just the insertion row in manual order (windowed=%s)', async windowed => {
    await send('Emulation.setDeviceMetricsOverride', { width: windowed ? 1440 : 800, height: 1000, deviceScaleFactor: 1, mobile: false });
    await send('Page.navigate', { url: browserFixtureUrl('card-scale') + '?view=deck&catalogSource=sandbox&deck=audio&order=manual' + (windowed ? '&many=1' : '') });
    await until(`document.querySelector('.first-screen[data-state="ready"] .deck-card-order-slot')`);
    await waitForLayout(evaluate, '.catalog-results');
    const points = await evaluate(`(() => {
      const slots = [...document.querySelectorAll('.deck-card-order-slot')];
      const boxes = slots.map(slot => slot.getBoundingClientRect());
      const point = b => ({ x:b.x+b.width/2, y:b.y+b.height/2 });
      const row = slots.filter((_, i) => Math.abs(boxes[i].top-boxes[0].top)<1);
      return { start:point(boxes[0]), target:point(boxes[1]), row:row.map(s=>s.parentElement.dataset.virtualCardCell), total:slots.length,
        windowed: !!document.querySelector('[data-virtual-card-grid]') };
    })()`);
    expect(points.windowed).toBe(windowed);
    expect(points.row.length).toBeGreaterThan(1); expect(points.row.length).toBeLessThan(points.total);
    await move(points.start, 0);
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', ...points.start, button: 'left', buttons: 1, clickCount: 1 });
    try {
      await move({ x: points.start.x + 12, y: points.start.y }, 1);
      await until(`document.querySelector('.is-card-pointer-transfer')`);
      await move(points.target, 1);
      await until(`document.querySelector('[data-virtual-card-cell="${points.row[1]}"] .is-card-order-target')`);
      expect(await evaluate(`[...document.querySelectorAll('[data-order-shift]')].map(s=>[s.parentElement.dataset.virtualCardCell,s.dataset.orderShift])`))
        .toEqual(points.row.map((id: string, i: number) => [id, i === 0 ? 'before' : 'after']));
    } finally {
      await send('Input.dispatchKeyEvent', { type:'keyDown', key:'Escape', code:'Escape', windowsVirtualKeyCode:27 });
      await send('Input.dispatchMouseEvent', { type:'mouseReleased', ...points.target, button:'left', buttons:0, clickCount:1 });
      await send('Input.dispatchKeyEvent', { type:'keyUp', key:'Escape', code:'Escape', windowsVirtualKeyCode:27 });
    }
    await until(`!document.querySelector('[data-order-shift]')`);
  });

  // 2026-12-07: transfer gestures end with the gesture: a cancel holds until the button is up, the dock leaves the way
  // it rose, the band's bare metal opens its tile, and a finger scrolling over tiles never lifts one.
  async function openAudioDeck(width: number, height: number, mobile = false, extra = '') {
    await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile });
    await send('Page.navigate', { url: browserFixtureUrl('card-scale') + '?view=deck&catalogSource=sandbox&deck=audio' + extra });
    await until(`document.querySelector('.first-screen[data-state="ready"] [data-card-id="card:scale-2"] .deck-card-open')`);
    await waitForLayout(evaluate, '.catalog-results');
  }
  async function click(point: { x: number; y: number }) {
    await move(point, 0);
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', ...point, button: 'left', buttons: 1, clickCount: 1, pointerType: 'mouse' });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...point, button: 'left', buttons: 0, clickCount: 1, pointerType: 'mouse' });
  }
  async function escape() {
    await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
    await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
  }

  it('keeps a cancelled drag from opening its card on a late release and sinks the dock', async () => {
    await openAudioDeck(1440, 1000);
    const opener = `document.querySelector('[data-card-id="card:scale-2"] .deck-card-open')`;
    const start = await evaluate(`(() => { const box = ${opener}.getBoundingClientRect(); return { x: box.x + box.width / 2, y: box.y + box.height / 2 }; })()`);
    await evaluate(`(() => { window.dockExit = []; new MutationObserver(records => { for (const { target } of records)
      if (target.matches('.card-transfer-targets') && target.dataset.state === 'closed') window.dockExit.push(getComputedStyle(target).animationName);
    }).observe(document.body, { subtree: true, attributes: true, attributeFilter: ['data-state'] }); })()`);
    await move(start, 0);
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', ...start, button: 'left', buttons: 1, clickCount: 1, pointerType: 'mouse' });
    await move({ x: start.x + 40, y: start.y + 20 }, 1);
    await until(`document.querySelector('.card-transfer-targets[data-state="open"]')`);
    await escape();
    await until(`!document.querySelector('.is-card-transfer-active, .card-transfer-targets')`);
    expect(await evaluate('window.dockExit')).toEqual(['transfer-dock-sink']);
    await delay(600);
    await move(start, 1);
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...start, button: 'left', buttons: 0, clickCount: 1, pointerType: 'mouse' });
    await delay(300);
    expect(await evaluate(`${opener}.getAttribute('aria-pressed')`)).toBe('false');
    await click(start);
    await until(`${opener}.getAttribute('aria-pressed') === 'true'`);
  }, 20000);

  it('opens a tile from the bare metal of its band while the band controls keep their own hits', async () => {
    await openAudioDeck(1440, 1000);
    // A Task, then a Sub Card whose face sits under its affiliation strip.
    for (const id of ['card:scale-2', 'card:scale-1']) {
      const opener = `document.querySelector('[data-card-id="${id}"] .deck-card-open')`;
      // 2026-12-08: aria-pressed flips while the opened tile is still settling and the preview it brings in can give the
      // grid new columns; the band of the next tile is measured once the grid has come to rest.
      await waitForLayout(evaluate, '.catalog-results');
      const point = await evaluate(`(() => { const band = document.querySelector('[data-card-id="${id}"] .deck-card-band').getBoundingClientRect(); return { x: band.x + band.width / 2, y: band.bottom - 4 }; })()`);
      expect(await evaluate(`document.elementFromPoint(${point.x}, ${point.y}) === ${opener}`)).toBe(true);
      await click(point);
      await until(`${opener}.getAttribute('aria-pressed') === 'true'`);
      // The first card opens a column beside the tiles, and they travel to their new places before the next one is aimed at.
      await waitForLayout(evaluate, '.catalog-results, [data-card-id]');
    }
    expect(await evaluate(`(() => {
      const card = document.querySelector('[data-card-id="card:scale-2"]');
      const at = (element, dy = 0) => { const box = element.getBoundingClientRect(); return document.elementFromPoint(box.x + box.width / 2, dy ? box.bottom + dy : box.y + box.height / 2); };
      return [at(card.querySelector('.deck-card-metric')).closest('.deck-card-metric') !== null,
        at(card.querySelector('.deck-card-settings')).closest('.deck-card-settings') !== null,
        at(card.querySelector('.deck-card'), 3).closest('.deck-card') === null];
    })()`)).toEqual([true, true, true]);
  }, 20000);

  it('scrolls under a touch swipe without lifting a card, and a tap still opens one', async () => {
    await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 1 });
    try {
      await openAudioDeck(375, 812, true, '&many=1');
      await evaluate(`(() => { window.liftedByTouch = false; new MutationObserver(() => {
        if (document.querySelector('.is-card-transfer-active')) window.liftedByTouch = true;
      }).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] }); })()`);
      const scrollTop = `document.querySelector('.workspace-main').scrollTop`;
      const before = await evaluate(scrollTop);
      for (let swipe = 0; swipe < 2; swipe++) {
        const start = await evaluate(`(() => { const box = [...document.querySelectorAll('.deck-card-open')].map(button => button.getBoundingClientRect())
          .find(box => box.top > innerHeight / 2 && box.bottom < innerHeight - 20); return { x: box.x + box.width / 2, y: box.y + box.height / 2 }; })()`);
        await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [start] });
        for (let step = 1; step <= 12; step++) {
          await send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: start.x, y: start.y - step * 25 }] });
          await delay(16);
        }
        await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
        // 2026-12-08: a swipe can leave a fling running; the next touch is aimed at a tile measured after the page stops,
        // and a touch that stops a fling is taken as the stop rather than as a tap.
        await waitForLayout(evaluate, '.workspace-main');
      }
      expect(await evaluate(scrollTop)).toBeGreaterThan(before + 200);
      expect(await evaluate('window.liftedByTouch')).toBe(false);
      const tap = await evaluate(`(() => { const button = [...document.querySelectorAll('.deck-card-open')].find(button => { const box = button.getBoundingClientRect(); return box.top > 200 && box.bottom < innerHeight - 20; });
        button.dataset.tapped = 'true'; const box = button.getBoundingClientRect(); return { x: box.x + box.width / 2, y: box.y + box.height / 2 }; })()`);
      await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [tap] });
      await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await until(`document.querySelector('.deck-card-open[data-tapped]')?.getAttribute('aria-pressed') === 'true' || document.querySelector('.card-preview')`);
    } finally {
      await send('Emulation.setTouchEmulationEnabled', { enabled: false });
    }
  }, 30000);
});
