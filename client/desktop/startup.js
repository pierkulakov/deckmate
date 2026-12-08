import { fillOpeningProject, openingPulseDelay } from '../opening-scene.ts';

const shell = document.documentElement.dataset;
document.documentElement.lang = shell.shellLang === 'ru' ? 'ru' : 'en';
const name = shell.shellProject || '';
fillOpeningProject(document.getElementById('project-tile'), document.getElementById('project-name'), name);
// 2026-11-22: the board page continues this pulse in the same wall-clock phase after the window changes its document.
document.querySelector('.opening-activity')?.style.setProperty('animation-delay', openingPulseDelay());
document.getElementById('opening-label').textContent = shell.shellOpening || '';
const back = document.getElementById('return-to-start');
back.textContent = shell.shellReturn || '';
void window.prepareDeckmatePage().then(() => {
  setTimeout(() => { back.hidden = false; }, 4000);
});
