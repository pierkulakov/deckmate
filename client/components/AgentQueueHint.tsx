import { defineText, useText } from '../i18n.ts';

const text = defineText({
  owner: 'Assigning does not start an agent. Add the card to its Hand to put it in the queue; work begins when the agent is launched separately.',
  hand: 'The card goes into the agent’s queue. Work begins when the agent is launched separately.',
}, {
  owner: 'Назначение не запускает агента. Добавьте карточку в его Hand — она появится в очереди. Агент начнёт работу, когда его запустят отдельно.',
  hand: 'Карточка попадёт в очередь агента. Он начнёт работу, когда его запустят отдельно.',
});

/** `className` (2026-11-29): a surface with its own message style passes it, so the hint lines up with the messages
 *  beside it; the quick settings popover set it 8px left of its list. */
export function AgentQueueHint({ assignment = 'owner', className }: { assignment?: 'owner' | 'hand'; className?: string }) {
  const t = useText(text);
  if (className) return <p className={className}>{t[assignment]}</p>;
  return <p style={{ margin: 0, padding: 'var(--space-2)', color: 'var(--muted)', fontSize: '13px', whiteSpace: 'normal', overflowWrap: 'anywhere' }}>{t[assignment]}</p>;
}
