import * as Dialog from '@radix-ui/react-dialog';
import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import * as Tooltip from '@radix-ui/react-tooltip';
import { warmMount } from './warmup-mount.tsx';

const keepFocus = (event: Event) => event.preventDefault();

// 2026-11-26: the first open layer needs portal and positioning effects. Keep their targets inside the inert
// host; modal scroll locks, autofocus and restoring focus to a hidden trigger would affect the real workspace.
// 2026-11-27: one layer per mount. Committed together, their positioning and focus effects formed one long task
// before the board opened.
export const warmLayers: readonly ((signal: AbortSignal) => Promise<void>)[] = [
  signal => warmMount(host => <Dialog.Root open modal={false}><Dialog.Trigger /><Dialog.Portal container={host}>
    <Dialog.Content aria-describedby={undefined} onOpenAutoFocus={keepFocus} onCloseAutoFocus={keepFocus}><Dialog.Title /></Dialog.Content>
  </Dialog.Portal></Dialog.Root>, signal),
  signal => warmMount(host => <DropdownMenu.Root open modal={false}><DropdownMenu.Trigger /><DropdownMenu.Portal container={host}>
    <DropdownMenu.Content onCloseAutoFocus={keepFocus}><DropdownMenu.Item /></DropdownMenu.Content>
  </DropdownMenu.Portal></DropdownMenu.Root>, signal),
  signal => warmMount(host => <Tooltip.Provider><Tooltip.Root open><Tooltip.Trigger /><Tooltip.Portal container={host}><Tooltip.Content><span /></Tooltip.Content></Tooltip.Portal></Tooltip.Root></Tooltip.Provider>, signal),
];
