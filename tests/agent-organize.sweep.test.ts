import { afterEach, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { emptyManifest, readProjectCatalog, renderCatalogManifest } from '../server/catalog.ts';
import { createManagedMarkdown } from '../server/native-cards.ts';
import { organizeAgentCards } from '../server/agent-organize.ts';
import type { ServerConfig } from '../server/config.ts';

const roots: string[] = [];

afterEach(async () => {
  for (const root of roots.splice(0)) {
    const relative = path.relative(path.resolve(tmpdir()), path.resolve(root));
    if (!relative || relative.startsWith('..') || path.isAbsolute(relative)
      || !path.basename(root).startsWith('deckmate-organize-sweep-')) {
      throw new Error('Unexpected organize sweep fixture cleanup target');
    }
    await rm(root, { recursive: true, force: true });
  }
});

async function native(root: string, kind: 'hero' | 'task', title: string, deckId: string | null, parentId: string | null): Promise<string> {
  const id = randomUUID();
  await createManagedMarkdown(root, `cards/${id}.md`, { deckmate: 'card', schema: 1, id, kind, title,
    state: kind === 'task' ? 'not-started' : null, owner: null, deckId, trackIds: [], parentId }, 'Body.\n');
  return `card:${id}`;
}

// 2026-11-16: the fallback for discipline work must reuse the deck where the hero's Tasks already live,
// including a Mixed deck, which is a valid discipline home alongside a Task deck.
it('places new discipline work in the hero\u2019s existing Task or Mixed work deck', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'deckmate-organize-sweep-'));
  roots.push(root);
  await mkdir(path.join(root, 'tasks'), { recursive: true });
  const manifest = emptyManifest();
  manifest.formatLanguage = 'en';
  manifest.spaces.push({ id: 'work', title: 'Work' });
  manifest.decks.push(
    { id: 'studio', spaceId: 'work', title: 'Studio work', kind: 'mixed', description: '', icon: 'box', color: '#111111' },
    { id: 'tasksone', spaceId: 'work', title: 'Task deck one', kind: 'task', description: '', icon: 'box', color: '#222222' },
  );
  await writeFile(path.join(root, 'tasks/deckmate.md'), renderCatalogManifest(manifest));
  const lighthouse = await native(root, 'hero', 'Lighthouse', null, null);
  await native(root, 'task', 'Paint the lighthouse', 'studio', lighthouse);
  const ferry = await native(root, 'hero', 'Ferry landing', null, null);
  await native(root, 'task', 'Polish the ferry arrival', 'tasksone', ferry);
  const config: ServerConfig = { editMode: 'direct', dataRoot: root, writeRoot: root, projectName: 'Sweep', port: 4399, python: 'python' };
  const catalog = await readProjectCatalog(root);

  const inMixed = await organizeAgentCards({ config, source: 'sandbox', root }, catalog, { about: 'animate the lighthouse beam' });
  expect(inMixed).toMatchObject({ mode: 'placement', card: 'subcard', deck: 'Studio work', deckId: 'studio' });

  const inTask = await organizeAgentCards({ config, source: 'sandbox', root }, catalog, { about: 'animate the ferry arrival' });
  expect(inTask).toMatchObject({ mode: 'placement', card: 'subcard', deck: 'Task deck one', deckId: 'tasksone' });
});
