import { startTransition, useCallback, useEffect, useRef, useState } from 'react';

/**
 * 2026-11-28: an opening deck draws this many tiles per lane in a frame. The whole first screen in one commit (26
 * tiles at 1400×900, a hundred on a 4K display) held one frame for 130 ms at a quarter of the CPU speed, style, layout
 * and paint included; a dozen stays under the 100 ms a frame may take there.
 */
export const entranceTileStep = 12;

/** What of the open deck is still held back: everything below the header, the tiles, or only the overview. */
export type DeckEntrancePart = 'shell' | 'tiles' | 'summary' | null;

/**
 * 2026-11-28: an opening deck arrives in parts, each behind the opaque stage and each in a frame of its own: the shelf
 * and header ('shell'), the workbench with its lanes and then the tiles a step at a time ('tiles'), and the overview
 * last. Committed together, the header and the workbench held one frame for about 110 ms at a quarter of the CPU
 * speed. 'summary' alone holds only the overview back, for the frame in which a closing card returns the panel.
 */
export function useDeckEntrance(deckId: string | undefined) {
  const [part, setPart] = useState<DeckEntrancePart>(null);
  // While tiles are held back, each lane draws this many of its cells; a lane that still reserves some asks for a step.
  const [fill, setFill] = useState(0);
  const fillRequested = useRef(false);
  const requestFill = useCallback(() => { fillRequested.current = true; }, []);

  useEffect(() => {
    if (!part) return;
    // 2026-11-26: the shelf is the first painted destination. The parts that follow are filled on separate paints
    // behind the opaque traveling row, so a large sheet cannot hold frame zero or move the shelf.
    const frame = requestAnimationFrame(() => startTransition(() => {
      if (part === 'shell') setPart('tiles');
      else if (part === 'tiles' && (fill === 0 || fillRequested.current)) {
        fillRequested.current = false;
        setFill(fill + entranceTileStep);
      } else setPart(null);
    }));
    return () => cancelAnimationFrame(frame);
  }, [part, fill, deckId]);

  const begin = useCallback((animated: boolean) => {
    setFill(0);
    setPart(animated ? 'shell' : null);
  }, []);
  const holdSummary = useCallback(() => setPart('summary'), []);
  /**
   * True in the commit of the last fill step. Read it in a layout effect of the owner: the lanes' own effects run first,
   * and when none of them asked for another step the grid is whole a frame before the reservation ends.
   */
  const tilesWhole = useCallback(() => part === 'tiles' && fill > 0 && !fillRequested.current, [part, fill]);

  return { part, fill, reserveTiles: part === 'shell' || part === 'tiles', requestFill, begin, holdSummary, tilesWhole };
}
