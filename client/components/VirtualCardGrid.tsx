import { useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import type { CatalogCard } from '../../src/catalog-contracts.ts';
import { readDurationMs } from '../motion.ts';

interface VirtualCardGridProps {
  cards: CatalogCard[];
  enabled: boolean;
  pinnedIds: readonly string[];
  /** While set, only this many leading cells are drawn; the rest are reserved (see drawn) and reported through onReserved. */
  fill?: number;
  onReserved?: () => void;
  children: (card: CatalogCard, reserved: boolean) => ReactNode;
}

interface GridMetrics {
  columns: number;
  tileWidth: number;
  tileHeight: number;
  columnWidth: number;
  rowHeight: number;
  insetLeft: number;
  insetTop: number;
  bottomInset: number;
}

interface GridWindow extends GridMetrics {
  start: number;
  end: number;
  interactionIds: string[];
}

interface RegisteredGrid extends GridMetrics { cards: CatalogCard[] }
const virtualGrids = new WeakMap<HTMLElement, RegisteredGrid>();

interface VirtualCardNavigationEntry {
  cardId: string;
  rectangle: { left: number; top: number; width: number; height: number };
}

/** 2026-11-05: keyboard geometry includes unmounted cards without a layout read for every card. */
export function virtualCardNavigationEntries(root: HTMLElement): VirtualCardNavigationEntry[] {
  const grids = [...root.querySelectorAll<HTMLElement>('[data-virtual-card-grid]')];
  if (root.matches('[data-virtual-card-grid]')) grids.unshift(root);
  return grids.flatMap(grid => {
    const registered = virtualGrids.get(grid);
    const bounds = grid.getBoundingClientRect();
    if (!registered || bounds.width === 0 || bounds.height === 0) return [];
    return registered.cards.map((card, index) => ({
      cardId: card.id,
      rectangle: {
        left: bounds.left + registered.insetLeft + index % registered.columns * registered.columnWidth,
        top: bounds.top + registered.insetTop + Math.floor(index / registered.columns) * registered.rowHeight,
        width: registered.tileWidth,
        height: registered.tileHeight,
      },
    }));
  });
}

function cssPixels(value: string, fallback = 0): number {
  const parsed = Number.parseFloat(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function gridMetrics(grid: HTMLElement): GridMetrics {
  const style = getComputedStyle(grid);
  const columnGap = cssPixels(style.columnGap);
  const rowGap = cssPixels(style.rowGap);
  const tracks = style.gridTemplateColumns.split(/\s+/u).map(track => Number.parseFloat(track)).filter(Number.isFinite);
  const tileWidth = tracks[0] ?? cssPixels(style.getPropertyValue('--tile-width'));
  const tileHeight = cssPixels(style.getPropertyValue('--tile-height'));
  const contentWidth = grid.clientWidth - cssPixels(style.paddingLeft) - cssPixels(style.paddingRight);
  const columns = Math.max(1, Math.floor((contentWidth + columnGap + .5) / (tileWidth + columnGap)));
  return { columns, tileWidth, tileHeight, columnWidth: tileWidth + columnGap, rowHeight: tileHeight + rowGap,
    insetLeft: cssPixels(style.borderLeftWidth) + cssPixels(style.paddingLeft),
    insetTop: cssPixels(style.borderTopWidth) + cssPixels(style.paddingTop),
    bottomInset: cssPixels(style.borderBottomWidth) + cssPixels(style.paddingBottom) };
}

type Clip = { top: number; bottom: number };

/** The cells that share a row with the slot's cell, by layout offset: a dragged or tilted card is transformed, and a
 * windowed grid leaves the column of each cell to the browser. */
export function cardGridRow(slot: HTMLElement): HTMLElement[] {
  const cell = slot.parentElement, grid = cell?.parentElement;
  if (!cell || !grid) return [];
  const top = cell.offsetTop;
  return Array.from(grid.querySelectorAll<HTMLElement>(':scope > [data-virtual-card-cell]')).filter(other => other.offsetTop === top);
}

/**
 * 2026-12-07: a cell kept outside the window (the open card, focus, a drag) states its row, takes the row's whole width
 * and steps to its column by a margin that stops at the grid's edge. A column number would open implicit tracks past a
 * grid that has just narrowed, and the page would scroll sideways until the next measurement.
 */
function outsideWindowPlace(index: number, grid: GridMetrics): CSSProperties {
  return { minWidth: 0, gridRowStart: Math.floor(index / grid.columns) + 1, gridColumn: '1 / -1', justifySelf: 'start', width: grid.tileWidth,
    marginInlineStart: `min(${index % grid.columns * grid.columnWidth}px, 100% - ${grid.tileWidth}px)` };
}
const flowingCell: CSSProperties = { minWidth: 0 };

/** One cell of a windowed grid: a card that wraps with the others, an empty cell in a card's stead, or a card placed by its own row. */
export interface GridFlowCell { index: number; place: 'wraps' | 'gap' | 'apart' }

/**
 * The cells of the drawn cards, in order. Cells wrap by themselves, so a card lands in its column only if every place
 * before it in the rows the window draws is taken. A window kept through a reflow can start or end inside a row: empty
 * cells stand there for the cards that are not drawn. 2026-12-24: a card kept outside the window wraps as well when it
 * lies in such a row. Placed by its row like the others it took the row's whole width, and the window's cards of that
 * row moved to the next one.
 */
export function gridFlow(drawn: readonly number[], { start, end, columns }: { start: number; end: number; columns: number }): GridFlowCell[] {
  const first = Math.floor(start / columns) * columns, last = Math.ceil(end / columns) * columns;
  const cells: GridFlowCell[] = [];
  let next = first;
  for (const index of drawn) {
    if (index < first || index >= last) { cells.push({ index, place: 'apart' }); continue; }
    for (; next < index; next += 1) cells.push({ index: next, place: 'gap' });
    cells.push({ index, place: 'wraps' });
    next = index + 1;
  }
  return cells;
}

/**
 * 2026-12-07: a change of column count sends every card to another place, and the layout motion carries the cards
 * there (useCardLayoutMotion). For as long as it runs the cells drawn before the change stay drawn, wherever they now
 * lie, and the lanes that need more cells draw this many of them in a frame between them. Removing two dozen tiles or
 * building as many in the frame of the change held it for 100 ms at a quarter of the CPU speed, and a tile removed at
 * once left the screen instead of travelling off it.
 */
const reflowStep = 8;
type CellRange = { start: number; end: number };
/** The window after a change of column count: `travelling` keeps the drawn cells that the view no longer needs. */
function reflowWindow(drawn: CellRange, wanted: CellRange, step: number, travelling: boolean, rowHeld: boolean): CellRange {
  // 2026-12-25: a lane that ends up out of view wants no cells, but the ones a person sees still travel off the screen.
  if (travelling && wanted.end <= wanted.start) return drawn;
  // The view has left the drawn cells, so none of them can travel into it. With a row held, the scroll that puts it
  // back is still to come and will bring the view to these very cells.
  if (drawn.end <= wanted.start || drawn.start >= wanted.end) return rowHeld ? drawn : wanted;
  const start = travelling ? drawn.start : Math.max(drawn.start, wanted.start);
  const end = travelling ? drawn.end : Math.min(drawn.end, wanted.end);
  const before = Math.max(0, start - wanted.start), after = Math.max(0, wanted.end - end);
  const half = Math.ceil(step / 2);
  const above = Math.min(before, Math.max(half, step - after)), below = Math.min(after, step - above);
  return { start: start - above, end: end + below };
}
/** What the lanes measured in one frame may draw anew between them while a reflow fills in. */
type FrameStep = { cells: number };
const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
// 2026-12-24: with reduced motion nothing travels between the steps, and a grid filled in pieces only flickers. The rows
// in view are then drawn at once, in the frame of the change as well.
const frameStep = (): FrameStep => ({ cells: reducedMotion() ? Infinity : reflowStep });

/** The workspace's scroll owner, which positions everything it scrolls. */
const scrollOwner = (element: HTMLElement) => element.closest<HTMLElement>('.workspace-main');

/**
 * 2026-12-07: the grid's top on the screen by layout alone. While the cards of a reflow travel, their lane and
 * container are drawn away from their places for a moment; a window measured from where they are drawn emptied the
 * lane in mid-travel and built it again afterwards. Falls back to the drawn top when the scrollport does not position
 * the grid.
 */
function laidOutTop(grid: HTMLElement, port: HTMLElement | null, drawnTop: number): number {
  let top = 0;
  for (let node: Element | null = grid; port && node instanceof HTMLElement; node = node.offsetParent) {
    if (node === port) return port.getBoundingClientRect().top + port.clientTop + top - port.scrollTop;
    top += node.offsetTop;
  }
  return drawnTop;
}

interface HeldRow { root: HTMLElement; cell: HTMLElement; top: number; scroller: HTMLElement; expires: number; until: AbortController }
let heldRow: HeldRow | null = null;
function releaseHeldRow() { heldRow?.until.abort(); heldRow = null; }
// 2026-12-25: the card that last stood for the first row in view. At another width a row starts with another card, and
// closing a panel with that one held left the page a row away from where it stood when the panel opened.
let firstRowCard: string | undefined;

/**
 * What is drawn in the scrollport beside the cards: for each sibling of the root and of its ancestors, the part of it
 * that is in view. A pinned header and the open card's sheet keep that part through a scroll, and so does a divider
 * taller than the scrollport; a header that is not pinned yet travels with the page.
 */
function drawnBesideCards(root: HTMLElement, scroller: HTMLElement): Map<HTMLElement, string> {
  const port = scroller.getBoundingClientRect();
  const drawn = new Map<HTMLElement, string>();
  for (let node = root; node !== scroller && node.parentElement; node = node.parentElement) {
    for (const sibling of node.parentElement.children) {
      if (sibling === node || !(sibling instanceof HTMLElement)) continue;
      const rect = sibling.getBoundingClientRect();
      const top = Math.max(rect.top, port.top), bottom = Math.min(rect.bottom, port.bottom);
      if (rect.height && bottom > top) drawn.set(sibling, Math.round(top) + ' ' + Math.round(bottom));
    }
  }
  return drawn;
}
function sameDrawn(before: Map<HTMLElement, string>, after: Map<HTMLElement, string>): boolean {
  if (before.size !== after.size) return false;
  for (const [element, part] of before) if (after.get(element) !== part) return false;
  return true;
}

/**
 * 2026-12-07: call before a change that gives the cards another width, such as a card opening in a column of its own.
 * Fewer or more cards fit in a row afterwards, so every card below the first row lands elsewhere. The row of the card
 * the change is about keeps its place on the screen, or the first row in view when there is no such card: the person
 * goes on looking at the cards they were looking at. settleCardGridRow restores the row once the change is laid out.
 * 2026-12-25: the pinned header and the selection bar cover the top of the scrollport. A row behind them is not in view,
 * and the first row in view is the first that shows at least half of itself: held for its last few pixels, a row would
 * let the one a person reads move away.
 * Returns whether the card itself shows at least half, so that focus can return to it where it stands.
 */
export function holdCardGridRow(root: HTMLElement, cardId?: string): boolean {
  releaseHeldRow();
  const scroller = scrollOwner(root);
  if (!scroller) return false;
  const edge = scroller.getBoundingClientRect().top + scroller.clientTop, bottom = edge + scroller.clientHeight;
  const top = edge + cssPixels(getComputedStyle(root).getPropertyValue('--catalog-content-offset'));
  let found: { cell: HTMLElement; top: number } | null = null;
  let ownShows = false;
  for (const cell of root.querySelectorAll<HTMLElement>('[data-virtual-card-cell]')) {
    const rect = cell.getBoundingClientRect(), id = cell.dataset.virtualCardCell;
    const shown = Math.min(rect.bottom, bottom) - Math.max(rect.top, top);
    if (!rect.height || shown <= 0) continue;
    const half = shown >= rect.height / 2;
    if (cardId) {
      if (id === cardId) { found = { cell, top: rect.top }; ownShows = half; break; }
      if (!found && half) found = { cell, top: rect.top };
      continue;
    }
    if (found && Math.abs(rect.top - found.top) >= 1) break;
    if (half && (!found || id === firstRowCard)) found = { cell, top: rect.top };
  }
  if (!found) return false;
  if (!cardId) firstRowCard = found.cell.dataset.virtualCardCell;
  // A change that never arrives must not move the scrollport under a later, unrelated one. 2026-12-25: a scroll made
  // before a slow change lands is the person's own, by wheel, finger, key or scrollbar, and the row would take it back.
  // The event of a scroll made just before the hold arrives after it and finds the page where the hold found it.
  const until = new AbortController(), heldAt = scroller.scrollTop;
  scroller.addEventListener('scroll', () => { if (scroller.scrollTop !== heldAt) releaseHeldRow(); }, { passive: true, signal: until.signal });
  heldRow = { ...found, root, scroller, expires: performance.now() + 2000, until };
  return ownShows;
}

/**
 * Scrolls the held row back to where it was. The row is put back only where that moves nothing but the cards. Above
 * the point where the deck's header is pinned a scroll would carry the header and the open card's sheet with it, so
 * there the page stays as it is and the card travels to its new row with the others. A change that left the cards'
 * width alone moved the row for some other reason, such as a phone's card sheet taking the column above the cards, and
 * is not followed either.
 */
export function settleCardGridRow(rewrapped: boolean): void {
  const held = heldRow;
  releaseHeldRow();
  if (!held || !rewrapped || performance.now() > held.expires || !held.cell.isConnected) return;
  const { scroller } = held;
  const rect = held.cell.getBoundingClientRect();
  if (!rect.height) return;
  const before = scroller.scrollTop;
  const beside = drawnBesideCards(held.root, scroller);
  scroller.scrollTop = before + rect.top - held.top;
  if (!sameDrawn(beside, drawnBesideCards(held.root, scroller))) scroller.scrollTop = before;
  // The rows this scroll brings into view are drawn on the next frame, among the travelling cards. With reduced motion
  // nothing travels and that frame would show empty places, so they are drawn before it is painted.
  if (reducedMotion()) flushSync(() => {
    const clips: FrameClips = new Map();
    for (const [grid, entry] of resizedGrids) if (held.root.contains(grid)) entry.measure(clips);
  });
}

/**
 * 2026-12-07: call from a layout effect of the commit that gives the cards another width. A windowed grid under the
 * root whose column count changed draws its rows for the new width in that commit, before the browser first lays the
 * frame out, so the positions read for the layout motion are the final ones and nothing in between is ever shown.
 */
export function measureCardGrids(root: HTMLElement): void {
  const clips: FrameClips = new Map();
  for (const [grid, entry] of resizedGrids) if (root.contains(grid) && entry.columnsChanged()) entry.measure(clips, true);
}

type FrameClips = Map<HTMLElement, Clip>;
type Measure = (clips?: FrameClips, step?: FrameStep, announced?: boolean) => void;

function visibleBounds(ancestor: HTMLElement | null, clips: FrameClips): Clip {
  if (!ancestor) return { top: 0, bottom: window.innerHeight };
  const cached = clips.get(ancestor);
  if (cached) return cached;
  let clip = visibleBounds(ancestor.parentElement, clips);
  if (/(auto|scroll|hidden|clip)/u.test(getComputedStyle(ancestor).overflowY)) {
    const top = ancestor.getBoundingClientRect().top + ancestor.clientTop;
    clip = { top: Math.max(top, clip.top), bottom: Math.min(top + ancestor.clientHeight, clip.bottom) };
  }
  clips.set(ancestor, clip);
  return clip;
}

// 2026-11-26: groups have independent rows but share scrollports. A clip rectangle is valid for the
// whole read phase, never for the next frame (a header can wrap or a scrollport can move).
const pendingMeasures = new Set<Measure>();
let windowFrame = 0;
function scheduleMeasure(measure: Measure) {
  pendingMeasures.add(measure);
  if (!windowFrame) windowFrame = requestAnimationFrame(() => {
    windowFrame = 0; const pending = [...pendingMeasures]; pendingMeasures.clear();
    const clips: FrameClips = new Map(), step = frameStep();
    for (const read of pending) read(clips, step);
  });
}
function cancelMeasure(measure: Measure) {
  pendingMeasures.delete(measure);
  if (!pendingMeasures.size && windowFrame) { cancelAnimationFrame(windowFrame); windowFrame = 0; }
}

// 2026-12-07: the browser wraps the window's cells itself, so a grid that changes width never squeezes them; what goes
// stale with the column count is the rows held above the window, the stated height and the rows worth drawing. The
// observer delivers after layout and before paint: measuring and committing there paints those in the frame of the
// change. One observer reads every resized grid before any of them commits. A change that keeps the column count waits
// for the next frame, as a scroll does, so a travelling ancestor's transform is not committed into the window at once.
// Only a changed column count commits at once: a synchronous commit also runs the effects that were left for after the
// paint, and a deck that is still arriving resizes its grids with every batch of tiles. A change of width that its
// owner announces is measured earlier still, in the commit that makes it (measureCardGrids).
type ResizedGrid = { columnsChanged: () => boolean; measure: (clips: FrameClips, announced?: boolean) => void; schedule: () => void };
const resizedGrids = new Map<Element, ResizedGrid>();
let resizeObserver: ResizeObserver | null = null;
function observeResize(grid: HTMLElement, resized: ResizedGrid): () => void {
  if (typeof ResizeObserver !== 'function') return () => {};
  resizeObserver ??= new ResizeObserver(entries => {
    const squeezed: ResizedGrid[] = [];
    for (const { target } of entries) {
      const entry = resizedGrids.get(target);
      if (entry?.columnsChanged()) squeezed.push(entry);
      else entry?.schedule();
    }
    if (!squeezed.length) return;
    const clips: FrameClips = new Map();
    flushSync(() => { for (const entry of squeezed) entry.measure(clips); });
  });
  resizedGrids.set(grid, resized);
  resizeObserver.observe(grid);
  return () => { resizedGrids.delete(grid); resizeObserver?.unobserve(grid); };
}

function interactionIds(grid: HTMLElement): string[] {
  const ids = new Set<string>();
  const focused = document.activeElement;
  if (focused instanceof Element && grid.contains(focused)) {
    const id = focused.closest<HTMLElement>('[data-virtual-card-cell]')?.dataset.virtualCardCell;
    if (id) ids.add(id);
  }
  // A Radix popup portals its focused content outside the grid, while its trigger retains the open state.
  for (const trigger of grid.querySelectorAll('.card-family-trigger[data-state="open"]')) {
    const id = trigger.closest<HTMLElement>('[data-virtual-card-cell]')?.dataset.virtualCardCell;
    if (id) ids.add(id);
  }
  return [...ids];
}

function sameWindow(previous: GridWindow, next: GridWindow): boolean {
  return previous.start === next.start && previous.end === next.end && previous.columns === next.columns
    && previous.tileWidth === next.tileWidth && previous.tileHeight === next.tileHeight
    && previous.columnWidth === next.columnWidth && previous.rowHeight === next.rowHeight
    && previous.insetLeft === next.insetLeft && previous.insetTop === next.insetTop && previous.bottomInset === next.bottomInset
    && previous.interactionIds.length === next.interactionIds.length
    && previous.interactionIds.every((id, index) => id === next.interactionIds[index]);
}

export function VirtualCardGrid({ cards, enabled, pinnedIds, fill, onReserved, children }: VirtualCardGridProps) {
  const element = useRef<HTMLDivElement>(null);
  const [visibleWindow, setVisibleWindow] = useState<GridWindow | null>(null);
  const initiallyVirtual = useRef(enabled);
  const currentCards = useRef(cards);
  const indexes = useMemo(() => enabled ? new Map(cards.map((card, index) => [card.id, index])) : null, [enabled, cards]);
  const remeasure = useRef<(() => void) | null>(null);
  // A measure ahead of its commit has already updated the registered metrics, so the drawn window comes from here.
  const drawnWindow = useRef<GridWindow | null>(null);
  useLayoutEffect(() => {
    const previous = currentCards.current;
    currentCards.current = cards;
    const registered = element.current && virtualGrids.get(element.current);
    if (registered) registered.cards = cards;
    // 2026-11-26: replacing data in existing cells is not a layout change. Reading a traveling ancestor
    // here would evict visible cells using its intermediate transform instead of the scroll position.
    if (previous.length !== cards.length || previous.some((card, i) => card.id !== cards[i].id)) remeasure.current?.();
  }, [cards]);

  useLayoutEffect(() => {
    const grid = element.current;
    if (!enabled || !grid) return;
    let active = true;
    let travelEnds = 0;
    let filling = false;
    let trim = 0;
    const port = scrollOwner(grid);
    const schedule = () => { if (active) scheduleMeasure(measure); };
    const measure = (clips: FrameClips = new Map(), step = frameStep(), announced = false) => {
      if (!active) return;
      // 2026-11-26: the cover flies on its own surface. The workbench only fades, so its layout is already final.
      const bounds = grid.getBoundingClientRect();
      if (!bounds.width) return;
      const metrics = gridMetrics(grid);
      const cards = currentCards.current;
      const viewport = visibleBounds(grid.parentElement, clips);
      const origin = laidOutTop(grid, port, bounds.top) + metrics.insetTop;
      const rowCount = Math.ceil(cards.length / metrics.columns);
      // The cards of the rows in view and of so many rows kept ready past each edge of it.
      const rowsInView = (ready: number): CellRange => {
        const first = Math.max(0, Math.min(rowCount, Math.floor((viewport.top - origin) / metrics.rowHeight) - ready));
        const last = Math.max(first, Math.min(rowCount, Math.ceil((viewport.bottom - origin) / metrics.rowHeight) + ready));
        return { start: first * metrics.columns, end: Math.min(cards.length, last * metrics.columns) };
      };
      const wanted = rowsInView(1);
      let range = wanted;
      const drawn = drawnWindow.current;
      const now = performance.now();
      const reflowed = Boolean(drawn && drawn.columns !== metrics.columns);
      // 2026-12-25: only an announced change is a travel to fill in behind. When the window or a panel is resized the
      // cards are at their new places at once, and the whole window is drawn with them.
      if (reflowed) filling = announced;
      if (reflowed && announced) {
        // The cards travel for --motion-material; the cells that end outside the window leave a little after that.
        const hold = readDurationMs('--motion-material') + readDurationMs('--motion-feedback');
        travelEnds = now + hold;
        window.clearTimeout(trim);
        trim = window.setTimeout(schedule, hold);
      }
      if (drawn && filling) {
        // The frame of the change draws nothing new; the frames after it each take a step until the window is whole,
        // however long the frames of a slow machine make that.
        const kept = { start: Math.min(drawn.start, cards.length), end: Math.min(drawn.end, cards.length) };
        // While the cards travel only the rows in view are added. A row kept ready past the view's edge would be
        // drawn riding the travelling container, through the view and out of it; it is added once the travel ends.
        const travelling = now < travelEnds;
        const target = travelling ? rowsInView(0) : wanted;
        const budget = reflowed && step.cells !== Infinity ? 0 : Math.max(0, step.cells);
        const rowHeld = reflowed && heldRow !== null && now <= heldRow.expires;
        range = reflowWindow(kept, target, budget, travelling, rowHeld);
        step.cells -= Math.max(0, kept.start - range.start) + Math.max(0, range.end - kept.end);
        if (target.start < target.end && (range.start > target.start || range.end < target.end)) schedule();
        else if (!travelling) filling = false;
      }
      const next: GridWindow = { ...metrics, ...range, interactionIds: interactionIds(grid) };
      virtualGrids.set(grid, { ...metrics, cards });
      setVisibleWindow(previous => previous && sameWindow(previous, next) ? previous : next);
    };
    remeasure.current = () => {
      cancelMeasure(measure);
      measure();
    };
    measure();
    const unobserve = observeResize(grid, {
      columnsChanged: () => gridMetrics(grid).columns !== (drawnWindow.current?.columns ?? 0),
      measure: (clips, announced) => { cancelMeasure(measure); measure(clips, frameStep(), announced); },
      schedule,
    });
    const onScroll = (event: Event) => { if (event.target === document || (event.target instanceof Element && event.target.contains(grid))) schedule(); };
    window.addEventListener('scroll', onScroll, true);
    window.addEventListener('resize', schedule);
    document.addEventListener('focusin', schedule);
    document.addEventListener('focusout', schedule);
    return () => {
      active = false;
      remeasure.current = null;
      cancelMeasure(measure);
      window.clearTimeout(trim);
      unobserve();
      window.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('resize', schedule);
      document.removeEventListener('focusin', schedule);
      document.removeEventListener('focusout', schedule);
      virtualGrids.delete(grid);
    };
  }, [enabled]);

  // 2026-11-13: the same keyed cell survives enabling/disabling windowing; a short first batch would also clamp scrollTop.
  const measured = enabled ? visibleWindow : null;
  const pinned = new Set([...pinnedIds, ...(measured?.interactionIds ?? [])]);
  const rows = measured ? Math.ceil(cards.length / measured.columns) : 0;
  const start = measured?.start ?? 0;
  const end = measured?.end ?? (enabled && initiallyVirtual.current ? 24 : cards.length);
  const visible = cards.slice(start, end).map((_, i) => start + i);
  if (measured && indexes) {
    for (const id of pinned) {
      const i = indexes.get(id);
      if (i !== undefined && (i < start || i >= end)) visible.push(i);
    }
    if (pinned.size) visible.sort((a, b) => a - b);
  }
  const reserved = fill !== undefined && visible.length > fill;
  // The owner takes its next step only while some lane still holds reserved cells.
  useLayoutEffect(() => { if (reserved) onReserved?.(); });
  useLayoutEffect(() => { drawnWindow.current = measured; });
  // A windowed grid states its own height while it draws only a part of its cards, so its reserved cells need no
  // element; an ordinary grid keeps them as placeholders that hold its height.
  const drawn = fill !== undefined && enabled ? visible.slice(0, fill) : visible;
  // 2026-12-07: a lane drawn whole takes its height from its cells, at any width, with nothing to measure again.
  const partial = drawn.length < cards.length;
  const style: CSSProperties | undefined = measured ? {
    height: partial ? measured.insetTop + measured.bottomInset + Math.max(0, rows * measured.rowHeight - (measured.rowHeight - measured.tileHeight)) : undefined,
    gridAutoRows: measured.tileHeight,
    alignContent: 'start',
  } : undefined;
  // One element holds every whole row above the window; the cells that follow wrap by themselves (gridFlow).
  const rowsAbove = measured ? Math.floor(start / measured.columns) : 0;
  const cells = gridFlow(drawn, { start, end, columns: measured?.columns ?? 1 });
  const reservedFrom = fill === undefined ? undefined : drawn[fill];
  return <div ref={element} className="deck-grid catalog-card-grid" data-virtual-card-grid={measured ? '' : undefined}
    data-card-window={measured ? [measured.start, measured.end, measured.columns, ...pinned].join(':') : undefined} style={style}>
    {rowsAbove > 0 && <div aria-hidden="true" style={{ gridRow: `1 / span ${rowsAbove}`, gridColumn: '1 / -1' }} />}
    {cells.map(({ index, place }) => {
      if (place === 'gap') return <div key={'virtual-gap:' + index} aria-hidden="true" />;
      const card = cards[index];
      return <div key={card.id} data-virtual-card-cell={card.id} style={measured && place === 'apart' ? outsideWindowPlace(index, measured) : flowingCell}>
        {children(card, reservedFrom !== undefined && index >= reservedFrom)}</div>;
    })}
  </div>;
}
