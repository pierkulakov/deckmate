import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { openHeadlessBrowser, type HeadlessPage } from '../tools/layout-capture.ts';
import { browserFixtureUrl } from './browser-fixture.ts';
import { requireBrowser } from './browser-environment.ts';
import { waitForLayout } from './browser-layout.ts';

const browserPath = requireBrowser();
describe.skipIf(!browserPath)('card preview loading (real browser)', () => {
  let page: HeadlessPage;
  async function until(expression: string) {
    const deadline = Date.now() + 10000;
    while (Date.now() < deadline) {
      if (await page.evaluate(expression)) return;
      await new Promise(resolve => setTimeout(resolve, 20));
    }
    throw new Error(expression + '\n' + page.consoleErrors.join('\n'));
  }
  async function open() {
    await page.send('Page.navigate', { url: browserFixtureUrl('card-preview-loading') });
    await until('Boolean(window.loadingTest)');
    await page.evaluate('localStorage.clear()');
    await until(`document.querySelector('.card-preview-title')?.textContent === 'File First'`);
  }
  const click = (selector: string) => page.evaluate(`document.querySelector(${JSON.stringify(selector)}).click()`);
  beforeAll(async () => {
    page = await openHeadlessBrowser({ width: 1280, height: 900, scale: 1 });
    await page.send('Emulation.setFocusEmulationEnabled', { enabled: true });
  }, 90000);
  afterAll(async () => { await page?.close(); }, 20000);

  it.each([['', '.card-preview-title'], ['&cardPanel=questions', '.card-related-slot']])('focuses the deep-linked reader after the first screen releases it (%s)', async (panel, target) => {
    await page.send('Page.navigate', { url: browserFixtureUrl('opening-budget') + '?hold=fonts&view=deck&scope=all&card=card:initial-0' + panel });
    await until(`Boolean(document.querySelector('.first-screen[inert] ${target}'))`);
    // Allow the mounted reader's initial resize to finish behind the gate.
    await page.evaluate(`new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))`);
    expect(await page.evaluate('document.activeElement === document.body')).toBe(true);
    await page.evaluate(`initialLoadTest.release('fonts')`);
    await until(`document.activeElement.matches('.first-screen:not([inert]) ${target}')`);
  });

  async function measureSwitches(forward: string, backward: string, whileSampling?: () => Promise<void>) {
    await page.evaluate(`void (window.loadingTest.samples = new Promise(resolve => {
      const frames = [], start = performance.now();
      let switched = false, returned = false;
      function sample(now) {
        const footer = document.querySelector('.card-content-reading-footer');
        const edit = footer?.querySelector('.card-content-edit-action');
        const status = footer?.querySelector('.card-content-save-status');
        const box = footer?.getBoundingClientRect();
        frames.push({ at: now - start, loading: [...document.querySelectorAll('[role="status"]')].some(node => node.textContent.includes('Loading content')),
          disabled: !edit || edit.disabled, dim: edit ? Number(getComputedStyle(edit).opacity) : 0,
          calm: Boolean(status?.classList.contains('is-calm')), height: box?.height, top: box?.top });
        if (!switched && now - start > 50) { switched = true; ${forward} }
        if (!returned && now - start > 450) { returned = true; ${backward} }
        if (now - start < 850) requestAnimationFrame(sample);
        else resolve({ frames: frames.length, loading: frames.filter(frame => frame.loading).length,
          disabled: frames.filter(frame => frame.disabled).length, dim: frames.filter(frame => frame.dim < 1).length,
          notCalm: frames.filter(frame => !frame.calm).length,
          heightShift: Math.max(...frames.map(frame => frame.height)) - Math.min(...frames.map(frame => frame.height)),
          topShift: Math.max(...frames.map(frame => frame.top)) - Math.min(...frames.map(frame => frame.top)) });
      }
      requestAnimationFrame(sample);
    }))`);
    await whileSampling?.();
    return page.evaluate('window.loadingTest.samples');
  }
  function expectCalm(measurements: Awaited<ReturnType<typeof measureSwitches>>) {
    console.log('card-preview-loading RAF:', JSON.stringify(measurements));
    expect(measurements.frames).toBeGreaterThan(10);
    expect(measurements).toMatchObject({ loading: 0, disabled: 0, dim: 0, notCalm: 0, heightShift: 0, topShift: 0 });
  }
  it('keeps every animation frame calm and Edit enabled on normal card switches', async () => {
    await open();
    expectCalm(await measureSwitches('window.loadingTest.select(1);', 'window.loadingTest.select(0);'));
  });

  it('routes the first character after a document switch to the new card in the same reader', async () => {
    await open();
    const target = await page.evaluate(`new Promise(resolve => {
      const shell = document.querySelector('aside.card-preview'), previous = shell.querySelector('.card-preview-title');
      const changed = new MutationObserver(() => {
        if (previous.isConnected) return;
        changed.disconnect();
        const focus = document.activeElement;
        focus.dispatchEvent(new KeyboardEvent('keydown', { key: 'e', code: 'KeyE', bubbles: true, cancelable: true }));
        resolve(shell.isConnected && focus === shell.querySelector('.card-preview-title'));
      });
      changed.observe(shell, { childList: true, subtree: true });
      loadingTest.select(1);
    })`);
    expect(target).toBe(true);
    await until(`document.querySelector('.card-quick-settings')?.dataset.tab === 'effort'`);
    expect(await page.evaluate(`document.querySelector('[data-quick-settings-tab="effort"]').dataset.shortcutCardId`)).toBe('card:loading-1');
  });

  it.each(['deck', 'all', 'hand'])('keeps click, J/K and arrow then Enter navigation calm in %s', async context => {
    await page.send('Page.navigate', { url: browserFixtureUrl('card-preview-loading') + '?context=' + context });
    await until(`Boolean(document.querySelector('.deck-card-open'))`);
    await click('.deck-card-open');
    await until(`document.querySelector('.card-preview-title')?.textContent === 'File First'`);
    const first = `.catalog-results [data-card-id="card:loading-0"] .deck-card-open`;
    const second = `.catalog-results [data-card-id="card:loading-1"] .deck-card-open`;
    const requests = () => page.evaluate('window.loadingTest.requests');
    const firstId = 'card:loading-0', secondId = 'card:loading-1';
    const afterClick = [firstId, secondId, firstId];
    const afterJK = [...afterClick, secondId, firstId];
    // 2026-11-18: J/K are scoped to the focused list or preview, not a window-level key event.
    const press = (key: string, code: string) => `document.querySelector('.card-preview-title').focus({ preventScroll: true });
      document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: '${key}', code: '${code}', bubbles: true }));`;
    expectCalm(await measureSwitches(`document.querySelector('${second}').click();`, `document.querySelector('${first}').click();`));
    expect(await requests()).toEqual(afterClick);
    expectCalm(await measureSwitches(press('j', 'KeyJ'), press('k', 'KeyK')));
    expect(await requests()).toEqual(afterJK);
    const arrow = (from: string, to: string) => `{
      const from = document.querySelector('${from}'), to = document.querySelector('${to}');
      const a = from.getBoundingClientRect(), b = to.getBoundingClientRect();
      let key = b.top > a.top ? 'ArrowDown' : 'ArrowUp';
      if (Math.abs(b.left - a.left) > Math.abs(b.top - a.top)) key = b.left > a.left ? 'ArrowRight' : 'ArrowLeft';
      from.focus(); from.dispatchEvent(new KeyboardEvent('keydown', { key, code: key, bubbles: true }));
    }`;
    // 2026-11-18: arrows only focus a neighbour. Use a real Enter for the button's native activation.
    expectCalm(await measureSwitches(
      `${arrow(first, second)} window.loadingTest.arrowPhase = 1;`,
      `${arrow(second, first)} window.loadingTest.arrowPhase = 2;`,
      async () => {
        for (const [index, target] of [second, first].entries()) {
          await until(`window.loadingTest.arrowPhase === ${index + 1}`);
          expect(await page.evaluate(`document.activeElement === document.querySelector('${target}')`)).toBe(true);
          expect(await requests()).toEqual(index === 0 ? afterJK : [...afterJK, secondId]);
          for (const type of ['keyDown', 'keyUp']) await page.send('Input.dispatchKeyEvent', {
            type, key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, text: type === 'keyDown' ? '\r' : undefined,
          });
        }
      },
    ));
    expect(await requests()).toEqual([...afterJK, secondId, firstId]);
    expect(page.consoleErrors).toEqual([]);
  });

  it.each(['300ms', '0.45s'])('delays visible and spoken busy state by %s and queues Edit with the file baseline', async token => {
    await open();
    await page.callFunction('function(token) { document.documentElement.style.setProperty("--busy-dim-delay", token); }', token);
    const measurement = await page.evaluate(`new Promise(resolve => {
      const start = performance.now();
      let firstBusy = null, clickedAt = null, disabled = 0, switched = false;
      window.loadingTest.delay = 750;
      function sample() {
        const edit = document.querySelector('.card-content-edit-action');
        const busy = [...document.querySelectorAll('[role="status"]')].some(node => node.textContent.includes('Loading content'));
        if (busy && firstBusy === null) firstBusy = performance.now() - window.loadingTest.startedAt;
        if (edit?.disabled) disabled++;
        if (!switched) { switched = true; window.loadingTest.select(1); }
        if (clickedAt === null && window.loadingTest.requests.length === 2 && edit) {
          clickedAt = performance.now() - window.loadingTest.startedAt;
          edit.click();
        }
        const editor = document.querySelector('.card-edit-text');
        if (editor || performance.now() - start > 3000) resolve({ firstBusy, clickedAt, disabled, value: editor?.value,
          openedAt: performance.now() - window.loadingTest.startedAt, fileArrivedAt: window.loadingTest.finishedAt - window.loadingTest.startedAt });
        else requestAnimationFrame(sample);
      }
      requestAnimationFrame(sample);
    })`);
    console.log('card-preview-loading slow RAF:', token, JSON.stringify(measurement));
    const threshold = token === '300ms' ? 300 : 450;
    expect(measurement.firstBusy).toBeGreaterThanOrEqual(threshold - 2);
    expect(measurement.firstBusy).toBeLessThan(700);
    expect(measurement.clickedAt).toBeLessThan(300);
    expect(measurement.disabled).toBe(0);
    expect(measurement.openedAt).toBeGreaterThanOrEqual(measurement.fileArrivedAt);
    expect(measurement.value).toBe('File Second\n\nFile body Second\n');
    await page.send('Input.insertText', { text: 'Edited ' });
    await click('.card-edit-save');
    await until('window.loadingTest.saves.length === 1');
    expect(await page.evaluate('window.loadingTest.saves[0]')).toMatchObject({ action: 'update-card-content', cardId: 'card:loading-1',
      title: 'Edited File Second', markdown: 'File body Second\r\n', sourceHash: 'index-1-0', manifestHash: 'manifest' });
  });

  it('restores a reading place and expanded heading on J/K after the longer file arrives, but starts fresh after Close', async () => {
    await page.send('Page.navigate', { url: browserFixtureUrl('card-preview-loading') + '?context=deck' });
    const opener = '[data-card-id="card:loading-0"] .deck-card-open';
    await until(`Boolean(document.querySelector('${opener}'))`);
    await page.evaluate(`(() => {
      const fetchFile = window.fetch;
      window.fetch = async (...args) => {
        const response = await fetchFile(...args);
        if (!String(args[0]).startsWith('/api/card-content')) return response;
        const file = await response.clone().json();
        if (file.cardId !== 'card:loading-0') return response;
        return Response.json({ ...file, title: 'A very long heading for the reading place '.repeat(12), markdown: Array.from({length:60}, (_, i) => '## Section ' + i + '\\n\\nA paragraph.').join('\\n\\n') });
      };
    })()`);
    await click(opener);
    await until(`Boolean(document.querySelector('.card-preview-title-toggle'))`);
    await click('.card-preview-title-toggle');
    const scroll = `document.querySelector('.card-preview-panels').scrollTop`;
    await page.evaluate(`${scroll} = 900`);
    expect(await page.evaluate(scroll)).toBe(900);
    const press = (key: string, code: string) => page.send('Input.dispatchKeyEvent', { type: 'keyDown', key, code });
    await press('j', 'KeyJ');
    await until(`document.querySelector('.card-preview-title')?.textContent === 'File Second'`);
    expect(await page.evaluate(scroll)).toBe(0);
    await press('k', 'KeyK');
    await until(`document.querySelector('.card-preview-title-toggle')?.getAttribute('aria-expanded') === 'true' && ${scroll} === 900`);
    expect(await page.evaluate(`document.activeElement === document.querySelector('.card-preview-title')`)).toBe(true);
    await click('.card-preview-tools button');
    await until(`!document.querySelector('.card-preview')`);
    await click(opener);
    await until(`document.querySelector('.card-preview-title-toggle')?.getAttribute('aria-expanded') === 'false'`);
    expect(await page.evaluate(scroll)).toBe(0);
  });

  it('cancels queued Edit on navigation and ignores the abandoned response', async () => {
    await open();
    await page.evaluate('window.loadingTest.delay = 700; window.loadingTest.select(1)');
    await until('window.loadingTest.requests.length === 2');
    await click('.card-content-edit-action');
    await page.evaluate('window.loadingTest.delay = 50; window.loadingTest.select(0)');
    await until(`document.querySelector('.card-preview-title')?.textContent === 'File First'`);
    await until('window.loadingTest.requests.length === 3 && window.loadingTest.completed === 3');
    await waitForLayout(page.evaluate, '.card-preview-title, .card-content-reading-footer');
    expect(await page.evaluate(`document.querySelector('.card-edit-text')`)).toBe(null);
    expect(await page.evaluate(`document.querySelector('.card-preview-title').textContent`)).toBe('File First');
  });

  it('keeps queued Edit through a watcher revision and uses the refreshed file hash', async () => {
    await open();
    await page.evaluate('window.loadingTest.delay = 550; window.loadingTest.select(1)');
    await until('window.loadingTest.requests.length === 2');
    await click('.card-content-edit-action');
    await page.evaluate('window.loadingTest.refresh()');
    await until(`Boolean(document.querySelector('.card-edit-text'))`);
    expect(await page.evaluate(`document.querySelector('.card-edit-text').value`)).toBe('File Second\n\nFile body Second\n');
    await page.send('Input.insertText', { text: 'Fresh ' });
    await click('.card-edit-save');
    await until('window.loadingTest.saves.length === 1');
    expect(await page.evaluate('window.loadingTest.saves[0]')).toMatchObject({ sourceHash: 'index-1-1', title: 'Fresh File Second' });
  });

  it('keeps load failures and Retry without opening a queued editor from indexed text', async () => {
    await open();
    await page.evaluate('window.loadingTest.fail = true; window.loadingTest.select(1)');
    await until('window.loadingTest.requests.length === 2');
    await click('.card-content-edit-action');
    await until(`document.querySelector('.card-content-notice')?.textContent.includes('Test load failure')`);
    expect(await page.evaluate(`document.querySelector('.card-edit-text')`)).toBe(null);
    expect(await page.evaluate(`document.querySelector('.card-content-edit-action').disabled`)).toBe(true);
    await page.evaluate('window.loadingTest.fail = false');
    await click('.card-content-notice button');
    await until(`document.querySelector('.card-preview-title')?.textContent === 'File Second'`);
    expect(await page.evaluate(`document.querySelector('.card-content-notice')`)).toBe(null);
    await click('.card-content-edit-action');
    await until(`Boolean(document.querySelector('.card-edit-text'))`);
    expect(await page.evaluate(`document.querySelector('.card-edit-text').value`)).toBe('File Second\n\nFile body Second\n');
  });

  it('opens Focus Mode during a load with file text, not the indexed copy', async () => {
    await open();
    await page.evaluate('window.loadingTest.delay = 550; window.loadingTest.select(1)');
    await until('window.loadingTest.requests.length === 2');
    await page.evaluate('window.loadingTest.focus()');
    expect(await page.evaluate(`document.querySelector('.card-edit-text')`)).toBe(null);
    await until(`Boolean(document.querySelector('.card-edit-text'))`);
    expect(await page.evaluate(`document.querySelector('.card-edit-text').value`)).toBe('File Second\n\nFile body Second\n');
  });

  it('cancels the Focus Mode edit intent when returning to reading before the file arrives', async () => {
    await open();
    await page.evaluate('window.loadingTest.delay = 550; window.loadingTest.select(1)');
    await until('window.loadingTest.requests.length === 2');
    await click('.card-preview-focus');
    await until(`Boolean(document.querySelector('.card-focus-mode-back'))`);
    await click('.card-focus-mode-back');
    await until(`document.querySelector('.card-preview-title')?.textContent === 'File Second'`);
    expect(await page.evaluate(`document.querySelector('.card-edit-text,.card-focus-mode') !== null`)).toBe(false);
  });

  it('preserves an open draft and its hash when the watcher changes the revision', async () => {
    await open();
    await click('.card-content-edit-action');
    await until(`Boolean(document.querySelector('.card-edit-text'))`);
    await page.send('Input.insertText', { text: 'My draft ' });
    const value = await page.evaluate(`document.querySelector('.card-edit-text').value`);
    await page.evaluate(`window.loadingTest.bodyNote = ' changed elsewhere'; window.loadingTest.refresh()`);
    await until(`Boolean(document.querySelector('.card-content-conflict'))`);
    expect(await page.evaluate(`document.querySelector('.card-edit-text').value`)).toBe(value);
    expect(await page.evaluate(`document.querySelector('.card-edit-save').disabled`)).toBe(true);
    expect(await page.evaluate('window.loadingTest.saves')).toEqual([]);
    await click('.card-content-conflict summary');
    await until(`document.querySelector('.card-content-conflict textarea[readonly]')?.value.includes('File body')`);
    expect(await page.evaluate(`document.querySelector('.card-edit .card-content-save-status')`)).toBeNull();
    await click('.card-content-conflict-actions button');
    await until(`!document.querySelector('.card-content-conflict')`);
    expect(await page.evaluate(`document.querySelector('.card-edit-text').value`)).toBe(value);
    expect(await page.evaluate(`document.querySelector('.card-content-save-status').textContent`)).toContain('replace the text in the file');
    expect(await page.evaluate(`document.querySelector('.card-edit-save').textContent`)).toBe('Save my text');
    await click('.card-edit-save');
    await until('window.loadingTest.saves.length === 1');
    expect(await page.evaluate('window.loadingTest.saves[0]')).toMatchObject({ sourceHash: 'index-0-1', manifestHash: 'manifest', title: 'My draft File First' });
  });

  it('continues a browser draft when Edit was requested during the file reload', async () => {
    await open();
    await click('.card-content-edit-action');
    await until(`Boolean(document.querySelector('.card-edit-text'))`);
    await page.send('Input.insertText', { text: 'Browser draft ' });
    const value = await page.evaluate(`document.querySelector('.card-edit-text').value`);
    await page.evaluate('window.loadingTest.delay = 550');
    await click('.card-edit-link.is-cancel');
    await until(`Boolean(document.querySelector('.card-draft-banner'))`);
    await click('.card-content-edit-action');
    expect(await page.evaluate(`document.querySelector('.card-edit-text')`)).toBe(null);
    await until(`Boolean(document.querySelector('.card-edit-text'))`);
    expect(await page.evaluate(`document.querySelector('.card-edit-text').value`)).toBe(value);
    expect(await page.evaluate(`document.querySelector('.card-draft-banner')`)).toBe(null);
    await click('.card-edit-save');
    await until('window.loadingTest.saves.length === 1');
    expect(await page.evaluate('window.loadingTest.saves[0]')).toMatchObject({ sourceHash: 'index-0-0', title: 'Browser draft File First' });
    // 2026-11-18: this fixture acknowledges the request but still serves the old revision, so the copy must remain recoverable.
    await until(`document.querySelector('.card-draft-banner-actions button')?.disabled === false`);
    await click('.card-draft-banner-actions button');
    await until(`document.querySelector('.card-edit-text')?.value === ${JSON.stringify(value)}`);
  });

  describe('stashed card text', () => {
    const draftKey = 'deckmate:card-draft:sandbox:card:preview';
    const stored = () => page.evaluate(`JSON.parse(localStorage.getItem(${JSON.stringify(draftKey)}))`);
    const resumeButton = '.card-draft-banner-actions button:first-child';
    const editorReady = `document.activeElement.matches('.card-edit-text')`;

    async function stash(markdown?: string) {
      const url = browserFixtureUrl('card-preview-first-batch');
      await page.send('Storage.clearDataForOrigin', { origin: new URL(url).origin, storageTypes: 'local_storage' });
      await page.send('Page.navigate', { url });
      await until(`Boolean(window.firstBatch && document.querySelector('.card-content-edit-action'))`);
      if (markdown) {
        await page.callFunction(`function(markdown) { window.firstBatch.render({ markdown }); }`, markdown);
        await until(`document.querySelector('.card-preview-document input[type="checkbox"]')?.disabled === false`);
      }
      await click('.card-content-edit-action');
      await until(editorReady);
      await page.send('Input.insertText', { text: 'My draft: ' });
      await click('.card-edit-link.is-cancel');
      await until(`document.querySelector('${resumeButton}')?.disabled === false`);
      const copy = await stored();
      expect(copy.draft).toBe('My draft: Review the work\n\n' + (markdown ?? 'Card text remains visible.'));
      return copy;
    }

    async function resume() {
      await click(resumeButton);
      await until(editorReady);
    }

    it('restores the same text and baseline after Continue editing and an immediate page reload', async () => {
      const copy = await stash();
      await resume();
      await page.send('Page.reload');
      await until(`document.querySelector('${resumeButton}')?.disabled === false`);
      expect(await stored()).toEqual(copy);
      await resume();
      expect(await page.evaluate(`document.querySelector('.card-edit-text').value`)).toBe(copy.draft);
      expect(await page.evaluate('window.firstBatch.requests')).toEqual([]);
    });

    it('clears the resumed copy only once the edited text is saved', async () => {
      const copy = await stash();
      await resume();
      await page.send('Input.insertText', { text: 'Final: ' });
      await page.evaluate('window.firstBatch.holdEdit()');
      await click('.card-edit-save');
      await until('window.firstBatch.requests.length === 1');
      expect(await stored()).toEqual(copy);
      expect(await page.evaluate('window.firstBatch.requests[0]')).toMatchObject({ sourceHash: copy.baseline.sourceHash, title: 'Final: My draft: Review the work' });
      await page.evaluate('window.firstBatch.finishEdit()');
      await until(`document.querySelector('.card-preview-title')?.textContent === 'Final: My draft: Review the work' && !document.querySelector('.card-draft-banner')`);
      expect(await stored()).toBeNull();
    });

    it('preserves the stashed text and its original revision when the save conflicts', async () => {
      const copy = await stash();
      await resume();
      await page.evaluate(`window.firstBatch.holdEdit(); window.firstBatch.failEdit('conflict')`);
      await click('.card-edit-save');
      // 2026-12-08: the file changes while the save is held, and the store renders that change before it answers the
      // refused write; the answer then finds a newer revision and the changed body becomes the conflict.
      await until('window.firstBatch.requests.length === 1');
      await page.evaluate(`window.firstBatch.updateCard({ markdown: 'Changed elsewhere.' })`);
      await page.evaluate('window.firstBatch.finishEdit()');
      await until(`Boolean(document.querySelector('.card-content-conflict'))`);
      expect(await page.evaluate(`document.querySelector('.card-content-notice')?.textContent.includes('not confirmed') ?? false`)).toBe(false);
      expect(await page.evaluate('window.firstBatch.requests[0].sourceHash')).toBe(copy.baseline.sourceHash);
      expect(await page.evaluate(`document.querySelector('.card-edit-save').disabled`)).toBe(true);
      expect(await stored()).toEqual(copy);
    });

    it('keeps a stashed draft when a reading-mode checklist change is saved instead', async () => {
      const copy = await stash('- [ ] Task');
      await click('.card-preview-document input[type="checkbox"]');
      await until(`document.querySelector('.card-preview-document input:checked')?.disabled === false`);
      expect(await page.evaluate('window.firstBatch.requests[0]')).toMatchObject({ title: 'Review the work', markdown: '- [x] Task' });
      expect(await stored()).toEqual(copy);
      await resume();
      await until(`Boolean(document.querySelector('.card-content-conflict'))`);
    });

    it('removes a discarded draft without writing to the file', async () => {
      await stash();
      await click('.card-draft-banner-actions button:last-child');
      await until(`!document.querySelector('.card-draft-banner')`);
      expect(await stored()).toBeNull();
      expect(await page.evaluate('window.firstBatch.requests')).toEqual([]);
    });

    const setEditorValue = (value: string) => page.callFunction(`value => {
      const editor = document.querySelector('.card-edit-text');
      const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set;
      set.call(editor, value);
      editor.dispatchEvent(new Event('input', { bubbles: true }));
    }`, value);

    it('clears the resumed copy when the confirmed save keeps the file revision', async () => {
      await stash();
      await resume();
      // Reverting to the exact file text makes the write a confirmed no-op: the server keeps the old revision.
      await setEditorValue('Review the work\n\nCard text remains visible.');
      await page.evaluate('window.firstBatch.keepHashOnEqualSave(true)');
      await click('.card-edit-save');
      await until('window.firstBatch.requests.length === 1');
      await page.evaluate('window.firstBatch.keepHashOnEqualSave(false)');
      await until(`!document.querySelector('.card-draft-banner') && document.querySelector('.card-preview-title')?.textContent === 'Review the work'`);
      expect(await stored()).toBeNull();
    });

    it('removes the resumed copy when Cancel leaves the text at the file version', async () => {
      await stash();
      await resume();
      await setEditorValue('Review the work\n\nCard text remains visible.');
      await click('.card-edit-link.is-cancel');
      await until(`!document.querySelector('.card-edit-text') && !document.querySelector('.card-draft-banner')`);
      expect(await stored()).toBeNull();
      expect(await page.evaluate('window.firstBatch.requests')).toEqual([]);
    });

    it('discards the previous copy on the second Cancel after the browser could not keep the draft', async () => {
      await stash();
      await resume();
      await page.send('Input.insertText', { text: 'More edits ' });
      await page.evaluate(`window.restoreSetItem = Storage.prototype.setItem; Storage.prototype.setItem = function() { throw new Error('quota'); }`);
      await click('.card-edit-link.is-cancel');
      await until(`document.querySelector('.card-content-notice')?.textContent.includes('could not keep')`);
      await click('.card-edit-link.is-cancel');
      await until(`!document.querySelector('.card-edit-text')`);
      await page.evaluate(`Storage.prototype.setItem = window.restoreSetItem`);
      expect(await stored()).toBeNull();
      expect(await page.evaluate(`Boolean(document.querySelector('.card-draft-banner'))`)).toBe(false);
    });
  });

  it('does not expose editing on read-only cards, including while loading', async () => {
    await open();
    await click('button:nth-child(2)');
    await until(`Boolean(document.querySelector('.card-content-readonly'))`);
    await page.evaluate('window.loadingTest.select(1)');
    await until('window.loadingTest.requests.length === 2');
    expect(await page.evaluate(`document.querySelector('.card-content-edit-action')`)).toBe(null);
    expect(await page.evaluate(`document.querySelector('.card-title-edit')`)).toBe(null);
  });
});
