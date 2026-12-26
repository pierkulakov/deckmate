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
  /**
   * Change when a panel opens or closes beside the cards and gives them another width. In answer to that press the
   * cards travel to their new places, where a width that changes by itself (a window or panel being resized) only
   * rebases.
   */
  reflowKey?: string | number;
  /** Called in the commit of a reflow, before anything is read: what lays the cards out takes their new width now. */
  prepareReflow?: () => void;
  /**
   * Called once a reflow is laid out, before its positions are read, with whether the cards did get another width.
   * A scroll made here is part of the reflow: the cards still start where they were last painted.
   */
  settleReflow?: (rewrapped: boolean) => void;
  /** Suspend layout motion while the drag engine owns item positions. */
  dragging?: boolean;
  /** Preserve a sortable neighbor's unfinished slide when the drop commits its new layout. */
  settleDrag?: boolean;
}

interface CardPosition {
  element: HTMLElement;
  parent: HTMLElement | null;
  /** The lane the element lies in, when lanes are marked. */
  group?: string;
  left: number;
  top: number;
  /** Where it was drawn in the window when it was measured. */
  x: number;
  y: number;
  width: number;
  height: number;
  visible: boolean;
}

const inWindow = (x: number, y: number, width: number, height: number) => y + height > 0 && x + width > 0 && y < window.innerHeight && x < window.innerWidth;

interface RunningMotion {
  element: HTMLElement;
  animation: Animation;
}

type Offset = { left: number; top: number };
const still: Offset = { left: 0, top: 0 };

interface LayoutMotionController {
  update: (options: CardLayoutMotionOptions) => void;
  dispose: () => void;
}

/**
 * Put data-card-id on each stable, transform-free outer wrapper, with tilt on
 * its child. Flow elements that are not cards (group headings, an Add control) carry
 * data-layout-follow="<key>" and move with the cards instead of jumping over them. One common container lets a card move between keyed groups.
 * A lane of cards carries data-layout-group="<key>": in a reflow it travels as one piece, with its heading.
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
  }, [container, options.layoutKey, options.resetKey, options.reflowKey, options.dragging, options.settleDrag]);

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
  let previousReflow: CardLayoutMotionOptions['reflowKey'];
  let containerWidth = 0;
  let initialized = false;
  let disposed = false;
  let rebasePending = false;
  // 2026-12-07: a baseline that waits only for rows a grid has drawn or dropped still says where every other card lies,
  // and a reflow may travel from it. A grid trims its rows a moment after a travel; without this a card closed in that
  // frame would find the baseline waiting and its cards would jump. A baseline that waits for a scroll, a resize or a
  // first layout says nothing yet.
  let rowsOnly = false;
  let fallbackFrame = 0;
  let captureOnRelease = false;
  // Where the container itself lay when the positions were read: a reflow moves it along with its cards.
  let rootOffset = still;
  // While the cards of a reflow travel, the rows the grids go on drawing are part of it and must not cancel it.
  let landing = 0;
  let landingQueued = false;
  let reflowEnds = 0;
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
    const root = layoutOffset(container);
    const origin = visual ? root : null;
    const next = new Map<string, CardPosition>();
    for (const element of container.querySelectorAll<HTMLElement>('[data-card-id], [data-layout-follow], [data-layout-group]')) {
      if (element.closest('[data-card-motion-root]') !== container) continue;
      const { cardId, layoutFollow, layoutGroup } = element.dataset;
      let id = cardId;
      if (!id && layoutFollow) id = 'follow:' + layoutFollow;
      if (!id && layoutGroup) id = 'group:' + layoutGroup;
      const rect = element.getBoundingClientRect();
      if (!id || next.has(id) || rect.width === 0 || rect.height === 0) continue;
      const group = element.parentElement?.closest<HTMLElement>('[data-layout-group]')?.dataset.layoutGroup;
      next.set(id, {
        element,
        parent: element.parentElement,
        group: group ? 'group:' + group : undefined,
        ...(origin ? { left: rect.left + origin.left - bounds.left, top: rect.top + origin.top - bounds.top } : layoutOffset(element)),
        x: rect.left,
        y: rect.top,
        width: rect.width,
        height: rect.height,
        visible: inWindow(rect.left, rect.top, rect.width, rect.height),
      });
    }
    return { positions: next, bounds, root };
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
    // The container has arrived or stopped on its way: nothing reaches past the page's edge any more.
    if (motion.element === container) container.parentElement?.removeAttribute('data-card-reflow');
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
    rowsOnly = false;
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
    const arrived = performance.now() < reflowEnds ? [...measured.positions].filter(([id]) => !id.startsWith('group:') && !positions.has(id)) : [];
    positions = measured.positions;
    containerWidth = measured.bounds.width;
    rootOffset = measured.root;
    for (const [, { element }] of arrived) fadeIn(element);
  }

  /**
   * 2026-12-24: a card drawn while the others travel has no place to come from and rides its lane. It fades in as a new
   * card does; at full strength it stood among the travelling cards from one frame to the next. The fade is no part of
   * the travel: a press that turns the cards back, a scroll or the end of the travel lets it finish. A card still out of
   * view fades as well, because its lane may carry it in before the frame is painted.
   */
  function fadeIn(element: HTMLElement) {
    if (tokens && typeof element.animate === 'function') trackMotion(element.animate([{ opacity: 0 }, { opacity: 1 }], tokens.feedback));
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
    rowsOnly = false;
    reflowEnds = 0;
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
    rootOffset = measured.root;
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

  /**
   * 2026-12-07: a reflow gives the cards another width in the commit that opens or closes a panel beside them. It lands
   * in the task of that commit, once the grids have drawn their rows for the new width and before the browser first
   * lays the frame out. The first picture painted after the press already has every card where it was, and the layout
   * with the cards at their new places before they began to travel is never shown or measured as a shift.
   */
  function land(settle: CardLayoutMotionOptions['settleReflow'], animate: boolean) {
    landingQueued = false;
    const { width } = container.getBoundingClientRect();
    const rewrapped = Math.abs(width - containerWidth) >= 1;
    // A travel that is still under way stops here, so the held row is put back in the layout as it stands.
    const halted = haltMotion();
    settle?.(rewrapped);
    // With the same width the panel only took the place of another one and no card has anywhere to travel.
    // The width is kept for the next press, which can come before the observer delivers it.
    if (!rewrapped || !animate) { containerWidth = width; scheduleRebase(); return; }
    travel(true, halted);
    // The rows the grids drew for the new width have just been read.
    windowObserver.takeRecords();
  }

  function update(options: CardLayoutMotionOptions) {
    if (disposed) return;
    captureOnRelease = Boolean(options.dragging && options.settleDrag);
    const steady = initialized && previousReset === options.resetKey && !options.dragging;
    const reflow = steady && previousReflow !== options.reflowKey;
    // 2026-12-24: a width that changes together with the view carries nothing over. What was held for it is let go here,
    // or the next change of width would answer for it.
    if (!reflow && previousReflow !== options.reflowKey) options.settleReflow?.(false);
    const mayAnimate = steady && previousKey !== options.layoutKey && !reducedMotion.matches && !rebasePending;
    previousKey = options.layoutKey;
    previousReset = options.resetKey;
    previousReflow = options.reflowKey;
    initialized = true;
    if (reflow) {
      options.prepareReflow?.();
      // A baseline that is still to be read cannot say where the cards were, unless rows are all it waits for; the held
      // row is still put back.
      const animate = (!rebasePending || rowsOnly) && !reducedMotion.matches;
      const settle = options.settleReflow;
      const turn = ++landing;
      landingQueued = true;
      queueMicrotask(() => { if (turn === landing && !disposed) land(settle, animate); });
      return;
    }
    // 2026-11-09: a commit that cannot animate (first layout, navigation, a drag) records its positions on the next
    // frame instead of forcing a layout inside the commit: opening a card paid ~35 ms (4x CPU) for a measurement
    // nothing used. A sort that lands before that frame is treated like one during a resize and does not animate.
    if (!mayAnimate) {
      scheduleRebase();
      return;
    }
    travel(false);
  }

  /**
   * Stops the running motion and returns how far from its place each moving element was drawn: rapid sorts and
   * reflows start where the cards currently appear, not at the previous animation's destination.
   */
  function haltMotion(): Map<string, Offset> {
    const offsets = new Map<string, Offset>();
    for (const [id, motion] of running) {
      if (!motion.element.isConnected) continue;
      const style = getComputedStyle(motion.element);
      let left = 0, top = 0;
      if (style.transform !== 'none') { const matrix = new DOMMatrixReadOnly(style.transform); left += matrix.m41; top += matrix.m42; }
      if (style.translate && style.translate !== 'none') { const [x, y = '0'] = style.translate.split(' '); left += parseFloat(x); top += parseFloat(y); }
      if (left || top) offsets.set(id, { left, top });
    }
    stopAll();
    clearLeaving();
    return offsets;
  }

  /** Carries every card from where it was on the screen to where the committed layout puts it. */
  function travel(reflow: boolean, halted = haltMotion()) {
    const previous = new Map(positions);
    const paintedScroll = measuredScroll;
    let previousRoot = rootOffset;
    if (halted.size) {
      // What lies in a travelling lane or container was drawn at its own offset plus theirs.
      const root = halted.get('root') ?? still;
      previousRoot = { left: rootOffset.left + root.left, top: rootOffset.top + root.top };
      for (const [id, position] of previous) {
        const own = halted.get(id) ?? still;
        const lane = (!id.startsWith('group:') && position.group && halted.get(position.group)) || still;
        const left = own.left + lane.left + root.left, top = own.top + lane.top + root.top;
        if (left || top) previous.set(id, { ...position, left: position.left + left, top: position.top + top });
      }
    }
    const next = measure();
    // A width that changed by itself moves nothing on purpose; a reflow changed it in answer to a press.
    const shouldAnimate = reflow || Math.abs(next.bounds.width - containerWidth) < 1;
    positions = next.positions;
    containerWidth = next.bounds.width;
    rootOffset = next.root;
    if (!shouldAnimate) return;

    const { move, feedback } = tokens ??= { move: readMotionTokens('--motion-material'), feedback: readMotionTokens('--motion-feedback') };
    // Layout to viewport for this frame, as read with the positions.
    const { bounds } = next;
    // 2026-12-07: a row that appears above the grid makes scroll anchoring move the workspace inside this very layout,
    // before anything is painted, and a reflow scrolls to keep a row in place. The previous positions were painted at
    // the earlier offset; without the difference every copy and every slide started that far from where its card had
    // just been shown.
    const drift = { left: measuredScroll.left - paintedScroll.left, top: measuredScroll.top - paintedScroll.top };
    const shift = { left: bounds.left - next.root.left + drift.left, top: bounds.top - next.root.top + drift.top };
    // 2026-12-07: whether a card was in view is asked of where it was drawn. The flag read with its position can be a
    // travel behind: positions read while the cards travel are those of the layout, and their flags those of the flight.
    const wasVisible = (position: CardPosition) => inWindow(position.left + shift.left, position.top + shift.top, position.width, position.height);
    // 2026-12-07: a reflow moves the container and its lanes as well as the cards. Each travels as one piece and what
    // lies inside it travels only the rest of its own way, so a lane arrives with its heading and everything in view
    // is where it was when the travel begins. `pieces` holds how far from its place each lane is first drawn.
    const pieces = new Map<string, Offset>();
    let rootTravel = still;
    // What does not travel by itself rides its lane or the container and is drawn away from its place while they
    // travel. A lane or a card out of view at both ends that this would bring into view stays at its own place instead:
    // past the pinned header, where the container starts a scroll's length away, the rows just above the view rode
    // through it.
    const carriedIntoView = (position: CardPosition, by: Offset) => Boolean(by.left || by.top)
      && inWindow(position.x + by.left, position.y + by.top, position.width, position.height);
    if (reflow) {
      // The grids go on filling in for as long (VirtualCardGrid), on a slow processor past the landing.
      reflowEnds = performance.now() + move.duration + feedback.duration;
      rootTravel = { left: previousRoot.left + drift.left - next.root.left, top: previousRoot.top + drift.top - next.root.top };
      const slide = (id: string, element: HTMLElement, left: number, top: number) => {
        if (Math.abs(left) < .5 && Math.abs(top) < .5) return;
        animate(id, element, [{ translate: `${left}px ${top}px` }, { translate: '0px 0px' }], move);
      };
      slide('root', container, rootTravel.left, rootTravel.top);
      // A container that starts to the right of its place reaches past the page's edge until it arrives. Its parent
      // clips that for the length of the travel (card-motion.css), or the page would gain a scrollbar for it.
      if (running.has('root')) container.parentElement?.setAttribute('data-card-reflow', '');
      for (const [id, position] of next.positions) {
        const before = id.startsWith('group:') ? previous.get(id) : undefined;
        if (!before) continue;
        const seen = wasVisible(before) || position.visible;
        if (!seen && !carriedIntoView(position, rootTravel)) { pieces.set(id, rootTravel); continue; }
        const start = seen ? { left: before.left + drift.left - position.left, top: before.top + drift.top - position.top } : still;
        pieces.set(id, start);
        slide(id, position.element, start.left - rootTravel.left, start.top - rootTravel.top);
      }
    }
    const followerTiming = { duration: move.duration, easing: 'linear' }; // Real-time offsets; only the visible segments ease.
    const followerShown = Math.max(followerHidden, 1 - feedback.duration / move.duration);
    const followerExit = { duration: move.duration * followerHidden, easing: feedback.easing };
    // Reads above, animation writes below; never alternate layout reads and
    // writes per card. Only visible, stable-size cards need spatial motion.
    // 2026-12-25: a fading copy is placed in the window, and in a reflow its lane and container are on their way
    // themselves and would carry it along. Cards that leave together with the change of width are gone at once.
    if (!reflow) for (const [id, position] of previous) {
      if (id.startsWith('group:')) continue;
      if (!next.positions.has(id) && wasVisible(position) && !position.element.isConnected) {
        fadeOut(position, shift, id.startsWith('follow:') ? followerExit : move);
      }
    }
    for (const [id, nextPosition] of next.positions) {
      if (id.startsWith('group:')) continue;
      const previousPosition = previous.get(id);
      const follower = id.startsWith('follow:');
      if (follower && nextPosition.element.matches(':focus-within, :active')) continue;
      if (!previousPosition) {
        if (!nextPosition.visible) continue;
        if (follower) animate(id, nextPosition.element, followerFrames(followerShown, feedback.easing), followerTiming);
        else animate(id, nextPosition.element, [{ opacity: .65 }, { opacity: 1 }], feedback);
        continue;
      }
      const piece = reflow ? (nextPosition.group && pieces.get(nextPosition.group)) || rootTravel : still;
      // Where the card was on the screen, from its new place. Only visible, stable-size cards fly, and none through
      // multiple screens after a large filter change; the rest are at their new place at once.
      const from = { left: previousPosition.left + drift.left - nextPosition.left, top: previousPosition.top + drift.top - nextPosition.top };
      const flies = (wasVisible(previousPosition) || nextPosition.visible)
        && Math.abs(previousPosition.width - nextPosition.width) <= 1 && Math.abs(previousPosition.height - nextPosition.height) <= 1
        && Math.abs(from.left) <= window.innerWidth && Math.abs(from.top) <= window.innerHeight;
      if (!flies && (follower || !(nextPosition.visible || carriedIntoView(nextPosition, piece)))) continue;
      const start = flies ? from : still;
      const horizontal = start.left - piece.left;
      const vertical = start.top - piece.top;
      if (Math.abs(horizontal) < .5 && Math.abs(vertical) < .5) continue;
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
    const width = entry.borderBoxSize[0].inlineSize;
    // With reduced motion no baseline is read, but a reflow still asks whether the cards got another width.
    if (reducedMotion.matches) containerWidth = width;
    else if (Math.abs(width - containerWidth) >= 1) scheduleRebase();
  }) : null;
  observer?.observe(container);
  // 2026-11-05: virtual rows commit after the scroll callback; rebase on that commit, never animate windowing.
  // 2026-12-07: while the cards of a reflow travel, a grid that goes on filling in adds to the baseline without
  // stopping them.
  const windowObserver = new MutationObserver(() => {
    // A reflow about to land reads these rows itself, and first where the cards it interrupts were drawn.
    if (landingQueued) return;
    const rows = rowsOnly || !rebasePending;
    if (performance.now() >= reflowEnds) scheduleRebase();
    else if (!rebasePending && !reducedMotion.matches) {
      rebasePending = true;
      if (baselineObserver) baselineObserver.observe(container);
      else fallbackFrame = requestAnimationFrame(rebase);
    }
    rowsOnly = rows && rebasePending;
  });
  windowObserver.observe(container, { attributes: true, subtree: true, attributeFilter: ['data-card-window'] });
  // Page/ancestor scrolling must not replay a stale viewport position. Cancel
  // immediately and coalesce measurements; no per-frame animation polling.
  const onScroll = (event: Event) => {
    if (event.target !== document && !(event.target instanceof Element && event.target.contains(container))) return;
    // 2026-12-07: the scroll event arrives a frame after the scroll. Scroll anchoring moves the workspace inside the very
    // layout a filter commit measures, and its late event canceled the fading copies and slides that measurement had just
    // started. Only an offset the measured positions do not include makes them stale. The scroll that keeps a row in
    // place through a reflow, and the one that returns focus to a tile just before it, are read with its positions too.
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
