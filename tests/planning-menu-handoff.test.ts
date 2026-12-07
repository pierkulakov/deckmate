import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { openHeadlessBrowser, type HeadlessPage } from '../tools/headless-browser.ts';
import { browserFixtureUrl } from './browser-fixture.ts';
import { requireBrowser } from './browser-environment.ts';
import { expectPageStateDuring, waitForLayout } from './browser-layout.ts';

const browserPath = requireBrowser();
const titleField = '.planning-popover input[maxlength="120"]';
const createMenu = '.planning-create-menu';
const delay = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

describe.skipIf(!browserPath)('planning menu to form handoff (browser)', () => {
  let page: HeadlessPage;
  async function until(expression: string) {
    const deadline = Date.now() + 10000;
    while (Date.now() < deadline) {
      if (await page.evaluate(expression)) return;
      await delay(25);
    }
    throw new Error('Timed out: ' + expression + '\n' + page.consoleErrors.join('\n'));
  }
  async function key(key: string) {
    const codes: Record<string, number> = { Tab: 9, Enter: 13, Escape: 27, Home: 36, End: 35 };
    for (const type of ['keyDown', 'keyUp']) await page.send('Input.dispatchKeyEvent', {
      type, key, code: key, windowsVirtualKeyCode: codes[key], text: type === 'keyDown' && key === 'Enter' ? '\r' : undefined,
    });
  }
  async function tabsTo(selector: string) {
    for (let index = 0; index < 40; index++) {
      if (await page.callFunction('selector => document.activeElement.matches(selector)', selector)) return;
      await key('Tab');
    }
    throw new Error('Tab target not reached: ' + selector);
  }
  async function clickPoint(point: { x: number; y: number }) {
    for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) await page.send('Input.dispatchMouseEvent', {
      type, ...point, button: type === 'mouseMoved' ? 'none' : 'left', clickCount: 1,
    });
  }
  async function click(selector: string) {
    await clickPoint(await page.callFunction(`selector => {
      const box = document.querySelector(selector).getBoundingClientRect();
      return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    }`, selector));
  }
  async function reset(width: number, theme: string, screen = 'timeline') {
    await page.send('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: false });
    await page.evaluate('window.previousHandoffPage = true');
    await page.send('Page.navigate', { url: browserFixtureUrl('planning-menu-handoff') + `?theme=${theme}&screen=${screen}` });
    const ready = screen === 'bulk' ? '.bulk-actions' : '.timeline-canvas';
    await until(`!window.previousHandoffPage && Boolean(document.querySelector('${ready}')) && document.hasFocus()`);
    await page.evaluate('document.fonts.ready.then(() => true)');
    await page.evaluate(`window.handoffOverlap = false;
      new MutationObserver(() => {
        if (document.querySelector('.planning-popover, .bulk-actions-dialog') && document.querySelector('.planning-create-menu, .bulk-more-menu')) window.handoffOverlap = true;
      }).observe(document.body, { childList: true, subtree: true });`);
  }
  async function choose(menu: string, last = false) {
    await until(`Boolean(document.querySelector('${menu} [role="menuitem"]'))`);
    if (last) {
      await key('End');
      await until(`document.activeElement === [...document.querySelectorAll('${menu} [role="menuitem"]')].at(-1)`);
    }
    // 2026-11-13: waiting between navigation and selection hides the deferred roving-focus race.
    await key(last ? 'End' : 'Home');
    await key('Enter');
  }
  async function expectForm(field = titleField, menu = createMenu, form = '.planning-popover') {
    await until(`Boolean(document.querySelector('${form}'))`);
    await waitForLayout(page.evaluate, form);
    await expectPageStateDuring(page.evaluate,
      `Boolean(document.querySelector('${form}')) && !document.querySelector('${menu}') && document.activeElement === document.querySelector('${field}')`, 100);
    expect(await page.evaluate('window.handoffOverlap'), 'the menu must finish closing before the form opens').toBe(false);
    expect(page.consoleErrors).toEqual([]);
  }
  async function closePlanning(opener: string) {
    await key('Escape');
    await until('!document.querySelector(".planning-popover")');
    expect(await page.evaluate('Boolean(document.querySelector(".planning-calendar-panel"))')).toBe(true);
    await key('Escape');
    await until('!document.querySelector(".planning-calendar-panel")');
    expect(await page.callFunction('selector => document.activeElement === document.querySelector(selector)', opener)).toBe(true);
  }

  beforeAll(async () => {
    page = await openHeadlessBrowser({ width: 1440, height: 900, scale: 1 });
    await page.send('Emulation.setFocusEmulationEnabled', { enabled: true });
  }, 90000);
  afterAll(async () => { await page?.close(); }, 20000);

  it('opens the calendar with the months in view first, in place, and no summary on the focused Milestone', async () => {
    await reset(1440, 'dark', 'planning');
    // 2026-12-07: the commit that opens the panel draws the months around the initial one; the rest hold their place.
    await page.evaluate(`window.calendarOpening = new Promise(resolve => new MutationObserver((records, observer) => {
      const years = document.querySelector('.planning-calendar-years');
      if (!years) return;
      observer.disconnect();
      const origin = years.getBoundingClientRect().top - years.scrollTop;
      resolve([...years.querySelectorAll('.planning-calendar-month')].map(month => ({
        top: month.getBoundingClientRect().top - origin, held: Boolean(month.querySelector('td[colspan]')) })));
    }).observe(document.body, { childList: true, subtree: true })); true`);
    await click('button[aria-label="Calendar"]');
    await until(`document.activeElement.matches('.planning-calendar-milestone')`);
    const opening: { top: number; held: boolean }[] = await page.evaluate('window.calendarOpening');
    const held = opening.filter(month => month.held).length;
    expect(held).toBeGreaterThan(0);
    expect(held).toBeLessThan(opening.length);
    await until(`!document.querySelector('.planning-calendar-month td[colspan]')`);
    const drawn: number[] = await page.evaluate(`(() => {
      const years = document.querySelector('.planning-calendar-years');
      const origin = years.getBoundingClientRect().top - years.scrollTop;
      return [...years.querySelectorAll('.planning-calendar-month')].map(month => month.getBoundingClientRect().top - origin);
    })()`);
    expect(drawn.map((top, index) => Math.abs(top - opening[index].top))).toEqual(drawn.map(() => 0));
    expect(await page.evaluate('Boolean(document.querySelector(".planning-milestone-card"))'), 'focus placed by opening shows no summary').toBe(false);
    for (const [key, code] of [['ArrowRight', 39], ['ArrowLeft', 37]] as const) {
      for (const type of ['keyDown', 'keyUp']) await page.send('Input.dispatchKeyEvent', { type, key, code: key, windowsVirtualKeyCode: code });
    }
    await until(`document.activeElement.matches('.planning-calendar-milestone') && Boolean(document.querySelector('.planning-milestone-card'))`);
    expect(page.consoleErrors).toEqual([]);
  });

  it('keeps a calendar draft copyable but cannot submit it after external deletion', async () => {
    await reset(375, 'dark', 'planning');
    await click('button[aria-label="Calendar"]');
    await until(`document.activeElement.matches('.planning-calendar-milestone')`);
    await key('Enter');
    await until(`document.activeElement.matches('${titleField}')`);
    await page.send('Input.insertText', { text: 'Local wording' });
    const draft = await page.evaluate(`document.activeElement.value`);
    await page.evaluate(`planFixture.remove('mark-0')`);
    await until(`document.querySelector('.planning-popover-form [role="status"]')?.textContent.includes('deleted')`);
    expect(await page.evaluate(`document.querySelector('${titleField}').value`)).toBe(draft);
    expect(await page.evaluate(`document.querySelector('.planning-popover-submit').disabled`)).toBe(true);
    await page.evaluate(`document.querySelector('.planning-popover-form').requestSubmit()`);
    expect(await page.evaluate(`planFixture.saves`)).toEqual([]);
    await key('Escape');
    await until(`Boolean(document.querySelector('.planning-popover .confirm-strip'))`);
    await page.evaluate(`[...document.querySelectorAll('.confirm-strip button')].find(b=>b.textContent==='Discard changes').click()`);
    await until(`!document.querySelector('.planning-popover')`);
    // 2026-12-07: Radix returns focus a task after it removes the layer; a read in that same instant finds the page.
    await until(`document.activeElement.closest('[data-date]')?.dataset.date === planFixture.today`);
  });

  it('offers the existing schedule before creation and can enter either form by keyboard', async () => {
    await reset(375, 'light', 'planning');
    await click('button[aria-label="Calendar"]');
    await until(`Boolean(document.querySelector('.planning-calendar-setup'))`);
    await waitForLayout(page.evaluate, '.planning-calendar-panel, .planning-calendar-setup');
    await click('.planning-calendar-setup');
    await until(`document.activeElement.matches('.run-schedule-list button')`);
    expect(await page.evaluate(`document.querySelector('.run-configuration-form') === null`)).toBe(true);
    expect(await page.evaluate(`document.querySelector('.planning-popover .dialog-foot button').clientHeight`)).toBeLessThan(60);
    await key('Enter');
    await until(`document.activeElement.matches('.run-configuration-form input[maxlength="5"]')`);
    expect(await page.evaluate('document.activeElement.value')).toBe('MW');
    await key('Escape');
    await until(`document.activeElement.matches('.planning-calendar-setup')`);
    await key('Enter');
    await until(`document.activeElement.matches('.run-schedule-list button')`);
    await key('Tab'); await key('Enter');
    await until(`document.activeElement.matches('.run-configuration-form input[maxlength="5"]')`);
    expect(await page.evaluate('document.activeElement.value')).toBe('');
  });

  it.each(['en', 'ru'])('identifies the source Run, period, schedule and empty carry selection in %s', async lang => {
    await reset(375, 'light', `planning&lang=${lang}`);
    await click('.timeline-run');
    await until(`document.querySelector('.planning-collection-title h2')?.textContent === 'First playable'`);
    expect(await page.evaluate(`document.querySelector('.planning-count').textContent`)).toContain(lang === 'en' ? 'Tasks done' : 'Принято задач');
    await click('.planning-scope-menu > summary');
    await click(`.planning-scope-actions button[aria-label="${lang === 'en' ? 'Finish Run' : 'Завершить Run'}"]`);
    await until(`Boolean(document.querySelector('.run-carry-fields'))`);
    expect(await page.evaluate(`document.querySelector('.run-finish-source').textContent`)).toContain('MW · First playable');
    expect(await page.evaluate(`document.querySelector('.dialog-description').textContent.includes(planFixture.today.slice(0, 4))`)).toBe(true);
    await page.evaluate(`document.querySelectorAll('.run-carry-fields input').forEach(box=>box.click())`);
    await until(`document.querySelector('.run-finish-target').textContent.includes('${lang === 'en' ? 'No cards will move' : 'Ни одна карточка'}')`);
  });

  // 2026-12-07: both actions remove the button that opened their dialog; focus must not fall to the page body.
  it('places focus after Finish Run and Delete Milestone, and closes the Plan actions menu', async () => {
    await reset(1440, 'dark', 'planning');
    await click('.timeline-run.is-active');
    await until(`document.querySelector('.planning-collection-title h2')?.textContent === 'First playable'`);
    await click('.planning-scope-menu > summary');
    await click('.planning-scope-actions button[aria-label="Finish Run"]');
    await until(`Boolean(document.querySelector('.run-carry-fields'))`);
    await waitForLayout(page.evaluate, '.planning-calendar');
    await click('.planning-calendar .dialog-foot button:last-child');
    await until(`document.activeElement?.matches('.planning-scope-menu > summary') && !document.querySelector('.planning-scope-menu').open`);
    await click('.timeline-milestone-marker[aria-label="Milestone Mark 0"]');
    await until(`document.querySelector('.planning-collection-title h2')?.textContent === 'Mark 0'`);
    await click('.planning-scope-menu > summary');
    await click('.planning-scope-actions button[aria-label="Delete Milestone"]');
    await until(`Boolean(document.querySelector('.planning-delete-dialog'))`);
    await waitForLayout(page.evaluate, '.planning-delete-dialog');
    await click('.planning-delete-dialog .dialog-foot button.destructive');
    await until(`document.activeElement?.matches('.timeline-scroll') && !document.querySelector('.timeline-milestone-marker[aria-label="Milestone Mark 0"]')`);
    expect(await page.evaluate('planFixture.saves.map(save => save.action)')).toEqual(['finish-run', 'delete-milestone']);
    expect(page.consoleErrors).toEqual([]);
  });

  // 2026-12-07: the current Run's quiet top line once removed the Tab ring; a violet ring also vanished on the light violet bar.
  it.each(['light', 'dark'])('shows the Tab ring on the current Run in %s and keeps a Run name sticky to the scale', async theme => {
    await reset(1440, theme, 'planning');
    await page.evaluate(`document.documentElement.setAttribute('data-tab-focus', ''); document.querySelector('.timeline-scroll').focus()`);
    await tabsTo('.timeline-run.is-active');
    expect(await page.evaluate(`(() => {
      const style = getComputedStyle(document.activeElement);
      return [style.outlineStyle, style.outlineWidth, style.outlineColor === getComputedStyle(document.activeElement).backgroundColor];
    })()`)).toEqual(['solid', '2px', false]);
    expect(await page.evaluate(`(() => { const bar = document.activeElement; return [getComputedStyle(bar).overflowX, getComputedStyle(bar.firstElementChild).position]; })()`)).toEqual(['clip', 'sticky']);
  });

  // 2026-12-07: a conflict's Retry reloads instead of resending the stale hashes, and the line floats over the scale.
  it('answers a plan conflict with a reload and keeps the Runs in place', async () => {
    await reset(1440, 'dark', 'planning');
    const runTop = `document.querySelector('.timeline-run').getBoundingClientRect().top`;
    const before = await page.evaluate(runTop);
    await click('.timeline-milestone-marker[aria-label="Milestone Mark 0"]');
    await until(`document.querySelector('.planning-collection-title h2')?.textContent === 'Mark 0'`);
    await page.evaluate('planFixture.answer.conflict = true');
    await click('.planning-scope-menu > summary');
    await click('.planning-scope-actions button[aria-label="Pin Milestone to Hand"]');
    await until(`Boolean(document.querySelector('.timeline-plan-error:not([hidden])'))`);
    expect(await page.evaluate(runTop)).toBe(before);
    await page.evaluate('planFixture.answer.conflict = false');
    await click('.timeline-plan-error .ui-error-retry');
    await until(`Boolean(document.querySelector('.timeline-plan-error[hidden]'))`);
    expect(await page.evaluate('planFixture.saves.map(save => save.action)')).toEqual(['pin-milestone']);
    expect(page.consoleErrors).toEqual([]);
  });

  it.each([375, 1700])('keeps both limiting years reachable and Home readable at %ipx', async width => {
    await reset(width, 'dark', 'edges');
    await page.evaluate(`window.axis = document.querySelector('.timeline-scroll'); axis.scrollLeft=0`);
    for (const [year, title] of [['0001', 'Mark 3'], ['9999', 'Mark 4']]) {
      if (year === '9999') await page.evaluate('axis.scrollLeft = axis.scrollWidth');
      await until(`document.querySelector('.timeline-month-label small')?.textContent === '${year}'`);
      expect(await page.evaluate(`document.querySelectorAll('.timeline-month,.timeline-week-label').length`)).toBeLessThan(70);
      const marker = `.timeline-milestone-marker[aria-label="Milestone ${title}"]`;
      await click(marker);
      await until(`document.querySelector('.planning-collection-title h2')?.textContent === '${title}'`);
    }
    await click('button[aria-label="Calendar"]');
    await until(`document.activeElement.closest('[data-date]')?.dataset.date === '9999-12-31'`);
    await key('Escape');
    await page.evaluate('axis.focus()'); await key('Home');
    await until(`Boolean(document.querySelector('.timeline-week-label.is-current'))`);
    expect(await page.evaluate(`(() => {
      const badge=document.querySelector('.timeline-now'), text=badge.firstElementChild.getBoundingClientRect(), line=document.querySelector('.timeline-now-line').getBoundingClientRect(), view=axis.getBoundingClientRect();
      return text.left >= view.left && text.right <= view.right && Math.abs((badge.classList.contains('is-forward') ? text.left + 2 : text.right - 2) - (line.left + line.width/2)) < 1;
    })()`)).toBe(true);
    expect(page.consoleErrors).toEqual([]);
  });

  async function swipe(selector: string, dx: number, dy: number, cancel = false) {
    const point = await page.callFunction(`s => {const r=document.querySelector(s).getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2}}`, selector);
    await page.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point] });
    for (let i = 1; i <= 6; i++) await page.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: point.x + dx*i/6, y: point.y + dy*i/6 }] });
    await page.send('Input.dispatchTouchEvent', { type: cancel ? 'touchCancel' : 'touchEnd', touchPoints: [] });
  }

  it('separates touch scrolling from a Milestone move and leaves adjacent axis targets independently tappable', async () => {
    await page.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 2 });
    try {
      await reset(375, 'dark', 'planning');
      await waitForLayout(page.evaluate, '.timeline-scroll');
      expect(await page.evaluate(`(() => {
        const boxes=[...document.querySelectorAll('.timeline-canvas button')].map(b=>b.getBoundingClientRect());
        return boxes.every((a,i)=>a.width>=44 && a.height>=44 && boxes.slice(i+1).every(b=>a.right<=b.left || a.left>=b.right || a.bottom<=b.top || a.top>=b.bottom));
      })()`)).toBe(true);
      expect(await page.evaluate(`document.querySelector('.timeline-milestone-marker .timeline-cluster-count')?.textContent`)).toBe('+1');
      await page.evaluate(`window.axis = document.querySelector('.timeline-scroll');window.horizontal=axis.scrollLeft`);
      await swipe('.timeline-scroll', -90, 0);
      await until('axis.scrollLeft > horizontal + 20');
      await swipe('.timeline-scroll', 0, -85);
      await until(`document.querySelector('main').scrollTop > 20`);
      await page.evaluate(`document.querySelector('main').scrollTop=0; document.querySelector('.timeline-tool').click()`);
      const tile = '.planning-calendar-milestone[aria-label^="Mark 0"]';
      await until(`Boolean(document.querySelector('${tile}'))`);
      await waitForLayout(page.evaluate, '.planning-calendar-years');
      await page.evaluate(`window.years=document.querySelector('.planning-calendar-years');window.topBefore=years.scrollTop`);
      await swipe(tile, 0, -80);
      await until('years.scrollTop > topBefore + 20');
      await page.evaluate(`years.scrollTop=topBefore`);
      await swipe(tile, 8, 4, true);
      expect(await page.evaluate(`!document.querySelector('.planning-calendar-ghost,.planning-popover') && planFixture.saves.length === 0`)).toBe(true);
      await swipe(tile, 0, 0);
      await until(`Boolean(document.querySelector('.planning-popover input[type="date"]'))`);
      expect(await page.evaluate(`document.querySelector('.planning-popover input[type="date"]').value === planFixture.today`)).toBe(true);
    } finally { await page.send('Emulation.setTouchEmulationEnabled', { enabled: false }); }
  });

  for (const width of [1440, 375]) for (const theme of ['dark', 'light']) {
    describe(`${theme}, ${width}px`, () => {
      it.each([1, 2, 3, 4, 5])('keeps the Milestone title focused after rapid Home/Enter, attempt %i of 20', async () => {
        await reset(width, theme);
        await tabsTo('.timeline-create');
        await key('Enter');
        await choose(createMenu);
        await expectForm();
        await closePlanning('.timeline-create');
      });

      it('hands off the neighboring Run schedule action', async () => {
        await reset(width, theme);
        await tabsTo('.timeline-create');
        await key('Enter');
        await choose(createMenu, true);
        await expectForm('.planning-popover input[maxlength="5"]');
        expect(await page.evaluate('document.querySelector(".planning-popover .dialog-title").textContent')).toBe('New Run schedule');
        await closePlanning('.timeline-create');
      });

      it('hands off a clustered calendar Milestone to its edit form', async () => {
        await reset(width, theme);
        await tabsTo('button[aria-label="Calendar"]');
        await key('Enter');
        await until('document.activeElement.matches(".planning-calendar-milestone")');
        await key('Enter');
        await choose('.timeline-cluster-menu', true);
        await expectForm();
        expect(await page.callFunction('selector => document.querySelector(selector).value', titleField)).toBe('Milestone 2');
        await closePlanning('button[aria-label="Calendar"]');
      });

      it('hands off the bulk menu to its non-modal form', async () => {
        await reset(width, theme, 'bulk');
        await tabsTo('.bulk-actions button[aria-haspopup="menu"]');
        await key('Enter');
        await choose('.bulk-more-menu');
        await expectForm('.bulk-actions-dialog input[data-autofocus]', '.bulk-more-menu', '.bulk-actions-dialog');
        await key('Escape');
        await until('!document.querySelector(".bulk-actions-dialog")');
        await until('document.activeElement.matches(".bulk-actions button[aria-haspopup=menu]")');
      });

      it('keeps pointer selection open and dismisses the clean form on a real outside click', async () => {
        await reset(width, theme);
        await click('.timeline-create');
        await until('Boolean(document.querySelector(".planning-create-menu [role=menuitem]"))');
        await click('.planning-create-menu [role=menuitem]');
        await expectForm();
        // 2026-11-26: a form above the last week can cover the calendar title. Use an exposed, non-actionable label.
        const point = await page.evaluate(`(() => {
          for (const el of document.querySelectorAll('.planning-calendar-panel :is(h2,h3,h4,th)')) {
            const r = el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
            if (el.contains(document.elementFromPoint(x, y))) return {x, y};
          }
          throw Error('No exposed calendar label');
        })()`);
        await clickPoint(point);
        await until('!document.querySelector(".planning-popover")');
        expect(await page.evaluate('Boolean(document.querySelector(".planning-calendar-panel"))')).toBe(true);
      });
    });
  }
});
