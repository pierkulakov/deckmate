import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { openHeadlessBrowser, type HeadlessPage } from '../tools/layout-capture.ts';
import { browserFixtureUrl } from './browser-fixture.ts';
import { requireBrowser } from './browser-environment.ts';
import { touchTargetPx, waitForLayout } from './browser-layout.ts';

const browserPath = requireBrowser();
const delay = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

// 2026-11-10: the shared-grammar pass over the CSV import dialog and the template picker — the dialog frame,
// glass sections, counters and the mint action verified as rendered boxes at 375px and desk width, both themes.
// Row set: a Task (new), a Doc (new), a Doc carrying a state (error) and a repeat of the first row (skipped).
const csvContent = ['Reference;Title;Type;Owner;Effort;Priority;State;Tags;Markdown',
  ';First card;task;Ann;2;high;not-started;demo;Body text',
  ';Second card;doc;;;;;;Doc body',
  ';Doc with state;doc;;;;not-started;;No state on docs',
  ';First card;task;Ann;2;high;not-started;demo;Body text'].join('\n');

describe.skipIf(!browserPath)('Import and templates dialogs (browser)', () => {
  let page: HeadlessPage;
  async function until(expression: string) {
    for (let attempt = 0; attempt < 200; attempt++) {
      if (await page.evaluate(expression)) return;
      await delay(50);
    }
    throw new Error(expression + '\n' + page.consoleErrors.join('\n'));
  }
  async function viewport(width: number, height = 800) {
    await page.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
    await delay(60);
  }
  const fits = (selector: string) => page.callFunction(`selector => { const el = document.querySelector(selector);
    if (!el) return null; return el.scrollWidth <= el.clientWidth + 1 && el.getBoundingClientRect().width <= innerWidth; }`, selector);

  beforeAll(async () => {
    page = await openHeadlessBrowser({ width: 1280, height: 800, scale: 1 });
    await page.send('Page.navigate', { url: browserFixtureUrl('import-templates') });
    await until(`Boolean(document.querySelector('.project-template-picker .project-template-option'))`);
  }, 60000);
  afterAll(async () => { await page?.close(); }, 20000);

  it('builds the picker from the shared dialog grammar with counters and one mint action', async () => {
    expect(await page.evaluate(`document.querySelector('.project-template-picker').classList.contains('dialog-panel')`)).toBe(true);
    // 2026-11-10: the Foil Rule — the picker is a dialog panel with the 4px --glass-radius (was 12px), compared against
    // the computed token so the next radius change does not break the test.
    expect(await page.evaluate(`(() => {
      const radius = getComputedStyle(document.querySelector('.project-template-picker')).borderRadius;
      const probe = document.createElement('i'); probe.style.borderRadius = 'var(--glass-radius)'; document.body.append(probe);
      const glassRadius = getComputedStyle(probe).borderRadius; probe.remove();
      return radius === glassRadius;
    })()`)).toBe(true);
    expect(await page.evaluate(`document.querySelector('.project-template-heading h2').classList.contains('dialog-title')`)).toBe(true);
    expect(await page.evaluate(`getComputedStyle(document.querySelector('.project-template-heading h2')).fontSize`)).toBe('18px');
    expect(await page.evaluate(`document.querySelectorAll('.project-template-pane .glass-panel').length`)).toBe(2);
    expect(await page.evaluate(`document.querySelector('.project-template-browser .panel-title').textContent`)).toBe('Games');
    expect(await page.evaluate(`document.querySelector('.project-template-browser .panel-count').textContent`)).toBe('2');
    expect(await page.evaluate(`document.querySelectorAll('.project-template-counts .page-number').length`)).toBe(4);
    const mono = await page.evaluate(`getComputedStyle(document.querySelector('.project-template-counts .page-number')).fontFamily`);
    expect(mono).toContain('Geist Mono');
    expect(await page.evaluate(`document.querySelector('.project-template-actions button:last-child').classList.contains('action-mint')`)).toBe(true);
    expect(await page.evaluate(`document.querySelector('.project-template-actions button:last-child .reserved-group-shown').textContent.trim()`)).toBe('Apply');
    await delay(200);
    const controls = await page.evaluate(`(() => {
      const group = getComputedStyle(document.querySelector('.project-template-shelves'));
      const selected = getComputedStyle(document.querySelector('.project-template-shelf[aria-selected="true"]'));
      const option = getComputedStyle(document.querySelector('.project-template-option[aria-pressed="true"]'));
      const probe = document.createElement('span'); document.body.appendChild(probe);
      const token = name => { probe.style.background = name; return getComputedStyle(probe).backgroundColor; };
      const result = [parseFloat(group.borderTopWidth), group.borderRadius, group.borderTopColor === token('var(--control-line)'), selected.backgroundColor === token('var(--mark-tint)'), option.borderTopColor === token('var(--mark)')];
      probe.style.borderRadius = 'var(--control-radius)'; result.push(getComputedStyle(probe).borderRadius);
      probe.remove(); return result;
    })()`);
    expect(controls[0]).toBeGreaterThan(0);
    // 2026-11-10: the Foil Rule — the resting line is the quiet --control-line, the chosen shelf/option is --mark on
    // --mark-tint (not --violet-fill), and the radius follows --control-radius (4px since 2026-12-07).
    expect(controls.slice(1, 5)).toEqual([controls[5], true, true, true]);
  });

  it('keeps a delayed first plan from moving its details or footer', async () => {
    await viewport(1440, 900);
    await page.evaluate(`window.importTemplatesTest.render('templates', { lang: 'ru', holdPlan: true })`);
    await until(`Boolean(document.querySelector('.project-template-plan [role=status]'))`);
    await page.evaluate('document.fonts.ready');
    await waitForLayout(page.evaluate, '.project-template-picker');
    await page.evaluate(`window.planShifts=[];window.planObserver=new PerformanceObserver(list=>planShifts.push(...list.getEntries().map(entry=>entry.value)));planObserver.observe({type:'layout-shift'})`);
    const footer = await page.evaluate(`document.querySelector('.project-template-footer').getBoundingClientRect().y`);
    await page.evaluate('window.importTemplatesTest.releasePlan()');
    await until(`Boolean(document.querySelector('.project-template-plan-group') && document.querySelector('.project-template-details'))`);
    await waitForLayout(page.evaluate, '.project-template-picker');
    expect(await page.evaluate(`document.querySelector('.project-template-footer').getBoundingClientRect().y`)).toBe(footer);
    expect(await page.evaluate(`planObserver.disconnect();planShifts.reduce((sum,value)=>sum+value,0)`)).toBeLessThan(0.001);
    await viewport(1280);
  });

  it('keeps the picker inside a 375px viewport with Russian text and the dark theme', async () => {
    await viewport(375);
    await page.evaluate(`window.importTemplatesTest.render('templates', { lang: 'ru' })`);
    await until(`Boolean(document.querySelector('.project-template-picker .project-template-option'))`);
    await page.evaluate(`document.documentElement.classList.add('dark')`);
    await delay(60);
    expect(await page.evaluate(`document.documentElement.scrollWidth <= 375`)).toBe(true);
    expect(await page.evaluate(`document.querySelector('.project-template-picker').getBoundingClientRect().width <= 375`)).toBe(true);
    expect(await fits('.project-template-heading h2')).toBe(true);
    expect(await fits('.project-template-description')).toBe(true);
    expect(await page.evaluate(`document.querySelector('.project-template-view-plan').textContent.trim()`)).toBe('Посмотреть план');
    await page.evaluate(`document.documentElement.classList.remove('dark')`);
    await viewport(1280);
  });

  it.each([900, 600])('keeps the complete stacked template list and plan separate at 375×%i', async height => {
    await viewport(375, height);
    await page.evaluate(`window.importTemplatesTest.render('templates', { lang: 'ru' })`);
    await until(`Boolean(document.querySelector('.project-template-plan-group'))`);
    await page.evaluate(`(() => {
      const grid = document.querySelector('.project-template-grid');
      for (let i = 0; i < 8; i++) grid.append(grid.firstElementChild.cloneNode(true));
    })()`);
    const geometry = await page.evaluate(`(() => {
      const body = document.querySelector('.project-template-body');
      const panes = [...document.querySelectorAll('.project-template-pane')];
      const list = document.querySelector('.project-template-grid').getBoundingClientRect();
      const plan = panes[1].getBoundingClientRect();
      const button = document.querySelector('.project-template-view-plan').getBoundingClientRect();
      return { separate: list.bottom <= plan.top + 1, scrollable: body.scrollHeight > body.clientHeight,
        applyVisible: button.top >= 0 && button.bottom <= innerHeight,
        paneScrolls: panes.some(pane => getComputedStyle(pane).overflowY === 'auto') };
    })()`);
    expect(geometry).toEqual({ separate: true, scrollable: true, applyVisible: true, paneScrolls: false });
    await page.evaluate(`document.querySelector('.project-template-body').scrollTop = 1e6`);
    expect(await page.evaluate(`(() => { const body = document.querySelector('.project-template-body').getBoundingClientRect();
      const plan = document.querySelector('.project-template-plan').getBoundingClientRect(); return plan.bottom <= body.bottom + 1; })()`)).toBe(true);
    await viewport(1280);
  });

  it('reveals the selected plan on a phone and returns to the chosen template', async () => {
    await viewport(375, 600);
    await page.evaluate(`window.importTemplatesTest.render('templates')`);
    await until(`document.querySelectorAll('.project-template-option').length === 2`);
    await page.evaluate(`document.querySelector('.project-template-option:last-child').click()`);
    await until(`document.querySelector('.project-template-plan h3')?.textContent === 'Platformer' && document.activeElement === document.querySelector('.project-template-plan h3')`);
    expect(await page.evaluate(`(() => { const body=document.querySelector('.project-template-body').getBoundingClientRect(); const plan=document.querySelector('.project-template-plan h3').getBoundingClientRect(); return plan.top >= body.top - 1 && plan.bottom <= body.bottom + 1; })()`)).toBe(true);
    await page.evaluate(`document.querySelector('.project-template-change').click()`);
    await until(`document.activeElement === document.querySelector('.project-template-option[aria-pressed="true"]')`);
    expect(await page.evaluate(`document.activeElement.textContent`)).toContain('Platformer');
    expect(await page.evaluate(`(() => { const body=document.querySelector('.project-template-body').getBoundingClientRect(); const option=document.activeElement.getBoundingClientRect(); return option.top>=body.top-1 && option.bottom<=body.bottom+1; })()`)).toBe(true);
    await viewport(1280);
  });

  it('requires a phone plan review before showing Apply', async () => {
    await viewport(375, 812);
    await page.evaluate(`window.importTemplatesTest.render('templates')`);
    await until(`Boolean(document.querySelector('.project-template-plan-group'))`);
    expect(await page.evaluate(`getComputedStyle(document.querySelector('.project-template-apply')).display`)).toBe('none');
    await page.evaluate(`document.querySelector('.project-template-view-plan').click()`);
    await until(`document.activeElement === document.querySelector('.project-template-plan h3')`);
    expect(await page.evaluate(`getComputedStyle(document.querySelector('.project-template-apply')).display`)).not.toBe('none');
    await page.evaluate(`document.querySelector('.project-template-change').click()`);
    await until(`document.activeElement === document.querySelector('.project-template-option[aria-pressed="true"]')`);
    expect(await page.evaluate(`getComputedStyle(document.querySelector('.project-template-apply')).display`)).toBe('none');
    await viewport(1280);
  });

  it('switches shelves with the keyboard and shows the empty shelf state', async () => {
    await page.evaluate(`window.importTemplatesTest.render('templates')`);
    await until(`Boolean(document.querySelector('.project-template-option'))`);
    await page.evaluate(`document.querySelector('.project-template-shelf[aria-selected="true"]').focus()`);
    await page.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'ArrowRight', code: 'ArrowRight', windowsVirtualKeyCode: 39 });
    await page.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'ArrowRight', code: 'ArrowRight', windowsVirtualKeyCode: 39 });
    await until(`Boolean(document.querySelector('.ui-empty')) && !document.querySelector('.project-template-option')`);
    expect(await page.evaluate(`document.querySelector('.project-template-shelf[aria-selected="true"]').textContent`)).toBe('Software');
    expect(await page.evaluate(`document.activeElement.textContent`)).toBe('Software');
    expect(await page.evaluate(`document.querySelector('.ui-empty').textContent`)).toBe('No starters on this shelf yet.');
  });

  it('returns focus to the stable menu trigger when the opening menu item disappears', async () => {
    await page.evaluate(`window.importTemplatesTest.render('templates', { focusTest: true })`);
    await until(`Boolean(document.querySelector('.template-menu-item'))`);
    await page.evaluate(`document.querySelector('.template-menu-item').focus(); document.querySelector('.template-menu-item').click()`);
    await until(`Boolean(document.querySelector('.project-template-picker'))`);
    await page.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
    await page.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
    await until(`!document.querySelector('.project-template-picker')`);
    await until(`document.activeElement === document.querySelector('.mission-control-trigger')`);
    expect(await page.evaluate(`document.activeElement === document.querySelector('.mission-control-trigger')`)).toBe(true);
  });

  it('returns focus to a template opener that is still present', async () => {
    await page.evaluate(`window.importTemplatesTest.render('templates', { focusTest: true, keepOpener: true })`);
    await until(`Boolean(document.querySelector('.template-menu-item'))`);
    await page.evaluate(`document.querySelector('.template-menu-item').focus(); document.querySelector('.template-menu-item').click()`);
    await until(`Boolean(document.querySelector('.project-template-picker'))`);
    await page.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
    await page.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
    await until(`!document.querySelector('.project-template-picker') && document.activeElement === document.querySelector('.template-menu-item')`);
    expect(await page.evaluate(`document.activeElement === document.querySelector('.template-menu-item')`)).toBe(true);
  });

  it('reports list failure through the shared error state', async () => {
    await page.evaluate(`window.importTemplatesTest.render('templates', { failures: { list: true } })`);
    await until(`Boolean(document.querySelector('.ui-error'))`);
    expect(await page.evaluate(`document.querySelector('.ui-error > span').textContent`)).toContain('Could not load templates');
    expect(await page.evaluate(`Boolean(document.querySelector('.ui-error button'))`)).toBe(true);
    // The remembered shelf from the keyboard test must not hide the Games starters of the next render.
    await page.evaluate(`localStorage.removeItem('deckmate:template-shelf')`);
    await page.evaluate(`window.importTemplatesTest.render('templates')`);
    await until(`Boolean(document.querySelector('.project-template-option'))`);
  });

  it('keeps the no-changes and read-only explanations beside the disabled action', async () => {
    await viewport(375, 600);
    await page.evaluate(`window.importTemplatesTest.render('templates', { existingPlan: true })`);
    await until(`Boolean(document.querySelector('.project-template-plan-group.is-reuse'))`);
    expect(await page.evaluate(`document.querySelector('.project-template-footer [role="status"]')?.textContent`)).toContain('already in your project');
    expect(await page.evaluate(`document.querySelector('.project-template-actions button:last-child').disabled`)).toBe(true);
    await page.evaluate(`window.importTemplatesTest.render('templates', { readOnly: true })`);
    await until(`Boolean(document.querySelector('.project-template-option'))`);
    expect(await page.evaluate(`document.querySelector('.project-template-footer').textContent`)).toContain('read-only');
    expect(await page.evaluate(`document.querySelector('.project-template-actions button:last-child').disabled`)).toBe(true);
    expect(await page.evaluate(`document.querySelector('.project-template-footer').getBoundingClientRect().bottom <= innerHeight`)).toBe(true);
    await viewport(1280);
  });

  it('keeps a plan failure reachable from the phone footer', async () => {
    await viewport(375, 600);
    await page.evaluate(`window.importTemplatesTest.render('templates', { failures: { plan: true } })`);
    await until(`Boolean(document.querySelector('.project-template-plan .ui-error[role="alert"]'))`);
    expect(await page.evaluate(`Boolean(document.querySelector('.project-template-message'))`)).toBe(true);
    await page.evaluate(`document.querySelector('.project-template-message').click()`);
    await until(`document.activeElement === document.querySelector('.project-template-plan .ui-error button')`);
    expect(await page.evaluate(`(() => { const body=document.querySelector('.project-template-body').getBoundingClientRect(); const button=document.activeElement.getBoundingClientRect(); return button.top>=body.top && button.bottom<=body.bottom; })()`)).toBe(true);
    await viewport(1280);
  });

  it('provides touch-sized shelf and mapping disclosure targets', async () => {
    await page.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 1 });
    await page.send('Emulation.setDeviceMetricsOverride', { width: 375, height: 900, deviceScaleFactor: 1, mobile: true });
    try {
      await page.evaluate(`window.importTemplatesTest.render('templates')`);
      await until(`Boolean(document.querySelector('.project-template-option'))`);
      expect(await page.evaluate(`matchMedia('(pointer: coarse)').matches`)).toBe(true);
      expect(await page.evaluate(`document.querySelector('.project-template-shelf').getBoundingClientRect().height`)).toBeGreaterThanOrEqual(touchTargetPx);
      expect(await page.evaluate(`Math.min(...[...document.querySelectorAll('.project-template-actions button')].filter(el => getComputedStyle(el).display !== 'none').map(el => el.getBoundingClientRect().height))`)).toBeGreaterThanOrEqual(touchTargetPx);
      expect(await page.evaluate(`document.querySelector('.project-template-samples').getBoundingClientRect().height`)).toBeGreaterThanOrEqual(touchTargetPx);
      await page.evaluate(`window.importTemplatesTest.render('csv')`);
      await until(`Boolean(document.querySelector('.csv-import-file-label input')) && !document.querySelector('.csv-import-file-label input').disabled`);
      await page.callFunction(`(name, content) => window.importTemplatesTest.chooseCsv(name, content)`, 'cards.csv', csvContent);
      await until(`Boolean(document.querySelector('.csv-import-mapping summary'))`);
      expect(await page.evaluate(`document.querySelector('.csv-import-mapping summary').getBoundingClientRect().height`)).toBeGreaterThanOrEqual(touchTargetPx);
    } finally {
      await page.send('Emulation.setTouchEmulationEnabled', { enabled: false });
      await viewport(1280);
    }
  });

  it.each([375, 768])('maps a chosen CSV into glass sections with mono counters and no page overflow at %ipx', async width => {
    await page.evaluate(`window.importTemplatesTest.render('csv')`);
    await until(`Boolean(document.querySelector('.csv-import-file-label')) && !document.querySelector('.csv-import-file-label input').disabled`);
    expect(await page.evaluate(`document.querySelector('.csv-import').classList.contains('dialog-panel')`)).toBe(true);
    expect(await page.evaluate(`getComputedStyle(document.querySelector('.csv-import-heading h2')).fontSize`)).toBe('18px');
    await page.callFunction(`(name, content) => window.importTemplatesTest.chooseCsv(name, content)`, 'empty.csv', '\n');
    await until(`document.querySelector('.csv-import-pick [role=alert]')?.textContent.includes('Add column headers')`);
    expect(await page.evaluate(`document.querySelector('.csv-import-file-label span').textContent`)).toBe('Choose a CSV file');
    expect(await page.evaluate(`(() => { const input = document.querySelector('.csv-import-file-label input');
      return input.getAttribute('aria-invalid') === 'true' && document.getElementById(input.getAttribute('aria-describedby'))?.getAttribute('role') === 'alert'; })()`)).toBe(true);
    await page.callFunction(`(name, content) => window.importTemplatesTest.chooseCsv(name, content)`, 'cards.csv', csvContent);
    await until(`Boolean(document.querySelector('.csv-import-mapping ul li'))`);
    expect(await page.evaluate(`document.querySelectorAll('.csv-import .glass-panel').length`)).toBe(2);
    expect(await page.evaluate(`document.querySelector('.csv-import-preview .panel-count').textContent`)).toBe('first 4 of 4');
    const countsLine = await page.evaluate(`document.querySelector('.csv-import-counts').textContent`);
    expect(countsLine).toContain('Ready 2');
    expect(countsLine).toContain('skipped 1');
    expect(countsLine).toContain('errors 1');
    expect(await page.evaluate(`document.querySelectorAll('.csv-import-counts .page-number').length`)).toBe(4);
    expect(await page.evaluate(`document.querySelector('.csv-import-foot .action-mint').textContent.trim()`)).toBe('Import 2 rows');
    expect(await page.evaluate(`Boolean(document.querySelector('.csv-import-counts').compareDocumentPosition(document.querySelector('.csv-import-field')) & Node.DOCUMENT_POSITION_FOLLOWING)`)).toBe(true);
    expect(await page.evaluate(`document.querySelector('.csv-import-issues').textContent`)).toContain('row 4');
    expect(await page.evaluate(`document.querySelector('.csv-import-issues').textContent`)).toContain('only Task Cards have a state');
    await viewport(width);
    expect(await page.evaluate(`document.documentElement.scrollWidth <= innerWidth`)).toBe(true);
    expect(await page.evaluate(`document.querySelector('.csv-import').getBoundingClientRect().width <= innerWidth`)).toBe(true);
    // The wide table scrolls inside its own pane, never the page.
    expect(await page.evaluate(`document.querySelector('.csv-import-table-scroll').scrollWidth > document.querySelector('.csv-import-table-scroll').clientWidth`)).toBe(true);
    expect(await page.evaluate(`document.querySelector('.csv-import-table-scroll').clientWidth <= innerWidth - 2 * 16 - 2 * 16`)).toBe(true);
    expect(await fits('.csv-import-body')).toBe(true);
    expect(await fits('.csv-import-preview')).toBe(true);
    expect(await page.evaluate(`getComputedStyle(document.querySelector('.csv-import-scroll-hint')).display !== 'none'`)).toBe(true);
    expect(await page.evaluate(`(() => {
      const table = document.querySelector('.csv-import-table-scroll');
      const number = table.querySelector('tbody .csv-import-row-number');
      const left = number.getBoundingClientRect().left;
      table.scrollLeft = 1e5;
      const pinned = table.scrollLeft > 0 && Math.abs(number.getBoundingClientRect().left - left) < 1;
      table.scrollLeft = 0;
      const inline = table.querySelector('.csv-import-inline-status');
      const status = table.querySelector('tbody .csv-import-table-status');
      return pinned && (innerWidth <= 420
        ? inline.getBoundingClientRect().right <= table.getBoundingClientRect().right && getComputedStyle(status).display === 'none'
        : getComputedStyle(inline).display === 'none' && getComputedStyle(status).whiteSpace === 'nowrap');
    })()`)).toBe(true);
    await page.evaluate(`document.documentElement.classList.add('dark')`);
    await delay(60);
    expect(await fits('.csv-import-heading h2')).toBe(true);
    await page.evaluate(`document.documentElement.classList.remove('dark')`);
    await viewport(1280);
  });

  async function openImport(lang = 'en') {
    await page.callFunction(`lang => window.importTemplatesTest.render('csv', { lang })`, lang);
    await until(`Boolean(document.querySelector('.csv-import-file-label input:enabled'))`);
  }
  const choose = (content: string) => page.callFunction(`content => window.importTemplatesTest.chooseCsv('cards.csv', content)`, content);
  const click = (selector: string) => page.callFunction(`selector => document.querySelector(selector).click()`, selector);

  it('explains header-only files without asking for a deck or showing a blank preview', async () => {
    await openImport('ru');
    await choose('Title;Owner\r\n');
    await until(`Boolean(document.querySelector('.csv-import-header-only'))`);
    expect(await page.evaluate(`document.querySelector('.csv-import-header-only').textContent`)).toContain('строк с карточками нет');
    expect(await page.evaluate(`Boolean(document.querySelector('.csv-import-preview, .csv-import-field'))`)).toBe(false);
    expect(await page.evaluate(`document.querySelector('.csv-import-foot .action-mint').disabled`)).toBe(true);
    await choose('Title;Owner\r\nПорт;Ира');
    await until(`Boolean(document.querySelector('.csv-import-preview tbody tr'))`);
  });

  it('blocks ambiguous columns and shows both sources and their values before writing', async () => {
    await openImport();
    await choose('Title,Owner,Исполнитель,Deck\nPort,,Ira,Ignored');
    await until(`Boolean(document.querySelector('.csv-import-conflicts'))`);
    const conflict = await page.evaluate(`document.querySelector('.csv-import-conflicts').textContent`);
    expect(conflict).toContain('Column 2: “Owner”No values');
    expect(conflict).toContain('Column 3: “Исполнитель”Example: Ira');
    expect(conflict).not.toContain('Ignored');
    expect(await page.evaluate(`document.querySelector('.csv-import-foot .action-mint').disabled && !document.querySelector('.csv-import-preview')`)).toBe(true);
    await click('.csv-import-foot button:first-child');
    await until(`document.activeElement === document.querySelector('.csv-import-file-label input')`);
    await choose('Title,Исполнитель,Deck\nPort,Ira,Ignored');
    await until(`Boolean(document.querySelector('.csv-import-preview tbody tr'))`);
    expect(await page.evaluate(`document.querySelector('.csv-import-preview tbody tr').textContent`)).toContain('Ira');
    expect(await page.evaluate(`window.importTemplatesTest.imports.length`)).toBe(0);
  });

  it('retains quoted newlines and escaped quotes but rejects an unterminated quote on its physical line', async () => {
    await openImport();
    const prefix = 'Title;Owner\r\n"Port; \"\"west\"\"\r\nPier";Ira\r\n\r\n';
    await choose(prefix + '"Bridge;Alex\r\nMarket;Ann');
    await until(`document.querySelector('.csv-import-pick [role=alert]')?.textContent.includes('line 5')`);
    expect(await page.evaluate(`document.querySelector('.csv-import-foot .action-mint').disabled && !document.querySelector('.csv-import-preview')`)).toBe(true);
    await choose(prefix + 'Bridge;Alex');
    await until(`document.querySelectorAll('.csv-import-preview tbody tr').length === 2`);
    expect(await page.evaluate(`[...document.querySelectorAll('.csv-import-preview tbody th')].map(th => th.textContent)`)).toEqual(['2', '5']);
    expect(await page.evaluate(`document.querySelector('.csv-import-cell-title').textContent`)).toBe('Port; "west"\nPier');
  });

  it('pages every skipped row before and after writing, then offers Done or another file', async () => {
    await viewport(375, 812);
    try {
      await openImport();
      await choose(['Title;Owner;Effort', 'Port;Ira;3', ...Array.from({ length: 21 }, (_, i) => `Card ${i + 1};Ira;bad`)].join('\n'));
      await until(`Boolean(document.querySelector('.csv-import-issue-pages'))`);
      const next = '.csv-import-issue-pages button:last-child';
      expect(await page.evaluate(`document.querySelectorAll('.csv-import-issues li').length`)).toBe(10);
      await page.callFunction(`selector => document.querySelector(selector).focus()`, next);
      for (const type of ['keyDown', 'keyUp']) await page.send('Input.dispatchKeyEvent', { type, key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, text: type === 'keyDown' ? '\r' : undefined });
      await until(`document.querySelector('.csv-import-issue-pages [role=status]').textContent === '11–20 of 21'`);
      await click(next);
      await until(`document.querySelector('.csv-import-issues li').textContent.includes('row 23 · Card 21')`);
      expect(await page.evaluate(`document.activeElement === document.querySelector('${next}') && document.activeElement.getAttribute('aria-disabled') === 'true'`)).toBe(true);
      await page.evaluate(`{const select = document.querySelector('.csv-import-field select'); select.value = 'deck:one'; select.dispatchEvent(new Event('change', { bubbles: true }));}`);
      await page.evaluate(`document.querySelector('.csv-import-body').scrollTop = 1e6`);
      await click('.csv-import-foot .action-mint');
      await until(`document.activeElement === document.querySelector('.csv-import-report h3')`);
      expect(await page.evaluate(`document.querySelector('.csv-import-report').textContent`)).toContain('Created 1 · already present 0 · skipped 21');
      expect(await page.evaluate(`document.getElementById(document.activeElement.getAttribute('aria-describedby')).textContent`)).toBe('Deck: Concepts');
      expect(await page.evaluate(`document.querySelector('.csv-import-body').scrollTop`)).toBe(0);
      expect(await page.evaluate(`Boolean(document.querySelector('.csv-import-preview, .csv-import-foot .action-mint, .csv-import-hint'))`)).toBe(false);
      expect(await page.evaluate(`document.querySelector('.csv-import-actions button:last-child').textContent`)).toBe('Done');
      expect(await page.evaluate(`window.importTemplatesTest.imports.map(edit => [edit.deckId, edit.cards.map(card => card.owner)])`)).toEqual([['deck:one', ['Ira']]]);
      for (let i = 0; i < 2; i++) {
        await click(next);
        await until(`document.querySelector('.csv-import-issue-pages [role=status]').textContent.startsWith('${i === 0 ? 11 : 21}–')`);
      }
      expect(await page.evaluate(`document.querySelector('.csv-import-issues li').textContent`)).toContain('row 23 · Card 21');
      await click('.csv-import-actions button:first-child');
      await until(`document.activeElement === document.querySelector('.csv-import-file-label input')`);
      expect(await page.evaluate(`Boolean(document.querySelector('.csv-import-report'))`)).toBe(false);
    } finally { await viewport(1280); }
  });

  // 2026-12-07: the apply's own write reaches the catalog before its request settles. The picker must not read that as
  // someone else's change (a flash of "The project changed" held through the exit), and Applying… with its spinner
  // must not widen the button and push Cancel aside. Last in the file: the written catalog stays in the shared store.
  it('applies a template without a stale-plan flash or a growing Apply button and names the space it landed in', async () => {
    await page.evaluate(`window.importTemplatesTest.render('templates', { holdApply: true })`);
    await until(`Boolean(document.querySelector('.project-template-plan-group')) && !document.querySelector('.project-template-apply').disabled`);
    const box = (selector: string) => page.callFunction(`selector => { const r = document.querySelector(selector).getBoundingClientRect(); return { x: Math.round(r.x), width: Math.round(r.width) }; }`, selector);
    const apply = await box('.project-template-apply');
    const cancel = await box('.project-template-actions button:first-child');
    await page.evaluate(`window.staleSeen = false; new MutationObserver(() => { if (document.querySelector('.project-template-footer [role=status]')?.textContent.includes('changed')) window.staleSeen = true; })
      .observe(document.body, { subtree: true, childList: true, characterData: true }); true`);
    await page.evaluate(`document.querySelector('.project-template-apply').click()`);
    await until(`document.querySelector('.project-template-apply .reserved-group-shown').textContent === 'Applying…'`);
    expect(await box('.project-template-apply')).toEqual(apply);
    expect(await box('.project-template-actions button:first-child')).toEqual(cancel);
    await page.evaluate(`window.importTemplatesTest.releaseApply()`);
    await until(`!document.querySelector('.project-template-picker')`);
    expect(await page.evaluate(`window.staleSeen`)).toBe(false);
    expect(await page.evaluate(`window.importTemplatesTest.applied`)).toEqual(['space:production']);
  });

  it('warns about an owner who is not a member and names the acting member on import', async () => {
    await openImport();
    await choose('Title;Owner\nPort;Ira\nPier;nobody');
    await until(`document.querySelectorAll('.csv-import-preview tbody tr').length === 2`);
    const reasons = await page.evaluate(`[...document.querySelectorAll('.csv-import-preview tbody tr')].map(row => row.querySelector('small')?.textContent ?? '')`);
    expect(reasons).toEqual(['', 'owner “nobody” is not a project member; imported as plain text']);
    expect(await page.evaluate(`document.querySelector('.csv-import-foot .action-mint').textContent.trim()`)).toBe('Import 2 rows');
    await page.evaluate(`{const select = document.querySelector('.csv-import-field select'); select.value = 'deck:one'; select.dispatchEvent(new Event('change', { bubbles: true }));}`);
    await click('.csv-import-foot .action-mint');
    await until(`Boolean(document.querySelector('.csv-import-report'))`);
    expect(await page.evaluate(`window.importTemplatesTest.importActors`)).toEqual(['ira']);
  });
});
