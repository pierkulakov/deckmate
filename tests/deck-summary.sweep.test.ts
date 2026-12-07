import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { CatalogCard, CatalogDeck, CatalogView } from '../src/catalog-contracts.ts';
import { DeckSummary } from '../client/components/DeckSummary.tsx';
import { setLang } from '../client/i18n.ts';

vi.hoisted(() => {
  vi.stubGlobal('document', { documentElement: { lang: '' }, cookie: '' });
});

beforeEach(() => {
  vi.stubGlobal('document', { documentElement: { lang: '' }, cookie: '' });
  vi.stubGlobal('window', new EventTarget());
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: vi.fn() });
  setLang('ru');
});
afterEach(() => vi.unstubAllGlobals());

function card(id: string, overrides: Partial<CatalogCard> = {}): CatalogCard {
  return { id, title: id, kind: 'task', path: `cards/${id}.md`, version: null, state: 'started', owner: 'Anna',
    markdown: '', sourceHash: 'hash', range: null, deckId: 'deck', trackIds: [], parentId: null, effort: 3, priority: 'medium', ...overrides };
}

function renderSummary(kind: CatalogDeck['kind'], cards: CatalogCard[]): string {
  const deck: CatalogDeck = { id: 'deck', title: 'Deck', kind, color: '#123456', icon: 'box', description: '', spaceId: 'space' };
  const catalog: CatalogView = { rootIdentity: 'root', configured: true, formatLanguage: 'en', manifestHash: 'hash', indexedAt: '',
    documents: [], spaces: [], decks: [deck], tracks: [], cards, warnings: [] };
  return renderToStaticMarkup(createElement(DeckSummary, { deck, cards, catalog, source: 'sandbox', refreshKey: 'revision',
    disabled: false, onOpen: () => {}, onTrack: () => {}, onCollapse: () => {} }));
}

it('declines the Russian document counter with the count', () => {
  expect(renderSummary('knowledge', [card('one', { kind: 'doc', state: null })])).toContain('<strong>1 документ</strong>');
  expect(renderSummary('knowledge', [card('a', { kind: 'doc', state: null }), card('b', { kind: 'doc', state: null })])).toContain('<strong>2 документа</strong>');
  expect(renderSummary('knowledge', ['a', 'b', 'c', 'd', 'e'].map(id => card(id, { kind: 'doc', state: null })))).toContain('<strong>5 документов</strong>');
});

it('declines the Russian card counter with the count', () => {
  expect(renderSummary('mixed', [card('one')])).toContain('<strong>1 карточка</strong>');
  expect(renderSummary('mixed', [card('a'), card('b')])).toContain('<strong>2 карточки</strong>');
  expect(renderSummary('mixed', ['a', 'b', 'c', 'd', 'e'].map(id => card(id)))).toContain('<strong>5 карточек</strong>');
});

it('uses the genitive singular after «из 1» in the Russian task metrics', () => {
  const html = renderSummary('mixed', [card('solo', { state: 'done', effort: 2 })]);
  expect(html).toContain('Оценка указана у 1 из 1 задачи');
  expect(html).toContain('Принято 1 из 1 задачи');
});
