import * as Dialog from '@radix-ui/react-dialog';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { WorkspaceSnapshot } from '../../src/workspace-contracts.ts';
import { defineText, locale, useLang, useText } from '../i18n.ts';
import { useSaveActivity } from '../save-activity.ts';
import type { ConnectionState } from '../useWorkspace.ts';
import { X } from 'lucide-react';
import { Button } from './ui/button.tsx';
import { currentSourceLabels } from '../source-access.ts';
import '../server-status.css';

const text = defineText({
  chipLive: 'Live',
  chipSaving: 'Saving…',
  chipSaved: 'Saved',
  chipReconnecting: 'Connecting…',
  chipOffline: 'Offline',
  live: 'Live',
  saving: 'Saving changes…',
  saved: 'Saved',
  reconnecting: 'Reconnecting…',
  offline: 'Updates unavailable',
  liveDetail: 'Changes in the project folder appear here within a second.',
  savingDetail: 'Writing the edited block into the project file.',
  savedDetail: 'The change is in the project file.',
  reconnectingDetail: 'The live updates connection was interrupted. Deckmate is reconnecting; open cards may be out of date.',
  offlineDetail: 'Live updates are unavailable, so the board may be out of date. Deckmate will keep trying to reconnect.',
  project: 'Project',
  editing: 'Editing',
  lastChange: 'Data updated',
  server: 'Server',
  noChangeYet: 'None yet',
  direct: 'In the project folder',
  readOnly: 'Read only',
  close: 'Close connection details',
}, {
  chipLive: 'На связи',
  chipSaving: 'Сохраняю…',
  chipSaved: 'Сохранено',
  chipReconnecting: 'Подключаюсь…',
  chipOffline: 'Нет связи',
  live: 'На связи',
  saving: 'Сохраняю изменения…',
  saved: 'Сохранено',
  reconnecting: 'Переподключение…',
  offline: 'Обновления недоступны',
  liveDetail: 'Изменения в папке проекта появляются здесь за секунду.',
  savingDetail: 'Записываю изменённый блок в файл проекта.',
  savedDetail: 'Изменение уже в файле проекта.',
  reconnectingDetail: 'Соединение для обновлений прервано. Deckmate переподключается; открытые карточки могут устареть.',
  offlineDetail: 'Обновления недоступны, поэтому данные доски могут устареть. Deckmate продолжит попытки подключения.',
  project: 'Проект',
  editing: 'Правка',
  lastChange: 'Данные обновлены',
  server: 'Сервер',
  noChangeYet: 'Пока нет',
  direct: 'Прямо в папке проекта',
  readOnly: 'Только чтение',
  close: 'Закрыть сведения о соединении',
});

type ShownState = 'live' | 'saving' | 'saved' | 'reconnecting' | 'offline';
const shownStates: ShownState[] = ['live', 'saving', 'saved', 'reconnecting', 'offline'];
const savedForMs = 1600;

/**
 * Server connection and saving beside the logo (2026-11-05): one chip says Live, Saving…, Saved,
 * Connecting… or Offline. The slot keeps the width of the longest label, so the tabs never move; the pill inside hugs
 * the active label without relaying out the chrome or scaling its rounded ends during the transition.
 */
export function ServerStatus({ connection, snapshot, updatedAt }: { connection: ConnectionState; snapshot: WorkspaceSnapshot | null; updatedAt: number }) {
  const t = useText(text);
  const lang = useLang();
  const settled = useSettled(connection);
  const { saving, savedAt } = useSaveActivity();
  const recentlySaved = useRecent(savedAt, savedForMs);
  let state: ShownState = settled;
  if (state === 'live') {
    if (saving) state = 'saving';
    else if (recentlySaved) state = 'saved';
  }
  const pinged = usePing(state);
  const labelsRef = useHuggedFace(state, lang);
  const chip: Record<ShownState, string> = { live: t.chipLive, saving: t.chipSaving, saved: t.chipSaved, reconnecting: t.chipReconnecting, offline: t.chipOffline };
  const other = text[lang === 'en' ? 'ru' : 'en'];
  const otherChips = [other.chipLive, other.chipSaving, other.chipSaved, other.chipReconnecting, other.chipOffline];
  const title: Record<ShownState, string> = { live: t.live, saving: t.saving, saved: t.saved, reconnecting: t.reconnecting, offline: t.offline };
  const detail: Record<ShownState, string> = { live: t.liveDetail, saving: t.savingDetail, saved: t.savedDetail, reconnecting: t.reconnectingDetail, offline: t.offlineDetail };
  const sourceLabels = currentSourceLabels();
  const editing = !snapshot ? '—' : snapshot.editMode === 'sandbox'
    ? `${snapshot.source === 'sandbox' ? sourceLabels.testCopy : sourceLabels.original} · ${snapshot.writable ? sourceLabels.editable : sourceLabels.readOnly}`
    : snapshot.writable ? t.direct : t.readOnly;
  const lastChange = updatedAt > 0 ? new Intl.DateTimeFormat(locale(lang), { hour: '2-digit', minute: '2-digit', second: '2-digit' }).format(updatedAt) : t.noChangeYet;
  return <span className="server-status-slot">
    <span className="visually-hidden" role="status">{title[state]}</span>
    <span className="server-status-sizer" aria-hidden="true"><span className="server-status-dot" /><span className="server-status-stack">
      {/* 2026-11-13: the rail needs both locales' widest state before a language switch, not only the active locale. */}
      {Object.values(text).flatMap(labels => [labels.chipLive, labels.chipSaving, labels.chipSaved, labels.chipReconnecting, labels.chipOffline])
        .map((label, index) => <span key={index}>{label}</span>)}</span></span>
    <Dialog.Root modal={false}>
      <Dialog.Trigger asChild>
        <button type="button" className={`server-status is-${state}${pinged ? ' is-pinged' : ''}`} aria-label={chip[state] === title[state] ? chip[state] : `${chip[state]} — ${title[state]}`}>
          <span className="server-status-face" aria-hidden="true"><span /></span>
          <span className="server-status-dot" aria-hidden="true" />
          <span ref={labelsRef} className="server-status-labels" aria-hidden="true">
            {shownStates.map(option => <span key={option} className={option === state ? 'is-active' : undefined}>{chip[option]}</span>)}
            {/* 2026-12-07: the other language sizes the chip as well. Its right edge is where the cap is laid out, and a
                chip that changed width with the language moved the cap in layout before the transform could carry it. */}
            {otherChips.map((label, index) => <span key={'other-' + index}>{label}</span>)}
          </span>
        </button>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Content className={`server-status-card dialog-panel is-${state}`}>
          <div className="server-status-heading"><Dialog.Title className="server-status-title"><span className="server-status-dot" aria-hidden="true" />{title[state]}</Dialog.Title>
            <Dialog.Close asChild><Button variant="ghost" size="icon" aria-label={t.close}><X size={16} /></Button></Dialog.Close></div>
          <Dialog.Description className="server-status-detail">{detail[state]}</Dialog.Description>
          <dl className="server-status-facts">
            <dt>{t.project}</dt><dd title={snapshot?.projectName || undefined}>{snapshot?.projectName || '—'}</dd>
            <dt>{t.editing}</dt><dd>{editing}</dd>
            <dt>{t.lastChange}</dt><dd className="is-number page-number">{lastChange}</dd>
            <dt>{t.server}</dt><dd className="is-number">{location.host}</dd>
          </dl>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  </span>;
}

/** The fixed-width slot keeps the tabs still; only the straight middle and the right cap move. */
function useHuggedFace(state: string, lang: string) {
  const ref = useRef<HTMLSpanElement>(null);
  const measure = useCallback(() => {
    const labels = ref.current;
    const active = labels?.querySelector<HTMLElement>('.is-active');
    const chip = labels?.parentElement;
    const dot = chip?.querySelector<HTMLElement>('.server-status-dot');
    if (!labels || !active || !chip || !dot) return;
    const width = chip.getBoundingClientRect().width;
    const labelWidth = labels.offsetWidth;
    if (width <= 22) return;
    const style = getComputedStyle(chip);
    const padding = parseFloat(style.paddingLeft) + parseFloat(style.paddingRight);
    const gap = labelWidth > 0 ? parseFloat(style.columnGap) : 0;
    const faceWidth = Math.min(width, padding + dot.offsetWidth + gap + active.getBoundingClientRect().width);
    const shift = `${faceWidth - width}px`;
    const scale = String(Math.max(0, faceWidth - 22) / (width - 22));
    if (chip.style.getPropertyValue('--status-cap-shift') !== shift) chip.style.setProperty('--status-cap-shift', shift);
    if (chip.style.getPropertyValue('--status-middle-scale') !== scale) chip.style.setProperty('--status-middle-scale', scale);
  }, []);
  // 2026-11-27: the observer's first delivery, after the browser's own layout and before paint, measures a new chip.
  // Measuring in the mount commit forced the first style and layout of the whole new board inside React's task.
  const mounted = useRef(false);
  useLayoutEffect(() => {
    if (mounted.current) measure();
    mounted.current = true;
  }, [measure, state, lang]);
  useLayoutEffect(() => {
    // 2026-11-10: the label stack disappears on narrow windows; measure its return without polling animation frames.
    const observer = new ResizeObserver(measure);
    if (ref.current) {
      observer.observe(ref.current);
      if (ref.current.parentElement) observer.observe(ref.current.parentElement);
    }
    // 2026-11-27: late fonts change the active label, not the observed boxes. Reading document.fonts.ready once they
    // have loaded brings the whole document's style and layout up to date, so the hook listens for the load instead.
    document.fonts?.addEventListener('loadingdone', measure);
    return () => { observer.disconnect(); document.fonts?.removeEventListener('loadingdone', measure); };
  }, [measure]);
  return ref;
}

/** Live shows at once; another connection state only after 700 ms, so the first connect and a short drop do not flash. */
function useSettled(state: ConnectionState): ConnectionState {
  // 2026-11-22: the workspace starts as 'reconnecting' until the socket opens; only a later change waits 700 ms,
  // so the first paint must start from the settled face rather than the current connection state.
  const [shown, setShown] = useState<ConnectionState>(state === 'offline' ? 'offline' : 'live');
  useEffect(() => {
    if (state === 'live' || state === 'offline') { setShown(state); return; }
    const timer = setTimeout(() => setShown(state), 700);
    return () => clearTimeout(timer);
  }, [state]);
  return shown;
}

/** True while the moment is younger than the duration. Read during render, so Saving… turns into Saved in the same frame. */
function useRecent(moment: number, durationMs: number): boolean {
  const [, expire] = useState(0);
  const left = moment + durationMs - Date.now();
  useEffect(() => {
    if (moment === 0 || left <= 0) return;
    const timer = setTimeout(() => expire(value => value + 1), left);
    return () => clearTimeout(timer);
  }, [moment, left > 0]);
  return moment > 0 && left > 0;
}

/** One soft ring when a save lands or the connection comes back. */
function usePing(state: ShownState): boolean {
  const previous = useRef(state);
  const [pinged, setPinged] = useState(false);
  useEffect(() => {
    const landed = state === 'saved' || (state === 'live' && (previous.current === 'reconnecting' || previous.current === 'offline'));
    previous.current = state;
    if (!landed) { setPinged(false); return; }
    setPinged(true);
    const timer = setTimeout(() => setPinged(false), 900);
    return () => clearTimeout(timer);
  }, [state]);
  return pinged;
}
