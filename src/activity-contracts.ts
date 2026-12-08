import type { CardState } from './format-vocabulary.ts';
import type { CardKind, CardPriority } from './catalog-contracts.ts';

export interface ActivityReference {
  id: string;
  title: string;
}

/** 2026-11-03: Journal records actions performed by Deckmate, not inferred authorship. */
export interface DeckActivityEvent {
  schema: 1;
  id: string;
  at: string;
  action: string;
  actor: 'Deckmate';
  /**
   * 2026-11-04: member who made the change (header x-deckmate-actor); null — an API call without identity.
   * Absent only in records written before 2026-11-04: notifications skip them, their author is unknown.
   */
  actorMemberId?: string | null;
  summary: string;
  cards: ActivityReference[];
  deckIds: string[];
  details: string[];
  /**
   * 2026-11-04: structured state changes of this event, so Journey metrics never parse `details`.
   * Absent in records written before 2026-11-04 and in events without a state change: metrics ignore those records.
   */
  transitions?: ActivityStateTransition[];
}

/** One card's state change; reason explains why it left review. */
export interface ActivityStateTransition {
  cardId: string;
  from: CardState | null;
  to: CardState | null;
  reason?: string;
}

export interface DeckActivityPage {
  events: DeckActivityEvent[];
  nextCursor: string | null;
  warnings: string[];
}

/**
 * 2026-11-18: one change of one card, parsed on the server from a journal line, as data; the client words it in
 * the interface language. Journals are written in the project's language, so the words of a line never reach the UI.
 * Values stay as recorded: state ids, member ids, card, deck, track and Hero titles, Run and Milestone ids, ISO dates;
 * null is an empty value. A Run number appears only in carried-over records, which name Runs by number.
 */
export type CardHistoryChange =
  | { field: 'created' | 'description' }
  | { field: 'state'; from: CardState | null; to: CardState | null; reason?: string }
  | { field: 'title' | 'hero' | 'deck' | 'owner' | 'milestone' | 'due'; from: string | null; to: string | null }
  | { field: 'run'; from: string | number | null; to: string | number | null }
  | { field: 'type'; from: CardKind; to: CardKind }
  | { field: 'effort'; from: number | null; to: number | null }
  | { field: 'priority'; from: CardPriority | null; to: CardPriority | null }
  | { field: 'tracks' | 'dependencies' | 'hand' | 'tags'; from: string[]; to: string[] }
  | { field: 'bookmark' | 'archive' | 'deletion'; to: boolean }
  /** The card's last open dependencies were accepted; titles as recorded. */
  | { field: 'unlocked'; cards: string[] }
  /** A Hero's Sub Card order changed. */
  | { field: 'order'; count: number }
  /** A Sub Card's 1-based place in its Hero's new order. */
  | { field: 'position'; to: number }
  /** A line the parser does not know, without the card's title in front. */
  | { field: 'other'; text: string };

/** A journal event seen from one card: `changes` holds only that card's changes, in journal order. */
export interface CardHistoryEvent extends DeckActivityEvent {
  changes: CardHistoryChange[];
  /** True when `summary` says what the changes do not (a question, a report, a decision): show it as the first line. */
  headline: boolean;
}
