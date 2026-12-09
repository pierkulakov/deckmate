// One shortcut registry and one guard against intercepting input (2026-11-04).
// Both matchShortcut and the Available Shortcuts dialog (ShortcutsHelp) read this registry; do not add a second UI list.
// Each shortcut has a screen scope so the dialog only shows shortcuts available on the current screen (2026-11-05).

import type { CatalogCard, CardPriority } from '../src/catalog-contracts.ts';
import { defineText, textNow } from './i18n.ts';
import { priorityLabel, stateLabel } from './locales/common.ts';
import { resolveCardStateAction, type CardStateAction, type CardStateActionContext, type CardStateTrigger } from './card-state-actions.ts';
import { primaryModifierPressed, type KeyCombo, type ShortcutModifier } from './shortcut-format.ts';
import { singleKeyShortcutsEnabled } from './single-key-preference.ts';

const text = defineText({
  general: 'General',
  cardOverview: 'Card overview',
  miniCard: 'Mini Card',
  bulkSelection: 'Bulk selection',
  card: 'Card',
  search: 'Search',
  searchCards: 'Search cards',
  toggleOverview: 'Open or close this overview',
  closeStepwise: 'Clear the selection, close Ordering or Tags, return to Hero, close the card, then the deck',
  goHand: 'Go to Hand',
  goDecks: 'Go to Decks',
  goTimeline: 'Go to Timeline',
  goVision: 'Go to Vision',
  toggleCardView: 'Switch between Cards and Table',
  nextCard: 'Open the next card',
  previousCard: 'Open the previous card',
  moveGridFocus: 'Move focus across the card grid',
  openFocusedCard: 'Open the focused card',
  addCard: 'Add a card',
  selectFocusedCard: 'Select or deselect the focused card',
  toggleOrder: 'Open or close the Order panel',
  toggleTags: 'Open or close the Tags panel',
  openMetrics: 'Open Metrics',
  openActivity: 'Open Recent Activity',
  toggleSubCards: 'Show or hide the Sub Cards of the open card',
  openHero: 'Open the Hero Card of the open Sub Card',
  createSubCard: 'Create a Sub Card for the open Hero Card',
  toggleWork: 'Assign to me or start work; stop Started; in Review, open the menu without selecting a decision',
  quickOwner: 'Open Quick Settings · Owner',
  quickTags: 'Open quick tag assignment',
  toggleHand: 'Add to or remove from Hand',
  quickDeck: 'Open Quick Settings · Deck',
  quickEffort: 'Open Quick Settings · Effort',
  quickPriority: 'Open Quick Settings · Priority',
  quickRun: 'Open Quick Settings · Run',
  quickMilestone: 'Open Quick Settings · Milestone',
  pickHero: 'Open the Hero Card picker',
  toggleArchive: 'Archive or unarchive the card',
  trashCard: 'Move the card to the Trash',
  toggleBookmark: 'Bookmark or unbookmark the card',
  toggleSelection: 'Select or deselect the card',
  effortNumber: 'Focus or point to Effort on the focused card: set 0–9',
  priorityNumber: (low: string, medium: string, high: string) => `Focus or point to Priority on the focused card: 0 = None, 1 = ${low}, 2 = ${medium}, 3 = ${high}`,
  selectAll: 'Select all shown cards',
  invertSelection: 'Invert the selection',
  assignSelection: 'Assign the selection to me',
  chooseOwner: 'Choose a new Owner',
  changeTags: 'Change Tags',
  openHand: 'Open the Hand dialog',
  moveToDeck: 'Move the selection to a Deck',
  setEffort: 'Set Effort',
  setPriority: 'Set Priority',
  assignRun: 'Assign a Run',
  assignMilestone: 'Assign a Milestone',
  openHeroDialog: 'Open the Hero Card dialog',
  archiveConfirmed: 'Archive after confirmation',
  markStateConfirmed: (state: string) => `Mark ${state} after confirmation`,
  bookmarkSelection: 'Bookmark the selection',
  trashSelection: 'Move the selection to the Trash',
  openAttachments: 'Open Attachments; again opens the first image',
  openProperties: 'Open the Properties panel',
  openCardTags: 'Tags for the open card',
  openFocusMode: 'Open the card in Focus Mode',
  changeTaskState: 'Mark done or reopen; in Review, focus Accept review',
  trashCardConfirmed: 'Move the card to the Trash, after a confirmation',
  searchMyCards: 'Search my cards; press again to reset',
}, {
  general: 'Общие',
  cardOverview: 'Карточки',
  miniCard: 'Мини-карточка',
  bulkSelection: 'Массовый выбор',
  card: 'Карточка',
  search: 'Поиск',
  searchCards: 'Поиск карточек',
  toggleOverview: 'Открыть или закрыть этот список',
  closeStepwise: 'Снять выбор, закрыть панель порядка или тегов, вернуться к Hero, закрыть карточку, затем колоду',
  goHand: 'Перейти в Hand',
  goDecks: 'Перейти в Decks',
  goTimeline: 'Перейти в Timeline',
  goVision: 'Перейти в Vision',
  toggleCardView: 'Переключение между карточками и таблицей',
  nextCard: 'Открыть следующую карточку',
  previousCard: 'Открыть предыдущую карточку',
  moveGridFocus: 'Перемещать фокус по сетке карточек',
  openFocusedCard: 'Открыть карточку в фокусе',
  addCard: 'Добавить карточку',
  selectFocusedCard: 'Выбрать или снять выбор с карточки в фокусе',
  toggleOrder: 'Открыть или закрыть панель порядка',
  toggleTags: 'Открыть или закрыть панель тегов',
  openMetrics: 'Открыть метрики',
  openActivity: 'Открыть последние события',
  toggleSubCards: 'Показать или скрыть Sub Cards открытой карточки',
  openHero: 'Открыть Hero Card этой Sub Card',
  createSubCard: 'Создать Sub Card для открытой Hero Card',
  toggleWork: 'Взять на себя или начать работу; остановить начатую; на приёмке — открыть меню без выбора решения',
  quickOwner: 'Быстрые настройки · исполнитель',
  quickTags: 'Быстрая установка тегов',
  toggleHand: 'Добавить в Hand или убрать из неё',
  quickDeck: 'Быстрые настройки · колода',
  quickEffort: 'Быстрые настройки · оценка',
  quickPriority: 'Быстрые настройки · приоритет',
  quickRun: 'Быстрые настройки · Run',
  quickMilestone: 'Быстрые настройки · Milestone',
  pickHero: 'Открыть выбор Hero Card',
  toggleArchive: 'Архивировать карточку или вернуть из архива',
  trashCard: 'Переместить карточку в корзину',
  toggleBookmark: 'Поставить или снять закладку',
  toggleSelection: 'Выбрать или снять выбор с карточки',
  effortNumber: 'Оценка карточки в фокусе: наведите указатель на оценку или перейдите к ней, чтобы задать 0–9',
  priorityNumber: (low: string, medium: string, high: string) => `Приоритет карточки в фокусе: наведите указатель на приоритет или перейдите к нему. 0 = нет, 1 = ${low}, 2 = ${medium}, 3 = ${high}`,
  selectAll: 'Выбрать все показанные карточки',
  invertSelection: 'Инвертировать выбор',
  assignSelection: 'Взять выбранные карточки на себя',
  chooseOwner: 'Выбрать нового исполнителя',
  changeTags: 'Изменить теги',
  openHand: 'Открыть диалог Hand',
  moveToDeck: 'Переместить выбранное в колоду',
  setEffort: 'Задать оценку',
  setPriority: 'Задать приоритет',
  assignRun: 'Назначить Run',
  assignMilestone: 'Назначить Milestone',
  openHeroDialog: 'Открыть диалог Hero Card',
  archiveConfirmed: 'Архивировать после подтверждения',
  markStateConfirmed: (state: string) => `Отметить «${state}» после подтверждения`,
  bookmarkSelection: 'Поставить закладки на выбранное',
  trashSelection: 'Переместить выбранное в корзину',
  openAttachments: 'Открыть вложения; повторно — первое изображение',
  openProperties: 'Открыть панель свойств',
  openCardTags: 'Теги открытой карточки',
  openFocusMode: 'Открыть карточку в фокус-режиме',
  changeTaskState: 'Принять или открыть снова; на приёмке — фокус на «Принять результат»',
  trashCardConfirmed: 'Переместить карточку в корзину после подтверждения',
  searchMyCards: 'Поиск моих карточек; повторное нажатие сбрасывает',
});

/** Dialog group; open-card also routes shortcuts to the open card instead of the deck. */
type ShortcutGroupId = 'general' | 'search' | 'deck' | 'mini-card' | 'bulk' | 'open-card';
export type CardQuickSettingsTab = 'deck' | 'owner' | 'run' | 'milestone' | 'priority' | 'effort';

/**
 * Shortcut scope: app covers screens with the shortcuts button (Decks, Hand); cards covers Decks card lists
 * (an open deck, all cards, or a track); deck covers an open deck only; card covers the open card in the left panel.
 */
export type ShortcutScreen = 'app' | 'cards' | 'deck' | 'card';

interface ShortcutSpec {
  id: string;
  label: string;
  group: ShortcutGroupId;
  screen: ShortcutScreen;
  /** Mutates data: disabled and hidden from the dialog for read-only sources. */
  edits?: true;
  /** Physical key (event.code), independent of keyboard layout. */
  code?: string;
  /** Multiple physical keys, such as arrows or digits. */
  codes?: readonly string[];
  /** Character or named key (event.key): '?', 'Escape', 'Enter'. */
  key?: string;
  /** Whether an event.code shortcut requires Shift. */
  shift?: boolean;
  /** Ctrl on Windows/Linux or Cmd on macOS. */
  command?: boolean;
  focusWithin?: string;
  /** Quick Settings tab; handlers reuse this mapping instead of duplicating it. */
  quickTab?: CardQuickSettingsTab;
  /** Individual-card state keys share the Play resolver; bulk commands deliberately do not. */
  stateTrigger?: CardStateTrigger;
}

export interface ShortcutDefinition extends ShortcutSpec { combo: KeyCombo }

interface ShortcutGroupSpec {
  id: ShortcutGroupId;
  title: string;
  items: readonly ShortcutSpec[];
}
interface ShortcutGroup extends Omit<ShortcutGroupSpec, 'items'> { items: readonly ShortcutDefinition[] }

const digitCodes = ['Digit0', 'Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5', 'Digit6', 'Digit7', 'Digit8', 'Digit9'] as const;
const cardResultsSelector = '.catalog-results';
// 2026-11-22: Timeline renders its planning tiles outside .catalog-results, in PlanningScope's card container.
const planningCardsSelector = '.planning-cards';
const openCardSelector = '.card-preview:not(.card-composer)';
const familyShortcutSelector = `${openCardSelector}, .card-focus-mode.has-card-layout:has(${openCardSelector})`;
const miniCardSelector = '.deck-card-space[data-card-id], .deck-table-row[data-card-id]';
const selectionToolbarSelector = '.card-selection-toolbar';
// 2026-12-09: Sub Cards is a list of cards that hangs from the open card, outside the deck's results; the key that adds a
// card answers from it as it does from the deck's own cards.
const familyColumnSelector = '.card-family-slot';

// Group order is General, screen-specific groups, then Search. Labels describe Deckmate behavior;
// key combinations and contexts follow common board-tool shortcuts (2026-11-05).
const SHORTCUT_SPECS: readonly ShortcutGroupSpec[] = [
  {
    id: 'general',
    get title() { return textNow(text).general; },
    items: [
      { id: 'focus-search', get label() { return textNow(text).searchCards; }, key: '/', group: 'general', screen: 'app' },
      { id: 'shortcuts-overview', get label() { return textNow(text).toggleOverview; }, key: '?', group: 'general', screen: 'app' },
      { id: 'close-stepwise', get label() { return textNow(text).closeStepwise; }, key: 'Escape', group: 'general', screen: 'cards' },
      { id: 'view-hand', get label() { return textNow(text).goHand; }, code: 'Digit1', shift: true, group: 'general', screen: 'app' },
      { id: 'view-deck', get label() { return textNow(text).goDecks; }, code: 'Digit2', shift: true, group: 'general', screen: 'app' },
      { id: 'view-timeline', get label() { return textNow(text).goTimeline; }, code: 'Digit3', shift: true, group: 'general', screen: 'app' },
      { id: 'view-vision', get label() { return textNow(text).goVision; }, code: 'Digit4', shift: true, group: 'general', screen: 'app' },
    ],
  },
  {
    id: 'deck',
    get title() { return textNow(text).cardOverview; },
    items: [
      { id: 'toggle-card-view', get label() { return textNow(text).toggleCardView; }, code: 'KeyV', shift: true, group: 'deck', screen: 'cards' },
      { id: 'next-card', get label() { return textNow(text).nextCard; }, code: 'KeyJ', group: 'deck', screen: 'cards', focusWithin: `${cardResultsSelector}, ${openCardSelector}` },
      { id: 'previous-card', get label() { return textNow(text).previousCard; }, code: 'KeyK', group: 'deck', screen: 'cards', focusWithin: `${cardResultsSelector}, ${openCardSelector}` },
      { id: 'move-grid-focus', get label() { return textNow(text).moveGridFocus; }, codes: ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'], group: 'deck', screen: 'cards' },
      // O opens owner settings; Enter opens the card (2026-11-05).
      { id: 'open-focused-card-enter', get label() { return textNow(text).openFocusedCard; }, key: 'Enter', group: 'deck', screen: 'cards' },
      { id: 'new-card', get label() { return textNow(text).addCard; }, code: 'KeyN', group: 'deck', screen: 'cards', edits: true, focusWithin: `${cardResultsSelector}, .deck-action-rail, ${familyColumnSelector}` },
      { id: 'toggle-select-focused', get label() { return textNow(text).selectFocusedCard; }, code: 'KeyX', group: 'deck', screen: 'cards', focusWithin: miniCardSelector },
      { id: 'open-order-panel', get label() { return textNow(text).toggleOrder; }, code: 'KeyO', shift: true, group: 'deck', screen: 'cards' },
      { id: 'open-tags-panel', get label() { return textNow(text).toggleTags; }, code: 'KeyT', shift: true, group: 'deck', screen: 'cards' },
      { id: 'open-metrics', get label() { return textNow(text).openMetrics; }, code: 'KeyM', shift: true, group: 'deck', screen: 'deck' },
      { id: 'open-recent-activity', get label() { return textNow(text).openActivity; }, code: 'KeyI', shift: true, group: 'deck', screen: 'deck' },
      // Deck.tsx handles S, Shift+S, and Shift+C, so they belong to the deck group even though they require an open card.
      { id: 'toggle-subcards', get label() { return textNow(text).toggleSubCards; }, code: 'KeyS', group: 'deck', screen: 'card', focusWithin: familyShortcutSelector },
      { id: 'open-hero', get label() { return textNow(text).openHero; }, code: 'KeyS', shift: true, group: 'deck', screen: 'card' },
      { id: 'new-sub-card', get label() { return textNow(text).createSubCard; }, code: 'KeyC', shift: true, group: 'deck', screen: 'card', edits: true },
    ],
  },
  {
    id: 'mini-card',
    get title() { return textNow(text).miniCard; },
    items: [
      { id: 'hover-work', get label() { return textNow(text).toggleWork; }, code: 'Space', group: 'mini-card', screen: 'cards', edits: true, stateTrigger: 'space' },
      { id: 'hover-owner', get label() { return textNow(text).quickOwner; }, code: 'KeyO', group: 'mini-card', screen: 'cards', edits: true, quickTab: 'owner' },
      { id: 'hover-tags', get label() { return textNow(text).quickTags; }, code: 'KeyT', group: 'mini-card', screen: 'cards', edits: true },
      { id: 'hover-hand', get label() { return textNow(text).toggleHand; }, code: 'KeyH', group: 'mini-card', screen: 'cards', edits: true },
      { id: 'hover-deck', get label() { return textNow(text).quickDeck; }, code: 'KeyD', group: 'mini-card', screen: 'cards', edits: true, quickTab: 'deck' },
      { id: 'hover-effort', get label() { return textNow(text).quickEffort; }, code: 'KeyE', group: 'mini-card', screen: 'cards', edits: true, quickTab: 'effort' },
      { id: 'hover-priority', get label() { return textNow(text).quickPriority; }, code: 'KeyP', group: 'mini-card', screen: 'cards', edits: true, quickTab: 'priority' },
      { id: 'hover-run', get label() { return textNow(text).quickRun; }, code: 'Comma', group: 'mini-card', screen: 'cards', edits: true, quickTab: 'run' },
      { id: 'hover-milestone', get label() { return textNow(text).quickMilestone; }, code: 'KeyM', group: 'mini-card', screen: 'cards', edits: true, quickTab: 'milestone' },
      { id: 'hover-hero', get label() { return textNow(text).pickHero; }, code: 'KeyS', shift: true, group: 'mini-card', screen: 'cards', edits: true },
      { id: 'hover-archive', get label() { return textNow(text).toggleArchive; }, code: 'KeyR', group: 'mini-card', screen: 'cards', edits: true },
      { id: 'hover-delete', get label() { return textNow(text).trashCard; }, code: 'Backspace', group: 'mini-card', screen: 'cards', edits: true },
      { id: 'hover-done', get label() { return textNow(text).changeTaskState; }, code: 'KeyW', group: 'mini-card', screen: 'cards', edits: true, stateTrigger: 'done' },
      { id: 'hover-bookmark', get label() { return textNow(text).toggleBookmark; }, code: 'Period', group: 'mini-card', screen: 'cards', edits: true },
      { id: 'hover-select', get label() { return textNow(text).toggleSelection; }, code: 'KeyX', group: 'mini-card', screen: 'cards' },
      { id: 'hover-effort-number', get label() { return textNow(text).effortNumber; }, codes: digitCodes, group: 'mini-card', screen: 'cards', edits: true },
      { id: 'hover-priority-number', get label() { return textNow(text).priorityNumber(priorityLabel('low'), priorityLabel('medium'), priorityLabel('high')); }, codes: digitCodes.slice(0, 4), group: 'mini-card', screen: 'cards', edits: true },
    ],
  },
  {
    id: 'bulk',
    get title() { return textNow(text).bulkSelection; },
    items: [
      { id: 'bulk-select-all', get label() { return textNow(text).selectAll; }, code: 'KeyA', command: true, group: 'bulk', screen: 'cards' },
      { id: 'bulk-invert', get label() { return textNow(text).invertSelection; }, code: 'KeyI', group: 'bulk', screen: 'cards' },
      { id: 'bulk-assign-me', get label() { return textNow(text).assignSelection; }, code: 'Space', group: 'bulk', screen: 'cards', edits: true },
      { id: 'bulk-owner', get label() { return textNow(text).chooseOwner; }, code: 'KeyO', group: 'bulk', screen: 'cards', edits: true },
      { id: 'bulk-tags', get label() { return textNow(text).changeTags; }, code: 'KeyT', group: 'bulk', screen: 'cards', edits: true },
      { id: 'bulk-hand', get label() { return textNow(text).openHand; }, code: 'KeyH', group: 'bulk', screen: 'cards', edits: true },
      { id: 'bulk-deck', get label() { return textNow(text).moveToDeck; }, code: 'KeyD', group: 'bulk', screen: 'cards', edits: true },
      { id: 'bulk-effort', get label() { return textNow(text).setEffort; }, code: 'KeyE', group: 'bulk', screen: 'cards', edits: true },
      { id: 'bulk-priority', get label() { return textNow(text).setPriority; }, code: 'KeyP', group: 'bulk', screen: 'cards', edits: true },
      { id: 'bulk-run', get label() { return textNow(text).assignRun; }, code: 'Comma', group: 'bulk', screen: 'cards', edits: true },
      { id: 'bulk-milestone', get label() { return textNow(text).assignMilestone; }, code: 'KeyM', group: 'bulk', screen: 'cards', edits: true },
      { id: 'bulk-parent', get label() { return textNow(text).openHeroDialog; }, code: 'KeyS', shift: true, group: 'bulk', screen: 'cards', edits: true },
      { id: 'bulk-archive', get label() { return textNow(text).archiveConfirmed; }, code: 'KeyR', group: 'bulk', screen: 'cards', edits: true },
      { id: 'bulk-done', get label() { return textNow(text).markStateConfirmed(stateLabel("done")); }, code: 'KeyW', group: 'bulk', screen: 'cards', edits: true },
      { id: 'bulk-bookmark', get label() { return textNow(text).bookmarkSelection; }, code: 'Period', group: 'bulk', screen: 'cards', edits: true },
      { id: 'bulk-delete', get label() { return textNow(text).trashSelection; }, code: 'Backspace', group: 'bulk', screen: 'cards', edits: true },
    ],
  },
  {
    id: 'open-card',
    get title() { return textNow(text).card; },
    items: [
      { id: 'open-card-work', get label() { return textNow(text).toggleWork; }, code: 'Space', group: 'open-card', screen: 'card', edits: true, stateTrigger: 'space' },
      { id: 'open-card-owner', get label() { return textNow(text).quickOwner; }, code: 'KeyO', group: 'open-card', screen: 'card', edits: true, quickTab: 'owner' },
      { id: 'open-card-hand', get label() { return textNow(text).toggleHand; }, code: 'KeyH', group: 'open-card', screen: 'card', edits: true },
      { id: 'open-card-effort', get label() { return textNow(text).quickEffort; }, code: 'KeyE', group: 'open-card', screen: 'card', edits: true, quickTab: 'effort' },
      { id: 'open-card-priority', get label() { return textNow(text).quickPriority; }, code: 'KeyP', group: 'open-card', screen: 'card', edits: true, quickTab: 'priority' },
      { id: 'open-card-run', get label() { return textNow(text).quickRun; }, code: 'Comma', group: 'open-card', screen: 'card', edits: true, quickTab: 'run' },
      { id: 'open-card-milestone', get label() { return textNow(text).quickMilestone; }, code: 'KeyM', group: 'open-card', screen: 'card', edits: true, quickTab: 'milestone' },
      { id: 'open-card-effort-number', get label() { return textNow(text).effortNumber; }, codes: digitCodes, group: 'open-card', screen: 'card', edits: true },
      { id: 'open-card-priority-number', get label() { return textNow(text).priorityNumber(priorityLabel('low'), priorityLabel('medium'), priorityLabel('high')); }, codes: digitCodes.slice(0, 4), group: 'open-card', screen: 'card', edits: true },
      { id: 'open-card-attachments', get label() { return textNow(text).openAttachments; }, code: 'KeyA', group: 'open-card', screen: 'card' },
      { id: 'open-card-properties', get label() { return textNow(text).openProperties; }, code: 'KeyZ', group: 'open-card', screen: 'card' },
      { id: 'open-card-tags', get label() { return textNow(text).openCardTags; }, code: 'KeyT', group: 'open-card', screen: 'card' },
      { id: 'open-card-focus', get label() { return textNow(text).openFocusMode; }, code: 'KeyF', group: 'open-card', screen: 'card' },
      { id: 'open-card-done', get label() { return textNow(text).changeTaskState; }, code: 'KeyW', group: 'open-card', screen: 'card', edits: true, stateTrigger: 'done' },
      { id: 'open-card-archive', get label() { return textNow(text).toggleArchive; }, code: 'KeyR', group: 'open-card', screen: 'card', edits: true },
      { id: 'open-card-delete', get label() { return textNow(text).trashCardConfirmed; }, code: 'Backspace', group: 'open-card', screen: 'card', edits: true },
      { id: 'open-card-bookmark', get label() { return textNow(text).toggleBookmark; }, code: 'Period', group: 'open-card', screen: 'card', edits: true },
    ],
  },
  {
    id: 'search',
    get title() { return textNow(text).search; },
    items: [
      { id: 'search-my-cards', get label() { return textNow(text).searchMyCards; }, code: 'KeyQ', group: 'search', screen: 'app' },
    ],
  },
];

function comboFromSpec(shortcut: ShortcutSpec): KeyCombo {
  let key = shortcut.code ?? shortcut.key ?? '';
  if (shortcut.codes?.[0] === 'ArrowLeft') key = 'ArrowKeys';
  else if (shortcut.codes) key = shortcut.codes.length === 4 ? 'Digit0To3' : 'Digit0To9';
  const modifiers: ShortcutModifier[] = [];
  if (shortcut.shift) modifiers.push('shift');
  if (shortcut.command) modifiers.push('primary');
  return modifiers.length ? { key, modifiers } : { key };
}

const SHORTCUT_GROUPS: readonly ShortcutGroup[] = SHORTCUT_SPECS.map(group => ({
  id: group.id,
  get title() { return group.title; },
  items: group.items.map(item => ({ ...item, get label() { return item.label; }, combo: comboFromSpec(item) })),
}));

export const ALL_SHORTCUTS: readonly ShortcutDefinition[] = SHORTCUT_GROUPS.flatMap(group => group.items);
export const OPEN_CARD_SHORTCUTS = ALL_SHORTCUTS.filter(shortcut => shortcut.group === 'open-card');
export const HOVER_CARD_SHORTCUTS = ALL_SHORTCUTS.filter(shortcut => shortcut.group === 'mini-card');
export const BULK_SHORTCUTS = ALL_SHORTCUTS.filter(shortcut => shortcut.group === 'bulk');

export function resolveCardShortcutAction(shortcut: ShortcutDefinition, card: CatalogCard | undefined, context: CardStateActionContext = {}): CardStateAction | null {
  return shortcut.stateTrigger ? resolveCardStateAction(card, shortcut.stateTrigger, context) : null;
}

/** Available Shortcuts groups include only shortcuts supported by `screens` (2026-11-05). */
export function shortcutGroupsFor(screens: readonly ShortcutScreen[], writable: boolean, singleKeys = singleKeyShortcutsEnabled()): ShortcutGroup[] {
  return SHORTCUT_GROUPS
    // 2026-11-16: keep `title` a getter so a language switch re-reads it, as item labels already are.
    .map(group => ({ ...group, get title() { return group.title; }, items: group.items.filter(item => screens.includes(item.screen) && (writable || !item.edits) && (singleKeys || !isSingleKeyShortcut(item.combo))) }))
    .filter(group => group.items.length > 0);
}

// 2026-11-18: classify the registered combination, not event.shiftKey or the layout-dependent key value.
// '?' may need Shift to type; Space and named navigation keys keep their existing behavior.
export function isSingleKeyShortcut(combo: KeyCombo): boolean {
  return !combo.modifiers?.length && /^(?:[\p{L}\p{N}\p{P}\p{S}]|Key[A-Z]|Digit(?:[0-9]|0To[39])|Comma|Period)$/u.test(combo.key);
}

function keyTarget(event: KeyboardEvent): Element | null {
  return typeof Element !== 'undefined' && event.target instanceof Element ? event.target : null;
}

function shortcutFocusWithin(shortcut: ShortcutDefinition): string | undefined {
  if (shortcut.group === 'open-card') return openCardSelector;
  if (shortcut.group === 'mini-card') return shortcut.codes ? `${miniCardSelector}, ${openCardSelector}` : miniCardSelector;
  if (shortcut.group === 'bulk') return `${cardResultsSelector}, ${planningCardsSelector}, ${selectionToolbarSelector}`;
  return shortcut.focusWithin;
}

export function matchShortcut(event: KeyboardEvent, shortcuts: readonly ShortcutDefinition[] = ALL_SHORTCUTS): ShortcutDefinition | null {
  if (event.altKey) return null;
  const command = primaryModifierPressed(event);
  for (const shortcut of shortcuts) {
    if (command !== (shortcut.command ?? false)) continue;
    // A code list, a single code, or a character key: three match shapes, checked one at a time.
    let matched = false;
    if (shortcut.codes) matched = shortcut.codes.includes(event.code);
    else if (shortcut.code) matched = event.code === shortcut.code;
    else matched = event.key === shortcut.key;
    if (!matched) continue;
    // Character shortcuts ('?') already carry the final character in event.key, so shiftKey is irrelevant.
    const matchedByCharacter = !shortcut.codes && !shortcut.code;
    if (!matchedByCharacter && (shortcut.shift ?? false) !== event.shiftKey) continue;
    if (isSingleKeyShortcut(shortcut.combo)) {
      if (!singleKeyShortcutsEnabled()) continue;
      const focusWithin = shortcutFocusWithin(shortcut);
      if (focusWithin && !keyTarget(event)?.closest(focusWithin)) continue;
    }
    return shortcut;
  }
  return null;
}

const textEntrySelector = 'input, textarea, select, [contenteditable]:not([contenteditable="false"]), [role="textbox"]';

export function matchDeckShortcut(event: KeyboardEvent): ShortcutDefinition | null {
  const shortcut = matchShortcut(event);
  if (!shortcut) return null;
  // 2026-11-18: only these deck-owned commands act inside the phone's card dialog, including its family panel.
  const family = shortcut.id === 'toggle-subcards' || shortcut.id === 'new-sub-card';
  const fromCard = family && keyTarget(event)?.closest(familyShortcutSelector);
  return shortcutTargetBlocked(event, fromCard ? 'open-card' : undefined) ? null : shortcut;
}

// 2026-11-13: non-dialog Radix layers must also block the deck's earlier window-capture handler.
// 2026-11-26: a layer playing its exit is already closed and no longer holds the keyboard.
const floatingLayerSelector = ':is([role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"], dialog[open], [data-escape-layer])';
// 2026-12-07: an open tooltip never holds the keyboard, yet its dismiss listener claims Escape until its exit ends.
export const closingLayerSelector = `:is(${floatingLayerSelector}, [role="tooltip"])[data-state="closed"]`;
// A listbox inside a closing dialog has no data-state of its own.
const activeLayerSelector = floatingLayerSelector + ':not([inert], [inert] *, [data-state="closed"], [data-state="closed"] *)';
let openCardTargets = 0;
const hoverShortcutRoots = new Set<ParentNode>();

// 2026-11-04: an opened card owns its shortcuts even when a tile's older capture listener runs first.
export function claimOpenCardShortcuts(): () => void {
  openCardTargets += 1;
  return () => { openCardTargets -= 1; };
}

function selectionIsActive(): boolean {
  return [...document.querySelectorAll<HTMLElement>(selectionToolbarSelector)].some(toolbar => toolbar.getClientRects().length > 0);
}

export function openLayerBlocksKeyboard(scope?: 'open-card' | 'hover' | 'bulk' | 'selection'): boolean {
  return [...document.querySelectorAll<HTMLElement>(activeLayerSelector)].some(layer => {
    // 2026-11-11: the phone's full-screen card owns open-card keys; its nested dialogs still block them.
    if (scope === 'open-card' && layer.matches('.card-focus-mode') && layer.querySelector('.card-preview')) return false;
    return layer.getClientRects().length > 0;
  });
}

// One app-wide guard disables global shortcuts during text input, editing, or an open dialog.
// Portaled layers may remain in the DOM, so rectangles determine visibility.
export function shortcutTargetBlocked(event: KeyboardEvent, scope?: 'open-card' | 'hover' | 'bulk' | 'selection'): boolean {
  if (event.defaultPrevented || event.repeat || event.isComposing) return true;
  const target = keyTarget(event);
  if (target?.closest(textEntrySelector)) return true;
  // 2026-11-10: a card panel owns Escape before the deck's older capture listener can close the whole card.
  if (!scope && event.key === 'Escape' && document.querySelector('[data-card-panel-open="true"]')) return true;
  // Hover and bulk actions have their own targets even with another card open; selection takes precedence over both open and hovered cards.
  if (scope !== 'open-card' && scope !== 'hover' && scope !== 'bulk' && openCardTargets > 0 && matchShortcut(event, OPEN_CARD_SHORTCUTS)) return true;
  const bulkShortcut = matchShortcut(event, BULK_SHORTCUTS);
  if (scope !== 'bulk' && scope !== 'selection' && bulkShortcut && selectionIsActive()) return true;
  // 2026-11-05: mini-card wins over the open card and the old focused-card handler, regardless of listener order.
  const hoveredShortcut = matchShortcut(event, HOVER_CARD_SHORTCUTS);
  const hoveredCard = hoveredShortcut ? shortcutCardElement(event, hoveredShortcut, document) : null;
  if (hoveredShortcut && hoveredCard) {
    if (scope === 'open-card') return true;
    if (!scope && (hoveredShortcut.id !== 'hover-work' || [...hoverShortcutRoots].some(root => root.contains(hoveredCard)))) return true;
  }
  return openLayerBlocksKeyboard(scope);
}

type HoveredCardAction = 'work' | 'tags' | 'hand' | 'hero' | 'archive' | 'delete' | 'done' | 'bookmark' | 'select';
interface HoveredShortcutBase { cardId: string; anchor: HTMLElement; shortcut: ShortcutDefinition }
export type HoveredCardShortcut = HoveredShortcutBase & (
  | { kind: 'quick-settings'; tab: CardQuickSettingsTab }
  | { kind: 'action'; action: HoveredCardAction }
  | { kind: 'effort'; value: number }
  | { kind: 'priority'; value: CardPriority | null }
);

export function markShortcutPropertyHover(target: HTMLElement | SVGElement, active: boolean): void {
  if (active) target.dataset.shortcutHover = 'true';
  else delete target.dataset.shortcutHover;
}

function visibleHovered(elements: Iterable<HTMLElement>): HTMLElement | null {
  // 2026-11-05: pointer state also covers card transforms; :hover covers table rows without pointer handlers.
  return [...elements].find(element => element.getClientRects().length > 0
    && (element.matches(':hover') || element.dataset.cardHovered === 'true' || element.dataset.shortcutHover === 'true')) ?? null;
}

function hoveredCardElement(root: ParentNode): HTMLElement | null {
  return visibleHovered(root.querySelectorAll<HTMLElement>(miniCardSelector));
}

function shortcutCardElement(event: KeyboardEvent, shortcut: ShortcutDefinition, root: ParentNode): HTMLElement | null {
  // 2026-11-22: the whole mini-card group resolves by focus first; the pointer only fills in when no mini card has it.
  const focused = keyTarget(event)?.closest<HTMLElement>(miniCardSelector);
  if (focused && root.contains(focused)) return focused;
  // The pointer must never redirect a character shortcut away from the focused card (2026-11-18).
  if (isSingleKeyShortcut(shortcut.combo)) return null;
  return hoveredCardElement(root);
}

function propertyCardId(element: HTMLElement): string {
  return element.dataset.shortcutCardId ?? element.closest<HTMLElement>('[data-card-id]')?.dataset.cardId ?? '';
}

/**
 * The open deck's keydown handler uses this to resolve context and target only:
 * a hovered card, Quick Settings tab, action, or numeric property. The handler calls
 * preventDefault/stopImmediatePropagation on a match and performs the existing Deck action.
 */
export function resolveHoveredCardShortcut(event: KeyboardEvent, root: ParentNode = document): HoveredCardShortcut | null {
  if (shortcutTargetBlocked(event, 'hover')) return null;
  const target = keyTarget(event);
  const propertyScope = target?.closest(`${miniCardSelector}, ${openCardSelector}`);
  const property = propertyScope && root.contains(propertyScope)
    ? target?.closest<HTMLElement>('[data-shortcut-property]') ?? visibleHovered(propertyScope.querySelectorAll<HTMLElement>('[data-shortcut-property]'))
    : null;
  let numericProperty: string | null = null;
  if (property && /^Digit[0-9]$/u.test(event.code)) {
    numericProperty = property.dataset.shortcutProperty === 'effort' ? 'hover-effort-number' : 'hover-priority-number';
  }
  // Effort 0–9 includes Priority 0–3, so choose the list by the hovered icon first.
  const shortcut = matchShortcut(event, numericProperty
    ? HOVER_CARD_SHORTCUTS.filter(candidate => candidate.id === numericProperty)
    : HOVER_CARD_SHORTCUTS);
  if (!shortcut) return null;
  if (property && (shortcut.id === 'hover-effort-number' || shortcut.id === 'hover-priority-number')) {
    const expectedProperty = shortcut.id === 'hover-effort-number' ? 'effort' : 'priority';
    if (property.dataset.shortcutProperty !== expectedProperty) return null;
    const cardId = propertyCardId(property);
    if (!cardId) return null;
    const value = Number(event.code.slice(-1));
    if (expectedProperty === 'effort') return { kind: 'effort', cardId, anchor: property, shortcut, value };
    const priorities: (CardPriority | null)[] = [null, 'low', 'medium', 'high'];
    return { kind: 'priority', cardId, anchor: property, shortcut, value: priorities[value] };
  }
  const cardElement = shortcutCardElement(event, shortcut, root);
  const cardId = cardElement?.dataset.cardId ?? '';
  if (!cardElement || !cardId) return null;
  const anchor = cardElement.querySelector<HTMLElement>('.deck-card-open, .catalog-table-title') ?? cardElement;
  if (shortcut.quickTab) return { kind: 'quick-settings', cardId, anchor, shortcut, tab: shortcut.quickTab };
  const actions: Partial<Record<string, HoveredCardAction>> = {
    'hover-work': 'work', 'hover-tags': 'tags', 'hover-hand': 'hand', 'hover-hero': 'hero',
    'hover-archive': 'archive', 'hover-delete': 'delete', 'hover-done': 'done', 'hover-bookmark': 'bookmark', 'hover-select': 'select',
  };
  const action = actions[shortcut.id];
  return action ? { kind: 'action', cardId, anchor, shortcut, action } : null;
}

/**
 * 2026-11-05: Deck owns the keydown listener. Pass its results container and current write permission.
 * The callback checks card availability/pending state and returns true only after accepting the action.
 * Mutations still use the existing catalog API with hashes and its confirmation flows.
 */
function dispatchHoveredCardShortcut(event: KeyboardEvent, options: {
  root: ParentNode; writable: boolean; onShortcut: (shortcut: HoveredCardShortcut) => boolean;
}): boolean {
  const shortcut = resolveHoveredCardShortcut(event, options.root);
  if (!shortcut || (shortcut.shortcut.edits && !options.writable)) return false;
  if (!options.onShortcut(shortcut)) return false;
  event.preventDefault();
  event.stopImmediatePropagation();
  return true;
}

/** 2026-11-05: use from a Deck effect; cleanup also releases the tile's existing Space fallback (Hand). */
export function listenForHoveredCardShortcuts(options: Parameters<typeof dispatchHoveredCardShortcut>[1]): () => void {
  hoverShortcutRoots.add(options.root);
  const listener = (event: KeyboardEvent) => { dispatchHoveredCardShortcut(event, options); };
  window.addEventListener('keydown', listener, true);
  return () => {
    window.removeEventListener('keydown', listener, true);
    hoverShortcutRoots.delete(options.root);
  };
}
