import { useContext, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { finishOpeningFrame, loadInterfaceFonts, prepareInitialImages, watchWorkspaceImages } from './warmup-assets.ts';
import { WorkspaceWarmup } from './first-screen-warmup.ts';
import { prepareFirstActions } from './opening-resources.ts';
import { defineText, useText } from './i18n.ts';
import { ErrorState } from './components/ErrorState.tsx';
import { OpeningScreen } from './OpeningScreen.tsx';
import { rasterSettled } from './raster-settled.ts';
import { InitialScreenHold, InitialScreenOpen, InitialScreenReady, type InitialPartHold } from './opening-ready.ts';
import './first-screen.css';

const text = defineText({ timeout: 'The board did not finish loading. Try opening it again.' },
  { timeout: 'Доска не успела загрузиться. Попробуйте открыть её ещё раз.' });

const openingBudgetMs = 1500;
const settleMark = 'first-screen-settle-start';

/** 2026-11-27: one deferred part renders at a time, in the order the parts mounted; the last release opens the gate. */
function initialPartSequence(holds: { current: number }, settled: () => void): InitialPartHold {
  const waiting: (() => void)[] = [];
  let active = false;
  return start => {
    let state: 'waiting' | 'active' | 'done' = 'waiting';
    const begin = () => { state = 'active'; active = true; start(); };
    holds.current += 1;
    if (active) waiting.push(begin); else begin();
    return () => {
      if (state === 'done') return;
      if (state === 'waiting') waiting.splice(waiting.indexOf(begin), 1);
      else { active = false; waiting.shift()?.(); }
      state = 'done';
      holds.current -= 1;
      if (!holds.current) settled();
    };
  };
}

export function FirstScreen({ children, projectName, navigationStart, hungAfterMs = 30_000 }: {
  children: ReactNode; projectName?: string; navigationStart: number; hungAfterMs?: number;
}) {
  const t = useText(text);
  const root = useRef<HTMLDivElement>(null);
  const queue = useContext(WorkspaceWarmup)!;
  const [content] = useState(() => {
    let resolve!: () => void;
    const promise = new Promise<void>(ready => { resolve = ready; });
    return { promise, resolve };
  });
  const shell = useRef(false);
  const overdue = useRef<(() => void) | undefined>(undefined);
  const [report] = useState(() => (stage?: 'shell') => { shell.current = true; if (!stage) content.resolve(); overdue.current?.(); });
  const holds = useRef(0);
  const partsCommitted = useRef<(() => void)[]>([]);
  const [hold] = useState(() => initialPartSequence(holds, () => {
    for (const resolve of partsCommitted.current.splice(0)) resolve();
    overdue.current?.();
  }));
  const [state, setState] = useState<'opening' | 'ready' | 'recovery'>('opening');
  useLayoutEffect(() => {
    let active = true;
    let fontsApplied = false;
    let frame = 0;
    const waits = new AbortController();
    const stop = () => {
      active = false;
      overdue.current = undefined;
      clearTimeout(timer); clearTimeout(hung); cancelAnimationFrame(frame); waits.abort();
    };
    let opening = false;
    const finish = () => {
      if (!active || opening) return;
      // 2026-11-26: the budget bounds the wait for optional parts. A snapshot or catalog that is merely slow
      // keeps the opening scene and opens the board soon after its shell commits.
      if (!shell.current || !fontsApplied || !root.current || holds.current) { overdue.current = late; return; }
      opening = true;
      overdue.current = undefined;
      clearTimeout(timer);
      // 2026-12-07: the finished board is drawn behind the scene before the scene lifts, so the fade never shares its
      // frames with the first rasterization of the screen. The steps alternate two covered opacities of the shell
      // (first-screen.css); the measure shows the wait in a performance recording.
      const screen = root.current;
      performance.mark(settleMark);
      // A part that mounts during those frames holds the reveal as it would have before them; the board must not open
      // around its empty place.
      void rasterSettled(step => { screen.dataset.settling = String(step % 2); }, waits.signal).then(() => active ? allPartsCommitted() : undefined).then(() => {
        if (!active || !root.current) return;
        performance.measure('first-screen-settle', settleMark);
        stop();
        finishOpeningFrame(root.current);
        setState('ready');
      });
    };
    // 2026-11-26: a shell that commits after the budget gives its first viewport one frame and the image window too;
    // opening in the same commit would leave every cover in that viewport a quiet placeholder.
    const late = () => {
      if (!active || !shell.current || !fontsApplied || !root.current || holds.current) return;
      overdue.current = undefined;
      void paint().then(() => active && root.current ? prepareInitialImages(root.current) : undefined).then(finish);
    };
    // 2026-11-26: the time origin is board navigation, not the arrival of the snapshot or the selected chunk.
    const timer = setTimeout(finish, Math.max(0, navigationStart + openingBudgetMs - performance.now()));
    // A request that never answers must not hold the opening scene forever; failures arrive through the workspace.
    const hung = setTimeout(() => { stop(); setState('recovery'); }, Math.max(0, navigationStart + hungAfterMs - performance.now()));
    const fonts = loadInterfaceFonts().then(() => { if (active) { fontsApplied = true; overdue.current?.(); } });
    const actions = prepareFirstActions(queue);
    const paint = () => new Promise<void>(resolve => { frame = requestAnimationFrame(() => resolve()); });
    // 2026-11-28: the image window opens after the last deferred part commits. Covers that mount after a scan, for
    // instance behind a pulse that had already answered, would otherwise open as quiet placeholders.
    const allPartsCommitted = () => holds.current ? new Promise<void>(resolve => { partsCommitted.current.push(resolve); }) : Promise.resolve();
    void (async () => {
      await Promise.all([content.promise, fonts]);
      if (!active) return;
      await allPartsCommitted();
      if (!active) return;
      await paint();
      if (!active || !root.current) return;
      await Promise.all([prepareInitialImages(root.current), actions, document.fonts.ready]);
      if (!active || !root.current) return;
      finish();
    })();
    return stop;
  }, [queue, content, navigationStart, hungAfterMs]);
  useLayoutEffect(() => {
    if (state !== 'ready' || !root.current) return;
    queue.reveal();
    return watchWorkspaceImages(root.current, queue);
  }, [queue, state]);
  const ready = state !== 'opening';
  // 2026-11-13: lay out the real screen once behind the page background, then reveal chrome and content together.
  return <InitialScreenReady value={report}><InitialScreenOpen value={ready}><InitialScreenHold value={hold}>
    <div ref={root} className="first-screen" data-state={ready ? 'ready' : 'loading'} inert={!ready} aria-hidden={!ready || undefined}>
      {state === 'recovery' ? <main className="first-screen-recovery"><ErrorState message={t.timeout} onRetry={() => location.reload()} /></main> : children}
    </div>
    <div className="first-screen-status" data-state={ready ? 'ready' : 'loading'} aria-hidden={ready || undefined}>
      <OpeningScreen projectName={projectName} />
    </div>
  </InitialScreenHold></InitialScreenOpen></InitialScreenReady>;
}
