import { defineText, englishPlural, formatNumber, locale, russianPlural, textNow, useLang, useText } from '../i18n.ts';
import { kindLabel, priorityLabel, stateLabel } from '../locales/common.ts';
import { collectProjectTags, validTagName } from '../../src/project-tags.ts';
import { TagSelectionList } from './TagPicker.tsx';
import { CardTags } from './CardTags.tsx';
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import { Archive, ArchiveRestore, Bookmark, CalendarDays, Check, CopyPlus, Crown, Download, FileText, Flag, Hand, IterationCw, LoaderCircle, MoreHorizontal, NotebookText, RotateCcw, Route, Search, Tags, Trash2, UserRound, X } from 'lucide-react';
import type { BulkChange, CopyProperty } from '../../src/bulk-contracts.ts';
import { deckAcceptsCard, type CardContent, type CardPriority, type CatalogCard, type CatalogView } from '../../src/catalog-contracts.ts';
import { cardExportColumns, defaultCardExportColumns, exportCardsCsv, type CardExportColumnId } from '../../src/card-export.ts';
import type { DataSource } from '../../src/workspace-contracts.ts';
import { cardReferenceQuery, shortReference } from '../../src/references.ts';
import { OwnerLabel } from './CardOwnerAvatar.tsx';
import { PriorityIcon } from './PriorityIcon.tsx';
import { EffortIcon } from './EffortIcon.tsx';
import { DependencyStateWarning, dependencyConflicts, type DependencyConflict } from './DependencyWarning.tsx';
import { DialogCloseButton, DialogHeader } from './ui/dialog-header.tsx';
import { Button } from './ui/button.tsx';
import { HeldWhileClosing } from './ui/held-while-closing.tsx';
import { BULK_SHORTCUTS, isSingleKeyShortcut, matchShortcut, shortcutTargetBlocked } from '../keyboard-shortcuts.ts';
import { useSingleKeyShortcuts } from '../single-key-preference.ts';
import { currentMember } from '../current-member.ts';
import { orderedRunChoices, runChoiceLabel } from '../run-label.ts';
import { failureMessage } from '../failure-message.ts';
import { catalogStore } from '../catalog-store.ts';
import { moveFocus } from '../focus.ts';
import { useMenuHandoff } from '../useMenuHandoff.ts';
import { AgentQueueHint } from './AgentQueueHint.tsx';
import { formatShortcut, shortcutAria } from '../shortcut-format.ts';
import '../bulk-actions.css';

const text = defineText({
  selectFirst: "Select cards first",
  wait: "Wait for the current action to finish",
  limit: "Limit: 1,000 cards per action",
  sandbox: "Changes are available in the test copy",
  restoreFirst: "Restore cards from Trash first",
  tasksOnly: "Select only Task Cards",
  individualReturn: "Open each card to return it from review with a reason.",
  tasksDocs: "Select Task or Doc Cards",
  noNested: "Selected cards have Sub Cards: nested families are not supported",
  unarchiveFirst: "Remove cards from Archive first",
  journeyHero: "The Journey manages its cards’ Hero",
  convertHero: "A Hero Card cannot become a Task or Doc",
  convertJourney: "Journey cards cannot change type",
  separateTask: "Create a separate Task Card for a project document",
  unconfirmed: "Not all changes were confirmed. See the error message in Decks and check the remaining selection.",
  saveFailed: "Could not save changes.",
  requestedCards: "Cards in this request:",
  markdownFailed: (title: string) => `Could not load Markdown: ${title}`,
  exportChanged: (title: string) => `Card changed during export: ${title}. Refresh the selection.`,
  markdownMissing: (title: string) => `The server did not return complete Markdown: ${title}`,
  csvReady: (count: number) => `CSV ready: ${new Intl.NumberFormat(locale("en")).format(count)} ${englishPlural(count, "card", "cards")}.`,
  csvFailed: "Could not prepare CSV.",
  differentValues: (count: number) => `${new Intl.NumberFormat(locale("en")).format(count)} ${englishPlural(count, "different value", "different values")}`,
  chooseMixed: "Choose a value or explicitly clear it for all selected cards.",
  chooseValue: "Choose a value",
  noDeck: "No deck",
  noMembers: "No members in this project yet.",
  handHint: "Hand stores a member’s personal queue and does not change Owner.",
  effortHint: (sum: string) => `Total Effort: ${sum}. The new value applies to each selected card.`,
  heroHint: "Selected Task and Doc Cards become Sub Cards of the new Hero.",
  addTag: (tag: string) => `Add “${tag}”`,
  removeTagsHint: "Search tags on the selected cards.",
  noTagsToRemove: "The selected cards have no tags to remove.",
  convertHint: "Changes the selected cards’ type and Deck. Content is kept.",
  copyHint: "Title, Markdown and checklist are always copied. Choose extra properties; copies get new IDs.",
  exportHint: "CSV · UTF-8 · “;” delimiter. Full Markdown is loaded only when its column is selected.",
  csvReference: "Reference",
  csvId: "ID",
  csvTitle: "Title",
  csvState: "State",
  csvParent: "Hero",
  csvArchived: "Archived",
  csvDeleted: "Deleted",
  csvPath: "Source path",
  csvContent: "Markdown",
  reopen: (state: string) => `Reopen · ${state}`,
  archiveConfirm: (count: number) => `Archive ${new Intl.NumberFormat(locale("en")).format(count)} ${englishPlural(count, "card", "cards")}? Data is kept; use Remove Archive to restore them.`,
  unarchiveConfirm: (count: number) => `Restore ${new Intl.NumberFormat(locale("en")).format(count)} ${englishPlural(count, "card", "cards")} from Archive?`,
  deleteConfirm: (count: number) => `Move ${new Intl.NumberFormat(locale("en")).format(count)} ${englishPlural(count, "card", "cards")} to Trash? Files are kept and cards can be restored.`,
  restoreConfirm: (count: number) => `Restore ${new Intl.NumberFormat(locale("en")).format(count)} ${englishPlural(count, "card", "cards")} from Trash? Their Archive status is kept.`,
  deleteHeroHint: "The Hero’s Sub Cards also move to Trash.",
  restoreHeroHint: "The selected Hero’s Sub Cards are also restored.",
  actions: "Bulk actions",
  close: "Close bulk action",
  conflict: "The selected cards or catalog changed. Your form values were kept.",
  useCurrent: "Use current data",
  invalid: "Check required fields and allowed values.",
  applyCount: (count: number) => `Apply to ${new Intl.NumberFormat(locale("en")).format(count)} ${englishPlural(count, "card", "cards")}`,
  copyCount: (count: number) => `Copy ${new Intl.NumberFormat(locale("en")).format(count)} ${englishPlural(count, "card", "cards")}`,
  selectedCount: (count: number) => `${new Intl.NumberFormat(locale("en")).format(count)} ${englishPlural(count, "card", "cards")} selected`,
  uiHand: "Hand",
  uiBookmark: "Bookmark",
  uiRun: "Run",
  uiMilestone: "Milestone",
  uiDueDate: "Due date",
  uiHeroCard: "Hero Card",
  uiEffort: "Effort",
  uiPriority: "Priority",
  uiOwner: "Owner",
  uiTags: "Tags",
  uiDocCardTask: "Doc Card / Task",
  uiCopyCards: "Duplicate cards",
  uiExportCSV: "Export CSV",
  uiDone: "Done",
  uiArchive: "Archive",
  uiTracks: "Tracks",
  uiRemoveArchive: "Remove Archive",
  uiMoveToTrash: "Move to Trash",
  uiRestoreFromTrash: "Restore from Trash",
  uiCurrent: "Current",
  uiDeck: "Deck",
  uiAddToHand: "Add to Hand",
  uiRemoveFromHand: "Remove from Hand",
  uiUnassigned: "Unassigned",
  uiFindAHand: "Find a Hand…",
  uiFindAnOwner: "Find an owner…",
  uiBookmarked: "Bookmarked",
  uiNotBookmarked: "Not bookmarked",
  uiBookmarkAll: "Bookmark all",
  uiClearBookmarks: "Clear bookmarks",
  uiNone: "None",
  uiClear: "Clear",
  uiClearDueDate: "Clear due date",
  uiClearEffort: "Clear effort",
  uiFindExisting: "Find existing",
  uiCreateNew: "Create new",
  uiHeroTitle: "Hero title",
  uiCreateCardInDeck: "Create card in Deck",
  uiChooseDeck: "Choose Deck",
  uiFindAHeroDocCard: "Find a Hero / Doc Card…",
  uiRemoveParent: "Remove parent",
  uiHeroCards: "Hero Cards",
  uiDocCards: "Doc Cards",
  uiAddTags: "Add tags",
  uiRemoveTags: "Remove tags",
  uiType: "Type",
  uiDocCard: "Doc Card",
  uiCopyProperties: "Copy properties",
  uiColumns: "Columns",
  uiDefaultColumns: "Default columns",
  uiMarkAsDone: "Mark as Done",
  uiCreateHero: "Create Hero",
  uiMoreActions: "More actions",
  organization: "Organization",
  properties: "Properties",
  export: "Export",
  lifecycle: "Lifecycle",
  addToTrack: "Add to Track",
  noTracks: "No Tracks in this project yet",
  trackHint: "Adds the Track without removing existing links.",
  trackAlreadyAdded: (title: string) => `${title} — already on every selected card`,
  tracksAlreadyAdded: "Every selected card is already on all project Tracks.",
  saving: "Saving changes…",
  uiCancel: "Cancel"
}, {
  selectFirst: "Сначала выберите карточки",
  wait: "Дождитесь завершения текущей операции",
  limit: "Лимит — 1000 карточек за операцию",
  sandbox: "Изменения доступны в тестовой копии",
  restoreFirst: "Сначала восстановите карточки из корзины",
  tasksOnly: "Выберите только Task Cards",
  individualReturn: "Откройте каждую карточку для возврата с приёмки с указанием причины.",
  tasksDocs: "Выберите Task или Doc Cards",
  noNested: "У выбранных карточек есть Sub Cards: вложенные семьи недоступны",
  unarchiveFirst: "Сначала верните карточки из архива",
  journeyHero: "Hero карточек Journey управляется самим Journey",
  convertHero: "Hero Card не преобразуется в Task или Doc",
  convertJourney: "Карточки Journey нельзя преобразовать в другой тип",
  separateTask: "Для документа проекта создайте отдельную Task Card",
  unconfirmed: "Не все изменения подтверждены. Прочитайте сообщение об ошибке в Decks и проверьте оставшийся выбор.",
  saveFailed: "Не удалось сохранить изменения.",
  requestedCards: "Карточки в этом запросе:",
  markdownFailed: (title: string) => `Не удалось загрузить Markdown: ${title}`,
  exportChanged: (title: string) => `Карточка изменилась во время экспорта: ${title}. Обновите выбор.`,
  markdownMissing: (title: string) => `Сервер не вернул полный Markdown: ${title}`,
  csvReady: (count: number) => `CSV подготовлен: ${new Intl.NumberFormat(locale("ru")).format(count)} ${russianPlural(count, 'карточка', 'карточки', 'карточек')}.`,
  csvFailed: "Не удалось подготовить CSV.",
  differentValues: (count: number) => `${new Intl.NumberFormat(locale("ru")).format(count)} ${russianPlural(count, 'разное значение', 'разных значения', 'разных значений')}`,
  chooseMixed: "Выберите новое значение для всех карточек или очистите поле.",
  chooseValue: "Выберите значение",
  noDeck: "Без колоды",
  noMembers: "В проекте пока нет участников.",
  handHint: "Hand хранит личную очередь участника и не меняет исполнителя.",
  effortHint: (sum: string) => `Суммарная оценка: ${sum}. Новое значение будет задано каждой выбранной карточке.`,
  heroHint: "Выбранные Task и Doc Cards станут Sub Cards нового Hero.",
  addTag: (tag: string) => `Добавить «${tag}»`,
  removeTagsHint: "Поиск только по тегам выбранных карточек.",
  noTagsToRemove: "У выбранных карточек нет тегов, которые можно убрать.",
  convertHint: "Изменяется тип выбранных карточек и их колода. Содержимое сохраняется.",
  copyHint: "Название, Markdown и чеклист копируются всегда. Выберите дополнительные свойства; копии получат новые ID.",
  exportHint: "CSV · UTF-8 · разделитель «;». Markdown загружается полностью только при выборе этого столбца.",
  csvReference: "Ссылка",
  csvId: "ID",
  csvTitle: "Название",
  csvState: "Состояние",
  csvParent: "Hero",
  csvArchived: "В архиве",
  csvDeleted: "В корзине",
  csvPath: "Путь к файлу",
  csvContent: "Markdown",
  reopen: (state: string) => `Вернуть в план · ${state}`,
  // 2026-11-16: the Russian confirms decline the noun with the count (one, few and many forms).
  archiveConfirm: (count: number) => `Архивировать ${new Intl.NumberFormat(locale("ru")).format(count)} ${russianPlural(count, 'карточку', 'карточки', 'карточек')}? Их данные сохранятся; вернуть карточки можно через «Убрать из архива».`,
  unarchiveConfirm: (count: number) => `Вернуть ${new Intl.NumberFormat(locale("ru")).format(count)} ${russianPlural(count, 'карточку', 'карточки', 'карточек')} из архива?`,
  deleteConfirm: (count: number) => `Переместить ${new Intl.NumberFormat(locale("ru")).format(count)} ${russianPlural(count, 'карточку', 'карточки', 'карточек')} в корзину? Файлы сохраняются, карточки можно восстановить.`,
  restoreConfirm: (count: number) => `Восстановить ${new Intl.NumberFormat(locale("ru")).format(count)} ${russianPlural(count, 'карточку', 'карточки', 'карточек')} из корзины? Их состояние архива сохранится.`,
  deleteHeroHint: "Вместе с Hero в корзину попадут его Sub Cards.",
  restoreHeroHint: "Sub Cards выбранного Hero также будут восстановлены.",
  actions: "Массовые действия",
  close: "Закрыть массовое действие",
  conflict: "Выбранные карточки или каталог изменились. Значения формы сохранены.",
  useCurrent: "Использовать актуальные данные",
  invalid: "Проверьте обязательные поля и допустимые значения.",
  applyCount: (count: number) => `Применить к ${new Intl.NumberFormat(locale("ru")).format(count)} ${russianPlural(count, 'карточке', 'карточкам', 'карточкам')}`,
  copyCount: (count: number) => `Скопировать ${new Intl.NumberFormat(locale("ru")).format(count)} ${russianPlural(count, 'карточку', 'карточки', 'карточек')}`,
  selectedCount: (count: number) => `Карточек выбрано: ${new Intl.NumberFormat(locale("ru")).format(count)}`,
  uiHand: "Hand",
  uiBookmark: "Закладка",
  uiRun: "Run",
  uiMilestone: "Milestone",
  uiDueDate: "Срок",
  uiHeroCard: "Hero Card",
  uiEffort: "Оценка",
  uiPriority: "Приоритет",
  uiOwner: "Исполнитель",
  uiTags: "Теги",
  uiDocCardTask: "Doc Card / Task",
  uiCopyCards: "Создать копии карточек",
  uiExportCSV: "Экспорт CSV",
  uiDone: "Принять",
  uiArchive: "В архив",
  uiTracks: "Треки",
  uiRemoveArchive: "Убрать из архива",
  uiMoveToTrash: "В корзину",
  uiRestoreFromTrash: "Восстановить из корзины",
  uiCurrent: "Сейчас",
  uiDeck: "Колода",
  uiAddToHand: "В Hand",
  uiRemoveFromHand: "Убрать из Hand",
  uiUnassigned: "Без исполнителя",
  uiFindAHand: "Найти Hand…",
  uiFindAnOwner: "Найти исполнителя…",
  uiBookmarked: "С закладкой",
  uiNotBookmarked: "Без закладки",
  uiBookmarkAll: "Закладки всем",
  uiClearBookmarks: "Снять закладки",
  uiNone: "Нет",
  uiClear: "Очистить",
  uiClearDueDate: "Снять срок",
  uiClearEffort: "Снять оценку",
  uiFindExisting: "Найти существующую",
  uiCreateNew: "Создать новую",
  uiHeroTitle: "Название Hero",
  uiCreateCardInDeck: "Создать карточку в колоде",
  uiChooseDeck: "Выбрать колоду",
  uiFindAHeroDocCard: "Найти Hero / Doc Card…",
  uiRemoveParent: "Отвязать родителя",
  uiHeroCards: "Hero Cards",
  uiDocCards: "Doc Cards",
  uiAddTags: "Добавить теги",
  uiRemoveTags: "Убрать теги",
  uiType: "Тип",
  uiDocCard: "Doc Card",
  uiCopyProperties: "Копируемые свойства",
  uiColumns: "Столбцы",
  uiDefaultColumns: "Столбцы по умолчанию",
  uiMarkAsDone: "Принять",
  uiCreateHero: "Создать Hero",
  uiMoreActions: "Ещё действия",
  organization: "Организация",
  properties: "Свойства",
  export: "Экспорт",
  lifecycle: "Жизненный цикл",
  addToTrack: "Добавить в трек",
  noTracks: "В проекте ещё нет треков",
  trackHint: "Добавляет трек, сохраняя существующие связи.",
  trackAlreadyAdded: (title: string) => `${title} — уже добавлен ко всем выбранным карточкам`,
  tracksAlreadyAdded: "Каждая выбранная карточка уже добавлена во все треки проекта.",
  saving: "Сохраняем изменения…",
  uiCancel: "Отмена"
});


class LocalizedExportError extends Error {
  constructor(readonly localizedMessage: () => string) {
    super(localizedMessage());
  }
}

type ActionId = 'hand' | 'bookmark' | 'run' | 'milestone' | 'dueDate' | 'parent' | 'track' | 'effort' | 'priority' | 'owner' | 'tags' | 'convert' | 'duplicate' | 'export' | 'done' | 'archive' | 'delete' | 'restore' | 'unarchive';
const actions = [
  { id: 'hand', get label() { return textNow(text).uiHand; }, Icon: Hand }, { id: 'bookmark', get label() { return textNow(text).uiBookmark; }, Icon: Bookmark },
  { id: 'run', get label() { return textNow(text).uiRun; }, Icon: IterationCw }, { id: 'milestone', get label() { return textNow(text).uiMilestone; }, Icon: Flag },
  { id: 'dueDate', get label() { return textNow(text).uiDueDate; }, Icon: CalendarDays }, { id: 'parent', get label() { return textNow(text).uiHeroCard; }, Icon: Crown },
  { id: 'track', get label() { return textNow(text).addToTrack; }, Icon: Route },
  { id: 'effort', get label() { return textNow(text).uiEffort; }, Icon: EffortIcon }, { id: 'priority', get label() { return textNow(text).uiPriority; }, Icon: null },
  { id: 'owner', get label() { return textNow(text).uiOwner; }, Icon: UserRound }, { id: 'tags', get label() { return textNow(text).uiTags; }, Icon: Tags },
  { id: 'convert', get label() { return textNow(text).uiDocCardTask; }, Icon: FileText },
  { id: 'duplicate', get label() { return textNow(text).uiCopyCards; }, Icon: CopyPlus }, { id: 'export', get label() { return textNow(text).uiExportCSV; }, Icon: Download },
  { id: 'done', get label() { return textNow(text).uiDone; }, Icon: Check }, { id: 'archive', get label() { return textNow(text).uiArchive; }, Icon: Archive },
] as const;
const actionGroups: { key: 'organization' | 'properties' | 'export' | 'lifecycle'; ids: ActionId[] }[] = [
  { key: 'organization', ids: ['hand', 'track', 'parent', 'run', 'milestone', 'bookmark', 'duplicate'] },
  { key: 'properties', ids: ['owner', 'tags', 'effort', 'priority', 'dueDate'] },
  { key: 'export', ids: ['export'] },
  { key: 'lifecycle', ids: ['done', 'convert', 'archive', 'unarchive', 'delete', 'restore'] },
];
const copyProperties: { id: CopyProperty; label: string }[] = [
  { id: 'owner', get label() { return textNow(text).uiOwner; } }, { id: 'effort', get label() { return textNow(text).uiEffort; } }, { id: 'priority', get label() { return textNow(text).uiPriority; } },
  { id: 'tags', get label() { return textNow(text).uiTags; } }, { id: 'run', get label() { return textNow(text).uiRun; } }, { id: 'milestone', get label() { return textNow(text).uiMilestone; } },
  { id: 'dueDate', get label() { return textNow(text).uiDueDate; } }, { id: 'tracks', get label() { return textNow(text).uiTracks; } },
];
const extraActions = [{ id: 'unarchive', get label() { return textNow(text).uiRemoveArchive; }, Icon: ArchiveRestore }, { id: 'delete', get label() { return textNow(text).uiMoveToTrash; }, Icon: Trash2 }, { id: 'restore', get label() { return textNow(text).uiRestoreFromTrash; }, Icon: RotateCcw }] as const;
const bulkActionByShortcut: Record<string, ActionId> = {
  'bulk-owner': 'owner', 'bulk-tags': 'tags', 'bulk-hand': 'hand', 'bulk-effort': 'effort',
  'bulk-priority': 'priority', 'bulk-run': 'run', 'bulk-milestone': 'milestone', 'bulk-parent': 'parent',
  'bulk-archive': 'archive', 'bulk-done': 'done', 'bulk-bookmark': 'bookmark', 'bulk-delete': 'delete',
};

function shortcutForBulkAction(action: ActionId) {
  const entry = Object.entries(bulkActionByShortcut).find(([, actionId]) => actionId === action);
  return BULK_SHORTCUTS.find(shortcut => shortcut.id === entry?.[0]);
}

interface Draft {
  query: string; memberId: string; mode: 'add' | 'remove'; name: string | undefined; date: string | undefined;
  parentId: string | undefined; heroMode: 'existing' | 'new'; heroTitle: string; heroDeckId: string;
  effort: string | undefined; priority: CardPriority | '' | undefined; owner: string | undefined; tags: string[];
  cardKind: 'task' | 'doc'; deckId: string; properties: CopyProperty[]; columns: CardExportColumnId[];
}

// 2026-11-18: mixed values cannot share the draft value that requests an explicit clear.
function commonValue<T extends string>(cards: CatalogCard[], value: (card: CatalogCard) => T): T | '' | undefined {
  const first = cards[0] ? value(cards[0]) : '';
  return cards.every(card => value(card) === first) ? first : undefined;
}
function initialDraft(cards: CatalogCard[], action: ActionId): Draft {
  return { query: '', memberId: '', mode: action === 'bookmark' && cards.every(card => card.bookmarked) ? 'remove' : 'add',
    name: commonValue(cards, card => action === 'run' ? card.run ?? '' : card.milestone ?? ''),
    date: commonValue(cards, card => card.dueDate ?? ''), parentId: commonValue(cards, card => card.parentId ?? ''),
    heroMode: 'existing', heroTitle: '', heroDeckId: '', effort: commonValue(cards, card => card.effort == null ? '' : String(card.effort)),
    priority: commonValue(cards, card => card.priority ?? ''), owner: commonValue(cards, card => card.owner ?? ''), tags: [],
    cardKind: cards.every(card => card.kind === 'doc') ? 'task' : 'doc', deckId: commonValue(cards, card => card.deckId ?? '') ?? '',
    properties: copyProperties.map(property => property.id), columns: [...defaultCardExportColumns] };
}
function isDate(value: string) {
  return /^\d{4}-\d{2}-\d{2}$/u.test(value) && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
}

interface BulkActionsProps {
  cards: CatalogCard[];
  catalog: CatalogView;
  pending: boolean;
  onAction: (change: BulkChange) => Promise<boolean>;
  onOpenDeck?: () => void;
  overflowSelection?: ReactNode;
  source: DataSource;
  writable?: boolean;
}

export function BulkActions({ cards, catalog, pending, onAction, onOpenDeck, overflowSelection, source, writable = source === 'sandbox' }: BulkActionsProps) {
  const singleKeys = useSingleKeyShortcuts();
  const t = useText(text);
  const lang = useLang();
  const amount = (value: number) => formatNumber(value, 2, lang);
  const selected = useMemo(() => [...new Map(cards.map(card => [card.id, card])).values()], [cards]);
  const commonPriority = selected.every(card => card.priority === selected[0]?.priority) ? selected[0]?.priority ?? null : null;
  const [menu, setMenu] = useState<ActionId | 'more' | null>(null);
  const [draft, setDraft] = useState<Draft>(() => initialDraft(selected, 'owner'));
  const [baseSignature, setBaseSignature] = useState('');
  const [running, setRunning] = useState(false);
  const [errorMessage, setError] = useState<string | (() => string)>('');
  const [failedStateCards, setFailedStateCards] = useState<CatalogCard[]>([]);
  const error = typeof errorMessage === 'function' ? errorMessage() : errorMessage;
  const [noticeMessage, setNotice] = useState<string | (() => string)>('');
  const notice = typeof noticeMessage === 'function' ? noticeMessage() : noticeMessage;
  // Confirm bulk completion when selected cards have unfinished prerequisites.
  const [confirmingDependencies, setConfirmingDependencies] = useState(false);
  const [dependenciesConfirmed, setDependenciesConfirmed] = useState(false);
  const inFlight = useRef(false);
  const duplicateIds = useRef(new Map<string, string>());
  const newHeroId = useRef<string | null>(null);
  const exportRequest = useRef<AbortController | null>(null);
  const opener = useRef<HTMLElement | null>(null);
  const moreButton = useRef<HTMLButtonElement | null>(null);
  const actionBar = useRef<HTMLDivElement | null>(null);
  const [compact, setCompact] = useState(false);
  const menuHandoff = useMenuHandoff();
  const dialog = useRef<HTMLDivElement | null>(null);
  const saveStatus = useRef<HTMLParagraphElement>(null);
  const saveError = useRef<HTMLDivElement>(null);
  const wasWriting = useRef(false);
  const currentSelection = useRef('');
  const id = useId();
  const selectionKey = source + ':' + selected.map(card => card.id).sort().join('|');
  currentSelection.current = selectionKey;
  const signature = JSON.stringify([source, catalog.manifestHash, catalog.optionsHash, selected.map(card => [card.id, card.sourceHash])]);
  const busy = pending || running;
  const writing = running && menu !== 'export';
  const overLimit = selected.length > 1000;
  const taskOnly = selected.length > 0 && selected.every(card => card.kind === 'task');
  const conflict = Boolean(menu && menu !== 'more' && baseSignature !== signature);
  const mutationDisabled = busy || !writable || source !== 'sandbox' || overLimit || selected.length === 0;
  const dialogOpen = menu !== null && menu !== 'more';
  const actionLabel = actions.find(action => action.id === menu)?.label ?? extraActions.find(action => action.id === menu)?.label ?? '';
  const members = catalog.members ?? [];
  const effortCards = selected.filter(card => typeof card.effort === 'number' && Number.isFinite(card.effort));
  const effortSum = effortCards.reduce((sum, card) => sum + card.effort!, 0);
  const effortLabel = effortCards.length ? amount(effortSum) : '—';
  const query = draft.query.trim().toLocaleLowerCase('ru');
  const knownTags = useMemo(() => collectProjectTags(catalog.cards, catalog.projectTags), [catalog.cards, catalog.projectTags]);
  const assignedTagNames = useMemo(() => new Set(selected.flatMap(card => card.tags ?? [])), [selected]);
  const removingTags = menu === 'tags' && draft.mode === 'remove';
  const tagChoices = removingTags ? knownTags.filter(tag => assignedTagNames.has(tag.name)) : knownTags;
  const newTag = draft.query.trim();
  const currentTrackIds = new Set(menu === 'track' ? catalog.tracks.filter(track => selected.every(card => card.trackIds.includes(track.id))).map(track => track.id) : []);
  const trackChoice = menu === 'track' && catalog.tracks.find(track => track.id === draft.name && !currentTrackIds.has(track.id));
  const mixedFields: Partial<Record<ActionId | 'more', boolean>> = { owner: draft.owner === undefined, priority: draft.priority === undefined,
    effort: draft.effort === undefined, dueDate: draft.date === undefined, run: draft.name === undefined,
    milestone: draft.name === undefined, parent: draft.heroMode === 'existing' && draft.parentId === undefined };
  const needsMixedChoice = menu !== null && mixedFields[menu] === true;
  const needsChoice = needsMixedChoice || menu === 'track' && !trackChoice || menu === 'tags' && !draft.tags.length;
  const submitDisabled = needsChoice || conflict || (menu === 'export' ? busy || overLimit || !selected.length || !draft.columns.length : mutationDisabled);
  const compatibleDecks = catalog.decks.filter(deck => menu === 'convert' ? deckAcceptsCard(deck.kind, draft.cardKind) : selected.every(card => deckAcceptsCard(deck.kind, card.kind)));
  const parentsWithChildren = useMemo(() => new Set(catalog.cards.map(card => card.parentId).filter(Boolean)), [catalog.cards]);
  const selectedIds = useMemo(() => new Set(selected.map(card => card.id)), [selected]);
  const parentCandidates = useMemo(() => catalog.cards.filter(card => (card.kind === 'hero' || card.kind === 'doc')
    && !card.parentId && !card.journey && !card.archived && !card.deleted && !selectedIds.has(card.id)), [catalog.cards, selectedIds]);
  const cardsById = useMemo(() => new Map(catalog.cards.map(card => [card.id, card])), [catalog.cards]);
  // Unfinished prerequisites of the cards selected for bulk completion.
  const doneConflicts: DependencyConflict[] = useMemo(() => menu === 'done' && draft.mode === 'add'
    ? dependencyConflicts(selected, cardsById, 'done')
    : [], [menu, draft.mode, selected, cardsById]);
  const directActions: ActionId[] = compact ? [] : ['owner', 'tags'];

  useLayoutEffect(() => {
    const bar = actionBar.current?.closest('.card-selection-bar') ?? actionBar.current?.parentElement;
    if (!bar) return;
    const measure = () => {
      const style = getComputedStyle(bar);
      const width = bar.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
      setCompact(width <= 520);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(bar);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    menuHandoff.cancel();
    exportRequest.current?.abort();
    if (!inFlight.current) { setMenu(null); setError(''); setFailedStateCards([]); setConfirmingDependencies(false); setDependenciesConfirmed(false); }
  }, [selectionKey, menuHandoff.cancel]);
  useEffect(() => { duplicateIds.current.clear(); newHeroId.current = null; }, [source]);
  useEffect(() => () => exportRequest.current?.abort(), []);
  useLayoutEffect(() => {
    if (dialogOpen && writing) moveFocus(saveStatus.current, { preventScroll: true });
    else if (dialogOpen && wasWriting.current) moveFocus(saveError.current, { preventScroll: true });
    wasWriting.current = writing;
  }, [dialogOpen, writing]);
  useEffect(() => {
    function handleBulkShortcut(event: KeyboardEvent) {
      if (shortcutTargetBlocked(event, 'bulk') || !writable || source !== 'sandbox') return;
      const shortcut = matchShortcut(event, BULK_SHORTCUTS);
      if (!shortcut) return;
      const target = event.target instanceof Element ? event.target : null;
      if (shortcut.id === 'bulk-assign-me' && target?.closest('button, a, input, select, textarea, [role="button"], [role="checkbox"]')) return;
      if (shortcut.id === 'bulk-deck') {
        if (!onOpenDeck || mutationDisabled) return;
        event.preventDefault(); event.stopImmediatePropagation();
        onOpenDeck();
        return;
      }
      if (shortcut.id === 'bulk-assign-me') {
        const member = currentMember(members);
        if (!member || reason('owner')) return;
        event.preventDefault(); event.stopImmediatePropagation();
        void mutate({ kind: 'properties', owner: member.label });
        return;
      }
      const action = bulkActionByShortcut[shortcut.id];
      if (!action || reason(action)) return;
      event.preventDefault(); event.stopImmediatePropagation();
      openAction(action, document.activeElement instanceof HTMLElement ? document.activeElement : undefined);
    }
    window.addEventListener('keydown', handleBulkShortcut, true);
    return () => window.removeEventListener('keydown', handleBulkShortcut, true);
  });

  function update<K extends keyof Draft>(key: K, value: Draft[K]) { setDraft(previous => ({ ...previous, [key]: value })); }
  function reason(action: ActionId): string | null {
    if (!selected.length) return t.selectFirst;
    if (busy) return t.wait;
    if (overLimit) return t.limit;
    if (action !== 'export' && (!writable || source !== 'sandbox')) return t.sandbox;
    if (action !== 'export' && action !== 'restore' && selected.some(card => card.deleted)) return t.restoreFirst;
    if (action === 'done' && !taskOnly) return t.tasksOnly;
    if (action === 'track' && !catalog.tracks.length) return t.noTracks;
    if (action === 'parent' && selected.some(card => card.kind !== 'task' && card.kind !== 'doc')) return t.tasksDocs;
    if (action === 'parent' && selected.some(card => parentsWithChildren.has(card.id))) return t.noNested;
    if (action === 'parent' && selected.some(card => card.archived)) return t.unarchiveFirst;
    if (action === 'parent' && selected.some(card => card.journey)) return t.journeyHero;
    if (action === 'convert' && selected.some(card => card.kind === 'hero')) return t.convertHero;
    if (action === 'convert' && selected.some(card => card.journey)) return t.convertJourney;
    if (action === 'convert' && selected.some(card => !card.id.startsWith('card:') && !card.id.startsWith('task:'))) return t.separateTask;
    return null;
  }
  function openAction(action: ActionId, target?: HTMLElement) {
    if (reason(action)) return;
    const nextDraft = initialDraft(selected, action);
    if (action === 'convert') nextDraft.deckId = '';
    if (action === 'track') nextDraft.name = '';
    if (action === 'parent') nextDraft.heroDeckId = catalog.decks.find(deck => deckAcceptsCard(deck.kind, 'hero'))?.id ?? '';
    if (target) opener.current = target;
    setDraft(nextDraft); setBaseSignature(signature); setError(''); setNotice(''); setMenu(action);
    setFailedStateCards([]);
    setConfirmingDependencies(false); setDependenciesConfirmed(false);
  }
  function closeMenu() {
    if (inFlight.current) return;
    exportRequest.current?.abort();
    setMenu(null);
    setConfirmingDependencies(false); setDependenciesConfirmed(false);
    // 2026-11-26: this dialog is nonmodal. Give its keyboard back to the toolbar on dismissal, including when
    // the last focus was an error message. An outside click that already moved focus keeps its own target.
    if (dialog.current?.contains(document.activeElement)) restoreActionFocus();
  }
  function restoreActionFocus() {
    const target = opener.current?.isConnected && opener.current.getClientRects().length ? opener.current : moreButton.current;
    if (target?.isConnected) moveFocus(target, { preventScroll: true });
  }
  async function mutate(change: BulkChange) {
    if (inFlight.current || mutationDisabled || conflict) return;
    const store = catalogStore(source);
    const previousResult = store.getSnapshot();
    inFlight.current = true; setRunning(true); setError(''); setFailedStateCards([]);
    try {
      const saved = await onAction(change);
      if (saved) { duplicateIds.current.clear(); newHeroId.current = null; setMenu(null); }
      else {
        // 2026-11-11: edit returns false rather than throwing on HTTP refusal; keep its reason beside the unchanged form.
        const result = store.getSnapshot();
        const message = result !== previousResult ? result.error || result.warning : null;
        setError(() => message || (() => textNow(text).unconfirmed));
        if (change.kind === 'state') setFailedStateCards(selected);
      }
    } catch (failure) {
      setError(() => failureMessage(failure, textNow(text).saveFailed));
      if (change.kind === 'state') setFailedStateCards(selected);
    }
    finally { inFlight.current = false; setRunning(false); }
  }
  async function downloadCsv() {
    if (busy || inFlight.current || exportRequest.current || overLimit || !selected.length || !draft.columns.length || conflict) return;
    const controller = new AbortController();
    exportRequest.current = controller;
    const selectionAtStart = selectionKey;
    const selectedAtStart = selected;
    const columns = [...draft.columns];
    setRunning(true); setError('');
    try {
      const contentById = new Map<string, string>();
      if (columns.includes('content')) {
        // Four requests at a time avoid flooding the local parser when exporting a large selection.
        for (let offset = 0; offset < selectedAtStart.length; offset += 4) {
          await Promise.all(selectedAtStart.slice(offset, offset + 4).map(async card => {
            const response = await fetch(`/api/card-content?source=${source}&cardId=${encodeURIComponent(card.id)}`, { cache: 'no-store', signal: controller.signal });
            const content = await response.json() as CardContent & { message?: string };
            if (!response.ok) throw content.message ? new Error(content.message) : new LocalizedExportError(() => textNow(text).markdownFailed(card.title));
            if (content.sourceHash !== card.sourceHash) throw new LocalizedExportError(() => textNow(text).exportChanged(card.title));
            if (typeof content.markdown !== 'string') throw new LocalizedExportError(() => textNow(text).markdownMissing(card.title));
            contentById.set(card.id, content.markdown);
          }));
        }
      }
      if (controller.signal.aborted || currentSelection.current !== selectionAtStart) return;
      const csv = exportCardsCsv(selectedAtStart, columns, { catalog, contentById, origin: location.origin, source });
      const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
      const anchor = document.createElement('a');
      anchor.href = url; anchor.download = 'deckmate-cards-' + new Date().toISOString().slice(0, 10) + '.csv';
      document.body.append(anchor); anchor.click(); anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      setNotice(() => () => textNow(text).csvReady(selectedAtStart.length)); setMenu(null);
    } catch (failure) {
      if (!controller.signal.aborted) {
        controller.abort();
        setError(() => {
          if (failure instanceof LocalizedExportError) return failure.localizedMessage;
          return failureMessage(failure, textNow(text).csvFailed);
        });
      }
    } finally { if (exportRequest.current === controller) { exportRequest.current = null; setRunning(false); } }
  }

  function changeForAction(): BulkChange | null {
    if (!menu || menu === 'more' || menu === 'export') return null;
    switch (menu) {
      case 'hand': return draft.memberId ? { kind: 'hand', memberId: draft.memberId, mode: draft.mode } : null;
      case 'track': return trackChoice ? { kind: 'track', trackId: trackChoice.id, mode: 'add' } : null;
      case 'bookmark': return { kind: 'options', patch: { bookmarked: draft.mode === 'add' } };
      case 'run': case 'milestone': return { kind: 'options', patch: { [menu]: draft.name?.trim() || null } };
      case 'dueDate': return !draft.date || isDate(draft.date) ? { kind: 'options', patch: { dueDate: draft.date || null } } : null;
      case 'parent': {
        if (draft.heroMode === 'new') {
          if (!draft.heroTitle.trim() || !catalog.decks.some(deck => deck.id === draft.heroDeckId && deckAcceptsCard(deck.kind, 'hero'))) return null;
          newHeroId.current ??= 'card:' + crypto.randomUUID();
          return { kind: 'create-parent', cardId: newHeroId.current, title: draft.heroTitle.trim(), deckId: draft.heroDeckId };
        }
        const hero = parentCandidates.find(card => card.id === draft.parentId);
        return draft.parentId && !hero ? null : { kind: 'parent', parentId: hero?.id ?? null, parentSourceHash: hero?.sourceHash ?? null };
      }
      case 'effort': {
        const effort = draft.effort?.trim() ? Number(draft.effort) : null;
        return effort !== null && (!Number.isFinite(effort) || effort < 0) ? null : { kind: 'properties', effort };
      }
      case 'priority': return { kind: 'properties', priority: draft.priority || null };
      case 'owner': return !draft.owner || members.some(member => member.label === draft.owner) ? { kind: 'properties', owner: draft.owner || null } : null;
      case 'tags': {
        const tags = draft.tags;
        if (tags.length > 100 || tags.some(tag => tag.length > 80 || /[\u0000-\u001f]/u.test(tag) || removingTags && !assignedTagNames.has(tag))) return null;
        return { kind: 'tags', tags, mode: draft.mode };
      }
      case 'convert': return !draft.deckId || compatibleDecks.some(deck => deck.id === draft.deckId) ? { kind: 'convert', cardKind: draft.cardKind, deckId: draft.deckId || null } : null;
      case 'duplicate': {
        if (draft.deckId && !compatibleDecks.some(deck => deck.id === draft.deckId)) return null;
        const copies = selected.map(card => {
          if (!duplicateIds.current.has(card.id)) duplicateIds.current.set(card.id, 'card:' + crypto.randomUUID());
          return { cardId: card.id, newCardId: duplicateIds.current.get(card.id)! };
        });
        return { kind: 'duplicate', deckId: draft.deckId || null, properties: draft.properties, copies };
      }
      case 'done': {
        if (draft.mode === 'remove' && selected.some(card => card.state === 'review')) return null;
        return { kind: 'state', state: draft.mode === 'add' ? 'done' : 'not-started' };
      }
      case 'archive': return { kind: 'options', patch: { archived: true } };
      case 'unarchive': return { kind: 'options', patch: { archived: false } };
      case 'delete': return { kind: 'options', patch: { deleted: true } };
      case 'restore': return { kind: 'options', patch: { deleted: false } };
    }
  }

  function modeControl(addLabel: string, removeLabel: string, blockRemove = false) {
    return <div className="bulk-mode-choice">{(['add', 'remove'] as const).map(mode => <label key={mode}><input type="radio" name={id + '-mode'} value={mode} checked={draft.mode === mode} disabled={mode === 'remove' && blockRemove} onChange={() => setDraft(previous => ({ ...previous, mode,
      tags: menu === 'tags' && mode === 'remove' ? previous.tags.filter(tag => assignedTagNames.has(tag)) : previous.tags,
    }))} />{mode === 'add' ? addLabel : removeLabel}</label>)}</div>;
  }
  function searchInput(placeholder: string) {
    return <label className="bulk-search control-well"><Search size={15} /><span className="visually-hidden">{placeholder}</span><input data-autofocus type="search" value={draft.query} onChange={event => update('query', event.target.value)} placeholder={placeholder} /></label>;
  }
  function currentValues(value: (card: CatalogCard) => string) {
    const values = [...new Set(selected.map(value))];
    return <p className="bulk-current" title={values.join(', ')}>{t.uiCurrent}: {values.length === 1 ? values[0] : t.differentValues(values.length)}</p>;
  }
  function deckPicker() {
    return <label className="bulk-field">{t.uiDeck}<select className="control-well" value={draft.deckId} onChange={event => update('deckId', event.target.value)}><option value="">{t.noDeck}</option>{compatibleDecks.map(deck => <option key={deck.id} value={deck.id}>{deck.title}</option>)}</select></label>;
  }
  function panelContent(): ReactNode {
    switch (menu) {
      case 'hand': case 'owner': return <>
        {menu === 'hand' ? modeControl(t.uiAddToHand, t.uiRemoveFromHand) : currentValues(card => card.owner ?? t.uiUnassigned)}
        {searchInput(menu === 'hand' ? t.uiFindAHand : t.uiFindAnOwner)}
        <div className="bulk-pick-list">
          {menu === 'owner' && <button type="button" className="bulk-pick-option" aria-pressed={draft.owner === ''} onClick={() => update('owner', '')}><UserRound size={16} /><span>{t.uiUnassigned}</span>{draft.owner === '' && <Check size={15} />}</button>}
          {members.filter(member => [member.label, member.id, ...member.aliases].join(' ').toLocaleLowerCase('ru').includes(query)).map(member => {
            const checked = menu === 'hand' ? draft.memberId === member.id : draft.owner === member.label;
            return <button key={member.id} type="button" className="bulk-pick-option" aria-pressed={checked} onClick={() => { if (menu === 'hand') update('memberId', member.id); else update('owner', member.label); }}><OwnerLabel owner={member.label} members={members} label={member.label} />{menu === 'hand' && <small>{amount(selected.filter(card => card.handMemberIds?.includes(member.id)).length)} / {amount(selected.length)}</small>}{checked && <Check size={15} />}</button>;
          })}
          {!members.length && <p className="bulk-help">{t.noMembers}</p>}
        </div>
        {menu === 'hand' && <p className="bulk-help">{t.handHint}</p>}
        {menu === 'owner' && members.some(member => member.kind === 'agent') && <div className="bulk-agent-hint"><AgentQueueHint /></div>}
        {menu === 'hand' && draft.mode === 'add' && members.find(member => member.id === draft.memberId)?.kind === 'agent' && <div className="bulk-agent-hint"><AgentQueueHint assignment="hand" /></div>}
      </>;
      case 'bookmark': return <>{currentValues(card => card.bookmarked ? t.uiBookmarked : t.uiNotBookmarked)}{modeControl(t.uiBookmarkAll, t.uiClearBookmarks)}</>;
      case 'track': return <><p className="bulk-help">{currentTrackIds.size === catalog.tracks.length ? t.tracksAlreadyAdded : t.trackHint}</p><div className="bulk-pick-list">{catalog.tracks.map(track => {
        const included = currentTrackIds.has(track.id);
        return <button key={track.id} type="button" className="bulk-pick-option" aria-label={included ? t.trackAlreadyAdded(track.title) : undefined} aria-pressed={included ? undefined : draft.name === track.id} disabled={included}
          onClick={() => update('name', track.id)}><Route size={16} /><span>{track.title}</span>{included && <Check size={15} />}</button>;
      })}</div></>;
      case 'run': case 'milestone': {
        const choices = menu === 'run'
          ? orderedRunChoices(catalog.runs ?? []).map(run => ({ id: run.id, label: runChoiceLabel(run, lang) }))
          : [...catalog.milestones ?? []].sort((first, second) => first.date.localeCompare(second.date)).map(milestone => ({ id: milestone.id, label: milestone.title }));
        const labels = new Map(choices.map(choice => [choice.id, choice.label]));
        // 2026-11-05: preserve a legacy assignment while only offering registered plans for a new one.
        const unknownSelection = draft.name && !labels.has(draft.name);
        return <>{currentValues(card => labels.get(card[menu] ?? '') ?? card[menu] ?? t.uiNone)}<label className="bulk-field">{actionLabel}<select className="control-well" data-autofocus value={draft.name ?? ''} onChange={event => update('name', event.target.value)}><option value="" disabled={draft.name === undefined}>{draft.name === undefined ? t.chooseValue : t.uiNone}</option>{unknownSelection && <option value={draft.name}>{draft.name}</option>}{choices.map(choice => <option key={choice.id} value={choice.id}>{choice.label}</option>)}</select></label><Button type="button" variant="ghost" size="sm" onClick={() => update('name', '')}>{t.uiClear} {actionLabel}</Button></>;
      }
      case 'dueDate': return <>{currentValues(card => card.dueDate ? new Intl.DateTimeFormat(locale(lang), { timeZone: 'UTC' }).format(new Date(`${card.dueDate}T00:00:00Z`)) : t.uiNone)}<label className="bulk-field">{t.uiDueDate}<input className="control-well" data-autofocus type="date" value={draft.date ?? ''} onChange={event => { if (!event.target.validity.badInput) update('date', event.target.value); }} /></label><Button type="button" variant="ghost" size="sm" onClick={() => update('date', '')}>{t.uiClearDueDate}</Button></>;
      case 'effort': return <>{currentValues(card => card.effort == null ? t.uiNone : formatNumber(card.effort, 20, lang))}<p className="bulk-help">{t.effortHint(effortLabel)}</p><label className="bulk-field">{t.uiEffort}<input className="control-well" data-autofocus type="number" min="0" step="any" value={draft.effort ?? ''} placeholder={draft.effort === undefined ? t.chooseValue : t.uiNone} onChange={event => { if (!event.target.validity.badInput) update('effort', event.target.value); }} /></label><Button type="button" variant="ghost" size="sm" onClick={() => update('effort', '')}>{t.uiClearEffort}</Button></>;
      case 'priority': return <>{currentValues(card => card.priority ? priorityLabel(card.priority, lang) : t.uiNone)}<div className="bulk-pick-list">{([{ value: 'high', label: priorityLabel('high', lang) }, { value: 'medium', label: priorityLabel('medium', lang) }, { value: 'low', label: priorityLabel('low', lang) }, { value: '', get label() { return textNow(text).uiNone; } }] as const).map(priority => <button key={priority.value} type="button" className="bulk-pick-option" aria-pressed={draft.priority === priority.value} onClick={() => update('priority', priority.value)}><span aria-hidden="true" style={{ flex: '0 0 auto', display: 'inline-flex' }}><PriorityIcon priority={priority.value || null} size={16} /></span><span>{priority.label}</span>{draft.priority === priority.value && <Check size={15} />}</button>)}</div></>;
      case 'parent': return <>
        <div className="bulk-tabs" role="group" aria-label={t.uiHeroCard}><Button type="button" variant="ghost" size="sm" aria-pressed={draft.heroMode === 'existing'} onClick={() => update('heroMode', 'existing')}>{t.uiFindExisting}</Button><Button type="button" variant="ghost" size="sm" aria-pressed={draft.heroMode === 'new'} onClick={() => update('heroMode', 'new')}>{t.uiCreateNew}</Button></div>
        {draft.heroMode === 'new' ? <><label className="bulk-field">{t.uiHeroTitle}<input className="control-well" data-autofocus value={draft.heroTitle} maxLength={1000} onChange={event => update('heroTitle', event.target.value)} /></label><label className="bulk-field">{t.uiCreateCardInDeck}<select className="control-well" value={draft.heroDeckId} onChange={event => update('heroDeckId', event.target.value)}><option value="">{t.uiChooseDeck}</option>{catalog.decks.filter(deck => deckAcceptsCard(deck.kind, 'hero')).map(deck => <option key={deck.id} value={deck.id}>{deck.title}</option>)}</select></label><p className="bulk-help">{t.heroHint}</p></> : <>
          {currentValues(card => catalog.cards.find(candidate => candidate.id === card.parentId)?.title ?? t.uiNone)}{searchInput(t.uiFindAHeroDocCard)}
          <div className="bulk-pick-list"><button type="button" className="bulk-pick-option" aria-pressed={draft.parentId === ''} onClick={() => update('parentId', '')}><X size={16} /><span>{t.uiRemoveParent}</span>{draft.parentId === '' && <Check size={15} />}</button>
            {(['hero', 'doc'] as const).map(kind => {
              const referenceQuery = cardReferenceQuery(query);
              const matches = parentCandidates.filter(card => card.kind === kind && [card.title, card.id, shortReference('c', card.id)].join(' ').toLocaleLowerCase('ru').includes(referenceQuery));
              const Icon = kind === 'hero' ? Crown : NotebookText;
              return matches.length > 0 && <div key={kind}><p className="bulk-help">{kind === 'hero' ? t.uiHeroCards : t.uiDocCards}</p>{matches.map(parent => <button key={parent.id} type="button" className="bulk-pick-option" aria-pressed={draft.parentId === parent.id} onClick={() => update('parentId', parent.id)}><Icon size={16} /><span>{parent.title}</span>{draft.parentId === parent.id && <Check size={15} />}</button>)}</div>;
            })}
          </div>
        </>}
      </>;
      case 'tags': return <>{modeControl(t.uiAddTags, t.uiRemoveTags)}<CardTags tags={draft.tags} definitions={catalog.projectTags} />
        {removingTags && <p className="bulk-help">{tagChoices.length ? t.removeTagsHint : t.noTagsToRemove}</p>}
        {(!removingTags || tagChoices.length > 0) && <TagSelectionList tags={tagChoices} definitions={catalog.projectTags} selected={draft.tags} query={draft.query} onQueryChange={value => update('query', value)} onToggle={name => { const tags = draft.tags; update('tags', tags.includes(name) ? tags.filter(value => value !== name) : [...tags, name]); }} assignedCards={selected} disabled={busy} />}
        {!removingTags && validTagName(newTag) && !knownTags.some(tag => tag.name === newTag) && <Button type="button" variant="ghost" size="sm" disabled={busy} onClick={() => setDraft(previous => ({ ...previous, tags: [...new Set([...previous.tags, newTag])], query: '' }))}>{t.addTag(newTag)}</Button>}</>;
      case 'convert': return <><p className="bulk-help">{t.convertHint}</p><label className="bulk-field">{t.uiType}<select className="control-well" value={draft.cardKind} onChange={event => { update('cardKind', event.target.value as 'task' | 'doc'); update('deckId', ''); }}><option value="doc">{t.uiDocCard}</option><option value="task">{kindLabel('task', lang)}</option></select></label>{deckPicker()}</>;
      case 'duplicate': return <>{deckPicker()}<p className="bulk-help">{t.copyHint}</p><fieldset className="bulk-checkboxes"><legend>{t.uiCopyProperties}</legend>{copyProperties.map(property => <label key={property.id}><input type="checkbox" checked={draft.properties.includes(property.id)} onChange={event => update('properties', event.target.checked ? [...draft.properties, property.id] : draft.properties.filter(value => value !== property.id))} />{property.label}</label>)}</fieldset></>;
      case 'export': {
        const labels: Record<CardExportColumnId, string> = { reference: t.csvReference, id: t.csvId, title: t.csvTitle, kind: t.uiType,
          state: t.csvState, deck: t.uiDeck, owner: t.uiOwner, effort: t.uiEffort, priority: t.uiPriority, tags: t.uiTags, run: t.uiRun,
          milestone: t.uiMilestone, dueDate: t.uiDueDate, parent: t.csvParent, tracks: t.uiTracks, hand: t.uiHand, bookmarked: t.uiBookmarked,
          archived: t.csvArchived, deleted: t.csvDeleted, path: t.csvPath, content: t.csvContent };
        return <><p className="bulk-help">{t.exportHint}</p><fieldset className="bulk-checkboxes"><legend>{t.uiColumns}</legend>{cardExportColumns.map(column => <label key={column.id}><input type="checkbox" checked={draft.columns.includes(column.id)} onChange={event => update('columns', event.target.checked ? [...draft.columns, column.id] : draft.columns.filter(value => value !== column.id))} />{labels[column.id]}</label>)}</fieldset><Button type="button" variant="ghost" size="sm" onClick={() => update('columns', [...defaultCardExportColumns])}>{t.uiDefaultColumns}</Button></>;
      }
      case 'done': return <>{currentValues(card => stateLabel(card.state ?? 'not-started', lang))}{modeControl(t.uiMarkAsDone, t.reopen(stateLabel('not-started', lang)), selected.some(card => card.state === 'review'))}{selected.some(card => card.state === 'review') && <p className="bulk-help">{t.individualReturn}</p>}</>;
      case 'archive': return <p>{t.archiveConfirm(selected.length)}</p>;
      case 'unarchive': return <p>{t.unarchiveConfirm(selected.length)}</p>;
      case 'delete': return <><p>{t.deleteConfirm(selected.length)}</p>{selected.some(card => card.kind === 'hero') && <p className="bulk-help">{t.deleteHeroHint}</p>}</>;
      case 'restore': return <><p>{t.restoreConfirm(selected.length)}</p>{selected.some(card => card.kind === 'hero') && <p className="bulk-help">{t.restoreHeroHint}</p>}</>;
      default: return null;
    }
  }
  let submitLabel = t.applyCount(selected.length);
  if (menu === 'export') submitLabel = t.uiExportCSV;
  if (menu === 'parent' && draft.heroMode === 'new') submitLabel = t.uiCreateHero;
  if (menu === 'duplicate') submitLabel = t.copyCount(selected.length);

  return <div ref={actionBar} className="bulk-actions" role="group" aria-label={t.actions} aria-busy={busy}>
    {actions.filter(action => directActions.includes(action.id)).map(action => {
      const disabled = reason(action.id);
      const registered = shortcutForBulkAction(action.id);
      const shortcut = registered && (singleKeys || !isSingleKeyShortcut(registered.combo)) ? registered : undefined;
      return <Button key={action.id} type="button" variant="ghost" size="icon" className="bulk-action-button" disabled={Boolean(disabled)} aria-label={action.label} aria-keyshortcuts={shortcut && shortcutAria(shortcut.combo)} aria-haspopup="dialog" aria-expanded={menu === action.id} aria-controls={menu === action.id ? id + '-dialog' : undefined} title={disabled ?? (action.label + (shortcut ? ' · ' + formatShortcut(shortcut.combo).display : ''))} onClick={event => openAction(action.id, event.currentTarget)}>{action.Icon ? <action.Icon size={16} /> : <span aria-hidden="true"><PriorityIcon priority={commonPriority} size={16} /></span>}</Button>;
    })}
    <DropdownMenu.Root modal={false} open={menu === 'more'} onOpenChange={open => {
      if (open) { menuHandoff.cancel(); setMenu('more'); setError(''); }
      else setMenu(current => current === 'more' ? null : current);
    }}>
      <DropdownMenu.Trigger asChild><Button ref={moreButton} type="button" variant="ghost" size="icon" disabled={busy || !selected.length} aria-label={t.uiMoreActions} title={t.uiMoreActions}><MoreHorizontal size={17} /></Button></DropdownMenu.Trigger>
      <DropdownMenu.Portal><DropdownMenu.Content className="bulk-more-menu dialog-panel" align="end" sideOffset={7} collisionPadding={10} onEscapeKeyDown={event => { event.preventDefault(); closeMenu(); }} onCloseAutoFocus={menuHandoff.onCloseAutoFocus}>
        {actionGroups.map(group => <DropdownMenu.Group key={group.key}>
          <DropdownMenu.Label className="bulk-more-heading">{t[group.key]}</DropdownMenu.Label>
          {compact && group.key === 'organization' && overflowSelection}
          {[...actions, ...extraActions].filter(action => group.ids.includes(action.id) && !directActions.includes(action.id)).map(action => {
            const unavailable = reason(action.id);
            const descriptionId = `${id}-${action.id}-reason`;
            // 2026-11-18: keep unavailable rows in arrow navigation so their reason is reachable without hover.
            return <DropdownMenu.Item key={action.id} className="bulk-more-item" textValue={action.label} aria-label={action.label}
              aria-disabled={unavailable ? true : undefined} aria-describedby={unavailable ? descriptionId : undefined}
              onSelect={event => {
                if (unavailable) { event.preventDefault(); return; }
                menuHandoff.defer(() => openAction(action.id, moreButton.current ?? undefined));
              }}>{action.Icon ? <action.Icon size={16} /> : <span aria-hidden="true"><PriorityIcon priority={commonPriority} size={16} /></span>}
              <span>{action.label}{unavailable && <small id={descriptionId} className="bulk-more-reason">{unavailable}</small>}</span>
            </DropdownMenu.Item>;
          })}
        </DropdownMenu.Group>)}
      </DropdownMenu.Content></DropdownMenu.Portal>
    </DropdownMenu.Root>
    {(notice || error && !dialogOpen) && <span className="bulk-action-feedback" role={error ? 'alert' : 'status'} title={error || notice}>{error || notice}</span>}
    <Dialog.Root modal={false} open={dialogOpen} onOpenChange={open => { if (!open) closeMenu(); }}><Dialog.Portal><HeldWhileClosing open={dialogOpen} onCloseAutoFocus={event => {
      event.preventDefault();
      restoreActionFocus();
    }}><Dialog.Content ref={dialog} id={id + '-dialog'} className="bulk-actions-dialog dialog-panel"
      onOpenAutoFocus={event => {
        event.preventDefault();
        const target = dialog.current?.querySelector<HTMLElement>('[data-autofocus]')
          ?? dialog.current?.querySelector<HTMLElement>('.bulk-dialog-body :is(input,select,button):not(:disabled)')
          ?? dialog.current?.querySelector<HTMLElement>('.bulk-dialog-footer button:not(:disabled)');
        moveFocus(target);
      }}
      onInteractOutside={event => { if (inFlight.current) event.preventDefault(); }}
      onEscapeKeyDown={event => { event.preventDefault(); closeMenu(); }}>
      <DialogHeader className="bulk-dialog-header" title={actionLabel} description={t.selectedCount(selected.length)}>
        <DialogCloseButton aria-label={t.close} disabled={writing} onClick={closeMenu} />
      </DialogHeader>
      <form onSubmit={event => { event.preventDefault(); if (submitDisabled) return; if (menu === 'export') void downloadCsv(); else {
        const change = changeForAction();
        if (!change) { setError(() => () => textNow(text).invalid); return; }
        // Warn before writing Done when prerequisites remain unfinished.
        if (doneConflicts.length > 0 && !dependenciesConfirmed) { setConfirmingDependencies(true); return; }
        void mutate(change);
      } }}>
        <div className="bulk-dialog-body dialog-body">
        {conflict && <div className="bulk-action-warning" role="alert">{t.conflict}<Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => { setBaseSignature(signature); setError(''); }}>{t.useCurrent}</Button></div>}
        <fieldset disabled={busy} aria-busy={busy}>{needsMixedChoice && <p className="bulk-help">{t.chooseMixed}</p>}{panelContent()}</fieldset>
        {confirmingDependencies && doneConflicts.length > 0 && <DependencyStateWarning conflicts={doneConflicts} busy={busy}
          onConfirm={() => { setDependenciesConfirmed(true); setConfirmingDependencies(false); const change = changeForAction(); if (change) void mutate(change); }}
          onCancel={() => setConfirmingDependencies(false)} />}
        {error && <div ref={saveError} tabIndex={-1} className="bulk-action-warning" role="alert"><p>{error}</p>
          {failedStateCards.length > 0 && <><p>{t.requestedCards}</p><ul>{failedStateCards.map(card => <li key={card.id}>{card.title}</li>)}</ul></>}
        </div>}
        </div>
        <footer className="bulk-dialog-footer dialog-foot"><p ref={saveStatus} tabIndex={-1} className="bulk-help bulk-save-status" role="status">{writing && t.saving}</p><Button type="button" variant="ghost" size="sm" disabled={writing} onClick={closeMenu}>{t.uiCancel}</Button><Button type="submit" size="sm" disabled={submitDisabled}>{running && <LoaderCircle size={14} className="spin" />}{submitLabel}</Button></footer>
      </form>
    </Dialog.Content></HeldWhileClosing></Dialog.Portal></Dialog.Root>
  </div>;
}
