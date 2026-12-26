import App from '../../client/App.tsx';
import { renderBoard } from '../../client/board-root.ts';
import { catalogStore } from '../../client/catalog-store.ts';
import { cachedProjectPulse } from '../../client/pulse-cache.ts';
import type { CatalogView } from '../../src/catalog-contracts.ts';
import '../../client/styles.css';
import '../../client/motion.css';
import '../../client/select.css';
import '../../client/surface.css';
import '../../client/card-material.css';

type Stage = 'snapshot' | 'catalog' | 'pulse' | 'fonts';
const stages: Stage[] = ['snapshot', 'catalog', 'pulse', 'fonts'];
const releases = new Map<Stage, () => void>();
const gates = new Map(stages.map(stage => [stage, new Promise<void>(resolve => releases.set(stage, resolve))]));
const requests: string[] = [];
const responses: string[] = [];
let fontsLoaded = 0;
const failure = new URLSearchParams(location.search).get('failure');
const empty = new URLSearchParams(location.search).has('empty');
const parallel = new URLSearchParams(location.search).has('parallel');
const large = new URLSearchParams(location.search).has('large');
const mixed = new URLSearchParams(location.search).has('mixed');
const catalog: CatalogView = large ? largeCatalog() : {
  rootIdentity: 'initial-load', formatLanguage: 'en', manifestHash: 'manifest', optionsHash: 'options',
  configured: true, indexedAt: '', documents: [], warnings: [], members: [], runs: [], milestones: [], tracks: [],
  spaces: empty ? [] : [{ id: 'studio', title: 'Studio / Студия' }],
  decks: empty ? [] : ['world', 'production', 'notes'].map(id => ({ id, title: id + ' / Колода', kind: 'task',
    spaceId: 'studio', description: '', color: '#9258e5', icon: 'layers',
    ...(location.search.includes('art=1') ? { style: 'artwork', cover: `covers/${id}.webp` } as const : {}) })),
  cards: empty ? [] : ['world', 'production', 'notes'].map((deckId, index) => ({
    id: `card:initial-${index}`, kind: 'task', title: 'First card / Первая карточка', path: `cards/${index}.md`,
    version: null, state: 'not-started', owner: null, markdown: '', sourceHash: String(index), range: null,
    deckId, trackIds: [], parentId: null, priority: 'medium',
  })),
};

// 2026-11-27: a project of real size: five decks, one of them with 216 cards, Markdown bodies with checklists, members,
// documents and the bundled Journey templates' volume, about 300 KB of catalog JSON like the demo project grown large.
function largeCatalog(): CatalogView {
  const decks = ['world', 'production', 'audio', 'engineering', 'notes'];
  const states = ['not-started', 'started', 'review', 'done'] as const;
  const priorities = ['high', 'medium', 'low'] as const;
  const members = [{ id: 'maya', label: 'Maya Chen', kind: 'human' as const, aliases: ['Maya'] }, { id: 'leo', label: 'Leo Park', kind: 'human' as const, aliases: ['Leo'] },
    { id: 'build-agent', label: 'Build Agent', kind: 'agent' as const, aliases: [] }, { id: 'research-agent', label: 'Research Agent', kind: 'agent' as const, aliases: [] }];
  const body = (index: number) => `# Goal\nBuild a lightweight prototype of asset ${index}.\n\n- [x] Follow the approved design.\n- [ ] Test the model in the dusk scene.\n\n`
    + `## Acceptance\nThe asset loads without missing materials and stays within its geometry budget.\n`;
  const cards: CatalogView['cards'] = Array.from({ length: 240 }, (_, index) => {
    const deckId = index < 216 ? 'world' : decks[1 + index % 4];
    return { id: `card:large-${index}`, kind: 'task', path: `cards/large-${index}.md`, version: null,
      title: index < 216 ? `Load check ${index}` : `Build asset ${index} / Ассет ${index}`, state: states[index % states.length],
      owner: index % 3 ? null : members[index % members.length].label, markdown: index < 216 ? '' : body(index),
      sourceHash: `hash-${index}`, range: { start: 0, end: 0 }, deckId, trackIds: [], parentId: null, effort: 1 + index % 5,
      priority: priorities[index % priorities.length], tags: index % 7 ? [] : ['Load'], createdAt: '2026-11-27T10:00:00.000Z', updatedAt: '2026-11-27T10:00:00.000Z' };
  });
  // `mixed` makes the first cards of the largest deck a Hero, a Task that follows a Journey under it, and a Doc.
  const journey = { journeyId: 'asset', version: 1, instanceId: 'run-1', stepId: 'model' };
  if (mixed) {
    Object.assign(cards[0], { kind: 'hero', state: undefined, title: 'Load hero' });
    Object.assign(cards[1], { parentId: cards[0].id, journey });
    Object.assign(cards[2], { kind: 'doc', state: undefined, effort: undefined, priority: undefined, title: 'Load notes' });
  }
  const step = (template: number, index: number) => ({ id: `step-${index}`, title: `Step ${index} of template ${template}: %PARENT_TITLE%`,
    markdown: '\nDefine the threat and how the player recognizes a safe response.\n\n- [ ] List ranges and cooldown targets\n- [ ] Specify a visible tell\n- [ ] Describe the counter\n',
    roleId: 'design', dependsOn: index ? [`step-${index - 1}`] : [], effort: 3, priority: null, zoneId: 'production' });
  const journeyTemplates = Array.from({ length: 45 }, (_, template) => ({ id: `template-${template}`, source: 'bundled', title: `Template ${template}`,
    description: 'Build a readable pattern with a clear counter.', category: 'Production', tags: ['Production'], author: 'Deckmate', updated: '2026-11-05',
    roles: [{ id: 'design', title: 'Game Design' }], zones: [{ id: 'production', title: 'Production' }], steps: Array.from({ length: 5 }, (_, index) => step(template, index)) }));
  return { rootIdentity: 'initial-load-large', formatLanguage: 'en', manifestHash: 'manifest', optionsHash: 'options',
    configured: true, indexedAt: '', warnings: [], members, runs: [], milestones: [], tracks: [],
    journeys: mixed ? [{ id: journey.journeyId, title: 'Asset', version: journey.version, deckId: 'world', path: 'journeys/asset/index.md', fileHash: 'journey',
      steps: [{ id: journey.stepId, title: 'Model', markdown: '', roleId: 'art', dependsOn: [], effort: 1, priority: null }] }] as unknown as CatalogView['journeys'] : undefined,
    spaces: [{ id: 'studio', title: 'Studio / Студия' }],
    decks: decks.map(id => ({ id, title: id + ' / Колода', kind: 'task', spaceId: 'studio', description: 'Places and objects that make the world feel like home.', color: '#607d98', icon: 'box',
      ...(location.search.includes('art=1') ? { style: 'artwork', cover: `covers/${id}.webp` } as const : {}) })),
    documents: cards.map(card => ({ path: card.path, title: card.title, hash: card.sourceHash })),
    deckOrder: { world: { flatOrder: cards.filter(card => card.deckId === 'world').map(card => card.id) } },
    journeyTemplates: journeyTemplates as unknown as CatalogView['journeyTemplates'], cards };
}

const fetchResource = window.fetch.bind(window);
window.fetch = async (input, init) => {
  const url = new URL(String(input), location.href);
  if (!url.pathname.startsWith('/api/')) return fetchResource(input, init);
  const stage = ({ '/api/snapshot': 'snapshot', '/api/catalog': 'catalog', '/api/project-pulse': 'pulse' } as const)[url.pathname];
  // 2026-11-13: a delayed response retains the data from its own request, even after an external edit.
  const pulse = { inProgress: { count: catalog.cards.filter(card => card.state === 'started').length, ownerIds: [] },
    review: { count: 0, oldestSince: null, deckId: null }, accepted: { days: Array(14).fill(0), total: 0 },
    run: empty ? null : { id: 'current', title: 'Current Run', end: '2026-12-01', done: 1, total: 3 }, withoutDeck: 0 };
  if (stage) {
    requests.push(stage);
    // The throttled frame matrix coordinates inside the page: driver round trips must not consume the real navigation budget.
    if (parallel && ['snapshot', 'catalog', 'pulse'].every(name => requests.includes(name))) releases.forEach(release => release());
    // Like a real request, a held response still ends when its caller aborts it.
    const signal = init?.signal;
    await Promise.race([gates.get(stage), new Promise<never>((_, reject) => {
      if (signal?.aborted) reject(signal.reason);
      signal?.addEventListener('abort', () => reject(signal.reason), { once: true });
    })]);
    responses.push(stage);
    if (failure === stage) return Response.json({ message: 'Unavailable: ' + stage }, { status: 503 });
  }
  if (stage === 'snapshot') return Response.json({ projectName: 'Studio / Студия', source: 'sandbox', editMode: 'direct',
    writable: true, token: 'initial-load-token', iteration: { number: 1, goal: '', start: '' } });
  if (stage === 'catalog') return Response.json(catalog);
  if (stage === 'pulse') return Response.json(pulse);
  if (url.pathname === '/api/card-content') {
    const card = catalog.cards.find(entry => entry.id === url.searchParams.get('cardId'))!;
    return Response.json({ cardId: card.id, title: card.title, markdown: card.markdown, sourceHash: card.sourceHash });
  }
  if (url.pathname === '/api/boards') return Response.json([]);
  if (url.pathname === '/api/notifications') return Response.json({ source: 'sandbox', member: null, members: [], stacks: [], total: 0, watching: [], warnings: [] });
  if (url.pathname === '/api/onboarding-facts') return Response.json({ agentSkill: false });
  // 2026-12-07: an opened deck reads its activity; a valid empty page shows the overview's empty state, not a format error.
  if (url.pathname === '/api/activity') return Response.json({ events: [], nextCursor: null, warnings: [] });
  return Response.json({ entries: [], warnings: [] });
};
const loadFont = document.fonts.load.bind(document.fonts);
document.fonts.load = async (font, sample) => {
  const faces = await loadFont(font, sample);
  await gates.get('fonts');
  if (failure === 'fonts') throw new Error('Font unavailable');
  if (/Source Sans 3|Geist Mono/u.test(font)) fontsLoaded++;
  return faces;
};
const sockets = new Set<FixtureSocket>();
class FixtureSocket {
  onopen: (() => void) | null = null;
  onmessage: ((event: { data: string }) => void) | null = null;
  constructor() { setTimeout(() => { sockets.add(this); this.onopen?.(); }, 0); }
  close() { sockets.delete(this); }
}
window.WebSocket = FixtureSocket as unknown as typeof WebSocket;
Object.assign(window, { initialLoadTest: {
  requests,
  responses,
  get opened() { return sockets.size; },
  // The server's watcher message for each changed project file, delivered to every open subscription.
  emit: (...paths: string[]) => {
    for (const socket of sockets) for (const relativePath of paths) {
      socket.onmessage?.({ data: JSON.stringify({ type: 'changed', source: 'sandbox', relativePath, detectedAt: Date.now() }) });
    }
  },
  get fontsLoaded() { return fontsLoaded; },
  catalog: () => catalogStore('sandbox').getSnapshot().catalog,
  cachedPulse: () => cachedProjectPulse('sandbox'),
  addStartedCard: () => {
    catalog.indexedAt = '2026-11-26T09:00:00Z';
    catalog.cards.push({ id: 'card:external', kind: 'task', title: 'External card', path: 'cards/external.md',
      version: null, state: 'started', owner: null, markdown: '', sourceHash: 'external', range: null,
      deckId: null, trackIds: [], parentId: null, priority: 'medium' });
  },
  hold: (stage: Stage) => {
    const previous = releases.get(stage)!;
    gates.set(stage, new Promise<void>(resolve => releases.set(stage, resolve)));
    return previous;
  },
  release: (stage: Stage) => releases.get(stage)!(),
  releaseAll: () => releases.forEach(release => release()),
} });
const milliseconds = (name: string) => {
  const value = new URLSearchParams(location.search).get(name);
  return value === null ? undefined : Number(value);
};
// 2026-12-07: the browser tests draw in software, where no material is prepared. `materials=cold` stands for a
// profile whose GPU has not drawn them under this engine build; the mark is recorded on the window. `silent` stands for
// an engine that never names its build.
const profile = new URLSearchParams(location.search).get('materials');
const coldMaterials = () => async () => () => { Object.assign(window, { materialsPrepared: true }); };
const silentEngine = () => () => new Promise<null>(() => {});
let materials: typeof coldMaterials | typeof silentEngine | undefined;
if (profile === 'cold') materials = coldMaterials;
else if (profile === 'silent') materials = silentEngine;
// 2026-11-27: mounted like the board's entry, so the opening contract is checked on the same first render.
renderBoard(document.getElementById('root')!, <App navigationStart={milliseconds('navigationStart')} hungAfterMs={milliseconds('hungAfterMs')} materials={materials} />);
