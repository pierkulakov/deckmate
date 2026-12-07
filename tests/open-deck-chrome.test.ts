import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { openHeadlessBrowser, type HeadlessPage } from '../tools/layout-capture.ts';
import { browserFixtureUrl } from './browser-fixture.ts';
import { requireBrowser } from './browser-environment.ts';
import { touchTargetPx, waitForLayout } from './browser-layout.ts';
import { shelfTitleContrast } from './helpers/shelf-title-contrast.ts';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

const browserPath = requireBrowser();
// The hidden pending-count label agrees its noun with the count (one, few and many forms).
function pendingCountLabel(count: number): string {
  const rule = new Intl.PluralRules('ru-RU').select(count);
  let noun = 'Решений';
  if (rule === 'one') noun = 'Решение';
  else if (rule === 'few') noun = 'Решения';
  return `${noun} к внесению: ${count}`;
}
describe.skipIf(!browserPath)('open-deck chrome', () => {
  let page: HeadlessPage;
  async function until(expression: string) {
    const deadline = Date.now() + 10000;
    while (Date.now() < deadline) {
      if (await page.evaluate(expression)) return;
      await new Promise(resolve => setTimeout(resolve, 25));
    }
    throw new Error(expression + '\n' + page.consoleErrors.join('\n'));
  }
  async function navigateTo(url: string, ready: string) {
    // 2026-11-11: controls in the old document must not satisfy readiness before navigation commits.
    await page.evaluate(`window.openDeckNavigationPending = true`);
    await page.send('Page.navigate', { url });
    await until(`!window.openDeckNavigationPending && !document.querySelector('.first-screen[inert]') && Boolean(${ready})`);
  }
  async function navigate(deck = 'work', activity = 'empty') {
    await navigateTo(browserFixtureUrl('open-deck-chrome') + `?view=deck&catalogSource=sandbox&deck=${deck}&activity=${activity}`,
      `document.querySelector('.deck-action-rail')`);
  }
  async function panel(index: number) {
    await page.callFunction(`function(index) { const button = document.querySelectorAll('.deck-action-rail button[aria-pressed]')[index]; if (button.getAttribute('aria-pressed') !== 'true') button.click(); }`, index);
    await waitForLayout(page.evaluate, '.deck-open-toolbar, .catalog-workbench, .deck-panel, .deck-overview');
  }
  async function press(key: string, code = key, modifiers = 0) {
    const codes: Record<string, number> = { Tab: 9, Enter: 13, Escape: 27, ArrowRight: 39, ArrowDown: 40 };
    const windowsVirtualKeyCode = codes[code] ?? code.slice(-1).charCodeAt(0);
    for (const type of ['keyDown', 'keyUp']) await page.send('Input.dispatchKeyEvent', { type, key, code, modifiers, windowsVirtualKeyCode,
      text: key === 'Enter' && type === 'keyDown' ? '\r' : undefined });
  }
  async function expectNoOverflow() {
    expect(await page.evaluate(`(() => { const workspace = document.querySelector('.workspace-main'); return workspace.scrollWidth <= workspace.clientWidth && document.documentElement.scrollWidth <= innerWidth; })()`)).toBe(true);
    expect(await page.evaluate(`[...document.querySelectorAll('.deck-panel, .deck-overview, .deck-activity')].every(el => el.scrollWidth <= el.clientWidth)`)).toBe(true);
  }
  beforeAll(async () => {
    page = await openHeadlessBrowser({ width: 1440, height: 900, scale: 1 });
    await page.send('Page.addScriptToEvaluateOnNewDocument', { source: `localStorage.setItem('deckmate-language', 'ru');` });
  }, 60000);
  afterAll(async () => { await page?.close(); }, 20000);

  it.each([375, 1280])('opens the project decision pool from the sidebar at %ipx', async width => {
    await page.send('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: false });
    async function shot(name: string) {
      if (!process.env.DECKMATE_DECISION_POOL_SHOTS) return;
      await new Promise(resolve => setTimeout(resolve, 350));
      await mkdir(process.env.DECKMATE_DECISION_POOL_SHOTS, { recursive: true });
      const image = await page.send('Page.captureScreenshot', { format: 'png' });
      await writeFile(path.join(process.env.DECKMATE_DECISION_POOL_SHOTS, `${name}-${width}.png`), Buffer.from(image.result.data, 'base64'));
    }
    try {
      for (const theme of ['light', 'dark']) {
        for (const count of [0, 3]) {
          await navigateTo(browserFixtureUrl('open-deck-chrome') + `?view=deck&catalogSource=sandbox&questionSystem=${count}&theme=${theme}`, `document.querySelector('.catalog-view')`);
          expect(await page.evaluate(`Boolean(document.querySelector('.decision-pool-trigger, .catalog-header .decision-pool-menu-item, .deck-open-toolbar .decision-pool-menu-item'))`)).toBe(false);
          await until(`document.getElementById('mission-control-pending-count')?.textContent.includes(${JSON.stringify(pendingCountLabel(count))})`);
          expect(await page.evaluate(`document.querySelector('.mission-control-trigger').getAttribute('aria-describedby')`)).toBe('mission-control-pending-count');
          if (count) await until(`document.querySelector('.mission-control-trigger-count')?.textContent.includes('3')`);
          else expect(await page.evaluate(`document.querySelector('.mission-control-trigger-count')`)).toBeNull();
          await page.evaluate(`document.querySelector('.mission-control-trigger').click()`);
          await until(`Boolean(document.querySelector('.decision-pool-menu-item'))`);
          await until(`document.querySelector('.decision-pool-menu-item').textContent.trim() === ${JSON.stringify(count ? 'К внесению3' : 'К внесению')}`);
          await page.evaluate(`Promise.all(document.querySelector('.mission-control').getAnimations().map(animation => animation.finished))`);
          expect(await page.evaluate(`document.querySelector('.mission-control-sections button:first-child').textContent.trim()`)).toBe('Hand');
          expect(await page.evaluate(`(() => { const box = document.querySelector('.decision-pool-menu-item').getBoundingClientRect(); return box.width > 0 && box.left >= 0 && box.right <= innerWidth; })()`)).toBe(true);
          await shot(`menu-${count ? 'three' : 'empty'}-${theme}`);
          if (count && width === 375) {
            await page.evaluate(`document.querySelector('.decision-pool-menu-item').focus()`);
            for (const type of ['keyDown', 'keyUp']) await page.send('Input.dispatchKeyEvent', { type, key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, text: type === 'keyDown' ? '\r' : undefined });
          } else await page.evaluate(`document.querySelector('.decision-pool-menu-item').click()`);
          await until(`Boolean(document.querySelector('.decision-pool-view'))`);
          await until(`Boolean(document.querySelector(${JSON.stringify(count ? '.decision-pool li button' : '.ui-empty-scene')}))`);
          expect(await page.evaluate(`document.documentElement.scrollWidth <= innerWidth`)).toBe(true);
          expect(await page.evaluate(`!document.querySelector('.decision-pool') || [...document.querySelectorAll('.decision-pool, .decision-pool-group, .decision-pool-group .panel-head, .decision-pool-group .panel-count')].every(element => element.scrollWidth <= element.clientWidth + 1)`)).toBe(true);
          if (!count) {
            expect(await page.evaluate(`document.querySelector('.decision-pool-view').textContent`)).toContain('ответы, которые ещё нужно внести');
            continue;
          }
          expect(await page.evaluate(`document.querySelectorAll('.decision-pool-group').length`)).toBe(2);
          expect(await page.evaluate(`document.querySelectorAll('.decision-pool li').length`)).toBe(3);
          expect(await page.evaluate(`document.querySelector('.decision-pool').textContent`)).toContain('Вопрос: Как двигаться?');
          expect(await page.evaluate(`document.querySelector('.decision-pool').textContent`)).not.toContain('Внести в: эта карточка');
          expect(await page.evaluate(`document.querySelector('.decision-pool-hint').textContent`)).toContain('Агент автоматически не запускается');
          expect(await page.evaluate(`document.querySelector('.decision-pool').textContent`)).toContain('Автор ответа: Майя');
          await shot(`pool-${theme}`);
          for (const type of ['keyDown', 'keyUp']) await page.send('Input.dispatchKeyEvent', { type, key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 });
          await page.evaluate(`document.querySelector('.decision-pool li button').focus()`);
          for (const type of ['keyDown', 'keyUp']) await page.send('Input.dispatchKeyEvent', { type, key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, text: type === 'keyDown' ? '\r' : undefined });
          await until(`Boolean(document.querySelector('.card-preview-title') && document.querySelector('[id$="-questions"] .card-panel-head'))`);
          await until(`document.activeElement === document.querySelector('.card-related-slot')`);
          expect(await page.evaluate(`document.querySelector('.card-preview-title').textContent`)).toBe('Карточка 0');
          expect(await page.evaluate(`document.querySelector('.card-preview-open-questions').getAttribute('aria-pressed')`)).toBe('true');
          expect(await page.evaluate(`(() => { const panel = document.querySelector('.card-related-slot');
            return panel.matches(':focus-visible') && getComputedStyle(panel).outlineStyle === 'solid' && getComputedStyle(panel).outlineWidth === '2px'; })()`)).toBe(true);
          if (width === 1280 && process.env.DECKMATE_A11Y_SHOTS) {
            await mkdir(process.env.DECKMATE_A11Y_SHOTS, { recursive: true });
            const image = await page.send('Page.captureScreenshot', { format: 'png' });
            await writeFile(path.join(process.env.DECKMATE_A11Y_SHOTS, `pool-focus-${theme}-1280.png`), Buffer.from(image.result.data, 'base64'));
          }
          await page.evaluate(`history.back()`);
          await until(`Boolean(document.querySelector('.decision-pool-view .decision-pool'))`);
          await page.evaluate(`window.questionSystem.applyAll()`);
          await until(`Boolean(document.querySelector('.decision-pool-view .ui-empty-scene'))`);
          await until(`!document.querySelector('.mission-control-trigger-count')`);
          await page.evaluate(`document.querySelector('.mission-control-trigger').click()`);
          await until(`Boolean(document.querySelector('.decision-pool-menu-item'))`);
          expect(await page.evaluate(`document.querySelector('.decision-pool-menu-item .mission-control-count')`)).toBeNull();
          expect(await page.evaluate(`document.querySelector('.decision-pool-menu-item').getAttribute('aria-current')`)).toBe('page');
        }
      }
    } finally { await page.send('Emulation.clearDeviceMetricsOverride'); }
  }, 120000);

  async function automation() {
    await navigateTo(browserFixtureUrl('open-deck-chrome') + '?automationTest=1', `document.querySelector('.deck-automation-toggle')`);
    await page.evaluate(`document.querySelector('.deck-automation-toggle').click()`);
    await until(`Boolean(document.querySelector('.deck-automation-menu textarea'))`);
    await page.evaluate(`(() => { const field = document.querySelector('.deck-automation-menu textarea'); Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(field, 'My draft'); field.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  }
  it('does not rebase an automation draft onto an external manifest revision', async () => {
    await automation();
    await page.evaluate(`window.automationTest.external()`);
    await page.evaluate(`document.querySelector('.deck-settings-actions button:last-child').click()`);
    expect(await page.evaluate(`window.automationTest.saved`)).toEqual([]);
    expect(await page.evaluate(`document.querySelector('.deck-automation-menu textarea').value`)).toBe('My draft');
    expect(await page.evaluate(`document.querySelector('.deck-automation-menu [role=alert]').textContent`)).toContain('Каталог изменился');
    await page.evaluate(`document.querySelector('.deck-automation-reload').click()`);
    await until(`document.querySelector('.deck-automation-menu textarea').value === 'external template'`);
    await page.evaluate(`document.querySelector('.deck-settings-actions button:last-child').click()`);
    await until(`window.automationTest.saved.length === 1`);
    expect(await page.evaluate(`window.automationTest.saved[0]`)).toMatchObject({ hash: 'external', settings: { templateMarkdown: 'external template' } });
  });
  it('keeps automation input through Escape and exposes its form to Tab', async () => {
    await automation();
    const key = async (key: string, code: number) => { for (const type of ['keyDown', 'keyUp']) await page.send('Input.dispatchKeyEvent', { type, key, windowsVirtualKeyCode: code }); };
    await page.evaluate(`document.querySelector('.deck-automation-menu input[type=search]').focus()`);
    await key('Tab', 9);
    expect(await page.evaluate(`document.activeElement === document.querySelector('.deck-automation-menu textarea')`)).toBe(true);
    await key('Escape', 27);
    await until(`!document.querySelector('.deck-automation-menu') && document.activeElement.matches('.deck-automation-toggle')`);
    expect(await page.evaluate(`document.activeElement.matches('.deck-automation-toggle')`)).toBe(true);
    await page.evaluate(`document.querySelector('.deck-automation-toggle').click()`);
    await until(`Boolean(document.querySelector('.deck-automation-menu textarea'))`);
    expect(await page.evaluate(`document.querySelector('.deck-automation-menu textarea').value`)).toBe('My draft');
    await page.evaluate(`window.automationTest.fail()`);
    await page.evaluate(`document.querySelector('.deck-settings-actions button:last-child').click()`);
    await until(`Boolean(document.querySelector('.deck-automation-menu [role=alert]'))`);
    expect(await page.evaluate(`document.querySelector('.deck-settings-actions button:last-child').disabled`)).toBe(false);
  });

  it.each(['sandbox', 'original'])('copies a URL-safe deck link for %s and reports clipboard rejection', async source => {
    const id = 'work &/тест?';
    await page.send('Page.navigate', { url: browserFixtureUrl('open-deck-chrome') + '?' + new URLSearchParams({ linkTest: '1', view: 'deck', catalogSource: source, deck: id }) });
    await until(`Boolean(document.querySelector('.deck-actions-toggle'))`);
    await page.evaluate(`Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async value => { window.copiedDeckUrl = value; } } }); document.querySelector('.deck-actions-toggle').click()`);
    await until(`Boolean(document.querySelector('.deck-actions-menu'))`);
    const copy = `[...document.querySelectorAll('.deck-actions-menu button')].find(button => button.textContent.includes('Копировать ссылку'))`;
    await page.evaluate(`${copy}.click()`);
    await until(`Boolean(document.querySelector('.deck-actions-feedback[role=status]'))`);
    const copied = new URL(await page.evaluate('window.copiedDeckUrl'));
    expect(copied.pathname).toBe('/');
    expect(Object.fromEntries(copied.searchParams)).toEqual({ view: 'deck', catalogSource: source, deck: id });
    await page.evaluate(`navigator.clipboard.writeText = async () => { throw new Error('Denied'); }; ${copy}.click()`);
    await until(`Boolean(document.querySelector('.deck-actions-feedback[role=alert]'))`);
    await page.send('Page.navigate', { url: browserFixtureUrl('open-deck-chrome') + copied.search + '&linkTest=1' });
    await until(`Boolean(document.querySelector('.deck-neighbor-rail [aria-current=page]'))`);
    expect(await page.evaluate(`document.querySelector('.deck-neighbor-rail [aria-current=page]').dataset.deckCover`)).toBe(id);
  });

  it('retains the automation draft when its parent menu unmounts and keeps short-window actions reachable', async () => {
    await page.send('Emulation.setDeviceMetricsOverride', { width: 375, height: 600, deviceScaleFactor: 1, mobile: false });
    await navigate();
    await page.evaluate(`document.querySelector('.deck-tools-toggle').click()`);
    await page.evaluate(`document.querySelector('.deck-actions-toggle').click()`);
    await until(`Boolean(document.querySelector('.deck-actions-menu'))`);
    await page.evaluate(`document.querySelector('.deck-delete-toggle').scrollIntoView({ block: 'nearest' })`);
    expect(await page.evaluate(`(() => { const b = document.querySelector('.deck-delete-toggle').getBoundingClientRect(); const p = document.querySelector('.deck-picker-popover').getBoundingClientRect(); return b.top >= p.top && b.bottom <= p.bottom && b.bottom <= innerHeight; })()`)).toBe(true);
    await page.evaluate(`document.querySelector('.deck-automation-toggle').click()`);
    await until(`Boolean(document.querySelector('.deck-automation-menu textarea'))`);
    await page.evaluate(`(() => { const input = document.querySelector('.deck-automation-menu textarea'); Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(input, 'Nested draft'); input.dispatchEvent(new Event('input', { bubbles: true })); })()`);
    const escape = async () => { for (const type of ['keyDown', 'keyUp']) await page.send('Input.dispatchKeyEvent', { type, key: 'Escape', windowsVirtualKeyCode: 27 }); };
    await escape();
    await until(`!document.querySelector('.deck-automation-menu') && document.activeElement.matches('.deck-automation-toggle')`);
    await escape();
    await until(`!document.querySelector('.deck-actions-menu') && document.activeElement.matches('.deck-actions-toggle')`);
    await page.evaluate(`document.querySelector('.deck-actions-toggle').click()`);
    await until(`Boolean(document.querySelector('.deck-automation-toggle'))`);
    await page.evaluate(`document.querySelector('.deck-automation-toggle').click()`);
    await until(`Boolean(document.querySelector('.deck-automation-menu textarea'))`);
    expect(await page.evaluate(`document.querySelector('.deck-automation-menu textarea').value`)).toBe('Nested draft');
    expect(await page.evaluate(`(() => { const box = document.querySelector('.deck-automation-menu .dialog-head').getBoundingClientRect(); const foot = document.querySelector('.deck-automation-menu .dialog-foot').getBoundingClientRect(); return box.top >= 0 && foot.bottom <= innerHeight; })()`)).toBe(true);
  });

  it('shows the saved type above compact choices and reveals incompatible card examples on selection', async () => {
    await page.send('Emulation.setDeviceMetricsOverride', { width: 375, height: 600, deviceScaleFactor: 1, mobile: false });
    await navigate();
    await page.evaluate(`document.querySelector('.deck-type-trigger').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerType: 'mouse', button: 0 }))`);
    await until(`Boolean(document.querySelector('.deck-type-current'))`);
    expect(await page.evaluate(`document.querySelector('.deck-type-current').textContent`)).toContain('Mixed');
    expect(await page.evaluate(`document.querySelectorAll('.deck-type-option').length`)).toBe(4);
    await page.evaluate(`document.querySelector('.deck-type-option.is-blocked').click()`);
    await until(`Boolean(document.querySelector('.deck-type-error'))`);
    expect(await page.evaluate(`document.querySelector('.deck-type-error').textContent`)).toContain('Карточка 0');
    expect(await page.evaluate(`document.querySelector('.deck-type-menu').scrollWidth <= document.querySelector('.deck-type-menu').clientWidth`)).toBe(true);
  });

  it('does not select the last focused deck type with Enter during the menu exit', async () => {
    await page.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
    await navigate('empty');
    await page.evaluate(`document.documentElement.style.setProperty('--motion-exit', '3s'); document.querySelector('.deck-type-trigger').focus()`);
    await press('Enter');
    await until(`Boolean(document.querySelector('.deck-type-menu [role="menuitemradio"][aria-checked="false"]'))`);
    await page.evaluate(`document.querySelector('.deck-type-menu [role="menuitemradio"][aria-checked="false"]').focus()`);
    await press('Escape');
    await until(`Boolean(document.querySelector('.deck-type-menu[data-state="closed"]'))`);
    await press('Enter');
    expect(await page.evaluate('window.deckEdits')).toEqual([]);
    expect(await page.evaluate(`document.activeElement.closest('.deck-type-menu') === null`)).toBe(true);
  });

  it.each([0, 1, 3])('counts %i active review tasks without including documents, heroes or shelved cards', async count => {
    await page.send('Page.navigate', { url: browserFixtureUrl('open-deck-chrome') + '?view=deck&catalogSource=sandbox&deck=work&reviewCount=' + count });
    await until(`Boolean(document.querySelector('.deck-neighbor-rail [aria-current=page]'))`);
    const result = await page.evaluate(`(() => { const cover = document.querySelector('.deck-neighbor-rail [aria-current=page]'); return { label: cover.getAttribute('aria-label'), review: cover.querySelector('.is-review')?.textContent ?? null, open: cover.querySelector('.catalog-cover-count').textContent }; })()`);
    // The open plate leaves review Tasks out, so the plates add up to the ten active cards.
    expect(result.open).toBe(String(10 - count));
    expect(result.review).toBe(count ? String(count) : null);
    if (count) expect(result.label).toContain('Задач на приёмке: ' + count);
  });

  it.each([{ order: 'state', compact: false },
    { order: 'priority', compact: false },
    { order: 'state', compact: true }])(
    'keeps state text off the tile face while retaining priority metrics with $order headings, compact=$compact', async ({ order, compact }) => {
      await navigateTo(browserFixtureUrl('open-deck-chrome') + `?view=deck&catalogSource=sandbox&deck=work&order=${order}${compact ? '&compact=1' : ''}`,
        `document.querySelector('.deck-card')`);
      // The tile face carries no workflow word under any grouping or density: the band says the state.
      expect(await page.evaluate(`Boolean(document.querySelector('.deck-card .card-face-state'))`)).toBe(false);
      expect(await page.evaluate(`Boolean(document.querySelector('.deck-card .deck-card-priority'))`)).toBe(false);
      expect(await page.evaluate(`document.querySelector('.deck-card [data-shortcut-property="priority"] .priority-icon').title`)).toBe('Приоритет: Высокий');
      expect(await page.evaluate(`document.querySelector('.deck-card [data-shortcut-property="priority"] .priority-icon').querySelectorAll('svg path').length`)).toBe(3);
      expect(await page.evaluate(`document.querySelector('.deck-card-open').getAttribute('aria-label')`)).toContain('Приоритет: Высокий');
    });

  it.each([{ width: 2560, height: 1440 }, { width: 1440, height: 900 }])(
    'matches the 4K shelf and toolbar proportions at $width×$height', async ({ width, height }) => {
      await page.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
      await navigate();
      await waitForLayout(page.evaluate, '.deck-neighbor-rail, .deck-open-toolbar, .catalog-card-group-heading');
      const measured = await page.evaluate(`(() => {
        const rail = document.querySelector('.deck-neighbor-rail');
        const button = rail.querySelector(':scope > .catalog-deck-cover');
        const face = button.querySelector('.deck-neighbor-window > .catalog-deck-cover');
        const toolbar = document.querySelector('.deck-open-toolbar');
        const title = toolbar.querySelector('h1');
        const railStyle = getComputedStyle(rail), titleStyle = getComputedStyle(title), rootStyle = getComputedStyle(document.documentElement);
        const box = element => { const r = element.getBoundingClientRect(); return { width:r.width, height:r.height }; };
        return {
          face:box(face), window:box(button), railHeight:box(rail).height, gap:parseFloat(railStyle.gap), left:parseFloat(railStyle.paddingLeft),
          baseCover:[rootStyle.getPropertyValue('--cover-width').trim(), rootStyle.getPropertyValue('--cover-height').trim()],
          toolbarHeight:box(toolbar).height, title:[titleStyle.fontSize, titleStyle.fontWeight, titleStyle.lineHeight],
          controls:[...toolbar.querySelectorAll('.ui-button:not(.deck-tools-toggle), .deck-toolbar-search')].every(element => box(element).height === 32),
          iconButtons:[...toolbar.querySelectorAll('.ui-button.button-size-icon:not(.deck-tools-toggle)')].every(element => box(element).width === 32),
          icons:[...toolbar.querySelectorAll('.ui-button:not(.deck-tools-toggle) > svg, .deck-toolbar-search > svg')].every(icon => box(icon).width === 20 && box(icon).height === 20),
          groupHeading:getComputedStyle(document.querySelector('.catalog-card-group-heading')).fontSize,
        };
      })()`);
      // 2026-11-10: only the shelf scales; the settings preview keeps the base 132×180 tokens.
      expect(measured).toEqual({ face:{ width:165, height:225 }, window:{ width:165, height:120 }, railHeight:120, gap:20, left:35,
        baseCover:['132px', '180px'], toolbarHeight:52, title:['22px', '600', '24px'], controls:true, iconButtons:true, icons:true, groupHeading:'13px' });
    });

  const currentCover = '.deck-neighbor-rail > [aria-current="page"]';
  const neighbor = '.deck-neighbor-rail > button:not([aria-current="page"])';
  const faceAlpha = (selector: string) => `getComputedStyle(document.querySelector('${selector} .catalog-cover-backdrop'), '::after').opacity`;
  const hoverNeighbor = async () => {
    const point = await page.evaluate(`(() => { const r = document.querySelector('${neighbor}').getBoundingClientRect(); return { x: r.x+r.width/2, y: r.y+r.height/2 }; })()`);
    await page.send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...point });
  };

  it.each(['dark', 'light'])('mutes only the neighboring face from the direct link’s first paint in %s', async theme => {
    await page.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
    const away = { type: 'mouseMoved', x: 0, y: 0 };
    await page.send('Input.dispatchMouseEvent', away);
    const script = await page.send('Page.addScriptToEvaluateOnNewDocument', { source: `new MutationObserver((_, observer) => {
      if (!document.querySelector('${neighbor} .catalog-cover-backdrop')) return;
      window.firstShelfPaint = [${faceAlpha(currentCover)}, ${faceAlpha(neighbor)}, !!document.querySelector('.deck-transition-layer')];
      observer.disconnect();
    }).observe(document, { subtree: true, childList: true });` });
    try {
      await navigateTo(browserFixtureUrl('open-deck-chrome') + `?view=deck&catalogSource=sandbox&deck=work&theme=${theme}`, `document.querySelector('${neighbor}')`);
      expect(await page.evaluate('window.firstShelfPaint')).toEqual(['1', '0.34', false]);
      expect(await page.evaluate(`document.documentElement.classList.contains('dark')`)).toBe(theme === 'dark');
      expect(await page.evaluate(`(() => { const b = document.querySelector('${neighbor}');
        return [b, b.querySelector('.catalog-cover-title'), b.querySelector('.catalog-cover-count')].map(el => getComputedStyle(el).opacity);
      })()`)).toEqual(['1', '1', '1']);
      const muted = await shelfTitleContrast(page, neighbor);
      expect(muted).toBeGreaterThanOrEqual(4.5);
      await hoverNeighbor();
      await until(`${faceAlpha(neighbor)} === '1'`);
      expect(muted).toBeGreaterThanOrEqual(await shelfTitleContrast(page, neighbor));
      await page.send('Input.dispatchMouseEvent', away);
      await until(`${faceAlpha(neighbor)} === '0.34'`);
      await page.evaluate(`document.querySelector('${currentCover}').focus()`);
      await press('Tab');
      expect(await page.evaluate(`document.activeElement.matches('${neighbor}:focus-visible')`)).toBe(true);
      await until(`${faceAlpha(neighbor)} === '1'`);
    } finally { await page.send('Page.removeScriptToEvaluateOnNewDocument', { identifier: script.result.identifier }); }
  });

  it('shows full-color drop targets immediately with reduced motion but keeps disabled neighbors muted', async () => {
    await page.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
    try {
      await navigate();
      const button = `document.querySelector('${neighbor}')`;
      for (const state of ['is-transfer-compatible', 'is-transfer-over']) {
        expect(await page.evaluate(`${button}.classList.add('${state}'); ${faceAlpha(neighbor)}`)).toBe('1');
        expect(await page.evaluate(`${button}.classList.remove('${state}'); ${faceAlpha(neighbor)}`)).toBe('0.34');
      }
      await page.evaluate(`${button}.disabled = true; ${button}.classList.add('is-transfer-compatible')`);
      await hoverNeighbor();
      expect(await page.evaluate(faceAlpha(neighbor))).toBe('0.34');
    } finally { await page.send('Emulation.setEmulatedMedia', { features: [] }); }
  });

  it('folds the whole phone toolbar and restores search focus after removing a filter', async () => {
    await page.send('Emulation.setDeviceMetricsOverride', { width: 375, height: 900, deviceScaleFactor: 1, mobile: false });
    await page.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
    try {
      await navigate();
      expect(await page.evaluate(`Boolean(document.querySelector('.deck-tools-toggle[aria-expanded="false"]'))`)).toBe(true);
      expect(await page.evaluate(`document.querySelector('.deck-open-tools').getBoundingClientRect().height`)).toBe(0);
      expect(await page.evaluate(`[...document.querySelectorAll('.catalog-card-group-heading')].every(heading => { const box = heading.getBoundingClientRect(); const add = heading.querySelector('.catalog-group-add').getBoundingClientRect(); const select = heading.querySelector('.catalog-group-select').getBoundingClientRect(); const filter = heading.querySelector('.catalog-group-filter').getBoundingClientRect(); return add.width >= ${touchTargetPx} && add.right <= box.right && select.width >= ${touchTargetPx} && select.height >= ${touchTargetPx} && select.right <= filter.left; })`)).toBe(true);
      await page.evaluate(`document.querySelector('.deck-tools-toggle').click()`);
      await waitForLayout(page.evaluate, '.deck-open-toolbar');
      expect(await page.evaluate(`(() => { const tools = document.querySelector('.deck-open-tools'); const buttons = [...tools.querySelectorAll(':scope > button')]; return buttons.every(b => b.getBoundingClientRect().height >= ${touchTargetPx}) && new Set(buttons.map(b => b.getBoundingClientRect().top)).size === 1; })()`)).toBe(true);
      await page.evaluate(`document.querySelector('.deck-tools-toggle').click(); document.querySelector('.catalog-group-filter').click()`);
      await until(`Boolean(document.querySelector('.card-filter-remove'))`);
      await page.evaluate(`document.querySelector('.card-filter-remove').click()`);
      await until(`document.activeElement === document.querySelector('.deck-toolbar-search input')`);
      expect(await page.evaluate(`document.querySelector('.deck-tools-toggle').getAttribute('aria-expanded')`)).toBe('true');
      await expectNoOverflow();
    } finally { await page.send('Emulation.setTouchEmulationEnabled', { enabled: false }); }
  });

  it('fits the Russian deck search hint in the expanded tools on both sides of each narrow breakpoint', async () => {
    try {
      for (const theme of ['light', 'dark']) {
        await navigateTo(browserFixtureUrl('open-deck-chrome') + `?deck=work&theme=${theme}`, `document.querySelector('.deck-toolbar-search input')`);
        for (const width of [375, 420, 421, 760, 761, 1000]) {
          await page.send('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: false });
          await page.evaluate(`(() => { const tools = document.querySelector('.deck-tools-toggle[aria-expanded="false"]'); if (tools?.checkVisibility()) tools.click(); })()`);
          await waitForLayout(page.evaluate, '.deck-toolbar-search input');
          const fit = await page.evaluate(`(() => {
            const input = document.querySelector('.deck-toolbar-search input'), style = getComputedStyle(input);
            const hint = getComputedStyle(input, '::placeholder'), ctx = document.createElement('canvas').getContext('2d');
            ctx.font = [hint.fontWeight, hint.fontSize, hint.fontFamily].join(' '); ctx.letterSpacing = hint.letterSpacing;
            return { hint: input.placeholder, text: ctx.measureText(input.placeholder).width,
              available: input.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight) };
          })()`);
          expect(fit.hint).toBe('Поиск в колоде…');
          expect(fit.text, `${theme}, ${width}px`).toBeLessThanOrEqual(fit.available);
        }
      }
    } finally { await page.send('Emulation.clearDeviceMetricsOverride'); }
  });

  it('uses arrows for grid focus, Enter to open and J/K to read neighbours', async () => {
    await page.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
    await navigateTo(browserFixtureUrl('card-scope') + '?scope=all&deck=work', `document.querySelector('.deck-card-open')`);
    await waitForLayout(page.evaluate, '.catalog-results');
    const openers = '.catalog-results .deck-card-open';
    const ids: string[] = await page.evaluate(`[...document.querySelectorAll('${openers}')].map(b => b.closest('[data-card-id]').dataset.cardId)`);
    await press('Tab');
    await page.evaluate(`document.querySelector('${openers}').focus()`);
    await press('ArrowRight');
    expect(await page.evaluate(`document.activeElement === document.querySelectorAll('${openers}')[1] && document.activeElement.matches(':focus-visible')`)).toBe(true);
    expect(await page.evaluate(`new URLSearchParams(location.search).has('card') || !!document.querySelector('.card-preview')`)).toBe(false);
    await press('Enter');
    await until(`new URLSearchParams(location.search).get('card') === '${ids[1]}' && document.activeElement.matches('.card-preview-title')`);
    await press('о', 'KeyJ');
    await until(`new URLSearchParams(location.search).get('card') === '${ids[2]}' && document.activeElement.matches('.card-preview-title')`);
    await press('л', 'KeyK');
    await until(`new URLSearchParams(location.search).get('card') === '${ids[1]}'`);
  });

  it('moves into an unmounted grid row without opening it or losing focus after scrolling', async () => {
    await navigateTo(browserFixtureUrl('card-scale') + '?view=deck&catalogSource=sandbox&deck=audio&order=title&many=1', `document.querySelector('[data-virtual-card-grid]')`);
    await waitForLayout(page.evaluate, '[data-virtual-card-grid]');
    await press('Tab');
    // The lowest drawn cell of the first column: the row under it is not drawn until focus asks for it.
    const from = await page.evaluate(`(() => {
      const cells = [...document.querySelectorAll('[data-virtual-card-cell]')].map(cell => ({ cell, box: cell.getBoundingClientRect() }));
      const left = Math.min(...cells.map(({ box }) => box.left));
      const last = cells.filter(({ box }) => Math.abs(box.left - left) < 1).sort((a, b) => a.box.top - b.box.top).at(-1);
      if (cells.some(({ box }) => box.top > last.box.top + 1)) throw Error('destination already mounted');
      last.cell.querySelector('.deck-card-open').focus({preventScroll:true});
      return { id: last.cell.dataset.virtualCardCell };
    })()`) as { id: string };
    await press('ArrowDown');
    await until(`(id => Boolean(id) && id !== ${JSON.stringify(from.id)})(document.activeElement.closest('[data-virtual-card-cell]')?.dataset.virtualCardCell)`);
    await waitForLayout(page.evaluate, '[data-virtual-card-grid]');
    expect(await page.evaluate(`(() => { const button = document.activeElement, r = button.getBoundingClientRect();
      const cell = button.closest('[data-virtual-card-cell]').getBoundingClientRect();
      const above = [...document.querySelectorAll('[data-virtual-card-cell]')].find(other => other.dataset.virtualCardCell === ${JSON.stringify(from.id)}).getBoundingClientRect();
      return button.matches('.deck-card-open:focus-visible') && Math.abs(cell.left - above.left) < 1 && Math.abs(cell.top - above.top - 163) < 1
        && r.top >= 0 && r.bottom <= innerHeight && !new URLSearchParams(location.search).has('card'); })()`)).toBe(true);
  });

  it('selects all filtered cards across lanes on the first Ctrl+A after X', async () => {
    await navigateTo(browserFixtureUrl('open-deck-chrome') + '?deck=work&tag=' + encodeURIComponent('очень-длинный-русский-тег-без-сокращений'), `document.querySelector('.card-filter-remove')`);
    const checked = () => page.evaluate(`document.querySelectorAll('.catalog-card-checkbox:checked').length`);
    expect(await page.evaluate(`document.querySelectorAll('.deck-card-open').length`)).toBe(4);
    await page.evaluate(`document.querySelector('.deck-card-open').focus()`);
    await press('ч', 'KeyX');
    expect(await checked()).toBe(1);
    await press('a', 'KeyA', 2);
    expect(await checked()).toBe(4);
    await page.evaluate(`document.querySelector('.card-filter-clear').click()`);
    await until(`document.querySelectorAll('.deck-card-open').length === 8`);
    expect(await checked()).toBe(4);
  });

  it.each(['deck=work', 'scope=all'])('focuses Tags with Shift+T and closes just the panel on Escape (%s)', async query => {
    await navigateTo(browserFixtureUrl('open-deck-chrome') + '?' + query, `document.querySelector('.deck-card-open')`);
    await page.evaluate(`document.querySelector('.deck-card-open').focus()`);
    await press('Т', 'KeyT', 8);
    await until(`Boolean(document.activeElement.closest('.deck-tags-panel'))`);
    await press('Escape');
    const trigger = '.deck-action-rail button[aria-label="Теги"]';
    await until(`!document.querySelector('.deck-tags-panel') && document.activeElement === document.querySelector('${trigger}')`);
    expect(await page.evaluate(`location.search.includes('${query}') && document.activeElement.getAttribute('aria-pressed') === 'false'`)).toBe(true);
    await press('Escape');
    await until(`document.querySelector('.deck-gallery') && !location.search.includes('${query}')`);
  });

  it('keeps occupied zones safe through filtering and resets a manual list with no matches', async () => {
    await navigateTo(browserFixtureUrl('open-deck-chrome') + '?deck=work&order=manual&zonesTest=1&q=' + encodeURIComponent('Карточка 7'), `document.querySelector('.catalog-zone-heading')`);
    expect(await page.evaluate(`[...document.querySelectorAll('.catalog-zone-heading')].map(h => [h.querySelector('.catalog-group-count').textContent, !!h.querySelector('.is-danger')])`)).toEqual([['0', false], ['1', false], ['0', true]]);
    await page.evaluate(`document.querySelector('.catalog-zone-heading .is-danger').closest('.catalog-zone-heading').querySelector('.catalog-group-filter').click()`);
    await until(`Boolean(document.querySelector('.ui-empty-filtered button'))`);
    await waitForLayout(page.evaluate, '.catalog-results');
    expect(await page.evaluate(`!!document.querySelector('.catalog-results :is(.catalog-add-zone, .catalog-zone-heading, .deck-empty)')`)).toBe(false);
    await page.evaluate(`document.querySelector('.ui-empty-filtered button').click()`);
    await until(`document.querySelectorAll('.deck-card-open').length === 8 && document.activeElement === document.querySelector('.deck-toolbar-search input')`);
    expect(await page.evaluate(`document.querySelectorAll('.catalog-zone-heading .is-danger').length`)).toBe(1);
  });

  it('keeps the count clear of Add when a long zone confirmation takes a second line', async () => {
    await page.send('Emulation.setDeviceMetricsOverride', { width: 1700, height: 1000, deviceScaleFactor: 1, mobile: false });
    await navigateTo(browserFixtureUrl('open-deck-chrome') + '?deck=work&order=manual&zonesTest=1', `document.querySelector('.catalog-zone-heading')`);
    await panel(0);
    await page.evaluate(`document.querySelector('.catalog-zone-heading .is-danger').click()`);
    await waitForLayout(page.evaluate, '.confirm-strip');
    expect(await page.evaluate(`(() => {
      const confirm = document.querySelector('.confirm-strip'), heading = confirm.closest('.catalog-zone-heading');
      const add = heading.querySelector('.catalog-group-add').getBoundingClientRect();
      return heading.querySelector('.catalog-group-count').getBoundingClientRect().right < add.left && confirm.getBoundingClientRect().top >= add.bottom;
    })()`)).toBe(true);
  });

  it('returns focus after cancelling or saving zone names and lets Tab leave the rename field', async () => {
    await navigateTo(browserFixtureUrl('open-deck-chrome') + '?deck=work&order=manual&zonesTest=1', `document.querySelector('.catalog-zone-heading')`);
    const pencil = '.catalog-zone-heading .catalog-zone-tools button';
    const add = '.catalog-add-zone';
    const focused = (selector: string) => `document.activeElement === document.querySelector('${selector}')`;
    await page.evaluate(`document.querySelector('${pencil}').focus()`);
    await press('Enter'); await until(focused('.catalog-zone-title-input'));
    await page.send('Input.insertText', { text: '!' });
    await press('Escape'); await until(focused(pencil));
    expect(await page.evaluate('window.deckEdits.length')).toBe(0);
    await press('Enter'); await until(focused('.catalog-zone-title-input'));
    await press('Tab'); await until(focused('.catalog-zone-heading .catalog-group-add'));
    await page.evaluate(`document.querySelector('${pencil}').focus()`);
    await press('Enter'); await until(focused('.catalog-zone-title-input'));
    await page.send('Input.insertText', { text: '!' });
    await press('Enter'); await until(focused(pencil));
    expect(await page.evaluate(`document.querySelector('.catalog-zone-heading .catalog-group-filter').textContent`)).toContain('!');
    await page.evaluate(`document.querySelector('${add}').focus()`);
    await press('Enter'); await until(focused('.catalog-add-zone-form input'));
    await press('Tab'); await press('Escape'); await until(focused(add));
    await press('Enter'); await until(focused('.catalog-add-zone-form input'));
    await page.send('Input.insertText', { text: 'Звук' });
    await press('Enter'); await until(focused(add));
    expect(await page.evaluate(`document.querySelectorAll('.catalog-zone-heading').length`)).toBe(4);
  });

  it.each(['cards', 'table'])('returns to the empty zone’s delete control after a safe answer in %s', async layout => {
    await navigateTo(browserFixtureUrl('open-deck-chrome') + `?deck=work&order=manual&zonesTest=1&layout=${layout}`, `document.querySelector('.catalog-zone-heading')`);
    const opener = `document.querySelector('.catalog-zone-tools button.is-danger')`;
    await page.evaluate(`${opener}.focus()`);
    for (const answer of ['Escape', 'Enter']) {
      await press('Enter');
      await until(`document.activeElement.matches('.catalog-zone-tools .confirm-strip-keep')`);
      await press(answer);
      await until(`document.activeElement === ${opener} && !document.querySelector('.catalog-zone-tools .confirm-strip')`);
    }
    expect(await page.evaluate('window.deckEdits.length')).toBe(0);
  });

  it.each([{ layout: 'cards', width: 375 }, { layout: 'cards', width: 1700 }, { layout: 'table', width: 375 }, { layout: 'table', width: 768 }, { layout: 'table', width: 1700 }])(
    'keeps $layout manual zone controls separate and reachable with touch-sized targets at $width px', async ({ layout, width }) => {
    await page.send('Emulation.setDeviceMetricsOverride', { width, height: 600, deviceScaleFactor: 1, mobile: false });
    await page.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
    try {
      await navigateTo(browserFixtureUrl('open-deck-chrome') + `?view=deck&catalogSource=sandbox&deck=work&order=manual&zonesTest=1&layout=${layout}`,
        `document.querySelector('.catalog-zone-heading')`);
      expect(await page.evaluate(`Boolean(document.querySelector('.deck-table'))`)).toBe(layout === 'table');
      await page.evaluate(`document.querySelector('.catalog-zone-heading .is-danger').click()`);
      await until(`Boolean(document.querySelector('.catalog-zone-heading .confirm-strip'))`);
      await waitForLayout(page.evaluate, '.catalog-zone-heading');
      await expectNoOverflow();
      expect(await page.evaluate(`[...document.querySelectorAll('.catalog-zone-heading')].every(heading => { const targets = [...heading.querySelectorAll('button,.catalog-group-select')].map(el => el.getBoundingClientRect()).filter(r => r.width && r.height); return targets.every((a, i) => a.height >= ${touchTargetPx} && targets.slice(i + 1).every(b => a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top)); })`)).toBe(true);
      await page.evaluate(`document.querySelector('.catalog-zone-heading .confirm-strip-keep').click(); document.querySelector('.catalog-zone-tools .ui-button:not(.is-danger)').click()`);
      await until(`Boolean(document.querySelector('.catalog-zone-title-input'))`);
      expect(await page.evaluate(`document.querySelector('.catalog-zone-title-input').getBoundingClientRect().height`)).toBeGreaterThanOrEqual(touchTargetPx);
      expect(await page.evaluate(`(() => { const input = document.querySelector('.catalog-zone-title-input'); const heading = input.closest('.catalog-zone-heading'); const count = heading.querySelector('.catalog-group-count').getBoundingClientRect(); const add = heading.querySelector('.catalog-group-add').getBoundingClientRect(); return input.getBoundingClientRect().right <= count.left && count.right <= add.left; })()`)).toBe(true);
      await expectNoOverflow();
    } finally { await page.send('Emulation.setTouchEmulationEnabled', { enabled: false }); }
  });

  it('switches one phone drag dock between decks and groups and cleans up cancellation', async () => {
    await page.send('Emulation.setDeviceMetricsOverride', { width: 375, height: 600, deviceScaleFactor: 1, mobile: false });
    await page.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 1 });
    const point = (selector: string) => page.callFunction(`selector => { const r = document.querySelector(selector).getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2, id: 1 }; }`, selector);
    const move = async (selector: string) => {
      // 2026-11-11: switching dock modes moves its targets; use settled geometry before the next touch move.
      await waitForLayout(page.evaluate, '.card-transfer-targets');
      await page.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [await point(selector)] });
    };
    try {
      await navigateTo(browserFixtureUrl('open-deck-chrome') + '?view=deck&catalogSource=sandbox&deck=work&order=priority',
        `document.querySelector('.card-transfer-handle')`);
      for (const ending of ['touchCancel', 'Escape', 'group', 'deck']) {
        // 2026-11-13: writes return the unchanged fixture catalog, so each ending needs a fresh request log rather than a full reload.
        await page.evaluate(`window.deckEdits.length = 0`);
        await page.evaluate(`document.querySelector('.deck-action-rail button[aria-pressed="true"]')?.click(); document.querySelector('.card-transfer-handle').scrollIntoView({block:'center',behavior:'instant'})`);
        await waitForLayout(page.evaluate, '.catalog-workbench');
        const start = await point('.card-transfer-handle');
        await page.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [start] });
        await page.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ ...start, x: start.x + 20 }] });
        await until(`Boolean(document.querySelector('.deck-drop-mode-switch'))`);
        await waitForLayout(page.evaluate, '.card-transfer-targets');
        expect(await page.evaluate(`document.querySelector('.card-transfer-targets').getBoundingClientRect().height <= Math.min(320, innerHeight * .4)`)).toBe(true);
        await move('[data-drop-mode="group"]');
        await until(`Boolean(document.querySelector('.card-transfer-targets .card-group-drop-panel')) && !document.querySelector('.card-transfer-target-group')`);
        await move('[data-drop-mode="deck"]');
        await until(`Boolean(document.querySelector('.card-transfer-target-group')) && !document.querySelector('.card-group-drop-panel')`);
        await move('[data-drop-mode="group"]');
        await until(`Boolean(document.querySelector('.card-transfer-targets .card-group-drop-target:not(:disabled)'))`);
        await move('.card-transfer-targets .card-group-drop-target:not(:disabled)');
        await until(`Boolean(document.querySelector('.card-group-drop-target.is-over'))`);
        if (ending === 'deck') {
          await move('[data-drop-mode="deck"]');
          await until(`Boolean(document.querySelector('.card-transfer-targets .card-transfer-target.is-none'))`);
          await move('.card-transfer-targets .card-transfer-target.is-none');
          await until(`Boolean(document.querySelector('.card-transfer-target.is-none.is-over'))`);
        }
        if (ending === 'Escape') {
          for (const type of ['keyDown', 'keyUp']) await page.send('Input.dispatchKeyEvent', { type, key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
          await page.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
        } else await page.send('Input.dispatchTouchEvent', { type: ending === 'touchCancel' ? 'touchCancel' : 'touchEnd', touchPoints: [] });
        await until(`!document.querySelector('.card-transfer-targets,.card-group-drop-panel,.card-drag-tabs,.card-drag-face')`);
        if (ending === 'group' || ending === 'deck') {
          await until(`window.deckEdits.length === 1`);
          const request = await page.evaluate('window.deckEdits[0]');
          expect(request).toMatchObject({ cards: [{ cardId: 'card:0', sourceHash: 'hash' }] });
          expect(request).toMatchObject(ending === 'group'
            ? { action: 'bulk-edit-cards', change: { kind: 'properties', priority: 'medium' } }
            : { action: 'bulk-assign-deck', deckId: null });
          // 2026-11-13: recording a POST precedes the saved UI; navigating while it is pending opens a blocking beforeunload dialog.
          await until(`Boolean(document.querySelector('.card-transfer-handle[aria-disabled="false"]'))`);
          await waitForLayout(page.evaluate, '.catalog-workbench');
        } else expect(await page.evaluate('window.deckEdits'), ending).toEqual([]);
        expect(await page.evaluate(`document.documentElement.classList.contains('is-transfer-target-over')`)).toBe(false);
      }
    } finally { await page.send('Emulation.setTouchEmulationEnabled', { enabled: false }); }
  }, 30000);

  it('keeps the list free of a focus strip across view changes', async () => {
    const key = async (name: string, code: string, virtualKey: number, modifiers = 0) => {
      for (const type of ['keyDown', 'keyUp']) await page.send('Input.dispatchKeyEvent', { type, key: name, code, windowsVirtualKeyCode: virtualKey, modifiers });
    };
    const noStrip = async () => {
      expect(await page.evaluate(`(() => { const s = getComputedStyle(document.querySelector('.catalog-results')); return [s.outlineStyle, s.boxShadow, s.borderLeftWidth]; })()`)).toEqual(['none', 'none', '0px']);
    };
    for (const scope of ['deck', 'all']) for (const dark of [true, false]) {
      if (scope === 'deck') {
        await navigate();
        await panel(1);
      } else {
        await navigateTo(browserFixtureUrl('card-scope'), `document.querySelector('.card-scope-view .catalog-results')`);
        await page.evaluate(`[...document.querySelectorAll('.catalog-nav-section button')].find(button => /^(Все карточки|All cards)/.test(button.textContent)).click()`);
        await until(`document.querySelectorAll('.catalog-results .deck-card').length === 3`);
        await page.evaluate(`document.querySelector('.deck-action-rail button').click()`);
        await until(`Boolean(document.querySelector('.card-ordering'))`);
      }
      await page.callFunction(`function(dark) { document.documentElement.classList.toggle('dark', dark); }`, dark);
      const viewButton = (table: boolean) => `document.querySelectorAll('.card-ordering .control-segmented button')[${table ? 1 : 0}]`;
      for (const table of [true, false]) {
        const rect = await page.evaluate(`(() => { const b = ${viewButton(table)}; b.scrollIntoView({block:'center', behavior:'instant'}); const r = b.getBoundingClientRect(); return {x:r.x+r.width/2,y:r.y+r.height/2}; })()`);
        for (const type of ['mousePressed', 'mouseReleased']) await page.send('Input.dispatchMouseEvent', { type, ...rect, button: 'left', clickCount: 1 });
        await until(`${viewButton(table)}.getAttribute('aria-pressed') === 'true'`);
        await noStrip();
      }
      await page.evaluate(`${viewButton(false)}.focus()`);
      await key('Tab', 'Tab', 9);
      expect(await page.evaluate(`${viewButton(true)} === document.activeElement && ${viewButton(true)}.matches(':focus-visible') && getComputedStyle(${viewButton(true)}).outlineStyle !== 'none'`)).toBe(true);
      for (const table of [true, false]) {
        if (!table) await key('Tab', 'Tab', 9, 8);
        await key(' ', 'Space', 32);
        await until(`${viewButton(table)}.getAttribute('aria-pressed') === 'true'`);
        await noStrip();
      }
      await page.evaluate(`document.querySelector('.catalog-results').focus()`);
      expect(await page.evaluate(`document.querySelector('.catalog-results').matches(':focus-visible')`)).toBe(true);
      for (const table of [true, false]) {
        await key('V', 'KeyV', 86, 8);
        await until(`${viewButton(table)}.getAttribute('aria-pressed') === 'true'`);
        await noStrip();
      }
    }
  }, 60000);

  it('draws outlined rail and panel controls with violet pressed states', async () => {
    await navigate();
    // 2026-11-10: the Foil Rule — a resting control shows the quiet --control-line hairline (full --button-line only on
    // hover), a --control-radius rectangle (4px since 2026-12-07), and the chosen state is --mark over --mark-tint, never --violet-fill.
    const idle = await page.evaluate(`(() => { const b = document.querySelector('.deck-action-rail button'); const s = getComputedStyle(b); const probe = document.createElement('i'); probe.style.color = 'var(--control-line)'; document.body.append(probe); const line = getComputedStyle(probe).color; probe.style.borderRadius = 'var(--control-radius)'; const controlRadius = getComputedStyle(probe).borderRadius; probe.remove(); return { width: s.borderTopWidth, color: s.borderTopColor, line, radius: s.borderRadius, controlRadius, background: s.backgroundColor }; })()`) as { width: string; color: string; line: string; radius: string; controlRadius: string; background: string };
    expect(parseFloat(idle.width)).toBeGreaterThan(0);
    expect(idle.color).toBe(idle.line);
    expect(idle.radius).toBe(idle.controlRadius);
    expect(idle.background).toBe('rgba(0, 0, 0, 0)');
    await panel(1);
    expect(await page.evaluate(`(() => { const b = document.querySelector('.deck-action-rail button[aria-pressed="true"]'); const probe = document.createElement('i'); probe.style.background = 'var(--mark-tint)'; document.body.append(probe); const fill = getComputedStyle(probe).backgroundColor; probe.remove(); return getComputedStyle(b).backgroundColor === fill; })()`)).toBe(true);
  });

  for (const width of [1440, 375]) for (const dark of [true, false]) {
    it(`keeps readable panels without horizontal scroll at ${width}px, dark=${dark}`, async () => {
      await page.send('Emulation.setDeviceMetricsOverride', { width, height: width === 375 ? 812 : 900, deviceScaleFactor: 1, mobile: false });
      await navigate('work', 'series');
      await page.callFunction(`function(dark) { document.documentElement.classList.toggle('dark', dark); }`, dark);
      for (const index of [0, 1, 2, 3]) {
        await panel(index);
        if (index === 0 || index === 3) {
          await until(`document.querySelectorAll('.deck-activity-event').length === 2`);
          expect(await page.evaluate(`Boolean(document.querySelector('.deck-activity-filters'))`)).toBe(index === 3);
          expect(await page.evaluate(`(() => {
            const [short, long] = [...document.querySelectorAll('.deck-activity-event')].map(row => ({
              box: row.getBoundingClientRect(), chip: row.querySelector('.deck-activity-cards button').getBoundingClientRect(),
              summary: row.querySelector('.deck-activity-summary').getBoundingClientRect(),
            }));
            return short.box.height === 21 && short.chip.right <= short.summary.left && short.chip.top >= short.summary.top
              && short.chip.bottom <= short.summary.bottom && long.summary.top >= long.chip.bottom && long.summary.left === long.chip.left;
          })()`)).toBe(true);
        }
        await expectNoOverflow();
        // 2026-11-10: the Foil Rule — the panel title is 15px (was 17px).
        expect(await page.evaluate(`getComputedStyle(document.querySelector('.panel-title')).fontSize`)).toBe('15px');
      }
      await panel(2);
      expect(await page.evaluate(`(() => { const tag = document.querySelector('.deck-tag-row .tag-badge-name'); return tag.textContent === '#очень-длинный-русский-тег-без-сокращений' && getComputedStyle(tag).whiteSpace === 'normal' && tag.scrollWidth <= tag.clientWidth; })()`)).toBe(true);
      await page.evaluate(`document.querySelectorAll('.deck-tags-purpose button')[1].click()`);
      await until(`document.querySelectorAll('.deck-tags-purpose button')[1].getAttribute('aria-pressed') === 'true'`);
      const before = await page.evaluate(`document.querySelector('.catalog-workbench').getBoundingClientRect().top`);
      await page.evaluate(`document.querySelector('.deck-tags-panel button.deck-tag-row:not([disabled])').click()`);
      await until(`Boolean(document.querySelector('.card-selection-bar'))`);
      expect(await page.evaluate(`document.querySelector('.catalog-workbench').getBoundingClientRect().top`)).toBe(before);
      expect(await page.evaluate(`document.querySelector('.deck-toolbar-content').inert`)).toBe(true);
      for (const type of ['keyDown', 'keyUp']) await page.send('Input.dispatchKeyEvent', { type, key: 'Escape', windowsVirtualKeyCode: 27 });
      await until(`!document.querySelector('.card-selection-bar')`);
      expect(await page.evaluate(`document.querySelector('.catalog-workbench').getBoundingClientRect().top`)).toBe(before);
      await expectNoOverflow();
    }, 20000);
  }

  it.each([0, 3])('extends a series across Show more without replacing its open entry (rail panel %i)', async index => {
    await page.send('Emulation.setDeviceMetricsOverride', { width: 1400, height: 900, deviceScaleFactor: 1, mobile: false });
    await navigate('work', 'series');
    await panel(index);
    await until(`document.querySelectorAll('.deck-activity-event').length === 2`);
    await page.evaluate(`window.firstSummary = document.querySelector('.deck-activity-summary'); firstSummary.click()`);
    await page.evaluate(`document.querySelector('.deck-activity-more button').scrollIntoView({block:'nearest', behavior:'instant'})`);
    await waitForLayout(page.evaluate, '.deck-activity-more, .deck-activity-summary');
    const top = await page.evaluate(`firstSummary.getBoundingClientRect().top`);
    await page.evaluate(`document.querySelector('.deck-activity-more button').click()`);
    await until(`document.querySelectorAll('.deck-activity-event').length === 4`);
    expect(await page.evaluate(`[...document.querySelectorAll('.deck-activity-group')].map(group => [...group.querySelectorAll('.deck-activity-summary')].map(s => s.textContent))`)).toEqual([
      ['Исправлен текст', 'Обновлено описание порядка проверки карточек перед выпуском на всех поддерживаемых платформах', 'Добавлен раздел'], ['Изменены связи'],
    ]);
    expect(await page.evaluate(`document.querySelectorAll('.activity-attribution').length`)).toBe(2);
    expect(await page.evaluate(`[...document.querySelectorAll('.deck-activity-day h3')].map(h => h.textContent)`)).toEqual([
      await page.evaluate(`new Intl.DateTimeFormat('ru-RU', {day:'numeric', month:'long', year:'numeric'}).format(new Date('2026-11-28T12:24:00Z'))`),
    ]);
    expect(await page.evaluate(`firstSummary === document.querySelector('.deck-activity-summary') && firstSummary.getAttribute('aria-expanded') === 'true'`)).toBe(true);
    expect(await page.evaluate(`firstSummary.getBoundingClientRect().top`)).toBe(top);
    await page.evaluate(`[...document.querySelectorAll('.deck-activity-chip')].find(b => b.textContent === 'Связи1').click()`);
    await until(`document.querySelectorAll('.deck-activity-event').length === 1`);
    expect(await page.evaluate(`document.querySelector('.deck-activity-summary').textContent`)).toBe('Изменены связи');
    await page.evaluate(`document.querySelector('.deck-activity-heading button').click()`);
    await until(`Boolean(document.querySelector('.deck-activity-empty'))`);
    await page.evaluate(`(() => { const reset = [...document.querySelectorAll('.deck-activity-chip')].find(b => b.textContent === 'Сбросить'); reset.focus(); reset.click(); })()`);
    await until(`document.querySelectorAll('.deck-activity-event').length === 2`);
    expect(await page.evaluate(`Boolean(document.querySelector('.deck-activity-filters'))`)).toBe(index === 3);
    // Reset leaves with its own press: focus goes to the first chip, or to Refresh when the whole row leaves with it.
    expect(await page.evaluate(`document.activeElement?.matches('${index === 3 ? '.deck-activity-chip' : '.deck-activity-heading button'}')`)).toBe(true);
  });

  it.each([0, 3])('keeps an open entry and the focus on it when a refresh adds a newer entry to its series (rail panel %i)', async index => {
    await page.send('Emulation.setDeviceMetricsOverride', { width: 1400, height: 900, deviceScaleFactor: 1, mobile: false });
    await navigate('work', 'series');
    await panel(index);
    await until(`document.querySelectorAll('.deck-activity-event').length === 2`);
    await page.evaluate(`window.openSummary = document.querySelector('.deck-activity-summary'); openSummary.focus(); openSummary.click();
      window.activityNewer = true; document.querySelector('.deck-activity-heading button').click()`);
    await until(`document.querySelectorAll('.deck-activity-event').length === 3`);
    expect(await page.evaluate(`[document.querySelectorAll('.deck-activity-group').length, document.querySelector('.deck-activity-summary').textContent,
      openSummary.isConnected, openSummary.getAttribute('aria-expanded'), document.activeElement === openSummary]`)).toEqual([1, 'Добавлен пункт', true, 'true', true]);
  });
  it.each([0, 1])('ends the Overview and the Ordering panel above the window edge instead of under it (rail panel %i)', async index => {
    await page.send('Emulation.setDeviceMetricsOverride', { width: 1400, height: 640, deviceScaleFactor: 1, mobile: false });
    await navigate('work', 'series');
    await panel(index);
    const edge = () => page.evaluate(`(() => {
      const panel = document.querySelector('.catalog-content-layout > :is(.deck-overview, .deck-summary)');
      const port = document.querySelector('.workspace-main').getBoundingClientRect(), box = panel.getBoundingClientRect();
      return { gap: Math.floor(port.bottom - box.bottom), scrolls: panel.scrollHeight > panel.clientHeight + 1 };
    })()`);
    await until(`document.querySelector('.catalog-content-layout > :is(.deck-overview, .deck-summary)')?.scrollHeight > 400`);
    await waitForLayout(page.evaluate, '.catalog-content-layout > :is(.deck-overview, .deck-summary)');
    expect(await edge()).toEqual({ gap: 12, scrolls: true });
    // Scrolled until the header is pinned, the panel has risen and still ends at the same edge.
    await page.evaluate(`document.querySelector('.workspace-main').scrollTo({ top: 400, behavior: 'instant' })`);
    await waitForLayout(page.evaluate, '.catalog-content-layout > :is(.deck-overview, .deck-summary)');
    expect((await edge()).gap).toBeGreaterThanOrEqual(12);
  });
  it('adds the Source files disclosure only once the activity above it has arrived, so that it never moves', async () => {
    await page.send('Emulation.setDeviceMetricsOverride', { width: 1400, height: 900, deviceScaleFactor: 1, mobile: false });
    await navigate('work', 'loading');
    await panel(0);
    await until(`Boolean(document.querySelector('.deck-overview .deck-activity-loading'))`);
    expect(await page.evaluate(`Boolean(document.querySelector('.deck-overview-files'))`)).toBe(false);
    await navigate('work', 'series');
    await panel(0);
    await until(`document.querySelectorAll('.deck-overview .deck-activity-event').length === 2 && Boolean(document.querySelector('.deck-overview-files'))`);
    expect(await page.evaluate(`Boolean(document.querySelector('.deck-activity').compareDocumentPosition(document.querySelector('.deck-overview-files')) & Node.DOCUMENT_POSITION_FOLLOWING)`)).toBe(true);
  });
  it('uses common quiet states for an empty deck and loading/error activity', async () => {
    await navigate('empty');
    await panel(0);
    await until(`Boolean(document.querySelector('.deck-activity-empty'))`);
    expect(await page.evaluate(`Boolean(document.querySelector('.deck-empty.ui-empty-first-run') && document.querySelector('.deck-overview-empty.ui-empty-quiet'))`)).toBe(true);
    expect(await page.evaluate(`Boolean(document.querySelector('.deck-overview-stats, .deck-activity-filters, .deck-overview-files'))`)).toBe(false);
    await navigate('empty', 'loading');
    await panel(3);
    await until(`Boolean(document.querySelector('.deck-activity-loading'))`);
    expect(await page.evaluate(`document.querySelector('.deck-activity').getAttribute('aria-busy')`)).toBe('true');
    expect(await page.evaluate(`document.querySelector('.deck-activity-loading').getAttribute('role')`)).toBe('status');
    await navigate('empty', 'error');
    await panel(3);
    await until(`Boolean(document.querySelector('.deck-activity-error [role=alert]'))`);
    expect(await page.evaluate(`document.querySelector('.deck-activity-error button').disabled`)).toBe(false);
    await expectNoOverflow();
    expect(page.consoleErrors).toEqual([]);
  }, 20000);
  it('keeps lane filters, removable chips and reset functional', async () => {
    await navigate();
    await page.evaluate(`document.querySelector('.catalog-card-group-heading .catalog-group-filter').click()`);
    await until(`Boolean(document.querySelector('.card-filter-remove'))`);
    expect(await page.evaluate(`document.querySelector('.card-filter-count').textContent`)).toBe('2 из 8 карточек');
    await expectNoOverflow();
    await page.evaluate(`document.querySelector('.card-filter-remove').click()`);
    await until(`!document.querySelector('.card-filter-bar')`);
    expect(await page.evaluate(`document.activeElement === document.querySelector('.deck-toolbar-search input')`)).toBe(true);
    await page.evaluate(`const input = document.querySelector('.deck-toolbar-search input'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, 'нет совпадений'); input.dispatchEvent(new Event('input', { bubbles: true }));`);
    // 2026-11-10: the control row remains usable with no matches; the empty state's reset clears the same filters.
    await until(`Boolean(document.querySelector('.catalog-results .ui-empty-filtered button'))`);
    expect(await page.evaluate(`Boolean(document.querySelector('.card-filter-clear'))`)).toBe(true);
    await expectNoOverflow();
    await page.evaluate(`document.querySelector('.catalog-results .ui-empty-filtered button').click()`);
    await until(`!document.querySelector('.card-filter-bar')`);
    await until(`document.querySelectorAll('.deck-card').length === 8`);
    expect(await page.evaluate(`document.querySelectorAll('.deck-card').length`)).toBe(8);
  }, 20000);
});
