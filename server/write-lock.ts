import { AsyncLocalStorage } from 'node:async_hooks';
import { randomUUID } from 'node:crypto';
import type { BigIntStats } from 'node:fs';
import { unlink } from 'node:fs/promises';
import { setTimeout as delay } from 'node:timers/promises';
import { CatalogError } from './catalog-error.ts';
import { defineText, serverText } from './i18n.ts';
import { prepareCoordinationDirectory, processIsAlive, projectCacheFile, publishCoordinationFile, readCoordinationFile, retryWindowsSharing } from './project-cache.ts';
import { sameIdentity } from './guarded-files.ts';

const messages = defineText({
  busy: 'Another Deckmate process is writing this project; retry.',
  stalled: (filename: string) => `Another Deckmate process has held the project write lock for over two minutes: ${filename}. Check and stop that process, then remove this lock file before retrying; it was not removed automatically.`,
  recovery: (filename: string) => `The project write lock is being recovered: ${filename}. If the recovery process has exited, remove ${filename}.reap before retrying.`,
  acquireFailed: (reason: string) => `Could not acquire the project write lock: ${reason}. No changes were saved; check cache access before retrying.`,
  releaseFailed: 'Could not release the project write lock. Check the catalog and cache before retrying; changes may have been saved.',
}, {
  busy: 'Другой процесс Deckmate записывает этот проект; повторите попытку.',
  stalled: (filename: string) => `Другой процесс Deckmate удерживает блокировку записи проекта более двух минут: ${filename}. Проверьте и остановите этот процесс, затем удалите этот файл блокировки перед повтором; автоматически он не удалён.`,
  recovery: (filename: string) => `Восстанавливается блокировка записи проекта: ${filename}. Если процесс восстановления завершился, удалите ${filename}.reap перед повтором.`,
  acquireFailed: (reason: string) => `Не удалось получить блокировку записи проекта: ${reason}. Изменения не сохранены; проверьте доступ к кэшу перед повтором.`,
  releaseFailed: 'Не удалось снять блокировку записи проекта. Проверьте каталог и кэш перед повтором; изменения могли сохраниться.',
});

interface Owner { pid: number; startedAt: number; token: string }
interface HeldLock { filename: string; active: boolean }
interface OwnerSnapshot { bytes: Buffer; stat: BigIntStats; mtimeMs: number; owner: Owner | null }
const heldLocks = new AsyncLocalStorage<HeldLock[]>();
const stalledLockMs = 120_000;

export interface WriteLockOptions { timeoutMs?: number; retryMs?: number; staleMs?: number; now?: () => number }

class OwnerReadRace extends Error {}

function isContention(error: unknown): boolean {
  return (error as NodeJS.ErrnoException).code === 'EEXIST';
}

function acquisitionError(error: unknown): CatalogError {
  if (error instanceof CatalogError) return error;
  if (isOwnerRace(error)) return Object.assign(new CatalogError(503, serverText(messages).busy), { cause: error });
  const code = (error as NodeJS.ErrnoException).code;
  const reason = (code ? `${code}: ` : '') + (error instanceof Error ? error.message : String(error));
  return Object.assign(new CatalogError(503, serverText(messages).acquireFailed(reason)), { cause: error });
}

function isOwnerRace(error: unknown): boolean {
  return error instanceof OwnerReadRace;
}

async function readOwner(filename: string): Promise<OwnerSnapshot | null> {
  const snapshot = await readCoordinationFile(filename, { volatile: true }).catch((error: unknown) => {
    // 2026-11-16: synthesized snapshot races allow a new acquisition; raw sharing errors need bounded retries instead.
    if (error instanceof CatalogError && (error as NodeJS.ErrnoException).code === 'EBUSY') throw new OwnerReadRace(undefined, { cause: error });
    throw error;
  });
  if (!snapshot) return null;
  const { bytes, stat } = snapshot;
  let owner: Owner | null = null;
  try {
    const value = JSON.parse(bytes.toString('utf8')) as Owner;
    if (value && Number.isInteger(value.pid) && value.pid > 0 && Number.isFinite(value.startedAt)) owner = value;
  } catch { /* 2026-11-11: an incompletely published owner is not evidence of a dead process. */ }
  return { bytes, stat, mtimeMs: Number(stat.mtimeNs) / 1_000_000, owner };
}

function unchanged(current: OwnerSnapshot | null, expected: OwnerSnapshot): boolean {
  return current !== null && sameIdentity(current.stat, expected.stat) && current.stat.mtimeNs === expected.stat.mtimeNs
    && current.bytes.equals(expected.bytes);
}

async function stillOwned(filename: string, identity: BigIntStats, token: string): Promise<boolean> {
  const current = await readOwner(filename);
  return current !== null && sameIdentity(current.stat, identity) && current.owner?.token === token;
}

async function removeStaleReaper(filename: string, staleMs: number, now: () => number): Promise<void> {
  const current = await retryWindowsSharing(() => readOwner(filename));
  if (!current || now() - current.mtimeMs < staleMs) return;
  // 2026-11-12: a paused live reaper still owns its guard; only an abandoned guard can be recovered safely.
  if (current.owner && processIsAlive(current.owner.pid)) return;
  // 2026-11-12: recovery guards use the same protocol, so competing recoveries cannot unlink a new guard.
  await removeDeadOwner(filename, current, staleMs, now);
}

async function removeDeadOwner(filename: string, expected: OwnerSnapshot, staleMs: number, now: () => number): Promise<boolean> {
  // 2026-11-12: every recovery level publishes a live owner atomically, so no late reaper can lose its guard.
  const reaper = `${filename}.reap`;
  const reaperOwner: Owner = { pid: process.pid, startedAt: now(), token: randomUUID() };
  let identity: BigIntStats;
  try { identity = await retryWindowsSharing(() => publishCoordinationFile(reaper, JSON.stringify(reaperOwner))); }
  catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'EEXIST') {
      await removeStaleReaper(reaper, staleMs, now);
      return false;
    }
    throw error;
  }
  try {
    // 2026-11-22: sharing backoff must not authorize removing a replacement owner.
    await retryWindowsSharing(async () => {
      if (!unchanged(await readOwner(filename), expected)) return;
      await unlink(filename).catch((error: NodeJS.ErrnoException) => { if (error.code !== 'ENOENT') throw error; });
    });
    return true;
  } finally {
    // 2026-11-16: recheck ownership on each cleanup attempt so backoff never authorizes removing a replacement guard.
    try { await retryWindowsSharing(async () => { if (await stillOwned(reaper, identity, reaperOwner.token)) await unlink(reaper); }); }
    catch { /* 2026-11-16: an unreaped guard must not mask the recovery result or its primary error. */ }
  }
}

/** 2026-11-11: async-context ownership allows nested mutations, not unrelated writes from the same PID. */
export async function ownsProjectWriteLock(root: string): Promise<boolean> {
  const held = heldLocks.getStore();
  if (!held?.some(lock => lock.active)) return false;
  const filename = await projectCacheFile(root, 'write');
  return held.some(lock => lock.active && lock.filename === filename);
}

export async function withProjectWriteLock<Result>(root: string, operation: () => Promise<Result>, options: WriteLockOptions = {}): Promise<Result> {
  const filename = await projectCacheFile(root, 'write');
  const held = heldLocks.getStore() ?? [];
  const inherited = held.find(lock => lock.active && lock.filename === filename);
  if (inherited) {
    return operation();
  }
  try { await prepareCoordinationDirectory(); }
  catch (error) { throw acquisitionError(error); }
  // 2026-11-12: owner ages may use a controlled wall clock without stopping acquisition timeouts.
  const now = options.now ?? Date.now;
  const deadline = Date.now() + (options.timeoutMs ?? 10_000);
  const staleMs = options.staleMs ?? 30_000;
  const owner: Owner = { pid: process.pid, startedAt: now(), token: randomUUID() };
  let identity: BigIntStats;
  for (;;) {
    try { identity = await retryWindowsSharing(() => publishCoordinationFile(filename, JSON.stringify(owner))); break; }
    catch (error) {
      if (!isContention(error)) {
        throw acquisitionError(error);
      }
    }
    try {
      const current = await retryWindowsSharing(() => readOwner(filename));
      const dead = current?.owner && !processIsAlive(current.owner.pid);
      const abandoned = current && !current.owner && now() - current.mtimeMs >= staleMs;
      if (current && (dead || abandoned)) {
        if (await removeDeadOwner(filename, current, staleMs, now)) continue;
      } else if (current?.owner && now() - current.owner.startedAt > stalledLockMs) {
        throw new CatalogError(503, serverText(messages).stalled(filename));
      }
    } catch (error) { if (!isContention(error) && !isOwnerRace(error)) throw acquisitionError(error); }
    const remaining = deadline - Date.now();
    if (remaining <= 0) {
      let recovering = false;
      try { recovering = await retryWindowsSharing(() => readOwner(`${filename}.reap`)) !== null; }
      catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT' && !isOwnerRace(error)) throw acquisitionError(error); }
      throw new CatalogError(503, recovering ? serverText(messages).recovery(filename) : serverText(messages).busy);
    }
    await delay(Math.min(options.retryMs ?? 25, remaining));
  }
  const lock: HeldLock = { filename, active: true };
  let started = false;
  let acquisitionFailure: CatalogError | undefined;
  try {
    // 2026-11-12: a published owner is never incomplete; an older reaper can only have checked a different inode.
    try {
      if (!await retryWindowsSharing(() => stillOwned(filename, identity, owner.token))) throw new CatalogError(503, serverText(messages).busy);
    } catch (error) { acquisitionFailure = acquisitionError(error); throw acquisitionFailure; }
    started = true;
    return await heldLocks.run([...held, lock], operation);
  } finally {
    lock.active = false;
    try {
      await retryWindowsSharing(async () => {
        if (!await stillOwned(filename, identity, owner.token)) throw new CatalogError(503, serverText(messages).releaseFailed, started);
        await unlink(filename);
      });
    } catch {
      // 2026-11-16: failed preflight never ran a mutation; cleanup must preserve its acquisition cause.
      if (acquisitionFailure) throw acquisitionFailure;
      // 2026-11-11: failure to release a lock is not evidence that the mutation itself failed.
      throw new CatalogError(503, serverText(messages).releaseFailed, started);
    }
  }
}
