import { useState, type AnimationEvent } from 'react';

/**
 * 2026-11-28: content takes its entrance once, when it replaces placeholders that were on screen. The element is marked
 * from its first render when it mounts with its content, and as soon as that entrance has run otherwise. A later return —
 * a remount, or a hidden ancestor shown again, which restarts CSS animations — then cannot replay it.
 * Spread the result on the element that owns the `gallery-reveal` rule.
 */
export function useCachedContent(available: boolean) {
  const [settled, setSettled] = useState(available);
  // Placeholders are on screen again: what replaces them is new to the reader.
  if (settled && !available) setSettled(false);
  return {
    'data-cached': (settled && available) || undefined,
    onAnimationEnd: (event: AnimationEvent) => { if (event.animationName === 'gallery-reveal') setSettled(true); },
  };
}
