import { readFileSync, readdirSync } from 'node:fs';
import { expect, it } from 'vitest';

/** Source lines of one folder that match any pattern, each as its file and the line. */
function matchingLines(folder: string, patterns: RegExp[], keep: (line: string) => boolean = () => true): string[] {
  const root = new URL(`../${folder}/`, import.meta.url);
  return readdirSync(root, { recursive: true }).filter((path): path is string => typeof path === 'string' && /\.tsx?$/u.test(path))
    .flatMap(path => readFileSync(new URL(path.replaceAll('\\', '/'), root), 'utf8').split('\n')
      .filter(line => keep(line) && patterns.some(pattern => pattern.test(line))).map(line => `${folder}/${path}: ${line.trim()}`));
}

// 2026-12-07: Hand and Sub Card keep their product names in Russian server messages, as they do in the client.
// The instrumental plural of the Russian word for a hand ("by hand") is ordinary speech, not the Hand, and is not matched.
it('keeps Hand and Sub Card as product names in Russian server messages', () => {
  const translatedNames = [/(?<![а-яё])рук(?:а|и|у|е|ой|ах|ам)(?![а-яё])/iu, /подкарточ/iu];
  // A retired journal spelling that maps onto its current label is read from old files, never shown.
  const notRetiredSpelling = (line: string) => !/:\s*messages\.ru\.\w+,\s*$/u.test(line);
  expect(matchingLines('server', translatedNames, notRetiredSpelling)).toEqual([]);
});

// 2026-12-07: messages name what the screen shows: the test copy, Hero Cards and Doc Cards, an error message in Decks.
it('uses the interface vocabulary instead of internal or hyphenated names', () => {
  const retired = [/catalog message|сообщение каталога/iu, /\b(?:in|в) sandbox\b/iu, /(?:Hero|Doc|Task)-карточ/u];
  expect(['client', 'server', 'src'].flatMap(folder => matchingLines(folder, retired))).toEqual([]);
});
