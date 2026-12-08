import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { ArrowRight, ChevronDown, ChevronUp } from 'lucide-react';
import type { CatalogMember } from '../../src/catalog-contracts.ts';
import type { ProjectPulse } from '../../src/pulse-contracts.ts';
import type { DataSource } from '../../src/workspace-contracts.ts';
import { failureMessage } from '../failure-message.ts';
import { defineText, englishPlural, formatNumber, locale, russianPlural, textNow, useLang, useText, type Lang } from '../i18n.ts';
import { donePercent, formatPlanningDate } from '../planning-metrics.ts';
import { usePlanningPreference } from '../planning-preferences.ts';
import { cachedProjectPulse, projectPulseGeneration, projectPulseResource, subscribeProjectPulse } from '../pulse-cache.ts';
import { CardOwnerAvatar } from './CardOwnerAvatar.tsx';
import { ReservedGroup, ReservedText } from '../ReservedText.tsx';
import { useCachedContent } from '../useCachedContent.ts';
import '../project-pulse.css';

const text = defineText({
  pulse: 'Project pulse',
  empty: 'Project pulse · No activity to show yet',
  details: 'Details',
  collapse: 'Collapse',
  showDetails: 'Show project pulse details',
  hideDetails: 'Hide project pulse details',
  loading: 'Loading project pulse…',
  refreshing: 'Refreshing project pulse…',
  stale: 'Showing the last known activity.',
  loadFailed: 'Could not load project pulse.',
  retry: 'Try again',
  inProgress: 'In progress',
  review: 'In review',
  accepted: 'Accepted · last 14 days',
  currentRun: 'Current Run',
  withoutDeck: 'Without a deck',
  taskNoun: (count: number): string => englishPlural(count, 'task', 'tasks'),
  cardNoun: (count: number): string => englishPlural(count, 'card', 'cards'),
  owners: 'Owners of started tasks',
  noOwners: 'No assigned owners',
  noStarted: 'Nothing started',
  noReview: 'Nothing waiting',
  oldestUnknown: 'Oldest age unknown',
  oldestLessThanDay: 'Oldest <1 day',
  oldestDays: (count: number) => `Oldest ${count.toLocaleString('en-US')} ${englishPlural(count, 'day', 'days')}`,
  openReview: 'Open review',
  openStarted: 'Open tasks',
  openRun: 'Open in Timeline',
  dailyDetails: 'Daily details',
  acceptedToday: (count: string) => `+${count} today`,
  acceptedChart: 'Accepted tasks per day, oldest first',
  today: 'Today',
  yesterday: 'Yesterday',
  daysAgo: (count: number) => `${count.toLocaleString('en-US')} days ago`,
  acceptedDay: (day: string, count: number) => `${day}: ${count.toLocaleString('en-US')} accepted ${englishPlural(count, 'task', 'tasks')}`,
  runProgress: (title: string, done: string, total: number, percent: string) => `${title}: ${done} of ${formatNumber(total, 3, 'en')} ${englishPlural(total, 'task', 'tasks')} accepted, ${percent}%`,
  ends: (date: string) => `Ends ${date}`,
  noRun: 'No current Run',
  sortIntoDecks: 'Sort into decks',
}, {
  pulse: 'Пульс проекта',
  empty: 'Пульс проекта · Пока нет активности для показа',
  details: 'Подробнее',
  collapse: 'Свернуть',
  showDetails: 'Развернуть пульс проекта',
  hideDetails: 'Свернуть пульс проекта',
  loading: 'Загружаем пульс проекта…',
  refreshing: 'Обновляем пульс проекта…',
  stale: 'Показана последняя известная активность.',
  loadFailed: 'Не удалось загрузить пульс проекта.',
  retry: 'Повторить',
  inProgress: 'В работе',
  review: 'На приёмке',
  accepted: 'Принято · 14 дней',
  currentRun: 'Текущий Run',
  withoutDeck: 'Без колоды',
  taskNoun: (count: number): string => russianPlural(count, 'задача', 'задачи', 'задач'),
  cardNoun: (count: number): string => russianPlural(count, 'карточка', 'карточки', 'карточек'),
  owners: 'Исполнители задач в работе',
  noOwners: 'Без исполнителей',
  noStarted: 'Нет задач в работе',
  noReview: 'Ничего не ждёт',
  oldestUnknown: 'Возраст неизвестен',
  oldestLessThanDay: 'Ждёт <1 дня',
  oldestDays: (count: number) => `Ждёт ${count.toLocaleString('ru-RU')} ${russianPlural(count, 'день', 'дня', 'дней')}`,
  openReview: 'Открыть приёмку',
  openStarted: 'Открыть задачи',
  openRun: 'Открыть в Timeline',
  dailyDetails: 'По дням',
  acceptedToday: (count: string) => `+${count} сегодня`,
  acceptedChart: 'Принятые задачи по дням, от старых к новым',
  today: 'Сегодня',
  yesterday: 'Вчера',
  daysAgo: (count: number) => `${count.toLocaleString('ru-RU')} дн. назад`,
  acceptedDay: (day: string, count: number) => `${day}: принято задач — ${count.toLocaleString('ru-RU')}`,
  runProgress: (title: string, done: string, total: number, percent: string) => `${title}: принято ${done} из ${formatNumber(total, 3, 'ru')} ${russianPlural(total, 'задачи', 'задач', 'задач')}, ${percent}%`,
  ends: (date: string) => `До ${date}`,
  noRun: 'Нет текущего Run',
  sortIntoDecks: 'Разложить по колодам',
});

interface ProjectPulseStripProps {
  onInitialReady?: (shell?: 'shell') => void;
  /** 2026-11-13: the catalog shell reserves the real strip without starting an independent pulse request. */
  catalogPending?: boolean;
  source: DataSource;
  rootIdentity?: string;
  refreshKey: string | number;
  members: CatalogMember[];
  disabled: boolean;
  onInProgress: () => void;
  onReview: (deckId: string | null) => void;
  onWithoutDeck: () => void;
  onRun: (id: string) => void;
}

interface PulseState {
  source: DataSource;
  key: string;
  status: 'loading' | 'ready' | 'error';
  pulse: ProjectPulse | null;
  error: string | null;
}

function loadingState(source: DataSource, key: string, ready: boolean): PulseState {
  return { source, key, status: ready ? 'ready' : 'loading', pulse: cachedProjectPulse(source), error: null };
}

function relativeDay(offset: number, lang: Lang): string {
  const t = text[lang];
  if (offset === 0) return t.today;
  if (offset === 1) return t.yesterday;
  return t.daysAgo(offset);
}

export function ProjectPulseStrip({ source, rootIdentity = '', refreshKey, members, disabled, onInProgress, onReview, onWithoutDeck, onRun, onInitialReady, catalogPending = false }: ProjectPulseStripProps) {
  const t = useText(text);
  const lang = useLang();
  const detailsId = useId();
  const [disclosure, setDisclosure] = usePlanningPreference(`deckmate-project-pulse:${source}:${rootIdentity}`, ['collapsed', 'expanded'], 'collapsed');
  const expanded = disclosure === 'expanded';
  const generation = useSyncExternalStore(subscribeProjectPulse, () => projectPulseGeneration(source), () => projectPulseGeneration(source));
  const key = JSON.stringify([source, refreshKey, lang, generation]);
  const ready = !catalogPending && projectPulseResource(source, refreshKey).ready();
  const [state, setState] = useState<PulseState>(() => loadingState(source, key, ready));
  const requestNumber = useRef(0);

  const load = useCallback(async (retry = false) => {
    const request = ++requestNumber.current;
    const prepared = projectPulseResource(source, refreshKey, retry);
    const cached = cachedProjectPulse(source);
    if (prepared.ready() && cached) {
      setState(previous => previous.key === key && previous.status === 'ready' && previous.pulse === cached
        ? previous : { source, key, status: 'ready', pulse: cached, error: null });
      return;
    }
    setState(previous => previous.source === source
      ? { ...previous, key, status: 'loading', error: null, pulse: previous.pulse ?? cachedProjectPulse(source) }
      : loadingState(source, key, false));
    try {
      const pulse = await prepared.load();
      if (request !== requestNumber.current) return;
      setState({ source, key, status: 'ready', pulse, error: null });
    } catch (failure) {
      if (request !== requestNumber.current) return;
      const message = failureMessage(failure, textNow(text).loadFailed);
      setState({ source, key, status: 'error', pulse: cachedProjectPulse(source), error: message });
    }
  }, [key, source, refreshKey]);

  useEffect(() => {
    if (catalogPending) return;
    void load();
    return () => { requestNumber.current += 1; };
  }, [catalogPending, load]);

  const current = state.source === source && (state.key === key || state.pulse !== null) ? state : loadingState(source, key, ready);
  const pulse = current.pulse;
  const cached = useCachedContent(Boolean(pulse));
  useLayoutEffect(() => {
    if (!onInitialReady) return;
    if (current.key === key && current.status !== 'loading') { onInitialReady(); return; }
    onInitialReady('shell');
    const timer = setTimeout(onInitialReady, 200);
    return () => clearTimeout(timer);
  }, [current.key, current.status, key, onInitialReady]);
  const loading = current.status === 'loading';
  const refreshError = current.error && <div className="project-pulse-refresh-error">
    <p role="alert">{t.loadFailed} {pulse && t.stale} {current.error !== t.loadFailed && current.error}</p>
    <button type="button" className="project-pulse-retry" disabled={disabled || loading} onClick={() => void load(true)}>{t.retry}</button>
  </div>;
  const empty = pulse && pulse.inProgress.count === 0 && pulse.review.count === 0 && pulse.accepted.total === 0
    && pulse.accepted.days.every(count => count === 0) && pulse.run === null && pulse.withoutDeck === 0;

  const amount = (value: number | undefined) => value === undefined ? '—' : formatNumber(value, 3, lang);
  const owners = (pulse?.inProgress.ownerIds ?? []).map(id => ({ id, label: members.find(member => member.id === id)?.label ?? id }));
  let reviewAge = t.noReview;
  if (!pulse) reviewAge = '—';
  else if (pulse.review.count > 0 && !pulse.review.oldestSince) reviewAge = t.oldestUnknown;
  if (pulse && pulse.review.count > 0 && pulse.review.oldestSince) {
    const days = Math.floor(Math.max(0, Date.now() - Date.parse(pulse.review.oldestSince)) / 86_400_000);
    reviewAge = days === 0 ? t.oldestLessThanDay : t.oldestDays(days);
  }
  const oldestTitle = pulse?.review.oldestSince
    ? new Intl.DateTimeFormat(locale(lang), { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(pulse.review.oldestSince))
    : undefined;
  const acceptedDays = pulse?.accepted.days ?? [];
  const acceptedMaximum = Math.max(1, ...acceptedDays);
  const todayAccepted = acceptedDays.at(-1) ?? 0;
  // 2026-11-29: a fortnight of zeros has no detail to read; the disclosure lists only the days that accepted something.
  const acceptedDayCount = acceptedDays.filter(count => count > 0).length;
  const run = pulse?.run;
  const runPercent = run ? donePercent(run.done, run.total) : 0;

  const ownerNames = owners.map(owner => owner.label).join(', ');
  const progressLabel = `${t.inProgress}: ${amount(pulse?.inProgress.count)} ${t.taskNoun(pulse?.inProgress.count ?? 0)}`;
  const valueClass = pulse ? 'project-pulse-value' : 'shape-line shape-value';
  const detailClass = pulse ? 'project-pulse-detail' : 'shape-line shape-detail';

  if (!pulse && current.status === 'error') return <section className="project-pulse project-pulse-message" data-expanded={expanded} aria-label={t.pulse}>{refreshError}</section>;
  if (empty && !current.error) return <section className="project-pulse project-pulse-message project-pulse-idle" {...cached} data-expanded={expanded}
    aria-label={t.pulse} aria-busy={loading}>{t.empty}{loading && <span className="visually-hidden" role="status">{t.refreshing}</span>}</section>;

  // 2026-11-11: unknown and known metrics share the same tracks; a late response cannot move the returning shelf.
  return <section className={'project-pulse' + (pulse ? ' project-pulse-grid' : '') + (empty ? ' project-pulse-quiet' : '') + (!pulse && loading ? ' project-pulse-loading' : '')}
    {...cached} data-expanded={expanded} aria-label={t.pulse} aria-busy={loading}>
    {loading && !catalogPending && <span className="visually-hidden" role="status">{pulse ? t.refreshing : t.loading}</span>}
    {empty && !loading && <span className="visually-hidden">{t.empty}</span>}
    <div className="project-pulse-summary">
      <button type="button" className="project-pulse-segment project-pulse-primary" data-pulse="started" disabled={disabled || !pulse} onClick={onInProgress}
        aria-label={`${progressLabel}; ${ownerNames ? `${t.owners}: ${ownerNames}; ` : ''}${t.openStarted}`}>
        <ReservedText className="project-pulse-label" values={{ en: text.en.inProgress, ru: text.ru.inProgress }} />
        <span className={valueClass}>{pulse && <>{amount(pulse.inProgress.count)}<small>{t.taskNoun(pulse.inProgress.count)}</small></>}</span>
        {owners.length > 0 ? <span className="project-pulse-owners" aria-hidden="true">
          {owners.map(owner => <span className="project-pulse-owner" key={owner.id} title={owner.label}><CardOwnerAvatar owner={owner.id} members={members} /></span>)}
        </span> : <span className={detailClass}>{pulse && (pulse.inProgress.count > 0 ? t.noOwners : t.noStarted)}</span>}
        {pulse && <span className="project-pulse-action"><ReservedGroup>{language => <>{text[language].openStarted}<ArrowRight size={13} aria-hidden="true" /></>}</ReservedGroup></span>}
      </button>

      <button type="button" className="project-pulse-segment project-pulse-primary" data-pulse="review" disabled={disabled || !pulse} onClick={() => onReview(pulse?.review.deckId ?? null)} title={oldestTitle}
        aria-label={`${t.review}: ${amount(pulse?.review.count)} ${t.taskNoun(pulse?.review.count ?? 0)}; ${reviewAge}`}>
        <ReservedText className="project-pulse-label" values={{ en: text.en.review, ru: text.ru.review }} />
        <span className={valueClass}>{pulse && <>{amount(pulse.review.count)}<small className="project-pulse-review-age">{reviewAge}</small></>}</span>
        <span className={detailClass}>{pulse && <ReservedGroup>{language => <>{text[language].openReview}<ArrowRight size={13} aria-hidden="true" /></>}</ReservedGroup>}</span>
      </button>
      <button type="button" className="project-pulse-toggle button-ghost" disabled={disabled} aria-expanded={expanded} aria-controls={detailsId}
        aria-label={expanded ? t.hideDetails : t.showDetails} onClick={() => setDisclosure(expanded ? 'collapsed' : 'expanded')}>
        <ReservedGroup align="center" alternatives={[language => <>{expanded ? text[language].details : text[language].collapse}{expanded ? <ChevronDown size={14} aria-hidden="true" /> : <ChevronUp size={14} aria-hidden="true" />}</>]}>{language => <>{expanded ? text[language].collapse : text[language].details}{expanded ? <ChevronUp size={14} aria-hidden="true" /> : <ChevronDown size={14} aria-hidden="true" />}</>}</ReservedGroup>
      </button>
    </div>

    <div className="project-pulse-details" id={detailsId}>
      <div className="project-pulse-segment project-pulse-accepted">
        <span className="project-pulse-label">{t.accepted}</span>
        <span className={valueClass}>{pulse && <>{amount(pulse.accepted.total)}{todayAccepted > 0 && <small>{t.acceptedToday(amount(todayAccepted))}</small>}</>}</span>
        {pulse ? <ol className="project-pulse-days" aria-label={t.acceptedChart}>
          {acceptedDays.map((count, index) => {
            const label = t.acceptedDay(relativeDay(acceptedDays.length - 1 - index, lang), count);
            const height = count > 0 ? Math.max(10, count / acceptedMaximum * 100) : 6;
            return <li key={index} title={label}>
              <span className="visually-hidden">{label}</span>
              <span className={'project-pulse-day-bar' + (index === acceptedDays.length - 1 ? ' is-today' : '')} style={{ height: `${height}%` }} aria-hidden="true" />
            </li>;
          })}
        </ol> : <span className="shape-line shape-detail" />}
        {pulse && acceptedDayCount > 0 && <details className="project-pulse-expanded-data">
          <summary>{t.dailyDetails}</summary>
          <ol>{acceptedDays.map((count, index) => count > 0 && <li key={index}>{t.acceptedDay(relativeDay(acceptedDays.length - 1 - index, lang), count)}</li>)}</ol>
        </details>}
      </div>

      {run ? <button type="button" className="project-pulse-segment project-pulse-run" disabled={disabled} onClick={() => onRun(run.id)}
        aria-label={`${t.runProgress(run.title, amount(run.done), run.total, amount(runPercent))}; ${t.openRun}`}>
        <span className="project-pulse-label" title={run.title}>{t.currentRun} · {run.title}</span>
        <span className="project-pulse-value">{amount(runPercent)}%<small>{amount(run.done)} / {amount(run.total)}</small></span>
        <span className="project-pulse-run-bottom">
          <progress max={Math.max(run.total, 1)} value={run.done} aria-hidden="true" />
          <small>{t.ends(formatPlanningDate(run.end, lang))}</small>
        </span>
        <span className="project-pulse-action"><ReservedGroup>{language => <>{text[language].openRun}<ArrowRight size={13} aria-hidden="true" /></>}</ReservedGroup></span>
      </button> : <div className="project-pulse-segment project-pulse-run">
        <span className="project-pulse-label">{t.currentRun}</span>
        <span className={valueClass}>{pulse && <>—<small>{t.noRun}</small></>}</span>
        <span className={detailClass} />
      </div>}

      <button type="button" className={'project-pulse-segment project-pulse-without-deck' + (pulse && pulse.withoutDeck > 0 ? ' is-warning' : '')}
        data-pulse="unassigned" disabled={disabled || !pulse} onClick={onWithoutDeck}>
        <span className="project-pulse-label">{t.withoutDeck}</span>
        <span className={valueClass}>{pulse && <>{amount(pulse.withoutDeck)}<small>{t.cardNoun(pulse.withoutDeck)}</small></>}</span>
        <span className={detailClass}>{pulse && <ReservedGroup>{language => <>{text[language].sortIntoDecks}<ArrowRight size={13} aria-hidden="true" /></>}</ReservedGroup>}</span>
      </button>
    </div>
    {refreshError}
  </section>;
}
