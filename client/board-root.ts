import { startTransition, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';

/**
 * 2026-11-27: the board's first render replaces the static opening scene with the same scene, so it renders as a
 * transition and yields to the browser; as an ordinary update it ran in one task right after the bundle's evaluation.
 */
export function renderBoard(container: HTMLElement, board: ReactNode) {
  const root = createRoot(container);
  startTransition(() => root.render(board));
  return root;
}
