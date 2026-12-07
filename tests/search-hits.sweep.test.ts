import { expect, it } from 'vitest';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { attachSearchHits, SearchSourceChangedError } from '../server/search-hits.ts';
import type { CatalogCard } from '../src/catalog-contracts.ts';

function card(bytes: Buffer): CatalogCard {
  return {
    id: 'doc:guide', kind: 'doc', path: 'features/guide.md', version: null, title: 'Guide', state: null, owner: null,
    markdown: '', sourceHash: createHash('sha256').update(bytes).digest('hex'), range: null, deckId: null, trackIds: [], parentId: null,
  };
}

// 2026-11-16: these errors reach the client as HTTP 409 messages, so they must come from defineText.
it('reports a changed search source with the request-language message', async () => {
  const directory = await mkdtemp(path.join(tmpdir(), 'deckmate-search-sweep-'));
  try {
    await mkdir(path.join(directory, 'features'), { recursive: true });
    const markdown = '# Guide\n\nТекст со словом.\n';
    const filename = path.join(directory, 'features', 'guide.md');
    await writeFile(filename, markdown, 'utf8');
    const snippet = { title: '', markdown: '' };
    const changed = { ...card(await readFile(filename)), sourceHash: 'stale' };
    await expect(attachSearchHits(directory, [changed], new Map([['doc:guide', snippet]]))).rejects.toThrow(SearchSourceChangedError);
    await expect(attachSearchHits(directory, [changed], new Map([['doc:guide', snippet]]))).rejects.toThrow('The source changed while searching. Refresh the search.');
  } finally {
    if (path.dirname(directory) !== tmpdir().replace(/[\\/]$/u, '') || !path.basename(directory).startsWith('deckmate-search-sweep-')) throw new Error('Unsafe fixture cleanup');
    await rm(directory, { recursive: true, force: true });
  }
});
