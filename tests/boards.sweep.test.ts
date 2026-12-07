import { afterEach, expect, it } from 'vitest';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, rm } from 'node:fs/promises';
import path from 'node:path';
import { tmpdir } from 'node:os';
import { Boards } from '../server/boards.ts';
import type { ServerConfig } from '../server/config.ts';
import type { BoardDocument, BoardScene } from '../src/board-contracts.ts';
import type { DataSource } from '../src/workspace-contracts.ts';

const execute = promisify(execFile);
const roots: string[] = [];
const empty: BoardScene = { type: 'excalidraw', version: 2, elements: [], appState: {}, files: {} };

async function fixture() {
  const root = await mkdtemp(path.join(tmpdir(), 'deckmate-boards-sweep-'));
  roots.push(root);
  await execute('git', ['init', '-b', 'deckmate/sandbox', root], { windowsHide: true });
  const config: ServerConfig = { editMode: 'sandbox', dataRoot: root, writeRoot: root, projectName: 'Fixture', port: 4317, python: 'python' };
  return { root, boards: new Boards(config), config };
}

afterEach(async () => {
  for (const root of roots.splice(0)) {
    if (!path.basename(root).startsWith('deckmate-boards-sweep-') || path.dirname(root) !== tmpdir().replace(/[\\/]$/u, '')) throw new Error('Unsafe fixture cleanup');
    await rm(root, { recursive: true, force: true });
  }
});

// Deletes the file of every entry after the first, reproducing a manual delete between readdir and read.
class VanishingBoards extends Boards {
  private listedOne = false;
  constructor(config: ServerConfig, private readonly projectRoot: string) { super(config); }
  override async read(source: DataSource, id: string): Promise<BoardDocument> {
    if (this.listedOne) await rm(path.join(this.projectRoot, 'boards', `${id}.excalidraw`));
    this.listedOne = true;
    return await super.read(source, id);
  }
}

it('keeps listing boards when one file vanishes between readdir and read', async () => {
  const { root, boards, config } = await fixture();
  await boards.save('sandbox', { title: 'First', hash: '', scene: empty });
  await boards.save('sandbox', { title: 'Second', hash: '', scene: empty });
  const listed = await new VanishingBoards(config, root).list('sandbox');
  expect(listed).toHaveLength(1);
});
