import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { CatalogCard } from '../src/catalog-contracts.ts';
import { openDependencies } from '../src/dependency-contracts.ts';
import { subCardVisualState } from '../client/sub-card-state.ts';

vi.hoisted(() => vi.stubGlobal('document', { documentElement: { lang: '' }, cookie: '' }));
beforeEach(() => {
  vi.stubGlobal('document', { documentElement: { lang: '' }, cookie: '' });
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: vi.fn() });
});
afterEach(() => vi.unstubAllGlobals());

const base: CatalogCard = { id: 'card:task', kind: 'task', title: 'Task', path: 'cards/task.md', version: null,
  state: 'not-started', owner: null, markdown: '', sourceHash: 'hash', range: null, deckId: null, trackIds: [], parentId: null };
const cardsById = (...cards: CatalogCard[]) => new Map(cards.map(card => [card.id, card]));

it('hidden dependencies do not block, matching openDependencies', () => {
  const dependsOnIt = { ...base, dependsOn: ['card:dep'] };
  expect(subCardVisualState(dependsOnIt, cardsById({ ...base, id: 'card:dep', state: 'started', archived: true }))).toBe('planned');
  expect(subCardVisualState(dependsOnIt, cardsById({ ...base, id: 'card:dep', state: 'started', deleted: true }))).toBe('planned');
  expect(subCardVisualState(dependsOnIt, cardsById({ ...base, id: 'card:dep', state: 'done' }))).toBe('planned');
});

it('an unknown dependency id does not block, matching openDependencies', () => {
  // 2026-11-22: the catalog cannot show a link to a missing card, so it stays context rather than a block.
  const dependsOnMissing = { ...base, dependsOn: ['card:missing'] };
  expect(openDependencies(dependsOnMissing.dependsOn, new Map())).toEqual([]);
  expect(subCardVisualState(dependsOnMissing, new Map())).toBe('planned');
});

it('a visible open dependency blocks and done never blocks', () => {
  expect(subCardVisualState({ ...base, dependsOn: ['card:dep'] }, cardsById({ ...base, id: 'card:dep', state: 'review' }))).toBe('blocked');
  expect(subCardVisualState({ ...base, state: 'done', dependsOn: ['card:dep'] }, cardsById({ ...base, id: 'card:dep', state: 'review' }))).toBe('accepted');
});
