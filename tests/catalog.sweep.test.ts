import { afterEach, expect, it, vi } from 'vitest';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { editProjectCatalog, emptyManifest, readProjectCatalog, renderCatalogManifest } from '../server/catalog.ts';

const fault = vi.hoisted(() => ({ manifestWrite: false, readOnly: null as string | null }));
vi.mock('../server/native-cards.ts', async importOriginal => {
  const original = await importOriginal<typeof import('../server/native-cards.ts')>();
  return {
    ...original,
    async replaceProjectMarkdown(...args: Parameters<typeof original.replaceProjectMarkdown>) {
      if (fault.manifestWrite && args[1] === 'tasks/deckmate.md') {
        fault.manifestWrite = false;
        throw new Error('Injected properties failure');
      }
      if (fault.readOnly === args[1]) {
        throw Object.assign(new Error(`EPERM: operation not permitted, rename 'C:\\project\\.tmp' -> 'C:\\project\\${args[1]}'`), { code: 'EPERM', syscall: 'rename' });
      }
      return original.replaceProjectMarkdown(...args);
    },
  };
});

const roots: string[] = [];
afterEach(async () => {
  fault.manifestWrite = false;
  fault.readOnly = null;
  for (const root of roots.splice(0)) await rm(root, { recursive: true, force: true });
});

async function fixture(): Promise<string> {
  const root = await mkdtemp(path.join(tmpdir(), 'deckmate-catalog-sweep-'));
  roots.push(root);
  await mkdir(path.join(root, 'tasks'));
  await mkdir(path.join(root, 'features'));
  const manifest = emptyManifest();
  manifest.formatLanguage = 'en';
  manifest.members = [
    { id: 'alice', label: 'Alice', kind: 'human', aliases: [] },
    { id: 'bob', label: 'Bob', kind: 'human', aliases: [] },
  ];
  manifest.membership = [{ card: 'task:features/props.md#1.0', owner: 'Alice' }];
  await writeFile(path.join(root, 'tasks/deckmate.md'), renderCatalogManifest(manifest));
  await writeFile(path.join(root, 'features/props.md'), '\uFEFF# Props\r\n## 1 Hero\r\n### 1.0 Task (review)\r\nKeep this body.\r\n');
  return root;
}

const cardId = 'task:features/props.md#1.0';

it('names the pending stage when the owner history is saved but the properties write fails', async () => {
  const root = await fixture();
  const catalog = await readProjectCatalog(root);
  const card = catalog.cards.find(item => item.id === cardId)!;
  expect(card.owner).toBe('Alice');
  fault.manifestWrite = true;
  let failure: unknown;
  try {
    await editProjectCatalog(root, { action: 'set-card-properties', cardId, sourceHash: card.sourceHash,
      manifestHash: catalog.manifestHash, owner: 'Bob', effort: null, priority: null });
  } catch (error) { failure = error; }
  expect(failure).toBeInstanceOf(Error);
  expect((failure as Error).message).toContain('pending — Owner, Effort and Priority');
  expect((failure as Error).message).not.toContain('pending — nothing');
  expect((failure as { saved?: boolean }).saved).toBe(true);
  const interrupted = await readProjectCatalog(root);
  const saved = interrupted.cards.find(item => item.id === cardId)!;
  expect(saved.previousOwnerIds).toEqual(['alice']);
  expect(saved.owner).toBe('Alice');
});

it('finishes the reassignment on retry after the partial failure', async () => {
  const root = await fixture();
  const first = await readProjectCatalog(root);
  const card = first.cards.find(item => item.id === cardId)!;
  fault.manifestWrite = true;
  await expect(editProjectCatalog(root, { action: 'set-card-properties', cardId, sourceHash: card.sourceHash,
    manifestHash: first.manifestHash, owner: 'Bob', effort: null, priority: null })).rejects.toThrow('Injected properties failure');
  const second = await readProjectCatalog(root);
  const retried = second.cards.find(item => item.id === cardId)!;
  await expect(editProjectCatalog(root, { action: 'set-card-properties', cardId, sourceHash: retried.sourceHash,
    manifestHash: second.manifestHash, owner: 'Bob', effort: null, priority: null })).resolves.toEqual(['tasks/deckmate.md']);
  const third = await readProjectCatalog(root);
  expect(third.cards.find(item => item.id === cardId)!.owner).toBe('Bob');
});

it('names a read-only file without system details, whether or not an earlier stage was saved', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  const root = await fixture();
  const catalog = await readProjectCatalog(root);
  const card = catalog.cards.find(item => item.id === cardId)!;
  fault.readOnly = 'features/props.md';
  const stateFailure = await editProjectCatalog(root, { action: 'set-card-state', cardId, sourceHash: card.sourceHash,
    manifestHash: catalog.manifestHash, state: 'done' }).catch((error: unknown) => error);
  expect(stateFailure).toMatchObject({ code: 'EPERM' });
  expect(stateFailure).not.toHaveProperty('saved');
  fault.readOnly = 'tasks/deckmate.md';
  const propertiesFailure = await editProjectCatalog(root, { action: 'set-card-properties', cardId, sourceHash: card.sourceHash,
    manifestHash: catalog.manifestHash, owner: 'Bob', effort: null, priority: null }).catch((error: unknown) => error as Error);
  expect(propertiesFailure).toMatchObject({ saved: true });
  expect((propertiesFailure as Error).message).toContain('pending — Owner, Effort and Priority');
  expect((propertiesFailure as Error).message).toContain('read-only or open in another program');
  expect((propertiesFailure as Error).message).not.toMatch(/EPERM|C:\\/u);
});
