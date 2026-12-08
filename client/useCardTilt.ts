import { useEffect, useRef, type PointerEvent } from 'react';

// 2026-11-08: one rigid ribbon of metal moves across a tile's bands:
// it sweeps in once on enter, follows the tilt while hovered — against the pointer horizontally, with it vertically —
// and sweeps out on leave. The ribbon's hot cut is measured in band widths at the tile's mid-height; the numbers are
// tuned for the motion, and card-material.css mirrors RIBBON_REST as --glare-rest.
const RIBBON_REST = 1.39;
const RIBBON_CENTER = 0.377;
const RIBBON_PER_ACROSS = -0.522;
const RIBBON_PER_DOWN = 0.485;
// Each 33 ms closes 35% of the remaining distance: an exponential follow with a 77 ms time constant.
const RIBBON_FOLLOW_MS = 77;
const RIBBON_SETTLED = 0.0005;

const motionQuery = '(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)';
let media: MediaQueryList | undefined;
const movingMaterial = () => media ??= window.matchMedia(motionQuery);

type Sample = { target: HTMLElement; clientX: number; clientY: number };

// 2026-11-26: the pointer can cross several settling cards in one frame. Read all wrappers before writing any glare.
const nextPaints = new Map<object, () => (time: number) => void>();
let materialFrame = 0;
function flushMaterial(time: number) {
  materialFrame = 0;
  const reads = [...nextPaints.values()]; nextPaints.clear();
  const paints = reads.map(read => read());
  for (const paint of paints) paint(time);
}
function forget(key: object) {
  nextPaints.delete(key);
  if (!nextPaints.size && materialFrame) { cancelAnimationFrame(materialFrame); materialFrame = 0; }
}

export function useCardTilt<Element extends HTMLElement>(maximum: number, disabled = false) {
  const element = useRef<Element>(null);
  const sample = useRef<Sample | null>(null);
  const pointer = useRef({ hovered: false, x: 0.5, y: 0.5 });
  const ribbon = useRef({ shift: RIBBON_REST, time: 0 });

  function rest() {
    forget(ribbon);
    sample.current = null;
    pointer.current = { hovered: false, x: 0.5, y: 0.5 };
    ribbon.current = { shift: RIBBON_REST, time: 0 };
    const style = element.current?.style;
    if (!style) return;
    if (maximum) {
      style.setProperty('--tilt-x', '0deg');
      style.setProperty('--tilt-y', '0deg');
    }
    for (const key of ['--glare-x', '--glare-y', '--glare-u', '--glare-v', '--glare-opacity', '--glare-shift']) style.removeProperty(key);
  }

  function paint(time: number, next: Sample | null, rect: DOMRect | undefined) {
    const node = element.current;
    if (!node) return;
    const { style } = node;
    // 2026-11-18: several events can arrive before one paint. Read the untilted wrapper once; settling the ribbon
    // then needs only its shift, not another layout read or another write to the foil and tilt.
    if (next) {
      sample.current = null;
      if (!rect?.width || !rect.height) { rest(); return; }
      const x = Math.min(1, Math.max(0, (next.clientX - rect.left) / rect.width));
      const y = Math.min(1, Math.max(0, (next.clientY - rect.top) / rect.height));
      pointer.current = { hovered: true, x, y };
      if (maximum) {
        style.setProperty('--tilt-x', `${(0.5 - y) * maximum * 2}deg`);
        style.setProperty('--tilt-y', `${(x - 0.5) * maximum * 2}deg`);
      }
      const foil = node.matches('.is-family-done, [data-family-done]');
      const review = node.classList.contains('deck-state-review');
      if (!maximum || foil || review) {
        style.setProperty('--glare-x', `${x * 100}%`);
        style.setProperty('--glare-opacity', '1');
      }
      if (maximum && (foil || review)) style.setProperty('--glare-y', `${y * 100}%`);
      if (foil) {
        style.setProperty('--glare-u', x.toFixed(4));
        style.setProperty('--glare-v', y.toFixed(4));
      }
    }
    const { hovered, x, y } = pointer.current;
    if (maximum) {
      const state = ribbon.current;
      const target = hovered ? RIBBON_CENTER + RIBBON_PER_ACROSS * (x - 0.5) + RIBBON_PER_DOWN * (y - 0.5) : RIBBON_REST;
      const elapsed = state.time ? Math.min(100, time - state.time) : 1000 / 60;
      state.shift += (target - state.shift) * (1 - Math.exp(-elapsed / RIBBON_FOLLOW_MS));
      const moving = Math.abs(target - state.shift) > RIBBON_SETTLED;
      if (!moving) state.shift = target;
      state.time = moving ? time : 0;
      style.setProperty('--glare-shift', state.shift.toFixed(4));
      if (moving) schedule();
    }
  }
  function schedule() {
    nextPaints.set(ribbon, () => {
      const next = sample.current;
      // 2026-11-26: only a pointer sample needs the wrapper's box. A ribbon settling after leave writes its shift
      // alone, so it never forces layout inside the gesture that follows the leave.
      const rect = next?.target.getBoundingClientRect();
      return time => paint(time, next, rect);
    });
    if (!materialFrame) materialFrame = requestAnimationFrame(flushMaterial);
  }
  function reset() {
    sample.current = null;
    if (!pointer.current.hovered) return;
    pointer.current.hovered = false;
    const style = element.current?.style;
    // 2026-11-18: on ordinary leave the glow fades at its last position. A disabled surface or a change of input
    // preference must instead forget that position even if the pointer never moves again.
    style?.setProperty('--glare-opacity', '0');
    if (maximum) {
      style?.setProperty('--tilt-x', '0deg');
      style?.setProperty('--tilt-y', '0deg');
      schedule();
    }
  }
  useEffect(() => {
    const query = movingMaterial();
    const change = () => { if (!query.matches) rest(); };
    query.addEventListener('change', change);
    return () => { query.removeEventListener('change', change); forget(ribbon); };
  }, [maximum]);
  useEffect(() => { if (disabled) rest(); }, [disabled]);
  function tilt(event: PointerEvent<HTMLElement>) {
    if (disabled || !movingMaterial().matches) return;
    if (event.pointerType === 'touch') { if (pointer.current.hovered || nextPaints.has(ribbon)) rest(); return; }
    sample.current = { target: event.currentTarget, clientX: event.clientX, clientY: event.clientY };
    schedule();
  }
  return { element, tilt, reset };
}
