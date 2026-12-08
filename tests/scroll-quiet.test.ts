import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { openHeadlessBrowser, type HeadlessPage } from '../tools/headless-browser.ts';
import { requireBrowser } from './browser-environment.ts';
import { browserFixtureUrl } from './browser-fixture.ts';
import { waitForLayout } from './browser-layout.ts';
import { untilMotionReady } from './helpers/motion-sampling.ts';

const browserPath = requireBrowser();
const port = `document.querySelector('.workspace-main')`;
const hover = '.deck-card-space:is(:hover, [data-card-hovered])';
type Point = { x: number; y: number };

describe.skipIf(!browserPath)('open-deck scroll input (browser)', () => {
  let page: HeadlessPage;
  beforeEach(async () => { page = await openHeadlessBrowser({ width: 1440, height: 900, scale: 1 }); });
  afterEach(async () => { await page?.close(); });
  async function openDeck() {
    await page.send('Page.navigate', { url: browserFixtureUrl('initial-load') + '?view=deck&catalogSource=sandbox&deck=world&order=title&large=1&parallel=1' });
    await untilMotionReady(page, `document.querySelector('.first-screen[data-state="ready"] .deck-card-open')`);
    await waitForLayout(page.evaluate, '.catalog-results');
  }

  const firstPoint = (): Promise<Point> => page.evaluate(`(() => {
    const r = document.querySelector('.deck-card-open').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + 20 };
  })()`);
  const mouse = (type: string, point: Point, args = {}) => page.send('Input.dispatchMouseEvent', { type, ...point, ...args });

  it('keeps tiles quiet under a stationary mouse until its first move', async () => {
    await openDeck();
    const point = await firstPoint();
    await mouse('mouseMoved', point);
    await untilMotionReady(page, `document.querySelector('.deck-card-space[data-card-hovered]')`);
    await waitForLayout(page.evaluate, '.catalog-results');
    await page.evaluate(`(() => {
      const events = window.tileEvents = { pointerenter: 0, pointerleave: 0, pointermove: 0 };
      for (const type of Object.keys(events)) document.addEventListener(type, e => {
        if (type === 'pointermove' || e.target.matches?.('.deck-card-space')) events[type]++;
      }, true);
    })()`);
    for (let step = 0; step < 14; step++) await mouse('mouseWheel', point, { deltaX: 0, deltaY: 100 });
    await untilMotionReady(page, `${port}.scrollTop >= 1400`);
    expect(await page.evaluate(`({ ...tileEvents, hovered: document.querySelectorAll('${hover}').length })`))
      .toEqual({ pointerenter: 0, pointerleave: 1, pointermove: 0, hovered: 0 });
    await mouse('mouseMoved', { x: point.x + 1, y: point.y });
    await untilMotionReady(page, `document.elementFromPoint(${point.x + 1}, ${point.y})?.closest('.deck-card-space[data-card-hovered]:hover')`);
  });

  it('opens the tile that a wheel step brought under the unmoved pointer when it is pressed while tiles are quiet', async () => {
    await openDeck();
    const point = await firstPoint();
    await mouse('mouseMoved', point);
    await untilMotionReady(page, `document.querySelector('.deck-card-space[data-card-hovered]')`);
    // The quiet time is read when it starts: a long one keeps the press inside it however slowly input arrives.
    await page.evaluate(`document.documentElement.style.setProperty('--motion-feedback', '3s')`);
    const row = await page.evaluate(`(() => {
      const first = document.querySelector('.deck-card-space'), box = first.getBoundingClientRect();
      const next = [...document.querySelectorAll('.deck-card-space')].find(el => el.getBoundingClientRect().top > box.top + 1);
      return { step: next.getBoundingClientRect().top - box.top, top: ${port}.scrollTop };
    })()`);
    await mouse('mouseWheel', point, { deltaX: 0, deltaY: row.step });
    await untilMotionReady(page, `${port}.scrollTop === ${row.top + row.step} && ${port}.hasAttribute('data-scrolling')`);
    await page.evaluate(`document.documentElement.style.removeProperty('--motion-feedback')`);
    // Hit testing skips quiet tiles, so the tile under the pointer is found by its box.
    const id = await page.evaluate(`[...document.querySelectorAll('.deck-card-space')].find(el => {
      const box = el.getBoundingClientRect();
      return box.left <= ${point.x} && ${point.x} <= box.right && box.top <= ${point.y} && ${point.y} <= box.bottom;
    })?.dataset.cardId`);
    expect(id).toBeTruthy();
    expect(await page.evaluate(`${port}.hasAttribute('data-scrolling')`)).toBe(true);
    for (const type of ['mousePressed', 'mouseReleased']) await mouse(type, point, { button: 'left', clickCount: 1 });
    await untilMotionReady(page, `document.querySelector('aside.card-preview') && new URLSearchParams(location.search).get('card') === ${JSON.stringify(id)}`);
    expect(await page.evaluate(`${port}.hasAttribute('data-scrolling')`)).toBe(false);
  });

  it('keeps tiles quiet under the wheel while the deck search has focus', async () => {
    await openDeck();
    const point = await firstPoint();
    await mouse('mouseMoved', point);
    await untilMotionReady(page, `document.querySelector('.deck-card-space[data-card-hovered]')`);
    await page.evaluate(`(() => {
      document.querySelector('.deck-toolbar-search input').focus({ preventScroll: true });
      window.tileEnters = 0;
      document.addEventListener('pointerenter', e => { if (e.target.matches?.('.deck-card-space')) tileEnters++; }, true);
    })()`);
    for (let step = 0; step < 14; step++) await mouse('mouseWheel', point, { deltaX: 0, deltaY: 100 });
    await untilMotionReady(page, `${port}.scrollTop >= 1400`);
    expect(await page.evaluate(`({ enters: tileEnters, hovered: document.querySelectorAll('${hover}').length,
      focused: document.activeElement === document.querySelector('.deck-toolbar-search input') })`)).toEqual({ enters: 0, hovered: 0, focused: true });
  });

  it('opens the new tile under the unmoved pointer immediately after a programmatic scroll', async () => {
    await openDeck();
    const point = await firstPoint();
    await mouse('mouseMoved', point);
    const id = await page.evaluate(`(async () => {
      const first = document.querySelector('.deck-card-space'), box = first.getBoundingClientRect();
      const next = [...document.querySelectorAll('.deck-card-space')].find(el => el.getBoundingClientRect().top > box.top + 1);
      const main = ${port}, scrolled = new Promise(resolve => main.addEventListener('scroll', resolve, { once: true }));
      main.scrollTop += next.getBoundingClientRect().top - box.top;
      await scrolled; return next.dataset.cardId;
    })()`);
    expect(await page.evaluate(`document.elementFromPoint(${point.x}, ${point.y})?.closest('.deck-card-space')?.dataset.cardId`)).toBe(id);
    for (const type of ['mousePressed', 'mouseReleased']) await mouse(type, point, { button: 'left', clickCount: 1 });
    await untilMotionReady(page, `document.querySelector('aside.card-preview') && new URLSearchParams(location.search).get('card') === ${JSON.stringify(id)}`);
  });

  it('takes every part of a quiet tile out of hit testing, including a settings control that is shown', async () => {
    await openDeck();
    const point = await firstPoint();
    await mouse('mouseMoved', point);
    await untilMotionReady(page, `document.querySelector('.deck-card-space[data-card-hovered]')`);
    await page.evaluate(`document.documentElement.style.setProperty('--motion-feedback', '3s')`);
    await page.evaluate(`document.querySelector('.deck-card-space:has(.deck-card-settings) .deck-card-open').focus({ preventScroll: true })`);
    const live = `[...document.querySelectorAll('.deck-card-space, .deck-card-space *')].filter(el => getComputedStyle(el).pointerEvents !== 'none').length`;
    expect(await page.evaluate(`getComputedStyle(document.querySelector('.deck-card-space:focus-within .deck-card-settings')).pointerEvents`)).toBe('auto');
    await mouse('mouseWheel', point, { deltaX: 0, deltaY: 100 });
    await untilMotionReady(page, `${port}.hasAttribute('data-scrolling')`);
    expect(await page.evaluate(live)).toBe(0);
    await page.evaluate(`document.documentElement.style.removeProperty('--motion-feedback')`);
  });

  it('quiets native page steps until idle, but not field input or a step beyond the edge', async () => {
    await openDeck();
    const key = async (key: string, code: number) => {
      for (const type of ['keyDown', 'keyUp']) await page.send('Input.dispatchKeyEvent', { type, key, code: key, windowsVirtualKeyCode: code });
    };
    const muted = `${port}.hasAttribute('data-scrolling')`;
    await page.evaluate(`document.querySelector('.deck-toolbar-search input').focus({ preventScroll: true })`);
    await key('ArrowDown', 40);
    expect(await page.evaluate(muted)).toBe(false);
    await page.evaluate(`${port}.focus({ preventScroll: true })`);
    await key('PageUp', 33);
    expect(await page.evaluate(muted)).toBe(false);
    await key('PageDown', 34);
    await untilMotionReady(page, `${muted} && ${port}.scrollTop > 0`);
    expect(await page.evaluate(`getComputedStyle(document.querySelector('.deck-toolbar-search input')).pointerEvents`)).toBe('auto');
    await untilMotionReady(page, `!${muted}`);
    expect(await page.evaluate(`getComputedStyle(document.querySelector('.deck-card-open')).pointerEvents`)).toBe('auto');
  });

  it('keeps the card drag and its drop target live while wheeling', async () => {
    await page.send('Emulation.setDeviceMetricsOverride', { width: 800, height: 650, deviceScaleFactor: 1, mobile: false });
    await page.send('Page.navigate', { url: browserFixtureUrl('card-drag-layout') });
    const ferry = '[data-card-id="card:ferry"]', low = '.catalog-card-group[aria-label="Low"]';
    await untilMotionReady(page, `document.querySelector('${ferry}[data-card-transfer-enabled]') && document.querySelector('.card-preview')`);
    await waitForLayout(page.evaluate, '.catalog-results');
    const start = await page.evaluate(`(() => { const r = document.querySelector('${ferry} .deck-card-open').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + 20 }; })()`);
    await mouse('mouseMoved', start);
    await mouse('mousePressed', start, { button: 'left', buttons: 1, clickCount: 1 });
    const drag = { x: start.x + 12, y: start.y };
    await mouse('mouseMoved', drag, { buttons: 1 });
    await untilMotionReady(page, `document.querySelector('.is-card-pointer-transfer')`);
    // 2026-12-07: during a transfer the lanes panel and the dock lie over most of the list, and a wheel over them is
    // theirs. A wheel sent while they arrive lands on the list or on a panel by chance; a person wheels over the cards,
    // so the pointer first moves to the strip of the list that both settled panels leave clear.
    const surfaces = `[...document.querySelectorAll('.card-group-drop-panel, .card-transfer-targets')]`;
    await untilMotionReady(page, `${surfaces}.length === 2 && !${surfaces}.some(surface => surface.getAnimations().some(animation => animation.playState === 'running'))`);
    const over = await page.evaluate(`(() => {
      const list = document.querySelector('.catalog-results').getBoundingClientRect(), lanes = document.querySelector('.card-group-drop-panel').getBoundingClientRect();
      return { x: (list.left + lanes.left) / 2, y: (lanes.top + lanes.bottom) / 2 };
    })()`);
    expect(await page.evaluate(`(() => { const under = document.elementFromPoint(${over.x}, ${over.y});
      return Boolean(under?.closest('.catalog-results')) && !under.closest('.card-group-drop-panel, .card-transfer-targets'); })()`)).toBe(true);
    await mouse('mouseMoved', over, { buttons: 1 });
    const top = await page.evaluate(`${port}.scrollTop`);
    await mouse('mouseWheel', over, { deltaX: 0, deltaY: 100, buttons: 1 });
    await untilMotionReady(page, `${port}.scrollTop > ${top}`);
    expect(await page.evaluate(`${port}.hasAttribute('data-scrolling')`)).toBe(false);
    await page.evaluate(`document.querySelector('${low}').scrollIntoView({ block: 'end', behavior: 'instant' })`);
    const end = await page.evaluate(`(() => { const r = document.querySelector('${low}').getBoundingClientRect(); return { x:r.right - 24, y:r.bottom - 12 }; })()`);
    await mouse('mouseMoved', end, { buttons: 1 });
    await untilMotionReady(page, `document.querySelector('${low}.is-drop-over')`);
    await mouse('mouseReleased', end, { button: 'left', clickCount: 1 });
    await untilMotionReady(page, `document.querySelector('${low} ${ferry}') && !document.querySelector('.is-card-pointer-transfer')`);
  });

  it('leaves a wheel step inside the reader with the reader', async () => {
    await page.send('Page.navigate', { url: browserFixtureUrl('card-scale') + '?view=deck&deck=audio&catalogSource=sandbox&card=card:scale-1&many=1&long=1' });
    const reader = `document.querySelector('.card-preview-panels')`;
    // 2026-12-07: the reader is laid out, and already scrolls, behind the opening scene, which keeps the board inert; a
    // wheel sent before the scene lifts reaches no scroller and is gone. A person wheels the reader once it is shown.
    await untilMotionReady(page, `document.querySelector('.first-screen[data-state="ready"]') && ${reader}?.scrollHeight > ${reader}?.clientHeight`);
    await waitForLayout(page.evaluate, '.card-preview-panels');
    const point = await page.evaluate(`(() => { const b = ${reader}.getBoundingClientRect(); return { x:b.x + b.width / 2, y:b.y + b.height / 2 }; })()`);
    const top = await page.evaluate(`${port}.scrollTop`);
    await mouse('mouseMoved', point); await mouse('mouseWheel', point, { deltaX: 0, deltaY: 100 });
    await untilMotionReady(page, `${reader}.scrollTop > 0`);
    expect(await page.evaluate(`[${port}.scrollTop, ${port}.hasAttribute('data-scrolling')]`)).toEqual([top, false]);
  });
});
