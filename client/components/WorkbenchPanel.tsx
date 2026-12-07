import type { ComponentProps } from 'react';
import { fitSelf, useScrollportFitHeight } from '../scrollport-fit.ts';

/**
 * 2026-11-29: a left panel of the workbench — Overview, Ordering, Tags, Activity — ends above the window edge and
 * scrolls inside, like the card sheet. Capped only by the pinned-offset formula in CSS, it ran 120px under the edge
 * until the page was scrolled, and its bar was sized for space that was not on screen.
 */
export function WorkbenchPanel(props: ComponentProps<'aside'>) {
  const fit = useScrollportFitHeight(fitSelf, '--panel-fit-height', undefined, true);
  return <aside ref={fit} {...props} />;
}
