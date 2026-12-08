import { CatalogError } from './catalog-error.ts';
import { defineText, serverText } from './i18n.ts';

const messages = defineText({
  conflict: (file: string | undefined, first: number, last: number) =>
    `${file ? `${file} contains an unfinished` : 'Unfinished'} git merge, lines ${first}–${last}; resolve the conflict and reload the project.`,
}, {
  conflict: (file: string | undefined, first: number, last: number) =>
    `${file ? `${file} содержит незавершённое` : 'Незавершённое'} слияние git, строки ${first}–${last}; разрешите конфликт и перечитайте проект.`,
});

export class GitMergeConflictError extends CatalogError {
  constructor(file: string | undefined, first: number, last: number) {
    // 2026-11-22: the board can show this project-relative diagnostic instead of the generic HTTP 500 message.
    super(422, serverText(messages).conflict(file, first, last));
  }
}

export function assertNoGitMergeConflict(text: string, file?: string, openingLimit = text.length): void {
  const blocks: { line: number; width: number; separated: boolean }[] = [];
  // 2026-11-22: a whole block distinguishes a conflict from a Markdown setext underline.
  // The closing marker may follow the first YAML delimiter if a conflict spans that delimiter.
  for (let offset = 0, line = 1; offset < text.length && (offset < openingLimit || blocks.length); line++) {
    const next = text.indexOf('\n', offset);
    const end = next === -1 ? text.length : next;
    const start = offset === 0 && text.startsWith('\uFEFF') ? 1 : offset;
    const mark = /^(?:(<{7,}|>{7,})(?:[ \t][^\r\n]*)?|(={7,})[ \t]*)\r?$/u.exec(text.slice(start, end));
    if (mark) {
      const marker = mark[1] ?? mark[2];
      const block = blocks.at(-1);
      if (marker[0] === '<') {
        if (offset < openingLimit) blocks.push({ line, width: marker.length, separated: false });
      } else if (block?.width === marker.length) {
        if (marker[0] === '=') block.separated = true;
        else if (block.separated) throw new GitMergeConflictError(file, block.line, line);
        else blocks.pop();
      }
    }
    offset = end + 1;
  }
}
