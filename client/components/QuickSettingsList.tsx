import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type ElementType, type ReactNode } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { EmptyState } from './EmptyState.tsx';
import { defineText, locale, useLang, useText } from '../i18n.ts';
import { moveFocus } from '../focus.ts';
import '../deck-picker.css';
import { prepareEntrance } from '../prepared-motion.ts';
import { Keys } from './Keys.tsx';
import { exitFocus } from './ui/held-while-closing.tsx';
import { exitWhereEntranceStands } from '../exit-from-entrance.ts';

const text = defineText(
  { searchLabel: (title: string) => `Search ${title}`, choose: (title: string) => `Choose ${title}`,
    current: 'current', beforeKeys: 'Use ', beforeEnter: ' to navigate, ', afterEnter: ' to ', confirm: 'confirm' },
  { searchLabel: (title: string) => `Поиск: ${title}`, choose: (title: string) => `Выбрать: ${title}`,
    current: 'текущее', beforeKeys: '', beforeEnter: ' — выбор, ', afterEnter: ' — ', confirm: 'подтвердить' });

export interface QuickSettingsChoice {
  key: string;
  label: string;
  search?: string;
  icon?: ReactNode;
  detail?: ReactNode;
  group?: { key: string; label: string };
}

/** 2026-11-05: one search, list and keyboard path for all six properties and the New Card deck picker. */
// 2026-12-07: `heading` replaces the «Choose <title>» heading for a title that does not read as the object of «Choose».
export function QuickSettingsList({ title, heading, choices, current, disabled, searchDisabled = disabled, titleAs: Title = 'h3', tabs = false, onChoose }: {
  title: string; heading?: string; choices: QuickSettingsChoice[]; current: string; disabled: boolean;
  titleAs?: ElementType; tabs?: boolean; searchDisabled?: boolean; onChoose: (key: string) => void;
}) {
  const [query, setQuery] = useState('');
  const t = useText(text);
  const lang = useLang();
  const languageTag = locale(lang);
  const [active, setActive] = useState(current);
  const list = useRef<HTMLDivElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const id = useId();
  // 2026-12-07: on a touch screen a focused field raises the keyboard over half of the list; the current row takes focus.
  const [touch] = useState(() => typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches);
  const filtered = choices.filter(choice => [choice.label, choice.search, choice.group?.label].join(' ').toLocaleLowerCase(languageTag).includes(query.trim().toLocaleLowerCase(languageTag)));
  const activeIndex = filtered.findIndex(choice => choice.key === active);
  const optionId = (index: number) => id + '-option-' + index;

  useLayoutEffect(() => {
    const box = list.current;
    // 2026-11-10: no matches must not resize a populated picker and move its search caret.
    // An initially empty selector still measures its reset action; populated lists keep their scrollport.
    if (!box || query && choices.length) return;
    // 2026-11-09: filtering must not move the search caret when the popover opens above its anchor.
    box.style.height = '';
    box.style.height = `${Math.min(box.scrollHeight, parseFloat(getComputedStyle(box).maxHeight))}px`;
  }, [choices, query, filtered.length]);

  useEffect(() => {
    const start = touch ? list.current?.querySelector<HTMLElement>('[data-autofocus]') ?? list.current : search.current;
    if (document.activeElement !== start) moveFocus(start, { preventScroll: true });
  }, []);
  useEffect(() => {
    // 2026-11-05: scroll only this list; scrollIntoView also moves the card behind the popover.
    const box = list.current;
    if (!box) return;
    let revealedTop: number | null = null;
    const reveal = () => {
      const row = box.querySelector<HTMLElement>('[data-active="true"]');
      if (!row) return;
      const heading = row.parentElement?.querySelector<HTMLElement>('.deck-choice-space')?.offsetHeight ?? 0;
      // Measured against the list itself: offsetTop counts from whichever ancestor is positioned.
      const top = row.getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop;
      if (top - heading < box.scrollTop) box.scrollTop = top - heading;
      else if (top + row.offsetHeight > box.scrollTop + box.clientHeight) box.scrollTop = top + row.offsetHeight - box.clientHeight;
      revealedTop = box.scrollTop;
    };
    reveal();
    // 2026-11-29: the popover caps its height after this runs; on a low window the current deck was left half under the
    // hint line. Reveal it again when the list settles to a new size, but never over a scroll made since: pulling the
    // list back to the current row moved the option under a finger that was already on its way to it.
    const observer = new ResizeObserver(() => { if (box.scrollTop === revealedTop) reveal(); });
    observer.observe(box);
    return () => observer.disconnect();
  }, [active, query]);

  function choose(key: string | undefined) { if (key !== undefined && !disabled) onChoose(key); }
  const groups: { key: string; label?: string; choices: QuickSettingsChoice[] }[] = [];
  for (const choice of filtered) {
    const key = choice.group?.key ?? '';
    if (groups.at(-1)?.key !== key) groups.push({ key, label: choice.group?.label, choices: [] });
    groups.at(-1)!.choices.push(choice);
  }

  return <div className="deck-choice" onKeyDown={event => {
    // 2026-11-22: a key press hands the list back to the keyboard, so the active row shows its ring again.
    event.currentTarget.querySelector('.deck-choice-body')?.removeAttribute('data-pointer');
    if (event.nativeEvent.isComposing || event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault(); event.stopPropagation();
      if (!filtered.length || disabled) return;
      const step = event.key === 'ArrowDown' ? 1 : -1;
      setActive(filtered[activeIndex < 0 ? 0 : (activeIndex + step + filtered.length) % filtered.length].key);
    } else if (event.key === 'Enter' && (event.target === search.current || (event.target as Element).getAttribute('role') === 'option')) {
      event.preventDefault(); event.stopPropagation(); choose(filtered[activeIndex]?.key);
    }
  }}>
    <div className="deck-choice-body">
      <Title className="deck-choice-title dialog-title">{heading ?? t.choose(title)}</Title>
      <input ref={search} className="deck-choice-search control-well" type="search" role="combobox" aria-expanded="true" aria-controls={id + '-list'} aria-autocomplete="list"
        aria-activedescendant={activeIndex >= 0 ? optionId(activeIndex) : undefined} aria-label={t.searchLabel(title)}
        value={query} disabled={searchDisabled} data-autofocus={!touch || undefined} onChange={event => {
          const text = event.target.value;
          setQuery(text);
          const first = choices.find(choice => [choice.label, choice.search, choice.group?.label].join(' ').toLocaleLowerCase(languageTag).includes(text.trim().toLocaleLowerCase(languageTag)));
          setActive(first?.key ?? '');
        }} />
      <div ref={list} id={id + '-list'} className="deck-choice-list" role="listbox" aria-label={title} tabIndex={touch ? -1 : undefined}>
        {groups.map(group => <div key={group.key} role={group.label ? 'group' : undefined} aria-label={group.label} className="deck-choice-group">
          {group.label && <div className="deck-choice-space"><span title={group.label}>{group.label}</span></div>}
          {group.choices.map(choice => {
            const index = filtered.indexOf(choice);
            return <div key={choice.key} id={optionId(index)} role="option" aria-selected={choice.key === current} aria-disabled={disabled || undefined}
              data-active={choice.key === active} data-current={choice.key === current} className="deck-choice-option"
              tabIndex={touch ? -1 : undefined} data-autofocus={touch && choice.key === current || undefined}
              onPointerMove={event => {
                // 2026-11-22: the mark is set on the element at once, not through state. While the pointer drives the
                // list the hovered row is the cursor; the keyboard ring on the previously active row flashed for the
                // one frame between the hover moving and the state catching up.
                event.currentTarget.closest('.deck-choice-body')?.setAttribute('data-pointer', '');
                if (!disabled) setActive(choice.key);
              }} onMouseDown={event => event.preventDefault()} onClick={() => choose(choice.key)}>
              {choice.icon}<span className="deck-choice-name" title={choice.label}>{choice.label}</span>{choice.detail}
              {choice.key === current && <span className="deck-choice-current">{t.current}</span>}
            </div>;
          })}
        </div>)}
        {!filtered.length && (query.trim()
          ? <EmptyState variant="filtered" onReset={() => { setQuery(''); setActive(current); moveFocus(search.current); }} />
          : <EmptyState />)}
      </div>
    </div>
    <p className="deck-choice-hint">{t.beforeKeys}{tabs && <Keys combo={{ key: 'ArrowLeft' }} />}<Keys combo={{ key: 'ArrowUp' }} /><Keys combo={{ key: 'ArrowDown' }} />{tabs && <Keys combo={{ key: 'ArrowRight' }} />}{t.beforeEnter}<Keys combo={{ key: 'Enter' }} />{t.afterEnter}<button type="button" className="deck-choice-confirm" disabled={disabled || activeIndex < 0} onClick={() => choose(filtered[activeIndex]?.key)}>{t.confirm}</button>.</p>
  </div>;
}

let retreating: HTMLElement | null = null;

/** 2026-12-07: every caller unmounts the popover to close it, so Radix never sees it closed and cannot play its exit.
 *  An inert copy of its last picture takes its place and plays the exit the stylesheet names for data-state="closed";
 *  a popover that opens meanwhile replaces the copy rather than overlapping it. */
function retreatInPlace(node: HTMLElement) {
  if (!node.isConnected || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const copy = node.cloneNode(true) as HTMLElement;
  copy.dataset.state = 'closed';
  copy.inert = true;
  copy.setAttribute('aria-hidden', 'true');
  copy.removeAttribute('id');
  for (const named of copy.querySelectorAll('[id]')) named.removeAttribute('id');
  node.after(copy);
  // The copy keeps what the person saw: a typed filter and a scrolled list are state, not markup.
  const sources = node.querySelectorAll('*'), targets = copy.querySelectorAll('*');
  sources.forEach((source, index) => {
    const target = targets[index];
    if (source instanceof HTMLInputElement && target instanceof HTMLInputElement) target.value = source.value;
    if (source.scrollTop) target.scrollTop = source.scrollTop;
  });
  if (getComputedStyle(copy).animationName === 'none') { copy.remove(); return; }
  exitWhereEntranceStands(node, copy);
  retreating?.remove();
  retreating = copy;
  const finish = (event: AnimationEvent) => {
    if (event.target !== copy) return;
    copy.remove();
    if (retreating === copy) retreating = null;
  };
  copy.addEventListener('animationend', finish);
  copy.addEventListener('animationcancel', finish);
}

export function QuickSettingsPopover({ anchor, busy = false, onClose, children }: {
  anchor: HTMLElement | null; busy?: boolean; onClose: () => void; children: ReactNode;
}) {
  const content = useRef<HTMLDivElement>(null);
  const currentAnchor = useRef(anchor);
  const follow = useRef<((previous: HTMLElement | null, next: HTMLElement | null) => void) | null>(null);
  const outside = useRef(false);
  useLayoutEffect(() => {
    const previous = currentAnchor.current;
    currentAnchor.current = anchor;
    // 2026-11-26: the same portaled node survives a click on a different property; its ref need not reattach.
    if (previous !== anchor) follow.current?.(previous, anchor);
    if (!anchor) return;
    const expanded = anchor.getAttribute('aria-expanded');
    anchor.setAttribute('aria-expanded', 'true');
    return () => {
      if (expanded === null) anchor.removeAttribute('aria-expanded');
      else anchor.setAttribute('aria-expanded', 'false');
    };
  }, [anchor]);
  const attachContent = useCallback((node: HTMLDivElement | null) => {
    content.current = node;
    if (!node) return;
    let frame = 0;
    function measure() {
      const bounds = currentAnchor.current?.getBoundingClientRect();
      const width = Math.min(340, innerWidth - 16);
      const left = Math.max(8, Math.min((bounds?.left ?? innerWidth / 2) - 16, innerWidth - width - 8));
      // 2026-11-09: shortcuts can open a property whose medallion is below the phone viewport.
      const bottom = Math.max(8, Math.min(bounds?.bottom ?? 64, innerHeight - 8));
      const top = Math.max(8, Math.min(bounds?.top ?? 64, innerHeight - 8));
      const below = innerHeight - bottom - 16;
      const above = top - 16;
      const under = below >= node!.scrollHeight || below >= above;
      Object.assign(node!.style, { left: `${left}px`, width: `${width}px`, maxHeight: `${Math.max(100, under ? below : above)}px`,
        top: under ? `${bottom + 8}px` : '', bottom: under ? '' : `${innerHeight - top + 8}px` });
    }
    // 2026-11-26: the portal owns its box. Position the actual node before paint instead of rerendering
    // the picker at a guessed height before its content ref exists.
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    if (currentAnchor.current) observer.observe(currentAnchor.current);
    follow.current = (previous, next) => { if (previous) observer.unobserve(previous); if (next) observer.observe(next); measure(); };
    const schedule = (event: Event) => {
      if (event.type === 'scroll' && event.target instanceof Element && !event.target.contains(currentAnchor.current)) return;
      if (!frame) frame = requestAnimationFrame(() => { frame = 0; measure(); });
    };
    addEventListener('resize', schedule); addEventListener('scroll', schedule, true);
    retreating?.remove();
    retreating = null;
    const release = prepareEntrance(node);
    return () => { retreatInPlace(node); release?.(); content.current = null; follow.current = null; observer.disconnect(); cancelAnimationFrame(frame);
      removeEventListener('resize', schedule); removeEventListener('scroll', schedule, true); };
  }, []);

  return <Dialog.Root open modal={false} onOpenChange={open => { if (!open && !busy) onClose(); }}><Dialog.Portal>
    <Dialog.Content ref={attachContent} className="deck-picker-popover" aria-describedby={undefined} aria-busy={busy}
      onOpenAutoFocus={event => { event.preventDefault(); const field = content.current?.querySelector<HTMLElement>('[data-autofocus]');
        if (document.activeElement !== field) moveFocus(field, { preventScroll: true }); }}
      // 2026-11-29: the restore arrives a task after the popover is gone; focus that has moved on by then stays put.
      onCloseAutoFocus={exitFocus(event => { event.preventDefault(); if (!outside.current && anchor?.isConnected) moveFocus(anchor, { preventScroll: true }); })}
      onInteractOutside={event => {
        if (busy || (event.target instanceof Node && anchor?.contains(event.target))) event.preventDefault();
        else outside.current = true;
      }}
      onEscapeKeyDown={event => { event.stopPropagation(); if (busy) event.preventDefault(); }}>
      {children}
    </Dialog.Content>
  </Dialog.Portal></Dialog.Root>;
}
