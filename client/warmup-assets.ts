import type { WarmupQueue } from './first-screen-warmup.ts';
import { decodedImage, loadDecodedImage } from './decoded-image.ts';

const interfaceFonts = [
  ...[400, 500, 600, 700].map(weight => ({ font: `${weight} 14px "Source Sans 3"`, sample: 'Deckmate Карточка' })),
  ...[400, 500].map(weight => ({ font: `${weight} 14px "Geist Mono"`, sample: '0123456789' })),
];

export function loadInterfaceFonts() {
  // 2026-11-13: first-screen text needs every UI face together; a failed face must still allow the error/retry UI.
  return Promise.allSettled(interfaceFonts.map(({ font, sample }) => document.fonts.load(font, sample)));
}

export function loadEditorFont() { return document.fonts.load('400 14px "Roboto Mono Variable"', 'Deckmate Карточка'); }

export function loadVisionFonts() { return Promise.allSettled([400, 500, 600, 700].map(weight => document.fonts.load(`${weight} 14px Assistant`))); }

export async function hintModuleBytes(loader: () => Promise<unknown>, base: string) {
  // 2026-11-26: the literal in the shipped import names the hashed chunk. This optional hint must not
  // fetch a raw TS asset, require a second manifest request or evaluate the canvas during an entrance.
  const specifier = /\bimport\(\s*(["'`])((?:\.\/|\/)[^"'`$\\]+)\1\s*\)/u.exec(String(loader))?.[2];
  if (!specifier) return;
  const url = new URL(specifier, base);
  if (url.origin !== location.origin) return;
  const link = document.createElement('link');
  if (!link.relList.supports('modulepreload')) return;
  link.rel = 'modulepreload'; link.href = url.href; link.crossOrigin = ''; link.fetchPriority = 'low';
  await new Promise<void>(resolve => {
    link.onload = link.onerror = () => resolve();
    document.head.append(link);
  });
}

function workspaceImages(root: HTMLElement) {
  const images = [];
  for (const image of root.querySelectorAll('img')) {
    const url = image.currentSrc || image.src;
    if (!url || (!url.startsWith('data:image/') && new URL(url, location.href).origin !== location.origin)) continue;
    const box = image.getBoundingClientRect();
    if (box.width && box.height) images.push({ image, url, visible: box.bottom > 0 && box.top < innerHeight && box.right > 0 && box.left < innerWidth });
  }
  return images;
}

/** How long the opening waits for the images in view once every part of the screen is in place. */
export const imageWindowMs = 250;

export async function prepareInitialImages(root: HTMLElement) {
  const pending = workspaceImages(root).filter(item => item.visible).map(({ image, url }) => {
    image.dataset.initialImage = '';
    if (image.loading === 'lazy') image.loading = 'eager';
    return image.hasAttribute('data-image-state') ? loadDecodedImage(url) : image.decode();
  });
  if (!pending.length) return;
  let timer: ReturnType<typeof setTimeout>;
  await Promise.race([Promise.allSettled(pending), new Promise(resolve => { timer = setTimeout(resolve, imageWindowMs); })]);
  clearTimeout(timer!);
}

export function finishOpeningFrame(root: HTMLElement) {
  // 2026-11-26: the opening scene is outside this subtree. Initial entrances have no visible journey to
  // play; in particular a card deep link must not start five pixels away from its reading position.
  for (const motion of root.getAnimations({ subtree: true })) {
    if (motion.playbackRate && Number.isFinite(motion.effect?.getComputedTiming().endTime)) motion.finish();
  }
  for (const { image, url, visible } of workspaceImages(root)) {
    if (!visible || !image.closest('[data-deck-cover]')) continue;
    image.dataset.initialImage = '';
    // 2026-11-26: a decode that settled in this turn reaches React together with the reveal; only unfinished art
    // keeps the quiet slot.
    if (image.dataset.imageState === 'loading' && !decodedImage(url)) image.dataset.initialPlaceholder = '';
  }
}

export function watchWorkspaceImages(root: HTMLElement, queue: WarmupQueue) {
  // On decode timeout keep the original viewport's art slot quiet. Once it leaves the window the next
  // view of that cover uses the finished decode normally, just like a remounted tile.
  const departed = new IntersectionObserver(entries => {
    for (const entry of entries) if (!entry.isIntersecting) {
      delete (entry.target as HTMLImageElement).dataset.initialPlaceholder;
      departed.unobserve(entry.target);
    }
  });
  root.querySelectorAll('[data-initial-placeholder]').forEach(image => departed.observe(image));
  let queued = false;
  let cancelScan = () => {};
  const scan = () => {
    queued = false;
    for (const { image, url, visible } of workspaceImages(root)) queue.add({ key: 'image:' + url, priority: visible ? 1 : 50,
      run: () => { if (image.isConnected) return loadDecodedImage(url); } });
  };
  const schedule = () => {
    if (queued) return;
    // 2026-11-26: even discovering images reads layout. Share the decoding queue's input guard instead
    // of measuring the new board in the first frame of a gesture; one pending scan covers the whole batch.
    cancelScan(); queued = true;
    cancelScan = queue.add({ key: 'workspace-image-scan', priority: 1, run: scan });
  };
  const observer = new MutationObserver(changes => {
    if (changes.some(change => change.type === 'attributes' || [...change.addedNodes].some(node => node instanceof Element && (node.matches('img') || node.querySelector('img'))))) schedule();
  });
  observer.observe(root, { subtree: true, childList: true, attributes: true, attributeFilter: ['src', 'srcset'] });
  window.addEventListener('resize', schedule); schedule();
  return () => { observer.disconnect(); departed.disconnect(); window.removeEventListener('resize', schedule); cancelScan(); };
}
