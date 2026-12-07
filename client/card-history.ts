import { AlignLeft, Archive, ArrowDownUp, Bookmark, CalendarDays, ChevronsUp, CircleCheck, Crown, FilePlus, FileText, Flag, Hand, History, Layers, LayoutGrid, Link2, ListOrdered, LockOpen, MessageCircleQuestion, Pencil, Play, Route, Tags, Trash2, UserRound, Weight, type LucideIcon } from 'lucide-react';
import type { ActivityReference, CardHistoryChange, CardHistoryEvent } from '../src/activity-contracts.ts';
import type { CatalogView } from '../src/catalog-contracts.ts';
import { localIsoDate } from '../src/catalog-hand.ts';
import type { CardState } from '../src/format-vocabulary.ts';
import { defineText, englishPlural, formatNumber, locale, russianPlural, type Lang } from './i18n.ts';
import { kindLabel, priorityLabel, stateLabel } from './locales/common.ts';
import { addDays } from './planning-metrics.ts';

const text = defineText({
  today: 'Today', yesterday: 'Yesterday', unknown: 'Author unknown', inDeckmate: 'In Deckmate', human: 'Person', agent: 'Agent',
  title: 'Title', state: 'State', hero: 'Hero', deck: 'Deck', owner: 'Owner', milestone: 'Milestone', run: 'Run',
  due: 'Due Date', type: 'Type', effort: 'Effort', priority: 'Priority', tracks: 'Tracks', dependencies: 'Dependencies', hand: 'Hand', tags: 'Tags',
  created: 'Card created', description: 'Description updated', reason: 'Reason', returned: 'Requested changes',
  bookmarked: 'Bookmarked', unbookmarked: 'Bookmark removed', archived: 'Archived', unarchived: 'Restored from archive', deleted: 'Deleted', restored: 'Restored',
  unlocked: 'All dependencies accepted — ready to start', order: 'Sub Card order changed', position: 'Place in Hero order',
  runNumber: (number: number) => `Run ${number}`,
  withCards: (n: number) => `With ${n} more ${englishPlural(n, 'card', 'cards')}`, remainder: (n: number) => `and ${n} more`,
}, {
  today: 'Сегодня', yesterday: 'Вчера', unknown: 'Автор неизвестен', inDeckmate: 'В Deckmate', human: 'Человек', agent: 'Агент',
  title: 'Название', state: 'Статус', hero: 'Hero', deck: 'Колода', owner: 'Исполнитель', milestone: 'Веха', run: 'Run',
  due: 'Срок', type: 'Тип', effort: 'Оценка', priority: 'Приоритет', tracks: 'Треки', dependencies: 'Зависимости', hand: 'Hand', tags: 'Теги',
  created: 'Карточка создана', description: 'Описание обновлено', reason: 'Причина', returned: 'Причина возврата',
  bookmarked: 'Добавлена в закладки', unbookmarked: 'Убрана из закладок', archived: 'Перенесена в архив', unarchived: 'Возвращена из архива', deleted: 'Удалена', restored: 'Восстановлена',
  unlocked: 'Все зависимости приняты — можно начинать', order: 'Изменён порядок Sub Cards', position: 'Место в порядке Hero',
  runNumber: (number: number) => `Run ${number}`,
  withCards: (n: number) => `Вместе с ещё ${n} ${russianPlural(n, 'карточкой', 'карточками', 'карточками')}`, remainder: (n: number) => `и ещё ${n}`,
});

export type HistoryCatalog = Pick<CatalogView, 'members' | 'runs' | 'milestones'> & { cards: readonly ActivityReference[] };
type HistoryPart = string | ActivityReference;
interface Phrase { label?: string; parts: HistoryPart[] }
export type HistoryLine = Phrase & ({ icon: LucideIcon } | { state: CardState | null; reason?: { label: string; text: string } });
export interface HistoryRelated { label: string; cards: ActivityReference[]; remainder?: string }

export function groupHistoryDays<T extends { at: string; actorMemberId?: string | null }>(events: readonly T[]) {
  const days: { key: string; groups: T[][] }[] = [];
  let previousTime = 0;
  for (const event of events) {
    const date = new Date(event.at);
    const key = localIsoDate(date);
    let day = days.at(-1);
    if (day?.key !== key) {
      day = { key, groups: [] };
      days.push(day);
    }
    const group = day.groups.at(-1);
    if (group && (group[0].actorMemberId ?? null) === (event.actorMemberId ?? null) && previousTime - date.getTime() <= 5 * 60_000) group.push(event);
    else day.groups.push([event]);
    previousTime = date.getTime();
  }
  return days;
}

/**
 * 2026-11-28: a series keeps the key it was first drawn with while entries reach it from either end — a refresh adds
 * newer ones, a page older ones — so an open entry and the keyboard position inside it survive both. `drawn` is the
 * result of the previous render; the result maps every entry to the key of its series.
 */
export function keySeries<T extends { id: string }>(groups: readonly (readonly T[])[], drawn: ReadonlyMap<string, string>) {
  const used = new Set<string>();
  const keys = new Map<string, string>();
  for (const entries of groups) {
    const key = entries.map(entry => drawn.get(entry.id)).find(known => known !== undefined && !used.has(known))
      ?? entries.find(entry => !used.has(entry.id))?.id ?? entries[0].id;
    used.add(key);
    for (const entry of entries) keys.set(entry.id, key);
  }
  return keys;
}

// 2026-11-18: journal values name Heroes and dependencies by title; a duplicate is not a navigation target.
function uniqueCardTitles(cards: readonly ActivityReference[]) {
  const unique = new Map<string, string>();
  const seen = new Set<string>();
  for (const { id, title } of cards) {
    if (seen.has(title)) unique.delete(title);
    else unique.set(title, id);
    seen.add(title);
  }
  return unique;
}

function pair<T>(label: string, from: T | null, to: T | null, display: (value: T) => HistoryPart): Phrase {
  const after = to === null ? '—' : display(to);
  return { label, parts: from === null ? [after] : [display(from), ' → ', after] };
}

function listDifference(from: string[], to: string[], display: (value: string) => HistoryPart): HistoryPart[] {
  const before = new Set(from), after = new Set(to);
  const parts: HistoryPart[] = [];
  function append(value: string, sign: string) {
    if (parts.length) parts.push(', ');
    parts.push(sign, display(value));
  }
  for (const value of to) if (!before.has(value)) append(value, '+ ');
  for (const value of from) if (!after.has(value)) append(value, '− ');
  if (!parts.length) for (const value of to) append(value, '');
  return parts.length ? parts : ['—'];
}

const headlineIcons: Record<string, LucideIcon> = {
  'ask-question': MessageCircleQuestion, 'assign-question': MessageCircleQuestion, 'raise-decision': MessageCircleQuestion,
  'record-decision': CircleCheck, 'apply-decision': CircleCheck, 'add-card-report': FileText,
  'apply-journey': Route, 'set-card-links': Link2, 'update-block': Pencil,
};

export function historyFormatter(lang: Lang, catalog: HistoryCatalog) {
  const t = text[lang], tag = locale(lang);
  const titlesById = uniqueCardTitles(catalog.cards);
  const members = new Map(catalog.members?.map(member => [member.id, member]));
  const runs = new Map(catalog.runs?.map(run => [run.id, run.number]));
  const milestones = new Map(catalog.milestones?.map(milestone => [milestone.id, milestone.title]));
  const monthDay = new Intl.DateTimeFormat(tag, { day: 'numeric', month: 'long', timeZone: 'UTC' });
  const fullDate = new Intl.DateTimeFormat(tag, { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
  const memberName = (id: string) => members.get(id)?.label ?? id;
  const cardName = (title: string) => {
    const id = titlesById.get(title);
    return id ? { title, id } : title;
  };
  const runName = (value: string | number) => {
    const number = typeof value === 'number' ? value : runs.get(value);
    return number === undefined ? String(value) : t.runNumber(number);
  };
  const dueDate = (iso: string) => {
    const date = Date.parse(iso);
    return Number.isFinite(date) ? fullDate.format(date) : iso;
  };

  function changeLine(change: CardHistoryChange): HistoryLine {
    switch (change.field) {
      case 'created': case 'description': return { icon: change.field === 'created' ? FilePlus : AlignLeft, parts: [t[change.field]] };
      case 'state': {
        const returned = change.from === 'review' && change.to !== 'review' && change.to !== 'done';
        return { state: change.to, ...pair(t.state, change.from, change.to, state => stateLabel(state, lang)),
          reason: change.reason ? { label: returned ? t.returned : t.reason, text: change.reason } : undefined };
      }
      case 'title': return { icon: Pencil, ...pair(t.title, change.from, change.to, String) };
      case 'hero': return { icon: Crown, ...pair(t.hero, change.from, change.to, cardName) };
      case 'deck': return { icon: LayoutGrid, ...pair(t.deck, change.from, change.to, String) };
      case 'owner': return { icon: UserRound, ...pair(t.owner, change.from, change.to, memberName) };
      case 'milestone': return { icon: Flag, ...pair(t.milestone, change.from, change.to, id => milestones.get(id) ?? id) };
      case 'run': return { icon: Play, ...pair(t.run, change.from, change.to, runName) };
      case 'due': return { icon: CalendarDays, ...pair(t.due, change.from, change.to, dueDate) };
      case 'type': return { icon: Layers, ...pair(t.type, change.from, change.to, kind => kindLabel(kind, lang)) };
      case 'effort': return { icon: Weight, ...pair(t.effort, change.from, change.to, value => formatNumber(value, 20, lang)) };
      case 'priority': return { icon: ChevronsUp, ...pair(t.priority, change.from, change.to, priority => priorityLabel(priority, lang)) };
      case 'tracks': return { icon: Route, label: t.tracks, parts: listDifference(change.from, change.to, String) };
      case 'dependencies': return { icon: Link2, label: t.dependencies, parts: listDifference(change.from, change.to, cardName) };
      case 'hand': return { icon: Hand, label: t.hand, parts: listDifference(change.from, change.to, memberName) };
      case 'tags': return { icon: Tags, label: t.tags, parts: listDifference(change.from, change.to, String) };
      case 'bookmark': return { icon: Bookmark, parts: [change.to ? t.bookmarked : t.unbookmarked] };
      case 'archive': return { icon: Archive, parts: [change.to ? t.archived : t.unarchived] };
      case 'deletion': return { icon: Trash2, parts: [change.to ? t.deleted : t.restored] };
      case 'unlocked': return { icon: LockOpen, parts: [t.unlocked + (change.cards.length ? ': ' + change.cards.join(', ') : '')] };
      case 'order': return { icon: ArrowDownUp, label: t.order, parts: [String(change.count)] };
      case 'position': return { icon: ListOrdered, label: t.position, parts: [String(change.to)] };
      case 'other': return { icon: FileText, parts: [change.text] };
    }
  }

  return {
    time: new Intl.DateTimeFormat(tag, { hour: '2-digit', minute: '2-digit' }),
    fullTime: new Intl.DateTimeFormat(tag, { dateStyle: 'full', timeStyle: 'long' }),
    dayLabel(day: string, today: string) {
      if (day === today) return t.today;
      if (day === addDays(today, -1)) return t.yesterday;
      return (day.slice(0, 4) === today.slice(0, 4) ? monthDay : fullDate).format(new Date(day));
    },
    author(id: string | null | undefined) {
      const member = id ? members.get(id) : undefined;
      // 2026-12-07: as in the activity feed, null is an edit made in Deckmate without a chosen member, not an unknown author.
      const unnamed = id === null ? t.inDeckmate : t.unknown;
      return { name: member?.label ?? id ?? unnamed, kind: member?.kind, kindLabel: member && t[member.kind] };
    },
    event(event: CardHistoryEvent, cardId: string) {
      const lines = event.changes.map(changeLine);
      if (event.headline) lines.unshift({ icon: headlineIcons[event.action] ?? History, parts: [event.summary] });
      const others = event.cards.filter(ref => ref.id !== cardId);
      const related: HistoryRelated | null = others.length ? { label: t.withCards(others.length), cards: others.slice(0, 20),
        remainder: others.length > 20 ? t.remainder(others.length - 20) : undefined } : null;
      return { lines, related };
    },
  };
}
