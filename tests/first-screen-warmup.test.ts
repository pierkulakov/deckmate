import { describe, expect, it, vi } from 'vitest';
import { addWarmupRead, browserWarmupEnvironment, WarmupQueue, type WarmupEnvironment } from '../client/first-screen-warmup.ts';
import { trackMotion } from '../client/running-motion.ts';

function environment() {
  const idle = new Set<(remaining: number) => void>();
  const timers = new Set<() => void>();
  let interrupt = () => {};
  const state = { visible: true, saveData: false, reduced: false, input: false };
  const host: WarmupEnvironment = {
    allowed: () => state.visible && !state.saveData,
    reducedMotion: () => state.reduced,
    inputPending: () => state.input,
    idle: callback => { idle.add(callback); return () => { idle.delete(callback); }; },
    delay: callback => { timers.add(callback); return () => { timers.delete(callback); }; },
    subscribe: callback => { interrupt = callback; return () => { interrupt = () => {}; }; },
  };
  const turn = async (remaining = 20) => {
    const callbacks = [...idle]; idle.clear();
    for (const callback of callbacks) callback(remaining);
    await Promise.resolve(); await Promise.resolve();
  };
  const resume = () => { const callbacks = [...timers]; timers.clear(); for (const callback of callbacks) callback(); };
  return { host, state, idle, timers, turn, resume, interrupt: () => interrupt() };
}

describe('first useful screen warmup queue', () => {
  it('runs by priority, FIFO within priority, once per key and once per idle turn', async () => {
    const env = environment(); const queue = new WarmupQueue(env.host); const seen: string[] = [];
    const add = (key: string, priority: number) => queue.add({ key, priority, run: () => { seen.push(key); } });
    add('vision', 30); add('fonts', 0); add('images', 1); add('hand', 10); add('timeline', 10); add('fonts', 0);
    await env.turn(); expect(seen).toEqual(['fonts']);
    for (let i = 0; i < 4; i++) await env.turn();
    expect(seen).toEqual(['fonts', 'images', 'hand', 'timeline', 'vision']);
    env.interrupt(); expect(env.timers.size).toBe(0);
    add('fonts', 0); await env.turn(); expect(seen).toHaveLength(5); queue.dispose();
  });

  it('lets a started import settle once while gating the next task on actual input', async () => {
    const env = environment(); const queue = new WarmupQueue(env.host);
    let release = () => {}; const signals: AbortSignal[] = []; const next = vi.fn();
    queue.add({ key: 'import', priority: 1, run: signal => { signals.push(signal); return new Promise<void>(resolve => { release = resolve; }); } });
    queue.add({ key: 'next', priority: 2, run: next });
    await env.turn(); await env.turn(); expect(signals).toHaveLength(1); expect(next).not.toHaveBeenCalled();
    env.state.input = true; env.interrupt(); expect(signals[0].aborted).toBe(false);
    release(); await Promise.resolve(); await env.turn(); expect(signals).toHaveLength(1);
    expect(next).not.toHaveBeenCalled(); env.state.input = false; env.resume(); await env.turn();
    expect(signals).toHaveLength(1); expect(next).toHaveBeenCalledOnce(); queue.dispose();
  });

  it.each(['visible', 'saveData'] as const)('does not run when %s forbids it and resumes after the policy changes', async key => {
    const env = environment(); env.state[key] = key === 'saveData';
    const queue = new WarmupQueue(env.host); const run = vi.fn(); queue.add({ key: 'task', priority: 0, run });
    await env.turn(); expect(run).not.toHaveBeenCalled();
    env.state[key] = key === 'visible'; env.interrupt(); env.resume(); await env.turn();
    expect(run).toHaveBeenCalledOnce(); queue.dispose();
  });

  it('starts an interface read at once when Save-Data pauses speculative work, and queues it otherwise', async () => {
    const env = environment(); env.state.saveData = true;
    const queue = new WarmupQueue(env.host); const notifications = vi.fn(); const facts = vi.fn();
    addWarmupRead(queue, { key: 'notifications', priority: 2, run: notifications });
    expect(notifications).toHaveBeenCalledOnce();
    env.state.saveData = false;
    addWarmupRead(queue, { key: 'facts', priority: 3, run: facts }); expect(facts).not.toHaveBeenCalled();
    await env.turn(); expect(facts).toHaveBeenCalledOnce();
    const standalone = vi.fn(async () => { throw Error('offline'); });
    addWarmupRead(null, { key: 'notifications', priority: 2, run: standalone }); expect(standalone).toHaveBeenCalledOnce();
    await Promise.resolve(); queue.dispose();
  });

  it('rechecks visibility in an already scheduled callback and aborts active work on hiding', async () => {
    const env = environment(); const queue = new WarmupQueue(env.host); const run = vi.fn();
    queue.add({ key: 'task', priority: 1, run }); env.state.visible = false; await env.turn(); expect(run).not.toHaveBeenCalled();
    env.state.visible = true; env.interrupt(); env.resume();
    let signal: AbortSignal | undefined;
    queue.add({ key: 'active', priority: 0, mount: true, run: value => { signal = value; return new Promise(() => {}); } });
    await env.turn(); env.state.visible = false; env.interrupt(); expect(signal?.aborted).toBe(true); queue.dispose();
  });

  it('skips decorative motion work under reduced motion but still prepares instantaneous content', async () => {
    const env = environment(); env.state.reduced = true; const queue = new WarmupQueue(env.host);
    const decoration = vi.fn(); const content = vi.fn();
    queue.add({ key: 'layer', priority: 0, motionOnly: true, run: decoration });
    queue.add({ key: 'chunk', priority: 1, run: content });
    await env.turn(); await env.turn(); expect(decoration).not.toHaveBeenCalled(); expect(content).toHaveBeenCalledOnce(); queue.dispose();
  });

  it('yields to insufficient idle budget or pending input; disposal and cancellation leave no work', async () => {
    const env = environment(); const queue = new WarmupQueue(env.host); const run = vi.fn();
    const cancel = queue.add({ key: 'task', priority: 0, run });
    await env.turn(3); expect(run).not.toHaveBeenCalled(); env.resume();
    env.state.input = true; await env.turn(); expect(run).not.toHaveBeenCalled();
    env.state.input = false; cancel(); env.resume(); await env.turn(); expect(run).not.toHaveBeenCalled();
    queue.add({ key: 'disposed', priority: 0, run }); queue.dispose(); env.interrupt(); env.resume(); await env.turn();
    expect(env.idle.size).toBe(0); expect(env.timers.size).toBe(0); expect(run).not.toHaveBeenCalled();
  });

  it('isolates failed speculative work from subsequent tasks', async () => {
    const env = environment(); const queue = new WarmupQueue(env.host); const run = vi.fn();
    queue.add({ key: 'failure', priority: 0, run: () => { throw Error('stale chunk'); } });
    queue.add({ key: 'next', priority: 1, run }); await env.turn(); await env.turn(); expect(run).toHaveBeenCalledOnce(); queue.dispose();
  });

  it('uses a cancellable timer without requestIdleCallback and subscribes to real policy/input events', () => {
    vi.useFakeTimers();
    const windowTarget = new EventTarget(); const documentTarget = new EventTarget(); const connection = new EventTarget();
    Object.assign(windowTarget, { setTimeout, clearTimeout }); Object.assign(documentTarget, { hidden: false });
    Object.assign(connection, { saveData: false });
    vi.stubGlobal('window', windowTarget); vi.stubGlobal('document', documentTarget);
    vi.stubGlobal('navigator', { connection }); vi.stubGlobal('matchMedia', () => ({ matches: false }));
    try {
      const host = browserWarmupEnvironment(); const callback = vi.fn(); const interrupt = vi.fn();
      const unsubscribe = host.subscribe(interrupt); const cancel = host.idle(callback); cancel(); vi.runAllTimers(); expect(callback).not.toHaveBeenCalled();
      host.idle(callback); vi.runAllTimers(); expect(callback).toHaveBeenCalledWith(8);
      for (let i = 0; i < 100; i++) windowTarget.dispatchEvent(new Event('pointermove'));
      expect(host.inputPending()).toBe(false); expect(interrupt).not.toHaveBeenCalled();
      windowTarget.dispatchEvent(new Event('pointerdown')); documentTarget.dispatchEvent(new Event('visibilitychange')); connection.dispatchEvent(new Event('change'));
      expect(host.inputPending()).toBe(true); windowTarget.dispatchEvent(new Event('pointerup')); expect(host.inputPending()).toBe(false);
      expect(interrupt).toHaveBeenCalledTimes(4); unsubscribe(); windowTarget.dispatchEvent(new Event('keydown')); expect(interrupt).toHaveBeenCalledTimes(4);
      Object.assign(connection, { saveData: true }); expect(host.allowed()).toBe(false);
      Object.assign(connection, { saveData: false }); Object.assign(documentTarget, { hidden: true }); expect(host.allowed()).toBe(false);
      // 2026-11-27: CSS motion is learned from its events, so the question itself never reads styles or animations.
      class MotionTarget { isConnected = true; status = false; closest(selector: string) { return this.status && selector.includes('[role="status"]') ? this : null; } }
      vi.stubGlobal('Element', MotionTarget);
      const motionEvent = (type: string, name: string, target: MotionTarget) => Object.defineProperty(
        Object.assign(new Event(type), type.startsWith('transition') ? { propertyName: name, pseudoElement: '' } : { animationName: name, pseudoElement: '' }), 'target', { value: target });
      const stopMotion = host.subscribe(() => {});
      const element = new MotionTarget(), status = Object.assign(new MotionTarget(), { status: true });
      windowTarget.dispatchEvent(motionEvent('animationstart', 'pulse', element)); expect(host.inputPending()).toBe(true);
      windowTarget.dispatchEvent(motionEvent('animationiteration', 'pulse', element)); expect(host.inputPending()).toBe(false);
      windowTarget.dispatchEvent(motionEvent('animationstart', 'enter', element)); expect(host.inputPending()).toBe(true);
      windowTarget.dispatchEvent(motionEvent('animationend', 'enter', element)); expect(host.inputPending()).toBe(false);
      windowTarget.dispatchEvent(motionEvent('transitionrun', 'opacity', status)); expect(host.inputPending()).toBe(false);
      windowTarget.dispatchEvent(motionEvent('transitionrun', 'opacity', element)); expect(host.inputPending()).toBe(true);
      element.isConnected = false; expect(host.inputPending()).toBe(false);
      windowTarget.dispatchEvent(motionEvent('transitioncancel', 'opacity', status));
      stopMotion(); element.isConnected = true;
      windowTarget.dispatchEvent(motionEvent('animationstart', 'enter', element)); expect(host.inputPending()).toBe(false);
    } finally { vi.unstubAllGlobals(); vi.useRealTimers(); }
  });

  it('waits for scripted motion until it finishes or is cancelled', async () => {
    vi.stubGlobal('window', new EventTarget()); vi.stubGlobal('navigator', {}); vi.stubGlobal('document', Object.assign(new EventTarget(), { hidden: false }));
    try {
      const host = browserWarmupEnvironment();
      const scripted = (target: object) => {
        let settle!: (cancelled: boolean) => void;
        const finished = new Promise<void>((resolve, reject) => { settle = cancelled => cancelled ? reject(new Error('cancelled')) : resolve(); });
        return { animation: trackMotion({ effect: { target }, finished } as unknown as Animation), settle };
      };
      const shown = { isConnected: true, closest: () => null }, inert = { isConnected: true, closest: (selector: string) => selector.includes('[inert]') ? inert : null };
      expect(host.inputPending()).toBe(false);
      const ghost = scripted(inert); expect(host.inputPending()).toBe(false);
      const travel = scripted(shown); expect(host.inputPending()).toBe(true);
      travel.settle(false); await Promise.resolve(); await Promise.resolve(); expect(host.inputPending()).toBe(false);
      const reveal = scripted(shown); expect(host.inputPending()).toBe(true);
      reveal.settle(true); ghost.settle(true); await Promise.resolve(); await Promise.resolve(); expect(host.inputPending()).toBe(false);
    } finally { vi.unstubAllGlobals(); }
  });

  it('runs first-action work without an idle callback and starts background work only at reveal', async () => {
    const env = environment(), queue = new WarmupQueue(env.host, false);
    const critical = vi.fn(), background = vi.fn();
    queue.add({ key: 'background', priority: 10, run: background });
    queue.add({ key: 'critical', priority: -1, run: critical });
    env.resume(); expect(critical).toHaveBeenCalledOnce(); await env.turn(); expect(background).not.toHaveBeenCalled();
    queue.reveal(); await env.turn(); expect(background).toHaveBeenCalledOnce(); queue.dispose();
  });

  it('executes a timed-out idle task despite continuous pointer movement', async () => {
    let idle!: IdleRequestCallback;
    const windowTarget = Object.assign(new EventTarget(), { requestIdleCallback: vi.fn((cb: IdleRequestCallback) => { idle = cb; return 1; }), cancelIdleCallback: vi.fn() });
    vi.stubGlobal('window', windowTarget); vi.stubGlobal('navigator', {});
    vi.stubGlobal('document', Object.assign(new EventTarget(), { hidden: false }));
    const queue = new WarmupQueue(browserWarmupEnvironment());
    try {
      const imported = vi.fn(); queue.add({ key: 'import', priority: 5, run: imported });
      for (let i = 0; i < 100; i++) windowTarget.dispatchEvent(new Event('pointermove'));
      expect(windowTarget.requestIdleCallback).toHaveBeenCalledWith(expect.any(Function), { timeout: 200 });
      idle({ didTimeout: true, timeRemaining: () => 0 }); await Promise.resolve(); expect(imported).toHaveBeenCalledOnce();
    } finally { queue.dispose(); vi.unstubAllGlobals(); }
  });
});
