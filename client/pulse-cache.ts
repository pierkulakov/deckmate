import type { ProjectPulse } from '../src/pulse-contracts.ts';
import type { DataSource } from '../src/workspace-contracts.ts';
import { catalogStore } from './catalog-store.ts';
import { currentLang, defineText, textNow } from './i18n.ts';
import { preparedResource, preload } from './prepared-resource.ts';

// 2026-11-10: closing a deck remounts the Decks home, and the strip refetched from scratch, replaying its loading
// skeleton on every return. The last pulse per source stays in memory so a remount shows numbers immediately and
// refreshes in the background; the key is the source so Original and the Test copy never show each other's numbers.
const pulses = new Map<DataSource, ProjectPulse>();

export function cachedProjectPulse(source: DataSource): ProjectPulse | null {
  return pulses.get(source) ?? null;
}

export function rememberProjectPulse(source: DataSource, pulse: ProjectPulse) { pulses.set(source, pulse); }

const text = defineText({ status: (code: number) => `Could not load project pulse (${code}).`, invalid: 'The server returned an invalid project pulse.' },
  { status: (code: number) => `Не удалось загрузить пульс проекта (${code}).`, invalid: 'Сервер вернул некорректный пульс проекта.' });

// 2026-11-26: the pulse also reads the activity journal, and a journal write keeps the catalog revision. Each source
// counts the changes its catalog revision does not show; a pulse read before the latest one is read again.
const generations = new Map<DataSource, number>();
const generationListeners = new Set<() => void>();

export function projectPulseGeneration(source: DataSource) { return generations.get(source) ?? 0; }

export function subscribeProjectPulse(listener: () => void) {
  generationListeners.add(listener);
  return () => { generationListeners.delete(listener); };
}

export function invalidateProjectPulse(source: DataSource) {
  generations.set(source, projectPulseGeneration(source) + 1);
  for (const listener of generationListeners) listener();
}

function record(value: unknown): value is Record<string, unknown> { return typeof value === 'object' && value !== null; }
function count(value: unknown): value is number { return typeof value === 'number' && Number.isInteger(value) && value >= 0; }
function moment(value: unknown) { return typeof value === 'string' && Number.isFinite(Date.parse(value)); }
function day(value: unknown) { return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/u.test(value) && moment(`${value}T00:00:00Z`); }

function valid(value: unknown): value is ProjectPulse {
  if (!record(value)) return false;
  const { inProgress: progress, review, accepted, run } = value;
  return record(progress) && record(review) && record(accepted)
    && count(progress.count) && Array.isArray(progress.ownerIds) && progress.ownerIds.length <= 6 && progress.ownerIds.every(id => typeof id === 'string')
    && count(review.count) && (review.oldestSince === null || moment(review.oldestSince)) && (review.deckId === null || typeof review.deckId === 'string')
    && Array.isArray(accepted.days) && accepted.days.length === 14 && accepted.days.every(count) && count(accepted.total)
    && (run === null || (record(run) && typeof run.id === 'string' && typeof run.title === 'string' && day(run.end)
      && count(run.done) && count(run.total) && run.done <= run.total)) && count(value.withoutDeck);
}

function pulseEntry(source: DataSource, revision?: string | number) {
  const store = catalogStore(source);
  let settled = false;
  // 2026-11-26: no client deadline. A cold server answers the pulse after the same catalog build as /api/catalog,
  // and the strip already gives the first screen only a short wait for it.
  const resource = preparedResource(async () => {
    try {
      const response = await fetch(`/api/project-pulse?source=${source}`, { cache: 'no-store' });
      const data: unknown = await response.json().catch(() => null);
      if (!response.ok) {
        const reason = record(data) && (data.message ?? data.error);
        throw new Error(typeof reason === 'string' ? reason : textNow(text).status(response.status));
      }
      if (!valid(data)) throw new Error(textNow(text).invalid);
      if (entries.get(source)?.resource === resource) rememberProjectPulse(source, data);
      return data;
    } finally { settled = true; }
  });
  return { store, lang: currentLang(), generation: projectPulseGeneration(source), revision, resource, settled: () => settled };
}
const entries = new Map<DataSource, ReturnType<typeof pulseEntry>>();

export function projectPulseResource(source: DataSource, revision?: string | number, retry = false) {
  let entry = entries.get(source);
  const sessionChanged = entry && entry.store !== catalogStore(source);
  if (sessionChanged) pulses.delete(source);
  if (!entry || sessionChanged || entry.lang !== currentLang() || entry.generation !== projectPulseGeneration(source) || retry
      || (revision !== undefined && entry.revision !== undefined && revision !== entry.revision)) {
    entry = pulseEntry(source, revision);
    entries.set(source, entry);
  }
  entry.revision ??= revision;
  return entry.resource;
}

export function prepareInitialProjectPulse(source: DataSource) {
  // 2026-11-26: bind the parallel request to the first catalog, even if an empty gallery never mounts the strip.
  preload(projectPulseResource(source));
  const store = catalogStore(source);
  const bind = () => {
    const entry = entries.get(source);
    const catalog = store.getSnapshot().catalog;
    if (catalog && entry?.store === store) entry.revision ??= catalog.indexedAt;
  };
  bind();
  return store.subscribe(bind);
}

// 2026-11-26: the socket reports no change made before it opened. A pulse that answered by then can predate a change
// the catalog read behind the subscription fence already shows, so a pulse no catalog has adopted yet is read again.
export function fenceProjectPulse(source: DataSource) {
  const entry = entries.get(source);
  if (!entry || entry.revision !== undefined || !entry.settled()) return;
  const next = pulseEntry(source);
  entries.set(source, next);
  preload(next.resource);
}
