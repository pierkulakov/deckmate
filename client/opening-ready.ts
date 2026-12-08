import { createContext, startTransition, useContext, useLayoutEffect, useState, type ReactNode } from 'react';

export type InitialReady = (stage?: 'shell') => void;
export const InitialScreenReady = createContext<InitialReady | undefined>(undefined);
// 2026-11-26: the first screen is inert until it opens, so focus set behind it is lost. Sections outside the gate read true.
export const InitialScreenOpen = createContext(true);
// 2026-11-27: the opening starts each deferred part in turn and keeps its scene until every part has committed.
// A part registers how to start; the returned release reports its commit or its unmount.
export type InitialPartHold = (start: () => void) => () => void;
export const InitialScreenHold = createContext<InitialPartHold | undefined>(undefined);

export function useInitialSection(report: InitialReady | undefined, ready: boolean, shell = false) {
  useLayoutEffect(() => {
    if (ready) report?.();
    else if (shell) report?.('shell');
  }, [ready, shell, report]);
}

/**
 * 2026-11-27: behind the opening scene a heavy part commits in a transition of its own, one part after another.
 * React renders a transition in slices that yield to the browser, and each commit's style and layout get their own
 * frame, so the first screen is never built in one long task. Once the screen is open, a part renders with its parent.
 */
export function InitialScreenPart({ children }: { children: ReactNode }) {
  const open = useContext(InitialScreenOpen);
  const hold = useContext(InitialScreenHold);
  const [shown, setShown] = useState(() => open || !hold);
  useLayoutEffect(() => {
    if (shown || !hold) return;
    return hold(() => startTransition(() => setShown(true)));
  }, [shown, hold]);
  return shown ? children : null;
}
