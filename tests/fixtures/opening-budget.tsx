import './initial-load.tsx';
import { previewResource } from '../../client/opening-resources.ts';
import { composerResource } from '../../client/components/card-composer-resource.ts';

const { release } = (window as unknown as { initialLoadTest: { release: (stage: string) => void } }).initialLoadTest;
const query = new URLSearchParams(location.search);
const hold = query.get('hold');
if (query.has('noidle')) window.requestIdleCallback = () => 1;
if (query.has('slowArt')) {
  const gate = new Promise<void>(resolve => Object.assign(window, { releaseArt: resolve }));
  const decode = HTMLImageElement.prototype.decode;
  HTMLImageElement.prototype.decode = async function () {
    if (new URL(this.src).pathname === '/api/file') await gate;
    return decode.call(this);
  };
}
Object.assign(window, { firstActionsPrepared: () => previewResource.ready() && composerResource.ready() && document.fonts.check('400 14px "Roboto Mono Variable"', 'Card Карта') });
for (const stage of ['snapshot', 'catalog', 'pulse', 'fonts']) {
  if (stage === 'pulse' && query.has('shellOnly')) continue;
  if (stage !== hold || sessionStorage.getItem('retry')) release(stage);
}
if (hold && query.has('late')) setTimeout(() => {
  Object.assign(window, { atRelease: { time: performance.now(), opening: document.querySelector('.first-screen-status')?.getAttribute('data-state'),
    inert: document.querySelector<HTMLElement>('.first-screen')?.inert } });
  release(hold);
}, Math.max(0, 2000 - performance.now()));
