import { defineText, englishPlural, formatNumber, russianPlural, textNow, useLang, useText } from '../i18n.ts';
import { ReservedGroup, ReservedSlot, ReservedText } from '../ReservedText.tsx';
import { moveFocus, showKeyboardFocus } from '../focus.ts';
import { copyText } from '../clipboard.ts';
import { kindLabel, priorityLabel, stateLabel } from '../locales/common.ts';
import { readStoredValue } from '../storage.ts';
import { navigateTabs } from '../tab-navigation.ts';
import { useEscapeToClose } from '../useEscapeToClose.ts';
import { useDesktopDirty } from '../desktop-bridge.ts';
import { Fragment, memo, startTransition, useCallback, useContext, useDeferredValue, useEffect, useEffectEvent, useId, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { LazySection } from './LazySection.tsx';
import type { ComponentProps, CSSProperties, FormEvent, PointerEvent as ReactPointerEvent, ReactNode, RefObject } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import * as Tooltip from '@radix-ui/react-tooltip';
import { DndContext, DragOverlay, KeyboardSensor, PointerSensor, closestCenter, pointerWithin, useDndContext, useDraggable, useDroppable, useSensor, useSensors } from '@dnd-kit/core';
import { SortableContext, arrayMove, rectSortingStrategy, sortableKeyboardCoordinates, useSortable } from '@dnd-kit/sortable';
import type { AutoScrollOptions, CollisionDetection, DragStartEvent, DragEndEvent, DragOverEvent, KeyboardCoordinateGetter } from '@dnd-kit/core';
import { Activity, Archive, ArrowDown, ArrowUp, BookOpen, Box, Braces, Bug, ChevronDown, ChevronRight, CircleCheck, Copy, Ellipsis, Eye, Flag, Gamepad2, GripVertical, Hourglass, Image, Inbox, Layers, ListChecks, LoaderCircle, Palette, Pencil, Plus, Route, ScrollText, SlidersHorizontal, Swords, Trash2, UsersRound, Volume2, X } from 'lucide-react';
import type { CatalogCard, CatalogDeck, CatalogDeckZone, CatalogSpace, CatalogView, CardKind, CardPriority, DeckKind, DeckStyle, SpaceKind } from '../../src/catalog-contracts.ts';
import { catalogHandPositions } from '../../src/catalog-hand.ts';
import { completeDeckManualOrder } from '../../src/catalog-manual-order.ts';
import { defaultDeckKind, deckCanBeInbox } from '../../src/catalog-contracts.ts';
import type { WorkspaceSnapshot } from '../../src/workspace-contracts.ts';
import { useCatalog } from '../useCatalog.ts';
import { catalogStore, withCatalogFormHash } from '../catalog-store.ts';
import type { BulkChange } from '../../src/bulk-contracts.ts';
import type { CatalogAction } from '../useCatalog.ts';
import { StatusBadge, statusClass } from './StatusMenu.tsx';
import { DialogCloseButton, DialogHeader } from './ui/dialog-header.tsx';
import { HeldLayer, HeldWhileClosing, useHeldLayer } from './ui/held-while-closing.tsx';
import { CatalogSearch } from './ui/catalog-search.tsx';
import { Button } from './ui/button.tsx';
import { SelectionToolbar, useCardSelection } from './CardSelection.tsx';
import { CardParentPicker, type ParentPromotionRequest } from './CardParentPicker.tsx';
import { CardFamilyPanel, CardFamilyPopover, SubCardProgress } from './CardFamily.tsx';
import { buildCatalogLookups, familyChildren } from '../catalog-lookups.ts';
import type { CatalogLookups } from '../catalog-lookups.ts';
import { tileProjector, type TileProjection } from '../card-tile-equality.ts';
import { defaultCardOrdering, groupAndSortCards, laneOrderOf, readOrdering, sameOrdering, serializeOrdering, writeOrdering, type CardGroup, type CardOrderKey, type CardOrdering as CardOrderingValue, type OrderingContext } from '../catalog-ordering.ts';
import { CardOrdering } from './CardOrdering.tsx';
import { CardFilterBar, type CardFilter } from './CardFilterBar.tsx';
import { DeckTagsPanel, cardsMatchingTagPick, emptyTagPick, tagPickSize, type TagPick } from './DeckTagsPanel.tsx';
import { AttachSubCards, type AttachSubCardsRequest } from '../AttachSubCards.tsx';
import { DeckActivity } from './DeckActivity.tsx';
import { DeckSummary } from './DeckSummary.tsx';
import { EffortIcon } from './EffortIcon.tsx';
import { EmptyState } from './EmptyState.tsx';
import { ErrorState } from './ErrorState.tsx';
import { DeckTypePicker } from './DeckTypePicker.tsx';
import { DeckAutomation, type DeckAutomationSettings } from './DeckAutomation.tsx';
import { DeckGuardians } from './DeckGuardians.tsx';
import { useCardLayoutMotion } from '../useCardLayoutMotion.ts';
import { VirtualCardGrid, cardGridRow, holdCardGridRow, measureCardGrids, settleCardGridRow, virtualCardNavigationEntries } from './VirtualCardGrid.tsx';
import { ArrowDownUp, Hash, History, Info, Sparkles } from 'lucide-react';
import { CardOwnerAvatar, CardQuickSettings } from './CardQuickSettings.tsx';
import { memberForOwner } from './CardOwnerAvatar.tsx';
import { QuickSettingsPopover } from './QuickSettingsList.tsx';
import { TagSelectionList } from './TagPicker.tsx';
import { collectProjectTags } from '../../src/project-tags.ts';
import { currentMember } from '../current-member.ts';
import { emitSignal } from '../onboarding/signals.ts';
import { CardTags, TagBadge, TagTitlePrefix } from './CardTags.tsx';
import { cardHeroEffort } from './CardPropertiesPanel.tsx';
import { PriorityIcon } from './PriorityIcon.tsx';
import { CardIndicators } from './CardIndicators.tsx';
import { CardTransferContext, CatalogCardTile, cardIcons, emptyCards, taskStateIcons, useCardTransferDrag } from './CatalogCardTile.tsx';
import { OpenQuestionsBadge } from './CardMetrics.tsx';
import { DependencyStateWarning, dependencyConflicts, type DependencyConflict } from './DependencyWarning.tsx';
import { ConfirmStrip, useConfirmStrip } from './ConfirmStrip.tsx';
import type { CatalogMember } from '../../src/catalog-contracts.ts';
import '../deck-workbench.css';
import '../deck-cover.css';
import '../catalog-header.css';
import '../deck-gallery.css';
import '../card-transfer.css';
import '../deck-settings.css';
import '../deck-zones.css';
import '../deck-table.css';
import '../card-scope.css';
import '../project-templates.css';
import { deckArt, type DeckArt } from '../deck-art.ts';
import { captureCardTransfer, cardTransferRequest, cardTransferTargetIssue, type CardTransferBaseline } from '../card-transfer.ts';
import { usePanelExit } from '../usePanelExit.ts';
import { CardDragFace, CardDragTabs, CardDropDeckPicker, CardGroupDropSurface, CardHeroPromotionConfirmation, captureCardDragPreview, cardDragText, type CardDragPreview } from './CardDragPresentation.tsx';
import { useText as useCardDragText } from '../i18n.ts';
import { listenForHoveredCardShortcuts, matchDeckShortcut, resolveCardShortcutAction, type HoveredCardShortcut, type CardQuickSettingsTab, type ShortcutScreen } from '../keyboard-shortcuts.ts';
import type { CardReviewFocus, CardReviewRequest, CardStateAction } from '../card-state-actions.ts';
import { ShortcutsHelp } from './ShortcutsHelp.tsx';
import { DeckHeaderHint } from './DeckHeaderHint.tsx';
import { CardComposer, composerResource } from './card-composer-resource.ts';
import { formatShortcut } from '../shortcut-format.ts';
import { useCoverColors } from '../cover-color.ts';
import { attachmentFileUrl } from '../attachments.ts';
import { DecodedImage } from './DecodedImage.tsx';
import '../deck-panels.css';
import { useDeckTransition } from '../useDeckTransition.ts';
import { useDeckEntrance } from '../useDeckEntrance.ts';
import { useCachedContent } from '../useCachedContent.ts';
import { useScrollQuiet } from '../scroll-quiet.ts';
import { cardReadingScroller, useScrollportFitHeight } from '../scrollport-fit.ts';
import { useCatalogStickyLayout } from '../catalog-sticky-layout.ts';
import { WorkbenchPanel } from './WorkbenchPanel.tsx';
import { ProjectPulseStrip } from './ProjectPulse.tsx';
import { navigateToPlanning } from '../planning-navigation.ts';
import { preparedNavigation, preparedSection, preload, type PreparedResource } from '../prepared-resource.ts';
import { WorkspaceWarmup, warmupInputAbort } from '../first-screen-warmup.ts';
import { previewResource, journeyResource } from '../opening-resources.ts';
import { InitialScreenPart } from '../opening-ready.ts';

const CardPreview = preparedSection(previewResource);
const JourneyTemplatePanel = preparedSection(journeyResource);

const number = (value: number) => formatNumber(value);

const text = defineText({
  iconDeck: "Deck",
  iconCode: "Code",
  iconArt: "Art",
  iconDesign: "Game design",
  iconSound: "Audio",
  iconBugs: "Bugs",
  iconKnowledge: "Knowledge",
  iconImages: "Images",
  iconTasks: "Tasks",
  iconMembers: "Members",
  iconObjects: "Objects",
  iconMotion: "Motion",
  iconCombat: "Combat",
  iconMilestone: "Milestone",
  alreadyHere: "All selected cards are already here",
  incompatibleDeck: "This deck does not accept all selected card types",
  zoneName: "Zone name",
  newZoneName: "New zone name",
  add: "Add",
  cancel: "Cancel",
  targetDeck: "Target deck",
  transferHelp: (key: string) => `Family and dependencies stay linked · ${key} to cancel`,
  transferChoose: "drop on a deck below",
  transferChooseGroup: "drop on a group below",
  transferDeckMode: "Deck",
  transferGroupMode: "Group",
  transferHere: "Here",
  unassigned: "No deck",
  selection: "Selection",
  card: "Card",
  properties: "Properties",
  open: "Open",
  deselect: "Deselect",
  select: "Select",
  noEffort: "No effort set",
  checklistDone: "Completed checklist items",
  rowDetails: (title: string, tags: number) => tags ? `Row details: ${title}. Tags: ${formatNumber(tags, 0, 'en')}` : `Row details: ${title}`,
  changeUnconfirmed: "Change not confirmed. See the error message in Decks and try again.",
  saveFailed: "Could not save the change. Try again.",
  reopenRequired: "Reopen the card before starting work.",
  cardTags: "Card tags",
  staleCard: "The card or catalog changed. Close this window and try again.",
  changeState: "Change state",
  keepFiles: "Files are kept.",
  trashSubCards: " Sub Cards, including archived ones, will also move to Trash.",
  partialLinks: "Some links were not saved. Check the source changes and refresh the remaining selection.",
  deleteFailed: 'The deck could not be deleted. Reopen the confirmation to try again.',
  deleteBlocked: (deck: string) => `“${deck}” cannot be deleted yet.`,
  removeJourneys: (names: string[]) => `First delete ${names.length === 1 ? 'the Journey template' : 'these Journey templates'}: ${names.map(name => `“${name}”`).join(', ')}.`,
  retargetJourneys: (names: string[]) => `Choose another target deck for the linked steps in ${names.map(name => `“${name}”`).join(', ')}.`,
  close: 'Close', discardForm: 'Discard the unsaved changes?', keepEditing: 'Keep editing', discardChanges: 'Discard changes',
  unwatch: "Unwatch deck",
  watch: "Watch deck",
  decks: "Decks",
  allCards: "All cards",
  foundCards: "Matching cards",
  allDecks: "All decks",
  cards: "Cards",
  tracks: "Tracks",
  crossDeckCards: "Cards across decks",
  chooseTrack: "Choose track",
  createTrack: "Create track",
  dragInstructions: (space: string, arrows: string, escape: string) => `Press ${space} to pick up a card. Use ${arrows.toLowerCase()} to choose a deck, ${space} to drop, and ${escape} to cancel.`,
  dragStart: "Moving cards. Use the arrow keys to choose a compatible deck.",
  noDropTarget: "No compatible target.",
  dragCancelled: "Move cancelled.",
  dragCancelledUnchanged: "Move cancelled. Cards are unchanged.",
  projectCatalog: "Project catalog",
  spaceDecks: "Space decks",
  closeDeck: "Close deck",
  deckSettings: "Deck settings",
  importCsv: "Import CSV",
  deleteDeck: "Delete deck",
  deleteSpace: "Delete space",
  deleteSpaceConfirm: (title: string) => `Delete the space “${title}”? It has no decks.`,
  spaceHasDecks: "Move or delete this space’s decks first",
  spaceReadOnly: "This source is read-only",
  spaceRemoved: "This space was removed. Close the form and choose another space.",
  delete: "Delete",
  showAllCards: "Show all cards",
  showMyCards: "Show only my cards",
  searchDeck: "Search this deck…",
  updating: "Updating",
  deckSearchLabel: "Search decks by title, description, or space",
  searchDecks: "Search decks…",
  deckSearchHelp: 'Try another deck title, description or space name.',
  clearDeckSearch: "Clear deck search",
  clearSearch: "Clear search",
  refresh: "Refresh",
  dismissSaveNotice: "Dismiss save message",
  loadingCatalog: "Loading decks and cards…",
  emptyCaption: "No decks yet",
  errorCaption: "Catalog unavailable",
  leaveTrack: "Leave track",
  notConfigured: "Decks are not configured yet. Markdown cards are available under “All cards”.",
  startTemplate: "Start from template",
  emptyTitle: "Give your project a starting structure",
  emptyHelp: "A template adds spaces, decks and Journeys. To start manually, create a space above.",
  emptyReadOnlyHelp: "There are no spaces or decks in this project yet.",
  errorTitle: "Couldn’t load decks and cards",
  errorHelp: "Check that Deckmate is running, then try again.",
  errorHelpOther: "Try again. Details contain the reason for the failure.",
  retry: "Try again",
  retrying: "Trying again…",
  details: "Details",
  deckActions: "Deck actions",
  deckTools: "Search and deck tools",
  copyDeckLink: "Copy deck link",
  deckLinkCopied: "Deck link copied",
  deckLinkFailed: "Could not copy the link. Try again.",
  spaceActions: "Space actions",
  scopeActions: "Card view tools",
  customOrderHint: "Order differs from the deck order",
  leftPanelWidth: "Left panel width",
  noMatches: "No matches. Clear search or change the filters.",
  noCardsProject: "No cards yet.",
  emptyDeckTitle: "No cards yet",
  emptyDeckHelp: "Create the first card to start working in this deck.",
  noCardsDeck: "No cards in this deck yet. Add the first one with “New card”.",
  scopeNoCardsHelp: "Cards are created inside a deck. Open your decks to add the first one.",
  scopeOpenDecks: "Open decks",
  scopeSortedTitle: "Every card is in a deck",
  scopeSortedHelp: "Cards without a deck gather here, such as the cards of a deleted deck.",
  scopeTrackTitle: "No cards on this track yet",
  scopeTrackHelp: "Select cards in any deck and choose Add to Track.",
  scopeNoMatchesTitle: "No matching cards",
  scopeNoMatchesHelp: "Nothing here fits the current search and filters.",
  scopeReadHelp: "Try again. If the catalog still won’t load, open Details for the error message.",
  searchScopeCards: "Filter cards…",
  zone: "Zone",
  noSpaces: "No spaces yet.",
  createSpaceHelp: "Create the first space, then add decks to it.",
  sandboxSpaceHelp: "Open the test copy to create a space.",
  emptySpace: "This space has no decks.",
  deckTitle: "Deck title",
  closeDetails: 'Close details',
  coverInbox: (title: string) => `${title}, Inbox`,
  coverInstructions: (enter: string, space: string, escape: string) => `${enter} opens the deck. To move it, press ${space}, choose a position with the arrow keys, then press ${space} to drop or ${escape} to cancel.`,
  coverSlot: (space: string, index: number, total: number) => `“${space}”, position ${number(index)} of ${number(total)}`,
  coverLift: (deck: string, slot: string) => `Picked up “${deck}”. ${slot}.`,
  coverTarget: (deck: string, slot: string) => `Move “${deck}” to ${slot}.`,
  coverDrop: (deck: string, slot: string) => `Dropped “${deck}” at ${slot}.`,
  coverCancel: (deck: string, slot: string) => `Move cancelled. “${deck}” stays at ${slot}.`,
  coverOutside: (deck: string) => `No drop position for “${deck}”.`,
  afterDeck: (title: string) => `After “${title}”`,
  shelfDecks: (count: number) => `${number(count)} ${englishPlural(count, 'deck', 'decks')}`,
  closeForm: "Close form",
  newTrack: "New track",
  title: "Title",
  description: "Description",
  trackHelp: "A track connects cards across spaces and decks. A card can belong to several tracks.",
  create: "Create",
  imageType: "Choose a PNG, JPEG, or WEBP image.",
  imageSize: "The image must be no larger than 5 MB.",
  imageReadFailed: "Could not read the image. Choose the file again.",
  artFailed: "Could not load the library cover. Try again.",
  coverSaveFailed: "Settings saved, but the image was not. The file and fields are still in the form. Try saving again.",
  newDeck: "New deck",
  space: "Space",
  deckType: "Deck type",
  icon: "Icon",
  appearance: "Appearance",
  color: "Color",
  inboxDeck: "Inbox deck",
  inboxHelp: "Cards with no deck selected go here. Applied when you save.",
  inboxBadgeHint: "Inbox: cards with no deck chosen go here",
  inboxTasksOnly: "Inbox must take Tasks: Task or Mixed decks only",
  customImage: "Custom image",
  removeImage: "Remove image",
  preview: "Preview",
  imagePosition: "Image position",
  dragImage: "Drag the image up or down",
  moveDeck: "Move deck",
  position: "Position",
  moveSpaceUp: "Move space up",
  moveSpaceDown: "Move space down",
  beforeSpace: (title: string) => `Before “${title}”`,
  atEnd: "At the end",
  save: "Save",
  labelAddZone: "Add zone",
  labelPriority: "Priority",
  labelEffort: "Effort",
  labelTags: "Tags",
  notTagged: "Not tagged",
  labelArchiveCard: "Archive card",
  labelUnarchiveCard: "Unarchive card",
  labelMovetoTrash: "Move to Trash",
  labelPrepareJourney: "Prepare Journey",
  labelJourney: "Journey",
  labelDeleteDeck: "Delete deck",
  labelMyCards: "My cards",
  labelArchiveTrash: "Archive/Trash",
  labelCreateSpace: "Create space",
  labelAddCard: "Add card",
  labelNewCard: "New card",
  showInfoSidebar: "Show info sidebar",
  labelOpenOrderPanel: "Open order panel",
  labelOrdering: "Ordering",
  showTags: "Display and select by tags",
  labelInfo: "Info",
  labelActivity: "Activity",
  labelAddDeck: "Add deck",
  labelUpdateSpace: "Update space",
  labelSpacetype: "Space type",
  labelIcon: "Icon",
  labelCustomname: "Custom name",
  labelUpdate: "Update",
  labelAdd: "Add",
  labelSymbol: "Symbol",
  labelArtwork: "Artwork",
  labelMinimal: "Minimal",
  deckCounts: (open: number, accepted: number) => `Open tasks and other cards: ${number(open)}; done tasks: ${number(accepted)}`,
  deckProgress: (accepted: number, tasks: number) => `${number(accepted)} of ${number(tasks)} tasks accepted`,
  openPlate: 'Open tasks and other cards',
  acceptedPlate: 'Accepted tasks',
  reviewPlate: 'Tasks in review',
  reviewCount: (count: number) => `Tasks in review: ${number(count)}`,
  effortProgress: (done: string, total: string, missing: number) => `Effort: ${done} of ${total} done; ${number(missing)} unestimated`,
  selectGroup: (title: string) => `Select group: ${title}`,
  selectAll: (title: string) => `Select all: ${title}`,
  zoneTitle: (title: string) => `Zone name: ${title}`,
  filter: (title: string) => `Filter: ${title}`,
  renameZone: (title: string) => `Rename zone: ${title}`,
  deleteZone: (title: string) => `Delete empty zone: ${title}`,
  deleteZoneButton: "Delete zone",
  reorderZone: (title: string) => `Reorder zone: ${title}`,
  reorderZoneHint: (title: string) => `Reorder zone · ${title}`,
  newGroupCard: (title: string) => `New card · ${title}`,
  selectCard: (title: string) => `Select: ${title}`,
  owner: (title: string) => `Owner: ${title}`,
  searchCards: (title: string) => `Search cards: ${title}`,
  cover: (title: string) => `Cover: ${title}`,
  deleteZoneConfirm: (title: string) => `Delete empty zone “${title}”?`,
  watchers: (names: string) => ` · Watching: ${names}`,
  searchScope: (title: string) => `Deck “${title}”`,
  dropTarget: (title: string) => `Target: ${title}`,
  dropEnd: (title: string) => `Drag ended at “${title}”.`,
  configureSpace: (title: string) => `Configure space ${title}`,
  configureDeck: (title: string) => `Configure deck ${title}`,
  beforeDeck: (title: string) => `Before “${title}”`,
  cardsCount: (count: number) => `${number(count)} ${englishPlural(count, 'card', 'cards')}`,
  cardWord: (count: number): string => englishPlural(count, 'card', 'cards'),
  deckResults: (shown: number, total: number) => `${number(shown)} of ${number(total)} ${englishPlural(total, 'deck', 'decks')}`,
  foundDecks: (shown: number, total: number) => `Found ${number(shown)} of ${number(total)} ${englishPlural(total, 'deck', 'decks')}`,
  deckMatches: (shown: number, total: number) => `${number(shown)} of ${number(total)}`,
  trackProgress: (done: number, total: number) => `${number(done)} of ${number(total)} ${englishPlural(total, 'task', 'tasks')} done · a track connects cards across decks`,
  sourceWarnings: (count: number) => `Source warnings: ${number(count)}`,
  // 2026-11-09: the inventory under the project name sets each number apart in Geist Mono, so the nouns are separate keys.
  sourceDocuments: (count: number) => `Markdown ${englishPlural(count, 'document', 'documents')}`,
  sourceDocs: 'Doc',
  transferCount: (count: number) => count === 1 ? 'Move the card to' : `Move ${number(count)} cards to`,
  defaultDeckType: (kind: string) => `Default deck type: ${kind}`,
  deleteDeckConfirm: (title: string, count: number) => {
    let consequence = '';
    if (count > 0) {
      const cards = englishPlural(count, 'card', `${number(count)} cards`);
      consequence = ` Its ${cards} will move to “No deck”.`;
    }
    return `Delete deck “${title}”?${consequence}`;
  },
}, {
  iconDeck: "Колода",
  iconCode: "Код",
  iconArt: "Графика",
  iconDesign: "Геймдизайн",
  iconSound: "Звук",
  iconBugs: "Ошибки",
  iconKnowledge: "Знания",
  iconImages: "Изображения",
  iconTasks: "Задачи",
  iconMembers: "Участники",
  iconObjects: "Объекты",
  iconMotion: "Движение",
  iconCombat: "Боевая система",
  iconMilestone: "Milestone",
  alreadyHere: "Все выбранные карточки уже здесь",
  incompatibleDeck: "Колода не принимает все выбранные типы карточек",
  zoneName: "Название зоны",
  newZoneName: "Название новой зоны",
  add: "Добавить",
  cancel: "Отмена",
  targetDeck: "Целевая колода",
  transferHelp: (key: string) => `Семья и зависимости сохраняются · ${key} — отмена`,
  transferChoose: "отпустите над колодой внизу",
  transferChooseGroup: "отпустите над группой внизу",
  transferDeckMode: "Колода",
  transferGroupMode: "Группа",
  transferHere: "Здесь",
  unassigned: "Без колоды",
  selection: "Выбор",
  card: "Карточка",
  properties: "Свойства",
  open: "Открыть",
  deselect: "Снять выбор",
  select: "Выбрать",
  noEffort: "Оценка не задана",
  checklistDone: "Выполненные пункты чек-листа",
  rowDetails: (title: string, tags: number) => tags ? `Сведения о карточке «${title}». Тегов: ${formatNumber(tags, 0, 'ru')}` : `Сведения о карточке «${title}»`,
  changeUnconfirmed: "Изменение не подтверждено. Прочитайте сообщение об ошибке в Decks и повторите действие.",
  saveFailed: "Не удалось сохранить изменение. Повторите действие.",
  reopenRequired: "Откройте карточку снова, прежде чем начинать работу.",
  cardTags: "Теги карточки",
  staleCard: "Карточка или каталог изменились. Закройте окно и повторите действие.",
  changeState: "Изменить состояние",
  keepFiles: "Файлы сохраняются.",
  trashSubCards: " В корзину также попадут Sub Cards, включая архивные.",
  partialLinks: "Не все связи сохранены. Проверьте изменения источника и обновите оставшийся выбор.",
  deleteFailed: 'Не удалось удалить колоду. Чтобы повторить попытку, снова откройте подтверждение.',
  deleteBlocked: (deck: string) => `Колоду «${deck}» пока нельзя удалить.`,
  removeJourneys: (names: string[]) => `Сначала удалите ${names.length === 1 ? 'шаблон' : 'шаблоны'} Journey: ${names.map(name => `«${name}»`).join(', ')}.`,
  retargetJourneys: (names: string[]) => `Выберите другую колоду для связанных шагов Journey: ${names.map(name => `«${name}»`).join(', ')}.`,
  close: 'Закрыть', discardForm: 'Сбросить несохранённые изменения?', keepEditing: 'Продолжить правку', discardChanges: 'Сбросить изменения',
  unwatch: "Не наблюдать за колодой",
  watch: "Наблюдать за колодой",
  decks: "Колоды",
  allCards: "Все карточки",
  foundCards: "Найденные карточки",
  allDecks: "Все колоды",
  cards: "Карточки",
  tracks: "Треки",
  crossDeckCards: "Карточки из разных колод",
  chooseTrack: "Выбрать трек",
  createTrack: "Создать трек",
  dragInstructions: (space: string, arrows: string, escape: string) => `Нажмите ${space.toLowerCase()}, чтобы поднять карточку. ${arrows} помогут выбрать колоду, ${space.toLowerCase()} завершает перенос, ${escape} отменяет.`,
  dragStart: "Перенос карточек. Стрелками выберите совместимую колоду.",
  noDropTarget: "Нет совместимой цели.",
  dragCancelled: "Перенос отменён.",
  dragCancelledUnchanged: "Перенос отменён. Карточки не изменены.",
  projectCatalog: "Каталог проекта",
  spaceDecks: "Колоды пространства",
  closeDeck: "Закрыть колоду",
  deckSettings: "Настройки колоды",
  importCsv: "Импорт CSV",
  deleteDeck: "Удалить колоду",
  deleteSpace: "Удалить пространство",
  deleteSpaceConfirm: (title: string) => `Удалить пространство «${title}»? Колод в нём нет.`,
  spaceHasDecks: "Сначала перенесите или удалите колоды этого пространства",
  spaceReadOnly: "Этот источник доступен только для чтения",
  spaceRemoved: "Это пространство удалено. Закройте форму и выберите другое пространство.",
  delete: "Удалить",
  showAllCards: "Показать все карточки",
  showMyCards: "Показать только мои карточки",
  searchDeck: "Поиск в колоде…",
  updating: "Обновление",
  deckSearchLabel: "Поиск колод по названию, описанию или пространству",
  searchDecks: "Поиск колод…",
  deckSearchHelp: 'Попробуйте другое название колоды, описание или название пространства.',
  clearDeckSearch: "Сбросить поиск колод",
  clearSearch: "Сбросить поиск",
  refresh: "Обновить",
  dismissSaveNotice: "Скрыть сообщение о сохранении",
  loadingCatalog: "Загружаем колоды и карточки…",
  emptyCaption: "Колод пока нет",
  errorCaption: "Каталог недоступен",
  leaveTrack: "Выйти из трека",
  notConfigured: "Колоды ещё не настроены. Markdown-карточки доступны в «Все карточки».",
  startTemplate: "Начать с шаблона",
  emptyTitle: "Задайте проекту начальную структуру",
  emptyHelp: "Шаблон добавит пространства, колоды и Journey. Чтобы начать вручную, создайте пространство вверху.",
  emptyReadOnlyHelp: "В этом проекте пока нет пространств и колод.",
  errorTitle: "Не удалось загрузить колоды и карточки",
  errorHelp: "Проверьте, что Deckmate запущен, и повторите попытку.",
  errorHelpOther: "Повторите попытку. Причина ошибки указана в подробностях.",
  retry: "Повторить попытку",
  retrying: "Повторяем попытку…",
  details: "Подробности",
  deckActions: "Действия колоды",
  deckTools: "Поиск и инструменты колоды",
  copyDeckLink: "Копировать ссылку на колоду",
  deckLinkCopied: "Ссылка на колоду скопирована",
  deckLinkFailed: "Не удалось скопировать ссылку. Повторите попытку.",
  spaceActions: "Действия пространства",
  scopeActions: "Инструменты списка",
  customOrderHint: "Порядок отличается от порядка колоды",
  leftPanelWidth: "Ширина левой панели",
  noMatches: "Совпадений нет. Сбросьте поиск или измените фильтры.",
  noCardsProject: "Карточек пока нет.",
  emptyDeckTitle: "Карточек пока нет",
  emptyDeckHelp: "Создайте первую карточку, чтобы начать работу в колоде.",
  noCardsDeck: "В этой колоде пока нет карточек. Добавьте первую кнопкой «Новая карточка».",
  scopeNoCardsHelp: "Карточки создаются внутри колоды. Откройте колоды, чтобы добавить первую.",
  scopeOpenDecks: "К колодам",
  scopeSortedTitle: "Все карточки лежат в колодах",
  scopeSortedHelp: "Сюда попадают карточки без колоды — например, из удалённой колоды.",
  scopeTrackTitle: "На этом треке пока нет карточек",
  scopeTrackHelp: "Выберите карточки в любой колоде и нажмите «Добавить в трек».",
  scopeNoMatchesTitle: "Подходящих карточек нет",
  scopeNoMatchesHelp: "Под текущие поиск и фильтры здесь ничего не подходит.",
  scopeReadHelp: "Повторите попытку. Если каталог по-прежнему не загружается, откройте подробности, чтобы прочитать сообщение об ошибке.",
  searchScopeCards: "Фильтр карточек…",
  zone: "Зона",
  noSpaces: "Пространств пока нет.",
  createSpaceHelp: "Создайте первое пространство и добавьте в него колоды.",
  sandboxSpaceHelp: "Откройте тестовую копию, чтобы создать пространство.",
  emptySpace: "В пространстве нет колод.",
  deckTitle: "Название колоды",
  closeDetails: 'Закрыть сведения',
  coverInbox: (title: string) => `${title}, Inbox`,
  coverInstructions: (enter: string, space: string, escape: string) => `${enter} открывает колоду. Чтобы переместить её, нажмите ${space.toLowerCase()} и выберите место стрелками. Нажмите ${space.toLowerCase()} ещё раз, чтобы поставить колоду, или ${escape} для отмены.`,
  coverSlot: (space: string, index: number, total: number) => `«${space}», место ${number(index)} из ${number(total)}`,
  coverLift: (deck: string, slot: string) => `Вы подняли колоду «${deck}». ${slot}.`,
  coverTarget: (deck: string, slot: string) => `Новое место для колоды «${deck}»: ${slot}.`,
  coverDrop: (deck: string, slot: string) => `Вы поставили колоду «${deck}»: ${slot}.`,
  coverCancel: (deck: string, slot: string) => `Перенос отменён. Колода «${deck}» остаётся на месте: ${slot}.`,
  coverOutside: (deck: string) => `Место для колоды «${deck}» не выбрано.`,
  afterDeck: (title: string) => `После «${title}»`,
  shelfDecks: (count: number) => `${number(count)} ${russianPlural(count, 'колода', 'колоды', 'колод')}`,
  closeForm: "Закрыть форму",
  newTrack: "Новый трек",
  title: "Название",
  description: "Описание",
  trackHelp: "Трек объединяет карточки из разных пространств и колод. Карточка может входить в несколько треков.",
  create: "Создать",
  imageType: "Выберите PNG, JPEG или WEBP.",
  imageSize: "Изображение должно быть не больше 5 МБ.",
  imageReadFailed: "Не удалось прочитать изображение. Выберите файл ещё раз.",
  artFailed: "Не удалось взять обложку из библиотеки. Попробуйте ещё раз.",
  coverSaveFailed: "Настройки сохранены. Изображение не сохранено; файл и поля оставлены в форме. Повторите сохранение.",
  newDeck: "Новая колода",
  space: "Пространство",
  deckType: "Тип колоды",
  icon: "Значок",
  appearance: "Оформление",
  color: "Цвет",
  inboxDeck: "Колода-приёмник Inbox",
  inboxHelp: "Карточки без выбранной колоды попадают сюда. Применяется при сохранении.",
  inboxBadgeHint: "Inbox: сюда попадают карточки без выбранной колоды",
  inboxTasksOnly: "Inbox принимает задачи: только колоды Task и Mixed",
  customImage: "Собственное изображение",
  removeImage: "Убрать изображение",
  preview: "Предпросмотр",
  imagePosition: "Положение изображения",
  dragImage: "Потяните картинку вверх или вниз",
  moveDeck: "Переместить колоду",
  position: "Позиция",
  moveSpaceUp: "Переместить пространство выше",
  moveSpaceDown: "Переместить пространство ниже",
  beforeSpace: (title: string) => `Перед «${title}»`,
  atEnd: "В конец",
  save: "Сохранить",
  labelAddZone: "Добавить зону",
  labelPriority: "Приоритет",
  labelEffort: "Оценка",
  labelTags: "Теги",
  notTagged: "Без тегов",
  labelArchiveCard: "Архивировать карточку",
  labelUnarchiveCard: "Вернуть из архива",
  labelMovetoTrash: "Переместить в корзину",
  labelPrepareJourney: "Подготовить Journey",
  labelJourney: "Journey",
  labelDeleteDeck: "Удалить колоду",
  labelMyCards: "Мои карточки",
  labelArchiveTrash: "Архив/корзина",
  labelCreateSpace: "Создать пространство",
  labelAddCard: "Добавить карточку",
  labelNewCard: "Новая карточка",
  showInfoSidebar: "Показать панель информации",
  labelOpenOrderPanel: "Открыть панель порядка",
  labelOrdering: "Порядок",
  showTags: "Показ и выбор по тегам",
  labelInfo: "Инфо",
  labelActivity: "Активность",
  labelAddDeck: "Добавить колоду",
  labelUpdateSpace: "Изменить пространство",
  labelSpacetype: "Тип пространства",
  labelIcon: "Значок",
  labelCustomname: "Своё название",
  labelUpdate: "Изменить",
  labelAdd: "Добавить",
  labelSymbol: "Символ",
  labelArtwork: "Арт",
  labelMinimal: "Минимум",
  deckCounts: (open: number, accepted: number) => `Открытые задачи и обычные карточки: ${number(open)}; принятые задачи: ${number(accepted)}`,
  deckProgress: (accepted: number, tasks: number) => `Принято задач: ${number(accepted)} из ${number(tasks)}`,
  openPlate: 'Открытые задачи и другие карточки',
  acceptedPlate: 'Принятые задачи',
  reviewPlate: 'Задачи на приёмке',
  reviewCount: (count: number) => `Задач на приёмке: ${number(count)}`,
  effortProgress: (done: string, total: string, missing: number) => `Оценка: принято ${done} из ${total}; без оценки ${number(missing)}`,
  selectGroup: (title: string) => `Выбрать группу: ${title}`,
  selectAll: (title: string) => `Выбрать все: ${title}`,
  zoneTitle: (title: string) => `Название зоны: ${title}`,
  filter: (title: string) => `Фильтр: ${title}`,
  renameZone: (title: string) => `Переименовать зону: ${title}`,
  deleteZone: (title: string) => `Удалить пустую зону: ${title}`,
  deleteZoneButton: "Удалить зону",
  reorderZone: (title: string) => `Переставить зону: ${title}`,
  reorderZoneHint: (title: string) => `Переставить зону · ${title}`,
  newGroupCard: (title: string) => `Новая карточка · ${title}`,
  selectCard: (title: string) => `Выбрать: ${title}`,
  owner: (title: string) => `Исполнитель: ${title}`,
  searchCards: (title: string) => `Поиск карточек: ${title}`,
  cover: (title: string) => `Обложка: ${title}`,
  deleteZoneConfirm: (title: string) => `Удалить пустую зону «${title}»?`,
  watchers: (names: string) => ` · Наблюдают: ${names}`,
  searchScope: (title: string) => `Колода «${title}»`,
  dropTarget: (title: string) => `Цель: ${title}`,
  dropEnd: (title: string) => `Перетаскивание завершено у «${title}».`,
  configureSpace: (title: string) => `Настроить пространство ${title}`,
  configureDeck: (title: string) => `Настроить колоду ${title}`,
  beforeDeck: (title: string) => `Перед «${title}»`,
  cardsCount: (count: number) => `Карточек: ${number(count)}`,
  cardWord: (count: number) => russianPlural(count, 'карточка', 'карточки', 'карточек'),
  deckResults: (shown: number, total: number) => `${number(shown)} из ${number(total)} ${russianPlural(total, 'колоды', 'колод', 'колод')}`,
  foundDecks: (shown: number, total: number) => `Найдено ${number(shown)} из ${number(total)} ${russianPlural(total, 'колоды', 'колод', 'колод')}`,
  deckMatches: (shown: number, total: number) => `${number(shown)} из ${number(total)}`,
  trackProgress: (done: number, total: number) => `${number(done)} из ${number(total)} ${russianPlural(total, 'задачи', 'задач', 'задач')} принято · трек объединяет карточки из разных колод`,
  sourceWarnings: (count: number) => `Замечания к источникам: ${number(count)}`,
  // 2026-11-06: Russian counts need a noun form that agrees with the number, not a fixed genitive plural.
  sourceDocuments: (count: number) => russianPlural(count, 'Markdown-документ', 'Markdown-документа', 'Markdown-документов'),
  sourceDocs: 'Doc',
  transferCount: (count: number) => count === 1 ? 'Перенести карточку в' : `Перенести карточки (${number(count)}) в`,
  defaultDeckType: (kind: string) => `Тип колоды по умолчанию: ${kind}`,
  deleteDeckConfirm: (title: string, count: number) => {
    let consequence = '';
    if (count === 1) consequence = ' Её карточка уйдёт в «Без колоды».';
    else if (count > 1) consequence = ` Её карточки (${number(count)}) уйдут в «Без колоды».`;
    return `Удалить колоду «${title}»?${consequence}`;
  },
});

// 2026-11-16: exported so unit tests can check the Russian plural forms without mounting the whole catalog view.
export { text as deckText };


interface DeckProps {
  onInitialReady?: (stage?: 'shell') => void;
  snapshot: WorkspaceSnapshot;
  refreshKey: number;
  onEditing?: (editing: boolean) => void;
/** Deck header tray opens CSV import directly into this deck. */
  onImportCsv?: (deckId: string) => void;
  onStartFromTemplate?: () => void;
}

type CatalogScope = { kind: 'catalog' | 'all' | 'unassigned' } | { kind: 'deck'; id: string };
type Creation = { kind: 'space' | 'deck' | 'track'; spaceId?: string; deckId?: string; editing?: boolean };
type CatalogEditor = (action: CatalogAction) => Promise<boolean>;
type LaneSearchEntry = { key: string; title: string; ordering: CardOrderingValue };
// 2026-11-05: useSensor memoizes by options identity; new options invalidate every draggable's context.
const cardPointerOptions = { activationConstraint: { distance: 6 } };
// 2026-11-16: the shelf grid's sortable sensors follow the same identity rule — inline options re-created the sensor
// context of every deck cover on each render, including the mid-drag layout updates of a cross-space move.
const shelfKeyboardOptions = { coordinateGetter: sortableKeyboardCoordinates, keyboardCodes: { start: ['Space'], cancel: ['Escape'], end: ['Space', 'Enter'] } };

// 2026-11-08: by default dnd-kit autoscrolls any scrollable ancestor within 20% of its edge, so a pointer resting at the
// window edge raced the page away under the fixed transfer targets. Every transfer target is pinned to the viewport
// (deck dock, tabs, lanes panel) or lives inside one of those fixed surfaces; only a Manual order insertion point can
// sit outside the viewport, in the workspace card list. So autoscroll runs inside a fixed transfer surface (the dock,
// lanes panel or deck menu scrolling their own lists) and, in Manual order, the workspace card list — never the page
// itself. The zone is 5% of the container's height (~48px on the workspace), x: 0 disables the horizontal axis, and
// dnd-kit checks the remaining scroll range in a direction before scrolling it and stops the moment the drag ends.
const transferAutoScrollThreshold = { x: 0, y: 0.05 };
function transferAutoScrollOptions(manualOrdering: boolean): AutoScrollOptions {
  return {
    threshold: transferAutoScrollThreshold,
    canScroll: element => {
      if (element === document.scrollingElement) return false;
      if (element instanceof HTMLElement && getComputedStyle(element).position === 'fixed') return true;
      if (element.matches('.card-transfer-target-groups, .card-group-drop-panel') && element.closest('.card-transfer-targets')) return true;
      return manualOrdering && element.classList.contains('workspace-main');
    },
  };
}

function readLaneSearch(query: URLSearchParams): LaneSearchEntry[] {
  return query.getAll('lane').flatMap(value => {
    try {
      const entry = JSON.parse(value) as Record<string, unknown>;
      if (typeof entry.key !== 'string' || typeof entry.title !== 'string' || typeof entry.order !== 'string') return [];
      return [{ key: entry.key, title: entry.title, ordering: readOrdering(new URLSearchParams(entry.order)) }];
    } catch { return []; }
  });
}

interface DeckCardCounts { open: number; accepted: number; tasks: number; review: number }
const emptyDeckCounts: DeckCardCounts = { open: 0, accepted: 0, tasks: 0, review: 0 };

export function countDeckCards(cards: readonly CatalogCard[]): DeckCardCounts {
  // Hero progress belongs to its children; only a Task has its own accepted state (2026-11-03).
  let accepted = 0;
  let tasks = 0;
  // 2026-11-12: Tasks in review have their own plate, so the open plate leaves them out and the plates add up to the deck.
  let review = 0;
  for (const card of cards) {
    if (card.kind !== 'task') continue;
    tasks += 1;
    if (card.state === 'done') accepted += 1;
    if (card.state === 'review') review += 1;
  }
  return { open: cards.length - accepted - review, accepted, tasks, review };
}

function deckCountLabel(counts: DeckCardCounts) {
  const t = textNow(text);
  const label = t.deckCounts(counts.open, counts.accepted) + (counts.review ? `; ${t.reviewCount(counts.review)}` : '');
  return counts.tasks > 0 ? `${label}; ${t.deckProgress(counts.accepted, counts.tasks)}` : label;
}

/** 2026-11-09: the project's file inventory reads as a caption under its name on the home screen, replacing the footer line
 * under the covers; the same line opens the source warnings, which list under the header. */
function CatalogSourceLine({ documents, kinds, warnings, warningsOpen, onToggleWarnings }: { documents: number; kinds: Record<CardKind, number>; warnings: number; warningsOpen: boolean; onToggleWarnings: () => void }) {
  useLang();
  const parts: [number, { en: string; ru: string }][] = [
    [documents, { en: text.en.sourceDocuments(documents), ru: text.ru.sourceDocuments(documents) }],
    [kinds.task, { en: kindLabel('task', 'en'), ru: kindLabel('task', 'ru') }],
    [kinds.hero, { en: kindLabel('hero', 'en'), ru: kindLabel('hero', 'ru') }],
    [kinds.doc, { en: text.en.sourceDocs, ru: text.ru.sourceDocs }],
  ];
  return <p className="catalog-source">
    <ReservedGroup className="catalog-source-parts">{language => parts.map(([count, values], index) => <Fragment key={index}>{index > 0 && <span className="dot-separator">·</span>}<span className="catalog-source-part"><span className="catalog-source-count page-number">{number(count)}</span> {values[language]}</span></Fragment>)}</ReservedGroup>
    {warnings > 0 && <><span className="dot-separator">·</span><button type="button" className="catalog-source-warnings" aria-expanded={warningsOpen} aria-controls="catalog-source-warnings" onClick={onToggleWarnings}><ReservedText values={{ en: text.en.sourceWarnings(warnings), ru: text.ru.sourceWarnings(warnings) }} /></button></>}
  </p>;
}

/** The Decks home below its header. It unmounts while cards are shown, so each visit decides its entrance anew. */
function GalleryBody({ loading, children }: { loading: boolean; children: ReactNode }) {
  const cached = useCachedContent(!loading);
  return <div className="gallery-body" {...cached} aria-busy={loading} aria-hidden={loading || undefined} inert={loading || undefined}>{children}</div>;
}

function GalleryLoading({ source }: { source: WorkspaceSnapshot['source'] }) {
  return <>
    <div className="deck-gallery-pulse"><ProjectPulseStrip catalogPending source={source} refreshKey="catalog" members={[]} disabled
      onInProgress={() => {}} onReview={() => {}} onWithoutDeck={() => {}} onRun={() => {}} /></div>
    <div className="catalog-spaces"><section className="catalog-space">
      <header className="catalog-space-heading"><div className="shape-heading"><span className="shape-line shape-title" /><span className="shape-line shape-count" /><span className="shape-line shape-actions" /></div></header>
      <div><div className="catalog-deck-grid">{Array.from({ length: 6 }, (_, index) => <div className="catalog-cover-item" key={index}>
        <div className="catalog-deck-cover catalog-cover-skeleton"><span className="catalog-cover-backdrop" /><span className="catalog-cover-art" />
          <span className="shape-line shape-name" /><span className="shape-line shape-subtitle" /><span className="catalog-cover-foot"><span className="shape-line shape-plate" /></span>
        </div>
      </div>)}</div></div>
    </section></div>
  </>;
}

function DeckCounts({ counts }: { counts: DeckCardCounts }) {
  const t = useText(text);
  const plates = [
    { kind: 'open', value: counts.open, label: t.openPlate },
    { kind: 'review', value: counts.review, label: t.reviewPlate },
    { kind: 'accepted', value: counts.accepted, label: t.acceptedPlate },
  ].filter(plate => plate.value > 0 || (plate.kind === 'open' && !counts.review && !counts.accepted));
  return <span className="catalog-cover-counts" role="group" aria-label={deckCountLabel(counts)}>
    {plates.map(({ kind, value, label }) => <span key={kind} className={'catalog-cover-count is-' + kind} title={`${label}: ${number(value)}`} aria-hidden="true">{kind === 'review' && <Eye size={12} aria-hidden="true" />}{number(value)}</span>)}
  </span>;
}

const deckKindText = defineText({ asset: 'Asset · Hero Cards', task: 'Task · Tasks', knowledge: 'Knowledge · Doc Cards', mixed: 'Mixed' },
  { asset: 'Asset · Hero Cards', task: 'Task · задачи', knowledge: 'Knowledge · Doc Cards', mixed: 'Mixed' });
const spaceDescriptionText = defineText({
  gdd: 'For decks containing Hero Cards', tasks: 'For decks representing work areas',
  knowledge: 'For decks containing Doc Cards', qa: 'For decks containing bugs and issues', custom: '',
}, {
  gdd: 'Для колод с Hero Cards', tasks: 'Для колод рабочих направлений',
  knowledge: 'Для колод с Doc Cards', qa: 'Для колод с багами и задачами', custom: '',
});
// Same names as the deck icon tooltips in `text`, so an icon reads identically on a deck and a space.
const spaceIconText = defineText({
  layers: 'Layers', code: 'Code', palette: 'Palette', gamepad: 'Gamepad', audio: 'Audio', bug: 'Bug', book: 'Book',
  image: 'Image', tasks: 'Tasks', users: 'Users', box: 'Box', activity: 'Activity', swords: 'Swords', flag: 'Flag',
}, {
  layers: 'Колода', code: 'Код', palette: 'Графика', gamepad: 'Геймдизайн', audio: 'Звук', bug: 'Ошибки', book: 'Знания',
  image: 'Изображения', tasks: 'Задачи', users: 'Участники', box: 'Объекты', activity: 'Движение', swords: 'Боевая система', flag: 'Milestone',
});
const spacePresets: Record<SpaceKind, { title: string; icon: string }> = {
  gdd: { title: 'GDD', icon: 'book' },
  tasks: { title: 'Tasks', icon: 'tasks' },
  knowledge: { title: 'Knowledge', icon: 'book' },
  qa: { title: 'QA', icon: 'bug' },
  custom: { title: 'Custom', icon: 'layers' },
};
// Round badges on the cover seam show the card kinds accepted by the deck.
const deckKindBadges: Record<DeckKind, CardKind[]> = { asset: ['hero'], task: ['task'], knowledge: ['doc'], mixed: ['hero', 'task'] };
const deckIcons = { layers: Layers, code: Braces, palette: Palette, gamepad: Gamepad2, audio: Volume2, bug: Bug, book: BookOpen, image: Image, tasks: ListChecks, users: UsersRound, box: Box, activity: Activity, swords: Swords, flag: Flag };
function deckIconNames(): Record<keyof typeof deckIcons, string> {
  const t = textNow(text);
  return { layers: t.iconDeck, code: t.iconCode, palette: t.iconArt, gamepad: t.iconDesign, audio: t.iconSound, bug: t.iconBugs, book: t.iconKnowledge, image: t.iconImages, tasks: t.iconTasks, users: t.iconMembers, box: t.iconObjects, activity: t.iconMotion, swords: t.iconCombat, flag: t.iconMilestone };
}

function DeckIcon({ name, size = 24 }: { name: string; size?: number }) {
  const aliases: Record<string, keyof typeof deckIcons> = { coding: 'code', braces: 'code', 'code-xml': 'code', art: 'palette', paintbrush: 'palette', headphones: 'audio', 'volume-2': 'audio', 'gamepad-2': 'gamepad', 'book-open': 'book', 'file-text': 'book', 'list-checks': 'tasks' };
  const normalized = name.toLowerCase();
  const Icon = deckIcons[aliases[normalized] ?? normalized as keyof typeof deckIcons] ?? Layers;
  return <Icon size={size} aria-hidden="true" />;
}

function readCatalogLocation(source: string) {
  const query = new URLSearchParams(location.search);
  if (query.has('catalogSource') && query.get('catalogSource') !== source) return new URLSearchParams();
  return query;
}

function locationOrdering(query: URLSearchParams): CardOrderingValue | null {
  if (query.has('order')) return readOrdering(query);
  const deckId = query.get('deck');
  return deckId ? storedDeckOrdering(deckId) : null;
}

function locationCardView(query: URLSearchParams): 'cards' | 'table' | null {
  const view = query.get('layout');
  return view === 'cards' || view === 'table' ? view : null;
}

interface CatalogLocation {
  scope: CatalogScope; openedCardId: string; trackId: string; search: string; deckSearch: string; tagFilter: string;
  cardView: 'cards' | 'table' | null; requestedJourneyId: string | null; mineOnly: boolean; includeShelved: boolean;
  laneSearch: LaneSearchEntry[]; order: CardOrderingValue;
}

function publishCatalogLocation(source: string, state: CatalogLocation, push = false) {
  const url = new URL(location.href);
  const query = url.searchParams, view = query.get('view');
  if (view && view !== 'deck') return;
  query.set('view', 'deck');
  for (const name of ['deck', 'scope', 'track', 'card', 'q', 'deckQ', 'layout', 'journey', 'tag', 'mine', 'archive', 'lane']) query.delete(name);
  query.set('catalogSource', source);
  if (state.scope.kind === 'deck') query.set('deck', state.scope.id);
  else if (state.scope.kind !== 'catalog') query.set('scope', state.scope.kind);
  if (state.trackId) query.set('track', state.trackId);
  if (state.openedCardId) query.set('card', state.openedCardId);
  if (state.search.trim()) query.set('q', state.search.trim());
  if (state.scope.kind === 'catalog' && state.deckSearch.trim()) query.set('deckQ', state.deckSearch.trim());
  if (state.cardView) query.set('layout', state.cardView);
  if (state.requestedJourneyId) query.set('journey', state.requestedJourneyId);
  if (state.tagFilter) query.set('tag', state.tagFilter);
  if (state.mineOnly) query.set('mine', '1');
  if (state.includeShelved) query.set('archive', '1');
  for (const entry of state.laneSearch) query.append('lane', JSON.stringify({ key: entry.key, title: entry.title, order: serializeOrdering(entry.ordering) }));
  url.search = writeOrdering(query, state.order).toString();
  if (url.href !== location.href) history[push ? 'pushState' : 'replaceState'](history.state, '', url);
}

function initialScope(query: URLSearchParams): CatalogScope {
  const deckId = query.get('deck');
  if (deckId) return { kind: 'deck', id: deckId };
  if (query.get('scope') === 'unassigned') return { kind: 'unassigned' };
  if (query.get('scope') === 'all' || ['card', 'track', 'q', 'kind', 'state', 'owner', 'tag'].some(key => query.has(key))) return { kind: 'all' };
  return { kind: 'catalog' };
}

function storedPanelWidth(key: string, fallback: number, minimum: number, maximum: number): number {
  try {
    const stored = readStoredValue(localStorage, key);
    if (stored === null) return fallback;
    const value = Number(stored);
    return Number.isFinite(value) ? Math.max(minimum, Math.min(maximum, value)) : fallback;
  } catch { return fallback; }
}

// 2026-11-10: grow the reading column with wide workspaces to keep the 4K/150% proportions.
// The v6 storage key reapplies this default instead of retaining the old narrow column.
function defaultPreviewWidth() {
  return Math.round(Math.min(780, Math.max(420, 190 + window.innerWidth * .217)));
}

function usePanelPreference(key: string, value: number | boolean) {
  useEffect(() => {
    const next = String(value);
    try { if (localStorage.getItem(key) !== next) localStorage.setItem(key, next); }
    catch { /* Storage may be unavailable in private contexts; resizing still works (2026-11-03). */ }
  }, [key, value]);
}

function useCatalogPanels() {
  const [leftPanelWidth, setLeftPanelWidth] = useState(() => storedPanelWidth('deckmate-left-panel-width-v6', defaultPreviewWidth(), 420, 800));
  const [summaryCollapsed, setSummaryCollapsed] = useState(() => {
    const fallback = window.matchMedia('(max-width: 760px)').matches;
    try { const saved = readStoredValue(localStorage, 'deckmate-summary-collapsed'); return saved === null ? fallback : saved === 'true'; } catch { return fallback; }
  });
  usePanelPreference('deckmate-left-panel-width-v6', leftPanelWidth);
  usePanelPreference('deckmate-summary-collapsed', summaryCollapsed);
  return { leftPanelWidth, summaryCollapsed, setLeftPanelWidth, setSummaryCollapsed };
}

// 2026-11-26: the sticky rail starts at the same edge as the reader. Keep its fit locally, so the first
// reader frame can reserve the final column without laying out the new reader inside the click.
const actionRail = (anchor: HTMLElement) => anchor.parentElement;
/** Measures the height an open card may take below the action rail; the material sample of a first run fits its cards by it too. */
export function ReaderFitAnchor() {
  const fit = useScrollportFitHeight(actionRail, '--reader-fit');
  return <span hidden ref={fit} />;
}

function PanelResize({ label, value, minimum, maximum, direction, onChange }: { label: string; value: number; minimum: number; maximum: number; direction: number; onChange: (value: number) => void }) {
  const gesture = useRef<{ id: number; x: number; initial: number; latest: number; layout: HTMLElement; frame: number; released: boolean } | null>(null);
  const bounded = (next: number) => Math.max(minimum, Math.min(maximum, next));
  const clear = useCallback(() => {
    const drag = gesture.current;
    if (!drag) return;
    cancelAnimationFrame(drag.frame);
    drag.layout.style.removeProperty('--left-panel-width');
    gesture.current = null;
  }, []);
  useLayoutEffect(() => clear, [clear, value]);
  const cancelPointer = (id: number) => { if (gesture.current?.id === id && !gesture.current.released) clear(); };
  return <div className="catalog-resize-handle" role="separator" aria-orientation="vertical" aria-label={label} aria-valuemin={minimum} aria-valuemax={maximum} aria-valuenow={Math.round(value)} tabIndex={0}
    onPointerDown={event => {
      const layout = event.currentTarget.closest<HTMLElement>('.catalog-content-layout');
      if (gesture.current || event.button !== 0 || !layout) return;
      event.preventDefault(); event.currentTarget.setPointerCapture(event.pointerId);
      gesture.current = { id: event.pointerId, x: event.clientX, initial: value, latest: value, layout, frame: 0, released: false };
    }}
    onPointerMove={event => {
      const drag = gesture.current;
      if (!drag || drag.id !== event.pointerId || drag.released) return;
      drag.latest = bounded(drag.initial + (event.clientX - drag.x) * direction);
      if (!drag.frame) drag.frame = requestAnimationFrame(() => {
        drag.frame = 0; drag.layout.style.setProperty('--left-panel-width', drag.latest + 'px');
      });
    }}
    onPointerUp={event => {
      const drag = gesture.current;
      if (!drag || drag.id !== event.pointerId || drag.released) return;
      drag.released = true; cancelAnimationFrame(drag.frame);
      const width = bounded(drag.initial + (event.clientX - drag.x) * direction);
      if (width === value) clear(); else onChange(width);
    }}
    onPointerCancel={event => cancelPointer(event.pointerId)} onLostPointerCapture={event => cancelPointer(event.pointerId)}
    onKeyDown={event => { if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return; event.preventDefault(); if (event.key === 'Home') onChange(minimum); else if (event.key === 'End') onChange(maximum); else onChange(bounded(value + (event.key === 'ArrowRight' ? 16 : -16) * direction)); }}><span className="catalog-resize-line" /></div>;
}

function groupEffort(group: CardGroup, lookups: CatalogLookups) {
  const t = textNow(text);
  // 2026-11-05: count a Hero's live work once, even when its children are also shown in this lane.
  const work = new Map<string, CatalogCard>();
  for (const card of group.cards) {
    if (card.archived || card.deleted || card.kind === 'doc') continue;
    const children = familyChildren(lookups, card.id).filter(child => child.kind === 'task');
    if (card.kind === 'task' || card.effort != null || !children.length) work.set(card.id, card);
    for (const child of children) work.set(child.id, child);
  }
  const cards = [...work.values()];
  if (!cards.some(card => card.effort != null)) return null;
  const total = cards.reduce((sum, card) => sum + (card.effort ?? 1), 0);
  const done = cards.reduce((sum, card) => sum + (card.state === 'done' ? card.effort ?? 1 : 0), 0);
  const missing = cards.filter(card => card.effort == null).length;
  return { label: (done ? number(done) + ' / ' : '') + number(total) + (missing ? ' (' + number(missing) + ')' : ''),
    description: t.effortProgress(number(done), number(total), missing) };
}

function useZoneOpener(open: boolean, disabled: boolean) {
  const opener = useRef<HTMLButtonElement>(null);
  const returnFocus = useRef(false);
  useLayoutEffect(() => {
    // 2026-11-18: a save may temporarily disable or unmount the opener; Tab or a new focus destination takes precedence.
    if (open || disabled || !returnFocus.current) return;
    returnFocus.current = false;
    if (document.activeElement === document.body) moveFocus(opener.current);
  }, [open, disabled]);
  return { opener, requestReturn: () => { returnFocus.current = true; } };
}

function useZoneEditor(disabled: boolean) {
  const [open, setOpen] = useState(false);
  const { opener, requestReturn } = useZoneOpener(open, disabled);
  function close(restoreFocus: boolean) {
    if (restoreFocus) requestReturn();
    setOpen(false);
  }
  return { open, opener, begin: () => setOpen(true), close };
}

function CardGroupHeading({ group, tagDefinitions, lookups, selectedIds, disabled, onToggleGroup, onFilter, onCreate, zone }: {
  group: CardGroup; tagDefinitions?: CatalogView['projectTags']; selectedIds: Set<string>; disabled: boolean; onToggleGroup: (ids: readonly string[]) => void;
  lookups: CatalogLookups; onFilter: (group: CardGroup) => void;
  onCreate?: () => void;
/** Manual zone controls: rename, delete when empty, and drag to reorder. */
  zone?: { writable: boolean; dragHandle: ReactNode; onRename: (title: string) => void; onDelete?: () => void;
    /** The delete button turned into its confirmation strip until the answer comes (2026-11-05). */
    deleteConfirm?: { onKeep: () => void; onConfirm: () => void } | null };
}) {
  const t = useText(text);
  const ids = group.cards.map(card => card.id);
  const selectedCount = ids.filter(id => selectedIds.has(id)).length;
  const effort = groupEffort(group, lookups);
  const rename = useZoneEditor(disabled || !zone?.writable);
  const deletion = useZoneOpener(Boolean(zone?.deleteConfirm), disabled || !zone?.writable);
  const [draftTitle, setDraftTitle] = useState(group.title);
  function keepZone() {
    // 2026-11-18: the strip replaces the opener; let a pointer click elsewhere keep its own focus.
    if (document.activeElement?.closest('.catalog-zone-tools .confirm-strip')) deletion.requestReturn();
    zone?.deleteConfirm?.onKeep();
  }
  function commitRename(restoreFocus: boolean) {
    const title = draftTitle.trim();
    rename.close(restoreFocus);
    if (title && title !== group.title) zone?.onRename(title);
    else setDraftTitle(group.title);
  }
  const tagName = group.key.startsWith('tags:') && group.key !== 'tags:none' ? group.key.slice(5) : null;
  const priority = groupPriorities[group.key];
  let groupLabel: ReactNode = group.title;
  if (priority) groupLabel = <ReservedText values={{ en: priorityLabel(priority, 'en'), ru: priorityLabel(priority, 'ru') }} />;
  if (tagName) groupLabel = <TagBadge name={tagName} definition={tagDefinitions?.find(tag => tag.name === tagName)} />;
  const laneIcon = group.key.startsWith('priority:') ? <span aria-hidden="true"><PriorityIcon priority={groupPriorities[group.key]} size={16} /></span>
    : group.key.startsWith('deck:') ? <Layers size={13} /> : null;
  return <div className={'catalog-card-group-heading' + (zone ? ' catalog-zone-heading' : '')} data-layout-follow={'heading:' + group.key} data-selecting={selectedIds.size > 0 || undefined}>
    {zone && zone.dragHandle}
    <div className="catalog-group-label">
    <label className="catalog-group-select" title={t.selectAll(group.title)}>
    <input className="catalog-group-check" type="checkbox" aria-label={t.selectGroup(group.title)} checked={ids.length > 0 && selectedCount === ids.length}
      ref={input => { if (input) input.indeterminate = selectedCount > 0 && selectedCount < ids.length; }}
      disabled={disabled || ids.length === 0} onChange={() => onToggleGroup(ids)} />
    </label>
    {rename.open
      ? <input className="catalog-zone-title-input control-well" value={draftTitle} autoFocus disabled={disabled} aria-label={t.zoneTitle(group.title)}
          maxLength={120} onChange={event => setDraftTitle(event.target.value)} onBlur={() => commitRename(false)}
          onKeyDown={event => {
            if (event.nativeEvent.isComposing) return;
            if (event.key === 'Enter') { event.preventDefault(); commitRename(true); }
            if (event.key === 'Escape') { event.preventDefault(); rename.close(true); }
          }} />
      : <button type="button" className="catalog-group-filter" disabled={disabled} onClick={() => onFilter(group)} title={t.filter(group.title)}>{group.state ? <StatusBadge state={group.state} /> : <>{laneIcon}{groupLabel}</>}</button>}
    <span className="catalog-group-count page-number">{number(group.cards.length)}</span>
  </div><span className="catalog-group-rule" aria-hidden="true" />
    {onCreate && <Button type="button" variant="outline" size="icon" className="catalog-group-add" disabled={disabled} title={t.newGroupCard(group.title)} aria-label={t.newGroupCard(group.title)} onClick={onCreate}><Plus size={14} /></Button>}
    {zone && <span className="catalog-zone-tools">
      {zone.writable && <Button ref={rename.opener} type="button" variant="ghost" size="icon" disabled={disabled} title={t.renameZone(group.title)} aria-label={t.renameZone(group.title)} onClick={() => { setDraftTitle(group.title); rename.begin(); }}><Pencil size={13} /></Button>}
      {zone.writable && zone.onDelete && (zone.deleteConfirm
        ? <ConfirmStrip question={t.deleteZoneConfirm(group.title)} keepLabel={t.cancel} confirmLabel={t.deleteZoneButton} danger
             onEscape={keepZone} onKeep={keepZone} onConfirm={zone.deleteConfirm.onConfirm} />
         : <Button ref={deletion.opener} type="button" variant="ghost" size="icon" className="is-danger" disabled={disabled} title={t.deleteZone(group.title)} aria-label={t.deleteZone(group.title)} onClick={zone.onDelete}><Trash2 size={13} /></Button>)}
    </span>}
    {effort && <span className="catalog-group-effort" title={effort.description} aria-label={effort.description}><EffortIcon size={14} />{effort.label}</span>}
  </div>;
}




// Dropping a card onto another priority lane sets its priority. Only Task cards belong to priority lanes.
const groupPriorities: Record<string, CardPriority | null> = { 'priority:high': 'high', 'priority:medium': 'medium', 'priority:low': 'low', 'priority:none': null };

/** The active grouping determines which property a drop changes. */
type GroupLane =
  | { kind: 'priority'; priority: CardPriority | null }
  | { kind: 'tags'; tag: string | null }
  | { kind: 'deck'; deck: CatalogDeck | null }
  | { kind: 'zone'; deckId: string; zoneId: string | null };

function laneForGroup(group: CardGroup, lanes: CardOrderKey | null, deckById: ReadonlyMap<string, CatalogDeck>, deckId: string | null): GroupLane | null {
  if (lanes === 'priority' && group.key in groupPriorities) return { kind: 'priority', priority: groupPriorities[group.key] };
  if (lanes === 'tags') return { kind: 'tags', tag: group.key === 'tags:none' ? null : group.key.slice('tags:'.length) };
  if (lanes === 'deck') return { kind: 'deck', deck: group.key === 'deck:none' ? null : deckById.get(group.key.slice('deck:'.length)) ?? null };
  if (lanes === 'manual' && deckId) return { kind: 'zone', deckId, zoneId: group.key === 'all' ? null : group.key.slice('zone:'.length) };
  return null;
}

// The browser remembers one ordering choice per deck.
const deckOrderingKey = (deckId: string) => 'deckmate-deck-ordering:' + deckId;
function storedDeckOrdering(deckId: string): CardOrderingValue | null {
  try {
    const stored = readStoredValue(localStorage, deckOrderingKey(deckId));
    return stored === null ? null : readOrdering(new URLSearchParams(stored));
  } catch { return null; }
}
function rememberDeckOrdering(deckId: string, ordering: CardOrderingValue | null) {
  try {
    if (ordering) localStorage.setItem(deckOrderingKey(deckId), serializeOrdering(ordering));
    else localStorage.removeItem(deckOrderingKey(deckId));
  } catch { /* The choice still applies for this visit; only the memory is lost (2026-11-04). */ }
}

function useGroupDrop(group: CardGroup, baseline: CardTransferBaseline | null, lane: GroupLane | null, zoneDrag: string | null, catalogCards: CatalogView['cards'], target = 'lane') {
  const { over } = useDndContext();
  let accepts = false;
  let data: Record<string, unknown> = { label: group.title };
  if (baseline && lane) {
    if (lane.kind === 'priority') {
      accepts = baseline.cards.every(card => card.kind === 'task') && baseline.cards.some(card => card.priority !== lane.priority);
      data = { operation: 'card-priority', priority: lane.priority, label: group.title };
    } else if (lane.kind === 'tags') {
      // A tag lane adds its tag; the no-tag lane removes tags.
      accepts = true;
      data = { operation: 'card-tags', tag: lane.tag, label: group.title };
    } else if (lane.kind === 'deck') {
      const issue = cardTransferTargetIssue(baseline, lane.deck, catalogCards);
      accepts = issue === null || issue === 'confirm-promotion';
      data = { operation: 'card-transfer', deckId: lane.deck?.id ?? null, spaceId: lane.deck?.spaceId ?? '', label: group.title };
    } else {
      accepts = baseline.cards.every(card => card.deckId === lane.deckId);
      data = { operation: 'card-zone', deckId: lane.deckId, zoneId: lane.zoneId, beforeCardId: null, label: group.title };
    }
  }
  // While a zone heading is dragged, the same sections are the reorder targets.
  const enabled = accepts || (zoneDrag !== null && lane?.kind === 'zone');
  if (target === 'panel') data = { ...data, surface: 'card-group-panel' };
  const drop = useDroppable({ id: (target === 'lane' ? 'card-group-target:' : 'card-group-panel:') + group.key, disabled: !enabled,
    data: zoneDrag !== null && lane?.kind === 'zone' ? { ...data, zoneId: lane.zoneId } : data });
  const insertion = over?.data.current;
  const isOver = drop.isOver || Boolean(target === 'lane' && lane?.kind === 'zone' && insertion?.operation === 'card-zone'
    && insertion.beforeCardId && insertion.deckId === lane.deckId && insertion.zoneId === lane.zoneId);
  const className = zoneDrag !== null && lane?.kind === 'zone'
    ? (drop.isOver ? ' is-zone-over' : '')
    : accepts ? (isOver ? ' is-drop-target is-drop-over' : ' is-drop-target') : '';
  return { ref: drop.setNodeRef, className, accepts, isOver };
}

function CardGroupDropTarget({ group, baseline, lane, catalogCards }: { group: CardGroup; baseline: CardTransferBaseline; lane: GroupLane; catalogCards: CatalogView['cards'] }) {
  const drop = useGroupDrop(group, baseline, lane, null, catalogCards, 'panel');
  const current = baseline.cards.every(card => group.cards.some(member => member.id === card.cardId));
  return <button type="button" ref={drop.ref} tabIndex={-1} disabled={!drop.accepts} title={group.title}
    className={'card-group-drop-target' + (current ? ' is-current' : '') + (drop.isOver ? ' is-over' : '')}>{group.title}</button>;
}

function CardGroupDropPanel({ groups, baseline, laneOf, catalogCards, embedded = false }: { groups: CardGroup[]; baseline: CardTransferBaseline; laneOf: (group: CardGroup) => GroupLane | null; catalogCards: CatalogView['cards']; embedded?: boolean }) {
  const text = useCardDragText(cardDragText);
  const blocker = useDroppable({ id: 'card-group-panel-background', data: { operation: 'card-drop-blocker', surface: 'card-group-panel' } });
  const panel = useRef<HTMLElement>(null);
  const [bounds, setBounds] = useState({ top: 0, bottom: 0 });
  useLayoutEffect(() => {
    if (embedded) return;
    const workbench = panel.current?.closest('.deck-view')?.querySelector('.catalog-workbench');
    if (!workbench) return;
    const dock = document.querySelector<HTMLElement>('.card-transfer-targets');
    // 2026-11-08: the dock wraps by viewport/language; its layout height excludes the entrance animation's translate.
    const measure = () => {
      const top = Math.max(document.querySelector('.global-topbar')?.getBoundingClientRect().bottom ?? 0, workbench.getBoundingClientRect().top);
      const bottom = dock ? Math.ceil(dock.getBoundingClientRect().height + parseFloat(getComputedStyle(dock).bottom) + 8) : 0;
      setBounds(current => current.top === top && current.bottom === bottom ? current : { top, bottom });
    };
    const observer = new ResizeObserver(measure);
    if (dock) observer.observe(dock);
    measure();
    window.addEventListener('resize', measure);
    window.addEventListener('scroll', measure, true);
    return () => { observer.disconnect(); window.removeEventListener('resize', measure); window.removeEventListener('scroll', measure, true); };
  }, [embedded]);
  const targets = groups.flatMap(group => { const lane = laneOf(group); return lane ? [{ group, lane }] : []; });
  if (!targets.length) return null;
  return <aside ref={node => { panel.current = node; blocker.setNodeRef(node); }} className={'card-group-drop-panel' + (embedded ? ' is-embedded' : '')} style={embedded ? undefined : bounds} aria-label={text.groups}>{targets.map(({ group, lane }) =>
    <CardGroupDropTarget key={group.key} group={group} baseline={baseline} lane={lane} catalogCards={catalogCards} />)}</aside>;
}

/** In Manual order, a tile is an insertion point: dropped cards land before it. */
function ManualCardDrop({ cardId, enabled, deckId, zoneId, children }: { cardId: string; enabled: boolean; deckId: string; zoneId: string | null; children: ReactNode }) {
  const drop = useDroppable({ id: 'card-order-target:' + cardId, disabled: !enabled,
    data: { operation: 'card-zone', deckId, zoneId, beforeCardId: cardId, label: cardId } });
  const slot = useRef<HTMLDivElement | null>(null);
  // The marked row opens a gap where the cards will land: tiles before it step left, this one and the rest step right.
  // Only the row moves; the droppable slots stay put, so the target under the pointer does not shift with them (2026-11-05).
  useLayoutEffect(() => {
    const target = slot.current;
    if (!drop.isOver || !target) return;
    const row = cardGridRow(target).map(cell => cell.firstElementChild as HTMLElement);
    const index = row.indexOf(target);
    row.forEach((element, position) => { element.dataset.orderShift = position < index ? 'before' : 'after'; });
    return () => { for (const element of row) delete element.dataset.orderShift; };
  }, [drop.isOver]);
  return <div ref={node => { slot.current = node; drop.setNodeRef(node); }} className={drop.isOver ? 'deck-card-order-slot is-card-order-target' : 'deck-card-order-slot'}>{children}</div>;
}

function CatalogTableGroup({ group, baseline, lane, zoneDrag, children, pointerDrag, catalogCards }: { group: CardGroup; baseline: CardTransferBaseline | null; lane: GroupLane | null; zoneDrag: string | null; children: ReactNode; pointerDrag?: boolean; catalogCards: CatalogView['cards'] }) {
  const drop = useGroupDrop(group, baseline, lane, zoneDrag, catalogCards);
  return <tbody ref={drop.ref} className={drop.className.trim() || undefined}>{children}
    {pointerDrag && drop.accepts && <tr className="card-table-drop-layer"><td colSpan={6}><CardGroupDropSurface title={group.title} groupKey={group.key} /></td></tr>}
  </tbody>;
}

// The lane's own mark of a pointer over it; deck-workbench.css says why it is not :hover.
function markLanePointer(event: ReactPointerEvent<HTMLElement>) { event.currentTarget.setAttribute('data-pointer-over', ''); }
function clearLanePointer(event: ReactPointerEvent<HTMLElement>) { event.currentTarget.removeAttribute('data-pointer-over'); }

function CatalogCardGroupSection({ group, baseline, lane, zoneDrag, children, pointerDrag, catalogCards }: { group: CardGroup; baseline: CardTransferBaseline | null; lane: GroupLane | null; zoneDrag: string | null; children: ReactNode; pointerDrag?: boolean; catalogCards: CatalogView['cards'] }) {
  const drop = useGroupDrop(group, baseline, lane, zoneDrag, catalogCards);
  return <section ref={drop.ref} className={'catalog-card-group' + (drop.className ? ' ' + drop.className : '')} aria-label={group.title} data-layout-group={group.key} onPointerEnter={markLanePointer} onPointerLeave={clearLanePointer}>{children}
    {pointerDrag && drop.accepts && <CardGroupDropSurface title={group.title} groupKey={group.key} />}</section>;
}

/** One deck in the drag dock: the deck's own cover in miniature, so the destination is recognized at a glance. */
function CardTransferTarget({ baseline, deck, label, source, catalogCards, surface }: { baseline: CardTransferBaseline; deck: CatalogDeck | null; label: string; source: WorkspaceSnapshot['source']; catalogCards: CatalogView['cards']; surface?: 'card-deck-dock' }) {
  const t = useText(text);
  const dragText = useCardDragText(cardDragText);
  const issue = cardTransferTargetIssue(baseline, deck, catalogCards);
  const blocked = issue === 'same-deck' || issue === 'incompatible';
  const { setNodeRef, isOver } = useDroppable({ id: deck ? 'card-deck-target:deck:' + deck.id : 'card-deck-target:none', disabled: blocked,
    data: { kind: 'deck', operation: 'card-transfer', surface, deckId: deck?.id ?? null, spaceId: deck?.spaceId ?? '', label } });
  let hint = label;
  if (issue === 'same-deck') hint = t.alreadyHere;
  else if (issue === 'incompatible') hint = t.incompatibleDeck;
  else if (issue === 'confirm-promotion') hint = dragText.promoteHeroTitle;
  const imageUrl = deck?.style === 'artwork' && deck.cover ? attachmentFileUrl(source, deck.cover) : null;
  return <button ref={setNodeRef} type="button" className={'card-transfer-target' + (deck ? '' : ' is-none') + (isOver ? ' is-over' : '') + (issue === 'same-deck' ? ' is-here' : '')}
    disabled={blocked} tabIndex={-1} title={hint} aria-label={label}>
    <span className="card-transfer-thumb" style={deck ? coverStyle(deck) : undefined} aria-hidden="true">
      {imageUrl ? <DecodedImage src={imageUrl} alt="" style={{ objectPosition: `center ${deck?.coverPosition ?? 50}%` }} />
        : deck ? <DeckIcon name={deck.icon} size={22} /> : <Box size={20} />}
      {issue === 'same-deck' && <span className="card-transfer-here">{t.transferHere}</span>}
    </span>
    <span className="card-transfer-name">{label}</span>
  </button>;
}

/** Zone headings reorder zones through the deck's existing drag-and-drop flow. */
function ZoneDragHandle({ zoneId, title, disabled }: { zoneId: string; title: string; disabled: boolean }) {
  const t = useText(text);
  const drag = useDraggable({ id: 'zone-drag:' + zoneId, disabled, data: { kind: 'zone-drag', zoneId, label: title } });
  return <button type="button" className="ui-button button-ghost button-size-icon catalog-zone-handle" disabled={disabled}
    ref={node => { drag.setNodeRef(node); drag.setActivatorNodeRef(node); }} {...(disabled ? {} : { ...drag.attributes, ...drag.listeners, role: undefined })}
    aria-label={t.reorderZone(title)} title={t.reorderZoneHint(title)}><GripVertical size={14} /></button>;
}

/** Add Zone appears below the last zone, with inline name entry. */
function AddZoneControl({ disabled, onAdd }: { disabled: boolean; onAdd: (title: string) => void }) {
  const t = useText(text);
  const editor = useZoneEditor(disabled);
  const [title, setTitle] = useState('');
  const drop = useDroppable({ id: 'zone-end-target', disabled, data: { operation: 'zone-end' } });
  function close() { setTitle(''); editor.close(true); }
  function submit() {
    const name = title.trim();
    if (name) onAdd(name);
    close();
  }
  if (!editor.open) return <button ref={node => { editor.opener.current = node; drop.setNodeRef(node); }} type="button" className="catalog-add-zone" data-layout-follow="add-zone" disabled={disabled} onClick={editor.begin}>
    <Plus size={14} aria-hidden="true" />{t.labelAddZone}
  </button>;
  return <div className="catalog-add-zone-form" data-layout-follow="add-zone" onKeyDown={event => {
    if (event.key === 'Escape' && !event.nativeEvent.isComposing) { event.preventDefault(); event.stopPropagation(); close(); }
  }}>
    <input className="control-well" value={title} autoFocus maxLength={120} disabled={disabled} placeholder={t.zoneName} aria-label={t.newZoneName}
      onChange={event => setTitle(event.target.value)}
      onKeyDown={event => { if (event.key === 'Enter' && !event.nativeEvent.isComposing) { event.preventDefault(); submit(); } }} />
    <Button type="button" size="sm" disabled={disabled || !title.trim()} onClick={submit}>{t.add}</Button>
    <Button type="button" variant="ghost" size="sm" disabled={disabled} onClick={close}>{t.cancel}</Button>
  </div>;
}

/**
 * The deck dock (2026-11-06): it rises from the bottom while a card is dragged, lists every deck as a small cover grouped
 * by space, and names the deck under the pointer in its heading, so the destination is never a guess.
 */
function CardDropMode({ mode, label, current, onChange }: { mode: 'deck' | 'group'; label: string; current: string; onChange: (mode: 'deck' | 'group') => void }) {
  const drop = useDroppable({ id: 'card-drop-mode:' + mode, data: { operation: 'card-drop-blocker', surface: 'card-drop-mode' } });
  // 2026-11-11: a captured touch pointer switches destinations by dragging over the tab, without releasing the card.
  useEffect(() => { if (drop.isOver) onChange(mode); }, [drop.isOver, mode, onChange]);
  return <button ref={drop.setNodeRef} type="button" className="control" data-drop-mode={mode} aria-pressed={current === mode} tabIndex={-1} onClick={() => onChange(mode)}>{label}</button>;
}

// 2026-12-07: a drag cancelled with the button still down must not open the card under it on release, however long the
// press lasts: the guard holds until that press ends (its click follows pointerup in the same task). Keyboard drags have
// no press to wait for and keep a short window instead; a new press always releases the guard.
function useTransferClickGuard() {
  const pressed = useRef(false);
  const blockedUntil = useRef(0);
  useEffect(() => {
    const press = () => { pressed.current = true; blockedUntil.current = 0; };
    const lift = () => {
      pressed.current = false;
      if (blockedUntil.current === Infinity) window.setTimeout(() => { blockedUntil.current = 0; });
    };
    window.addEventListener('pointerdown', press, true);
    window.addEventListener('pointerup', lift, true);
    window.addEventListener('pointercancel', lift, true);
    return () => {
      window.removeEventListener('pointerdown', press, true);
      window.removeEventListener('pointerup', lift, true);
      window.removeEventListener('pointercancel', lift, true);
    };
  }, []);
  return useMemo(() => ({
    hold: () => { blockedUntil.current = pressed.current ? Infinity : Date.now() + 250; },
    blocks: () => Date.now() < blockedUntil.current,
  }), []);
}

// 2026-12-07: dnd-kit reports a cancel only for a drag it has rendered; a sensor cancelled in the same task as its start
// (a browser pointercancel) leaves the transfer state behind, so a session without an active draggable ends here.
function TransferSessionGuard({ transferring, onLost }: { transferring: boolean; onLost: () => void }) {
  const { active } = useDndContext();
  const lost = transferring && !active;
  useEffect(() => { if (lost) onLost(); }, [lost, onLost]);
  return null;
}

type CardTransferTargetsProps = {
  baseline: CardTransferBaseline; catalog: CatalogView; source: WorkspaceSnapshot['source'];
  groups: CardGroup[]; laneOf: (group: CardGroup) => GroupLane | null; pointerDrag: boolean;
};

// 2026-12-07: the dock sinks the way it rose; it keeps the last transfer on screen while its exit plays.
function CardTransferDock({ baseline, ...props }: Omit<CardTransferTargetsProps, 'baseline'> & { baseline: CardTransferBaseline | null }) {
  const dock = useRef<HTMLElement>(null);
  const [shown, setShown] = useState(baseline);
  if (baseline && baseline !== shown) setShown(baseline);
  const exit = usePanelExit(Boolean(baseline), dock);
  if (!exit.mounted || !shown) return null;
  return <CardTransferTargets {...props} baseline={shown} dock={dock} closing={exit.state === 'closed'} />;
}

function CardTransferTargets({ baseline, catalog, source, groups, laneOf, pointerDrag, dock, closing }: CardTransferTargetsProps & {
  dock: RefObject<HTMLElement | null>; closing: boolean;
}) {
  const t = useText(text);
  const [mobile, setMobile] = useState(() => window.matchMedia('(max-width: 600px)').matches);
  const [mode, setMode] = useState<'deck' | 'group'>('deck');
  const blocker = useDroppable({ id: 'card-deck-dock-background', disabled: !mobile, data: { operation: 'card-drop-blocker', surface: 'card-deck-dock' } });
  useEffect(() => {
    const media = window.matchMedia('(max-width: 600px)');
    const update = () => setMobile(media.matches);
    media.addEventListener('change', update);
    update();
    return () => media.removeEventListener('change', update);
  }, []);
  const hasGroups = pointerDrag && groups.some(group => laneOf(group) !== null);
  const showGroups = mobile && hasGroups && mode === 'group';
  const groupPanel = hasGroups && <CardGroupDropPanel groups={groups} baseline={baseline} laneOf={laneOf} catalogCards={catalog.cards} embedded={mobile} />;
  const { over } = useDndContext();
  const liveTarget = over?.data.current?.operation === 'card-transfer' ? over.data.current as { deckId: string | null; spaceId: string; label: string } : null;
  // The sinking dock still names the deck it was released over instead of falling back to the prompt.
  const heldTarget = useRef(liveTarget);
  useLayoutEffect(() => { if (!closing) heldTarget.current = liveTarget; });
  const target = closing ? heldTarget.current : liveTarget;
  const targetSpace = target?.deckId ? catalog.spaces.find(space => space.id === target.spaceId)?.title : undefined;
  // Over a deck the dragged tile shrinks toward the pointer, so the lifted cover underneath stays visible.
  const overDeck = Boolean(target);
  const escapeShortcut = formatShortcut({ key: 'Escape' });
  useEffect(() => {
    document.documentElement.classList.toggle('is-transfer-target-over', overDeck);
    return () => document.documentElement.classList.remove('is-transfer-target-over');
  }, [overDeck]);
  return <><aside ref={dock} className={'card-transfer-targets' + (target ? ' has-target' : '') + (mobile ? ' is-mobile' : '')} data-state={closing ? 'closed' : 'open'} inert={closing} aria-label={showGroups ? t.transferGroupMode : t.targetDeck}>
    <header className="card-transfer-targets-heading">
      <p className="card-transfer-destination" aria-live="polite">
        <span>{t.transferCount(baseline.cards.length)}</span>
        {target ? <><strong key={target.label}>{target.label}</strong>{targetSpace && <span className="card-transfer-destination-space">{targetSpace}</span>}</>
          : <em>{showGroups ? t.transferChooseGroup : t.transferChoose}</em>}
      </p>
      <span className="card-transfer-help" role="group" aria-label={t.transferHelp(escapeShortcut.name)}>{t.transferHelp(escapeShortcut.display)}</span>
    </header>
    {mobile && hasGroups && <div className="deck-drop-mode-switch control-segmented" role="group" aria-label={t.transferCount(baseline.cards.length)}>
      <CardDropMode mode="deck" label={t.transferDeckMode} current={mode} onChange={setMode} />
      <CardDropMode mode="group" label={t.transferGroupMode} current={mode} onChange={setMode} />
    </div>}
    {showGroups ? groupPanel : <div className="card-transfer-target-groups" ref={mobile ? blocker.setNodeRef : undefined}>
      <div className="card-transfer-target-group"><span className="card-transfer-space">{t.unassigned}</span>
        <div className="card-transfer-target-row"><CardTransferTarget baseline={baseline} deck={null} label={t.unassigned} source={source} catalogCards={catalog.cards} surface={mobile ? 'card-deck-dock' : undefined} /></div></div>
      {catalog.spaces.map(space => {
        const decks = catalog.decks.filter(deck => deck.spaceId === space.id);
        if (!decks.length) return null;
        return <div className="card-transfer-target-group" key={space.id} role="group" aria-label={space.title}>
          <span className="card-transfer-space">{space.title}</span>
          <div className="card-transfer-target-row">{decks.map(deck => <CardTransferTarget key={deck.id} baseline={baseline} deck={deck} label={deck.title} source={source} catalogCards={catalog.cards} surface={mobile ? 'card-deck-dock' : undefined} />)}</div>
        </div>;
      })}
    </div>}
  </aside>{!mobile && !closing && groupPanel}</>;
}

function DeckNeighborCover({ deck, counts, source, inbox, current, disabled, baseline, catalogCards, onOpen }: {
  deck: CatalogDeck; counts: DeckCardCounts; source: WorkspaceSnapshot['source']; inbox: boolean; current: boolean; disabled: boolean;
  baseline: CardTransferBaseline | null; catalogCards: CatalogView['cards']; onOpen: () => void;
}) {
  const issue = baseline ? cardTransferTargetIssue(baseline, deck, catalogCards) : null;
  const blocked = issue === 'same-deck' || issue === 'incompatible';
  const { setNodeRef, isOver } = useDroppable({ id: 'card-neighbor-target:' + deck.id,
    disabled: !baseline || disabled || blocked, data: { kind: 'deck', operation: 'card-transfer', deckId: deck.id, spaceId: deck.spaceId, label: deck.title } });
  // Reuse the home-screen deck tile, clipped to its lower half above the open deck.
  return <button ref={setNodeRef} className={'catalog-deck-cover catalog-cover-' + (deck.style ?? 'symbol') + (baseline && !blocked ? ' is-transfer-compatible' : '') + (isOver ? ' is-transfer-over' : '')}
    style={coverStyle(deck)} type="button" data-deck-cover={deck.id} title={`${deck.title} · ${deckCountLabel(counts)}`}
    aria-label={`${deck.title}, ${deckCountLabel(counts)}`} aria-current={current ? 'page' : undefined}
    disabled={disabled || Boolean(baseline && blocked)} onClick={onOpen}>
    <span className="deck-neighbor-window"><span className={'catalog-deck-cover catalog-cover-' + (deck.style ?? 'symbol')}>
      {/* 2026-11-09: the shelf face shows the foot of the box, where the Inbox mark is printed; without it the mark vanished as the row landed. */}
      <CoverFace deck={deck} counts={counts} source={source} inbox={inbox} />
    </span></span>
  </button>;
}

/** The shelf of an open deck: the covers of its space, the open one marked. The material sample of a first run draws it too. */
export function DeckNeighborRail({ catalog, current, counts, source, disabled, baseline, catalogCards, onOpen }: {
  catalog: CatalogView; current: CatalogDeck; counts: ReadonlyMap<string | null, DeckCardCounts>; source: WorkspaceSnapshot['source']; disabled: boolean;
  baseline: CardTransferBaseline | null; catalogCards: CatalogView['cards']; onOpen: (deck: CatalogDeck) => void;
}) {
  const t = useText(text);
  return <nav className="deck-neighbor-rail" aria-label={t.spaceDecks}>{catalog.decks.filter(deck => deck.spaceId === current.spaceId).map(deck =>
    <DeckNeighborCover key={deck.id} deck={deck} counts={counts.get(deck.id) ?? emptyDeckCounts} source={source} inbox={deck.id === (catalog.inboxDeckId ?? null)}
      current={deck.id === current.id} disabled={disabled} baseline={baseline} catalogCards={catalogCards} onOpen={() => onOpen(deck)} />)}</nav>;
}

// Table View uses lanes of 34 px card rows without a visible column header.
// Selecting everything shown stays on Ctrl+A and the selection toolbar; the column names remain for screen readers.
function CatalogTable({ groups, transfer, lookups, members, tagDefinitions, catalog, currentMemberId, handPositions, openedId, selectedIds, disabled, onOpen, onFamilyOpen, onToggle, onToggleGroup, onFilterGroup, onCreateGroup, laneOf, zoneOf, zoneDrag, manualDrop, pointerDrag }: {
  groups: CardGroup[]; transfer: CardTransferBaseline | null; lookups: CatalogLookups; members: CatalogMember[]; tagDefinitions?: CatalogView['projectTags']; catalog: CatalogView; currentMemberId?: string; openedId?: string; selectedIds: Set<string>; disabled: boolean;
  handPositions: ReturnType<typeof catalogHandPositions>;
  onOpen: (card: CatalogCard, button?: HTMLButtonElement, shift?: boolean) => void; onFamilyOpen: (card: CatalogCard, button?: HTMLButtonElement) => void;
  onToggle: (id: string, shift: boolean) => void;
  onToggleGroup: (ids: readonly string[]) => void;
  onFilterGroup: (group: CardGroup) => void;
  onCreateGroup?: (group: CardGroup) => void;
  laneOf: (group: CardGroup) => GroupLane | null;
  zoneOf: (group: CardGroup) => ComponentProps<typeof CardGroupHeading>['zone'];
  zoneDrag: string | null;
  manualDrop: boolean;
  pointerDrag?: boolean;
}) {
  const t = useText(text);
  // 2026-11-18: an empty manual zone is still a destination; a header with neither lanes nor cards is not a table.
  if (!groups.some(group => group.key !== 'all' || group.cards.length > 0)) return null;
  return <div className="deck-table-scroll"><table className="deck-table">
    <thead className="visually-hidden"><tr><th scope="col">{t.selection}</th><th scope="col">{t.labelPriority}</th><th scope="col">{t.labelEffort}</th><th scope="col">{t.card}</th><th scope="col">{t.labelTags}</th><th scope="col">{t.properties}</th></tr></thead>
    {groups.map(group => {
      const lane = laneOf(group);
      const manualTarget = lane?.kind === 'zone' ? { deckId: lane.deckId, zoneId: lane.zoneId } : undefined;
      return <CatalogTableGroup key={group.key} group={group} baseline={transfer} lane={lane} zoneDrag={zoneDrag} pointerDrag={pointerDrag} catalogCards={catalog.cards}>
        {group.key !== 'all' && <tr className="catalog-table-group"><th colSpan={6} scope="rowgroup"><CardGroupHeading group={group} tagDefinitions={catalog.projectTags} lookups={lookups} selectedIds={selectedIds} disabled={disabled} onToggleGroup={onToggleGroup} onFilter={onFilterGroup} onCreate={onCreateGroup ? () => onCreateGroup(group) : undefined} zone={zoneOf(group)} /></th></tr>}
        {group.cards.map(card => <CatalogTableRow key={card.id} card={card} lookups={lookups} members={members} tagDefinitions={tagDefinitions} catalog={catalog} currentMemberId={currentMemberId} handPositions={handPositions.get(card.id)} openedId={openedId} selectedIds={selectedIds} disabled={disabled} onOpen={onOpen} onFamilyOpen={onFamilyOpen} onToggle={onToggle} manualTarget={manualTarget} manualDrop={manualDrop} />)}
      </CatalogTableGroup>;
    })}
  </table></div>;
}

function CatalogTableDisclosure({ card, definitions, disabled, children }: {
  card: CatalogCard; definitions?: CatalogView['projectTags']; disabled: boolean; children: ReactNode;
}) {
  const t = useText(text);
  const [anchor, setAnchor] = useState<HTMLButtonElement | null>(null);
  const count = card.tags?.length ?? 0;
  const label = t.rowDetails(card.title, count);
  return <><button type="button" className="control deck-table-disclose" disabled={disabled} title={label} aria-label={label}
    aria-haspopup="dialog" aria-expanded={Boolean(anchor)} onClick={event => setAnchor(anchor ? null : event.currentTarget)}>
    {count > 0 && <><Hash size={12} aria-hidden="true" /><span className="page-number">{number(count)}</span></>}<ChevronDown size={14} aria-hidden="true" />
  </button>{anchor && <QuickSettingsPopover anchor={anchor} onClose={() => setAnchor(null)}>
    <div className="deck-table-facts" onPointerDown={event => event.stopPropagation()}>
      <header><Dialog.Title className="panel-title">{card.title}</Dialog.Title>
        <Button type="button" variant="ghost" size="icon" data-autofocus aria-label={t.closeDetails} onClick={() => setAnchor(null)}><X size={16} aria-hidden="true" /></Button></header>
      <CardTags tags={card.tags} definitions={definitions} />{children}
    </div>
  </QuickSettingsPopover>}</>;
}

function CatalogTableRow({ card, lookups, members, tagDefinitions, catalog, currentMemberId, handPositions, openedId, selectedIds, disabled, onOpen, onFamilyOpen, onToggle, manualTarget, manualDrop }: {
  card: CatalogCard; lookups: CatalogLookups; members: CatalogMember[]; tagDefinitions?: CatalogView['projectTags']; catalog: CatalogView; currentMemberId?: string; openedId?: string; selectedIds: Set<string>; disabled: boolean;
  handPositions?: ComponentProps<typeof CardIndicators>['handPositions'];
  onOpen: (card: CatalogCard, button?: HTMLButtonElement, shift?: boolean) => void; onFamilyOpen: (card: CatalogCard, button?: HTMLButtonElement) => void;
  onToggle: (id: string, shift: boolean) => void;
  manualTarget?: { deckId: string; zoneId: string | null };
  manualDrop: boolean;
}) {
  const t = useText(text);
  const lang = useLang();
  const transfer = useCardTransferDrag(card);
  const orderDrop = useDroppable({ id: 'card-order-target:' + card.id, disabled: !manualDrop || !manualTarget,
    data: { operation: 'card-zone', deckId: manualTarget?.deckId ?? '', zoneId: manualTarget?.zoneId ?? null, beforeCardId: card.id, label: card.title } });
  const parent = card.parentId ? lookups.cardById.get(card.parentId) : undefined;
  const checklist = lookups.checklistByCard.get(card.id);
  const heroChildren = card.kind === 'hero' ? familyChildren(lookups, card.id).filter(child => child.kind === 'task') : emptyCards;
  // A Hero's effort includes its own and its Sub Cards' effort, matching the properties panel.
  const effort = card.kind === 'hero' ? cardHeroEffort(card, { cards: heroChildren }) : card.effort ?? null;
  const StateIcon = card.kind === 'task' ? taskStateIcons[card.state ?? ''] ?? Hourglass : null;
  const stateName = stateLabel(card.state ?? 'not-started', lang);
  const KindIcon = card.kind === 'doc' ? cardIcons.doc : null;
  const checked = selectedIds.has(card.id);
  const indicators = <CardIndicators card={card} lookups={lookups} members={members} catalog={catalog} currentMemberId={currentMemberId} handPositions={handPositions} variant="table" />;
  const progress = checklist && checklist.total > 0 ? <span className="deck-table-checklist" title={t.checklistDone}><CircleCheck size={12} aria-hidden="true" />{number(checklist.done)}/{number(checklist.total)}</span> : null;
  let actionLabel = t.open;
  if (selectedIds.size > 0) actionLabel = checked ? t.deselect : t.select;
  // Keep the slice number in the hover title so the row remains readable.
  const titleButton = <button type="button" disabled={disabled} className="catalog-table-title" title={card.version ? card.version + ' · ' + card.title : card.title} aria-label={`${actionLabel}: ${card.title}`} aria-pressed={selectedIds.size > 0 ? checked : openedId === card.id} onClick={event => onOpen(card, event.currentTarget, event.shiftKey)}>{KindIcon && <KindIcon size={14} aria-hidden="true" />}<span><TagTitlePrefix tags={card.tags} definitions={tagDefinitions} />{card.title}</span></button>;
  return <tr ref={node => { transfer.setNodeRef(node); orderDrop.setNodeRef(node); }} onPointerDown={transfer.onPointerDown} data-card-transfer-enabled={transfer.enabled || undefined} data-card-transfer-source={transfer.isDragging || undefined} data-card-id={card.id}
    data-kind={card.kind} data-state={card.kind === 'task' ? statusClass(card.state ?? '') : undefined}
    className={'deck-table-row' + (checked ? ' is-multi-selected' : '') + (openedId === card.id ? ' is-opened' : '') + (orderDrop.isOver ? ' is-card-order-target' : '')}>
    <td className="deck-table-select"><label onPointerDown={event => event.stopPropagation()}><input className="deck-table-check" type="checkbox" checked={checked} disabled={disabled} aria-label={t.selectCard(card.title)} onChange={event => onToggle(card.id, Boolean((event.nativeEvent as MouseEvent).shiftKey))} /></label></td>
    <td className={'deck-table-priority' + (card.priority ? '' : ' is-empty')}><span data-shortcut-property="priority"><PriorityIcon priority={card.priority} size={16} /></span></td>
    <td className={'deck-table-effort' + (effort == null ? ' is-empty' : '')}><span data-shortcut-property="effort"><EffortIcon size={16} />{effort == null ? <span className="visually-hidden">{t.noEffort}</span> : <span>{formatNumber(effort, 2, lang)}</span>}</span></td>
    <td className="deck-table-card">{parent && <CardFamilyPopover projectTags={tagDefinitions} members={members} hero={parent} children={familyChildren(lookups, parent.id)} disabled={disabled} onOpen={onFamilyOpen} />}
      {heroChildren.length > 0 ? <span className="deck-table-hero">{titleButton}<SubCardProgress cards={heroChildren} cardsById={lookups.cardById} /></span> : titleButton}
      </td>
    <td className="deck-table-tags"><CardTags tags={card.tags} definitions={tagDefinitions} compact maxVisible={2} disabled={disabled} />
      <CatalogTableDisclosure card={card} definitions={tagDefinitions} disabled={disabled}>
        {indicators}{progress && <p>{t.checklistDone}: {progress}</p>}
      </CatalogTableDisclosure></td>
    <td className="deck-table-details">
      <span className="deck-table-marks">{indicators}<OpenQuestionsBadge card={card} table />{progress}
        {StateIcon && <span className="deck-table-state" title={stateName}><StateIcon size={12} aria-hidden="true" /><span className="visually-hidden">{stateName}</span></span>}
        {card.owner && <span className="deck-table-owner"><CardOwnerAvatar owner={card.owner} members={members} progress={checklist} /></span>}
      </span>{transfer.handle}</td>
  </tr>;
}

interface HoverCardTarget { card: CatalogCard; anchor: HTMLElement; manifestHash: string; optionsHash: string }
type HoverCardState = Extract<CardStateAction, { kind: 'state' }>['state'];
type HoverCardPanel = HoverCardTarget & (
  | { kind: 'quick'; tab: CardQuickSettingsTab }
  | { kind: 'tags' | 'hero' }
  | { kind: 'removal'; action: 'archive' | 'unarchive' | 'delete' }
  | { kind: 'state'; state: HoverCardState; conflicts: DependencyConflict[] }
);

/** The shortcut registry owns keys and event arbitration; this adapter connects commands to catalog actions. */
interface DeckHoveredCardActionsHandle {
  openQuickSettings: (cardId: string, tab: CardQuickSettingsTab, anchor: HTMLElement) => boolean;
}

function DeckHoveredCardActions({ ref, root, catalog, lookups, snapshot, writable, locked, onEdit, onSelect, onOpenReview }: {
  ref: RefObject<DeckHoveredCardActionsHandle | null>;
  root: RefObject<HTMLDivElement | null>; catalog: CatalogView; lookups: CatalogLookups; snapshot: WorkspaceSnapshot;
  writable: boolean; locked: boolean; onEdit: CatalogEditor; onSelect: (id: string) => void;
  onOpenReview: (card: CatalogCard, anchor: HTMLElement, focus: CardReviewFocus) => void;
}) {
  const t = useText(text);
  const [panel, setPanel] = useState<HoverCardPanel | null>(null);
  const [tagQuery, setTagQuery] = useState('');
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<'changeUnconfirmed' | 'saveFailed' | 'reopenRequired' | 'coverSaveFailed' | ''>('');
  const inFlight = useRef(false);
  const busy = locked || saving;
  const stale = Boolean(panel && (lookups.cardById.get(panel.card.id)?.sourceHash !== panel.card.sourceHash
    || panel.manifestHash !== catalog.manifestHash || panel.optionsHash !== (catalog.optionsHash ?? '')));
  const unavailable = Boolean(panel && (!writable || !lookups.cardById.has(panel.card.id) || lookups.cardById.get(panel.card.id)?.deleted));
  function close() { if (!busy) { setPanel(null); setNotice(''); } }
  function bulk(target: HoverCardTarget, change: BulkChange): CatalogAction {
    return { action: 'bulk-edit-cards', manifestHash: target.manifestHash, optionsHash: target.optionsHash,
      cards: [{ cardId: target.card.id, sourceHash: target.card.sourceHash }], change };
  }
  async function save(action: CatalogAction) {
    if (!writable || locked || inFlight.current) return false;
    inFlight.current = true; setSaving(true); setNotice('');
    try {
      const saved = await onEdit(action);
      if (saved) setPanel(null);
      else setNotice('changeUnconfirmed');
      return saved;
    } catch { setNotice('saveFailed'); return false; }
    finally { inFlight.current = false; setSaving(false); }
  }
  async function changeState(target: HoverCardTarget, state: HoverCardState, confirmed = false) {
    if (busy || inFlight.current || !writable || target.card.kind !== 'task' || target.card.archived || target.card.deleted || target.card.state === 'review') return;
    const conflicts = confirmed ? [] : dependencyConflicts([target.card], lookups.cardById, state);
    if (conflicts.length) {
      setPanel({ ...target, kind: 'state', state, conflicts });
      return;
    }
    await save({ action: 'set-card-state', cardId: target.card.id, sourceHash: target.card.sourceHash,
      manifestHash: target.manifestHash, state });
  }
  function openQuickSettings(cardId: string, tab: CardQuickSettingsTab, anchor: HTMLElement): boolean {
    if (busy || inFlight.current || panel || !writable) return false;
    const card = lookups.cardById.get(cardId);
    if (!card || card.deleted) return false;
    setNotice('');
    setPanel({ card, anchor, manifestHash: catalog.manifestHash, optionsHash: catalog.optionsHash ?? '', kind: 'quick', tab });
    return true;
  }
  // 2026-11-05: tile clicks and hover keys share the same guards, revision capture and settings panel.
  useImperativeHandle(ref, () => ({ openQuickSettings }));
  const handleHover = useEffectEvent((command: HoveredCardShortcut): boolean => {
    if (command.kind === 'quick-settings') return openQuickSettings(command.cardId, command.tab, command.anchor);
    // 2026-11-05: Space on a focused indicator keeps its native click even while the pointer hovers this tile.
    if (command.kind === 'action' && command.action === 'work' && document.activeElement?.matches('.card-indicator-button')) return false;
    if (busy || inFlight.current || panel) return false;
    const card = lookups.cardById.get(command.cardId);
    if (!card) return false;
    if (command.kind === 'action' && command.action === 'select') { onSelect(card.id); return true; }
    if (!writable || card.deleted) return false;
    const target: HoverCardTarget = { card, anchor: command.anchor, manifestHash: catalog.manifestHash, optionsHash: catalog.optionsHash ?? '' };
    setNotice('');
    if (command.kind === 'effort' || command.kind === 'priority') {
      if (card.kind === 'doc' || (command.kind === 'priority' && card.kind !== 'task')) return false;
      void save(bulk(target, { kind: 'properties', [command.kind]: command.value }));
      return true;
    }
    const member = currentMember(catalog.members ?? []);
    const stateAction = resolveCardShortcutAction(command.shortcut, card, { member });
    if (stateAction) {
      switch (stateAction.kind) {
        case 'review': onOpenReview(card, command.anchor, stateAction.focus); return true;
        case 'reopen-required': setNotice('reopenRequired'); return true;
        case 'assign': void save(bulk(target, { kind: 'properties', owner: stateAction.owner })); return true;
        case 'state': void changeState(target, stateAction.state); return true;
        default: return false;
      }
    }
    switch (command.action) {
      case 'tags': setTagQuery(''); setPanel({ ...target, kind: 'tags' }); return true;
      case 'hero':
        // Inactive children count too: the server rejects a card with archived Sub Cards as a Sub Card.
        if (card.archived || card.kind === 'hero' || card.journey || lookups.childrenByParent.get(card.id)?.length) return false;
        setPanel({ ...target, kind: 'hero' }); return true;
      case 'archive': setPanel({ ...target, kind: 'removal', action: card.archived ? 'unarchive' : 'archive' }); return true;
      case 'delete': setPanel({ ...target, kind: 'removal', action: 'delete' }); return true;
      case 'bookmark': void save(bulk(target, { kind: 'options', patch: { bookmarked: !card.bookmarked } })); return true;
      case 'hand':
        if (!member || card.archived) return false;
        void save(bulk(target, { kind: 'hand', memberId: member.id, mode: card.handMemberIds?.includes(member.id) ? 'remove' : 'add' })); return true;
    }
    return false;
  });
  useEffect(() => {
    if (!root.current) return;
    return listenForHoveredCardShortcuts({ root: root.current, writable, onShortcut: handleHover });
  }, [root, writable]);

  const confirming = panel?.kind === 'removal' || panel?.kind === 'state';
  const removalLabel = panel?.kind === 'removal' ? { archive: t.labelArchiveCard, unarchive: t.labelUnarchiveCard, delete: t.labelMovetoTrash }[panel.action] : '';
  return <>
    {notice && !panel && <p role="alert">{t[notice]}</p>}
    {panel?.kind === 'quick' && <CardQuickSettings card={panel.card} catalog={catalog} source={snapshot.source} projectName={snapshot.projectName}
      tab={panel.tab} onTabChange={tab => setPanel({ ...panel, tab })} anchor={panel.anchor} disabled={locked || unavailable}
      onEdit={onEdit} onClose={() => { setPanel(null); setSaving(false); }} />}
    {panel?.kind === 'tags' && <QuickSettingsPopover anchor={panel.anchor} busy={busy} onClose={close}>
      <Dialog.Title className="deck-choice-title dialog-title">{t.cardTags}</Dialog.Title>
      <TagSelectionList definitions={catalog.projectTags} tags={collectProjectTags(catalog.cards, catalog.projectTags)} selected={panel.card.tags ?? []} query={tagQuery} onQueryChange={setTagQuery}
        disabled={busy || stale || unavailable} onToggle={name => void save(bulk(panel, { kind: 'tags', tags: [name], mode: panel.card.tags?.includes(name) ? 'remove' : 'add' }))} />
      {stale && <p role="alert">{t.staleCard}</p>}
      {notice && <p role="alert">{t[notice]}</p>}
    </QuickSettingsPopover>}
    {panel?.kind === 'hero' && <CardParentPicker card={panel.card} catalog={catalog} pending={busy} onClose={close}
      onChoose={parent => save({ action: 'set-card-parent', cardId: panel.card.id, sourceHash: panel.card.sourceHash,
        manifestHash: panel.manifestHash, expectedParentId: panel.card.parentId, parentId: parent?.id ?? null, parentSourceHash: parent?.sourceHash ?? null })}
      onPromote={request => save({ action: 'bulk-edit-cards', manifestHash: request.manifestHash, optionsHash: request.optionsHash,
        cards: [request.child], change: { kind: 'promote-parent', ...request.candidate, deckId: request.deckId } })} />}
    <Dialog.Root open={confirming} onOpenChange={open => { if (!open) close(); }}><Dialog.Portal>
      <Dialog.Overlay className="card-journey-overlay" />
      <HeldWhileClosing open={confirming}>
      {(panel?.kind === 'removal' || panel?.kind === 'state') && <Dialog.Content className="card-removal-dialog" aria-busy={busy} onCloseAutoFocus={event => { event.preventDefault(); if (panel.anchor.isConnected) moveFocus(panel.anchor, { preventScroll: true }); }}
        onEscapeKeyDown={event => { if (busy) event.preventDefault(); }} onPointerDownOutside={event => { if (busy) event.preventDefault(); }}>
        <Dialog.Title>{panel.kind === 'removal' ? removalLabel : t.changeState}</Dialog.Title>
        <Dialog.Description>{panel.card.title}</Dialog.Description>
        {stale && <p role="alert">{t.staleCard}</p>}
        {notice && <p role="alert">{t[notice]}</p>}
        {panel.kind === 'removal' && <>
          <p>{t.keepFiles}{panel.action === 'delete' && (lookups.childrenByParent.get(panel.card.id) ?? []).some(card => !card.deleted) && t.trashSubCards}</p>
          <footer><Button type="button" variant="ghost" disabled={busy} onClick={close}>{t.cancel}</Button>
            <Button type="button" disabled={busy || stale || unavailable} onClick={() => void save(bulk(panel, { kind: 'options', patch: panel.action === 'delete' ? { deleted: true } : { archived: panel.action === 'archive' } }))}>{removalLabel}</Button></footer>
        </>}
        {panel.kind === 'state' && <DependencyStateWarning conflicts={panel.conflicts} busy={busy || stale || unavailable}
          onConfirm={() => void changeState(panel, panel.state, true)} onCancel={close} />}
      </Dialog.Content>}</HeldWhileClosing>
    </Dialog.Portal></Dialog.Root>
  </>;
}

interface HeroReturn {
  heroId: string;
  subCardId: string;
  origin: 'journey' | 'family';
  scrollTop: number;
  familyVisible: boolean;
  context: string;
}

export function Deck({ snapshot, refreshKey, onEditing, onImportCsv, onStartFromTemplate, onInitialReady }: DeckProps) {
  const t = useText(text);
  const lang = useLang();
  const deckKinds = useText(deckKindText);
  const { catalog, loading, pending, error, warning, dismissWarning, edit, refresh } = useCatalog(snapshot, refreshKey);
  const [initialQuery] = useState(() => readCatalogLocation(snapshot.source));
  const [navigationSource, setNavigationSource] = useState(snapshot.source);
  const [scope, setScope] = useState<CatalogScope>(() => initialScope(initialQuery));
  const showCards = scope.kind !== 'catalog';
  const queue = useContext(WorkspaceWarmup);
  const standalone = useRef<AbortController | null>(null);
  const composerWarmup = queue?.mountController ?? standalone;
  function prepareComposer() { preload(composerResource); }
  useLayoutEffect(() => {
    if (!onInitialReady || (!catalog && !error)) return;
    // A linked card reports from its committed panel, and a populated gallery from its pulse strip.
    if (initialQuery.has('card') && catalog?.cards.some(card => card.id === initialQuery.get('card'))) { onInitialReady('shell'); return; }
    if (showCards || !catalog || !catalog.spaces.length && !catalog.decks.length && !catalog.cards.length && !catalog.documents.length) onInitialReady();
  }, [catalog, error, showCards, initialQuery, onInitialReady]);
  const [collapsedSpaces, setCollapsedSpaces] = useState<Set<string>>(new Set());
  const [search, setSearch] = useState(initialQuery.get('q') ?? '');
  const [includeShelved, setIncludeShelved] = useState(initialQuery.get('archive') === '1');
  const [sourceWarningsOpen, setSourceWarningsOpen] = useState(false);
  const [laneSearch, setLaneSearch] = useState(() => readLaneSearch(initialQuery));
  const resultsRoot = useRef<HTMLDivElement | null>(null);
  const hoveredCardActions = useRef<DeckHoveredCardActionsHandle | null>(null);
  const openTileQuickSettings = useCallback((cardId: string, tab: CardQuickSettingsTab, anchor: HTMLElement) => {
    hoveredCardActions.current?.openQuickSettings(cardId, tab, anchor);
  }, []);
  const [deckSearch, setDeckSearch] = useState(initialQuery.get('deckQ') ?? '');
  const deckSearchText = useDeferredValue(deckSearch.trim().toLocaleLowerCase('ru'));
  const searchText = useDeferredValue(search.trim().toLocaleLowerCase('ru'));
  const [trackId, setTrackId] = useState(initialQuery.get('track') ?? '');
  // null uses the deck's Default Order, falling back to the global default; otherwise use the viewer's own order.
  const [orderingChoice, setOrderingChoice] = useState(() => locationOrdering(initialQuery));
  const [orderingOpen, setOrderingOpen] = useState(false);
  const [tagsOpen, setTagsOpen] = useState(false);
  const tagsButton = useRef<HTMLButtonElement>(null);
  const orderingButton = useRef<HTMLButtonElement>(null);
  const focusPanelOnOpen = useRef<'ordering' | 'tags' | null>(null);
  const [tagPick, setTagPick] = useState<TagPick>(emptyTagPick);
  const [activityOpen, setActivityOpen] = useState(false);
  const [creation, setCreation] = useState<Creation | null>(null);
  const [creationDirty, setCreationDirty] = useState(false);
  const creationManifestHash = useRef<string | null>(null);
  const [{ id: openedCardId, fallback, familyStep }, setReaderTarget] = useState<{ id: string; fallback?: CatalogCard; familyStep?: boolean }>(() => ({ id: initialQuery.get('card') ?? '' }));
  const readerFit = useRef('');
  const beforeReaderSwitch = useRef<(() => void) | null>(null);
  const summaryHeight = useRef<number | undefined>(undefined);
  const [reviewRequest, setReviewRequest] = useState<(CardReviewRequest & { cardId: string }) | null>(null);
  const reviewSequence = useRef(0);
  const [heroReturn, setHeroReturn] = useState<HeroReturn | null>(null);
  const restoreHeroView = useRef<HeroReturn | null>(null);
  const [membershipDirty, setMembershipDirty] = useState(false);
  const [familyDirty, setFamilyDirty] = useState(false);
  const [familyDraftParentId, setFamilyDraftParentId] = useState<string | null>(null);
  const familyCreationSequence = useRef(0);
  const [familyCreationRequest, setFamilyCreationRequest] = useState<{ parentId: string; sequence: number } | null>(null);
  const [composer, setComposer] = useState<{ deckId: string; parentId: string | null; priority?: CardPriority | null; zoneId?: string } | null>(null);
  const [familyVisible, setFamilyVisible] = useState(false);
  const [parentPicker, setParentPicker] = useState<{ card: CatalogCard; manifestHash: string } | null>(null);
  const [mineOnly, setMineOnly] = useState(() => initialQuery.get('mine') === '1');
  // A tag link on an open card shows every card with that tag.
  const [tagFilter, setTagFilter] = useState(initialQuery.get('tag') ?? '');
  const [attachmentHeroId, setAttachmentHeroId] = useState<string | null>(null);
  const [cardView, setCardView] = useState(() => locationCardView(initialQuery));
  const [bulkFocusPending, setBulkFocusPending] = useState(false);
  const [cardTransfer, setCardTransfer] = useState<CardTransferBaseline | null>(null);
  const [cardDragPreview, setCardDragPreview] = useState<CardDragPreview | null>(null);
  const [dropDeckPicker, setDropDeckPicker] = useState<CardTransferBaseline | null>(null);
  const [dropHeroPromotion, setDropHeroPromotion] = useState<{ baseline: CardTransferBaseline; deck: CatalogDeck } | null>(null);
  const dragText = useCardDragText(cardDragText);
  const [draggedCardId, setDraggedCardId] = useState<string | null>(null);
  // Track the dragged zone heading and the browser's saved "Hide empty zones" preference.
  const [zoneDrag, setZoneDrag] = useState<string | null>(null);
  // The zone whose delete button turned into its confirmation strip (2026-11-05).
  const [zoneDeletion, setZoneDeletion] = useState<string | null>(null);
  const [hideEmptyZones, setHideEmptyZones] = useState(() => {
    try { return readStoredValue(localStorage, 'deckmate-hide-empty-zones') === 'true'; } catch { return false; }
  });
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [deckActionsAnchor, setDeckActionsAnchor] = useState<HTMLElement | null>(null);
  const [deckToolsOpen, setDeckToolsOpen] = useState(false);
  const [deckLinkResult, setDeckLinkResult] = useState<'deckLinkCopied' | 'deckLinkFailed' | null>(null);
  const [deletingDeck, setDeletingDeck] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const closeDelete = useRef<HTMLButtonElement>(null);
  useEffect(() => { if (deleteError) moveFocus(closeDelete.current, { preventScroll: true }); }, [deleteError]);
  const transferBaseline = useRef<CardTransferBaseline | null>(null);
  const transferClickGuard = useTransferClickGuard();
  const cardKeyboardOptions = useMemo(() => ({ coordinateGetter: coverKeyboardCoordinates }), []);
  const transferSensors = useSensors(useSensor(PointerSensor, cardPointerOptions), useSensor(KeyboardSensor, cardKeyboardOptions));
  const [journeyDeckId, setJourneyDeckId] = useState<string | null>(null);
  const [requestedJourneyId, setRequestedJourneyId] = useState(initialQuery.get('journey'));
  const [navigation] = useState(preparedNavigation);
  const waitingForSurface = useRef<((current: CatalogView) => boolean) | null>(null);
  const cancelSurface = useCallback(() => {
    waitingForSurface.current = null; navigation.cancel();
  }, [navigation]);
  function prepareSurface(resource: PreparedResource<unknown>, available: (current: CatalogView) => boolean, commit: () => void) {
    waitingForSurface.current = resource.ready() ? null : available;
    navigation.run(resource, () => { waitingForSurface.current = null; commit(); });
  }
  const panels = useCatalogPanels();
  const lastOpenedButton = useRef<HTMLButtonElement | null>(null);
  const lockedOpener = useRef<HTMLButtonElement | null>(null);
  const creationOpener = useRef<HTMLElement | null>(null);
  const createSpaceButton = useRef<HTMLButtonElement>(null);
  const [deletedSpace, setDeletedSpace] = useState<{ id: string; index: number } | null>(null);
  /** Focus that waits for a commit able to give it: to `opener` while that stays on the page, otherwise to the card's own tile or row. */
  const [requestedCardFocus, setRequestedCardFocus] = useState<{ id: string; opener?: HTMLButtonElement; preventScroll?: boolean; rememberOpener: boolean } | null>(null);
  const searchField = useRef<HTMLInputElement>(null);
  const searchFocusPending = useRef(false);
  const pulseReturnFocus = useRef<string | null>(null);
  const scopeFocusPending = useRef(false);
  const journeyReturnFocus = useRef<HTMLElement | null>(null);
  const writable = snapshot.writable && snapshot.source === 'sandbox';
  const selectedDeck = scope.kind === 'deck' ? catalog?.decks.find(deck => deck.id === scope.id) : null;
  useEffect(() => { setDeckActionsAnchor(null); setDeckLinkResult(null); setDeckToolsOpen(false); }, [selectedDeck?.id, snapshot.source, catalog?.rootIdentity]);
  useLayoutEffect(() => {
    if (!deckToolsOpen || !searchFocusPending.current) return;
    searchFocusPending.current = false;
    moveFocus(searchField.current, { preventScroll: true });
  }, [deckToolsOpen]);
  useEffect(() => {
    if (!catalog) return;
    setCollapsedSpaces(previous => {
      const remaining = new Set([...previous].filter(id => catalog.spaces.some(space => space.id === id)));
      return remaining.size === previous.size ? previous : remaining;
    });
  }, [catalog?.spaces]);
  const selectedTrack = catalog?.tracks.find(track => track.id === trackId);
  const resolvedView = cardView ?? 'cards';
  const cards = catalog?.cards ?? emptyCards;
  const lookups = useMemo(() => buildCatalogLookups(cards, catalog?.subCardOrder), [cards, catalog?.subCardOrder]);
  const handPositions = useMemo(() => catalog && showCards ? catalogHandPositions(catalog) : new Map<string, Record<string, number>>(), [cards, catalog?.members, showCards]);
  const [tileCache] = useState(() => new WeakMap<CatalogCard, TileProjection>());
  const tileData = useMemo(() => catalog && showCards ? tileProjector(tileCache, lookups, catalog, handPositions) : null,
    [tileCache, lookups, catalog, handPositions, showCards]);
  const activeLookups = useMemo(() => buildCatalogLookups(cards.filter(card => !card.archived && !card.deleted), catalog?.subCardOrder), [cards, catalog?.subCardOrder]);
  const deckCounts = useMemo(() => new Map([...activeLookups.cardsByDeck].map(([deckId, deckCards]) => [deckId, countDeckCards(deckCards)])), [activeLookups]);
  // 2026-12-07: a card opened by a link, a reload or Back/Forward has no fallback; keep its last indexed version so an
  // open editor survives its file disappearing, and a card opened by a click shows its latest text, not the clicked one.
  const lastIndexedCard = useRef<CatalogCard | null>(null);
  const indexedCard = lookups.cardById.get(openedCardId);
  if (indexedCard || !openedCardId) lastIndexedCard.current = indexedCard ?? null;
  const keptCard = lastIndexedCard.current?.id === openedCardId ? lastIndexedCard.current : fallback;
  const selectedCard = indexedCard ?? keptCard ?? null;
  const heroReturnContext = JSON.stringify([snapshot.source, scope, trackId, search, tagFilter, mineOnly, laneSearch]);
  const returnHero = heroReturn?.context === heroReturnContext && heroReturn.subCardId === selectedCard?.id
    && selectedCard.parentId === heroReturn.heroId ? activeLookups.cardById.get(heroReturn.heroId) : undefined;
  useEffect(() => { if (heroReturn && !returnHero) setHeroReturn(null); }, [heroReturn, returnHero]);
  // 2026-11-05: empty inline forms and parent pickers allow navigation; drafts and pending writes guard it.
  // Journey and Attach Sub Cards use modal dialogs, which provide their own navigation barrier.
  const draftLocked = creationDirty || Boolean(journeyDeckId) || Boolean(attachmentHeroId) || membershipDirty || familyDirty || Boolean(dropDeckPicker) || Boolean(dropHeroPromotion);
  const navigationLocked = draftLocked || pending;
  useLayoutEffect(() => cancelSurface, [cancelSurface, snapshot.source, catalog?.rootIdentity, scope, openedCardId, writable]);
  useLayoutEffect(() => {
    const available = waitingForSurface.current;
    if (available && (navigationLocked || !catalog || !available(catalog))) { cancelSurface(); setRequestedJourneyId(null); }
  }, [cancelSurface, catalog, navigationLocked]);
  useLayoutEffect(() => {
    const interrupt = (event: Event) => {
      if (!waitingForSurface.current) return;
      if (event instanceof KeyboardEvent && event.key === 'Escape') { event.preventDefault(); event.stopImmediatePropagation(); }
      cancelSurface(); setRequestedJourneyId(null);
    };
    // 2026-11-26: the previous surface still owns input during a cold import. In particular Escape
    // dismisses the request, and typing in an editor must never be interrupted by its late completion.
    for (const type of ['keydown', 'pointerdown', 'input']) window.addEventListener(type, interrupt, true);
    return () => { for (const type of ['keydown', 'pointerdown', 'input']) window.removeEventListener(type, interrupt, true); };
  }, [cancelSurface]);
  useLayoutEffect(() => {
    // 2026-11-13: the last deletion replaces CatalogSpaces with the empty scene; its focus handoff must survive that unmount.
    if (!deletedSpace || navigationLocked || !catalog || catalog.spaces.some(space => space.id === deletedSpace.id)) return;
    const nextSpace = catalog.spaces[deletedSpace.index] ?? catalog.spaces.at(-1);
    moveFocus(nextSpace ? document.getElementById(`space-heading-${nextSpace.id}`) : createSpaceButton.current);
    setDeletedSpace(null);
  }, [deletedSpace, navigationLocked, catalog?.spaces]);
  const familyId = composer?.parentId ?? (selectedCard?.parentId ?? (selectedCard?.kind === 'hero' ? selectedCard.id : null));
  const familyHero = lookups.cardById.get(familyId ?? '');
  // 2026-11-04: pin the draft family identity while catalog updates refresh its data and source hash.
  const familyDraftParent = lookups.cardById.get(familyDraftParentId ?? '');
  const familyRoot = familyDraftParent ?? familyHero ?? selectedCard;
  const familyCards = familyRoot ? familyChildren(lookups, familyRoot.id) : emptyCards;
  const showFamily = Boolean((selectedCard || familyHero) && (familyVisible || composer?.parentId));
  const hasPreview = Boolean(selectedCard || composer);
  // The panel in the left column while no card or composer holds it.
  let deckPanel: 'info' | 'ordering' | 'tags' | 'activity' | null = null;
  if (selectedDeck && !panels.summaryCollapsed) {
    deckPanel = 'info';
    if (orderingOpen) deckPanel = 'ordering';
    else if (tagsOpen) deckPanel = 'tags';
    else if (activityOpen) deckPanel = 'activity';
  } else if (!selectedDeck && scope.kind !== 'catalog') {
    // 2026-11-10: a card scope has the open deck's rail and left column, without the deck's own Info and Activity.
    if (orderingOpen) deckPanel = 'ordering';
    else if (tagsOpen) deckPanel = 'tags';
  }
  const activeDeckPanel = hasPreview ? null : deckPanel;
  // My Cards uses the member selected in Your Hand via ?handMember= (Hand.tsx).
  // Without a selection, use the first human in the registry, falling back to its first member.
  const currentMember = useMemo(() => {
    const members = catalog?.members ?? [];
    if (!members.length) return null;
    const requested = new URLSearchParams(location.search).get('handMember');
    const chosen = requested ? members.find(member => member.id === requested) : undefined;
    return chosen ?? members.find(member => member.kind === 'human') ?? members[0];
  }, [catalog?.members]);
  const visibleDecks = useMemo(() => (catalog?.decks ?? []).filter(deck => !deckSearchText || [deck.title, deck.description, deckKinds[deck.kind], catalog?.spaces.find(space => space.id === deck.spaceId)?.title].join(' ').toLocaleLowerCase('ru').includes(deckSearchText)), [catalog, deckSearchText, deckKinds]);
  // 2026-11-05: Archive/Trash is a view preference; the source cards and cover counts stay intact.
  const scopedCards = useMemo(() => !showCards ? emptyCards : cards.filter(card => {
    if (!includeShelved && (card.archived || card.deleted)) return false;
    if (scope.kind === 'deck' && card.deckId !== scope.id) return false;
    if (scope.kind === 'unassigned' && card.deckId !== null) return false;
    if (trackId && !card.trackIds.includes(trackId)) return false;
    return true;
  }), [cards, scope, trackId, includeShelved, showCards]);
  const searchedCards = useMemo(() => scopedCards.filter(card => {
    if (mineOnly && (!currentMember || memberForOwner(card.owner, catalog?.members ?? [])?.id !== currentMember.id)) return false;
    if (tagFilter && !card.tags?.includes(tagFilter)) return false;
    return !searchText || lookups.normalizedSearch.get(card.id)!.includes(searchText);
  }), [scopedCards, mineOnly, currentMember, catalog?.members, tagFilter, searchText, lookups]);
  // Ordering uses the viewer's choice, then the deck's Default Order, then Priority. Manual exists only inside a deck.
  const deckDefaultOrdering = useMemo(() => selectedDeck?.defaultOrder ? readOrdering(new URLSearchParams(selectedDeck.defaultOrder)) : defaultCardOrdering,
    [selectedDeck?.defaultOrder]);
  const ordering = orderingChoice && (orderingChoice.order !== 'manual' || scope.kind === 'deck') ? orderingChoice : deckDefaultOrdering;
  const orderDiffersFromDefault = !sameOrdering(ordering, deckDefaultOrdering);
  // Ordering lookups for the Tags/Deck/Run/Milestone/Manual orders (2026-11-04): names, the deck's zones, the deck scope itself.
  const deckById = useMemo(() => new Map((catalog?.decks ?? []).map(deck => [deck.id, deck])), [catalog?.decks]);
  const projectTagNames = useMemo(() => new Set((catalog?.projectTags ?? []).map(tag => tag.name)), [catalog?.projectTags]);
  const orderingContext = useMemo<OrderingContext>(() => ({ deckById, deckOrder: catalog?.deckOrder, deckId: scope.kind === 'deck' ? scope.id : null,
    runs: catalog?.runs, milestones: catalog?.milestones, projectTagNames }), [deckById, catalog?.deckOrder, catalog?.runs, catalog?.milestones, projectTagNames, scope]);
  const tagPickCards = useMemo(() => {
    // 2026-11-05: reuse the grouping rules for search entries, including None and names with spaces.
    const memberships = laneSearch.map(entry => {
      if (entry.ordering.order === 'tags') {
        // 2026-11-05: a tag filter matches every tag, even if grouping displays only the first one.
        return new Set(scopedCards.filter(card => {
          const tags = (card.tags ?? []).filter(tag => entry.ordering.tagScope === 'both'
            || projectTagNames.has(tag) === (entry.ordering.tagScope === 'project'));
          return entry.key === 'tags:none' ? tags.length === 0 : tags.includes(entry.key.slice('tags:'.length));
        }).map(card => card.id));
      }
      return new Set(groupAndSortCards(scopedCards, lookups.cardById, entry.ordering, orderingContext)
        .find(group => group.key === entry.key)?.cards.map(card => card.id) ?? []);
    });
    return searchedCards.filter(card => memberships.every(ids => ids.has(card.id)));
  }, [searchedCards, scopedCards, lookups.cardById, orderingContext, laneSearch, projectTagNames]);
  const showingTagPick = tagPick.purpose !== 'select' && tagPickSize(tagPick) > 0;
  const visibleCards = useMemo(() => {
    if (!showingTagPick) return tagPickCards;
    const ids = new Set(cardsMatchingTagPick(tagPickCards, tagPick));
    return tagPickCards.filter(card => ids.has(card.id));
  }, [tagPickCards, tagPick, showingTagPick]);
  const tableGroups = useMemo(() => groupAndSortCards(visibleCards, lookups.cardById, ordering, orderingContext), [visibleCards, lookups.cardById, ordering, orderingContext, lang]);
  const labeledLaneSearch = useMemo(() => laneSearch.map(entry => {
    let title = groupAndSortCards(scopedCards, lookups.cardById, entry.ordering, orderingContext)
      .find(group => group.key === entry.key)?.title ?? entry.title;
    // 2026-11-10: a pulse with zero matches still names the state in the current interface language.
    if (entry.key.startsWith('state:') && entry.key !== 'state:none') title = stateLabel(entry.key.slice('state:'.length), lang);
    return { ...entry, title };
  }), [laneSearch, scopedCards, lookups.cardById, orderingContext, lang]);
  // Empty zones stay in storage; "Hide empty" only filters the view.
  const shownGroups = useMemo(() => hideEmptyZones && ordering.order === 'manual' ? tableGroups.filter(group => group.key === 'all' || group.cards.length > 0) : tableGroups,
    [tableGroups, hideEmptyZones, ordering.order]);
  // 2026-11-05: the side rail also offers empty priorities; creating a target must not reflow the source grid.
  const dragGroups = useMemo(() => {
    if (laneOrderOf(ordering) !== 'priority') return tableGroups;
    const priorities = [{ key: 'priority:high', title: priorityLabel('high', lang) }, { key: 'priority:medium', title: priorityLabel('medium', lang) },
      { key: 'priority:low', title: priorityLabel('low', lang) }, { key: 'priority:none', title: dragText.noPriority }];
    return priorities.map(group => ({ ...group, state: null, cards: tableGroups.find(current => current.key === group.key)?.cards ?? [] }));
  }, [ordering, tableGroups, dragText, lang]);
  // Selection and bulk actions include each card once, even if groups repeat its presentation (2026-11-04).
  const orderedCards = useMemo(() => [...new Map(tableGroups.flatMap(group => group.cards).map(card => [card.id, card])).values()], [tableGroups]);
  // Manual Order is scoped to one deck: its zones and only its cards can be reordered.
  const deckScopeId = scope.kind === 'deck' ? scope.id : null;
  const manualOrdering = ordering.order === 'manual' && deckScopeId !== null;
  const manualOrder = manualOrdering ? catalog?.deckOrder?.[deckScopeId] : undefined;
  const emptyZoneIds = useMemo(() => {
    if (!manualOrder?.zones?.length) return new Set<string>();
    // 2026-11-18: deletion concerns the shared deck, including shelved cards and the implicit tail of its first zone.
    const { zoneOrder } = completeDeckManualOrder(lookups.cardsByDeck.get(deckScopeId) ?? emptyCards, manualOrder);
    return new Set(manualOrder.zones.filter(zone => zoneOrder?.[zone.id]?.length === 0).map(zone => zone.id));
  }, [manualOrder, lookups.cardsByDeck, deckScopeId]);
  useEffect(() => {
    if (zoneDeletion && !emptyZoneIds.has(zoneDeletion)) setZoneDeletion(null);
  }, [zoneDeletion, emptyZoneIds]);
  const manualDrop = manualOrdering && Boolean(cardTransfer);
  const coverCollisions = useCoverCollisions(Boolean(cardTransfer || zoneDrag));
  const transferAutoScroll = useMemo(() => transferAutoScrollOptions(manualOrdering), [manualOrdering]);
  const entrance = useDeckEntrance(selectedDeck?.id);
  const reserveTiles = entrance.reserveTiles;
  // 2026-12-07: a card that opens while the left column is empty lands over the cards, in the place its column will
  // take, and the cards make room for it on the next frame. Mounting the sheet and sending every card to a new place in
  // one frame held that frame for 80-100 ms at a quarter of the CPU speed; apart, each takes about as long as a card
  // that opens in the summary's place.
  const [sheetLanding, setSheetLanding] = useState(false);
  const landing = sheetLanding && hasPreview;
  useEffect(() => {
    if (!sheetLanding) return;
    const frame = requestAnimationFrame(() => startTransition(() => setSheetLanding(false)));
    return () => cancelAnimationFrame(frame);
  }, [sheetLanding]);
  const columnOf = (panel: typeof deckPanel) => {
    if (panel === 'info' || panel === 'activity') return 'wide';
    return panel ? 'narrow' : 'none';
  };
  const leftColumn = hasPreview && !landing ? 'wide' : columnOf(activeDeckPanel);
  const remeasureCardGrids = useCallback(() => { if (resultsRoot.current) measureCardGrids(resultsRoot.current); }, []);
  const cardMotion = useCardLayoutMotion<HTMLDivElement>({
    layoutKey: JSON.stringify(tableGroups.map(group => [group.key, group.cards.map(card => card.id)])),
    // 2026-12-24: Sub Cards lies over the cards beside the deck and leaves their places alone; only on a phone does it
    // take their place (card-preview.css). A reset for it cut the travel of a card closed from Sub Cards.
    resetKey: JSON.stringify([snapshot.source, scope, resolvedView, showFamily && matchMedia('(max-width: 760px)').matches]),
    // 2026-12-07: how much of the workbench the left column takes from the cards. A card that opens while the column
    // is empty, or closes back to an empty one, gives the cards another width; they travel to their new places instead
    // of jumping there. A card that takes the summary's place leaves the cards as they are.
    reflowKey: leftColumn,
    prepareReflow: remeasureCardGrids,
    settleReflow: settleCardGridRow,
    dragging: Boolean(cardTransfer),
  });
  const attachResults = useCallback((element: HTMLDivElement | null) => {
    resultsRoot.current = element;
    // 2026-11-26: the reserved grid has no tiles to measure. Take the first baseline on the actual grid.
    return cardMotion(reserveTiles ? null : element);
  }, [cardMotion, reserveTiles]);
  const selectionKey = JSON.stringify([snapshot.source, scope, trackId, showFamily ? familyHero?.id : null]);
  // Family replaces the selectable deck results; hidden deck cards must never remain bulk targets.
  const selection = useCardSelection(showFamily ? [] : orderedCards.map(card => card.id), selectionKey, navigationLocked || Boolean(cardTransfer));
  const selectedCards = orderedCards.filter(card => selection.selectedIds.has(card.id));
  // A tag pick stays active only while the selection is exactly its cards; any other selection change ends it.
  const tagPickIds = useMemo(() => cardsMatchingTagPick(orderedCards, tagPick), [orderedCards, tagPick]);
  const tagPickActive = tagPick.purpose !== 'select' || (tagPickSize(tagPick) > 0
    && tagPickIds.length === selection.selectedIds.size && tagPickIds.every(id => selection.selectedIds.has(id)));
  const sticky = useCatalogStickyLayout(Boolean(selectedDeck), showCards && selectedCards.length > 0);
  useScrollQuiet(sticky.root, Boolean(selectedDeck) && !cardTransfer);
  useLayoutEffect(() => {
    if (!activeDeckPanel || activeDeckPanel !== focusPanelOnOpen.current) return;
    focusPanelOnOpen.current = null;
    const firstControl = activeDeckPanel === 'tags' ? '.deck-tags-panel button:not(:disabled)' : '.card-ordering-body button:not(:disabled)';
    moveFocus(sticky.root.current?.querySelector<HTMLButtonElement>(firstControl));
  }, [activeDeckPanel, sticky.root]);
  const { capture: captureDeck, tilesFilled } = useDeckTransition(sticky.root, scope, reserveTiles, id => {
    if (selectedDeck) returnToCatalog();
    else { const deck = deckById.get(id); if (deck) openDeck(deck); }
  });
  function deckTransition(direction: 'open' | 'close', id: string) {
    summaryHeight.current = undefined;
    readerFit.current = '';
    const animated = captureDeck(direction, id);
    entrance.begin(Boolean(animated) && direction === 'open');
  }
  // The grid is whole in the commit of its last step: the stage may hand off in that very frame.
  const { tilesWhole } = entrance;
  useLayoutEffect(() => { if (tilesWhole()) tilesFilled(); }, [tilesWhole, tilesFilled]);
  const members = useMemo(() => catalog?.members ?? [], [catalog?.members]);
  const unassignedCount = activeLookups.deckCounts.get(null) ?? 0;
  // 2026-11-29: All cards counts what its list shows; with archived and deleted cards it read 491 over a list of 489.
  const activeCardCount = useMemo(() => cards.reduce((count, card) => card.archived || card.deleted ? count : count + 1, 0), [cards]);
  const trackProgress = activeLookups.trackProgress.get(trackId);
  const calendarDay = new Date().toDateString();
  const pinnedTileIds = useMemo(() => [openedCardId, requestedCardFocus?.id, draggedCardId]
    .filter((id): id is string => Boolean(id)), [openedCardId, requestedCardFocus, draggedCardId]);
  useLayoutEffect(() => {
    if (!requestedCardFocus || reserveTiles) return;
    const { id, opener, preventScroll, rememberOpener } = requestedCardFocus;
    const button = opener?.isConnected ? opener : cardOpenButton(id);
    if (button) {
      if (!document.activeElement?.closest('.catalog-preview-slot')) moveFocus(button, { preventScroll });
      if (rememberOpener) lastOpenedButton.current = button;
      // 2026-11-18: keep a previously unmounted destination pinned until the grid has measured the focus and scroll.
      const frame = requestAnimationFrame(() => setRequestedCardFocus(null));
      return () => cancelAnimationFrame(frame);
    }
    setRequestedCardFocus(null);
  }, [requestedCardFocus, reserveTiles, selectedCard?.id, shownGroups]);
  useEffect(() => {
    const saved = restoreHeroView.current;
    if (!saved || selectedCard?.id !== saved.heroId) return;
    // 2026-11-08: run after the preview's heading focus and its scrollport measurement, without scrolling the opener into view.
    let frame = requestAnimationFrame(() => {
      if (restoreHeroView.current !== saved) return;
      restoreHeroView.current = null;
      const root = sticky.root.current;
      // 2026-11-09: the returning Hero can still be growing (file text, Journey section) on a slow machine; re-apply the
      // saved scroll for up to 30 frames until the panel can reach it, instead of landing higher than the user left.
      let attempts = 0;
      const applyScroll = () => {
        const panels = root?.querySelector<HTMLElement>('.card-preview-panels');
        if (!panels) return;
        const reader = cardReadingScroller(panels);
        reader.scrollTop = saved.scrollTop;
        if (Math.abs(reader.scrollTop - saved.scrollTop) > 1 && ++attempts < 30) frame = requestAnimationFrame(applyScroll);
      };
      applyScroll();
      const id = CSS.escape(saved.subCardId);
      const selector = saved.origin === 'journey' ? `[data-journey-card-id="${id}"]` : `.card-family-list [data-card-id="${id}"] .card-family-row-open`;
      moveFocus(root?.querySelector<HTMLElement>(selector), { preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
  }, [selectedCard?.id, sticky.root]);
  // 2026-11-05: event identities stay stable; actions still read the latest locks, selection and hashes.
  const tileActions = useRef({ activateCard, openCard, toggle: selection.toggle, lookups });
  useLayoutEffect(() => { tileActions.current = { activateCard, openCard, toggle: selection.toggle, lookups }; });
  const activateTile = useCallback((card: CatalogCard, button: HTMLButtonElement, shift: boolean) => {
    const actions = tileActions.current;
    const current = actions.lookups.cardById.get(card.id);
    if (current) actions.activateCard(current, button, shift);
  }, []);
  const openTileFamily = useCallback((card: CatalogCard, button?: HTMLButtonElement) => {
    const actions = tileActions.current;
    const current = actions.lookups.cardById.get(card.id);
    if (current) actions.openCard(current, button);
  }, []);
  const toggleTile = useCallback((id: string, shift: boolean) => tileActions.current.toggle(id, shift), []);
  const blockedDragIds = selectedCards.length > 1000 ? selection.selectedIds : null;
  const canDragTile = useCallback((id: string) => !blockedDragIds?.has(id), [blockedDragIds]);
  const transferContext = useMemo(() => ({ available: writable, enabled: writable && !navigationLocked && !showFamily,
    active: Boolean(cardTransfer), canDrag: canDragTile,
    sourceIds: cardDragPreview ? new Set(cardTransfer?.cards.map(card => card.cardId)) : undefined,
  }), [writable, navigationLocked, showFamily, cardTransfer, canDragTile, cardDragPreview]);

  useLayoutEffect(() => {
    const opener = lockedOpener.current;
    if (navigationLocked || !opener) return;
    lockedOpener.current = null;
    const active = document.activeElement;
    if (opener.isConnected && !opener.disabled && (!active || active === document.body)) moveFocus(opener);
  }, [navigationLocked]);
  // 2026-12-07: a bulk action opened from a tile returns there after saving, not to the first tile off screen.
  const lastFocusedTileId = useRef<string | null>(null);
  useEffect(() => {
    const remember = (event: FocusEvent) => {
      const target = event.target instanceof Element ? event.target : null;
      if (!target?.matches('.deck-card-open, .catalog-table-title') || !sticky.root.current?.contains(target)) return;
      const cardId = target.closest<HTMLElement>('[data-card-id]')?.dataset.cardId;
      if (cardId) lastFocusedTileId.current = cardId;
    };
    document.addEventListener('focusin', remember);
    return () => document.removeEventListener('focusin', remember);
  }, [sticky.root]);
  useEffect(() => {
    if (!bulkFocusPending || navigationLocked || selectedCards.length > 0) return;
    // Wait for the selection toolbar and its popup to unmount before returning focus (2026-11-03).
    const frame = requestAnimationFrame(() => {
      const results = sticky.root.current?.querySelector<HTMLElement>('.catalog-results');
      // A tile focused long ago can be far off screen by now; focus then goes to the first tile in view.
      const inView = (button: HTMLElement) => { const box = button.getBoundingClientRect(); return box.height > 0 && box.bottom > 0 && box.top < window.innerHeight; };
      const returnTile = lastFocusedTileId.current ? cardOpenButton(lastFocusedTileId.current) : null;
      const firstCard = returnTile && !returnTile.disabled && inView(returnTile) ? returnTile : results && [...results.querySelectorAll<HTMLButtonElement>('.deck-card-open:not(:disabled), .catalog-table-title:not(:disabled)')]
        .find(inView);
      if (firstCard) moveFocus(firstCard, { preventScroll: true });
      else if (results?.getClientRects().length) moveFocus(results, { preventScroll: true });
      else moveFocus(searchField.current, { preventScroll: true });
      setBulkFocusPending(false);
    });
    return () => cancelAnimationFrame(frame);
  }, [bulkFocusPending, navigationLocked, selectedCards.length, sticky.root]);

  useEffect(() => {
    try { localStorage.setItem('deckmate-hide-empty-zones', String(hideEmptyZones)); } catch { /* View preference only; hiding still works (2026-11-04). */ }
  }, [hideEmptyZones]);

  const linkedJourneyDeck = requestedJourneyId && catalog?.journeys?.find(candidate => candidate.id === requestedJourneyId)?.deckId;
  const catalogAvailable = Boolean(catalog);
  const showLinkedJourney = useEffectEvent((id: string) => openJourney(id));
  useEffect(() => {
    if (!catalogAvailable || !requestedJourneyId || journeyDeckId) return;
    if (linkedJourneyDeck && linkedJourneyDeck === deckScopeId && !navigationLocked) showLinkedJourney(linkedJourneyDeck);
    else setRequestedJourneyId(null);
  }, [catalogAvailable, linkedJourneyDeck, deckScopeId, requestedJourneyId, journeyDeckId, navigationLocked]);

  useEffect(() => {
    onEditing?.(navigationLocked || Boolean(cardTransfer));
  }, [navigationLocked, cardTransfer, onEditing]);
  function focusedCardId(): string | null {
    const active = document.activeElement instanceof Element ? document.activeElement : null;
    const id = active?.closest('[data-card-id]')?.getAttribute('data-card-id') ?? null;
    return id && lookups.cardById.has(id) ? id : null;
  }
  function cardOpenButton(cardId: string): HTMLButtonElement | null {
    const scope = sticky.root.current ?? document;
    const wrapper = scope.querySelector<HTMLElement>(`[data-card-id="${CSS.escape(cardId)}"]`);
    const button = wrapper?.querySelector<HTMLButtonElement>('.deck-card-open, .catalog-table-title');
    return button && button.getClientRects().length > 0 ? button : null;
  }
  // j/k move through visible cards and immediately open the card in the left panel.
  function navigateCards(step: 1 | -1) {
    if (!showCards || navigationLocked || showFamily || cardTransfer || transferBaseline.current || orderedCards.length === 0) return;
    const focused = focusedCardId();
    const currentId = focused ?? (lookups.cardById.has(openedCardId) ? openedCardId : null);
    const currentIndex = currentId ? orderedCards.findIndex(card => card.id === currentId) : -1;
    const nextIndex = currentIndex < 0 ? (step === 1 ? 0 : orderedCards.length - 1)
      : Math.max(0, Math.min(orderedCards.length - 1, currentIndex + step));
    const target = orderedCards[nextIndex];
    if (!target || target.id === currentId) return;
    const button = cardOpenButton(target.id);
    moveFocus(button);
    openCard(target, button ?? undefined, false, () => {
      if (!button) setRequestedCardFocus({ id: target.id, rememberOpener: true });
    });
  }
  function openFocusedCard() {
    if (!showCards || navigationLocked || showFamily || cardTransfer || transferBaseline.current) return;
    const cardId = focusedCardId();
    if (!cardId || cardId === openedCardId) return;
    const card = lookups.cardById.get(cardId);
    if (!card) return;
    const button = cardOpenButton(cardId);
    moveFocus(button);
    openCard(card, button ?? undefined);
  }
  // Arrow keys work only when the grid has focus, choosing cards by tile geometry.
  function moveGridFocus(event: KeyboardEvent, code: string) {
    if (!showCards || navigationLocked || showFamily || cardTransfer || transferBaseline.current) return;
    const results = resultsRoot.current;
    const active = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    if (!results || !active || !results.contains(active)) return;
    const currentId = focusedCardId();
    if (!currentId) return;
    const mountedEntries = [...results.querySelectorAll<HTMLButtonElement>('.deck-card-open, .catalog-table-title')].flatMap(button => {
      // 2026-11-18: live slots match virtual tile geometry; fading copies lack a card ID and cannot receive focus.
      const slot = button.closest<HTMLElement>('[data-card-id]');
      if (!slot?.dataset.cardId) return [];
      const rectangle = slot.getBoundingClientRect();
      return rectangle.width && rectangle.height ? [{ button, cardId: slot.dataset.cardId, rectangle }] : [];
    });
    const mountedIds = new Set(mountedEntries.map(entry => entry.cardId));
    const entries = [...mountedEntries, ...virtualCardNavigationEntries(results)
      .filter(entry => !mountedIds.has(entry.cardId)).map(entry => ({ ...entry, button: null }))];
    const current = entries.find(entry => entry.cardId === currentId);
    if (!current) return;
    const horizontal = code === 'ArrowLeft' || code === 'ArrowRight';
    const forward = code === 'ArrowRight' || code === 'ArrowDown';
    const centerX = current.rectangle.left + current.rectangle.width / 2;
    const centerY = current.rectangle.top + current.rectangle.height / 2;
    const weight = (entry: (typeof entries)[number]) => {
      const targetX = entry.rectangle.left + entry.rectangle.width / 2;
      const targetY = entry.rectangle.top + entry.rectangle.height / 2;
      const towards = (horizontal ? targetX - centerX : targetY - centerY) * (forward ? 1 : -1);
      if (towards <= 1) return Number.POSITIVE_INFINITY;
      return towards + (horizontal ? Math.abs(targetY - centerY) * 3 : Math.abs(targetX - centerX) * 3);
    };
    const next = entries.map(entry => ({ entry, weight: weight(entry) }))
      .filter(candidate => Number.isFinite(candidate.weight))
      .sort((first, second) => first.weight - second.weight)[0]?.entry;
    event.preventDefault();
    if (!next) return;
    // 2026-12-07: arrows are navigation; after Escape quietly restored the opener, the moved focus must show its ring.
    showKeyboardFocus();
    if (next.button) moveFocus(next.button);
    else setRequestedCardFocus({ id: next.cardId, rememberOpener: false });
  }
  // Escape clears selection, returns to Hero when remembered, then closes the card and the deck.
  function closeStepwise(event: KeyboardEvent) {
    if (creation || navigationLocked || cardTransfer) return;
    // 2026-11-18: let the local strip take the safe route that restores its own opener.
    if (event.target instanceof Element && event.target.closest('.catalog-add-zone-form, .catalog-zone-tools [data-local-escape]')) return;
    event.preventDefault();
    // A zone delete strip owns Escape first: it is the safe answer, not a step towards leaving the deck (2026-11-05).
    if (zoneDeletion) { setZoneDeletion(null); return; }
    if (selection.selectedIds.size > 0) { selection.clear(); return; }
    if (activeDeckPanel === 'tags' || activeDeckPanel === 'ordering') { toggleDeckPanelFromKeyboard(activeDeckPanel); return; }
    if (returnToHero()) return;
    if (selectedCard) { closeCard(); return; }
    if (scope.kind !== 'catalog') returnToCatalog();
  }
  function toggleFocusedSelection(event: KeyboardEvent) {
    // CardSelection handles x for the hovered card; this handles the focused card.
    if (!showCards || navigationLocked || showFamily || cardTransfer || transferBaseline.current) return;
    if (document.querySelector('[data-card-id]:hover')) return;
    const cardId = focusedCardId() ?? (lookups.cardById.has(openedCardId) ? openedCardId : null);
    if (!cardId) return;
    event.preventDefault();
    selection.toggle(cardId);
  }
  // One handler dispatches shortcuts from keyboard-shortcuts.ts.
  // Use capture because card selection also listens for keydown and consumes Escape with preventDefault.
  // useEffectEvent: the listener always sees the current render without re-subscribing on every render.
  const handleShortcut = useEffectEvent((event: KeyboardEvent) => {
      const shortcut = matchDeckShortcut(event);
      if (!shortcut) return;
      switch (shortcut.id) {
        case 'close-stepwise': closeStepwise(event); return;
        case 'toggle-card-view': {
          if (!catalog || !showCards || showFamily || navigationLocked || cardTransfer || transferBaseline.current) return;
          // The left-panel guard preserves Shift+V behavior when the panel contains an editor; it is not another input check.
          if (event.target instanceof Element && event.target.closest('.catalog-preview-slot')) return;
          event.preventDefault();
          setCardView(current => current === 'table' ? 'cards' : 'table');
          return;
        }
        case 'next-card': navigateCards(1); return;
        case 'previous-card': navigateCards(-1); return;
        case 'move-grid-focus': moveGridFocus(event, event.code); return;
        case 'open-focused-card-enter': {
          const active = document.activeElement;
          if (active instanceof HTMLElement
            && active.closest('button, a, input, select, textarea, [role="button"], [contenteditable]:not([contenteditable="false"])')) return;
          openFocusedCard();
          return;
        }
        case 'toggle-subcards': {
          // 2026-12-09: Sub Cards hangs from the open card, which New Card replaces; like the card's other keys, the two
          // Sub Cards keys wait for it.
          if (navigationLocked || cardTransfer || transferBaseline.current || !selectedCard || composer) return;
          event.preventDefault();
          if (showFamily) resetFamilyContext(); else { setFamilyVisible(true); }
          return;
        }
        case 'open-hero': {
          const hero = selectedCard?.parentId ? lookups.cardById.get(selectedCard.parentId) : null;
          if (navigationLocked || cardTransfer || !hero) return;
          event.preventDefault();
          openCard(hero);
          return;
        }
        case 'new-sub-card': {
          if (navigationLocked || cardTransfer || transferBaseline.current || !writable || !familyRoot || composer) return;
          event.preventDefault();
          newCard(familyRoot.id);
          return;
        }
        case 'new-card': {
          // New Card renders only in card views, so the shortcut does nothing in the deck gallery.
          if (!showCards || navigationLocked || cardTransfer || transferBaseline.current || !writable) return;
          event.preventDefault();
          newCard();
          return;
        }
        case 'toggle-select-focused': toggleFocusedSelection(event); return;
        case 'open-order-panel':
        case 'open-tags-panel': {
          if (!showCards || !catalog || navigationLocked || cardTransfer || transferBaseline.current) return;
          event.preventDefault();
          toggleDeckPanelFromKeyboard(shortcut.id === 'open-tags-panel' ? 'tags' : 'ordering');
          return;
        }
      }
  });
  useEffect(() => {
    const listener = (event: KeyboardEvent) => handleShortcut(event);
    window.addEventListener('keydown', listener, true);
    return () => window.removeEventListener('keydown', listener, true);
  }, []);
  useEffect(() => () => onEditing?.(false), [onEditing]);
  useDesktopDirty(navigationLocked);
  useEffect(() => {
    if (!navigationLocked) return;
    const protectDraft = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', protectDraft);
    return () => window.removeEventListener('beforeunload', protectDraft);
  }, [navigationLocked]);
  useEffect(() => {
    if (navigationSource === snapshot.source) return;
    setReaderTarget({ id: '' }); setCreation(null); setCreationDirty(false); setComposer(null); setParentPicker(null); setAttachmentHeroId(null); resetFamilyContext(); setMembershipDirty(false); setJourneyDeckId(null); setRequestedJourneyId(null);
    creationManifestHash.current = null;
    setScope({ kind: 'catalog' }); setTrackId(''); setSearch(''); setDeckSearch(''); setTagFilter(''); setMineOnly(false); setOrderingOpen(false); setTagsOpen(false); setTagPick(emptyTagPick);
    setIncludeShelved(false); setLaneSearch([]);
    setNavigationSource(snapshot.source);
  }, [snapshot.source, navigationSource]);
  const link = useMemo<CatalogLocation>(() => ({ scope, trackId, openedCardId, search, deckSearch, cardView, requestedJourneyId,
    tagFilter, mineOnly, includeShelved, laneSearch, order: orderingChoice ? ordering : defaultCardOrdering }),
  [scope, trackId, openedCardId, search, deckSearch, cardView, requestedJourneyId, tagFilter, mineOnly, includeShelved, laneSearch, ordering, orderingChoice]);
  useEffect(() => { if (navigationSource === snapshot.source) publishCatalogLocation(snapshot.source, link); }, [navigationSource, snapshot.source, link]);

  // 2026-11-10: entering a card scope adds one history step; edits to its filters replace that step, so Back returns
  // to the entry point and Forward restores the current filtered view rather than replaying every removed filter.
  const restoreCatalogLocation = useEffectEvent(() => {
    const query = readCatalogLocation(snapshot.source);
    if (query.get('view') && query.get('view') !== 'deck') return;
    if (navigationLocked) { history.forward(); return; }
    const nextScope = initialScope(query);
    const closingDeck = selectedDeck && nextScope.kind === 'catalog';
    const openingDeck = scope.kind === 'catalog' && nextScope.kind === 'deck';
    // 2026-11-10: Back/Forward must capture the old page before the same layout commit as button navigation.
    if (closingDeck) deckTransition('close', selectedDeck.id);
    if (openingDeck) deckTransition('open', nextScope.id);
    closeInlinePanels(); resetFamilyContext();
    setScope(nextScope); setTrackId(query.get('track') ?? '');
    setSearch(query.get('q') ?? ''); setDeckSearch(query.get('deckQ') ?? '');
    setTagFilter(query.get('tag') ?? ''); setMineOnly(query.get('mine') === '1');
    setLaneSearch(readLaneSearch(query)); setIncludeShelved(query.get('archive') === '1');
    setOrderingChoice(locationOrdering(query)); setCardView(locationCardView(query));
    setRequestedJourneyId(query.get('journey'));
    const nextCardId = query.get('card') ?? '';
    setReaderTarget({ id: nextCardId });
    setOrderingOpen(false); setTagsOpen(false); setTagPick(emptyTagPick);
    // 2026-12-07: a card arriving with the scope (a search result, a card link) keeps focus on its own title; a card
    // that has left the project opens nothing, so the scope takes focus as usual.
    const openingCard = Boolean(nextCardId) && nextCardId !== openedCardId && lookups.cardById.has(nextCardId);
    scopeFocusPending.current = !closingDeck && !openingDeck && !openingCard;
  });
  useEffect(() => {
    const restore = () => restoreCatalogLocation();
    window.addEventListener('popstate', restore);
    return () => window.removeEventListener('popstate', restore);
  }, []);
  useLayoutEffect(() => {
    if (!scopeFocusPending.current || !catalog) return;
    scopeFocusPending.current = false;
    let target: HTMLElement | null | undefined = searchField.current;
    if (scope.kind === 'catalog' && pulseReturnFocus.current) {
      target = sticky.root.current?.querySelector<HTMLElement>(`[data-pulse="${pulseReturnFocus.current}"]`) ?? target;
    } else if (scope.kind !== 'catalog') {
      target = sticky.root.current?.querySelector<HTMLElement>('.card-filter-remove') ?? target;
    }
    moveFocus(target, { preventScroll: true });
  }, [scope, catalog, laneSearch]);

  function resetFamilyContext() {
    setFamilyVisible(false); setFamilyDraftParentId(null); setFamilyCreationRequest(null); setFamilyDirty(false); setParentPicker(null);
  }
  function returnToCatalog() {
    if (navigationLocked) return;
    startTransition(() => {
      publishCatalogLocation(snapshot.source, { ...link, scope: { kind: 'catalog' }, cardView: null, openedCardId: '', trackId: '', search: '',
        laneSearch: [], tagFilter: '', mineOnly: false, includeShelved: false, order: link.order.order === 'manual' ? defaultCardOrdering : link.order });
      if (selectedDeck) deckTransition('close', selectedDeck.id);
      closeInlinePanels();
      setCardView(null); resetFamilyContext(); resetCardFilters(); setIncludeShelved(false);
      setOrderingOpen(false); setTagsOpen(false); setTagPick(emptyTagPick);
      setScope({ kind: 'catalog' }); setTrackId(''); setReaderTarget({ id: '' });
      scopeFocusPending.current = !selectedDeck;
    });
  }
  function openDeck(deck: CatalogDeck) {
    if (navigationLocked) return;
    startTransition(() => {
      const order = storedDeckOrdering(deck.id);
      // 2026-11-26: Chromium records a scroll position when changing history. Publish the destination
      // while the old page is still laid out, before appending the stage or committing the reader.
      publishCatalogLocation(snapshot.source, { ...link, scope: { kind: 'deck', id: deck.id }, trackId: '', search: '', openedCardId: '',
        cardView: null, laneSearch: [], includeShelved: false, order: order ?? defaultCardOrdering }, scope.kind === 'catalog');
      if (scope.kind === 'catalog') deckTransition('open', deck.id);
      emitSignal({ type: 'deck-opened', deckId: deck.id });
      closeInlinePanels();
      setCardView(null); setOrderingOpen(false); setTagsOpen(false); setTagPick(emptyTagPick); resetFamilyContext();
      setOrderingChoice(order); setLaneSearch([]); setIncludeShelved(false);
      setScope({ kind: 'deck', id: deck.id }); setSearch(''); setTrackId(''); setReaderTarget({ id: '' });
    });
  }
  function openCard(card: CatalogCard, button?: HTMLButtonElement, familyStep = false, onOpen?: () => void) {
    if (navigationLocked) return;
    prepareSurface(previewResource, current => current.cards.some(candidate => candidate.id === card.id), () => {
      publishCatalogLocation(snapshot.source, { ...link, openedCardId: card.id });
      if (!hasPreview) {
        const root = sticky.root.current;
        readerFit.current = matchMedia('(max-width: 760px)').matches ? '' : root?.querySelector<HTMLElement>('.deck-action-rail')?.style.getPropertyValue('--reader-fit') ?? '';
        summaryHeight.current = root?.querySelector('.deck-overview, .deck-activity-sidebar')?.getBoundingClientRect().height;
      } else if (card.id !== openedCardId) beforeReaderSwitch.current?.();
      // Beside the summary the cards keep their width. While a sheet lands they are still to set off, and a second press
      // is about a row of its own.
      if (leftColumn !== 'wide' && resultsRoot.current) holdCardGridRow(resultsRoot.current, card.id);
      if (button) lastOpenedButton.current = button;
      const lands = !hasPreview && leftColumn === 'none';
      startTransition(() => {
        closeInlinePanels();
        if (familyRoot && card.id !== familyRoot.id && card.parentId !== familyRoot.id) resetFamilyContext();
        setReviewRequest(null);
        if (lands) setSheetLanding(true);
        setReaderTarget({ id: card.id, fallback: card, familyStep });
        onOpen?.();
      });
    });
  }
  function openReview(card: CatalogCard, anchor: HTMLElement, focus: CardReviewFocus) {
    if (navigationLocked) return;
    openCard(card, anchor instanceof HTMLButtonElement ? anchor : undefined, false, () =>
      setReviewRequest({ cardId: card.id, sequence: ++reviewSequence.current, focus }));
  }
  function openHeroSubCard(card: CatalogCard, origin: HeroReturn['origin']) {
    if (navigationLocked) return;
    const hero = selectedCard;
    const fromHero = hero?.kind === 'hero' && !hero.archived && !hero.deleted && card.parentId === hero.id;
    const panels = sticky.root.current?.querySelector<HTMLElement>('.card-preview-panels');
    const scrollTop = panels ? cardReadingScroller(panels).scrollTop : 0;
    // 2026-11-12: keep the return target in the card transition so validation never sees it paired with the old card.
    startTransition(() => {
      openCard(card, undefined, fromHero);
      // 2026-11-09: a Journey step — mini-card, Next or a step in the Journey menu — opens its Sub Card inside the
      // Sub Cards tab, so the family list stays in view; Escape back to the Hero restores the tab's previous state.
      if (origin === 'journey') setFamilyVisible(true);
      if (!fromHero) return;
      setHeroReturn({ heroId: hero.id, subCardId: card.id, origin, scrollTop, familyVisible: showFamily, context: heroReturnContext });
    });
  }
  function returnToHero(): boolean {
    if (navigationLocked || !heroReturn || !returnHero) return false;
    const saved = heroReturn;
    startTransition(() => {
      openCard(returnHero, undefined, true);
      setFamilyVisible(saved.familyVisible);
    });
    restoreHeroView.current = saved;
    lastOpenedButton.current = cardOpenButton(returnHero.id);
    return true;
  }
  function activateCard(card: CatalogCard, button?: HTMLButtonElement, shift = false) {
    if (navigationLocked) return;
    if (selection.selectedIds.size > 0) selection.toggle(card.id, shift);
    else openCard(card, button);
  }
  function newCard(parentId: string | null = null, priority?: CardPriority | null, zoneId?: string) {
    if (navigationLocked || !writable || !catalog) return;
    composerWarmup.current?.abort(warmupInputAbort);
    composerWarmup.current = null;
    // Outside a deck, the composer starts without a deck choice and saves into the default Inbox.
    const inbox = catalog.inboxDeckId ?? null;
    const target = selectedDeck ?? (inbox ? undefined : catalog.decks.find(deck => deck.kind === 'task') ?? catalog.decks[0]);
    if (parentId) {
      const parent = catalog.cards.find(card => card.id === parentId);
      if (!parent || (parent.kind !== 'hero' && parent.kind !== 'doc') || parent.parentId || parent.journey || parent.archived || parent.deleted) return;
      // The inline family editor is installed with this panel; it has no separate chunk to wait for.
      cancelSurface();
      setFamilyCreationRequest({ parentId, sequence: ++familyCreationSequence.current });
      setFamilyVisible(true); selection.clear();
      return;
    }
    // 2026-11-08: no deck and no Inbox no longer blocks New Card — the composer opens on the automatic
    // choice and saves with deckId null (the server leaves the card without a deck).
    // 2026-11-12: retain the current panel until the editor chunk and its styles can paint together.
    prepareSurface(composerResource, current => !target || current.decks.some(deck => deck.id === target.id), () => {
      if (resultsRoot.current) holdCardGridRow(resultsRoot.current);
      startTransition(() => {
        closeInlinePanels();
        resetFamilyContext();
        setComposer({ deckId: target?.id ?? '', parentId, priority, zoneId }); selection.clear();
      });
    });
  }
  function createGroupCard(group: CardGroup) {
    if (group.key.startsWith('zone:')) {
      // The "+" at the end of a zone places the new card in that zone.
      newCard(null, undefined, group.key.slice('zone:'.length));
      return;
    }
    const value = group.key.slice('priority:'.length);
    const priority = value === 'high' || value === 'medium' || value === 'low' ? value : null;
    newCard(null, group.key.startsWith('priority:') ? priority : undefined);
  }
  function laneOfGroup(group: CardGroup): GroupLane | null {
    return laneForGroup(group, laneOrderOf(ordering), deckById, deckScopeId);
  }
  function zoneIdOfGroup(group: CardGroup): string | null {
    return group.key.startsWith('zone:') ? group.key.slice('zone:'.length) : null;
  }
  function zoneControlsOf(group: CardGroup) {
    const zoneId = zoneIdOfGroup(group);
    if (!manualOrdering || !zoneId) return undefined;
    return {
      writable: writable && !pending,
      dragHandle: <ZoneDragHandle zoneId={zoneId} title={group.title} disabled={navigationLocked || !writable} />,
      onRename: (title: string) => renameZone(zoneId, title),
      onDelete: emptyZoneIds.has(zoneId) ? () => setZoneDeletion(zoneId) : undefined,
      deleteConfirm: zoneDeletion === zoneId
        ? { onKeep: () => setZoneDeletion(null), onConfirm: () => deleteZone(zoneId) }
        : null,
    };
  }
  function currentZones(): CatalogDeckZone[] {
    return deckScopeId ? catalog?.deckOrder?.[deckScopeId]?.zones ?? [] : [];
  }
  async function applyDeckZones(zones: CatalogDeckZone[]) {
    if (!selectedDeck || navigationLocked || !writable) return;
    await edit({ action: 'set-deck-zones', deckId: selectedDeck.id, zones });
  }
  function addZone(title: string) {
    void applyDeckZones([...currentZones(), { id: crypto.randomUUID(), title }]);
  }
  function renameZone(zoneId: string, title: string) {
    void applyDeckZones(currentZones().map(zone => zone.id === zoneId ? { ...zone, title } : zone));
  }
  function deleteZone(zoneId: string) {
    setZoneDeletion(null);
    if (emptyZoneIds.has(zoneId)) void applyDeckZones(currentZones().filter(zone => zone.id !== zoneId));
  }
  function dropComposer() { cancelSurface(); setComposer(null); setMembershipDirty(false); }
  // 2026-12-24: only the form's own close is a press about no card. Where a card or a panel takes over, that press has
  // already held the row it is about, and a second hold would replace it with the first row in view.
  function closeComposer() {
    if (resultsRoot.current) holdCardGridRow(resultsRoot.current);
    dropComposer();
  }
  function openCreation(form: Creation, opener?: HTMLElement) {
    if (!catalog) return;
    cancelSurface();
    creationOpener.current = opener ?? (document.activeElement instanceof HTMLElement ? document.activeElement : null);
    creationManifestHash.current = catalog.manifestHash;
    setCreation(form);
  }
  function closeCreation() { setCreation(null); setCreationDirty(false); creationManifestHash.current = null; }
  async function editCreation(action: CatalogAction) {
    const store = catalogStore(snapshot.source);
    const baseHash = creationManifestHash.current;
    let responseHash: string | undefined;
    const saved = await store.edit(snapshot, baseHash ? withCatalogFormHash(action, baseHash) : action,
      undefined, result => { responseHash = result.manifestHash; });
    // 2026-11-09: a sequence continues from its own response; a conflict instead rebases onto the refreshed catalog without clearing the form.
    creationManifestHash.current = responseHash ?? store.getSnapshot().catalog?.manifestHash ?? baseHash;
    return saved;
  }
  function closeInlinePanels() {
    setHeroReturn(null);
    restoreHeroView.current = null;
    dropComposer();
    closeCreation();
    setParentPicker(null);
  }
  async function attachCards(request: AttachSubCardsRequest) {
    const attachedIds: string[] = [];
    for (const child of request.cards) {
      const saved = await edit({ action: 'set-card-parent', ...child, parentId: request.heroId, parentSourceHash: request.heroSourceHash,
        ...(attachedIds.length === 0 ? { manifestHash: request.manifestHash } : {}) });
      if (!saved) return { attachedIds, error: t.partialLinks };
      attachedIds.push(child.cardId);
    }
    return { attachedIds };
  }
  async function detachCard(card: CatalogCard) {
    await edit({ action: 'set-card-parent', cardId: card.id, sourceHash: card.sourceHash,
      expectedParentId: card.parentId, parentId: null, parentSourceHash: null });
  }
  async function reorderSubCards(cardIds: string[]) {
    if (!familyRoot || !catalog || navigationLocked || !writable) return false;
    return edit({ action: 'reorder-subcards', cardId: familyRoot.id, sourceHash: familyRoot.sourceHash, manifestHash: catalog.manifestHash, cardIds });
  }
  function chooseParent() {
    if (navigationLocked || !selectedCard || !catalog) return;
    closeInlinePanels();
    setParentPicker({ card: selectedCard, manifestHash: catalog.manifestHash });
  }
  async function saveParent(parent: CatalogCard | null) {
    if (!parentPicker) return false;
    const card = parentPicker.card;
    const saved = await edit({ action: 'set-card-parent', cardId: card.id, sourceHash: card.sourceHash,
      manifestHash: parentPicker.manifestHash, expectedParentId: card.parentId,
      parentId: parent?.id ?? null, parentSourceHash: parent?.sourceHash ?? null });
    if (saved) { setParentPicker(null); setFamilyVisible(true); }
    return saved;
  }
  async function promoteParent(request: ParentPromotionRequest) {
    const saved = await edit({ action: 'bulk-edit-cards', manifestHash: request.manifestHash, optionsHash: request.optionsHash,
      cards: [request.child], change: { kind: 'promote-parent', ...request.candidate, deckId: request.deckId } });
    if (saved) { setParentPicker(null); setFamilyVisible(true); }
    return saved;
  }
  async function promoteDroppedCard() {
    if (!dropHeroPromotion || !catalog || pending || !writable) return false;
    const card = dropHeroPromotion.baseline.cards[0];
    if (!card) return false;
    const saved = await edit({ action: 'bulk-edit-cards', manifestHash: dropHeroPromotion.baseline.manifestHash, optionsHash: catalog.optionsHash ?? '',
      cards: [], change: { kind: 'promote-parent', cardId: card.cardId, sourceHash: card.sourceHash, expectedParentId: null, deckId: dropHeroPromotion.deck.id } });
    if (saved) setDropHeroPromotion(null);
    return saved;
  }
  function showDeckPanel(panel: 'info' | 'ordering' | 'tags' | 'activity') {
    if (navigationLocked) return;
    const collapse = activeDeckPanel === panel;
    closeCard(false);
    if (selectedDeck) panels.setSummaryCollapsed(collapse);
    setOrderingOpen(!collapse && panel === 'ordering');
    setTagsOpen(!collapse && panel === 'tags');
    setActivityOpen(!collapse && panel === 'activity');
  }
  // 2026-12-07: the collapse button leaves with the summary; focus moves to the rail button that reopens it.
  function collapseSummary() {
    moveFocus(sticky.root.current?.querySelector<HTMLButtonElement>('[data-deck-panel="info"]'), { preventScroll: true });
    if (resultsRoot.current) holdCardGridRow(resultsRoot.current);
    panels.setSummaryCollapsed(true);
  }
  // 2026-12-07: Ordering and Tags open from the keyboard on their first control and close back to their rail button.
  function toggleDeckPanelFromKeyboard(panel: 'ordering' | 'tags') {
    const closing = activeDeckPanel === panel;
    focusPanelOnOpen.current = closing ? null : panel;
    if (closing) moveFocus(panel === 'tags' ? tagsButton.current : orderingButton.current);
    showDeckPanel(panel);
  }
  function changeOrdering(next: CardOrderingValue) {
    setOrderingChoice(next);
    if (deckScopeId) rememberDeckOrdering(deckScopeId, next);
  }
  function resetOrdering() {
    setOrderingChoice(null);
    if (deckScopeId) rememberDeckOrdering(deckScopeId, null);
  }
  // Editors set the first order shown to new viewers; the default order needs no stored override.
  async function saveDefaultOrdering() {
    if (!selectedDeck || !catalog || navigationLocked || !writable) return;
    await edit({ action: 'set-deck-default-order', deckId: selectedDeck.id, defaultOrder: serializeOrdering(ordering) || null, manifestHash: catalog.manifestHash });
  }
  function pickTags(next: TagPick) {
    if (navigationLocked || cardTransfer) return;
    setTagPick(next);
    if (next.purpose === 'select') selection.retain(cardsMatchingTagPick(orderedCards, next));
    else if (tagPick.purpose === 'select') selection.clear();
  }
  function familyCardCreated(cardId: string) {
    setFamilyDirty(false); 
    setReaderTarget({ id: cardId }); setFamilyVisible(true);
  }
  function cardCreated(cardId: string, deckId: string) {
    setComposer(null); setMembershipDirty(false);
    // create-card writes the chosen/default Zone in the same server action; no stale-hash follow-up is needed.
    showCardInDeck(cardId, deckId);
  }
  function showCardInDeck(cardId: string, deckId: string) {
    closeInlinePanels();
    if (deckId !== deckScopeId) setOrderingChoice(storedDeckOrdering(deckId));
    setReaderTarget({ id: cardId }); setScope({ kind: 'deck', id: deckId });
    setTrackId(''); resetCardFilters(); resetFamilyContext();
  }
  function openJourney(deckId: string, opener: HTMLElement | null = null) {
    if (navigationLocked) return;
    prepareSurface(journeyResource, current => current.decks.some(deck => deck.id === deckId)
      && (!requestedJourneyId || !!current.journeys?.some(journey => journey.id === requestedJourneyId && journey.deckId === deckId)), () => {
      closeInlinePanels(); journeyReturnFocus.current = opener; setJourneyDeckId(deckId);
    });
  }
  function closeJourney() { cancelSurface(); setJourneyDeckId(null); setRequestedJourneyId(null); }
  function restoreJourneyFocus() {
    const target = journeyReturnFocus.current;
    journeyReturnFocus.current = null;
    if (target?.isConnected) moveFocus(target, { preventScroll: true });
    else moveFocus(searchField.current, { preventScroll: true });
  }
  function resetCardFilters() { setSearch(''); setMineOnly(false); setTagFilter(''); setLaneSearch([]); setTagPick(emptyTagPick); }
  function focusCardSearch() {
    if (selectedDeck && !deckToolsOpen && window.matchMedia('(max-width: 760px)').matches) {
      searchFocusPending.current = true;
      setDeckToolsOpen(true);
    } else moveFocus(searchField.current, { preventScroll: true });
  }
  function clearCardFilters() { if (!navigationLocked) { resetCardFilters(); focusCardSearch(); } }
  function filterGroup(group: CardGroup) {
    if (navigationLocked || group.key === 'all') return;
    if (!group.cards.length) scopeFocusPending.current = true;
    setLaneSearch(entries => entries.some(entry => entry.key === group.key && entry.ordering.order === ordering.order) ? entries
      : [...entries, { key: group.key, title: group.title, ordering: { ...ordering, then: [], compact: false } }]);
  }
  function openCardView(next: 'all' | 'unassigned', nextTrack = '') {
    if (navigationLocked) return;
    if (scope.kind !== next || trackId !== nextTrack) history.pushState(history.state, '', location.href);
    closeInlinePanels();
    resetFamilyContext();
    setScope({ kind: next }); setTrackId(nextTrack); resetCardFilters(); setReaderTarget({ id: '' });
    scopeFocusPending.current = true;
  }
  function openPulseCards(state: 'started' | 'review') {
    if (navigationLocked) return;
    openCardView('all');
    pulseReturnFocus.current = state;
    setIncludeShelved(false);
    setLaneSearch([{ key: `state:${state}`, title: stateLabel(state), ordering: { ...defaultCardOrdering, order: 'state' } }]);
  }
  function clearCardTransfer() {
    transferBaseline.current = null;
    setCardTransfer(null);
    setCardDragPreview(null);
    setDraggedCardId(null);
    setZoneDrag(null);
    transferClickGuard.hold();
  }
  function startCardTransfer(event: DragStartEvent) {
    if (event.active.data.current?.kind === 'zone-drag') {
      if (!catalog || !writable || navigationLocked) return;
      setZoneDrag(event.active.data.current.zoneId as string);
      return;
    }
    if (!catalog || !writable || navigationLocked || showFamily || event.active.data.current?.kind !== 'card-transfer') return;
    const captured = captureCardTransfer(event.active.data.current.cardId, orderedCards, selection.selectedIds, catalog.manifestHash, snapshot.source);
    transferBaseline.current = captured;
    setCardDragPreview(captured ? captureCardDragPreview(event) : null);
    setCardTransfer(captured);
    setDraggedCardId(captured ? event.active.data.current.cardId as string : null);
  }
  async function finishCardTransfer(event: DragEndEvent) {
    const captured = transferBaseline.current;
    clearCardTransfer();
    const target = event.over?.data.current;
    // Zone heading drag: drop on another zone moves the dragged zone before it, on the Add Zone strip — to the end.
    if (zoneDrag && catalog && writable && !navigationLocked && !captured) {
      const draggedZone = zoneDrag;
      setZoneDrag(null);
      if (scope.kind !== 'deck' || !selectedDeck) return;
      const zones = catalog.deckOrder?.[selectedDeck.id]?.zones ?? [];
      const from = zones.findIndex(zone => zone.id === draggedZone);
      if (from < 0) return;
      let next = zones.filter(zone => zone.id !== draggedZone);
      if (target?.operation === 'zone-end') next = [...next, zones[from]];
      else if (target?.zoneId && target.zoneId !== draggedZone) {
        const to = next.findIndex(zone => zone.id === target.zoneId);
        if (to < 0) return;
        next = [...next.slice(0, to), zones[from], ...next.slice(to)];
      } else return;
      if (next.every((zone, index) => zone.id === zones[index].id)) return;
      await edit({ action: 'set-deck-zones', deckId: selectedDeck.id, zones: next });
      return;
    }
    setZoneDrag(null);
    if (captured && catalog && writable && !navigationLocked && !showFamily && captured.source === snapshot.source && target?.operation === 'card-deck-picker') {
      setDropDeckPicker(captured);
      return;
    }
    if (captured && catalog && writable && !navigationLocked && !showFamily && captured.source === snapshot.source && target?.operation === 'card-hand' && currentMember) {
      const saved = await edit({ action: 'bulk-edit-cards', manifestHash: captured.manifestHash, optionsHash: catalog.optionsHash ?? '',
        cards: captured.cards.map(({ cardId, sourceHash }) => ({ cardId, sourceHash })),
        change: { kind: 'hand', memberId: currentMember.id, mode: 'add' } },
      outcome => { if (captured.ownsSelection && outcome.pending.length) selection.retain(outcome.pending); });
      if (saved && captured.ownsSelection) { selection.retain([]); setBulkFocusPending(true); }
      return;
    }
    if (captured && catalog && writable && !navigationLocked && !showFamily && captured.source === snapshot.source && target?.operation === 'card-priority') {
      const priority = target.priority as CardPriority | null;
      const cards = captured.cards.filter(card => card.priority !== priority);
      if (!cards.length) return;
      const saved = await edit({ action: 'bulk-edit-cards', optionsHash: catalog.optionsHash ?? '', cards: cards.map(({ cardId, sourceHash }) => ({ cardId, sourceHash })), change: { kind: 'properties', priority } },
        outcome => { if (captured.ownsSelection && outcome.pending.length) selection.retain(outcome.pending); });
      if (saved && captured.ownsSelection) { selection.retain([]); setBulkFocusPending(true); }
      return;
    }
    // Manual order drop: into a zone (section) or before a card (tile) of this deck.
    if (captured && catalog && writable && !navigationLocked && !showFamily && captured.source === snapshot.source && target?.operation === 'card-zone') {
      const deckId = target.deckId as string;
      const zoneId = (target.zoneId ?? null) as string | null;
      const beforeCardId = (target.beforeCardId ?? null) as string | null;
      const moving = captured.cards.filter(card => card.deckId === deckId);
      if (!moving.length) return;
      const saved = await edit({ action: 'move-cards-in-deck', deckId, cards: moving.map(({ cardId, sourceHash }) => ({ cardId, sourceHash })), zoneId, beforeCardId },
        outcome => { if (captured.ownsSelection && outcome.pending.length) selection.retain(outcome.pending); });
      if (saved && captured.ownsSelection) { selection.retain([]); setBulkFocusPending(true); }
      return;
    }
    // One tag edit preserves other tags and avoids a second write with the old options hash (2026-11-04).
    if (captured && catalog && writable && !navigationLocked && !showFamily && captured.source === snapshot.source && target?.operation === 'card-tags') {
      const tag = (target.tag ?? null) as string | null;
      const changing = captured.cards.map(({ cardId }) => lookups.cardById.get(cardId)).filter((card): card is CatalogCard => Boolean(card))
        .filter(card => tag === null ? Boolean(card.tags?.length) : !card.tags?.includes(tag));
      if (!changing.length) return;
      const tags = tag === null ? [...new Set(changing.flatMap(card => card.tags ?? []))] : [tag];
      const saved = await edit({ action: 'bulk-edit-cards', optionsHash: catalog.optionsHash ?? '',
        cards: changing.map(card => ({ cardId: card.id, sourceHash: card.sourceHash })),
        change: { kind: 'tags', tags, mode: tag === null ? 'remove' : 'add' } },
        outcome => { if (captured.ownsSelection && outcome.pending.length) selection.retain(outcome.pending); });
      if (saved && captured.ownsSelection) { selection.retain([]); setBulkFocusPending(true); }
      return;
    }
    if (!captured || !catalog || !writable || navigationLocked || showFamily || captured.source !== snapshot.source || target?.operation !== 'card-transfer') return;
    const deck = target.deckId === null ? null : catalog.decks.find(candidate => candidate.id === target.deckId);
    if (deck === undefined) return;
    if (deck && cardTransferTargetIssue(captured, deck, cards) === 'confirm-promotion') {
      setDropHeroPromotion({ baseline: captured, deck });
      return;
    }
    const request = cardTransferRequest(captured, deck, cards);
    if (!request) return;
    await moveCardsToDeck(request, captured.ownsSelection);
  }
  useEffect(() => {
    if (cardTransfer && (navigationLocked || !writable || showFamily || cardTransfer.source !== snapshot.source)) clearCardTransfer();
  }, [navigationLocked, writable, showFamily, snapshot.source, cardTransfer]);

  async function moveCardsToDeck(request: Extract<CatalogAction, { action: 'bulk-assign-deck' }>, ownsSelection: boolean) {
    const saved = await edit(request, outcome => { if (ownsSelection && outcome.pending.length) selection.retain(outcome.pending); });
    // 2026-11-04: the drag render locks selection; retain avoids capturing its disabled clear callback.
    if (saved && ownsSelection) { selection.retain([]); setBulkFocusPending(true); }
    if (saved) requestAnimationFrame(() => {
      if (document.activeElement === document.body) moveFocus(sticky.root.current?.querySelector<HTMLElement>('.catalog-results'), { preventScroll: true });
    });
    return saved;
  }
  async function bulkMove(deckId: string | null) {
    if (navigationLocked || !selectedCards.length) return false;
    return moveCardsToDeck({ action: 'bulk-assign-deck', cards: selectedCards.map(card => ({ cardId: card.id, sourceHash: card.sourceHash })), deckId }, true);
  }
  async function bulkTrack(nextTrackId: string) {
    if (navigationLocked || !selectedCards.length) return false;
    const saved = await edit({ action: 'bulk-add-track', cards: selectedCards.map(card => ({ cardId: card.id, sourceHash: card.sourceHash })), trackId: nextTrackId }, outcome => { if (outcome.pending.length) selection.retain(outcome.pending); });
    if (saved) { selection.clear(); setBulkFocusPending(true); }
    return saved;
  }
  async function bulkAction(change: BulkChange) {
    if (navigationLocked || !selectedCards.length || !catalog) return false;
    const saved = await edit({ action: 'bulk-edit-cards', optionsHash: catalog.optionsHash ?? '',
      cards: selectedCards.map(card => ({ cardId: card.id, sourceHash: card.sourceHash })), change },
      outcome => { if (outcome.pending.length) selection.retain(outcome.pending); });
    if (saved) { selection.clear(); setBulkFocusPending(true); }
    return saved;
  }
  /** Where focus returns when the open card closes: a Hero's own tile, otherwise the one the reader was opened from. */
  function returnTile() {
    const heroId = selectedCard?.kind === 'hero' && orderedCards.some(card => card.id === selectedCard.id) ? selectedCard.id : null;
    const button = heroId ? cardOpenButton(heroId) : lastOpenedButton.current;
    return { heroId, button: button?.isConnected ? button : null };
  }
  // 2026-12-30: an open section keeps the cards inert until the commit that closes it, and an inert tile or table row
  // refuses focus: asked at the press, it left focus on body. The commit that frees the cards hands focus to the very
  // button the reader was opened from. On a phone the card's shell makes the whole page inert and returns focus to its
  // opener itself (CardFocusMode); only a Hero, whose own tile can be another one, is asked for there too.
  function restoreCardFocus({ preventScroll = false }: { preventScroll?: boolean } = {}) {
    const { heroId, button } = returnTile();
    const id = heroId ?? button?.closest<HTMLElement>('.catalog-results[inert] [data-card-id]')?.dataset.cardId;
    if (id && (!button || button.closest('[inert]'))) startTransition(() => setRequestedCardFocus({ id, opener: button ?? undefined, preventScroll, rememberOpener: true }));
    else if (button) { lastOpenedButton.current = button; focusCardOpener(button, preventScroll); }
    else moveFocus(searchField.current);
  }
  // 2026-12-07: cancelling a changed editor returns focus while its draft still locks the tiles; a disabled
  // opener refuses focus, so it waits for the lock to lift instead of leaving focus on body.
  function focusCardOpener(button: HTMLButtonElement, preventScroll = false) {
    if (button.disabled) lockedOpener.current = button;
    else moveFocus(button, { preventScroll });
  }
  function closeCard(restoreFocus = true) {
    if (navigationLocked) return;
    if (openedCardId) publishCatalogLocation(snapshot.source, { ...link, openedCardId: '' });
    // 2026-12-07: when closing gives the cards another width, a card in view travels with them to its new row. Focus
    // returns to its tile without the scroll that would first bring the tile into view: that scroll moved the page
    // under the cards just before they set off. A card out of view is still scrolled to, and its row held after that.
    // 2026-12-24: so is the tile the reader was opened from, once a link inside it has led to another card.
    const results = resultsRoot.current;
    const { button } = returnTile();
    const returnId = button?.closest<HTMLElement>('[data-virtual-card-cell]')?.dataset.virtualCardCell;
    const rewraps = returnId !== undefined && hasPreview && leftColumn !== columnOf(deckPanel);
    const shown = rewraps && results !== null && holdCardGridRow(results, returnId);
    const travels = shown && returnId === openedCardId;
    // 2026-12-25: an open section makes the cards inert, and the tile takes focus only in the commit that frees them.
    // The row held for that commit would undo the scroll that focus makes there, so the tile comes into view first.
    if (restoreFocus && rewraps && !shown && button?.closest('[inert]')) button.scrollIntoView({ block: 'center' });
    if (restoreFocus) restoreCardFocus({ preventScroll: travels });
    // 2026-12-30: focus that has nowhere to go yet leaves the card at once. Removing a focused element makes Chromium lay
    // the page out in the middle of the commit: the divider is gone by then, the cards stand in its 8px column, and scroll
    // anchoring took its anchor there and moved the page by up to 340px, though no card had changed its place.
    const focused = document.activeElement;
    if (focused instanceof HTMLElement && focused.closest('.catalog-preview-slot')) focused.blur();
    if (results && !travels) holdCardGridRow(results, openedCardId);
    startTransition(() => {
      closeInlinePanels(); resetFamilyContext();
      if (summaryHeight.current !== undefined) entrance.holdSummary();
      setReaderTarget({ id: '' });
    });
  }
  function toggleSpace(spaceId: string) {
    setCollapsedSpaces(previous => {
      const next = new Set(previous);
      if (next.has(spaceId)) next.delete(spaceId); else next.add(spaceId);
      return next;
    });
  }
  // Deck header actions: watch, import, automation, guardians, and deletion.
  async function toggleDeckWatch() {
    if (!selectedDeck || !currentMember || !catalog || navigationLocked || !writable) return;
    const current = selectedDeck.watcherIds ?? [];
    const next = current.includes(currentMember.id) ? current.filter(id => id !== currentMember.id) : [...current, currentMember.id];
    await edit({ action: 'set-deck-watchers', deckId: selectedDeck.id, watcherIds: next, manifestHash: catalog.manifestHash });
  }
  function saveDeckGuardians(deckId: string, guardianIds: string[], manifestHash: string) {
    return edit({ action: 'set-deck-guardians', deckId, guardianIds, manifestHash });
  }
  function saveDeckAutomation(deckId: string, settings: DeckAutomationSettings, manifestHash: string) {
    return edit({ action: 'set-deck-automation', deckId, ...settings, manifestHash });
  }
  async function copyDeckLink() {
    if (!selectedDeck) return;
    const url = new URL('/', location.href);
    url.search = new URLSearchParams({ view: 'deck', catalogSource: snapshot.source, deck: selectedDeck.id }).toString();
    setDeckLinkResult(await copyText(url.href) ? 'deckLinkCopied' : 'deckLinkFailed');
  }
  const journeysToRemove: string[] = [], journeysToRetarget: string[] = [];
  if (deleteConfirmOpen && selectedDeck) for (const journey of catalog?.journeys ?? []) {
    if (journey.deckId === selectedDeck.id) journeysToRemove.push(journey.title);
    else if (journey.steps.some(step => step.deckId === selectedDeck.id)) journeysToRetarget.push(journey.title);
  }
  const deleteBlocked = journeysToRemove.length > 0 || journeysToRetarget.length > 0;
  async function confirmDeckDelete() {
    if (!selectedDeck || !catalog || navigationLocked || !writable || deletingDeck || deleteError || deleteBlocked) return;
    setDeletingDeck(true);
    try {
      if (await edit({ action: 'delete-deck', deckId: selectedDeck.id, manifestHash: catalog.manifestHash })) {
        setDeleteConfirmOpen(false); returnToCatalog();
      } else setDeleteError(catalogStore(snapshot.source).getSnapshot().error || t.deleteFailed);
    } catch (failure) { setDeleteError(failure instanceof Error && failure.message ? failure.message : t.deleteFailed); }
    finally { setDeletingDeck(false); }
  }

  // The watch control uses the member selected in Your Hand; its tooltip lists all watchers.
  const watcherNames = (selectedDeck?.watcherIds ?? []).map(id => members.find(member => member.id === id)?.label ?? id);
  const watchingDeck = Boolean(selectedDeck && currentMember && selectedDeck.watcherIds?.includes(currentMember.id));
  const watchHint = (watchingDeck ? t.unwatch : t.watch)
    + (watcherNames.length ? t.watchers(watcherNames.join(', ')) : '');
  const openDeckCardCount = selectedDeck ? activeLookups.deckCounts.get(selectedDeck.id) ?? 0 : 0;

  let titleKey: 'decks' | 'unassigned' | 'allCards' | 'foundCards' = 'decks';
  if (scope.kind === 'unassigned') titleKey = 'unassigned';
  else if (scope.kind === 'all') titleKey = 'allCards';
  else if (showCards) titleKey = 'foundCards';
  const title = selectedDeck?.title ?? selectedTrack?.title ?? t[titleKey];
  const searchScope = selectedDeck ? t.searchScope(selectedDeck.title) : title;
  const activeFilters: CardFilter[] = labeledLaneSearch.map((entry, index) => ({
    id: `lane:${entry.ordering.order}:${entry.key}`,
    kind: entry.key.startsWith('kind:') ? 'kind' : entry.ordering.order,
    value: entry.title,
    onRemove: () => setLaneSearch(entries => entries.filter((_, position) => position !== index)),
  }));
  if (tagFilter) activeFilters.push({ id: 'tag', kind: 'tags', value: tagFilter, onRemove: () => setTagFilter('') });
  if (showingTagPick) activeFilters.push({ id: 'tag-pick', kind: 'tags',
    value: [...tagPick.tags.map(name => '#' + name), ...(tagPick.notTagged ? [t.notTagged] : [])].join(tagPick.mode === 'and' ? ' + ' : ' | '),
    onRemove: () => setTagPick({ ...emptyTagPick, mode: tagPick.mode }) });
  if (mineOnly) activeFilters.push({ id: 'mine', kind: 'mine', value: '', onRemove: () => setMineOnly(false) });
  if (search.trim()) activeFilters.push({ id: 'search', kind: 'search', value: search.trim(), onRemove: () => setSearch('') });
  const hasFilters = activeFilters.length > 0;
  const filteredEmpty = hasFilters && visibleCards.length === 0;
  const emptyDeck = Boolean(selectedDeck && openDeckCardCount === 0 && !hasFilters && scopedCards.length === 0);
  // 2026-11-06: an empty deck invites the first card; cards hidden by search, filters or My cards are "no matches",
  // never "no cards yet".
  let cardsEmptyText = writable ? t.noCardsDeck : t.noCardsProject;
  if (hasFilters || scopedCards.length > 0) cardsEmptyText = t.noMatches;
  // 2026-11-10: an empty card list says which emptiness it is, with a scene. In a card scope (All cards, Unassigned, a
  // track): cards only hidden by search and filters (with a reset), every card already in a deck, an empty track, or no
  // cards at all.
  let listEmpty: ReactNode = null;
  if (!selectedDeck && visibleCards.length === 0) {
    if (hasFilters || scopedCards.length > 0) listEmpty = <EmptyState variant="filtered" className="card-scope-empty" art="no-results" title={t.scopeNoMatchesTitle} message={t.scopeNoMatchesHelp} onReset={clearCardFilters} />;
    else if (cards.length > 0 && scope.kind === 'unassigned') listEmpty = <EmptyState variant="first-run" className="card-scope-empty" art="sorted" title={t.scopeSortedTitle} message={t.scopeSortedHelp} />;
    else if (cards.length > 0 && selectedTrack) listEmpty = <EmptyState variant="first-run" className="card-scope-empty" art="track" title={t.scopeTrackTitle} message={writable ? t.scopeTrackHelp : undefined} />;
    else listEmpty = <EmptyState variant="first-run" className="card-scope-empty" art="first-card" title={t.emptyDeckTitle} message={writable ? t.scopeNoCardsHelp : undefined}
      action={{ label: t.scopeOpenDecks, onClick: returnToCatalog, disabled: navigationLocked }} />;
  } else if (visibleCards.length === 0 && hasFilters) {
    // 2026-11-10: an open deck whose cards are hidden by search, filters or My cards says so, with the same reset.
    listEmpty = <EmptyState variant="filtered" art="no-results" title={t.scopeNoMatchesTitle} message={t.scopeNoMatchesHelp} onReset={clearCardFilters} />;
  }
  const showSummary = activeDeckPanel !== null;
  // Ordering and Tags use narrow columns beside the rail; Info and Activity use the wide, resizable left slot.
  const narrowPanel = activeDeckPanel === 'ordering' || activeDeckPanel === 'tags';
  let widePanel: ReactNode = null;
  if (selectedDeck && catalog && showSummary && !narrowPanel) {
    const openById = (id: string) => { const card = lookups.cardById.get(id); if (card) openCard(card); };
    const revision = refreshKey + ':' + catalog.indexedAt;
    if (entrance.part) widePanel = <aside className="deck-overview" aria-hidden="true" style={{ height: summaryHeight.current }} />;
    else if (activityOpen) widePanel = <WorkbenchPanel className="deck-summary deck-activity-sidebar"><DeckActivity deckId={selectedDeck.id}
      source={snapshot.source} refreshKey={revision} disabled={navigationLocked} onOpen={openById} /></WorkbenchPanel>;
    else widePanel = <DeckSummary deck={selectedDeck} cards={lookups.cardsByDeck.get(selectedDeck.id) ?? emptyCards} catalog={catalog}
      source={snapshot.source} refreshKey={revision} onOpen={openById} disabled={navigationLocked}
      onCollapse={collapseSummary} onTrack={id => openCardView('all', id)} />;
  }
  // 2026-12-09: Sub Cards is one of the open card's sections; the deck owns its state and the card hangs it in the
  // section column beside the card, over the deck's cards.
  const familyPanel = showFamily && catalog && selectedCard && familyRoot ? <CardFamilyPanel key={familyRoot.id} source={snapshot.source} createRequest={familyCreationRequest?.parentId === familyRoot.id ? familyCreationRequest.sequence : 0} card={selectedCard} hero={familyDraftParent ?? familyHero} children={familyCards} openedId={selectedCard.id} catalog={catalog} disabled={navigationLocked} writable={writable} onOpen={openCard} onOpenSubCard={card => openHeroSubCard(card, 'family')}
    onCreate={newCard} onAttach={() => { closeInlinePanels(); setAttachmentHeroId(familyRoot.id); }} onChooseParent={chooseParent} onDetach={detachCard} onReorder={reorderSubCards} onRefresh={refresh} pending={pending} onCreateCard={edit} onCreated={familyCardCreated} onCreateDirtyChange={setFamilyDirty} onCreateSessionChange={setFamilyDraftParentId} onCreateRequestHandled={sequence => setFamilyCreationRequest(request => request?.sequence === sequence ? null : request)} onEdit={edit} onCancelParentPicker={() => setParentPicker(null)} parentPicker={parentPicker ? <CardParentPicker embedded card={parentPicker.card} catalog={catalog} pending={pending} onChoose={saveParent} onPromote={promoteParent} onClose={() => setParentPicker(null)} /> : undefined} /> : undefined;
  // Available Shortcuts shows only what works here: card lists, the open deck, the open card (CardPreview is not shown under New Card).
  const shortcutScreens: ShortcutScreen[] = ['app'];
  if (showCards) shortcutScreens.push('cards');
  if (selectedDeck) shortcutScreens.push('deck');
  if (selectedCard && !composer) shortcutScreens.push('card');

  const selectionToolbar = catalog && showCards && selectedCards.length > 0
    ? <SelectionToolbar selectedCards={selectedCards} source={snapshot.source} catalog={catalog} totalShown={orderedCards.length} pending={navigationLocked} writable={writable} onClear={selection.clear} onSelectAll={selection.selectAllShown} onMove={bulkMove} onAddTrack={bulkTrack} onAction={bulkAction} />
    : null;

  const primaryError = !catalog && Boolean(error);
  const primaryLoading = !catalog && !error;
  const fullyEmpty = Boolean(catalog && catalog.spaces.length === 0 && catalog.decks.length === 0 && catalog.cards.length === 0 && catalog.documents.length === 0 && !deckSearchText);
  const homeState = primaryError ? 'error' : primaryLoading ? 'loading' : fullyEmpty ? 'empty' : 'ready';
  const homeToolsDisabled = !catalog || primaryError || fullyEmpty;
  function clearDeckSearch() {
    if (navigationLocked) return;
    setDeckSearch('');
    moveFocus(searchField.current);
  }
  const connectionFailure = Boolean(error && /not responding|не отвечает/iu.test(error));
  // Gallery filters sit in the project row; unknown counts reserve their tracks instead of inventing zeroes.
  const browserNavigation = <fieldset className="catalog-browser-navigation" disabled={navigationLocked || homeToolsDisabled}>
        <nav className="catalog-nav-section" aria-label={t.decks}><span className="catalog-nav-label">{t.decks}</span><button type="button" aria-current={!showCards ? 'page' : undefined} onClick={returnToCatalog}><ReservedGroup align="center">{language => <><Layers size={14} />{text[language].allDecks}<span className="catalog-nav-count" aria-hidden={!catalog || undefined}>{catalog ? number(catalog.decks.length) : '—'}</span></>}</ReservedGroup></button></nav>
        <nav className="catalog-nav-section" aria-label={t.cards}><span className="catalog-nav-label">{t.cards}</span><div><button type="button" aria-current={scope.kind === 'all' && !trackId ? 'page' : undefined} onClick={() => openCardView('all')}><ReservedGroup align="center">{language => <>{text[language].allCards}<span className="catalog-nav-count" aria-hidden={!catalog || undefined}>{catalog ? number(activeCardCount) : '—'}</span></>}</ReservedGroup></button><button type="button" aria-current={scope.kind === 'unassigned' ? 'page' : undefined} onClick={() => openCardView('unassigned')}><ReservedGroup align="center">{language => <>{text[language].unassigned}<span className="catalog-nav-count" aria-hidden={!catalog || undefined}>{catalog ? number(unassignedCount) : '—'}</span></>}</ReservedGroup></button></div></nav>
        <div className="catalog-track-picker"><label htmlFor="catalog-track-view" className="catalog-nav-label">{t.tracks} <span>{t.crossDeckCards}</span></label><div><select className="control-field" id="catalog-track-view" value={trackId} onChange={event => openCardView('all', event.target.value)}><option value="">{t.chooseTrack}</option>{catalog?.tracks.map(track => <option key={track.id} value={track.id}>{track.title + ' · ' + number(lookups.trackCounts.get(track.id) ?? 0)}</option>)}</select>{writable && <Button variant="ghost" size="icon" onClick={event => openCreation({ kind: 'track' }, event.currentTarget)} aria-label={t.createTrack}><Plus size={14} /></Button>}</div></div>
      </fieldset>;
  return <DndContext key={snapshot.source} sensors={transferSensors} collisionDetection={coverCollisions} autoScroll={transferAutoScroll}
    onDragStart={startCardTransfer} onDragEnd={event => void finishCardTransfer(event)} onDragCancel={clearCardTransfer}
    accessibility={{ screenReaderInstructions: { draggable: t.dragInstructions(formatShortcut({ key: 'Space' }).name, formatShortcut({ key: 'ArrowKeys' }).name, formatShortcut({ key: 'Escape' }).name) }, announcements: {
      onDragStart: () => t.dragStart,
      onDragOver: ({ over }) => over ? t.dropTarget(String(over.data.current?.label ?? '')) : t.noDropTarget,
      onDragEnd: ({ over }) => over ? t.dropEnd(String(over.data.current?.label ?? '')) : t.dragCancelled,
      onDragCancel: () => t.dragCancelledUnchanged,
    } }}>
    <CardTransferContext.Provider value={transferContext}>
    <TransferSessionGuard transferring={Boolean(cardTransfer || zoneDrag)} onLost={clearCardTransfer} />
    <section ref={sticky.root} onClickCapture={event => { if (transferBaseline.current || transferClickGuard.blocks()) { event.preventDefault(); event.stopPropagation(); } }} className={'deck-view catalog-view' + (cardTransfer ? ' is-card-transfer-active' : '') + (cardDragPreview ? ' is-card-pointer-transfer' : '') + (selectedDeck ? ' is-deck-open' : '') + (hasPreview ? ' has-preview' : '') + (!selectedDeck && !showCards ? ' deck-gallery page-frame' : '') + (!selectedDeck && showCards ? ' card-scope-view' : '')} data-state={!selectedDeck && !showCards ? homeState : undefined} data-toolbar-sticky={sticky.rendered['data-toolbar-sticky']} data-selection-sticky={sticky.rendered['data-selection-sticky']} style={{ ...sticky.rendered.style, '--left-panel-width': panels.leftPanelWidth + 'px' } as CSSProperties} aria-label={t.projectCatalog}>
    {selectedDeck && catalog && <DeckNeighborRail catalog={catalog} current={selectedDeck} counts={deckCounts} source={snapshot.source} disabled={navigationLocked} baseline={cardTransfer} catalogCards={cards} onOpen={openDeck} />}
    {selectedDeck && catalog ? <header ref={sticky.toolbar} className={'deck-open-toolbar page-head' + (selectionToolbar ? ' is-selection' : '')}>
      <div className="deck-toolbar-content" inert={Boolean(selectionToolbar) || undefined} aria-hidden={selectionToolbar ? true : undefined}><Tooltip.Provider delayDuration={200}>
      <DeckHeaderHint label={t.closeDeck}>
        <Button variant="ghost" size="icon" disabled={navigationLocked} onClick={returnToCatalog} aria-label={t.closeDeck}><X size={17} /></Button>
      </DeckHeaderHint>
      <DeckTypePicker key={selectedDeck.id} deck={selectedDeck} cards={catalog.cards} journeys={catalog.journeys ?? []} pending={navigationLocked} writable={writable} manifestHash={catalog.manifestHash} onChange={(kind, manifestHash) => edit({ action: 'set-deck-kind', deckId: selectedDeck.id, kind, manifestHash })} /><div className="deck-toolbar-title"><h1 className="page-title" tabIndex={-1} title={selectedDeck.title}>{selectedDeck.title}</h1><span className="page-caption"><ReservedText values={{ en: text.en.cardsCount(scopedCards.length), ru: text.ru.cardsCount(scopedCards.length) }} /></span></div>
      <Button variant="ghost" size="icon" className="deck-tools-toggle" aria-label={t.deckTools} aria-expanded={deckToolsOpen} aria-controls="deck-open-tools" disabled={navigationLocked} onClick={() => setDeckToolsOpen(open => !open)}><SlidersHorizontal size={20} /></Button>
      <div id="deck-open-tools" className="deck-open-tools page-tools" data-expanded={deckToolsOpen}>{(selectedDeck.kind === 'asset' || selectedDeck.kind === 'mixed') && <DeckHeaderHint label={t.labelPrepareJourney}>
        <Button variant="ghost" size="sm" className="deck-journey-button action-mint" aria-label={t.labelJourney} disabled={navigationLocked} onPointerEnter={() => preload(journeyResource)} onFocus={() => preload(journeyResource)} onClick={event => openJourney(selectedDeck.id, event.currentTarget)}><ScrollText size={14} /><span>{t.labelJourney}</span></Button>
      </DeckHeaderHint>}
        <Button variant="ghost" size="icon" className="deck-actions-toggle" aria-label={t.deckActions} aria-haspopup="dialog" aria-expanded={Boolean(deckActionsAnchor)} disabled={navigationLocked}
          onClick={event => { setDeckActionsAnchor(deckActionsAnchor ? null : event.currentTarget); setDeckLinkResult(null); }}><Ellipsis size={20} /></Button>
        {deckActionsAnchor && <QuickSettingsPopover anchor={deckActionsAnchor} busy={pending || deletingDeck} onClose={() => setDeckActionsAnchor(null)}><div className="deck-actions-menu">
          <Dialog.Title className="dialog-title">{t.deckActions}</Dialog.Title>
          {writable && <Button data-autofocus variant="ghost" disabled={navigationLocked} onClick={() => { const opener = deckActionsAnchor; setDeckActionsAnchor(null); closeInlinePanels(); openCreation({ kind: 'deck', deckId: selectedDeck.id, editing: true }, opener); }} aria-label={t.deckSettings}><Pencil size={16} />{t.deckSettings}</Button>}
          <Button variant="ghost" size="icon" aria-pressed={watchingDeck}
            disabled={!writable || navigationLocked || !currentMember} onClick={() => void toggleDeckWatch()} title={watchHint}><Eye size={16} />{watchingDeck ? t.unwatch : t.watch}</Button>
          <Button variant="ghost" disabled={!writable || navigationLocked || !onImportCsv} onClick={() => { setDeckActionsAnchor(null); onImportCsv?.(selectedDeck.id); }} aria-label={t.importCsv}><Inbox size={16} />{t.importCsv}</Button>
        <DeckAutomation draftKey={JSON.stringify([catalog.rootIdentity, snapshot.source, selectedDeck.id])} deck={selectedDeck} members={members} tagNames={(catalog.projectTags ?? []).map(tag => tag.name)} projectTags={catalog.projectTags} cards={catalog.cards}
          manifestHash={catalog.manifestHash} pending={navigationLocked} writable={writable} onSave={saveDeckAutomation} />
        <DeckGuardians deck={selectedDeck} members={members} manifestHash={catalog.manifestHash}
          pending={navigationLocked} writable={writable} onSave={saveDeckGuardians} />
          <Button variant="ghost" onClick={() => void copyDeckLink()}><Copy size={16} />{t.copyDeckLink}</Button>
          {deckLinkResult && <p className="deck-actions-feedback" role={deckLinkResult === 'deckLinkFailed' ? 'alert' : 'status'}>{t[deckLinkResult]}</p>}
          <Button type="button" variant="ghost" className="deck-archive-toggle" aria-pressed={includeShelved} disabled={navigationLocked} onClick={() => setIncludeShelved(value => !value)}><Archive size={16} />{t.labelArchiveTrash}</Button>
          <DropdownMenu.Root open={deleteConfirmOpen} onOpenChange={next => { if (!deletingDeck) { setDeleteError(null); setDeleteConfirmOpen(next); } }}>
            <DropdownMenu.Trigger asChild>
              <Button variant="ghost" className="deck-delete-toggle" disabled={!writable || navigationLocked} aria-label={t.deleteDeck}><Trash2 size={16} />{t.deleteDeck}</Button>
            </DropdownMenu.Trigger>
            <DropdownMenu.Portal>
               <DropdownMenu.Content className="deck-settings-menu deck-delete-menu dialog-panel" align="start" sideOffset={8} collisionPadding={12}>
                <DropdownMenu.Label className="deck-settings-heading">{t.labelDeleteDeck}</DropdownMenu.Label>
                 <p className="deck-settings-note">{deleteBlocked ? t.deleteBlocked(selectedDeck.title) : t.deleteDeckConfirm(selectedDeck.title, lookups.deckCounts.get(selectedDeck.id) ?? 0)}
                   {journeysToRemove.length > 0 && <> {t.removeJourneys(journeysToRemove)}</>}
                   {journeysToRetarget.length > 0 && <> {t.retargetJourneys(journeysToRetarget)}</>}
                 </p>
                 {deleteError && <p className="deck-settings-error" role="alert">{deleteError}</p>}
                 <div className="deck-settings-actions">
                   <Button ref={closeDelete} type="button" size="sm" variant="ghost" disabled={deletingDeck} onClick={() => setDeleteConfirmOpen(false)}>{deleteBlocked || deleteError ? t.close : t.cancel}</Button>
                   {!deleteBlocked && !deleteError && <Button type="button" size="sm" className="destructive" disabled={deletingDeck || navigationLocked || !writable} onClick={() => void confirmDeckDelete()}>{deletingDeck && <LoaderCircle size={13} className="spin" />}{t.delete}</Button>}
                </div>
              </DropdownMenu.Content>
            </DropdownMenu.Portal>
          </DropdownMenu.Root>
        </div></QuickSettingsPopover>}
        <DeckHeaderHint label={mineOnly ? t.showAllCards : t.showMyCards}>
          <Button variant="outline" size="sm" className="deck-mine-toggle" aria-pressed={mineOnly} disabled={navigationLocked} onClick={() => setMineOnly(value => !value)}><ReservedText values={{ en: text.en.labelMyCards, ru: text.ru.labelMyCards }} /></Button>
        </DeckHeaderHint>
        <CatalogSearch toolbar inputRef={searchField} label={t.searchCards(searchScope)} value={search} onChange={setSearch} disabled={navigationLocked} placeholder={t.searchDeck} />
      </div>
      </Tooltip.Provider></div>
      {selectionToolbar && <div className="deck-selection-slot">{selectionToolbar}</div>}
    </header> : <header className={!showCards ? 'deck-heading catalog-heading deck-gallery-header' : 'page-head card-scope-header'}>{!showCards ? <div className="deck-gallery-project"><div className="deck-gallery-title"><div className="deck-gallery-name"><h1>{snapshot.projectName}</h1>{writable && <ReservedSlot reserveClassName="action-mint" reserve={language => <><Plus size={16} aria-hidden="true" /><span>{text[language].labelCreateSpace}</span></>}><button ref={createSpaceButton} type="button" className="deck-gallery-add action-mint" onClick={event => openCreation({ kind: 'space' }, event.currentTarget)} disabled={navigationLocked || !catalog} aria-label={t.labelCreateSpace}><Plus size={16} aria-hidden="true" /><span>{t.labelCreateSpace}</span></button></ReservedSlot>}</div>
      {primaryLoading ? <p className="catalog-source is-loading" role="status" aria-live="polite" aria-atomic="true"><Layers size={12} aria-hidden="true" /><span>{t.loadingCatalog}</span></p>
        : primaryError ? <p className="catalog-source is-resolution">{t.errorCaption}</p>
        : catalog && (catalog.documents.length > 0 || catalog.cards.length > 0 || catalog.decks.length > 0) ? <CatalogSourceLine documents={catalog.documents.length} kinds={lookups.kindCounts} warnings={catalog.warnings.length} warningsOpen={sourceWarningsOpen} onToggleWarnings={() => setSourceWarningsOpen(open => !open)} />
        : <p className="catalog-source is-resolution">{t.emptyCaption}</p>}</div></div> :<div className="page-head-main"><div className="page-title-block"><h1 className="page-title">{selectedTrack ? title : <ReservedText values={{ en: text.en[titleKey], ru: text.ru[titleKey] }} />}</h1><p className="page-caption"><span>{snapshot.projectName}</span>{catalog && <><span className="dot-separator" aria-hidden="true">·</span><span><span className="page-number">{number(scopedCards.length)}</span> <ReservedText values={{ en: text.en.cardWord(scopedCards.length), ru: text.ru.cardWord(scopedCards.length) }} /></span></>}</p></div></div>}<div className={!showCards ? 'catalog-heading-actions' : 'page-tools'} aria-disabled={!showCards && homeToolsDisabled ? 'true' : undefined}>{loading && catalog && <span className="visually-hidden" role="status">{t.updating}</span>}
      {/* 2026-11-13: a background locale refresh reuses the search icon slot instead of adding a wrapping status row. */}
      {!showCards && <div className="deck-gallery-search"><CatalogSearch inputRef={searchField} label={t.deckSearchLabel} value={deckSearch} onChange={setDeckSearch} placeholder={t.searchDecks}
        disabled={navigationLocked || homeToolsDisabled} loading={loading && Boolean(catalog)} clear={{ label: t.clearDeckSearch, title: t.clearSearch, onClick: clearDeckSearch }} count={catalog && deckSearchText && visibleDecks.length > 0 ? t.deckMatches(visibleDecks.length, catalog.decks.length) : undefined} />{catalog && !deckSearchText && <span role="status" className="visually-hidden">{t.deckResults(visibleDecks.length, catalog.decks.length)}</span>}</div>}
      {showCards && catalog && <div className="deck-gallery-search"><CatalogSearch inputRef={searchField} label={t.searchCards(searchScope)} value={search} onChange={setSearch} placeholder={t.searchScopeCards}
        disabled={navigationLocked} loading={loading} clear={{ label: t.clearSearch, title: t.clearSearch, onClick: () => { setSearch(''); moveFocus(searchField.current); } }} /></div>}
      {browserNavigation}</div></header>}

    {/* 2026-11-13: one pulse instance stays mounted behind card views, so returning home neither refetches nor remeasures it. */}
    {catalog && !fullyEmpty && <div className="deck-gallery-pulse" hidden={showCards}><InitialScreenPart><ProjectPulseStrip key={`${snapshot.source}:${catalog.rootIdentity}`} source={snapshot.source} rootIdentity={catalog.rootIdentity} refreshKey={catalog.indexedAt} members={catalog.members ?? []} disabled={navigationLocked} onInitialReady={showCards ? undefined : onInitialReady}
      onInProgress={() => openPulseCards('started')} onReview={() => openPulseCards('review')}
      onWithoutDeck={() => { openCardView('unassigned'); setIncludeShelved(false); pulseReturnFocus.current = 'unassigned'; }}
      onRun={id => { if (!navigationLocked) navigateToPlanning(snapshot.source, catalog.rootIdentity, { kind: 'run', id }); }} /></InitialScreenPart></div>}
    {!showCards && <GalleryBody loading={primaryLoading}>
      {catalog && error && <div className="catalog-error" role="alert"><span>{error}</span><Button variant="outline" size="sm" disabled={loading || pending} onClick={() => void refresh()}>{t.refresh}</Button></div>}
      {warning && <div className="catalog-notice catalog-saved-warning" role="status"><span>{warning}</span><Button variant="outline" size="sm" disabled={loading || pending} onClick={() => void refresh()}>{t.refresh}</Button><Button variant="ghost" size="icon" aria-label={t.dismissSaveNotice} onClick={dismissWarning}><X size={15} /></Button></div>}
      <ErrorState variant="recovery" message={!catalog ? error : null} pending={loading} onRetry={refresh}
        title={t.errorTitle} help={connectionFailure ? t.errorHelp : t.errorHelpOther} details={error ?? undefined} detailsLabel={t.details} retryLabel={t.retry} retryingLabel={t.retrying} />
      {primaryLoading && <GalleryLoading source={snapshot.source} />}
    {catalog && <>
      {catalog.warnings.length > 0 && <ul id="catalog-source-warnings" className="catalog-warnings" aria-label={t.sourceWarnings(catalog.warnings.length)} hidden={!sourceWarningsOpen}>{catalog.warnings.map((item, index) => <li key={index}>{item}</li>)}</ul>}
      {fullyEmpty ? <section className="catalog-space gallery-resolution"><EmptyState variant="first-run" art="first-card" title={t.emptyTitle}
        message={writable ? t.emptyHelp : t.emptyReadOnlyHelp} primary action={writable && onStartFromTemplate ? { label: t.startTemplate, icon: <Layers size={16} aria-hidden="true" />, disabled: navigationLocked, onClick: onStartFromTemplate } : undefined} /></section> : <>
         {deckSearchText && (visibleDecks.length > 0
           // 2026-11-29: the count shows inside the search field; a visible line here pushed every space down as typing began.
           ? <p className="visually-hidden" role="status">{t.foundDecks(visibleDecks.length, catalog.decks.length)}</p>
           : <EmptyState variant="filtered" art="no-results" title={t.foundDecks(0, catalog.decks.length)} message={t.deckSearchHelp} onReset={clearDeckSearch} />)}
      </>}
    </>}
    </GalleryBody>}
    {showCards && <ErrorState variant="recovery" message={catalog ? null : error} pending={loading} onRetry={refresh}
      title={t.errorTitle} help={connectionFailure ? t.errorHelp : t.scopeReadHelp} detailsLabel={t.details} retryLabel={t.retry} retryingLabel={t.retrying} />}
    {showCards && catalog && error && <div className="catalog-error" role="alert"><span>{error}</span><Button variant="outline" size="sm" disabled={loading || pending} onClick={() => void refresh()}>{t.refresh}</Button></div>}
    {showCards && warning && <div className="catalog-notice catalog-saved-warning" role="status"><span>{warning}</span><Button variant="outline" size="sm" disabled={loading || pending} onClick={() => void refresh()}>{t.refresh}</Button><Button variant="ghost" size="icon" aria-label={t.dismissSaveNotice} onClick={dismissWarning}><X size={15} /></Button></div>}
    {catalog && <>
      {selectedTrack && !selectedDeck && <div className="catalog-track-context"><Route size={16} /><div><strong>{selectedTrack.title}</strong>{selectedTrack.description && <p>{selectedTrack.description}</p>}<span>{t.trackProgress(trackProgress?.accepted ?? 0, trackProgress?.total ?? 0)}</span></div><Button variant="ghost" size="sm" disabled={navigationLocked} onClick={() => openCardView('all')}>{t.leaveTrack}</Button></div>}

      <HeldLayer>{creation && <CatalogForm key={creation.kind + ':' + (creation.spaceId ?? '') + ':' + (creation.deckId ?? '')} creation={creation} catalog={catalog} source={snapshot.source} disabled={!writable || pending} pending={pending} onCancel={closeCreation} onSaved={closeCreation} onSubmit={editCreation} error={error} onDirtyChange={setCreationDirty} dirty={creationDirty} opener={creationOpener} />}</HeldLayer>
      <HeldLayer>{journeyDeckId && catalog.decks.some(deck => deck.id === journeyDeckId) && <LazySection mode="dialog" onClose={closeJourney}><JourneyTemplatePanel key={journeyDeckId} catalog={catalog} deck={catalog.decks.find(deck => deck.id === journeyDeckId)!} source={snapshot.source} initialJourneyId={requestedJourneyId} writable={writable} pending={pending} onEdit={edit} onClose={closeJourney} onRestoreFocus={restoreJourneyFocus} /></LazySection>}</HeldLayer>
      {/* 2026-11-06: the notice serves files that exist without a catalog; a first-run folder has nothing to report. */}
      {!showCards && !fullyEmpty && !catalog.configured && catalog.documents.length > 0 && <p className="catalog-notice">{t.notConfigured}</p>}
      {!showCards && !fullyEmpty && <InitialScreenPart><CatalogSpaces key={`${snapshot.source}:${catalog.rootIdentity}`} catalog={catalog} deckCounts={deckCounts} visibleDecks={visibleDecks} filtering={Boolean(deckSearchText)} source={snapshot.source} writable={writable} disabled={navigationLocked} error={error} onDeleted={setDeletedSpace} collapsed={collapsedSpaces} onToggle={toggleSpace} onOpen={openDeck} onForm={openCreation} onEdit={edit} /></InitialScreenPart>}

      {!selectedDeck && selectionToolbar && <div ref={sticky.selection} className="catalog-selection-dock">{selectionToolbar}</div>}
      {showCards && entrance.part === 'shell' && <div className="catalog-workbench has-action-rail" />}
      {showCards && entrance.part !== 'shell' && <div className="catalog-workbench has-action-rail">
        <Tooltip.Provider delayDuration={200}><nav className="deck-action-rail" aria-label={selectedDeck ? t.deckActions : t.scopeActions}>
          <ReaderFitAnchor />
          {writable && selectedDeck && <DeckHeaderHint side="right" label={t.labelAddCard} combo={{ key: 'KeyN' }}><Button variant="outline" size="icon" aria-label={t.labelNewCard} disabled={navigationLocked} onPointerEnter={prepareComposer} onFocus={prepareComposer} onClick={() => newCard()}><Plus size={20} /></Button></DeckHeaderHint>}
          {selectedDeck && <DeckHeaderHint side="right" label={t.showInfoSidebar}><Button variant="outline" size="icon" data-deck-panel="info" aria-label={t.labelInfo} aria-pressed={activeDeckPanel === 'info'} disabled={navigationLocked} onClick={() => showDeckPanel('info')}><Info size={20} /></Button></DeckHeaderHint>}
          <DeckHeaderHint side="right" label={t.labelOpenOrderPanel} combo={{ key: 'KeyO', modifiers: ['shift'] }} note={orderDiffersFromDefault ? t.customOrderHint : undefined}><Button ref={orderingButton} variant="outline" size="icon" aria-label={t.labelOrdering} aria-pressed={activeDeckPanel === 'ordering'} disabled={navigationLocked} onClick={() => showDeckPanel('ordering')}><ArrowDownUp size={20} /></Button></DeckHeaderHint>
          <DeckHeaderHint side="right" label={t.showTags} combo={{ key: 'KeyT', modifiers: ['shift'] }}><Button ref={tagsButton} variant="outline" size="icon" aria-label={t.labelTags} aria-pressed={activeDeckPanel === 'tags'} disabled={navigationLocked} onClick={() => showDeckPanel('tags')}><Hash size={20} /></Button></DeckHeaderHint>
          {selectedDeck && <DeckHeaderHint side="right" label={t.labelActivity}><Button variant="outline" size="icon" data-deck-panel="activity" aria-label={t.labelActivity} aria-pressed={activeDeckPanel === 'activity'} disabled={navigationLocked} onClick={() => showDeckPanel('activity')}><History size={20} /></Button></DeckHeaderHint>}
        </nav></Tooltip.Provider>
        <div className={'catalog-content-layout' + (hasPreview ? ' has-preview' : '') + (landing ? ' is-landing' : '') + (showSummary ? (narrowPanel ? ' has-narrow-panel' : ' has-summary') : '')} style={selectedCard && readerFit.current ? { '--preview-height': readerFit.current } as CSSProperties : undefined}>
        <div className="catalog-preview-slot" hidden={!hasPreview}><LazySection mode="panel" active={hasPreview} resetKey={composer ? 'composer' : selectedCard?.id} onClose={composer ? closeComposer : () => closeCard()}>{composer ? <CardComposer key={snapshot.source + ':new:' + composer.deckId + ':' + composer.parentId + ':' + composer.zoneId} catalog={catalog} snapshot={snapshot} initialDeckId={composer.deckId} initialParentId={composer.parentId} initialPriority={composer.priority} initialZoneId={composer.zoneId} pending={pending} onEdit={edit} onClose={closeComposer} onCreated={cardCreated} onDirtyChange={setMembershipDirty} /> : selectedCard && <CardPreview key={snapshot.source} card={selectedCard} catalog={catalog} lookups={lookups} handPositions={handPositions} snapshot={snapshot} writable={writable && lookups.cardById.has(selectedCard.id)} pending={pending || familyDirty} onClose={() => closeCard()} onSelect={openCard}
          entrance={familyStep} initialHeight={readerFit.current} beforeSwitch={beforeReaderSwitch} onOpenSubCard={card => openHeroSubCard(card, 'journey')} onReturnToHero={returnHero ? () => { returnToHero(); } : undefined}
          reviewRequest={reviewRequest?.cardId === selectedCard.id ? reviewRequest : undefined}
          onReviewRequestHandled={sequence => setReviewRequest(request => request?.sequence === sequence ? null : request)}
          onCancelEdit={!showFamily && lastOpenedButton.current?.isConnected ? restoreCardFocus : undefined}
          onEdit={edit} onDirtyChange={setMembershipDirty} onShowTagCards={name => { openCardView('all'); setTagFilter(name); }} onOpenDeck={selectedCard.deckId && selectedCard.deckId !== deckScopeId ? () => showCardInDeck(selectedCard.id, selectedCard.deckId!) : undefined} onManageJourney={selectedCard.deckId ? opener => openJourney(selectedCard.deckId!, opener) : undefined} familyPanel={familyPanel} onShowFamily={() => { if (navigationLocked) return; setFamilyVisible(true); }} onToggleFamily={() => { if (navigationLocked) return; if (showFamily) resetFamilyContext(); else setFamilyVisible(true); }} />}</LazySection></div>{hasPreview ? <PanelResize label={t.leftPanelWidth} value={panels.leftPanelWidth} minimum={420} maximum={800} direction={1} onChange={panels.setLeftPanelWidth} /> : <>{showSummary && (narrowPanel ? <WorkbenchPanel className="deck-summary deck-narrow-panel">{activeDeckPanel === 'ordering'
          ? <CardOrdering value={ordering} onChange={changeOrdering} disabled={navigationLocked} inDeck={Boolean(selectedDeck)} hideEmpty={hideEmptyZones} onHideEmpty={setHideEmptyZones} view={resolvedView} onViewChange={setCardView}
            defaultView={selectedDeck ? { canReset: orderingChoice !== null && orderDiffersFromDefault, canSave: writable && orderDiffersFromDefault, onReset: resetOrdering, onSave: () => void saveDefaultOrdering() } : undefined} />
          : <DeckTagsPanel cards={tagPickCards} projectTags={catalog.projectTags} pick={tagPick} active={tagPickActive} selectedCount={selection.selectedIds.size} disabled={navigationLocked} onPick={pickTags} />}</WorkbenchPanel>
          : selectedDeck && <>{widePanel}<PanelResize label={t.leftPanelWidth} value={panels.leftPanelWidth} minimum={420} maximum={800} direction={1} onChange={panels.setLeftPanelWidth} /></>)}</>}
        <div className="catalog-results" ref={attachResults} role="region" aria-label={t.cards} tabIndex={-1} onPointerEnter={() => preload(previewResource)} onFocus={() => preload(previewResource)}>
          <div className="catalog-results-body">
          <CardFilterBar filters={activeFilters} shown={visibleCards.length} total={scopedCards.length} disabled={navigationLocked}
            onClear={clearCardFilters} onEmptyFocus={focusCardSearch} />
          {visibleCards.length === 0 && (!manualOrdering || emptyDeck || filteredEmpty) && (emptyDeck && selectedDeck
            ? <EmptyState variant="first-run" className="deck-empty" art="first-card" title={t.emptyDeckTitle} message={writable ? t.emptyDeckHelp : undefined} primary
              action={writable ? { label: t.labelNewCard, onClick: () => newCard(), disabled: navigationLocked } : undefined} />
            : listEmpty ?? <EmptyState compact className="catalog-empty" message={cardsEmptyText} />)}
          {!filteredEmpty && (resolvedView === 'table'
            ? <CatalogTable groups={shownGroups} transfer={cardTransfer} pointerDrag={Boolean(cardDragPreview)} lookups={lookups} members={members} tagDefinitions={catalog.projectTags} catalog={catalog} currentMemberId={currentMember?.id} handPositions={handPositions} openedId={selectedCard?.id} selectedIds={selection.selectedIds} disabled={draftLocked} onOpen={activateCard} onFamilyOpen={openCard} onToggle={selection.toggle} onToggleGroup={selection.toggleGroup} onFilterGroup={filterGroup} onCreateGroup={writable ? createGroupCard : undefined} laneOf={laneOfGroup} zoneOf={zoneControlsOf} zoneDrag={zoneDrag} manualDrop={manualDrop} />
            : <>
              {shownGroups.map(group => <CatalogCardGroupSection key={group.key} group={group} pointerDrag={Boolean(cardDragPreview)} baseline={cardTransfer} lane={laneOfGroup(group)} zoneDrag={zoneDrag} catalogCards={cards}>
                {group.key !== 'all' && <CardGroupHeading group={group} tagDefinitions={catalog.projectTags} lookups={lookups} selectedIds={selection.selectedIds} disabled={navigationLocked} onToggleGroup={selection.toggleGroup} onFilter={filterGroup} onCreate={writable ? () => createGroupCard(group) : undefined} zone={zoneControlsOf(group)} />}
                <VirtualCardGrid cards={group.cards} enabled={orderedCards.length >= 50} pinnedIds={pinnedTileIds} fill={reserveTiles ? entrance.fill : undefined} onReserved={entrance.requestFill}>{(card, reserved) => reserved ? <div style={{ height: 'var(--tile-height)' }} /> : <ManualCardDrop key={card.id} cardId={card.id} enabled={manualDrop} deckId={scope.kind === 'deck' ? scope.id : ''} zoneId={zoneIdOfGroup(group)}>
                  <CatalogCardTile {...tileData!(card)} currentMemberId={currentMember?.id} calendarDay={calendarDay} selected={selectedCard?.id === card.id} checked={selection.selectedIds.has(card.id)} selectionActive={selection.selectedIds.size > 0} disabled={draftLocked} onToggle={toggleTile} onOpen={activateTile} onFamilyOpen={openTileFamily}
                    onQuickSettings={writable && !navigationLocked && !cardTransfer && !showFamily ? openTileQuickSettings : undefined} />
                </ManualCardDrop>}</VirtualCardGrid>
              </CatalogCardGroupSection>)}
            </>)}
          {manualOrdering && !filteredEmpty && writable && <AddZoneControl disabled={navigationLocked || pending} onAdd={addZone} />}
          </div>
        </div>
        {!showFamily && <DeckHoveredCardActions ref={hoveredCardActions} key={selectionKey} root={resultsRoot} catalog={catalog} lookups={lookups} snapshot={snapshot} writable={writable} locked={navigationLocked || Boolean(cardTransfer)} onEdit={edit} onSelect={selection.toggle} onOpenReview={openReview} />}
      </div></div>}
      <HeldLayer>{attachmentHeroId && lookups.cardById.get(attachmentHeroId) && <AttachSubCards key={attachmentHeroId} hero={lookups.cardById.get(attachmentHeroId)!} catalog={catalog} writable={writable} pending={pending} onAttach={attachCards} onClose={() => setAttachmentHeroId(null)} />}</HeldLayer>
    </>}
    {catalog && <CardTransferDock baseline={cardTransfer} catalog={catalog} source={snapshot.source} groups={dragGroups} laneOf={laneOfGroup} pointerDrag={Boolean(cardDragPreview)} />}
    {cardTransfer && cardDragPreview && catalog && <CardDragTabs baseline={cardTransfer} catalog={catalog} memberLabel={currentMember?.label} />}
    {dropDeckPicker && catalog && <CardDropDeckPicker baseline={dropDeckPicker} catalog={catalog} onClose={() => setDropDeckPicker(null)} onChoose={deck => {
      if (deck && cardTransferTargetIssue(dropDeckPicker, deck, cards) === 'confirm-promotion') {
        setDropDeckPicker(null);
        setDropHeroPromotion({ baseline: dropDeckPicker, deck });
        return;
      }
      const request = cardTransferRequest(dropDeckPicker, deck, cards);
      if (request) { const ownsSelection = dropDeckPicker.ownsSelection; setDropDeckPicker(null); void moveCardsToDeck(request, ownsSelection); }
    }} />}
    <HeldLayer>{dropHeroPromotion && <CardHeroPromotionConfirmation deckTitle={dropHeroPromotion.deck.title} busy={pending}
      onConfirm={() => { void promoteDroppedCard(); }} onCancel={() => setDropHeroPromotion(null)} />}</HeldLayer>
    <ShortcutsHelp screens={shortcutScreens} writable={writable} />
  </section>
  <DragOverlay dropAnimation={null} adjustScale={false} style={{ pointerEvents: 'none' }}>{cardTransfer && cardDragPreview && <CardDragFace preview={cardDragPreview} count={cardTransfer.cards.length} />}{cardTransfer && !cardDragPreview && <div className="card-transfer-overlay"><Layers size={14} /><strong>{cardTransfer.cards[0].title}</strong>{cardTransfer.cards.length > 1 && <span className="card-transfer-overlay-count">+{cardTransfer.cards.length - 1}</span>}</div>}{zoneDrag && <div className="card-transfer-overlay"><GripVertical size={14} /><strong>{currentZones().find(zone => zone.id === zoneDrag)?.title ?? t.zone}</strong></div>}</DragOverlay>
  </CardTransferContext.Provider></DndContext>;
}

function useCoverCollisions(dragging: boolean) {
  const cache = useMemo(() => {
    const rects = new Map<Element, DOMRect>();
    let frame = 0;
    const clear = () => { cancelAnimationFrame(frame); frame = 0; rects.clear(); };
    const railRect = (rail: Element) => {
      const saved = rects.get(rail);
      if (saved) return saved;
      const box = rail.getBoundingClientRect(); rects.set(rail, box);
      if (!frame) frame = requestAnimationFrame(clear);
      return box;
    };
    const detect: CollisionDetection = args => coverHits(args, railRect);
    return { clear, detect };
  }, []);
  useLayoutEffect(() => {
    if (dragging) {
      window.addEventListener('scroll', cache.clear, true);
      window.addEventListener('resize', cache.clear);
    }
    return () => { cache.clear(); window.removeEventListener('scroll', cache.clear, true); window.removeEventListener('resize', cache.clear); };
  }, [cache, dragging]);
  return cache.detect;
}

function coverHits(arguments_: Parameters<CollisionDetection>[0], railRect: (rail: Element) => DOMRect) {
  // A pointer outside a drop zone has no target; overlay overlap must not choose a neighbor (2026-11-03).
  const coordinates = arguments_.pointerCoordinates ?? { x: arguments_.collisionRect.left + arguments_.collisionRect.width / 2, y: arguments_.collisionRect.top + arguments_.collisionRect.height / 2 };
  let candidates = pointerWithin({ ...arguments_, pointerCoordinates: coordinates });
  const dataOf = (id: unknown) => arguments_.droppableContainers.find(container => container.id === id)?.data.current;
  if (arguments_.pointerCoordinates) candidates = candidates.filter(hit => {
    const container = arguments_.droppableContainers.find(candidate => candidate.id === hit.id);
    const rail = container?.node.current?.closest('.deck-neighbor-rail');
    if (!rail) return true;
    const rectangle = railRect(rail);
    return coordinates.x >= rectangle.left && coordinates.x <= rectangle.right && coordinates.y >= rectangle.top && coordinates.y <= rectangle.bottom;
  });
  // 2026-11-05: clipped rows keep full DnD rectangles; only the visible menu/panel viewport can accept them.
  for (const surface of ['card-deck-menu', 'card-group-panel', 'card-deck-dock']) {
    if (candidates.some(hit => dataOf(hit.id)?.surface === surface && dataOf(hit.id)?.operation === 'card-drop-blocker')) continue;
    candidates = candidates.filter(hit => dataOf(hit.id)?.surface !== surface);
  }
  // 2026-11-05: opaque panels intercept drops even on disabled rows and padding; the cards behind them are not targets.
  for (const surface of ['card-drop-mode', 'card-navigation', 'card-deck-menu', 'card-group-panel', 'card-deck-dock']) {
    const hits = candidates.filter(hit => dataOf(hit.id)?.surface === surface);
    if (!hits.length) continue;
    const targets = hits.filter(hit => dataOf(hit.id)?.operation !== 'card-drop-blocker');
    return targets.length ? targets : hits;
  }
  // The card/row under the pointer is a more precise Manual Order target than its surrounding Zone.
  const insertions = candidates.filter(hit => dataOf(hit.id)?.operation === 'card-zone' && dataOf(hit.id)?.beforeCardId);
  if (insertions.length) return insertions;
  const kindOf = (id: unknown) => dataOf(id)?.kind;
  // Most specific first: a deck tile, then the end-of-space tile, then the space itself.
  for (const kind of ['deck', 'end']) { const hits = candidates.filter(hit => kindOf(hit.id) === kind); if (hits.length) return hits; }
  return candidates;
}

const coverKeyboardCoordinates: KeyboardCoordinateGetter = (event, { currentCoordinates, context }) => {
  if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.code) || !context.collisionRect) return;
  event.preventDefault();
  const rectangle = context.collisionRect;
  const center = { x: rectangle.left + rectangle.width / 2, y: rectangle.top + rectangle.height / 2 };
  const containers = context.droppableContainers.getEnabled().filter(container => { const rect = context.droppableRects.get(container.id); return container.data.current?.operation !== 'card-drop-blocker' && rect && rect.width > 0 && rect.height > 0; });
  const candidates = containers.filter(container => container.id !== context.over?.id && (container.data.current?.kind === 'deck' || !containers.some(other => other.data.current?.kind === 'deck' && other.data.current?.spaceId === container.data.current?.spaceId))).map(container => {
    const rect = context.droppableRects.get(container.id)!;
    const position = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
    return { position, horizontal: position.x - center.x, vertical: position.y - center.y };
  }).filter(candidate => {
    if (event.code === 'ArrowRight') return candidate.horizontal > 1;
    if (event.code === 'ArrowLeft') return candidate.horizontal < -1;
    if (event.code === 'ArrowDown') return candidate.vertical > 1;
    return candidate.vertical < -1;
  });
  const horizontal = event.code === 'ArrowLeft' || event.code === 'ArrowRight';
  candidates.sort((first, second) => {
    const score = (candidate: typeof first) => horizontal ? Math.abs(candidate.horizontal) + Math.abs(candidate.vertical) * 3 : Math.abs(candidate.vertical) + Math.abs(candidate.horizontal) * 3;
    return score(first) - score(second);
  });
  const target = candidates[0]?.position;
  return target ? { x: currentCoordinates.x + target.x - center.x, y: currentCoordinates.y + target.y - center.y } : undefined;
};

// Deck order on the main screen: spaceId -> deck ids, in the order the tiles are shown.
type DeckLayout = Record<string, string[]>;

function deckLayoutOf(spaces: CatalogSpace[], decks: CatalogDeck[]): DeckLayout {
  const layout: DeckLayout = Object.fromEntries(spaces.map(space => [space.id, [] as string[]]));
  for (const deck of decks) (layout[deck.spaceId] ??= []).push(deck.id);
  return layout;
}

function spaceOfDeck(layout: DeckLayout, deckId: string): string | undefined {
  return Object.keys(layout).find(spaceId => layout[spaceId].includes(deckId));
}

type DeckDestination = { spaceId: string; beforeDeckId: string | null };

function deckDestination(layout: DeckLayout, deckId: string): DeckDestination | null {
  const spaceId = spaceOfDeck(layout, deckId);
  if (!spaceId) return null;
  const items = layout[spaceId];
  return { spaceId, beforeDeckId: items[items.indexOf(deckId) + 1] ?? null };
}

// 2026-11-18: the insertion gap, spoken destination and write must agree, including the end of an empty space.
function projectedDeckLayout(layout: DeckLayout, { active, over }: Pick<DragOverEvent, 'active' | 'over'>): DeckLayout | null {
  if (!over) return null;
  const id = String(active.id);
  const from = spaceOfDeck(layout, id);
  const targetId = String(over.id);
  const onDeck = over.data.current?.kind === 'deck';
  const to = onDeck ? spaceOfDeck(layout, targetId) : over.data.current?.spaceId;
  if (!from || !to || !layout[to]) return null;
  const items = layout[to];
  if (from === to) {
    if (onDeck) return id === targetId ? layout : { ...layout, [to]: arrayMove(items, items.indexOf(id), items.indexOf(targetId)) };
    if (over.data.current?.kind !== 'end' || items.at(-1) === id) return layout;
  }
  const rest = items.filter(item => item !== id);
  const moving = active.rect.current.translated;
  const after = moving && moving.left + moving.width / 2 > over.rect.left + over.rect.width / 2;
  const index = onDeck ? rest.indexOf(targetId) + (after ? 1 : 0) : rest.length;
  return { ...layout, [from]: layout[from].filter(item => item !== id), [to]: [...rest.slice(0, index), id, ...rest.slice(index)] };
}

// 2026-11-04: hit-testing shifted tiles made the insertion gap jump between targets. @dnd-kit/sortable uses transforms,
// while targeting uses the nearest resting tile center within the space under the pointer to keep the gap stable.
const deckSortCollisions: CollisionDetection = arguments_ => {
  const pointer = arguments_.pointerCoordinates;
  const kindOf = (container: { data: { current?: { kind?: unknown } } }) => container.data.current?.kind;
  // 2026-11-06: the keyboard sensor moves the collision rectangle without a pointer; a surrounding space is not a tile.
  if (!pointer) return closestCenter({ ...arguments_, droppableContainers: arguments_.droppableContainers.filter(container => kindOf(container) === 'deck' || kindOf(container) === 'end') });
  const under = pointerWithin({ ...arguments_, droppableContainers: arguments_.droppableContainers.filter(container => kindOf(container) === 'space' || kindOf(container) === 'end') });
  const end = under.find(hit => arguments_.droppableContainers.find(container => container.id === hit.id)?.data.current?.kind === 'end');
  if (end) return [end];
  const space = under[0] ? arguments_.droppableContainers.find(container => container.id === under[0].id)?.data.current?.spaceId : undefined;
  if (space === undefined) return [];
  const scored = arguments_.droppableContainers.flatMap(container => {
    if (kindOf(container) !== 'deck' || container.data.current?.spaceId !== space) return [];
    const rect = arguments_.droppableRects.get(container.id);
    if (!rect) return [];
    const value = Math.hypot(rect.left + rect.width / 2 - pointer.x, rect.top + rect.height / 2 - pointer.y);
    return [{ id: container.id, data: { droppableContainer: container, value } }];
  }).sort((first, second) => first.data.value - second.data.value);
  return scored.length ? [scored[0]] : under.slice(0, 1);
};

function CatalogSpaces({ catalog, deckCounts, visibleDecks, filtering, source, writable, disabled, error, onDeleted, collapsed, onToggle, onOpen, onForm, onEdit }: { catalog: CatalogView; deckCounts: Map<string | null, DeckCardCounts>; visibleDecks: CatalogDeck[]; filtering: boolean; source: WorkspaceSnapshot['source']; writable: boolean; disabled: boolean; error: string | null; onDeleted: (space: { id: string; index: number }) => void; collapsed: ReadonlySet<string>; onToggle: (id: string) => void; onOpen: (deck: CatalogDeck) => void; onForm: (form: Creation, opener?: HTMLElement) => void; onEdit: CatalogEditor }) {
  const t = useText(text);
  const [deletion, setDeletion] = useState<{ spaceId: string; manifestHash: string; optionsHash?: string } | null>(null);
  const [deleteFailed, setDeleteFailed] = useState(false);
  const deleting = useRef(false);
  const deletionPanel = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (deleteFailed && !disabled) moveFocus(deletionPanel.current?.querySelector<HTMLButtonElement>('.confirm-strip-confirm'), { preventScroll: true });
  }, [deleteFailed, disabled]);
  useEffect(() => {
    if (deletion && !deleting.current && !catalog.spaces.some(space => space.id === deletion.spaceId)) setDeletion(null);
  }, [deletion, catalog.spaces]);
  function cancelSpaceDelete() { if (!deleting.current) { setDeletion(null); setDeleteFailed(false); } }
  async function confirmSpaceDelete() {
    if (!deletion || disabled || !writable || deleting.current || catalog.decks.some(deck => deck.spaceId === deletion.spaceId)) return;
    const target = { id: deletion.spaceId, index: catalog.spaces.findIndex(space => space.id === deletion.spaceId) };
    deleting.current = true;
    setDeleteFailed(false);
    try {
      if (await onEdit({ action: 'delete-space', ...deletion })) {
        setDeletion(null);
        onDeleted(target);
      } else setDeleteFailed(true);
    } catch { setDeleteFailed(true); }
    finally { deleting.current = false; }
  }
  const [dragged, setDragged] = useState<CatalogDeck | null>(null);
  // The order on screen while dragging, and after a drop until the server catalog brings the same order back.
  const [dragLayout, setDragLayout] = useState<DeckLayout | null>(null);
  const fullLayout = useMemo(() => deckLayoutOf(catalog.spaces, catalog.decks), [catalog.spaces, catalog.decks]);
  const baseLayout = useMemo(() => filtering ? deckLayoutOf(catalog.spaces, visibleDecks) : fullLayout, [filtering, catalog.spaces, visibleDecks, fullLayout]);
  const layout = dragLayout ?? baseLayout;
  const decksById = useMemo(() => new Map(catalog.decks.map(deck => [deck.id, deck])), [catalog.decks]);
  // A fresh catalog is the truth: it ends the optimistic order of the last drop (or reverts a refused move).
  useEffect(() => { if (!dragged) setDragLayout(null); }, [baseLayout]);
  // A drag ends with a pointerup over the tile; the click that follows must not open the deck.
  const clickBlockedUntil = useRef(0);
  // Layout motion only animates server-driven reorders; while a drag or its optimistic result is on screen, sortable owns motion.
  const coverMotion = useCardLayoutMotion<HTMLDivElement>({ layoutKey: JSON.stringify(baseLayout),
    resetKey: JSON.stringify([source, ...(filtering ? [] : collapsed)]), dragging: Boolean(dragged) || dragLayout !== null });
  const sensors = useSensors(useSensor(PointerSensor, cardPointerOptions), useSensor(KeyboardSensor, shelfKeyboardOptions));
  const originalOver = useRef(false);
  const preview = useRef<{ target: string | null; layout: DeckLayout | null } | null>(null);
  function previewFor(event: Pick<DragOverEvent, 'active' | 'over'>) {
    const target = event.over ? String(event.over.id) : null;
    // 2026-11-18: reparenting the lifted tile changes its index. Keep the announced gap until the target actually changes.
    if (preview.current?.target !== target) preview.current = { target, layout: projectedDeckLayout(layout, event) };
    return preview.current.layout;
  }
  const [moveFocusTarget, setMoveFocusTarget] = useState<string | null>(null);
  useLayoutEffect(() => {
    if (!moveFocusTarget || disabled) return;
    setMoveFocusTarget(null);
    // 2026-11-18: saving disables the cover briefly; restore lost keyboard focus without interrupting a later Tab.
    if (document.activeElement !== document.body) return;
    const button = document.querySelector<HTMLButtonElement>(`.deck-gallery:not(.deck-transition-ghost) button[data-deck-cover="${CSS.escape(moveFocusTarget)}"]`);
    const spaceId = decksById.get(moveFocusTarget)?.spaceId;
    const heading = spaceId && document.getElementById(`space-heading-${spaceId}`);
    const fallback = document.querySelector<HTMLElement>('.deck-gallery-search input');
    moveFocus(button?.getClientRects().length ? button : heading || fallback);
  }, [moveFocusTarget, disabled, decksById]);

  function saveMove(id: string, to: DeckDestination, manifestHash: string) {
    const items = fullLayout[to.spaceId];
    if (disabled || !writable || !decksById.has(id) || !items || (to.beforeDeckId !== null && !items.includes(to.beforeDeckId))) return Promise.resolve(false);
    return onEdit({ action: 'move-deck', deckId: id, ...to, manifestHash });
  }
  const dragHash = useRef(catalog.manifestHash);
  function start(event: DragStartEvent) {
    originalOver.current = true;
    preview.current = null;
    dragHash.current = catalog.manifestHash;
    clickBlockedUntil.current = Number.POSITIVE_INFINITY;
    setDragLayout(baseLayout);
    setDragged(decksById.get(String(event.active.id)) ?? null);
  }
  // Only a move into another space changes the lists while dragging; inside one space sortable slides the tiles itself.
  function over(event: DragOverEvent) {
    const id = String(event.active.id);
    const next = previewFor(event);
    if (next && event.over?.data.current?.spaceId !== spaceOfDeck(layout, id)) setDragLayout(next);
  }
  function cancel() { setDragged(null); setDragLayout(null); clickBlockedUntil.current = Date.now() + 300; }
  function dropDestination(next: DeckLayout, id: string) {
    const to = deckDestination(next, id);
    const original = deckDestination(baseLayout, id);
    // 2026-11-18: dropping back in a filtered list must not skip its hidden neighbours.
    if (to && original?.spaceId === to.spaceId && original.beforeDeckId === to.beforeDeckId) return null;
    return to;
  }
  function finish(event: DragEndEvent) {
    const id = String(event.active.id);
    const next = previewFor(event);
    const to = next && dropDestination(next, id);
    cancel();
    if (!next || !to) return;
    setDragLayout(next);
    void saveMove(id, to, dragHash.current).then(saved => {
      if (!saved) setDragLayout(null);
      if (event.activatorEvent instanceof KeyboardEvent) setMoveFocusTarget(id);
    });
  }
  const canOpen = () => !dragged && Date.now() > clickBlockedUntil.current;
  const decksOf = (ids: readonly string[]) => ids.map(id => decksById.get(id)).filter((deck): deck is CatalogDeck => Boolean(deck));
  function announce(id: string, phase: 'coverLift' | 'coverTarget' | 'coverDrop' | 'coverCancel', event?: Pick<DragOverEvent, 'active' | 'over'>) {
    const deck = decksById.get(id);
    if (!deck) return;
    const next = event && previewFor(event);
    if (phase === 'coverTarget' && !next) return t.coverOutside(deck.title);
    const to = (next && dropDestination(next, id)) || deckDestination(fullLayout, id);
    const space = to && catalog.spaces.find(space => space.id === to.spaceId);
    if (!space || !to) return;
    const items = fullLayout[space.id].filter(item => item !== id);
    const index = to.beforeDeckId ? items.indexOf(to.beforeDeckId) : items.length;
    const position = t[phase](deck.title, t.coverSlot(space.title, index + 1, items.length + 1));
    const neighbour = event?.over?.data.current?.kind === 'deck' && decksById.get(String(event.over.id));
    if (!neighbour || neighbour.id === id) return position;
    const relative = items.indexOf(neighbour.id) < index ? t.afterDeck(neighbour.title) : t.beforeDeck(neighbour.title);
    return `${position} ${relative}.`;
  }
  return <DndContext sensors={sensors} collisionDetection={deckSortCollisions} onDragStart={start} onDragOver={over} onDragEnd={finish} onDragCancel={cancel}
    accessibility={{ screenReaderInstructions: { draggable: t.coverInstructions(formatShortcut({ key: 'Enter' }).name, formatShortcut({ key: 'Space' }).name, formatShortcut({ key: 'Escape' }).name) }, announcements: {
      onDragStart: ({ active }) => announce(String(active.id), 'coverLift'),
      onDragOver: event => {
        const initial = originalOver.current;
        originalOver.current = false;
        if (initial && event.over?.id === event.active.id) return;
        return announce(String(event.active.id), 'coverTarget', event);
      },
      onDragEnd: event => announce(String(event.active.id), event.over ? 'coverDrop' : 'coverCancel', event),
      onDragCancel: ({ active }) => announce(String(active.id), 'coverCancel'),
    } }}>
    <div ref={coverMotion} className={'catalog-spaces' + (dragged ? ' is-dragging' : '')}>
      {/* 2026-11-11: a first-run catalog is a large empty area (DESIGN.md, Empty states): the shared scene
          with the one available action, centered like the other catalog empty states, not a lone line at the edge. */}
      {!filtering && catalog.spaces.length === 0 && <EmptyState variant="first-run" art="first-card"
        title={t.noSpaces} message={writable ? t.createSpaceHelp : t.sandboxSpaceHelp}
        action={writable ? { label: t.labelCreateSpace, disabled, onClick: () => onForm({ kind: 'space' }) } : undefined} />}
      {catalog.spaces.filter(space => !filtering || visibleDecks.some(deck => deck.spaceId === space.id)).map(space => {
        const spaceIndex = catalog.spaces.indexOf(space);
        const ids = layout[space.id] ?? [];
        const spaceEmpty = ids.length === 0;
        const hasDecks = catalog.decks.some(deck => deck.spaceId === space.id);
        let deleteHint = t.deleteSpace;
        if (hasDecks) deleteHint = t.spaceHasDecks;
        if (!writable) deleteHint = t.spaceReadOnly;
        // 2026-11-10: an empty space has nothing to fold but its Add deck button, so it never collapses and shows no chevron.
        const spaceCollapsed = !filtering && !spaceEmpty && collapsed.has(space.id);
        const tileProps = (deck: CatalogDeck) => ({ deck, source, counts: deckCounts.get(deck.id) ?? emptyDeckCounts, disabled, writable, inbox: deck.id === (catalog.inboxDeckId ?? null), canOpen, onOpen: () => onOpen(deck), onSettings: (opener: HTMLElement) => onForm({ kind: 'deck', deckId: deck.id, editing: true }, opener) });
        return <SpaceDrop key={space.id} space={space} empty={spaceEmpty} disabled={disabled || !writable}>
          <header className="catalog-space-heading"><h2 id={`space-heading-${space.id}`} tabIndex={-1}><button type="button" disabled={filtering || spaceEmpty} aria-expanded={spaceEmpty ? undefined : !spaceCollapsed} aria-controls={spaceEmpty ? undefined : `space-${space.id}`} onClick={() => onToggle(space.id)}>{!spaceEmpty && (spaceCollapsed ? <ChevronRight size={17} /> : <ChevronDown size={17} />)}<DeckIcon name={space.icon ?? spacePresets[space.kind ?? 'custom'].icon} size={17} /><span>{space.title}</span></button><small className="catalog-space-count"><ReservedText values={{ en: text.en.shelfDecks(ids.length), ru: text.ru.shelfDecks(ids.length) }} /></small></h2>
            <SpaceActions title={space.title} disabled={disabled} writable={writable} canDelete={!hasDecks} deleteHint={deleteHint}
              canMoveUp={spaceIndex > 0} canMoveDown={spaceIndex < catalog.spaces.length - 1}
              onEdit={opener => onForm({ kind: 'space', spaceId: space.id, editing: true }, opener)}
              onMoveUp={() => void onEdit({ action: 'move-space', spaceId: space.id, beforeSpaceId: catalog.spaces[spaceIndex - 1].id })}
              onMoveDown={() => void onEdit({ action: 'move-space', spaceId: space.id, beforeSpaceId: catalog.spaces[spaceIndex + 2]?.id ?? null })}
              onDelete={() => { setDeleteFailed(false); setDeletion({ spaceId: space.id, manifestHash: catalog.manifestHash, optionsHash: catalog.optionsHash }); }} />
          </header>
          {deletion?.spaceId === space.id && <div ref={deletionPanel} aria-busy={disabled}>
            <ConfirmStrip question={t.deleteSpaceConfirm(space.title)} keepLabel={t.cancel} confirmLabel={t.delete} danger onEscape={cancelSpaceDelete} onKeep={cancelSpaceDelete} onConfirm={() => void confirmSpaceDelete()} />
            {hasDecks && <p className="deck-settings-error" role="alert">{t.spaceHasDecks}</p>}
            {deleteFailed && <p className="deck-settings-error" role="alert">{error || t.saveFailed}</p>}
          </div>}
          <div id={`space-${space.id}`} hidden={spaceCollapsed}><SortableContext items={ids} strategy={rectSortingStrategy}><div className={'catalog-deck-grid' + (ids.length === 0 ? ' is-empty' : '')}>
            {decksOf(ids).map(deck => <DeckCover key={deck.id} spaceId={space.id} {...tileProps(deck)} />)}
            {writable && !filtering && <AddDeckTile spaceId={space.id} disabled={disabled} onCreate={() => { if (canOpen()) onForm({ kind: 'deck', spaceId: space.id }); }} />}
          </div></SortableContext>{ids.length === 0 && !writable && <EmptyState compact className="catalog-space-empty" message={t.emptySpace} />}</div>
        </SpaceDrop>;
      })}
    </div>
    <DragOverlay dropAnimation={null} adjustScale={false} style={{ pointerEvents: 'none' }}>{dragged && <div className={`catalog-deck-cover catalog-cover-${dragged.style ?? 'symbol'} cover-drag-overlay`} style={coverStyle(dragged)}><CoverFace deck={dragged} source={source} counts={deckCounts.get(dragged.id) ?? emptyDeckCounts} inbox={dragged.id === (catalog.inboxDeckId ?? null)} /></div>}</DragOverlay>
  </DndContext>;
}

function SpaceActions({ title, disabled, writable, canDelete, deleteHint, canMoveUp, canMoveDown, onEdit, onMoveUp, onMoveDown, onDelete }: {
  title: string; disabled: boolean; writable: boolean; canDelete: boolean; deleteHint: string; canMoveUp: boolean; canMoveDown: boolean;
  onEdit: (opener: HTMLElement) => void; onMoveUp: () => void; onMoveDown: () => void; onDelete: () => void;
}) {
  const t = useText(text);
  const opener = useRef<HTMLButtonElement>(null);
  const handoff = useRef<(() => void) | null>(null);
  return <div className="catalog-space-actions"><DropdownMenu.Root><DropdownMenu.Trigger asChild>
    <Button ref={opener} variant="ghost" size="icon" disabled={disabled || !writable} aria-label={`${t.spaceActions}: ${title}`} aria-description={!writable ? deleteHint : undefined}><Ellipsis size={16} /></Button>
  </DropdownMenu.Trigger><DropdownMenu.Portal><DropdownMenu.Content className="deck-space-menu dialog-panel" align="end" sideOffset={8} collisionPadding={12}
    onCloseAutoFocus={event => { if (handoff.current) { event.preventDefault(); const next = handoff.current; handoff.current = null; moveFocus(opener.current); next(); } }}>
    <DropdownMenu.Item aria-label={t.configureSpace(title)} onSelect={() => { handoff.current = () => { if (opener.current) onEdit(opener.current); }; }}><Pencil size={16} />{t.configureSpace(title)}</DropdownMenu.Item>
    <DropdownMenu.Item disabled={!canMoveUp} aria-label={t.moveSpaceUp} onSelect={onMoveUp}><ArrowUp size={16} />{t.moveSpaceUp}</DropdownMenu.Item>
    <DropdownMenu.Item disabled={!canMoveDown} aria-label={t.moveSpaceDown} onSelect={onMoveDown}><ArrowDown size={16} />{t.moveSpaceDown}</DropdownMenu.Item>
    <DropdownMenu.Item disabled={!canDelete} aria-label={t.deleteSpace} title={deleteHint} aria-description={canDelete ? undefined : deleteHint} onSelect={() => { handoff.current = onDelete; }}><Trash2 size={16} />{t.deleteSpace}</DropdownMenu.Item>
    {!canDelete && <p className="deck-settings-note">{deleteHint}</p>}
  </DropdownMenu.Content></DropdownMenu.Portal></DropdownMenu.Root></div>;
}

function AddDeckTile({ spaceId, disabled, onCreate }: { spaceId: string; disabled: boolean; onCreate: () => void }) {
  // Also the "end of space" drop target, so a deck can be dropped after the last one.
  const drop = useDroppable({ id: `end:${spaceId}`, disabled, data: { kind: 'end', spaceId } });
  return <button ref={drop.setNodeRef} type="button" className="catalog-add-deck" disabled={disabled} onClick={onCreate}><Plus size={20} aria-hidden="true" /><ReservedText values={{ en: text.en.labelAddDeck, ru: text.ru.labelAddDeck }} /></button>;
}

function SpaceDrop({ space, empty, disabled, children }: { space: CatalogSpace; empty: boolean; disabled: boolean; children: ReactNode }) {
  const { setNodeRef } = useDroppable({ id: `space:${space.id}`, disabled, data: { kind: 'space', spaceId: space.id } });
  return <section ref={setNodeRef} className={'catalog-space' + (empty ? ' is-empty' : '')}>{children}</section>;
}

/** The deck color when it is a plain #rrggbb, else the neutral gray the catalog uses for a missing color. */
function deckColor(deck: Pick<CatalogDeck, 'color'>) {
  return /^#[\da-f]{6}$/iu.test(deck.color) ? deck.color : '#878787';
}

/** 2026-11-10: covers set their title in the page's ink on glass (cover-color.ts), so only the deck color travels with a cover. */
function coverStyle(deck: CatalogDeck): CSSProperties {
  return { '--deck-color': deckColor(deck) } as CSSProperties;
}

/** imageUrl replaces the deck's stored cover, as the settings preview does with a picked image; null shows the symbol. */
const CoverFace = memo(function CoverFace({ deck, counts, source, imageUrl, inbox = false }: { deck: CatalogDeck; counts: DeckCardCounts; source: WorkspaceSnapshot['source']; imageUrl?: string | null; inbox?: boolean }) {
  const t = useText(text);
  const style = deck.style ?? 'symbol';
  const storedImage = deck.cover ? attachmentFileUrl(source, deck.cover) : null;
  const image = style === 'artwork' ? (imageUrl === undefined ? storedImage : imageUrl) : null;
  const fallbackIcon = { asset: 'box', task: 'layers', knowledge: 'book', mixed: 'layers' }[deck.kind];
  // 2026-11-10: the color the glass fills with when the cover is selected — from the illustration, or the deck's own color.
  const colors = useCoverColors(image, deckColor(deck));
  // Cover layers: the glass frame, then on the face the art with the kinds in its corner, the
  // deck's icon on a medallion over the seam, the title and the count plates. No progress line at the foot (2026-11-10);
  // the two plates already say how much is open and how much is accepted.
  return <>
    <span className="catalog-cover-backdrop" style={colors} aria-hidden="true" />
    <span className={'catalog-cover-art' + (image ? '' : ' is-symbol')} style={colors}>
      {image ? <DecodedImage src={image} alt="" draggable={false} style={{ objectPosition: `center ${deck.coverPosition ?? 50}%` }} /> : <DeckIcon name={deck.icon || fallbackIcon} size={style === 'minimal' ? 22 : 38} />}
      <span className="catalog-cover-kinds">
        {/* The tray marks the Inbox deck next to its kinds; the kind dots themselves stay decorative. */}
        {inbox && <span className="catalog-cover-kind-badge is-inbox" title={t.inboxBadgeHint} role="img" aria-label={t.inboxBadgeHint}><Inbox size={11} /></span>}
        {deckKindBadges[deck.kind].map(kind => { const Icon = cardIcons[kind]; return <span key={kind} className={'catalog-cover-kind-badge is-' + kind} aria-hidden="true"><Icon size={11} /></span>; })}
      </span>
    </span>
    <span className="catalog-cover-medallion" aria-hidden="true"><DeckIcon name={deck.icon || fallbackIcon} size={14} /></span>
    <strong className="catalog-cover-title">{deck.title || t.deckTitle}</strong>
    <span className="catalog-cover-foot"><DeckCounts counts={counts} /></span>
  </>;
});

interface DeckCoverProps { deck: CatalogDeck; counts: DeckCardCounts; source: WorkspaceSnapshot['source']; disabled: boolean; writable: boolean; inbox: boolean; canOpen: () => boolean; onOpen: () => void; onSettings: (opener: HTMLElement) => void }

/** 2026-11-18: the opener keeps mouse and keyboard sorting; touch needs that surface for native scrolling. */
function DeckCover({ spaceId, ...props }: DeckCoverProps & { spaceId: string }) {
  // spaceId is where the tile is shown now — during a drag into another space it differs from deck.spaceId.
  const drag = useSortable({ id: props.deck.id, disabled: props.disabled || !props.writable, data: { kind: 'deck', deckId: props.deck.id, spaceId } });
  return <DeckCoverTile {...props} drag={drag} />;
}

export function DeckCoverTile({ deck, counts, source, disabled, writable, inbox, canOpen, onOpen, onSettings, drag }: DeckCoverProps & { drag?: ReturnType<typeof useSortable> }) {
  const t = useText(text);
  const deckKinds = useText(deckKindText);
  const cover = useRef<HTMLButtonElement>(null);
  const description = useId();
  const [titleClipped, setTitleClipped] = useState(false);
  const [titleHintOpen, setTitleHintOpen] = useState(false);
  useLayoutEffect(() => {
    const title = cover.current?.querySelector<HTMLElement>('.catalog-cover-title');
    if (!title) return;
    // 2026-11-09: the title is set in fractions of a pixel (13u/15u), so a whole title can report one extra rounded pixel.
    const measure = () => setTitleClipped(title.scrollHeight > title.clientHeight + 1);
    const observer = new ResizeObserver(measure);
    observer.observe(title);
    // Font loading can change the number of clipped lines without changing the two-line box's size.
    document.fonts.addEventListener('loadingdone', measure);
    return () => { document.fonts.removeEventListener('loadingdone', measure); observer.disconnect(); };
  }, [deck.title, deck.style]);
  const handle = drag && writable ? drag : null;
  // Deck covers stay level because tilt looks like a position shift in the overview.
  // 2026-11-09: the tile carries the deck color too: the light a cover throws on the glass is drawn outside the cover button.
  const motion = { '--deck-color': deckColor(deck), ...(drag ? { transform: drag.transform ? `translate3d(${Math.round(drag.transform.x)}px, ${Math.round(drag.transform.y)}px, 0)` : undefined, transition: drag.transition } : {}) } as CSSProperties;
  const label = inbox ? t.coverInbox(deck.title) : deck.title;
  const describedBy = [description, handle?.attributes['aria-describedby']].filter(Boolean).join(' ');
  return <article data-card-id={deck.id} ref={drag?.setNodeRef} style={motion} className={'catalog-cover-item' + (drag?.isDragging ? ' is-dragging' : '')}>
    <Tooltip.Provider delayDuration={300} disableHoverableContent><Tooltip.Root open={titleHintOpen && titleClipped && !disabled && !drag?.isDragging} onOpenChange={open => setTitleHintOpen(open && canOpen())}>
      <Tooltip.Trigger asChild aria-describedby={describedBy}><button ref={cover} type="button" className={`catalog-deck-cover catalog-cover-${deck.style ?? 'symbol'}`} style={coverStyle(deck)} data-deck-cover={deck.id}
        onPointerDown={event => { if (event.pointerType === 'mouse') handle?.listeners?.onPointerDown?.(event); }} onKeyDown={event => handle?.listeners?.onKeyDown?.(event)}
        aria-pressed={handle?.attributes['aria-pressed']} onClick={() => { if (canOpen()) onOpen(); }} disabled={disabled} aria-label={label}><CoverFace deck={deck} counts={counts} source={source} inbox={inbox} /></button></Tooltip.Trigger>
      <Tooltip.Portal><Tooltip.Content className="deck-header-hint catalog-cover-title-tip" side="top" sideOffset={6} collisionPadding={12}>{deck.title}<Tooltip.Arrow /></Tooltip.Content></Tooltip.Portal>
    </Tooltip.Root></Tooltip.Provider>
    <span id={description} hidden>{deckKinds[deck.kind]}. {deckCountLabel(counts)}</span>
    {writable && <button type="button" className="catalog-cover-settings" onClick={event => { if (canOpen()) onSettings(event.currentTarget); }} disabled={disabled} aria-label={t.configureDeck(deck.title)}><Pencil size={14} /></button>}
  </article>;
}


interface CatalogFormProps {
  opener: RefObject<HTMLElement | null>;
  /** True once the form differs from what it opened with; Escape then keeps it open so input is not lost. */
  dirty: boolean;
  creation: Creation;
  catalog: CatalogView;
  source: WorkspaceSnapshot['source'];
  disabled: boolean;
  pending: boolean;
  error?: string | null;
  onCancel: () => void;
  onSaved: () => void;
  onSubmit: CatalogEditor;
  onDirtyChange: (dirty: boolean) => void;
}

function CatalogForm(props: CatalogFormProps) {
  // 2026-11-10: the space form is a popover that answers Escape itself; the inline track form keeps the document-level guard.
  useEscapeToClose(props.creation.kind === 'track' && !props.pending && !props.dirty, props.onCancel, props.opener);
  if (props.creation.kind === 'space') return <SpaceForm {...props} />;
  if (props.creation.kind === 'deck') return <DeckSettingsForm {...props} />;
  return <TrackForm {...props} />;
}

function FormHeading({ title, pending, onCancel }: { title: string; pending: boolean; onCancel: () => void }) {
  const t = useText(text);
  return <header><h2>{title}</h2><Button type="button" size="icon" variant="ghost" disabled={pending} aria-label={t.closeForm} onClick={onCancel}><X size={17} /></Button></header>;
}

function useFormDismiss(dirty: boolean, pending: boolean, onClose: () => void) {
  const t = useText(text);
  const strip = useConfirmStrip();
  const returnTo = useRef<HTMLElement | null>(null);
  const field = useRef<HTMLElement | null>(null);
  function requestClose() {
    if (pending || strip.confirming) return;
    if (!dirty) { onClose(); return; }
    returnTo.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    field.current = returnTo.current?.closest('form, [role="dialog"]')?.querySelector('input:not([type="file"])') ?? null;
    strip.request();
  }
  function keep() {
    strip.keep();
    requestAnimationFrame(() => moveFocus(returnTo.current?.isConnected ? returnTo.current : field.current, { preventScroll: true }));
  }
  function escape() {
    if (strip.confirming) keep(); else requestClose();
  }
  const confirmation = strip.confirming && <ConfirmStrip question={t.discardForm} keepLabel={t.keepEditing}
    confirmLabel={t.discardChanges} onKeep={keep} onConfirm={onClose} danger />;
  return { requestClose, escape, confirmation };
}

/** 2026-11-10: the space form is a compact popover anchored under the button that opened it, so the gallery never reflows. */
function SpaceForm({ opener, creation, catalog, disabled, pending, error, onCancel, onSaved, onSubmit, onDirtyChange }: CatalogFormProps) {
  const t = useText(text);
  const layer = useHeldLayer();
  // Radix mounts the content after its own presence pass, so the node arrives through a callback ref, not on the first effect.
  const [element, setElement] = useState<HTMLDivElement | null>(null);
  const [place, setPlace] = useState<CSSProperties>({ left: -10000, top: 0 });
  const [side, setSide] = useState<'bottom' | 'top'>('bottom');
  // Anchored like the deck picker popover: fixed below the opener, flipped above when there is no room, clamped 16 px
  // inside the window and re-measured on resize/scroll, so the panel follows the opener while the page moves.
  useLayoutEffect(() => {
    if (!opener.current || !element) return;
    const anchor: HTMLElement = opener.current;
    const panel: HTMLDivElement = element;
    const gap = 8;
    const margin = 16;
    function measure() {
      if (!anchor.isConnected) return;
      const bounds = anchor.getBoundingClientRect();
      const width = Math.min(380, innerWidth - margin * 2);
      const left = Math.max(margin, Math.min(bounds.left, innerWidth - width - margin));
      const below = innerHeight - bounds.bottom - margin;
      const above = bounds.top - margin;
      const nextSide: 'bottom' | 'top' = below >= panel.scrollHeight || below >= above ? 'bottom' : 'top';
      setSide(nextSide);
      setPlace(nextSide === 'bottom'
        ? { top: bounds.bottom + gap, left, width, maxHeight: Math.max(120, below) }
        : { bottom: innerHeight - bounds.top + gap, left, width, maxHeight: Math.max(120, above) });
    }
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    addEventListener('resize', measure);
    addEventListener('scroll', measure, true);
    return () => {
      observer.disconnect();
      removeEventListener('resize', measure);
      removeEventListener('scroll', measure, true);
    };
  }, [opener, element]);
  const deckKinds = useText(deckKindText);
  const descriptions = useText(spaceDescriptionText);
  const icons = useText(spaceIconText);
  const original = catalog.spaces.find(space => space.id === creation.spaceId);
  const staleSpace = Boolean(creation.editing && !original);
  const [kind, setKind] = useState<SpaceKind>(original ? original.kind ?? 'custom' : 'gdd');
  const [customName, setCustomName] = useState(original?.title ?? '');
  const [icon, setIcon] = useState(original?.icon ?? spacePresets[kind].icon);
  const initialBeforeSpaceId = original ? catalog.spaces[catalog.spaces.indexOf(original) + 1]?.id ?? '' : '';
  const [requestedBeforeSpaceId, setBeforeSpaceId] = useState(initialBeforeSpaceId);
  const beforeSpaceId = catalog.spaces.some(space => space.id === requestedBeforeSpaceId) ? requestedBeforeSpaceId : '';
  const title = kind === 'custom' ? customName.trim() : spacePresets[kind].title;
  const dirty = original
    ? kind !== (original.kind ?? 'custom') || customName !== original.title || icon !== original.icon || beforeSpaceId !== initialBeforeSpaceId
    : kind !== 'gdd' || Boolean(customName) || icon !== spacePresets.gdd.icon;
  const dismiss = useFormDismiss(dirty, pending, onCancel);
  useEffect(() => {
    onDirtyChange(dirty);
    return () => onDirtyChange(false);
  }, [dirty, onDirtyChange]);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (disabled || staleSpace || !title || dismiss.confirmation) return;
    const action: CatalogAction = original
      ? { action: 'update-space', spaceId: original.id, title, kind, icon }
      : { action: 'create-space', title, kind, icon };
    if (!await onSubmit(action)) return;
    if (original && beforeSpaceId !== initialBeforeSpaceId
      && !await onSubmit({ action: 'move-space', spaceId: original.id, beforeSpaceId: beforeSpaceId || null })) return;
    onSaved();
  }
  return <Dialog.Root open={layer.open} modal={false} onOpenChange={open => { if (!open) dismiss.requestClose(); }}><Dialog.Portal>
    <HeldWhileClosing open={layer.open} ref={layer.ref}><Dialog.Content ref={setElement} className="space-form-popover" style={place} data-side={side} aria-describedby={undefined}
      onOpenAutoFocus={event => { event.preventDefault(); moveFocus(element?.querySelector<HTMLElement>('input'), { preventScroll: true }); }}
      onCloseAutoFocus={event => {
        event.preventDefault();
        // 2026-11-10: Radix fires this in a timeout after unmount. Focus returns to the opener only when nothing else
        // (New Card, an outside click) claimed it, so closing never steals focus from what opened next.
        if (document.activeElement === document.body && opener.current?.isConnected) moveFocus(opener.current, { preventScroll: true });
      }}
      onInteractOutside={event => {
        const target = event.target;
        // A dirty form and the opener's own press keep the popover open; Escape preserves unsaved input as before.
        if (dirty || pending || (target instanceof Node && opener.current?.contains(target))) event.preventDefault();
      }}
      onEscapeKeyDown={event => { event.preventDefault(); event.stopPropagation(); dismiss.escape(); }}>
      <header><Dialog.Title>{creation.editing ? t.labelUpdateSpace : t.labelCreateSpace}</Dialog.Title>
        <Button type="button" size="icon" variant="ghost" disabled={pending} aria-label={t.closeForm} onClick={dismiss.requestClose}><X size={15} /></Button></header>
      <form className="space-preset-form" onSubmit={event => void submit(event)}>
        <fieldset disabled={disabled} className="space-preset-options">
          <legend className="visually-hidden">{t.labelSpacetype}</legend>
          {Object.entries(spacePresets).map(([value, preset]) => <label className="space-preset-option" key={value}>
            <input type="radio" name="space-kind" value={value} checked={kind === value} onChange={() => { setKind(value as SpaceKind); setIcon(preset.icon); }} />
            <DeckIcon name={preset.icon} size={19} /><span><strong>{preset.title}</strong>{descriptions[value as SpaceKind] && <span>{descriptions[value as SpaceKind]}</span>}</span>
          </label>)}
        </fieldset>
        <fieldset disabled={disabled} className="space-custom-fields">
          <label className="catalog-field space-form-icon">{t.labelIcon}<select value={icon} onChange={event => setIcon(event.target.value)}>{Object.entries(icons).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
          {kind === 'custom' && <label className="catalog-field">{t.labelCustomname}<input value={customName} onChange={event => setCustomName(event.target.value)} maxLength={120} required /></label>}
          {original && <label className="catalog-field">{t.position}<select value={beforeSpaceId} onChange={event => setBeforeSpaceId(event.target.value)}><option value="">{t.atEnd}</option>{catalog.spaces.filter(space => space.id !== original.id).map(space => <option key={space.id} value={space.id}>{t.beforeSpace(space.title)}</option>)}</select></label>}
        </fieldset>
        <p className="catalog-form-help">{t.defaultDeckType(deckKinds[defaultDeckKind(kind)])}</p>
        {(staleSpace || error) && <p className="deck-settings-error" role="alert">{staleSpace ? t.spaceRemoved : error}</p>}
        {dismiss.confirmation || <div className="catalog-form-actions"><Button type="submit" disabled={disabled || staleSpace || !title}>{pending && <LoaderCircle className="spin" size={14} />}{creation.editing ? t.labelUpdate : t.labelAdd}</Button></div>}
      </form>
    </Dialog.Content></HeldWhileClosing>
  </Dialog.Portal></Dialog.Root>;
}

function TrackForm({ opener, disabled, pending, error, onCancel, onSaved, onSubmit, onDirtyChange }: CatalogFormProps) {
  const t = useText(text);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const dirty = Boolean(title || description);
  const dismiss = useFormDismiss(dirty, pending, () => {
    onCancel();
    requestAnimationFrame(() => moveFocus(opener.current, { preventScroll: true }));
  });
  useEffect(() => {
    onDirtyChange(dirty);
    return () => onDirtyChange(false);
  }, [dirty, onDirtyChange]);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!disabled && !dismiss.confirmation && title.trim() && await onSubmit({ action: 'create-track', title: title.trim(), description: description.trim() })) onSaved();
  }
  return <form className="catalog-create-form catalog-track-form" onSubmit={event => void submit(event)} onKeyDown={event => {
    if (event.key === 'Escape' && dirty && !event.nativeEvent.isComposing) { event.preventDefault(); event.stopPropagation(); dismiss.escape(); }
  }}>
    <FormHeading title={t.newTrack} pending={pending} onCancel={dismiss.requestClose} />
    <fieldset disabled={disabled}><label className="catalog-field">{t.title}<input value={title} onChange={event => setTitle(event.target.value)} required maxLength={120} autoFocus /></label><label className="catalog-field catalog-field-wide">{t.description}<textarea value={description} onChange={event => setDescription(event.target.value)} rows={2} maxLength={2000} /></label></fieldset>
    <p className="catalog-form-help">{t.trackHelp}</p>
    {error && <p className="deck-settings-error" role="alert">{error}</p>}
    {dismiss.confirmation || <div className="catalog-form-actions"><Button type="button" variant="ghost" onClick={dismiss.requestClose} disabled={pending}>{t.cancel}</Button><Button type="submit" disabled={disabled || !title.trim()}>{pending && <LoaderCircle size={14} className="spin" />}{t.create}</Button></div>}
  </form>;
}

const deckSettingsText = defineText({
  editDeck: 'Edit Deck', deckName: 'Deck name', coverImage: 'Cover image', pickCover: 'Pick cover image',
  browse: 'Browse', upload: 'Upload', icon: 'Icon', customColor: 'Cover color', more: 'More settings',
  chooseFile: 'Choose image', uploadHint: 'PNG, JPEG or WEBP · up to 5 MB',
  uploadTiming: 'The image uploads when you save.', emptyLibrary: 'No covers in the library.', artCredit: 'Powered by ',
  artEngine: 'Image Gen',
  positionHelp: 'Move image', up: 'Move image up', down: 'Move image down',
  artColor: 'The illustration sets the color. For covers without a color image, set the fallback color in Symbol mode.',
  savedArt: (name: string) => `Saved cover: ${name}`, savedFile: (name: string) => `Project file: ${name}`,
  pickedArt: (name: string) => `Selected cover: ${name}`, pickedFile: (name: string) => `Selected file: ${name}`,
  ignoreFile: 'Ignore this selection', deckRemoved: 'This deck no longer exists. Close the form to return to the catalog.',
  slotMissing: 'The selected position no longer exists. Choose a new position.',
  created: 'Deck created', coverPending: 'Uploading the cover…', retryUpload: 'Retry upload', finish: 'Finish without uploading',
  coverMissing: 'The deck was created. The cover upload was not confirmed.', editCoverMissing: 'Deck settings were saved. The cover upload was not confirmed.',
}, {
  editDeck: 'Настройки колоды', deckName: 'Название колоды', coverImage: 'Обложка', pickCover: 'Обложка',
  browse: 'Библиотека', upload: 'Загрузить', icon: 'Значок', customColor: 'Цвет обложки', more: 'Дополнительно',
  chooseFile: 'Выбрать изображение', uploadHint: 'PNG, JPEG или WEBP · до 5 МБ',
  uploadTiming: 'Изображение загрузится при сохранении.', emptyLibrary: 'В библиотеке нет обложек.', artCredit: 'Создано с помощью ',
  artEngine: 'генератора изображений',
  positionHelp: 'Сдвиг изображения', up: 'Сдвинуть изображение вверх', down: 'Сдвинуть изображение вниз',
  artColor: 'Цвет берётся из иллюстрации. Для обложек без цветного изображения задайте резервный цвет в режиме «Символ».',
  savedArt: (name: string) => `Сохранённая обложка: ${name}`, savedFile: (name: string) => `Файл проекта: ${name}`,
  pickedArt: (name: string) => `Выбранная обложка: ${name}`, pickedFile: (name: string) => `Выбранный файл: ${name}`,
  ignoreFile: 'Отменить этот выбор', deckRemoved: 'Этой колоды больше нет. Закройте форму, чтобы вернуться в каталог.',
  slotMissing: 'Выбранной позиции больше нет. Выберите новую позицию.',
  created: 'Колода создана', coverPending: 'Загружаем обложку…', retryUpload: 'Повторить загрузку', finish: 'Завершить без загрузки',
  coverMissing: 'Колода создана. Загрузка обложки не подтверждена.', editCoverMissing: 'Настройки колоды сохранены. Загрузка обложки не подтверждена.',
});

type DeckCoverTab = 'browse' | 'upload' | 'icon';
type CoverSelection = { data: string; name: string; art?: DeckArt };

function useSavedCoverArt(path: string | null, color: string | undefined, source: WorkspaceSnapshot['source']) {
  const name = path?.split('/').pop();
  const candidate = deckArt.find(art => name === art.id + '.webp') ?? deckArt.find(art => art.tone.toLowerCase() === color?.toLowerCase());
  const url = path?.endsWith('.webp') && candidate ? attachmentFileUrl(source, path) : null;
  const [match, setMatch] = useState<{ url: string; art: DeckArt } | null>(null);
  useEffect(() => {
    if (!url || !candidate) return;
    // 2026-11-18: uploads get opaque filenames. A library name or tone narrows the search, but only matching bytes identify the picture.
    const request = new AbortController();
    async function bytes(src: string) {
      const response = await fetch(src, { signal: request.signal });
      if (!response.ok) throw new Error();
      return new Uint8Array(await response.arrayBuffer());
    }
    void Promise.all([bytes(url), bytes(candidate.url)]).then(([file, art]) => {
      if (!request.signal.aborted && file.length === art.length && file.every((byte, i) => byte === art[i])) setMatch({ url, art: candidate });
    }).catch(() => {});
    return () => request.abort();
  }, [url, candidate]);
  return match && match.url === url && match.art === candidate ? match.art : undefined;
}

function CoverLibrary({ selected, disabled, onPick }: { selected?: DeckArt; disabled: boolean; onPick: (art: DeckArt) => void }) {
  const t = useText(text);
  const settings = useText(deckSettingsText);
  const [cursor, setCursor] = useState<string | null>(null);
  if (!deckArt.length) return <EmptyState variant="quiet" message={settings.emptyLibrary} />;
  return <div className="deck-art-library" role="group" aria-label={settings.pickCover} onKeyDown={event => {
    if (disabled || event.defaultPrevented || event.nativeEvent.isComposing || event.altKey || event.ctrlKey || event.metaKey) return;
    const buttons = Array.from(event.currentTarget.querySelectorAll('button'));
    const index = buttons.indexOf(event.target as HTMLButtonElement);
    if (index < 0) return;
    const columns = getComputedStyle(event.currentTarget).gridTemplateColumns.split(' ').length;
    const next = { ArrowRight: index + 1, ArrowLeft: index - 1, ArrowDown: index + columns, ArrowUp: index - columns, Home: 0, End: buttons.length - 1 }[event.key];
    if (next === undefined) return;
    event.preventDefault(); event.stopPropagation();
    moveFocus(buttons[Math.max(0, Math.min(buttons.length - 1, next))]);
  }}>
    {deckArt.map(art => <button key={art.id} type="button" className="deck-art-option" aria-disabled={disabled || undefined}
      tabIndex={!disabled && art.id === (cursor ?? selected?.id ?? deckArt[0].id) ? 0 : -1} onFocus={() => setCursor(art.id)}
      onClick={() => { if (!disabled) onPick(art); }} aria-label={t.cover(art.title)} title={art.title} aria-pressed={selected === art}>
      <DecodedImage className="deck-art-image" src={art.url} alt="" loading="lazy" /></button>)}
  </div>;
}

export function DeckSettingsForm({ opener, creation, catalog, source, disabled, pending, error, onCancel, onSaved, onSubmit, onDirtyChange }: CatalogFormProps) {
  const t = useText(text);
  const layer = useHeldLayer();
  const settings = useText(deckSettingsText);
  const deckKinds = useText(deckKindText);
  const original = catalog.decks.find(deck => deck.id === creation.deckId);
  const editedFields = useRef(new Set<string>());
  const requestedSpaceId = original?.spaceId ?? creation.spaceId;
  const initialSpace = catalog.spaces.find(space => space.id === requestedSpaceId) ?? catalog.spaces[0];
  const initialSpaceId = initialSpace?.id ?? '';
  const [title, setTitle] = useState(original?.title ?? '');
  const [description, setDescription] = useState(original?.description ?? '');
  const [chosenSpaceId, setSpaceId] = useState(initialSpaceId);
  const spaceId = catalog.spaces.some(space => space.id === chosenSpaceId) ? chosenSpaceId : catalog.spaces[0]?.id ?? '';
  const [kind, setKind] = useState<DeckKind>(original?.kind ?? defaultDeckKind(initialSpace?.kind ?? 'custom'));
  const [icon, setIcon] = useState(original?.icon ?? initialSpace?.icon ?? 'layers');
  const [color, setColor] = useState(original?.color ?? '#878787');
  const [style, setStyle] = useState<DeckStyle>(original?.style ?? 'symbol');
  const [cover, setCover] = useState<string | null>(original?.cover ?? null);
  const [coverPosition, setCoverPosition] = useState(original?.coverPosition ?? 50);
  const [image, setImage] = useState<CoverSelection | null>(null);
  const [imageError, setImageError] = useState<'imageType' | 'imageSize' | 'imageReadFailed' | 'artFailed' | ''>('');
  const [reading, setReading] = useState(false);
  const [loadingArt, setLoadingArt] = useState(false);
  const [saving, setSaving] = useState(false);
  const [coverTab, setCoverTab] = useState<DeckCoverTab>('browse');
  const [inbox, setInbox] = useState(Boolean(original && catalog.inboxDeckId === original.id));
  // New Deck names the deck up front: a cover picked before creation uploads to it right after (2026-11-06).
  const [newDeckId] = useState(() => crypto.randomUUID());
  const [showColor, setShowColor] = useState(false);
  const [notice, setNotice] = useState<'changeUnconfirmed' | 'saveFailed' | ''>('');
  const [awaitingCover, setAwaitingCover] = useState(false);
  const currentSlot = useMemo(() => original ? deckDestination(deckLayoutOf(catalog.spaces, catalog.decks), original.id) : null, [catalog.spaces, catalog.decks, original]);
  const [chosenSlot, setChosenSlot] = useState<DeckDestination | null>(null);
  const slot = chosenSlot ?? currentSlot;
  const moveSpaceId = slot?.spaceId ?? initialSpaceId;
  const beforeDeckId = slot?.beforeDeckId ?? null;
  const siblings = catalog.decks.filter(deck => deck.spaceId === moveSpaceId && deck.id !== original?.id);
  const spaceMissing = Boolean(chosenSlot && !catalog.spaces.some(space => space.id === moveSpaceId));
  const neighborMissing = beforeDeckId !== null && !siblings.some(deck => deck.id === beforeDeckId);
  const slotMissing = spaceMissing || neighborMissing;
  const moveChanged = Boolean(chosenSlot && (moveSpaceId !== currentSlot?.spaceId || beforeDeckId !== currentSlot?.beforeDeckId));
  const reader = useRef<FileReader | null>(null);
  const artRequest = useRef<AbortController | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  // Position artwork by dragging the preview vertically or using arrow keys while focused.
  const coverDrag = useRef<{ pointer: number; y: number; position: number; height: number } | null>(null);
  function moveCover(next: number) { editedFields.current.add('coverPosition'); setCoverPosition(Math.round(Math.min(100, Math.max(0, next)))); }
  function cancelCoverDrag({ pointerId }: { pointerId: number }) {
    const drag = coverDrag.current;
    if (drag?.pointer === pointerId) { coverDrag.current = null; moveCover(drag.position); }
  }
  const busy = useRef(false);
  const staleDeck = Boolean(creation.editing && !original);
  let formNotice = notice ? error || t[notice] : '';
  if (awaitingCover) formNotice = original ? settings.editCoverMissing : settings.coverMissing;
  if (awaitingCover && saving) formNotice = settings.coverPending;
  if (!awaitingCover && slotMissing) formNotice = settings.slotMissing;
  if (staleDeck) formNotice = settings.deckRemoved;
  const unavailable = disabled || saving || reading || loadingArt || awaitingCover || staleDeck;
  const closeDisabled = pending || saving || reading || loadingArt;
  const artwork = style === 'artwork' && Boolean(cover || image);
  const canMoveCover = !unavailable && artwork;
  const previewImage = image?.data ?? (cover ? attachmentFileUrl(source, cover) : null);
  const savedArt = useSavedCoverArt(image ? null : cover, original?.color, source);
  const selectedArt = image ? image.art : savedArt;
  let coverSource = '';
  if (image) coverSource = image.art ? settings.pickedArt(image.art.title) : settings.pickedFile(image.name);
  else if (cover) coverSource = savedArt ? settings.savedArt(savedArt.title) : settings.savedFile(cover.split('/').pop()!);
  const previewDeck: CatalogDeck = { id: original?.id ?? newDeckId, title, description, spaceId, kind, icon, color, style, cover, coverPosition };
  const previewCounts = original ? countDeckCards(catalog.cards.filter(card => card.deckId === original.id && !card.archived && !card.deleted)) : emptyDeckCounts;
  const metadataChanged = Boolean(original && (title !== original.title || description !== original.description || icon !== original.icon || color !== original.color || style !== (original.style ?? 'symbol') || cover !== (original.cover ?? null) || coverPosition !== (original.coverPosition ?? 50)));
  const inboxChanged = Boolean(original && editedFields.current.has('inbox') && inbox !== (catalog.inboxDeckId === original.id));
  const dirty = original
    ? metadataChanged || inboxChanged || image !== null || moveChanged
    : Boolean(title || description) || image !== null || spaceId !== initialSpaceId || kind !== defaultDeckKind(initialSpace?.kind ?? 'custom')
      || icon !== (initialSpace?.icon ?? 'layers') || color !== '#878787' || style !== 'symbol';
  function finishWithoutUpload() {
    if (error) void catalogStore(source).refresh();
    onSaved();
  }
  const dismiss = useFormDismiss(dirty, closeDisabled, awaitingCover ? finishWithoutUpload : onCancel);
  useEffect(() => {
    onDirtyChange(dirty || saving || reading || loadingArt);
    return () => onDirtyChange(false);
  }, [dirty, saving, reading, loadingArt, onDirtyChange]);
  useEffect(() => { if (unavailable) coverDrag.current = null; }, [unavailable]);
  useEffect(() => () => reader.current?.abort(), []);
  useEffect(() => () => artRequest.current?.abort(), []);
  useEffect(() => {
    if (!original) return;
    if (!editedFields.current.has('title')) setTitle(original.title);
    if (!editedFields.current.has('description')) setDescription(original.description);
    if (!editedFields.current.has('icon')) setIcon(original.icon);
    if (!editedFields.current.has('color')) setColor(original.color);
    if (!editedFields.current.has('style')) setStyle(original.style ?? 'symbol');
    if (!editedFields.current.has('cover')) setCover(original.cover ?? null);
    if (!editedFields.current.has('coverPosition')) setCoverPosition(original.coverPosition ?? 50);
  }, [original]);
  useEffect(() => { if (!editedFields.current.has('inbox')) setInbox(Boolean(original && catalog.inboxDeckId === original.id)); }, [catalog.inboxDeckId, original?.id]);

  function selectImage(file: File | undefined, art?: DeckArt) {
    if (!file) return;
    reader.current?.abort();
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) { setImageError('imageType'); setReading(false); return; }
    if (file.size > 5 * 1024 * 1024) { setImageError('imageSize'); setReading(false); return; }
    const nextReader = new FileReader();
    reader.current = nextReader;
    setReading(true); setImageError(''); setNotice('');
    nextReader.onload = () => {
      if (reader.current !== nextReader) return;
      editedFields.current.add('style');
      setImage({ data: String(nextReader.result), name: file.name, art }); setStyle('artwork'); setReading(false);
      if (art) { editedFields.current.add('color'); setColor(art.tone.toLowerCase()); }
    };
    nextReader.onerror = () => { if (reader.current === nextReader) { setImageError('imageReadFailed'); setReading(false); } };
    nextReader.readAsDataURL(file);
  }
  // A library cover goes through the same upload as a user file; its tone becomes the band color.
  async function pickArt(art: DeckArt) {
    if (unavailable) return;
    artRequest.current?.abort();
    const active = new AbortController();
    artRequest.current = active;
    setLoadingArt(true); setImageError('');
    try {
      const response = await fetch(art.url, { signal: active.signal });
      if (!response.ok) throw new Error('Cover unavailable');
      const blob = await response.blob();
      if (active.signal.aborted) return;
      selectImage(new File([blob], art.id + '.webp', { type: 'image/webp' }), art);
    } catch { if (!active.signal.aborted) setImageError('artFailed'); }
    finally { if (artRequest.current === active) setLoadingArt(false); }
  }
  function clearImageError() {
    setImageError('');
    if (fileInput.current) fileInput.current.value = '';
  }
  function removeImage() {
    editedFields.current.add('cover');
    reader.current?.abort(); reader.current = null;
    setImage(null); setCover(null); setReading(false); clearImageError();
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitDisabled || busy.current || dismiss.confirmation) return;
    busy.current = true; setSaving(true); setNotice('');
    try {
      const upload = style === 'artwork' ? image : null;
      if (!awaitingCover) {
        const metadata = { title: title.trim(), icon, color, description: description.trim(), style, coverPosition };
        const action: CatalogAction = original ? { action: 'update-deck', deckId: original.id, ...metadata, cover }
          : { action: 'create-deck', deckId: newDeckId, spaceId, kind, ...metadata, style: upload ? 'symbol' : style };
        if (!await onSubmit(action)) { setNotice('changeUnconfirmed'); return; }
        if (original && inboxChanged && !await onSubmit({ action: 'set-inbox-deck', deckId: inbox ? original.id : null })) { setNotice('changeUnconfirmed'); return; }
        if (original && moveChanged && !await onSubmit({ action: 'move-deck', deckId: original.id, spaceId: moveSpaceId, beforeDeckId })) { setNotice('changeUnconfirmed'); return; }
      }
      if (upload) {
        // 2026-11-18: once the deck settings are confirmed, retry only the upload; replaying metadata can restore an old cover.
        setAwaitingCover(true);
        if (!await onSubmit({ action: 'upload-cover', deckId: original?.id ?? newDeckId, dataUrl: upload.data })) return;
      }
      onSaved();
    } catch { setNotice('saveFailed'); }
    finally { busy.current = false; setSaving(false); }
  }
  const heading = creation.editing ? settings.editDeck : t.newDeck;
  let submitLabel = creation.editing ? t.save : t.create;
  if (awaitingCover) submitLabel = saving ? settings.coverPending : settings.retryUpload;
  const submitDisabled = disabled || closeDisabled || staleDeck || (!awaitingCover && (slotMissing || !title.trim() || !spaceId || Boolean(imageError)));
  return <Dialog.Root open={layer.open} onOpenChange={open => { if (!open) dismiss.requestClose(); }}>
    <Dialog.Portal>
      <Dialog.Overlay className="deck-settings-overlay" />
      <HeldWhileClosing open={layer.open} ref={layer.ref}><Dialog.Content className="deck-settings-dialog dialog-panel" aria-describedby={undefined}
        onPointerDownOutside={event => event.preventDefault()}
        onEscapeKeyDown={event => { event.preventDefault(); event.stopPropagation(); dismiss.escape(); }}
        onCloseAutoFocus={event => { event.preventDefault(); if (opener.current?.isConnected) moveFocus(opener.current, { preventScroll: true }); }}>
        <form className="deck-settings-form" onSubmit={event => void submit(event)} aria-busy={closeDisabled}>
          <DialogHeader className="deck-settings-modal-heading" title={awaitingCover && !creation.editing ? settings.created : heading}>
            <DialogCloseButton iconSize={20} disabled={closeDisabled} aria-label={t.closeForm} onClick={dismiss.requestClose} />
          </DialogHeader>
          <div className="deck-settings-layout">
            <div className="deck-settings-main">
              <div className="deck-settings-fields dialog-body">
                <fieldset disabled={unavailable}>
                  <label className="deck-settings-modal-name catalog-field"><span className="deck-settings-label">{settings.deckName}</span><input className="control-field" value={title} onChange={event => { editedFields.current.add('title'); setTitle(event.target.value); }} maxLength={120} required autoFocus /></label>
                  {!original && <>
                    <label className="catalog-field"><span className="deck-settings-label">{t.space}</span><select className="control-field" value={spaceId} onChange={event => { const selected = catalog.spaces.find(space => space.id === event.target.value); setSpaceId(event.target.value); setKind(defaultDeckKind(selected?.kind ?? 'custom')); }} required>{catalog.spaces.map(space => <option key={space.id} value={space.id}>{space.title}</option>)}</select></label>
                    <label className="catalog-field"><span className="deck-settings-label">{t.deckType}</span><select className="control-field" value={kind} onChange={event => setKind(event.target.value as DeckKind)}>{Object.entries(deckKinds).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
                  </>}
                  <div className="deck-settings-cover">
                    <span className="deck-settings-label">{settings.coverImage}</span>
                    <div className={`deck-settings-preview catalog-deck-cover catalog-cover-${style}` + (canMoveCover ? ' is-cover-draggable' : '')}
                      style={coverStyle(previewDeck)}
                      role={canMoveCover ? 'slider' : 'img'} aria-label={canMoveCover ? t.imagePosition : t.preview}
                      tabIndex={canMoveCover ? 0 : undefined} aria-valuemin={canMoveCover ? 0 : undefined} aria-valuemax={canMoveCover ? 100 : undefined}
                      aria-valuenow={canMoveCover ? coverPosition : undefined} aria-orientation={canMoveCover ? 'vertical' : undefined} title={canMoveCover ? t.dragImage : undefined}
                      onPointerDown={canMoveCover ? event => { if (event.button !== 0 || coverDrag.current) return; moveFocus(event.currentTarget); coverDrag.current = { pointer: event.pointerId, y: event.clientY, position: coverPosition, height: event.currentTarget.getBoundingClientRect().height || 1 }; event.currentTarget.setPointerCapture(event.pointerId); } : undefined}
                      onPointerMove={canMoveCover ? event => { const drag = coverDrag.current; if (drag?.pointer === event.pointerId) moveCover(drag.position - (event.clientY - drag.y) / drag.height * 100); } : undefined}
                      onPointerUp={event => { if (coverDrag.current?.pointer === event.pointerId) coverDrag.current = null; }}
                      onPointerCancel={cancelCoverDrag} onLostPointerCapture={cancelCoverDrag}
                      onKeyDown={canMoveCover ? event => {
                        const step = event.shiftKey ? 10 : 2;
                        if (event.key === 'ArrowUp') { event.preventDefault(); moveCover(coverPosition + step); }
                        else if (event.key === 'ArrowDown') { event.preventDefault(); moveCover(coverPosition - step); }
                        else if (event.key === 'Home') { event.preventDefault(); moveCover(0); }
                        else if (event.key === 'End') { event.preventDefault(); moveCover(100); }
                      } : undefined}>
                      <CoverFace deck={previewDeck} counts={previewCounts} source={source} imageUrl={previewImage} inbox={inbox} />
                    </div>
                    {artwork && <div className="deck-settings-position-help">
                      <span>{coverSource}</span>
                      <span>{settings.positionHelp} · <span className="page-number">{coverPosition}%</span></span>
                      <div className="deck-settings-nudge">
                        <Button type="button" size="icon" variant="outline" aria-label={settings.up} title={settings.up} disabled={unavailable || coverPosition === 100} onClick={() => moveCover(coverPosition + 1)}><ArrowUp size={16} /></Button>
                        <Button type="button" size="icon" variant="outline" aria-label={settings.down} title={settings.down} disabled={unavailable || coverPosition === 0} onClick={() => moveCover(coverPosition - 1)}><ArrowDown size={16} /></Button>
                      </div>
                    </div>}
                  </div>
                  {artwork ? <p className="deck-settings-color-note">{settings.artColor}</p> : <div className="deck-settings-color">
                    <label className="deck-settings-color-toggle"><input type="checkbox" role="switch" checked={showColor} aria-expanded={showColor} aria-controls="deck-settings-color-picker" onChange={event => setShowColor(event.target.checked)} /><span>{settings.customColor}</span></label>
                    {showColor && <label id="deck-settings-color-picker" className="deck-settings-color-picker"><span className="visually-hidden">{t.color}</span><input className="control-field" type="color" value={color} onChange={event => { editedFields.current.add('color'); setColor(event.target.value); }} /><span className="page-number">{color.toUpperCase()}</span></label>}
                  </div>}
                  {/* 2026-11-08: Inbox sits in the main form — it is the deck's role, not an extra. Decks without Tasks cannot take it. */}
                  {original && <label className="deck-settings-inbox"><input type="checkbox" checked={inbox} disabled={!deckCanBeInbox(original.kind)} onChange={event => { editedFields.current.add('inbox'); setInbox(event.target.checked); }} /><Inbox size={15} /><strong>{t.inboxDeck}</strong><span>{deckCanBeInbox(original.kind) ? t.inboxHelp : t.inboxTasksOnly}</span></label>}
                </fieldset>
                <details className="deck-settings-more" open={!original || undefined}>
                  <summary>{settings.more}</summary>
                  <fieldset disabled={unavailable}>
                    <label className="catalog-field"><span className="deck-settings-label">{t.description}</span><textarea className="control-field" value={description} onChange={event => { editedFields.current.add('description'); setDescription(event.target.value); }} rows={2} maxLength={2000} /></label>
                  </fieldset>
                  {original && <details className="deck-move-settings">
                    <summary>{t.moveDeck}</summary>
                    <fieldset disabled={unavailable}>
                      <label className="catalog-field"><span className="deck-settings-label">{t.space}</span><select className="control-field" value={moveSpaceId} aria-invalid={spaceMissing || undefined} onChange={event => setChosenSlot({ spaceId: event.target.value, beforeDeckId: null })}>{spaceMissing && <option value={moveSpaceId} disabled>{t.spaceRemoved}</option>}{catalog.spaces.map(space => <option key={space.id} value={space.id}>{space.title}</option>)}</select></label>
                      <label className="catalog-field"><span className="deck-settings-label">{t.position}</span><select className="control-field" value={beforeDeckId ?? ''} aria-invalid={neighborMissing || undefined} disabled={spaceMissing} onChange={event => setChosenSlot({ spaceId: moveSpaceId, beforeDeckId: event.target.value || null })}>{neighborMissing && <option value={beforeDeckId!} disabled>{settings.slotMissing}</option>}<option value="">{t.atEnd}</option>{siblings.map(deck => <option key={deck.id} value={deck.id}>{t.beforeDeck(deck.title)}</option>)}</select></label>
                    </fieldset>
                  </details>}
                </details>
              </div>
            </div>
            <section className="deck-settings-picker glass-panel" aria-label={settings.pickCover}>
              <div className="deck-settings-picker-heading panel-head">
                <h3 className="panel-title">{settings.pickCover}</h3>
                <div className="control-segmented" role="tablist" aria-label={settings.pickCover} onKeyDown={navigateTabs}>
                  {(['browse', 'upload', 'icon'] as const).map(tab => <button key={tab} type="button" role="tab" id={`deck-cover-tab-${tab}`} aria-controls={`deck-cover-panel-${tab}`} aria-selected={coverTab === tab} tabIndex={coverTab === tab ? 0 : -1} disabled={unavailable} onClick={() => { setCoverTab(tab); if (tab === 'icon' && style !== 'artwork') clearImageError(); }}>{settings[tab]}</button>)}
                </div>
              </div>
              <div className="deck-settings-picker-content">
                <div role="tabpanel" id="deck-cover-panel-browse" aria-labelledby="deck-cover-tab-browse" hidden={coverTab !== 'browse'}>
                  <CoverLibrary selected={artwork ? selectedArt : undefined} disabled={unavailable} onPick={art => void pickArt(art)} />
                </div>
                <div role="tabpanel" id="deck-cover-panel-upload" aria-labelledby="deck-cover-tab-upload" hidden={coverTab !== 'upload'} tabIndex={0}>
                  <fieldset disabled={unavailable} className="deck-settings-upload">
                    <input ref={fileInput} id="deck-cover-file" type="file" className="visually-hidden" tabIndex={-1} aria-label={t.customImage} aria-describedby={imageError ? 'deck-cover-error' : undefined} aria-invalid={Boolean(imageError) || undefined} accept="image/png,image/jpeg,image/webp" onChange={event => selectImage(event.target.files?.[0])} />
                    <Image size={32} aria-hidden="true" />
                    <Button type="button" variant="outline" aria-describedby={imageError ? 'deck-cover-error' : undefined} onClick={() => fileInput.current?.click()}>{settings.chooseFile}</Button>
                    {!awaitingCover && <><p>{settings.uploadHint}</p><p>{settings.uploadTiming}</p></>}
                    {coverSource && <span className="deck-settings-file-name">{coverSource}</span>}
                  </fieldset>
                </div>
                <div role="tabpanel" id="deck-cover-panel-icon" aria-labelledby="deck-cover-tab-icon" hidden={coverTab !== 'icon'} tabIndex={0}>
                  <fieldset disabled={unavailable}>
                    <label className="catalog-field"><span className="deck-settings-label">{t.appearance}</span><select className="control-field" value={style} onChange={event => { editedFields.current.add('style'); setStyle(event.target.value as DeckStyle); if (event.target.value !== 'artwork') clearImageError(); }}><option value="symbol">{t.labelSymbol}</option><option value="artwork">{t.labelArtwork}</option><option value="minimal">{t.labelMinimal}</option></select></label>
                    <label className="catalog-field"><span className="deck-settings-label">{t.icon}</span><select className="control-field" value={icon} onChange={event => { editedFields.current.add('icon'); setIcon(event.target.value); }}>{Object.entries(deckIconNames()).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
                  </fieldset>
                </div>
              </div>
              {imageError && <div className="deck-cover-error"><p id="deck-cover-error" role="alert">{t[imageError]}</p>
                <Button type="button" size="sm" variant="outline" disabled={unavailable} onClick={clearImageError}>{settings.ignoreFile}</Button></div>}
              <div className="deck-settings-picker-footer">
                {(cover || image) && <Button className="deck-settings-remove" type="button" size="sm" variant="ghost" disabled={unavailable} onClick={removeImage}>{t.removeImage}</Button>}
                {coverTab === 'browse' && deckArt.length > 0 && <p className="deck-art-credit"><Sparkles size={16} aria-hidden="true" /><span>{settings.artCredit}<strong>{settings.artEngine}</strong></span></p>}
              </div>
            </section>
          </div>
          <footer className="deck-settings-modal-actions dialog-foot">
            {formNotice && <p className={saving ? 'catalog-notice' : 'inline-error'} role={saving ? 'status' : 'alert'}>{formNotice}</p>}
            {dismiss.confirmation || <div>
              <Button type="button" variant="ghost" disabled={closeDisabled} onClick={awaitingCover ? finishWithoutUpload : dismiss.requestClose}>{awaitingCover ? settings.finish : t.cancel}</Button>
              <Button className="action-mint" type="submit" disabled={submitDisabled}>{closeDisabled && <LoaderCircle size={14} className="spin" />}{submitLabel}</Button>
            </div>}
          </footer>
        </form>
      </Dialog.Content></HeldWhileClosing>
    </Dialog.Portal>
  </Dialog.Root>;
}
