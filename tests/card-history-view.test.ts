import { afterAll, describe, expect, it, vi } from 'vitest';
import { CircleCheck, FileText, MessageCircleQuestion } from 'lucide-react';
import type { CardHistoryChange, CardHistoryEvent } from '../src/activity-contracts.ts';
import { groupHistoryDays, historyFormatter, keySeries, type HistoryCatalog, type HistoryLine } from '../client/card-history.ts';

vi.hoisted(() => {
  vi.stubGlobal('document', { documentElement: { lang: '' }, cookie: '' });
  vi.stubGlobal('localStorage', { getItem: () => null });
});
afterAll(() => vi.unstubAllGlobals());

const own = { id: 'card:9', title: 'Bell' };
const hero = { id: 'card:1', title: 'Moonwake' };
const catalog: HistoryCatalog = {
  cards: [own, hero, { id: 'card:2', title: 'Echo' }, { id: 'card:3', title: 'Echo' }],
  members: [{ id: 'agent', label: 'Claude', kind: 'agent', aliases: [] }, { id: 'maya', label: 'Maya Chen', kind: 'human', aliases: [] }],
  runs: [{ id: 'build', number: 4, goal: 'Evening build', start: '2026-11-17', end: '2026-11-23' }],
  milestones: [{ id: 'playtest', title: 'At the pier', date: '2026-11-19', color: '' }],
};
function event(overrides: Partial<CardHistoryEvent> = {}): CardHistoryEvent {
  return { id: 'e', schema: 1, actor: 'Deckmate', actorMemberId: 'maya', action: 'bulk-edit-cards', at: '2026-11-17T10:00:00Z', cards: [own],
    headline: false, summary: 'Not a field change', deckIds: [], details: ['Raw journal text'], changes: [], ...overrides };
}
function phrase(line: HistoryLine) {
  return (line.label ? line.label + ': ' : '') + line.parts.map(part => typeof part === 'string' ? part : part.title).join('');
}

describe('consecutive edits in the local calendar', () => {
  const edit = (minute: number, actorMemberId?: string | null) => event({ at: new Date(2026, 10, 18, 0, minute).toISOString(), actorMemberId });
  const groups = (events: CardHistoryEvent[]) => groupHistoryDays(events).map(day => day.groups.map(group => group.length));
  it('combines adjacent edits four or exactly five minutes apart, even across a loaded page boundary', () => {
    expect(groups([edit(14, 'maya'), edit(10, 'maya')])).toEqual([[2]]);
    expect(groups([edit(14, 'maya'), edit(10, 'maya'), edit(5, 'maya')])).toEqual([[3]]);
  });
  it('separates edits six minutes apart and never groups through another author', () => {
    expect(groups([edit(14, 'maya'), edit(8, 'maya')])).toEqual([[1, 1]]);
    expect(groups([edit(14, 'maya'), edit(13, 'agent'), edit(12, 'maya')])).toEqual([[1, 1, 1]]);
  });
  it('starts a new day at local midnight, even a minute after the same author', () => {
    expect(groups([edit(0, 'maya'), edit(-1, 'maya')])).toEqual([[1], [1]]);
  });
  it('groups missing and null authors together, distinct from all named authors', () => {
    expect(groups([edit(8, 'maya'), edit(7, null), edit(6), edit(5, 'departed')])).toEqual([[1, 2, 1]]);
  });
});

describe('series identity across renders', () => {
  const series = (...groups: string[][]) => groups.map(ids => ids.map(id => ({ id })));
  const keysOf = (groups: { id: string }[][], drawn: ReadonlyMap<string, string>) => { const keys = keySeries(groups, drawn); return groups.map(group => keys.get(group[0].id)); };
  it('keeps the key of a series when entries arrive at either end, and gives a new series its newest entry', () => {
    const first = keySeries(series(['b', 'a']), new Map());
    expect([...first]).toEqual([['b', 'b'], ['a', 'b']]);
    expect(keysOf(series(['c', 'b', 'a']), first)).toEqual(['b']);
    expect(keysOf(series(['b', 'a', 'z']), first)).toEqual(['b']);
    expect(keysOf(series(['d'], ['c', 'b', 'a']), first)).toEqual(['d', 'b']);
  });
  it('never gives two series one key when a filter splits a series', () => {
    const first = keySeries(series(['c', 'b', 'a']), new Map());
    expect(keysOf(series(['c'], ['a']), first)).toEqual(['c', 'a']);
  });
});

const fields: [CardHistoryChange, string, string][] = [
  [{ field: 'created' }, 'Card created', 'Карточка создана'],
  [{ field: 'description' }, 'Description updated', 'Описание обновлено'],
  [{ field: 'state', from: 'not-started', to: 'started' }, 'State: Not started → Started', 'Статус: Не начата → В работе'],
  [{ field: 'title', from: 'Bell', to: 'Bell: dusk' }, 'Title: Bell → Bell: dusk', 'Название: Bell → Bell: dusk'],
  [{ field: 'hero', from: null, to: 'Moonwake' }, 'Hero: Moonwake', 'Hero: Moonwake'],
  [{ field: 'deck', from: 'Audio', to: null }, 'Deck: Audio → —', 'Колода: Audio → —'],
  [{ field: 'owner', from: 'retired', to: 'maya' }, 'Owner: retired → Maya Chen', 'Исполнитель: retired → Maya Chen'],
  [{ field: 'milestone', from: null, to: 'playtest' }, 'Milestone: At the pier', 'Веха: At the pier'],
  [{ field: 'run', from: 3, to: 'build' }, 'Run: Run 3 → Run 4', 'Run: Run 3 → Run 4'],
  [{ field: 'due', from: null, to: '2026-11-20' }, 'Due Date: November 20, 2026', 'Срок: 20 ноября 2026 г.'],
  [{ field: 'type', from: 'hero', to: 'doc' }, 'Type: Hero → Doc', 'Тип: Hero → Doc'],
  [{ field: 'effort', from: 0, to: 1.5 }, 'Effort: 0 → 1.5', 'Оценка: 0 → 1,5'],
  [{ field: 'priority', from: 'low', to: 'high' }, 'Priority: Low → High', 'Приоритет: Низкий → Высокий'],
  [{ field: 'tracks', from: ['A', 'B'], to: ['B', 'C'] }, 'Tracks: + C, − A', 'Треки: + C, − A'],
  [{ field: 'dependencies', from: [], to: ['Moonwake', 'Echo'] }, 'Dependencies: + Moonwake, + Echo', 'Зависимости: + Moonwake, + Echo'],
  [{ field: 'hand', from: ['maya'], to: ['agent'] }, 'Hand: + Claude, − Maya Chen', 'Hand: + Claude, − Maya Chen'],
  [{ field: 'tags', from: ['audio', 'UI'], to: ['UI', 'audio'] }, 'Tags: UI, audio', 'Теги: UI, audio'],
  [{ field: 'bookmark', to: true }, 'Bookmarked', 'Добавлена в закладки'],
  [{ field: 'bookmark', to: false }, 'Bookmark removed', 'Убрана из закладок'],
  [{ field: 'archive', to: true }, 'Archived', 'Перенесена в архив'],
  [{ field: 'archive', to: false }, 'Restored from archive', 'Возвращена из архива'],
  [{ field: 'deletion', to: true }, 'Deleted', 'Удалена'],
  [{ field: 'deletion', to: false }, 'Restored', 'Восстановлена'],
  [{ field: 'unlocked', cards: ['Bell', 'Echo'] }, 'All dependencies accepted — ready to start: Bell, Echo', 'Все зависимости приняты — можно начинать: Bell, Echo'],
  [{ field: 'order', count: 5 }, 'Sub Card order changed: 5', 'Изменён порядок Sub Cards: 5'],
  [{ field: 'position', to: 3 }, 'Place in Hero order: 3', 'Место в порядке Hero: 3'],
  [{ field: 'other', text: 'Keep: → «Echo»' }, 'Keep: → «Echo»', 'Keep: → «Echo»'],
];

describe.each(['en', 'ru'] as const)('card history in %s', lang => {
  const format = historyFormatter(lang, catalog);
  const view = (changes: CardHistoryChange[], overrides?: Partial<CardHistoryEvent>) => format.event(event({ changes, ...overrides }), own.id);
  it.each(fields)('%j', (change, en, ru) => {
    const { lines } = view([change]);
    expect(lines.map(line => phrase(line).replaceAll('\u00a0', ' '))).toEqual([lang === 'en' ? en : ru]);
  });
  it('keeps state reasons separate, verbatim, with the return label only when leaving review unfinished', () => {
    const reason = 'First line\n  Second line.';
    for (const [from, to, returned] of [['review', 'started', true], ['review', 'done', false], ['review', 'review', false], [null, 'review', false]] as const) {
      const label = returned ? { en: 'Requested changes', ru: 'Причина возврата' } : { en: 'Reason', ru: 'Причина' };
      expect(view([{ field: 'state', from, to, reason }]).lines[0]).toMatchObject({ state: to, reason: { label: label[lang], text: reason } });
    }
  });
  it('links only whole, unambiguous Hero and prerequisite names', () => {
    const { lines } = view([{ field: 'hero', from: 'Echo', to: hero.title }, { field: 'dependencies', from: [hero.title], to: ['Echo', 'Moonwake II'] },
      { field: 'title', from: null, to: hero.title }, { field: 'other', text: hero.title }]);
    expect(lines.map(line => line.parts.filter(part => typeof part !== 'string'))).toEqual([[hero], [hero], [], []]);
  });
  it('leads narrative events with the supplied summary and the action glyph', () => {
    for (const [action, icon] of [['ask-question', MessageCircleQuestion], ['add-card-report', FileText], ['record-decision', CircleCheck]] as const) {
      const { lines } = view([{ field: 'other', text: 'Check the timing.' }], { headline: true, summary: 'Narrative', action });
      expect(lines.map(phrase)).toEqual(['Narrative', 'Check the timing.']);
      expect(lines[0]).toMatchObject({ icon });
    }
  });
  it('shows the ninth card’s own change and discloses eight other cards, even when titles collide', () => {
    const others = Array.from({ length: 8 }, (_, i) => ({ id: 'other-' + i, title: own.title }));
    const { lines, related } = view([{ field: 'state', from: 'review', to: 'started' }], { cards: [...others, own] });
    expect(lines.map(phrase)).toEqual([lang === 'en' ? 'State: Review → Started' : 'Статус: Приёмка → В работе']);
    expect(related).toMatchObject({ label: lang === 'en' ? 'With 8 more cards' : 'Вместе с ещё 8 карточками', cards: others });
  });
  it.each([[1, 'карточкой'], [2, 'карточками'], [11, 'карточками'], [21, 'карточкой'], [22, 'карточками']] as const)('declines %i neighbours and caps only the expanded list', (n, ru) => {
    const others = Array.from({ length: n }, (_, i) => ({ id: `card:extra-${i}`, title: `Extra ${i}` }));
    const { related } = view([], { cards: [own, ...others] });
    expect(related?.label).toBe(lang === 'en' ? `With ${n} more ${n === 1 ? 'card' : 'cards'}` : `Вместе с ещё ${n} ${ru}`);
    expect(related?.cards).toEqual(others.slice(0, 20));
    const more = { en: `and ${n - 20} more`, ru: `и ещё ${n - 20}` };
    expect(related?.remainder).toBe(n > 20 ? more[lang] : undefined);
  });
  it('keeps orphaned registry ids, and never assigns an unknown author a kind', () => {
    expect(format.author('agent')).toMatchObject({ name: 'Claude', kind: 'agent', kindLabel: lang === 'en' ? 'Agent' : 'Агент' });
    expect(format.author('past')).toMatchObject({ name: 'past', kind: undefined });
    expect(format.author(undefined)).toMatchObject({ name: lang === 'en' ? 'Author unknown' : 'Автор неизвестен', kind: undefined });
    expect(format.author(null)).toMatchObject({ name: lang === 'en' ? 'In Deckmate' : 'В Deckmate', kind: undefined });
    expect(view([{ field: 'run', from: null, to: 'old-run' }, { field: 'milestone', from: null, to: 'old-goal' }]).lines.map(line => line.parts)).toEqual([['old-run'], ['old-goal']]);
  });
  it('uses local relative day names across New Year and only dates older years explicitly', () => {
    expect(format.dayLabel('2026-01-01', '2026-01-01')).toBe(lang === 'en' ? 'Today' : 'Сегодня');
    expect(format.dayLabel('2025-12-31', '2026-01-01')).toBe(lang === 'en' ? 'Yesterday' : 'Вчера');
    expect(format.dayLabel('2026-11-17', '2026-11-20')).toBe(lang === 'en' ? 'November 17' : '17 ноября');
    expect(format.dayLabel('2025-11-17', '2026-11-20')).toContain('2025');
    expect(format.time.format(new Date(2026, 0, 1, 17, 6)).replaceAll('\u202f', ' ')).toBe(lang === 'en' ? '05:06 PM' : '17:06');
  });
});
