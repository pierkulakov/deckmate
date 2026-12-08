import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { ActivityGroup } from '../client/components/DeckActivity.tsx';
import { setLang } from '../client/i18n.ts';
import type { DeckActivityEvent } from '../src/activity-contracts.ts';
import type { CatalogMember } from '../src/catalog-contracts.ts';

const members: CatalogMember[] = [
  { id: 'maya', label: 'Maya Chen', kind: 'human', aliases: [] },
  { id: 'glm', label: 'GLM', kind: 'agent', aliases: [] },
  { id: 'build-agent', label: 'Build Agent', kind: 'agent', aliases: [] },
];

// i18n writes to document.documentElement at import time, before any hook runs.
vi.hoisted(() => vi.stubGlobal('document', { documentElement: { lang: '' }, cookie: '' }));

beforeEach(() => {
  vi.stubGlobal('document', { documentElement: { lang: '' }, cookie: '' });
  vi.stubGlobal('window', new EventTarget());
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: vi.fn() });
  setLang('en');
});
afterEach(() => vi.unstubAllGlobals());

function rowEvent(actorMemberId: string | null | undefined): DeckActivityEvent {
  return { schema: 1, id: 'event', at: '2026-11-12T12:04:00Z', action: 'set-card-state', actor: 'Deckmate',
    actorMemberId, summary: 'Accepted the card', cards: [{ id: 'card', title: 'Collision fix' }], deckIds: [], details: [] };
}

const formats = {
  timeFormat: new Intl.DateTimeFormat('en-US', { timeStyle: 'short', timeZone: 'UTC' }),
  fullTimeFormat: new Intl.DateTimeFormat('en-US', { dateStyle: 'full', timeStyle: 'long', timeZone: 'UTC' }),
};

function group(actorMemberId: string | null | undefined, earlier: DeckActivityEvent[] = []): string {
  return renderToStaticMarkup(<ActivityGroup events={[rowEvent(actorMemberId), ...earlier]} formats={formats} disabled={false} onOpen={() => {}} members={members} />);
}

it('draws an agent author with the shared agent avatar, not a name letter', () => {
  const html = group('glm');
  expect(html).toContain('card-owner-avatar is-agent');
  expect(html).toContain('data-agent="glm"');
  expect(html).toContain('lucide-network');
  expect(html).not.toContain('deck-activity-avatar');
  const plain = group('build-agent');
  expect(plain).toContain('card-owner-avatar is-agent');
  expect(plain).toContain('lucide-bot');
});

it('draws a human author with initials', () => {
  const html = group('maya');
  expect(html).toContain('>MC</span>');
  expect(html).not.toContain('is-agent');
});

it('draws the unassigned silhouette for records without an author', () => {
  const html = group(undefined);
  expect(html).toContain('lucide-user-round');
  expect(html).not.toContain('is-agent');
  expect(html).toContain('Author unknown');
  // 2026-12-07: an edit made in Deckmate without a chosen member keeps the silhouette and names the place instead.
  expect(group(null)).toContain('In Deckmate');
});

it('draws initials for a participant who left the roster', () => {
  const html = group('removed');
  expect(html).toContain('>R</span>');
  expect(html).not.toContain('deck-activity-avatar');
  expect(html).not.toContain('is-agent');
  expect(html).toContain('removed · Member type unknown');
});

it('closes a series with one avatar, author and newest time, and leaves a return reason on its entry', () => {
  const latest = rowEvent('maya');
  const earlier: DeckActivityEvent = { ...latest, id: 'returned', at: '2026-11-12T12:02:00Z', summary: 'Returned the card',
    transitions: [{ cardId: 'card', from: 'review', to: 'started', reason: 'Fix the collision.' }] };
  const html = group('maya', [earlier]);
  expect(html.match(/class="card-owner-avatar/gu)).toHaveLength(1);
  expect(html.match(/class="activity-attribution"/gu)).toHaveLength(1);
  expect(html.match(/Maya Chen · Person/gu)).toHaveLength(1);
  expect(html).toContain(`>${formats.timeFormat.format(new Date(latest.at))}</time>`);
  expect(html).not.toContain(earlier.at);
  const entries = html.match(/<li class="deck-activity-event">.*?<\/li>/gsu)!;
  expect(entries).toHaveLength(2);
  expect(entries[0]).not.toContain('Requested changes');
  expect(entries[1]).toContain('Requested changes: Fix the collision.');
  expect(html.indexOf('Maya Chen · Person')).toBeGreaterThan(html.indexOf(entries[1]));
});
