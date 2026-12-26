import { useLayoutEffect, useRef } from 'react';

type StickyLayout = Record<'--catalog-scroll-height' | '--deck-sticky-offset' | '--catalog-content-offset', string> & { toolbarSticky: string; selectionSticky: string };

// 2026-11-09: the last measured layout of each view shape (deck or not, selection or not). The page renders it before its
// first style pass, so opening or closing a deck no longer changes these inherited properties on the root right after that
// pass; the second pass restyled the whole open deck (~2,000 elements, ~100 ms at 4x CPU). The measurement still corrects it.
const stickyLayouts = new Map<string, StickyLayout>();
let lastStickyLayout: StickyLayout | undefined;

// 2026-11-28: the first open of a deck has no measured layout of its own. Drawn with the gallery's, which pins no
// header, it was corrected one frame later and that correction restyled the whole deck. A deck header of one line is 52px
// (deck-workbench.css) and is pinned 8px above the workbench; a wrapped title is still corrected by the measurement.
const deckHeaderOffset = 52 + 8;
function expectedStickyLayout(hasDeck: boolean, hasSelection: boolean): StickyLayout | undefined {
  const last = lastStickyLayout;
  if (!hasDeck || hasSelection || !last || deckHeaderOffset - 8 >= parseFloat(last['--catalog-scroll-height']) * .3) return undefined;
  const offset = deckHeaderOffset + 'px';
  return { ...last, toolbarSticky: 'true', selectionSticky: 'false', '--deck-sticky-offset': offset, '--catalog-content-offset': offset };
}

function stickyLayoutProps(layout: StickyLayout | undefined): { style?: Record<string, string>; 'data-toolbar-sticky'?: string; 'data-selection-sticky'?: string } {
  if (!layout) return {};
  const { toolbarSticky, selectionSticky, ...style } = layout;
  return { style, 'data-toolbar-sticky': toolbarSticky, 'data-selection-sticky': selectionSticky };
}

/**
 * 2026-12-07: what the first open of a deck is drawn with, before a deck has been measured. The material sample of a
 * first run (material-sample.tsx) wears the same, so its open deck and card take the places the real ones will.
 */
export function firstDeckStickyLayout() { return stickyLayoutProps(expectedStickyLayout(true, false)); }

/**
 * The measured sticky offsets of the catalog page, drawn on its root before the first style pass: where the header and
 * the selection dock are pinned, and how tall the scrollport is.
 */
export function useCatalogStickyLayout(hasDeck: boolean, hasSelection: boolean) {
  const root = useRef<HTMLElement>(null);
  const toolbar = useRef<HTMLElement>(null);
  const selection = useRef<HTMLDivElement>(null);
  const shape = `${hasDeck}:${hasSelection}`;
  useLayoutEffect(() => {
    const element = root.current;
    const scrollport = element?.closest<HTMLElement>('.workspace-main');
    if (!element || !scrollport) return;
    const measure = () => {
      const viewportHeight = scrollport.clientHeight;
      const toolbarHeight = toolbar.current?.getBoundingClientRect().height ?? 0;
      const selectionHeight = selection.current?.getBoundingClientRect().height ?? 0;
      // Wrapping changes pinned heights; reserve the measured space, not a guessed offset (2026-11-03).
      const toolbarPinned = toolbarHeight > 0 && toolbarHeight < viewportHeight * .3;
      const toolbarOffset = toolbarPinned ? toolbarHeight + 8 : 0;
      const selectionPinned = window.innerWidth > 900 && selectionHeight > 0 && toolbarOffset + selectionHeight < viewportHeight * .4;
      const selectionOffset = selectionPinned ? selectionHeight + 8 : 0;
      const layout: StickyLayout = { toolbarSticky: String(toolbarPinned), selectionSticky: String(selectionPinned),
        '--catalog-scroll-height': viewportHeight + 'px', '--deck-sticky-offset': toolbarOffset + 'px',
        '--catalog-content-offset': toolbarOffset + selectionOffset + 'px' };
      stickyLayouts.set(shape, layout);
      lastStickyLayout = layout;
      if (element.dataset.toolbarSticky !== layout.toolbarSticky) element.dataset.toolbarSticky = layout.toolbarSticky;
      if (element.dataset.selectionSticky !== layout.selectionSticky) element.dataset.selectionSticky = layout.selectionSticky;
      for (const name of ['--catalog-scroll-height', '--deck-sticky-offset', '--catalog-content-offset'] as const) {
        if (element.style.getPropertyValue(name) !== layout[name]) element.style.setProperty(name, layout[name]);
      }
    };
    const observer = new ResizeObserver(measure);
    [scrollport, toolbar.current, selection.current].forEach(node => { if (node) observer.observe(node); });
    return () => observer.disconnect();
  }, [shape]);
  return { root, toolbar, selection, rendered: stickyLayoutProps(stickyLayouts.get(shape) ?? expectedStickyLayout(hasDeck, hasSelection) ?? lastStickyLayout) };
}
