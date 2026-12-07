import { moveFocus } from '../focus.ts';
// 2026-11-13: Level stays non-modal so page controls remain available; Radix decides when it owns Escape.
import { useEffect, useMemo, useRef, useState, type ReactNode, type Ref } from 'react';
import { DismissableLayer } from '@radix-ui/react-dismissable-layer';
import { FocusScope } from '@radix-ui/react-focus-scope';
import { Check, ChevronDown, ChevronRight, Lock, X } from 'lucide-react';
import { defineText, locale, useLang, useText } from '../i18n.ts';
import { chapterStatuses, earnedXp, levelOf, totalXp, type Chapter, type ChapterStatus, type Quest } from '../onboarding/model.ts';
import { useQuestProgress } from '../onboarding/progress.ts';
import { chapters, questText, type QuestTextKey } from '../onboarding/quests.ts';
import { findQuestTarget, questTargetUnder, showQuestTarget } from '../onboarding/show-me.ts';
import type { AppView } from '../onboarding/signals.ts';
import type { usePanelExit } from '../usePanelExit.ts';
import { Button } from './ui/button.tsx';
import { ErrorState } from './ErrorState.tsx';
import { LoadingState } from './LoadingState.tsx';
import '../level-panel.css';

const text = defineText({
  regionLabel: 'Level and quests',
  close: 'Close',
  levelTitle: (level: number) => `Level ${level}`,
  xpRange: (earned: string, next: string) => `${earned} / ${next} XP`,
  allDone: 'All quests done',
  unlockHint: 'Finish a chapter above to unlock the next',
  chapterProgress: (done: number, total: number) => `${done} of ${total} quests done`,
  showMe: 'Show me',
  factsFailed: 'Could not refresh quests; showing the last known progress.',
  completed: 'Completed', locked: 'Locked', xpRemaining: (xp: string) => `${xp} XP to the next level`,
  waiting: 'Looking for the action…', targetMissing: 'The action is not available here. Follow the instructions or try again.', catalogLoading: 'Loading decks…',
}, {
  regionLabel: 'Уровень и задания',
  close: 'Закрыть',
  levelTitle: (level: number) => `Уровень ${level}`,
  xpRange: (earned: string, next: string) => `${earned} / ${next} XP`,
  allDone: 'Все задания выполнены',
  unlockHint: 'Закончите главу выше — откроется следующая',
  chapterProgress: (done: number, total: number) => `выполнено заданий: ${done} из ${total}`,
  showMe: 'Показать',
  factsFailed: 'Не удалось обновить задания — показан последний известный прогресс.',
  completed: 'Выполнено', locked: 'Закрыта', xpRemaining: (xp: string) => `До следующего уровня: ${xp} XP`,
  waiting: 'Ищем действие…', targetMissing: 'Действие здесь недоступно. Следуйте инструкции или попробуйте ещё раз.', catalogLoading: 'Загрузка колод…',
});

interface LevelPanelProps {
  ref?: Ref<HTMLElement>;
  /** The panel's own exit (LevelBadge): closed, it stays inert until its animation ends. */
  exit: ReturnType<typeof usePanelExit>;
  factsFailed?: boolean;
  factsLoading?: boolean;
  onRefreshFacts?: () => Promise<void>;
  projectKey: string;
  /** True when the loaded catalog has no decks: quests swap their «click a deck» wording for an action that exists (2026-11-11). */
  withoutDecks?: boolean;
  /** True when the loaded catalog has no members: Hand quests first send the person to add one (2026-12-07). */
  withoutMembers?: boolean;
  catalogLoading?: boolean;
  onClose: (restoreFocus?: boolean) => void;
  /** Switch the top-bar tab, for «Show me» in a quest; the panel stays open. */
  onNavigate: (view: AppView) => void;
}

/** Share of the current level done, 0…100; painting only — the level rules themselves live in model.ts. */
export function levelShare(xp: number, floor: number, next: number | null): number {
  if (next === null) return 100;
  return Math.min(100, Math.max(0, ((xp - floor) / (next - floor)) * 100));
}

/** Quest texts mark interface names with backticks; those become code spans. */
function questBody(body: string): ReactNode {
  return body.split(/(`[^`]+`)/g).map((part, index) =>
    part.length > 2 && part.startsWith('`') && part.endsWith('`') ? <code key={index}>{part.slice(1, -1)}</code> : part);
}

function QuestRow({ quest, isDone, withoutDecks, withoutMembers, catalogLoading, hintOpen, onToggleHint, onNavigate, onClose }: {
  quest: Quest<QuestTextKey>;
  isDone: boolean;
  withoutDecks: boolean;
  withoutMembers: boolean;
  catalogLoading: boolean;
  hintOpen: boolean;
  onToggleHint: () => void;
  onNavigate: (view: AppView) => void;
  onClose: (restoreFocus?: boolean) => void;
}) {
  const t = useText(text);
  const strings = useText(questText);
  const [status, setStatus] = useState<'idle' | 'waiting' | 'missing'>('idle');
  const search = useRef<AbortController | null>(null);
  useEffect(() => () => search.current?.abort(), []);
  const view = quest.view;
  // An empty project has no deck cover: the quest's no-decks wording points at creating one instead (2026-11-11).
  let body = withoutDecks && quest.bodyWithoutDecks ? quest.bodyWithoutDecks : quest.body;
  let target = withoutDecks && quest.targetWithoutDecks ? quest.targetWithoutDecks : quest.target;
  // A Hand needs an owner before any card can enter it: without members the quest first points at adding one (2026-12-07).
  if (withoutMembers && quest.bodyWithoutMembers) body = quest.bodyWithoutMembers;
  if (withoutMembers && quest.targetWithoutMembers) target = quest.targetWithoutMembers;
  async function showMe() {
    if (!target) return;
    search.current?.abort();
    const controller = new AbortController();
    search.current = controller;
    setStatus('waiting');
    // Switch the tab only when the person is elsewhere: navigating remounts the view, which would close their open
    // card and deck — on the quest's own tab the ring alone is the answer (2026-11-05).
    if (view && new URLSearchParams(location.search).get('view') !== view) onNavigate(view);
    const element = await findQuestTarget(target, controller.signal);
    if (controller.signal.aborted) return;
    if (!element) { setStatus('missing'); return; }
    setStatus('idle');
    // 2026-11-26: the panel lies over the page. It stays open beside the element a quest teaches and gives way only
    // when it would cover that element.
    const panel = document.getElementById('level-panel');
    if (panel && questTargetUnder(panel, element)) onClose(false);
    requestAnimationFrame(() => showQuestTarget(element));
  }
  return <div className={`level-quest ${isDone ? 'is-done' : 'is-open'}`}>
    <button type="button" className="level-quest-row" aria-expanded={hintOpen} aria-controls={`level-hint-${quest.id}`} onClick={onToggleHint}>
      {isDone ? <Check size={13} aria-hidden="true" /> : <ChevronRight size={13} aria-hidden="true" />}
      <span className="level-quest-title">{strings[quest.title]}</span>
      {isDone && <span className="visually-hidden">{t.completed}</span>}
    </button>
    {hintOpen && <div id={`level-hint-${quest.id}`} className="level-quest-hint">
      <p>{questBody(strings[body])}</p>
      {target && <Button variant="outline" size="sm" disabled={status === 'waiting' || (quest.id === 'open-deck' && catalogLoading)} onClick={showMe}>{t.showMe}</Button>}
      <span role="status">{quest.id === 'open-deck' && catalogLoading ? t.catalogLoading : status === 'waiting' ? t.waiting : status === 'missing' ? t.targetMissing : ''}</span>
    </div>}
  </div>;
}

function ChapterSection({ chapter, status, done, folded, withoutDecks, withoutMembers, catalogLoading, onToggleFold, openHints, recommendedQuest, onToggleHint, onNavigate, onClose }: {
  chapter: Chapter<QuestTextKey>;
  status: ChapterStatus;
  done: ReadonlySet<string>;
  folded: boolean;
  withoutDecks: boolean;
  withoutMembers: boolean;
  catalogLoading: boolean;
  onToggleFold: (fold: boolean) => void;
  openHints: Readonly<Record<string, boolean>>;
  recommendedQuest: string | undefined;
  onToggleHint: (questId: string) => void;
  onNavigate: (view: AppView) => void;
  onClose: (restoreFocus?: boolean) => void;
}) {
  const t = useText(text);
  const strings = useText(questText);
  const Icon = chapter.icon;
  const questsDone = chapter.quests.filter(quest => done.has(quest.id)).length;
  return <section className={`level-chapter${status === 'done' ? ' is-done' : ''}`}>
    <button type="button" className="level-chapter-head" aria-expanded={!folded} onClick={() => onToggleFold(!folded)}>
      <Icon size={15} aria-hidden="true" />
      <span className="level-chapter-title" title={strings[chapter.title]}>{strings[chapter.title]}</span>
      {/* 2026-11-22: the progress mark follows the title, so the chapter name starts right after its icon and stays
          deeper than its quests; a done chapter swaps the bar for a check without moving the title. */}
      {status === 'done'
        ? <Check size={13} className="level-chapter-check" aria-hidden="true" />
        : <span className="level-chapter-bar" aria-hidden="true"><i style={{ width: `${(questsDone / chapter.quests.length) * 100}%` }} /></span>}
      <span className="level-chapter-progress" aria-hidden="true">{questsDone} / {chapter.quests.length}</span>
      <ChevronDown size={14} className="level-chapter-chevron" aria-hidden="true" />
      <span className="visually-hidden">{t.chapterProgress(questsDone, chapter.quests.length)}</span>
    </button>
    {!folded && <div className="level-chapter-quests">
      {chapter.quests.map(quest => <QuestRow key={quest.id} quest={quest} isDone={done.has(quest.id)} withoutDecks={withoutDecks} withoutMembers={withoutMembers} catalogLoading={catalogLoading}
        hintOpen={openHints[quest.id] ?? quest.id === recommendedQuest} onToggleHint={() => onToggleHint(quest.id)} onNavigate={onNavigate} onClose={onClose} />)}
    </div>}
  </section>;
}

function LockedChapter({ chapter }: { chapter: Chapter<QuestTextKey> }) {
  const strings = useText(questText);
  const t = useText(text);
  const Icon = chapter.icon;
  return <div className="level-chapter is-locked">
    <Icon size={15} aria-hidden="true" />
    <span className="level-chapter-title" title={strings[chapter.title]}>{strings[chapter.title]}</span>
    <span className="visually-hidden">{t.locked}</span>
    <Lock size={13} aria-hidden="true" />
  </div>;
}

export function LevelPanel({ ref, exit, projectKey, withoutDecks = false, withoutMembers = false, catalogLoading = false, onClose, onNavigate, factsFailed, factsLoading, onRefreshFacts }: LevelPanelProps) {
  const lang = useLang();
  const t = useText(text);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const [folds, setFolds] = useState<Readonly<Record<string, boolean>>>({});
  const [openHints, setOpenHints] = useState<Readonly<Record<string, boolean>>>({});
  const progress = useQuestProgress(projectKey);
  const done = useMemo(() => new Set(Object.keys(progress)), [progress]);
  const statuses = useMemo(() => chapterStatuses(chapters, done), [done]);
  const total = useMemo(() => totalXp(chapters), []);
  const level = useMemo(() => levelOf(earnedXp(chapters, done), total), [done, total]);
  const locked = chapters.filter((_, index) => statuses[index] === 'locked');
  const recommendedChapter = chapters.find((_, index) => statuses[index] === 'open');
  const recommendedQuest = recommendedChapter?.quests.find(quest => !done.has(quest.id))?.id;

  function toggleHint(questId: string) {
    setOpenHints(current => ({ ...current, [questId]: !(current[questId] ?? questId === recommendedQuest) }));
  }
  function onEscapeKeyDown(event: KeyboardEvent) {
    // 2026-11-13: Radix captures before local handlers; a focused surface must get its own Escape first.
    // 2026-11-26: a closing panel is still the top layer until its exit ends; the next Escape belongs to what lies beneath.
    if (exit.state === 'closed' || event.isComposing || (event.target instanceof Element && event.target.closest('[data-local-escape]'))) return;
    event.preventDefault();
    event.stopPropagation();
    onClose();
  }
  const format = (value: number) => new Intl.NumberFormat(locale(lang)).format(value);

  // 2026-11-13: share the layer's mount lifecycle; focusing in layout exposed Level before it owned Escape.
  return <FocusScope asChild onMountAutoFocus={event => { event.preventDefault(); moveFocus(titleRef.current); }} onUnmountAutoFocus={event => event.preventDefault()}>
    <DismissableLayer asChild onEscapeKeyDown={onEscapeKeyDown}><aside ref={ref} id="level-panel" className="level-panel" aria-label={t.regionLabel} data-escape-layer="open"
      data-state={exit.state} inert={exit.state === 'closed'}>
    <header className="level-panel-head">
      <span className="level-panel-card" aria-hidden="true">{level.level}</span>
      <div className="level-panel-heading">
        <h2 ref={titleRef} tabIndex={-1}>{t.levelTitle(level.level)}</h2>
        <span className={level.next === null ? 'level-panel-xp is-done' : 'level-panel-xp'}>{level.next === null ? t.allDone : t.xpRange(format(level.xp), format(level.next))}</span>
        {level.next !== null && <span className="level-panel-xp">{t.xpRemaining(format(level.next - level.xp))}</span>}
      </div>
      <Button variant="ghost" size="icon" aria-label={t.close} onClick={() => onClose()}><X size={17} aria-hidden="true" /></Button>
    </header>
    <div className="level-panel-xpbar" aria-hidden="true"><i style={{ transform: `translateX(${levelShare(level.xp, level.floor, level.next) - 100}%)` }} /></div>
    <div className="level-panel-body">
      <ErrorState variant="inline" className="ui-error-quiet" message={factsFailed ? t.factsFailed : null}
        pending={factsLoading} onRetry={() => onRefreshFacts?.()} />
      <LoadingState variant="keep-data" active={factsLoading ?? false} />
      {chapters.map((chapter, index) => statuses[index] === 'locked' ? null
        : <ChapterSection key={chapter.id} chapter={chapter} status={statuses[index]} done={done} withoutDecks={withoutDecks} withoutMembers={withoutMembers} catalogLoading={catalogLoading}
          folded={folds[chapter.id] ?? chapter.id !== recommendedChapter?.id}
          onToggleFold={fold => setFolds(current => ({ ...current, [chapter.id]: fold }))}
          openHints={openHints} recommendedQuest={recommendedQuest} onToggleHint={toggleHint} onNavigate={onNavigate} onClose={onClose} />)}
      {locked.length > 0 && <>
        <p className="level-divider">{t.unlockHint}</p>
        {locked.map(chapter => <LockedChapter key={chapter.id} chapter={chapter} />)}
      </>}
    </div>
  </aside></DismissableLayer></FocusScope>;
}
