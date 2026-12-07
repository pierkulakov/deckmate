import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, expect, it } from 'vitest';
import { langCookie } from '../src/i18n.ts';
import { milestonesPath, planningHistoryPath, runsPath } from '../src/planning-files.ts';
import { createApp } from '../server/app.ts';
import { cardOptionsPath, prepareCardOptionsPatch, readCardOptions } from '../server/card-options.ts';
import { catalogPath, editProjectCatalog, emptyManifest, readManifest, readProjectCatalog, renderCatalogManifest } from '../server/catalog.ts';
import { readMilestones } from '../server/milestones.ts';
import { createManagedMarkdown, editNativeCard, readNativeCard } from '../server/native-cards.ts';
import { applyPlanningEdit, prepareRunRegistry } from '../server/planning-files.ts';
import { readPlanningHistory, recordPlanningObservation } from '../server/planning-history.ts';
import { prepareProjectTag, projectTagsPath, readProjectTags } from '../server/project-tags.ts';
import { attachPlanningRegistries, readRuns } from '../server/runs.ts';

const roots: string[] = [];
const hash = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex');
const conflict = '<<<<<<< HEAD\nours\n=======\ntheirs\n>>>>>>> topic';
const resolution = 'resolve the conflict and reload the project.';
const milestone = { id: 'release', title: 'Release', date: '2026-12-01', color: '#123456' };
const setext = 'Notes\n=======\n';

async function fixture() {
  const root = await mkdtemp(path.join(tmpdir(), 'deckmate-merge-test-'));
  roots.push(root);
  await mkdir(path.join(root, 'tasks'));
  return root;
}

afterEach(async () => {
  for (const root of roots.splice(0)) {
    if (path.dirname(root) !== path.resolve(tmpdir()) || !path.basename(root).startsWith('deckmate-merge-test-')) {
      throw new Error('Unsafe merge fixture cleanup');
    }
    await rm(root, { recursive: true, force: true });
  }
});

const registry = (yaml: string) => `---\nschema: 1\n${yaml}\n---\n`;
const manifest = renderCatalogManifest(emptyManifest());

it.each([
  { file: cardOptionsPath, valid: registry('cards: {}'), read: readCardOptions,
    write: (root: string, revision: string) => prepareCardOptionsPatch(root, revision, { 'task:features/example.md#1': { bookmarked: true } }) },
  { file: projectTagsPath, valid: registry('tags: {}'), read: readProjectTags,
    write: (root: string, revision: string) => prepareProjectTag(root, revision, { name: 'ui', color: '#123456' }) },
  { file: catalogPath, valid: manifest, read: readManifest,
    write: (root: string, revision: string) => editProjectCatalog(root, { action: 'create-space', manifestHash: revision, title: 'Delivery' }) },
])('diagnoses $file and rejects writes even with the matching hash', async ({ file, valid, read, write }) => {
  const root = await fixture();
  const filename = path.join(root, file);
  const bytes = Buffer.from(`\uFEFF---\r\n# Шапка\r\n${conflict.replaceAll('\n', '\r\n')}\r\n---\r\n`);
  const message = `${file} contains an unfinished git merge, lines 3–7; ${resolution}`;
  await writeFile(filename, bytes);
  await expect(read(root)).rejects.toThrow(message);
  await expect(write(root, hash(bytes))).rejects.toThrow(message);
  expect(await readFile(filename)).toEqual(bytes);

  await writeFile(filename, valid + '\n' + setext);
  await expect(read(root)).resolves.toBeDefined();
});

it.each([
  { file: runsPath, valid: registry('runs: []'), read: readRuns,
    write: (root: string, revision: string) => prepareRunRegistry(root, revision, [], []) },
  { file: milestonesPath, valid: registry('milestones: []'), read: readMilestones,
    write: (root: string, revision: string) => applyPlanningEdit(root, { action: 'create-milestone', milestonesHash: revision, milestone }) },
  { file: planningHistoryPath, valid: '---\nschema: 1\n---\n', read: readPlanningHistory,
    write: async (root: string) => recordPlanningObservation(root, await readProjectCatalog(root)) },
])('warns about a conflict below YAML in $file and refuses to write it', async ({ file, valid, read, write }) => {
  const root = await fixture();
  const filename = path.join(root, file);
  const body = valid + '\n' + setext;
  const first = body.split('\n').length;
  await writeFile(filename, body);
  expect((await read(root)).warnings).toEqual([]);

  const bytes = Buffer.from(body + conflict);
  await writeFile(filename, bytes);
  const { warnings } = await read(root);
  expect(warnings).toHaveLength(1);
  expect(warnings[0]).toContain(file);
  expect(warnings[0]).toMatch(new RegExp(`unfinished git merge, lines ${first}–${first + 4}; ${resolution}`, 'i'));
  await expect(write(root, hash(bytes))).rejects.toThrow(/unfinished git merge/iu);
  expect(await readFile(filename)).toEqual(bytes);
});

it('reports a whole-header conflict in the request language, including a BOM and diff3 base', async () => {
  const root = await fixture();
  const bytes = '\uFEFF<<<<<<< HEAD\n---\nschema: 1\n---\n||||||| base\n---\n=======\n---\n>>>>>>> topic';
  await writeFile(path.join(root, cardOptionsPath), bytes);
  const app = await createApp({ editMode: 'read-only', dataRoot: root, writeRoot: null, projectName: 'Merge test', port: 44318, python: 'python' });
  try {
    const response = await app.inject({ url: '/api/catalog?source=live', headers: { host: '127.0.0.1:44318', cookie: `${langCookie}=ru` } });
    expect(response.statusCode, response.body).toBe(422);
    expect(response.json().message).toBe(`${cardOptionsPath} содержит незавершённое слияние git, строки 1–9; разрешите конфликт и перечитайте проект.`);
  } finally { await app.close(); }
});

const id = '12345678-1234-8123-a123-123456789abc';
const cardId = `card:${id}`;
const cardFile = `cards/${id}.md`;

it('keeps a native conflict spanning a YAML delimiter as a catalog warning and blocks edits', async () => {
  const root = await fixture();
  await mkdir(path.join(root, 'cards'));
  const filename = path.join(root, cardFile);
  const bytes = Buffer.from('---\ndeckmate: card\n<<<<<<< HEAD\ntitle: One\n---\n=======\ntitle: Two\n---\n>>>>>>> topic\n');
  await writeFile(filename, bytes);
  const message = `${cardFile} contains an unfinished git merge, lines 3–9; ${resolution}`;
  const view = await readProjectCatalog(root);
  expect(view.warnings).toContain(message);
  expect(view.cards.some(card => card.id === cardId)).toBe(false);
  await expect(editNativeCard(root, cardId, hash(bytes), { deckId: 'work' })).rejects.toThrow(message);
  expect(await readFile(filename)).toEqual(bytes);
});

it('keeps a native card with a setext heading and a fenced example readable and editable', async () => {
  const root = await fixture();
  const body = `${setext}\n\`\`\`diff\n${conflict}\n\`\`\`\n`;
  await createManagedMarkdown(root, cardFile, { deckmate: 'card', schema: 1, id, kind: 'task', title: 'Example',
    state: 'not-started', owner: null, deckId: null, trackIds: [], parentId: null }, body);
  const view = await readProjectCatalog(root);
  const card = view.cards.find(item => item.id === cardId);
  expect(view.warnings).toEqual([]);
  expect(card?.markdown).toBe(body);
  await editNativeCard(root, cardId, card!.sourceHash, { deckId: 'work' });
  expect((await readNativeCard(root, cardId))?.card).toMatchObject({ deckId: 'work', markdown: body });
});

it('takes the last union-merged observation and appends only one new date without rewriting the file', async () => {
  const root = await fixture();
  const filename = path.join(root, planningHistoryPath);
  const plan = 'milestone:release';
  const other = 'run:release';
  const point = (date: string, tasks: number) => ({ date, tasks, done: 0, effort: 0, doneEffort: 0 });
  const first = point('2026-11-22', 1);
  const last = point(first.date, 3);
  const earlier = point('2026-11-21', 2);
  const line = (key: string, value: ReturnType<typeof point>) => `- ${JSON.stringify({ plan: key, ...value })}`;
  const original = Buffer.from(['---', 'schema: 1', '---', '# История 👣', line(plan, first), line(other, first),
    line(plan, earlier), line(plan, last)].join('\r\n'));
  await writeFile(filename, original);
  await writeFile(path.join(root, milestonesPath), registry(`milestones: [${JSON.stringify(milestone)}]`));
  const view = await readProjectCatalog(root);
  await attachPlanningRegistries(view, root);
  expect(view.warnings).toEqual([]);
  expect(view.planningHistory).toEqual({ [plan]: [last, earlier], [other]: [first] });

  expect(await recordPlanningObservation(root, view, new Date(2026, 10, 22, 12))).toBe(false);
  expect(await readFile(filename)).toEqual(original);
  const next = new Date(2026, 10, 23, 12);
  const added = point('2026-11-23', 0);
  expect(await recordPlanningObservation(root, view, next)).toBe(true);
  expect(await recordPlanningObservation(root, view, next)).toBe(false);
  const bytes = Buffer.concat([original, Buffer.from(`\n${line(plan, added)}\n`)]);
  expect(await readFile(filename)).toEqual(bytes);
  expect(await readPlanningHistory(root)).toEqual({ bytes, points: { [plan]: [last, earlier, added], [other]: [first] }, warnings: [] });
});
