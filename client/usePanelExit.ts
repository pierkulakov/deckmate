import { useLayoutEffect, useState, type RefObject } from 'react';
import { flushSync } from 'react-dom';

/** 2026-11-26: a panel of our own leaves the way a Radix layer does. It stays mounted with data-state="closed" while
 *  the exit animation its stylesheet names for that state plays, and unmounts when that animation ends or is cancelled.
 *  Without an exit to wait for (reduced motion, a panel that is not rendered) it unmounts at once. The entrance that a
 *  quick close interrupts is cancelled by the exit, so only the exit's own end counts. */
export function usePanelExit(open: boolean, element: RefObject<HTMLElement | null>) {
  const [mounted, setMounted] = useState(open);
  if (open && !mounted) setMounted(true);
  const closing = mounted && !open;
  useLayoutEffect(() => {
    if (!closing) return;
    const node = element.current;
    if (!node || node.getClientRects().length === 0 || getComputedStyle(node).animationName === 'none') {
      setMounted(false);
      return;
    }
    const finish = (event: AnimationEvent) => {
      // 2026-12-07: the finished exit holds no fill; a render scheduled for later let one frame paint the panel whole.
      if (event.target === node && getComputedStyle(node).animationName.split(', ').includes(event.animationName)) flushSync(() => setMounted(false));
    };
    node.addEventListener('animationend', finish);
    node.addEventListener('animationcancel', finish);
    return () => {
      node.removeEventListener('animationend', finish);
      node.removeEventListener('animationcancel', finish);
    };
  }, [closing, element]);
  return { mounted, state: open ? 'open' : 'closed' } as const;
}
