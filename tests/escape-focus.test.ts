import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { openHeadlessBrowser, type HeadlessPage } from '../tools/layout-capture.ts';
import { browserFixtureUrl } from './browser-fixture.ts';
import { expectPageStateDuring, waitForLayout } from './browser-layout.ts';
import { requireBrowser } from './browser-environment.ts';

const browserPath = requireBrowser();
const delay = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
const tile = '.catalog-results [data-card-id="card:hero"]';
const face = tile + ' .deck-card-open';
const checkbox = tile + ' .catalog-card-checkbox';

describe.skipIf(!browserPath)('editor Escape restores quiet tile focus (browser)', () => {
  let page: HeadlessPage;
  async function until(expression: string) {
    const deadline = Date.now() + 10000;
    while (Date.now() < deadline) {
      if (await page.evaluate(expression)) return;
      await delay(40);
    }
    throw new Error('Timed out: ' + expression + '\n' + page.consoleErrors.join('\n'));
  }
  async function click(selector: string) {
    const point = await page.callFunction(`selector => {
      const element = document.querySelector(selector);
      element.scrollIntoView({ block: 'nearest' });
      const box = element.getBoundingClientRect();
      return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    }`, selector);
    for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) {
      await page.send('Input.dispatchMouseEvent', { type, ...point, button: type === 'mouseMoved' ? 'none' : 'left', clickCount: 1 });
    }
  }
  async function key(key: string, code = key) {
    const codes: Record<string, number> = { Escape: 27, Tab: 9, ' ': 32 };
    for (const type of ['keyDown', 'keyUp']) await page.send('Input.dispatchKeyEvent', { type, key, code, windowsVirtualKeyCode: codes[key] });
  }
  async function state() {
    return page.callFunction(`selector => {
      const space = document.querySelector(selector);
      const tile = space.querySelector('.deck-card');
      const face = space.querySelector('.deck-card-open');
      const checkbox = space.querySelector('.catalog-card-checkbox');
      const style = getComputedStyle(tile);
      return { focused: document.activeElement === face, focusVisible: face.matches(':focus-visible'),
        outlineStyle: style.outlineStyle, outlineWidth: style.outlineWidth,
        shadow: style.boxShadow, border: style.borderColor, checkbox: getComputedStyle(checkbox).opacity,
        checked: checkbox.checked, hovered: space.matches(':hover'), current: tile.classList.contains('is-selected') };
    }`, tile);
  }
  async function settleTile() {
    await page.callFunction(`async selector => {
      const card = document.querySelector(selector).querySelector('.deck-card');
      await Promise.all(card.getAnimations({ subtree: true }).map(animation => animation.finished.catch(() => {})));
    }`, tile);
  }
  async function render(theme: string, kind = 'task') {
    await page.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 1, y: 1 });
    await page.callFunction('selector => document.querySelector(selector)?.setAttribute("data-escape-focus-previous", "")', tile);
    await page.callFunction('options => window.heroReturnTest.render(options)', { theme, kind, withoutJourney: true });
    await until(`Boolean(document.querySelector('${face}')) && !document.querySelector('${tile}[data-escape-focus-previous]')`);
    await settleTile();
    return state();
  }
  async function edit() {
    await click(face);
    await until(`Boolean(document.querySelector('.card-title-edit:not(:disabled)'))`);
    await click('.card-title-edit');
    await until(`document.activeElement === document.querySelector('.card-edit-text')`);
  }
  async function expectQuietFocus(rest: Awaited<ReturnType<typeof state>>, current: boolean) {
    await until(`document.activeElement === document.querySelector('${face}') && !document.querySelector('.card-edit-text')`);
    // 2026-11-10: compare against the resting material, not "shadow: none" — the card's own depth must survive.
    await until(`getComputedStyle(document.querySelector('${checkbox}')).opacity === '0'`);
    await settleTile();
    expect(await state()).toEqual({ ...rest, focused: true, focusVisible: false, current });
  }

  beforeAll(async () => {
    page = await openHeadlessBrowser({ width: 1700, height: 1000, scale: 1 });
    await page.send('Emulation.setFocusEmulationEnabled', { enabled: true });
    await page.send('Page.navigate', { url: browserFixtureUrl('escape-focus') });
    await until('Boolean(window.heroReturnTest && document.querySelector(".catalog-results .deck-card-open"))');
  }, 90000);
  afterAll(async () => { await page?.close(); }, 20000);

  for (const theme of ['light', 'dark']) {
    it.each(['task', 'hero', 'doc'])(`${theme}: %s editor Escape and second Escape retain focus without mint/checkbox`, async kind => {
      const rest = await render(theme, kind);
      await edit();
      await key('Escape');
      await expectQuietFocus(rest, true);
      expect(await page.evaluate('Boolean(document.querySelector(".card-preview"))')).toBe(true);
      await key('Escape');
      await until('!document.querySelector(".card-preview")');
      await expectQuietFocus(rest, false);
    });

    // 2026-12-07: a changed editor locks the tiles until its draft is stashed; focus waits for the lock instead of body.
    it.each(['Escape', 'Cancel'])(`${theme}: %s from a changed editor returns quiet focus to the locked tile`, async exit => {
      await render(theme, 'task');
      await edit();
      await page.send('Input.insertText', { text: ' more' });
      await until(`document.querySelector('${face}').disabled`);
      if (exit === 'Escape') await key('Escape');
      else await click('.card-edit-link.is-cancel');
      await until(`!document.querySelector('.card-edit-text') && !document.querySelector('${face}').disabled`);
      await until(`document.activeElement === document.querySelector('${face}')`);
      expect(await page.evaluate(`document.querySelector('${face}').matches(':focus-visible')`)).toBe(false);
      await page.evaluate(`Object.keys(localStorage).filter(key => key.includes('draft')).forEach(key => localStorage.removeItem(key))`);
    });

    it(`${theme}: an editor opened by a link survives its card leaving the index`, async () => {
      await page.callFunction('options => window.heroReturnTest.render(options)', { theme, kind: 'task', withoutJourney: true, card: 'card:hero' });
      await until(`Boolean(document.querySelector('.card-title-edit:not(:disabled)'))`);
      await click('.card-title-edit');
      await until(`document.activeElement === document.querySelector('.card-edit-text')`);
      await page.send('Input.insertText', { text: ' typed line' });
      await page.evaluate('window.heroReturnTest.removeHero()');
      await until(`Boolean(document.querySelector('.card-preview-notice'))`);
      await expectPageStateDuring(page.evaluate, `document.querySelector('.card-edit-text')?.value.includes(' typed line') === true`, 300);
      await page.evaluate(`Object.keys(localStorage).filter(key => key.includes('draft')).forEach(key => localStorage.removeItem(key))`);
    });

    it(`${theme}: mouse cancel/close do not leave hover or a selection checkbox`, async () => {
      const rest = await render(theme);
      await edit();
      await click('.card-edit-link.is-cancel');
      await until(`!document.querySelector('.card-edit-text') && document.activeElement === document.querySelector('${face}')`);
      await click('.card-preview-tools button');
      await until('!document.querySelector(".card-preview")');
      await settleTile();
      const closed = await state();
      expect(closed).toMatchObject({ focused: true, current: false, checked: false, hovered: false, checkbox: '0', shadow: rest.shadow, border: rest.border });
    });

    it(`${theme}: mouse close directly from the editor restores the tile without mint/checkbox`, async () => {
      const rest = await render(theme);
      await edit();
      await click('.card-preview-tools button');
      await until(`!document.querySelector('.card-preview') && document.activeElement === document.querySelector('${face}')`);
      await settleTile();
      expect(await state()).toMatchObject({ focused: true, current: false, checked: false, hovered: false, checkbox: '0', shadow: rest.shadow, border: rest.border });
    });

    it(`${theme}: actual hover, checkbox focus and checked selection remain available`, async () => {
      await render(theme);
      await edit();
      await key('Escape');
      await until(`document.activeElement === document.querySelector('${face}')`);
      // The card opened a column beside the tiles; the pointer goes to the tile once it has travelled to its new place.
      await waitForLayout(page.evaluate, tile);
      const point = await page.callFunction(`selector => { const r = document.querySelector(selector).getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; }`, face);
      await page.send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...point });
      await until(`getComputedStyle(document.querySelector('${checkbox}')).opacity === '1'`);
      expect(await state()).toMatchObject({ hovered: true, checked: false });
      await page.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 1, y: 1 });
      await key('Tab');
      await page.callFunction('selector => document.querySelector(selector).focus()', checkbox);
      await until(`getComputedStyle(document.querySelector('${checkbox}')).opacity === '1'`);
      expect(await page.callFunction(`selector => document.activeElement === document.querySelector(selector) && document.activeElement.matches(':focus-visible')`, checkbox)).toBe(true);
      await key(' ', 'Space');
      await page.callFunction('selector => document.querySelector(selector).focus()', face);
      expect(await state()).toMatchObject({ checked: true, checkbox: '1', hovered: false });
      expect(await page.callFunction(`selector => { const tile = document.querySelector(selector).querySelector('.deck-card');
        const opener = tile.querySelector('.deck-card-open');
        return [getComputedStyle(tile).outlineWidth, getComputedStyle(tile).outlineOffset, getComputedStyle(opener).outlineStyle];
      }`, tile)).toEqual(['2px', '-2px', 'none']);
      expect(await page.evaluate(`Boolean(document.querySelector('${tile} .is-multi-selected'))`)).toBe(true);
    });
  }
});

describe.skipIf(!browserPath)('one Escape per layer (browser)', () => {
  let page: HeadlessPage;
  async function until(expression: string) {
    const deadline = Date.now() + 10000;
    while (Date.now() < deadline) {
      if (await page.evaluate(expression)) return;
      await delay(25);
    }
    throw new Error('Timed out: ' + expression + '\n' + page.consoleErrors.join('\n'));
  }
  async function key(key: string, code = key, modifiers = 0) {
    const codes: Record<string, number> = { Escape: 27, Tab: 9, Enter: 13, ArrowDown: 40, ArrowUp: 38, ArrowLeft: 37, ArrowRight: 39, PageDown: 34, O: 79, '?': 191 };
    let text: string | undefined;
    if (key === 'Enter') text = '\r';
    else if (key.length === 1) text = key;
    for (const type of ['keyDown', 'keyUp']) await page.send('Input.dispatchKeyEvent', { type, key, code, modifiers,
      windowsVirtualKeyCode: codes[key], text: type === 'keyDown' ? text : undefined });
  }
  async function tabsTo(selector: string) {
    for (let index = 0; index < 180; index++) {
      if (await page.callFunction('selector => document.activeElement.matches(selector)', selector)) return;
      await key('Tab');
    }
    throw new Error('Tab target not reached: ' + selector);
  }
  async function start(theme: string, width: number, options: object = {}) {
    await page?.close();
    page = await openHeadlessBrowser({ width, height: 900, scale: 1 });
    await page.send('Emulation.setFocusEmulationEnabled', { enabled: true });
    await page.send('Page.navigate', { url: browserFixtureUrl('escape-focus') });
    await until('Boolean(window.heroReturnTest && document.querySelector(".level-badge") && document.querySelector(".catalog-results .deck-card-open"))');
    await page.callFunction('selector => document.querySelector(selector).setAttribute("data-escape-focus-previous", "")', tile);
    await page.callFunction('options => window.heroReturnTest.render(options)', { theme, ...options });
    await until('!document.querySelector("[data-escape-focus-previous]") && Boolean(document.querySelector(".catalog-results .deck-card-open, .catalog-cover-settings"))');
    await page.evaluate('document.fonts.ready');
  }
  async function expectRestored(selector: string) {
    await until(`document.activeElement === document.querySelector(${JSON.stringify(selector)})`);
    expect(await page.evaluate('document.documentElement.hasAttribute("data-tab-focus")')).toBe(false);
  }
  // 2026-12-07: a layer its parent stops rendering stays mounted while its closed state plays; record that exit as it starts.
  async function recordExits(selectors: string[]) {
    await page.callFunction(`selectors => {
      const exits = window.escapeFocusExits = [];
      const observer = new MutationObserver(() => {
        for (const selector of selectors) for (const element of document.querySelectorAll(selector + '[data-state="closed"]')) {
          for (const animation of element.getAnimations()) if (!exits.includes(animation.animationName)) exits.push(animation.animationName);
        }
      });
      observer.observe(document.body, { subtree: true, attributes: true, attributeFilter: ['data-state'] });
    }`, selectors);
  }
  async function pauseDepartingTips() {
    // 2026-11-14: a distinct paused exit keeps Radix Presence mounted even after the entry animation finishes.
    await page.evaluate(`(() => {
      const style = document.createElement('style');
      style.textContent = '@keyframes escape-test-exit { to { opacity: 0; } }'
        + '.card-tag-tooltip[data-state="closed"], .journey-track-tip[data-state="closed"] { animation: escape-test-exit 1s paused; }';
      document.head.append(style);
    })()`);
  }
  afterAll(async () => { await page?.close(); }, 20000);

  it('releases a held Quick Capture draft to the keyboard without taking back newer focus', async () => {
    page = await openHeadlessBrowser({ width: 1440, height: 900, scale: 1 });
    await page.send('Emulation.setFocusEmulationEnabled', { enabled: true });
    await page.send('Page.navigate', { url: browserFixtureUrl('inbox-flows') });
    await until('Boolean(window.inboxTest)');
    await page.evaluate(`inboxTest.render('capture', {}); const next = document.createElement('input'); next.id = 'next-field'; document.body.append(next);
      const style = document.createElement('style'); style.textContent = '.quick-capture-panel[data-state="closed"] { animation-play-state: paused; }'; document.head.append(style);`);
    await until(`Boolean(document.querySelector('.quick-capture-trigger'))`);
    await page.evaluate(`document.querySelector('.quick-capture-trigger').click()`);
    await until(`document.activeElement.matches('.quick-capture-input:not(:disabled)')`);
    await page.send('Input.insertText', { text: 'Kept draft' });
    await until(`!document.querySelector('.quick-capture-footer button').disabled`);
    await key('Escape');
    await until(`Boolean(document.querySelector('.quick-capture-panel[data-state="closed"]'))`);
    await key('x', 'KeyX'); await key('Enter');
    expect(await page.evaluate(`inboxTest.actions`)).toEqual([]);
    expect(await page.evaluate(`document.activeElement.closest('.quick-capture-panel') === null`)).toBe(true);
    await page.evaluate(`document.getElementById('next-field').focus(); document.querySelector('.quick-capture-panel').getAnimations().forEach(a => a.finish())`);
    await until(`!document.querySelector('.quick-capture-panel')`);
    await expectPageStateDuring(page.evaluate, `document.activeElement.id === 'next-field'`, 100);
    await page.evaluate(`document.querySelector('.quick-capture-trigger').click()`);
    await until(`document.activeElement.matches('.quick-capture-input')`);
    expect(await page.evaluate(`document.activeElement.value`)).toBe('Kept draft');
  });

  it('closes Properties on a second Escape while its tag dialog is still leaving', async () => {
    await start('light', 1440, { kind: 'task' });
    await page.evaluate(`document.querySelector('${face}').click()`);
    const rail = '.card-preview-action-rail button[aria-controls$="-properties"]';
    await until(`Boolean(document.querySelector('${rail}'))`);
    await page.evaluate(`const rail = document.querySelector('${rail}'); rail.focus(); rail.click();`);
    await until(`Boolean(document.querySelector('.card-tag-open'))`);
    await page.evaluate(`document.documentElement.style.setProperty('--motion-exit', '3s'); document.querySelector('.card-tag-open').click()`);
    await until(`document.activeElement.closest('.tag-picker-dialog') !== null`);
    await key('Escape');
    await until(`Boolean(document.querySelector('.tag-picker-dialog[data-state="closed"]'))`);
    expect(await page.evaluate(`document.querySelector('${rail}').getAttribute('aria-pressed')`)).toBe('true');
    await key('Escape');
    await until(`document.activeElement === document.querySelector('${rail}') && document.activeElement.getAttribute('aria-pressed') === 'false'`);
  });

  it('leaves the next field focused when a document preview finishes closing', async () => {
    await page?.close();
    page = await openHeadlessBrowser({ width: 1440, height: 900, scale: 1 });
    await page.send('Emulation.setFocusEmulationEnabled', { enabled: true });
    await page.send('Page.navigate', { url: browserFixtureUrl('vision-chrome') + '?mode=document' });
    await until(`Boolean(document.querySelector('#document-opener'))`);
    await page.evaluate(`const next = document.createElement('input'); next.id = 'next-field'; document.body.append(next);
      document.documentElement.style.setProperty('--motion-exit-quick', '3s');
      document.querySelector('#document-opener').focus(); document.activeElement.click()`);
    await until(`Boolean(document.querySelector('.document-preview-article h1'))`);
    await page.evaluate(`Promise.all(document.querySelector('.document-preview-pane').getAnimations().map(a => a.finished)).then(() => true)`);
    await key('Escape');
    await until(`Boolean(document.querySelector('.document-preview-pane[data-state="closed"]'))`);
    await page.evaluate(`document.querySelector('#next-field').focus(); document.querySelector('.document-preview-pane').getAnimations().forEach(a => a.finish())`);
    await until(`!document.querySelector('.document-preview-pane')`);
    await expectPageStateDuring(page.evaluate, `document.activeElement.id === 'next-field'`, 100);
    await page.send('Input.insertText', { text: 'New field' });
    expect(await page.evaluate(`document.querySelector('#next-field').value`)).toBe('New field');
  });

  it('a new phone panel keeps focus across the previous panel’s return frame', async () => {
    await start('dark', 375, { kind: 'task', card: 'card:hero' });
    await until(`Boolean(document.querySelector('.card-preview-action-rail'))`);
    const properties = '.card-preview-action-rail button[aria-controls$="-properties"]';
    const history = '.card-preview-action-rail button[aria-controls$="-history"]';
    await page.evaluate(`document.querySelector('${properties}').focus(); document.activeElement.click()`);
    await until(`document.activeElement.matches('.card-properties-slot[id$="-properties"]')`);
    await page.evaluate(`document.activeElement.querySelector('.card-panel-head button').click();
      document.querySelector('${history}').focus(); document.activeElement.click()`);
    await until(`document.activeElement.matches('.card-related-slot[id$="-history"]')`);
    await expectPageStateDuring(page.evaluate, `document.activeElement.matches('.card-related-slot[id$="-history"]')`, 100);
  });

  it.each(['removal', 'journey'])('retains the %s dialog and its content until its exit completes', async kind => {
    await start('light', 1440, { card: 'card:hero' });
    await until(`document.activeElement.matches('.card-preview-title')`);
    const dialog = `.card-${kind}-dialog`;
    await page.evaluate(`document.documentElement.style.setProperty('--motion-exit', '3s')`);
    if (kind === 'removal') await key('Backspace');
    else {
      await page.evaluate(`document.querySelector('.journey-track-title-button').focus()`);
      await key('Enter');
      await until(`Boolean(document.querySelector('.journey-track-menu-open'))`);
      await page.evaluate(`document.querySelector('.journey-track-menu-open').click()`);
    }
    await until(`Boolean(document.activeElement.closest('${dialog}'))`);
    const text = await page.evaluate(`document.querySelector('${dialog}').textContent`);
    // 2026-12-07: a layer closed during its entrance leaves from where it stands, which may be at once; this checks a full exit.
    await page.evaluate(`Promise.all(document.querySelector('${dialog}').getAnimations().map(animation => animation.finished))`);
    await key('Escape');
    await until(`Boolean(document.querySelector('${dialog}[data-state="closed"]'))`);
    expect(await page.evaluate(`(() => { const el = document.querySelector('${dialog}'); return [el.inert, el.getAnimations().length > 0, el.textContent]; })()`)).toEqual([true, true, text]);
    await page.evaluate(`document.querySelectorAll('${dialog},.card-journey-overlay').forEach(el => el.getAnimations().forEach(a => a.finish()))`);
    const returnTarget = kind === 'removal' ? '.card-preview-title' : '.journey-track-title-button';
    await until(`!document.querySelector('${dialog}') && document.activeElement.matches('${returnTarget}')`);
  });

  for (const theme of ['light', 'dark']) for (const width of [1440, 375]) {
    it(`${theme}/${width}: F01 Level closes alone above a deck and an open card`, async () => {
      await start(theme, width);
      await pauseDepartingTips();
      await tabsTo('.level-badge'); await key('Enter');
      await until('document.activeElement.matches("#level-panel h2")');
      await key('Escape');
      await until('!document.querySelector("#level-panel")');
      await expectRestored('.level-badge');
      expect(await page.evaluate('new URL(location.href).searchParams.get("deck")')).toBe('mixed');
      // 2026-11-13: the compact card is a full-screen focus scope; Level remains a separate header layer on desktop.
      if (width === 1440) {
        await tabsTo(face); await key('Enter');
        await until('Boolean(document.querySelector(".card-preview"))');
        await tabsTo('.level-badge'); await key('Enter');
        await until('document.activeElement.matches("#level-panel h2")');
        const card = await page.evaluate('new URL(location.href).searchParams.get("card")');
        await key('Escape');
        await until('!document.querySelector("#level-panel")');
        await expectRestored('.level-badge');
        expect(await page.evaluate('new URL(location.href).searchParams.get("card")')).toBe(card);
        expect(await page.evaluate('Boolean(document.querySelector(".card-preview"))')).toBe(true);
      }
    });

    it.each(['input', '.global-search-pill'])(`${theme}/${width}: F09 search %s owns Escape before Level`, async target => {
      await start(theme, width);
      await tabsTo('.level-badge'); await key('Enter');
      await until('document.activeElement.matches("#level-panel h2")');
      if (width === 375) { await tabsTo('.global-search-trigger'); await key('Enter'); }
      else await tabsTo('.global-search input');
      await until('document.activeElement.matches(".global-search input")');
      await page.send('Input.insertText', { text: 'kind:hero Test' });
      await until('Boolean(document.querySelector(".global-search-row"))');
      await tabsTo('.global-search ' + target);
      expect(await page.evaluate('Boolean(document.querySelector("#level-panel"))')).toBe(true);
      await key('Escape');
      await until('!document.querySelector(".global-search-pop")');
      expect(await page.evaluate('Boolean(document.querySelector("#level-panel"))')).toBe(true);
      await expectRestored(width === 375 ? '.global-search-trigger' : '.global-search input');
      expect(await page.evaluate('document.querySelector(".global-search input").value')).toBe('kind:hero Test');
      await key('Escape');
      await until('!document.querySelector("#level-panel")');
      await expectRestored('.level-badge');
      expect(await page.evaluate('new URL(location.href).searchParams.get("deck")')).toBe('mixed');
    });

    if (width === 1440) it(`${theme}/${width}: F10 the focused editor owns Escape before Level`, async () => {
      await start(theme, width, { kind: 'task', withoutJourney: true });
      await tabsTo('.level-badge'); await key('Enter');
      await until('document.activeElement.matches("#level-panel h2")');
      await tabsTo(face); await key('Enter');
      await until('Boolean(document.querySelector(".card-title-edit:not(:disabled)"))');
      await tabsTo('.card-title-edit'); await key('Enter');
      await until('document.activeElement.matches(".card-edit-text")');
      await key('Escape');
      await until('!document.querySelector(".card-edit-text")');
      expect(await page.evaluate('Boolean(document.querySelector("#level-panel"))')).toBe(true);
      await expectRestored(face);
      await key('Escape');
      await until('!document.querySelector("#level-panel")');
      await expectRestored('.level-badge');
      expect(await page.evaluate('Boolean(document.querySelector(".card-preview"))')).toBe(true);
    });

    if (width === 1440) it(`${theme}/${width}: arrows after a quiet Escape show the moved focus`, async () => {
      await start(theme, width, { family: true });
      await tabsTo(face); await key('Enter');
      await until('Boolean(document.querySelector(".card-preview"))');
      await key('Escape');
      await until('!document.querySelector(".card-preview")');
      await expectRestored(face);
      const arrow = await page.callFunction(`selector => {
        const own = document.querySelector(selector).closest('[data-card-id]').getBoundingClientRect();
        const others = [...document.querySelectorAll('.catalog-results [data-card-id]')].map(slot => slot.getBoundingClientRect())
          .filter(box => box.width && (box.x !== own.x || box.y !== own.y));
        if (others.some(box => box.x > own.right - 1 && Math.abs(box.y - own.y) < own.height)) return 'ArrowRight';
        if (others.some(box => box.right < own.x + 1 && Math.abs(box.y - own.y) < own.height)) return 'ArrowLeft';
        return others.some(box => box.y > own.bottom - 1) ? 'ArrowDown' : 'ArrowUp';
      }`, face);
      await key(arrow);
      await until(`document.activeElement.matches('.deck-card-open') && document.activeElement !== document.querySelector('${face}')`);
      expect(await page.evaluate('document.documentElement.hasAttribute("data-tab-focus") && document.activeElement.matches(":focus-visible")')).toBe(true);
    });

    if (width === 1440) it(`${theme}/${width}: a card arriving with a new scope keeps focus on its title`, async () => {
      await start(theme, width, { kind: 'task', withoutJourney: true });
      // A reader that has loaded once mounts in the navigation commit, before the scope moves focus.
      await page.evaluate(`document.querySelector('${face}').click()`);
      await until('document.activeElement.matches(".card-preview-title")');
      await key('Escape');
      await until('!document.querySelector(".card-preview")');
      await page.evaluate(`history.pushState(null, '', '?view=deck&catalogSource=sandbox&scope=all&card=card%3Ahero');
        window.dispatchEvent(new PopStateEvent('popstate', { state: history.state }))`);
      await until('document.activeElement.matches(".card-preview-title")');
      await expectPageStateDuring(page.evaluate, 'document.activeElement.matches(".card-preview-title")', 300);
      await key('Escape');
      await until('!document.querySelector(".card-preview") && !new URL(location.href).searchParams.get("card")');
    });

    if (width === 1440) it(`${theme}/${width}: Shift+O opens Ordering on its first control and Escape closes it alone`, async () => {
      await start(theme, width);
      await tabsTo(face);
      await key('O', 'KeyO', 8);
      await until('Boolean(document.activeElement.closest(".card-ordering-body"))');
      await key('Escape');
      await until('document.activeElement.matches("[aria-label=\\"Ordering\\"]") && !document.querySelector(".card-ordering-body")');
      expect(await page.evaluate('new URL(location.href).searchParams.get("deck")')).toBe('mixed');
    });

    if (width === 1440) it(`${theme}/${width}: collapsing the summary from the keyboard focuses Info`, async () => {
      await start(theme, width);
      await tabsTo('[data-deck-panel="info"]'); await key('Enter');
      await tabsTo('.deck-overview-collapse'); await key('Enter');
      await until('!document.querySelector(".deck-overview-collapse") && document.activeElement.matches("[data-deck-panel=\\"info\\"]")');
    });

    it(`${theme}/${width}: the shortcuts list scrolls from the keyboard`, async () => {
      await start(theme, width);
      await key('?', 'Slash', 8);
      await until('document.activeElement.matches(".shortcuts-panel")');
      await tabsTo('.shortcuts-panel-body');
      await key('PageDown');
      await until('document.querySelector(".shortcuts-panel-body").scrollTop > 0');
    });

    it(`${theme}/${width}: F02 deck settings restore the opening control`, async () => {
      await start(theme, width, { query: 'view=deck&catalogSource=sandbox' });
      await until('Boolean(document.querySelector(".catalog-cover-settings"))');
      await tabsTo('.catalog-cover-settings'); await key('Enter');
      await until('document.activeElement.matches(".deck-settings-dialog input")');
      await recordExits(['.deck-settings-dialog', '.deck-settings-overlay']);
      await key('Escape');
      await until('!document.querySelector(".deck-settings-dialog")');
      expect(await page.evaluate('window.escapeFocusExits.sort()')).toEqual(['backdrop-out', 'dialog-lift-out']);
      await expectRestored('.catalog-cover-settings');
      await key('Tab');
      expect(await page.evaluate('document.documentElement.hasAttribute("data-tab-focus") && document.activeElement !== document.body')).toBe(true);
    });

    it(`${theme}/${width}: F05 early Escape cancels cold help without closing the deck`, async () => {
      await start(theme, width);
      await tabsTo('[aria-label="Close deck"]');
      await page.send('Network.enable');
      await page.send('Network.setCacheDisabled', { cacheDisabled: true });
      await page.send('Network.emulateNetworkConditions', { offline: false, latency: 2000, downloadThroughput: -1, uploadThroughput: -1 });
      await key('?', 'Slash', 8);
      await expectPageStateDuring(page.evaluate, `!document.querySelector('.shortcuts-panel') && document.activeElement.matches('[aria-label="Close deck"]')`, 150);
      await key('Escape');
      await until('!document.querySelector(".shortcuts-panel")');
      await until('performance.getEntriesByType("resource").some(entry => /ShortcutsHelpContent-.*\\.js/.test(entry.name) && entry.responseEnd > 0)');
      await page.evaluate('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))');
      expect(await page.evaluate('Boolean(document.querySelector(".shortcuts-panel"))')).toBe(false);
      expect(await page.evaluate('new URL(location.href).searchParams.get("deck")')).toBe('mixed');
      await expectRestored('[aria-label="Close deck"]');
      await key('?', 'Slash', 8);
      await until('document.activeElement.matches(".shortcuts-panel")');
      expect(await page.evaluate(`Boolean(document.querySelector('.shortcuts-panel-body'))`)).toBe(true);
      await key('Escape');
      await until('!document.querySelector(".shortcuts-panel")');
      await expectRestored('[aria-label="Close deck"]');
    });

    it(`${theme}/${width}: F06 a departing tag tooltip cannot swallow Quick Settings Escape`, async () => {
      await start(theme, width, { tags: ['unlinked'] });
      await tabsTo(face); await key('Enter');
      await until('Boolean(document.querySelector(".card-preview .tag-badge-link"))');
      await pauseDepartingTips();
      // 2026-11-14: rapid Tab traversal can leave the tag before its tooltip commits.
      await tabsTo('.card-preview .tag-badge-link');
      await until('Boolean(document.querySelector(".card-tag-tooltip[data-state]:not([data-state=closed])"))');
      await tabsTo('.card-preview-owner-shortcut'); await key('Enter');
      await until('document.activeElement.matches(".deck-choice-search")');
      await key('A', 'KeyA'); await key('l', 'KeyL'); await key('e', 'KeyE'); await key('x', 'KeyX');
      await key('ArrowDown');
      await until('Boolean(document.querySelector(".card-tag-tooltip[data-state=closed]"))');
      await key('Escape');
      await until('!document.querySelector(".deck-picker-popover")');
      await expectRestored('.card-preview-owner-shortcut');
      expect(await page.evaluate('Boolean(document.querySelector(".card-preview"))')).toBe(true);
      expect(await page.evaluate('new URL(location.href).searchParams.get("deck")')).toBe('mixed');
    });
  }
});
