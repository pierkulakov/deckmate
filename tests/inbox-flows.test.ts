import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createBrowserSession } from './browser-session.ts';
import { requireBrowser } from './browser-environment.ts';
import { expectPageStateDuring, touchTargetPx, waitForLayout } from './browser-layout.ts';
const browserPath = requireBrowser();
const delay = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

// 2026-11-10: the Inbox contract touches real selects, checkboxes and covers; drive the fixture page over CDP
// like card-preview-quick-settings does, without writing project data or relying on dist/.
describe.skipIf(!browserPath)('Inbox flows (browser)', () => {
  const session = createBrowserSession();
  const { send, evaluate, callFunction, until } = session;
  let errors: string[] = [];
  async function click(selector: string) {
    await evaluate(`document.querySelector(${JSON.stringify(selector)}).click()`);
    await delay(60);
  }
  async function type(selector: string, text: string) {
    await callFunction(`(selector, text) => { const field = document.querySelector(selector);
      const prototype = field instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
      Object.getOwnPropertyDescriptor(prototype, 'value').set.call(field, text);
      field.dispatchEvent(new Event('input', { bubbles: true })); }`, selector, text);
    await delay(60);
  }
  async function key(key: string, code: number) {
    // 2026-11-10: native button activation needs Enter's text as well as keydown; React-only input handlers do not.
    for (const type of ['keyDown', 'keyUp']) await send('Input.dispatchKeyEvent', { type, key: key === 'Space' ? ' ' : key, code: key, windowsVirtualKeyCode: code,
      text: type === 'keyDown' && key === 'Enter' ? '\r' : undefined });
  }

  beforeAll(async () => {
    await session.open(browserPath!, { extraArgs: ['--disable-features=OverlayScrollbar'] });
    errors = session.errors;
    await session.navigate('inbox-flows', `Boolean(window.inboxTest && document.querySelector('.card-family-composer'))`, 600);
  }, 90000);

  afterAll(async () => {
    await session.close();
  }, 20000);

  it('creates a Sub Card with deckId null when no deck takes Tasks', async () => {
    await evaluate(`window.inboxTest.render('family', { decks: [{ id: 'deck:art', title: 'Concepts', kind: 'asset' }] })`);
    await until(`Boolean(document.querySelector('.card-family-composer-deck select option[value=""]'))`);
    expect(await evaluate(`document.querySelector('.card-family-composer-deck select option[value=""]').textContent`)).toBe('No deck (Unassigned)');
    expect(await evaluate(`document.querySelector('.card-family-composer-deck select').value`)).toBe('');
    expect(await evaluate(`document.querySelector('.card-family-composer-error') === null`)).toBe(true);
    await type('.card-family-composer-content textarea', 'Art pass\nDescribe the pass');
    await click('.card-family-composer footer button[type="submit"]');
    await until('window.inboxTest.actions.length === 1');
    expect(await evaluate('window.inboxTest.actions[0]')).toMatchObject({ action: 'create-card', deckId: null, kind: 'task', parentId: 'card:hero' });
    expect(await evaluate('window.inboxTest.created[0].deckId')).toBe('');
  });

  it('offers the Inbox by name as the automatic choice and lands the card in it', async () => {
    await evaluate(`window.inboxTest.render('family', { decks: [{ id: 'deck:art', title: 'Concepts', kind: 'asset' }, { id: 'deck:trips', title: 'Trips', kind: 'task' }], inboxDeckId: 'deck:trips', recent: [] })`);
    await until(`Boolean(document.querySelector('.card-family-composer-deck select option[value=""]'))`);
    expect(await evaluate(`document.querySelector('.card-family-composer-deck select option[value=""]').textContent`)).toBe('Auto: Inbox → Trips');
    expect(await evaluate(`document.querySelector('.card-family-composer-deck select').value`)).toBe('');
    await type('.card-family-composer-content textarea', 'Trips task');
    await click('.card-family-composer footer button[type="submit"]');
    await until('window.inboxTest.actions.length === 1');
    expect(await evaluate('window.inboxTest.actions[0]')).toMatchObject({ action: 'create-card', deckId: null, kind: 'task' });
    expect(await evaluate('window.inboxTest.created[0].deckId')).toBe('deck:trips');
  });

  it('prefers the last used deck over the automatic choice', async () => {
    await evaluate(`window.inboxTest.render('family', { decks: [{ id: 'deck:art', title: 'Concepts', kind: 'asset' }, { id: 'deck:trips', title: 'Trips', kind: 'task' }, { id: 'deck:sound', title: 'Sound', kind: 'task' }], inboxDeckId: 'deck:trips', recent: ['deck:sound'] })`);
    await until(`Boolean(document.querySelector('.card-family-composer-deck select'))`);
    expect(await evaluate(`document.querySelector('.card-family-composer-deck select').value`)).toBe('deck:sound');
  });

  it.each(['en', 'ru'])('explains each exceeded Sub Card limit while typing and preserves the corrected draft (%s)', async lang => {
    await evaluate(`window.inboxTest.render('family', { lang: '${lang}' })`);
    const field = '.card-family-composer-content textarea';
    const feedback = `(() => { const field = document.querySelector('${field}'); return document.getElementById(field.getAttribute('aria-describedby')).textContent; })()`;
    const label = lang === 'en' ? 'title' : 'название', body = lang === 'en' ? 'description' : 'описание';
    await until(`Boolean(document.querySelector('${field}'))`);
    await type(field, 'a'.repeat(1001) + '\nKeep these notes');
    expect(await evaluate(feedback)).toContain(label);
    expect((await evaluate(feedback)).replace(/[,\s]/gu, '')).toContain('1000');
    expect(await evaluate(`document.querySelector('${field}').ariaInvalid`)).toBe('true');
    await type(field, 'Title\n' + 'b'.repeat(200001));
    expect(await evaluate(feedback)).toContain(body);
    expect((await evaluate(feedback)).replace(/[,\s]/gu, '')).toContain('200000');
    expect(await evaluate(`document.querySelector('.card-family-composer button[type="submit"]').disabled`)).toBe(true);
    const title = 'a'.repeat(1000), markdown = 'b'.repeat(200000);
    await type(field, title + '\n' + markdown);
    expect(await evaluate(`document.querySelector('${field}').ariaInvalid`)).toBeNull();
    await click('.card-family-composer button[type="submit"]');
    expect(await evaluate('window.inboxTest.actions')).toMatchObject([{ title, markdown }]);
  });

  it('marks the Inbox deck cover with a labelled tray and leaves other covers clean', async () => {
    await evaluate(`window.inboxTest.render('cover', { inbox: true })`);
    await until(`Boolean(document.querySelector('.catalog-cover-kind-badge.is-inbox'))`);
    expect(await evaluate(`document.querySelector('.catalog-cover-kind-badge.is-inbox').getAttribute('aria-label')`)).toBe('Inbox: cards with no deck chosen go here');
    expect(await evaluate(`document.querySelector('.catalog-cover-kind-badge.is-inbox').getAttribute('title')`)).toBe('Inbox: cards with no deck chosen go here');
    expect(await evaluate(`document.querySelector('[data-deck-cover]').ariaLabel`)).toBe('Trips, Inbox');
    await evaluate(`window.inboxTest.render('cover', { inbox: false })`);
    await until(`!document.querySelector('.catalog-cover-kind-badge.is-inbox')`);
    expect(await evaluate(`document.querySelectorAll('.catalog-cover-kind-badge').length`)).toBe(1);
    expect(await evaluate(`document.querySelector('[data-deck-cover]').ariaLabel`)).toBe('Trips');
  });

  it('disables the Inbox checkbox for an Asset deck and keeps it live for a Task deck', async () => {
    await evaluate(`window.inboxTest.render('settings', { deckKind: 'asset' })`);
    await until(`Boolean(document.querySelector('.deck-settings-inbox input'))`);
    expect(await evaluate(`document.querySelector('.deck-settings-inbox input').disabled`)).toBe(true);
    expect(await evaluate(`document.querySelector('.deck-settings-inbox span').textContent`)).toBe('Inbox must take Tasks: Task or Mixed decks only');
    expect(await evaluate(`Boolean(document.querySelector('.deck-settings-more .deck-settings-inbox'))`)).toBe(false);
    await evaluate(`window.inboxTest.render('settings', { deckKind: 'task', inboxDeckId: 'deck:one' })`);
    await until(`document.querySelector('.deck-settings-inbox input')?.checked`);
    expect(await evaluate(`document.querySelector('.deck-settings-inbox input').disabled`)).toBe(false);
    expect(await evaluate(`document.querySelector('.deck-settings-inbox span').textContent`)).toBe('Cards with no deck selected go here. Applied when you save.');
    await click('.deck-settings-inbox input');
    expect(await evaluate('window.inboxTest.actions')).toEqual([]);
    await click('.deck-settings-form button[type="submit"]');
    await until('window.inboxTest.actions.length === 2');
    expect(await evaluate('window.inboxTest.actions[1]')).toMatchObject({ action: 'set-inbox-deck', deckId: null });
  });

  it.each([[375, 600], [1440, 900]])('keeps deck settings inside %i × %i and the color row stable', async (width, height) => {
    await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
    await evaluate(`window.inboxTest.render('settings', { deckKind: 'task', lang: 'ru' })`);
    await until(`Boolean(document.querySelector('.deck-settings-dialog'))`);
    expect(await evaluate(`document.querySelector('.deck-settings-dialog').classList.contains('dialog-panel')`)).toBe(true);
    expect(await evaluate(`document.querySelector('.deck-settings-picker').classList.contains('glass-panel')`)).toBe(true);
    const measure = `(() => { const dialog = document.querySelector('.deck-settings-dialog').getBoundingClientRect(); const row = document.querySelector('.deck-settings-color').getBoundingClientRect(); return { left: dialog.left, right: dialog.right, rowHeight: row.height, scrollWidth: document.querySelector('.deck-settings-dialog').scrollWidth, clientWidth: document.querySelector('.deck-settings-dialog').clientWidth }; })()`;
    // 2026-12-08: the dialog is measured at rest. A box read while the entrance still moves it comes out of
    // floating-point quads, a few hundred-thousandths of a pixel off the height it has once placed.
    await waitForLayout(evaluate, '.deck-settings-dialog');
    const before = await evaluate(measure);
    await click('.deck-settings-color-toggle input');
    const after = await evaluate(measure);
    expect(before.left).toBeGreaterThanOrEqual(0);
    expect(before.right).toBeLessThanOrEqual(width);
    expect(after.scrollWidth).toBe(after.clientWidth);
    expect(after.rowHeight).toBe(before.rowHeight);
    expect(after.rowHeight).toBe(28);
    expect(await evaluate(`(() => { const footer = document.querySelector('.deck-settings-modal-actions'); const layout = document.querySelector('.deck-settings-layout'); layout.scrollTop = layout.scrollHeight; const box = footer.getBoundingClientRect(); return layout.nextElementSibling === footer && box.bottom <= innerHeight && box.top >= 0 && getComputedStyle(document.querySelector('.deck-settings-picker-content')).overflowY === 'visible'; })()`)).toBe(true);
  });

  it.each([[375, 812], [1280, 800]])('keeps gallery and space-form overflow inside the workspace at %i × %i (D01, D02)', async (width, height) => {
    await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
    await evaluate(`window.inboxTest.render('gallery')`);
    await until(`document.querySelectorAll('.catalog-cover-item').length === 8 && !document.querySelector('.project-pulse-loading')`);
    const dimensions = `({ width: document.documentElement.scrollWidth, height: document.documentElement.scrollHeight })`;
    expect(await evaluate(dimensions)).toEqual({ width, height });
    await click('.deck-gallery-add');
    await until(`document.activeElement === document.querySelector('.space-preset-form input') && document.querySelector('.space-preset-form').getBoundingClientRect().top < innerHeight - 100`);
    expect(await evaluate(dimensions)).toEqual({ width, height });
    await evaluate(`window.scrollTo({ top: 10000, left: 10000, behavior: 'instant' })`);
    expect(await evaluate(`({ x: scrollX, y: scrollY })`)).toEqual({ x: 0, y: 0 });
    await key('Escape', 27);
    await until(`!document.querySelector('.space-preset-form') && document.activeElement.matches('.deck-gallery-add')`);
    await click('.deck-gallery-add');
    await click('.space-preset-option input[value="custom"]');
    await type('.space-custom-fields input', 'Unsaved space');
    await key('Escape', 27);
    // 2026-12-08: a popover that closes keeps showing its fields through its exit, so the draft is read throughout the
    // window together with the popover's own open state.
    await expectPageStateDuring(evaluate, `document.querySelector('.space-form-popover')?.dataset.state === 'open' && document.querySelector('.space-custom-fields input')?.value === 'Unsaved space'`, 100);
    expect(await evaluate(`document.querySelector('.space-custom-fields input')?.value`)).toBe('Unsaved space');
    expect(await evaluate(dimensions)).toEqual({ width, height });
  });

  it('opens Create space as a fixed dialog popover anchored to «+», creates a Custom space and returns focus on Escape', async () => {
    await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
    await evaluate(`window.inboxTest.render('gallery')`);
    await until(`document.querySelectorAll('.catalog-cover-item').length === 8 && !document.querySelector('.project-pulse-loading')`);
    const spacesTop = `document.querySelector('.catalog-spaces').getBoundingClientRect().top`;
    const topBefore = await evaluate(spacesTop);
    await click('.deck-gallery-add');
    await until(`Boolean(document.querySelector('.space-form-popover'))`);
    await waitForLayout(evaluate, '.space-form-popover');
    // A fixed dialog under the button: near the opener and out of the gallery flow, so the spaces list does not move.
    expect(await evaluate(`document.querySelector('.space-form-popover').getAttribute('role')`)).toBe('dialog');
    expect(await evaluate(`getComputedStyle(document.querySelector('.space-form-popover')).position`)).toBe('fixed');
    expect(await evaluate(`(() => { const pop = document.querySelector('.space-form-popover').getBoundingClientRect();
      const button = document.querySelector('.deck-gallery-add').getBoundingClientRect();
      return pop.top >= button.bottom && pop.left >= button.left - 1 && pop.left <= button.right; })()`)).toBe(true);
    expect(await evaluate(spacesTop)).toBe(topBefore);
    await click('.space-preset-option input[value="custom"]');
    await type('.space-custom-fields input', 'Launch pad');
    // 2026-12-07: the saved popover leaves through its closed state and keeps showing what was submitted while it does.
    await evaluate(`(() => { const seen = window.spaceExit = []; new MutationObserver(() => {
      const popover = document.querySelector('.space-form-popover[data-state="closed"]');
      if (popover && !seen.length) seen.push(popover.getAnimations().map(animation => animation.animationName).join(), popover.querySelector('.space-custom-fields input')?.value);
    }).observe(document.body, { subtree: true, attributes: true, attributeFilter: ['data-state'] }); })()`);
    await click('.space-preset-form button[type="submit"]');
    await until(`window.inboxTest.actions.length === 1`);
    expect(await evaluate('window.inboxTest.actions[0]')).toMatchObject({ action: 'create-space', title: 'Launch pad', kind: 'custom' });
    await until(`!document.querySelector('.space-form-popover')`);
    expect(await evaluate('window.spaceExit')).toEqual(['overlay-retreat', 'Launch pad']);
    await until(`Array.from(document.querySelectorAll('.catalog-space-heading h2 > button > span'), node => node.textContent).includes('Launch pad')`);
    await click('.deck-gallery-add');
    await until(`Boolean(document.querySelector('.space-form-popover'))`);
    await key('Escape', 27);
    await until(`!document.querySelector('.space-form-popover') && document.activeElement === document.querySelector('.deck-gallery-add')`);
  });

  it('shows the first-project action without a zero pulse in the mobile viewport (D03)', async () => {
    await send('Emulation.setDeviceMetricsOverride', { width: 375, height: 812, deviceScaleFactor: 1, mobile: false });
    await evaluate(`window.inboxTest.render('gallery', { empty: true, spaces: [] })`);
    await until(`document.querySelector('.deck-gallery')?.dataset.state === 'empty'`);
    expect(await evaluate(`(() => {
      const start = document.querySelector('.gallery-resolution:not([hidden])');
      const button = start.querySelector('button'), box = button.getBoundingClientRect();
      return { title: start.querySelector('h2').textContent, action: button.textContent,
        available: !button.disabled && box.top >= 0 && box.bottom <= innerHeight
          && button.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2)),
        pulse: Boolean(document.querySelector('.project-pulse')) };
    })()`)).toEqual({ title: 'Give your project a starting structure', action: 'Start from template', available: true, pulse: false });
    await click('.gallery-resolution:not([hidden]) button');
    expect(await evaluate('window.inboxTest.opened')).toEqual(['template']);
  });

  it('shows a clipped cover name on keyboard focus and hover, but not a short name (D09)', async () => {
    const title = 'Подготовка персонажей и предметов для первого релиза';
    await evaluate(`window.inboxTest.render('cover', { title: ${JSON.stringify(title)} })`);
    await until(`Boolean(document.querySelector('.catalog-deck-cover'))`);
    await evaluate('document.fonts.ready');
    await key('Tab', 9);
    await until(`Boolean(document.querySelector('[role="tooltip"]'))`);
    expect(await evaluate(`document.querySelector('[role="tooltip"]').textContent`)).toBe(title);
    await key('Escape', 27);
    await until(`!document.querySelector('[role="tooltip"]')`);
    const point = await evaluate(`(() => { const r = document.querySelector('.catalog-deck-cover').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...point });
    await until(`Boolean(document.querySelector('[role="tooltip"]'))`);
    expect(await evaluate(`document.querySelector('[role="tooltip"]').textContent`)).toBe(title);
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 1, y: 1 });
    await evaluate(`window.inboxTest.render('cover')`);
    await until(`document.querySelector('.catalog-cover-title')?.textContent === 'Trips'`);
    await key('Tab', 9);
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...point });
    // 2026-12-08: the absence of a hint counts only while the pointer is over the cover.
    await expectPageStateDuring(evaluate, `document.querySelector('.catalog-deck-cover').matches(':hover') && !document.querySelector('[role="tooltip"]')`, 450);
    expect(await evaluate(`Boolean(document.querySelector('[role="tooltip"]'))`)).toBe(false);
  });

  const spaces = [
    { id: 'space:one', title: 'Work', kind: 'custom', icon: 'layers' },
    { id: 'qa', title: 'QA', kind: 'custom', icon: 'layers' },
    { id: 'empty', title: 'Empty', kind: 'custom', icon: 'layers' },
  ];
  const spaceOrder = `Array.from(document.querySelectorAll('.catalog-space-heading h2 > button > span'), node => node.textContent)`;
  async function renderSpaces(options: Record<string, unknown> = {}) {
    await callFunction(`options => window.inboxTest.render('gallery', options)`, { spaces,
      decks: [
        { id: 'deck:w1', title: 'W1', kind: 'task', spaceId: 'space:one' },
        { id: 'deck:q1', title: 'Q1', kind: 'task', spaceId: 'qa' },
        { id: 'deck:e1', title: 'E1', kind: 'task', spaceId: 'empty' },
      ], ...options });
    const count = Array.isArray(options.spaces) ? options.spaces.length : spaces.length;
    // 2026-11-13: recovery surfaces share the space styling; only the list contains actual project spaces.
    await until(`document.querySelectorAll('.catalog-spaces .catalog-space').length === ${count} && !document.querySelector('.project-pulse-loading')`);
  }
  async function openSpaceMenu(id: string) {
    if (await evaluate(`Boolean(document.querySelector('.deck-space-menu'))`)) await key('Escape', 27);
    // 2026-12-07: the menu plays its exit before Radix unmounts it; the next menu opens after it.
    await until(`!document.querySelector('.deck-space-menu')`);
    await callFunction(`id => { const button = document.getElementById('space-' + id).closest('.catalog-space').querySelector('.catalog-space-actions button'); button.focus(); button.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerType: 'mouse', button: 0 })); }`, id);
    await until(`Boolean(document.querySelector('.deck-space-menu[data-state="open"]'))`);
  }
  async function moveSpace(id: string, direction: 'up' | 'down') {
    await openSpaceMenu(id);
    await click(`[aria-label="Move space ${direction}"]`);
  }
  async function configureSpace(id: string, title: string) {
    await openSpaceMenu(id);
    await click(`[aria-label="Configure space ${title}"]`);
  }

  const deckSubmit = '.deck-settings-form button[type="submit"]';
  const deckName = '.deck-settings-modal-name input';
  async function selectValue(selector: string, value: string) {
    await callFunction(`(s, value) => { const el = document.querySelector(s); el.value = value; el.dispatchEvent(new Event('change', { bubbles: true })); }`, selector, value);
  }

  it('shows the actual next deck and sends a null neighbor only for an explicit move to the end', async () => {
    const position = '.deck-move-settings label:last-child select';
    for (const move of [false, true]) {
      await renderSpaces({ decks: [{ id: 'a', title: 'First', kind: 'task' }, { id: 'b', title: 'Second', kind: 'task' }] });
      await click('[data-card-id="a"] .catalog-cover-settings');
      await until(`document.querySelector('${position}')?.value === 'b'`);
      if (move) await selectValue(position, ''); else await type(deckName, 'New name');
      await click(deckSubmit);
      await until(`!document.querySelector('.deck-settings-dialog')`);
      expect(await evaluate(`window.inboxTest.actions.filter(a => a.action === 'move-deck')`)).toEqual(move
        ? [expect.objectContaining({ deckId: 'a', spaceId: 'space:one', beforeDeckId: null, manifestHash: 'manifest-hash-saved' })] : []);
    }
  });

  it.each(['retry', 'finish'])('keeps the created deck after a cover failure and offers a cover-only %s', async answer => {
    await renderSpaces({ response: 'upload-offline' });
    await click('.catalog-add-deck'); await type(deckName, 'Night lighting');
    const art = '.deck-art-option:nth-child(3)';
    await click(art);
    await until(`document.querySelector('${art}').ariaPressed === 'true' && !document.querySelector('${deckSubmit}').disabled`);
    await click(deckSubmit);
    await until(`document.querySelector('.deck-settings-modal-actions [role=alert]')?.textContent.includes('deck was created')`);
    expect(await evaluate(`document.querySelector('${deckName}').matches(':disabled')`)).toBe(true);
    expect(await evaluate(`document.querySelector('${deckSubmit}').textContent`)).toBe('Retry upload');
    await evaluate(`window.inboxTest.gallery.response = 'success'`);
    await click(answer === 'retry' ? deckSubmit : '.deck-settings-modal-actions button[type=button]');
    await until(`!document.querySelector('.deck-settings-dialog')`);
    const actions = await evaluate('window.inboxTest.actions');
    expect(actions.map((a: { action: string }) => a.action)).toEqual(answer === 'retry' ? ['create-deck', 'upload-cover', 'upload-cover'] : ['create-deck', 'upload-cover']);
    expect(actions.slice(1)).toEqual(actions.slice(1).map(() => expect.objectContaining({ deckId: actions[0].deckId, dataUrl: actions[1].dataUrl, manifestHash: 'manifest-hash-saved' })));
    if (answer === 'finish') return;
    await click(`[data-card-id="${actions[0].deckId}"] .catalog-cover-settings`);
    await until(`document.querySelector('${art}').ariaPressed === 'true'`);
    expect(await evaluate(`document.querySelector('.deck-settings-position-help').textContent`)).toContain('Saved cover: Buildings');
    expect(await evaluate(`document.querySelectorAll('.deck-art-option[tabindex="0"]').length`)).toBe(1);
    await evaluate(`document.querySelector('${art}').focus()`);
    await key('ArrowRight', 39);
    expect(await evaluate(`document.activeElement.title`)).toBe('Technologies');
    expect(await evaluate(`document.querySelector('${art}').ariaPressed`)).toBe('true');
    await key('Tab', 9);
    expect(await evaluate(`!!document.activeElement.closest('.deck-art-library')`)).toBe(false);
    await click('.deck-settings-nudge button:first-child');
    expect(await evaluate(`document.querySelector('.deck-settings-preview').ariaValueNow`)).toBe('51');
  });

  it('discards a rejected GIF without discarding the deck name or submitting a cover', async () => {
    await renderSpaces(); await click('.catalog-add-deck'); await type(deckName, 'Keep this name');
    await click('#deck-cover-tab-upload');
    await evaluate(`(() => { const el = document.querySelector('#deck-cover-file'); const data = new DataTransfer(); data.items.add(new File(['GIF89a'], 'map.gif', { type: 'image/gif' })); el.files = data.files; el.dispatchEvent(new Event('change', { bubbles: true })); })()`);
    await until(`document.querySelector('#deck-cover-file').ariaInvalid === 'true' && document.querySelector('${deckSubmit}').disabled`);
    await click('#deck-cover-tab-icon');
    expect(await evaluate(`document.querySelector('${deckName}').value`)).toBe('Keep this name');
    await click(deckSubmit); await until(`!document.querySelector('.deck-settings-dialog')`);
    expect(await evaluate('window.inboxTest.actions')).toEqual([expect.objectContaining({ action: 'create-deck', title: 'Keep this name', style: 'symbol' })]);
  });

  it.each(['space', 'deck', 'track'] as const)('protects the %s draft on close, keeps it on Escape and discards only on confirmation', async kind => {
    await renderSpaces();
    const fields = { space: '.space-custom-fields input', deck: deckName, track: '.catalog-create-form input' };
    const closers = { space: '.space-form-popover header button', deck: '.deck-settings-modal-actions button[type=button]', track: '.catalog-create-form header button' };
    const openers = { space: '.deck-gallery-add', deck: '.catalog-add-deck', track: '.catalog-track-picker button' };
    const field = fields[kind], closer = closers[kind];
    await click(openers[kind]);
    if (kind === 'space') await click('input[value=custom]');
    await type(field, 'Version B'); await click(closer);
    await until(`document.activeElement.matches('.confirm-strip-keep')`);
    await key('Escape', 27);
    await until(`!document.querySelector('.confirm-strip') && document.querySelector('${field}')?.value === 'Version B'`);
    await click(closer); await click('.confirm-strip-confirm');
    await until(`!document.querySelector('${field}')`);
    expect(await evaluate('window.inboxTest.actions')).toEqual([]);
  });

  it('gives the space presets and space/track fields 44 px touch targets', async () => {
    await send('Emulation.setDeviceMetricsOverride', { width: 375, height: 812, deviceScaleFactor: 1, mobile: false });
    await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 1 });
    try {
      await renderSpaces();
      await click('.deck-gallery-add');
      await click('input[value=custom]');
      expect(await evaluate(`matchMedia('(pointer: coarse)').matches`)).toBe(true);
      // 2026-11-18: measure the layout target, not subpixel drift from the opening animation.
      const height = (selector: string) => evaluate(`document.querySelector(${JSON.stringify(selector)}).offsetHeight`);
      for (const selector of ['.space-preset-option:has(input[value=custom])', '.space-custom-fields input', '.space-form-icon select']) {
        expect(await height(selector)).toBeGreaterThanOrEqual(touchTargetPx);
      }
      await click('.space-form-popover header button');
      await click('.space-form-popover .confirm-strip-confirm');
      await until(`!document.querySelector('.space-form-popover')`);
      await click('.catalog-track-picker button');
      expect(await height('.catalog-create-form .catalog-field input')).toBeGreaterThanOrEqual(touchTargetPx);
    } finally {
      await send('Emulation.setTouchEmulationEnabled', { enabled: false });
    }
  });

  it('explains an incompatible type in place without changing the saved radio option or moving keyboard focus', async () => {
    await send('Emulation.setDeviceMetricsOverride', { width: 375, height: 812, deviceScaleFactor: 1, mobile: false });
    await renderSpaces({ decks: [{ id: 'mixed', kind: 'mixed', title: 'Mixed' }], hero: true });
    await click('[data-deck-cover="mixed"]'); await until(`document.activeElement.matches('.deck-open-toolbar .page-title')`);
    await evaluate(`document.querySelector('.deck-type-trigger').focus()`); await key('Enter', 13);
    const details = '.deck-type-menu [role=menuitem][aria-expanded]';
    await until(`Boolean(document.querySelector('${details}'))`);
    await evaluate(`document.querySelector('${details}').focus()`); await key('Enter', 13);
    await until(`document.activeElement.matches('${details}[aria-expanded="true"]')`);
    expect(await evaluate(`(() => { const el=document.activeElement, reason=document.getElementById(el.getAttribute('aria-controls')); const r=reason.getBoundingClientRect(), m=el.closest('[role=menu]').getBoundingClientRect(); return {disabled:el.ariaDisabled, visible:r.top>=m.top && r.bottom<=m.bottom, text:reason.textContent, checked:document.querySelector('.deck-type-option[aria-checked=true]').textContent}; })()`))
      .toEqual({ disabled: null, visible: true, text: expect.stringContaining('Hero card'), checked: expect.stringContaining('Mixed') });
    expect(await evaluate('window.inboxTest.actions')).toEqual([]);
    await key('Escape', 27);
  });

  it('keeps Journey blockers and a later server refusal inside the delete confirmation', async () => {
    await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
    for (const linked of [true, false]) {
      await renderSpaces({ response: 'rejected', journeys: linked ? [{ id: 'j', title: 'Nightly build', deckId: 'deck:w1', steps: [] }] : [] });
      await click('[data-deck-cover="deck:w1"]'); await until(`document.activeElement.matches('.deck-open-toolbar .page-title')`);
      await click('.deck-actions-toggle'); await evaluate(`document.querySelector('.deck-delete-toggle').focus()`); await key('Enter', 13);
      await until(`Boolean(document.querySelector('.deck-delete-menu'))`);
      if (linked) expect(await evaluate(`document.querySelector('.deck-delete-menu').innerText`)).toContain('Nightly build');
      else {
        await click('.deck-delete-menu button.destructive');
        await until(`document.querySelector('.deck-delete-menu [role=alert]')?.textContent === 'Deck deletion rejected by server'`);
      }
      expect(await evaluate(`Array.from(document.querySelectorAll('.deck-delete-menu button'), b => b.textContent)`)).toEqual(['Close']);
      expect(await evaluate('window.inboxTest.actions.length')).toBe(linked ? 0 : 1);
    }
  });

  it('routes S and Shift+C to the phone card, but not from a nested dialog or its family search field', async () => {
    await send('Emulation.setDeviceMetricsOverride', { width: 375, height: 812, deviceScaleFactor: 1, mobile: false });
    await renderSpaces({ decks: [{ id: 'assets', kind: 'asset', title: 'Assets' }], hero: true });
    await click('[data-deck-cover="assets"]'); await until(`document.activeElement.matches('.deck-open-toolbar .page-title')`);
    const opener = '[data-card-id="card:hero"] .deck-card-open';
    await until(`Boolean(document.querySelector('${opener}'))`); await click(opener);
    const rail = '.card-focus-mode [data-card-family]';
    await until(`Boolean(document.querySelector('${rail}'))`);
    async function familyKey(shift = false) {
      const character = shift ? 'C' : 's';
      for (const type of ['keyDown', 'keyUp']) await send('Input.dispatchKeyEvent', { type, key: character, code: 'Key' + character.toUpperCase(),
        windowsVirtualKeyCode: shift ? 67 : 83, modifiers: shift ? 8 : 0, text: type === 'keyDown' ? character : undefined });
    }
    await click('.card-focus-mode .deck-picker-pill');
    await until(`Boolean(document.querySelector('.deck-picker-popover[role=dialog] [role=tab]'))`);
    await evaluate(`document.querySelector('.deck-picker-popover [role=tab]').focus()`);
    await familyKey(); await familyKey(true);
    expect(await evaluate(`document.querySelector('${rail}').ariaPressed`)).toBe('false');
    await key('Escape', 27); await until(`!document.querySelector('.deck-picker-popover')`);
    await evaluate(`document.querySelector('${rail}').focus()`); await familyKey();
    await until(`document.querySelector('${rail}').ariaPressed === 'true' && Boolean(document.querySelector('.card-family-heading-title button'))`);
    await click('.card-family-heading-title button'); await until(`document.activeElement.matches('.card-family-search input')`);
    await familyKey(); await familyKey(true);
    expect(await evaluate(`document.activeElement.value`)).toBe('sC');
    expect(await evaluate(`!!document.querySelector('.card-family-composer')`)).toBe(false);
    await evaluate(`document.querySelector('${rail}').focus()`); await familyKey();
    await until(`document.querySelector('${rail}').ariaPressed === 'false'`); await familyKey(true);
    await until(`Boolean(document.querySelector('.card-family-composer textarea')?.getClientRects().length)`);
    expect(await evaluate('window.inboxTest.actions')).toEqual([]);
  });

  it('clears a deck query by keyboard and accepts the next character from either reset', async () => {
    await renderSpaces();
    const search = '.deck-gallery-search input';
    for (const button of ['.deck-gallery-search button', '.ui-empty-filtered button']) {
      await type(search, 'zzzz');
      await until(`document.querySelector('.ui-empty-filtered')?.textContent.includes('Found 0 of 3 decks')`);
      expect(await evaluate(`document.querySelectorAll('.deck-gallery-search [role=status], .deck-gallery-search-status').length`)).toBe(0);
      await callFunction(`s => document.querySelector(s).focus()`, button);
      await key('Enter', 13);
      await until(`document.activeElement.matches('${search}') && !document.querySelector('.ui-empty-filtered')`);
      await send('Input.insertText', { text: 'W' });
      await until(`document.querySelector('${search}').value === 'W' && document.querySelectorAll('[data-deck-cover]').length === 1`);
    }
  });

  it('scrolls from a cover with a finger, exposes its full name and counts, and opens from the count row', async () => {
    const title = 'Проверка готовности окружения к показу — порт';
    await send('Emulation.setDeviceMetricsOverride', { width: 375, height: 812, deviceScaleFactor: 1, mobile: false });
    await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
    await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
    const point = (selector: string) => callFunction(`s => { const a=document.querySelector(s); a.scrollIntoView({block:'center', behavior:'instant'}); const r=a.getBoundingClientRect(); return {x:r.x+r.width/2,y:r.y+r.height/2}; }`, selector);
    const touch = (type: string, p?: { x: number; y: number }) => send('Input.dispatchTouchEvent', { type, touchPoints: p ? [p] : [] });
    const tap = async (selector: string) => { await touch('touchStart', await point(selector)); await touch('touchEnd'); };
    try {
      await renderSpaces({ lang: 'ru' });
      const { x, y } = await point('[data-deck-cover="deck:w1"]');
      const scroll = `document.querySelector('.workspace-main').scrollTop`;
      const start = await evaluate(scroll);
      await touch('touchStart', { x, y });
      for (let dy = 12; dy <= 96; dy += 12) await touch('touchMove', { x, y: y - dy });
      await touch('touchEnd');
      await until(`${scroll} > ${start}`);
      expect(await evaluate(`!document.querySelector('.cover-drag-overlay, .is-deck-open') && window.inboxTest.actions.length === 0`)).toBe(true);
      // 2026-11-29: the release leaves the page coasting, and a touch that lands on a coasting page only stops it — the
      // browser sends no click. The tap below waits until the position has held still.
      await until(`(() => { const top = ${scroll}; if (window.coastTop !== top) { window.coastTop = top; window.coastAt = performance.now(); } return performance.now() - window.coastAt > 150; })()`);

      await renderSpaces({ writable: false, lang: 'ru', decks: [{ id: 'port', title, kind: 'task' }] });
      const cover = '[data-deck-cover="port"]';
      expect(await evaluate(`document.querySelector('${cover}').ariaLabel`)).toBe(title);
      expect(await evaluate(`document.querySelector('${cover}').getAttribute('aria-describedby').split(' ').map(id => document.getElementById(id).textContent).join(' ')`))
        .toContain('Открытые задачи и обычные карточки: 0; принятые задачи: 0');
      await tap(`${cover} .catalog-cover-counts`);
      await until(`Boolean(document.querySelector('.is-deck-open'))`);
    } finally {
      await send('Emulation.setTouchEmulationEnabled', { enabled: false });
      await send('Emulation.setEmulatedMedia', { features: [] });
    }
  });

  it('announces the deck, space and real position in Russian through lift, cancel and drop', async () => {
    await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
    await renderSpaces({ lang: 'ru', decks: [{ id: 'port', title: 'Порт', kind: 'task' }, { id: 'town', title: 'Город', kind: 'task' }] });
    const cover = '[data-deck-cover="port"]';
    const live = `Array.from(document.querySelectorAll('[aria-live="assertive"]'), e => e.textContent).filter(Boolean)`;
    expect(await evaluate(`document.querySelector('${cover}').getAttribute('aria-describedby').split(' ').map(id => document.getElementById(id).textContent).join(' ')`)).toContain('выберите место стрелками');
    for (const action of ['Escape', 'Space']) {
      await evaluate(`document.querySelector('${cover}').focus()`);
      await key('Space', 32);
      await until(`${live}.some(s => s.includes('подняли колоду «Порт»') && s.includes('«Work», место 1 из 2'))`);
      await waitForLayout(evaluate, '.cover-drag-overlay');
      await key('ArrowRight', 39);
      await expect.poll(() => evaluate(live)).toEqual(['Новое место для колоды «Порт»: «Work», место 2 из 2. После «Город».']);
      await key(action, action === 'Escape' ? 27 : 32);
      const expected = action === 'Escape' ? 'Колода «Порт» остаётся на месте: «Work», место 1 из 2' : 'Вы поставили колоду «Порт»: «Work», место 2 из 2';
      await until(`${live}.some(s => s.includes('${expected}'))`);
      expect(await evaluate('window.inboxTest.actions.length')).toBe(action === 'Escape' ? 0 : 1);
      await until(`document.activeElement.matches('${cover}') && !document.activeElement.disabled`);
    }
  });

  it('moves spaces with the header arrows, disables the ends, and preserves collapse state', async () => {
    // 2026-11-10: a space without decks never collapses, so the collapsed space here holds a deck.
    await renderSpaces({ decks: [{ id: 'deck:trips', title: 'Trips', kind: 'task' }, { id: 'deck:bugs', title: 'Bugs', kind: 'task', spaceId: 'qa' }] });
    expect(await evaluate(`(() => { const heading = document.getElementById('space-empty').closest('.catalog-space');
      const toggle = heading.querySelector('h2 button');
      return { empty: heading.classList.contains('is-empty'), disabled: toggle.disabled, expanded: toggle.getAttribute('aria-expanded'), icons: toggle.querySelectorAll('svg').length }; })()`))
      .toEqual({ empty: true, disabled: true, expanded: null, icons: 1 });
    for (const [id, up, down] of [['space:one', true, false], ['qa', false, false], ['empty', false, true]]) {
      await openSpaceMenu(String(id));
      expect(await evaluate(`document.querySelector('[aria-label="Move space up"]').hasAttribute('data-disabled')`)).toBe(up);
      expect(await evaluate(`document.querySelector('[aria-label="Move space down"]').hasAttribute('data-disabled')`)).toBe(down);
    }
    await key('Escape', 27);
    await callFunction(`() => document.getElementById('space-qa').closest('.catalog-space').querySelector('h2 button').click()`);
    await until(`document.getElementById('space-qa').hidden`);
    await moveSpace('qa', 'up');
    await until(`window.inboxTest.actions.length === 1 && document.querySelector('.catalog-space-heading h2 > button > span')?.textContent === 'QA'`);
    expect(await evaluate('window.inboxTest.actions[0]')).toMatchObject({ action: 'move-space', spaceId: 'qa', beforeSpaceId: 'space:one', manifestHash: 'manifest-hash' });
    expect(await evaluate(spaceOrder)).toEqual(['QA', 'Work', 'Empty']);
    expect(await evaluate(`document.getElementById('space-qa').hidden`)).toBe(true);
    await moveSpace('qa', 'down');
    await until(`window.inboxTest.actions.length === 2 && document.querySelector('.catalog-space-heading h2 > button > span')?.textContent === 'Work'`);
    expect(await evaluate('window.inboxTest.actions[1]')).toMatchObject({ action: 'move-space', spaceId: 'qa', beforeSpaceId: 'empty' });
    await moveSpace('qa', 'down');
    await until(`window.inboxTest.actions.length === 3 && document.querySelectorAll('.catalog-space-heading h2 > button > span')[2]?.textContent === 'QA'`);
    expect(await evaluate('window.inboxTest.actions[2]')).toMatchObject({ action: 'move-space', spaceId: 'qa', beforeSpaceId: null });
    await openSpaceMenu('qa');
    expect(await evaluate(`document.querySelector('[aria-label="Move space down"]').hasAttribute('data-disabled')`)).toBe(true);
    await openSpaceMenu('space:one');
    expect(await evaluate(`document.querySelector('[aria-label="Move space up"]').hasAttribute('data-disabled')`)).toBe(true);
  });

  it('saves Space position only when changed, using the hash returned by the settings update', async () => {
    await renderSpaces();
    await configureSpace('space:one', 'Work');
    await until(`Boolean(document.querySelector('.space-preset-form'))`);
    const select = '.space-custom-fields label:last-child select';
    expect(await callFunction(`selector => ({ value: document.querySelector(selector).value,
      options: Array.from(document.querySelector(selector).options, option => option.value) })`, select)).toEqual({ value: 'qa', options: ['', 'qa', 'empty'] });
    await click('.space-preset-form button[type="submit"]');
    await until(`!document.querySelector('.space-preset-form') && window.inboxTest.actions.length === 1`);
    expect(await evaluate('window.inboxTest.actions.map(action => action.action)')).toEqual(['update-space']);
    await configureSpace('space:one', 'Work');
    await until(`Boolean(document.querySelector('.space-preset-form'))`);
    await callFunction(`selector => { const select = document.querySelector(selector); select.value = ''; select.dispatchEvent(new Event('change', { bubbles: true })); }`, select);
    await click('.space-preset-form button[type="submit"]');
    await until(`!document.querySelector('.space-preset-form') && window.inboxTest.actions.length === 3`);
    expect(await evaluate('window.inboxTest.actions[2]')).toMatchObject({ action: 'move-space', spaceId: 'space:one', beforeSpaceId: null, manifestHash: 'manifest-hash-saved-saved' });
    expect(await evaluate(spaceOrder)).toEqual(['QA', 'Empty', 'Work']);
  });

  it('localizes the space menu and keeps it disabled in read-only mode', async () => {
    await renderSpaces({ lang: 'ru' });
    await openSpaceMenu('qa');
    expect(await evaluate(`Boolean(document.querySelector('[aria-label="Переместить пространство выше"]') && document.querySelector('[aria-label="Переместить пространство ниже"]'))`)).toBe(true);
    await renderSpaces({ writable: false });
    expect(await evaluate(`document.querySelectorAll('.catalog-space-actions button').length`)).toBe(3);
    expect(await evaluate(`Array.from(document.querySelectorAll('.catalog-space-actions button'), button => ({ disabled: button.disabled, description: button.getAttribute('aria-description') }))`))
      .toEqual(Array(3).fill({ disabled: true, description: 'This source is read-only' }));
  });

  async function openSpaceDelete(id: string, label = 'Delete space') {
    await openSpaceMenu(id);
    await click(`[aria-label="${label}"]`);
    await until(`Boolean(document.querySelector('.catalog-space .confirm-strip'))`);
  }

  it('shows Delete after the arrows and explains why a Space containing Decks cannot be deleted', async () => {
    await renderSpaces({ decks: [{ id: 'deck:work', title: 'Work deck', kind: 'task' }] });
    for (const [id, disabled] of [['empty', false], ['qa', false], ['space:one', true]]) {
      await openSpaceMenu(String(id));
      expect(await evaluate(`document.querySelector('[aria-label="Delete space"]').hasAttribute('data-disabled')`)).toBe(disabled);
    }
    const reason = "Move or delete this space’s decks first";
    expect(await evaluate(`({ title: document.querySelector('[aria-label="Delete space"]').title, description: document.querySelector('[aria-label="Delete space"]').getAttribute('aria-description') })`))
      .toEqual({ title: reason, description: reason });
    expect(await evaluate(`document.querySelector('[aria-label="Delete space"]').previousElementSibling.getAttribute('aria-label')`)).toBe('Move space down');
    await click('[aria-label="Delete space"]');
    expect(await evaluate(`Boolean(document.querySelector('.confirm-strip'))`)).toBe(false);
    expect(await evaluate('window.inboxTest.actions')).toEqual([]);
  });

  it('cancels a Space deletion by Cancel or Escape without writes and restores the opener focus', async () => {
    await renderSpaces({ decks: [] });
    await openSpaceDelete('qa');
    expect(await evaluate(`document.querySelector('.confirm-strip-question').textContent`)).toBe('Delete the space “QA”? It has no decks.');
    expect(await evaluate(`document.activeElement.matches('.confirm-strip-keep')`)).toBe(true);
    await click('.confirm-strip-keep');
    await until(`!document.querySelector('.confirm-strip')`);
    expect(await evaluate(`document.activeElement === document.getElementById('space-qa').closest('.catalog-space').querySelector('.catalog-space-actions button')`)).toBe(true);
    await openSpaceDelete('qa');
    await key('Escape', 27);
    await until(`!document.querySelector('.confirm-strip')`);
    expect(await evaluate('window.inboxTest.actions')).toEqual([]);
    expect(await evaluate(spaceOrder)).toEqual(['Work', 'QA', 'Empty']);
  });

  it('deletes an empty Space with captured hashes and focuses the next Space heading', async () => {
    await renderSpaces({ decks: [{ id: 'deck:work', title: 'Work deck', kind: 'task' }] });
    await openSpaceDelete('qa');
    await click('.confirm-strip-confirm');
    await until(`document.querySelectorAll('.catalog-spaces .catalog-space').length === 2 && document.activeElement.id === 'space-heading-empty'`);
    expect(await evaluate('window.inboxTest.actions[0]')).toMatchObject({ action: 'delete-space', spaceId: 'qa', manifestHash: 'manifest-hash', optionsHash: '' });
    expect(await evaluate(spaceOrder)).toEqual(['Work', 'Empty']);
    expect(await evaluate(`document.querySelectorAll('.catalog-cover-item').length`)).toBe(1);
  });

  it('deletes the last Space in Russian, renders the empty state and focuses Create space', async () => {
    await renderSpaces({ spaces: [{ id: 'empty', title: 'Knowledge', kind: 'knowledge', icon: 'book' }], decks: [], lang: 'ru' });
    await openSpaceDelete('empty', 'Удалить пространство');
    expect(await evaluate(`document.querySelector('.confirm-strip-question').textContent`)).toBe('Удалить пространство «Knowledge»? Колод в нём нет.');
    expect(await evaluate(`document.querySelector('.confirm-strip-keep').textContent`)).toBe('Отмена');
    expect(await evaluate(`document.querySelector('.confirm-strip-confirm').textContent`)).toBe('Удалить');
    await click('.confirm-strip-confirm');
    await until(`document.querySelector('.deck-gallery')?.dataset.state === 'empty' && !document.querySelector('.catalog-spaces .catalog-space') && document.activeElement.matches('.deck-gallery-add')`);
    // 2026-11-13: the empty project offers a template in the scene and manual space creation in the header.
    expect(await evaluate(`(() => { const empty = document.querySelector('.gallery-resolution:not([hidden]) .ui-empty'); return { title: empty.querySelector('h2').textContent, message: empty.querySelector('p').textContent, action: empty.querySelector('.ui-button')?.textContent ?? null, scene: empty.classList.contains('ui-empty-scene') }; })()`))
      .toEqual({ title: 'Задайте проекту начальную структуру', message: 'Шаблон добавит пространства, колоды и Journey. Чтобы начать вручную, создайте пространство вверху.', action: 'Начать с шаблона', scene: true });
    await click('.deck-gallery-add');
    await until(`Boolean(document.querySelector('.space-preset-form'))`);
  });

  it('keeps deletion errors inline and retains focus so the same confirmation can be retried', async () => {
    await renderSpaces({ decks: [], response: 'rejected' });
    await openSpaceDelete('empty');
    await click('.confirm-strip-confirm');
    await until(`document.querySelector('.catalog-space [role="alert"]')?.textContent === 'Space deletion rejected by server' && document.activeElement.matches('.confirm-strip-confirm')`);
    expect(await evaluate(spaceOrder)).toEqual(['Work', 'QA', 'Empty']);
    await evaluate(`window.inboxTest.gallery.response = 'success'`);
    await click('.confirm-strip-confirm');
    await until(`document.querySelectorAll('.catalog-spaces .catalog-space').length === 2 && document.activeElement.id === 'space-heading-qa'`);
    expect(await evaluate(`window.inboxTest.actions.length`)).toBe(2);
  });

  it('keeps the confirmation base across external refreshes and requires reopening after a conflict', async () => {
    await renderSpaces({ decks: [] });
    await openSpaceDelete('qa');
    await evaluate(`window.inboxTest.gallery.catalog.manifestHash = 'external-hash'; window.inboxTest.refreshCatalog()`);
    await click('.confirm-strip-confirm');
    await until(`Boolean(document.querySelector('.catalog-space [role="alert"]')) && document.activeElement.matches('.confirm-strip-confirm')`);
    expect(await evaluate('window.inboxTest.actions[0].manifestHash')).toBe('manifest-hash');
    expect(await evaluate(spaceOrder)).toEqual(['Work', 'QA', 'Empty']);
    await click('.confirm-strip-keep');
    await openSpaceDelete('qa');
    await click('.confirm-strip-confirm');
    await until(`document.querySelectorAll('.catalog-spaces .catalog-space').length === 2`);
    expect(await evaluate('window.inboxTest.actions[1].manifestHash')).toBe('external-hash');
  });

  it('drops stale Space choices from an open New Deck form, including the final removed Space', async () => {
    await renderSpaces({ decks: [] });
    await callFunction(`() => document.getElementById('space-qa').querySelector('.catalog-add-deck').click()`);
    await until(`document.querySelector('.deck-settings-fields select')?.value === 'qa'`);
    await type('.deck-settings-modal-name input', 'Draft deck');
    await evaluate(`window.inboxTest.gallery.catalog.spaces = window.inboxTest.gallery.catalog.spaces.filter(space => space.id !== 'qa'); window.inboxTest.refreshCatalog()`);
    await until(`document.querySelector('.deck-settings-fields select')?.value === 'space:one'`);
    await evaluate(`window.inboxTest.gallery.catalog.spaces = []; window.inboxTest.refreshCatalog()`);
    await until(`document.querySelector('.deck-settings-fields select')?.options.length === 0 && document.querySelector('.deck-settings-form button[type="submit"]').disabled`);
    expect(await evaluate(`document.querySelector('.deck-settings-modal-name input').value`)).toBe('Draft deck');
    expect(await evaluate('window.inboxTest.actions')).toEqual([]);
  });

  it('ignores removed ordering targets and never recreates a Space deleted while its form is open', async () => {
    await renderSpaces({ decks: [] });
    await configureSpace('space:one', 'Work');
    await until(`document.querySelector('.space-custom-fields label:last-child select')?.value === 'qa'`);
    await evaluate(`window.inboxTest.gallery.catalog.spaces = window.inboxTest.gallery.catalog.spaces.filter(space => space.id !== 'qa'); window.inboxTest.refreshCatalog()`);
    await until(`document.querySelector('.space-custom-fields label:last-child select')?.value === ''`);
    await evaluate(`window.inboxTest.gallery.catalog.spaces = window.inboxTest.gallery.catalog.spaces.filter(space => space.id !== 'space:one'); window.inboxTest.refreshCatalog()`);
    await until(`document.querySelector('.space-preset-form button[type="submit"]')?.disabled && Boolean(document.querySelector('.space-preset-form [role="alert"]'))`);
    await click('.space-preset-form button[type="submit"]');
    expect(await evaluate('window.inboxTest.actions')).toEqual([]);
  });

  it('forgets the collapsed state of a removed Space', async () => {
    await renderSpaces();
    await callFunction(`() => document.getElementById('space-qa').closest('.catalog-space').querySelector('h2 button').click()`);
    await until(`document.getElementById('space-qa').hidden`);
    await evaluate(`(() => { const catalog = window.inboxTest.gallery.catalog;
      window.inboxTest.removedSpace = catalog.spaces.find(space => space.id === 'qa');
      window.inboxTest.removedDeck = catalog.decks.find(deck => deck.spaceId === 'qa');
      catalog.spaces = catalog.spaces.filter(space => space.id !== 'qa');
      catalog.decks = catalog.decks.filter(deck => deck.spaceId !== 'qa');
      return window.inboxTest.refreshCatalog(); })()`);
    await until(`!document.getElementById('space-qa')`);
    await evaluate(`(() => { const catalog = window.inboxTest.gallery.catalog;
      catalog.spaces = [...catalog.spaces, window.inboxTest.removedSpace];
      catalog.decks = [...catalog.decks, window.inboxTest.removedDeck];
      return window.inboxTest.refreshCatalog(); })()`);
    await until(`Boolean(document.getElementById('space-qa'))`);
    expect(await evaluate(`document.getElementById('space-qa').hidden`)).toBe(false);
  });

  it('localizes the non-empty Space explanation', async () => {
    await renderSpaces({ lang: 'ru' });
    await openSpaceMenu('space:one');
    expect(await evaluate(`document.querySelector('[aria-label="Удалить пространство"]').getAttribute('aria-description')`)).toBe('Сначала перенесите или удалите колоды этого пространства');
    expect(await evaluate(`document.querySelector('[aria-label="Удалить пространство"]').title`)).toBe('Сначала перенесите или удалите колоды этого пространства');
  });

  async function openCapture(options: Record<string, unknown> = {}) {
    const instance = await callFunction(`options => window.inboxTest.render('capture', options)`, options);
    await until(`document.querySelector('.capture-fixture')?.dataset.instance === '${instance}' && !document.querySelector('.quick-capture-panel')`);
    await click('.quick-capture-trigger');
    await until(`Boolean(document.querySelector('.quick-capture-input')) && window.inboxTest.capture.reads > 0`);
  }

  async function submitCapture() {
    const before = await evaluate('window.inboxTest.actions.length');
    await type('.quick-capture-input', 'Capture draft');
    await type('.quick-capture-text', 'Draft details\nSecond line');
    await evaluate(`document.querySelector('.quick-capture-input').focus()`);
    await key('Enter', 13);
    await until(`window.inboxTest.actions.length === ${before + 1} && !document.querySelector('.quick-capture-footer button .spin')`);
  }

  const captureSizes = [
    [375, 812, 'dark', 'ru'], [375, 812, 'light', 'ru'],
    [375, 812, 'dark', 'en'], [375, 812, 'light', 'en'],
    [1440, 900, 'dark', 'ru'], [1440, 900, 'light', 'ru'],
    [1440, 900, 'dark', 'en'], [1440, 900, 'light', 'en'],
  ] as const;

  it.each(captureSizes)('checks partial capture locally at %i × %i, %s, %s without minting a new ID', async (width, height, theme, lang) => {
    await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
    await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
    for (const response of ['saved-warning', 'saved-error']) {
      await openCapture({ response, theme, lang });
      await until(`document.activeElement === document.querySelector('.quick-capture-input')`);
      await submitCapture();
      await until(`Boolean(document.querySelector('.quick-capture-warning button')) && !document.querySelector('.quick-capture-footer button .spin')`);
      expect(await evaluate(`document.querySelector('.quick-capture-warning').textContent`)).toContain('Часть изменений записана');
      expect(await evaluate(`Boolean(document.querySelector('.quick-capture-saved'))`)).toBe(false);
      expect(await evaluate(`document.querySelector('.quick-capture-footer button').disabled`)).toBe(true);
      expect(await evaluate(`({ title: document.querySelector('.quick-capture-input').value, markdown: document.querySelector('.quick-capture-text').value })`))
        .toEqual({ title: 'Capture draft', markdown: 'Draft details\nSecond line' });
      await until(`document.activeElement === document.querySelector('.quick-capture-warning button')`);
      expect(await evaluate(`getComputedStyle(document.querySelector('.quick-capture-panel')).animationName`)).toBe('none');
      const fit = await evaluate(`(() => { const el = document.querySelector('.quick-capture-panel'); const rect = el.getBoundingClientRect();
        return { left: rect.left, right: rect.right, overflow: el.scrollWidth - el.clientWidth }; })()`);
      expect(fit.left).toBeGreaterThanOrEqual(0);
      expect(fit.right).toBeLessThanOrEqual(width);
      expect(fit.overflow).toBeLessThanOrEqual(0);
      const cardId = await evaluate(`window.inboxTest.actions[0].cardId`);
      const reads = await evaluate('window.inboxTest.capture.reads');
      await evaluate(`window.inboxTest.capture.holdReads = true`);
      await key('Enter', 13);
      await until(`window.inboxTest.capture.reads > ${reads}`);
      await key('Enter', 13);
      expect(await evaluate('window.inboxTest.capture.reads')).toBe(reads + 1);
      expect(await evaluate(`document.querySelector('.quick-capture-warning button').getAttribute('aria-disabled')`)).toBe('true');
      expect(await evaluate(`document.activeElement === document.querySelector('.quick-capture-warning button')`)).toBe(true);
      expect(await evaluate(`window.inboxTest.actions.length`)).toBe(1);
      await evaluate(`window.inboxTest.capture.holdReads = false; window.inboxTest.capture.releaseRead()`);
      await until(`Boolean(document.querySelector('.quick-capture-saved'))`);
      await until(`document.activeElement === document.querySelector('.quick-capture-footer button:last-child')`);
      expect(await evaluate(`window.inboxTest.created.map(card => card.cardId)`)).toEqual([cardId]);
      await key('Enter', 13);
      await until(`!document.querySelector('.quick-capture-panel')`);
      expect(await evaluate(`window.inboxTest.opened`)).toEqual([cardId]);
      await until(`document.activeElement === document.querySelector('.quick-capture-trigger')`);
    }
    await send('Emulation.setEmulatedMedia', { features: [] });
  });

  it('resolves a lost create response by reading, retaining the draft and never replaying the POST', async () => {
    await openCapture({ response: 'lost', lang: 'ru' });
    await submitCapture();
    await until(`Boolean(document.querySelector('.quick-capture-warning button'))`);
    expect(await evaluate(`document.querySelector('.quick-capture-warning').textContent`)).toContain('Результат создания не подтверждён');
    expect(await evaluate(`Boolean(document.querySelector('.quick-capture-saved'))`)).toBe(false);
    const cardId = await evaluate(`window.inboxTest.actions[0].cardId`);
    await evaluate(`window.inboxTest.capture.failReads = true`);
    await key('Enter', 13);
    await until(`document.querySelector('.quick-capture-warning button').getAttribute('aria-disabled') === 'false'`);
    expect(await evaluate(`Boolean(document.querySelector('.quick-capture-saved'))`)).toBe(false);
    expect(await evaluate(`document.querySelector('.quick-capture-input').value`)).toBe('Capture draft');
    await evaluate(`window.inboxTest.capture.failReads = false`);
    await key('Enter', 13);
    await until(`Boolean(document.querySelector('.quick-capture-saved'))`);
    expect(await evaluate(`window.inboxTest.actions.map(action => action.cardId)`)).toEqual([cardId]);
  });

  it('resets the saved screen when the dialog closes after a capture', async () => {
    await openCapture();
    await submitCapture();
    await until(`Boolean(document.querySelector('.quick-capture-saved'))`);
    // «Open» both opens the card and closes the dialog; the next open must show a fresh form, not the stale saved card.
    await click('.quick-capture-footer button:last-child');
    await until(`!document.querySelector('.quick-capture-panel')`);
    expect(await evaluate('window.inboxTest.opened.length')).toBe(1);
    await click('.quick-capture-trigger');
    await until(`Boolean(document.querySelector('.quick-capture-input'))`);
    expect(await evaluate(`Boolean(document.querySelector('.quick-capture-saved'))`)).toBe(false);
    expect(await evaluate(`document.activeElement === document.querySelector('.quick-capture-input')`)).toBe(true);
  });

  it.each(['rejected', 'lost-unsaved'])('retains an unsuccessful %s capture and reuses its ID after an explicit check', async response => {
    await openCapture({ response });
    await submitCapture();
    await until(`Boolean(document.querySelector('.quick-capture-warning button'))`);
    const cardId = await evaluate(`window.inboxTest.actions[0].cardId`);
    expect(await evaluate(`document.querySelector('.quick-capture-error')`)).toBeNull();
    expect(await evaluate(`Boolean(document.querySelector('.quick-capture-saved'))`)).toBe(false);
    await key('Enter', 13);
    await until(`!document.querySelector('.quick-capture-warning button') && !document.querySelector('.quick-capture-input').disabled`);
    expect(await evaluate(`document.querySelector('.quick-capture-warning').textContent`)).toContain('card was not found');
    expect(await evaluate(`document.querySelector('.quick-capture-input').value`)).toBe('Capture draft');
    expect(await evaluate(`document.querySelector('.quick-capture-text').value`)).toBe('Draft details\nSecond line');
    expect(await evaluate(`window.inboxTest.actions.length`)).toBe(1);
    await evaluate(`window.inboxTest.capture.response = 'success'; document.querySelector('.quick-capture-input').focus()`);
    await key('Enter', 13);
    await until(`Boolean(document.querySelector('.quick-capture-saved'))`);
    expect(await evaluate(`window.inboxTest.actions.map(action => action.cardId)`)).toEqual([cardId, cardId]);
    expect(await evaluate(`window.inboxTest.created.length`)).toBe(1);
  });

  it('preserves the draft and validates each field without truncation', async () => {
    await openCapture();
    await key('Enter', 13);
    expect(await evaluate(`document.querySelector('.quick-capture-input').getAttribute('aria-invalid')`)).toBe('true');
    await type('.quick-capture-text', 'Details');
    expect(await evaluate(`Boolean(document.querySelector('#quick-capture-title-error'))`)).toBe(true);
    await type('.quick-capture-input', 'x'.repeat(1001));
    expect(await evaluate(`document.querySelector('.quick-capture-input').value.length`)).toBe(1001);
    expect(await evaluate(`document.querySelector('.quick-capture-footer button').disabled`)).toBe(true);
    await key('Escape', 27);
    await click('.quick-capture-trigger');
    await until(`Boolean(document.querySelector('.quick-capture-input'))`);
    expect(await evaluate(`document.querySelector('.quick-capture-input').value.length`)).toBe(1001);
    expect(await evaluate(`document.querySelector('.quick-capture-text').value`)).toBe('Details');
    await type('.quick-capture-input', 'A valid title');
    expect(await evaluate(`document.querySelector('.quick-capture-footer button').disabled`)).toBe(false);
    expect(await evaluate(`document.querySelector('.quick-capture-hint').textContent`)).toContain('in title or');
  });

  it('captures into the configured Inbox ID, not another deck named Inbox, after a rename', async () => {
    await openCapture({ inboxDeckId: 'production', decks: [
      { id: 'deck:inbox', title: 'Inbox', kind: 'task' },
      { id: 'production', title: 'Переименованная Production', kind: 'mixed' },
    ] });
    await submitCapture();
    await until(`Boolean(document.querySelector('.quick-capture-saved'))`);
    expect(await evaluate('window.inboxTest.actions[0]')).toMatchObject({
      action: 'create-card', deckId: 'production', kind: 'task', title: 'Capture draft', markdown: 'Draft details\nSecond line',
    });
    expect(await evaluate('window.inboxTest.created[0].deckId')).toBe('production');
  });

  it('keeps the ordinary existing-Inbox fast flow, minting a new ID only for Capture another', async () => {
    await openCapture();
    await submitCapture();
    await until(`Boolean(document.querySelector('.quick-capture-saved'))`);
    const cardId = await evaluate(`window.inboxTest.actions[0].cardId`);
    expect(await evaluate(`window.inboxTest.actions[0]`)).toMatchObject({ deckId: 'deck:inbox', title: 'Capture draft', markdown: 'Draft details\nSecond line' });
    expect(await evaluate('window.inboxTest.capture.reads')).toBe(1);
    expect(await evaluate(`Boolean(document.querySelector('.quick-capture-warning'))`)).toBe(false);
    await click('.quick-capture-footer button:first-child');
    await until(`document.activeElement === document.querySelector('.quick-capture-input')`);
    expect(await evaluate(`document.querySelector('.quick-capture-input').value`)).toBe('');
    expect(await evaluate(`document.querySelector('.quick-capture-text').value`)).toBe('');
    await submitCapture();
    await until(`Boolean(document.querySelector('.quick-capture-saved')) && window.inboxTest.actions.length === 2`);
    expect(await evaluate(`window.inboxTest.actions[1].cardId`)).not.toBe(cardId);
  });

  it('explains zero spaces without promising or offering an impossible Inbox create', async () => {
    await openCapture({ spaces: [], decks: [], lang: 'ru' });
    await until(`Boolean(document.querySelector('.quick-capture-missing'))`);
    expect(await evaluate(`document.querySelector('.quick-capture-missing').textContent`)).toBe('Сначала создайте пространство и колоду Task или Mixed в Decks.');
    expect(await evaluate(`Boolean(document.querySelector('.quick-capture-missing button'))`)).toBe(false);
    await type('.quick-capture-input', 'Keep first-run draft');
    await evaluate(`document.querySelector('.quick-capture-input').focus()`);
    await key('Enter', 13);
    expect(await evaluate(`window.inboxTest.actions`)).toEqual([]);
    expect(await evaluate(`document.querySelector('.quick-capture-input').value`)).toBe('Keep first-run draft');
    expect(await evaluate(`document.querySelector('.quick-capture-footer button').disabled`)).toBe(true);
  });

  it('assigns an existing compatible deck as Inbox explicitly and keeps title and body', async () => {
    await openCapture({ inboxDeckId: null, decks: [
      { id: 'assets', title: 'Inbox', kind: 'asset' },
      { id: 'production', title: 'Production', kind: 'task' },
    ] });
    await until(`Boolean(document.querySelector('.quick-capture-missing button'))`);
    expect(await evaluate('window.inboxTest.actions')).toEqual([]);
    expect(await evaluate(`Array.from(document.querySelector('.quick-capture-missing select').options, option => option.value)`)).toEqual(['', 'production']);
    await type('.quick-capture-input', 'Kept while assigning Inbox');
    await type('.quick-capture-text', 'Details stay intact');
    expect(await evaluate(`document.querySelector('.quick-capture-footer button').disabled`)).toBe(true);
    await evaluate(`(() => { const select = document.querySelector('.quick-capture-missing select'); select.value = 'production'; select.dispatchEvent(new Event('change', { bubbles: true })); })()`);
    await click('.quick-capture-missing button');
    await until(`!document.querySelector('.quick-capture-missing')`);
    await until(`document.activeElement === document.querySelector('.quick-capture-input')`);
    expect(await evaluate('window.inboxTest.actions')).toEqual([expect.objectContaining({ action: 'set-inbox-deck', deckId: 'production', manifestHash: 'manifest-hash' })]);
    expect(await evaluate(`document.querySelector('.quick-capture-input').value`)).toBe('Kept while assigning Inbox');
    expect(await evaluate(`document.querySelector('.quick-capture-text').value`)).toBe('Details stay intact');
    expect(await evaluate(`document.querySelector('.quick-capture-footer button').disabled`)).toBe(false);
    await click('.quick-capture-footer button');
    await until(`Boolean(document.querySelector('.quick-capture-saved'))`);
    expect(await evaluate('window.inboxTest.actions[1]')).toMatchObject({ action: 'create-card', deckId: 'production', title: 'Kept while assigning Inbox', markdown: 'Details stay intact' });
  });

  it.each(['rejected', 'conflict', 'conflict-assigned', 'saved-warning'])('does not unlock capture after an unconfirmed %s Inbox assignment', async response => {
    await openCapture({ response, inboxDeckId: null, decks: [{ id: 'production', title: 'Production', kind: 'task' }] });
    await type('.quick-capture-input', 'Retained title');
    await type('.quick-capture-text', 'Retained body');
    await evaluate(`(() => { const select = document.querySelector('.quick-capture-missing select'); select.value = 'production'; select.dispatchEvent(new Event('change', { bubbles: true })); })()`);
    await click('.quick-capture-missing button');
    await until(`Boolean(document.querySelector('.quick-capture-error')) && !document.querySelector('.quick-capture-input').disabled`);
    expect(await evaluate(`document.querySelector('.quick-capture-footer button').disabled`)).toBe(true);
    expect(await evaluate(`document.querySelector('.quick-capture-input').value`)).toBe('Retained title');
    expect(await evaluate(`document.querySelector('.quick-capture-text').value`)).toBe('Retained body');
    expect(await evaluate('window.inboxTest.actions.map(action => action.action)')).toEqual(['set-inbox-deck']);
  });

  it('rejects an incompatible configured Inbox and never creates a replacement deck', async () => {
    await openCapture({ inboxDeckId: 'assets', decks: [{ id: 'assets', title: 'Inbox', kind: 'asset' }], lang: 'ru' });
    await type('.quick-capture-input', 'Not an asset');
    expect(await evaluate(`document.querySelector('.quick-capture-footer button').disabled`)).toBe(true);
    expect(await evaluate(`document.querySelector('.quick-capture-missing').textContent`)).toContain('Task или Mixed');
    expect(await evaluate(`Boolean(document.querySelector('.quick-capture-missing button'))`)).toBe(false);
    expect(await evaluate('window.inboxTest.actions')).toEqual([]);
  });

  it('ends failed initial loading and retries reading once by keyboard without a second Loading state', async () => {
    await openCapture({ failReads: true, lang: 'ru' });
    await until(`Boolean(document.querySelector('.ui-error button'))`);
    await type('.quick-capture-input', 'Retained during retry');
    expect(await evaluate(`document.querySelector('.quick-capture-form').textContent.includes('Открываем каталог')`)).toBe(false);
    await evaluate(`window.inboxTest.capture.failReads = false; window.inboxTest.capture.holdReads = true;
      document.querySelector('.ui-error button').focus()`);
    const reads = await evaluate('window.inboxTest.capture.reads');
    await key('Enter', 13);
    await until(`window.inboxTest.capture.reads > ${reads}`);
    await key('Enter', 13);
    expect(await evaluate('window.inboxTest.capture.reads')).toBe(reads + 1);
    expect(await evaluate(`document.activeElement === document.querySelector('.ui-error button')`)).toBe(true);
    expect(await evaluate(`document.querySelector('.quick-capture-form').textContent.includes('Открываем каталог')`)).toBe(false);
    await evaluate(`window.inboxTest.capture.holdReads = false; window.inboxTest.capture.releaseRead()`);
    await until(`document.querySelector('.ui-error').hidden && !document.querySelector('.quick-capture-footer button').disabled`);
    expect(await evaluate(`document.querySelector('.quick-capture-input').value`)).toBe('Retained during retry');
    expect(await evaluate(`Boolean(document.activeElement.closest('.quick-capture-form'))`)).toBe(true);
    expect(await evaluate('window.inboxTest.actions')).toEqual([]);
  });

  it('keeps a global read-only project without a test copy non-writable', async () => {
    await openCapture({ writable: false, decks: [], lang: 'ru' });
    expect(await evaluate(`document.querySelector('.quick-capture-input').disabled && document.querySelector('.quick-capture-text').disabled`)).toBe(true);
    expect(await evaluate(`Boolean(document.querySelector('.quick-capture-missing button'))`)).toBe(false);
    expect(await evaluate(`document.querySelector('.quick-capture-form').textContent`)).toContain('только для чтения');
    expect(await evaluate('window.inboxTest.actions')).toEqual([]);
    await key('Escape', 27);
    await until(`!document.querySelector('.quick-capture-panel') && document.activeElement === document.querySelector('.quick-capture-trigger')`);
  });

  it('keeps the fixture free of page errors', () => {
    expect(errors).toEqual([]);
  });
});
