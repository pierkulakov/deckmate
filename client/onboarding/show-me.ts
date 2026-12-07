// 2026-11-05: «Show me» points at the element a quest teaches. The Level panel calls this after switching the tab;
// the helper waits a frame for the new view to land, then scrolls to the element and rings it for ~1.6 s.
// A quest whose action needs, say, an open card lists the first-step elements after the action element in the same
// selector, so the ring lands on the nearest place to start. Parts are tried left to right: the first part with a
// painted element wins, which a plain querySelector on the whole list would not give (it returns document order).

const ringClass = 'show-me-ring';
const ringMs = 1600;
/** How long to wait for the element: a lazily loaded view (Vision) needs more than one frame. */
const appearMs = 5000;
let ringTimer = 0;

/** Painted and not faded out: a tile checkbox that waits for hover must not steal the ring from the card face. */
function shown(element: HTMLElement): boolean {
  if (element.getClientRects().length === 0) return false;
  const style = getComputedStyle(element);
  return style.visibility !== 'hidden' && Number(style.opacity) > 0.05;
}

function actionFor(element: HTMLElement): HTMLElement | null {
  const selector = 'button:not(:disabled), a[href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])';
  if (element.matches(selector)) return element;
  return [...element.querySelectorAll<HTMLElement>(selector)].find(shown) ?? null;
}

/** The first element of one selector part that paints somewhere; hidden matches give way to later parts. */
function firstShown(part: string): HTMLElement | null {
  return [...document.querySelectorAll<HTMLElement>(part)].find(element => !element.closest('.catalog-cover-skeleton') && shown(element) && actionFor(element) !== null) ?? null;
}

/** Wait for the destination after navigation; return it so the caller can reveal and focus it. */
export function findQuestTarget(selector: string, signal: AbortSignal): Promise<HTMLElement | null> {
  const deadline = performance.now() + appearMs;
  return new Promise(resolve => {
    function attempt() {
      if (signal.aborted) { resolve(null); return; }
      const element = selector.split(',').map(part => firstShown(part.trim())).find(Boolean) ?? null;
      if (element || performance.now() >= deadline) { resolve(element); return; }
      requestAnimationFrame(attempt);
    }
    requestAnimationFrame(attempt);
  });
}

/** Whether a layer along the window's right edge would lie over the target once it is scrolled into view. The top bar
 *  stays clear of such a layer; anything else that reaches past the layer's left edge ends up under it. A target
 *  scrolled off to the left comes back to the left edge of its scrollport, so there its width decides: beside a layer
 *  as wide as the window nothing fits. */
export function questTargetUnder(layer: Element, element: HTMLElement): boolean {
  const destination = actionFor(element) ?? element;
  if (destination.closest('.global-topbar')) return false;
  const box = destination.getBoundingClientRect();
  return (box.left < 0 ? box.width : box.right) > layer.getBoundingClientRect().left;
}

export function showQuestTarget(element: HTMLElement): void {
  document.querySelectorAll('.' + ringClass).forEach(element => element.classList.remove(ringClass));
  window.clearTimeout(ringTimer);
  const destination = actionFor(element);
  if (!destination) return;
  // 2026-11-26: the page scrolls instantly by default; this one scroll is meant to be followed by eye.
  destination.scrollIntoView({ block: 'nearest', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
  destination.focus({ preventScroll: true });
  destination.classList.add(ringClass);
  ringTimer = window.setTimeout(() => destination.classList.remove(ringClass), ringMs);
}
