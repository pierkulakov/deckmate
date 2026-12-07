import { useEffect, type RefObject } from 'react';
import { readDurationMs } from './motion.ts';

const field = 'input, textarea, select, [contenteditable]:not([contenteditable="false"]), [role="textbox"]';
const scrollKeys = new Set(['ArrowDown', 'ArrowUp', 'ArrowRight', 'ArrowLeft', 'PageDown', 'PageUp', 'Home', 'End', ' ']);
const backward = new Set(['ArrowUp', 'ArrowLeft', 'PageUp', 'Home']);

function reachesWorkspace(port: HTMLElement, target: Element, delta: number, horizontal: boolean) {
  function hasRoom(node: Element) {
    if (horizontal) return delta < 0 ? node.scrollLeft > 0 : node.scrollLeft < node.scrollWidth - node.clientWidth;
    return delta < 0 ? node.scrollTop > 0 : node.scrollTop < node.scrollHeight - node.clientHeight;
  }
  if (!delta || !hasRoom(port)) return false;
  for (let node: Element | null = target; node && node !== port; node = node.parentElement) {
    const style = getComputedStyle(node);
    const overflow = horizontal ? style.overflowX : style.overflowY;
    if (overflow !== 'auto' && overflow !== 'scroll') continue;
    if ((horizontal ? style.overscrollBehaviorX : style.overscrollBehaviorY) !== 'auto' || hasRoom(node)) return false;
  }
  return true;
}

export function useScrollQuiet(root: RefObject<HTMLElement | null>, enabled: boolean) {
  useEffect(() => {
    if (!enabled) return;
    const port = root.current?.closest<HTMLElement>('.workspace-main');
    if (!port) return;
    const fine = matchMedia('(hover: hover) and (pointer: fine)');
    let timer: number | undefined;
    let frame = 0;
    let duration: number;
    const clear = () => {
      if (timer === undefined) return;
      window.clearTimeout(timer);
      cancelAnimationFrame(frame);
      timer = undefined;
      port.removeAttribute('data-scrolling');
    };
    const extend = () => {
      window.clearTimeout(timer); cancelAnimationFrame(frame);
      // 2026-11-28: deliver queued wheel/scroll input before re-enabling hit testing after a busy frame.
      timer = window.setTimeout(() => { frame = requestAnimationFrame(clear); }, duration);
    };
    const quiet = (target: EventTarget | null, x: number, y: number) => {
      // A key reaches the field that has focus and a wheel step the field under the pointer; a field that only keeps
      // focus elsewhere, such as the deck search after a query, does not own the wheel over the tiles.
      if (!fine.matches || !(target instanceof Element) || target.closest(field)) return;
      if (!reachesWorkspace(port, target, y, false) && !reachesWorkspace(port, target, x, true)) return;
      if (timer === undefined) {
        duration = readDurationMs('--motion-feedback');
        port.setAttribute('data-scrolling', '');
      }
      extend();
    };
    const wheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.defaultPrevented) return;
      quiet(e.target, e.shiftKey ? e.deltaY || e.deltaX : e.deltaX, e.shiftKey ? 0 : e.deltaY);
    };
    const key = (e: KeyboardEvent) => {
      if (!scrollKeys.has(e.key) || e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
      if (!(e.target instanceof Element) || !port.contains(e.target) || (e.key === ' ' && e.target.closest('button, summary, [role="button"]'))) return;
      const step = backward.has(e.key) || (e.key === ' ' && e.shiftKey) ? -1 : 1;
      const across = e.key === 'ArrowLeft' || e.key === 'ArrowRight';
      quiet(e.target, across ? step : 0, across ? 0 : step);
    };
    // 2026-11-28: a press under a still pointer is hit-tested while the quiet tiles are out of it, so its click would
    // land on what lies behind them and open nothing. The press ends the quiet time, the release is hit-tested as
    // usual, and the click goes where a press and a release on those two spots belong: their nearest common ancestor.
    let pressed: Element | null = null;
    const press = (e: PointerEvent) => {
      pressed = null;
      if (timer === undefined) return;
      clear();
      if (e.button === 0) pressed = document.elementFromPoint(e.clientX, e.clientY);
    };
    const deliver = (e: MouseEvent) => {
      const from = pressed;
      pressed = null;
      if (!from?.isConnected || !e.isTrusted || !(e.target instanceof Node)) return;
      let intended = document.elementFromPoint(e.clientX, e.clientY);
      while (intended && !intended.contains(from)) intended = intended.parentElement;
      if (!intended || intended === e.target || !e.target.contains(intended)) return;
      e.stopImmediatePropagation();
      e.preventDefault();
      intended.dispatchEvent(new PointerEvent('click', e));
    };
    const listeners = new AbortController();
    const options = { passive: true, signal: listeners.signal };
    port.addEventListener('wheel', wheel, options);
    window.addEventListener('keydown', key, options);
    window.addEventListener('pointermove', clear, { ...options, capture: true });
    window.addEventListener('pointerdown', press, { ...options, capture: true });
    window.addEventListener('pointercancel', () => { pressed = null; }, { ...options, capture: true });
    window.addEventListener('click', deliver, { capture: true, signal: listeners.signal });
    // 2026-11-28: a page step can coast after keyup. A scroll alone never starts the timer, so
    // focus, filter anchoring and restored positions leave stationary clicks alone.
    port.addEventListener('scroll', () => { if (timer !== undefined) extend(); }, options);
    return () => { listeners.abort(); clear(); };
  }, [root, enabled]);
}
