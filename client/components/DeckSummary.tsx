import { useCallback, useMemo, useState, type CSSProperties } from 'react';
import { FileText, Layers, NotebookText, PanelLeftClose, Route } from 'lucide-react';
import type { CatalogCard, CatalogDeck, CatalogView } from '../../src/catalog-contracts.ts';
import type { WorkspaceSnapshot } from '../../src/workspace-contracts.ts';
import type { CardPriority } from '../../src/catalog-contracts.ts';
import { isActiveCatalogCard } from '../../src/catalog-hand.ts';
import { OwnerLabel } from './CardOwnerAvatar.tsx';
import { DeckActivity } from './DeckActivity.tsx';
import { WorkbenchPanel } from './WorkbenchPanel.tsx';
import { PriorityIcon } from './PriorityIcon.tsx';
import { EffortIcon } from './EffortIcon.tsx';
import { statusClass } from './StatusMenu.tsx';
import { Button } from './ui/button.tsx';
import { EmptyState } from './EmptyState.tsx';
import '../deck-summary.css';
import { defineText, englishPlural, formatNumber, russianPlural, useLang, useText } from '../i18n.ts';
import { priorityLabel, stateLabel } from '../locales/common.ts';
import { donePercent } from '../planning-metrics.ts';

const text = defineText({
  summary: (title: string) => `Deck summary: ${title}`, heading: 'Overview', collapse: 'Collapse summary', metrics: 'Deck metrics',
  tasks: (count: number): string => englishPlural(count, 'task', 'tasks'),
  taskCount: (count: number): string => englishPlural(count, 'task', 'tasks'),
  documents: (count: number): string => englishPlural(count, 'document', 'documents'),
  cards: (count: number): string => englishPlural(count, 'card', 'cards'),
  subCards: 'Sub Cards', noState: 'No state', emptyStats: 'Statistics appear after the first card.',
  states: (kind: string) => `${kind.charAt(0).toUpperCase()}${kind.slice(1)} by state`,
  taskPriorities: (kind: string) => `${kind.charAt(0).toUpperCase()}${kind.slice(1)} by priority`,
  effort: 'Effort',
  effortHint: (estimated: string, total: string, kind: string) => `Effort set for ${estimated} of ${total} ${kind}`,
  withoutEffort: (n: string) => `${n} without effort`,
  accepted: (label: string, accepted: string, total: string, kind: string) => `${label}: ${accepted} of ${total} ${kind}`,
  noSubCards: 'Cards in this deck have no Sub Cards yet.', tracks: 'Deck tracks', sourceFiles: 'Source files',
  openCard: (title: string, path: string) => `Open card “${title}” from ${path}`,
  noPriority: 'No priority', owners: 'Owners', unassigned: 'Unassigned',
  priorityShare: (label: string, done: string, total: string) => `${label}: ${done} of ${total} done`,
}, {
  summary: (title: string) => `Сводка колоды ${title}`, heading: 'Сводка', collapse: 'Свернуть сводку', metrics: 'Показатели колоды',
  // The noun follows a numeral, so its Russian form follows the count;
  // after "of" the 'one' category takes the genitive singular.
  tasks: (count: number): string => russianPlural(count, 'задачи', 'задач', 'задач'),
  // 2026-11-29: the heading counts the tasks themselves; the forms above follow a preposition ("of N tasks").
  taskCount: (count: number): string => russianPlural(count, 'задача', 'задачи', 'задач'),
  documents: (count: number): string => russianPlural(count, 'документ', 'документа', 'документов'),
  cards: (count: number): string => russianPlural(count, 'карточка', 'карточки', 'карточек'),
  subCards: 'Sub Cards', noState: 'Без состояния', emptyStats: 'Статистика появится после первой карточки.',
  states: (kind: string) => `Состояния ${kind}`,
  taskPriorities: (kind: string) => `Приоритеты ${kind}`,
  effort: 'Оценка',
  effortHint: (estimated: string, total: string, kind: string) => `Оценка указана у ${estimated} из ${total} ${kind}`,
  withoutEffort: (n: string) => `без оценки: ${n}`,
  accepted: (label: string, accepted: string, total: string, kind: string) => `${label} ${accepted} из ${total} ${kind}`,
  noSubCards: 'У карточек этой колоды ещё нет Sub Cards.', tracks: 'Треки колоды', sourceFiles: 'Исходные файлы',
  openCard: (title: string, path: string) => `Открыть карточку «${title}» из ${path}`,
  noPriority: 'Без приоритета', owners: 'Исполнители', unassigned: 'Без исполнителя',
  priorityShare: (label: string, done: string, total: string) => `${label}: принято ${done} из ${total}`,
});

/**
 * 2026-11-28: the list is rendered once the disclosure has been opened. Closed, a deck of 216 files kept about 3,500
 * elements in the sheet, styled and laid out behind the disclosure each time the deck opened.
 */
export function SourceFiles({ files, disabled, onOpen }: { files: readonly CatalogCard[]; disabled: boolean; onOpen: (cardId: string) => void }) {
  const t = useText(text);
  const lang = useLang();
  const [opened, setOpened] = useState(false);
  return <details className="deck-overview-files glass-section" onToggle={event => { if (event.currentTarget.open) setOpened(true); }}>
    <summary>{t.sourceFiles} <span className="panel-count page-number">{formatNumber(files.length, 3, lang)}</span></summary>
    {opened && <div>{files.map(card => <button key={card.path} type="button" disabled={disabled} onClick={() => onOpen(card.id)} title={t.openCard(card.title, card.path)}><FileText size={13} aria-hidden="true" /><span>{card.path}</span></button>)}</div>}
  </details>;
}

interface DeckSummaryProps {
  deck: CatalogDeck;
  cards: CatalogCard[];
  catalog: CatalogView;
  source: WorkspaceSnapshot['source'];
  refreshKey: string;
  onOpen: (cardId: string) => void;
  disabled: boolean;
  onTrack: (id: string) => void;
  onCollapse: () => void;
}

// Show done first, then review, work, iteration, discussion, and plan; include declined only when present.
const chipStates = ['done', 'review', 'started', 'in-iteration', 'discussing', 'not-started'];
const priorities: (CardPriority | null)[] = ['high', 'medium', 'low', null];
export function DeckSummary({ deck, cards, catalog, source, refreshKey, onOpen, disabled, onTrack, onCollapse }: DeckSummaryProps) {
  const t = useText(text);
  const lang = useLang();
  const summary = useMemo(() => {
    const deckCards = [...new Map(cards.filter(isActiveCatalogCard).map(card => [card.id, card])).values()];
    const heroIds = new Set(deckCards.filter(card => card.kind === 'hero').map(card => card.id));
    // Hero estimates can already aggregate children; only Task estimates enter this total.
    const taskCandidates = deck.kind === 'asset'
      ? catalog.cards.filter(card => isActiveCatalogCard(card) && card.kind === 'task' && card.parentId !== null && heroIds.has(card.parentId))
      : deckCards.filter(card => card.kind === 'task');
    const tasks = [...new Map(taskCandidates.map(card => [card.id, card])).values()];
    const stateCounts = new Map<string, number>();
    for (const task of tasks) {
      const state = task.state || '';
      stateCounts.set(state, (stateCounts.get(state) ?? 0) + 1);
    }
    const states = [...chipStates, ...['wont-do', ''].filter(state => stateCounts.has(state))].map(state => ({ state, count: stateCounts.get(state) ?? 0 }));
    const priorityStats = priorities.map(priority => {
      const list = tasks.filter(task => (task.priority ?? null) === priority);
      return { priority, total: list.length, done: list.filter(task => task.state === 'done').length };
    });
    const ownerCounts = new Map<string | null, number>();
    for (const task of tasks) ownerCounts.set(task.owner ?? null, (ownerCounts.get(task.owner ?? null) ?? 0) + 1);
    const owners = [...ownerCounts].map(([owner, count]) => ({ owner, count })).sort((left, right) => right.count - left.count || (left.owner ?? '').localeCompare(right.owner ?? ''));
    const estimated = tasks.filter(task => typeof task.effort === 'number' && Number.isFinite(task.effort) && task.effort >= 0);
    const related = [...deckCards, ...tasks];
    const trackIds = new Set(related.flatMap(card => card.trackIds));
    const files = [...new Map(related.map(card => [card.path, card])).values()].sort((first, second) => first.path.localeCompare(second.path));
    return {
      cardCount: deckCards.length, tasks, states, priorityStats, owners,
      accepted: tasks.filter(task => task.state === 'done').length,
      estimatedCount: estimated.length, effort: estimated.reduce((total, task) => total + task.effort!, 0),
      files, tracks: catalog.tracks.filter(track => trackIds.has(track.id)),
    };
  }, [deck.kind, cards, catalog.cards, catalog.tracks]);
  const taskLabel = deck.kind === 'asset' ? t.subCards : t.tasks(summary.tasks.length);
  // 2026-11-28: the disclosure below the feed is added once the feed has arrived. Drawn with the sheet, it was pushed
  // down by the first entries a moment later.
  const [feedDeck, setFeedDeck] = useState<string | null>(null);
  const settleFeed = useCallback(() => setFeedDeck(deck.id), [deck.id]);
  const percentage = donePercent(summary.accepted, summary.tasks.length);
  const doneLabel = stateLabel('done', lang);
  const doneCount = t.accepted(doneLabel, formatNumber(summary.accepted, 3, lang), formatNumber(summary.tasks.length, 3, lang), taskLabel);
  const doneShare = `${formatNumber(percentage, 3, lang)}%`;
  const unestimated = summary.tasks.length - summary.estimatedCount;
  // Hand-edited catalogs can carry a broken color; the CSS accent fallback covers everything that is not #rrggbb.
  const overviewAccent = /^#[\da-f]{6}$/iu.test(deck.color) ? deck.color : undefined;

  return <WorkbenchPanel className="deck-overview glass-sheet" aria-label={t.summary(deck.title)} style={overviewAccent ? { '--overview-accent': overviewAccent } as CSSProperties : undefined}>
    <div className={`deck-overview-intro glass-section${deck.description ? ' has-description' : ''}`}>
      <header className="panel-head"><h2 className="panel-title">{t.heading}</h2><div className="panel-actions">
        <Button variant="ghost" size="icon" className="deck-overview-collapse" onClick={onCollapse} aria-label={t.collapse} title={t.collapse}><PanelLeftClose size={16} /></Button>
      </div></header>
      {deck.description && <p>{deck.description}</p>}
    </div>

    {summary.cardCount === 0 ? <EmptyState className="deck-overview-empty glass-section" message={t.emptyStats} /> : <section className="deck-overview-stats glass-section" aria-label={t.metrics}>
      <header className="panel-head"><h2 className="panel-title">{t.metrics}</h2>{summary.tasks.length > 0 && <span>{formatNumber(summary.tasks.length, 3, lang)} {deck.kind === 'asset' ? t.subCards : t.taskCount(summary.tasks.length)}</span>}</header>
      {summary.tasks.length > 0 && <>
      <div className="deck-overview-row">
        <div className="deck-overview-states" role="list" aria-label={t.states(taskLabel)}>
          <span className="deck-overview-group-label" aria-hidden="true">{t.states(taskLabel)}</span>
          {summary.states.map(({ state, count }) => { const label = `${state ? stateLabel(state, lang) : t.noState}: ${formatNumber(count, 3, lang)}`;
            return <span role="listitem" key={state} className={`deck-overview-state state-${statusClass(state)}${count ? '' : ' is-empty'}`} aria-label={label}><span>{state ? stateLabel(state, lang) : t.noState}</span><strong>{formatNumber(count, 3, lang)}</strong></span>; })}
        </div>
        <div className="deck-overview-priorities" role="list" aria-label={t.taskPriorities(taskLabel)}>
          <span className="deck-overview-group-label" aria-hidden="true">{t.taskPriorities(taskLabel)}</span>
          {summary.priorityStats.map(({ priority, total, done }) => {
            const label = t.priorityShare(priority ? priorityLabel(priority, lang) : t.noPriority, formatNumber(done, 3, lang), formatNumber(total, 3, lang));
            return <span role="listitem" key={priority ?? 'none'} className={`deck-overview-priority${total ? '' : ' is-empty'}`} title={label} aria-label={label}>
              <PriorityIcon priority={priority} size={16} /><span>{priority ? priorityLabel(priority, lang) : t.noPriority}</span><strong>{formatNumber(total, 3, lang)}</strong></span>; })}
        </div>
      </div>
      <div className="deck-overview-done"><span>{doneLabel}</span>
        <progress className="deck-overview-progress" value={summary.accepted} max={Math.max(1, summary.tasks.length)} aria-label={doneCount} title={`${doneCount} · ${doneShare}`} />
        <strong className={percentage === 0 ? 'is-zero' : undefined}>{doneShare}</strong>
      </div>
      <div className="deck-overview-effort" title={t.effortHint(formatNumber(summary.estimatedCount, 3, lang), formatNumber(summary.tasks.length, 3, lang), taskLabel)}>
        <span><EffortIcon size={16} />{t.effort} <strong className={summary.effort === 0 ? 'is-zero' : undefined}>{formatNumber(summary.effort, 2, lang)}</strong></span>
        {unestimated > 0 && <small>{t.withoutEffort(formatNumber(unestimated, 3, lang))}</small>}
      </div>
      </>}
      <div className="deck-overview-count">
        {deck.kind === 'knowledge' ? <NotebookText size={16} aria-hidden="true" /> : <Layers size={16} aria-hidden="true" />}
        <strong>{formatNumber(summary.cardCount, 3, lang)} {deck.kind === 'knowledge' ? t.documents(summary.cardCount) : t.cards(summary.cardCount)}</strong>
        {deck.kind === 'asset' && <span>· {formatNumber(summary.tasks.length, 3, lang)} {t.subCards}</span>}
      </div>
      {deck.kind === 'asset' && summary.tasks.length === 0 && <p className="deck-overview-note">{t.noSubCards}</p>}
      {summary.owners.length > 0 && <div className="deck-overview-owners" role="list" aria-label={t.owners}>
        {summary.owners.map(({ owner, count }) => { const label = `${owner ?? t.unassigned}: ${formatNumber(count, 3, lang)}`;
          return <span role="listitem" key={owner ?? 'none'} className="deck-overview-owner" title={label} aria-label={label}>
            {owner ? <OwnerLabel owner={owner} members={catalog.members ?? []} label={owner} />
              : <><span className="deck-overview-unassigned" aria-hidden="true">–</span><span>{owner ?? t.unassigned}</span></>}
            <strong>{formatNumber(count, 3, lang)}</strong>
          </span>; })}
      </div>}
    </section>}

    {summary.tracks.length > 0 && <nav className="deck-overview-tracks glass-section" aria-label={t.tracks}>
      {summary.tracks.map(track => <button key={track.id} type="button" disabled={disabled} onClick={() => onTrack(track.id)}><Route size={13} aria-hidden="true" /><span>{track.title}</span></button>)}
    </nav>}

    <DeckActivity compact deckId={deck.id} source={source} refreshKey={refreshKey} disabled={disabled} onOpen={onOpen} onSettled={settleFeed} />

    {feedDeck === deck.id && summary.files.length > 0 && <SourceFiles files={summary.files} disabled={disabled} onOpen={onOpen} />}
  </WorkbenchPanel>;
}
