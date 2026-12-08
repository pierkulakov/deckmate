import { useEffect, useId, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, type FocusEvent, type KeyboardEvent, type Ref } from 'react';
import { createPortal } from 'react-dom';
import { Bold, Italic, Strikethrough, Hash, Smile, Image, Code, Heading1, Heading2, Heading3, Link, List, ListOrdered, Minus, Quote, SquareCheck, Table2, UserRound, type LucideIcon } from 'lucide-react';
import type { CatalogView } from '../../src/catalog-contracts.ts';
import { editorCaretMirror, editorPastedCardLink, getEditorOptions, getEditorTrigger, insertEditorCommand, type EditorCommand } from '../editor-commands.ts';
import { formatEditorSelection, moveEditorLines, type EditorFormat, type EditorReplacement } from '../editor-formatting.ts';
import { CardOwnerAvatar } from './CardQuickSettings.tsx';
import { EditorMediaInsert } from './EditorMediaInsert.tsx';
import { cardFocusPortal } from './CardFocusMode.tsx';
import { cardIcons } from './CatalogCardTile.tsx';
import { TagBadge } from './CardTags.tsx';
import { EmptyState } from './EmptyState.tsx';
import { defineText, useLang, useText } from '../i18n.ts';
import { moveFocus } from '../focus.ts';
import { formatShortcut, primaryModifierPressed, shortcutDisplay, type KeyCombo } from '../shortcut-format.ts';
import '../editor-commands.css';

const text = defineText({
  bold: 'Bold',
  italic: 'Italic',
  strike: 'Strikethrough',
  code: 'Code',
  link: 'Link',
  defaultLabel: 'Card text: first line is the title',
  cards: 'Cards',
  members: 'Members',
  commands: 'Commands',
  projectTags: 'Insert # in text',
  media: 'Images and videos in the text',
  emoji: 'Emoji',
  formatSelection: 'Format selected text',
  primaryKeys: 'Ctrl/⌘',
  newTag: 'Keep typing and finish with a space. To assign a tag, select it in Properties.',
  noMedia: 'There are no images or videos in the text yet. Paste a file or drag it into the field.',
  noCommands: 'No matching commands.',
  showCommands: 'Show all commands',
  choose: (keys: string) => `${keys} select`,
  insert: (enter: string, tab: string) => `${enter} / ${tab} insert`,
  close: (escape: string) => `${escape} close`,
  moveLines: (up: string, down: string) => `${up}/${down} move lines`,
}, {
  bold: 'Жирный',
  italic: 'Курсив',
  strike: 'Зачёркнутый',
  code: 'Код',
  link: 'Ссылка',
  defaultLabel: 'Текст карточки: первая строка — название',
  cards: 'Карточки',
  members: 'Участники',
  commands: 'Команды',
  projectTags: 'Вставить # в текст',
  media: 'Картинки и видео в тексте',
  emoji: 'Эмодзи',
  formatSelection: 'Форматирование выделенного текста',
  primaryKeys: 'Ctrl/⌘',
  newTag: 'Продолжайте ввод и завершите пробелом. Чтобы назначить тег, выберите его в свойствах.',
  noMedia: 'В тексте ещё нет картинок и видео. Вставьте файл из буфера или перетащите его в поле.',
  noCommands: 'Подходящих команд нет.',
  showCommands: 'Показать все команды',
  choose: (keys: string) => `${keys} выбор`,
  insert: (enter: string, tab: string) => `${enter} / ${tab} вставить`,
  close: (escape: string) => `${escape} закрыть`,
  moveLines: (up: string, down: string) => `${up} / ${down} — переместить строки`,
});

const commandIcons: Record<string, LucideIcon> = { 'heading-1': Heading1, 'heading-2': Heading2, 'heading-3': Heading3,
  'bullet-list': List, 'numbered-list': ListOrdered, checkbox: SquareCheck, quote: Quote, code: Code, divider: Minus, table: Table2, link: Link, member: UserRound, tag: Hash, emoji: Smile, media: Image };

const formats: { id: EditorFormat; label: EditorFormat; shortcut: KeyCombo; Icon: LucideIcon }[] = [
  { id: 'bold', label: 'bold', shortcut: { key: 'KeyB', modifiers: ['primary'] }, Icon: Bold },
  { id: 'italic', label: 'italic', shortcut: { key: 'KeyI', modifiers: ['primary'] }, Icon: Italic },
  { id: 'strike', label: 'strike', shortcut: { key: 'KeyX', modifiers: ['primary', 'shift'] }, Icon: Strikethrough },
  { id: 'code', label: 'code', shortcut: { key: 'KeyE', modifiers: ['primary'] }, Icon: Code },
  { id: 'link', label: 'link', shortcut: { key: 'KeyK', modifiers: ['primary'] }, Icon: Link },
];
const formatKeys: Partial<Record<string, EditorFormat>> = { KeyB: 'bold', KeyI: 'italic', KeyE: 'code', KeyK: 'link' };

interface MenuPosition { left: number; top?: number; bottom?: number; width: number; maxHeight: number }

export interface EditorCommandHandle { insert: (markdown: string) => void; focus: () => void }

export function EditorCommandMenu({ id, value, onChange, catalog, disabled, label: textLabel, describedBy, invalid, maxLength = 201002, ref }: {
  id?: string;
  value: string;
  onChange: (value: string) => void;
  catalog: CatalogView;
  disabled: boolean;
  label?: string;
  describedBy?: string;
  invalid?: boolean;
  maxLength?: number;
  ref?: Ref<EditorCommandHandle>;
}) {
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const t = useText(text);
  const lang = useLang();
  const menuRef = useRef<HTMLDivElement>(null);
  const toolbarRef = useRef<HTMLDivElement>(null);
  const pendingSelection = useRef<{ start: number; end: number } | null>(null);
  const [selection, setSelection] = useState({ start: 0, end: 0 });
  const [focused, setFocused] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [selected, setSelected] = useState(0);
  const [position, setPosition] = useState<MenuPosition | null>(null);
  const reposition = useRef<(() => void) | null>(null);
  const [mediaRequest, setMediaRequest] = useState<{ files: File[]; start: number; end: number } | null>(null);
  const [dragging, setDragging] = useState(false);
  const menuId = useId();
  const trigger = useMemo(() => getEditorTrigger(value, selection.start, selection.end), [value, selection]);
  const options = useMemo(() => trigger ? getEditorOptions(trigger, catalog, value) : [], [trigger, catalog, value, lang]);
  const active = Boolean(trigger && focused && !disabled && !dismissed);
  const formatting = focused && !disabled && selection.start !== selection.end && !mediaRequest;
  const selectedIndex = Math.min(selected, Math.max(0, options.length - 1));

  useImperativeHandle(ref, () => ({
    focus: () => moveFocus(textareaRef.current, { preventScroll: true }),
    insert: markdown => {
      const textarea = textareaRef.current;
      if (!textarea || disabled || mediaRequest) return;
      const { selectionStart: start, selectionEnd: end } = textarea;
      applyReplacement({ value: value.slice(0, start) + markdown + value.slice(end), start: start + markdown.length, end: start + markdown.length });
    },
  }));

  useEffect(() => { setSelected(0); }, [trigger?.kind, trigger?.start, trigger?.query]);

  useLayoutEffect(() => {
    const requested = pendingSelection.current;
    if (!requested || !textareaRef.current) return;
    pendingSelection.current = null;
    moveFocus(textareaRef.current);
    textareaRef.current.setSelectionRange(requested.start, requested.end);
    setSelection(requested);
  }, [value]);

  useLayoutEffect(() => {
    if (!active && !formatting) { setPosition(null); return; }
    const textarea = textareaRef.current;
    if (!textarea) return;
    const mirror = editorCaretMirror(textarea);
    let frame = 0;
    function updatePosition() {
      frame = 0;
      if (!textarea) return;
      const box = textarea.getBoundingClientRect();
      let visibleTop = Math.max(0, box.top);
      let visibleBottom = Math.min(window.innerHeight, box.bottom);
      for (let ancestor = textarea.parentElement; ancestor; ancestor = ancestor.parentElement) {
        if (!/(auto|scroll|hidden|clip)/u.test(getComputedStyle(ancestor).overflowY)) continue;
        const bounds = ancestor.getBoundingClientRect();
        visibleTop = Math.max(visibleTop, bounds.top);
        visibleBottom = Math.min(visibleBottom, bounds.bottom);
      }
      const caret = mirror.measure(box);
      if (caret.top + caret.height < visibleTop || caret.top > visibleBottom) { setPosition(null); return; }
      const width = Math.min(formatting ? 190 : 360, window.innerWidth - 16);
      const below = window.innerHeight - caret.top - caret.height - 12;
      const above = caret.top - 12;
      const openAbove = formatting ? above > 44 : below < 180 && above > below;
      const maxHeight = Math.min(360, Math.max(80, openAbove ? above : below));
      setPosition({ left: Math.max(8, Math.min(caret.left, window.innerWidth - width - 8)),
        ...(openAbove ? { bottom: window.innerHeight - caret.top + 4 } : { top: Math.max(8, caret.top + caret.height + 4) }), width, maxHeight });
    }
    const schedule = () => { if (!frame) frame = requestAnimationFrame(updatePosition); };
    reposition.current = schedule;
    updatePosition();
    const observer = new ResizeObserver(schedule);
    observer.observe(textarea);
    window.addEventListener('resize', schedule);
    window.addEventListener('scroll', schedule, true);
    return () => {
      observer.disconnect(); mirror.dispose(); cancelAnimationFrame(frame); reposition.current = null;
      window.removeEventListener('resize', schedule);
      window.removeEventListener('scroll', schedule, true);
    };
  }, [active, formatting]);
  useLayoutEffect(() => reposition.current?.(), [value, selection, options.length]);

  useEffect(() => {
    menuRef.current?.querySelector<HTMLElement>('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' });
  }, [selectedIndex, options, position !== null]);

  function readSelection(textarea: HTMLTextAreaElement) {
    setSelection({ start: textarea.selectionStart, end: textarea.selectionEnd });
  }

  function insert(command: EditorCommand) {
    if (!trigger || !textareaRef.current) return;
    const replacement = insertEditorCommand(value, trigger, command);
    setDismissed(!['mention', 'tag', 'emoji', 'media'].includes(command.id));
    setSelected(0);
    applyReplacement(replacement);
  }

  function applyReplacement(replacement: EditorReplacement) {
    const textarea = textareaRef.current;
    if (!textarea || replacement.value.length > textarea.maxLength) return;
    if (replacement.value === value) return;
    pendingSelection.current = replacement;
    moveFocus(textarea);
    // 2026-11-04: browser editing keeps keyboard undo for formatting and picker insertions.
    let start = 0;
    while (start < value.length && start < replacement.value.length && value[start] === replacement.value[start]) start++;
    let oldEnd = value.length;
    let newEnd = replacement.value.length;
    while (oldEnd > start && newEnd > start && value[oldEnd - 1] === replacement.value[newEnd - 1]) { oldEnd--; newEnd--; }
    textarea.setSelectionRange(start, oldEnd);
    let inserted = false;
    try { inserted = typeof document.execCommand === 'function' && document.execCommand('insertText', false, replacement.value.slice(start, newEnd)); }
    catch { /* The controlled input still handles the replacement when native editing is unavailable. */ }
    if (!inserted) onChange(replacement.value);
  }

  function formatSelection(format: EditorFormat) {
    setDismissed(true);
    const textarea = textareaRef.current;
    const actual = textarea ? { start: textarea.selectionStart, end: textarea.selectionEnd } : selection;
    applyReplacement(formatEditorSelection(value, actual, format));
  }

  function requestMedia(files: File[]) {
    const media = files.filter(file => /^(?:image|video)\//u.test(file.type));
    if (!media.length || disabled) return;
    setDismissed(true);
    setMediaRequest({ files: media, ...selection });
  }

  function leaveEditor(event: FocusEvent<HTMLElement>) {
    const next = event.relatedTarget;
    if (next instanceof Node && (next === textareaRef.current || menuRef.current?.contains(next) || toolbarRef.current?.contains(next))) return;
    setFocused(false);
    setDismissed(false);
  }

  function returnFromPopup(event: KeyboardEvent<HTMLDivElement>) {
    if (event.nativeEvent.isComposing) return;
    const backTab = event.key === 'Tab' && event.shiftKey && event.target === event.currentTarget.querySelector('button');
    if (!backTab && event.key !== 'Escape') return;
    event.preventDefault(); event.stopPropagation();
    moveFocus(textareaRef.current);
    if (!backTab) setDismissed(true);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (disabled || mediaRequest) return;
    if (event.nativeEvent.isComposing) return;
    if (primaryModifierPressed(event) && !event.altKey) {
      let format: EditorFormat | undefined;
      if (!event.shiftKey) format = formatKeys[event.code];
      if (event.shiftKey && event.code === 'KeyX') format = 'strike';
      if (format) { event.preventDefault(); event.stopPropagation(); formatSelection(format); return; }
    }
    if (event.altKey && !event.ctrlKey && !event.metaKey && (event.key === 'ArrowUp' || event.key === 'ArrowDown')) {
      event.preventDefault(); event.stopPropagation();
      applyReplacement(moveEditorLines(value, { start: event.currentTarget.selectionStart, end: event.currentTarget.selectionEnd }, event.key === 'ArrowUp' ? -1 : 1));
      return;
    }
    if (!position || event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.key === 'Tab' && !event.shiftKey) {
      const popupAction = toolbarRef.current?.querySelector('button') ?? menuRef.current?.querySelector<HTMLButtonElement>('.ui-empty button');
      if (popupAction) { event.preventDefault(); event.stopPropagation(); moveFocus(popupAction); return; }
    }
    if (!active) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      setDismissed(true);
    } else if (options.length && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
      event.preventDefault();
      event.stopPropagation();
      setSelected((selectedIndex + (event.key === 'ArrowDown' ? 1 : options.length - 1)) % options.length);
    } else if ((event.key === 'Enter' || (event.key === 'Tab' && !event.shiftKey)) && options[selectedIndex]) {
      event.preventDefault();
      event.stopPropagation();
      insert(options[selectedIndex]);
    }
  }

  const visible = active && position !== null;
  const hasSuggestions = visible && options.length > 0;
  const portal = position ? cardFocusPortal(textareaRef.current) : undefined;
  const labels = { card: t.cards, member: t.members, command: t.commands, tag: t.projectTags, emoji: t.emoji, media: t.media };
  const label = trigger ? labels[trigger.kind] : t.commands;
  const emptyMessage = trigger?.kind === 'media' ? t.noMedia : undefined;
  function clearQuery() {
    if (!trigger) return;
    const start = selection.start - trigger.query.length;
    applyReplacement({ value: value.slice(0, start) + value.slice(selection.start), start, end: start });
  }
  let empty = <EmptyState message={emptyMessage} />;
  if (trigger?.query.trim()) {
    empty = trigger.kind === 'command' ? <EmptyState className="editor-command-empty" message={t.noCommands} action={{ label: t.showCommands, onClick: clearQuery }} />
      : <EmptyState variant="filtered" onReset={clearQuery} />;
  }
  const { up, down, enter, tab, escape, moveUp, moveDown } = useMemo(() => ({
    up: formatShortcut({ key: 'ArrowUp' }), down: formatShortcut({ key: 'ArrowDown' }),
    enter: formatShortcut({ key: 'Enter' }), tab: formatShortcut({ key: 'Tab' }), escape: formatShortcut({ key: 'Escape' }),
    moveUp: formatShortcut({ key: 'ArrowUp', modifiers: ['alt'] }), moveDown: formatShortcut({ key: 'ArrowDown', modifiers: ['alt'] }),
  }), [lang]);
  return <>
    <textarea ref={textareaRef} id={id} className={'card-edit-text' + (dragging ? ' is-dragging-media' : '')} aria-label={textLabel ?? t.defaultLabel} autoFocus spellCheck={false}
      value={value} maxLength={maxLength} disabled={disabled} readOnly={Boolean(mediaRequest)} aria-autocomplete="list" aria-haspopup="listbox"
      aria-describedby={[describedBy, hasSuggestions && `${menuId}-help`].filter(Boolean).join(' ') || undefined} aria-invalid={invalid || undefined}
      aria-controls={visible ? menuId : undefined} aria-activedescendant={hasSuggestions ? `${menuId}-${selectedIndex}` : undefined}
      onChange={event => { setDismissed(false); readSelection(event.currentTarget); onChange(event.currentTarget.value); }}
      onPaste={event => {
        if (mediaRequest) { event.preventDefault(); return; }
        const files = Array.from(event.clipboardData.files);
        if (files.some(file => /^(?:image|video)\//u.test(file.type))) { event.preventDefault(); requestMedia(files); return; }
        const link = editorPastedCardLink(event.clipboardData.getData('text/plain'), catalog);
        if (link) { event.preventDefault(); applyReplacement({ value: value.slice(0, selection.start) + link + value.slice(selection.end), start: selection.start + link.length, end: selection.start + link.length }); }
      }}
      onDragOver={event => { if (event.dataTransfer.types.includes('Files')) { event.preventDefault(); setDragging(true); event.dataTransfer.dropEffect = 'copy'; } }}
      onDragLeave={() => setDragging(false)}
      onDrop={event => {
        if (event.dataTransfer.files.length) event.preventDefault();
        setDragging(false);
        // 2026-11-16: the open insert dialog owns the pending files; replacing them would desync its per-file path state.
        if (!mediaRequest) requestMedia(Array.from(event.dataTransfer.files));
      }}
      onSelect={event => readSelection(event.currentTarget)} onKeyDown={handleKeyDown}
      onFocus={event => { setFocused(true); readSelection(event.currentTarget); }} onBlur={leaveEditor} />
    {mediaRequest && <EditorMediaInsert files={mediaRequest.files} disabled={disabled}
      onCancel={() => { setMediaRequest(null); moveFocus(textareaRef.current); }}
      onInsert={markdown => {
        applyReplacement({ value: value.slice(0, mediaRequest.start) + markdown + value.slice(mediaRequest.end), start: mediaRequest.start + markdown.length, end: mediaRequest.start + markdown.length });
        setMediaRequest(null);
      }} />}
    {formatting && position && createPortal(<div ref={toolbarRef} className="editor-format-toolbar" role="toolbar" aria-label={t.formatSelection} onBlur={leaveEditor} onKeyDown={returnFromPopup}
      style={{ left: position.left, top: position.top, bottom: position.bottom }} onPointerDown={event => event.preventDefault()}>
      {formats.map(({ id, label: formatLabel, shortcut, Icon }) => <button key={id} type="button" title={`${t[formatLabel]} · ${shortcutDisplay(shortcut, formatShortcut(shortcut, 'windows').display.replace(/^Ctrl/u, t.primaryKeys))}`} aria-label={t[formatLabel]} onClick={() => formatSelection(id)}><Icon size={16} /></button>)}
    </div>, portal ?? document.body)}
    {visible && createPortal(<div ref={menuRef} className="editor-command-menu" style={position} onPointerDown={event => event.preventDefault()} onBlur={leaveEditor} onKeyDown={returnFromPopup}>
      <div className="editor-command-heading">{label}<span>{options.length}</span></div>
      <div id={menuId} role={hasSuggestions ? 'listbox' : 'group'} aria-label={label} className="editor-command-options">
        {options.map((option, index) => {
          const Icon = option.cardKind ? cardIcons[option.cardKind] : commandIcons[option.icon];
          const isTag = trigger?.kind === 'tag';
          const tagDefinition = isTag ? catalog.projectTags?.find(tag => tag.name === option.id) : undefined;
          const detail = option.detail;
          return <button type="button" role="option" tabIndex={-1} id={`${menuId}-${index}`} key={option.id} aria-selected={index === selectedIndex}
            className="editor-command-option" title={`${option.label} · ${detail}`} onPointerMove={() => setSelected(index)} onClick={() => insert(option)}>
            {!isTag && (option.memberId ? <CardOwnerAvatar owner={option.label} members={catalog.members ?? []} /> : <Icon size={16} aria-hidden="true" />)}
            {option.emoji && <span className="editor-command-emoji" aria-hidden="true">{option.emoji}</span>}
            <span className="editor-command-label">{isTag ? <TagBadge name={option.id} definition={tagDefinition} /> : option.label}</span>
            <span className={option.cardKind ? 'editor-command-deck' : 'editor-command-detail'}>{detail}</span>
          </button>;
        })}
        {!options.length && empty}
        {!options.length && trigger?.kind === 'tag' && <EmptyState message={t.newTag} />}
      </div>
      <div id={`${menuId}-help`} className="editor-command-footer">
        {hasSuggestions && <><span role="group" aria-label={t.choose(`${up.name}, ${down.name}`)}>{t.choose(`${up.display}${down.display}`)}</span>
          <span role="group" aria-label={t.insert(enter.name, tab.name)}>{t.insert(enter.display, tab.display)}</span></>}
        <span role="group" aria-label={t.close(escape.name)}>{t.close(escape.display)}</span>
        <span role="group" aria-label={t.moveLines(moveUp.name, moveDown.name)}>{t.moveLines(moveUp.display, moveDown.display)}</span>
      </div>
    </div>, portal ?? document.body)}
  </>;
}
