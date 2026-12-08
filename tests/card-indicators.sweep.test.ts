import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { CatalogCard } from '../src/catalog-contracts.ts';
import { CardIndicators } from '../client/components/CardIndicators.tsx';
import { buildCatalogLookups } from '../client/catalog-lookups.ts';
import { setLang } from '../client/i18n.ts';

vi.hoisted(() => {
  vi.stubGlobal('document', { documentElement: { lang: '' }, cookie: '' });
});

beforeEach(() => {
  vi.stubGlobal('document', { documentElement: { lang: '' }, cookie: '' });
  vi.stubGlobal('window', new EventTarget());
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: vi.fn() });
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-11-05T12:00:00Z'));
  setLang('ru');
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function renderCard(dueDate: string): string {
  const value: CatalogCard = { id: 'card:indicator', kind: 'task', title: 'Карточка', path: 'cards/indicator.md',
    version: null, state: 'not-started', owner: null, markdown: '', sourceHash: 'revision', range: null,
    deckId: null, trackIds: [], parentId: null, dueDate };
  return renderToStaticMarkup(createElement(CardIndicators, {
    card: value, lookups: buildCatalogLookups([value]), members: [], variant: 'table', catalog: { runs: [], milestones: [] },
  }));
}

it('declines the Russian workday phrase with the count', () => {
  expect(renderCard('2026-11-06')).toContain('1 рабочий день');
  expect(renderCard('2026-11-09')).toContain('2 рабочих дня');
  expect(renderCard('2026-11-12')).toContain('5 рабочих дней');
});
