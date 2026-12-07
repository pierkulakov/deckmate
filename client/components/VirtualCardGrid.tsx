import { useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import type { CatalogCard } from '../../src/catalog-contracts.ts';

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
  // Old cell column positions can create implicit tracks during resize; count only tracks that fit the new width.
  const columns = Math.max(1, Math.floor((contentWidth + columnGap + .5) / (tileWidth + columnGap)));
  return { columns, tileWidth, tileHeight, columnWidth: tileWidth + columnGap, rowHeight: tileHeight + rowGap,
    insetLeft: cssPixels(style.borderLeftWidth) + cssPixels(style.paddingLeft),
    insetTop: cssPixels(style.borderTopWidth) + cssPixels(style.paddingTop),
    bottomInset: cssPixels(style.borderBottomWidth) + cssPixels(style.paddingBottom) };
}

type Clip = { top: number; bottom: number };

/** 2026-11-26: explicit virtual track numbers survive gaps between pinned cells. The ordinary
 * grid uses the same column count as windowing, without measuring every transformed card. */
export function cardGridRow(slot: HTMLElement): HTMLElement[] {
  const cell = slot.parentElement, grid = cell?.parentElement;
  if (!cell || !grid) return [];
  const cells = Array.from(grid.children) as HTMLElement[];
  if (cell.style.gridRowStart) return cells.filter(other => other.style.gridRowStart === cell.style.gridRowStart);
  const { columns } = gridMetrics(grid);
  const start = Math.floor(cells.indexOf(cell) / columns) * columns;
  return cells.slice(start, start + columns);
}
type FrameClips = Map<HTMLElement, Clip>;
type Measure = (clips?: FrameClips) => void;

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
    const clips: FrameClips = new Map();
    for (const read of pending) read(clips);
  });
}
function cancelMeasure(measure: Measure) {
  pendingMeasures.delete(measure);
  if (!pendingMeasures.size && windowFrame) { cancelAnimationFrame(windowFrame); windowFrame = 0; }
}

// 2026-12-07: cells keep explicit column numbers, so a grid that changes width squeezes the columns past its new width
// into strips until the window is measured again. The observer delivers after layout and before paint: measuring and
// committing there paints the new columns in the frame of the change. One observer reads every resized grid before
// any of them commits. A change that keeps the column count squeezes nothing and waits for the next frame, as a scroll
// does, so a travelling ancestor's transform is not committed into the window at once. Only a changed column count
// commits at once: a synchronous commit also runs the effects that were left for after the paint, and a deck that is
// still arriving resizes its grids with every batch of tiles.
type ResizedGrid = { columnsChanged: () => boolean; measure: Measure; schedule: () => void };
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
  // A measure ahead of its commit has already updated the registered metrics, so the drawn columns come from here.
  const drawnColumns = useRef(0);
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
    const measure = (clips: FrameClips = new Map()) => {
      if (!active) return;
      // 2026-11-26: the cover flies on its own surface. The workbench only fades, so its layout is already final.
      const bounds = grid.getBoundingClientRect();
      if (!bounds.width) return;
      const metrics = gridMetrics(grid);
      const cards = currentCards.current;
      const viewport = visibleBounds(grid.parentElement, clips);
      const origin = bounds.top + metrics.insetTop;
      const rowCount = Math.ceil(cards.length / metrics.columns);
      const firstRow = Math.max(0, Math.min(rowCount, Math.floor((viewport.top - origin) / metrics.rowHeight) - 1));
      const lastRow = Math.max(firstRow, Math.min(rowCount, Math.ceil((viewport.bottom - origin) / metrics.rowHeight) + 1));
      const next: GridWindow = { ...metrics, start: firstRow * metrics.columns, end: Math.min(cards.length, lastRow * metrics.columns),
        interactionIds: interactionIds(grid) };
      virtualGrids.set(grid, { ...metrics, cards });
      setVisibleWindow(previous => previous && sameWindow(previous, next) ? previous : next);
    };
    const schedule = () => { if (active) scheduleMeasure(measure); };
    remeasure.current = () => {
      cancelMeasure(measure);
      measure();
    };
    measure();
    const unobserve = observeResize(grid, {
      columnsChanged: () => gridMetrics(grid).columns !== drawnColumns.current,
      measure: clips => { cancelMeasure(measure); measure(clips); },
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
  useLayoutEffect(() => { drawnColumns.current = measured?.columns ?? 0; });
  // A windowed grid places each cell by row and column and states its own height, so its reserved cells need no
  // element; an ordinary grid keeps them as placeholders that hold its height.
  const drawn = fill !== undefined && enabled ? visible.slice(0, fill) : visible;
  const style: CSSProperties | undefined = measured ? {
    height: measured.insetTop + measured.bottomInset + Math.max(0, rows * measured.rowHeight - (measured.rowHeight - measured.tileHeight)),
    gridAutoRows: measured.tileHeight,
    alignContent: 'start',
  } : undefined;
  return <div ref={element} className="deck-grid catalog-card-grid" data-virtual-card-grid={measured ? '' : undefined}
    data-card-window={measured ? [measured.start, measured.end, measured.columns, ...pinned].join(':') : undefined} style={style}>
    {drawn.map((index, position) => {
      const card = cards[index];
      return <div key={card.id} data-virtual-card-cell={card.id} style={{ minWidth: 0,
        gridRowStart: measured ? Math.floor(index / measured.columns) + 1 : undefined,
        gridColumnStart: measured ? index % measured.columns + 1 : undefined }}>{children(card, fill !== undefined && position >= fill)}</div>;
    })}
  </div>;
}
