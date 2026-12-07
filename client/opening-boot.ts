// 2026-11-22: this module blocks the board page's first paint (see index.html) and completes the static opening scene:
// the language of its label, the project the desktop shell is opening, and the phase of the activity pulse. The page
// then paints the same scene the shell's splash showed a moment ago, and React's first screen replaces it in place.
import { fillOpeningProject, openingLabels, openingPulseDelay } from './opening-scene.ts';
import { storedLang } from './stored-lang.ts';

const scene = document.getElementById('boot-opening');
if (scene) {
  const lang = storedLang();
  document.documentElement.lang = lang;
  const label = scene.querySelector<HTMLElement>('.opening-label');
  if (label) label.textContent = openingLabels[lang];
  fillOpeningProject(scene.querySelector<HTMLElement>('.opening-tile'), scene.querySelector<HTMLElement>('.opening-name'), window.deckmateBoard?.projectName ?? '');
  scene.querySelector<HTMLElement>('.opening-activity')?.style.setProperty('animation-delay', openingPulseDelay());
}
