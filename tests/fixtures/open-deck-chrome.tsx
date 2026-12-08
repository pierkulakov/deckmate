import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import { useState } from 'react';
import * as Tooltip from '@radix-ui/react-tooltip';
import App from '../../client/App.tsx';
import { DeckAutomation, type DeckAutomationSettings } from '../../client/components/DeckAutomation.tsx';
import type { CatalogCard, CatalogView } from '../../src/catalog-contracts.ts';
import { shortReference } from '../../src/references.ts';
import { catalogStore } from '../../client/catalog-store.ts';
import '../../client/styles.css';
import '../../client/motion.css';
import '../../client/card-material.css';
import '../../client/surface.css';

const cards: CatalogCard[] = Array.from({ length: 8 }, (_, index) => ({
  id: `card:${index}`, kind: 'task', title: `Карточка ${index}`, path: `cards/${index}.md`, version: null,
  state: 'started', owner: null, markdown: 'Текст карточки.', sourceHash: 'hash', range: null,
  deckId: 'work', trackIds: [], parentId: null, effort: index + 1, priority: index < 2 ? 'high' : 'medium',
  tags: index < 4 ? ['очень-длинный-русский-тег-без-сокращений'] : [],
}));
const catalog: CatalogView = {
  rootIdentity: 'open-deck-chrome', configured: true, formatLanguage: 'en', manifestHash: 'hash', indexedAt: '',
  documents: [], cards, spaces: [{ id: 'space', title: 'Пространство' }],
  decks: ['work', 'empty'].map(id => ({ id, title: 'Колода с очень длинным русским названием без сокращений',
    kind: 'mixed', spaceId: 'space', description: 'Описание колоды с длинными русскими словами.', color: '#607d98', icon: 'box' })),
  tracks: [], warnings: [], members: [], runs: [], milestones: [], projectTags: [], journeys: [],
};
const params = new URLSearchParams(location.search);
if (params.has('theme')) document.documentElement.classList.toggle('dark', params.get('theme') === 'dark');
if (Number(params.get('questionSystem')) > 0) {
  Object.assign(cards[0], { openQuestions: [{ text: 'Как настроить камеру?', taskRef: null, assignee: null, target: null }],
    decisions: [{ index: 0, question: 'Как двигаться?', answer: 'Свободно.', by: 'Майя', date: '2026-11-12', target: null, applied: null }] });
  if (Number(params.get('questionSystem')) >= 3) {
    cards[0].decisions!.push({ index: 1, question: 'Какой темп?', answer: 'Спокойный темп.', by: 'Ли', date: '2026-11-11', target: shortReference('c', cards[1].id) + '#Камера', applied: null });
    Object.assign(cards[1], { decisions: [{ index: 0, question: 'Какой ракурс?', answer: 'Вид сверху.', by: 'Майя', date: '2026-11-10', target: null, applied: null },
      { index: 1, question: 'Уже внесено?', answer: 'Да.', by: null, date: null, target: null, applied: '2026-11-12' }] });
  }
}
Object.assign(window, { questionSystem: { applyAll: async () => {
  for (const card of cards) {
    const decisions = card.decisions ?? [];
    decisions.forEach(decision => { decision.applied = '2026-11-12'; });
  }
  await catalogStore('sandbox', 'test').refresh();
} } });
if (params.has('zonesTest')) {
  catalog.deckOrder = { work: { zones: [{ id: 'long', title: 'Зона с длинным русским названием' }, { id: 'ready', title: 'Готово к проверке' },
    { id: 'empty', title: 'Проверка совместимости сборки с сохранениями перед первым вечерним плейтестом на всех поддерживаемых платформах' }],
    zoneOrder: { ready: cards.slice(2).map(card => card.id) } } };
}
if (params.has('linkTest')) {
  catalog.decks[0].id = 'work &/тест?';
  for (const card of cards) card.deckId = catalog.decks[0].id;
}
if (params.has('reviewCount')) {
  const count = Number(params.get('reviewCount'));
  cards.forEach((card, index) => { card.state = index < count ? 'review' : 'started'; });
  cards.push(...[{ kind: 'hero' }, { kind: 'doc' }, { archived: true }, { deleted: true }].map((extra, index) =>
    ({ ...cards[0], id: 'excluded:' + index, state: 'review', ...extra } as CatalogCard)));
}
class FixtureSocket {
  onopen: (() => void) | null = null;
  constructor() { setTimeout(() => this.onopen?.(), 0); }
  close() {}
}
window.WebSocket = FixtureSocket as unknown as typeof WebSocket;
const realFetch = window.fetch.bind(window);
const edits: unknown[] = [];
Object.assign(window, { deckEdits: edits });
window.fetch = async (input, init) => {
  const url = new URL(String(input), location.href);
  if (!url.pathname.startsWith('/api/')) return realFetch(input, init);
  if (url.pathname === '/api/snapshot') return Response.json({ projectName: 'Проверка колоды', source: params.get('catalogSource') ?? 'sandbox',
    writable: true, editMode: 'direct', token: 'test', iteration: { number: 1, goal: '', start: '' } });
  if (url.pathname === '/api/catalog') {
    if (init?.method === 'POST') {
      const action = JSON.parse(String(init.body));
      edits.push(action);
      if (action.action === 'set-deck-zones' && catalog.deckOrder?.[action.deckId]) {
        await new Promise(resolve => setTimeout(resolve, 100));
        catalog.deckOrder[action.deckId].zones = action.zones;
      }
    }
    return Response.json(catalog);
  }
  if (url.pathname === '/api/activity') {
    const mode = new URLSearchParams(location.search).get('activity');
    if (mode === 'loading') return new Promise<Response>(() => {});
    if (mode === 'error') return Response.json({ message: 'Не удалось загрузить журнал.' }, { status: 503 });
    if (mode === 'series') {
      const edit = (minute: number, summary: string, action = 'update-card-content') => ({ schema: 1, id: String(minute),
        at: `2026-11-28T12:${minute}:00Z`, actor: 'Deckmate', actorMemberId: 'maya', action, summary,
        cards: [{ id: cards[0].id, title: cards[0].title }], deckIds: ['work'], details: [summary] });
      const events = [edit(24, 'Исправлен текст'), edit(21, 'Обновлено описание порядка проверки карточек перед выпуском на всех поддерживаемых платформах'),
        edit(20, 'Добавлен раздел'), edit(14, 'Изменены связи', 'set-card-links')];
      // The test raises this flag before a refresh: the same member has written again within the series' five minutes.
      const newer = Boolean((window as unknown as { activityNewer?: boolean }).activityNewer);
      if (newer) events.unshift(edit(26, 'Добавлен пункт'));
      const first = newer ? 3 : 2;
      const earlier = url.searchParams.get('cursor') === 'older';
      return Response.json({ events: earlier ? events.slice(first - 1) : events.slice(0, first), nextCursor: earlier ? null : 'older', warnings: [] });
    }
    return Response.json({ events: [], nextCursor: null, warnings: [] });
  }
  if (url.pathname === '/api/notifications') return Response.json({ source: 'sandbox', member: null, members: [], stacks: [], total: 0, watching: [], warnings: [] });
  if (url.pathname === '/api/project-pulse') return Response.json({ inProgress: { count: 0, ownerIds: [] }, review: { count: 0, oldestSince: null, deckId: null }, accepted: { days: Array(14).fill(0), total: 0 }, run: null, withoutDeck: 0 });
  return Response.json({ files: [], events: [], nextCursor: null, warnings: [] });
};
function AutomationFixture() {
  const [revision, setRevision] = useState('opened');
  const [failure, setFailure] = useState(false);
  const saved: { settings: DeckAutomationSettings; hash: string }[] = [];
  // 2026-12-08: a test flips these switches and sends its next input in the following protocol message. The switch is
  // committed before the call returns; left to the scheduler, that input can reach the form of the previous render.
  Object.assign(window, { automationTest: { external: () => flushSync(() => setRevision('external')), fail: () => flushSync(() => setFailure(true)), saved } });
  return <Tooltip.Provider><DeckAutomation draftKey="fixture:sandbox:work" deck={{ ...catalog.decks[0], templateMarkdown: revision + ' template' }}
    members={[]} tagNames={[]} manifestHash={revision} pending={false} writable
    onSave={async (_id, settings, hash) => { saved.push({ settings, hash }); if (failure) throw new Error('Write failed'); return true; }} /></Tooltip.Provider>;
}
createRoot(document.getElementById('root')!).render(new URLSearchParams(location.search).has('automationTest') ? <AutomationFixture /> : <App />);
