// Smart Nodes query a deck with an optional state filter and show an accepted/total progress bar.
// Recount on every catalog revision to keep the board current.
import type { BoardSmartQuery } from '../../src/board-contracts.ts';
import type { KeyboardEvent } from 'react';
import type { CatalogView } from '../../src/catalog-contracts.ts';
import { SMART_DONE_STATE, SMART_NODE_CARD_LIMIT, smartNodeData } from '../../src/board-smart.ts';
import { defineText, englishPlural, formatNumber, locale, useLang, useText } from '../i18n.ts';
import { stateLabel } from '../locales/common.ts';

const text = defineText({
  deckMissing: 'Deck not found',
  unavailable: 'Deck data unavailable',
  noTasks: 'No tasks in this deck.',
  noMatches: 'No tasks match this filter.',
  cappedTitle: (limit: number) => `The query is limited to the first ${new Intl.NumberFormat(locale('en')).format(limit)} ${englishPlural(limit, 'card', 'cards')}`,
  capped: (limit: number) => `first ${new Intl.NumberFormat(locale('en')).format(limit)}`,
}, {
  deckMissing: 'Колода не найдена',
  unavailable: 'Данные колоды недоступны',
  noTasks: 'В колоде нет задач.',
  noMatches: 'Нет задач с таким состоянием.',
  cappedTitle: (limit: number) => `Запрос ограничен первыми ${new Intl.NumberFormat(locale('ru')).format(limit)} карточками`,
  capped: (limit: number) => `первые ${new Intl.NumberFormat(locale('ru')).format(limit)}`,
});

export const visionSmartSize = { width: 280, height: 120 };

function readOverflow(event: KeyboardEvent<HTMLDivElement>) {
  // 2026-11-18: arrow and paging keys scroll a long name rather than moving the canvas behind it.
  if (event.currentTarget.scrollHeight > event.currentTarget.clientHeight && ['ArrowDown', 'ArrowUp', 'PageDown', 'PageUp', 'Home', 'End'].includes(event.key)) event.stopPropagation();
}

export default function VisionSmartNode({ query, catalog }: { query: BoardSmartQuery; catalog: CatalogView | null }) {
  const t = useText(text);
  const lang = useLang();
  const data = smartNodeData(catalog, query, lang, state => stateLabel(state, lang));
  const deckTitle = data.deckTitle ?? (catalog ? t.deckMissing : t.unavailable);
  return <div className="deckmate-vision-smart">
    <div className="deckmate-smart-head" onKeyDownCapture={readOverflow} onKeyUpCapture={readOverflow}>
      <strong className="deckmate-smart-title">{deckTitle}</strong>
      {data.stateFilter && <span className="deckmate-smart-state">{stateLabel(data.stateFilter, lang)}</span>}
    </div>
    {data.total > 0 ? <>
      <div className="deckmate-smart-bar" role="progressbar" aria-valuemin={0} aria-valuemax={data.total} aria-valuenow={data.done} aria-label={data.label}>
        <span style={{ transform: `translateX(${Math.round(data.done / data.total * 100) - 100}%)` }} />
      </div>
      <div className="deckmate-smart-caption">
        <span>{stateLabel(SMART_DONE_STATE, lang)} <strong>{formatNumber(data.done, 0, lang)}/{formatNumber(data.total, 0, lang)}</strong></span>
        {data.capped && <span className="deckmate-smart-capped" title={t.cappedTitle(SMART_NODE_CARD_LIMIT)}>{t.capped(SMART_NODE_CARD_LIMIT)}</span>}
      </div>
    </> : data.deckTitle && <div className="deckmate-smart-caption">{data.stateFilter ? t.noMatches : t.noTasks}</div>}
  </div>;
}
