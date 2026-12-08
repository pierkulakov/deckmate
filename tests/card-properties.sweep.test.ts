import { expect, it } from 'vitest';
import type { CatalogCard } from '../src/catalog-contracts.ts';
import { patchLegacyCardStates } from '../server/card-properties.ts';

const card = (version: string, fields: Partial<CatalogCard> = {}): CatalogCard => ({
  id: `task:features/sound.md#${version}`, kind: 'task', path: 'features/sound.md', version,
  title: version, state: 'not-started', owner: null, markdown: '', sourceHash: 'hash', range: null,
  deckId: null, trackIds: [], parentId: null, ...fields,
});
const date = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Moscow' }).format(new Date());

it('patches every selected slice of one document back to front without touching bodies', () => {
  const bytes = Buffer.from('# Звук\n## 1 — Раздел\n### 1.0 Первая\nТело первой.\n### 1.1 Вторая (обсуждаем)\nТело второй.\n');
  const next = patchLegacyCardStates(bytes, [card('1.0'), card('1.1', { state: 'discussing' })], 'done').toString('utf8');
  expect(next).toBe(`# Звук\n## 1 — Раздел\n### ✅ 1.0 Первая (принято ${date()})\nТело первой.\n### ✅ 1.1 Вторая (принято ${date()})\nТело второй.\n`);
});

it('skips slices already in the target state and keeps their recorded acceptance date', () => {
  const bytes = Buffer.from('# Звук\n## 1 — Раздел\n### 1.0 Первая\nТело первой.\n### ✅ 1.1 Вторая (принято 2020-01-01)\nТело второй.\n');
  const next = patchLegacyCardStates(bytes, [card('1.0'), card('1.1', { state: 'done' })], 'done');
  const text = next.toString('utf8');
  expect(text).toContain(`### ✅ 1.0 Первая (принято ${date()})`);
  expect(text).toContain('### ✅ 1.1 Вторая (принято 2020-01-01)');
  expect(text).not.toContain(date() + ')\nТело второй');
});

it('writes the project language words and strips an explicit not-started mark', () => {
  const bytes = Buffer.from('## 1 — Section\n### 1.0 Fire (not-started)\nBody\n');
  const started = patchLegacyCardStates(bytes, [card('1.0')], 'in-iteration', 7, 'en').toString('utf8');
  expect(started).toContain('### 1.0 Fire (in-iteration 7)');
  const cleared = patchLegacyCardStates(Buffer.from(started), [card('1.0', { state: 'in-iteration' })], 'not-started', 0, 'en');
  expect(cleared.toString('utf8')).toContain('### 1.0 Fire\n');
});

it('preserves CR-only line endings while replacing the heading', () => {
  const bytes = Buffer.from('# Звук\r## 1 — Раздел\r### 1.0 Fire (review)\rBody\r');
  const next = patchLegacyCardStates(bytes, [card('1.0', { state: 'review' })], 'not-started');
  expect(next.toString('utf8')).toBe('# Звук\r## 1 — Раздел\r### 1.0 Fire\rBody\r');
});

it('rejects non-task cards, non-mechanic paths, missing versions and mixed paths', () => {
  const bytes = Buffer.from('# Звук\n## 1 — Раздел\n### 1.0 Fire\nBody\n');
  for (const candidates of [
    [card('1.0', { kind: 'doc' })],
    [card('1.0', { path: 'docs/sound.md' })],
    [{ ...card('1.0'), version: null } as CatalogCard],
    [card('1.0'), card('1.1', { path: 'features/other.md' })],
  ]) {
    expect(() => patchLegacyCardStates(bytes, candidates, 'done')).toThrow('State belongs to a Task in a mechanic file');
  }
});
