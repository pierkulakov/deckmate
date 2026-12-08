import { afterEach, expect, it, vi } from 'vitest';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import * as filesystem from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import * as timers from 'node:timers/promises';
import { parseDocument } from '../src/markdown.ts';
import { emptyManifest, readProjectCatalog, renderCatalogManifest } from '../server/catalog.ts';
import { appendCardReport, readCardContent, updateCardContent } from '../server/card-content.ts';
import { editCatalogBulk } from '../server/catalog-bulk.ts';
import * as native from '../server/native-cards.ts';
import { prepareCoordinationDirectory, projectCacheFile } from '../server/project-cache.ts';
import { withProjectWriteLock } from '../server/write-lock.ts';

vi.mock('node:fs/promises', async importOriginal => {
  const actual = await importOriginal<typeof filesystem>();
  return { ...actual, unlink: vi.fn(actual.unlink), open: vi.fn(actual.open), lstat: vi.fn(actual.lstat) };
});
vi.mock('node:timers/promises', async importOriginal => {
  const actual = await importOriginal<typeof timers>();
  return { ...actual, setTimeout: vi.fn(actual.setTimeout) };
});
vi.mock('../server/native-cards.ts', async importOriginal => {
  const actual = await importOriginal<typeof native>();
  return { ...actual, readProjectMarkdown: vi.fn(actual.readProjectMarkdown), replaceProjectMarkdown: vi.fn(actual.replaceProjectMarkdown) };
});

const roots: string[] = [];
const uuid = '33333333-3333-4333-8333-333333333333';
const cardId = `card:${uuid}`;
const nativePath = `cards/${uuid}.md`;
const mechanicPath = 'features/work.md';
const taskId = `task:${mechanicPath}#1.1`;
const digest = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex');

async function fixture() {
  const directory = await mkdtemp(path.join(tmpdir(), 'deckmate-write-sweep-'));
  roots.push(directory);
  const root = path.join(directory, 'project');
  for (const folder of ['tasks', 'features', 'cards']) await mkdir(path.join(root, folder), { recursive: true });
  vi.stubEnv('DECKMATE_COORDINATION', path.join(directory, 'coordination'));
  await writeFile(path.join(root, 'tasks/deckmate.md'), renderCatalogManifest(emptyManifest()));
  return root;
}

afterEach(async () => {
  vi.restoreAllMocks();
  vi.resetAllMocks();
  vi.unstubAllEnvs();
  for (const root of roots.splice(0)) await rm(root, { recursive: true, force: true });
});

const duplicate = Buffer.from('\uFEFF# Work\r\n## 1 — Work\n### 1.1 First\r\nFirst body.\n### 1.1 Second\rSecond body.\n');

it('rejects duplicate slice numbers in the shared parser, but accepts distinct and fenced numbers', () => {
  expect(() => parseDocument(mechanicPath, duplicate, 'en')).toThrow(`Duplicate slice number ${mechanicPath}#1.1`);
  expect(() => parseDocument(mechanicPath, duplicate, 'ru')).toThrow(`Повтор номера среза ${mechanicPath}#1.1`);
  const unique = Buffer.from(duplicate.toString('utf8').replace('1.1 Second', '1.2 Second') + '```md\n### 1.1 Example\n```\n');
  expect(parseDocument(mechanicPath, unique).slices.map(slice => slice.ver)).toEqual(['1.1', '1.2']);
});

it('opens, edits and appends a report to a document with repeated section numbers', async () => {
  const root = await fixture();
  const relative = 'docs/work.md';
  const id = `doc:${relative}`;
  const filename = path.join(root, relative);
  const original = '\uFEFF# Work\r\n\r\n## Chapter one\r\n### 1.1 Overview\r\nFirst body.\r\n\r\n## Chapter two\r\n### 1.1 Overview\r\nSecond body.\r\n';
  await mkdir(path.dirname(filename));
  await writeFile(filename, original);
  const content = await readCardContent(root, id);
  expect(content).toMatchObject({ title: 'Work', sourceHash: digest(Buffer.from(original)) });
  await updateCardContent(root, { action: 'update-card-content', ...content, manifestHash: '',
    markdown: content.markdown.replace('First body.', 'Updated body.') });
  const updated = Buffer.from(original.replace('First body.', 'Updated body.'));
  expect(await readFile(filename)).toEqual(updated);
  await appendCardReport(root, relative, { action: 'add-card-report', cardId: id, manifestHash: '', sourceHash: digest(updated), markdown: 'Done.' },
    'Alex', '2026-11-22', async () => {});
  expect(await readFile(filename)).toEqual(Buffer.concat([updated, Buffer.from('\r\n#### Report 2026-11-22 · Alex\r\n\r\nDone.\r\n\r\n')]));
});

it('reports duplicate slices as a catalog warning instead of merging their cards', async () => {
  const root = await fixture();
  await writeFile(path.join(root, mechanicPath), duplicate);
  const catalog = await readProjectCatalog(root);
  expect(catalog.warnings.join('\n')).toContain(`Duplicate slice number ${mechanicPath}#1.1`);
  expect(catalog.cards.some(card => card.id === taskId)).toBe(false);
});

it.each(['read', 'write'] as const)('refuses a duplicate slice content %s without changing either section', async operation => {
  const root = await fixture();
  await writeFile(path.join(root, mechanicPath), duplicate);
  const request = operation === 'read' ? readCardContent(root, taskId) : updateCardContent(root, {
    action: 'update-card-content', cardId: taskId, sourceHash: digest(duplicate), manifestHash: '', title: 'Changed',
    markdown: 'Changed first body.\n### 1.1 Second\rChanged second body.\n',
  });
  await expect(request).rejects.toMatchObject({ status: 422, message: expect.stringContaining('Duplicate slice number') });
  expect(await readFile(path.join(root, mechanicPath))).toEqual(duplicate);
});

function nativeHeader(id = uuid) {
  return `\uFEFF---\r\ndeckmate: card\r\nschema: 1\r\nid: ${id}\r\nkind: task\r\ntitle: Original\r\nstate: not-started\r\nowner: null\r\ndeckId: null\r\ntrackIds: []\r\nparentId: null\r\ncustom: keep # untouched\r\n---\r\n`;
}

it.each(['\r\n', '\n', '\r'])('keeps unchanged native body bytes with a %j edited line and a differently sized title', async eol => {
  const root = await fixture();
  const original = nativeHeader() + `Keep 👣.\nOld.${eol}Keep tail.\rLast.\r\n`;
  await writeFile(path.join(root, nativePath), original);
  const content = await readCardContent(root, cardId);
  await updateCardContent(root, { action: 'update-card-content', ...content, manifestHash: '', title: 'Longer 🎯 title', markdown: content.markdown.replace('Old.', 'New.') });
  const expected = Buffer.from(original.replace('title: Original', 'title: "Longer 🎯 title"').replace('Old.', 'New.'));
  expect(await readFile(path.join(root, nativePath))).toEqual(expected);
  await expect(updateCardContent(root, { action: 'update-card-content', ...content, manifestHash: '', markdown: 'Stale' })).rejects.toThrow('CARD_CONFLICT');
  expect(await readFile(path.join(root, nativePath))).toEqual(expected);
  expect(await readdir(path.join(root, 'cards'))).toEqual([`${uuid}.md`]);
});

it('normalizes only newly inserted native body lines without splitting a shared CRLF', async () => {
  const root = await fixture();
  await writeFile(path.join(root, nativePath), nativeHeader() + 'Keep.\nOld\r\nTail\r');
  const content = await readCardContent(root, cardId);
  await updateCardContent(root, { action: 'update-card-content', ...content, manifestHash: '', markdown: 'Keep.\nNew\nAdded\nTail\r' });
  expect(await readFile(path.join(root, nativePath))).toEqual(Buffer.from(nativeHeader() + 'Keep.\nNew\r\nAdded\r\nTail\r'));
});

it('does not turn a successful dead-owner recovery into a failure when reaper cleanup fails', async () => {
  const root = await fixture();
  await prepareCoordinationDirectory();
  const filename = await projectCacheFile(root, 'write');
  await writeFile(filename, '');
  const actual = await vi.importActual<typeof filesystem>('node:fs/promises');
  vi.mocked(filesystem.unlink).mockImplementation(async target => {
    if (String(target) === `${filename}.reap`) throw Object.assign(new Error('Sharing violation'), { code: 'EBUSY' });
    return actual.unlink(target);
  });
  const mutate = vi.fn(async () => 'recovered');
  await expect(withProjectWriteLock(root, mutate, { staleMs: 0, timeoutMs: 0 })).resolves.toBe('recovered');
  expect(mutate).toHaveBeenCalledOnce();
  await expect(readFile(filename)).rejects.toMatchObject({ code: 'ENOENT' });
});

it('preserves the primary recovery error when reaper cleanup also fails', async () => {
  const root = await fixture();
  await prepareCoordinationDirectory();
  const filename = await projectCacheFile(root, 'write');
  await writeFile(filename, '');
  const primary = Object.assign(new Error('Cannot remove dead owner'), { code: 'EIO' });
  const actual = await vi.importActual<typeof filesystem>('node:fs/promises');
  vi.mocked(filesystem.unlink).mockImplementation(async target => {
    if (String(target) === filename) throw primary;
    if (String(target) === `${filename}.reap`) throw Object.assign(new Error('Sharing violation'), { code: 'EBUSY' });
    return actual.unlink(target);
  });
  const mutate = vi.fn();
  await expect(withProjectWriteLock(root, mutate, { staleMs: 0, timeoutMs: 0 })).rejects.toMatchObject({
    status: 503, saved: false, cause: primary, message: expect.stringContaining('EIO'),
  });
  expect(mutate).not.toHaveBeenCalled();
});

it.each(['EACCES', 'EPERM', 'EBUSY'])('fails lock acquisition with the actual %s cause after bounded Windows retries, not a busy timeout', async code => {
  const root = await fixture();
  await prepareCoordinationDirectory();
  const failure = Object.assign(new Error('Cannot open coordination file'), { code });
  vi.mocked(timers.setTimeout).mockResolvedValue(undefined);
  vi.mocked(filesystem.open).mockRejectedValue(failure);
  const mutate = vi.fn();
  await expect(withProjectWriteLock(root, mutate, { timeoutMs: 0 })).rejects.toMatchObject({
    status: 503, saved: false, cause: failure, message: expect.stringContaining(code),
  });
  expect(filesystem.open).toHaveBeenCalledTimes(process.platform === 'win32' ? 5 : 1);
  expect(vi.mocked(timers.setTimeout).mock.calls.map(([ms]) => ms)).toEqual(process.platform === 'win32' ? [25, 50, 75, 100] : []);
  expect(mutate).not.toHaveBeenCalled();
});

it.each(['EACCES', 'EPERM', 'EBUSY'])('bounds Windows %s owner-read retries without confusing a persistent error with a snapshot race', async code => {
  const root = await fixture();
  await prepareCoordinationDirectory();
  const filename = await projectCacheFile(root, 'write');
  await writeFile(filename, JSON.stringify({ pid: process.pid, startedAt: Date.now(), token: 'fixture' }));
  const actual = await vi.importActual<typeof filesystem>('node:fs/promises');
  const failure = Object.assign(new Error('Cannot read owner'), { code });
  let ownerReads = 0;
  vi.mocked(timers.setTimeout).mockResolvedValue(undefined);
  vi.mocked(filesystem.open).mockImplementation(async (...args) => {
    if (String(args[0]) === filename) { ownerReads += 1; throw failure; }
    return actual.open(...args);
  });
  const mutate = vi.fn();
  await expect(withProjectWriteLock(root, mutate, { timeoutMs: 0 })).rejects.toMatchObject({
    status: 503, saved: false, cause: failure, message: expect.stringContaining(code),
  });
  expect(ownerReads).toBe(process.platform === 'win32' ? 5 : 1);
  expect(vi.mocked(timers.setTimeout).mock.calls.map(([ms]) => ms)).toEqual(process.platform === 'win32' ? [25, 50, 75, 100] : []);
  expect(mutate).not.toHaveBeenCalled();
});

it('preserves a persistent owner-read cause during preflight even if lock cleanup also fails', async () => {
  const root = await fixture();
  await prepareCoordinationDirectory();
  const filename = await projectCacheFile(root, 'write');
  const actual = await vi.importActual<typeof filesystem>('node:fs/promises');
  const failure = Object.assign(new Error('Cannot verify published owner'), { code: 'EPERM' });
  let ownerReads = 0;
  vi.mocked(timers.setTimeout).mockResolvedValue(undefined);
  vi.mocked(filesystem.open).mockImplementation(async (...args) => {
    if (String(args[0]) === filename) { ownerReads += 1; throw failure; }
    return actual.open(...args);
  });
  const mutate = vi.fn();
  await expect(withProjectWriteLock(root, mutate)).rejects.toMatchObject({
    status: 503, saved: false, cause: failure, message: expect.stringContaining('EPERM'),
  });
  expect(ownerReads).toBe(process.platform === 'win32' ? 10 : 2);
  expect(mutate).not.toHaveBeenCalled();
  expect((await readdir(path.dirname(filename))).some(name => name.endsWith('.tmp'))).toBe(false);
});

it('retries EBUSY synthesized when an owner inode is replaced during its initial check', async () => {
  const root = await fixture();
  await prepareCoordinationDirectory();
  const filename = await projectCacheFile(root, 'write');
  await writeFile(filename, JSON.stringify({ pid: process.pid, startedAt: Date.now(), token: 'fixture' }));
  const actual = await vi.importActual<typeof filesystem>('node:fs/promises');
  let injected = false;
  vi.mocked(filesystem.lstat).mockImplementation(async (...args) => {
    const stat = await actual.lstat(...args);
    if (String(args[0]) === filename && !injected) {
      injected = true;
      return Object.assign(stat, { mode: 0n });
    }
    return stat;
  });
  vi.mocked(timers.setTimeout).mockImplementationOnce(async () => { await actual.unlink(filename); });
  const mutate = vi.fn(async () => 'written');
  await expect(withProjectWriteLock(root, mutate)).resolves.toBe('written');
  expect(injected).toBe(true);
  expect(timers.setTimeout).toHaveBeenCalledOnce();
  expect(mutate).toHaveBeenCalledOnce();
});

it('bounds Windows EBUSY retries while publishing a recovery guard and preserves its cause', async () => {
  const root = await fixture();
  await prepareCoordinationDirectory();
  const filename = await projectCacheFile(root, 'write');
  await writeFile(filename, '');
  const actual = await vi.importActual<typeof filesystem>('node:fs/promises');
  const failure = Object.assign(new Error('Cannot publish recovery guard'), { code: 'EBUSY' });
  let attempts = 0;
  vi.mocked(timers.setTimeout).mockResolvedValue(undefined);
  vi.mocked(filesystem.open).mockImplementation(async (...args) => {
    if (String(args[0]).startsWith(`${filename}.reap.`)) { attempts += 1; throw failure; }
    return actual.open(...args);
  });
  const mutate = vi.fn();
  await expect(withProjectWriteLock(root, mutate, { timeoutMs: 0, staleMs: 0 })).rejects.toMatchObject({
    status: 503, saved: false, cause: failure, message: expect.stringContaining('EBUSY'),
  });
  expect(attempts).toBe(process.platform === 'win32' ? 5 : 1);
  expect(vi.mocked(timers.setTimeout).mock.calls.map(([ms]) => ms)).toEqual(process.platform === 'win32' ? [25, 50, 75, 100] : []);
  expect(mutate).not.toHaveBeenCalled();
});

async function bulkFixture() {
  const root = await fixture();
  const ids = [uuid, '44444444-4444-4444-8444-444444444444', '55555555-5555-4555-8555-555555555555'];
  for (const id of ids) await writeFile(path.join(root, `cards/${id}.md`), nativeHeader(id) + 'Keep body.\n');
  const catalog = await readProjectCatalog(root);
  const edit = { action: 'bulk-edit-cards' as const, manifestHash: catalog.manifestHash, optionsHash: catalog.optionsHash ?? '',
    cards: ids.map(id => { const card = catalog.cards.find(card => card.id === `card:${id}`)!; return { cardId: card.id, sourceHash: card.sourceHash }; }),
    change: { kind: 'properties' as const, priority: 'high' as const } };
  return { root, ids, edit };
}

it('bulk guards skip completed-path rereads but retain quadratic checks of all pending sources', async () => {
  const { root, ids, edit } = await bulkFixture();
  const actual = await vi.importActual<typeof native>('../server/native-cards.ts');
  const published = new Set<string>();
  const redundant: string[] = [];
  const pendingChecks = new Set<string>();
  vi.mocked(native.readProjectMarkdown).mockImplementation(async (root, relative) => {
    if (published.has(relative)) redundant.push(relative);
    if (published.size && relative.startsWith('cards/') && !published.has(relative)) pendingChecks.add(relative);
    return actual.readProjectMarkdown(root, relative);
  });
  vi.mocked(native.replaceProjectMarkdown).mockImplementation(async (...args) => {
    await actual.replaceProjectMarkdown(...args);
    published.add(args[1]);
  });
  const result = await editCatalogBulk(root, edit);
  expect(result.outcome.applied).toHaveLength(ids.length);
  expect(redundant).toEqual([]);
  expect([...pendingChecks].sort()).toEqual(ids.slice(1).map(id => `cards/${id}.md`).sort());
});

it('bulk guards reject an external change to a later source after the first publication', async () => {
  const { root, ids, edit } = await bulkFixture();
  const actual = await vi.importActual<typeof native>('../server/native-cards.ts');
  const later = `cards/${ids[2]}.md`;
  const foreign = Buffer.from(nativeHeader(ids[2]) + 'External body.\r\n');
  let injected = false;
  vi.mocked(native.replaceProjectMarkdown).mockImplementation(async (...args) => {
    await actual.replaceProjectMarkdown(...args);
    if (!injected) { injected = true; await writeFile(path.join(root, later), foreign); }
  });
  const result = await editCatalogBulk(root, edit);
  expect(injected).toBe(true);
  expect(result.outcome.applied).toEqual([`card:${ids[0]}`]);
  expect(result.outcome.pending).toEqual(ids.slice(1).map(id => `card:${id}`));
  expect(result.outcome.warnings.join('\n')).toContain('CARD_CONFLICT');
  expect(await readFile(path.join(root, later))).toEqual(foreign);
  expect(await readdir(path.join(root, 'cards'))).toHaveLength(ids.length);
});
