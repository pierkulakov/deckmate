import { afterEach, expect, it } from 'vitest';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { CatalogMember } from '../src/catalog-contracts.ts';
import { cardOptionsPath, prepareCardOptionsPatch, previousOwnerPatch, readCardOptions, type CardOptionsPatch } from '../server/card-options.ts';

const roots: string[] = [];
const legacyId = 'task:features/audio.md#1.2';
const nativeId = 'card:12345678-1234-8123-a123-123456789abc';

afterEach(async () => {
  for (const base of roots.splice(0)) {
    if (!path.basename(base).startsWith('deckmate-options-sweep-')) throw new Error('Unexpected cleanup target');
    await rm(base, { recursive: true, force: true });
  }
});

async function fixture(text: string) {
  const base = await mkdtemp(path.join(tmpdir(), 'deckmate-options-sweep-'));
  roots.push(base);
  const root = path.join(base, 'project');
  await mkdir(path.join(root, 'tasks'), { recursive: true });
  await writeFile(path.join(root, cardOptionsPath), text);
  return root;
}

async function patch(root: string, changes: Record<string, CardOptionsPatch>) {
  const before = await readCardOptions(root);
  const prepared = await prepareCardOptionsPatch(root, before.hash, changes);
  await prepared.publish();
  return prepared;
}

it('replaces and clears a handOrder block map as one value, keeping the file readable', async () => {
  const root = await fixture(`---\nschema: 1\ncards:\n  '${legacyId}':\n    handOrder:\n      alex: 1\n      kimi: 2\n---\nbody\n`);
  await patch(root, { [legacyId]: { handOrder: { alex: 7 } } });
  expect((await readCardOptions(root)).options[legacyId]).toEqual({ handOrder: { alex: 7 } });
  await patch(root, { [legacyId]: { handOrder: null } });
  expect((await readCardOptions(root)).options[legacyId]).toBeUndefined();
  const text = await readFile(path.join(root, cardOptionsPath), 'utf8');
  expect(text).toContain('---\n');
  expect(text).toContain('body');
});

it('inserts a new card into a block cards map without disturbing commented entries', async () => {
  const root = await fixture(`---\nschema: 1\ncards:\n  # leading comment on first card\n  '${legacyId}':\n    run: One # trailing\n---\nbody\n`);
  await patch(root, { [nativeId]: { milestone: 'Demo' } });
  const text = await readFile(path.join(root, cardOptionsPath), 'utf8');
  expect(text).toContain('# leading comment on first card');
  expect(text).toContain('run: One # trailing');
  const options = (await readCardOptions(root)).options;
  expect(options[nativeId]).toEqual({ milestone: 'Demo' });
  expect(options[legacyId]).toEqual({ run: 'One' });
});

it('records each previous owner once, by member id or resolved owner text', () => {
  const members: CatalogMember[] = [{ id: 'kimi', label: 'Kimi', kind: 'agent', aliases: ['Kim'] }];
  const base = { id: legacyId, kind: 'task' as const, path: 'features/audio.md', version: '1.2', title: 'Audio',
    state: null, owner: null, markdown: '', sourceHash: 'hash', range: null, deckId: null, trackIds: [], parentId: null };
  expect(previousOwnerPatch({ ...base, owner: 'Kim' }, members, null)).toEqual({ previousOwnerIds: ['kimi'] });
  expect(previousOwnerPatch({ ...base, owner: 'kimi' }, members, null)).toEqual({ previousOwnerIds: ['kimi'] });
  expect(previousOwnerPatch({ ...base, owner: 'Kimi' }, members, 'Kimi')).toBeNull();
  expect(previousOwnerPatch({ ...base, owner: 'Kim', previousOwnerIds: ['kimi'] }, members, null)).toBeNull();
  expect(previousOwnerPatch({ ...base, owner: 'Stranger' }, members, null)).toBeNull();
});
