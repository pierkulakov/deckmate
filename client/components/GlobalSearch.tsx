import { moveFocus } from '../focus.ts';
// Global card search opens with "/" from anywhere.
// The query language itself (words, tags, owners, deck:/kind:/state:, property and content filters, $ID / gd: / gc:
// navigation) lives in search-query.ts; active filters show as removable pills below the search bar.
import { useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent as ReactKeyboardEvent, type MouseEvent as ReactMouseEvent, type ReactNode } from 'react';
import { ArrowRight, Search, X } from 'lucide-react';
import type { CatalogCard, CatalogDeck, CatalogMember } from '../../src/catalog-contracts.ts';
import type { ProjectTag } from '../../src/project-tags.ts';
import type { WorkspaceSnapshot } from '../../src/workspace-contracts.ts';
import { useCatalog } from '../useCatalog.ts';
import { currentMember, onMemberChange, storedMemberId } from '../current-member.ts';
import { matchShortcut, shortcutTargetBlocked } from '../keyboard-shortcuts.ts';
import { ReservedText } from '../ReservedText.tsx';
import { RESULT_LIMIT, runSearch, parseSearch, toggleTagOr, withoutToken, suggestTagFilters, completeTagFilter, matchedTagsFirst, searchExcerpt, searchTagNames, searchWords, type FilterToken, type NavigationTarget, type TagFilterSuggestion } from '../search-query.ts';
import { cardIcons } from './CatalogCardTile.tsx';
import { memberForOwner, ownerProgressLabel } from './CardOwnerAvatar.tsx';
import { CardTags, TagBadge } from './CardTags.tsx';
import { CardFaceStatus, cardFaceStatus } from './CardIndicators.tsx';
import { CardMetrics } from './CardMetrics.tsx';
import { buildCatalogLookups } from '../catalog-lookups.ts';
import type { CardTileLookups } from '../card-tile-equality.ts';
import { defineText, locale, useLang, useText } from '../i18n.ts';
import { kindLabel } from '../locales/common.ts';
import { emitSignal } from '../onboarding/signals.ts';
import { EmptyState } from './EmptyState.tsx';
import { LoadingState } from './LoadingState.tsx';
import { ErrorState } from './ErrorState.tsx';
import { Button } from './ui/button.tsx';
import { Keys } from './Keys.tsx';
import { useHeldWhileClosing } from './ui/held-while-closing.tsx';
import { usePanelExit } from '../usePanelExit.ts';
import '../global-search.css';

const text = defineText({
  syntaxButton: 'Syntax',
  tagExample: 'Tag; use #a|#b to match either tag',
  ownerExample: 'Owner; @none finds unassigned cards',
  deckExample: 'Deck name or its beginning',
  stateExample: 'Cards in progress',
  advancedSyntax: 'More operators',
  syntaxTypes: 'Type and state',
  syntaxProperties: 'Card properties',
  syntaxText: 'Title, parent card, or exclusion',
  syntaxNavigation: 'Open a card or deck; Q finds your cards',
  // 2026-11-29: operators are data and stay as typed; the values after them are examples in the reader's language.
  milestoneExample: 'milestone:Title|none',
  titleExample: 't:title',
  parentExample: 'sub:card',
  excludeExample: '!exclude',
  openDeckExample: 'gd:Deck',
  openCardExample: 'gc:Card',
  searchCards: 'Search cards',
  searchPlaceholder: 'Search cards…',
  loading: 'Loading cards…',
  activeFilters: 'Active filters',
  removeFilter: 'Remove filter',
  removeFilterNamed: (raw: string) => `Remove filter: ${raw}`,
  disableOr: 'Any of the tags — turn off',
  enableOr: 'Show cards with any of the tags',
  or: 'or',
  results: 'Search results',
  syntax: 'Search syntax',
  close: 'Close search',
  noCards: 'The project has no cards yet.',
  noMatches: 'No matching cards.',
  resultCount: (count: string) => `Search results: ${count}.`,
  suggestionCount: (count: string) => `Tag suggestions: ${count}.`,
  invalidFilter: (raw: string) => `Unknown filter value: ${raw}.`,
  tryValues: (examples: string) => `Try ${examples} or remove this filter.`,
  tapAgain: 'Tap again to open',
  found: (total: number, limit: number) => `Found ${total.toLocaleString(locale())} — showing the first ${limit.toLocaleString(locale())}.`,
  goTo: (title: string) => `Go to: ${title}`,
  goToLabel: 'Go to:',
  deck: (title: string) => `Deck: ${title}`,
  open: (title: string) => `Open: ${title}`,
  tagSuggestions: 'Tag suggestions',
  applyTag: (name: string) => `Filter by tag: ${name}`,
  tagCards: (count: number) => `Cards: ${count.toLocaleString(locale())}`,
  moreTags: (count: string) => `Other tags: ${count}`,
}, {
  syntaxButton: 'Синтаксис',
  tagExample: 'Тег; #a|#b найдёт карточки с любым из тегов',
  ownerExample: 'Исполнитель; @none найдёт карточки без исполнителя',
  deckExample: 'Название колоды или его начало',
  stateExample: 'Карточки в работе',
  advancedSyntax: 'Другие операторы',
  syntaxTypes: 'Тип и состояние',
  syntaxProperties: 'Свойства карточки',
  syntaxText: 'Заголовок, родительская карточка или исключение',
  syntaxNavigation: 'Переход к карточке или колоде; Q — поиск ваших карточек',
  milestoneExample: 'milestone:Название|none',
  titleExample: 't:заголовок',
  parentExample: 'sub:карточка',
  excludeExample: '!исключить',
  openDeckExample: 'gd:Колода',
  openCardExample: 'gc:Карточка',
  searchCards: 'Поиск карточек',
  searchPlaceholder: 'Поиск карточек…',
  loading: 'Загружаем карточки…',
  activeFilters: 'Активные фильтры',
  removeFilter: 'Снять фильтр',
  removeFilterNamed: (raw: string) => `Снять фильтр: ${raw}`,
  disableOr: 'Любой из тегов — выключить',
  enableOr: 'Показать карточки с любым из тегов',
  or: 'или',
  results: 'Результаты поиска',
  syntax: 'Синтаксис поиска',
  close: 'Закрыть поиск',
  noCards: 'В проекте пока нет карточек.',
  noMatches: 'Нет подходящих карточек.',
  resultCount: (count: string) => `Результатов поиска: ${count}.`,
  suggestionCount: (count: string) => `Подсказок по тегам: ${count}.`,
  invalidFilter: (raw: string) => `Неизвестное значение фильтра: ${raw}.`,
  tryValues: (examples: string) => `Попробуйте ${examples} или снимите этот фильтр.`,
  tapAgain: 'Коснитесь ещё раз, чтобы открыть',
  found: (total: number, limit: number) => `Найдено ${total.toLocaleString(locale())} — показаны первые ${limit.toLocaleString(locale())}.`,
  goTo: (title: string) => `Перейти: ${title}`,
  goToLabel: 'Перейти:',
  deck: (title: string) => `Колода: ${title}`,
  open: (title: string) => `Открыть: ${title}`,
  tagSuggestions: 'Подсказки тегов',
  applyTag: (name: string) => `Фильтр по тегу: ${name}`,
  tagCards: (count: number) => `Карточек: ${count.toLocaleString(locale())}`,
  moreTags: (count: string) => `Другие теги: ${count}`,
});

function SearchSyntax() {
  const t = useText(text);
  return <section id="global-search-syntax" className="global-search-syntax" aria-label={t.syntax}>
    <dl>
      <div><dt><code>#production</code></dt><dd>{t.tagExample}</dd></div>
      <div><dt><code>@maya</code></dt><dd>{t.ownerExample}</dd></div>
      <div><dt><code>deck:production</code></dt><dd>{t.deckExample}</dd></div>
      <div><dt><code>state:started</code></dt><dd>{t.stateExample}</dd></div>
    </dl>
    <details>
      <summary>{t.advancedSyntax}</summary>
      <dl>
        <div><dt>{t.syntaxTypes}</dt><dd><code>kind:hero|task|doc</code> · <code>state:done|archived|deleted</code></dd></div>
        <div><dt>{t.syntaxProperties}</dt><dd><code>effort:3+|3-</code> · <code>priority:high|medium|low</code> · <code>run:current|future|past|none</code> · <code>{t.milestoneExample}</code> · <code>hand:in|not</code> · <code>due:today|soon|any</code></dd></div>
        <div><dt>{t.syntaxText}</dt><dd><code>{t.titleExample}</code> · <code>{t.parentExample}</code> · <code>{t.excludeExample}</code></dd></div>
        <div><dt>{t.syntaxNavigation}</dt><dd><code>$ID</code> · <code>{t.openDeckExample}</code> · <code>{t.openCardExample}</code></dd></div>
      </dl>
    </details>
  </section>;
}

type GoToTarget = Exclude<NavigationTarget, { kind: 'ambiguous' }>;

/** One combined list row: a navigation suggestion ("Go to: ...") or a plain search result. */
type SearchEntry = { type: 'tag'; suggestion: TagFilterSuggestion } | { type: 'navigation'; target: GoToTarget } | { type: 'card'; card: CatalogCard };

function SearchFilterLabel({ token, definitions = [] }: { token: FilterToken; definitions?: readonly ProjectTag[] }) {
  if (token.kind !== 'tag') return <span>{token.raw}</span>;
  const names = searchTagNames(token);
  return <span className="global-search-tag-filter">
    {token.negated && <span aria-hidden="true">!</span>}
    {names.map((name, index) => {
      const definition = definitions.find(tag => tag.name.toLocaleLowerCase('ru') === name.toLocaleLowerCase('ru'));
      return <span key={index} className="global-search-tag-alternative">
        {index > 0 && <span aria-hidden="true">|</span>}
        <TagBadge name={definition?.name ?? name} definition={definition} compact />
      </span>;
    })}
  </span>;
}

export function GlobalSearch({ snapshot, refreshKey, onOpenCard, onOpenDeck, disabled = false }: {
  snapshot: WorkspaceSnapshot;
  refreshKey: number;
  onOpenCard: (id: string) => void;
  onOpenDeck: (id: string) => void;
  disabled?: boolean;
}) {
  const { catalog, error, refresh } = useCatalog(snapshot, refreshKey, 'read');
  const t = useText(text);
  const lang = useLang();
  const [value, setValueState] = useState('');
  const [caret, setCaret] = useState(0);
  const completionCaret = useRef<number | null>(null);
  const [open, setOpenState] = useState(false);
  const pendingEnter = useRef<string | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [syntaxOpen, setSyntaxOpen] = useState(false);
  const [highlighted, setHighlighted] = useState(0);
  const [revealed, setRevealed] = useState<{ index: number; via: 'keyboard' | 'touch' } | null>(null);
  const [announcement, setAnnouncement] = useState('');
  const fieldRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const shortcutSession = useRef<{ opener: HTMLElement | null } | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const deferredValue = useDeferredValue(value);
  const [memberId, setMemberId] = useState(storedMemberId);
  useEffect(() => onMemberChange(setMemberId), []);
  const member = useMemo(() => memberId ? catalog?.members?.find(candidate => candidate.id === memberId) ?? null : currentMember(catalog?.members ?? []), [catalog, memberId]);
  useLayoutEffect(() => { if (expanded) moveFocus(inputRef.current); }, [expanded]);
  const results = useMemo(() => catalog && deferredValue.trim() ? runSearch(catalog, deferredValue, member?.id ?? null) : null, [catalog, deferredValue, member, lang]);
  // Ambiguous short references show an explanation above the list, outside keyboard navigation.
  const goTo = useMemo<GoToTarget[]>(() => results
    ? results.navigation.filter((target): target is GoToTarget => target.kind !== 'ambiguous')
    : [], [results]);
  const ambiguous = useMemo(() => results?.navigation.filter(target => target.kind === 'ambiguous') ?? [], [results]);
  const suggestions = useMemo(() => catalog ? suggestTagFilters(catalog, value, caret) : [], [catalog, value, caret]);
  const entries = useMemo<SearchEntry[]>(() => [
    ...suggestions.map(suggestion => ({ type: 'tag' as const, suggestion })),
    ...goTo.map(target => ({ type: 'navigation' as const, target })),
    ...results?.cards.map(card => ({ type: 'card' as const, card })) ?? [],
  ], [suggestions, goTo, results]);
  const showingResults = open && !disabled && Boolean(value.trim());
  const showingSyntax = syntaxOpen && !disabled;
  const popOpen = showingResults || showingSyntax;
  const popRef = useRef<HTMLDivElement>(null);
  const popExit = usePanelExit(popOpen, popRef);
  const hasListbox = showingResults && !error && Boolean(catalog && entries.length);
  const activeIndex = highlighted < entries.length ? highlighted : 0;
  const invalidFilters = deferredValue === value ? results?.invalidFilters : undefined;
  const resultCount = (results?.total ?? 0) + goTo.length;
  const count = (total: number) => total.toLocaleString(locale(lang));
  const limited = results && results.cards.length > 0 && results.cards.length < results.total;
  let status = '';
  if (showingResults && catalog && !error && results && deferredValue === value) {
    const messages = invalidFilters?.map(({ token }) => t.invalidFilter(token.raw)) ?? [];
    if (resultCount) messages.push(limited ? t.found(results.total, RESULT_LIMIT) : t.resultCount(count(resultCount)));
    else if (!messages.length && !ambiguous.length) messages.push(catalog.cards.length ? t.noMatches : t.noCards);
    if (suggestions.length) messages.push(t.suggestionCount(count(suggestions.length)));
    status = messages.join(' ');
  }

  useEffect(() => {
    setAnnouncement('');
    if (!status) return;
    const timer = setTimeout(() => setAnnouncement(status), 250);
    return () => clearTimeout(timer);
  }, [status]);

  useLayoutEffect(() => {
    if (completionCaret.current === null) return;
    inputRef.current?.setSelectionRange(completionCaret.current, completionCaret.current);
    completionCaret.current = null;
  }, [value]);

  function setValue(next: string) {
    pendingEnter.current = null;
    setHighlighted(0);
    setRevealed(null);
    setValueState(next);
  }

  function setOpen(next: boolean) {
    if (!next) {
      pendingEnter.current = null;
      setHighlighted(0);
      setRevealed(null);
    }
    setOpenState(next);
  }

  function dismissSearch() {
    shortcutSession.current = null;
    setOpen(false);
    setSyntaxOpen(false);
    setExpanded(false);
  }

  function completeTag(suggestion: TagFilterSuggestion) {
    const next = completeTagFilter(value, suggestion);
    const nextCaret = suggestion.end + next.length - value.length;
    completionCaret.current = nextCaret;
    setValue(next); setCaret(nextCaret); setOpen(true);
    moveFocus(inputRef.current);
  }

  // Filter pills use the current input rather than deferred input so removal appears immediately.
  const pills = useMemo(() => parseSearch(value).filter((token): token is FilterToken => token.kind !== 'nav' && token.kind !== 'word'), [value]);
  const tagPills = pills.filter(token => token.kind === 'tag' && !token.negated);
  const tagValues = tagPills.flatMap(token => token.alternatives ?? [token.value]);
  // Multiple tags show an "or" pill that toggles between AND and OR.
  const tagOrActive = tagPills.some(token => (token.alternatives?.length ?? 0) > 1);

  function removeFilter(token: FilterToken) {
    const next = withoutToken(value, token);
    setValue(next);
    setCaret(next.length);
    if (!next.trim()) setOpen(false);
    moveFocus(inputRef.current);
  }

  function toggleOr() {
    const next = toggleTagOr(value);
    setValue(next);
    setCaret(next.length);
    moveFocus(inputRef.current);
  }

  function focusFromShortcut() {
    const active = document.activeElement;
    // 2026-11-18: remember the control before moving focus; later shortcuts inside search must not replace it.
    if (!shortcutSession.current || !fieldRef.current?.contains(active)) {
      shortcutSession.current = { opener: active instanceof HTMLElement && active !== document.body && !fieldRef.current?.contains(active) ? active : null };
    }
    setExpanded(true);
    moveFocus(inputRef.current);
    inputRef.current?.select();
  }

  // "/" focuses the field; "q" toggles My Cards.
  useEffect(() => {
    function onKeyDown(event: globalThis.KeyboardEvent) {
      if (disabled || event.defaultPrevented || event.repeat || event.isComposing) return;
      const shortcut = matchShortcut(event);
      if (!shortcut) return;
      const myQuery = member ? '@' + member.id : null;
      // 2026-11-18: only the exact owner query bypasses the typing guard, so Q stays typeable in other searches.
      const toggleFromInput = shortcut.id === 'search-my-cards' && myQuery === value && event.target === inputRef.current
        && !event.ctrlKey && !event.metaKey;
      if (!toggleFromInput && shortcutTargetBlocked(event)) return;
      if (shortcut.id === 'focus-search') {
        event.preventDefault();
        focusFromShortcut();
        return;
      }
      if (shortcut.id !== 'search-my-cards' || myQuery === null) return;
      event.preventDefault();
      if ((toggleFromInput || shortcutSession.current) && value === myQuery) {
        setValue('');
        closeSearch();
        return;
      }
      setValue(myQuery);
      setOpen(true);
      focusFromShortcut();
    }
    document.addEventListener('keydown', onKeyDown, true);
    return () => document.removeEventListener('keydown', onKeyDown, true);
  }, [member, value, disabled]);
  // 2026-11-05: quests count a settled search, not each keystroke; the same query twice in a row is one search.
  const lastSearched = useRef('');
  useEffect(() => {
    if (!value.trim()) return;
    const timer = setTimeout(() => { if (value !== lastSearched.current) { lastSearched.current = value; emitSignal({ type: 'search', query: value }); } }, 800);
    return () => clearTimeout(timer);
  }, [value]);

  // Clicking outside a focusable element still counts as leaving the search.
  useEffect(() => {
    if (!open && !expanded && !syntaxOpen) return;
    function onPointerDown(event: PointerEvent) {
      if (!fieldRef.current?.contains(event.target as Node)) dismissSearch();
    }
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [open, expanded, syntaxOpen]);

  useLayoutEffect(() => {
    const box = scrollRef.current;
    if (showingSyntax || !hasListbox) return;
    const row = box?.querySelector<HTMLElement>(`#global-search-option-${activeIndex}`);
    if (!box || !row) return;
    const bounds = box.getBoundingClientRect(), active = row.getBoundingClientRect();
    if (active.top < bounds.top) box.scrollTop += active.top - bounds.top;
    else if (active.bottom > bounds.bottom) box.scrollTop += active.bottom - bounds.bottom;
  }, [activeIndex, revealed, entries, showingSyntax, hasListbox]);

  function closeSearch() {
    const opener = shortcutSession.current?.opener;
    // 2026-11-18: a stale opener can disappear or be disabled; keep a visible fallback rather than blurring to body.
    if (opener?.isConnected && opener.getClientRects().length) moveFocus(opener);
    if (!opener || document.activeElement !== opener) {
      // 2026-11-18: focus the fallback before dismissing so its onFocus cannot reopen the results.
      if (triggerRef.current?.getBoundingClientRect().width) moveFocus(triggerRef.current);
      else moveFocus(inputRef.current);
    }
    dismissSearch();
  }

  function openResult(card: CatalogCard) {
    if (disabled) return;
    dismissSearch();
    onOpenCard(card.id);
    inputRef.current?.blur();
  }

  function openNavigation(target: NavigationTarget) {
    if (disabled || target.kind === 'ambiguous') return;
    dismissSearch();
    if (target.kind === 'deck') {
      onOpenDeck(target.deck.id);
      inputRef.current?.blur();
      return;
    }
    onOpenCard(target.card.id);
    inputRef.current?.blur();
  }

  function activateEntry(entry: SearchEntry | undefined) {
    if (!entry) return;
    if (entry.type === 'tag') completeTag(entry.suggestion);
    else if (entry.type === 'navigation') openNavigation(entry.target);
    else openResult(entry.card);
  }

  // 2026-11-13: Enter follows the typed query, even while deferred results still belong to its predecessor.
  useLayoutEffect(() => {
    const query = pendingEnter.current;
    if (query === null) return;
    if (!open || disabled || error || query !== value) {
      pendingEnter.current = null;
      return;
    }
    if (!catalog || deferredValue !== query) return;
    pendingEnter.current = null;
    activateEntry(entries[0]);
  });

  function onSearchKeyDown(event: ReactKeyboardEvent<HTMLDivElement>) {
    if (event.nativeEvent.isComposing || event.key !== 'Escape' || (!showingResults && !showingSyntax && !expanded)) return;
    event.preventDefault(); event.stopPropagation();
    if (event.repeat) return;
    // 2026-11-18: shortcut sessions keep the field available for successive Esc presses without a Tab round trip.
    if (!shortcutSession.current) { closeSearch(); return; }
    if (showingSyntax) {
      moveFocus(inputRef.current);
      setSyntaxOpen(false);
      if (!showingResults) setOpen(false);
      return;
    }
    if (showingResults) {
      moveFocus(inputRef.current);
      setOpen(false);
      return;
    }
    const last = pills.at(-1);
    if (last) {
      removeFilter(last);
      setOpen(false);
      return;
    }
    closeSearch();
  }

  function onKeyDown(event: ReactKeyboardEvent<HTMLInputElement>) {
    if (event.nativeEvent.isComposing) return;
    const last = pills.at(-1);
    // 2026-11-18: a trailing separator commits the token; before it, editing must delete characters normally.
    if (event.key === 'Backspace' && !event.ctrlKey && !event.altKey && !event.metaKey && !event.shiftKey
      && last && last.end < value.length && event.currentTarget.selectionStart === value.length
      && event.currentTarget.selectionEnd === value.length && !value.slice(last.end).trim()) {
      event.preventDefault(); removeFilter(last); return;
    }
    if (event.key === 'Enter') {
      if (!open || disabled || error) return;
      event.preventDefault();
      const query = event.currentTarget.value;
      if (!catalog || value !== query || deferredValue !== query) {
        pendingEnter.current = query;
        return;
      }
      pendingEnter.current = null;
      activateEntry(entries[activeIndex]);
      return;
    }
    if ((event.key === 'ArrowDown' || event.key === 'ArrowUp') && value.trim() && !disabled) {
      if (open && !hasListbox) return;
      event.preventDefault();
      const down = event.key === 'ArrowDown';
      const length = entries.length;
      let index = down ? 0 : Math.max(0, length - 1);
      if (open && length) index = (activeIndex + (down ? 1 : -1) + length) % length;
      setOpen(true);
      setSyntaxOpen(false);
      setHighlighted(index);
      setRevealed({ index, via: 'keyboard' });
    }
  }

  function chooseEntry(index: number, event: ReactMouseEvent<HTMLLIElement>) {
    const native = event.nativeEvent;
    if ('pointerType' in native && native.pointerType === 'touch') {
      const title = event.currentTarget.querySelector('.global-search-title');
      // 2026-11-18: only a clipped title needs the extra tap; short results still open immediately.
      if (title && revealed?.index !== index && title.scrollHeight > title.clientHeight) {
        setHighlighted(index);
        setRevealed({ index, via: 'touch' });
        return;
      }
    }
    activateEntry(entries[index]);
  }

  const option = (index: number): SearchOptionProps => ({
    index, selected: activeIndex === index,
    reveal: revealed?.index === index ? revealed.via : undefined,
    onHover: () => { if (activeIndex !== index) { setHighlighted(index); setRevealed(null); } },
    onChoose: event => chooseEntry(index, event),
  });

  function toggleSyntax() {
    if (!showingSyntax && scrollRef.current) scrollRef.current.scrollTop = 0;
    setSyntaxOpen(!showingSyntax);
  }

  // 2026-11-27: only result rows read these indexes; a closed search must not scan every card of each new catalog.
  const searching = Boolean(results);
  const rowIndexes = useMemo(() => catalog && searching ? {
    decksById: new Map(catalog.decks.map(deck => [deck.id, deck])), lookups: buildCatalogLookups(catalog.cards, catalog.subCardOrder),
  } : null, [catalog, searching]);
  const members = catalog?.members ?? [];
  return <div className={`global-search${expanded ? ' is-expanded' : ''}`} ref={fieldRef} onKeyDown={onSearchKeyDown}
    onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) dismissSearch(); }}
    data-local-escape={showingResults || showingSyntax || expanded || undefined}>
    <Button ref={triggerRef} variant="ghost" size="icon" className="global-search-trigger" aria-label={t.searchCards} aria-expanded={expanded}
      disabled={disabled} onClick={() => { if (expanded) closeSearch(); else setExpanded(true); }}><Search size={18} aria-hidden="true" /></Button>
    <div className={`global-search-field control-field${showingResults || showingSyntax ? ' is-open' : ''}`}>
      <Search size={18} aria-hidden="true" />
      <input ref={inputRef} type="search" role="combobox" aria-label={t.searchCards} aria-expanded={hasListbox}
        aria-controls={hasListbox ? 'global-search-results' : undefined}
        aria-activedescendant={hasListbox ? `global-search-option-${activeIndex}` : undefined}
        aria-invalid={showingResults && Boolean(invalidFilters?.length) || undefined}
        aria-autocomplete="list" placeholder={t.searchPlaceholder} autoComplete="off" spellCheck={false}
        value={value} onKeyDown={onKeyDown} disabled={disabled}
        onSelect={event => setCaret(event.currentTarget.selectionStart ?? value.length)}
        onFocus={() => { if (value.trim()) setOpen(true); }}
        onChange={event => { setValue(event.target.value); setCaret(event.target.selectionStart ?? event.target.value.length); setOpen(Boolean(event.target.value.trim())); }} />
      <button type="button" className="global-search-help control control-ghost" aria-label={t.syntax}
        aria-controls={showingSyntax ? 'global-search-syntax' : undefined} aria-expanded={showingSyntax}
        disabled={disabled} onClick={toggleSyntax}><ReservedText values={{ en: text.en.syntaxButton, ru: text.ru.syntaxButton }} /></button>
      <Keys className="global-search-key" combo={{ key: '/' }} ariaHidden />
      <Button variant="ghost" size="icon" className="global-search-close" aria-label={t.close} onClick={closeSearch}><X size={18} /></Button>
    </div>
    <span className="visually-hidden" role="status">{announcement}</span>
    {popExit.mounted && <div ref={popRef} className="global-search-pop dialog-panel" data-state={popExit.state} inert={!popOpen}><HeldContent open={popOpen}>
      {showingResults && <ErrorState variant="inline" className="global-search-empty" message={error} onRetry={refresh} />}
      <div ref={scrollRef} className="global-search-sections" tabIndex={-1}>
        {showingSyntax && <SearchSyntax />}
        {showingResults && !error && !catalog && <LoadingState message={t.loading} />}
        {showingResults && !error && catalog && <>
        {pills.length > 0 && <div className="global-search-pills" role="group" aria-label={t.activeFilters}>
          {pills.map(token => {
            const invalid = invalidFilters?.find(issue => issue.token.start === token.start);
            const issueId = invalid ? `global-search-invalid-${token.start}` : undefined;
            return <div className={invalid ? 'global-search-invalid' : 'global-search-filter'} key={token.start}>
              <button type="button" className="global-search-pill control" aria-describedby={issueId}
                onMouseDown={event => event.preventDefault()}
                title={t.removeFilter} aria-label={t.removeFilterNamed(token.raw)} onClick={() => removeFilter(token)}>
                <SearchFilterLabel token={token} definitions={catalog.projectTags} /><X size={11} aria-hidden="true" />
              </button>
              {invalid && <p id={issueId}>{t.invalidFilter(token.raw)} {t.tryValues(invalid.examples)}</p>}
            </div>;
          })}
          {tagValues.length >= 2 && <button type="button"
            className={`global-search-pill control is-toggle${tagOrActive ? ' is-on' : ''}`}
            onMouseDown={event => event.preventDefault()}
            aria-pressed={tagOrActive}
            title={tagOrActive ? t.disableOr : t.enableOr}
            onClick={toggleOr}>{t.or}</button>}
        </div>}
        {!suggestions.length && <h3 className="global-search-section-label">{t.results} · <span className="page-number">{count(resultCount)}</span></h3>}
        {ambiguous.map(({ message }, index) => <p key={`ambiguous-${index}`} className="global-search-nav-note" role="status">{message}</p>)}
        {hasListbox && <div id="global-search-results" role="listbox" aria-label={t.results}>
          {suggestions.length > 0 && <div className="global-search-tag-suggestions" role="group" aria-labelledby="global-search-tags-label">
            <h3 id="global-search-tags-label" className="global-search-section-label">{t.tagSuggestions}</h3>
            <ul role="presentation" className="global-search-results">
              {suggestions.map((suggestion, index) => <SearchOption key={suggestion.name} {...option(index)} className="global-search-tag-suggestion"
                label={`${t.applyTag(suggestion.name)}. ${t.tagCards(suggestion.count)}`}>
                  <TagBadge name={suggestion.name} definition={catalog.projectTags?.find(tag => tag.name === suggestion.name)} compact />
                  <span className="page-number" aria-label={t.tagCards(suggestion.count)}>{suggestion.count.toLocaleString(locale(lang))}</span>
              </SearchOption>)}
            </ul>
          </div>}
          {(goTo.length > 0 || Boolean(results?.cards.length)) && <div role="group" aria-label={t.results}>
            {suggestions.length > 0 && <h3 className="global-search-section-label">{t.results} · <span className="page-number">{count(resultCount)}</span></h3>}
            <ul role="presentation" className="global-search-results">
              {entries.map((entry, index) => {
                if (entry.type === 'tag' || !rowIndexes) return null;
                if (entry.type === 'navigation') return <NavigationRow key={entry.target.kind === 'deck' ? `nav-deck-${entry.target.deck.id}` : `nav-card-${entry.target.card.id}`}
                    entry={entry} option={option(index)} decksById={rowIndexes.decksById} tagDefinitions={catalog.projectTags} members={members} lookups={rowIndexes.lookups} />;
                return <ResultRow key={`result-${entry.card.id}`} card={entry.card} option={option(index)}
                    decksById={rowIndexes.decksById} members={members} tagDefinitions={catalog.projectTags} lookups={rowIndexes.lookups} query={deferredValue} />;
              })}
            </ul>
          </div>}
        </div>}
        {/* 2026-11-06: in a project without cards the query is not at fault, so the message says what is missing. */}
        {results && !entries.length && !ambiguous.length && !invalidFilters?.length && (catalog.cards.length
          ? <EmptyState variant="filtered" className="global-search-empty" onReset={() => { setValue(''); setOpen(false); moveFocus(inputRef.current); }} />
          : <EmptyState className="global-search-empty" message={t.noCards} />)}
        {limited && <p className="global-search-empty global-search-total">{t.found(results.total, RESULT_LIMIT)}</p>}
        </>}
      </div>
    </HeldContent></div>}
  </div>;
}

/** 2026-12-07: the results keep what they showed while they leave; closing clears the state they are drawn from. */
function HeldContent({ open, children }: { open: boolean; children: ReactNode }) {
  return useHeldWhileClosing(open, children);
}

interface SearchOptionProps {
  index: number;
  selected: boolean;
  reveal?: 'keyboard' | 'touch';
  onHover: () => void;
  onChoose: (event: ReactMouseEvent<HTMLLIElement>) => void;
}

function SearchOption({ index, selected, reveal, onHover, onChoose, className = '', label, title, children }: SearchOptionProps & {
  className?: string;
  label?: string;
  title?: string;
  children: ReactNode;
}) {
  return <li id={`global-search-option-${index}`} role="option" aria-selected={selected} aria-label={label} title={title}
    className={`global-search-row ${className}`} data-reveal={reveal}
    onMouseDown={event => event.preventDefault()}
    onPointerEnter={event => { if (event.pointerType === 'mouse') onHover(); }} onClick={onChoose}>{children}</li>;
}

/** Leading navigation rows link to cards via $ID/gc: or decks via gd:. */
function NavigationRow({ entry, option, decksById, tagDefinitions, members, lookups }: {
  entry: { type: 'navigation'; target: GoToTarget };
  option: SearchOptionProps;
  decksById: Map<string, CatalogDeck>;
  tagDefinitions?: readonly ProjectTag[];
  members: CatalogMember[];
  lookups: CardTileLookups;
}) {
  const target = entry.target;
  const t = useText(text);
  if (target.kind === 'card') return <ResultRow card={target.card} option={option}
    decksById={decksById} members={members} tagDefinitions={tagDefinitions} lookups={lookups} navigation />;
  const title = target.deck.title;
  return <SearchOption {...option} className="global-search-nav" title={t.goTo(title)}>
      <span className="global-search-kind is-nav" aria-hidden="true"><ArrowRight size={12} /></span>
      <span className="global-search-card-main">
        <span className="global-search-title"><span className="global-search-nav-label">{t.goToLabel}</span> {title}</span>
        {option.reveal === 'touch' && <span className="global-search-tap" aria-hidden="true">{t.tapAgain}</span>}
      </span>
      <span className="global-search-deck-dot" style={{ '--deck-color': target.deck.color } as CSSProperties} aria-label={t.deck(title)} />
  </SearchOption>;
}

/** Query words inside a title or an excerpt, marked without rewriting the text into HTML. */
function Highlighted({ text: value, words }: { text: string; words: readonly string[] }) {
  if (!words.length) return value;
  const lower = value.toLocaleLowerCase('ru');
  if (lower.length !== value.length) return value;
  const parts: ReactNode[] = [];
  let from = 0;
  while (from < value.length) {
    let at = -1;
    let length = 0;
    for (const word of words) {
      const found = lower.indexOf(word, from);
      if (found >= 0 && (at < 0 || found < at)) { at = found; length = word.length; }
    }
    if (at < 0) break;
    if (at > from) parts.push(value.slice(from, at));
    parts.push(<mark key={at}>{value.slice(at, at + length)}</mark>);
    from = at + length;
  }
  if (from < value.length) parts.push(value.slice(from));
  return parts;
}

function ResultRow({ card, option, decksById, members, tagDefinitions, lookups, query = '', navigation = false }: {
  card: CatalogCard;
  option: SearchOptionProps;
  decksById: Map<string, CatalogDeck>;
  members: CatalogMember[];
  tagDefinitions?: readonly ProjectTag[];
  lookups: CardTileLookups;
  query?: string;
  navigation?: boolean;
}) {
  const deck: CatalogDeck | undefined = card.deckId ? decksById.get(card.deckId) : undefined;
  const t = useText(text);
  const lang = useLang();
  const Icon = cardIcons[card.kind];
  const status = cardFaceStatus(card, lookups, lang);
  const owner = memberForOwner(card.owner, members)?.label ?? card.owner;
  const ownerLabel = ownerProgressLabel(owner, lookups.checklistByCard.get(card.id), lang);
  const tags = [...new Set(matchedTagsFirst(card.tags, query))];
  const hidden = tags.slice(2);
  const words = navigation ? [] : searchWords(query);
  const excerpt = words.length ? searchExcerpt(card, words) : null;
  return <SearchOption {...option} className={navigation ? 'global-search-nav' : ''} title={navigation ? t.goTo(card.title) : t.open(card.title)}>
      <span className={`global-search-kind is-${card.kind}`} aria-hidden="true"><Icon size={12} /></span>
      <span className="visually-hidden">{kindLabel(card.kind, lang)}</span>
      <span className="global-search-card-main">
        <span className="global-search-title">{navigation && <span className="global-search-nav-label">{t.goToLabel} </span>}<Highlighted text={card.title} words={words} /></span>
        {excerpt && <span className="global-search-excerpt"><Highlighted text={excerpt} words={words} /></span>}
        <span className="global-search-card-meta">
          <CardMetrics card={card} lookups={lookups} />
          {deck && <span className="global-search-deck" style={{ '--deck-color': deck.color } as CSSProperties} title={deck.title}>
            <span className="global-search-deck-dot" aria-hidden="true" />{deck.title}</span>}
          {owner && <span className="global-search-owner" title={ownerLabel} aria-label={ownerLabel}>{owner}</span>}
          {/* 2026-11-22: tags and state share the one line under the title, so every result keeps the same two-row height. */}
          {tags.length > 0 && <span className="global-search-card-tags">
            <CardTags tags={tags.slice(0, 2)} definitions={tagDefinitions} compact />
            {hidden.length > 0 && <span className="page-number" aria-label={t.moreTags(hidden.join(', '))}>+{hidden.length.toLocaleString(locale(lang))}</span>}
          </span>}
          <CardFaceStatus status={status} hideQuestions />
        </span>
        {option.reveal === 'touch' && <span className="global-search-tap" aria-hidden="true">{t.tapAgain}</span>}
      </span>
  </SearchOption>;
}
