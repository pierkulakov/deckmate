import type { ComponentProps, JSX, ReactNode, Ref } from 'react';
import type { CatalogCard, CatalogMember, CatalogView } from '../../src/catalog-contracts.ts';
import { defineText, useLang, useText } from '../i18n.ts';
import { CardOwnerAvatar, memberForOwner, ownerInitials } from './CardOwnerAvatar.tsx';
import { TagTitlePrefix } from './CardTags.tsx';
import { EffortIcon } from './EffortIcon.tsx';
import { PriorityIcon } from './PriorityIcon.tsx';
import { Button } from './ui/button.tsx';
import '../card-preview.css';

const text = defineText({ effort: 'Effort', priority: 'Priority' }, { effort: 'Оценка', priority: 'Приоритет' });

type Attributes<Tag extends keyof JSX.IntrinsicElements> = ComponentProps<Tag> & { [name: `data-${string}`]: string | boolean | undefined };

const classes = (...names: (string | false | undefined)[]) => names.filter(Boolean).join(' ');

export interface CardSheetProps {
  /** The frame of the card; its class names follow the material's own. */
  frame: Attributes<'aside'>;
  mainClassName?: string;
  /** Where the card lives, at the start of the header strip. */
  context: ReactNode;
  contextClassName?: string;
  /** The controls at the end of the header strip. */
  tools: ReactNode;
  /** A bar between the header and the sheet: the Hero a Sub Card belongs to. */
  parent?: ReactNode;
  sheet?: Attributes<'div'>;
  /** What the sheet shows above its band. */
  children: ReactNode;
  /** The metal band that closes the sheet, with its marks as children. */
  band: Attributes<'footer'>;
  /** The band carries the soft light that drifts towards the pointer. */
  glare?: boolean;
  /** The action rail beside the sheet, with its buttons as children. */
  rail: Attributes<'nav'>;
  /** Dialogs that belong to the card, inside its frame. */
  layers?: ReactNode;
}

/**
 * 2026-12-07: the material of an open card: the header strip, the sheet with its band, and the action rail. The open
 * card, the New Card panel and the material sample of a first run (material-sample.tsx) draw it through this one
 * component, so the sample cannot drift from what a card looks like.
 */
export function CardSheet({ frame, mainClassName, context, contextClassName, tools, parent, sheet, children, band, glare = false, rail, layers }: CardSheetProps) {
  const { children: marks, ...bandAttributes } = band;
  return <aside {...frame} className={classes('card-preview has-action-rail', frame.className)}>
    <div className={classes('card-preview-main', mainClassName)}>
      <header className="card-preview-header">
        <div className={classes('card-preview-context', contextClassName)}>{context}</div>
        <div className="card-preview-tools">{tools}</div>
      </header>
      {parent}
      <div {...sheet} className={classes('card-preview-sheet', sheet?.className)}>
        {children}
        <footer {...bandAttributes} className={classes('card-preview-material-band', band.className)}>
          {glare && <span className="card-material-glare" aria-hidden="true" />}
          {marks}
        </footer>
      </div>
    </div>
    <nav {...rail} className={classes('card-preview-action-rail', rail.className)} />
    {layers}
  </aside>;
}

/** The title of a card on its sheet, as the sheet shows it before the text of the card arrives. */
export function CardSheetTitle({ ref, card, definitions }: { ref?: Ref<HTMLHeadingElement>; card: CatalogCard; definitions: CatalogView['projectTags'] }) {
  return <article className="card-preview-reading"><div className="card-content-heading">
    <h2 ref={ref} tabIndex={-1} className="card-preview-title"><TagTitlePrefix tags={card.tags} definitions={definitions} />{card.title}</h2>
  </div></article>;
}

export type CardSheetMark = 'effort' | 'owner' | 'priority';

/**
 * The marks on the band of an open card: effort and priority at its ends and the owner's medallion on its upper edge. A
 * Doc Card carries only the medallion. `control` gives a mark its behaviour; a sheet that only shows the marks passes
 * none. `children` follow the marks: a word count, the progress of a Hero's Sub Cards.
 */
export function CardSheetMarks({ card, members, effort, control, children }: {
  card: CatalogCard; members: CatalogMember[]; effort: ReactNode; control?: (mark: CardSheetMark) => Attributes<'button'>; children?: ReactNode;
}) {
  const t = useText(text);
  const lang = useLang();
  const owner = memberForOwner(card.owner, members);
  const initials = ownerInitials(owner?.label ?? card.owner, lang);
  return <>
    {card.kind !== 'doc' && <Button type="button" variant="ghost" size="sm" className="card-preview-property-shortcut" data-quick-settings-tab="effort" {...control?.('effort')}>
      <span className="card-preview-property-label">{t.effort}</span><EffortIcon size={22} /><strong>{effort ?? '—'}</strong></Button>}
    <Button type="button" variant="ghost" size="sm" className="card-preview-owner-shortcut" data-quick-settings-tab="owner" {...control?.('owner')}>
      {initials && <span className="card-preview-owner-initials" aria-hidden="true">{initials}</span>}
      {/* 2026-11-11: the corner badge names an agent; a person is already named by the initials. */}
      {(!initials || owner?.kind === 'agent') && <CardOwnerAvatar owner={card.owner} members={members} />}</Button>
    {card.kind !== 'doc' && <Button type="button" variant="ghost" size="sm" className="card-preview-property-shortcut" data-quick-settings-tab="priority" {...control?.('priority')}>
      <span className="card-preview-property-label">{t.priority}</span><PriorityIcon priority={card.priority} size={22} /></Button>}
    {children}
  </>;
}
