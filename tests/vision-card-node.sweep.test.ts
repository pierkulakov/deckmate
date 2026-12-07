import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import VisionCardNode from '../client/components/VisionCardNode.tsx';
import { buildCatalogLookups } from '../client/catalog-lookups.ts';
import { setLang } from '../client/i18n.ts';
import type { CatalogCard, CatalogView } from '../src/catalog-contracts.ts';

vi.hoisted(() => { vi.stubGlobal('document', { documentElement: { lang: '' }, cookie: '' }); });
beforeEach(() => {
  vi.stubGlobal('document', { documentElement: { lang: '' }, cookie: '' });
  vi.stubGlobal('window', new EventTarget());
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: vi.fn() });
  setLang('ru');
});
afterEach(() => vi.unstubAllGlobals());

// 2026-11-16: card.owner may hold a member label, an alias or a registry id; the node must show the canonical label.
const base: CatalogCard = { id: 'one', title: 'Имя карточки', kind: 'task', state: 'not-started', owner: null,
  path: 'cards/one.md', version: null, markdown: '', sourceHash: 'one', range: null, deckId: null, parentId: null, trackIds: [] };
const members = [{ id: 'm1', label: 'Мария', kind: 'human' as const, aliases: ['masha'] }];
const catalog = { cards: [base], decks: [], members } as unknown as CatalogView;
const lookups = buildCatalogLookups(catalog.cards);

function ownerShown(owner: string): string {
  const html = renderToStaticMarkup(createElement(VisionCardNode, { card: { ...base, owner }, cardId: base.id, view: 'mini',
    catalog, lookups, interactive: true, onOpen: () => {} }));
  return html.match(/class="deckmate-card-owner"[^>]*>([^<]*)</u)?.[1] ?? '';
}

it('resolves the node owner through labels, aliases and registry ids', () => {
  expect(ownerShown('Мария')).toBe('Мария');
  expect(ownerShown('masha')).toBe('Мария');
  expect(ownerShown('m1')).toBe('Мария');
  expect(ownerShown('Ушедший участник')).toBe('Ушедший участник');
});
