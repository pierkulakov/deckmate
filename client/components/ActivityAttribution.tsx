import type { ReactNode } from 'react';
import type { DeckActivityEvent } from '../../src/activity-contracts.ts';
import type { CatalogMember } from '../../src/catalog-contracts.ts';
import { defineText, useText } from '../i18n.ts';

const text = defineText({
  unknown: 'Author unknown', inDeckmate: 'In Deckmate', human: 'Person', agent: 'Agent', unknownKind: 'Member type unknown',
  reason: (reason: string) => `Requested changes: ${reason}`,
}, {
  unknown: 'Автор неизвестен', inDeckmate: 'В Deckmate', human: 'Человек', agent: 'Агент', unknownKind: 'Вид участника неизвестен',
  reason: (reason: string) => `Причина возврата: ${reason}`,
});

export function ActivityAttribution({ actorMemberId, members, children }: {
  actorMemberId?: string | null; members: readonly CatalogMember[]; children: ReactNode;
}) {
  const t = useText(text);
  const member = members.find(candidate => candidate.id === actorMemberId);
  // 2026-12-07: null is a change made in Deckmate without a chosen member — every own edit in a project without members;
  // only records written before authorship was journaled (undefined) have an unknown author.
  let author = actorMemberId === null ? t.inDeckmate : t.unknown;
  if (member) author = `${member.label} · ${t[member.kind]}`;
  else if (actorMemberId) author = `${actorMemberId} · ${t.unknownKind}`;
  return <figcaption className="activity-attribution">{author} · {children}</figcaption>;
}

export function ActivityReturnReasons({ event, cardId }: { event: DeckActivityEvent; cardId?: string }) {
  const t = useText(text);
  const reasons = [...new Set((event.transitions ?? [])
    .filter(transition => transition.from === 'review' && transition.to !== 'review' && transition.to !== 'done'
      && (!cardId || transition.cardId === cardId))
    .map(transition => transition.reason?.trim()).filter((reason): reason is string => Boolean(reason)))];
  return reasons.map(reason => <p className="deck-activity-reason" key={reason}>{t.reason(reason)}</p>);
}
