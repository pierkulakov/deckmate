import { afterEach, expect, it, vi } from 'vitest';
import { randomUUID } from 'node:crypto';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { tmpdir } from 'node:os';
import { emptyManifest, renderCatalogManifest } from '../server/catalog.ts';
import { createManagedMarkdown } from '../server/native-cards.ts';
import { prepareCardOptionsPatch, readCardOptions } from '../server/card-options.ts';
import { carryOverExpiredRuns } from '../server/runs.ts';

const roots: string[] = [];
afterEach(async () => {
  vi.restoreAllMocks();
  vi.useRealTimers();
  for (const root of roots.splice(0)) {
    if (path.dirname(path.resolve(root)) !== path.resolve(tmpdir()) || !path.basename(root).startsWith('deckmate-runs-sweep-')) throw new Error('Unsafe fixture cleanup');
    await rm(root, { recursive: true, force: true });
  }
});

async function legacyFixture(runs: Buffer) {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-11-05T12:00:00Z'));
  const root = await mkdtemp(path.join(tmpdir(), 'deckmate-runs-sweep-'));
  roots.push(root);
  await mkdir(path.join(root, 'tasks'));
  await writeFile(path.join(root, 'tasks/deckmate.md'), renderCatalogManifest(emptyManifest()));
  await writeFile(path.join(root, 'tasks/deckmate-runs.md'), runs);
  const id = randomUUID();
  await createManagedMarkdown(root, `cards/${id}.md`, { deckmate: 'card', schema: 1, id, kind: 'task', title: 'в работе',
    state: 'started', owner: null, effort: 3, priority: 'high', deckId: null, trackIds: [], parentId: null }, 'Keep this Markdown byte-identical.\n');
  const current = await readCardOptions(root);
  await (await prepareCardOptionsPatch(root, current.hash, { ['card:' + id]: { run: 'old-1' } })).publish();
  return { root, card: 'card:' + id };
}

it('keeps expired work in place when the only standalone current Run is already finished', async () => {
  const runs = Buffer.from('---\n'
    + 'schema: 1\n'
    + 'runs:\n'
    + '  - {id: old-1, number: 1, start: 2026-10-01, end: 2026-10-07, goal: First}\n'
    + '  - {id: old-2, number: 2, start: 2026-11-02, end: 2026-11-08, goal: Current, finishedAt: "2026-11-03T00:00:00.000Z"}\n'
    + '---\nOriginal body.\n');
  const { root, card } = await legacyFixture(runs);
  const outcome = await carryOverExpiredRuns(root);
  expect(outcome.movedCount).toBe(0);
  expect(outcome.blocked).toContain('Run 1 (ended 2026-10-07)');
  expect((await readCardOptions(root)).options[card].run).toBe('old-1');
});

it('still carries into a current standalone Run without finishedAt', async () => {
  const runs = Buffer.from('---\n'
    + 'schema: 1\n'
    + 'runs:\n'
    + '  - {id: old-1, number: 1, start: 2026-10-01, end: 2026-10-07, goal: First}\n'
    + '  - {id: old-2, number: 2, start: 2026-11-02, end: 2026-11-08, goal: Current}\n'
    + '---\nOriginal body.\n');
  const { root, card } = await legacyFixture(runs);
  const outcome = await carryOverExpiredRuns(root);
  expect(outcome.blocked).toBeNull();
  expect(outcome.movedCount).toBe(1);
  expect((await readCardOptions(root)).options[card].run).toBe('old-2');
});
