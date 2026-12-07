import { createContext, Fragment, useCallback, useContext, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type Ref } from 'react';
import { createSlot } from '@radix-ui/react-slot';

const ContentSlot = createSlot<HTMLElement, { inert: boolean; onCloseAutoFocus: (event: Event) => void }>('HeldWhileClosing');

/** 2026-11-26: Radix keeps a closed layer mounted while its exit animation plays. What a layer shows often comes from
 *  state that closing clears (the chosen action, the open document, a draft), so it would empty out or change shape as
 *  it fades. While closed, the layer keeps rendering what it rendered when it was last open; returning the same element
 *  also spares its children a render during the exit. The slot passes the portal's presence ref to the actual content,
 *  not to a new box, and leaves closed triggers outside the inert subtree. */
export function HeldWhileClosing({ open, children, ref, onCloseAutoFocus }: {
  open: boolean; children: ReactNode; ref?: Ref<HTMLElement>; onCloseAutoFocus?: (event: Event) => void;
}) {
  const shown = useHeldWhileClosing(open, children);
  useLayoutEffect(() => {
    // 2026-11-26: the browser may not blur an inert field until the next layout. A second keystroke can arrive first.
    const active = document.activeElement;
    if (!open && active instanceof HTMLElement && active.closest('[inert]')) active.blur();
  }, [open]);
  return <ContentSlot ref={ref} inert={!open} onCloseAutoFocus={exitFocus(onCloseAutoFocus)}>{shown}</ContentSlot>;
}

/** 2026-12-07: the same hold for a panel of our own that leaves through usePanelExit rather than a Radix layer. */
export function useHeldWhileClosing<Value>(open: boolean, value: Value) {
  const held = useRef(value);
  useLayoutEffect(() => { if (open) held.current = value; });
  return open ? value : held.current;
}

/** 2026-11-26: Radix restores focus on unmount, after the exit. A keyboard or pointer handoff in the interim wins. */
export function exitFocus(restore?: (event: Event) => void) {
  return (event: Event) => {
    const active = document.activeElement;
    if (active && active !== document.body && event.target instanceof Node && !event.target.contains(active)) event.preventDefault();
    else restore?.(event);
  };
}

type HeldLayerState = { open: boolean; ref?: (node: HTMLElement | null) => void };
const HeldLayerContext = createContext<HeldLayerState>({ open: true });

/** 2026-12-07: a layer the parent renders only while it is wanted (`{value && <Layer />}`) would vanish the moment the
 *  value goes, before Radix can play its closed state. The parent wraps the condition in HeldLayer instead: once the
 *  condition turns false, the last element stays mounted with `open` false until Radix removes the layer's content at
 *  the end of its exit. Every opening is a fresh instance, so reopening during an exit starts from clean state. */
export function HeldLayer({ children }: { children: ReactNode }) {
  const open = Boolean(children);
  const held = useHeldWhileClosing(open, children);
  const [shown, setShown] = useState({ open, mounted: open, opening: 0 });
  if (shown.open !== open) setShown(previous => ({ open, mounted: previous.mounted || open, opening: previous.opening + Number(open) }));
  const closing = !open && shown.mounted;
  const content = useRef<HTMLElement | null>(null);
  const unmount = useCallback(() => setShown(previous => previous.open ? previous : { ...previous, mounted: false }), []);
  // React detaches and reattaches a ref within one commit when a composed ref changes; only a detach that lasts counts.
  const exited = useCallback((node: HTMLElement | null) => {
    content.current = node;
    if (!node) queueMicrotask(() => { if (!content.current) unmount(); });
  }, [unmount]);
  // A layer closed before its content appeared (still loading, or reduced to nothing) has no exit to wait for.
  useLayoutEffect(() => { if (closing && !content.current) unmount(); }, [closing, unmount]);
  const layer = useMemo(() => ({ open: !closing, ref: exited }), [closing, exited]);
  if (!open && !shown.mounted) return null;
  return <HeldLayerContext.Provider value={layer}>
    <Fragment key={shown.opening}>{held}</Fragment>
  </HeldLayerContext.Provider>;
}

/** 2026-12-07: inside HeldLayer, whether the layer is still wanted and the ref that reports the end of its exit;
 *  pass both to the Radix root and to HeldWhileClosing around its content. Outside HeldLayer the layer is open. */
export function useHeldLayer() { return useContext(HeldLayerContext); }
