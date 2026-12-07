// 2026-11-16: the tags skip reason must name the limits the server enforces — 100 tags of up to 80 characters —
// matching the client CSV import, so oversize rows are not reported with a stricter limit than the one applied.
import { afterEach, expect, it } from 'vitest';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { CatalogImportEdit, CatalogImportRow } from '../src/catalog-contracts.ts';
import { emptyManifest, readProjectCatalog, renderCatalogManifest } from '../server/catalog.ts';
import { importCards } from '../server/catalog-import.ts';

const roots: string[] = [];
afterEach(async () => {
  for (const root of roots.splice(0)) {
    if (path.dirname(path.resolve(root)) !== path.resolve(tmpdir()) || !path.basename(root).startsWith('deckmate-import-sweep-')) {
      throw new Error('Unsafe import fixture cleanup');
    }
    await rm(root, { recursive: true, force: true });
  }
});

async function fixture(): Promise<string> {
  const root = await mkdtemp(path.join(tmpdir(), 'deckmate-import-sweep-'));
  roots.push(root);
  await mkdir(path.join(root, 'tasks'));
  const manifest = emptyManifest();
  manifest.spaces.push({ id: 'work', title: 'Work' });
  manifest.decks.push({ id: 'board', spaceId: 'work', title: 'Board', kind: 'mixed', description: '', icon: 'box', color: '#123456' });
  await writeFile(path.join(root, 'tasks/deckmate.md'), renderCatalogManifest(manifest));
  return root;
}

function row(overrides: Partial<CatalogImportRow> = {}): CatalogImportRow {
  return { cardId: null, kind: 'task', title: 'Теги', markdown: '', owner: null,
    effort: null, priority: null, state: null, tags: [], ...overrides };
}

async function edit(root: string, cards: CatalogImportRow[]): Promise<CatalogImportEdit> {
  const catalog = await readProjectCatalog(root);
  return { source: 'sandbox', deckId: 'board', manifestHash: catalog.manifestHash,
    optionsHash: catalog.optionsHash ?? '', cards };
}

it('accepts 100 tags and reports the enforced limit when a row exceeds it', async () => {
  const root = await fixture();
  const tags = (count: number) => Array.from({ length: count }, (_unused, index) => `тег-${index}`);
  const accepted = await importCards(root, await edit(root, [row({ tags: tags(100) })]));
  expect(accepted.skipped).toEqual([]);
  expect(accepted.warnings).toEqual([]);
  expect(accepted.created).toHaveLength(1);

  const rejected = await importCards(root, await edit(root, [row({ title: 'Слишком много тегов', tags: tags(101) })]));
  expect(rejected.created).toEqual([]);
  expect(rejected.skipped).toHaveLength(1);
  expect(rejected.skipped[0].reason).toMatch(/100/u);
  expect(rejected.skipped[0].reason).toMatch(/80/u);
});
