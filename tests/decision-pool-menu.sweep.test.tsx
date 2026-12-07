import { beforeEach, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { DecisionCount } from '../client/components/DecisionPoolMenu.tsx';
import { setLang } from '../client/i18n.ts';
import type { CatalogCard, CatalogView } from '../src/catalog-contracts.ts';
import type { WorkspaceSnapshot } from '../src/workspace-contracts.ts';

const state = vi.hoisted(() => ({ catalog: null as CatalogView | null }));

// DecisionCount only reads the shared catalog through the hook; a direct mock keeps server rendering possible.
vi.mock('../client/useCatalog.ts', () => ({ useCatalog: () => ({ catalog: state.catalog }) }));

// i18n writes to document.documentElement at import time, before any hook runs.
vi.hoisted(() => vi.stubGlobal('document', { documentElement: { lang: '' }, cookie: '' }));

beforeEach(() => {
  vi.stubGlobal('document', { documentElement: { lang: '' }, cookie: '' });
  vi.stubGlobal('window', new EventTarget());
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: vi.fn() });
  setLang('ru');
});

const snapshot: WorkspaceSnapshot = { projectName: 'Срез', source: 'sandbox', writable: true, editMode: 'sandbox',
  iteration: { number: 1, goal: '', start: '2026-11-16' } };

function pendingCard(id: string): CatalogCard {
  return { id, title: id, kind: 'task', path: `cards/${id}.md`, version: null, state: 'started', owner: null,
    markdown: '', sourceHash: 'hash', range: null, deckId: null, trackIds: [], parentId: null,
    decisions: [{ index: 0, question: 'Вопрос?', answer: 'Так.', by: 'maya', date: '2026-11-16', target: null, applied: null }] };
}

function withPendingCards(count: number): void {
  state.catalog = { rootIdentity: 'root', documents: [], spaces: [], decks: [], tracks: [], warnings: [],
    formatLanguage: 'ru', manifestHash: 'hash', configured: true, indexedAt: '',
    cards: Array.from({ length: count }, (_, index) => pendingCard(`card-${index}`)) };
}

function hiddenLabel(): string {
  return renderToStaticMarkup(<DecisionCount snapshot={snapshot} refreshKey={0} trigger />);
}

it('agrees the hidden Russian count label with the number of pending decisions', () => {
  withPendingCards(1);
  expect(hiddenLabel()).toContain('Решение к внесению: 1');
  withPendingCards(3);
  expect(hiddenLabel()).toContain('Решения к внесению: 3');
  withPendingCards(5);
  expect(hiddenLabel()).toContain('Решений к внесению: 5');
});
