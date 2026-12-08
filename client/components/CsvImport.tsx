import { defineText, formatNumber, locale, russianPlural, textNow, useLang, useText } from '../i18n.ts';
import { kindLabel, priorityLabel, stateLabel } from '../locales/common.ts';
import { Fragment, useEffect, useId, useMemo, useRef, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { FileUp, LoaderCircle, RotateCcw } from 'lucide-react';
import { deckAcceptsCard, type CardPriority, type CatalogImportReport, type CatalogImportRow, type CatalogView } from '../../src/catalog-contracts.ts';
import { resolveReference } from '../../src/references.ts';
import { resolveMember } from '../../src/members.ts';
import { readCardState } from '../../src/format-vocabulary.ts';
import type { WorkspaceSnapshot } from '../../src/workspace-contracts.ts';
import { useCatalog } from '../useCatalog.ts';
import { actorHeaders } from '../current-member.ts';
import { failureMessage } from '../failure-message.ts';
import { moveFocus } from '../focus.ts';
import { DialogCloseButton, DialogHeader } from './ui/dialog-header.tsx';
import { Button } from './ui/button.tsx';
import { HeldWhileClosing } from './ui/held-while-closing.tsx';
import { CardTags } from './CardTags.tsx';
import { EffortIcon } from './EffortIcon.tsx';
import { PriorityIcon } from './PriorityIcon.tsx';
import { useSelectEscapeGuard } from '../select-escape.ts';
import '../csv-import.css';

const text = defineText({
  reference: "Reference — check for existing cards",
  id: "ID — reused",
  title: "Title",
  kind: "Card type",
  state: "State",
  tags: "Tags",
  content: "Markdown — card content",
  ignored: "skipped",
  titleMissing: "no title: add a Title column or Markdown content",
  titleLong: "title exceeds 1,000 characters",
  contentLong: "content exceeds 200,000 characters",
  ownerLong: "owner exceeds 120 characters",
  ownerNotMember: (owner: string) => `owner “${owner}” is not a project member; imported as plain text`,
  taskState: "only Task Cards have a state",
  tagsLimit: "up to 100 tags of 80 characters each",
  existing: "card already in project",
  invalidId: "ID must be card:<uuid> — only new cards can be imported",
  duplicate: "same row appears earlier in the file",
  statusNew: "new",
  statusKnown: "in project",
  statusSkip: "skipped",
  statusError: "error",
  catalogLoading: "Catalog is still loading — select the file again.",
  noHeaders: "The file has no header row. Add column headers and choose the file again.",
  headerOnly: "The file has headers but no card rows. Add a card row below the headers and choose the file again.",
  unclosedQuote: (line: string) => `A quotation mark opened on line ${line} is not closed. Fix the quotes and choose the file again.`,
  readFailed: "Could not read the file. Choose the file again.",
  reload: "Reload the page before importing.",
  changed: "Catalog files changed. Refreshing data — check the preview and click Import again.",
  importFailed: "Could not import CSV.",
  connectionFailed: "Could not connect to Deckmate.",
  heading: "Import CSV",
  description: "Uses the same columns as CSV export. Cards are created in the selected Deck after a preview. Importing the same file again does not create duplicates.",
  close: "Close import",
  readOnly: "This source is read-only. Switch to the test copy in the top bar to import cards there.",
  loading: "Opening catalog…",
  chooseFile: "Choose a CSV file",
  fileHelp: "Up to 10 MB and 5,000 rows; “;” or “,” delimiter, detected from the header. Columns match CSV export (Reference, ID, Title, Type, State, Owner, Effort, Priority, Tags, Markdown); Run, Milestone, Due date, Hero, Tracks, Hand and Deck are not imported.",
  fileColumns: "File columns",
  columns: "Columns",
  unused: "not used",
  conflicts: "Conflicting columns",
  conflictsHelp: "More than one column maps to the same card field. Keep one column per field, then choose the corrected file.",
  sourceColumn: (position: string, header: string) => `Column ${position}: “${header}”`,
  sample: (value: string) => `Example: ${value}`,
  emptyColumn: "No values",
  deck: "Deck for new cards",
  chooseDeck: "Choose a Deck",
  noDeck: "No Deck accepts these card types",
  deckInvalid: "The selected Deck does not accept every row type.",
  preview: "Row preview",
  type: "Type",
  status: "Status",
  noFile: "no file selected",
  otherFile: "Choose another file",
  done: "Done",
  import: "Import",
  importRows: (count: number, amount: string) => `Import ${amount} ${count === 1 ? 'row' : 'rows'}`,
  columnsUnused: (count: string) => `${count} not used`,
  issues: "Rows that will not be imported",
  resultIssues: "Skipped rows",
  issuesShown: (first: string, last: string, total: string) => `${first}–${last} of ${total}`,
  previous: "Previous",
  next: "Next",
  scrollHint: "Scroll the table horizontally to see all columns.",
  unknownPriority: (value: string) => `unknown priority “${value}”`,
  invalidEffort: (value: string) => `effort “${value}” is not a number`,
  unknownKind: (value: string) => `unknown type “${value}”`,
  unknownState: (value: string) => `unknown state “${value}”`,
  existingCard: (title: string) => `card already in project: ${title}`,
  ambiguousRef: (reference: string) => `reference ${reference} is ambiguous`,
  fileLarge: (size: string) => `File exceeds 10 MB (${size}).`,
  row: (number: string) => `row ${number}`,
  reportDeck: (deck: string) => `Deck: ${deck}`,
  result: (created: string, unchanged: string, skipped: string) => `Created ${created} · already present ${unchanged} · skipped ${skipped}`,
  fileSummary: (name: string, delimiter: string, count: string) => `File “${name}” · delimiter “${delimiter}” · data rows: ${count}`,
  rowLimit: (limit: string) => `The file exceeds ${limit} rows — reduce it or split the import.`,
  column: (index: string) => `column ${index}`,
  // 2026-11-10: the row counters are label + Geist Mono value pairs (client/surface.css .page-number), like the pulse.
  previewCount: (shown: string, total: string) => `first ${shown} of ${total}`,
  countNew: "Ready",
  countKnown: "in project",
  countSkip: "skipped",
  countError: "errors",
  toWriteLabel: "rows to process:",
  uiOwner: "Owner",
  uiEffort: "Effort",
  uiPriority: "Priority",
  uiState: "State"
}, {
  reference: "Reference — проверка на существование",
  id: "ID — переиспользуется",
  title: "Название",
  kind: "Тип карточки",
  state: "Состояние",
  tags: "Теги",
  content: "Markdown — текст карточки",
  ignored: "пропускается",
  titleMissing: "нет названия: нужен столбец Title или текст в Markdown",
  titleLong: "название длиннее 1000 символов",
  contentLong: "текст длиннее 200000 символов",
  ownerLong: "имя исполнителя длиннее 120 символов",
  ownerNotMember: (owner: string) => `исполнитель «${owner}» не участник проекта; имя сохранится как текст`,
  taskState: "состояние есть только у Task",
  tagsLimit: "теги — до 100 штук по 80 символов",
  existing: "карточка уже в проекте",
  invalidId: "ID не вида card:<uuid> — импортируются только новые карточки",
  duplicate: "повтор такой же строки выше в файле",
  statusNew: "новая",
  statusKnown: "есть в проекте",
  statusSkip: "пропуск",
  statusError: "ошибка",
  catalogLoading: "Каталог ещё загружается — повторите выбор файла.",
  noHeaders: "В файле нет строки заголовков. Добавьте заголовки столбцов и выберите файл снова.",
  headerOnly: "Заголовки прочитаны, строк с карточками нет. Добавьте строку под заголовками и выберите файл снова.",
  unclosedQuote: (line: string) => `Не закрыта кавычка, открытая в строке ${line}. Исправьте кавычки и выберите файл снова.`,
  readFailed: "Не удалось прочитать файл. Выберите файл снова.",
  reload: "Перезагрузите страницу перед импортом.",
  changed: "Каталог изменился в файлах. Обновляем данные — проверьте предпросмотр и нажмите «Импортировать» ещё раз.",
  importFailed: "Не удалось импортировать CSV.",
  connectionFailed: "Не удалось связаться с Deckmate.",
  heading: "Импорт CSV",
  description: "Столбцы — как у экспорта CSV. Карточки создаются в выбранной колоде; перед записью — предпросмотр. Повторный импорт того же файла дублей не создаёт.",
  close: "Закрыть импорт",
  readOnly: "Источник открыт только для чтения. Переключитесь на тестовую копию в верхней полосе — импорт сохраняет карточки туда.",
  loading: "Открываем каталог…",
  chooseFile: "Выберите CSV-файл",
  fileHelp: "До 10 МБ и 5000 строк; разделитель «;» или «,» — определяется по заголовку. Заголовки столбцов — как у экспорта CSV (Reference, ID, Title, Type, State, Owner, Effort, Priority, Tags, Markdown); Run, Milestone, Due date, Hero, Tracks, Hand и Deck из файла не переносятся.",
  fileColumns: "Столбцы файла",
  columns: "Столбцы",
  unused: "не используется",
  conflicts: "Конфликт столбцов",
  conflictsHelp: "Несколько столбцов соответствуют одному полю карточки. Оставьте по одному столбцу на поле и выберите исправленный файл.",
  sourceColumn: (position: string, header: string) => `Столбец ${position}: «${header}»`,
  sample: (value: string) => `Пример: ${value}`,
  emptyColumn: "Нет значений",
  deck: "Колода для новых карточек",
  chooseDeck: "Выберите колоду",
  noDeck: "Нет колоды под эти типы карточек",
  deckInvalid: "Выбранная колода не принимает все типы строк.",
  preview: "Предпросмотр строк",
  type: "Тип",
  status: "Статус",
  noFile: "файл не выбран",
  otherFile: "Другой файл",
  done: "Готово",
  import: "Импортировать",
  importRows: (count: number, amount: string) => `Импортировать ${amount} ${russianPlural(count, 'строку', 'строки', 'строк')}`,
  columnsUnused: (count: string) => `не используется: ${count}`,
  issues: "Строки, которые не будут импортированы",
  resultIssues: "Пропущенные строки",
  issuesShown: (first: string, last: string, total: string) => `${first}–${last} из ${total}`,
  previous: "Назад",
  next: "Далее",
  scrollHint: "Прокрутите таблицу по горизонтали, чтобы увидеть все столбцы.",
  unknownPriority: (value: string) => `неизвестный приоритет «${value}»`,
  invalidEffort: (value: string) => `оценка «${value}» — не число`,
  unknownKind: (value: string) => `неизвестный тип «${value}»`,
  unknownState: (value: string) => `неизвестное состояние «${value}»`,
  existingCard: (title: string) => `карточка уже в проекте: ${title}`,
  ambiguousRef: (reference: string) => `ссылка ${reference} неоднозначна`,
  fileLarge: (size: string) => `Файл больше 10 МБ (${size}).`,
  row: (number: string) => `строка ${number}`,
  reportDeck: (deck: string) => `Колода: ${deck}`,
  result: (created: string, unchanged: string, skipped: string) => `Создано ${created} · уже в проекте ${unchanged} · пропущено ${skipped}`,
  fileSummary: (name: string, delimiter: string, count: string) => `Файл «${name}» · разделитель «${delimiter}» · строк данных: ${count}`,
  rowLimit: (limit: string) => `В файле больше ${limit} строк — уменьшите файл или разделите импорт.`,
  column: (index: string) => `столбец ${index}`,
  previewCount: (shown: string, total: string) => `первые ${shown} из ${total}`,
  countNew: "Готово",
  countKnown: "уже в проекте",
  countSkip: "пропусков",
  countError: "ошибок",
  toWriteLabel: "строк к обработке:",
  uiOwner: "Исполнитель",
  uiEffort: "Оценка",
  uiPriority: "Приоритет",
  uiState: "Состояние"
});

// CSV import accepts the same columns as export (src/card-export.ts):
// Reference;ID;Title;Type;State;Deck;Owner;Effort;Priority;Tags;Run;Milestone;Due date;Hero;Tracks;Hand;
// Bookmarked;Archived;Deleted;Source path;Markdown, plus header aliases.
// Cards use the deck selected in the form, ignoring the file's Deck column; mapping and rows are previewed before writing.
// Reimports do not duplicate cards: supplied IDs are reused, and the server derives missing IDs from row contents.

const fileLimitBytes = 10 * 1024 * 1024;
const rowLimit = 5000;
const cardIdPattern = /^card:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu;

type FieldId = 'reference' | 'id' | 'title' | 'kind' | 'state' | 'owner' | 'effort' | 'priority' | 'tags' | 'content' | 'ignored';

const headerToField: Record<string, FieldId> = {
  reference: 'reference', ref: 'reference', ссылка: 'reference',
  id: 'id', 'card id': 'id', uuid: 'id',
  title: 'title', summary: 'title', name: 'title', название: 'title', имя: 'title',
  type: 'kind', kind: 'kind', вид: 'kind', тип: 'kind',
  state: 'state', status: 'state', статус: 'state', состояние: 'state',
  owner: 'owner', assignee: 'owner', creator: 'owner', исполнитель: 'owner', автор: 'owner',
  effort: 'effort', estimate: 'effort', оценка: 'effort', цена: 'effort',
  priority: 'priority', p: 'priority', приоритет: 'priority',
  tags: 'tags', tag: 'tags', labels: 'tags', label: 'tags', теги: 'tags', тег: 'tags',
  markdown: 'content', content: 'content', description: 'content', текст: 'content', описание: 'content', содержимое: 'content', детали: 'content',
  deck: 'ignored', колода: 'ignored', run: 'ignored', milestone: 'ignored', 'due date': 'ignored', duedate: 'ignored',
  hero: 'ignored', tracks: 'ignored', hand: 'ignored', bookmarked: 'ignored', archived: 'ignored', deleted: 'ignored',
  'source path': 'ignored', path: 'ignored',
};
const kindNames: Record<string, CatalogImportRow['kind']> = { task: 'task', задача: 'task', hero: 'hero', 'hero card': 'hero',
  doc: 'doc', 'doc card': 'doc', документ: 'doc' };

interface ColumnSource { index: number; header: string; sample: string }
interface ParsedFile {
  name: string;
  delimiter: string;
  columns: Array<{ header: string; field: FieldId | null }>;
  conflicts: Array<{ field: FieldId; sources: ColumnSource[] }>;
  rows: MappedRow[];
  rowCount: number;
}
type RowStatus = 'new' | 'known' | 'skip' | 'error';
interface MappedRow {
  number: number;
  status: RowStatus;
  reason: () => string;
  title: string;
  kind: CatalogImportRow['kind'];
  markdown: string;
  owner: string | null;
  effort: number | null;
  priority: CardPriority | null;
  state: string | null;
  tags: string[];
  cardId: string | null;
  signature: string;
}

function splitCsv(text: string, delimiter: string): { rows: Array<{ number: number; values: string[] }> } | { quoteLine: number } {
  const rows: Array<{ number: number; values: string[] }> = [];
  let values: string[] = [];
  let cell = '';
  let line = 1;
  let rowLine = line;
  let quoteLine = 0;
  const finishRow = () => {
    values.push(cell);
    if (values.length > 1 || values[0] !== '') rows.push({ number: rowLine, values });
    values = [];
    cell = '';
  };
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    if (char === '\n' || char === '\r') {
      const crlf = char === '\r' && text[index + 1] === '\n';
      if (quoteLine) cell += crlf ? '\r\n' : char;
      else { finishRow(); rowLine = line + 1; }
      if (crlf) index += 1;
      line += 1;
    } else if (quoteLine) {
      if (char === '"') {
        if (text[index + 1] === '"') { cell += '"'; index += 1; } else quoteLine = 0;
      } else cell += char;
    } else if (char === '"' && !cell.trim()) quoteLine = line;
    else if (char === delimiter) { values.push(cell); cell = ''; }
    else cell += char;
  }
  if (quoteLine) return { quoteLine };
  finishRow();
  return { rows };
}

/** Remove the apostrophe that src/card-export.ts adds before formula-like cells. */
const formulaGuard = /^[\s\u0000-\u001f\ufeff]*[=+\-@]/u;
function unguard(text: string): string {
  const value = text.replace(/\r\n|\r/gu, '\n');
  if (value.startsWith("'") && formulaGuard.test(value.slice(1))) return value.slice(1);
  return value;
}

function detectDelimiter(headerLine: string): string {
  let semicolons = 0;
  let commas = 0;
  let quoted = false;
  for (const char of headerLine) {
    if (char === '"') quoted = !quoted;
    else if (!quoted && char === ';') semicolons += 1;
    else if (!quoted && char === ',') commas += 1;
  }
  return semicolons >= commas ? ';' : ',';
}

function parsePriorityCell(cell: string): { priority: CardPriority | null } | { error: () => string } {
  const value = cell.trim().toLocaleLowerCase('ru-RU');
  if (!value || ['none', '-', 'no priority', 'нет'].includes(value)) return { priority: null };
  if (['high', 'critical', 'urgent', 'p0', 'высокий'].includes(value)) return { priority: 'high' };
  if (['medium', 'normal', 'p1', 'средний'].includes(value)) return { priority: 'medium' };
  if (['low', 'minor', 'p2', 'низкий'].includes(value)) return { priority: 'low' };
  return { error: () => textNow(text).unknownPriority(cell.trim()) };
}

function parseEffortCell(cell: string): { effort: number | null } | { error: () => string } {
  const raw = cell.trim().replace(',', '.');
  if (!raw || raw === '-') return { effort: null };
  const effort = Number(raw);
  if (!Number.isFinite(effort) || effort < 0) return { error: () => textNow(text).invalidEffort(cell.trim()) };
  return { effort };
}

function mapRow(values: string[], columns: ReadonlyArray<{ field: FieldId | null }>, number: number, catalog: CatalogView): MappedRow {
  const cell = (field: FieldId): string => {
    const index = columns.findIndex(column => column.field === field);
    return index >= 0 && index < values.length ? unguard(values[index]).trim() : '';
  };
  const markdown = cell('content');
  const titleCell = cell('title');
  // Without Title, use the first nonempty content line while retaining the full content.
  const title = titleCell || markdown.split('\n').find(line => line.trim())?.trim() || '';
  let row: MappedRow = { number, status: 'new', reason: () => '', title, kind: 'task', markdown,
    owner: null, effort: null, priority: null, state: null, tags: [], cardId: null, signature: '' };
  const fail = (reason: () => string): MappedRow => ({ ...row, status: 'error', reason });

  const kindCell = cell('kind').toLocaleLowerCase('ru-RU');
  if (kindCell && !(kindCell in kindNames)) return fail(() => textNow(text).unknownKind(kindCell));
  row = { ...row, kind: kindCell ? kindNames[kindCell] : 'task' };

  if (!title) return fail(() => textNow(text).titleMissing);
  if (title.length > 1000) return fail(() => textNow(text).titleLong);
  if (markdown.length > 200000) return fail(() => textNow(text).contentLong);

  const ownerCell = cell('owner');
  if (ownerCell) {
    if (ownerCell.length > 120) return fail(() => textNow(text).ownerLong);
    row = { ...row, owner: ownerCell };
    // 2026-12-07: an unknown owner is kept as written, so the preview says it will not reach any member.
    if (!resolveMember(ownerCell, catalog.members ?? [])) row = { ...row, reason: () => textNow(text).ownerNotMember(ownerCell) };
  }
  const effort = parseEffortCell(cell('effort'));
  if ('error' in effort) return fail(effort.error);
  const priority = parsePriorityCell(cell('priority'));
  if ('error' in priority) return fail(priority.error);
  row = { ...row, effort: effort.effort, priority: priority.priority };

  const stateCell = cell('state');
  if (stateCell && !['-', 'none', 'нет'].includes(stateCell.toLocaleLowerCase('ru-RU'))) {
    const state = readCardState(stateCell);
    if (!state) return fail(() => textNow(text).unknownState(stateCell));
    if (row.kind !== 'task') return fail(() => textNow(text).taskState);
    row = { ...row, state };
  }

  const tagsCell = cell('tags');
  if (tagsCell) {
    const tags = [...new Set(tagsCell.split(',').map(tag => tag.trim()).filter(Boolean))];
    if (tags.length > 100 || tags.some(tag => tag.length > 80)) return fail(() => textNow(text).tagsLimit);
    row = { ...row, tags };
  }

  // References to existing cards are skipped to avoid duplicates; importing does not update existing cards.
  const referenceCell = cell('reference');
  if (referenceCell) {
    try {
      const resolved = resolveReference(catalog.cards, 'c', referenceCell);
      if (resolved) return { ...row, status: 'skip', reason: () => textNow(text).existingCard(resolved.title) };
    } catch { return fail(() => textNow(text).ambiguousRef(referenceCell)); }
  }

  const idCell = cell('id');
  if (idCell) {
    if (cardIdPattern.test(idCell)) {
      // Send native card IDs to the server, which skips existing cards or creates missing ones.
      row = { ...row, cardId: idCell, status: catalog.cards.some(card => card.id === idCell) ? 'known' : row.status };
    } else if (catalog.cards.some(card => card.id === idCell)) return { ...row, status: 'skip', reason: () => textNow(text).existing };
    else return fail(() => textNow(text).invalidId);
  }
  // Match the server's derivedCardId input so identical file rows resolve to one card.
  return { ...row, signature: JSON.stringify([row.kind, title, row.markdown, row.owner, row.effort, row.priority, row.state, row.tags]) };
}

function parseCsvFile(name: string, content: string, catalog: CatalogView): ParsedFile | { error: () => string } {
  const delimiter = detectDelimiter(content.trimStart().split(/[\r\n]/u, 1)[0] ?? '');
  const split = splitCsv(content, delimiter);
  if ('quoteLine' in split) return { error: () => textNow(text).unclosedQuote(new Intl.NumberFormat(locale()).format(split.quoteLine)) };
  const { rows: table } = split;
  const header = table.shift()?.values ?? [];
  if (!header.some(value => value.trim())) return { error: () => textNow(text).noHeaders };
  const positions = new Map<FieldId, number[]>();
  const columns = header.map((rawHeader, index) => {
    const normalized = rawHeader.replace(/\s+/gu, ' ').trim().toLocaleLowerCase('ru-RU');
    if (!Object.hasOwn(headerToField, normalized)) return { header: rawHeader, field: null };
    const field = headerToField[normalized];
    if (field !== 'ignored') {
      const indices = positions.get(field);
      if (indices) indices.push(index);
      else positions.set(field, [index]);
    }
    return { header: rawHeader, field };
  });
  const conflicts: ParsedFile['conflicts'] = [];
  for (const [field, indices] of positions) {
    if (indices.length < 2) continue;
    conflicts.push({ field, sources: indices.map(index => {
      const example = table.find(row => row.values[index]?.trim())?.values[index];
      const value = example ? unguard(example).trim() : '';
      return { index, header: columns[index].header, sample: value.length > 80 ? `${value.slice(0, 80)}…` : value };
    }) });
  }
  const seenSignatures = new Set<string>();
  const rows: MappedRow[] = [];
  // 2026-11-18: previewing a guessed mapping would hide data loss behind apparently valid rows.
  for (const { values, number } of conflicts.length ? [] : table) {
    const mapped = mapRow(values, columns, number, catalog);
    if ((mapped.status === 'new' || mapped.status === 'known') && seenSignatures.has(mapped.signature)) {
      rows.push({ ...mapped, status: 'skip', reason: () => textNow(text).duplicate });
      continue;
    }
    seenSignatures.add(mapped.signature);
    rows.push(mapped);
  }
  return { name, delimiter, columns, conflicts, rows, rowCount: table.length };
}

interface ImportIssue { number?: number; title: string; reason: string | (() => string) }
interface ImportResult { deckTitle: string; report: CatalogImportReport; issues: ImportIssue[] }
const issuePageSize = 10;

function ImportIssues({ heading, issues, amount }: { heading: string; issues: ImportIssue[]; amount: (value: number) => string }) {
  const t = useText(text);
  const [page, setPage] = useState(0);
  const first = page * issuePageSize;
  const last = Math.min(first + issuePageSize, issues.length);
  return <section className="csv-import-issues" aria-label={heading}>
    <h3>{heading}</h3>
    {issues.length > issuePageSize && <div className="csv-import-issue-pages">
      <span role="status">{t.issuesShown(amount(first + 1), amount(last), amount(issues.length))}</span>
      <Button variant="outline" size="sm" aria-disabled={first === 0} onClick={() => { if (first > 0) setPage(page - 1); }}>{t.previous}</Button>
      <Button variant="outline" size="sm" aria-disabled={last === issues.length} onClick={() => { if (last < issues.length) setPage(page + 1); }}>{t.next}</Button>
    </div>}
    <ul>{issues.slice(first, last).map(({ number, title, reason }, index) => <li key={first + index}>
      {number !== undefined && <strong>{t.row(amount(number))}</strong>}
      {title && <>{number !== undefined && ' · '}{title}</>}{(number !== undefined || title) && ' — '}
      {typeof reason === 'function' ? reason() : reason}
    </li>)}</ul>
  </section>;
}

export function CsvImport({ snapshot, refreshKey, open, initialDeckId = null, onOpenChange, onCloseAutoFocus }: {
  snapshot: WorkspaceSnapshot;
  refreshKey: number;
  open: boolean;
  /** Deck whose header opened the import; null lets the user choose in the dialog. */
  initialDeckId?: string | null;
  onOpenChange: (open: boolean) => void;
  onCloseAutoFocus?: (event: Event) => void;
}) {
  useSelectEscapeGuard();
  const t = useText(text);
  const lang = useLang();
  // 2026-11-10: the shared cached formatter keeps the pulse's number formatting in the preview and counters.
  const amount = (value: number) => formatNumber(value, 20, lang);
  const columnLabels: Record<FieldId, string> = { reference: t.reference, id: t.id,
    title: t.title, kind: t.kind, state: t.state, owner: t.uiOwner, effort: t.uiEffort, priority: t.uiPriority,
    tags: t.tags, content: t.content, ignored: t.ignored };
  const statusTitles: Record<RowStatus, string> = { new: t.statusNew, known: t.statusKnown, skip: t.statusSkip, error: t.statusError };
  const catalog = useCatalog(snapshot, refreshKey);
  const [parsed, setParsed] = useState<ParsedFile | null>(null);
  const [parseErrorMessage, setParseError] = useState<(() => string) | null>(null);
  const parseError = parseErrorMessage?.();
  const [deckId, setDeckId] = useState('');
  useEffect(() => { if (open && initialDeckId) setDeckId(initialDeckId); }, [open, initialDeckId]);
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [importErrorMessage, setImportError] = useState<string | (() => string)>('');
  const importError = typeof importErrorMessage === 'function' ? importErrorMessage() : importErrorMessage;
  const fileInput = useRef<HTMLInputElement>(null);
  const pickerErrorId = useId();
  const fileNoteId = useId();
  const resultDeckId = useId();
  const body = useRef<HTMLDivElement>(null);
  const resultHeading = useRef<HTMLHeadingElement>(null);
  const focusPicker = useRef(false);
  const fileRead = useRef(0);
  const canWrite = snapshot.source === 'sandbox' && snapshot.writable;
  const view = catalog.catalog;
  const busy = running || catalog.pending;
  const pickerDisabled = !canWrite || busy || !view;
  const headerOnly = parsed?.rowCount === 0;
  const conflicted = Boolean(parsed?.conflicts.length);
  const overLimit = Boolean(parsed && parsed.rowCount > rowLimit);
  const showPreview = Boolean(parsed && !headerOnly && !conflicted);

  useEffect(() => {
    if (!open || !result) return;
    if (body.current) body.current.scrollTop = 0;
    moveFocus(resultHeading.current, { preventScroll: true });
  }, [open, result]);
  useEffect(() => {
    if (open && focusPicker.current && !pickerDisabled && fileInput.current) {
      focusPicker.current = false;
      moveFocus(fileInput.current, { preventScroll: true });
    }
  }, [open, parsed, result, pickerDisabled]);

  const counts = useMemo(() => {
    const value = { new: 0, known: 0, skip: 0, error: 0 };
    for (const row of parsed?.rows ?? []) value[row.status] += 1;
    return value;
  }, [parsed]);
  const sendable = useMemo(() => parsed?.rows.filter(row => row.status === 'new' || row.status === 'known') ?? [], [parsed]);
  const issueRows = useMemo(() => parsed?.rows.filter(row => row.status === 'error' || row.status === 'skip') ?? [], [parsed]);
  // Offer only decks that accept every card type being sent.
  const compatibleDecks = useMemo(() => {
    if (!view || sendable.length === 0) return view?.decks ?? [];
    const kinds = new Set(sendable.map(row => row.kind));
    return view.decks.filter(deck => [...kinds].every(kind => deckAcceptsCard(deck.kind, kind)));
  }, [view, sendable]);
  const deck = compatibleDecks.find(candidate => candidate.id === deckId);
  const deckInvalid = Boolean(deckId && !deck);
  const canImport = canWrite && !busy && !!view && showPreview && !overLimit && !!deck && sendable.length > 0;

  function reset() {
    focusPicker.current = true;
    setParsed(null); setParseError(null); setDeckId(initialDeckId ?? ''); setResult(null); setImportError('');
    if (body.current) body.current.scrollTop = 0;
  }

  async function readFile(file: File) {
    const read = ++fileRead.current;
    setParsed(null); setParseError(null); setImportError('');
    if (file.size > fileLimitBytes) { setParseError(() => () => textNow(text).fileLarge(new Intl.NumberFormat(locale(), { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(file.size / 1024 / 1024))); return; }
    if (!view) { setParseError(() => () => textNow(text).catalogLoading); return; }
    try {
      const content = (await file.text()).replace(/^\uFEFF/u, '');
      if (read !== fileRead.current) return;
      const nextParsed = parseCsvFile(file.name, content, view);
      if ('error' in nextParsed) { setParseError(() => nextParsed.error); return; }
      setDeckId(initialDeckId ?? ''); setParsed(nextParsed);
    } catch {
      if (read === fileRead.current) setParseError(() => () => textNow(text).readFailed);
    }
  }

  async function runImport() {
    if (!canImport || !view || !deck || result) return;
    const token = (snapshot as WorkspaceSnapshot & { token?: string }).token;
    if (!token) { setImportError(() => () => textNow(text).reload); return; }
    const cards: CatalogImportRow[] = sendable.map(row => ({ cardId: row.cardId, kind: row.kind, title: row.title,
      markdown: row.markdown, owner: row.owner, effort: row.effort, priority: row.priority, state: row.state, tags: row.tags }));
    setRunning(true); setImportError('');
    try {
      const response = await fetch('/api/catalog-import', { method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-deckmate-token': token, ...actorHeaders(view.members ?? []) },
        body: JSON.stringify({ source: 'sandbox', manifestHash: view.manifestHash, optionsHash: view.optionsHash ?? '', deckId, cards }) });
      if (response.status === 409) {
        setImportError(() => () => textNow(text).changed);
        void catalog.refresh();
        return;
      }
      const report = await response.json() as CatalogImportReport & { message?: string };
      if (!response.ok) { setImportError(() => report.message ?? (() => textNow(text).importFailed)); return; }
      setResult({ deckTitle: deck.title, report, issues: [...issueRows, ...report.skipped] });
      setParsed(null);
      void catalog.refresh();
    } catch (error) {
      setImportError(() => failureMessage(error, textNow(text).connectionFailed));
    } finally { setRunning(false); }
  }

  const previewRows = parsed?.rows.slice(0, issuePageSize) ?? [];
  const unusedColumns = parsed?.columns.filter(column => column.field === null || column.field === 'ignored').length ?? 0;

  return <Dialog.Root open={open} onOpenChange={next => {
    if (!next && running) return;
    if (!next) { setResult(null); focusPicker.current = false; }
    onOpenChange(next);
  }}><Dialog.Portal>
    <Dialog.Overlay className="dialog-overlay" />
    <HeldWhileClosing open={open} onCloseAutoFocus={onCloseAutoFocus}><Dialog.Content className="csv-import dialog-panel" aria-busy={busy}>
      <DialogHeader title={t.heading} headingClassName="csv-import-heading" description={result ? <span id={resultDeckId}>{t.reportDeck(result.deckTitle)}</span> : t.description}>
        <Dialog.Close asChild><DialogCloseButton aria-label={t.close} /></Dialog.Close>
      </DialogHeader>
      <div className="csv-import-body" ref={body}>
        {result ? <>
          <div className="csv-import-report">
            <h3 ref={resultHeading} className="panel-title" tabIndex={-1} aria-describedby={resultDeckId}>
              {t.result(amount(result.report.created.length), amount(result.report.unchanged.length), amount(result.issues.length))}
            </h3>
            {result.report.warnings.map(warning => <p key={warning} className="csv-import-warning">{warning}</p>)}
          </div>
          {result.issues.length > 0 && <ImportIssues heading={t.resultIssues} issues={result.issues} amount={amount} />}
        </> : <>
        {catalog.error && <p className="csv-import-error" role="alert">{catalog.error}</p>}
        {!canWrite && <p className="csv-import-note">{t.readOnly}</p>}
        {canWrite && !view && <p className="csv-import-note" role="status"><LoaderCircle size={12} className="spin" /> {t.loading}</p>}
        {(!parsed || headerOnly) && <div className="csv-import-pick">
          <label className="csv-import-file-label">
            <FileUp size={20} aria-hidden="true" />
            <span>{t.chooseFile}</span>
            <input ref={fileInput} type="file" accept=".csv,text/csv" aria-invalid={parseError ? true : undefined}
              aria-describedby={parseError ? pickerErrorId : fileNoteId}
              // 2026-11-16: a failed read keeps the picker mounted; clearing the value lets the same file fire change again.
              disabled={pickerDisabled} onChange={event => { const file = event.target.files?.[0]; event.target.value = ''; if (file) void readFile(file); }} />
          </label>
          {parseError && <p className="csv-import-error" id={pickerErrorId} role="alert">{parseError}</p>}
          {headerOnly
            ? <p className="csv-import-note csv-import-header-only" role="status" id={fileNoteId}>{t.headerOnly}</p>
            : <p className="csv-import-note" id={fileNoteId}>{t.fileHelp}</p>}
        </div>}
        {parsed && !headerOnly && <p className="csv-import-file-line">{t.fileSummary(parsed.name, parsed.delimiter, amount(parsed.rowCount))}</p>}
        {overLimit && <p className="csv-import-error" role="alert">{t.rowLimit(amount(rowLimit))}</p>}
        {parsed && conflicted && !headerOnly && <section className="csv-import-issues csv-import-conflicts" aria-label={t.conflicts}>
          <h3>{t.conflicts}</h3>
          <p role="alert">{t.conflictsHelp}</p>
          {parsed.conflicts.map(({ field, sources }) => <div key={field} className="csv-import-conflict">
            <h4>{columnLabels[field]}</h4>
            <ul>{sources.map(({ index, header, sample }) => <li key={index}>
              <strong>{t.sourceColumn(amount(index + 1), header)}</strong>
              <span>{sample ? t.sample(sample) : t.emptyColumn}</span>
            </li>)}</ul>
          </div>)}
        </section>}
        {parsed && view && showPreview && <>
          <p className="csv-import-note csv-import-counts">
            {([[t.countNew, counts.new], [t.countError, counts.error], [t.countSkip, counts.skip], [t.countKnown, counts.known]] as const)
              .map(([label, value], index) => <Fragment key={label}>
                {index > 0 && <span className="dot-separator" aria-hidden="true">·</span>}
                <span>{label} <span className="page-number">{amount(value)}</span></span>
              </Fragment>)}
          </p>
          <label className="csv-import-field">{t.deck}
            <select className="control-field" value={deckId} disabled={busy || compatibleDecks.length === 0} aria-label={t.deck}
              onChange={event => setDeckId(event.target.value)}>
              <option value="">{compatibleDecks.length ? t.chooseDeck : t.noDeck}</option>
              {compatibleDecks.map(deck => <option key={deck.id} value={deck.id}>{deck.title}</option>)}
            </select>
          </label>
          {deckInvalid && <p className="csv-import-error" role="alert">{t.deckInvalid}</p>}
          {issueRows.length > 0 && <ImportIssues heading={t.issues} issues={issueRows} amount={amount} />}
          <details className="csv-import-mapping glass-panel" aria-label={t.fileColumns}>
            <summary><span>{t.columns} · {amount(parsed.columns.length)}</span><span>{t.columnsUnused(amount(unusedColumns))}</span></summary>
            <ul>{parsed.columns.map((column, index) => <li key={index}>
              <span className="csv-import-column-name">{column.header || t.column(amount(index + 1))}</span>
              <span className={column.field ? 'csv-import-column-field' : 'csv-import-column-unused'}>
                {column.field ? columnLabels[column.field] : t.unused}
              </span>
            </li>)}</ul>
          </details>
          <section className="csv-import-preview glass-panel" aria-label={t.preview}>
            <div className="panel-head">
              <h3 className="panel-title">{t.preview}</h3>
              <span className="panel-count">{t.previewCount(amount(previewRows.length), amount(parsed.rows.length))}</span>
            </div>
            <p className="csv-import-note csv-import-scroll-hint">{t.scrollHint}</p>
            <div className="csv-import-table-scroll" tabIndex={0} role="region" aria-label={t.preview}>
              <table>
                <thead><tr><th className="csv-import-row-number">№</th><th>{t.title}</th><th>{t.type}</th><th>{t.uiOwner}</th><th>{t.uiEffort}</th><th>{t.uiPriority}</th><th>{t.uiState}</th><th>{t.tags}</th><th className="csv-import-table-status">{t.status}</th></tr></thead>
                <tbody>{previewRows.map(row => <tr key={row.number} className={`is-${row.status}`}>
                  <th scope="row" className="csv-import-row-number">{amount(row.number)}</th>
                  <td><div className="csv-import-cell-main">
                    <span className="csv-import-cell-title">{row.title || '—'}</span>
                    <span className="csv-import-inline-status"><span className="sr-only">{t.status}: </span>{statusTitles[row.status]}</span>
                    {row.reason() && <small>{row.reason()}</small>}
                  </div></td>
                  <td className="csv-import-cell-type">{kindLabel(row.kind, lang)}</td>
                  <td>{row.owner ?? '—'}</td>
                  <td className="csv-import-cell-effort">{row.effort == null ? '—' : <><EffortIcon size={12} /> {amount(row.effort)}</>}</td>
                  <td>{row.priority ? <><PriorityIcon priority={row.priority} size={12} /> {priorityLabel(row.priority, lang)}</> : '—'}</td>
                  <td>{row.state ? stateLabel(row.state, lang) : '—'}</td>
                  <td>{row.tags.length ? <CardTags tags={row.tags} definitions={view?.projectTags} compact /> : '—'}</td>
                  <td className="csv-import-table-status">{statusTitles[row.status]}</td>
                </tr>)}</tbody>
              </table>
            </div>
          </section>
        </>}
        {importError && <p className="csv-import-error" role="alert">{importError}</p>}
        </>}
      </div>
      <footer className="csv-import-foot dialog-foot">
        {showPreview && <span className="csv-import-hint">{t.toWriteLabel} <span className="page-number">{amount(sendable.length)}</span></span>}
        {!parsed && !result && !parseError && <span className="csv-import-hint">{t.noFile}</span>}
        <span className="csv-import-actions">
          {(result || (parsed && !headerOnly)) && <Button variant="ghost" size="sm" disabled={running} onClick={reset}><RotateCcw size={13} />{t.otherFile}</Button>}
          {result ? <Dialog.Close asChild><Button size="sm">{t.done}</Button></Dialog.Close>
            : <Button variant="ghost" size="sm" className="action-mint" disabled={!canImport}
            onClick={() => void runImport()}>
            {running && <LoaderCircle size={14} className="spin" />}{parsed && sendable.length > 0 ? t.importRows(sendable.length, amount(sendable.length)) : t.import}
          </Button>}
        </span>
      </footer>
    </Dialog.Content>
  </HeldWhileClosing></Dialog.Portal></Dialog.Root>;
}
