import { afterAll, describe, expect, it, vi } from 'vitest';
import type { CatalogCard, CatalogView } from '../src/catalog-contracts.ts';

vi.stubGlobal('document', { documentElement: { lang: '' }, cookie: '' });
const { parseSearch, runSearch } = await import('../client/search-query.ts');

afterAll(() => vi.unstubAllGlobals());

function card(id: string, options: Partial<CatalogCard> = {}): CatalogCard {
  return {
    id, kind: 'task', path: 'cards/shared.md', version: null, title: id, state: null, owner: null,
    markdown: '', sourceHash: 'shared-file-hash', range: null, deckId: null, trackIds: [], parentId: null,
    ...options,
  };
}

function fixture(cards: CatalogCard[]): CatalogView {
  return {
    rootIdentity: 'sweep-fixture', formatLanguage: 'ru', manifestHash: 'manifest', configured: true, indexedAt: '2026-11-16T12:00:00Z',
    documents: [], spaces: [], tracks: [], warnings: [], decks: [], members: [], runs: [], milestones: [], cards,
  };
}

describe('quoted word phrases', () => {
  it('strips the quotes of a fully quoted word token while keeping its span and case folding', () => {
    for (const query of ['"громкий сигнал"', '!"громкий сигнал"'] as const) {
      const tokens = parseSearch(query);
      expect(tokens, query).toHaveLength(1);
      expect(tokens[0], query).toMatchObject({ kind: 'word', value: 'громкий сигнал', negated: query.startsWith('!'), raw: query, start: 0, end: query.length });
    }
  });

  it('drops tokens that are only quotes', () => {
    expect(parseSearch('""')).toEqual([]);
    expect(parseSearch('"')).toEqual([]);
    expect(parseSearch('"" ""')).toEqual([]);
  });

  it('matches the phrase inside card text instead of the quote characters', () => {
    const catalog = fixture([
      card('title', { title: 'Громкий сигнал' }),
      card('body', { title: 'Other', markdown: '…громкий сигнал…' }),
      card('none', { title: 'Quiet', markdown: 'тихий сигнал' }),
    ]);
    expect(runSearch(catalog, '"громкий сигнал"').cards.map(candidate => candidate.id)).toEqual(['title', 'body']);
    expect(runSearch(catalog, '!"громкий сигнал"').cards.map(candidate => candidate.id)).toEqual(['none']);
  });

  it('keeps quotes that appear inside an unquoted word and keeps quoted tags decoded', () => {
    expect(parseSearch('a"b')).toMatchObject([{ kind: 'word', value: 'a"b' }]);
    expect(parseSearch('#"мой тег"')).toMatchObject([{ kind: 'tag', value: 'мой тег' }]);
  });
});
