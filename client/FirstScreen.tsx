import { useContext, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import type { DataSource } from '../src/workspace-contracts.ts';
import { finishOpeningFrame, loadInterfaceFonts, prepareInitialImages, watchWorkspaceImages } from './warmup-assets.ts';
import { WorkspaceWarmup } from './first-screen-warmup.ts';
import { materialSampleResource, prepareFirstActions } from './opening-resources.ts';
import { defineText, useText } from './i18n.ts';
import { ErrorState } from './components/ErrorState.tsx';
import { OpeningScreen } from './OpeningScreen.tsx';
import { rasterSettled } from './raster-settled.ts';
import { materialsToPrepare, sampleBudgetMs } from './prepared-materials.ts';
import { InitialScreenHold, InitialScreenOpen, InitialScreenReady, type InitialPartHold } from './opening-ready.ts';
import './first-screen.css';

const text = defineText({ timeout: 'The board did not finish loading. Try opening it again.' },
  { timeout: 'Доска не успела загрузиться. Попробуйте открыть её ещё раз.' });

const openingBudgetMs = 1500;
const settleMark = 'first-screen-settle-start';
const sampleMark = 'first-screen-sample-start';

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

/** The inputs that end the material sample at once: the person is not kept behind the scene for it. */
const sampleEnders = ['pointerdown', 'keydown', 'wheel'];
/** A modifier pressed alone begins a shortcut or leaves for another window (Alt+Tab); it is not yet an input to the board. */
const bareModifiers = new Set(['Alt', 'AltGraph', 'Control', 'Meta', 'Shift']);
/** How long the finished board waits for the engine to name its build. Without an answer nothing is prepared. */
const engineAnswerMs = 500;

export function FirstScreen({ children, projectName, source, navigationStart, hungAfterMs = 30_000, materials = materialsToPrepare }: {
  children: ReactNode; projectName?: string; source?: DataSource; navigationStart: number; hungAfterMs?: number; materials?: typeof materialsToPrepare;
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
  const [sample, setSample] = useState<ReactNode>(null);
  // 2026-12-07: the snapshot names the source after the opening began; the settle reads the latest one without
  // restarting the opening.
  const sampleSource = useRef(source);
  useLayoutEffect(() => { sampleSource.current = source; }, [source]);
  useLayoutEffect(() => {
    let active = true;
    let fontsApplied = false;
    let frame = 0;
    let removeSample = () => {};
    const waits = new AbortController();
    // 2026-12-07: the engine is asked for its build now, so the answer is there when the settle ends.
    const unprepared = materials();
    const stop = () => {
      active = false;
      overdue.current = undefined;
      clearTimeout(timer); clearTimeout(hung); cancelAnimationFrame(frame); waits.abort(); removeSample();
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
      const settleStep = (step: number) => { screen.dataset.settling = String(step % 2); };
      performance.mark(settleMark);
      // A part that mounts during those frames, or while the sample is drawn, holds the reveal as it would have before
      // them; the board must not open around its empty place.
      const partsIn = () => active ? allPartsCommitted() : undefined;
      void rasterSettled(settleStep, waits.signal).then(partsIn).then(async () => {
        if (!active) return;
        performance.measure('first-screen-settle', settleMark);
        // 2026-12-07: a profile that has not drawn the materials of an opening deck and card under this build of the
        // engine draws them now, behind the scene, and then remembers the build. A sample that an input or a hidden
        // page cut short leaves no mark and is drawn again on the next start.
        const from = sampleSource.current;
        const noAnswer = new Promise<null>(resolve => { setTimeout(resolve, engineAnswerMs, null); });
        const prepared = from && !document.hidden ? await Promise.race([unprepared(), noAnswer]) : null;
        if (prepared && active && await sampleMaterials(from!, settleStep)) prepared();
      }).then(partsIn).then(() => {
        if (!active || !root.current) return;
        stop();
        finishOpeningFrame(root.current);
        setSample(null);
        setState('ready');
      });
    };
    // 2026-12-07: the sample waits its turn in the warm-up queue, but it is not one of the queue's mounts. Those end at
    // any sign of the person, a scroll or a window that loses focus included, and a sample that is cut short is drawn
    // again on the next start: a person who starts the board and turns to another window would wait for it every time.
    // Only a press, a key that is not a bare modifier, the wheel or a hidden page ends the sample, also while it still
    // waits for its turn; the reveal follows at once. The hung timer stays armed until the reveal, so a sample that
    // could outlast it does not begin: the finished board would give way to the recovery screen. Resolves to whether the
    // profile is now prepared: the sample was drawn whole, or it used up its time on the screen.
    const sampleMaterials = (from: DataSource, settleStep: (step: number) => void) => new Promise<boolean>(done => {
      if (!queue.allowed() || performance.now() + sampleBudgetMs > navigationStart + hungAfterMs) { done(false); return; }
      let mounted = false;
      const ended = new AbortController();
      const leaveQueue = queue.add({ key: 'material-sample', priority: -1, run: async () => {
        let whole = false;
        try {
          const { MaterialSample } = await materialSampleResource.load();
          if (ended.signal.aborted || !active) return;
          performance.mark(sampleMark);
          mounted = true;
          whole = await new Promise<boolean>(drawn => {
            ended.signal.addEventListener('abort', () => drawn(false), { once: true });
            setSample(<MaterialSample source={from} settle={() => rasterSettled(settleStep, ended.signal)} onDrawn={drawn} />);
          });
          performance.measure('first-screen-sample', sampleMark);
        } finally { done(whole); }
      } });
      removeSample = () => { ended.abort(); leaveQueue(); };
      const giveUp = (event: Event) => {
        if (event instanceof KeyboardEvent && bareModifiers.has(event.key)) return;
        removeSample(); done(false);
      };
      for (const name of sampleEnders) window.addEventListener(name, giveUp, { capture: true, passive: true, signal: waits.signal });
      document.addEventListener('visibilitychange', giveUp, { signal: waits.signal });
      const budget = setTimeout(() => { removeSample(); done(mounted); }, sampleBudgetMs);
      waits.signal.addEventListener('abort', () => clearTimeout(budget), { once: true });
    });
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
  }, [queue, content, navigationStart, hungAfterMs, materials]);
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
      {state === 'opening' && sample}
    </div>
    <div className="first-screen-status" data-state={ready ? 'ready' : 'loading'} aria-hidden={ready || undefined}>
      <OpeningScreen projectName={projectName} />
    </div>
  </InitialScreenHold></InitialScreenOpen></InitialScreenReady>;
}
