import { useLayoutEffect, useRef, useState, type ReactElement } from 'react';
import * as Tooltip from '@radix-ui/react-tooltip';
import type { CatalogMember } from '../../src/catalog-contracts.ts';
import { defineText, useText } from '../i18n.ts';
import { OwnerLabel } from './CardOwnerAvatar.tsx';
import { HandIcon } from './HandIcon.tsx';
import { Keys } from './Keys.tsx';
import { formatShortcut, type KeyCombo } from '../shortcut-format.ts';

const text = defineText({
  held: 'In the Hand of',
  empty: 'Not in Hand',
  noSlot: 'No slot',
  open: 'Click — open Hand',
  add: 'Click — add to my Hand',
  toggle: (key: string, remove: boolean) => `${key} — ${remove ? 'remove from' : 'add to'} my Hand`,
}, {
  held: 'В Hand у',
  empty: 'Не в Hand',
  noSlot: 'Без слота',
  open: 'Щелчок — открыть Hand',
  add: 'Щелчок — добавить в свой Hand',
  toggle: (key: string, remove: boolean) => `${key} — ${remove ? 'сразу убрать из своего Hand' : 'сразу добавить в свой Hand'}`,
});

export function CardHandHint({ holders, members, inMyHand, unavailable, shortcut, suspended, children }: {
  holders: { id: string; label: string; slot?: number }[];
  members: CatalogMember[];
  inMyHand: boolean;
  unavailable?: string;
  shortcut?: KeyCombo;
  suspended: boolean;
  children: ReactElement;
}) {
  const t = useText(text);
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const waitForReentry = useRef(false);
  useLayoutEffect(() => {
    if (!suspended) return;
    // 2026-11-18: a keyboard-opened menu owns this space even if the pointer never left Hand.
    waitForReentry.current = Boolean(trigger.current?.matches(':hover'));
    setOpen(false);
  }, [suspended]);
  const toggleShortcut = formatShortcut({ key: 'Click', modifiers: ['primary'] });
  return <Tooltip.Provider delayDuration={200}><Tooltip.Root open={open && !suspended} onOpenChange={next => setOpen(next && !suspended && !waitForReentry.current)}>
    <Tooltip.Trigger asChild ref={trigger} onPointerLeave={() => { waitForReentry.current = false; }}>{children}</Tooltip.Trigger>
    <Tooltip.Portal><Tooltip.Content className="card-hand-tooltip" side="bottom" align="end" sideOffset={6} collisionPadding={8}>
      <header><strong><HandIcon size={16} mine={inMyHand} />{holders.length ? t.held : t.empty}</strong>{shortcut && <Keys combo={shortcut} />}</header>
      {holders.length > 0 && <ul>{holders.map(holder => <li key={holder.id}>
        <OwnerLabel owner={holder.id} members={members} label={holder.label} /><span className="card-hand-slot">{holder.slot === undefined ? t.noSlot : `#${holder.slot}`}</span>
      </li>)}</ul>}
      <div className="card-hand-hint-actions">
        {holders.length > 0 && <span>{t.open}</span>}
        {unavailable && <span>{unavailable}</span>}
        {!unavailable && !holders.length && <span>{t.add}</span>}
        {!unavailable && holders.length > 0 && <span role="group" aria-label={t.toggle(toggleShortcut.name, inMyHand)}>{t.toggle(toggleShortcut.display, inMyHand)}</span>}
      </div>
      <Tooltip.Arrow />
    </Tooltip.Content></Tooltip.Portal>
  </Tooltip.Root></Tooltip.Provider>;
}
