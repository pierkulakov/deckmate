// 2026-11-22: the opening scene is drawn three times in a row on a desktop start: by the shell's splash, by the static
// markup of the board page, and by React's first screen. This module holds what all three must agree on, so one scene
// continues the previous one instead of starting over.
import type { Lang } from '../src/i18n.ts';
import { tileColor, tileInitials } from './project-tile.ts';

export const openingLabels: Record<Lang, string> = { en: 'Opening project…', ru: 'Открываю проект…' };

/** The period of `opening-working` in loading-composition.css. */
const pulseMs = 1200;

/** A negative delay that puts the activity pulse on the wall clock, so every scene beats in the same phase. */
export function openingPulseDelay(now = Date.now()): string {
  return `-${now % pulseMs}ms`;
}

/** Fill a scene's project tile and name; an unknown name leaves both empty, as before the snapshot arrives. */
export function fillOpeningProject(tile: HTMLElement | null, name: HTMLElement | null, projectName: string): void {
  if (tile) {
    tile.dataset.initials = tileInitials(projectName);
    tile.style.setProperty('--tile', tileColor(projectName));
  }
  if (name) {
    name.textContent = projectName;
    name.title = projectName;
  }
}
