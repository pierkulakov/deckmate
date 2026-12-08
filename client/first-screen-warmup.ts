import { createContext, useContext, useEffect, useMemo } from 'react';
import { preparedResource } from './prepared-resource.ts';
import { listenForDeclaredMotion, motionRunning } from './running-motion.ts';

export interface WarmupTask {
  key: string;
  priority: number;
  mount?: boolean;
  motionOnly?: boolean;
  run: (signal: AbortSignal) => void | Promise<unknown>;
}
export const warmupInputAbort = 'warmup-input';
export interface WarmupEnvironment {
  allowed: () => boolean;
  reducedMotion: () => boolean;
  inputPending: () => boolean;
  idle: (callback: (remaining: number) => void) => () => void;
  delay: (callback: () => void, ms: number) => () => void;
  subscribe: (changed: () => void) => () => void;
}

// 2026-11-26: critical work uses the next task, background work one idle turn. Input can tear down a
// temporary UI root, but an import or decode already in flight belongs to its foreground consumer too.
export class WarmupQueue {
  private tasks = new Map<string, WarmupTask>();
  private completed = new Set<string>();
  private active: WarmupTask | undefined;
  readonly mountController: { current: AbortController | null } = { current: null };
  private cancelTurn?: () => void;
  private scheduledPriority = Infinity;
  private unsubscribe?: () => void;
  private disposed = false;

  constructor(private environment: WarmupEnvironment, private revealed = true) {}

  reveal() { this.revealed = true; this.schedule(); }
  allowed() { return this.environment.allowed(); }

  add(task: WarmupTask) {
    if (this.disposed || this.completed.has(task.key) || this.tasks.has(task.key)) return () => {};
    this.tasks.set(task.key, task);
    if (this.cancelTurn && task.priority < this.scheduledPriority) { this.cancelTurn(); this.cancelTurn = undefined; }
    this.unsubscribe ??= this.environment.subscribe(() => {
      this.mountController.current?.abort(warmupInputAbort);
      this.schedule();
    });
    this.schedule();
    return () => {
      if (this.tasks.get(task.key) === task) this.tasks.delete(task.key);
      if (this.active === task) this.mountController.current?.abort();
      this.completed.delete(task.key);
    };
  }

  private schedule() {
    if (this.disposed || this.active || this.cancelTurn || !this.allowed()) return;
    const next = [...this.tasks.values()].sort((a, b) => a.priority - b.priority)[0];
    if (!next || (!this.revealed && next.priority >= 0)) return;
    this.scheduledPriority = next.priority;
    const turn = (remaining: number) => {
      this.cancelTurn = undefined;
      if (!this.allowed()) return;
      if (this.tasks.get(next.key) !== next || remaining < 4 || this.environment.inputPending()) {
        // A held pointer may span idle timeouts. Yield a frame, not another gesture-length delay.
        this.cancelTurn = this.environment.delay(() => { this.cancelTurn = undefined; this.schedule(); }, 16);
        return;
      }
      this.active = next;
      const controller = new AbortController();
      if (next.mount) this.mountController.current = controller;
      void this.run(next, controller);
    };
    this.cancelTurn = next.priority < 0 ? this.environment.delay(() => turn(8), 0) : this.environment.idle(turn);
  }

  private async run(task: WarmupTask, controller: AbortController) {
    try { if (!task.motionOnly || !this.environment.reducedMotion()) await task.run(controller.signal); }
    catch { /* Speculative failures belong to the real section's error boundary. */ }
    finally {
      if (this.tasks.get(task.key) === task) { this.tasks.delete(task.key); this.completed.add(task.key); }
      this.mountController.current = null;
      this.active = undefined;
      this.schedule();
    }
  }

  dispose() {
    this.disposed = true;
    this.cancelTurn?.(); this.unsubscribe?.(); this.mountController.current?.abort(); this.tasks.clear();
  }
}

export const WorkspaceWarmup = createContext<WarmupQueue | null>(null);

// 2026-11-26: Save-Data and a hidden page pause speculative warmup, not a read the interface shows. Such a read waits
// in the queue only while the queue can run it, and outside a workspace it starts at once.
export function addWarmupRead(queue: WarmupQueue | null, task: WarmupTask): () => void {
  if (queue?.allowed()) return queue.add(task);
  void (async () => task.run(new AbortController().signal))().catch(() => {});
  return () => {};
}

// The button and automatic refresh share one request for this revision.
export function useWarmupRead(key: string, load: () => Promise<void>, revision: number, priority: number) {
  const queue = useContext(WorkspaceWarmup);
  const resource = useMemo(() => preparedResource(load), [load, revision]);
  useEffect(() => addWarmupRead(queue, { key, priority, run: resource.load }), [queue, resource, key, priority]);
  return resource;
}

type Connection = EventTarget & { saveData?: boolean };
export function browserWarmupEnvironment(): WarmupEnvironment {
  const connection = (navigator as Navigator & { connection?: Connection }).connection;
  const scheduling = (navigator as Navigator & { scheduling?: { isInputPending: () => boolean } }).scheduling;
  const pointers = new Set<number>();
  let quietAt = 0, composing = false;
  return {
    allowed: () => !document.hidden && !connection?.saveData,
    reducedMotion: () => matchMedia('(prefers-reduced-motion: reduce)').matches,
    inputPending: () => pointers.size > 0 || composing || performance.now() < quietAt || Boolean(scheduling?.isInputPending()) || motionRunning(),
    idle: callback => {
      if (typeof window.requestIdleCallback === 'function') {
        const id = window.requestIdleCallback(d => callback(d.didTimeout ? 8 : d.timeRemaining()), { timeout: 200 });
        return () => window.cancelIdleCallback(id);
      }
      const id = window.setTimeout(() => callback(8), 16);
      return () => clearTimeout(id);
    },
    delay: (callback, ms) => { const id = window.setTimeout(callback, ms); return () => clearTimeout(id); },
    subscribe: changed => {
      const names = ['pointerdown', 'pointerup', 'pointercancel', 'click', 'wheel', 'scroll', 'keydown', 'input', 'compositionstart', 'compositionend', 'blur'];
      const input = (event: Event) => {
        if (event.type === 'pointerdown') pointers.add((event as PointerEvent).pointerId);
        else if (event.type === 'pointerup' || event.type === 'pointercancel') pointers.delete((event as PointerEvent).pointerId);
        else if (event.type === 'blur') { if (event.target !== window) return; pointers.clear(); composing = false; }
        else if (event.type.startsWith('composition')) composing = event.type === 'compositionstart';
        else quietAt = performance.now() + 100;
        changed();
      };
      for (const name of names) window.addEventListener(name, input, { capture: true, passive: true });
      document.addEventListener('visibilitychange', changed); connection?.addEventListener('change', changed);
      const stopMotion = listenForDeclaredMotion(window);
      return () => {
        for (const name of names) window.removeEventListener(name, input, true);
        document.removeEventListener('visibilitychange', changed); connection?.removeEventListener('change', changed);
        stopMotion();
      };
    },
  };
}
