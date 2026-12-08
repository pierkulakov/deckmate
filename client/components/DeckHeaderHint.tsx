import type { ReactElement } from 'react';
import * as Tooltip from '@radix-ui/react-tooltip';
import type { KeyCombo } from '../shortcut-format.ts';
import { isSingleKeyShortcut } from '../keyboard-shortcuts.ts';
import { useSingleKeyShortcuts } from '../single-key-preference.ts';
import { Keys } from './Keys.tsx';
import '../deck-header-hint.css';

export function DeckHeaderHint({ label, combo, note, side = 'bottom', children }: { label: string; combo?: KeyCombo; note?: string; side?: 'bottom' | 'right'; children: ReactElement }) {
  const singleKeys = useSingleKeyShortcuts();
  const displayedCombo = combo && (singleKeys || !isSingleKeyShortcut(combo)) ? combo : undefined;
  return <Tooltip.Root>
    <Tooltip.Trigger asChild onFocus={event => {
      // 2026-11-13: Escape restoration must not open a new tooltip above the layer that just regained focus.
      if (!document.documentElement.hasAttribute('data-tab-focus')) event.preventDefault();
    }}>{children}</Tooltip.Trigger>
    <Tooltip.Portal>
      <Tooltip.Content className={'deck-header-hint' + (displayedCombo ? ' has-keys' : '')} side={side} sideOffset={6}>
        {label}
        {displayedCombo && <Keys className="deck-header-hint-keys" variant="separate" combo={displayedCombo} />}
        {note && <span className="deck-header-hint-note">{note}</span>}
        <Tooltip.Arrow />
      </Tooltip.Content>
    </Tooltip.Portal>
  </Tooltip.Root>;
}
