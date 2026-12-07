import { useCallback, useEffect, useEffectEvent, useLayoutEffect, useRef, type RefObject } from 'react';
import { moveFocus } from './focus.ts';
import { decodedImage, loadDecodedImage } from './decoded-image.ts';
import { readDurationMs } from './motion.ts';
import { trackMotion } from './running-motion.ts';
import './deck-transition.css';

type Direction = 'open' | 'close';
interface Bounds { left: number; right: number; top: number; bottom: number }
interface Slice { ghost: HTMLElement; page: DOMRect; home: DOMRect }
interface Trip {
  direction: Direction; id: string; from: DOMRect; cut: number; galleryX: number; galleryScroll: number | null;
  port: DOMRect; feedback: number; easing: string; shelfOpacity?: string; stage: ReturnType<typeof stage> | null;
}

function faceOf(scope: ParentNode, id: string) {
  const button = scope.querySelector<HTMLElement>(`[data-deck-cover="${CSS.escape(id)}"]`);
  return button?.closest<HTMLElement>('.catalog-cover-item') ?? button?.querySelector<HTMLElement>('.catalog-deck-cover') ?? button;
}

function shifted(rect: DOMRect, x: number, y: number) {
  return new DOMRect(rect.x + x, rect.y + y, rect.width, rect.height);
}

function transform(home: DOMRect, face: DOMRect) {
  return `translate(${face.x - home.x}px, ${face.y - home.y}px) scale(${face.width / home.width})`;
}

/**
 * 2026-11-29: the flight carries the clicked deck's gallery row. On a narrower window the shelf also shows decks from the
 * rows below, and they appeared in the frame that removed the stage; they join with the feedback fade instead, ending at
 * whatever opacity the shelf gives them (a muted neighbour stays muted).
 */
function fadeInUncarried(rail: HTMLElement, ghost: HTMLElement, duration: number, easing: string) {
  const carried = new Set([...ghost.querySelectorAll<HTMLElement>('[data-deck-cover]')].map(face => face.dataset.deckCover));
  for (const face of rail.querySelectorAll<HTMLElement>('[data-deck-cover]')) {
    if (carried.has(face.dataset.deckCover)) continue;
    (face.closest<HTMLElement>('.catalog-cover-item') ?? face).animate([{ opacity: 0, offset: 0 }], { duration, easing });
  }
}

const pulseFigures = '.project-pulse-value, .project-pulse-detail, .project-pulse-days, .project-pulse-run-bottom';
const shelfGlass = '.catalog-spaces > .catalog-space';
const shelfTools = '.catalog-add-deck, .catalog-cover-settings, .catalog-space-heading';
const shelfCovers = '.catalog-cover-item[data-card-id], .deck-neighbor-rail > [data-deck-cover]';
const shelfParts = `${shelfGlass}, ${shelfTools}, ${shelfCovers}`;
const faceOpacity = '--deck-face-opacity';

function shelfPaint(element: HTMLElement): [string, string] {
  if (element.matches(shelfCovers)) return [faceOpacity, getComputedStyle(element.querySelector('.catalog-cover-backdrop')!, '::after').opacity];
  return element.matches('.catalog-space') ? ['--deck-glass-opacity', getComputedStyle(element, '::before').opacity]
    : ['opacity', getComputedStyle(element).opacity];
}

/** 2026-11-26: freeze the intersecting blocks at their laid-out positions. Offscreen rows need neither a DOM copy
 * nor spacers; taking flex/grid items out of flow must not wrap the remaining row or move a centered column. */
function freeze(section: HTMLElement, page: DOMRect, home: DOMRect, visible: Bounds, shelfOnly: boolean, rectOf: (node: HTMLElement) => DOMRect): Slice {
  const returning = section.classList.contains('is-transition-returning');
  function copyBlock(node: HTMLElement, parent: HTMLElement, origin: DOMRect) {
    if (node.hidden) return;
    // This wrapper is display:contents; its own rectangle is empty even when its child is visible.
    if (node.classList.contains('deck-gallery-pulse')) {
      for (const part of node.children) if (part instanceof HTMLElement) copyBlock(part, parent, origin);
      return;
    }
    const box = rectOf(node);
    if (!box.width || !box.height || box.bottom <= visible.top || box.top >= visible.bottom || box.right <= visible.left || box.left >= visible.right) return;
    const branch = node.matches('.catalog-spaces, .catalog-space, .catalog-deck-grid, .catalog-space > div:has(> .catalog-deck-grid), .deck-neighbor-rail');
    const copy = node.cloneNode(!branch) as HTMLElement;
    if ((returning || shelfOnly) && node.matches(shelfParts)) copy.style.setProperty(...shelfPaint(node));
    if (node.classList.contains('catalog-cover-item')) {
      const backdrop = node.querySelector('.catalog-cover-backdrop');
      if (backdrop) {
        const fill = getComputedStyle(backdrop, '::before').opacity;
        if (fill === '1') copy.classList.add('is-transition-hover');
        else if (fill !== '0') copy.style.setProperty('--cover-rf', fill);
      }
      const pencil = node.querySelector('.catalog-cover-settings'), frozen = copy.querySelector<HTMLElement>('.catalog-cover-settings');
      if (pencil && frozen) {
        // 2026-11-26: a click can interrupt hover feedback. Keep the painted opacity, including on touch.
        const opacity = getComputedStyle(pencil).opacity;
        if (opacity === '0') frozen.remove();
        else frozen.style.opacity = opacity;
      }
    } else if (node.classList.contains('gallery-body')) copy.style.opacity = getComputedStyle(node).opacity;
    else if (node.classList.contains('project-pulse')) {
      const figures = copy.querySelectorAll<HTMLElement>(pulseFigures);
      node.querySelectorAll(pulseFigures).forEach((figure, i) => { figures[i].style.opacity = getComputedStyle(figure).opacity; });
    }
    Object.assign(copy.style, { position: 'absolute', margin: '0', left: `${box.left - origin.left}px`, top: `${box.top - origin.top}px`, width: `${box.width}px` });
    // A column-oriented flex header with a definite height wraps its tools sideways on phones.
    if (branch) copy.style.height = `${box.height}px`;
    if (branch) for (const child of node.children) if (child instanceof HTMLElement) copyBlock(child, copy, box);
    parent.append(copy);
  }
  const ghost = section.cloneNode(false) as HTMLElement;
  if (shelfOnly) ghost.classList.remove('is-deck-open');
  ghost.classList.remove('is-transition-returning', 'deck-transition-live');
  ghost.style.removeProperty('--deck-return-opacity');
  ghost.classList.add('deck-transition-ghost');
  ghost.removeAttribute('data-transition-pending');
  ghost.style.visibility = 'visible';
  ghost.style.height = `${page.height}px`;
  ghost.style.width = `${page.width}px`;
  ghost.inert = true;
  ghost.setAttribute('aria-hidden', 'true');
  for (const part of section.children) {
    if (part instanceof HTMLElement && (!shelfOnly || part.matches('.deck-neighbor-rail'))) copyBlock(part, ghost, page);
  }
  for (const element of ghost.querySelectorAll('[id]')) element.removeAttribute('id');
  return { ghost, page, home };
}

function position(slice: Slice, port: DOMRect, from: DOMRect) {
  const { ghost, home, page } = slice;
  Object.assign(ghost.style, { left: `${page.left - port.left}px`, top: `${page.top - port.top}px`,
    transformOrigin: `${home.left - page.left}px ${home.top - page.top}px`, transform: transform(home, from) });
}

function stage(source: Slice, port: DOMRect, width: number, cut: number, from: DOMRect, open: boolean) {
  const layer = document.createElement('div'), light = document.createElement('div');
  layer.className = 'deck-transition-layer'; light.className = 'deck-transition-light';
  layer.setAttribute('aria-hidden', 'true');
  Object.assign(layer.style, { left: `${port.left}px`, top: `${port.top}px`, width: `${width}px`, height: `${port.height}px`, clipPath: `inset(${cut}px 0 0)` });
  if (!open) light.style.opacity = '0';
  position(source, port, from);
  layer.append(light, source.ghost);
  // 2026-11-26: a frozen visible cover no longer receives React's decode update. Share the original
  // request, but never hold travel for it or reveal an image in a superseded drawing.
  for (const image of source.ghost.querySelectorAll<HTMLImageElement>('.catalog-cover-art img:is([data-image-state="loading"], [data-initial-placeholder])')) {
    const reveal = () => { delete image.dataset.initialPlaceholder; image.dataset.imageCached = 'true'; image.dataset.imageState = 'ready'; };
    if (decodedImage(image.src)) reveal();
    else void loadDecodedImage(image.src).then(() => { if (layer.isConnected && layer.contains(image)) reveal(); }, () => {});
  }
  return { layer, light, source };
}

// Half a millisecond per pixel; very short and very long flights keep the same legible travel time.
function travelDuration(distance: number) { return Math.max(200, Math.min(300, Math.abs(distance) * .5)); }

/**
 * The motions of one flight, on one clock: the row's travel, the stage's clip and the light. `shelfBottom` is the height
 * left under the shelf of an opening deck: its stage first clips only the top edge, and `clip` holds the keyframes that
 * also uncover what lies below the shelf from `revealDelay` on.
 */
function fly(held: ReturnType<typeof stage>, slice: Slice, from: DOMRect, to: DOMRect, cut: number, endCut: number, shelfBottom: number | null,
  easing: string, feedbackMs: number, open: boolean) {
  const duration = travelDuration(from.y - to.y);
  const timing = { duration, easing, fill: 'both' } as const;
  const feedback = { ...timing, duration: feedbackMs };
  const revealDelay = Math.round(duration * .8);
  const travel = slice.ghost.animate([{ transform: transform(slice.home, from) }, { transform: transform(slice.home, to) }], timing);
  const clip: Keyframe[] = [{ clipPath: `inset(${cut}px 0 0)` }];
  if (shelfBottom !== null) {
    // 2026-11-26: offset is eased distance, not elapsed time. Keep the top edge on the cover's clock
    // while uncovering everything below the shelf exactly when the live tools begin to fade in.
    travel.currentTime = revealDelay;
    const offset = travel.effect!.getComputedTiming().progress!;
    travel.currentTime = 0;
    const edge = cut + (endCut - cut) * offset;
    clip.push({ offset, clipPath: `inset(${edge}px 0 0)` }, { offset, clipPath: `inset(${edge}px 0 ${shelfBottom}px)` });
  }
  clip.push({ clipPath: `inset(${endCut}px 0 ${shelfBottom ?? 0}px)` });
  const clipping = held.layer.animate(open ? [clip[0], { clipPath: `inset(${endCut}px 0 0)` }] : clip, timing);
  const lighting = held.light.animate([{ opacity: open ? 1 : 0 }, { opacity: open ? 0 : 1 }], feedback);
  return { travel, clipping, lighting, clip, timing, feedback, revealDelay };
}

/** What an open deck shows below its shelf fades in together, `delay` after the flight began. */
function revealBelowShelf(section: HTMLElement, rail: HTMLElement | null, feedback: KeyframeAnimationOptions, delay: number) {
  const reveals: Animation[] = [];
  for (const part of section.children) {
    if (part !== rail && !part.hasAttribute('hidden')) reveals.push(part.animate([{ opacity: 0 }, { opacity: 1 }], { ...feedback, delay, fill: 'backwards' }));
  }
  return reveals;
}

/** The frozen row leaves its panel: the glass, the tools and the neighbours' tint go out, and the opened face keeps its own. */
function depart(ghost: HTMLElement, id: string) {
  ghost.classList.add('is-traveling');
  for (const cover of ghost.querySelectorAll<HTMLElement>('.catalog-cover-item')) {
    cover.classList.remove('is-transition-hover'); cover.style.removeProperty('--cover-rf');
  }
  faceOf(ghost, id)?.classList.add('is-transition-open');
}

/**
 * 2026-12-07: the flight of an opening deck without the opening, in the two moments of a real one. The call freezes
 * the row of `gallery` on the stage as a press does, with whatever feedback its covers show; `fly` then sends it to
 * the shelf of a deck that has taken the gallery's place. The frozen row, the stage, the light and the motions are
 * those of a real flight, and they play at their real pace: a motion that runs on the compositor splits the row into
 * other layers than a still picture of it, and those layers are what the GPU needs programs for. The material sample
 * of a first run (material-sample.tsx) plays it behind the opening scene with its own copy of the gallery and its own
 * page as `scrollport`, so that the programs exist before the first deck opens. `gallery` is only read; the stage
 * joins `host`.
 */
export function stagedOpening(gallery: HTMLElement, scrollport: HTMLElement, host: HTMLElement, id: string) {
  const face = faceOf(gallery, id);
  if (!face) return null;
  const port = scrollport.getBoundingClientRect(), page = gallery.getBoundingClientRect(), home = face.getBoundingClientRect();
  const source = freeze(gallery, page, home, { left: port.left, right: port.right, top: port.top, bottom: home.bottom }, false, node => node.getBoundingClientRect());
  source.ghost.style.clipPath = `inset(0 0 ${Math.max(0, page.bottom - home.bottom)}px 0)`;
  const held = stage(source, port, scrollport.clientWidth, 0, home, true);
  host.append(held.layer);
  const easing = getComputedStyle(gallery).getPropertyValue('--ease-scroll').trim(), feedbackMs = readDurationMs('--motion-feedback');
  const motions = new Set<Animation>();
  let rail: HTMLElement | null = null;
  const leave = () => { for (const motion of motions) motion.cancel(); held.layer.remove(); };
  return {
    /** Sends the row to the shelf of `deck`. Settles when it has landed and the tools below the shelf have faded in, or when the flight was left. */
    fly(deck: HTMLElement) {
      const target = faceOf(deck, id);
      if (!target) return Promise.resolve();
      rail = target.closest<HTMLElement>('.deck-neighbor-rail');
      const railBox = rail?.getBoundingClientRect();
      const flight = fly(held, source, home, target.getBoundingClientRect(), 0, Math.max(0, (railBox?.top ?? port.top) - port.top),
        railBox ? Math.max(0, port.bottom - railBox.bottom) : null, easing, feedbackMs, true);
      (flight.clipping.effect as KeyframeEffect).setKeyframes(flight.clip);
      depart(source.ghost, id);
      for (const motion of [flight.travel, flight.clipping, flight.lighting, ...revealBelowShelf(deck, rail, flight.feedback, flight.revealDelay),
        ...source.ghost.getAnimations({ subtree: true })]) motions.add(motion);
      return Promise.allSettled([...motions].map(motion => motion.finished)).then(() => {});
    },
    /** The handoff of a landed flight: the stage leaves, and shelf covers the row did not carry fade in. */
    land: () => { if (rail) fadeInUncarried(rail, source.ghost, feedbackMs, easing); leave(); },
    leave,
  };
}

export function useDeckTransition(page: RefObject<HTMLElement | null>, scope: { kind: string; id?: string }, tilesReserved: boolean, reverse: (id: string) => void) {
  const pending = useRef<Trip | null>(null);
  const flight = useRef<{ layer: HTMLElement | null; drawing?: Slice; live?: Slice; showTiles: () => void; cancel: () => void } | null>(null);
  const galleryScroll = useRef<number | null>(null);
  const onReverse = useEffectEvent(reverse);

  const capture = useCallback((direction: Direction, id: string) => {
    const section = page.current, scrollport = section?.closest<HTMLElement>('.workspace-main');
    const face = section && faceOf(section, id);
    if (!section || !scrollport || !face) return;
    const open = direction === 'open';
    const port = scrollport.getBoundingClientRect(), visualPage = section.getBoundingClientRect();
    const bounds = flight.current?.live?.page ?? visualPage;
    const rectOf = (node: HTMLElement) => {
      const rect = node.getBoundingClientRect();
      if (bounds === visualPage) return rect;
      const ratio = bounds.width / visualPage.width;
      return new DOMRect(bounds.left + (rect.left - visualPage.left) * ratio, bounds.top + (rect.top - visualPage.top) * ratio, rect.width * ratio, rect.height * ratio);
    };
    const home = rectOf(face);
    const oldLayer = flight.current?.layer;
    const moving = oldLayer?.isConnected ? faceOf(flight.current?.live?.ghost ?? oldLayer, id) : null;
    const from = moving?.getBoundingClientRect() ?? home;
    const railTop = face.closest('.deck-neighbor-rail')?.getBoundingClientRect().top ?? port.top;
    const cut = moving && oldLayer ? parseFloat(getComputedStyle(oldLayer).clipPath.slice(6)) || 0 : Math.max(0, railTop - port.top);
    if (open) galleryScroll.current = scrollport.scrollTop;
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches || (!open && Boolean(section.querySelector('.project-pulse-loading')));
    const visible = { left: port.left, right: port.right, top: port.top, bottom: open ? home.bottom : port.bottom };
    const movingDrawing = moving && !open ? flight.current?.drawing : null;
    const source = still ? null : movingDrawing ?? freeze(section, bounds, home, visible, !open, rectOf);
    // Detaching a CSS animation restarts its clock. Sample all painted values before touching the old layer.
    const paint = movingDrawing && [...movingDrawing.ghost.querySelectorAll<HTMLElement>(shelfParts)]
      .map(element => ({ element, value: shelfPaint(element) }));
    const shelfOpacity = paint?.find(({ element }) => element.matches('.catalog-space'))?.value[1];
    if (open && source) source.ghost.style.clipPath = `inset(0 0 ${Math.max(0, bounds.bottom - home.bottom)}px 0)`;
    const width = scrollport.clientWidth;
    const easing = getComputedStyle(section).getPropertyValue('--ease-scroll').trim(), feedback = readDurationMs('--motion-feedback');
    // Removing a focused subtree in the middle of a React commit otherwise flushes a partly replaced layout.
    if (document.activeElement instanceof HTMLElement && section.contains(document.activeElement)) document.activeElement.blur();
    flight.current?.cancel();
    pending.current?.stage?.layer.remove();
    if (movingDrawing) {
      movingDrawing.ghost.classList.remove('is-traveling');
      for (const { element, value } of paint ?? []) element.style.setProperty(...value);
    }
    const held = source && stage(source, port, width, cut, from, open);
    if (held) scrollport.append(held.layer);
    pending.current = { direction, id, from, cut, galleryX: home.x, galleryScroll: galleryScroll.current, port, easing, feedback, shelfOpacity, stage: held };
    return !still;
  }, [page]);

  useLayoutEffect(() => {
    const trip = pending.current;
    pending.current = null;
    const section = page.current, scrollport = section?.closest<HTMLElement>('.workspace-main');
    if (!trip || !section || !scrollport) return;
    const open = trip.direction === 'open';
    if (open ? scope.id !== trip.id : scope.kind !== 'catalog') { trip.stage?.layer.remove(); return; }
    const target = faceOf(section, trip.id);
    if (!target) { trip.stage?.layer.remove(); return; }
    const { port, from } = trip;
    const source = trip.stage?.source;
    if (open && trip.galleryScroll) scrollport.scrollTo({ top: 0, behavior: 'instant' });
    const rail = target.closest<HTMLElement>('.deck-neighbor-rail');
    const restoreFocus = () => {
      if (open && document.activeElement?.closest('.catalog-preview-slot')) return;
      const destination = open ? section.querySelector<HTMLElement>('.catalog-preview-slot:not([hidden]) .card-preview-title[tabindex]')
        ?? section.querySelector<HTMLElement>('.deck-open-toolbar .page-title') : target.querySelector<HTMLElement>('[data-deck-cover]');
      moveFocus(destination, { preventScroll: true, quiet: open });
    };
    const layer = trip.stage?.layer ?? null;
    const motions: Animation[] = [];
    const reveals: Animation[] = [];
    let showTiles!: () => void;
    const filled = new Promise<void>(resolve => { showTiles = resolve; });
    // 2026-11-28: the page under the stage takes no focus until it lands. An inert lock did the same, but releasing it
    // restyled every element of the open deck (about 1,900 at 216 cards) in the landing frame; the stage already takes
    // the pointer.
    const holdFocus = (event: FocusEvent) => { if (event.target instanceof HTMLElement) event.target.blur(); };
    let spacer: HTMLElement | null = null;
    const returningNeighbors: HTMLElement[] = [];
    let staged = Boolean(layer);
    let active = true;
    const unstage = () => {
      if (!staged) return;
      staged = false;
      if (spacer) {
        spacer.remove(); spacer = null;
        section.classList.remove('deck-transition-ghost', 'deck-transition-live', 'is-transition-returning');
        for (const key of ['left', 'top', 'width', 'transform-origin', '--deck-return-opacity']) section.style.removeProperty(key);
        for (const cover of returningNeighbors) {
          cover.classList.remove('is-transition-neighbor'); cover.style.removeProperty(faceOpacity);
        }
      }
      layer?.remove();
      section.removeEventListener('focusin', holdFocus);
      delete section.dataset.transitionPending;
    };
    const cancel = () => {
      if (!active) return;
      active = false; observer.disconnect(); showTiles();
      for (const animation of [...motions, ...reveals]) animation.cancel();
      unstage(); flight.current = null;
    };
    // 2026-11-26: observe the actual landing box after the browser's layout. Predict clamped scroll deltas
    // from those same bounds; setting scrollTop/Left and then measuring the new page would lay it out twice.
    const land = () => {
      observer.disconnect();
      if (!active) return;
      const box = target.getBoundingClientRect(), bounds = section.getBoundingClientRect();
      const railBox = rail?.getBoundingClientRect(), railTop = railBox?.top ?? port.top;
      const top = scrollport.scrollTop, left = rail?.scrollLeft ?? 0;
      let desiredTop = top;
      if (open && railTop < port.top) desiredTop += bounds.top - port.top;
      if (!open) desiredTop = trip.galleryScroll ?? (box.top < port.top || box.bottom > port.bottom ? top + box.top - port.top - 5 : top);
      const newTop = Math.min(scrollport.scrollHeight - scrollport.clientHeight, Math.max(0, Math.round(desiredTop)));
      const newLeft = rail ? Math.min(rail.scrollWidth - rail.clientWidth, Math.max(0, Math.round(left + box.left - trip.galleryX))) : left;
      const to = shifted(box, left - newLeft, top - newTop);
      const slice = open ? source : { ghost: section, page: shifted(bounds, 0, top - newTop), home: to };
      if (newTop !== top) scrollport.scrollTo({ top: newTop, behavior: 'instant' });
      if (rail && newLeft !== left) rail.scrollLeft = newLeft;
      if (!trip.stage || !layer || !slice) { cancel(); restoreFocus(); return; }
      const { light } = trip.stage;
      const { ghost } = slice;
      if (!open) {
        // 2026-11-26: the destination gallery already exists. Fly that surface, keeping its scroll extent
        // in flow; duplicating its contents here costs another style, layout and paint of the same row.
        spacer = document.createElement('div'); spacer.style.height = `${bounds.height}px`;
        section.before(spacer);
        // 2026-11-28: a hovered neighbor or an interrupted fade need not be at the resting shelf tint.
        // Only faces in the outgoing drawing have paint to carry back to the live gallery.
        for (const cover of trip.stage.source.ghost.querySelectorAll<HTMLElement>(shelfCovers)) {
          const opacity = cover.style.getPropertyValue(faceOpacity), id = cover.dataset.deckCover ?? cover.dataset.cardId;
          if (!id || !opacity || opacity === '1') continue;
          const item = faceOf(section, id);
          if (item) {
            item.style.setProperty(faceOpacity, opacity); item.classList.add('is-transition-neighbor');
            returningNeighbors.push(item);
          }
        }
        layer.replaceChildren(light);
        if (trip.shelfOpacity) section.style.setProperty('--deck-return-opacity', trip.shelfOpacity);
        section.classList.add('deck-transition-ghost', 'deck-transition-live', 'is-transition-returning');
        delete section.dataset.transitionPending;
        Object.assign(section.style, { left: `${slice.page.x}px`, top: `${slice.page.y}px`, width: `${bounds.width}px`, transformOrigin: `${box.x - bounds.x}px ${box.y - bounds.y}px` });
        flight.current!.live = slice;
      }
      const endCut = open ? Math.max(0, railTop + top - newTop - port.top) : 0;
      const shelfBottom = open && railBox ? Math.max(0, port.bottom - (railBox.bottom + top - newTop)) : null;
      const { travel, clipping, lighting, clip, timing, feedback, revealDelay } = fly(trip.stage, slice, from, to, trip.cut, endCut, shelfBottom, trip.easing, trip.feedback, open);
      const companions = [clipping, lighting];
      if (!open) companions.push(scrollport.animate(clip, timing));
      motions.push(travel, ...companions);
      motions.forEach(trackMotion);
      // 2026-11-28: use the first compositor-ready travel frame, not the layout frame that prepared it.
      // Replacing pending clip keyframes lets the compositor pick a new start and fall behind travel.
      const prepared = travel.ready.then(() => {
        const origin = Number(travel.startTime);
        if (active) for (const animation of companions) {
          if (animation.startTime !== origin) animation.startTime = origin;
        }
        return origin;
      });
      const revealed = Promise.all([filled, prepared]).then(([, origin]) => {
        if (!open || !active) return;
        (clipping.effect as KeyframeEffect).setKeyframes(clip);
        clipping.startTime = origin;
        // 2026-11-28: a late grid must get the whole fade, not the remainder of one spent under the stage. On time, the
        // fade shares the travel's clock; late, it begins with the first frame that draws it, because a start time taken
        // here is already a frame or more old when that frame is presented.
        const late = Number(document.timeline.currentTime) - revealDelay > origin;
        for (const reveal of revealBelowShelf(section, rail, feedback, revealDelay)) {
          if (late) reveal.currentTime = revealDelay; else reveal.startTime = origin;
          reveals.push(trackMotion(reveal));
        }
        return Promise.all(reveals.map(animation => animation.finished));
      });
      if (open) {
        delete section.dataset.transitionPending;
        depart(ghost, trip.id);
      }
      const handoff = () => {
        if (!active) return;
        if (open && rail) fadeInUncarried(rail, ghost, trip.feedback, trip.easing);
        unstage(); focusObserver.observe(target);
      };
      // A transition render can miss the nominal landing frame. Keep its opaque stage and its input
      // ownership until the grid has actually committed, even if all the animation clocks have finished.
      const landed = Promise.all([travel.finished, filled]).then(handoff);
      void Promise.all([landed, revealed, ...motions.map(animation => animation.finished)]).then(cancel, () => {});
    };
    const observer = new ResizeObserver(land);
    const focusObserver = new ResizeObserver(() => { focusObserver.disconnect(); restoreFocus(); });
    if (layer) {
      layer.onclick = event => {
        if (open && event.detail > 1) return;
        const box = faceOf(flight.current?.live?.ghost ?? layer, trip.id)?.getBoundingClientRect();
        if (box && event.clientX >= box.left && event.clientX <= box.right && event.clientY >= box.top && event.clientY <= box.bottom) onReverse(trip.id);
      };
      section.dataset.transitionPending = ''; section.addEventListener('focusin', holdFocus);
    }
    flight.current = { layer, drawing: open ? source : undefined, showTiles, cancel };
    if (layer) observer.observe(target);
    else land(); // With no moving layer the first visible layout is already the scrolled, focused destination.
    return () => { focusObserver.disconnect(); cancel(); };
  }, [scope, page]);
  useLayoutEffect(() => { if (!tilesReserved) flight.current?.showTiles(); }, [tilesReserved, scope]);
  // 2026-11-28: a grid filled in steps is whole in the commit of its last step, a frame before the reservation ends.
  const tilesFilled = useCallback(() => { flight.current?.showTiles(); }, []);
  useEffect(() => () => { pending.current?.stage?.layer.remove(); pending.current = null; }, []);
  return { capture, tilesFilled };
}
