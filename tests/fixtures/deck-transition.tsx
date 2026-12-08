import { createRoot } from 'react-dom/client';
import App from '../../client/App.tsx';
import { catalogStore } from '../../client/catalog-store.ts';
import { loadDecodedImage } from '../../client/decoded-image.ts';
import { preparedResource, type PreparedResource } from '../../client/prepared-resource.ts';
import { previewResource, journeyResource } from '../../client/opening-resources.ts';
import { composerResource } from '../../client/components/card-composer-resource.ts';
import type { CatalogCard, CatalogView } from '../../src/catalog-contracts.ts';
import '../../client/styles.css';
import '../../client/motion.css';
import '../../client/select.css';
import '../../client/surface.css';
import '../../client/card-material.css';

document.documentElement.classList.add('dark');
document.documentElement.style.colorScheme = 'dark';

const decks = ['top', 'neighbor', 'middle', 'lower', 'last'];
const cards: CatalogCard[] = decks.flatMap(deckId => Array.from({ length: 12 }, (_, index) => ({
  id: `card:${deckId}-${index}`, kind: 'task', title: `Task ${index}`, path: `cards/${deckId}-${index}.md`,
  version: null, state: 'not-started', owner: null, markdown: 'Card text.', sourceHash: 'hash', range: null,
  deckId, trackIds: [], parentId: null,
})));
const catalog: CatalogView = {
  rootIdentity: 'deck-transition', formatLanguage: 'en', manifestHash: 'manifest', optionsHash: 'options',
  configured: true, indexedAt: '', documents: [], cards,
  spaces: ['top', 'middle', 'lower', 'last'].map(id => ({ id, title: id })),
  decks: decks.map(id => ({ id, title: id, kind: 'task', spaceId: id === 'neighbor' ? 'top' : id,
    description: '', color: '#9258e5', icon: 'layers' })),
  tracks: [], warnings: [], members: [], runs: [], milestones: [],
};

const refresh = () => catalogStore('sandbox').refresh();
function moveFirst(id: string, spaceId: string) {
  const deck = catalog.decks.find(deck => deck.id === id)!;
  catalog.decks = [{ ...deck, spaceId }, ...catalog.decks.filter(other => other !== deck)];
  return refresh();
}
const gates = new Map<string, () => void>();
function hold<Value>(name: string, resource: PreparedResource<Value>) {
  const load = resource.load;
  const gate = new Promise<void>(resolve => gates.set(name, resolve));
  Object.assign(resource, preparedResource(async () => { await gate; return load(); }));
}
if (new URLSearchParams(location.search).has('coldSurfaces')) {
  hold('preview', previewResource); hold('composer', composerResource); hold('journey', journeyResource);
  catalog.decks[0].kind = 'mixed';
  catalog.journeys = [{ id: 'route', title: 'Route', deckId: 'top', version: 1, steps: [], fileHash: 'hash', path: 'journeys/route.md' }];
}
Object.assign(window, { deckTest: { refresh, moveFirst, cacheImage: loadDecodedImage, release: (name: string) => gates.get(name)?.(),
  removeCard: (id: string) => { catalog.cards = catalog.cards.filter(card => card.id !== id); return refresh(); } } });

// 2026-11-10: keep the real shell and scroll owner; only project data and its notification socket are synthetic.
class FixtureSocket {
  onopen: (() => void) | null = null;
  constructor() { setTimeout(() => this.onopen?.(), 0); }
  close() {}
}
window.WebSocket = FixtureSocket as unknown as typeof WebSocket;
const realFetch = window.fetch.bind(window);
const pulseTest = new URLSearchParams(location.search).has('pulseTest');
let releasePulse: (() => void) | undefined;
const pulseReady = new Promise<void>(resolve => { releasePulse = resolve; });
const pulseRequests = { count: 0, release: () => releasePulse?.() };
Object.assign(window, { pulseRequests });
window.fetch = async (input, init) => {
  const url = new URL(String(input), location.href);
  if (!url.pathname.startsWith('/api/')) return realFetch(input, init);
  if (url.pathname === '/api/snapshot') return Response.json({ projectName: 'Transition test', source: 'sandbox',
    editMode: 'direct', writable: true, token: 'test', iteration: { number: 1, goal: '', start: '' } });
  if (url.pathname === '/api/catalog') return Response.json(catalog);
  if (url.pathname === '/api/card-content') {
    const card = cards.find(card => card.id === url.searchParams.get('cardId'))!;
    return Response.json({ cardId: card.id, title: card.title, markdown: card.markdown, sourceHash: card.sourceHash });
  }
  if (url.pathname === '/api/project-pulse') {
    pulseRequests.count += 1;
    if (pulseTest) await pulseReady;
    return Response.json({ inProgress: { count: pulseTest ? 3 : 0, ownerIds: [] },
      review: { count: pulseTest ? 1 : 0, oldestSince: null, deckId: pulseTest ? 'top' : null },
      accepted: { days: Array(14).fill(0), total: 0 }, run: null, withoutDeck: 0 });
  }
  if (url.pathname === '/api/notifications') return Response.json({ source: 'sandbox', member: null, members: [], stacks: [],
    total: 0, watching: [], warnings: [] });
  if (url.pathname === '/api/onboarding-facts') return Response.json({ agentSkill: false });
  return Response.json({ entries: [], warnings: [] });
};
createRoot(document.getElementById('root')!).render(<App />);
