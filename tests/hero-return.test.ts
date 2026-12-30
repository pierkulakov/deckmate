import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createBrowserSession } from './browser-session.ts';
import { requireBrowser } from './browser-environment.ts';
import { restingPoint, touchTargetPx, waitForLayout } from './browser-layout.ts';

const browserPath = requireBrowser();
const delay = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

// 2026-11-08: test the actual Deck capture listener, native focus and scrolling with CDP keyboard/mouse input.
describe.skipIf(!browserPath)('one-step Hero return (browser)', () => {
  const session = createBrowserSession();
  const { send, evaluate, callFunction } = session;
  const until = (expression: string, attempts = 100) => session.until(`Boolean(${expression})`, attempts);
  let errors: string[] = [];
  const tile = (id: string) => `.catalog-results [data-card-id="card:${id}"] .deck-card-open`;
  const mini = (id: string) => `[data-journey-card-id="card:${id}"]`;
  const row = (id: string) => `.card-family-list [data-card-id="card:${id}"] .card-family-row-open`;
  const selected = (id: string) => `new URLSearchParams(location.search).get('card') === 'card:${id}'`;

  async function click(selector: string) {
    // 2026-11-14: preview parts such as tags render after the card content arrives; a slow runner reaches the click first.
    await until(`document.querySelector(${JSON.stringify(selector)})`);
    const point = await restingPoint(evaluate, selector);
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...point });
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', button: 'left', clickCount: 1, ...point });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', button: 'left', clickCount: 1, ...point });
    await delay(80);
  }
  async function key(key: string, code = key) {
    const codes: Record<string, number> = { Escape: 27, Enter: 13, Tab: 9, ' ': 32 };
    for (const type of ['keyDown', 'keyUp']) await send('Input.dispatchKeyEvent', { type, key, code, windowsVirtualKeyCode: codes[key],
      text: type === 'keyDown' && key === 'Enter' ? '\r' : undefined });
    await delay(80);
  }
  async function render(options: object = {}) {
    await evaluate(`window.previousHeroTile = document.querySelector(${JSON.stringify(tile('hero'))}); window.heroReturnTest.render(${JSON.stringify(options)})`);
    await until(`document.querySelector(${JSON.stringify(tile('hero'))}) && document.querySelector(${JSON.stringify(tile('hero'))}) !== window.previousHeroTile`);
  }
  async function openHero(familyVisible = false) {
    await click(tile('hero'));
    await until(`${selected('hero')} && document.querySelector('.card-title-edit:not(:disabled)')`);
    if (familyVisible) await click('.card-preview-action-rail [data-card-family]');
    await evaluate(`document.querySelector('.card-preview-panels').scrollTop = 10000`);
    await delay(100);
    const scroll = await evaluate(`document.querySelector('.card-preview-panels').scrollTop`);
    expect(scroll).toBeGreaterThan(0);
    return scroll as number;
  }
  async function expectHero(scroll: number, focus: string, familyVisible: boolean) {
    await until(`${selected('hero')} && document.activeElement === document.querySelector(${JSON.stringify(focus)})`);
    await waitForLayout(evaluate, '.card-preview-panels');
    expect(await evaluate(`document.querySelector('.card-preview-panels').scrollTop`)).toBeCloseTo(scroll, 0);
    expect(await evaluate(`Boolean(document.querySelector('.card-family-panel'))`)).toBe(familyVisible);
  }
  async function openSection(section: 'properties' | 'family' | 'attachments' | 'dependencies' | 'questions' | 'history') {
    await click('.card-preview-action-rail ' + (section === 'family' ? '[data-card-family]' : `[aria-controls$="-${section}"]`));
    // The cards enter inert after the frame that shows the section.
    await until(`document.querySelector('.catalog-results').inert`);
  }
  async function expectClosed(focus = tile('hero')) {
    await until(`!document.querySelector('.card-preview')`);
    expect(await evaluate(`document.activeElement === document.querySelector(${JSON.stringify(focus)})`)).toBe(true);
  }

  beforeAll(async () => {
    await session.open(browserPath!, { viewport: { width: 1700, height: 900, scale: 1 }, extraArgs: ['--disable-features=OverlayScrollbar'] });
    errors = session.errors;
    await session.navigate('hero-return', `Boolean(window.heroReturnTest && document.querySelector(${JSON.stringify(tile('hero'))}))`, 600);
  }, 90000);

  afterAll(async () => {
    await session.close();
  }, 20000);

  beforeEach(async () => {
    await send('Emulation.setDeviceMetricsOverride', { width: 1700, height: 900, deviceScaleFactor: 1, mobile: false });
    await render();
  });

  it.each([false, true])('mini-card → Escape restores scroll/focus and family visibility (%s); second Escape closes', async visible => {
    const scroll = await openHero(visible);
    await click(mini('design'));
    await until(selected('design'));
    expect(await evaluate(`document.querySelector('.card-preview-parent kbd')?.textContent`)).toBe('Esc');
    expect(await evaluate(`document.querySelector('.card-preview-parent').getAttribute('aria-keyshortcuts')`)).toBe('Escape');
    expect(await evaluate(`(() => { const cap = document.querySelector('.card-preview-parent kbd'), style = getComputedStyle(cap);
      return { color: style.color, height: style.height, name: cap.getAttribute('aria-label'), role: cap.getAttribute('role'),
        family: style.fontFamily, weight: style.fontWeight, size: style.fontSize }; })()`))
      .toEqual({ color: 'rgb(36, 24, 10)', height: '16px', name: 'Escape', role: 'group', family: '"Geist Mono", monospace', weight: '600', size: '10px' });
    await key('Escape');
    await expectHero(scroll, mini('design'), visible);
    expect(await evaluate(`document.querySelector(${JSON.stringify(mini('design'))}).tabIndex`)).toBe(0);
    expect(await evaluate(`document.querySelectorAll('.journey-track-open[tabindex="0"]').length`)).toBe(1);
    await key('Escape');
    await expectClosed();
  });

  it('Next and the parent strip share the one-step return', async () => {
    const scroll = await openHero();
    await click('.journey-track-next');
    await until(selected('build'));
    expect(await evaluate(`document.querySelector('.card-preview-parent').title`)).toBe('Back to Hero: Test Hero · Esc');
    await click('.card-preview-parent');
    await expectHero(scroll, mini('build'), false);
    await key('Escape');
    await expectClosed();
  });

  it('returns focus to the Sub Cards row and restores the shown list', async () => {
    const scroll = await openHero(true);
    await click(row('build'));
    await until(selected('build'));
    await click('.card-preview-action-rail button');
    await until(`!document.querySelector('.card-family-panel')`);
    // 2026-11-10: direct card panels consume Escape before navigation; closing Properties must retain the Sub Card.
    await until(`document.querySelector('.card-properties-slot')?.hidden === false`);
    await key('Escape');
    await until(`document.querySelector('.card-properties-slot')?.hidden === true`);
    expect(await evaluate(selected('build'))).toBe(true);
    await key('Escape');
    await expectHero(scroll, row('build'), true);
    await key('Escape');
    await expectClosed();
  });

  it('deck opening has no keycap and Escape closes immediately; its strip still opens the family', async () => {
    await click(tile('build'));
    await until(selected('build'));
    expect(await evaluate(`document.querySelector('.card-preview-parent kbd')`)).toBeNull();
    expect(await evaluate(`document.querySelector('.card-preview-parent').getAttribute('aria-keyshortcuts')`)).toBeNull();
    await key('Escape');
    await expectClosed(tile('build'));
    await click(tile('build'));
    await click('.card-preview-parent');
    await until(`${selected('hero')} && document.querySelector('.card-family-panel')`);
  });

  it('menus and card selection are dismissed before returning', async () => {
    await openHero();
    await click(mini('build'));
    // 2026-11-09: a Journey step opens its Sub Card inside the Sub Cards tab; closing the tab keeps the return target.
    await until(`document.querySelector('[data-card-family]')?.getAttribute('aria-pressed') === 'true'`);
    await click('[data-card-family]');
    await until(`Boolean(document.querySelector('.catalog-results [data-card-id="card:hero"] input[type="checkbox"]'))`);
    await click('.catalog-results [data-card-id="card:hero"] input[type="checkbox"]');
    await until(`Boolean(document.querySelector('.card-selection-toolbar'))`);
    await click('.card-preview-more');
    await until(`Boolean(document.querySelector('[role="menu"]'))`);
    await key('Escape');
    await until(`!document.querySelector('[role="menu"]')`);
    expect(await evaluate(`Boolean(document.querySelector('.card-selection-toolbar')) && ${selected('build')}`)).toBe(true);
    await key('Escape');
    await until(`!document.querySelector('.card-selection-toolbar')`);
    expect(await evaluate(selected('build'))).toBe(true);
    await key('Escape');
    await until(selected('hero'));
  });

  it('editor Escape consumes its own step before Hero return', async () => {
    await openHero();
    await click(mini('build'));
    await until(`Boolean(document.querySelector('.card-title-edit:not(:disabled)'))`);
    await click('.card-title-edit');
    await until(`Boolean(document.querySelector('.card-edit textarea'))`);
    await key('Escape');
    await until(`!document.querySelector('.card-edit textarea')`);
    expect(await evaluate(selected('build'))).toBe(true);
    await key('Escape');
    await until(selected('hero'));
  });

  it('Review Space is safe twice; Escape closes its menu before returning to Hero', async () => {
    await render({ review: true });
    const scroll = await openHero();
    await click(mini('review'));
    await until(selected('review'));
    await evaluate(`document.querySelector('.card-preview-title').focus()`);
    await key(' ', 'Space');
    await until(`document.activeElement === document.querySelector('.card-review-menu')`);
    await key(' ', 'Space');
    expect(await evaluate(`document.activeElement === document.querySelector('.card-review-menu')`)).toBe(true);
    expect(await evaluate('window.heroReturnTest.requests')).toEqual([]);
    await key('Escape');
    await until(`!document.querySelector('.card-review-menu')`);
    expect(await evaluate(selected('review'))).toBe(true);
    expect(await evaluate(`document.activeElement === document.querySelector('.card-state-review')`)).toBe(true);
    await key('Escape');
    await expectHero(scroll, mini('review'), false);
  });

  it.each(['tile', 'link', 'tag', 'family'])('%s navigation to another card clears the return target', async origin => {
    await openHero(origin === 'family');
    await click(mini('build'));
    if (origin === 'tile') {
      await click('[data-card-family]');
      await until(`Boolean(document.querySelector(${JSON.stringify(tile('review'))}))`);
      await click(tile('review'));
    }
    if (origin === 'link') await click('.card-preview-document a');
    if (origin === 'tag') {
      await click('.card-preview-tags .tag-badge-link');
    }
    if (origin === 'family') await click(row('review'));
    await until(selected('review'));
    expect(await evaluate(`Boolean(document.querySelector('.card-preview-parent kbd'))`)).toBe(false);
    await key('Escape');
    await until(`!document.querySelector('.card-preview')`);
  });

  it('closing and reopening the same Sub Card does not resurrect the target', async () => {
    await openHero();
    await click(mini('build'));
    await click('.card-preview-tools button');
    await click(tile('build'));
    expect(await evaluate(`Boolean(document.querySelector('.card-preview-parent kbd'))`)).toBe(false);
    await key('Escape');
    await expectClosed(tile('build'));
  });

  it('a direct card URL and a Hero content link do not create a return target', async () => {
    await render({ card: 'card:build' });
    await until(selected('build'));
    expect(await evaluate(`Boolean(document.querySelector('.card-preview-parent kbd'))`)).toBe(false);
    await key('Escape');
    await until(`!document.querySelector('.card-preview')`);
    // The closed card's column goes and the tiles travel back to the full width before the Hero is aimed at.
    await waitForLayout(evaluate, '[data-card-id]');
    await openHero();
    await click('.card-preview-document a');
    await until(selected('design'));
    expect(await evaluate(`Boolean(document.querySelector('.card-preview-parent kbd'))`)).toBe(false);
  });

  it('search and switching decks clear the target', async () => {
    await openHero();
    await click(mini('build'));
    await click('.deck-toolbar-search input');
    await send('Input.insertText', { text: 'Build' });
    await until(`!document.querySelector('.card-preview-parent kbd')`);
    await evaluate(`document.querySelector('.card-preview-title').focus()`);
    await key('Escape');
    await until(`!document.querySelector('.card-preview')`);
    await render();
    await openHero();
    await click(mini('build'));
    await click('[data-deck-cover="other"]');
    await until(`new URLSearchParams(location.search).get('deck') === 'other' && !document.querySelector('.card-preview')`);
  });

  it('uses the Russian return hint', async () => {
    await render({ lang: 'ru' });
    await openHero();
    await click(mini('build'));
    expect(await evaluate(`document.querySelector('.card-preview-parent').title`)).toBe('Вернуться к Hero: Test Hero · Esc');
  });

  it.each(['dark', 'light'].flatMap(theme => [[1440, false, theme], [375, true, theme]] as const))('family keeps metadata and one toolbar line at %s px (touch %s, %s)', async (width, touch, theme) => {
    await send('Emulation.setDeviceMetricsOverride', { width, height: 1000, deviceScaleFactor: 1, mobile: false });
    await send('Emulation.setTouchEmulationEnabled', { enabled: touch, maxTouchPoints: 1 });
    try {
      await render({ family: true, card: 'card:hero', lang: 'ru', theme });
      await until(`Boolean(document.querySelector('.card-title-edit:not(:disabled)'))`);
      await click('[data-card-family]');
      await until(`Boolean(document.querySelector('.card-family-panel'))`);
      await waitForLayout(evaluate, '.card-family-panel');
      const layout = await evaluate(`(() => {
        const panel = document.querySelector('.card-family-panel');
        const buttons = [...panel.querySelectorAll('.card-family-heading button')].map(button => button.getBoundingClientRect()).filter(box => box.width);
        const rows = [...panel.querySelectorAll('.card-family-row-main')].map(row => ({ height: row.getBoundingClientRect().height, tagged: Boolean(row.querySelector('.card-family-row-tags')),
          inlineTags: !row.querySelector('.card-family-row-tags') || row.querySelector('.card-family-row-title')?.contains(row.querySelector('.card-family-row-tags')) }));
        return { lines: new Set(buttons.map(box => Math.round(box.top))).size, minTarget: Math.min(...buttons.map(box => Math.min(box.width, box.height))),
          separate: buttons.every((box, index) => buttons.every((other, otherIndex) => index === otherIndex || box.right <= other.left || other.right <= box.left || box.bottom <= other.top || other.bottom <= box.top)),
          overflow: panel.scrollWidth > panel.clientWidth, rows, text: panel.textContent,
          hand: panel.querySelector('.card-hand-indicator')?.getAttribute('aria-label') };
      })()`);
      expect(layout.lines).toBe(1);
      expect(layout.separate).toBe(true);
      expect(layout.minTarget).toBeGreaterThanOrEqual(touch ? 44 : 30);
      expect(layout.overflow).toBe(false);
      const tagged = layout.rows.filter((row: { tagged: boolean }) => row.tagged).map((row: { height: number }) => row.height);
      const untagged = layout.rows.filter((row: { tagged: boolean }) => !row.tagged).map((row: { height: number }) => row.height);
      expect(tagged.length).toBeGreaterThan(0);
      expect(untagged.length).toBeGreaterThan(0);
      expect(Math.max(...tagged) - Math.min(...tagged)).toBeLessThanOrEqual(1);
      expect(Math.max(...untagged) - Math.min(...untagged)).toBeLessThanOrEqual(1);
      expect(layout.rows.every((row: { inlineTags: boolean }) => row.inlineTags)).toBe(true);
      expect(Math.max(...tagged)).toBeLessThanOrEqual(Math.max(...untagged) + 1);
      expect(layout.text).toContain('1 из 5 принято');
      expect(layout.text).toContain('Просрочено');
      expect(layout.text).toContain('Вопросов: 1');
      expect(layout.hand).toContain('слот 1');
      await click('.card-family-heading button:has(.lucide-filter)');
      await until(`document.querySelectorAll('.card-family-list .card-family-row').length === 5`);
      await click('.card-family-heading-title button');
      await send('Input.insertText', { text: 'Integrate' });
      await until(`document.querySelectorAll('.card-family-list .card-family-row').length === 1`);
      expect(await evaluate(`document.querySelector('.card-family-list').textContent`)).toContain('Заблокирована');
      await click('.card-family-heading-title button');
      await evaluate(`document.querySelector(${JSON.stringify(row('build'))}).focus()`);
      await key('ArrowDown');
      expect(await evaluate(`document.activeElement === document.querySelector(${JSON.stringify(row('review'))})`)).toBe(true);
      if (touch) {
        await click('.card-family-overflow');
        expect(await evaluate(`document.querySelector('[role="menu"]').textContent`)).toContain('Прикрепить существующие Sub Cards');
        await waitForLayout(evaluate, '[role="menu"]');
        // 2026-11-12: DOM presence alone misses menus painted below the phone's full-screen card.
        expect(await evaluate(`(() => { const item = document.querySelector('[role="menuitem"]'), box = item.getBoundingClientRect();
          return item.contains(document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2)); })()`)).toBe(true);
        await evaluate(`document.querySelector('[role="menuitem"][aria-haspopup="menu"]').focus()`);
        await key('ArrowRight');
        await until(`Boolean(document.querySelector('.card-family-order-menu'))`);
        await waitForLayout(evaluate, '.card-family-order-menu');
        expect(await evaluate(`(() => { const box = document.querySelector('.card-family-order-menu').getBoundingClientRect();
          return box.left >= 0 && box.right <= innerWidth; })()`)).toBe(true);
        await click('.card-family-order-menu [role="menuitemradio"][data-state="checked"]');
        await until(`!document.querySelector('[role="menu"]')`);
        // 2026-12-07: Radix returns focus a task after it removes the layer; a read in that same instant finds the page.
        await until(`document.activeElement === document.querySelector('.card-family-overflow')`);
      }
    } finally {
      await send('Emulation.setTouchEmulationEnabled', { enabled: false });
    }
  });

  it.each([1440, 375])('keeps long family titles and extra tags independently reachable at %s px', async width => {
    await send('Emulation.setDeviceMetricsOverride', { width, height: 1000, deviceScaleFactor: 1, mobile: false });
    await send('Emulation.setTouchEmulationEnabled', { enabled: width === 375, maxTouchPoints: 1 });
    try {
      const buildTitle = 'Проверить, как звучит посадка пассажиров на ночной паром';
      await render({ family: true, card: 'card:hero', buildTitle, tags: ['related', 'очень-длинное-название-тега', 'third', 'fourth'], lang: 'ru' });
      await until(`Boolean(document.querySelector('.card-title-edit:not(:disabled)'))`);
      await click('[data-card-family]');
      await until(`Boolean(document.querySelector('.card-family-list .tag-overflow'))`);
      const targets = await evaluate(`(() => {
        const row = document.querySelector('.card-family-list [data-card-id="card:build"]');
        const title = row.querySelector('.card-family-row-open strong').getBoundingClientRect();
        const tags = row.querySelector('.card-family-row-tags').getBoundingClientRect();
        const more = row.querySelector('.tag-overflow').getBoundingClientRect();
        const grip = row.querySelector('.card-family-drag-handle').getBoundingClientRect();
        return { clear: title.right <= tags.left || title.bottom <= tags.top, secondLine: title.height >= 2 * parseFloat(getComputedStyle(row.querySelector('strong')).lineHeight),
          grip: Math.min(grip.width, grip.height), name: row.querySelector('.card-family-row-open').getAttribute('aria-label'), titleWidth: title.width, tagsWidth: tags.width,
          moreReachable: Boolean(document.elementFromPoint(more.left + more.width / 2, more.top + more.height / 2)?.closest('.tag-overflow')) };
      })()`);
      expect(targets.clear).toBe(true);
      expect(targets.name).toContain(buildTitle);
      if (width === 375) { expect(targets.secondLine).toBe(true); expect(targets.grip).toBeGreaterThanOrEqual(touchTargetPx); }
      expect(targets.titleWidth).toBeGreaterThan(40);
      expect(targets.tagsWidth).toBeGreaterThan(20);
      expect(targets.moreReachable).toBe(true);
      await click('.card-family-list [data-card-id="card:build"] .tag-overflow');
      await until(`Boolean(document.querySelector('.card-tag-menu'))`);
      expect(await evaluate(`document.querySelector('.card-tag-menu').textContent`)).toContain('fourth');
      await key('Escape');
      await click(row('build'));
      await until(selected('build'));
    } finally { await send('Emulation.setTouchEmulationEnabled', { enabled: false }); await send('Emulation.clearDeviceMetricsOverride'); }
  });

  it('keeps dependency search and focus through a cycle and a refused write; closes only after saving', async () => {
    await send('Emulation.setDeviceMetricsOverride', { width: 375, height: 812, deviceScaleFactor: 1, mobile: false });
    await render({ family: true, card: 'card:build', rejectDependencyOnce: true });
    await click('.card-preview-action-rail [aria-controls$="-dependencies"]:not(:disabled)');
    expect(await evaluate(`document.querySelector('.card-dependencies-heading').innerText`)).toContain('Build Hero');
    await click('.card-dependencies-add button');
    expect(await evaluate(`document.activeElement.labels[0].innerText`)).toBe('Find a prerequisite');
    await send('Input.insertText', { text: 'Arena' });
    const cycle = '.card-dependencies-option[aria-disabled="true"]';
    await until(`document.querySelector(${JSON.stringify(cycle)})?.innerText.includes('Build Hero → Integrate Arena → Build Hero')`);
    await click(cycle);
    expect(await evaluate('window.heroReturnTest.requests')).toHaveLength(0);
    expect(await evaluate('document.activeElement.value')).toBe('Arena');
    const valid = '.card-dependencies-option:not([aria-disabled="true"], :disabled)';
    await click(valid);
    await until(`document.querySelector('.card-dependencies-notice') && document.activeElement.value === 'Arena'`);
    await click(valid);
    await until(`document.activeElement.matches('.card-dependencies-add button') && !document.querySelector('.card-dependencies-search')`);
    expect(await evaluate(`document.querySelector('.card-dependencies-row .dependency-card-title').textContent`)).toBe('Plan Arena');
    expect(await evaluate('window.heroReturnTest.requests')).toHaveLength(2);
  });

  it.each(['en', 'ru'])('shows only the open card’s change and discloses its eight batch neighbours by ID (%s)', async lang => {
    const cardId = 'card:build', title = 'State: review', reason = 'Keep State: review in the notes.';
    const cards = [{ id: 'card:design', title }, ...Array.from({ length: 7 }, (_, i) => ({ id: 'card:neighbour-' + i, title: 'Pass ' + i })), { id: cardId, title }];
    const at = '2026-11-18T09:30:00.000Z';
    const event = { id: 'batch', schema: 1, at, action: 'bulk-edit-cards', actor: 'Deckmate', actorMemberId: 'alex', summary: 'Batch', cards, deckIds: ['mixed'],
      changes: [{ field: 'state', from: 'review', to: 'started', reason }], headline: false, details: ['Original journal note.'] };
    const historyPage = { events: [event], warnings: [], nextCursor: null };
    await render({ family: true, card: cardId, lang, historyPage });
    await click('.card-preview-action-rail [aria-controls$="-history"]:not(:disabled)');
    await until(`document.querySelector('.card-history-change')`);
    expect(await evaluate(`document.querySelector('.card-history-earlier').textContent`)).toBe(lang === 'en' ? 'Earlier changes were not recorded in the journal' : 'Раньше изменения не записывались в журнал');
    expect(await evaluate(`document.querySelector('.card-history-phrase').innerText`)).toBe(lang === 'en' ? 'State: Review → Started' : 'Статус: Приёмка → В работе');
    expect(await evaluate(`document.querySelector('.card-history-reason').innerText`)).toBe((lang === 'en' ? 'Requested changes: ' : 'Причина возврата: ') + reason);
    expect(await evaluate(`document.querySelector('.card-history-feed').textContent`)).not.toMatch(/Batch|Original journal note\.|Pass 1/u);
    const toggle = '.card-history-disclosure';
    expect(await evaluate(`document.querySelector('${toggle}').textContent`)).toBe(lang === 'en' ? 'With 8 more cards' : 'Вместе с ещё 8 карточками');
    await evaluate(`document.querySelector('${toggle}').focus()`);
    await key('Enter');
    await until(`document.querySelector('${toggle}').getAttribute('aria-expanded') === 'true'`);
    expect(await evaluate(`Array.from(document.getElementById(document.querySelector('${toggle}').getAttribute('aria-controls')).querySelectorAll('a'), a => a.innerText)`)).toEqual(cards.slice(0, 8).map(card => card.title));
    await key('Enter');
    await until(`document.querySelector('${toggle}').getAttribute('aria-expanded') === 'false'`);
    await key('Enter');
    await key('Tab');
    await key('Enter');
    await until(selected('design'));
    await render({ card: cardId, lang, historyPage: { ...historyPage, events: [{ ...event, action: 'create-card', cards: [cards[8]], changes: [{ field: 'created' }] }] } });
    await click('.card-preview-action-rail [aria-controls$="-history"]:not(:disabled)');
    await until(`document.querySelector('.card-history-caption')`);
    expect(await evaluate(`Boolean(document.querySelector('.card-history-earlier'))`)).toBe(false);
    expect(await evaluate(`document.querySelector('.card-history-phrase').innerText`)).toBe(lang === 'en' ? 'Card created' : 'Карточка создана');
    expect(await evaluate(`document.querySelector('.card-history-caption').textContent`)).toContain('Alex · ');
  });

  it('keeps keyboard focus during history paging and moves it to the first appended change', async () => {
    const cardId = 'card:build';
    const event = { id: 'recent', schema: 1, at: '2026-11-18T09:30:00.000Z', action: 'set-card-state', actor: 'Alex', actorMemberId: 'alex',
      summary: 'Started', cards: [{ id: cardId, title: 'Build Hero' }], deckIds: ['mixed'], changes: [{ field: 'state', from: 'not-started', to: 'started' }], headline: false };
    const pager = '.card-history-more button';
    await render({ card: cardId, historyPage: { events: [event], warnings: [], nextCursor: 'older' } });
    await callFunction(`older => {
      const original = window.fetch;
      window.fetch = (input, ...args) => {
        const url = new URL(String(input), location.href);
        if (url.pathname !== '/api/card-activity' || url.searchParams.get('cursor') !== 'older') return original(input, ...args);
        window.fetch = original;
        return new Promise(resolve => { window.finishHistoryPage = () => resolve(Response.json({ events: [older], warnings: [], nextCursor: null })); });
      };
    }`, { ...event, id: 'older', at: '2026-11-18T09:29:00.000Z', changes: [{ field: 'created' }] });
    await click('.card-preview-action-rail [aria-controls$="-history"]:not(:disabled)');
    await until(`document.querySelector('${pager}')`);
    await evaluate(`document.querySelector('.card-history-heading button').focus()`);
    await key('Tab');
    expect(await evaluate(`document.activeElement.matches('${pager}:focus-visible')`)).toBe(true);
    await key('Enter');
    await until(`window.finishHistoryPage && document.activeElement.matches('${pager}[aria-disabled="true"]')`);
    await evaluate('window.finishHistoryPage()');
    await until(`document.activeElement.matches('.card-history-change') && document.activeElement.innerText.includes('Card created')`);
    expect(await evaluate(`Boolean(document.querySelector('${pager}'))`)).toBe(false);
    expect(await evaluate(`getComputedStyle(document.activeElement).outlineWidth`)).toBe('2px');
  });

  it('names no single-key shortcut on the open card while those shortcuts are turned off', async () => {
    const key = 'deckmate-single-key-shortcuts';
    const prefer = (value: string) => evaluate(`localStorage.setItem('${key}', '${value}'); window.dispatchEvent(new StorageEvent('storage', { key: '${key}' }))`);
    const hint = `(() => { const focus = document.querySelector('.card-preview-focus'); return { keys: focus.getAttribute('aria-keyshortcuts'), named: focus.title.endsWith('(F)'), glyph: focus.querySelector('kbd, .keys')?.textContent ?? null }; })()`;
    await render({ card: 'card:build' });
    await until(`Boolean(document.querySelector('.card-preview-focus'))`);
    expect(await evaluate(hint)).toEqual({ keys: 'F', named: true, glyph: 'F' });
    try {
      await prefer('off');
      await until(`!document.querySelector('.card-preview-focus').hasAttribute('aria-keyshortcuts')`);
      expect(await evaluate(hint)).toEqual({ keys: null, named: false, glyph: null });
    } finally { await prefer('on'); }
  });

  it('family preserves draft, attachment, detach confirmation and keyboard ordering actions', async () => {
    await render({ family: true, card: 'card:hero' });
    await until(`Boolean(document.querySelector('.card-title-edit:not(:disabled)'))`);
    await click('[data-card-family]');
    await click('[data-new-subcard]');
    await until(`Boolean(document.querySelector('.card-family-composer textarea'))`);
    await send('Input.insertText', { text: 'Arena draft\nKeep this description' });
    await click('[data-new-subcard]');
    expect(await evaluate(`document.querySelector('.card-family-composer-slot').hidden`)).toBe(true);
    await click('[data-new-subcard]');
    expect(await evaluate(`document.querySelector('.card-family-composer textarea').value`)).toBe('Arena draft\nKeep this description');
    await key('Escape');
    await until(`Boolean(document.querySelector('.card-family-composer-discard'))`);
    await click('.card-family-composer-discard .button-outline');
    await until(`!document.querySelector('.card-family-composer')`);
    expect(await evaluate(`({ active: document.activeElement?.getAttribute('aria-label'), disabled: document.querySelector('[data-new-subcard]').disabled })`))
      .toEqual({ active: 'New Sub Card', disabled: false });
    await click('.card-family-actions button:has(.lucide-link-2)');
    await until(`Boolean(document.querySelector('.attach-subcards-dialog'))`);
    await key('Escape');
    await until(`!document.querySelector('.attach-subcards-dialog')`);
    await click('.card-family-actions button:has(.lucide-arrow-down-up)');
    await click('[role="menuitemradio"][data-state="unchecked"]');
    await until(`Boolean(document.querySelector('.card-family-group'))`);
    // 2026-12-07: the menu plays its exit first; a press on the trigger meanwhile belongs to the closing menu.
    await until(`!document.querySelector('[role="menu"]')`);
    await click('.card-family-actions button:has(.lucide-arrow-down-up)');
    await click('[role="menuitemradio"]');
    await until(`!document.querySelector('.card-family-group')`);
    await waitForLayout(evaluate, '.card-family-list');
    const grip = '.card-family-list [data-card-id="card:planned"] .card-family-drag-handle';
    await evaluate(`document.querySelector(${JSON.stringify(grip)}).focus()`);
    await key(' ', 'Space');
    await until(`Boolean(document.querySelector('.card-family-list.is-dragging'))`);
    const startTop = await evaluate(`document.querySelector('.card-family-drag-overlay').getBoundingClientRect().top`);
    await key('ArrowUp');
    expect(await evaluate(`document.querySelector('.card-family-drag-overlay').getBoundingClientRect().top`)).toBeLessThan(startTop);
    await key(' ', 'Space');
    await until(`!document.querySelector('.card-family-list.is-dragging')`);
    await until(`window.heroReturnTest.requests.some(request => request.action === 'reorder-subcards')`);
    const reorder = await evaluate(`window.heroReturnTest.requests.find(request => request.action === 'reorder-subcards')`);
    expect(reorder.cardIds.indexOf('card:planned')).toBeLessThan(reorder.cardIds.indexOf('card:review'));
    await click('.card-family-list [data-card-id="card:planned"] .card-family-detach button');
    expect(await evaluate(`window.heroReturnTest.requests.filter(request => request.action === 'set-card-parent').length`)).toBe(0);
    await click('.card-family-detach-confirm .button-outline');
    await until(`window.heroReturnTest.requests.some(request => request.action === 'set-card-parent')`);
    expect(await evaluate(`window.heroReturnTest.requests.find(request => request.action === 'set-card-parent')`))
      .toMatchObject({ cardId: 'card:planned', expectedParentId: 'card:hero', parentId: null, sourceHash: 'hero-hash', manifestHash: 'manifest-hash' });
  });

  it('opens the family in its deck table without matching unrelated cards', async () => {
    await render({ family: true, card: 'card:hero' });
    await until(`Boolean(document.querySelector('.card-title-edit:not(:disabled)'))`);
    await click('[data-card-family]');
    // Keep the HTTP fixture after a document navigation; Deck still reads the actual destination's filters.
    await evaluate(`navigation.addEventListener('navigate', event => event.intercept({ handler: () =>
      window.heroReturnTest.render({ family: true, query: new URL(event.destination.url).search }) }), { once: true })`);
    await click('.card-family-actions button:has(.lucide-arrow-up-right)');
    await until(`!document.querySelector('.card-preview') && new URLSearchParams(location.search).get('layout') === 'table'`);
    await until(`document.querySelectorAll('.catalog-results [data-card-id]').length === 7`);
    expect(await evaluate(`[...document.querySelectorAll('.catalog-results [data-card-id]')].map(row => row.dataset.cardId).sort()`))
      .toEqual(['card:blocked', 'card:build', 'card:design', 'card:hero', 'card:planned', 'card:question', 'card:review']);
    expect(await evaluate(`new URLSearchParams(location.search).get('deck')`)).toBe('mixed');
  });

  it.each(['hero', 'task', 'doc', 'subcard'].flatMap(kind =>
    [[kind, 1700, 1000, 'en'], [kind, 375, 812, 'ru']] as const))('%s: unlinked tags reveal and focus the tags section at %s×%s (%s)', async (kind, width, height, lang) => {
    await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
    const card = kind === 'subcard' ? 'build' : 'hero';
    await render({ card: 'card:' + card, kind: kind === 'subcard' ? 'hero' : kind, tags: ['unlinked', 'personal'], lang });
    await until(`Boolean(document.querySelector('.card-title-edit:not(:disabled)'))`);
    for (const name of ['unlinked', 'personal', 'unlinked']) {
      const tag = `.card-preview-tags .tag-badge-link[aria-label="${name}"]`;
      // 2026-11-08: returning from the stacked properties panel must reveal the tag below the sticky toolbar before clicking.
      if (width <= 760) await evaluate(`document.querySelector(${JSON.stringify(tag)}).scrollIntoView({ block: 'center', behavior: 'instant' })`);
      await click(tag);
      // 2026-11-10: the bounded tag strip opens the full section on its first actionable chip, not its container.
      await until(`document.activeElement === document.querySelector('section[data-property="tags"] .card-properties-tag-chip:not(:disabled)')`);
      const section = await evaluate(`(() => {
        const target = document.querySelector('section[data-property="tags"]');
        const heading = target.querySelector('h3');
        const box = heading.getBoundingClientRect();
        return { visible: !target.closest('.card-properties-slot').hidden,
          top: box.top, bottom: box.bottom, toolbarBottom: innerWidth <= 760 ? document.querySelector('.card-preview-action-rail').getBoundingClientRect().bottom : document.querySelector('.deck-open-toolbar').getBoundingClientRect().bottom,
          hit: heading.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2)) };
      })()`);
      expect(section.visible).toBe(true);
      expect(section.top).toBeGreaterThanOrEqual(section.toolbarBottom + 8);
      expect(section.bottom).toBeLessThan(height);
      expect(section.hit).toBe(true);
      expect(await evaluate(selected(card))).toBe(true);
      // 2026-11-10: the open panel lies over the card and the card is inert; Escape closes it before the next tag.
      await key('Escape');
      await until(`document.querySelector('.card-properties-slot')?.hidden === true`);
    }
  });

  it.each(['hero', 'task', 'doc', 'subcard'])('%s copies ID and URL independently from its menu', async kind => {
    const card = kind === 'subcard' ? 'build' : 'hero';
    await render({ card: 'card:' + card, kind: kind === 'subcard' ? 'hero' : kind, tags: [] });
    await until(`Boolean(document.querySelector('.card-title-edit:not(:disabled)'))`);
    expect(await evaluate(`Boolean(document.querySelector('.card-preview-dock .card-id-chip'))`)).toBe(true);
    await evaluate(`Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async text => { window.copiedCardId = text; } } })`);
    await click('.card-preview-more');
    const id = await evaluate(`document.querySelector('.card-more-menu [role="menuitem"]:nth-child(2)').textContent.replace('Copy ID ', '')`);
    await click('.card-more-menu [role="menuitem"]:nth-child(2)');
    await until(`document.querySelector('.card-id-feedback')?.textContent === 'Copied'`);
    expect(await evaluate(`Boolean(document.querySelector('.card-preview-state-notice'))`)).toBe(false);
    expect(await evaluate(`window.copiedCardId`)).toBe(id);
    // 2026-12-07: the menu plays its exit first; a press on the trigger meanwhile belongs to the closing menu.
    await until(`!document.querySelector('.card-more-menu')`);
    await click('.card-preview-more');
    await click('.card-more-menu [role="menuitem"]:nth-child(3)');
    expect(await evaluate(`window.copiedCardId`)).toBe(await evaluate(`location.origin + '/r/${id}?source=sandbox'`));
  });

  // 2026-11-10: every section of the open card (Properties … History, and Sub Cards) opens as one
  // full-height column right against the card's rail, over the deck's cards, which are dimmed and inert; a press on them
  // closes the column and the card stays open and live.
  it('lays every card section over the dimmed, inert deck cards in one column that a press on them closes', async () => {
    await send('Emulation.setDeviceMetricsOverride', { width: 1700, height: 1000, deviceScaleFactor: 1, mobile: false });
    await render();
    await openHero();
    const state = () => evaluate(`(() => {
      const results = document.querySelector('.catalog-results');
      const layer = document.querySelector('.card-section-column:not([hidden])');
      const rail = document.querySelector('.card-preview-action-rail').getBoundingClientRect();
      return { offset: layer ? Math.round(layer.getBoundingClientRect().left - rail.right) : null,
        top: layer ? Math.round(layer.getBoundingClientRect().top - document.querySelector('.card-preview-layout').getBoundingClientRect().top) : null,
        dimmed: getComputedStyle(results, '::after').content !== 'none',
        inert: results.inert,
        cardLive: !document.querySelector('.card-preview-sheet').inert };
    })()`);
    // The column appears without motion; this also waits out any running animation before measuring.
    const settled = (selector: string) => session.until(() => callFunction(`selector => { const layer = document.querySelector(selector);
      return Boolean(layer) && layer.getAnimations().every(animation => animation.playState === 'finished'); }`, selector));
    const pressDeck = async () => {
      const point = await evaluate(`(() => { const box = document.querySelector('.catalog-results').getBoundingClientRect(); return { x: box.right - 24, y: box.top + 120 }; })()`) as { x: number; y: number };
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', button: 'left', clickCount: 1, ...point });
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', button: 'left', clickCount: 1, ...point });
      await delay(120);
    };
    const properties = '.card-preview-action-rail button[aria-controls$="-properties"]';
    await click(properties);
    await until(`document.querySelector('.card-properties-slot')?.hidden === false`);
    await settled('.card-properties-slot:not([hidden])');
    // 2026-11-10: the regression is panel/rail alignment; its gap belongs to the shared visual system.
    const railGap = await evaluate(`parseFloat(getComputedStyle(document.querySelector('.card-preview')).getPropertyValue('--preview-rail-gap'))`);
    expect(await state()).toEqual({ offset: railGap, top: -8, dimmed: true, inert: true, cardLive: true });
    await pressDeck();
    await until(`document.querySelector('.card-properties-slot')?.hidden === true`);
    expect(await evaluate(selected('hero'))).toBe(true);
    expect(await evaluate(`document.activeElement === document.querySelector('${properties}')`)).toBe(true);
    expect(await state()).toEqual({ offset: null, top: null, dimmed: false, inert: false, cardLive: true });
    // Sub Cards opens in the same column.
    await click('.card-preview-action-rail [data-card-family]');
    await until(`Boolean(document.querySelector('.card-section-column.card-family-slot'))`);
    await settled('.card-section-column.card-family-slot');
    expect(await state()).toEqual({ offset: railGap, top: -8, dimmed: true, inert: true, cardLive: true });
    await pressDeck();
    await until(`!document.querySelector('.card-family-panel')`);
    expect(await evaluate(selected('hero'))).toBe(true);
    expect(await evaluate(`document.activeElement === document.querySelector('.card-preview-action-rail [data-card-family]')`)).toBe(true);
    expect(await state()).toEqual({ offset: null, top: null, dimmed: false, inert: false, cardLive: true });
  });

  // 2026-12-24: the cards travel out from under whatever opens in the empty left column. Boxes and DOM order do not show
  // what is painted on top, so in every frame of a travel the page is asked which element lies where a card and the panel
  // meet, and the panel's ground has to be opaque for the card not to show through.
  it('keeps every opening deck panel above the cards that travel out from under it', async () => {
    const panel = '.catalog-content-layout > :is(.deck-overview, .deck-summary)';
    const rail = (index: number) => `.deck-action-rail button[aria-pressed]:nth-child(${index} of [aria-pressed])`;
    await evaluate(`(() => {
      const seen = window.panelCover = { met: 0, above: [], ground: '', stop: () => cancelAnimationFrame(next) };
      const look = () => {
        next = requestAnimationFrame(look);
        const panel = document.querySelector(${JSON.stringify(panel)});
        if (!panel || !document.querySelector('.catalog-results[data-card-layout-moving]')) return;
        const box = panel.getBoundingClientRect();
        seen.ground = getComputedStyle(panel).backgroundColor;
        for (const card of document.querySelectorAll('.catalog-results [data-card-id]')) {
          const rect = card.getBoundingClientRect();
          const left = Math.max(rect.left, box.left), right = Math.min(rect.right, box.right), top = Math.max(rect.top, box.top), bottom = Math.min(rect.bottom, box.bottom, innerHeight);
          if (right - left < 4 || bottom - top < 4) continue;
          seen.met += 1;
          if (!panel.contains(document.elementFromPoint((left + right) / 2, (top + bottom) / 2))) seen.above.push(card.dataset.cardId);
        }
      };
      let next = requestAnimationFrame(look);
    })()`);
    try {
      for (const [index, name] of ['Info', 'Ordering', 'Tags', 'Activity'].entries()) {
        await evaluate(`Object.assign(window.panelCover, { met: 0, above: [], ground: '' })`);
        await click(rail(index + 1));
        await until(`document.querySelector(${JSON.stringify(panel)})`);
        await waitForLayout(evaluate, '.catalog-results, .catalog-results [data-card-id]');
        const cover = await evaluate('({ ...window.panelCover, stop: undefined })') as { met: number; above: string[]; ground: string };
        expect(cover.met, name + ': cards met the panel on their way').toBeGreaterThan(0);
        expect(cover.above, name + ': cards painted over the panel').toEqual([]);
        expect(cover.ground, name + ': an opaque ground').toMatch(/^rgb\(/u);
        await click(rail(index + 1));
        await until(`!document.querySelector(${JSON.stringify(panel)})`);
        await waitForLayout(evaluate, '.catalog-results, .catalog-results [data-card-id]');
      }
    } finally { await evaluate('window.panelCover.stop()'); }
  });

  // 2026-12-24: Sub Cards lies over the cards beside the deck, so a card closed from it gives them back their width as a
  // card closed from its text does.
  it('carries the cards to their places when the card closes with Sub Cards open', async () => {
    await click(tile('hero'));
    await until(selected('hero'));
    await click('.card-preview-action-rail [data-card-family]');
    await until(`document.querySelector('.card-family-slot .card-family-panel')`);
    await waitForLayout(evaluate, '.catalog-results, .card-section-column');
    await evaluate(`(() => {
      const shifts = new PerformanceObserver(list => { for (const entry of list.getEntries()) seen.shift += entry.value; });
      const seen = window.closing = { shift: 0, frames: 0, stop: () => { cancelAnimationFrame(next); shifts.disconnect(); } };
      shifts.observe({ type: 'layout-shift' });
      const look = () => { next = requestAnimationFrame(look); if (document.querySelector('.catalog-results[data-card-layout-moving]')) seen.frames += 1; };
      let next = requestAnimationFrame(look);
    })()`);
    try {
      await click('.card-preview-tools button');
      await expectClosed();
      await waitForLayout(evaluate, '.catalog-results, .catalog-results [data-card-id]');
      const closing = await evaluate('({ ...window.closing, stop: undefined })') as { shift: number; frames: number };
      expect(closing.frames).toBeGreaterThan(0);
      expect(closing.shift).toBeLessThanOrEqual(0.00001);
    } finally { await evaluate('window.closing.stop()'); }
  });

  // 2026-12-25: Sub Cards makes the cards inert, so the Hero's tile takes focus only in the commit that closes the card.
  // The scroll that shows it has to come before that commit, or the row held for the change of width takes it back.
  it.each(['cards', 'table'])('shows the Hero that takes focus when the card closes from Sub Cards with its place in the %s out of view', async layout => {
    const opener = layout === 'cards' ? tile('hero') : '.catalog-results [data-card-id="card:hero"] .catalog-table-title';
    await evaluate(`window.heroReturnTest.render({ family: true, crowd: 200, query: 'view=deck&deck=mixed&catalogSource=sandbox&layout=${layout}&order=title' })`);
    await click(opener);
    await until(`${selected('hero')} && document.querySelector('.card-title-edit:not(:disabled)')`);
    await waitForLayout(evaluate, '.catalog-results, .card-preview');
    const shown = () => callFunction(`selector => { const box = document.querySelector(selector).getBoundingClientRect(), header = document.querySelector('.deck-open-toolbar').getBoundingClientRect().bottom;
      return (Math.min(box.bottom, innerHeight) - Math.max(box.top, header)) / box.height; }`, opener) as Promise<number>;
    // Five rows further down, where the pinned header stays pinned whichever row is kept.
    await callFunction(`selector => { document.querySelector('.workspace-main').scrollTop += document.querySelector(selector).getBoundingClientRect().bottom + 5 * 163 - innerHeight / 2; }`, opener);
    await waitForLayout(evaluate, '.catalog-results, .card-preview');
    expect(await shown(), 'the Hero is out of view').toBeLessThanOrEqual(0);
    await click('.card-preview-action-rail [data-card-family]');
    await until(`document.querySelector('.card-family-slot .card-family-panel')`);
    await waitForLayout(evaluate, '.catalog-results, .card-section-column');
    await click('.card-preview-tools button');
    await expectClosed(opener);
    await waitForLayout(evaluate, '.catalog-results, .catalog-results [data-card-id]');
    expect(await shown(), 'the focused place shows at least half').toBeGreaterThanOrEqual(.5);
  });

  // 2026-12-30: an open section makes the cards inert, and an inert tile or table row refuses focus. Asked at the press on ×,
  // the opener of a card that is no Hero left focus on body, and Tab started the page over.
  // With the summary shown no card changes its place, yet the page moved: × still held focus while the card was removed, and
  // the browser answered with a layout in the middle of the commit and scrolled by a row or two.
  it.each([
    ['cards', 'in view', 'collapsed'], ['cards', 'out of view', 'collapsed'], ['cards', 'in view', 'shown'], ['table', 'in view', 'collapsed'], ['table', 'out of view', 'collapsed'],
  ])('returns focus to a Task in the %s, %s, the summary %s, when its × closes it with a section open', async (layout, place, summary) => {
    const opener = layout === 'cards' ? tile('review') : '.catalog-results [data-card-id="card:review"] .catalog-table-title';
    await evaluate(`window.heroReturnTest.render({ family: true, crowd: 200, query: 'view=deck&deck=mixed&catalogSource=sandbox&layout=${layout}&order=title' })`);
    if (summary === 'shown') {
      await click('[data-deck-panel="info"]');
      await until(`document.querySelector('.deck-overview')`);
      await waitForLayout(evaluate, '.catalog-results, .catalog-results [data-card-id]');
    }
    await click(opener);
    await until(`${selected('review')} && document.querySelector('.card-title-edit:not(:disabled)')`);
    await waitForLayout(evaluate, '.catalog-results, .card-preview');
    const read = () => callFunction(`selector => { const box = document.querySelector(selector).getBoundingClientRect(), header = document.querySelector('.deck-open-toolbar').getBoundingClientRect().bottom;
      return { top: box.top, shown: (Math.min(box.bottom, innerHeight) - Math.max(box.top, header)) / box.height }; }`, opener) as Promise<{ top: number; shown: number }>;
    // The middle of the window, or five rows further down; the header is pinned in both places.
    await callFunction(`(selector, away) => { document.querySelector('.workspace-main').scrollTop += document.querySelector(selector).getBoundingClientRect().bottom + away - innerHeight / 2; }`, opener, place === 'in view' ? 0 : 5 * 163);
    await waitForLayout(evaluate, '.catalog-results, .card-preview');
    await openSection('properties');
    const before = await read();
    if (place === 'in view') expect(before.shown, 'the opener is in view').toBe(1);
    else expect(before.shown, 'the opener is out of view').toBeLessThanOrEqual(0);
    await click('.card-preview-tools button');
    await expectClosed(opener);
    await waitForLayout(evaluate, '.catalog-results, .catalog-results [data-card-id]');
    const after = await read();
    expect(after.shown, 'the focused place shows at least half').toBeGreaterThanOrEqual(.5);
    if (place === 'in view') expect(Math.abs(after.top - before.top), 'a place in view stays where it was').toBeLessThanOrEqual(1);
  });

  // Until the header is pinned the held row is not put back: the page stays, and focus must not scroll it to show the whole tile.
  it.each(['its text', 'a section'])('leaves the page as it stands when the tile that takes focus back is cut by the edge of the window, closed from %s', async from => {
    await render({ family: true });
    // The first tile of the second lane keeps its place at any width: the lane above it holds one card.
    const edge = await callFunction(`selector => { const box = document.querySelector(selector).getBoundingClientRect(); return Math.round(box.top + box.height * .7); }`, tile('design'));
    await send('Emulation.setDeviceMetricsOverride', { width: 1700, height: edge, deviceScaleFactor: 1, mobile: false });
    await waitForLayout(evaluate, '.catalog-results, .catalog-results [data-card-id]');
    // From the keyboard: a press would first scroll the whole tile into view.
    await evaluate(`document.querySelector(${JSON.stringify(tile('design'))}).focus({ preventScroll: true })`);
    await key('Enter');
    await until(`${selected('design')} && document.querySelector('.card-title-edit:not(:disabled)')`);
    await waitForLayout(evaluate, '.catalog-results, .card-preview');
    if (from === 'a section') await openSection('properties');
    const scroll = () => evaluate(`document.querySelector('.workspace-main').scrollTop`);
    expect(await scroll()).toBe(0);
    await click('.card-preview-tools button');
    await expectClosed(tile('design'));
    await waitForLayout(evaluate, '.catalog-results, .catalog-results [data-card-id]');
    expect(await scroll()).toBe(0);
  });

  it.each([['Task', 'review'], ['Doc', 'question']])('returns focus to the tile of a %s from every section', async (_kind, id) => {
    await render({ family: true });
    for (const section of ['properties', 'family', 'attachments', 'dependencies', 'questions', 'history'] as const) {
      await click(tile(id));
      await until(`${selected(id)} && document.querySelector('.card-title-edit:not(:disabled)')`);
      await openSection(section);
      await click('.card-preview-tools button');
      await until(`!document.querySelector('.card-preview')`);
      expect(await evaluate(`document.activeElement === document.querySelector(${JSON.stringify(tile(id))})`), section).toBe(true);
    }
  });

  // The Sub Cards button of one tile opens another card, and focus belongs to that button, not to the tile of the card.
  it('returns focus to the very button that opened the card, with a section open', async () => {
    await render({ family: true });
    const opener = '.catalog-results [data-card-id="card:design"] .card-family-trigger';
    await click(opener);
    await click('.card-family-popover-row[data-state="review"]');
    await until(`${selected('review')} && document.querySelector('.card-title-edit:not(:disabled)')`);
    await openSection('history');
    await click('.card-preview-tools button');
    await expectClosed(opener);
  });

  // 2026-12-24: a card in view travels to its new row without a scroll, but the tile that takes focus back may be another
  // one, left out of view when a link was followed inside the card.
  // 2026-12-30: with a section open that tile cannot take focus, nor scroll into view by it, before the cards are freed.
  it.each(['its text', 'a section'])('scrolls to the tile the reader was opened from when a link has led to another card, closed from %s', async from => {
    await send('Emulation.setDeviceMetricsOverride', { width: 1000, height: 460, deviceScaleFactor: 1, mobile: false });
    await render({ family: true });
    const box = (id: string) => callFunction(`selector => { const box = document.querySelector(selector).getBoundingClientRect();
      return { top: box.top, bottom: box.bottom, header: document.querySelector('.deck-open-toolbar').getBoundingClientRect().bottom }; }`, tile(id)) as Promise<{ top: number; bottom: number; header: number }>;
    await click(tile('build'));
    await until(`${selected('build')} && document.querySelector('.card-preview-document .card-reference-chip')`);
    await waitForLayout(evaluate, '.catalog-results, .card-preview');
    await evaluate(`(() => { const port = document.querySelector('.workspace-main'), header = document.querySelector('.deck-open-toolbar');
      port.scrollTop += document.querySelector(${JSON.stringify(tile('review'))}).getBoundingClientRect().top - header.getBoundingClientRect().bottom - 8; })()`);
    await waitForLayout(evaluate, '.catalog-results, .card-preview');
    await evaluate(`document.querySelector('.card-preview-document .card-reference-chip').scrollIntoView({ block: 'nearest' })`);
    await click('.card-preview-document .card-reference-chip');
    await until(`${selected('review')} && document.querySelector('.card-preview-panel .card-preview-title')?.textContent === 'Review Hero'`);
    await waitForLayout(evaluate, '.catalog-results, .card-preview');
    if (from === 'a section') await openSection('properties');
    const [left, open] = [await box('build'), await box('review')];
    expect(left.bottom, 'the opener is out of view').toBeLessThan(left.header);
    expect(open.top, 'the open card is in view').toBeGreaterThanOrEqual(open.header - 1);
    if (from === 'a section') await click('.card-preview-tools button');
    else await key('Escape');
    await expectClosed(tile('build'));
    await waitForLayout(evaluate, '.catalog-results, .catalog-results [data-card-id]');
    const returned = await box('build');
    expect(returned.top).toBeGreaterThanOrEqual(returned.header - 1);
    expect(returned.bottom).toBeLessThanOrEqual(460);
  });

  // 2026-11-10: the running Journey is pinned in the dock above the band, over the row with the reading footer.
  it('pins a running Journey in the dock above the reading footer and opens it from the title menu', async () => {
    await openHero();
    expect(await evaluate(`Boolean(document.querySelector('.card-content-reading .card-preview-journey-progress'))`)).toBe(false);
    expect(await evaluate(`Boolean(document.querySelector('.card-preview-dock-journey > .card-preview-journey-progress'))`)).toBe(true);
    // The tag block exists only on a card that has tags; with or without it the dock row follows the Journey.
    expect(await evaluate(`(() => { const next = document.querySelector('.card-preview-dock-journey').nextElementSibling; const row = next.matches('.card-preview-tags') ? next.nextElementSibling : next; return row.matches('.card-preview-dock-row'); })()`)).toBe(true);
    expect(await evaluate(`Boolean(document.querySelector('.card-content-reading-footer .card-preview-journey-action'))`)).toBe(false);
    expect(await evaluate(`Boolean(document.querySelector('.card-preview-dock-row .card-preview-journey'))`)).toBe(false);
    await click('.journey-track-title-button');
    await until(`Boolean(document.querySelector('.journey-track-menu-open'))`);
    await click('.journey-track-menu-open');
    await until(`Boolean(document.querySelector('.card-journey-dialog'))`);
    await key('Escape');
    await until(`!document.querySelector('.card-journey-dialog') && document.body.style.pointerEvents !== 'none'`);
    await until(`document.activeElement === document.querySelector('.journey-track-title-button')`);
  });

  it('opens Journey creation from the dock for a Hero without a run and restores focus', async () => {
    await render({ card: 'card:hero', withoutJourney: true });
    await until(`Boolean(document.querySelector('.card-title-edit:not(:disabled)'))`);
    expect(await evaluate(`Boolean(document.querySelector('.card-preview-journey-progress'))`)).toBe(false);
    await click('.card-preview-dock .card-preview-journey');
    await until(`Boolean(document.querySelector('.card-journey-dialog'))`);
    await key('Escape');
    await until(`!document.querySelector('.card-journey-dialog') && document.body.style.pointerEvents !== 'none'`);
    await until(`document.activeElement === document.querySelector('.card-preview-journey')`);
    await click('.card-preview-action-rail button');
    await until(`document.querySelector('.card-properties-slot')?.hidden === false`);
    await key('Escape');
  });

  it.each(['properties', 'attachments'])('reveals the %s heading inside the phone focus shell', async panel => {
    await send('Emulation.setDeviceMetricsOverride', { width: 375, height: 812, deviceScaleFactor: 1, mobile: false });
    await render({ card: 'card:build', longContent: true, lang: 'ru' });
    await until(`Boolean(document.querySelector('.card-title-edit:not(:disabled)'))`);
    const selector = `.card-preview-action-rail button[aria-controls$="-${panel}"]`;
    await click(selector);
    await until(`Boolean(document.querySelector('.card-properties-slot:not([hidden])'))`);
    await until(`document.activeElement === document.querySelector('.card-properties-slot:not([hidden])')`);
    await waitForLayout(evaluate, '.card-properties-slot, .card-preview-panels');
    const geometry = await evaluate(`(() => {
      const slot = document.querySelector('.card-properties-slot:not([hidden])');
      const heading = slot.querySelector('h2, h3');
      const box = heading.getBoundingClientRect();
      const toolbar = document.querySelector('.card-preview-action-rail').getBoundingClientRect();
      return { top: box.top, bottom: box.bottom, toolbarBottom: toolbar.bottom, height: innerHeight,
        focused: document.activeElement === slot, hit: heading.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2)) };
    })()`);
    expect(geometry.top).toBeGreaterThanOrEqual(geometry.toolbarBottom + 8);
    expect(geometry.bottom).toBeLessThan(geometry.height);
    expect(geometry.focused).toBe(true);
    expect(geometry.hit).toBe(true);
    expect(await evaluate(`document.querySelector('.card-preview-sheet').inert`)).toBe(true);
  });

  it('keeps a new phone card draft through Properties with Save in the viewport', async () => {
    await send('Emulation.setDeviceMetricsOverride', { width: 375, height: 900, deviceScaleFactor: 1, mobile: false });
    await render({ lang: 'ru' });
    await click('.deck-action-rail button:has(.lucide-plus)');
    await until(`Boolean(document.querySelector('.card-composer .card-edit-text'))`);
    await send('Input.insertText', { text: 'Новая карточка\n\n' + 'Описание следующего шага.\n'.repeat(50) });
    await waitForLayout(evaluate, '.card-edit-text');
    const draft = await evaluate(`document.querySelector('.card-edit-text').value`);
    const geometry = await evaluate(`(() => {
      const editor = document.querySelector('.card-edit-text').getBoundingClientRect();
      const save = document.querySelector('.card-edit-save'), box = save.getBoundingClientRect();
      return { top: editor.top, height: editor.height, width: editor.width, saveBottom: box.bottom, saveRight: box.right,
        hit: save.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2)), overflow: document.documentElement.scrollWidth > innerWidth };
    })()`);
    expect(geometry.top).toBeLessThanOrEqual(300);
    expect(geometry.height).toBeGreaterThanOrEqual(360);
    expect(geometry.width).toBeGreaterThanOrEqual(300);
    expect(geometry.saveBottom).toBeLessThanOrEqual(900);
    expect(geometry.saveRight).toBeLessThanOrEqual(375);
    expect(geometry.hit).toBe(true);
    expect(geometry.overflow).toBe(false);
    await click('.card-composer .card-preview-action-rail button');
    await until(`document.querySelector('.card-composer-settings')?.hidden === false`);
    await click('.card-composer .card-preview-action-rail button');
    await until(`document.querySelector('.card-composer-content')?.hidden === false`);
    expect(await evaluate(`document.querySelector('.card-edit-text').value`)).toBe(draft);
  });

  // 2026-11-10: the pinned state icons and saved/draft row need room above the editor's minimum in this resize exercise.
  it.each([[1024, 1000, 'en'], [1280, 1000, 'ru']] as const)('refits editor actions after a late panels resize at %s×%s (%s)', async (width, height, lang) => {
    await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
    await render({ card: 'card:build', longContent: true, width: 420, lang });
    await until(`Boolean(document.querySelector('.card-title-edit:not(:disabled)'))`);
    await click('.card-title-edit');
    await until(`Boolean(document.querySelector('.card-edit-text'))`);
    await waitForLayout(evaluate, '.card-edit-text, .card-preview-panels');
    const original = await evaluate(`document.querySelector('.card-edit-text').clientHeight`);
    const originalPanels = await evaluate(`document.querySelector('.card-preview-panels').clientHeight`);
    expect(original).toBeGreaterThan(204);
    // 2026-11-08: resize only the scroll area, after the draft's initial layout; no window resize or input event.
    await evaluate(`(() => { const panels = document.querySelector('.card-preview-panels'); panels.style.flex = 'none'; panels.style.height = '${originalPanels - 60}px'; })()`);
    await until(`document.querySelector('.card-edit-text').clientHeight < ${original - 40}`);
    const geometry = await evaluate(`(() => {
      const panels = document.querySelector('.card-preview-panels');
      const bounds = document.querySelector('.card-preview-dock').getBoundingClientRect();
      return { excess: panels.scrollHeight - panels.clientHeight, buttons: [...document.querySelectorAll('.card-edit-footer button')].map(button => {
        const box = button.getBoundingClientRect();
        return { inside: box.top >= bounds.top && box.bottom <= bounds.bottom + 1,
          hit: button.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2)) };
      }) };
    })()`);
    expect(geometry.excess).toBeLessThanOrEqual(1);
    expect(geometry.buttons).toHaveLength(3);
    expect(geometry.buttons.every((button: { inside: boolean; hit: boolean }) => button.inside && button.hit)).toBe(true);
    await evaluate(`document.querySelector('.card-preview-panels').style.height = '${originalPanels}px'`);
    await until(`document.querySelector('.card-edit-text').clientHeight >= ${original - 1}`);
  });

  it.each([[1024, 768, 'en'], [1280, 800, 'ru']] as const)('keeps editor actions reachable below the preferred text minimum at %s×%s (%s)', async (width, height, lang) => {
    await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
    await render({ card: 'card:build', longContent: true, width: 420, lang });
    await until(`Boolean(document.querySelector('.card-title-edit:not(:disabled)'))`);
    await click('.card-title-edit');
    await until(`Boolean(document.querySelector('.card-edit-text'))`);
    await waitForLayout(evaluate, '.card-edit-text, .card-preview-panels');
    // 2026-12-07: how far the text field or the preview stands below the inner edge of the box drawn around it.
    await evaluate(`window.spillFromEditBox = () => { const box = document.querySelector('.card-edit-box'), style = getComputedStyle(box);
      const inner = box.getBoundingClientRect().bottom - parseFloat(style.paddingBottom) - parseFloat(style.borderBottomWidth);
      return Math.max(0, Math.round(document.querySelector('.card-edit-text, .card-edit-preview').getBoundingClientRect().bottom - inner)); }`);
    // 2026-11-11: constrain the scrollport directly; the actions belong to the pinned dock outside it.
    await evaluate(`(() => { const panels = document.querySelector('.card-preview-panels'); panels.style.flex = 'none'; panels.style.height = '210px'; })()`);
    await waitForLayout(evaluate, '.card-edit-text, .card-preview-panels');
    const geometry = await evaluate(`(() => {
      const panels = document.querySelector('.card-preview-panels'), bounds = document.querySelector('.card-preview-dock').getBoundingClientRect();
      return { excess: panels.scrollHeight - panels.clientHeight, text: document.querySelector('.card-edit-text').clientHeight, spill: window.spillFromEditBox(),
        buttons: [...document.querySelectorAll('.card-edit-footer button')].map(button => {
          const box = button.getBoundingClientRect();
          return box.top >= bounds.top && box.bottom <= bounds.bottom + 1
            && button.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2));
        }) };
    })()`);
    expect(geometry.excess).toBeLessThanOrEqual(1);
    expect(geometry.text).toBeGreaterThan(0);
    expect(geometry.text).toBeLessThan(144);
    expect(geometry.spill).toBeLessThanOrEqual(1);
    expect(geometry.buttons).toEqual([true, true, true]);
    // 2026-12-07: the preview is taller than this scroll area; its box grows with it instead of leaving it outside the border.
    await click('.card-edit-footer .card-edit-link');
    await until(`Boolean(document.querySelector('.card-edit-preview'))`);
    await waitForLayout(evaluate, '.card-edit-box, .card-preview-panels');
    expect(await evaluate(`({ taller: document.querySelector('.card-edit-preview').offsetHeight > 210, spill: window.spillFromEditBox() })`)).toEqual({ taller: true, spill: 0 });
  });

  it('a missing Hero invalidates the return instead of opening a stale card', async () => {
    await openHero();
    await click(mini('build'));
    await evaluate('window.heroReturnTest.removeHero()');
    await until(`!document.querySelector('.card-preview-parent')`);
    await key('Escape');
    await until(`!document.querySelector('.card-preview')`);
    expect(errors).toEqual([]);
  });

  // 2026-12-07: the Quick Settings popover, the More Options menu and the Copied chip leave the way they came.
  it('plays the exits of Quick Settings, More Options and the ID chip and keeps their last picture', async () => {
    await render({ card: 'card:hero', kind: 'task', tags: [] });
    await until(`document.querySelector('.card-title-edit:not(:disabled)')`);
    const escape = async () => { for (const type of ['keyDown', 'keyUp']) await send('Input.dispatchKeyEvent', { type, key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 }); };
    const leaving = (selector: string) => callFunction(`selector => {
      const all = document.querySelectorAll(selector), layer = all[all.length - 1];
      return layer && { count: all.length, state: layer.dataset.state, inert: layer.inert || Boolean(layer.closest('[inert]')),
        animation: getComputedStyle(layer).animationName, text: layer.textContent.length > 0 };
    }`, selector);
    const priority = '.card-preview [data-quick-settings-tab="priority"]';
    await click(priority);
    await until(`document.querySelector('.deck-picker-popover')?.getAnimations().some(animation => animation.animationName === 'overlay-pop')`);
    await delay(400);
    await escape();
    expect(await leaving('.deck-picker-popover')).toEqual({ count: 1, state: 'closed', inert: true, animation: 'overlay-retreat', text: true });
    await until(`!document.querySelector('.deck-picker-popover') && document.activeElement === document.querySelector(${JSON.stringify(priority)})`);

    await click('.card-preview-more');
    await until(`document.querySelector('.card-more-menu')?.getAnimations().some(animation => animation.animationName === 'overlay-pop')`);
    await delay(400);
    await escape();
    expect(await leaving('.card-more-menu')).toMatchObject({ count: 1, state: 'closed', animation: 'overlay-retreat', text: true });
    await until(`!document.querySelector('.card-more-menu') && document.activeElement === document.querySelector('.card-preview-more')`);

    await evaluate(`Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async () => {} } })`);
    await click('.card-id-chip');
    await until(`document.querySelector('.card-id-feedback')?.textContent === 'Copied'`);
    await until(`document.querySelector('.card-id-feedback[data-leaving]')`);
    expect(await evaluate(`(() => { const chip = document.querySelector('.card-id-feedback');
      return { text: chip.textContent, animation: getComputedStyle(chip).animationName, display: getComputedStyle(chip).display }; })()`))
      .toEqual({ text: 'Copied', animation: 'toast-retreat', display: 'flex' });
    await until(`document.querySelector('.card-id-feedback').textContent === '' && !document.querySelector('.card-id-feedback[data-leaving]')`);
  });
});
