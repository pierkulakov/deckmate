import { defineText, serverLang, serverText, type Lang } from './i18n.ts';
import { englishPlural, russianPlural } from '../src/i18n.ts';
import { randomUUID } from 'node:crypto';
import { realpath } from 'node:fs/promises';
import type { RunRecord } from '../src/catalog-contracts.ts';
import type { CatalogCard, CatalogView } from '../src/catalog-contracts.ts';
import type { ActivityReference, ActivityStateTransition, CardHistoryChange, CardHistoryEvent, DeckActivityEvent, DeckActivityPage } from '../src/activity-contracts.ts';
import { openDependencies, type CardHistoryPage } from '../src/dependency-contracts.ts';
import { shortReference } from '../src/references.ts';
import { createManagedMarkdown, listManagedMarkdown, scanManagedMarkdown, type ManagedMarkdownFile } from './native-cards.ts';
import { formatLanguages, readCardState, writeCardState, type CardState, type FormatLanguage } from '../src/format-vocabulary.ts';

const messages = defineText({
  titleChanged: (before: string, after: string) => `Title: ${before} → ${after}`,
  stateChangedDetail: (before: string, after: string, reason: string | undefined) => `State: ${before} → ${after}${reason ? `. Reason: ${reason}` : ''}`,
  deckChangedDetail: (before: string, after: string) => `Deck: ${before} → ${after}`,
  ownerChanged: (before: string, after: string) => `Owner: ${before} → ${after}`,
  tracksChanged: (before: string, after: string) => `Tracks: ${before} → ${after}`,
  kindChanged: (before: string, after: string) => `Type: ${before} → ${after}`,
  dependenciesChangedDetail: (before: string, after: string) => `Dependencies: ${before} → ${after}`,
  runCarryOver: (number: number, end: string, count: number) => `Run ${number} ended on ${end}: cards carried over — ${count}`,
  deckSettings: (title: string) => `Settings updated for Deck “${title}”`,
  newDeck: (title: string) => `Deck “${title}” created`,
  journeySteps: (title: string, count: number) => `Journey “${title}”: ${count} ${englishPlural(count, 'step', 'steps')}`,
  subcardOrder: (title: string, count: number) => `${title}: order of ${count} Sub Cards`,
  boardTitle: (title: string) => `Board: “${title}”`,
  boardFile: (id: string) => `File: boards/${id}.excalidraw`,
  boardElements: (count: number) => `Elements: ${count}`,
  boardAccess: (access: string) => `Access: ${access}`,
  dependenciesAccepted: (title: string, dependencies: string) => `${title}: all incoming dependencies accepted — ready to start (${dependencies})`,
  cardsUpdated: "Cards updated",
  stateChanged: "State changed",
  propertiesChanged: "Card properties changed",
  cardCreated: "Card created",
  contentChanged: "Card content changed",
  reportAdded: "Card report added",
  questionAsked: "Question asked",
  questionAssigned: "Question addressee changed",
  decisionRecorded: "Decision recorded",
  decisionApplied: "Decision applied",
  heroChanged: "Hero link changed",
  linksChanged: "Card links updated",
  subcardsReordered: "Sub Cards reordered",
  cardMoved: "Card moved",
  cardsMoved: "Cards moved",
  tracksUpdated: "Tracks updated",
  trackAdded: "Cards added to Track",
  journeyApplied: "Journey applied",
  journeyCreated: "Journey created",
  projectTemplateApplied: "Project template applied",
  newSpace: (title: string) => `Space “${title}” created`,
  newTag: (title: string) => `Tag “${title}” created`,
  deckCreated: "Deck created",
  deckChanged: "Deck changed",
  deckTypeChanged: "Deck type changed",
  coverChanged: "Cover changed",
  deckMoved: "Deck moved",
  spaceMoved: "Space moved",
  spaceDeleted: "Space deleted",
  // 2026-11-10: removed pile actions remain in old journals; these summaries localize that history.
  deckPiled: "Deck moved to the pile",
  deckShelved: "Deck back on the shelf",
  markdownChanged: "Markdown changed",
  boardSaved: "Vision board saved",
  dependenciesChanged: "Dependencies changed",
  cardUnlocked: "Card unlocked",
  handReordered: "Hand reordered",
  noDeck: "No Deck",
  noHero: "No Hero",
  descriptionUpdated: "Description updated",
  tags: "Tags",
  dueDate: "Due date",
  bookmark: "Bookmark",
  archive: "Archive",
  deletion: "Deletion",
  updatedCards: "Cards updated",
  invalidEntry: "Invalid entry",
  idMismatch: "ID does not match the filename",
  invalidCursor: "Invalid journal cursor.",
  unreadable: "Some journal entries could not be read.",
  // Field labels of journal lines; src/activity-groups.ts and server/notifications.ts match them (2026-11-06).
  heroLabel: "Hero",
  effortLabel: "Effort",
  priorityLabel: "Priority",
  handLabel: "Hand",
  runLabel: "Run",
  milestoneLabel: "Milestone",
}, {
  titleChanged: (before: string, after: string) => `Название: ${before} → ${after}`,
  stateChangedDetail: (before: string, after: string, reason: string | undefined) => `Статус: ${before} → ${after}${reason ? `. Причина: ${reason}` : ''}`,
  deckChangedDetail: (before: string, after: string) => `Колода: ${before} → ${after}`,
  ownerChanged: (before: string, after: string) => `Исполнитель: ${before} → ${after}`,
  tracksChanged: (before: string, after: string) => `Треки: ${before} → ${after}`,
  kindChanged: (before: string, after: string) => `Тип: ${before} → ${after}`,
  dependenciesChangedDetail: (before: string, after: string) => `Зависимости: ${before} → ${after}`,
  runCarryOver: (number: number, end: string, count: number) => `Run ${number} завершился ${end}: ${russianPlural(count, 'перенесена карточка', 'перенесено карточек', 'перенесено карточек')} — ${count}`,
  deckSettings: (title: string) => `Обновлены настройки колоды «${title}»`,
  newDeck: (title: string) => `Создана колода «${title}»`,
  journeySteps: (title: string, count: number) => `Journey «${title}»: ${count} ${russianPlural(count, 'шаг', 'шага', 'шагов')}`,
  subcardOrder: (title: string, count: number) => `${title}: порядок ${count} Sub Cards`,
  boardTitle: (title: string) => `Доска: «${title}»`,
  boardFile: (id: string) => `Файл: boards/${id}.excalidraw`,
  boardElements: (count: number) => `Элементов: ${count}`,
  boardAccess: (access: string) => `Доступ: ${access}`,
  dependenciesAccepted: (title: string, dependencies: string) => `${title}: все входящие зависимости приняты — можно начинать (${dependencies})`,
  cardsUpdated: "Карточки обновлены",
  stateChanged: "Изменён статус",
  propertiesChanged: "Изменены свойства карточки",
  cardCreated: "Создана карточка",
  contentChanged: "Изменено содержимое карточки",
  reportAdded: "Добавлен отчёт на карточке",
  questionAsked: "Задан вопрос",
  questionAssigned: "Изменён адресат вопроса",
  decisionRecorded: "Записано решение",
  decisionApplied: "Решение внесено",
  heroChanged: "Изменена связь с Hero",
  linksChanged: "Обновлены связи карточки",
  subcardsReordered: "Изменён порядок Sub Cards",
  cardMoved: "Карточка перемещена",
  cardsMoved: "Карточки перемещены",
  tracksUpdated: "Обновлены треки",
  trackAdded: "Карточки добавлены в трек",
  journeyApplied: "Применён Journey",
  journeyCreated: "Создан Journey",
  projectTemplateApplied: "Применён шаблон проекта",
  newSpace: (title: string) => `Создано пространство «${title}»`,
  newTag: (title: string) => `Создан тег «${title}»`,
  deckCreated: "Создана колода",
  deckChanged: "Изменена колода",
  deckTypeChanged: "Изменён тип колоды",
  coverChanged: "Изменена обложка",
  deckMoved: "Колода перемещена",
  spaceMoved: "Пространство перемещено",
  spaceDeleted: "Пространство удалено",
  deckPiled: "Колода убрана в стопку",
  deckShelved: "Колода возвращена на полку",
  markdownChanged: "Изменён Markdown",
  boardSaved: "Сохранена доска Vision",
  dependenciesChanged: "Изменены зависимости",
  cardUnlocked: "Карточка разблокирована",
  handReordered: "Изменён порядок Hand",
  noDeck: "Без колоды",
  noHero: "Без Hero",
  descriptionUpdated: "Обновлено описание",
  tags: "Теги",
  dueDate: "Срок",
  bookmark: "Закладка",
  archive: "Архив",
  deletion: "Удаление",
  updatedCards: "Обновлены карточки",
  invalidEntry: "Некорректная запись",
  idMismatch: "ID не совпадает с именем файла",
  invalidCursor: "Некорректный курсор журнала.",
  unreadable: "Некоторые записи журнала не удалось прочитать.",
  // Product names keep their Latin spelling in Russian field labels, as in the interface and in older journals (2026-11-06).
  heroLabel: "Hero",
  effortLabel: "Effort",
  priorityLabel: "Priority",
  handLabel: "Hand",
  runLabel: "Run",
  milestoneLabel: "Milestone",
});


const directory = 'tasks/deckmate-activity';
const filenamePattern = /^\d{8}T\d{9}Z-[0-9a-f-]{36}\.md$/u;
// 2026-11-22: adjacent same-title cards can have any number of lines, so only the writer knows their exact owners.
export type JournalEvent = DeckActivityEvent & { detailCardIndexes?: (number | null)[] };
// 2026-11-06: journal records are project files, so every summary and detail line follows the project's
// format language — not the interface language of the request that caused the write. Readers accept
// both spellings (src/activity-groups.ts, server/notifications.ts), so old records stay readable.
function journalText(formatLanguage: FormatLanguage) { return messages[formatLanguage]; }

function activityLabels(formatLanguage: FormatLanguage): Record<string, string> {
  const text = journalText(formatLanguage);
  return {
    'bulk-edit-cards': text.cardsUpdated,
    'set-card-state': text.stateChanged, 'set-card-properties': text.propertiesChanged,
    'create-card': text.cardCreated, 'update-card-content': text.contentChanged,
    'add-card-report': text.reportAdded,
    'ask-question': text.questionAsked, 'assign-question': text.questionAssigned,
    'raise-decision': text.questionAssigned, 'record-decision': text.decisionRecorded, 'apply-decision': text.decisionApplied,
    'set-card-parent': text.heroChanged, 'set-card-links': text.linksChanged,
    'reorder-subcards': text.subcardsReordered,
    'assign-deck': text.cardMoved, 'bulk-assign-deck': text.cardsMoved,
    'set-tracks': text.tracksUpdated, 'bulk-add-track': text.trackAdded,
    'apply-journey': text.journeyApplied, 'create-journey': text.journeyCreated,
    'create-deck': text.deckCreated, 'update-deck': text.deckChanged,
    'set-deck-kind': text.deckTypeChanged,
    'upload-cover': text.coverChanged, 'move-deck': text.deckMoved,
    'move-space': text.spaceMoved,
    'delete-space': text.spaceDeleted,
    'update-block': text.markdownChanged, 'update-status': text.stateChanged,
    'save-board': text.boardSaved,
    // Record dependency changes and newly unblocked cards (2026-11-04).
    'set-card-dependencies': text.dependenciesChanged, 'card-unlocked': text.cardUnlocked,
    'reorder-hand': text.handReordered,
  };
}

// 2026-11-08: journal wording follows the project language, but its display follows the request language.
// The raw event remains in the shared cache for notifications and metrics.
const displayFields = defineText({
  title: 'Title', state: 'State', deck: 'Deck', owner: 'Owner', tracks: 'Tracks', type: 'Type',
  dependencies: 'Dependencies', effort: 'Effort', priority: 'Priority', tags: 'Tags', due: 'Due date',
  bookmark: 'Bookmark', archive: 'Archive', deletion: 'Deletion', reason: 'Reason',
  low: 'Low', medium: 'Medium', high: 'High',
  unlockedSummary: 'Card unlocked',
  unlocked: (names: string) => `all incoming dependencies accepted — ready to start (${names})`,
}, {
  title: 'Название', state: 'Статус', deck: 'Колода', owner: 'Исполнитель', tracks: 'Треки', type: 'Тип',
  dependencies: 'Зависимости', effort: 'Оценка', priority: 'Приоритет', tags: 'Теги', due: 'Срок',
  bookmark: 'Закладка', archive: 'Архив', deletion: 'Удаление', reason: 'Причина',
  low: 'Низкий', medium: 'Средний', high: 'Высокий',
  unlockedSummary: 'Карточка разблокирована',
  unlocked: (names: string) => `все входящие зависимости приняты — можно начинать (${names})`,
});

/** Localize only known journal syntax, never arbitrary card titles, names or reasons. */
export function displayActivityChange(change: string, lang: Lang): string {
  if (lang !== 'ru') return change;
  if (change === messages.en.cardCreated) return messages.ru.cardCreated;
  if (change === messages.en.descriptionUpdated) return messages.ru.descriptionUpdated;
  const unlocked = /^all incoming dependencies accepted — ready to start \(([\s\S]*)\)$/u.exec(change);
  if (unlocked) return displayFields.ru.unlocked(unlocked[1]);
  const separator = change.indexOf(': ');
  if (separator < 0) return change;
  const field = change.slice(0, separator);
  const keys = ['title', 'state', 'deck', 'owner', 'tracks', 'type', 'dependencies', 'effort', 'priority', 'tags', 'due', 'bookmark', 'archive', 'deletion'] as const;
  const key = keys.find(candidate => field === displayFields.en[candidate] || field === displayFields.ru[candidate]);
  if (!key) return change;
  let value = change.slice(separator + 2);
  if (key === 'state') {
    const match = /^(.*?) → (.*?)(?:\. (?:Reason|Причина): ([\s\S]*))?$/u.exec(value);
    if (match) {
      const label = (word: string) => {
        const state = readCardState(word);
        if (!state) return word;
        const written = writeCardState(state, 'ru');
        return written[0].toLocaleUpperCase('ru-RU') + written.slice(1);
      };
      value = `${label(match[1])} → ${label(match[2])}${match[3] === undefined ? '' : `. ${displayFields.ru.reason}: ${match[3]}`}`;
    }
  } else if (key === 'priority') {
    value = value.split(' → ').map(word => {
      const candidate = word.toLowerCase();
      return candidate === 'low' || candidate === 'medium' || candidate === 'high' ? displayFields.ru[candidate] : word;
    }).join(' → ');
  }
  return `${displayFields.ru[key]}: ${value}`;
}

/** Cards of one event, longest title first, so a title that starts another cannot shadow it. */
export function cardsLongestTitleFirst(cards: DeckActivityEvent['cards']): DeckActivityEvent['cards'] {
  return [...cards].sort((first, second) => second.title.length - first.title.length);
}

/** Split one journal detail «<card title>: <change>»; `cards` must come from cardsLongestTitleFirst. */
export function matchCardDetail(detail: string, cards: DeckActivityEvent['cards']): (ActivityReference & { change: string }) | null {
  const card = cards.find(candidate => detail.startsWith(candidate.title + ': '));
  return card ? { ...card, change: detail.slice(card.title.length + 2) } : null;
}

// 2026-12-07: Russian journals written before the glossary fix carry these summaries; they read as the current labels.
const retiredRussianSummaries: Record<string, string> = {
  'Space перемещён': messages.ru.spaceMoved,
  'Карта разблокирована': messages.ru.cardUnlocked,
  'Изменён порядок руки': messages.ru.handReordered,
};

export function displayEventSummary(recorded: string, action: string, lang: Lang): string {
  const summary = retiredRussianSummaries[recorded] ?? recorded;
  if (action === 'card-unlocked' && (summary === messages.en.cardUnlocked || summary === messages.ru.cardUnlocked)) {
    return displayFields[lang].unlockedSummary;
  }
  const target = activityLabels(lang)[action];
  if (target) {
    const english = activityLabels('en')[action];
    const russian = activityLabels('ru')[action];
    // 2026-11-18: journals are written in the project's language, so a recorded label maps to the request language
    // from either spelling, both directions.
    if ((english && summary === english) || (russian && summary === russian)) return target;
  }
  const fixedPairs = [
    [messages.en.updatedCards, messages.ru.updatedCards],
    [messages.en.projectTemplateApplied, messages.ru.projectTemplateApplied],
    [messages.en.deckPiled, messages.ru.deckPiled],
    [messages.en.deckShelved, messages.ru.deckShelved],
  ] as const;
  const pair = fixedPairs.find(([english, russian]) => summary === english || summary === russian);
  return pair ? pair[lang === 'ru' ? 1 : 0] : summary;
}

function displayActivityEvent({ detailCardIndexes: _, ...event }: JournalEvent, lang: Lang): DeckActivityEvent {
  const summary = displayEventSummary(event.summary, event.action, lang);
  if (lang !== 'ru') return summary === event.summary ? event : { ...event, summary };
  const cards = cardsLongestTitleFirst(event.cards);
  const details = event.details.map(detail => {
    const match = matchCardDetail(detail, cards);
    return match ? `${match.title}: ${displayActivityChange(match.change, lang)}` : detail;
  });
  return { ...event, summary, details };
}

// 2026-11-18: card history answers carry changes as data. Journal lines are parsed with the same label tables the
// writers use (messages, displayFields) in both journal languages; values stay as recorded.
const historyFieldLabels: Record<string, CardHistoryChange['field']> = (() => {
  const labels: Record<string, CardHistoryChange['field']> = {};
  const fields = ['title', 'state', 'deck', 'owner', 'tracks', 'type', 'dependencies', 'effort', 'priority', 'tags', 'due', 'bookmark', 'archive', 'deletion'] as const;
  for (const language of formatLanguages) {
    for (const field of fields) labels[displayFields[language][field]] = field;
    labels[messages[language].heroLabel] = 'hero';
    labels[messages[language].handLabel] = 'hand';
    labels[messages[language].runLabel] = 'run';
    labels[messages[language].milestoneLabel] = 'milestone';
  }
  return labels;
})();

const arrowSeparator = ' → ';

function splitArrow(value: string): [string, string] | null {
  const index = value.indexOf(arrowSeparator);
  return index < 0 ? null : [value.slice(0, index), value.slice(index + arrowSeparator.length)];
}

/** JSON.parse reporting failure as undefined, so values outside the journal format fall back to «other». */
function parseJsonValue(word: string): unknown {
  try { return JSON.parse(word); } catch { return undefined; }
}

/** A journal state word: null is the empty marker, undefined is text outside the state vocabulary. */
function parseStateWord(word: string): CardState | null | undefined {
  if (word === '—') return null;
  return readCardState(word);
}

function parseStateChange(change: string, value: string, event: DeckActivityEvent, cardId: string): CardHistoryChange {
  // Structured transitions outlive the words of their line; they win whenever recorded (2026-11-04 contract).
  const transition = event.transitions?.find(candidate => candidate.cardId === cardId);
  if (transition) return { field: 'state', from: transition.from, to: transition.to, ...(transition.reason ? { reason: transition.reason } : {}) };
  const match = /^(.*?) → (.*?)(?:\. (?:Reason|Причина): ([\s\S]*))?$/u.exec(value);
  if (!match) return { field: 'other', text: change };
  const from = parseStateWord(match[1]);
  const to = parseStateWord(match[2]);
  if (from === undefined || to === undefined) return { field: 'other', text: change };
  return { field: 'state', from, to, ...(match[3] !== undefined ? { reason: match[3] } : {}) };
}

function parseFieldChange(change: string, label: string, value: string, event: DeckActivityEvent, card: ActivityReference): CardHistoryChange {
  const field = historyFieldLabels[label];
  if (!field) return { field: 'other', text: change };
  switch (field) {
    case 'title': {
      // The «after» side is the card's title in the event, so stripping that suffix keeps a title with an arrow inside parseable.
      const suffix = arrowSeparator + card.title;
      if (!value.endsWith(suffix)) return { field: 'other', text: change };
      return { field: 'title', from: value.slice(0, value.length - suffix.length), to: card.title };
    }
    case 'state':
      return parseStateChange(change, value, event, card.id);
    case 'hero': {
      const sides = splitArrow(value);
      if (!sides) return { field: 'other', text: change };
      const name = (word: string) => word === messages.en.noHero || word === messages.ru.noHero ? null : word;
      return { field: 'hero', from: name(sides[0]), to: name(sides[1]) };
    }
    case 'deck': {
      const sides = splitArrow(value);
      if (!sides) return { field: 'other', text: change };
      const name = (word: string) => word === messages.en.noDeck || word === messages.ru.noDeck ? null : word;
      return { field: 'deck', from: name(sides[0]), to: name(sides[1]) };
    }
    case 'owner': {
      const sides = splitArrow(value);
      if (!sides) return { field: 'other', text: change };
      const name = (word: string) => word === '—' ? null : word;
      return { field: 'owner', from: name(sides[0]), to: name(sides[1]) };
    }
    case 'tracks':
    case 'dependencies': {
      const sides = splitArrow(value);
      if (!sides) return { field: 'other', text: change };
      const names = (word: string) => word === '—' ? [] : word.split(', ');
      return { field, from: names(sides[0]), to: names(sides[1]) };
    }
    case 'effort': {
      const sides = splitArrow(value);
      if (!sides) return { field: 'other', text: change };
      const amount = (word: string) => word === '—' ? null : Number(word);
      const from = amount(sides[0]);
      const to = amount(sides[1]);
      if ((from !== null && !Number.isFinite(from)) || (to !== null && !Number.isFinite(to))) return { field: 'other', text: change };
      return { field: 'effort', from, to };
    }
    case 'priority': {
      const sides = splitArrow(value);
      if (!sides) return { field: 'other', text: change };
      const rank = (word: string) => word === '—' ? null : (['high', 'medium', 'low'] as const).find(priority => priority === word);
      const from = rank(sides[0]);
      const to = rank(sides[1]);
      if (from === undefined || to === undefined) return { field: 'other', text: change };
      return { field: 'priority', from, to };
    }
    case 'type': {
      const sides = splitArrow(value);
      if (!sides) return { field: 'other', text: change };
      const kind = (word: string) => (['task', 'hero', 'doc'] as const).find(candidate => candidate === word);
      const from = kind(sides[0]);
      const to = kind(sides[1]);
      if (from === undefined || to === undefined) return { field: 'other', text: change };
      return { field: 'type', from, to };
    }
    case 'hand':
    case 'tags': {
      const sides = splitArrow(value);
      if (!sides) return { field: 'other', text: change };
      const list = (word: string): string[] | null => {
        const parsed = parseJsonValue(word);
        if (parsed === null) return [];
        return Array.isArray(parsed) && parsed.every(item => typeof item === 'string') ? parsed : null;
      };
      const from = list(sides[0]);
      const to = list(sides[1]);
      if (from === null || to === null) return { field: 'other', text: change };
      return { field, from, to };
    }
    case 'run':
    case 'milestone':
    case 'due': {
      const sides = splitArrow(value);
      if (!sides) return { field: 'other', text: change };
      const reference = (word: string): string | null | undefined => {
        const parsed = parseJsonValue(word);
        if (parsed === null) return null;
        return typeof parsed === 'string' ? parsed : undefined;
      };
      const from = reference(sides[0]);
      const to = reference(sides[1]);
      if (from === undefined || to === undefined) return { field: 'other', text: change };
      return { field, from, to };
    }
    case 'bookmark':
    case 'archive':
    case 'deletion': {
      const sides = splitArrow(value);
      if (!sides) return { field: 'other', text: change };
      const flag = parseJsonValue(sides[1]);
      if (flag === null) return { field, to: false };
      if (typeof flag !== 'boolean') return { field: 'other', text: change };
      return { field, to: flag };
    }
    default:
      return { field: 'other', text: change };
  }
}

function parseCardChange(change: string, event: DeckActivityEvent, card: ActivityReference): CardHistoryChange {
  if (change === messages.en.cardCreated || change === messages.ru.cardCreated) return { field: 'created' };
  if (change === messages.en.descriptionUpdated || change === messages.ru.descriptionUpdated) return { field: 'description' };
  const unlocked = /^all incoming dependencies accepted — ready to start \(([\s\S]*)\)$/u.exec(change)
    ?? /^все входящие зависимости приняты — можно начинать \(([\s\S]*)\)$/u.exec(change);
  if (unlocked) return { field: 'unlocked', cards: unlocked[1] ? unlocked[1].split(', ') : [] };
  const subCards = /^order of (\d+) Sub Cards$/u.exec(change) ?? /^порядок (\d+) Sub Cards$/u.exec(change);
  if (subCards) return { field: 'order', count: Number(subCards[1]) };
  const carried = /^Run (\d+) → Run (\d+) \((.*)\)$/u.exec(change);
  if (carried) return { field: 'run', from: Number(carried[1]), to: Number(carried[2]) };
  const separator = change.indexOf(': ');
  if (separator < 0) return { field: 'other', text: change };
  return parseFieldChange(change, change.slice(0, separator), change.slice(separator + 2), event, card);
}

/** Parse one event's journal lines into this card's changes, in journal order; other cards' lines are skipped. */
export function cardHistoryChanges(event: JournalEvent, cardId: string): CardHistoryChange[] {
  const card = event.cards.find(candidate => candidate.id === cardId);
  if (!card) return [];
  const { detailCardIndexes } = event;
  // 2026-11-22: legacy details with colliding titles are not evidence of a change to either card.
  if (!detailCardIndexes && event.cards.some(candidate => candidate.id !== cardId && candidate.title === card.title)) return [];
  const cards = detailCardIndexes ? [card] : cardsLongestTitleFirst(event.cards);
  const changes: CardHistoryChange[] = [];
  for (const [index, detail] of event.details.entries()) {
    if (detailCardIndexes) {
      const owner = detailCardIndexes[index];
      if (owner == null || event.cards[owner].id !== cardId) continue;
    }
    const match = matchCardDetail(detail, cards);
    if (match) {
      if (match.id === cardId) changes.push(parseCardChange(match.change, event, card));
      continue;
    }
    // A Sub Card's new place is journaled as «N. <title>» without a title prefix (reorder-subcards).
    const place = /^(\d+)\. (.*)$/u.exec(detail);
    if (place && place[2] === card.title) changes.push({ field: 'position', to: Number(place[1]) });
  }
  return changes;
}

// 2026-11-18: narrative actions carry text the field changes do not (questions, reports, decisions); their summary
// leads the history entry.
const headlineActions = new Set(['add-card-report', 'ask-question', 'assign-question', 'raise-decision', 'record-decision', 'apply-decision', 'apply-journey', 'set-card-links', 'update-block']);

/** One journal event as this card's history entry: parsed changes, request-language summary, headline flag. */
export function cardHistoryEvent(event: JournalEvent, cardId: string, lang: Lang): CardHistoryEvent {
  let changes = cardHistoryChanges(event, cardId);
  // The report line itself carries the text; the parallel description change would only duplicate it.
  if (event.action === 'add-card-report') changes = changes.filter(change => change.field !== 'description');
  return { ...displayActivityEvent(event, lang), changes, headline: headlineActions.has(event.action) || changes.length === 0 };
}

function cardChanges(previous: CatalogCard | undefined, current: CatalogCard, before: CatalogView, after: CatalogView, reason: string | undefined): string[] {
  const text = journalText(after.formatLanguage);
  if (!previous) return [text.cardCreated];
  const changes: string[] = [];
  const name = (id: string | null, kind: 'deck' | 'parent', catalog: CatalogView) => {
    if (!id) return kind === 'deck' ? text.noDeck : text.noHero;
    return (kind === 'deck' ? catalog.decks : catalog.cards).find(item => item.id === id)?.title ?? id;
  };
  if (previous.title !== current.title) changes.push(text.titleChanged(previous.title, current.title));
  if (previous.markdown !== current.markdown) changes.push(text.descriptionUpdated);
  if (previous.state !== current.state) {
    const stateWord = (state: CatalogCard['state']) => state === null ? '—' : writeCardState(state, after.formatLanguage);
    changes.push(text.stateChangedDetail(stateWord(previous.state), stateWord(current.state), reason));
  }
  if (previous.parentId !== current.parentId) changes.push(`${text.heroLabel}: ${name(previous.parentId, 'parent', before)} → ${name(current.parentId, 'parent', after)}`);
  if (previous.deckId !== current.deckId) changes.push(text.deckChangedDetail(name(previous.deckId, 'deck', before), name(current.deckId, 'deck', after)));
  if (previous.owner !== current.owner) changes.push(text.ownerChanged(previous.owner ?? '—', current.owner ?? '—'));
  if (JSON.stringify(previous.trackIds) !== JSON.stringify(current.trackIds)) {
    const names = (card: CatalogCard, catalog: CatalogView) => card.trackIds.map(id => catalog.tracks.find(track => track.id === id)?.title ?? id).join(', ') || '—';
    changes.push(text.tracksChanged(names(previous, before), names(current, after)));
  }
  if (previous.effort !== current.effort) changes.push(`${text.effortLabel}: ${previous.effort ?? '—'} → ${current.effort ?? '—'}`);
  if (previous.priority !== current.priority) changes.push(`${text.priorityLabel}: ${previous.priority ?? '—'} → ${current.priority ?? '—'}`);
  if (previous.kind !== current.kind) changes.push(text.kindChanged(previous.kind, current.kind));
  if (JSON.stringify(previous.dependsOn ?? []) !== JSON.stringify(current.dependsOn ?? [])) {
    const names = (ids: string[], catalog: CatalogView) => ids.map(id => catalog.cards.find(card => card.id === id)?.title ?? id).join(', ') || '—';
    changes.push(text.dependenciesChangedDetail(names(previous.dependsOn ?? [], before), names(current.dependsOn ?? [], after)));
  }
  for (const [key, label] of [['handMemberIds', text.handLabel], ['tags', text.tags], ['run', text.runLabel], ['milestone', text.milestoneLabel], ['dueDate', text.dueDate], ['bookmarked', text.bookmark], ['archived', text.archive], ['deleted', text.deletion]] as const) {
    if (JSON.stringify(previous[key]) !== JSON.stringify(current[key])) changes.push(`${label}: ${JSON.stringify(previous[key] ?? null)} → ${JSON.stringify(current[key] ?? null)}`);
  }
  return changes;
}

/**
 * Record unfinished cards carried from an expired Run to the next one (2026-11-04).
 * Events reflect actual run-field changes, including cards without a deck.
 */
export function describeRunCarryOver(before: CatalogView, after: CatalogView, fromRun: RunRecord, toRun: RunRecord): JournalEvent | null {
  const moved = after.cards.filter(card => card.run === toRun.id
    && before.cards.find(previous => previous.id === card.id)?.run === fromRun.id);
  if (!moved.length) return null;
  const deckIds = new Set<string>();
  for (const card of moved) {
    if (card.deckId) deckIds.add(card.deckId);
    const parent = card.parentId ? after.cards.find(candidate => candidate.id === card.parentId) : undefined;
    if (parent?.deckId) deckIds.add(parent.deckId);
  }
  const text = journalText(after.formatLanguage);
  const cards = moved.map(card => ({ id: card.id, title: card.title }));
  return {
    schema: 1, id: randomUUID(), at: new Date().toISOString(), action: 'carry-over-runs', actor: 'Deckmate',
    summary: text.runCarryOver(fromRun.number, fromRun.end, moved.length),
    cards, deckIds: [...deckIds],
    details: moved.map(card => `${card.title}: ${text.runLabel} ${fromRun.number} → ${text.runLabel} ${toRun.number} (${card.state === null ? '—' : writeCardState(card.state, after.formatLanguage)})`),
    ...(hasRepeatedTitles(cards) ? { detailCardIndexes: cards.map((_, index) => index) } : {}),
  };
}

function hasRepeatedTitles(cards: DeckActivityEvent['cards']): boolean {
  return new Set(cards.map(card => card.title)).size < cards.length;
}

/** returnReasons maps cardId to why the card left review (set-card-state returnReason), recorded in its transition. */
export function describeActivity(before: CatalogView, after: CatalogView, action: string, affectedCardIds?: Set<string>, affectedDeckId?: string, returnReasons?: ReadonlyMap<string, string>): JournalEvent | null {
  const previousCards = new Map(before.cards.map(card => [card.id, card]));
  const text = journalText(after.formatLanguage);
  const cards: DeckActivityEvent['cards'] = [];
  const deckIds = new Set<string>();
  const details: string[] = [];
  const detailCardIndexes: NonNullable<JournalEvent['detailCardIndexes']> = [];
  const transitions: ActivityStateTransition[] = [];
  function addDetail(detail: string, cardIndex: number | null = null) {
    details.push(detail);
    detailCardIndexes.push(cardIndex);
  }
  function includeDecks(card: CatalogCard | undefined, catalog: CatalogView) {
    if (card?.deckId) deckIds.add(card.deckId);
    const parent = card?.parentId && catalog.cards.find(candidate => candidate.id === card.parentId);
    if (parent && parent.deckId) deckIds.add(parent.deckId);
  }
  for (const card of after.cards) {
    if (affectedCardIds && !affectedCardIds.has(card.id)) continue;
    const previous = previousCards.get(card.id);
    const reason = returnReasons?.get(card.id);
    const changes = cardChanges(previous, card, before, after, reason);
    if (!changes.length) continue;
    cards.push({ id: card.id, title: card.title });
    for (const change of changes) addDetail(`${card.title}: ${change}`, cards.length - 1);
    // A created card has no transition: its first state is not a move, and metrics start from the first real one.
    if (previous && previous.state !== card.state) transitions.push({ cardId: card.id, from: previous.state, to: card.state, ...(reason ? { reason } : {}) });
    includeDecks(previous, before);
    includeDecks(card, after);
  }
  if (['create-deck', 'update-deck', 'set-deck-kind', 'upload-cover', 'move-deck', 'apply-project-template'].includes(action)) {
    for (const deck of after.decks) {
      if (affectedDeckId && deck.id !== affectedDeckId) continue;
      const previous = before.decks.find(candidate => candidate.id === deck.id);
      const moved = action === 'move-deck' && deck.id === affectedDeckId && before.decks.findIndex(candidate => candidate.id === deck.id) !== after.decks.indexOf(deck);
      if (JSON.stringify(previous) === JSON.stringify(deck) && !moved) continue;
      deckIds.add(deck.id);
      addDetail(previous ? text.deckSettings(deck.title) : text.newDeck(deck.title));
    }
  }
  if (action === 'move-space' && before.spaces.some((space, index) => space.id !== after.spaces[index]?.id)) {
    // 2026-11-09: Space order belongs to the project; it must not look like settings edits on its unchanged Decks.
    after.spaces.forEach((space, index) => addDetail(`${index + 1}. ${space.title}`));
  }
  if (action === 'delete-space') {
    for (const space of before.spaces) if (!after.spaces.some(current => current.id === space.id)) addDetail(space.title);
  }
  const summary = action === 'apply-project-template' ? text.projectTemplateApplied : activityLabels(after.formatLanguage)[action] ?? text.updatedCards;
  if (action === 'create-journey' || action === 'apply-project-template') {
    for (const journey of after.journeys ?? []) {
      if (before.journeys?.some(previous => previous.id === journey.id && previous.fileHash === journey.fileHash)) continue;
      deckIds.add(journey.deckId);
      addDetail(text.journeySteps(journey.title, journey.steps.length));
    }
  }
  if (action === 'reorder-subcards') {
    const currentCards = new Map(after.cards.map(card => [card.id, card]));
    for (const hero of after.cards.filter(card => ['hero', 'doc'].includes(card.kind))) {
      if (affectedCardIds && !affectedCardIds.has(hero.id)) continue;
      const order = after.subCardOrder?.[hero.id];
      if (!order || JSON.stringify(before.subCardOrder?.[hero.id]) === JSON.stringify(order)) continue;
      cards.push({ id: hero.id, title: hero.title });
      includeDecks(previousCards.get(hero.id), before);
      includeDecks(hero, after);
      addDetail(text.subcardOrder(hero.title, order.length), cards.length - 1);
      order.forEach((id, index) => {
        const child = currentCards.get(id);
        if (!child || child.parentId !== hero.id) return;
        cards.push({ id: child.id, title: child.title });
        addDetail(`${index + 1}. ${child.title}`, cards.length - 1);
        includeDecks(child, after);
      });
    }
  }
  if (action === 'apply-project-template') {
    for (const space of after.spaces) if (!before.spaces.some(previous => previous.id === space.id)) addDetail(text.newSpace(space.title));
    for (const tag of after.projectTags ?? []) if (!before.projectTags?.some(previous => previous.name === tag.name)) addDetail(text.newTag(tag.name));
  }
  // 2026-11-10: state feedback belongs to the card even when it has no deck feed.
  if (!details.length || (!deckIds.size && !transitions.length && !['add-card-report', 'ask-question', 'assign-question', 'raise-decision', 'record-decision', 'apply-decision', 'apply-project-template', 'move-space', 'delete-space'].includes(action))) return null;
  return { schema: 1, id: randomUUID(), at: new Date().toISOString(), action, actor: 'Deckmate', summary, cards, deckIds: [...deckIds], details,
    ...(hasRepeatedTitles(cards) ? { detailCardIndexes } : {}),
    ...(transitions.length ? { transitions } : {}) };
}

/** 2026-11-04: board saves enter the activity journal alongside catalog actions. */
export function describeBoardSave(board: { id: string; title: string; elementCount: number; access?: string }, formatLanguage: FormatLanguage): DeckActivityEvent {
  const text = journalText(formatLanguage);
  return { schema: 1, id: randomUUID(), at: new Date().toISOString(), action: 'save-board', actor: 'Deckmate',
    summary: activityLabels(formatLanguage)['save-board']!, cards: [], deckIds: [],
    details: [
      text.boardTitle(board.title),
      text.boardFile(board.id),
      text.boardElements(board.elementCount),
      ...(board.access ? [text.boardAccess(board.access)] : []),
    ] };
}

/**
 * Record cards whose last open dependency was accepted (2026-11-04).
 * Compare dependencies before and after the change so owners can be notified from the journal.
 * Archived, deleted, and missing dependencies do not block cards.
 */
export function describeUnlockedCards(before: CatalogView, after: CatalogView): DeckActivityEvent[] {
  const text = journalText(after.formatLanguage);
  const beforeById = new Map(before.cards.map(card => [card.id, card]));
  const afterById = new Map(after.cards.map(card => [card.id, card]));
  const events: DeckActivityEvent[] = [];
  for (const card of after.cards) {
    if (!card.dependsOn?.length || card.archived || card.deleted) continue;
    const previous = beforeById.get(card.id);
    if (!previous || openDependencies(card.dependsOn, afterById).length) continue;
    const closed = openDependencies(previous.dependsOn, beforeById);
    if (!closed.length) continue;
    const deckIds = new Set<string>();
    if (card.deckId) deckIds.add(card.deckId);
    const parent = card.parentId ? afterById.get(card.parentId) : undefined;
    if (parent?.deckId) deckIds.add(parent.deckId);
    if (!deckIds.size) continue; // Events without a deck do not appear in any deck feed.
    const titles = closed.map(dependency => afterById.get(dependency.id)?.title ?? dependency.title).join(', ');
    events.push({ schema: 1, id: randomUUID(), at: new Date().toISOString(), action: 'card-unlocked', actor: 'Deckmate',
      summary: text.cardUnlocked, cards: [{ id: card.id, title: card.title }], deckIds: [...deckIds],
      details: [text.dependenciesAccepted(card.title, titles)] });
  }
  return events;
}

export function activityEventPath(event: Pick<DeckActivityEvent, 'at' | 'id'>): string {
  const timestamp = event.at.replace(/[-:.]/gu, '');
  return `${directory}/${timestamp}-${event.id}.md`;
}

/** formatLanguage is the project's: transition states are written in its words, like the summary and details. */
export async function appendActivity(root: string, event: JournalEvent, formatLanguage: FormatLanguage): Promise<void> {
  const filename = activityEventPath(event);
  const references = event.cards.map(card => `- ${card.title} (${shortReference('c', card.id)})`).join('\n');
  const storedEvent = { ...event, transitions: event.transitions?.map(transition => ({
    ...transition,
    from: transition.from === null ? null : writeCardState(transition.from, formatLanguage),
    to: transition.to === null ? null : writeCardState(transition.to, formatLanguage),
  })) };
  await createManagedMarkdown(root, filename, storedEvent, `# ${event.summary}\n\n${event.at} · ${event.actor}\n\n${references}\n\n${event.details.map(detail => '- ' + detail).join('\n')}\n`);
}

function validEvent(value: unknown): value is JournalEvent {
  if (!value || typeof value !== 'object') return false;
  const event = value as JournalEvent;
  return event.schema === 1 && typeof event.id === 'string' && /^[0-9a-f-]{36}$/u.test(event.id)
    && typeof event.at === 'string' && Number.isFinite(Date.parse(event.at)) && ['Deckmate', 'Freetion'].includes(event.actor)
    && typeof event.summary === 'string' && event.summary.length <= 200 && typeof event.action === 'string'
    && Array.isArray(event.deckIds) && event.deckIds.every(id => typeof id === 'string')
    && Array.isArray(event.cards) && event.cards.length <= 2000 && event.cards.every(card => card && typeof card.id === 'string' && typeof card.title === 'string')
    && Array.isArray(event.details) && event.details.length <= 20000 && event.details.every(detail => typeof detail === 'string')
    && (event.detailCardIndexes === undefined || (Array.isArray(event.detailCardIndexes) && event.detailCardIndexes.length <= event.details.length
      && event.detailCardIndexes.every(index => index === null || (Number.isInteger(index) && index >= 0 && index < event.cards.length))))
    && (event.transitions === undefined || (Array.isArray(event.transitions) && event.transitions.length <= 2000 && event.transitions.every(validTransition)));
}

function validTransition(value: unknown): value is ActivityStateTransition {
  if (!value || typeof value !== 'object') return false;
  const transition = value as ActivityStateTransition;
  const state = (candidate: unknown) => candidate === null || (typeof candidate === 'string' && readCardState(candidate) !== undefined);
  return typeof transition.cardId === 'string' && state(transition.from) && state(transition.to)
    && (transition.reason === undefined || typeof transition.reason === 'string');
}

function normalizeActivityEvent(event: JournalEvent): JournalEvent {
  return { ...event, actor: 'Deckmate', transitions: event.transitions?.map(transition => ({
    ...transition,
    from: transition.from === null ? null : readCardState(transition.from)!,
    to: transition.to === null ? null : readCardState(transition.to)!,
  })) };
}

/** Validate one parsed journal entry; the cache keeps this result per path and bytes, so it is pure. */
function eventOf(filename: string, file: ManagedMarkdownFile): JournalEvent {
  if (!validEvent(file.metadata)) throw new Error(serverText(messages).invalidEntry);
  const event = file.metadata;
  if (!filename.endsWith(`-${event.id}.md`)) throw new Error(serverText(messages).idMismatch);
  return normalizeActivityEvent(event);
}

/** A journal listing, newest first, with the resolved root that scans read entries beneath. */
export interface JournalListing { rootDirectory: string; files: string[] }

/** 2026-11-06: every journal reader, notifications included, lists here and reads through journalEntries: one format, one validator, one scan. */
export async function listJournal(root: string, cursor?: string): Promise<JournalListing> {
  const rootDirectory = await realpath(root);
  const files = (await listManagedMarkdown(root, directory)).filter(filename => filenamePattern.test(filename.split('/').at(-1)!))
    .sort().reverse().filter(filename => !cursor || filename.split('/').at(-1)! < cursor);
  return { rootDirectory, files };
}

// 2026-11-06: entries are read a chunk at a time, in parallel, only when the consumer reaches the chunk:
// a dense deck fills its page from the first files, a sparse one still scans its window in a few round trips.
const readAhead = 64;

/** Entries of `files` in their order; null marks an unreadable or mismatched entry. Results are shared: never edit them. */
export async function* journalEntries(listing: JournalListing, files: readonly string[]): AsyncGenerator<JournalEvent | null> {
  for (let start = 0; start < files.length; start += readAhead) {
    yield* await Promise.all(files.slice(start, start + readAhead).map(filename =>
      scanManagedMarkdown(listing.rootDirectory, filename, 'activity-event', file => eventOf(filename, file)).catch(() => null)));
  }
}

/**
 * Read the entire journal, oldest first, for Journey step metrics (2026-11-04).
 * Metrics are infrequent, and pagination would undercount returns. Count unreadable entries without failing the read.
 */
export async function readWholeActivity(root: string): Promise<{ events: DeckActivityEvent[]; unreadable: number }> {
  const events: DeckActivityEvent[] = [];
  let unreadable = 0;
  const listing = await listJournal(root);
  for await (const event of journalEntries(listing, [...listing.files].reverse())) {
    if (event) events.push(event);
    else unreadable += 1;
  }
  return { events, unreadable };
}

/** 2026-11-03: Bound file reads independently of page size; sparse deck histories can continue with a cursor. */
const scanLimit = 500;
/**
 * 2026-11-29: past those first files a short page keeps reading while the request is young. In a long journal a quiet
 * card's page came back with two entries and Show more under them; the time, not the file count, bounds the answer.
 */
const scanBudgetMs = 250;
const scanDone = (scanned: number, started: number) => scanned >= scanLimit && performance.now() - started > scanBudgetMs;

export async function readActivity(root: string, deckId: string, limit = 10, cursor?: string): Promise<DeckActivityPage> {
  if (cursor && !filenamePattern.test(cursor)) throw new Error(serverText(messages).invalidCursor);
  const pageSize = Math.max(1, Math.min(50, Math.trunc(limit) || 10));
  const listing = await listJournal(root, cursor);
  const { files } = listing;
  const events: DeckActivityEvent[] = [];
  const warnings: string[] = [];
  let scanned = 0;
  const started = performance.now();
  for await (const event of journalEntries(listing, files)) {
    scanned += 1;
    if (!event) { if (!warnings.length) warnings.push(serverText(messages).unreadable); }
    else if (event.deckIds.includes(deckId)) events.push(displayActivityEvent(event, serverLang()));
    if (events.length >= pageSize || scanDone(scanned, started)) break;
  }
  return { events, nextCursor: scanned < files.length ? files[scanned - 1].split('/').at(-1)! : null, warnings };
}

export async function readCardActivity(root: string, cardId: string, limit = 20, cursor?: string): Promise<CardHistoryPage> {
  if (cursor && !filenamePattern.test(cursor)) throw new Error(serverText(messages).invalidCursor);
  const pageSize = Math.max(1, Math.min(20, Math.trunc(limit) || 20));
  const listing = await listJournal(root, cursor);
  const { files } = listing;
  const events: CardHistoryEvent[] = [];
  const warnings: string[] = [];
  let scanned = 0;
  const started = performance.now();
  for await (const event of journalEntries(listing, files)) {
    scanned += 1;
    if (!event) { if (!warnings.length) warnings.push(serverText(messages).unreadable); }
    else if (event.cards.some(card => card.id === cardId)) events.push(cardHistoryEvent(event, cardId, serverLang()));
    if (events.length >= pageSize || scanDone(scanned, started)) break;
  }
  return { events, nextCursor: scanned < files.length ? files[scanned - 1].split('/').at(-1)! : null, warnings };
}
