import { afterEach, describe, expect, it, vi } from 'vitest';
import { openHeadlessBrowser, type HeadlessPage } from '../tools/headless-browser.ts';
import { browserFixtureUrl } from './browser-fixture.ts';
import { requireBrowser } from './browser-environment.ts';

const browserPath = requireBrowser();

describe.skipIf(!browserPath)('opening budget and first viewport', () => {
  let page: HeadlessPage;
  afterEach(async () => { await page?.close(); });
  async function open(query: string) {
    page = await openHeadlessBrowser({ width: 1500, height: 900, scale: 1 });
    await page.send('Page.addScriptToEvaluateOnNewDocument', { source: `
      window.firstReveal = new Promise(resolve => {
        const observer = new MutationObserver(() => {
          if (document.querySelector('.first-screen[data-state="ready"]')) { observer.disconnect(); resolve(performance.now()); }
        });
        observer.observe(document, {childList:true, subtree:true, attributes:true, attributeFilter:['data-state']});
      });` });
    await page.send('Page.navigate', { url: browserFixtureUrl('opening-budget') + query });
    return page.evaluate('firstReveal');
  }

  it.each(['snapshot', 'catalog'])('reveals recovery only at the hung deadline for %s and retries the same URL', async stage => {
    const reveal = await open('?hold=' + stage + '&hungAfterMs=2400');
    expect(reveal).toBeGreaterThanOrEqual(2395); expect(reveal).toBeLessThan(3000);
    expect(await page.evaluate(`Boolean(document.querySelector('.first-screen:not([inert]) [role=alert] button'))`)).toBe(true);
    await page.evaluate(`initialLoadTest.release('${stage}'); new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))`);
    expect(await page.evaluate(`Boolean(document.querySelector('.first-screen-recovery button'))`)).toBe(true);
    const url = await page.evaluate('location.href');
    await page.evaluate(`sessionStorage.setItem('retry', '1'); requestAnimationFrame(() => document.querySelector('.first-screen [role=alert] button').click())`);
    await vi.waitFor(async () => expect(await page.evaluate(`performance.getEntriesByType('navigation')[0].type === 'reload' && Boolean(document.querySelector('.first-screen[data-state="ready"] [data-deck-cover]'))`)).toBe(true), { timeout: 5000 });
    expect(await page.evaluate(`performance.getEntriesByType('navigation')[0].name`)).toBe(url);
  });

  it('opens with first-action resources even if the browser never offers an idle turn', async () => {
    await open('?view=deck&noidle=1');
    expect(await page.evaluate(`firstActionsPrepared() && !document.querySelector('[data-interface-warmup]')`)).toBe(true);
  });

  it.each(['', '&failure=pulse'])('holds shelf geometry for a late Run or retry message (%s)', async failure => {
    await open('?hold=pulse' + failure);
    const geometry = `['.project-pulse','.catalog-spaces','[data-deck-cover]'].map(s => document.querySelector(s).getBoundingClientRect().toJSON())`;
    expect(await page.evaluate(`document.querySelector('.project-pulse')?.getAttribute('aria-busy')`)).toBe('true');
    const before = await page.evaluate(geometry);
    await page.evaluate(`initialLoadTest.release('pulse'); new Promise(resolve => {
      const check = () => document.querySelector('.project-pulse-run .project-pulse-label[title],.project-pulse-retry') ? resolve() : requestAnimationFrame(check); check(); })`);
    expect(await page.evaluate(geometry)).toEqual(before);
  });

  it('keeps the visible placeholder when image decoding outlasts its share of the budget', async () => {
    await open('?art=1&slowArt');
    expect(await page.evaluate(`document.querySelectorAll('[data-deck-cover] img[data-initial-placeholder]').length`)).toBe(3);
    await page.evaluate(`releaseArt(); new Promise(resolve => {
      function check() { if (document.querySelectorAll('[data-deck-cover] img[data-image-state=ready]').length === 3) resolve(); else requestAnimationFrame(check); } check(); })`);
    expect(await page.evaluate(`[...document.querySelectorAll('[data-deck-cover] img')].map(img => getComputedStyle(img).opacity)`)).toEqual(['0','0','0']);
  });

  it.each(['', '&deck=world', '&card=card:initial-0', '&hold=snapshot&late&hungAfterMs=2450', '&hold=catalog&late&shellOnly&hungAfterMs=2450'])('keeps the initial viewport rectangles and decoded pixels fixed across handoff (%s)', async link => {
    page = await openHeadlessBrowser({ width: 1440, height: 900, scale: 1 });
    await page.send('Page.addScriptToEvaluateOnNewDocument', { source: `
      window.stability = new Promise(resolve => {
        const selector = '.global-topbar,.global-tabs,.topbar-actions,.topbar-actions > *,.deck-gallery-header,.project-pulse,.catalog-spaces,.catalog-deck-grid,[data-deck-cover],.catalog-cover-art img,.deck-open-toolbar,.card-preview,.catalog-results';
        let first, start, covers, placeholders; const changes = [];
        const sample = t => {
          if (document.querySelector('.first-screen[data-state="ready"]')) {
            const boxes = [...document.querySelectorAll(selector)].flatMap(e => {
              const r = e.getBoundingClientRect(); if (!r.width || !r.height || r.bottom <= 0 || r.top >= innerHeight) return [];
              return [[e.className, r.x, r.y, r.width, r.height, e.tagName === 'IMG' ? getComputedStyle(e).opacity : null]];
            });
            if (!first) { first = boxes; start = t; covers = document.querySelectorAll('[data-deck-cover]').length; }
            if (JSON.stringify(boxes) !== JSON.stringify(first)) changes.push(boxes);
            if (t - start >= 650) { placeholders = document.querySelectorAll('[data-initial-placeholder]').length; resolve({first, changes, covers, start, placeholders}); return; }
          }
          requestAnimationFrame(sample);
        }; requestAnimationFrame(sample);
      });` });
    await page.send('Page.navigate', { url: browserFixtureUrl('opening-budget') + '?view=deck&art=1' + link });
    const { first, changes, covers, start, placeholders } = await page.evaluate('stability');
    expect(first.length).toBeGreaterThan(5); expect(changes).toEqual([]);
    if (link.includes('&late')) {
      const release = await page.evaluate('atRelease');
      expect(release).toMatchObject({ opening: 'loading', inert: true });
      expect(release.time).toBeGreaterThanOrEqual(1995);
      expect(covers).toBe(3);
      // A shell that commits after the budget still gets the image window: its art is visible, not a quiet slot.
      expect(placeholders).toBe(0);
      expect(start - release.time).toBeLessThan(350);
      expect(await page.evaluate(`Boolean(document.querySelector('.first-screen:not([inert]) .catalog-spaces') && !document.querySelector('.first-screen-recovery'))`)).toBe(true);
    }
    if (!link || link.includes('&late')) expect(first.filter((box: unknown[]) => box[5] !== null).map((box: unknown[]) => box[5])).toEqual(['1', '1', '1']);
    if (link.includes('card=')) expect(await page.evaluate(`Boolean(document.querySelector('.card-preview'))`)).toBe(true);
    expect(page.consoleErrors).toEqual([]);
  });
});
