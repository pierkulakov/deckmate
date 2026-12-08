import { lstat, readdir } from 'node:fs/promises';
import path from 'node:path';
import { defineText, serverText } from './i18n.ts';
import { packagePath } from './package-path.ts';

// 2026-11-16: demo and template creation surface these failures in the CLI and server log, so they follow defineText.
const messages = defineText({
  invalidName: (name: string) => `Invalid artwork name: ${name}`,
  missing: (name: string) => `Missing bundled artwork: ${name}.webp. Build Deckmate first.`,
}, {
  invalidName: (name: string) => `Недопустимое имя иллюстрации: ${name}`,
  missing: (name: string) => `В сборке нет иллюстрации ${name}.webp. Сначала соберите Deckmate.`,
});

/** 2026-11-05: demos and project templates share the source/packaged artwork lookup. */
export async function bundledDeckArt(name: string): Promise<string> {
  if (!/^[a-z0-9-]{1,40}$/u.test(name)) throw new Error(serverText(messages).invalidName(name));
  const original = packagePath('assets', 'deck-art', `${name}.webp`);
  try { if ((await lstat(original)).isFile()) return original; }
  catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error; }
  const directory = packagePath('dist', 'client', 'assets');
  const files = await readdir(directory).catch((error: NodeJS.ErrnoException) => {
    if (error.code === 'ENOENT') return [];
    throw error;
  });
  const filename = files.sort().find(candidate => candidate.startsWith(name + '-') && candidate.endsWith('.webp'));
  if (!filename) throw new Error(serverText(messages).missing(name));
  return path.join(directory, filename);
}
