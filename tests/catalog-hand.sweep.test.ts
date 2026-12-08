import { expect, it } from 'vitest';
import type { CatalogCard, CatalogMember } from '../src/catalog-contracts.ts';
import { getCatalogHands, isoWeekStart, splitDueCards } from '../src/catalog-hand.ts';

const member: CatalogMember = { id: 'kimi', label: 'Kimi', kind: 'agent', aliases: [] };

function card(id: string, options: Partial<CatalogCard> = {}): CatalogCard {
  return { id, kind: 'task', title: id, path: `cards/${id}.md`, version: null, state: 'not-started', owner: null,
    markdown: '', sourceHash: 'hash', range: null, deckId: null, trackIds: [], parentId: null, ...options };
}

it('sorts a Hand by saved slots and keeps invalid or missing slots last in catalog order', () => {
  const hands = getCatalogHands({ members: [member], cards: [
    card('unslotted-first', { handMemberIds: ['kimi'] }),
    card('slotted-1', { handMemberIds: ['kimi'], handOrder: { kimi: 1 } }),
    card('slotted-0', { handMemberIds: ['kimi'], handOrder: { kimi: 0 } }),
    card('negative', { handMemberIds: ['kimi'], handOrder: { kimi: -3 } }),
    card('unslotted-second', { handMemberIds: ['kimi'] }),
    card('fractional', { handMemberIds: ['kimi'], handOrder: { kimi: 0.5 } }),
    card('other-member-slot', { handMemberIds: ['kimi'], handOrder: { pavel: 0 } }),
  ] });
  expect(hands[0].cards.map(item => item.id)).toEqual(['slotted-0', 'slotted-1', 'unslotted-first', 'negative', 'unslotted-second', 'fractional', 'other-member-slot']);
});

it('computes Mondays across year boundaries and honors the week offset', () => {
  expect(isoWeekStart(0, new Date(2027, 0, 1))).toBe('2026-12-28'); // Friday falls back to the previous year's Monday
  expect(isoWeekStart(0, new Date(2026, 0, 1))).toBe('2025-12-29'); // Thursday, ISO week 1 of 2026
  expect(isoWeekStart(0, new Date(2026, 10, 15))).toBe('2026-11-09'); // Sunday belongs to the past week
  expect(isoWeekStart(1, new Date(2026, 0, 1))).toBe('2025-12-22');
});

it('ends Due soon on the fifth workday, counting across weekends and year boundaries', () => {
  const owner = { ...member, label: 'Kimi' };
  const byDue = (...dueDates: string[]) => dueDates.map((due, index) => card(`card-${index}`, { dueDate: due, owner: owner.label }));
  // Friday: the next Mon–Fri are the five workdays; the following Saturday and Monday are Due later.
  const friday = splitDueCards(byDue('2026-11-19', '2026-11-20', '2026-11-21', '2026-11-23', '2026-11-28'), owner, '2026-11-13');
  expect([friday.soon.map(item => item.dueDate), friday.later.map(item => item.dueDate)])
    .toEqual([['2026-11-19', '2026-11-20'], ['2026-11-21', '2026-11-23', '2026-11-28']]);
  // New Year holidays are not workdays off in the workday count; Jan 1 is a Friday in 2027.
  const newYear = splitDueCards(byDue('2027-01-06', '2027-01-07', '2027-01-08'), owner, '2026-12-31');
  expect([newYear.soon.map(item => item.dueDate), newYear.later.map(item => item.dueDate)])
    .toEqual([['2027-01-06', '2027-01-07'], ['2027-01-08']]);
});
