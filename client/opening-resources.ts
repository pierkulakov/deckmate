import { composerResource } from './components/card-composer-resource.ts';
import { preparedResource } from './prepared-resource.ts';
import type { WarmupQueue } from './first-screen-warmup.ts';
import { loadEditorFont } from './warmup-assets.ts';

export const previewResource = preparedResource(() => import('./components/CardPreview.tsx').then(module => ({ default: module.CardPreview })));
export const journeyResource = preparedResource(() => import('./components/JourneyEditor.tsx').then(module => ({ default: module.JourneyEditor })));
// 2026-12-07: needed only on a first run of the GPU (FirstScreen), so a warm start never downloads it.
export const materialSampleResource = preparedResource(() => import('./material-sample.tsx'));
const controls = preparedResource(() => import('./warmup-controls.tsx'));

export function prepareFirstActions(queue: WarmupQueue) {
  // The preview includes the edit form and quick settings; installing these chunks also installs their CSS.
  // 2026-11-27: each load starts in a turn of its own. Started together, their preload links filled one long task
  // right after the first render; the queue still runs these turns before any background work.
  const start = (key: string, load: () => Promise<unknown>) => new Promise<void>(settled => {
    queue.add({ key, priority: -2, run: () => { void load().then(() => settled(), () => settled()); } });
  });
  const portals = start('card-controls', () => controls.load().then(module => Promise.all(module.warmLayers.map((warm, index) => new Promise<void>(mounted => {
    queue.add({ key: `portals-${index}`, priority: -1, mount: true, run: async signal => {
      try { await warm(signal); } finally { mounted(); }
    } });
  })))));
  const actions = Promise.all([start('card-preview', previewResource.load), start('card-composer', composerResource.load), start('editor-font', loadEditorFont), portals]);
  return queue.allowed() ? actions.then(() => {}) : Promise.resolve();
}
