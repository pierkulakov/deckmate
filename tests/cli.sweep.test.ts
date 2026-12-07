import { afterEach, expect, it, vi } from 'vitest';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { runCli } from '../server/cli.ts';

// 2026-11-16: the sweep moved the CLI's own user-facing lines into defineText; this keeps the wiring intact.
const directories: string[] = [];

afterEach(async () => {
  vi.unstubAllEnvs();
  for (const directory of directories.splice(0)) {
    if (path.dirname(directory) !== path.resolve(tmpdir()) || !path.basename(directory).startsWith('deckmate-cli-sweep-')) {
      throw new Error('Unexpected cli-sweep cleanup target.');
    }
    await rm(directory, { recursive: true, force: true });
  }
});

it('reports --data naming a file through the module messages', async () => {
  for (const name of Object.keys(process.env)) if (/^(?:DECKMATE|FREETION)_/u.test(name)) vi.stubEnv(name, undefined);
  const directory = await mkdtemp(path.join(tmpdir(), 'deckmate-cli-sweep-'));
  directories.push(directory);
  const target = path.join(directory, 'not-a-project.md');
  await writeFile(target, 'text');
  await expect(runCli(['--data', target, '--no-open'])).rejects.toThrow('--data must name a directory.');
});
