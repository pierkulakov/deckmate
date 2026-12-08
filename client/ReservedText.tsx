import type { ReactNode } from 'react';
import { useLang, type Lang } from './i18n.ts';
import './reserved-text.css';

export interface ReservedTextProps {
  values: Record<Lang, string>;
  lang?: Lang;
  className?: string;
}

/** 2026-11-13: both translations size one cell without adding a second accessible label or replacing its DOM. */
export function ReservedText({ values, lang, className = '' }: ReservedTextProps) {
  const current = useLang();
  const language = lang ?? current;
  return <span className={`reserved-text ${className}`} data-reserve={values[language === 'en' ? 'ru' : 'en']}>
    <span>{values[language]}</span>
  </span>;
}

/** 2026-12-07: a label and its other state (Save and Saving…) size one cell the same way, so a control keeps its width,
 *  and its row its wrapping, when the state changes; the shown text stays centred in the cell and is the accessible
 *  name alone. */
export function ReservedState({ shown, other }: { shown: string; other: string }) {
  return <span className="reserved-text" data-align="center" data-reserve={other}><span>{shown}</span></span>;
}

/**
 * 2026-12-08: a control with a drawn edge shows the width it reserves: an outlined button sized for the longer
 * language stands half empty in the shorter one. Here the control keeps the width of its own words, and the slot around
 * it holds the place instead: a hidden copy of the control in the other language sizes the slot, so a language switch
 * still moves nothing outside it. `reserve` renders the control's content; `reserveClassName` repeats the classes that
 * give the control its box.
 */
export function ReservedSlot({ children, reserve, reserveClassName, className = '' }: {
  children: ReactNode; reserve: (lang: Lang) => ReactNode; reserveClassName: string; className?: string;
}) {
  const language = useLang();
  return <span className={`reserved-slot ${className}`}>
    {children}
    <span className={`reserved-slot-reserve ${reserveClassName}`} aria-hidden="true" inert>{reserve(language === 'en' ? 'ru' : 'en')}</span>
  </span>;
}

export interface ReservedGroupProps {
  /** The group in one language: called for the shown language and, hidden, for the other one. No ids inside. */
  children: (lang: Lang) => ReactNode;
  /** Other states of the same control (Details and Collapse) that must fit the same box; hidden in both languages. */
  alternatives?: readonly ((lang: Lang) => ReactNode)[];
  align?: 'start' | 'center' | 'end';
  lang?: Lang;
  className?: string;
}

/**
 * 2026-11-29: a label that travels with an icon, an arrow or a count reserves width as one group. ReservedText held only
 * the words, so the spare width of the longer translation sat between the label and its arrow ("Open tasks      →") or
 * between a centred label and its icon. Here the hidden copy in the other language sizes the box and the shown copy
 * stays tight inside it, aligned as asked; a language switch still moves nothing outside the box.
 */
export function ReservedGroup({ children, alternatives = [], align = 'start', lang, className = '' }: ReservedGroupProps) {
  const current = useLang();
  const language = lang ?? current;
  return <span className={`reserved-group ${className}`} data-align={align}>
    <span className="reserved-group-shown">{children(language)}</span>
    <span className="reserved-group-reserve" aria-hidden="true" inert>{children(language === 'en' ? 'ru' : 'en')}</span>
    {alternatives.flatMap((render, index) => (['en', 'ru'] as const).map(other =>
      <span key={index + other} className="reserved-group-reserve" aria-hidden="true" inert>{render(other)}</span>))}
  </span>;
}
