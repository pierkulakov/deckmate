import * as Dialog from '@radix-ui/react-dialog';
import { X } from 'lucide-react';
import type { ComponentProps, ReactNode } from 'react';
import { Button } from './button.tsx';

// 2026-11-18: the title and description keep their Radix IDs; actions stay with the dialog that owns dismissal.
export function DialogHeader({ title, titleHint, description, className = '', headingClassName = '', children }: {
  title: ReactNode; titleHint?: string; description?: ReactNode; className?: string; headingClassName?: string; children?: ReactNode;
}) {
  const heading = <Dialog.Title className="dialog-title" title={titleHint}>{title}</Dialog.Title>;
  return <header className={className ? `dialog-head ${className}` : 'dialog-head'}>
    {description == null ? heading : <div className={headingClassName ? `dialog-heading ${headingClassName}` : 'dialog-heading'}>
      {heading}<Dialog.Description className="dialog-caption">{description}</Dialog.Description>
    </div>}
    {children}
  </header>;
}

export function DialogCloseButton({ iconSize = 17, ...props }: ComponentProps<'button'> & { 'aria-label': string; iconSize?: number }) {
  return <Button type="button" variant="ghost" size="icon" {...props}><X size={iconSize} /></Button>;
}
