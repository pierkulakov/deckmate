import { afterEach, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import { appendActivity, cardHistoryChanges, cardHistoryEvent, describeActivity, readCardActivity } from '../server/activity.ts';
import type { CardHistoryChange } from '../src/activity-contracts.ts';
import type { DeckActivityEvent } from '../src/activity-contracts.ts';
import type { CatalogCard } from '../src/catalog-contracts.ts';
import { createApp } from '../server/app.ts';
import { emptyManifest, readProjectCatalog, renderCatalogManifest } from '../server/catalog.ts';
import type { ServerConfig } from '../server/config.ts';
import { tempProjects } from './helpers/temp-projects.ts';

const projects = tempProjects('deckmate-card-history-');
const apps: FastifyInstance[] = [];
afterEach(async () => {
  for (const app of apps.splice(0)) await app.close();
  await projects.removeAll();
});

function journalEvent(cardId: string, title: string, details: string[], overrides: Partial<DeckActivityEvent> = {}): DeckActivityEvent {
  return { schema: 1, id: randomUUID(), at: '2026-11-18T12:00:00.000Z', action: 'set-card-properties', actor: 'Deckmate',
    summary: 'Card properties changed', cards: [{ id: cardId, title }], deckIds: ['audio'], details, ...overrides };
}

it('parses every journal field of an English project', () => {
  const cardId = 'card:en-fields';
  const title = 'Target';
  const details = [
    `${title}: Title: Old name → ${title}`,
    `${title}: Description updated`,
    `${title}: State: not-started → review. Reason: fix the test`,
    `${title}: Hero: No Hero → Concepts Hero`,
    `${title}: Deck: No Deck → audio`,
    `${title}: Owner: — → Kimi`,
    `${title}: Tracks: — → Build, QA`,
    `${title}: Effort: — → 2`,
    `${title}: Priority: low → high`,
    `${title}: Type: task → hero`,
    `${title}: Dependencies: — → Other card`,
    `${title}: Hand: null → ["kimi"]`,
    `${title}: Tags: [] → ["bug","ui"]`,
    `${title}: Run: null → "run-1"`,
    `${title}: Milestone: null → "m-1"`,
    `${title}: Due date: null → "2026-11-20"`,
    `${title}: Bookmark: null → true`,
    `${title}: Archive: null → true`,
    `${title}: Deletion: null → true`,
  ];
  const expected: CardHistoryChange[] = [
    { field: 'title', from: 'Old name', to: 'Target' },
    { field: 'description' },
    { field: 'state', from: 'not-started', to: 'review', reason: 'fix the test' },
    { field: 'hero', from: null, to: 'Concepts Hero' },
    { field: 'deck', from: null, to: 'audio' },
    { field: 'owner', from: null, to: 'Kimi' },
    { field: 'tracks', from: [], to: ['Build', 'QA'] },
    { field: 'effort', from: null, to: 2 },
    { field: 'priority', from: 'low', to: 'high' },
    { field: 'type', from: 'task', to: 'hero' },
    { field: 'dependencies', from: [], to: ['Other card'] },
    { field: 'hand', from: [], to: ['kimi'] },
    { field: 'tags', from: [], to: ['bug', 'ui'] },
    { field: 'run', from: null, to: 'run-1' },
    { field: 'milestone', from: null, to: 'm-1' },
    { field: 'due', from: null, to: '2026-11-20' },
    { field: 'bookmark', to: true },
    { field: 'archive', to: true },
    { field: 'deletion', to: true },
  ];
  expect(cardHistoryChanges(journalEvent(cardId, title, details), cardId)).toEqual(expected);
});

it('parses every journal field of a Russian project', () => {
  const cardId = 'card:ru-fields';
  const title = 'Цель';
  const details = [
    `${title}: Создана карточка`,
    `${title}: Название: Старое → ${title}`,
    `${title}: Статус: план → приёмка. Причина: исправить тест`,
    `${title}: Hero: Без Hero → Hero Идей`,
    `${title}: Колода: Без колоды → audio`,
    `${title}: Исполнитель: — → Kimi`,
    `${title}: Треки: — → Сборка, Проверка`,
    `${title}: Effort: — → 2`,
    `${title}: Priority: low → high`,
    `${title}: Тип: task → hero`,
    `${title}: Зависимости: — → Другая карточка`,
    `${title}: Hand: null → ["kimi"]`,
    `${title}: Теги: [] → ["bug"]`,
    `${title}: Run: null → "run-1"`,
    `${title}: Milestone: null → "m-1"`,
    `${title}: Срок: null → "2026-11-20"`,
    `${title}: Закладка: null → true`,
    `${title}: Архив: null → true`,
    `${title}: Удаление: null → true`,
  ];
  expect(cardHistoryChanges(journalEvent(cardId, title, details), cardId)).toEqual([
    { field: 'created' },
    { field: 'title', from: 'Старое', to: 'Цель' },
    { field: 'state', from: 'not-started', to: 'review', reason: 'исправить тест' },
    { field: 'hero', from: null, to: 'Hero Идей' },
    { field: 'deck', from: null, to: 'audio' },
    { field: 'owner', from: null, to: 'Kimi' },
    { field: 'tracks', from: [], to: ['Сборка', 'Проверка'] },
    { field: 'effort', from: null, to: 2 },
    { field: 'priority', from: 'low', to: 'high' },
    { field: 'type', from: 'task', to: 'hero' },
    { field: 'dependencies', from: [], to: ['Другая карточка'] },
    { field: 'hand', from: [], to: ['kimi'] },
    { field: 'tags', from: [], to: ['bug'] },
    { field: 'run', from: null, to: 'run-1' },
    { field: 'milestone', from: null, to: 'm-1' },
    { field: 'due', from: null, to: '2026-11-20' },
    { field: 'bookmark', to: true },
    { field: 'archive', to: true },
    { field: 'deletion', to: true },
  ]);
});

it('parses empty values to null and JSON values as data', () => {
  const cardId = 'card:empty-values';
  const title = 'Target';
  const details = [
    `${title}: Hero: Concepts Hero → No Hero`,
    `${title}: Deck: audio → No Deck`,
    `${title}: Owner: Kimi → —`,
    `${title}: Tracks: Build → —`,
    `${title}: Effort: 2 → —`,
    `${title}: Priority: medium → —`,
    `${title}: Hand: ["kimi"] → null`,
    `${title}: Tags: ["bug"] → []`,
    `${title}: Run: "run-1" → null`,
    `${title}: Milestone: "m-1" → null`,
    `${title}: Due date: "2026-11-20" → null`,
    `${title}: Bookmark: true → null`,
    `${title}: Archive: true → null`,
    `${title}: Deletion: true → null`,
    `${title}: Archive: true → invalid`,
  ];
  expect(cardHistoryChanges(journalEvent(cardId, title, details), cardId)).toEqual([
    { field: 'hero', from: 'Concepts Hero', to: null },
    { field: 'deck', from: 'audio', to: null },
    { field: 'owner', from: 'Kimi', to: null },
    { field: 'tracks', from: ['Build'], to: [] },
    { field: 'effort', from: 2, to: null },
    { field: 'priority', from: 'medium', to: null },
    { field: 'hand', from: ['kimi'], to: [] },
    { field: 'tags', from: ['bug'], to: [] },
    { field: 'run', from: 'run-1', to: null },
    { field: 'milestone', from: 'm-1', to: null },
    { field: 'due', from: '2026-11-20', to: null },
    { field: 'bookmark', to: false },
    { field: 'archive', to: false },
    { field: 'deletion', to: false },
    { field: 'other', text: 'Archive: true → invalid' },
  ]);
});

it('prefers the structured transition over the state words and keeps its reason', () => {
  const cardId = 'card:transition-wins';
  const title = 'Цель';
  const event = journalEvent(cardId, title, [`${title}: Статус: приёмка → план. Причина: старая причина`], {
    action: 'set-card-state',
    transitions: [{ cardId, from: 'review', to: 'not-started', reason: 'новая причина' }],
  });
  expect(cardHistoryChanges(event, cardId)).toEqual([{ field: 'state', from: 'review', to: 'not-started', reason: 'новая причина' }]);
});

it('keeps only this card’s lines when a group event lists nine cards', () => {
  const cardId = 'card:ninth';
  const title = 'Feature X';
  const others = ['Feature', 'Alpha', 'Beta', 'Gamma', 'Delta', 'Epsilon', 'Zeta', 'Eta'].map((name, index) => ({ id: `card:other-${index}`, title: name }));
  const details = [
    ...others.map(other => `${other.title}: State: not-started → started`),
    `${title}: State: not-started → started`,
  ];
  const event = journalEvent(cardId, title, details, { cards: [...others, { id: cardId, title }] });
  expect(cardHistoryChanges(event, cardId)).toEqual([{ field: 'state', from: 'not-started', to: 'started' }]);
});

it('round-trips adjacent same-title cards with unequal numbers of changes and distinct transitions', async () => {
  const root = await projects.create();
  const catalog = await readProjectCatalog(root);
  const first: CatalogCard = { id: 'card:first', kind: 'task', path: 'cards/first.md', version: null,
    title: 'Shared: Step', state: 'not-started', owner: null, markdown: '', sourceHash: '', range: null,
    deckId: 'audio', trackIds: [], parentId: null };
  const second = { ...first, id: 'card:second', path: 'cards/second.md', state: 'review' as const };
  const before = { ...catalog, formatLanguage: 'en' as const, cards: [first, second] };
  const after = { ...before, cards: [{ ...first, markdown: 'Changed', state: 'started' as const },
    { ...second, state: 'done' as const }] };
  const event = describeActivity(before, after, 'bulk-edit-cards')!;
  await appendActivity(root, event, 'en');
  expect((await readCardActivity(root, first.id)).events[0]).toMatchObject({ headline: false, changes: [
    { field: 'description' }, { field: 'state', from: 'not-started', to: 'started' },
  ] });
  expect((await readCardActivity(root, second.id)).events[0]).toMatchObject({ headline: false, changes: [
    { field: 'state', from: 'review', to: 'done' },
  ] });
});

it('does not assign ambiguous legacy detail lines to either same-title card', () => {
  const title = 'Shared';
  const cards = [{ id: 'card:first', title }, { id: 'card:second', title }];
  const details = [`${title}: Owner: — → Alex`, `${title}: Priority: — → high`, `${title}: Tags: null → ["work"]`];
  const event = journalEvent(cards[0].id, title, details, { cards });
  for (const card of cards) expect(cardHistoryEvent(event, card.id, 'en')).toMatchObject({ changes: [], headline: true, details });
});

it('parses a Hero’s Sub Card order and a Sub Card’s new position', () => {
  const heroId = 'card:hero';
  const childId = 'card:child-two';
  const details = ['Hero Card: order of 3 Sub Cards', '1. First', '2. Child Two', '3. Third'];
  const cards = [{ id: heroId, title: 'Hero Card' }, { id: 'card:first', title: 'First' },
    { id: childId, title: 'Child Two' }, { id: 'card:third', title: 'Third' }];
  const event = journalEvent(heroId, 'Hero Card', details, { action: 'reorder-subcards', cards });
  expect(cardHistoryChanges(event, heroId)).toEqual([{ field: 'order', count: 3 }]);
  expect(cardHistoryChanges(event, childId)).toEqual([{ field: 'position', to: 2 }]);
  expect(cardHistoryChanges(event, 'card:third')).toEqual([{ field: 'position', to: 3 }]);
});

it.each(['en', 'ru'] as const)('parses a Run carry-over line in a %s journal', formatLanguage => {
  const cardId = 'card:carried';
  const title = 'Target';
  const state = formatLanguage === 'en' ? 'started' : 'в работе';
  const event = journalEvent(cardId, title, [`${title}: Run 3 → Run 4 (${state})`], { action: 'carry-over-runs' });
  expect(cardHistoryChanges(event, cardId)).toEqual([{ field: 'run', from: 3, to: 4 }]);
});

it.each(['en', 'ru'] as const)('parses an unlocked line in a %s journal', formatLanguage => {
  const cardId = 'card:unlocked';
  const title = 'Цель';
  const detail = formatLanguage === 'en'
    ? `${title}: all incoming dependencies accepted — ready to start (First, Second)`
    : `${title}: все входящие зависимости приняты — можно начинать (Первая, Вторая)`;
  const names = formatLanguage === 'en' ? ['First', 'Second'] : ['Первая', 'Вторая'];
  const event = journalEvent(cardId, title, [detail], { action: 'card-unlocked' });
  expect(cardHistoryChanges(event, cardId)).toEqual([{ field: 'unlocked', cards: names }]);
});

it('parses a title with an arrow inside and keeps unknown lines as text', () => {
  const cardId = 'card:arrow-title';
  const title = 'A → B';
  const event = journalEvent(cardId, title, [
    `${title}: Title: Old → ${title}`,
    `${title}: Неизвестная строка`,
    `${title}: Custom: untouched`,
    'Свободная строка без префикса',
  ]);
  expect(cardHistoryChanges(event, cardId)).toEqual([
    { field: 'title', from: 'Old', to: 'A → B' },
    { field: 'other', text: 'Неизвестная строка' },
    { field: 'other', text: 'Custom: untouched' },
  ]);
});

it('marks narrative actions as headline and drops the parallel description of a report', () => {
  const cardId = 'card:headline';
  const title = 'Target';
  const question = journalEvent(cardId, title, ['Когда релиз?'], { action: 'ask-question', summary: 'Задан вопрос' });
  expect(cardHistoryEvent(question, cardId, 'ru')).toMatchObject({ changes: [], headline: true });
  const report = journalEvent(cardId, title, [`${title}: Description updated`, `${title}: Отчёт о работе`], { action: 'add-card-report' });
  expect(cardHistoryEvent(report, cardId, 'ru')).toMatchObject({
    changes: [{ field: 'other', text: 'Отчёт о работе' }], headline: true });
  const state = journalEvent(cardId, title, [`${title}: State: not-started → started`], { action: 'set-card-state' });
  expect(cardHistoryEvent(state, cardId, 'en')).toMatchObject({
    changes: [{ field: 'state', from: 'not-started', to: 'started' }], headline: false });
});

it('serves the summary in the request language over a Russian journal', async () => {
  const root = await projects.create();
  await mkdir(path.join(root, 'tasks'));
  await writeFile(path.join(root, 'tasks/deckmate.md'), renderCatalogManifest(emptyManifest()));
  const config: ServerConfig = { editMode: 'direct', dataRoot: root, writeRoot: root, projectName: 'History language', port: 44328, python: 'python' };
  const app = await createApp(config);
  apps.push(app);
  const cardId = 'card:language';
  const event = journalEvent(cardId, 'Цель', ['Цель: Обновлено описание'],
    { action: 'update-card-content', summary: 'Изменено содержимое карточки' });
  await appendActivity(root, event, 'ru');
  const headers = { host: '127.0.0.1:44328' };
  const english = (await app.inject({ url: `/api/card-activity?source=sandbox&cardId=${encodeURIComponent(cardId)}`,
    headers: { ...headers, cookie: 'deckmate-lang=en' } })).json();
  expect(english.events[0].summary).toBe('Card content changed');
  expect(english.events[0].changes).toEqual([{ field: 'description' }]);
  expect(english.events[0].headline).toBe(false);
  const russian = (await app.inject({ url: `/api/card-activity?source=sandbox&cardId=${encodeURIComponent(cardId)}`,
    headers: { ...headers, cookie: 'deckmate-lang=ru' } })).json();
  expect(russian.events[0].summary).toBe('Изменено содержимое карточки');
});
