import { expect, it } from 'vitest';
import type { CatalogCard, ProjectCatalog } from '../src/catalog-contracts.ts';
import { validateCardFamily } from '../server/card-family.ts';

const card = (id: string, fields: Partial<CatalogCard> = {}): CatalogCard => ({
  id, kind: 'task', path: `features/${id}.md`, version: null, title: id, state: 'not-started', owner: null,
  markdown: '', sourceHash: 'hash', range: null, deckId: null, trackIds: [], parentId: null, ...fields,
});
const hero = (id: string, fields: Partial<CatalogCard> = {}): CatalogCard => card(id, { kind: 'hero', ...fields });
const family = (...cards: CatalogCard[]): Pick<ProjectCatalog, 'cards'> => ({ cards });
const journey = { journeyId: 'pipeline', version: 1, stepId: 'sfx', instanceId: 'one' };

it('accepts Task and Doc children under an active Hero or Doc parent and returns the parent', () => {
  const parent = hero('hero:1');
  const task = card('task:1');
  const doc = card('doc:1', { kind: 'doc' });
  expect(validateCardFamily(family(parent, task, doc), [task, doc], parent.id)).toBe(parent);
  const docParent = card('doc:2', { kind: 'doc' });
  expect(validateCardFamily(family(docParent, task), [task], docParent.id)).toBe(docParent);
});

it('detaching skips parent checks even when the child heads its own family', () => {
  const parent = hero('hero:1');
  const child = card('task:1', { parentId: parent.id });
  const descendant = card('task:2', { parentId: child.id });
  expect(validateCardFamily(family(parent, child, descendant), [child], null)).toBeUndefined();
});

it('rejects wrong child kinds and missing, wrong-kind or inactive parents', () => {
  const parent = hero('hero:1');
  expect(() => validateCardFamily(family(parent), [hero('hero:2')], parent.id)).toThrow('A Sub Card must be a Task or Doc.');
  expect(() => validateCardFamily(family(parent), [card('task:1')], 'missing:1')).toThrow('The parent must be an existing Hero or Doc.');
  expect(() => validateCardFamily(family(parent, card('task:1')), [card('task:1')], card('task:1').id)).toThrow('The parent must be an existing Hero or Doc.');
  const archived = hero('hero:2', { archived: true });
  expect(() => validateCardFamily(family(archived), [card('task:1')], archived.id)).toThrow('The parent is in Archive or Trash.');
});

it('rejects inactive children and journey children moving away from their Journey parent', () => {
  const parent = hero('hero:1');
  expect(() => validateCardFamily(family(parent), [card('task:1', { deleted: true })], parent.id)).toThrow('Restore the card from Archive or Trash first.');
  const step = card('task:1', { parentId: parent.id, journey });
  expect(validateCardFamily(family(parent, step), [step], parent.id)).toBe(parent);
  const other = hero('hero:2');
  expect(() => validateCardFamily(family(parent, other, step), [step], other.id)).toThrow('separately from its Journey');
  expect(() => validateCardFamily(family(parent, step), [step], null)).toThrow('separately from its Journey');
});

it('rejects nesting through descendants and cycles through the selection', () => {
  const parent = hero('hero:1');
  const child = card('task:2');
  // Descendants keep the would-be child a parent, even while deleted; restoring must not introduce nesting.
  const descendant = card('task:3', { parentId: child.id, deleted: true });
  expect(() => validateCardFamily(family(parent, child, descendant), [child], parent.id)).toThrow('cannot become a Sub Card');
  const subDoc = card('doc:1', { kind: 'doc', parentId: parent.id });
  expect(() => validateCardFamily(family(parent, subDoc, child), [child], subDoc.id)).toThrow('Nested families and cycles are not allowed');
  // Doc parents make the self-parenting clause reachable: the same Doc is both parent and selected child.
  const docParent = card('doc:2', { kind: 'doc' });
  expect(() => validateCardFamily(family(docParent, card('task:9')), [docParent, card('task:9')], docParent.id)).toThrow('Nested families and cycles are not allowed');
});
