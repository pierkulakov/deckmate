import { readStoredValue } from '../storage.ts';
import { runLabel } from '../run-label.ts';
import { Bookmark, Check, GripVertical, Users, X } from 'lucide-react';
import { createContext, memo, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent, ReactNode } from 'react';
import { DndContext, DragOverlay, KeyboardSensor, PointerSensor, closestCenter, useSensor, useSensors, type CollisionDetection, type UniqueIdentifier } from '@dnd-kit/core';
import { Title as DialogTitle } from '@radix-ui/react-dialog';
import { SortableContext, arrayMove, rectSortingStrategy, sortableKeyboardCoordinates, useSortable, type SortingStrategy } from '@dnd-kit/sortable';
import { currentRunsByOwner, catalogHandPositions, dueBadgeOf, getCatalogHands, groupCardsByStateFlow, isoWeekStart, localIsoDate, ownerCardsOfMilestone, pinnedMilestoneOf, splitDueCards, summarizeDoneWeek, type CatalogHand, type DueCardsSplit, type OwnerRunCards } from '../../src/catalog-hand.ts';
import { type CatalogCard, type CatalogDeck, type MilestoneRecord, type RunRecord } from '../../src/catalog-contracts.ts';
import type { WorkspaceSnapshot } from '../../src/workspace-contracts.ts';
import type { ProjectTag } from '../../src/project-tags.ts';
import { useCatalog } from '../useCatalog.ts';
import { InitialScreenPart, useInitialSection, type InitialReady } from '../opening-ready.ts';
import { buildCatalogLookups, type CatalogLookups, type ChecklistProgress } from '../catalog-lookups.ts';
import { formatPlanningDate, metrics, workdaysUntil } from '../planning-metrics.ts';
import { navigateToPlanning } from '../planning-navigation.ts';
import { CardTransferContext, CatalogCardTile } from './CatalogCardTile.tsx';
import { CardDragFace, captureCardDragPreview, type CardDragPreview } from './CardDragPresentation.tsx';
import { CardOwnerAvatar, CardQuickSettings, type CardQuickSettingsTab } from './CardQuickSettings.tsx';
import { CardTags } from './CardTags.tsx';
import { CardMetrics } from './CardMetrics.tsx';
import { EffortIcon } from './EffortIcon.tsx';
import { currentMember } from '../current-member.ts';
import { moveFocus } from '../focus.ts';
import { QuickSettingsList, QuickSettingsPopover } from './QuickSettingsList.tsx';
import { readMotionTokens } from '../motion.ts';
import { useCardLayoutMotion } from '../useCardLayoutMotion.ts';
import { AgentQueueHint } from './AgentQueueHint.tsx';
import type { ShortcutScreen } from '../keyboard-shortcuts.ts';
import { ShortcutsHelp } from './ShortcutsHelp.tsx';
import { formatShortcut } from '../shortcut-format.ts';
import { navigateTabs } from '../tab-navigation.ts';
import { Button } from './ui/button.tsx';
import { EmptyState } from './EmptyState.tsx';
import { LoadingState } from './LoadingState.tsx';
import type { PlanningTarget } from './PlanningScope.tsx';
import { defineText, englishPlural, locale, russianPlural, useLang, useText, type Lang } from '../i18n.ts';
import { ReservedText } from '../ReservedText.tsx';
import { kindLabel, stateLabel } from '../locales/common.ts';
import '../hand.css';
import '../hand-planning.css';

const text = defineText({
  yourHand: 'Your Hand',
  hand: 'Hand',
  yourDueCards: 'Your due cards',
  teamDueCards: 'Team due cards',
  memberDueCards: (member: string) => `Due cards: ${member}`,
  yourRuns: 'Your Runs',
  dueCards: 'Due cards',
  runs: 'Runs',
  tabWithCount: (label: string, count: number) => `${label}, ${count.toLocaleString(locale())} ${englishPlural(count, 'card', 'cards')}`,
  addToHand: 'Add to Hand',
  addCard: (title: string) => `Add to Hand: ${title}`,
  removeFromHand: 'Remove from Hand',
  pinnedMilestone: 'Pinned Milestone',
  bookmarks: 'Bookmarks',
  teamHands: 'Team Hands',
  showTeamDue: 'Show team cards',
  showMemberDue: (member: string) => `Show cards for ${member}`,
  doneCards: 'Done Cards',
  dueNow: 'Due now',
  dueSoon: 'Due soon',
  dueLater: 'Due later',
  seeFullMilestone: 'See full Milestone',
  due: 'Due',
  bookmark: 'Bookmark',
  agent: 'Agent',
  human: 'Human',
  noBookmarks: 'No bookmarked cards yet. Open a card and choose “Bookmark Card” in its menu.',
  cardCount: (count: number) => `${count.toLocaleString(locale())} ${englishPlural(count, 'card', 'cards')}`,
  emptyMemberHand: 'There are no cards in Hand. Add them by selecting cards in Decks.',
  emptyHand: 'Select cards in Decks, then choose this member’s Hand.',
  // 2026-11-10: without write access the caption cannot promise an action, so the read-only copy stays observational.
  emptyHandReadOnly: 'No cards in this Hand yet.',
  chooseCards: 'Choose cards in Decks',
  totalEffort: (effort: number) => `Sum of the cards’ own Effort, excluding Sub Card totals: ${effort.toLocaleString(locale())}`,
  effortWord: 'Effort',
  showAllTitle: 'Show every member’s Hand',
  allHands: 'All Hands',
  overviewHint: 'To change a Hand, turn off All Hands.',
  whoseHand: 'Whose Hand',
  planningFor: 'Planning for',
  chooseMember: 'Choose a member',
  handOf: (member: string) => `Hand: ${member}`,
  empty: 'Empty',
  loading: 'Loading Hand…',
  noMembersTitle: 'The team has no members yet',
  noMembersDescription: 'Add project members to give people and agents their own Hands.',
  // 2026-11-10: a read-only copy cannot add members, so the action and its promise are writable-only.
  noMembersReadOnly: 'Hands appear here once the project has members.',
  openMembers: 'Members…',
  handSections: 'Hand sections',
  invalidMember: 'The member in this link is not on this team. Choose a member to open their Hand.',
  card: 'Card',
  doneSummary: (count: number, effort: number, lastCount: number, lastEffort: number, total: number) => `This week: ${count.toLocaleString(locale())} ${englishPlural(count, 'card', 'cards')} · Effort ${effort.toLocaleString(locale())}\nLast week: ${lastCount.toLocaleString(locale())} · ${lastEffort.toLocaleString(locale())}\nTotal in the pile: ${total.toLocaleString(locale())}`,
  doneThisWeek: (count: number, effort: number) => `This week: ${count.toLocaleString(locale())}
Effort ${effort.toLocaleString(locale())}`,
  doneLastWeek: (count: number, effort: number) => `Last week: ${count.toLocaleString(locale())} · Effort ${effort.toLocaleString(locale())}`,
  noDoneCards: 'No accepted cards in this pile yet.',
  dragInstructions: (enter: string, space: string, arrows: string, escape: string) => `Press ${enter} to choose a position, or ${space} to pick up the card. ${arrows} change its position, ${space} drops it, and ${escape} cancels the move.`,
  dragStart: (card: string) => `Picked up card “${card}”.`,
  dragOver: (card: string, position: number, total: number) => `Card “${card}”, position ${position.toLocaleString(locale())} of ${total.toLocaleString(locale())}.`,
  outsideHand: 'Outside the Hand.',
  dragEnd: (card: string, position: number) => `Card “${card}” moved to position ${position.toLocaleString(locale())}.`,
  dragCancelled: 'Move cancelled.',
  queue: (count: number) => `Queued: ${count.toLocaleString(locale())}`,
  noDeck: 'No deck',
  moveInHand: (title: string) => `Move in Hand: ${title}`,
  reorderTitle: 'Choose a position, or drag to reorder',
  positionFor: (title: string) => `position for “${title}”`,
  choosePosition: (title: string) => `Choose a position for “${title}”`,
  slotPosition: (n: number) => `Slot ${n.toLocaleString(locale())}`,
  queuePosition: (n: number) => `Queue ${n.toLocaleString(locale())}`,
  noDueCards: 'No cards with a due date for this member.',
  openRunTimeline: (label: string) => `Open ${label} in Timeline`,
  noOwnedMilestone: 'No cards assigned to this member in this Milestone.',
  noOwnedRun: 'No cards assigned to this member in this Run.',
  removeCard: (title: string) => `Remove from Hand: ${title}`,
  refreshData: 'Refresh data',
  runWorkload: (effort: number, unestimated: number, days: number) => `Active Effort: ${effort.toLocaleString(locale())} · Unestimated: ${unestimated.toLocaleString(locale())} · Workdays left: ${days.toLocaleString(locale())}`,
}, {
  yourHand: 'Ваш Hand',
  hand: 'Hand',
  yourDueCards: 'Ваши карточки по срокам',
  teamDueCards: 'Сроки команды',
  memberDueCards: (member: string) => `Карточки по срокам: ${member}`,
  yourRuns: 'Ваши Run',
  dueCards: 'Карточки по срокам',
  runs: 'Run',
  tabWithCount: (label: string, count: number) => `${label}, ${count.toLocaleString(locale())} ${russianPlural(count, 'карточка', 'карточки', 'карточек')}`,
  addToHand: 'В Hand',
  addCard: (title: string) => `В Hand: ${title}`,
  removeFromHand: 'Убрать из Hand',
  pinnedMilestone: 'Закреплённый Milestone',
  bookmarks: 'Закладки',
  teamHands: 'Hand команды',
  showTeamDue: 'Показать карточки команды',
  showMemberDue: (member: string) => `Только карточки участника: ${member}`,
  doneCards: 'Принятые карточки',
  dueNow: 'Срок наступил',
  dueSoon: 'Срок скоро',
  dueLater: 'Срок позже',
  seeFullMilestone: 'Показать Milestone целиком',
  due: 'Срок',
  bookmark: 'Закладка',
  agent: 'Агент',
  human: 'Человек',
  noBookmarks: 'Закладок пока нет. Откройте карточку и добавьте закладку в её меню.',
  cardCount: (count: number) => `${count.toLocaleString(locale())} ${russianPlural(count, 'карточка', 'карточки', 'карточек')}`,
  emptyMemberHand: 'В Hand нет карточек. Добавьте их через выделение в Decks.',
  emptyHand: 'Выберите карточки в Decks, затем укажите Hand этого участника.',
  emptyHandReadOnly: 'В этом Hand пока нет карточек.',
  chooseCards: 'Выбрать карточки в Decks',
  totalEffort: (effort: number) => `Сумма собственных оценок карточек, без суммы Sub Cards: ${effort.toLocaleString(locale())}`,
  effortWord: 'Оценка',
  showAllTitle: 'Показать Hand всех участников',
  allHands: 'Все Hand',
  overviewHint: 'Чтобы изменить Hand, выключите обзор всех Hand.',
  whoseHand: 'Чей Hand',
  planningFor: 'Планирование для участника',
  chooseMember: 'Выберите участника',
  handOf: (member: string) => `Hand: ${member}`,
  empty: 'Пусто',
  loading: 'Загружаем Hand…',
  noMembersTitle: 'Состав команды ещё не задан',
  noMembersDescription: 'Добавьте участников проекта, чтобы у людей и агентов появились свои Hand.',
  noMembersReadOnly: 'Hand появятся здесь, когда в проекте будут участники.',
  openMembers: 'Участники…',
  handSections: 'Разделы Hand',
  invalidMember: 'Участника из ссылки нет в команде. Выберите участника, чтобы открыть его Hand.',
  card: 'Карточка',
  doneSummary: (count: number, effort: number, lastCount: number, lastEffort: number, total: number) => `За неделю: карточек ${count.toLocaleString(locale())} · оценка ${effort.toLocaleString(locale())}\nЗа прошлую неделю: ${lastCount.toLocaleString(locale())} · ${lastEffort.toLocaleString(locale())}\nВсего в стопке: ${total.toLocaleString(locale())}`,
  doneThisWeek: (count: number, effort: number) => `За неделю: ${count.toLocaleString(locale())}
Оценка ${effort.toLocaleString(locale())}`,
  doneLastWeek: (count: number, effort: number) => `За прошлую неделю: ${count.toLocaleString(locale())} · оценка ${effort.toLocaleString(locale())}`,
  noDoneCards: 'В стопке пока нет принятых карточек.',
  dragInstructions: (enter: string, space: string, arrows: string, escape: string) => `Нажмите ${enter}, чтобы выбрать позицию, или ${space.toLowerCase()}, чтобы поднять карточку. ${arrows} меняют позицию, ${space.toLowerCase()} завершает перенос, ${escape} отменяет.`,
  dragStart: (card: string) => `Поднята карточка «${card}».`,
  dragOver: (card: string, position: number, total: number) => `Карточка «${card}», позиция ${position.toLocaleString(locale())} из ${total.toLocaleString(locale())}.`,
  outsideHand: 'За пределами Hand.',
  dragEnd: (card: string, position: number) => `Карточка «${card}» перемещена на позицию ${position.toLocaleString(locale())}.`,
  dragCancelled: 'Перенос отменён.',
  queue: (count: number) => `В очереди: ${count.toLocaleString(locale())}`,
  noDeck: 'Без колоды',
  moveInHand: (title: string) => `Переместить в Hand: ${title}`,
  reorderTitle: 'Выберите позицию или перетащите карточку',
  positionFor: (title: string) => `позиция для «${title}»`,
  choosePosition: (title: string) => `Выберите позицию для «${title}»`,
  slotPosition: (n: number) => `Слот ${n.toLocaleString(locale())}`,
  queuePosition: (n: number) => `Очередь: ${n.toLocaleString(locale())}`,
  noDueCards: 'У этого участника нет карточек со сроком.',
  openRunTimeline: (label: string) => `Открыть ${label} в Timeline`,
  noOwnedMilestone: 'В этом Milestone нет карточек выбранного участника.',
  noOwnedRun: 'В этом Run нет карточек выбранного участника.',
  removeCard: (title: string) => `Убрать из Hand: ${title}`,
  refreshData: 'Обновить данные',
  runWorkload: (effort: number, unestimated: number, days: number) => `Оценка активных: ${effort.toLocaleString(locale())} · Без оценки: ${unestimated.toLocaleString(locale())} · ${russianPlural(days, 'Рабочий день остался', 'Рабочих дней осталось', 'Рабочих дней осталось')}: ${days.toLocaleString(locale())}`,
});

const HAND_SLOT_COUNT = 7;
const handPointerOptions = { activationConstraint: { distance: 6 } };
// 2026-11-18: Enter opens the position picker; Space keeps the existing lift/drop gesture.
const handKeyboardOptions = { coordinateGetter: sortableKeyboardCoordinates, keyboardCodes: { start: ['Space'], end: ['Space', 'Enter', 'Tab'], cancel: ['Escape'] } };
const HandMotionContext = createContext<{ duration: number; easing: string } | null>(null);
const HandPositionContext = createContext<((card: CatalogCard, anchor: HTMLButtonElement) => void) | null>(null);
// 2026-11-10: a 147px tile cannot preview its new position in a 30px queue row; cross-surface drops commit on release.
const handSorting: SortingStrategy = args => {
  if ((args.activeIndex < HAND_SLOT_COUNT) !== (args.overIndex < HAND_SLOT_COUNT)) return null;
  return rectSortingStrategy(args);
};

function createHandCollisions() {
  let previousId: UniqueIdentifier | null = null;
  const boxes = new Map<Element, { rect: DOMRect; done?: DOMRect }>();
  let observer: ResizeObserver | undefined;
  const invalidate = () => boxes.clear();
  function reset() {
    previousId = null; invalidate(); observer?.disconnect(); observer = undefined;
    window.removeEventListener('scroll', invalidate, true); window.removeEventListener('resize', invalidate);
  }
  function begin() {
    reset(); observer = new ResizeObserver(invalidate);
    window.addEventListener('scroll', invalidate, true); window.addEventListener('resize', invalidate);
  }
  const detect: CollisionDetection = args => {
    const pointer = args.pointerCoordinates;
    if (!pointer) return closestCenter(args);
    // 2026-11-10: the gaps belong to the row too. Resting rectangles, not animated faces, decide which slot makes room.
    const regions = new Map<Element, boolean>();
    const containers = args.droppableContainers.filter(container => {
      const region = container.node.current?.closest('.hand-slots, .hand-queue ul');
      if (!region) return false;
      if (!regions.has(region)) {
        let bounds = boxes.get(region);
        if (!bounds) {
          bounds = { rect: region.getBoundingClientRect(), done: region.querySelector('.hand-slot-done')?.getBoundingClientRect() };
          boxes.set(region, bounds); observer?.observe(region);
        }
        const { rect, done } = bounds;
        const inDone = done && pointer.x >= done.left && pointer.x <= done.right && pointer.y >= done.top && pointer.y <= done.bottom;
        regions.set(region, !inDone && pointer.x >= rect.left && pointer.x <= rect.right && pointer.y >= rect.top && pointer.y <= rect.bottom);
      }
      return regions.get(region);
    });
    const hits = closestCenter({ ...args, droppableContainers: containers,
      collisionRect: { ...args.collisionRect, left: pointer.x - args.collisionRect.width / 2, top: pointer.y - args.collisionRect.height / 2 } });
    let target = hits[0];
    const previous = hits.find(hit => hit.id === previousId);
    const from = previous && args.droppableRects.get(previous.id);
    const to = target && args.droppableRects.get(target.id);
    if (previous && from && to && previous.id !== target.id) {
      const dx = to.left + to.width / 2 - from.left - from.width / 2;
      const dy = to.top + to.height / 2 - from.top - from.height / 2;
      const distance = Math.hypot(dx, dy);
      const across = ((pointer.x - from.left - from.width / 2) * dx + (pointer.y - from.top - from.height / 2) * dy) / distance;
      // 2026-11-10: an 8px dead zone on either side of the midpoint prevents a slow hand from reversing a slide.
      if (across < distance / 2 + 8) target = previous;
    }
    previousId = target?.id ?? null;
    return target ? [target] : [];
  };
  return { detect, begin, reset };
}
/** Planning tabs collect the selected member's next actions. */
const handTabs = ['due', 'runs', 'milestone', 'bookmarks', 'team'] as const;
type HandTab = typeof handTabs[number];
type HandScroll = { project: string; source: WorkspaceSnapshot['source']; member: string; tab: HandTab; all: boolean; top: number };

/** null means no linked tab: Hand picks the first planning tab that holds cards once the catalog is known. */
function linkedHandTab(): HandTab | null {
  const linked = new URLSearchParams(location.search).get('handTab');
  if (linked === null) return null;
  return handTabs.find(tab => tab === linked) ?? 'bookmarks';
}

// Hand has no shortcuts of its own: the overview lists the app-wide ones.
const handShortcutScreens: readonly ShortcutScreen[] = ['app'];
// All Hands persists in localStorage and can be shared with ?hands=all.
const ALL_HANDS_STORAGE_KEY = 'deckmate-hand-all';

function linkedAllHands(): boolean {
  if (new URLSearchParams(location.search).get('hands') === 'all') return true;
  try { return readStoredValue(localStorage, ALL_HANDS_STORAGE_KEY) === 'true'; } catch { return false; }
}

export function Hand({ snapshot, refreshKey, onOpenCard: openCard, onOpenMembers, onInitialReady }: {
  onInitialReady?: InitialReady;
  snapshot: WorkspaceSnapshot;
  refreshKey: number;
  onOpenCard: (id: string) => void;
  /** 2026-11-06: the no-members empty state opens the same registry dialog as the app menu. */
  onOpenMembers: () => void;
}) {
  const { catalog, error, pending, edit, refresh } = useCatalog(snapshot, refreshKey);
  useInitialSection(onInitialReady, Boolean(catalog || error));
  const handMutation = useRef(false);
  const viewRef = useRef<HTMLElement>(null);
  const t = useText(text);
  const lang = useLang();
  // Viewing another Hand must not change the acting member used for authorship.
  const [requestedMember, setRequestedMember] = useState(() => new URLSearchParams(location.search).get('handMember'));
  // The URL overrides localStorage, so ?hands=all works even with empty storage.
  const [showAllHands, setShowAllHands] = useState(linkedAllHands);
  const [tab, setTab] = useState<HandTab | null>(linkedHandTab);
  const pendingScroll = useRef<HandScroll | null>(null);
  const activatedTab = useRef<HTMLButtonElement | null>(null);
  const [historyEntry, setHistoryEntry] = useState(0);
  const [quickSettings, setQuickSettings] = useState<{ card: CatalogCard; tab: CardQuickSettingsTab; anchor: HTMLElement } | null>(null);
  // Show all includes the whole team's due dates, beyond the selected member.
  const [showAllDue, setShowAllDue] = useState(false);
  const hands = useMemo(() => catalog ? getCatalogHands(catalog) : [], [catalog]);
  const handPositions = useMemo(() => catalog ? catalogHandPositions(catalog) : new Map<string, Record<string, number>>(), [catalog]);
  const decksById = useMemo(() => new Map(catalog?.decks.map(deck => [deck.id, deck])), [catalog]);
  const members = catalog?.members ?? [];
  const actorId = currentMember(members)?.id;
  // 2026-11-18: a missing link target is not consent to edit the acting member's Hand.
  const savedHand = hands.find(hand => hand.member.id === (requestedMember ?? actorId)) ?? null;
  const selectedMember = savedHand?.member.id ?? '';
  // Apply drops immediately and save in the background; a failure restores the file's order.
  const [droppedOrder, setDroppedOrder] = useState<{ memberId: string; ids: string[] } | null>(null);
  const activeHand = useMemo(() => {
    if (!savedHand || droppedOrder?.memberId !== savedHand.member.id) return savedHand;
    const rank = new Map(droppedOrder.ids.map((id, index) => [id, index]));
    const place = (card: CatalogCard) => rank.get(card.id) ?? Number.MAX_SAFE_INTEGER;
    return { ...savedHand, cards: [...savedHand.cards].sort((left, right) => place(left) - place(right)) };
  }, [savedHand, droppedOrder]);
  // 2026-11-11: the acting member authors changes; the viewed Hand only names the header and planning tabs,
  // so another member's Hand never claims to be "Your" while authorship stays with the acting member.
  const ownHand = Boolean(activeHand && activeHand.member.id === actorId);
  const personalTitle = activeHand && !ownHand ? t.handOf(activeHand.member.label) : t.yourHand;
  const handTitle = showAllHands ? t.allHands : personalTitle;
  const personalDueKey = ownHand ? 'yourDueCards' : 'dueCards';
  const dueTabKey = showAllDue ? 'teamDueCards' : personalDueKey;
  const dueTitle = !showAllDue && !ownHand && activeHand ? t.memberDueCards(activeHand.member.label) : t[dueTabKey];
  const runsTabLabel = ownHand ? t.yourRuns : t.runs;
  const lookups = useMemo(() => catalog ? buildCatalogLookups(catalog.cards, catalog.subCardOrder) : null, [catalog]);
  const writable = snapshot.writable && snapshot.source === 'sandbox';
  const openQuickSettings = useCallback((cardId: string, tab: CardQuickSettingsTab, anchor: HTMLElement) => {
    const card = catalog?.cards.find(item => item.id === cardId);
    if (card) setQuickSettings({ card, tab, anchor });
  }, [catalog]);
  // Hand slots reuse the deck's card tile; selection belongs to Decks, so no checkbox here.
  const tile = (card: CatalogCard, memberId = selectedMember) => lookups && <CatalogCardTile key={card.id} card={card} catalog={catalog ?? undefined} currentMemberId={memberId} handPositions={handPositions.get(card.id)} lookups={lookups} members={members} tagDefinitions={catalog?.projectTags} selected={false} checked={false} selectionActive={false} disabled={pending} selectable={false} onOpen={() => onOpenCard(card.id)} onToggle={() => undefined} onFamilyOpen={family => onOpenCard(family.id)} onQuickSettings={writable ? openQuickSettings : undefined} />;
  const bookmarkedCards = useMemo(() => catalog ? catalog.cards.filter(card => card.bookmarked && !card.archived && !card.deleted) : [], [catalog]);
  // Planning sections use the selected member's due dates, current Runs and pinned Milestone.
  const today = localIsoDate();
  const dueSplit = catalog && activeHand ? splitDueCards(catalog.cards, activeHand.member, today) : null;
  const teamDueSplit = catalog ? splitDueCards(catalog.cards, null, today) : null;
  const shownDueSplit = showAllDue ? teamDueSplit : dueSplit;
  const dueBadge = shownDueSplit ? dueBadgeOf(shownDueSplit) : null;
  const dueCount = shownDueSplit ? shownDueSplit.now.length + shownDueSplit.soon.length + shownDueSplit.later.length : 0;
  const runsByOwner = catalog && activeHand ? currentRunsByOwner(catalog.runs, catalog.cards, activeHand.member, today) : null;
  const runsOwnedCardCount = runsByOwner?.owned.reduce((total, entry) => total + entry.cards.length, 0) ?? 0;
  // The manifest stores the pinned Milestone; do not duplicate that choice locally.
  const pinnedMilestone = catalog ? pinnedMilestoneOf(catalog) : null;
  const milestoneOwnedCards = catalog && activeHand && pinnedMilestone ? ownerCardsOfMilestone(catalog.cards, activeHand.member, pinnedMilestone.id) : [];
  // Show all remains available without personal due dates; hide the section only when entirely empty.
  const dueTabVisible = Boolean(teamDueSplit && dueBadgeOf(teamDueSplit).count > 0);
  const runsTabVisible = Boolean(runsByOwner && (runsByOwner.owned.length > 0 || runsByOwner.withoutCards.length > 0));
  const milestoneTabVisible = Boolean(pinnedMilestone);
  // 2026-12-07: an empty Bookmarks tab hid the due cards beside it. The first choice is kept, so a card that leaves
  // its tab later does not switch the view under the reader; it is set during render to skip a painted extra pass.
  const plannedCounts = [['due', dueCount], ['runs', runsOwnedCardCount], ['milestone', milestoneOwnedCards.length]] as const;
  if (tab === null && catalog && activeHand) setTab(plannedCounts.find(([, count]) => count > 0)?.[0] ?? 'bookmarks');
  const shownTab = tab ?? 'bookmarks';
  const activeTab = shownTab === 'due' && !dueTabVisible || shownTab === 'runs' && !runsTabVisible || shownTab === 'milestone' && !milestoneTabVisible ? 'bookmarks' : shownTab;
  useLayoutEffect(() => {
    pendingScroll.current = history.state?.deckmateHandScroll ?? null;
  }, []);
  useEffect(() => {
    function restoreHand() {
      const params = new URLSearchParams(location.search);
      if (params.get('view') !== 'hand') return;
      pendingScroll.current = history.state?.deckmateHandScroll ?? null;
      activatedTab.current = null;
      setQuickSettings(null);
      setRequestedMember(params.get('handMember'));
      setShowAllHands(linkedAllHands());
      setTab(linkedHandTab());
      setHistoryEntry(entry => entry + 1);
    }
    window.addEventListener('popstate', restoreHand);
    return () => window.removeEventListener('popstate', restoreHand);
  }, []);
  useLayoutEffect(() => {
    // 2026-11-18: replacing the overview with Team details can move the focused tab across several screens.
    if (activatedTab.current && document.activeElement === activatedTab.current) activatedTab.current.scrollIntoView({ block: 'nearest' });
    activatedTab.current = null;
  }, [activeTab]);
  useLayoutEffect(() => {
    const saved = pendingScroll.current;
    if (!catalog || !saved) return;
    if (saved.project !== catalog.rootIdentity || saved.source !== snapshot.source || saved.member !== selectedMember
      || saved.tab !== activeTab || saved.all !== showAllHands || !Number.isFinite(saved.top) || saved.top < 0) {
      pendingScroll.current = null;
      return;
    }
    // 2026-11-26: restore against the committed list before its first paint. If cards have been removed,
    // the nearest reachable position is final; no delayed correction can take over the user's next scroll.
    const scrollport = viewRef.current?.closest<HTMLElement>('.workspace-main') ?? document.scrollingElement;
    scrollport?.scrollTo({ top: saved.top, behavior: 'instant' });
    pendingScroll.current = null;
  }, [catalog, snapshot.source, selectedMember, activeTab, showAllHands, historyEntry]);
  // Dragging is limited to a single hand in the test copy; All Hands remains an overview.
  const canReorder = writable && !showAllHands && !pending && Boolean(activeHand);
  const handControls: HandMembershipControls | undefined = activeHand ? {
    memberId: activeHand.member.id,
    disabled: !writable || pending || showAllHands,
    onToggle: card => { void toggleHand(card); },
  } : undefined;

  async function toggleHand(card: CatalogCard) {
    if (!catalog || !activeHand || !writable || pending || showAllHands || handMutation.current) return false;
    handMutation.current = true;
    try {
      // 2026-11-05: personal queue membership is independent of Owner and planning assignments.
      return await edit({ action: 'bulk-edit-cards', manifestHash: catalog.manifestHash, optionsHash: catalog.optionsHash ?? '',
        cards: [{ cardId: card.id, sourceHash: card.sourceHash }],
        change: { kind: 'hand', memberId: activeHand.member.id, mode: card.handMemberIds?.includes(activeHand.member.id) ? 'remove' : 'add' } });
    } finally { handMutation.current = false; }
  }

  async function removeHandCard(card: CatalogCard) {
    if (!activeHand) return;
    const memberId = activeHand.member.id;
    const cards = splitHand(activeHand.cards).openCards;
    const index = cards.findIndex(item => item.id === card.id);
    const nextId = cards[index + 1]?.id ?? cards[index - 1]?.id;
    if (!await toggleHand(card)) return;
    requestAnimationFrame(() => {
      const view = viewRef.current;
      if (!view || view.querySelector<HTMLSelectElement>('.hand-member-picker select')?.value !== memberId) return;
      const next = [...view.querySelectorAll<HTMLElement>('[data-hand-card]')].find(element => element.dataset.handCard === nextId);
      (next?.querySelector<HTMLElement>('.hand-slot-handle, .hand-queue-open') ?? view.querySelector<HTMLElement>('.hand-member-picker select'))?.focus();
    });
  }

  function onOpenCard(id: string) {
    const scrollport = viewRef.current?.closest<HTMLElement>('.workspace-main') ?? document.scrollingElement;
    if (catalog && scrollport) {
      const scroll: HandScroll = { project: catalog.rootIdentity, source: snapshot.source, member: selectedMember,
        tab: activeTab, all: showAllHands, top: scrollport.scrollTop };
      history.replaceState({ ...history.state, deckmateHandScroll: scroll }, '', location.href);
    }
    openCard(id);
  }

  function replaceHandParam(name: string, value: string | null) {
    pendingScroll.current = null;
    const url = new URL(location.href);
    if (value === null) url.searchParams.delete(name); else url.searchParams.set(name, value);
    const state = { ...history.state };
    delete state.deckmateHandScroll;
    history.replaceState(state, '', url.pathname + '?' + url.searchParams.toString() + url.hash);
  }

  function selectTab(next: HandTab) {
    activatedTab.current = viewRef.current?.querySelector(`#hand-tab-${next}`) ?? null;
    setTab(next);
    replaceHandParam('handTab', next);
  }

  function selectMember(memberId: string) {
    setQuickSettings(null);
    if (!activeHand && showAllHands) toggleAllHands(false);
    setRequestedMember(memberId);
    replaceHandParam('handMember', memberId);
  }

  /** Timeline restores its selection from its existing storage key. */
  function openTimeline(target: PlanningTarget) {
    if (!catalog) return;
    navigateToPlanning(snapshot.source, catalog.rootIdentity, target);
  }

  function toggleAllHands(enabled: boolean) {
    setQuickSettings(null);
    setShowAllHands(enabled);
    try { localStorage.setItem(ALL_HANDS_STORAGE_KEY, enabled ? 'true' : 'false'); } catch { /* Without localStorage the mode lasts until reload. */ }
    replaceHandParam('hands', enabled ? 'all' : null);
  }

  async function reorderHand(cardId: string, targetId: string) {
    if (!catalog || !activeHand || !canReorder || handMutation.current || cardId === targetId) return false;
    const openCards = splitHand(activeHand.cards).openCards;
    const from = openCards.findIndex(card => card.id === cardId);
    const to = openCards.findIndex(card => card.id === targetId);
    if (from < 0 || to < 0) return false;
    handMutation.current = true;
    const reordered = arrayMove(openCards, from, to);
    setDroppedOrder({ memberId: activeHand.member.id, ids: reordered.map(card => card.id) });
    try {
      return await edit({ action: 'reorder-hand', manifestHash: catalog.manifestHash, memberId: activeHand.member.id,
        cards: reordered.map(card => ({ cardId: card.id, sourceHash: card.sourceHash })) });
    } finally { handMutation.current = false; setDroppedOrder(null); }
  }

  const planningPicker = showAllHands && Boolean(activeHand);
  const pickerLabel = planningPicker ? t.planningFor : t.whoseHand;
  const memberPicker = <label className={'hand-member-picker' + (activeHand ? '' : ' hand-missing-member')}>
    <span className={planningPicker ? 'hand-planning-label' : 'visually-hidden'}>{pickerLabel}</span>
    <select className="control-field" value={selectedMember} onChange={event => selectMember(event.target.value)} aria-label={pickerLabel}
      aria-describedby={activeHand ? undefined : 'hand-invalid-member'} title={activeHand?.member.label}>
      {!activeHand && <option value="" disabled>{t.chooseMember}</option>}
      {hands.map(({ member }) => <option key={member.id} value={member.id}>{member.label}</option>)}
    </select>
    {!activeHand && <span id="hand-invalid-member" className="hand-overview-hint" role="status">{t.invalidMember}</span>}
  </label>;

  /** The active tab shows one of three planning sections, Bookmarks or Team Hands. */
  function renderTabPanel(): ReactNode {
    if (activeTab === 'due' && shownDueSplit && activeHand) return <div className="hand-tab-panel hand-due-panel" role="tabpanel" id="hand-tab-panel" tabIndex={0} aria-labelledby="hand-tab-due">
      <div className="hand-scope-end"><button type="button" className="hand-show-all control" onClick={() => setShowAllDue(enabled => !enabled)}>
        {/* 2026-12-07: this tab can be the first one shown, so its switch reserves both languages like the tabs beside it. */}
        <ReservedText values={{ en: showAllDue ? text.en.showMemberDue(activeHand.member.label) : text.en.showTeamDue, ru: showAllDue ? text.ru.showMemberDue(activeHand.member.label) : text.ru.showTeamDue }} />
      </button></div>
      <div className="hand-due-results">
        {planningPicker && !showAllDue && memberPicker}
        <HandDueSection split={shownDueSplit} title={dueTitle} showAll={showAllDue}
          decksById={decksById} members={members} lookups={lookups!} projectTags={catalog?.projectTags} onOpenCard={onOpenCard} />
      </div>
    </div>;
    if (activeTab === 'runs' && runsByOwner) return <div className="hand-tab-panel" role="tabpanel" id="hand-tab-panel" tabIndex={0} aria-labelledby="hand-tab-runs">
      {planningPicker && memberPicker}
      <HandRunsSection title={runsTabLabel} owned={runsByOwner.owned} withoutCards={runsByOwner.withoutCards}
        decksById={decksById} lookups={lookups!} projectTags={catalog?.projectTags} onOpenTimeline={openTimeline} onOpenCard={onOpenCard} handControls={handControls} />
    </div>;
    if (activeTab === 'milestone' && pinnedMilestone) return <div className="hand-tab-panel" role="tabpanel" id="hand-tab-panel" tabIndex={0} aria-labelledby="hand-tab-milestone">
      {planningPicker && memberPicker}
      <HandMilestoneSection milestone={pinnedMilestone} cards={milestoneOwnedCards}
        decksById={decksById} lookups={lookups!} projectTags={catalog?.projectTags} onOpenTimeline={openTimeline} onOpenCard={onOpenCard} handControls={handControls} />
    </div>;
    if (activeTab === 'bookmarks') return <div className="hand-tab-panel glass-panel" role="tabpanel" id="hand-tab-panel" tabIndex={0} aria-labelledby="hand-tab-bookmarks">
      {bookmarkedCards.length
        ? <div className="hand-bookmarks">{bookmarkedCards.map(card => tile(card))}</div>
        : <EmptyState compact message={t.noBookmarks} />}
    </div>;
    return <div className="hand-tab-panel glass-stack" role="tabpanel" id="hand-tab-panel" tabIndex={0} aria-labelledby="hand-tab-team">
      {orderedHands.map(({ member, cards }) => <section className="hand-member glass-panel" key={member.id} aria-labelledby={`hand-${member.id}`}>
        <header className="hand-member-heading panel-head"><CardOwnerAvatar owner={member.label} members={members} /><h2 className="panel-title" id={`hand-${member.id}`}>{member.label}</h2><span className="hand-member-kind">{member.kind === 'agent' ? t.agent : t.human}</span><span className="hand-count panel-count" aria-label={t.cardCount(cards.length)}>{(cards.length).toLocaleString(locale())}</span></header>
        {!cards.length ? <EmptyState message={writable ? t.emptyMemberHand : t.emptyHandReadOnly} /> : <div className="hand-cards">{cards.map(card => <div className="hand-team-card" key={card.id}>
          {tile(card, member.id)}
          <div className="hand-team-card-meta">
            <span>{decksById.get(card.deckId ?? '')?.title ?? t.noDeck}</span>
            {card.dueDate && <span>{t.due} · {formatPlanningDate(card.dueDate, lang)}</span>}
            {card.bookmarked && <span className="hand-team-bookmark"><Bookmark size={12} aria-hidden="true" />{t.bookmark}</span>}
          </div>
        </div>)}</div>}
      </section>)}
    </div>;
  }

  const activeSplit = activeHand ? splitHand(activeHand.cards) : null;
  const handEffort = (activeSplit?.openCards ?? []).reduce((total, card) => total + (card.effort ?? 0), 0);
  // All Hands follows registry order, humans before agents; stable sorting preserves ties.
  const orderedHands = useMemo(() => [...hands].sort((left, right) => (left.member.kind === 'human' ? 0 : 1) - (right.member.kind === 'human' ? 0 : 1)), [hands]);
  const panelHeader = <header className="hand-panel-header page-head">
    <div className="page-head-main"><div className="page-title-block"><h1 className="page-title">{activeHand ? handTitle : t.hand}</h1>
    </div></div><div className="page-tools">
    {/* 2026-11-22: the sum says what it is — a 16 px kettlebell alone with a bare number read as “12 blocked”. */}
    {!showAllHands && handEffort > 0 && <span className="hand-panel-effort" title={t.totalEffort(handEffort)}><EffortIcon size={14} /><span>{t.effortWord}</span><span className="page-number">{(handEffort).toLocaleString(locale())}</span></span>}
    {!planningPicker && memberPicker}
    {activeHand && !(showAllHands && activeTab === 'team') && <button type="button" className="hand-jump control control-ghost" onClick={() => moveFocus(viewRef.current?.querySelector('.hand-tab[aria-selected="true"]'))}><ReservedText values={{ en: text.en.handSections, ru: text.ru.handSections }} /></button>}
    {/* 2026-11-29: the switch ends the row, so the picker and Sections leaving with All Hands cannot pull it from under the pointer. */}
    {activeHand && <label className="hand-all-toggle" title={t.showAllTitle}>
      <input type="checkbox" role="switch" checked={showAllHands} onChange={event => toggleAllHands(event.target.checked)} aria-label={t.allHands} />
      <span className="hand-all-track" aria-hidden="true"><span className="hand-all-thumb" /></span>
      <ReservedText values={{ en: text.en.allHands, ru: text.ru.allHands }} />
    </label>}
    </div>
    {!showAllHands && activeHand?.member.kind === 'agent' && <div className="hand-agent-hint"><AgentQueueHint assignment="hand" /></div>}
    {showAllHands && activeHand && writable && <p className="hand-overview-hint">{t.overviewHint}</p>}
  </header>;
  const showOverviewSlots = showAllHands && activeTab !== 'team' && Boolean(activeHand);
  const panelBody = showOverviewSlots
    ? <div className="hand-all-list">
      {orderedHands.map(hand => {
        const { queuedCards } = splitHand(hand.cards);
        return <section className="hand-all-member" key={hand.member.id} aria-label={t.handOf(hand.member.label)}>
          <header className="hand-all-member-heading"><CardOwnerAvatar owner={hand.member.label} members={members} /><h2>{hand.member.label}</h2></header>
          {hand.cards.length || hand.doneCards.length ? <HandSlots key={hand.member.id} hand={hand} tile={card => tile(card, hand.member.id)} canReorder={false} onOpenCard={onOpenCard} /> : <EmptyState message={t.empty} />}
          <HandQueue cards={queuedCards} decksById={decksById} lookups={lookups!} projectTags={catalog?.projectTags} canReorder={false} onOpenCard={onOpenCard} />
        </section>;
      })}
    </div>
    : !showAllHands && activeHand && <HandSlots key={activeHand.member.id} hand={activeHand} tile={tile} canReorder={canReorder} reserveActions={writable} onOpenCard={onOpenCard}
      onRemove={canReorder ? removeHandCard : undefined} emptyGuide={<div className="hand-empty-guide"><p>{writable ? t.emptyHand : t.emptyHandReadOnly}</p>{writable && <a className="control" href={`/?view=deck&catalogSource=${encodeURIComponent(snapshot.source)}&scope=all&handMember=${encodeURIComponent(selectedMember)}`}>{t.chooseCards}</a>}</div>} />;
  const boardPanel = <section className="hand-panel glass-panel" aria-label={handTitle}><div className="hand-panel-body">{panelBody}</div></section>;

  return <section ref={viewRef} className="hand-view page-light page-frame">
    {error && <div className="hand-error error-banner" role="alert"><span>{error}</span><Button type="button" variant="outline" size="sm" disabled={pending} onClick={() => void refresh()}>{t.refreshData}</Button></div>}
    {!catalog && !error && <LoadingState message={t.loading} />}
    {/* 2026-11-10: the no-members state is a large empty area, so it gets the team scene; the Members action exists only
        where members can be added (writable). */}
    {catalog && !hands.length && <div className="glass-panel"><EmptyState variant="first-run" art="team" title={t.noMembersTitle} message={writable ? t.noMembersDescription : t.noMembersReadOnly} action={writable ? { label: t.openMembers, onClick: onOpenMembers } : undefined} /></div>}
    {catalog && hands.length > 0 && panelHeader}
    {catalog && activeHand && <>
      {!showAllHands && <HandBoard key={activeHand.member.id} hand={activeHand} canReorder={canReorder} decksById={decksById} lookups={lookups!} projectTags={catalog.projectTags} onOpenCard={onOpenCard} onRemove={canReorder ? removeHandCard : undefined} onReorder={reorderHand}>{boardPanel}</HandBoard>}
      {showOverviewSlots && boardPanel}
      <div className={'hand-planning' + (activeTab === 'due' ? ' has-due-scope' : '')}>
      <div className="hand-tabs control-tabs">
        <div className="hand-tab-list" role="tablist" aria-label={t.handSections} onKeyDown={navigateTabs}>
          {dueTabVisible && <button type="button" role="tab" id="hand-tab-due" aria-controls="hand-tab-panel" tabIndex={activeTab === 'due' ? 0 : -1} aria-selected={activeTab === 'due'} aria-label={t.tabWithCount(dueTitle, dueCount)} className={`hand-tab control-tab${activeTab === 'due' ? ' is-active' : ''}`} onClick={() => selectTab('due')}>
            <span className={`hand-tab-count page-number${dueBadge?.bucket ? ` is-due-${dueBadge.bucket}` : ''}`} aria-hidden="true">{dueCount.toLocaleString(locale())}</span><ReservedText values={{ en: text.en[dueTabKey], ru: text.ru[dueTabKey] }} />
          </button>}
          {runsTabVisible && <button type="button" role="tab" id="hand-tab-runs" aria-controls="hand-tab-panel" tabIndex={activeTab === 'runs' ? 0 : -1} aria-selected={activeTab === 'runs'} aria-label={t.tabWithCount(runsTabLabel, runsOwnedCardCount)} className={`hand-tab control-tab${activeTab === 'runs' ? ' is-active' : ''}`} onClick={() => selectTab('runs')}>
            <span className="hand-tab-count page-number" aria-hidden="true">{runsOwnedCardCount.toLocaleString(locale())}</span><ReservedText values={{ en: ownHand ? text.en.yourRuns : text.en.runs, ru: ownHand ? text.ru.yourRuns : text.ru.runs }} />
          </button>}
          {milestoneTabVisible && <button type="button" role="tab" id="hand-tab-milestone" aria-controls="hand-tab-panel" tabIndex={activeTab === 'milestone' ? 0 : -1} aria-selected={activeTab === 'milestone'} aria-label={t.tabWithCount(t.pinnedMilestone, milestoneOwnedCards.length)} className={`hand-tab control-tab${activeTab === 'milestone' ? ' is-active' : ''}`} onClick={() => selectTab('milestone')}>
            <span className="hand-tab-count page-number" aria-hidden="true">{milestoneOwnedCards.length.toLocaleString(locale())}</span><ReservedText values={{ en: text.en.pinnedMilestone, ru: text.ru.pinnedMilestone }} />
          </button>}
          <button type="button" role="tab" id="hand-tab-bookmarks" aria-controls="hand-tab-panel" tabIndex={activeTab === 'bookmarks' ? 0 : -1} aria-selected={activeTab === 'bookmarks'} aria-label={t.tabWithCount(t.bookmarks, bookmarkedCards.length)} className={`hand-tab control-tab${activeTab === 'bookmarks' ? ' is-active' : ''}`} onClick={() => selectTab('bookmarks')}>
            <span className="hand-tab-count page-number" aria-hidden="true">{bookmarkedCards.length.toLocaleString(locale())}</span><ReservedText values={{ en: text.en.bookmarks, ru: text.ru.bookmarks }} />
          </button>
          <button type="button" role="tab" id="hand-tab-team" aria-controls="hand-tab-panel" tabIndex={activeTab === 'team' ? 0 : -1} aria-selected={activeTab === 'team'} className={`hand-tab control-tab${activeTab === 'team' ? ' is-active' : ''}`} onClick={() => selectTab('team')}>
            <Users size={20} aria-hidden="true" /><ReservedText values={{ en: text.en.teamHands, ru: text.ru.teamHands }} />
          </button>
        </div>
      </div>
      {renderTabPanel()}
      </div>
    </>}
    {quickSettings && catalog && activeHand && <CardQuickSettings card={quickSettings.card} catalog={catalog} source={snapshot.source} projectName={snapshot.projectName}
      tab={quickSettings.tab} onTabChange={tab => setQuickSettings(current => current && { ...current, tab })} anchor={quickSettings.anchor}
      disabled={!writable || pending} onEdit={edit} onClose={() => setQuickSettings(null)} />}
    <ShortcutsHelp screens={handShortcutScreens} writable={writable} />
  </section>;
}

/** Exclude accepted cards while preserving hand order from Card Options slots. */
function splitHand(cards: CatalogCard[]) {
  const openCards = cards.filter(card => card.state !== 'done');
  return { openCards, slotCards: openCards.slice(0, HAND_SLOT_COUNT), queuedCards: openCards.slice(HAND_SLOT_COUNT) };
}

/** The pile keeps its total and exposes the current week without requiring a tooltip. */
function DoneSlot({ doneCards, lastWeek, expanded, controls, onToggle }: { doneCards: CatalogCard[]; lastWeek: ReturnType<typeof summarizeDoneWeek>; expanded: boolean; controls: string; onToggle: () => void }) {
  const t = useText(text);
  const thisWeek = summarizeDoneWeek(doneCards, isoWeekStart());
  const title = t.doneSummary(thisWeek.count, thisWeek.effort, lastWeek.count, lastWeek.effort, doneCards.length);
  return <button type="button" className="hand-slot hand-slot-done" aria-expanded={expanded} aria-controls={controls} title={title} onClick={onToggle}>
    <span className="hand-slot-done-chip"><Check size={24} aria-hidden="true" /></span>
    <span className="hand-slot-done-label"><ReservedText values={{ en: text.en.doneCards, ru: text.ru.doneCards }} /> <span className="hand-slot-done-count">{doneCards.length.toLocaleString(locale())}</span></span>
    <ReservedText className="hand-slot-done-week" values={{ en: text.en.doneThisWeek(thisWeek.count, thisWeek.effort), ru: text.ru.doneThisWeek(thisWeek.count, thisWeek.effort) }} />
  </button>;
}

/** A single hand shares one drag zone across slots and queue; the panel is passed as children. */
function HandBoard({ hand, canReorder, decksById, lookups, projectTags, onOpenCard, onRemove, onReorder, children }: {
  hand: CatalogHand;
  canReorder: boolean;
  decksById: Map<string, CatalogDeck>;
  lookups: CatalogLookups;
  projectTags?: readonly ProjectTag[];
  onOpenCard: (id: string) => void;
  onRemove?: (card: CatalogCard) => void;
  onReorder: (cardId: string, targetId: string) => Promise<boolean>;
  children: ReactNode;
}) {
  const sensors = useSensors(useSensor(PointerSensor, handPointerOptions), useSensor(KeyboardSensor, handKeyboardOptions));
  const t = useText(text);
  const collisions = useMemo(createHandCollisions, []);
  useEffect(() => () => collisions.reset(), [collisions]);
  const motion = useMemo(() => {
    if (typeof getComputedStyle !== 'function') return null;
    return readMotionTokens('--motion-material');
  }, []);
  const { openCards, queuedCards } = useMemo(() => splitHand(hand.cards), [hand.cards]);
  const openIds = useMemo(() => openCards.map(card => card.id), [openCards]);
  const cardName = (id: string | number) => hand.cards.find(card => card.id === id)?.title ?? t.card;
  const [drag, setDrag] = useState<{ preview: CardDragPreview | null; queueTitle: string | null } | null>(null);
  const [dropAnimation, setDropAnimation] = useState<typeof motion>(null);
  const [picker, setPicker] = useState<{ card: CatalogCard; anchor: HTMLButtonElement } | null>(null);
  const [announcement, setAnnouncement] = useState('');
  const openPositions = useCallback((card: CatalogCard, anchor: HTMLButtonElement) => {
    setPicker(current => current?.anchor === anchor ? null : { card, anchor });
  }, []);
  useEffect(() => {
    if (picker && (!canReorder || !picker.anchor.isConnected)) setPicker(null);
  }, [picker, canReorder, openIds]);
  async function choosePosition(targetId: string) {
    if (!picker) return;
    const { card, anchor } = picker;
    const board = anchor.closest('.hand-board');
    setPicker(null);
    if (card.id === targetId) return;
    const saved = await onReorder(card.id, targetId);
    if (!board?.isConnected) return;
    if (saved) setAnnouncement(t.dragEnd(card.title, openIds.indexOf(targetId) + 1));
    focusMovedHandle(board, card.id, anchor);
  }
  // 2026-12-07: a keyboard move ends on the moved card's grip, so Space lifts it again. dnd-kit's own restore fell to
  // the first focusable element of the re-rendered slot (its tag pie), so it is turned off below.
  function finishKeyboardMove(event: { active: { id: string | number }; activatorEvent: Event | null }, saving?: Promise<boolean>) {
    if (event.activatorEvent?.type !== 'keydown') return;
    const opener = event.activatorEvent.target instanceof HTMLElement ? event.activatorEvent.target : null;
    const board = opener?.closest('.hand-board');
    focusMovedHandle(board, String(event.active.id), opener);
    void saving?.then(() => focusMovedHandle(board, String(event.active.id), opener));
  }
  const dragging = drag !== null;
  const overlayActive = Boolean(drag?.preview || drag?.queueTitle);
  const transfer = useMemo(() => ({ available: false, enabled: false, active: dragging, canDrag: () => false }), [dragging]);
  // 2026-11-10: a tile/queue exchange changes the face's size and parent; only same-surface neighbors can continue a slide.
  const layoutMotion = useCardLayoutMotion({ layoutKey: JSON.stringify(openIds),
    resetKey: JSON.stringify([hand.member.id, openIds.slice(0, HAND_SLOT_COUNT).sort()]), dragging, settleDrag: true });
  return <DndContext sensors={sensors} collisionDetection={collisions.detect}
    onDragStart={({ active, activatorEvent }) => {
      collisions.begin();
      setPicker(null);
      // Keyboard coordinates need the full row geometry; only pointer drags use the compact preview.
      const queueTitle = active.data.current?.surface === 'hand-queue' && activatorEvent.type !== 'keydown' ? cardName(active.id) : null;
      const preview = captureCardDragPreview({ active, activatorEvent }, '.hand-slot');
      setDropAnimation(preview && !window.matchMedia('(prefers-reduced-motion: reduce)').matches ? motion : null);
      setDrag({ preview, queueTitle });
    }}
    onDragCancel={event => { collisions.reset(); setDrag(null); finishKeyboardMove(event); }} onDragEnd={event => {
      collisions.reset();
      if (event.active.data.current?.surface !== event.over?.data.current?.surface) setDropAnimation(null);
      setDrag(null);
      finishKeyboardMove(event, event.over ? onReorder(String(event.active.id), String(event.over.id)) : undefined);
    }} accessibility={{
    restoreFocus: false,
    screenReaderInstructions: { draggable: t.dragInstructions(formatShortcut({ key: 'Enter' }).name, formatShortcut({ key: 'Space' }).name, formatShortcut({ key: 'ArrowKeys' }).name, formatShortcut({ key: 'Escape' }).name) },
    announcements: {
      onDragStart: ({ active }) => t.dragStart(cardName(active.id)),
      onDragOver: ({ active, over }) => over ? t.dragOver(cardName(active.id), openIds.indexOf(String(over.id)) + 1, openIds.length) : t.outsideHand,
      onDragEnd: ({ active, over }) => over ? t.dragEnd(cardName(active.id), openIds.indexOf(String(over.id)) + 1) : t.dragCancelled,
      onDragCancel: () => t.dragCancelled,
    },
  }}>
    <CardTransferContext.Provider value={transfer}><HandMotionContext.Provider value={motion}><HandPositionContext.Provider value={openPositions}>
      <div ref={layoutMotion} className={'hand-board' + (dragging ? ' is-card-transfer-active' : '') + (overlayActive ? ' has-hand-drag-overlay' : '')}>
        <SortableContext items={openIds} strategy={handSorting}>
          {children}
          <HandQueue cards={queuedCards} decksById={decksById} lookups={lookups} projectTags={projectTags} canReorder={canReorder} overlayActive={Boolean(drag?.queueTitle)} onOpenCard={onOpenCard} onRemove={onRemove} />
        </SortableContext>
      </div>
      <DragOverlay dropAnimation={dropAnimation} adjustScale={false} style={{ pointerEvents: 'none' }}>
        {drag?.preview && <CardDragFace preview={drag.preview} count={1} />}
        {drag?.queueTitle && <div className="card-transfer-overlay" aria-hidden="true"><GripVertical size={14} /><strong>{drag.queueTitle}</strong></div>}
      </DragOverlay>
      <span role="status" className="visually-hidden">{announcement}</span>
      {picker && canReorder && openIds.includes(picker.card.id) && <QuickSettingsPopover anchor={picker.anchor} onClose={() => setPicker(null)}>
        <QuickSettingsList titleAs={DialogTitle} title={t.positionFor(picker.card.title)} heading={t.choosePosition(picker.card.title)} current={picker.card.id} disabled={false}
          choices={openCards.map((card, i) => ({ key: card.id, label: i < HAND_SLOT_COUNT ? t.slotPosition(i + 1) : t.queuePosition(i - HAND_SLOT_COUNT + 1), detail: <span className="hand-position-card" title={card.title}>{card.title}</span>, search: card.title }))}
          onChoose={id => void choosePosition(id)} />
      </QuickSettingsPopover>}
    </HandPositionContext.Provider></HandMotionContext.Provider></CardTransferContext.Provider>
  </DndContext>;
}

/** Crossing the seventh slot replaces the grip that started a move; focus follows the card unless the user has moved on. */
function focusMovedHandle(board: Element | null | undefined, cardId: string, opener: Element | null) {
  requestAnimationFrame(() => {
    if (!board?.isConnected || (document.activeElement !== document.body && document.activeElement !== opener)) return;
    moveFocus(board.querySelector<HTMLElement>(`[data-hand-card="${CSS.escape(cardId)}"] :is(.hand-slot-handle, .hand-queue-handle)`));
  });
}

/** The Done pile and seven numbered slots share a layout in single-hand and All Hands views. */
function HandSlots({ hand, tile, canReorder, reserveActions = false, onOpenCard, onRemove, emptyGuide }: { hand: CatalogHand; tile: (card: CatalogCard) => ReactNode; canReorder: boolean; reserveActions?: boolean; onOpenCard: (id: string) => void; onRemove?: (card: CatalogCard) => void; emptyGuide?: ReactNode }) {
  const { slotCards } = splitHand(hand.cards);
  const [expanded, setExpanded] = useState(false);
  const t = useText(text);
  const lastWeek = summarizeDoneWeek(hand.doneCards, isoWeekStart(1));
  const listId = `hand-done-${hand.member.id}`;
  return <>
    <div className={'hand-slots' + (reserveActions && slotCards.length ? ' has-slot-actions' : '')}>
    <DoneSlot doneCards={hand.doneCards} lastWeek={lastWeek} expanded={expanded} controls={listId} onToggle={() => setExpanded(value => !value)} />
    {!slotCards.length && emptyGuide ? emptyGuide : Array.from({ length: HAND_SLOT_COUNT }, (_, index) => {
      const card = slotCards[index];
      return card
        ? <HandSlotTile key={card.id} card={card} tile={tile} canReorder={canReorder} onRemove={onRemove} />
        : <div className="hand-slot" key={`slot-${index + 1}`}><span className="hand-slot-number">{index + 1}</span></div>;
    })}
    </div>
    <div id={listId} className="hand-done-list" hidden={!expanded}>
      {/* 2026-11-28: the pile's week summary is one cheap line that belongs to the pile itself; only the card list waits for expansion. */}
      <p>{t.doneLastWeek(lastWeek.count, lastWeek.effort)}</p>
      {expanded && (hand.doneCards.length ? <ul>{hand.doneCards.map(card => <li key={card.id}><button type="button" className="hand-queue-open" onClick={() => onOpenCard(card.id)}>{card.title}</button></li>)}</ul> : <EmptyState compact message={t.noDoneCards} />)}
    </div>
  </>;
}

function HandMoveHandle({ card, sortable, className }: { card: CatalogCard; sortable: ReturnType<typeof useSortable>; className: string }) {
  const openPositions = useContext(HandPositionContext);
  const t = useText(text);
  return <button type="button" className={className} ref={sortable.setActivatorNodeRef} {...sortable.attributes} {...sortable.listeners}
    aria-label={t.moveInHand(card.title)} aria-haspopup="dialog" title={t.reorderTitle}
    onPointerDown={event => { event.stopPropagation(); sortable.listeners?.onPointerDown?.(event); }}
    onClick={event => openPositions?.(card, event.currentTarget)}><GripVertical size={14} aria-hidden="true" /></button>;
}

/** The whole occupied slot is draggable; a click without movement opens the card. */
function HandSlotTile({ card, tile, canReorder, onRemove }: { card: CatalogCard; tile: (card: CatalogCard) => ReactNode; canReorder: boolean; onRemove?: (card: CatalogCard) => void }) {
  const transition = useContext(HandMotionContext);
  const sortable = useSortable({ id: card.id, disabled: !canReorder, transition });
  // 2026-11-10: sorting moves the wrapper, not the face; rebuilding it also replaces the tile's callback props.
  const face = useMemo(() => tile(card), [card, tile]);
  const t = useText(text);
  const transform = sortable.transform ? `translate3d(${sortable.transform.x}px, ${sortable.transform.y}px, 0)` : undefined;
  function startPointerDrag(event: ReactPointerEvent<HTMLDivElement>) {
    if (!canReorder || event.defaultPrevented || event.pointerType === 'touch') return;
    // The tile face opens or drags the card; its other buttons keep their own actions.
    const control = (event.target as Element).closest('button, a, input, select, textarea, [role="button"]');
    if (control && !control.matches('.deck-card-open, .hand-slot-handle')) return;
    sortable.listeners?.onPointerDown?.(event);
  }
  return <div ref={sortable.setNodeRef} data-hand-card={card.id} className={'hand-slot is-filled' + (sortable.isDragging ? ' is-drag-source' : '')}
    data-hand-insert={sortable.isOver && sortable.active?.data.current?.surface === 'hand-queue' ? 'before' : undefined}
    style={{ transform, transition: sortable.transition }} onPointerDown={startPointerDrag}>
    {/* 2026-11-28: while the board opens, each face lays out in its own frame; seven faces at once were the
        longest frame of a cold start on the Hand. The slot itself keeps its size, so nothing moves. */}
    <InitialScreenPart>{face}</InitialScreenPart>
    {canReorder && <HandMoveHandle card={card} sortable={sortable} className="hand-slot-handle" />}
    {onRemove && <button type="button" className="hand-slot-remove" aria-label={t.removeCard(card.title)} title={t.removeCard(card.title)} onClick={() => onRemove(card)}><X size={14} aria-hidden="true" /></button>}
  </div>;
}

/** Cards beyond the seven slots use queue drag handles; start them with the open card's play action or Space on a tile. */
function HandQueue({ cards, decksById, lookups, projectTags, canReorder, overlayActive, onOpenCard, onRemove }: {
  cards: CatalogCard[];
  decksById: Map<string, CatalogDeck>;
  lookups: CatalogLookups;
  projectTags?: readonly ProjectTag[];
  canReorder: boolean;
  overlayActive?: boolean;
  onOpenCard: (id: string) => void;
  onRemove?: (card: CatalogCard) => void;
}) {
  const t = useText(text);
  if (!cards.length) return null;
  return <div className={'hand-queue' + (overlayActive ? ' has-drag-overlay' : '')}>
    <strong>{t.queue(cards.length)}</strong>
    <ul>{cards.map(card => <HandQueueRow key={card.id} card={card} deckTitle={decksById.get(card.deckId ?? '')?.title ?? t.noDeck}
      lookups={lookups} projectTags={projectTags} canReorder={canReorder} onOpen={() => onOpenCard(card.id)} onRemove={onRemove ? () => onRemove(card) : undefined} />)}</ul>
  </div>;
}

function HandQueueRow({ card, deckTitle, lookups, projectTags, canReorder, onOpen, onRemove }: {
  card: CatalogCard;
  deckTitle: string;
  lookups: CatalogLookups;
  projectTags?: readonly ProjectTag[];
  canReorder: boolean;
  onOpen: () => void;
  onRemove?: () => void;
}) {
  const transition = useContext(HandMotionContext);
  const sortable = useSortable({ id: card.id, disabled: !canReorder, transition, data: { surface: 'hand-queue' } });
  const t = useText(text);
  const transform = sortable.transform ? `translate3d(${sortable.transform.x}px, ${sortable.transform.y}px, 0)` : undefined;
  return <li ref={sortable.setNodeRef} data-hand-card={card.id} className={sortable.isDragging ? 'is-drag-source' : undefined}
    data-hand-insert={sortable.isOver && sortable.active && sortable.active.data.current?.surface !== 'hand-queue' ? 'after' : undefined} style={{ transform, transition: sortable.transition }}>
    {canReorder && <HandMoveHandle card={card} sortable={sortable} className="hand-queue-handle" />}
    <QueueCard card={card} deckTitle={deckTitle} lookups={lookups} projectTags={projectTags} onOpen={onOpen} />
    {onRemove && <button type="button" className="hand-queue-remove" aria-label={t.removeCard(card.title)} title={t.removeCard(card.title)} onClick={onRemove}><X size={14} aria-hidden="true" /></button>}
  </li>;
}

const QueueCard = memo(function QueueCard({ card, deckTitle, lookups, projectTags, onOpen }: {
  card: CatalogCard; deckTitle: string; lookups: CatalogLookups; projectTags?: readonly ProjectTag[]; onOpen: () => void;
}) {
  return <div className="hand-queue-content">
      <button type="button" className="hand-queue-open" onClick={onOpen}><span className="hand-queue-title" title={card.title}>{card.title}</span><CardMetrics card={card} lookups={lookups} /><small title={deckTitle}>{deckTitle}</small></button>
      {(card.tags?.length ?? 0) > 0 && <div className="hand-queue-tags"><CardTags tags={card.tags} definitions={projectTags} compact maxVisible={2} /></div>}
    </div>;
});

/* ——— Planning sections: Your due cards, Your Runs, Pinned Milestone ——— */

/** State groups use catalog column labels; Hero and Doc cards have separate groups, as in PlanningScope. */
function stateGroupLabel(key: string, lang: Lang): string {
  if (key === 'hero' || key === 'doc') return kindLabel(key, lang);
  return stateLabel(key, lang);
}

type HandSectionMembers = Parameters<typeof CardOwnerAvatar>[0]['members'];
interface HandMembershipControls {
  memberId: string;
  disabled: boolean;
  onToggle: (card: CatalogCard) => void;
}

/** A hand section row shows title, due date and deck; clicking opens the card. */
function HandSectionRow({ card, deckTitle, lookups, dueBucket, owner, members, progress, projectTags, onOpenCard, handControls }: {
  card: CatalogCard;
  deckTitle: string;
  lookups: CatalogLookups;
  dueBucket?: 'now' | 'soon' | 'later';
  /** Only Show all needs an owner avatar on each row. */
  owner?: string | null;
  members?: HandSectionMembers;
  progress?: ChecklistProgress;
  projectTags?: readonly ProjectTag[];
  onOpenCard: (id: string) => void;
  handControls?: HandMembershipControls;
}) {
  const lang = useLang();
  const t = useText(text);
  const inHand = Boolean(handControls && card.handMemberIds?.includes(handControls.memberId));
  return <li className={handControls ? 'hand-planning-row' : undefined}>
    <button type="button" className="hand-section-row" onClick={() => onOpenCard(card.id)}>
      {owner !== undefined && members && <span className="hand-row-owner"><CardOwnerAvatar owner={owner} members={members} progress={progress} /></span>}
      <span className="hand-row-title" title={card.title}>{card.title}</span>
      <CardMetrics card={card} lookups={lookups} />
      <CardTags tags={card.tags} definitions={projectTags} compact />
      {/* 2026-12-07: the date is written differently in each language; the deck name after it keeps its place. */}
      {card.dueDate && <small className={'hand-row-due' + (dueBucket ? ` is-due-${dueBucket}` : '')}><ReservedText lang={lang} values={{ en: formatPlanningDate(card.dueDate, 'en'), ru: formatPlanningDate(card.dueDate, 'ru') }} /></small>}
      <small title={deckTitle}>{deckTitle}</small>
    </button>
    {handControls && <Button type="button" variant="ghost" size="sm" className="hand-membership-action" aria-label={inHand ? t.removeCard(card.title) : t.addCard(card.title)} disabled={handControls.disabled} onClick={() => handControls.onToggle(card)}>{inHand ? t.removeFromHand : t.addToHand}</Button>}
  </li>;
}

/** Your due cards has up to three groups: Due now, Due soon and Due later; Show all includes the whole team. */
function HandDueSection({ split, title, showAll, decksById, members, lookups, projectTags, onOpenCard }: {
  split: DueCardsSplit;
  title: string;
  showAll: boolean;
  decksById: Map<string, CatalogDeck>;
  members: HandSectionMembers;
  lookups: CatalogLookups;
  projectTags?: readonly ProjectTag[];
  onOpenCard: (id: string) => void;
}) {
  const t = useText(text);
  const groups: Array<{ key: 'now' | 'soon' | 'later'; label: string }> = [
    { key: 'now', label: t.dueNow },
    { key: 'soon', label: t.dueSoon },
    { key: 'later', label: t.dueLater },
  ];
  return <section className="hand-section glass-panel" aria-labelledby="hand-due-title">
    <h2 className="panel-title" id="hand-due-title">{title}</h2>
    {dueBadgeOf(split).count === 0 && <EmptyState compact message={t.noDueCards} />}
    {groups.map(group => split[group.key].length > 0 && (
      <div className="hand-group" key={group.key}>
        <h3 className={`hand-group-title is-due-${group.key}`}>{group.label}</h3>
        <ul className="hand-row-list">
          {split[group.key].map(card => <HandSectionRow key={card.id} card={card} lookups={lookups} dueBucket={group.key}
            deckTitle={decksById.get(card.deckId ?? '')?.title ?? t.noDeck}
            owner={showAll ? card.owner : undefined} members={members} progress={lookups.checklistByCard.get(card.id)} projectTags={projectTags} onOpenCard={onOpenCard} />)}
        </ul>
      </div>
    ))}
  </section>;
}

/** The Run title links to its full Timeline view. */
function HandRunBlock({ run, cards, decksById, lookups, projectTags, onOpenTimeline, onOpenCard, handControls }: {
  run: RunRecord;
  cards: CatalogCard[];
  decksById: Map<string, CatalogDeck>;
  lookups: CatalogLookups;
  projectTags?: readonly ProjectTag[];
  onOpenTimeline: (target: PlanningTarget) => void;
  onOpenCard: (id: string) => void;
  handControls?: HandMembershipControls;
}) {
  const t = useText(text);
  const lang = useLang();
  const workload = metrics(cards.filter(card => card.state !== 'done'));
  const remaining = Math.max(0, workdaysUntil(localIsoDate(), run.end));
  return <div className="hand-run">
    <header className="hand-run-head panel-head">
      <button type="button" className="hand-run-name panel-title" onClick={() => onOpenTimeline({ kind: 'run', id: run.id })} title={t.openRunTimeline(runLabel(run, lang))}>{runLabel(run, lang)}</button>
      <span className="hand-run-dates">{formatPlanningDate(run.start, lang)} — {formatPlanningDate(run.end, lang)}</span>
      <span className="hand-run-workload">{t.runWorkload(workload.effort, workload.unestimated, remaining)}</span>
    </header>
    {cards.length === 0 && <EmptyState compact message={t.noOwnedRun} />}
    {groupCardsByStateFlow(cards).map(group => (
      <div className="hand-group" key={group.key}>
        <h4 className="hand-group-title">{stateGroupLabel(group.key, lang)}</h4>
        <ul className="hand-row-list">
          {group.cards.map(card => <HandSectionRow key={card.id} card={card} lookups={lookups} projectTags={projectTags}
            deckTitle={decksById.get(card.deckId ?? '')?.title ?? t.noDeck} onOpenCard={onOpenCard} handControls={handControls} />)}
        </ul>
      </div>
    ))}
  </div>;
}

/** Your Runs lists personal cards in current Runs; Runs without personal cards form the lower group. Exported for the surface test: the tab starts on Bookmarks, so a static render never reaches this section through Hand. */
export function HandRunsSection({ title, owned, withoutCards, decksById, lookups: providedLookups, projectTags, onOpenTimeline, onOpenCard, handControls }: {
  /** The tab name: "Your Runs" for the acting member, a neutral name for another member's Hand. */
  title: string;
  owned: OwnerRunCards[];
  withoutCards: RunRecord[];
  decksById: Map<string, CatalogDeck>;
  lookups?: CatalogLookups;
  projectTags?: readonly ProjectTag[];
  onOpenTimeline: (target: PlanningTarget) => void;
  onOpenCard: (id: string) => void;
  handControls?: HandMembershipControls;
}) {
  const lookups = useMemo(() => providedLookups ?? buildCatalogLookups(owned.flatMap(entry => entry.cards)), [providedLookups, owned]);
  return <section className="hand-section glass-panel" aria-label={title}>
    {owned.map(({ run, cards }) => <HandRunBlock key={run.id} run={run} cards={cards} projectTags={projectTags}
      decksById={decksById} lookups={lookups} onOpenTimeline={onOpenTimeline} onOpenCard={onOpenCard} handControls={handControls} />)}
    {withoutCards.map(run => <HandRunBlock key={run.id} run={run} cards={[]} projectTags={projectTags}
      decksById={decksById} lookups={lookups} onOpenTimeline={onOpenTimeline} onOpenCard={onOpenCard} handControls={handControls} />)}
  </section>;
}

/** Pinned Milestone shows personal cards; See full Milestone opens the complete view. */
function HandMilestoneSection({ milestone, cards, decksById, lookups, projectTags, onOpenTimeline, onOpenCard, handControls }: {
  milestone: MilestoneRecord;
  cards: CatalogCard[];
  decksById: Map<string, CatalogDeck>;
  lookups: CatalogLookups;
  projectTags?: readonly ProjectTag[];
  onOpenTimeline: (target: PlanningTarget) => void;
  onOpenCard: (id: string) => void;
  handControls?: HandMembershipControls;
}) {
  const t = useText(text);
  const lang = useLang();
  return <section className="hand-section glass-panel" aria-label={t.pinnedMilestone}>
    <div className="hand-section-toolbar panel-head">
      <h3 className="hand-milestone-title panel-title"><span>{milestone.title}</span><small>{formatPlanningDate(milestone.date, lang)}</small></h3>
      <button type="button" className="hand-show-all control" onClick={() => onOpenTimeline({ kind: 'milestone', id: milestone.id })}>{t.seeFullMilestone}</button>
    </div>
    {groupCardsByStateFlow(cards).map(group => (
      <div className="hand-group" key={group.key}>
        <h4 className="hand-group-title">{stateGroupLabel(group.key, lang)}</h4>
        <ul className="hand-row-list">
          {group.cards.map(card => <HandSectionRow key={card.id} card={card} lookups={lookups} projectTags={projectTags}
            deckTitle={decksById.get(card.deckId ?? '')?.title ?? t.noDeck} onOpenCard={onOpenCard} handControls={handControls} />)}
        </ul>
      </div>
    ))}
    {cards.length === 0 && <EmptyState compact message={t.noOwnedMilestone} />}
  </section>;
}
