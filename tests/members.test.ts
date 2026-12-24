import { expect, it } from 'vitest';
import { memberIdForOwner, resolveMember } from '../src/members.ts';
import type { CatalogMember } from '../src/catalog-contracts.ts';

const members: CatalogMember[] = [
  { id: 'glm', label: 'GLM', kind: 'agent', aliases: [] },
  { id: 'kimi', label: 'Kimi', kind: 'agent', aliases: [] },
  { id: 'pavel', label: 'Павел', kind: 'human', aliases: ['Паша'] },
  { id: 'opus', label: 'Opus', kind: 'agent', aliases: [] },
];
it('recognizes explicit leading participants without treating notes or generic agent brands as models', () => {
  expect(resolveMember('GLM по ТЗ, приём — Claude', members)).toBe('GLM');
  expect(resolveMember(' kimi · около 1 ч ', members)).toBe('Kimi');
  expect(resolveMember('Паша — приёмка', members)).toBe('Павел');
  for (const value of ['в main 13da, GLM', ', после итерации 1', 'Claude, ревью', 'Codex по слову Павла', 'GLM-C', null]) {
    expect(resolveMember(value, members), value ?? 'null').toBe(null);
  }
  expect(resolveMember('GLM', [])).toBe(null);
});

it('accepts a whole registry ID after labels and aliases', () => {
  const roster: CatalogMember[] = [...members, { id: 'builder', label: 'Build Agent', kind: 'agent', aliases: [] },
    { id: 'lead', label: 'Maya Chen', kind: 'human', aliases: ['Maya'] }];
  expect(resolveMember('builder', roster)).toBe('Build Agent');
  expect(resolveMember(' Builder ', roster)).toBe('Build Agent');
  expect(memberIdForOwner('builder', roster)).toBe('builder');
  // An ID is not a name to look for in a note.
  for (const note of ['builder, after review', 'builder-2', 'ask builder']) expect(resolveMember(note, roster), note).toBe(null);
  // A stored label or alias keeps naming its own member when another member's ID reads the same.
  expect(resolveMember('Maya', [...roster, { id: 'maya', label: 'Second', kind: 'human', aliases: [] }])).toBe('Maya Chen');
});

it('prefers a whole name over a shorter one it starts with', () => {
  const roster: CatalogMember[] = [{ id: 'build', label: 'Build', kind: 'agent', aliases: [] },
    { id: 'builder', label: 'Build Agent', kind: 'agent', aliases: [] }];
  // The label written for an ID must read back as the same member: the ban on accepting one's own work relies on it.
  for (const owner of ['builder', 'Build Agent']) expect(memberIdForOwner(owner, roster), owner).toBe('builder');
  expect(resolveMember('Build, after review', roster)).toBe('Build');
});
