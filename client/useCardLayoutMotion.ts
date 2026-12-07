import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import type { RefCallback } from 'react';
import { readMotionTokens } from './motion.ts';
import { trackMotion } from './running-motion.ts';
import './card-motion.css';

interface CardLayoutMotionOptions {
  /** Include the ordered IDs and group boundaries; use a stable primitive. */
  layoutKey: string | number;
  /** Change on navigation, source, or Cards/Table switches, not on sorting. */
  resetKey?: string | number;
  /** Suspend layout motion while the drag engine owns item positions. */
  dragging?: boolean;
  /** Preserve a sortable neighbor's unfinished slide when the drop commits its new layout. */
  settleDrag?: boolean;
}

interface CardPosition {
  element: HTMLElement;
  parent: HTMLElement | null;
  left: number;
  top: number;
  width: number;
  height: number;
  visible: boolean;
}

interface RunningMotion {
  element: HTMLElement;
  animation: Animation;
}

interface LayoutMotionController {
  update: (options: CardLayoutMotionOptions) => void;
  dispose: () => void;
}

/**
 * Put data-card-id on each stable, transform-free outer wrapper, with tilt on
 * its child. Flow elements that are not cards (group headings, an Add control) carry
 * data-layout-follow="<key>" and move with the cards instead of jumping over them. One common container lets a card move between keyed groups.
 * This animates committed layout changes; it does not implement drag ordering.
 */
export function useCardLayoutMotion<ElementType extends HTMLElement = HTMLDivElement>(
  options: CardLayoutMotionOptions,
): RefCallback<ElementType> {
  const [container, setContainer] = useState<ElementType | null>(null);
  const controller = useRef<LayoutMotionController | null>(null);
  const attach = useCallback((element: ElementType | null) => setContainer(element), []);

  useLayoutEffect(() => {
    if (!container) return;
    const active = createLayoutMotion(container);
    controller.current = active;
    return () => {
      active.dispose();
      if (controller.current === active) controller.current = null;
    };
  }, [container]);

  useLayoutEffect(() => {
    controller.current?.update(options);
  }, [container, options.layoutKey, options.resetKey, options.dragging, options.settleDrag]);

  return attach;
}

/**
 * Page layout position, blind to transforms and scrolling. 2026-11-05: container-relative offsets missed a row inserted
 * above the grid (a result count, a banner), and viewport offsets went stale when measured while an ancestor was moving
 * (the deck transition); the layout position is right in both cases. A painted scroll rebases before the next update; a
 * scroll made inside the layout being measured is carried into that update as drift.
 */
function layoutOffset(element: HTMLElement) {
  let left = 0;
  let top = 0;
  for (let node: Element | null = element; node instanceof HTMLElement; node = node.offsetParent) {
    left += node.offsetLeft;
    top += node.offsetTop;
  }
  return { left, top };
}

// 2026-11-18: headings and Add controls step out in place and jump only while invisible. Begin the last fade
// before the cards land, so the labels are readable at landing and never travel across the cards.
const followerHidden = .2;

function followerFrames(shown: number, easing: string, from?: string): Keyframe[] {
  const arrival = [{ offset: shown, opacity: 0, easing }, { offset: 1, opacity: 1 }];
  if (!from) return [{ offset: 0, opacity: 0 }, ...arrival];
  return [
    { offset: 0, transform: from, opacity: 1, easing },
    { offset: followerHidden, transform: from, opacity: 0 },
    { offset: followerHidden, transform: 'none', opacity: 0 },
    ...arrival.map(frame => ({ ...frame, transform: 'none' })),
  ];
}

function createLayoutMotion(container: HTMLElement): LayoutMotionController {
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const running = new Map<string, RunningMotion>();
  const originalRoot = container.getAttribute('data-card-motion-root');
  container.setAttribute('data-card-motion-root', '');
  let positions = new Map<string, CardPosition>();
  let previousKey: CardLayoutMotionOptions['layoutKey'];
  let previousReset: CardLayoutMotionOptions['resetKey'];
  let containerWidth = 0;
  let initialized = false;
  let disposed = false;
  let rebasePending = false;
  let fallbackFrame = 0;
  let captureOnRelease = false;
  // Cards that left the layout keep fading where they were while the others close the gap (2026-11-05).
  const leaving = new Map<HTMLElement, Animation>();
  let tokens: { move: ReturnType<typeof readMotionTokens>; feedback: ReturnType<typeof readMotionTokens> } | undefined;
  let measuredScroll = { left: 0, top: 0 };

  /** Total scroll of the container and every scroller around it: the distance between a layout position and its painted place. */
  function scrolled() {
    let left = 0;
    let top = 0;
    for (let node: Element | null = container; node; node = node.parentElement) {
      left += node.scrollLeft;
      top += node.scrollTop;
    }
    return { left, top };
  }

  function measure(visual = false) {
    const bounds = container.getBoundingClientRect();
    measuredScroll = scrolled();
    const origin = visual ? layoutOffset(container) : null;
    const next = new Map<string, CardPosition>();
    for (const element of container.querySelectorAll<HTMLElement>('[data-card-id], [data-layout-follow]')) {
      if (element.closest('[data-card-motion-root]') !== container) continue;
      const id = element.dataset.cardId ?? (element.dataset.layoutFollow ? 'follow:' + element.dataset.layoutFollow : undefined);
      const rect = element.getBoundingClientRect();
      if (!id || next.has(id) || rect.width === 0 || rect.height === 0) continue;
      next.set(id, {
        element,
        parent: element.parentElement,
        ...(origin ? { left: rect.left + origin.left - bounds.left, top: rect.top + origin.top - bounds.top } : layoutOffset(element)),
        width: rect.width,
        height: rect.height,
        visible: rect.bottom > 0 && rect.right > 0 && rect.top < window.innerHeight && rect.left < window.innerWidth,
      });
    }
    return { positions: next, bounds };
  }

  /** A removed card is copied back over its old place, out of flow and inert, and fades while the others close the gap. */
  function fadeOut(position: CardPosition, shift: { left: number; top: number }, timing: EffectTiming) {
    // 2026-11-09: a fixed table row loses its subgrid tracks and stacks cells over each other; only standalone tiles can leave as copies.
    if (position.element.tagName === 'TR') return;
    if (typeof position.element.animate !== 'function') return;
    const ghost = position.element.cloneNode(true) as HTMLElement;
    for (const element of [ghost, ...ghost.querySelectorAll<HTMLElement>('[data-card-id], [data-layout-follow], [id]')]) { element.removeAttribute('data-card-id'); element.removeAttribute('data-layout-follow'); element.removeAttribute('id'); }
    ghost.removeAttribute('data-card-layout-moving');
    ghost.setAttribute('aria-hidden', 'true');
    ghost.inert = true;
    Object.assign(ghost.style, {
      // Beneath the flow of its isolated motion root: cards and followers closing the gap pass over the fading copy.
      position: 'fixed', zIndex: '-1', margin: '0', pointerEvents: 'none', transform: 'none',
      left: position.left + shift.left + 'px', top: position.top + shift.top + 'px',
      width: position.width + 'px', height: position.height + 'px',
    });
    (position.parent?.isConnected ? position.parent : container).append(ghost);
    const animation = trackMotion(ghost.animate([{ opacity: 1 }, { opacity: 0 }], { ...timing, fill: 'forwards' }));
    leaving.set(ghost, animation);
    const remove = () => { leaving.delete(ghost); ghost.remove(); };
    animation.onfinish = remove;
    animation.oncancel = remove;
  }

  function stopMotion(motion: RunningMotion) {
    motion.animation.onfinish = null;
    motion.animation.oncancel = null;
    motion.animation.cancel();
    motion.element.removeAttribute('data-card-layout-moving');
  }

  function stopAll() {
    for (const motion of running.values()) stopMotion(motion);
    running.clear();
  }

  function clearLeaving() {
    // 2026-11-09: a scroll, drag or newer filter invalidates the fixed copies too, not only the moving live cards.
    for (const [ghost, animation] of leaving) {
      animation.onfinish = null;
      animation.oncancel = null;
      animation.cancel();
      ghost.remove();
    }
    leaving.clear();
  }

  function rebase() {
    rebasePending = false;
    baselineObserver?.disconnect();
    if (disposed || reducedMotion.matches) return;
    const arriving = container.closest('.deck-gallery:is(.deck-transition-live, [data-transition-pending])');
    if (arriving) {
      // 2026-11-26: fixed positioning changes the offset chain as well as the painted scale. Neither
      // a width correction nor a scroll snapshot in flight describes the gallery back in normal flow.
      rebasePending = true;
      landingObserver.observe(arriving, { attributes: true, attributeFilter: ['class', 'data-transition-pending'] });
      return;
    }
    const measured = measure();
    positions = measured.positions;
    containerWidth = measured.bounds.width;
  }

  // 2026-11-26: a new root or column needs a baseline, not a FLIP. Its first resize delivery comes
  // after natural layout; a rAF from a navigation commit could still force layout before that first paint.
  const baselineObserver = typeof ResizeObserver === 'function' ? new ResizeObserver(rebase) : null;
  const landingObserver = new MutationObserver(() => {
    if (container.closest('.deck-gallery:is(.deck-transition-live, [data-transition-pending])')) return;
    landingObserver.disconnect(); rebasePending = false; scheduleRebase();
  });

  function scheduleRebase() {
    stopAll();
    clearLeaving();
    // 2026-11-18: reduced motion needs no snapshots; rebase only on return to animated mode.
    if (reducedMotion.matches) {
      cancelAnimationFrame(fallbackFrame); baselineObserver?.disconnect(); landingObserver.disconnect(); rebasePending = false;
      positions.clear();
      return;
    }
    if (rebasePending) return;
    rebasePending = true;
    if (baselineObserver) baselineObserver.observe(container);
    else fallbackFrame = requestAnimationFrame(rebase);
  }

  function captureRelease(event: Event) {
    if (!captureOnRelease || reducedMotion.matches) return;
    if (event instanceof KeyboardEvent && !['Space', 'Enter'].includes(event.code)) return;
    // 2026-11-10: read before the drag engine clears its transforms and React commits the order. The same FLIP
    // then continues from the painted position, rather than replaying a full slide or snapping its remaining half.
    const measured = measure(true);
    positions = measured.positions;
    containerWidth = measured.bounds.width;
  }

  function animate(id: string, element: HTMLElement, keyframes: Keyframe[], timing: EffectTiming) {
    if (typeof element.animate !== 'function') return;
    element.setAttribute('data-card-layout-moving', '');
    const animation = trackMotion(element.animate(keyframes, { ...timing, fill: 'both' }));
    const motion = { element, animation };
    running.set(id, motion);
    const finish = () => {
      if (running.get(id) !== motion) return;
      running.delete(id);
      stopMotion(motion);
    };
    animation.onfinish = finish;
    animation.oncancel = finish;
  }

  function showFocusedFollower(event: FocusEvent) {
    // 2026-11-18: Tab can reach a live control during its fade; reveal it at the new position immediately.
    if (!(event.target instanceof Element)) return;
    const element = event.target.closest<HTMLElement>('[data-layout-follow][data-card-layout-moving]');
    if (!element) return;
    const id = 'follow:' + element.dataset.layoutFollow;
    const motion = running.get(id);
    if (motion?.element !== element) return;
    running.delete(id);
    stopMotion(motion);
  }

  function update(options: CardLayoutMotionOptions) {
    if (disposed) return;
    captureOnRelease = Boolean(options.dragging && options.settleDrag);
    const mayAnimate = initialized && previousKey !== options.layoutKey && previousReset === options.resetKey
      && !options.dragging && !reducedMotion.matches && !rebasePending;
    previousKey = options.layoutKey;
    previousReset = options.resetKey;
    initialized = true;
    // 2026-11-09: a commit that cannot animate (first layout, navigation, an open card, a drag) records its positions on
    // the next frame instead of forcing a layout inside the commit: opening a card paid ~35 ms (4x CPU) for a measurement
    // nothing used. A sort that lands before that frame is treated like one during a resize and does not animate.
    if (!mayAnimate) {
      scheduleRebase();
      return;
    }
    const previous = new Map(positions);
    const paintedScroll = measuredScroll;
    // Read every running offset before canceling: rapid sorts start where the
    // cards currently appear, not at the previous animation's destination.
    for (const [id, motion] of running) {
      const position = previous.get(id);
      if (!position || !motion.element.isConnected) continue;
      const transform = getComputedStyle(motion.element).transform;
      if (transform === 'none') continue;
      const matrix = new DOMMatrixReadOnly(transform);
      previous.set(id, { ...position, left: position.left + matrix.m41, top: position.top + matrix.m42 });
    }
    stopAll();
    clearLeaving();
    const next = measure();
    const shouldAnimate = Math.abs(next.bounds.width - containerWidth) < 1;
    positions = next.positions;
    containerWidth = next.bounds.width;
    if (!shouldAnimate) return;

    const { move, feedback } = tokens ??= { move: readMotionTokens('--motion-material'), feedback: readMotionTokens('--motion-feedback') };
    const followerTiming = { duration: move.duration, easing: 'linear' }; // Real-time offsets; only the visible segments ease.
    const followerShown = Math.max(followerHidden, 1 - feedback.duration / move.duration);
    const followerExit = { duration: move.duration * followerHidden, easing: feedback.easing };
    // Reads above, animation writes below; never alternate layout reads and
    // writes per card. Only visible, stable-size cards need spatial motion.
    // Layout to viewport for this frame, read once before the copies are written.
    const origin = layoutOffset(container);
    const { bounds } = next;
    // 2026-12-07: a row that appears above the grid makes scroll anchoring move the workspace inside this very layout,
    // before anything is painted. The previous positions were painted at the earlier offset; without the difference
    // every copy and every slide started that far from where its card had just been shown.
    const drift = { left: measuredScroll.left - paintedScroll.left, top: measuredScroll.top - paintedScroll.top };
    const shift = { left: bounds.left - origin.left + drift.left, top: bounds.top - origin.top + drift.top };
    for (const [id, position] of previous) {
      if (!next.positions.has(id) && position.visible && !position.element.isConnected) {
        fadeOut(position, shift, id.startsWith('follow:') ? followerExit : move);
      }
    }
    for (const [id, nextPosition] of next.positions) {
      const previousPosition = previous.get(id);
      const follower = id.startsWith('follow:');
      if (follower && nextPosition.element.matches(':focus-within, :active')) continue;
      if (!previousPosition) {
        if (!nextPosition.visible) continue;
        if (follower) animate(id, nextPosition.element, followerFrames(followerShown, feedback.easing), followerTiming);
        else animate(id, nextPosition.element, [{ opacity: .65 }, { opacity: 1 }], feedback);
        continue;
      }
      if (!previousPosition.visible && !nextPosition.visible) continue;
      if (Math.abs(previousPosition.width - nextPosition.width) > 1 || Math.abs(previousPosition.height - nextPosition.height) > 1) continue;
      const horizontal = previousPosition.left + drift.left - nextPosition.left;
      const vertical = previousPosition.top + drift.top - nextPosition.top;
      if (Math.abs(horizontal) < .5 && Math.abs(vertical) < .5) continue;
      // Do not fly cards through multiple screens after a large filter change.
      if (Math.abs(horizontal) > window.innerWidth || Math.abs(vertical) > window.innerHeight) continue;
      if (follower) {
        animate(id, nextPosition.element, followerFrames(followerShown, feedback.easing, `translate(${horizontal}px, ${vertical}px)`), followerTiming);
        continue;
      }
      animate(id, nextPosition.element, [
        { transform: `translate(${horizontal}px, ${vertical}px)` },
        { transform: 'translate(0px, 0px)' },
      ], move);
    }
  }

  const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(([entry]) => {
    if (!reducedMotion.matches && Math.abs(entry.borderBoxSize[0].inlineSize - containerWidth) >= 1) scheduleRebase();
  }) : null;
  observer?.observe(container);
  // 2026-11-05: virtual rows commit after the scroll callback; rebase on that commit, never animate windowing.
  const windowObserver = new MutationObserver(scheduleRebase);
  windowObserver.observe(container, { attributes: true, subtree: true, attributeFilter: ['data-card-window'] });
  // Page/ancestor scrolling must not replay a stale viewport position. Cancel
  // immediately and coalesce measurements; no per-frame animation polling.
  const onScroll = (event: Event) => {
    if (event.target !== document && !(event.target instanceof Element && event.target.contains(container))) return;
    // 2026-12-07: the scroll event arrives a frame after the scroll. Scroll anchoring moves the workspace inside the very
    // layout a filter commit measures, and its late event canceled the fading copies and slides that measurement had just
    // started. Only an offset the measured positions do not include makes them stale.
    const now = scrolled();
    if (now.left !== measuredScroll.left || now.top !== measuredScroll.top) scheduleRebase();
  };
  window.addEventListener('scroll', onScroll, true);
  window.addEventListener('resize', scheduleRebase);
  window.addEventListener('pointerup', captureRelease, true);
  window.addEventListener('keydown', captureRelease, true);
  container.addEventListener('focusin', showFocusedFollower);
  reducedMotion.addEventListener('change', scheduleRebase);

  return {
    update,
    dispose() {
      disposed = true;
      stopAll();
      clearLeaving();
      cancelAnimationFrame(fallbackFrame); baselineObserver?.disconnect();
      landingObserver.disconnect();
      observer?.disconnect();
      windowObserver.disconnect();
      window.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('resize', scheduleRebase);
      window.removeEventListener('pointerup', captureRelease, true);
      window.removeEventListener('keydown', captureRelease, true);
      container.removeEventListener('focusin', showFocusedFollower);
      reducedMotion.removeEventListener('change', scheduleRebase);
      if (originalRoot === null) container.removeAttribute('data-card-motion-root');
      else container.setAttribute('data-card-motion-root', originalRoot);
      positions.clear();
    },
  };
}
