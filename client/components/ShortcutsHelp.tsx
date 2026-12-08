import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import * as Tooltip from '@radix-ui/react-tooltip';
import { Keyboard } from 'lucide-react';
import { useText } from '../i18n.ts';
import { matchShortcut, shortcutTargetBlocked, type ShortcutScreen } from '../keyboard-shortcuts.ts';
import { emitSignal } from '../onboarding/signals.ts';
import { preparedNavigation, preload } from '../prepared-resource.ts';
import { LazySection } from './LazySection.tsx';
import { DeckHeaderHint } from './DeckHeaderHint.tsx';
import { Button } from './ui/button.tsx';
import { shortcutsHelpText } from './shortcuts-help-text.ts';
import { ShortcutsHelpDialog, shortcutsHelpResource } from './ShortcutsHelpDialog.tsx';
import '../surface.css';
import '../shortcuts-help.css';

interface ShortcutsHelpProps {
  /** Show only shortcuts for the user's current screens. */
  screens: readonly ShortcutScreen[];
  /** Editing permission: shortcuts that mutate data stay hidden and inactive without it. */
  writable: boolean;
  vision?: boolean;
}

// 2026-11-06: each screen supplies its shortcuts; the launcher shares one slot in the app header.
// The dialog uses keyboard-shortcuts.ts as the single registry and shows only the current screen's shortcuts.
export function ShortcutsHelp({ screens, writable, vision = false }: ShortcutsHelpProps) {
  const t = useText(shortcutsHelpText);
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [navigation] = useState(preparedNavigation);
  const pending = useRef(false);
  const [launcherSlot, setLauncherSlot] = useState<HTMLElement | null>(null);
  useEffect(() => setLauncherSlot(document.getElementById('topbar-shortcuts')), []);
  const opener = useRef<HTMLElement | null>(null);
  function show(from: Element | null) {
    opener.current = from instanceof HTMLElement ? from : null;
    pending.current = true;
    navigation.run(shortcutsHelpResource, () => { pending.current = false; setMounted(true); setOpen(true); });
  }
  useLayoutEffect(() => {
    const cancel = () => { pending.current = false; navigation.cancel(); };
    // 2026-11-26: until the dialog takes focus, Escape belongs to the requested help, not the card underneath.
    const interrupt = (event: KeyboardEvent) => {
      if (!pending.current) return;
      if (event.key === 'Escape' || matchShortcut(event)?.id === 'shortcuts-overview') {
        event.preventDefault(); event.stopImmediatePropagation();
      }
      if (!event.repeat) cancel();
    };
    window.addEventListener('keydown', interrupt, true); window.addEventListener('pointerdown', cancel, true);
    return () => { cancel(); window.removeEventListener('keydown', interrupt, true); window.removeEventListener('pointerdown', cancel, true); };
  }, [navigation]);
  useEffect(() => {
    function toggle(event: KeyboardEvent) {
      if (matchShortcut(event)?.id !== 'shortcuts-overview') return;
      if (event.target instanceof Element && event.target.closest('.vision-canvas .excalidraw')) return;
      // The open panel is a dialog itself, so the shared «dialog open» check would swallow the closing «?».
      if (open ? event.repeat : shortcutTargetBlocked(event)) return;
      event.preventDefault();
      if (open) setOpen(false); else show(document.activeElement);
    }
    window.addEventListener('keydown', toggle);
    return () => window.removeEventListener('keydown', toggle);
  }, [open]);
  // 2026-11-05: the transition to open is the person asking for shortcuts; closing and re-renders stay silent.
  useEffect(() => { if (open) emitSignal({ type: 'panel-opened', panel: 'shortcuts' }); }, [open]);
  return <>
    {launcherSlot && createPortal(<>
      <Tooltip.Provider delayDuration={200}>
        <DeckHeaderHint side="bottom" label={t.hint} combo={{ key: '?' }}>
          <Button type="button" variant="ghost" size="icon" className="shortcuts-help-trigger" aria-label={t.show} aria-haspopup="dialog" aria-expanded={open}
            onPointerEnter={() => preload(shortcutsHelpResource)} onFocus={() => preload(shortcutsHelpResource)} onClick={event => show(event.currentTarget)}><Keyboard size={18} aria-hidden="true" /></Button>
        </DeckHeaderHint>
      </Tooltip.Provider>
    </>, launcherSlot)}
    {mounted && <LazySection mode="dialog" active={open} onClose={() => setOpen(false)}><ShortcutsHelpDialog open={open} screens={screens} writable={writable} vision={vision} opener={opener.current} onClose={() => setOpen(false)} /></LazySection>}
  </>;
}
