import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { createBrowserSession } from './browser-session.ts';
import { browserFixtureUrl } from './browser-fixture.ts';
import { requireBrowser } from './browser-environment.ts';
import { waitForLayout } from './browser-layout.ts';

const browserPath = requireBrowser();
describe.skipIf(!browserPath)('card proportions in the real workbench', () => {
  const page = createBrowserSession();
  beforeAll(async () => { await page.open(browserPath!, { viewport: { width: 2000, height: 906, scale: 1 } }); }, 60000);
  afterAll(async () => { await page.close(); }, 20000);
  async function open(parameters = '', ready = '.catalog-results .deck-card') {
    const url = new URL('?view=deck&catalogSource=sandbox&deck=audio&order=priority', browserFixtureUrl('card-scale'));
    for (const [key, value] of new URLSearchParams(parameters.replace(/^&/, ''))) url.searchParams.set(key, value);
    await page.send('Page.navigate', { url: url.href });
    await page.until(`Boolean(document.querySelector('.first-screen[data-state="ready"]') && document.querySelector(${JSON.stringify(ready)}))`);
    await waitForLayout(page.evaluate, ready);
  }
  async function selectCard(id = 'card:scale-1') {
    await page.callFunction(`id => document.querySelector('[data-deck-card="' + id + '"] .deck-card-open').click()`, id);
    await page.until(`Boolean(document.querySelector('.card-preview-document .check-item'))`);
    await waitForLayout(page.evaluate, '.deck-card, .card-preview-sheet, .card-preview-dock');
  }
  it('centers the Hero affiliation title and its tag glyph', async () => {
    const results: unknown[] = [];
    for (const width of [1440, 375]) for (const theme of ['dark', 'light']) {
      await page.send('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: false });
      await open('&order=manual&theme=' + theme);
      await page.evaluate(`document.querySelector('.deck-overview-collapse')?.click()`);
      await page.evaluate(`document.querySelector('.card-family-trigger').scrollIntoView({ block: 'center', behavior: 'instant' })`);
      for (const title of ['Т-34', 'Длинное название Hero с цифрой 34', 'English title 123']) for (const icon of [true, false]) for (const size of [115, 150, 200]) {
        await page.callFunction(`size => document.querySelector('.deck-card > .card-family-trigger').parentElement.style.setProperty('--tile-width', size + 'px')`, size);
        await page.callFunction(`(title, icon) => {
          const label = document.querySelector('.deck-card > .card-family-trigger > span:not(.card-material-glare)');
          label.replaceChildren();
          if (icon) { const tags = document.createElement('span'); tags.className = 'card-title-tags';
            tags.innerHTML = '<svg class="card-tag-icon" viewBox="0 0 24 24"><path fill="currentColor" d="M12 2l3 6 7 1-5 5 1 7-6-3-6 3 1-7-5-5 7-1z"/></svg>'; label.append(tags); }
          const text = document.createElement('span'); text.textContent = title; label.append(text);
        }`, title, icon);
        const result = await page.evaluate(`(() => {
          const band = document.querySelector('.deck-card > .card-family-trigger');
          const label = band.querySelector('span:not(.card-material-glare)');
          const range = document.createRange(); range.selectNodeContents(label.lastChild);
          const b = band.getBoundingClientRect(), t = range.getBoundingClientRect(), i = band.querySelector('.card-tag-icon')?.getBoundingClientRect();
          const face = band.parentElement.querySelector('.deck-card-face').getBoundingClientRect();
          const grip = band.parentElement.querySelector('.card-transfer-handle')?.getBoundingClientRect();
          return { band: b.toJSON(), text: t.toJSON(), icon: i?.toJSON(), top: t.top - b.top, bottom: b.bottom - t.bottom,
            faceTop: face.top, gripTop: grip?.top };
        })()`);
        results.push({ width, theme, title, hasIcon: icon, size, ...result });
        expect(Math.abs(result.top - result.bottom), `${width} ${theme} ${title} ${size}`).toBeLessThanOrEqual(1);
        if (icon) expect(Math.abs((result.icon.top + result.icon.bottom - result.text.top - result.text.bottom) / 2)).toBeLessThanOrEqual(1);
        expect(result.faceTop).toBeGreaterThanOrEqual(result.band.bottom);
        if (result.gripTop != null) expect(result.gripTop).toBeGreaterThanOrEqual(result.band.bottom);
        // 2026-11-16: a long Hero name stays on one line and ends with an ellipsis instead of wrapping.
        if (title.startsWith('Длинное') && size === 115) expect(result.text.height).toBe(14);
        if (process.env.DECKMATE_TITLE_AUDIT && icon && size === 115 && title !== 'English title 123') {
          const out = path.resolve('.deckmate/audit/card-title-center');
          await mkdir(out, { recursive: true });
          const shot = await page.send('Page.captureScreenshot', { format: 'png' });
          await writeFile(path.join(out, `${process.env.DECKMATE_TITLE_AUDIT}-${theme}-${width}-${title === 'Т-34' ? 'short' : 'long'}.png`), Buffer.from(shot.data, 'base64'));
        }
      }
    }
    if (process.env.DECKMATE_TITLE_AUDIT) await writeFile(path.resolve('.deckmate/audit/card-title-center', `${process.env.DECKMATE_TITLE_AUDIT}.json`), JSON.stringify(results, null, 2));
  }, 60000);
  async function measure() {
    return page.evaluate(`(() => {
      const box = selector => { const r = document.querySelector(selector)?.getBoundingClientRect(); return r && { x: r.x, y: r.y, width: r.width, height: r.height, bottom: r.bottom }; };
      const font = selector => { const e = document.querySelector(selector); if (!e) return null; const s = getComputedStyle(e); return [s.fontSize, s.fontWeight, s.lineHeight]; };
      const tile = '[data-deck-card="card:scale-1"]';
      const groups = [...document.querySelectorAll('.catalog-card-group')];
      const first = groups[0], next = groups[1];
      const label = first.querySelector('.catalog-group-filter').getBoundingClientRect();
      const labelText = first.querySelector('.catalog-group-label').getBoundingClientRect();
      const cards = [...first.querySelectorAll('.deck-card')].map(e => e.getBoundingClientRect());
      const checks = [...document.querySelectorAll('.card-preview-document .check-item')].map(e => e.getBoundingClientRect());
      const rail = [...document.querySelectorAll('.card-preview-action-rail button')].map(e => e.getBoundingClientRect());
      return {
        viewport: [innerWidth, innerHeight], dark: document.documentElement.classList.contains('dark'), tile: box(tile),
        gap: getComputedStyle(first.querySelector('.deck-grid')).columnGap,
        title: font(tile + ' .deck-card-title'), titleBox: box(tile + ' .deck-card-title'),
        strip: box(tile + ' .card-family-trigger'), stripFont: font(tile + ' .card-family-trigger'),
        band: box(tile + ' .deck-card-band'), stateWord: Boolean(document.querySelector(tile + ' .card-face-status')),
        heroBand: box('[data-deck-card="card:scale-0"] .deck-card-band'),
        emptyHeroBand: box('[data-deck-card="card:scale-4"] .deck-card-band'),
        indicator: box(tile + ' .card-hand-indicator > svg'), effort: box(tile + ' .deck-card-metrics'), effortFont: font(tile + ' .deck-card-metrics strong'), priorityIcon: box(tile + ' .priority-icon svg'), owner: box(tile + ' .deck-card-owner-medallion'), ownerFont: font(tile + ' .deck-card-owner .card-owner-avatar'),
        lane: font('.catalog-group-filter'), laneToTile: Math.min(...cards.map(r => r.y)) - label.bottom,
        nextLane: next.querySelector('.catalog-group-filter').getBoundingClientRect().y - Math.max(...cards.map(r => r.bottom)), rule: box('.catalog-group-rule'),
        laneTextToTile: Math.min(...cards.map(r => r.y)) - labelText.bottom,
        nextLaneText: next.querySelector('.catalog-group-label').getBoundingClientRect().y - Math.max(...cards.map(r => r.bottom)),
        preview: box('.card-preview-sheet'), previewTitle: font('.card-preview-title'), body: font('.card-preview-document .markdown'),
        column: box('.catalog-preview-slot'), shell: box('.card-preview'), header: box('.card-preview-header'), parent: box('.card-preview-parent'),
        dock: box('.card-preview-dock'), panels: box('.card-preview-panels'), workspace: box('.workspace-main'), divider: box('.catalog-resize-line'), toolbar: box('.deck-open-toolbar'),
        rail: box('.card-preview-action-rail'), railButton: box('.card-preview-action-rail button'),
        readingInset: getComputedStyle(document.querySelector('.card-preview-reading')).padding,
        panelsOverflow: getComputedStyle(document.querySelector('.card-preview-panels')).overflowY,
        rowsOverflow: getComputedStyle(document.querySelector('.card-preview-scroll')).overflowY,
        scrollable: (reader => reader.scrollHeight - reader.clientHeight)(document.querySelector(getComputedStyle(document.querySelector('.card-preview-scroll')).overflowY === 'auto' ? '.card-preview-scroll' : '.card-preview-panels')),
        journey: box('.card-preview-dock-journey'),
        dockControlsOutside: [...document.querySelectorAll('.card-preview-dock :is(button, .card-indicator, .tag-badge-link)')].flatMap(element => {
          const r = element.getBoundingClientRect(), dock = box('.card-preview-dock');
          if (!r.width || !r.height) return [];
          return r.x >= dock.x && r.right <= dock.x + dock.width && r.y >= dock.y && r.bottom <= dock.bottom
            ? [] : [{ control: element.className, bounds: r.toJSON() }];
        }),
        checklist: font('.card-preview-document .check-item'), checklistPitch: checks[1].y - checks[0].y,
        context: box('.card-preview-context .deck-picker-pill'), contextFont: font('.card-preview-context .deck-picker-pill'),
        stateRow: box('.card-preview-state-actions'), stateIcon: box('.card-preview-state-actions svg'),
        edit: box('.card-content-edit-action'), editFont: font('.card-content-edit-action'), idVisible: Boolean(document.querySelector('.card-id-chip')), tagFont: font('.card-preview-tags .tag-badge-name'),
        previewBand: box('.card-preview-material-band'), previewLabel: font('.card-preview-property-label'),
        previewLabelVisible: Boolean(box('.card-preview-property-label')?.width),
        previewPropertyIcon: box('.card-preview-property-shortcut > svg'), previewPropertyName: document.querySelector('.card-preview-property-shortcut')?.getAttribute('aria-label'),
        previewValue: font('.card-preview-property-shortcut > strong'),
        previewOwner: box('.card-preview-owner-shortcut'), railIcon: box('.card-preview-action-rail svg'), railPitch: rail[1].y - rail[0].y,
        titlesFit: [...document.querySelectorAll('.catalog-card-task .deck-card-title')].every(title => {
          const r = title.getBoundingClientRect(), context = title.closest('.deck-card').querySelector('.deck-card-face-meta').getBoundingClientRect();
          return title.scrollWidth <= title.clientWidth && r.height <= 51 && r.height % 17 === 0 && r.bottom <= context.top;
        }),
        statusFits: [...document.querySelectorAll('.deck-card .card-face-status')].every(element => {
          const r = element.getBoundingClientRect(), face = element.closest('.deck-card-face').getBoundingClientRect();
          const hand = element.parentElement.querySelector('.deck-card-hand-row')?.getBoundingClientRect();
          return element.scrollWidth <= element.clientWidth && r.x >= face.x && r.right <= face.right && r.bottom <= (hand?.top ?? face.bottom);
        }),
        footerTextFits: [...document.querySelectorAll('.card-preview-property-shortcut > :is(span, svg, strong)')].every(part => {
          const r = part.getBoundingClientRect(), band = box('.card-preview-material-band'), owner = box('.card-preview-owner-shortcut');
          if (!r.width || !r.height) return true;
          const overlapsOwner = r.x < owner.x + owner.width && r.right > owner.x && r.y < owner.bottom && r.bottom > owner.y;
          return !overlapsOwner && r.x >= band.x && r.right <= band.x + band.width && r.y >= band.y && r.bottom <= band.bottom;
        }),
        overflow: document.documentElement.scrollWidth > innerWidth || document.querySelector('.workspace-main').scrollWidth > document.querySelector('.workspace-main').clientWidth
      };
    })()`);
  }
  function expectColumn(measurements: Awaited<ReturnType<typeof measure>>, desktop: boolean) {
    expect(measurements.previewTitle).toEqual(measurements.preview.width <= 400 ? ['22px', '600', '26px'] : ['24px', '600', '28px']);
    expect(measurements.body).toEqual(['16px', '400', '22px']);
    expect(measurements.checklist).toEqual(measurements.body);
    expect(measurements.checklistPitch).toBe(34);
    expect(measurements.readingInset).toBe('16px');
    expect(measurements.previewBand.height).toBe(52);
    expect(measurements.previewOwner).toMatchObject({ width: 44, height: 44 });
    expect(measurements.previewOwner.y + 22).toBe(measurements.previewBand.y);
    expect(measurements.footerTextFits).toBe(true);
    expect(measurements.railIcon).toMatchObject({ width: 20, height: 20 });
    expect(measurements.dock.bottom).toBe(measurements.previewBand.y);
    expect(measurements.previewBand.bottom).toBe(measurements.preview.bottom);
    expect(measurements.panels.bottom).toBe(measurements.dock.y);
    expect(measurements.dockControlsOutside).toEqual([]);
    expect(measurements.overflow).toBe(false);
    if (desktop) {
      expect(measurements.railPitch).toBe(36);
      expect(measurements.rail.x - measurements.preview.x - measurements.preview.width).toBe(12);
      expect(measurements.railButton.y).toBe(measurements.preview.y);
      expect(measurements.preview.bottom).toBe(measurements.workspace.bottom - 12);
      expect(measurements.preview.height).toBe(measurements.workspace.bottom - 12 - measurements.preview.y);
      expect(measurements.divider.y).toBe(measurements.toolbar.bottom);
      expect(measurements.divider.bottom).toBe(measurements.preview.bottom);
      expect(measurements.panelsOverflow).toBe('auto');
    } else {
      // 2026-12-07: the phone shell scrolls every row above the band while reading; only the band stays pinned.
      expect([measurements.panelsOverflow, measurements.rowsOverflow]).toEqual(['visible', 'auto']);
      expect(measurements.preview.y).toBeLessThanOrEqual(300);
      expect(measurements.preview.bottom).toBeLessThanOrEqual(measurements.viewport[1]);
      expect(measurements.railButton.y).toBeLessThan(measurements.preview.y);
    }
  }
  for (const width of [2560, 2000, 1440, 760, 375]) for (const theme of ['dark', 'light']) {
    it(`matches the card scale with Russian text at ${width}px in ${theme}`, async () => {
      let height = 900;
      if (width === 2000) height = 906;
      if (width === 2560) height = 1440;
      await page.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
      await open('&theme=' + theme);
      await selectCard();
      const measurements = await measure();
      const capture = process.env.DECKMATE_SCALE_CAPTURE;
      if (capture) {
        const destination = path.resolve('.deckmate/inbox/ux/card-scale', `column-${capture}-${width}x${height}-${theme}`);
        await mkdir(path.dirname(destination), { recursive: true });
        await writeFile(destination + '.json', JSON.stringify(measurements, null, 2));
        const shot = await page.send('Page.captureScreenshot', { format: 'png' });
        await writeFile(destination + '.png', Buffer.from(shot.data, 'base64'));
        if (width <= 760) for (const [suffix, selector] of [['footer', '.card-preview-material-band'], ['tiles', '.catalog-results']]) {
          await page.callFunction(`selector => document.querySelector(selector).scrollIntoView({ block: 'center', behavior: 'instant' })`, selector);
          await waitForLayout(page.evaluate, selector);
          const image = await page.send('Page.captureScreenshot', { format: 'png' });
          await writeFile(destination + '-' + suffix + '.png', Buffer.from(image.data, 'base64'));
        }
      }
      expect(measurements.dark).toBe(theme === 'dark');
      expectColumn(measurements, width > 760);
      if (width === 1440) expect(measurements.column.width).toBe(502);
      if (width === 2560) expect(measurements.column.width).toBe(746);
      expect(measurements.context.height).toBe(22);
      expect(measurements.contextFont).toEqual(['12px', '500', '14px']);
      // 2026-11-10: the state row's height belongs to the state actions rework (card-state-actions.ts) and its own tests.
      expect(measurements.stateIcon).toMatchObject({ width: 16, height: 16 });
      expect(measurements.edit.height).toBe(30);
      expect(measurements.editFont).toEqual(['14px', '600', '16px']);
      expect(measurements.idVisible).toBe(true);
      expect(measurements.tagFont[0]).toBe('12px');
      expect(measurements.previewLabel).toEqual(['13px', '600', '18px']);
      expect(measurements.previewLabelVisible).toBe(measurements.preview.width > 400);
      expect(measurements.previewPropertyIcon).toMatchObject({ width: 22, height: 22 });
      expect(measurements.previewPropertyName).toMatch(/^Оценка:/u);
      expect(measurements.previewValue).toEqual(['16px', '500', '20px']);
      // 2026-11-10: tile dimensions remain shared across views.
      expect(measurements.tile).toMatchObject({ width: 115, height: 147 });
      expect(measurements.gap).toBe('16px');
      expect(measurements.title).toEqual(['14px', '500', '17px']);
      expect(measurements.titleBox.height).toBe(51);
      expect(measurements.strip.height).toBe(18);
      expect(measurements.stripFont).toEqual(['9.5px', '600', '14px']);
      expect(measurements.titleBox.y - measurements.strip.bottom).toBe(7);
      expect(measurements.titleBox.x - measurements.tile.x).toBe(8);
      expect(measurements.band.height).toBe(24);
      // The tile face carries no workflow word; the band and the accessible name say the state.
      expect(measurements.stateWord).toBe(false);
      expect(measurements.heroBand.height).toBe(29);
      expect(measurements.emptyHeroBand.height).toBe(29);
      expect(measurements.indicator).toMatchObject({ width: 16, height: 16 });
      expect(measurements.effort.height).toBe(16);
      expect(measurements.effortFont).toEqual(['13px', '700', '16px']);
      expect(measurements.priorityIcon).toMatchObject({ width: 14, height: 14 });
      expect(measurements.owner).toMatchObject({ width: 23, height: 23 });
      expect(measurements.owner.x + measurements.owner.width / 2).toBe(measurements.tile.x + measurements.tile.width / 2);
      expect(Math.abs(measurements.owner.y + measurements.owner.height / 2 - measurements.band.y)).toBeLessThanOrEqual(1);
      expect(measurements.ownerFont).toEqual(['8px', '600', '8px']);
      expect(measurements.statusFits).toBe(true);
      expect(measurements.lane).toEqual(['13px', '500', '14px']); // 2026-11-10: 13px lane labels and a 500 control label follow the Foil Rule.
      if (width >= 1440) {
        expect(measurements.laneTextToTile).toBe(20);
        expect(measurements.nextLaneText).toBe(32);
        expect(measurements.rule.width).toBe(225);
      }
      expect(measurements.titlesFit).toBe(true);
      expect(page.errors).toEqual([]);
    }, 20000);
  }

  it.each(['cards', 'table'])('reveals the lane checkbox without moving the heading in %s', async layout => {
    await page.send('Emulation.setDeviceMetricsOverride', { width: 1400, height: 900, deviceScaleFactor: 1, mobile: false });
    const away = { type: 'mouseMoved', x: 0, y: 0 };
    await page.send('Input.dispatchMouseEvent', away);
    await open('&card=card:scale-2&layout=' + layout, '.card-preview-sheet');
    const heading = '.catalog-card-group-heading:has(.priority-icon)';
    const read = () => page.callFunction(`selector => {
      const h = document.querySelector(selector), row = h.closest('tbody')?.querySelector('.deck-table-row');
      const box = s => h.querySelector(s).getBoundingClientRect().toJSON();
      const center = el => { const r = el.getBoundingClientRect(); return r.x + r.width / 2; };
      const input = h.querySelector('.catalog-group-check');
      return { heading: h.getBoundingClientRect().toJSON(), filter: box('.catalog-group-filter'), count: box('.catalog-group-count'),
        rule: box('.catalog-group-rule'), target: box('.catalog-group-select'), add: box('.catalog-group-add'),
        axes: [center(input), center(h.querySelector('.priority-icon svg'))],
        rowAxes: row && [center(row.querySelector('.deck-table-check')), center(row.querySelector('.deck-table-priority'))],
        opacity: Number(getComputedStyle(input.parentElement).opacity) * Number(getComputedStyle(input).opacity) };
    }`, heading);
    const rest = await read();
    expect(rest.opacity).toBe(0);
    expect(rest.filter.right).toBeLessThanOrEqual(rest.count.left);
    if (layout === 'cards') {
      expect(rest.count.right).toBeLessThanOrEqual(rest.target.left);
      expect(rest.target.left).toBeLessThanOrEqual(rest.rule.left);
      expect(rest.target.right).toBeGreaterThan(rest.rule.left);
      expect(rest.target.right).toBeLessThanOrEqual(rest.add.left);
      expect(await page.evaluate(`document.querySelector('.deck-card').getBoundingClientRect().top
        - document.querySelector('.card-preview-sheet').getBoundingClientRect().top`)).toBe(0);
    } else {
      expect(rest.axes).toEqual(rest.rowAxes);
      expect(rest.target.right).toBeLessThanOrEqual(rest.filter.left);
    }
    await page.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: rest.heading.right - 2, y: rest.heading.y + rest.heading.height / 2 });
    await waitForLayout(page.evaluate, heading);
    expect(await read()).toEqual({ ...rest, opacity: 1 });
    await page.send('Input.dispatchMouseEvent', away);
    await page.evaluate(`document.querySelector('${heading} .catalog-group-filter').focus({ preventScroll: true })`);
    await waitForLayout(page.evaluate, heading);
    expect(await read()).toEqual({ ...rest, opacity: 1 });
    for (const type of ['keyDown', 'keyUp']) await page.send('Input.dispatchKeyEvent', { type, key: 'Tab', code: 'Tab', modifiers: 8, windowsVirtualKeyCode: 9 });
    expect(await page.evaluate(`document.activeElement === document.querySelector('${heading} .catalog-group-check')`)).toBe(true);
  });

  for (const [width, height] of [[1440, 900], [2560, 1440]]) for (const theme of ['dark', 'light']) {
    it(`fills short and long sheets and pins the Journey dock at ${width}×${height} in ${theme}`, async () => {
      await page.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
      for (const long of [false, true]) {
        await open(`&theme=${theme}&journey=1${long ? '&long=1' : ''}`);
        for (const id of ['card:scale-1', 'card:scale-0']) {
          await selectCard(id);
          const initial = await measure();
          expectColumn(initial, true);
          expect(initial.column.width).toBe(width === 1440 ? 502 : 746);
          expect(initial.journey.y).toBeGreaterThan(initial.dock.y);
          expect(initial.journey.bottom).toBeLessThan(initial.previewBand.y);
          if (!long) {
            // 2026-11-11: the restored chrome can leave a partial reading line to scroll; the dock remains pinned.
            expect(initial.scrollable).toBeLessThanOrEqual(parseFloat(initial.body[2]));
            continue;
          }
          expect(initial.scrollable).toBeGreaterThan(1000);
          for (const position of [.5, 1]) {
            await page.callFunction(`position => {
              const panels = document.querySelector('.card-preview-panels');
              panels.scrollTop = (panels.scrollHeight - panels.clientHeight) * position;
            }`, position);
            await waitForLayout(page.evaluate, '.card-preview-panels');
            expect(await page.evaluate(`document.querySelector('.card-preview-panels').scrollTop`)).toBeGreaterThan(0);
            const scrolled = await measure();
            expectColumn(scrolled, true);
            for (const part of ['preview', 'dock', 'journey', 'previewBand', 'rail', 'column']) expect(scrolled[part], part).toEqual(initial[part]);
          }
        }
      }
      expect(page.errors).toEqual([]);
    }, 20000);

    it(`keeps Properties, Sub Cards and the lifted divider beside the full sheet at ${width}px in ${theme}`, async () => {
      await page.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
      await open('&theme=' + theme);
      await selectCard();
      const initial = await measure();
      for (const [button, panel] of [['[aria-controls$="-properties"]', '.card-properties-slot:not([hidden])'], ['[data-card-family]', '.catalog-family-layer > .card-family-panel']]) {
        await page.callFunction(`button => document.querySelector('.card-preview-action-rail button' + button).click()`, button);
        await page.until(`Boolean(document.querySelector(${JSON.stringify(panel)}))`);
        await waitForLayout(page.evaluate, panel + ', .card-preview-sheet, .catalog-resize-line');
        const column = await page.callFunction(`selector => {
          const rect = document.querySelector(selector).getBoundingClientRect();
          const rail = document.querySelector('.card-preview-action-rail').getBoundingClientRect();
          const divider = document.querySelector('.catalog-resize-line').getBoundingClientRect();
          const mark = getComputedStyle(document.querySelector('.card-preview-action-rail button[aria-pressed="true"]'));
          return { gap: rect.x - rail.right, top: rect.y, bottom: rect.bottom, dividerTop: divider.y, dividerBottom: divider.bottom, width: rect.width, radius: mark.borderRadius };
        }`, panel);
        expect(column.gap).toBe(12);
        expect(column.top).toBe(initial.shell.y - 8);
        expect(column.dividerTop).toBe(column.top);
        expect(column.dividerBottom).toBe(column.bottom);
        expect(column.width).toBe(379);
        expect(column.radius).toBe('4px');
        const opened = await measure();
        expect(opened.preview).toEqual(initial.preview);
        expect(opened.rail).toEqual(initial.rail);
        expect(opened.dock).toEqual(initial.dock);
        await page.callFunction(`button => document.querySelector('.card-preview-action-rail button' + button).click()`, button);
        await page.until(`!document.querySelector(${JSON.stringify(panel)})`);
      }
      expect(page.errors).toEqual([]);
    }, 20000);
  }

  it('keeps the sticky divider level with the visible panel while the outer card list scrolls', async () => {
    await page.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
    await open('&many=1');
    await selectCard();
    expect(await page.evaluate(`getComputedStyle(document.querySelector('.catalog-resize-line')).position`)).toBe('sticky');
    for (const [button, panel] of [[null, null], ['[aria-controls$="-properties"]', '.card-properties-slot:not([hidden])'], ['[data-card-family]', '.catalog-family-layer > .card-family-panel']]) {
      if (button) {
        await page.callFunction(`button => document.querySelector('.card-preview-action-rail button' + button).click()`, button);
        await page.until(`Boolean(document.querySelector(${JSON.stringify(panel)}))`);
      }
      for (const offset of [0, 400]) {
        await page.callFunction(`offset => { document.querySelector('.workspace-main').scrollTop = offset; }`, offset);
        await waitForLayout(page.evaluate, '.card-preview, .catalog-resize-line, .card-properties-slot, .card-family-panel');
        const current = await measure();
        const top = panel ? await page.callFunction(`selector => document.querySelector(selector).getBoundingClientRect().top`, panel) : current.toolbar.bottom;
        expect(current.divider.y).toBe(top);
        expect(current.divider.bottom).toBe(current.preview.bottom);
        if (offset) expect(await page.evaluate(`document.querySelector('.workspace-main').scrollTop`)).toBeGreaterThan(0);
      }
      if (button) {
        await page.callFunction(`button => document.querySelector('.card-preview-action-rail button' + button).click()`, button);
        await page.until(`!document.querySelector(${JSON.stringify(panel)})`);
      }
    }
    expect(page.errors).toEqual([]);
  }, 20000);

  it('migrates the old saved width and bounds the responsive defaults', async () => {
    for (const [width, expected] of [[900, 420], [1440, 502], [1920, 607], [2600, 754], [3200, 780]]) {
      await page.send('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: false });
      await open();
      await selectCard();
      expect((await measure()).column.width).toBe(expected);
      expect(await page.evaluate(`localStorage.getItem('deckmate-left-panel-width-v6')`)).toBe(String(expected));
      expect(await page.evaluate(`localStorage.getItem('deckmate-left-panel-width-v5')`)).toBe('503');
    }
  }, 20000);

  it('persists a dragged width in v6 and keeps the 420–800 resize limits', async () => {
    await page.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
    await open();
    await selectCard();
    const point = await page.evaluate(`(() => { const r = document.querySelector('.catalog-resize-handle').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + 40 }; })()`);
    await page.send('Input.dispatchMouseEvent', { type: 'mousePressed', ...point, button: 'left', buttons: 1, clickCount: 1 });
    await page.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: point.x + 148, y: point.y, button: 'left', buttons: 1 });
    await page.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: point.x + 148, y: point.y, button: 'left', buttons: 0, clickCount: 1 });
    await page.until(`localStorage.getItem('deckmate-left-panel-width-v6') === '650'`);
    await open('&keepWidth=1');
    await selectCard();
    expect((await measure()).column.width).toBe(650);
    await page.evaluate(`document.querySelector('.catalog-resize-handle').focus()`);
    for (const [key, value] of [['Home', 420], ['End', 800]] as const) {
      for (const type of ['keyDown', 'keyUp']) await page.send('Input.dispatchKeyEvent', { type, key, code: key, windowsVirtualKeyCode: key === 'Home' ? 36 : 35 });
      await waitForLayout(page.evaluate, '.card-preview-sheet');
      expect((await measure()).column.width).toBe(value);
      expect((await measure()).previewTitle).toEqual(key === 'Home' ? ['22px', '600', '26px'] : ['24px', '600', '28px']);
      expect(await page.evaluate(`localStorage.getItem('deckmate-left-panel-width-v6')`)).toBe(String(value));
    }
    expect(page.errors).toEqual([]);
  }, 20000);

  it.each([760, 375])('scrolls short and long sheets whole in the phone focus shell at %spx', async width => {
    await page.send('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: false });
    await open();
    await selectCard();
    const short = await measure();
    expectColumn(short, false);
    await open('&long=1');
    await selectCard();
    const long = await measure();
    expect(long.preview).toEqual(short.preview);
    expect(long.scrollable).toBeGreaterThan(1000);
    expect(long.dock.y).toBeGreaterThanOrEqual(long.previewBand.bottom);
    expect(long.previewBand.bottom).toBe(long.preview.bottom);
    await page.evaluate(`document.querySelector('.card-preview-scroll').scrollTop = 10000`);
    expect(await page.evaluate(`document.querySelector('.card-preview-scroll').scrollTop`)).toBeGreaterThan(1000);
    const end = await measure();
    expectColumn(end, false);
    expect(end.previewBand).toEqual(long.previewBand);
    expect(page.errors).toEqual([]);
  }, 20000);

  for (const width of [2000, 1440, 760, 375]) for (const theme of ['dark', 'light']) {
    it(`shares the tile in All cards, Unassigned, Hand and planning at ${width}px in ${theme}`, async () => {
      await page.send('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: false });
      for (const scope of ['scope=all', 'scope=unassigned', 'view=hand&handMember=anna', 'view=timeline']) {
        await open('&theme=' + theme + '&' + scope, '.deck-card');
        expect(await page.evaluate(`(() => {
          const cards = [...document.querySelectorAll('.deck-card')];
          return cards.length > 0 && cards.every(card => {
            const r = card.getBoundingClientRect(), title = getComputedStyle(card.querySelector('.deck-card-title'));
            return r.width === 115 && r.height === 147 && title.fontSize === '14px' && title.fontWeight === '500';
          });
        })()`), scope).toBe(true);
        expect(await page.evaluate(`document.querySelector('.workspace-main').scrollWidth <= document.querySelector('.workspace-main').clientWidth`), scope).toBe(true);
      }
      expect(page.errors).toEqual([]);
    }, 20000);
  }

  it('uses the same open-card proportions on the gold Hero sheet', async () => {
    for (const width of [2560, 1440]) for (const theme of ['dark', 'light']) {
      await page.send('Emulation.setDeviceMetricsOverride', { width, height: width === 2560 ? 1440 : 900, deviceScaleFactor: 1, mobile: false });
      await open('&theme=' + theme);
      await page.evaluate(`document.querySelector('[data-deck-card="card:scale-0"] .deck-card-open').click()`);
      await page.until(`Boolean(document.querySelector('.card-preview-hero .card-preview-document .check-item'))`);
      await waitForLayout(page.evaluate, '.card-preview-sheet, .card-preview-material-band');
      expect(await page.evaluate(`(() => {
        const root = document.querySelector('.card-preview-hero');
        const band = root.querySelector('.card-preview-material-band').getBoundingClientRect();
        const owner = root.querySelector('.card-preview-owner-shortcut').getBoundingClientRect();
        const title = getComputedStyle(root.querySelector('.card-preview-title'));
        const body = getComputedStyle(root.querySelector('.markdown'));
        return [band.height, owner.width, owner.height, title.fontSize, title.fontWeight, body.fontSize, body.lineHeight];
      })()`)).toEqual([52, 44, 44, '24px', '600', '16px', '22px']);
      if (process.env.DECKMATE_SCALE_CAPTURE) {
        const destination = path.resolve('.deckmate/inbox/ux/card-scale', 'column-' + process.env.DECKMATE_SCALE_CAPTURE + '-hero-' + width + '-' + theme + '.png');
        await mkdir(path.dirname(destination), { recursive: true });
        const image = await page.send('Page.captureScreenshot', { format: 'png' });
        await writeFile(destination, Buffer.from(image.data, 'base64'));
      }
    }
    expect(page.errors).toEqual([]);
  }, 20000);

  it('gives the phone editor the rows typing does not need when the keyboard leaves 420px', async () => {
    await page.send('Emulation.setDeviceMetricsOverride', { width: 375, height: 812, deviceScaleFactor: 1, mobile: false });
    try {
      await open('&card=card:scale-0&lang=ru', '.card-focus-mode .card-preview-dock:not([hidden]) .card-content-edit-action');
      await page.evaluate(`document.querySelector('.card-focus-mode .card-content-edit-action').click()`);
      await page.until(`document.activeElement === document.querySelector('.card-focus-mode .card-edit-text') || Boolean(document.querySelector('.card-focus-mode .card-edit-text'))`);
      await page.send('Emulation.setDeviceMetricsOverride', { width: 375, height: 420, deviceScaleFactor: 1, mobile: false });
      await page.until(`document.querySelector('.card-focus-mode').hasAttribute('data-short')`);
      await waitForLayout(page.evaluate, '.card-focus-mode .card-edit-text');
      expect(await page.evaluate(`(() => {
        const box = selector => document.querySelector('.card-focus-mode ' + selector)?.getBoundingClientRect();
        const text = box('.card-edit-text'), save = box('.card-edit-save'), frame = box('.card-edit-box');
        // 2026-12-07: the field ends inside the box drawn around it.
        return { text: text.height >= 100, inside: text.bottom < frame.bottom, save: save.bottom <= innerHeight, band: box('.card-preview-material-band').height, bar: box('.card-preview-subcards-bar').height };
      })()`)).toEqual({ text: true, inside: true, save: true, band: 0, bar: 0 });
    } finally {
      await page.send('Emulation.setDeviceMetricsOverride', { width: 2000, height: 906, deviceScaleFactor: 1, mobile: false });
    }
  }, 20000);

  it('moves the overdue note of a Task aside with those rows', async () => {
    await page.send('Emulation.setDeviceMetricsOverride', { width: 375, height: 812, deviceScaleFactor: 1, mobile: false });
    try {
      await open('&card=card:scale-2&lang=ru', '.card-focus-mode .card-preview-dock:not([hidden]) .card-content-edit-action');
      await page.evaluate(`document.querySelector('.card-focus-mode .card-content-edit-action').click()`);
      await page.until(`Boolean(document.querySelector('.card-focus-mode .card-edit-text'))`);
      const note = `document.querySelector('.card-focus-mode .card-preview-due-note').getBoundingClientRect().height`;
      expect(await page.evaluate(note)).toBeGreaterThan(0);
      await page.send('Emulation.setDeviceMetricsOverride', { width: 375, height: 420, deviceScaleFactor: 1, mobile: false });
      await page.until(`document.querySelector('.card-focus-mode').hasAttribute('data-short')`);
      await waitForLayout(page.evaluate, '.card-focus-mode .card-edit-text');
      expect(await page.evaluate(`({ note: ${note}, text: document.querySelector('.card-focus-mode .card-edit-text').getBoundingClientRect().height >= 100 })`)).toEqual({ note: 0, text: true });
    } finally {
      await page.send('Emulation.setDeviceMetricsOverride', { width: 2000, height: 906, deviceScaleFactor: 1, mobile: false });
    }
  }, 20000);

  it('keeps the reading place and the fade when the window crosses the low-window height with a card open', async () => {
    await page.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 1000, deviceScaleFactor: 1, mobile: false });
    try {
      await open('&card=card:scale-2&long=1&lang=ru', '.card-preview .card-preview-document');
      const scrolled = (selector: string) => `document.querySelector('${selector}').scrollTop`;
      await page.until(`(panels => panels.scrollHeight - panels.clientHeight > 700)(document.querySelector('.card-preview-panels'))`);
      await page.evaluate(`document.querySelector('.card-preview-panels').scrollTop = 600`);
      await page.until(`${scrolled('.card-preview-panels')} === 600`);
      await waitForLayout(page.evaluate, '.card-preview-panels');
      await page.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
      await page.until(`getComputedStyle(document.querySelector('.card-preview-scroll')).overflowY === 'auto'`);
      await page.until(`${scrolled('.card-preview-scroll')} === 600`);
      expect(await page.evaluate(`document.querySelector('.card-preview-panels').hasAttribute('data-more-below')`)).toBe(true);
      await page.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 1000, deviceScaleFactor: 1, mobile: false });
      await page.until(`getComputedStyle(document.querySelector('.card-preview-scroll')).display === 'contents'`);
      await page.until(`${scrolled('.card-preview-panels')} === 600`);
      expect(await page.evaluate(`document.querySelector('.card-preview-panels').hasAttribute('data-more-below')`)).toBe(true);
    } finally {
      await page.send('Emulation.setDeviceMetricsOverride', { width: 2000, height: 906, deviceScaleFactor: 1, mobile: false });
    }
  }, 20000);

  it('keeps the Sub Cards toggle whole and clear of the card actions on a narrow tablet sheet', async () => {
    await page.send('Emulation.setDeviceMetricsOverride', { width: 768, height: 1024, deviceScaleFactor: 1, mobile: false });
    try {
      await open('&lang=ru');
      await page.evaluate(`document.querySelector('[data-deck-card="card:scale-0"] .deck-card-open').click()`);
      await page.until(`Boolean(document.querySelector('.card-preview-hero .card-preview-subcards-toggle'))`);
      await waitForLayout(page.evaluate, '.card-preview-subcards-bar');
      expect(await page.evaluate(`(() => {
        const toggle = document.querySelector('.card-preview-subcards-toggle'), box = toggle.getBoundingClientRect();
        const inside = [...toggle.children].every(child => { const r = child.getBoundingClientRect(); return r.left >= box.left && r.right <= box.right; });
        const controls = [...document.querySelectorAll('.card-preview-subcards-bar button')].map(button => button.getBoundingClientRect()).filter(r => r.width);
        const overlap = controls.some((a, i) => controls.some((b, j) => i < j && a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1));
        return { inside, overlap };
      })()`)).toEqual({ inside: true, overlap: false });
    } finally {
      await page.send('Emulation.setDeviceMetricsOverride', { width: 2000, height: 906, deviceScaleFactor: 1, mobile: false });
    }
  }, 20000);

  it.each([[375, 667], [360, 740]])('scrolls the whole %ix%i phone card while reading and pins only the band', async (width, height) => {
    await page.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
    await page.send('Emulation.setTouchEmulationEnabled', { enabled: true });
    try {
      await open('&card=card:scale-1&long=1&lang=ru', '.card-focus-mode .card-preview-dock:not([hidden]) .card-content-edit-action');
      await waitForLayout(page.evaluate, '.card-focus-mode .card-preview-sheet');
      const measure = () => page.evaluate(`(() => {
        const box = selector => document.querySelector('.card-focus-mode ' + selector).getBoundingClientRect();
        const sheet = box('.card-preview-sheet'), panels = box('.card-preview-panels'), band = box('.card-preview-material-band');
        const shown = selector => { const r = box(selector); return r.height > 0 && r.top >= sheet.top && r.bottom <= band.top; };
        return { text: Math.round(Math.min(panels.bottom, band.top) - Math.max(panels.top, sheet.top)), bandGap: Math.round(innerHeight - band.bottom),
          bandWidth: Math.round(sheet.width - band.width), rowsEnd: Math.round(band.top - box('.card-preview-scroll').bottom),
          dockBelow: box('.card-preview-dock').top >= band.top, shown: ['.card-content-edit-action', '.card-id-chip'].map(shown) };
      })()`);
      const top = await measure();
      expect(top.text).toBeGreaterThanOrEqual(300);
      expect([top.bandGap, top.bandWidth, top.rowsEnd, top.dockBelow]).toEqual([0, 0, 0, true]);
      const start = await page.evaluate(`(() => { const r = document.querySelector('.card-focus-mode .card-preview-panels').getBoundingClientRect(); return { x: r.x + r.width / 2, y: Math.round(innerHeight * .7) }; })()`);
      for (let swipe = 0; swipe < 12; swipe++) {
        await page.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [start] });
        for (let step = 1; step <= 6; step++) await page.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: start.x, y: start.y - step * 60 }] });
        await page.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      }
      await page.until(`(s => s.scrollTop >= s.scrollHeight - s.clientHeight - 1)(document.querySelector('.card-focus-mode .card-preview-scroll'))`);
      const end = await measure();
      expect([end.bandGap, end.bandWidth, ...end.shown]).toEqual([0, 0, true, true]);
    } finally {
      await page.send('Emulation.setTouchEmulationEnabled', { enabled: false });
      await page.send('Emulation.setDeviceMetricsOverride', { width: 2000, height: 906, deviceScaleFactor: 1, mobile: false });
    }
  }, 30000);

  it('measures virtual rows from the shared CSS scale after resizing and scrolling', async () => {
    await open('&many=1');
    for (const width of [2000, 1440, 760, 375]) {
      await page.send('Emulation.setDeviceMetricsOverride', { width, height: 906, deviceScaleFactor: 1, mobile: false });
      await page.evaluate(`document.querySelector('.workspace-main').scrollTop = 0`);
      await waitForLayout(page.evaluate, '[data-virtual-card-grid]');
      const grid = `[...document.querySelectorAll('[data-virtual-card-grid]')].sort((a, b) => b.clientHeight - a.clientHeight)[0]`;
      await page.evaluate(`(${grid}).scrollIntoView({ block: 'start', behavior: 'instant' })`);
      await page.until(`Boolean((${grid}).querySelector('[data-virtual-card-cell]'))`);
      await waitForLayout(page.evaluate, '[data-virtual-card-grid], [data-virtual-card-cell]');
      for (const end of [false, true]) {
        if (end) {
          await page.evaluate(`(() => { const grid = ${grid}; const scroller = document.querySelector('.workspace-main'); scroller.scrollTop += grid.getBoundingClientRect().bottom - innerHeight; })()`);
          await waitForLayout(page.evaluate, '[data-virtual-card-grid], [data-virtual-card-cell]');
        }
        const result = await page.evaluate(`(() => {
          const grid = ${grid}, [start, , columns] = grid.dataset.cardWindow.split(':').map(Number);
          const count = Number(grid.closest('.catalog-card-group').querySelector('.catalog-group-count').textContent);
          const origin = grid.getBoundingClientRect();
          // The window's cells are drawn in card order from its first card; the browser wraps them into the columns.
          const cells = [...grid.querySelectorAll('[data-virtual-card-cell]')];
          return { count: cells.length, total: count, height: origin.height, expectedHeight: Math.ceil(count / columns) * 163 - 16,
            rowsFit: cells.every((cell, position) => { const card = cell.querySelector('.deck-card').getBoundingClientRect();
              const index = start + position;
              return card.width === 115 && card.height === 147
                && Math.abs(card.y - origin.y - Math.floor(index / columns) * 163) < 1
                && Math.abs(card.x - origin.x - index % columns * 131) < 1; }) };
        })()`);
        expect(result.count).toBeGreaterThan(0);
        expect(result.count).toBeLessThan(result.total);
        expect(result.height).toBe(result.expectedHeight);
        expect(result.rowsFit).toBe(true);
      }
    }
    expect(page.errors).toEqual([]);
  }, 20000);

  it('opens tile settings with the keyboard, returns focus with Escape, and provides a separate 44px touch target', async () => {
    await page.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
    await open();
    const tile = '[data-deck-card="card:scale-1"]';
    expect(await page.callFunction(`selector => {
      const tile = document.querySelector(selector);
      return [getComputedStyle(tile.querySelector('.deck-card-owner-medallion')).borderTopWidth,
        getComputedStyle(tile.querySelector('.card-owner-avatar')).borderTopWidth,
        getComputedStyle(tile.querySelector('.deck-card-settings')).outlineStyle,
        getComputedStyle(tile.querySelector('.deck-card-settings')).boxShadow];
    }`, tile)).toEqual(['1px', '0px', 'none', 'none']);
    await page.callFunction(`selector => document.querySelector(selector + ' .deck-card-open').focus()`, tile);
    async function key(key: string, code: number) {
      for (const type of ['keyDown', 'keyUp']) await page.send('Input.dispatchKeyEvent', { type, key, code: key, windowsVirtualKeyCode: code,
        text: type === 'keyDown' && key === 'Enter' ? '\r' : undefined });
    }
    await key('Tab', 9);
    expect(await page.evaluate(`document.activeElement.className`)).toBe('deck-card-settings');
    expect(await page.evaluate(`document.activeElement.matches(':focus-visible') && getComputedStyle(document.activeElement).outlineWidth === '2px'`)).toBe(true);
    await page.until(`getComputedStyle(document.activeElement).opacity === '1'`);
    expect(await page.evaluate(`getComputedStyle(document.activeElement).opacity`)).toBe('1');
    await key('Enter', 13);
    await page.until(`Boolean(document.querySelector('.card-quick-settings'))`);
    expect(await page.evaluate(`document.querySelectorAll('.card-quick-tabs [role="tab"]').length`)).toBe(6);
    await key('Escape', 27);
    await page.until(`!document.querySelector('.card-quick-settings')`);
    await page.until(`document.activeElement.className === 'deck-card-settings'`);
    expect(await page.evaluate(`document.activeElement.className`)).toBe('deck-card-settings');
    await page.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 1 });
    await page.send('Emulation.setDeviceMetricsOverride', { width: 375, height: 900, deviceScaleFactor: 1, mobile: false });
    await open();
    const target = await page.callFunction(`selector => {
      const button = document.querySelector(selector + ' .deck-card-settings'), r = button.getBoundingClientRect();
      const band = button.closest('.deck-card-band').getBoundingClientRect();
      return { width:r.width, height:r.height, opacity:getComputedStyle(button).opacity, top:r.top - band.top };
    }`, tile);
    expect(target).toEqual({ width: 44, height: 44, opacity: '1', top: 0 });
    await page.callFunction(`selector => document.querySelector(selector).scrollIntoView({ block: 'center', behavior: 'instant' })`, tile);
    await waitForLayout(page.evaluate, tile);
    const points = await page.callFunction(`selector => {
      const card = document.querySelector(selector), band = card.querySelector('.deck-card-band').getBoundingClientRect();
      const center = band.left + band.width / 2;
      const button = (x, y) => document.elementFromPoint(x, y)?.closest('button')?.className ?? '';
      const metric = property => { const r = card.querySelector('[data-shortcut-property="' + property + '"]').getBoundingClientRect();
        return button(r.x + r.width / 2, r.y + r.height / 2); };
      return { face: { x: center + 18, y: band.top - 8 }, faceHit: button(center + 18, band.top - 8),
        owner: { x: center, y: band.top + 8 }, ownerHit: button(center, band.top + 8), effort: metric('effort'), priority: metric('priority'),
        effortEdge: button(band.left + 4, band.bottom - 2), priorityEdge: button(band.right - 6, band.bottom - 2) };
    }`, tile);
    expect(points.faceHit).toContain('deck-card-open');
    expect(points.ownerHit).toContain('deck-card-settings');
    expect(points.effort).toContain('deck-card-metric');
    expect(points.priority).toContain('deck-card-metric');
    // The band is too low for a 44px target, so each metric's target reaches the tile's edge and the band's bottom.
    expect(points.effortEdge).toContain('deck-card-metric');
    expect(points.priorityEdge).toContain('deck-card-metric');
    await page.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [points.face] });
    await page.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await page.until(`Boolean(document.querySelector('.card-preview-sheet'))`);
    await open();
    await page.callFunction(`selector => document.querySelector(selector).scrollIntoView({ block: 'center', behavior: 'instant' })`, tile);
    await waitForLayout(page.evaluate, tile);
    const ownerPoint = await page.callFunction(`selector => {
      const r = document.querySelector(selector + ' .deck-card-settings').getBoundingClientRect();
      return { x: r.x + r.width / 2, y: r.y + 8 };
    }`, tile);
    await page.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [ownerPoint] });
    await page.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await page.until(`Boolean(document.querySelector('.card-quick-settings'))`);
    expect(await page.evaluate(`document.querySelector('.card-quick-tabs [role="tab"][aria-selected="true"]').getAttribute('aria-label')`)).toBe('Исполнитель');
    await page.send('Emulation.setTouchEmulationEnabled', { enabled: false });
    expect(page.errors).toEqual([]);
  }, 20000);

  it('keeps touch grips clear of English and Russian titles, with and without a parent', async () => {
    await page.send('Emulation.setDeviceMetricsOverride', { width: 375, height: 812, deviceScaleFactor: 1, mobile: false });
    await page.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 1 });
    try {
      await open('&order=manual');
      await page.evaluate(`document.querySelector('.deck-overview-collapse')?.click()`);
      for (const id of ['card:scale-1', 'card:scale-2']) for (const text of ['Paint the harbor color script', 'Подготовить звуки деревянного причала']) {
        const result = await page.callFunction(`(id, text) => {
          const card = document.querySelector('[data-deck-card="' + id + '"]');
          const title = card.querySelector('.deck-card-title');
          title.textContent = text;
          const grip = card.querySelector('.card-transfer-handle').getBoundingClientRect();
          const bounds = title.getBoundingClientRect(), range = document.createRange(), node = title.firstChild;
          const overlap = [];
          for (let i = 0; i < node.length; i++) {
            range.setStart(node, i); range.setEnd(node, i + 1);
            const r = range.getBoundingClientRect();
            if (r.bottom <= bounds.bottom + .5 && r.top < grip.bottom && r.bottom > grip.top && r.left < grip.right && r.right > grip.left)
              overlap.push(node.textContent[i]);
          }
          const tile = card.getBoundingClientRect();
          return { overlap, width: tile.width, height: tile.height, padding: getComputedStyle(title).paddingRight };
        }`, id, text);
        expect(result.overlap, id + ': ' + text).toEqual([]);
        expect(result).toMatchObject({ width: 115, height: 147, padding: '20px' });
      }
      await page.evaluate(`document.querySelector('[data-deck-card="card:scale-1"] .card-transfer-handle').scrollIntoView({ block: 'center', behavior: 'instant' })`);
      await waitForLayout(page.evaluate, '[data-deck-card="card:scale-1"]');
      const start = await page.evaluate(`(() => { const r = document.querySelector('[data-deck-card="card:scale-1"] .card-transfer-handle').getBoundingClientRect();
        return { x: r.x + r.width / 2, y: r.y + r.height / 2, id: 1 }; })()`);
      await page.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [start] });
      await page.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ ...start, x: start.x + 20 }] });
      await page.until(`Boolean(document.querySelector('.card-transfer-targets'))`);
      await page.send('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] });
      await page.until(`!document.querySelector('.card-transfer-targets')`);
      expect(page.errors).toEqual([]);
    } finally { await page.send('Emulation.setTouchEmulationEnabled', { enabled: false }); }
  }, 20000);

  it('clears the sticky divider and keyboard focus above the first ungrouped row', async () => {
    for (const width of [1440, 375]) for (const theme of ['dark', 'light']) {
      await page.send('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: false });
      await open('&order=manual&theme=' + theme);
      await page.evaluate(`document.querySelector('.deck-overview-collapse')?.click()`);
      await waitForLayout(page.evaluate, '.catalog-card-grid, .deck-open-toolbar');
      for (const selected of [false, true]) {
        if (selected) await page.evaluate(`document.querySelector('.catalog-card-grid .catalog-card-checkbox').click()`);
        await waitForLayout(page.evaluate, '.catalog-card-grid, .deck-open-toolbar');
        await page.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 });
        await page.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 });
        await page.evaluate(`document.querySelector('.catalog-card-grid .catalog-card-checkbox').focus({ preventScroll: true })`);
        const result = await page.evaluate(`(() => {
          const checkbox = document.querySelector('.catalog-card-grid .catalog-card-checkbox');
          const box = checkbox.getBoundingClientRect(), header = document.querySelector('.deck-open-toolbar').getBoundingClientRect();
          const style = getComputedStyle(checkbox);
          return { clearance: box.top - parseFloat(style.outlineWidth) - parseFloat(style.outlineOffset) - (header.bottom + 8),
            focus: checkbox.matches(':focus-visible'), selected: checkbox.checked,
            offset: parseFloat(style.top), padding: getComputedStyle(document.querySelector('.catalog-card-grid')).paddingTop };
        })()`);
        expect(result.focus).toBe(true);
        expect(result.selected).toBe(selected);
        expect(result.offset).toBe(-8);
        expect(result.padding).toBe('12px');
        expect(result.clearance).toBeGreaterThanOrEqual(0);
        if (!selected) for (const [x, y] of [[-8, -8], [-8, 8], [8, -8], [8, 8]]) {
          await page.callFunction(`(x, y) => {
            const card = document.querySelector('.catalog-card-grid .deck-card');
            card.style.setProperty('--tilt-x', x + 'deg'); card.style.setProperty('--tilt-y', y + 'deg');
            getComputedStyle(card).transform;
            card.getAnimations().forEach(animation => { try { animation.finish(); } catch {} });
          }`, x, y);
          const clearance = await page.evaluate(`(() => {
            const box = document.querySelector('.catalog-card-grid .catalog-card-checkbox').getBoundingClientRect();
            const header = document.querySelector('.deck-open-toolbar').getBoundingClientRect();
            return box.top - 4 - (header.bottom + 8);
          })()`);
          expect(clearance, `tilt ${x}/${y}`).toBeGreaterThanOrEqual(0);
        }
        if (!selected) await page.evaluate(`(() => {
          const card = document.querySelector('.catalog-card-grid .deck-card');
          card.style.setProperty('--tilt-x', '0deg'); card.style.setProperty('--tilt-y', '0deg');
          getComputedStyle(card).transform;
          card.getAnimations().forEach(animation => { try { animation.finish(); } catch {} });
        })()`);
      }
    }
    expect(page.errors).toEqual([]);
  }, 30000);

  it('clears the separate sticky selection dock in the all-cards scope', async () => {
    await page.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
    const url = new URL('?view=deck&catalogSource=sandbox&scope=all&order=manual', browserFixtureUrl('card-scale'));
    await page.send('Page.navigate', { url: url.href });
    await page.until(`Boolean(document.querySelector('.catalog-card-grid .catalog-card-checkbox'))`);
    await waitForLayout(page.evaluate, '.catalog-card-grid');
    await page.evaluate(`document.querySelector('.catalog-card-grid .catalog-card-checkbox').click()`);
    await page.until(`Boolean(document.querySelector('.catalog-selection-dock'))`);
    await waitForLayout(page.evaluate, '.catalog-card-grid, .catalog-selection-dock');
    const clearance = await page.evaluate(`(() => {
      const box = document.querySelector('.catalog-card-grid .catalog-card-checkbox').getBoundingClientRect();
      const dock = document.querySelector('.catalog-selection-dock').getBoundingClientRect();
      return box.top - 4 - (dock.bottom + 8);
    })()`);
    expect(clearance).toBeGreaterThanOrEqual(0);
    expect(page.errors).toEqual([]);
  }, 20000);
});
