import { useRef } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { moveFocus } from '../focus.ts';
import { useText } from '../i18n.ts';
import type { ShortcutScreen } from '../keyboard-shortcuts.ts';
import { prepareEntrance, usePreparedEntrance } from '../prepared-motion.ts';
import { preparedResource, preparedSection } from '../prepared-resource.ts';
import { DialogCloseButton, DialogHeader } from './ui/dialog-header.tsx';
import { shortcutsHelpText } from './shortcuts-help-text.ts';

export const shortcutsHelpResource = preparedResource(() => import('./ShortcutsHelpContent.tsx').then(module => ({ default: module.ShortcutsHelpContent })));
const ShortcutsHelpContent = preparedSection(shortcutsHelpResource);

export function ShortcutsHelpDialog({ open, screens, writable, vision, opener, onClose }: {
  open: boolean; screens: readonly ShortcutScreen[]; writable: boolean; vision: boolean; opener: HTMLElement | null; onClose: () => void;
}) {
  const t = useText(shortcutsHelpText);
  const content = useRef<HTMLDivElement>(null);
  const attachContent = usePreparedEntrance(content);
  return <Dialog.Root open={open} onOpenChange={next => { if (!next) onClose(); }}>
    <Dialog.Portal>
      <Dialog.Overlay ref={prepareEntrance} className="shortcuts-panel-overlay" />
      <Dialog.Content ref={attachContent} className="shortcuts-panel dialog-panel" tabIndex={-1}
        onOpenAutoFocus={event => { event.preventDefault(); moveFocus(content.current); }}
        onCloseAutoFocus={event => { event.preventDefault(); if (opener?.isConnected) moveFocus(opener, { preventScroll: true }); }}>
        <DialogHeader title={t.title} description={t.description}>
          <Dialog.Close asChild><DialogCloseButton className="dialog-close shortcuts-panel-close" aria-label={t.close} /></Dialog.Close>
        </DialogHeader>
        <ShortcutsHelpContent screens={screens} writable={writable} vision={vision} />
        <footer className="shortcuts-panel-foot dialog-foot">
          Deckmate · {t.license} · <a href="https://github.com/pierkulakov/deckmate" target="_blank" rel="noreferrer noopener">{t.sourceCode}</a>
        </footer>
      </Dialog.Content>
    </Dialog.Portal>
  </Dialog.Root>;
}
