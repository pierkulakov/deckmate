// Global search syntax (2026-11-05):
// words, #tags (`#a|#b` — OR), @owners (+ `@none`), !exclusions, deck:/kind:/state: filters,
// property filters effort:/priority:/run:/milestone:/hand:/due:, content scopes t:/sub:, and navigation tokens $ID / gd: / gc:.
// Pure matching lives here; overlay UI, filter pills and keyboard handling stay in GlobalSearch.tsx.
import { resolveReference } from '../src/references.ts';
import { isOwnedByMember, localIsoDate } from '../src/catalog-hand.ts';
import { boardColumns, type CardKind, type CardPriority, type CatalogCard, type CatalogDeck, type CatalogMember, type CatalogView, type MilestoneRecord, type RunRecord } from '../src/catalog-contracts.ts';
import type { SliceStatus } from '../src/workspace-contracts.ts';
import { defineText, textNow } from './i18n.ts';
import { cardStateWords, readCardState } from '../src/format-vocabulary.ts';
import { collectProjectTags, matchesTagName } from '../src/project-tags.ts';

const text = defineText({
  ambiguousReference: 'The short reference is ambiguous. Use the full ID.',
}, {
  ambiguousReference: 'Короткая ссылка неоднозначна. Используйте полный ID.',
});

export const RESULT_LIMIT = 50;
// Limit navigation suggestions at the top to five so they remain shortcuts rather than a second result list.
const NAVIGATION_LIMIT = 5;

const searchKinds: CardKind[] = ['hero', 'task', 'doc'];
// Six card states match the board columns except Inbox, as accepted by set-card-state.
const cardStates = boardColumns.filter(column => column.id !== 'inbox').map(column => column.id) as readonly SliceStatus[];
// The `archived` state includes archived cards; `deleted` includes Trash.
// Since 2026-11-04 search replaces the deck's Archive/Trash switch as the entry point for both.
const shelfStates = ['archived', 'deleted'] as const;
// Numeric priority ranks support ranges such as priority:high+ and priority:low-.
const priorityRank: Record<CardPriority, number> = { high: 3, medium: 2, low: 1 };

interface CachedText {
  sourceHash: string;
  title: string;
  markdown: string;
  normalized: string;
}

// 2026-11-05: card objects scope the cache to a snapshot/project and let removed revisions be collected.
// Check the content too: an optimistic title edit can retain the source file's hash.
const textByCard = new WeakMap<CatalogCard, CachedText>();

function searchText(card: CatalogCard): string {
  const cached = textByCard.get(card);
  if (cached && cached.sourceHash === card.sourceHash && cached.title === card.title && cached.markdown === card.markdown) {
    return cached.normalized;
  }
  const normalized = (card.title + ' ' + card.markdown).toLocaleLowerCase('ru');
  textByCard.set(card, { sourceHash: card.sourceHash, title: card.title, markdown: card.markdown, normalized });
  return normalized;
}

function shelfOf(card: CatalogCard): string | null {
  if (card.deleted) return 'deleted';
  return card.archived ? 'archived' : null;
}

function plusDays(iso: string, days: number): string {
  return localIsoDate(new Date(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10)) + days));
}

/** Match an owner by the stored label or by a member ID/alias that resolves to that label. */
function ownerMatcher(term: string, members: CatalogMember[]): (owner: string | null) => boolean {
  const normalized = (value: string) => value.trim().toLocaleLowerCase('ru');
  // 2026-11-11: IDs identify one member even when another label or alias contains the same text.
  const id = members.find(member => normalized(member.id) === term);
  const exact = id ? [id] : members.filter(member => [member.label, ...member.aliases].some(name => normalized(name) === term));
  if (exact.length) return owner => exact.length === 1 && isOwnedByMember(owner, exact[0]);
  return owner => Boolean(owner && (normalized(owner).includes(term) || members.some(member => isOwnedByMember(owner, member)
    && [member.id, member.label, ...member.aliases].some(alias => normalized(alias).includes(term)))));
}

/** Search navigation target: an exact card, a deck title prefix, or an ambiguous short reference. */
export type NavigationTarget =
  | { kind: 'card'; card: CatalogCard }
  | { kind: 'deck'; deck: CatalogDeck }
  | { kind: 'ambiguous'; message: string };

interface SearchOutcome {
  navigation: NavigationTarget[];
  cards: CatalogCard[];
  total: number;
  invalidFilters?: InvalidFilter[];
}

interface InvalidFilter {
  token: FilterToken;
  examples: string;
}

type NavKind = 'card-ref' | 'deck' | 'card-title';
type FilterKind = 'word' | 'title' | 'tag' | 'owner' | 'deck' | 'kind' | 'state' | 'effort' | 'priority' | 'run' | 'milestone' | 'hand' | 'due' | 'sub';

/** Source position lets a filter pill remove the whole token, including its '!'. */
interface TokenSpan {
  start: number;
  end: number;
  /** Preserve the typed token for pills and query reconstruction. */
  raw: string;
}

interface NavToken extends TokenSpan {
  kind: 'nav';
  navKind: NavKind;
  term: string;
}

/** One query filter; `value` is lowercase except for canonical references in `sub:`. */
export interface FilterToken extends TokenSpan {
  kind: FilterKind;
  value: string;
  /** `#a|#b` groups alternatives into one token for the tag OR toggle. */
  alternatives?: string[];
  /** `@none` matches cards with no owner. */
  none?: boolean;
  /** A leading `!` negates the filter. */
  negated: boolean;
}

type SearchToken = NavToken | FilterToken;

const valueFilters = new Map<string, FilterKind>([
  ['deck', 'deck'], ['kind', 'kind'], ['state', 'state'], ['effort', 'effort'], ['priority', 'priority'],
  ['run', 'run'], ['milestone', 'milestone'], ['hand', 'hand'], ['due', 'due'], ['sub', 'sub'], ['t', 'title'],
]);

function tagAlternatives(raw: string): TokenSpan[] {
  return [...raw.matchAll(/(?:[^|"]|"(?:\\.|[^"\\])*(?:"|$))+/gu)].map(match => ({
    raw: match[0], start: match.index, end: match.index + match[0].length,
  }));
}

function decodeTagName(raw: string): string {
  const name = raw.replace(/^#/u, '');
  if (!name.startsWith('"')) return name;
  try { return JSON.parse(name) as string; }
  catch { return name.slice(1); }
}

/** Preserve spelling and quoted separators when displaying or combining exact tag filters. */
export function searchTagNames(token: FilterToken): string[] {
  return tagAlternatives(token.raw.replace(/^!/u, '')).map(part => decodeTagName(part.raw)).filter(Boolean);
}

function exactTagFilter(name: string): string {
  return '#' + (/[\s|"\\]/u.test(name) ? JSON.stringify(name) : name);
}

export interface TagFilterSuggestion {
  name: string;
  count: number;
  start: number;
  end: number;
}

const tagIndexes = new WeakMap<CatalogView, { name: string; normalized: string; count: number }[]>();

function suggestionIndex(catalog: CatalogView) {
  const cached = tagIndexes.get(catalog);
  if (cached) return cached;
  const cards = catalog.cards.filter(card => !card.archived && !card.deleted);
  const counts = new Map<string, number>();
  for (const card of cards) {
    const names = new Set((card.tags ?? []).map(name => name.toLocaleLowerCase('ru')));
    for (const name of names) counts.set(name, (counts.get(name) ?? 0) + 1);
  }
  const index = collectProjectTags(cards, catalog.projectTags).map(({ name }) => {
    const normalized = name.toLocaleLowerCase('ru');
    return { name, normalized, count: counts.get(normalized) ?? 0 };
  });
  tagIndexes.set(catalog, index);
  return index;
}

/** Only the token/OR alternative at the caret is completed; the rest of the query remains byte-for-byte. */
export function suggestTagFilters(catalog: CatalogView, raw: string, caret = raw.length): TagFilterSuggestion[] {
  const token = parseSearch(raw).find(part => caret > part.start && caret <= part.end);
  if (!token || token.kind === 'nav' || (token.kind !== 'tag' && token.kind !== 'word')) return [];
  const body = token.raw.replace(/^!/u, '');
  if (token.kind === 'word' && /[:@$|]/u.test(body)) return [];
  const offset = token.start + Number(token.raw.startsWith('!'));
  const parts = tagAlternatives(body);
  if (body.endsWith('|')) parts.push({ raw: '', start: body.length, end: body.length });
  const part = parts.find(entry => caret >= offset + entry.start && caret <= offset + entry.end);
  if (!part) return [];
  const prefix = decodeTagName(part.raw.slice(0, caret - offset - part.start)).toLocaleLowerCase('ru');
  const suggestions: TagFilterSuggestion[] = [];
  for (const { name, normalized, count } of suggestionIndex(catalog)) {
    if (!normalized.startsWith(prefix) || token.kind === 'tag' && normalized === prefix) continue;
    suggestions.push({ name, count, start: offset + part.start, end: offset + part.end });
    if (suggestions.length === 8) break;
  }
  return suggestions;
}

export function completeTagFilter(raw: string, suggestion: TagFilterSuggestion): string {
  return raw.slice(0, suggestion.start) + exactTagFilter(suggestion.name) + raw.slice(suggestion.end)
    + (suggestion.end === raw.length ? ' ' : '');
}

/** The tag that explained a match must not disappear behind the compact badge limit. */
/** Lowercase text terms of a query: positive words and `t:` title filters, the parts a result can highlight. */
export function searchWords(raw: string): string[] {
  return parseSearch(raw).filter((token): token is FilterToken => token.kind !== 'nav' && !token.negated && (token.kind === 'word' || token.kind === 'title'))
    .map(token => token.value).filter(Boolean);
}

const excerptReach = 60;

/**
 * 2026-11-22: when a word matched only in the card's text, the result shows where: a short run of plain text around
 * the first such match. Markdown marks are dropped by pattern, since the run starts and ends inside arbitrary blocks.
 */
export function searchExcerpt(card: Pick<CatalogCard, 'title' | 'markdown'>, words: readonly string[]): string | null {
  const title = card.title.toLocaleLowerCase('ru');
  const lower = card.markdown.toLocaleLowerCase('ru');
  // Lowercasing can change a string's length for a few letters; then the offsets belong to the lowered text.
  const body = lower.length === card.markdown.length ? card.markdown : lower;
  for (const word of words) {
    if (title.includes(word)) continue;
    const at = lower.indexOf(word);
    if (at < 0) continue;
    let start = Math.max(0, at - excerptReach);
    let end = Math.min(body.length, at + word.length + excerptReach);
    if (start > 0) { const space = body.indexOf(' ', start); if (space >= 0 && space < at) start = space + 1; }
    if (end < body.length) { const space = body.lastIndexOf(' ', end); if (space > at + word.length) end = space; }
    const text = body.slice(start, end)
      .replace(/\[([^\]]*)\]\([^)]*\)/gu, '$1')
      .replace(/^\s*(?:#{1,6}|[-*+]|\d+\.|>)\s+(?:\[[ xX]\]\s+)?/gmu, '')
      .replace(/[*_`~]+/gu, '').replace(/\s+/gu, ' ').trim();
    if (!text.toLocaleLowerCase('ru').includes(word)) continue;
    return (start > 0 ? '… ' : '') + text + (end < body.length ? ' …' : '');
  }
  return null;
}

export function matchedTagsFirst(tags: readonly string[] = [], raw: string): string[] {
  const tokens = parseSearch(raw).filter((token): token is FilterToken => token.kind !== 'nav' && !token.negated && (token.kind === 'tag' || token.kind === 'word'));
  const matches = (name: string) => tokens.some(token => token.kind === 'word'
    ? matchesTagName(name, token.value, 'prefix')
    : (token.alternatives ?? [token.value]).some(value => matchesTagName(name, value)));
  return [...tags.filter(matches), ...tags.filter(name => !matches(name))];
}

/**
 * Parse tokens with source positions. `$`, `gd:`, and `gc:` navigate; `#`, `@`, `t:`, and `<filter>:` filter.
 * A leading `!` negates any filter. Prefixes with empty values (`#`, `deck:`) do not become tokens.
 */
export function parseSearch(raw: string): SearchToken[] {
  const tokens: SearchToken[] = [];
  for (const match of raw.matchAll(/(?:[^\s"]|"(?:\\.|[^"\\])*(?:"|$))+/gu)) {
    const rawToken = match[0];
    const start = match.index;
    const span: TokenSpan = { start, end: start + rawToken.length, raw: rawToken };
    const value = rawToken.toLocaleLowerCase('ru');
    const negated = value.startsWith('!') && value.length > 1;
    const body = negated ? value.slice(1) : value;
    if (!body) continue;
    if (!negated && body.length > 1 && body.startsWith('$')) {
      const reference = rawToken.slice(1);
      tokens.push({ ...span, kind: 'nav', navKind: 'card-ref', term: reference.includes(':') ? reference : body.slice(1) });
      continue;
    }
    if (!negated && body.startsWith('gd:') && body.length > 3) {
      tokens.push({ ...span, kind: 'nav', navKind: 'deck', term: body.slice(3) });
      continue;
    }
    if (!negated && body.startsWith('gc:') && body.length > 3) {
      tokens.push({ ...span, kind: 'nav', navKind: 'card-title', term: body.slice(3) });
      continue;
    }
    if (body.startsWith('#') && body.length > 1) {
      // Each alternative after '|' can have its own '#'; strip it consistently.
      const alternatives = tagAlternatives(rawToken.slice(Number(negated))).map(part => decodeTagName(part.raw).toLocaleLowerCase('ru')).filter(Boolean);
      if (!alternatives.length) continue;
      tokens.push({ ...span, kind: 'tag', value: alternatives.join('|'), ...(alternatives.length > 1 ? { alternatives } : {}), negated });
      continue;
    }
    if (body.startsWith('@') && body.length > 1) {
      const ownerValue = body.slice(1);
      tokens.push({ ...span, kind: 'owner', value: ownerValue, ...(ownerValue === 'none' ? { none: true } : {}), negated });
      continue;
    }
    const prefix = body.slice(0, body.indexOf(':') + 1);
    const filterKind = prefix ? valueFilters.get(prefix.slice(0, -1)) : undefined;
    if (filterKind && body.length > prefix.length) {
      let filterValue = body.slice(prefix.length);
      if (filterKind === 'sub' && filterValue.includes(':')) filterValue = rawToken.slice(prefix.length + Number(negated));
      tokens.push({ ...span, kind: filterKind, value: filterValue, negated });
      continue;
    }
    // 2026-11-16: a quoted phrase searches the phrase itself, as tag names already do; quotes alone match no token.
    const word = body.startsWith('"') ? decodeTagName(body) : body;
    if (!word) continue;
    tokens.push({ ...span, kind: 'word', value: word, negated });
  }
  return tokens;
}

/** Clicking a filter pill removes its token by source position. */
export function withoutToken(raw: string, token: SearchToken): string {
  const before = raw.slice(0, token.start).trimEnd();
  const after = raw.slice(token.end).trimStart();
  return (before && after ? `${before} ${after}` : before || after).trim();
}

/**
 * Toggle tag OR: separate `#a #b` (AND) tokens become one `#a|#b` (OR) token and back.
 * Leave navigation and excluded tags unchanged.
 */
export function toggleTagOr(raw: string): string {
  const tokens = parseSearch(raw);
  const tagTokens = tokens.filter((token): token is FilterToken => token.kind === 'tag' && !token.negated);
  // Keep tag spelling without '!' or the leading '#'; toggling must preserve query case.
  const rawParts = (token: FilterToken) => searchTagNames(token).map(name => exactTagFilter(name).slice(1));
  const values = tagTokens.flatMap(rawParts);
  if (values.length < 2) return raw;
  const orActive = tagTokens.some(token => (token.alternatives?.length ?? 0) > 1);
  const pieces: string[] = [];
  let joinedPlaced = false;
  for (const token of tokens) {
    if (token.kind !== 'tag' || token.negated) { pieces.push(token.raw); continue; }
    if (orActive) pieces.push(...rawParts(token).map(part => '#' + part));
    else if (!joinedPlaced) { pieces.push('#' + values.join('|#')); joinedPlaced = true; }
  }
  return pieces.join(' ');
}

/** `sub:` resolves a parent by short/full reference or title prefix; ambiguous references match nothing. */
function subParents(reachable: CatalogCard[], term: string): Set<string> {
  try {
    const resolved = resolveReference(reachable, 'c', term);
    if (resolved) return new Set([resolved.id]);
  } catch { /* An ambiguous short reference matches nothing, just like an unknown deck. */ }
  const parents = new Set<string>();
  const titlePrefix = term.toLocaleLowerCase('ru');
  for (const card of reachable) if (card.title.toLocaleLowerCase('ru').startsWith(titlePrefix)) parents.add(card.id);
  return parents;
}

/** Match CardIndicators: an ended Run is past, one not yet started is future, and all others are current. */
function runPhase(run: RunRecord, today: string): 'past' | 'current' | 'future' {
  if (run.finishedAt || run.end < today) return 'past';
  if (run.start > today) return 'future';
  return 'current';
}

interface SearchContext {
  members: CatalogMember[];
  decks: CatalogDeck[];
  runs: RunRecord[];
  milestones: MilestoneRecord[];
  runById: Map<string, RunRecord>;
  reachable: CatalogCard[];
  today: string;
  soonLimit: string;
  /** The member whose Hand is "mine" for hand:in/not, also used by "Q — my cards". */
  handMemberId: string | null;
}

/**
 * A single filter predicate. null means a positive filter cannot match (unknown deck, kind, state, or Run).
 * 2026-11-18: finite operators report invalid values separately, so typos don't look like a valid empty intersection.
 * A string gives recovery examples. It preserves the previous no-match/match-all behavior for positive/negated typos.
 */
function matcherFor(token: FilterToken, context: SearchContext): ((card: CatalogCard) => boolean) | string | null {
  switch (token.kind) {
    case 'word': {
      const word = token.value;
      return card => searchText(card).includes(word) !== token.negated;
    }
    case 'title': {
      const term = token.value;
      const includes = (card: CatalogCard) => card.title.toLocaleLowerCase('ru').includes(term);
      return (card) => includes(card) !== token.negated;
    }
    case 'tag': {
      // Separate # tokens use AND (the card has every tag); #a|#b uses OR.
      const alternatives = token.alternatives ?? [token.value];
      const has = (card: CatalogCard) => {
        return alternatives.some(term => card.tags?.some(tag => matchesTagName(tag, term)));
      };
      return (card) => has(card) !== token.negated;
    }
    case 'owner': {
      if (token.none) return (card) => (card.owner == null) !== token.negated;
      const matches = ownerMatcher(token.value, context.members);
      return (card) => matches(card.owner) !== token.negated;
    }
    case 'deck': {
      const deckIds = new Set(context.decks.filter(deck => deck.title.toLocaleLowerCase('ru').startsWith(token.value)).map(deck => deck.id));
      if (deckIds.size === 0 && !token.negated) return null;
      return (card) => deckIds.has(card.deckId ?? '') !== token.negated;
    }
    case 'kind': {
      const kinds = searchKinds.filter(kind => kind.startsWith(token.value));
      if (kinds.length === 0) return searchKinds.join(', ');
      return (card) => kinds.includes(card.kind) !== token.negated;
    }
    case 'state': {
      const requested = readCardState(token.value);
      const matchingIds = cardStates.filter(state => cardStateWords(state).some(word => word.startsWith(token.value)));
      const shelves = shelfStates.filter(state => state.startsWith(token.value));
      const states: readonly string[] = requested ? [requested] : shelves.length ? shelves : matchingIds;
      if (states.length === 0) return 'started, review, done';
      return (card) => states.includes(shelfOf(card) ?? card.state ?? '') !== token.negated;
    }
    case 'effort': {
      // effort:3 is exact; effort:3+ means at least 3; effort:3- means at most 3.
      const match = /^(\d+(?:\.\d+)?|\.\d+)([+-]?)$/u.exec(token.value);
      // Unknown values match nothing in a positive filter and everything in a negated filter.
      if (!match || !Number.isFinite(Number(match[1]))) return '3, 3+, 3-';
      const target = Number(match[1]);
      const pass = (card: CatalogCard) => {
        if (card.effort == null) return false;
        return match[2] === '+' ? card.effort >= target : match[2] === '-' ? card.effort <= target : card.effort === target;
      };
      return (card) => pass(card) !== token.negated;
    }
    case 'priority': {
      // priority:high is exact; priority:medium+ includes higher priorities; priority:low- includes lower ones.
      const match = /^([a-z]+)([+-]?)$/u.exec(token.value);
      const anchor = match && (Object.keys(priorityRank) as CardPriority[]).find(priority => priority.startsWith(match[1]));
      if (!anchor || !match) return Object.keys(priorityRank).join(', ');
      const rank = priorityRank[anchor];
      const direction = match[2];
      const pass = (card: CatalogCard) => {
        if (card.priority == null) return false;
        const cardRank = priorityRank[card.priority];
        return direction === '+' ? cardRank >= rank : direction === '-' ? cardRank <= rank : cardRank === rank;
      };
      return (card) => pass(card) !== token.negated;
    }
    case 'run': {
      // run:current|future|past|none, or a specific Run's number or goal prefix.
      if (token.value === 'none') return (card) => (card.run == null) !== token.negated;
      if (token.value === 'current' || token.value === 'future' || token.value === 'past') {
        const phase = token.value;
        const pass = (card: CatalogCard) => {
          const run = card.run ? context.runById.get(card.run) : undefined;
          return run !== undefined && runPhase(run, context.today) === phase;
        };
        return (card) => pass(card) !== token.negated;
      }
      const runIds = new Set(context.runs.filter(run => String(run.number) === token.value || run.goal.toLocaleLowerCase('ru').startsWith(token.value)).map(run => run.id));
      if (runIds.size === 0 && !token.negated) return null;
      return (card) => runIds.has(card.run ?? '') !== token.negated;
    }
    case 'milestone': {
      if (token.value === 'none') return (card) => (card.milestone == null) !== token.negated;
      const milestoneIds = new Set(context.milestones.filter(milestone => milestone.title.toLocaleLowerCase('ru').startsWith(token.value) || milestone.date === token.value).map(milestone => milestone.id));
      if (milestoneIds.size === 0 && !token.negated) return null;
      return (card) => milestoneIds.has(card.milestone ?? '') !== token.negated;
    }
    case 'hand': {
      // hand:in / hand:not means currently in my Hand / outside my Hand.
      if (token.value !== 'in' && token.value !== 'not') return 'in, not';
      const inHand = (card: CatalogCard) => (card.handMemberIds ?? []).includes(context.handMemberId ?? '');
      const pass = token.value === 'in' ? inHand : (card: CatalogCard) => !inHand(card);
      return (card) => pass(card) !== token.negated;
    }
    case 'due': {
      // due:today includes overdue cards; due:soon covers the next 7 days; due:any requires a due date.
      if (token.value !== 'today' && token.value !== 'soon' && token.value !== 'any') return 'today, soon, any';
      const pass = (card: CatalogCard) => {
        const due = card.dueDate;
        if (!due) return false;
        if (token.value === 'any') return true;
        if (token.value === 'today') return due <= context.today;
        return due > context.today && due <= context.soonLimit;
      };
      return (card) => pass(card) !== token.negated;
    }
    case 'sub': {
      const parents = subParents(context.reachable, token.value);
      if (parents.size === 0 && !token.negated) return null;
      return (card) => parents.has(card.parentId ?? '') !== token.negated;
    }
  }
}

/**
 * $ID is an exact short/full reference; gd:/gc: match title prefixes.
 * Ambiguous short references show the resolveReference error. Unmatched navigation tokens are removed,
 * leaving plain text search. Deleted cards cannot open; archived cards can open by explicit reference.
 */
function resolveNavigation(catalog: CatalogView, navTokens: NavToken[]): NavigationTarget[] {
  const targets: NavigationTarget[] = [];
  if (!navTokens.length) return targets;
  const reachable = catalog.cards.filter(card => !card.deleted);
  const titled = catalog.cards.filter(card => !card.archived && !card.deleted);
  for (const { navKind, term } of navTokens) {
    if (targets.length >= NAVIGATION_LIMIT) break;
    if (navKind === 'card-ref') {
      try {
        const resolved = resolveReference(reachable, 'c', term);
        if (resolved) targets.push({ kind: 'card', card: resolved });
      } catch (error) {
        targets.push({ kind: 'ambiguous', message: error instanceof Error ? error.message : textNow(text).ambiguousReference });
      }
      continue;
    }
    if (navKind === 'deck') {
      for (const deck of catalog.decks) {
        if (targets.length >= NAVIGATION_LIMIT) break;
        if (deck.title.toLocaleLowerCase('ru').startsWith(term)) targets.push({ kind: 'deck', deck });
      }
    } else {
      for (const card of titled) {
        if (targets.length >= NAVIGATION_LIMIT) break;
        if (card.title.toLocaleLowerCase('ru').startsWith(term)) targets.push({ kind: 'card', card });
      }
    }
  }
  return targets;
}

/** `handMemberId` identifies whose Hand counts as "mine" for hand:in/not. */
export function runSearch(catalog: CatalogView, rawQuery: string, handMemberId: string | null = null): SearchOutcome {
  const tokens = parseSearch(rawQuery);
  const navigation = resolveNavigation(catalog, tokens.filter((token): token is NavToken => token.kind === 'nav'));
  const filters = tokens.filter((token): token is FilterToken => token.kind !== 'nav');
  // An unmatched navigation token with no remaining query must not become "show all".
  if (!filters.length) return { navigation, cards: [], total: 0 };
  const context: SearchContext = {
    members: catalog.members ?? [],
    decks: catalog.decks,
    runs: catalog.runs ?? [],
    milestones: catalog.milestones ?? [],
    runById: new Map((catalog.runs ?? []).map(run => [run.id, run])),
    // 2026-11-05: only sub: resolves parents; ordinary filters need no extra catalog pass.
    reachable: filters.some(token => token.kind === 'sub') ? catalog.cards.filter(card => !card.deleted) : [],
    today: localIsoDate(),
    soonLimit: plusDays(localIsoDate(), 7),
    handMemberId,
  };
  const matchers: Array<(card: CatalogCard) => boolean> = [];
  const invalidFilters: InvalidFilter[] = [];
  let noMatches = false;
  for (const token of filters) {
    const matcher = matcherFor(token, context);
    if (typeof matcher === 'string') {
      invalidFilters.push({ token, examples: matcher });
      if (!token.negated) noMatches = true;
    } else if (matcher === null) noMatches = true;
    else matchers.push(matcher);
  }
  const diagnostics = invalidFilters.length ? { invalidFilters } : {};
  if (noMatches) return { navigation, cards: [], total: 0, ...diagnostics };
  // Archive and Trash stay hidden until a positive state:archived/deleted filter explicitly includes them.
  const shelves = new Set(filters.flatMap(token => {
    if (token.kind !== 'state' || token.negated) return [] as string[];
    const allStates: readonly string[] = [...cardStates, ...shelfStates];
    return allStates.filter(state => state.startsWith(token.value) && (shelfStates as readonly string[]).includes(state));
  }));
  const cards: CatalogCard[] = [];
  let total = 0;
  for (const card of catalog.cards) {
    const shelf = shelfOf(card);
    if (shelf !== null && !shelves.has(shelf)) continue;
    if (!matchers.every(matcher => matcher(card))) continue;
    total += 1;
    if (cards.length < RESULT_LIMIT) cards.push(card);
  }
  return { navigation, cards, total, ...diagnostics };
}
