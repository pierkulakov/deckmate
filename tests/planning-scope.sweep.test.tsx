import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import type { CatalogCard, CatalogView, RunRecord } from '../src/catalog-contracts.ts';
import type { WorkspaceSnapshot } from '../src/workspace-contracts.ts';
import { PlanningProgress } from '../client/components/PlanningScope.tsx';
import { PlanningStats } from '../client/components/PlanningStats.tsx';
import { Hand } from '../client/components/Hand.tsx';
import { setLang } from '../client/i18n.ts';
import { localIsoDate } from '../src/catalog-hand.ts';

vi.hoisted(() => {
  vi.stubGlobal('document', { documentElement: { lang: '' }, cookie: '' });
  vi.stubGlobal('localStorage', { getItem: () => null });
});
vi.mock('../client/useCatalog.ts', () => ({
  useCatalog: () => ({ catalog, error: null, pending: false, edit: vi.fn(), refresh: vi.fn() }),
}));

const emptyCatalog: CatalogView = {
  rootIdentity: 'planning-sweep', formatLanguage: 'en', manifestHash: 'manifest', configured: true, indexedAt: '',
  documents: [], cards: [], spaces: [], decks: [], tracks: [], warnings: [], runs: [], milestones: [], members: [],
};
let catalog: CatalogView = emptyCatalog;
const snapshot: WorkspaceSnapshot = {
  projectName: 'Sweep', source: 'sandbox', writable: true, editMode: 'direct',
  iteration: { number: 1, goal: '', start: '' },
};

beforeEach(() => {
  catalog = emptyCatalog;
  vi.stubGlobal('document', { documentElement: { lang: '' }, cookie: '' });
  vi.stubGlobal('window', Object.assign(new EventTarget(), { matchMedia: () => ({ matches: false }) }));
  vi.stubGlobal('location', new URL('http://localhost/'));
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: vi.fn() });
});
afterEach(() => vi.unstubAllGlobals());

function card(overrides: Partial<CatalogCard>): CatalogCard {
  return { id: 'card:test', kind: 'task', title: 'A card', path: 'cards/test.md', version: null,
    state: 'not-started', owner: null, markdown: '', sourceHash: 'hash', range: null,
    deckId: null, trackIds: [], parentId: null, ...overrides };
}

it('PlanningProgress counts only active tasks, matching its metrics-based label', () => {
  setLang('en');
  const cards = [
    card({ id: 'done', state: 'done' }),
    card({ id: 'started', state: 'started' }),
    card({ id: 'archived', state: 'done', archived: true }),
    card({ id: 'trashed', state: 'done', deleted: true }),
  ];
  const html = renderToStaticMarkup(<PlanningProgress cards={cards} />);
  expect(html).toContain('aria-label="1 of 2 tasks done"');
  // Archived and trashed tasks must not stretch the segments past the counted total.
  expect(html.match(/width:\d+(?:\.\d+)?%/gu)).toHaveLength(2);
  expect(html.match(/width:50%/gu)).toHaveLength(2);
});

it.each(['en', 'ru'] as const)('%s: PlanningStats formats fractional Effort through the shared formatter', lang => {
  setLang(lang);
  const run: RunRecord = { id: 'run-1', number: 1, start: '2020-01-01', end: '2099-12-31', goal: '' };
  const cards = [card({ id: 'accepted', state: 'done', effort: 2.5 }), card({ id: 'open', effort: 1.25 })];
  catalog = { ...emptyCatalog, runs: [run], cards };
  const html = renderToStaticMarkup(<PlanningStats cards={cards} catalog={catalog} run={run} />);
  expect(html).toContain(lang === 'en' ? '2.5 / 3.75' : '2,5 / 3,75');
});

it('ru: the Done pile tooltip names the week the same way as its visible chip', () => {
  setLang('ru');
  catalog = { ...emptyCatalog,
    members: [{ id: 'maya', label: 'Maya', kind: 'human', aliases: [] }],
    cards: [card({ id: 'accepted', state: 'done', doneAt: localIsoDate(), effort: 3, owner: 'Maya' })] };
  const html = renderToStaticMarkup(<Hand snapshot={snapshot} refreshKey={0} onOpenCard={() => undefined} onOpenMembers={() => undefined} />);
  expect(html).toContain('За неделю: карточек 1');
  expect(html).not.toContain('Неделя: карточек');
});
