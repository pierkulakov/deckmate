import { useCallback, useEffect, useRef, useState } from 'react';
import type { ApiFailure, DataSource, WorkspaceSnapshot } from '../src/workspace-contracts.ts';
import { createRefreshBatch } from './refresh-batch.ts';
import { activityJournalPath, affectsCatalog, catalogStore, invalidateCatalogs, prepareCatalogSession } from './catalog-store.ts';
import { defineText, textNow, useLang, useText } from './i18n.ts';
import { fenceProjectPulse, invalidateProjectPulse } from './pulse-cache.ts';
import { publishWorkspaceFileChange } from './workspace-file-events.ts';

const text = defineText({
  connectionFailed: 'Could not connect to Deckmate. Check that the app is running.',
}, {
  connectionFailed: 'Не удалось связаться с Deckmate. Проверьте, что приложение запущено.',
});

type SnapshotResponse = WorkspaceSnapshot & { token: string };
/** live: events arrive; reconnecting: the socket dropped or is opening and retries every 1.5 s; offline: stopped from the app or silent for 8 s. */
export type ConnectionState = 'live' | 'reconnecting' | 'offline';
const offlineAfterMs = 8000;
type WorkspaceFailure = ApiFailure & { textKey?: keyof typeof text.en };

// 2026-11-26: the project pulse also reads the activity journal, and a journal write keeps the catalog revision.
// After a read that can miss such writes, an unchanged indexedAt refreshes the pulse; a new one already refetched it.
async function readWithPulse(source: DataSource, read: () => Promise<unknown>) {
  const indexedAt = catalogStore(source).getSnapshot().catalog?.indexedAt;
  await read();
  if (catalogStore(source).getSnapshot().catalog?.indexedAt === indexedAt) invalidateProjectPulse(source);
}

function connectionStatus() {
  let value: ConnectionState = 'reconnecting';
  const listeners = new Set<() => void>();
  return {
    read: () => value,
    subscribe: (notify: () => void) => { listeners.add(notify); return () => { listeners.delete(notify); }; },
    set(next: ConnectionState) {
      if (value === next) return;
      value = next;
      listeners.forEach(notify => notify());
    },
  };
}

export function useWorkspace() {
  const lang = useLang();
  const t = useText(text);
  const previousLang = useRef(lang);
  const [snapshot, setSnapshot] = useState<WorkspaceSnapshot | null>(null);
  const [source, selectSource] = useState<DataSource>(() => new URLSearchParams(location.search).get('catalogSource') === 'live' ? 'live' : 'sandbox');
  const [failure, setFailure] = useState<WorkspaceFailure | null>(null);
  const [stoppedWatchers, setStoppedWatchers] = useState<Partial<Record<DataSource, boolean>>>({});
  const [connection] = useState(connectionStatus);
  const [sessionToken, setSessionToken] = useState<string>();
  const [updatedAt, setUpdatedAt] = useState(0);
  const shell = useRef<HTMLDivElement>(null);
  const token = useRef('');
  const generation = useRef(0);
  const currentSource = useRef(source);
  const setSource = useCallback((next: DataSource) => {
    if (currentSource.current === next) return;
    // 2026-11-26: the new source and its empty snapshot must land together; even one stale commit can mount writable controls.
    currentSource.current = next;
    generation.current++;
    setFailure(null); setSnapshot(null); selectSource(next);
  }, []);

  // Card edits go through useCatalog (/api/catalog); this hook only reads snapshots and handles
  // WebSocket updates. The Docs tab and its /api/block and /api/status routes were removed (2026-11-04).
  const refresh = useCallback(async (selected: DataSource, notify = true) => {
    const requestGeneration = ++generation.current;
    try {
      const response = await fetch(`/api/snapshot?source=${selected}`, { cache: 'no-store' });
      if (!response.ok) throw await response.json();
      const data = await response.json() as SnapshotResponse;
      if (requestGeneration !== generation.current || selected !== currentSource.current) return;
      if (data.source !== selected) {
        // 2026-11-05: preserve deep links while normalizing a source unavailable in this edit mode.
        const url = new URL(location.href);
        url.searchParams.set('catalogSource', data.source);
        history.replaceState(null, '', url);
        setSource(data.source);
        return;
      }
      // 2026-11-13: only a new server session can restore watching; successful reads do not restart it.
      if (token.current !== data.token) setStoppedWatchers({});
      token.current = data.token;
      prepareCatalogSession(data.token);
      setSessionToken(data.token);
      setSnapshot(data);
      if (notify) setUpdatedAt(previous => Math.max(Date.now(), previous + 1));
      setFailure(null);
    } catch (error) {
      if (requestGeneration === generation.current && selected === currentSource.current) setFailure(normalizeFailure(error));
    }
  }, [setSource]);

  useEffect(() => {
    void refresh(source);
    void catalogStore(source).load();
    return () => { generation.current += 1; };
  }, [source, refresh]);
  useEffect(() => {
    if (previousLang.current === lang) return;
    previousLang.current = lang;
    invalidateCatalogs();
    void Promise.all([catalogStore(source, token.current || undefined).load(), refresh(source)]);
  }, [lang, source, refresh]);
  useEffect(() => {
    if (!sessionToken) return;
    let disposed = false;
    let socket: WebSocket | null = null;
    let timer: ReturnType<typeof setTimeout>;
    let offlineTimer: ReturnType<typeof setTimeout> | undefined;
    let reconnecting = false;
    let catalogChanged = false;
    let snapshotChanged = false;
    let journalChanged = false;
    const changedFiles = createRefreshBatch((selected, detectedAt) => {
      const needsCatalog = catalogChanged;
      const needsSnapshot = snapshotChanged;
      const needsPulse = journalChanged;
      catalogChanged = false;
      snapshotChanged = false;
      journalChanged = false;
      if (disposed || selected !== currentSource.current) {
        if (needsPulse) invalidateProjectPulse(selected);
        return;
      }
      const store = catalogStore(selected, sessionToken);
      const reads = () => Promise.all([
        needsCatalog ? store.load() : Promise.resolve(),
        needsSnapshot ? refresh(selected, false) : Promise.resolve(),
      ]);
      void (needsPulse ? readWithPulse(selected, reads) : reads()).then(() => {
        if (disposed || selected !== currentSource.current) return;
        // 2026-11-05: boards, activity and notification consumers still receive every change batch.
        setUpdatedAt(previous => Math.max(Date.now(), previous + 1));
        requestAnimationFrame(() => { if (!disposed && shell.current) shell.current.dataset.eventLatency = String(Date.now() - detectedAt); });
      });
    });
    function connect() {
      socket = new WebSocket(`${location.protocol === 'https:' ? 'wss:' : 'ws:'}//${location.host}/api/events?token=${encodeURIComponent(sessionToken!)}`);
      socket.onopen = () => {
        if (disposed) return;
        clearTimeout(offlineTimer);
        offlineTimer = undefined;
        connection.set('live');
        const selected = currentSource.current;
        // 2026-11-26: fence the speculative GET at subscription, including on the first handshake.
        invalidateCatalogs();
        fenceProjectPulse(selected);
        const catalog = () => catalogStore(selected, sessionToken).load(!reconnecting);
        // Journal writes missed while disconnected keep the catalog revision too.
        void (reconnecting ? readWithPulse(selected, catalog) : catalog());
        if (reconnecting) {
          publishWorkspaceFileChange({ source: selected });
          void refresh(selected);
        }
      };
      socket.onmessage = event => {
        if (disposed) return;
        const message = JSON.parse(event.data) as { type: string; source: DataSource; relativePath?: string; detectedAt: number };
        if (message.type === 'changed') {
          publishWorkspaceFileChange(message);
          // Invalidate before batching: switching source must not lose a queued change.
          if (affectsCatalog(message.relativePath)) catalogStore(message.source, sessionToken).invalidate();
          const journal = !message.relativePath || activityJournalPath(message.relativePath);
          if (message.source === currentSource.current) {
            catalogChanged ||= affectsCatalog(message.relativePath);
            snapshotChanged ||= !message.relativePath || message.relativePath === 'tasks/iterations.md';
            journalChanged ||= journal;
            changedFiles.queue(message.source, message.detectedAt);
          } else if (journal) invalidateProjectPulse(message.source);
        }
        if (message.type === 'watcher-error') {
          setStoppedWatchers(previous => previous[message.source] ? previous : { ...previous, [message.source]: true });
          catalogStore(message.source, sessionToken).invalidate();
          if (message.source !== currentSource.current) return;
          changedFiles.cancel();
          void catalogStore(message.source, sessionToken).load();
          void refresh(message.source);
        }
      };
      socket.onclose = () => {
        if (disposed) return;
        // 2026-11-05: a short drop reads as reconnecting; only a server silent for 8 s, or stopped from the app, is offline.
        if (connection.read() !== 'offline') connection.set('reconnecting');
        offlineTimer ??= setTimeout(() => { if (!disposed) connection.set('offline'); }, offlineAfterMs);
        reconnecting = true;
        invalidateCatalogs();
        // A restarted server has a new token; refresh it even if the old socket cannot authenticate.
        timer = setTimeout(() => { void refresh(currentSource.current); connect(); }, 1500);
      };
      socket.onerror = () => socket?.close();
    }
    connect();
    return () => { disposed = true; clearTimeout(timer); clearTimeout(offlineTimer); changedFiles.cancel(); socket?.close(); };
  }, [sessionToken, refresh, connection]);

  async function shutdown() {
    try {
      const response = await fetch('/api/shutdown', { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-deckmate-token': token.current }, body: '{}' });
      if (!response.ok) throw await response.json();
      connection.set('offline');
      return true;
    } catch (error) { setFailure(normalizeFailure(error)); return false; }
  }

  return { snapshot, source, setSource, failure: failure?.textKey ? { ...failure, message: t[failure.textKey] } : failure,
    clearFailure: () => setFailure(null), watcherStopped: Boolean(stoppedWatchers[source]), connection,
    updatedAt, shell, refresh: () => readWithPulse(source, () => Promise.all([catalogStore(source, token.current || undefined).refresh(), refresh(source)])),
    shutdown };
}

function normalizeFailure(error: unknown): WorkspaceFailure {
  if (error instanceof Error) return { code: 'NETWORK', message: textNow(text).connectionFailed, textKey: 'connectionFailed' };
  if (error && typeof error === 'object' && 'message' in error) return { code: 'NETWORK', ...error } as ApiFailure;
  return { code: 'NETWORK', message: textNow(text).connectionFailed, textKey: 'connectionFailed' };
}
