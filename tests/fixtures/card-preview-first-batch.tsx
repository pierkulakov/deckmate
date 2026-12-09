import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import type { CatalogCard, CatalogView } from '../../src/catalog-contracts.ts';
import type { CardHistoryPage } from '../../src/dependency-contracts.ts';
import type { CatalogAction } from '../../client/useCatalog.ts';
import { CardPreview } from '../../client/components/CardPreview.tsx';
import { CardFamilyPanel } from '../../client/components/CardFamily.tsx';
import { DecisionPool } from '../../client/components/DecisionPool.tsx';
import { CatalogCardTile } from '../../client/components/CatalogCardTile.tsx';
import { buildCatalogLookups } from '../../client/catalog-lookups.ts';
import type { Decision, Question } from '../../client/question-model.ts';
import { setLang } from '../../client/i18n.ts';
import { shortcutTargetBlocked } from '../../client/keyboard-shortcuts.ts';
import { shortReference } from '../../src/references.ts';
import { parseOpenQuestions } from '../../src/open-questions.ts';
import '../../client/styles.css';
import '../../client/card-material.css';

const root = createRoot(document.getElementById('root')!);
const requests: unknown[] = [];
const selections: string[] = [];
const tagSearches: string[] = [];
const historyCursors: (string | null)[] = [];
let current: CatalogCard;
let historyFails = false;
let holdHistory = false;
let finishHistory: (() => void) | undefined;
let instance = 0;
let editFailure: 'conflict' | 'conflict-once' | 'network' | 'unconfirmed' | null = null;
let holdEdit = false;
let finishEdit: (() => void) | undefined;
let keepHashOnEqualSave = false;
let refreshCard: (() => void) | undefined;
let refreshCatalog: (() => void) | undefined;
let updateCard: ((changes: Partial<CatalogCard>) => void) | undefined;
let removeQuestion: (() => void) | undefined;
let updateQuestions: ((questions: Question[]) => void) | undefined;
interface Options { deckLayout?: boolean; backlinks?: number; journey?: boolean; tags?: number; title?: string; owner?: string; markdown?: string; dependencies?: boolean; archived?: boolean; deleted?: boolean; writable?: boolean; pending?: boolean; lang?: 'en' | 'ru'; theme?: 'light' | 'dark'; family?: boolean; kind?: CatalogCard['kind']; state?: CatalogCard['state']; people?: number; agents?: boolean; questions?: Question[]; decisions?: Decision[]; pool?: boolean }
const noop = () => {};
let outerEscapes = 0;
window.addEventListener('keydown', event => { if (event.key === 'Escape' && !shortcutTargetBlocked(event)) outerEscapes++; }, true);
window.fetch = async (input, init) => {
  const url = String(input);
  if (url.includes('/api/catalog')) { requests.push(JSON.parse(String(init?.body))); return Response.json({}); }
  if (url.includes('/api/notifications')) {
    if (init?.method === 'POST') return Response.json({ message: 'Watch failed' }, { status: 503 });
    return Response.json({ watching: [], watchHash: 'watch-hash' });
  }
  if (url.includes('/api/card-activity')) {
    const cursor = new URL(url, location.origin).searchParams.get('cursor');
    historyCursors.push(cursor);
    if (holdHistory) await new Promise<void>(resolve => { finishHistory = resolve; });
    if (historyFails) throw new TypeError('Offline');
    const page: CardHistoryPage = { events: [{ schema: 1, id: cursor ?? 'first', at: cursor ? '2026-11-10T10:01:00Z' : '2026-11-10T10:04:00Z',
      actor: 'Deckmate', actorMemberId: 'maya', action: cursor ? 'create-card' : 'update-card-content', summary: '', details: [],
      cards: [{ id: current.id, title: current.title }], deckIds: [], changes: [{ field: cursor ? 'created' : 'description' }], headline: false }],
      warnings: [], nextCursor: cursor ? null : 'older' };
    if (!cursor) {
      page.events[0].cards.push({ id: 'card:child', title: 'Other card' });
      if (historyCursors.filter(value => value === null).length > 1) page.events.unshift({ ...page.events[0], id: 'new', at: '2026-11-10T10:06:00Z',
        cards: [page.events[0].cards[0]], changes: [{ field: 'bookmark', to: true }] });
    }
    return Response.json(page);
  }
  if (url.includes('attachments')) return Response.json({ hash: '', files: [], warnings: [] });
  return Response.json({ cardId: current.id, title: current.title, markdown: current.markdown, sourceHash: current.sourceHash });
};

function Fixture({ options }: { options: Options }) {
  const [manifestRevision, setManifestRevision] = useState(0);
  const [card, setCard] = useState<CatalogCard>({ id: 'card:preview', kind: options.kind ?? 'task', title: options.title ?? 'Review the work', markdown: options.markdown ?? 'Card text remains visible.', path: 'cards/preview.md', range: null, version: null,
    state: options.state === undefined ? 'review' : options.state, owner: options.owner ?? 'Maya Chen', sourceHash: options.markdown === undefined ? 'card-hash' : 'content-' + options.markdown, deckId: null, trackIds: [], parentId: null, effort: 2, priority: 'medium',
    openQuestions: options.questions ?? parseOpenQuestions(options.markdown ?? 'Card text remains visible.').questions,
    ...(options.decisions ? { decisions: options.decisions } : {}),
    tags: Array.from({ length: options.tags ?? 0 }, (_, index) => `Длинный тег проекта ${index + 1}`), archived: options.archived, deleted: options.deleted,
    dependsOn: options.dependencies ? ['card:dependency'] : [],
    ...(options.journey ? { journey: { journeyId: 'pipeline', instanceId: 'instance', stepId: 'step', version: 1 } } : {}) });
  current = card;
  const child = { ...card, id: 'card:child', parentId: card.id, kind: 'task', title: 'Полное название Sub Card '.repeat(20), state: 'started', journey: undefined } as CatalogCard;
  const catalog: CatalogView = { rootIdentity: 'first-batch', documents: [], cards: options.family ? [card, child] : [card], spaces: [], decks: [], tracks: [], warnings: [], formatLanguage: 'en', manifestHash: manifestRevision ? 'manifest-hash-' + manifestRevision : 'manifest-hash', optionsHash: 'options-hash', configured: true, indexedAt: String(manifestRevision),
    members: [{ id: 'maya', label: 'Maya Chen', kind: 'human', aliases: [] }, { id: 'lee', label: 'Lee', kind: 'human', aliases: [] }].slice(0, options.people ?? 1) as CatalogView['members'], runs: [], milestones: [] };
  if (options.dependencies) catalog.cards.push({ ...card, id: 'card:dependency', title: 'Завершить подготовку', state: 'not-started', dependsOn: [] });
  if (options.agents) catalog.members!.push({ id: 'build-agent', label: 'Build Agent', kind: 'agent', aliases: [] });
  if (options.pool) catalog.cards.push({ ...card, id: 'card:rules', title: 'Правила боя', openQuestions: [], decisions: [], markdown: 'Правила.' } as CatalogCard);
  if (options.backlinks) {
    const reference = '/r/' + shortReference('c', 'card:preview');
    const link = `[Target](${reference}?source=sandbox)`;
    const source = (id: string, markdown: string, extra: Partial<CatalogCard> = {}) => ({ ...card, id: 'card:' + id, title: id, markdown, ...extra });
    catalog.cards.push(...Array.from({ length: options.backlinks }, (_, index) => source('incoming-' + index,
      index % 2 ? `[Target][ref]\n\n[ref]: ${reference}` : link)));
    catalog.cards.push(source('archived-source', link, { archived: true }), source('deleted-source', link, { deleted: true }),
      source('code-source', '```md\n' + link + '\n```'), source('yaml-source', '---\nlink: ' + reference + '\n---\nText'),
      source('wrong-source', `[Target](${reference}?source=live)`));
  }
  if (options.journey) catalog.journeys = [{ id: 'pipeline', title: 'Pipeline', version: 1, deckId: 'assets', path: 'tasks/journeys/pipeline/index.md', fileHash: 'journey-hash',
    steps: [{ id: 'step', title: 'Step', markdown: '', deckId: 'work', owner: null, dependsOn: [] }] }];
  refreshCard = () => setCard(previous => ({ ...previous, sourceHash: previous.sourceHash + '-refreshed' }));
  // 2026-12-08: the test drives these from outside React and acts in its very next message, so they commit before
  // returning; refreshCard runs inside the save flow and stays scheduled like a store update.
  refreshCatalog = () => flushSync(() => setManifestRevision(previous => previous + 1));
  updateCard = changes => flushSync(() => setCard(previous => ({ ...previous, ...changes, sourceHash: previous.sourceHash + '-refreshed' })));
  removeQuestion = () => flushSync(() => setCard(previous => ({ ...previous, openQuestions: [], sourceHash: previous.sourceHash + '-refreshed' })));
  updateQuestions = questions => flushSync(() => setCard(previous => ({ ...previous, openQuestions: questions, sourceHash: previous.sourceHash + '-refreshed' })));
  async function edit(action: CatalogAction) {
    await fetch('/api/catalog', { method: 'POST', body: JSON.stringify(action) });
    if (holdEdit) await new Promise<void>(resolve => { finishEdit = resolve; });
    if (editFailure === 'network') throw new TypeError('Offline');
    if (editFailure === 'conflict') { refreshCard?.(); return false; }
    // 2026-12-07: like the catalog store, answer a refused write only after the reloaded catalog has rendered.
    if (editFailure === 'conflict-once') {
      editFailure = null; refreshCard?.();
      await new Promise(resolve => requestAnimationFrame(() => setTimeout(resolve)));
      return false;
    }
    if (editFailure === 'unconfirmed') return false;
    if (action.action === 'set-card-state') setCard(previous => ({ ...previous, state: action.state as CatalogCard['state'] }));
    // 2026-11-22: unchanged bytes are a server no-op that keeps the revision; tests drive that path explicitly.
    if (action.action === 'update-card-content' && !(keepHashOnEqualSave && action.title === current.title && action.markdown === current.markdown)) setCard(previous => ({ ...previous, title: action.title, markdown: action.markdown, sourceHash: previous.sourceHash + '-saved' }));
    if (action.action === 'bulk-edit-cards' && action.change.kind === 'options') {
      const patch = action.change.patch;
      setCard(previous => ({ ...previous, ...patch }));
    }
    if (action.action === 'bulk-edit-cards' && action.change.kind === 'properties') {
      const owner = action.change.owner;
      if (owner !== undefined) setCard(previous => ({ ...previous, owner }));
    }
    return true;
  }
  const snapshot = { projectName: 'First batch', source: 'sandbox' as const, writable: options.writable ?? true, editMode: 'direct' as const,
    token: 'fixture-token', iteration: { number: 1, goal: '', start: '' } };
  const content = <div style={{ width: 'min(496px, 100%)', margin: '24px auto' }}>
    {options.pool && <><header><DecisionPool catalog={catalog} onOpen={id => { const next = catalog.cards.find(item => item.id === id); if (next) { selections.push(next.id); setCard(next); } }} /></header>
      <CatalogCardTile card={card} lookups={buildCatalogLookups(catalog.cards)} members={catalog.members ?? []} selected={false} checked={false} selectionActive={false} disabled={false} onOpen={noop} onToggle={noop} onFamilyOpen={noop} /></>}
    <CardPreview card={card} catalog={catalog} snapshot={snapshot}
      writable={options.writable ?? true} pending={options.pending ?? false} onClose={noop} onSelect={next => { selections.push(next.id); setCard(next); }} onDirtyChange={noop} onEdit={edit} onShowTagCards={tag => tagSearches.push(tag)} />
    {options.family && <CardFamilyPanel hero={card} card={card} children={[child]} openedId={card.id} catalog={catalog} disabled={false} writable={false} onOpen={noop} onCreate={noop} onAttach={noop} />}
  </div>;
  return options.deckLayout ? <div className="catalog-content-layout" style={{ display: 'flex', gap: 16 }}>
    {content}<div className="catalog-results" style={{ flex: 1, minHeight: 800 }}><button type="button">Another card</button></div>
  </div> : content;
}
function render(options: Options = {}) {
  requests.length = 0; selections.length = 0; tagSearches.length = 0; historyCursors.length = 0; historyFails = false; holdHistory = false; holdEdit = false; keepHashOnEqualSave = false; outerEscapes = 0; editFailure = null;
  setLang(options.lang ?? 'en');
  document.documentElement.classList.toggle('dark', options.theme === 'dark');
  flushSync(() => root.render(<Fixture key={++instance} options={options} />));
}
Object.assign(window, { firstBatch: { render, requests, selections, tagSearches, historyCursors, refreshCatalog: () => refreshCatalog?.(), updateCard: (changes: Partial<CatalogCard>) => updateCard?.(changes), removeQuestion: () => removeQuestion?.(), updateQuestions: (questions: Question[]) => updateQuestions?.(questions), failEdit: (failure: typeof editFailure) => { editFailure = failure; }, keepHashOnEqualSave: (value: boolean) => { keepHashOnEqualSave = value; }, holdEdit: () => { holdEdit = true; }, finishEdit: () => { holdEdit = false; finishEdit?.(); }, outerEscapes: () => outerEscapes, failHistory: (fail: boolean) => { historyFails = fail; }, holdHistory: () => { holdHistory = true; }, finishHistory: () => { holdHistory = false; finishHistory?.(); } } });
render();
