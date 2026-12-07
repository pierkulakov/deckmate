import { createRoot } from 'react-dom/client';
import { TimelineView } from '../../client/components/TimelineView.tsx';
import { BulkActions } from '../../client/components/BulkActions.tsx';
import { localIsoDate } from '../../src/catalog-hand.ts';
import { addDays } from '../../client/planning-metrics.ts';
import { catalogStore } from '../../client/catalog-store.ts';
import type { CatalogCard, CatalogView } from '../../src/catalog-contracts.ts';
import type { WorkspaceSnapshot } from '../../src/workspace-contracts.ts';
import { setLang } from '../../client/i18n.ts';
import '../../client/styles.css';
import '../../client/motion.css';
import '../../client/surface.css';

const parameters = new URLSearchParams(location.search);
setLang(parameters.get('lang') === 'ru' ? 'ru' : 'en');
document.documentElement.classList.toggle('dark', parameters.get('theme') === 'dark');
const card: CatalogCard = { id: 'card:handoff', title: 'Planned card', kind: 'task', path: 'cards/planned.md',
  markdown: '', state: 'not-started', owner: null, sourceHash: 'card-hash', version: null, range: null,
  deckId: null, trackIds: [], parentId: null };
const catalog: CatalogView = { rootIdentity: 'planning-menu-handoff', documents: [], cards: [card], spaces: [], decks: [], tracks: [],
  warnings: [], formatLanguage: 'en', manifestHash: 'manifest', configured: true, indexedAt: '',
  members: [{ id: 'builder', label: 'Builder', kind: 'human', aliases: [] }], runs: [],
  milestones: [1, 2].map(index => ({ id: `milestone-${index}`, title: `Milestone ${index}`, date: localIsoDate(), color: '#687e9c' })) };
const snapshot: WorkspaceSnapshot = { source: 'sandbox', writable: true, projectName: 'Planning', editMode: 'direct',
  iteration: { number: 1, goal: '', start: '' } };
const scenario = parameters.get('screen');
const exercise = scenario === 'edges' || scenario === 'planning';
let current = catalog;
const saves: unknown[] = [];
// 2026-12-07: the plan scenarios answer Finish Run and Delete Milestone as the server would, or with a conflict.
const answer = { conflict: false };
if (exercise) {
  const today = localIsoDate();
  current = { ...catalog, milestonesHash: 'base', runsHash: 'runs', cards: [{ ...card, owner: 'Builder', dueDate: today, state: 'review', run: 'current' }],
    runConfigurations: [{ id: 'schedule', shortName: 'MW', startDate: today, durationWeeks: 1, upcomingCount: 1, timeZone: 'UTC', finishTime: '24:00',
      carryOver: { review: true, blocked: true, other: true }, labelTemplate: 'Run %RUN_NR%', color: '#687e9c' }],
    runs: [0, 1].map(i => ({ id: i ? 'following' : 'current', configurationId: 'schedule', goal: i ? 'Next period' : 'First playable',
      number: i + 1, start: addDays(today, i), end: addDays(today, i) })),
    milestones: [today, addDays(today, 4), addDays(today, 5), ...(scenario === 'edges' ? ['0001-01-01', '9999-12-31'] : [])]
      .map((date, i) => ({ id: `mark-${i}`, title: `Mark ${i}`, date, color: '#687e9c' })) };
  Object.assign(window, { planFixture: { saves, today, answer, remove: async (id: string) => {
    current = { ...current, milestonesHash: 'external', milestones: current.milestones?.filter(mark => mark.id !== id) };
    await catalogStore('sandbox').refresh();
  } } });
}
window.fetch = async (input, init) => {
  if (String(input) === '/api/planning') {
    const action = JSON.parse(String(init?.body));
    saves.push(action);
    if (exercise && answer.conflict) return Response.json({ message: 'The plan changed in the files.' }, { status: 409 });
    if (exercise && action.action === 'finish-run') current = { ...current, runs: current.runs?.map(run => run.id === action.runId ? { ...run, finishedAt: new Date().toISOString() } : run) };
    if (exercise && action.action === 'delete-milestone') current = { ...current, milestones: current.milestones?.filter(mark => mark.id !== action.milestoneId) };
  }
  return Response.json(current);
};
createRoot(document.getElementById('root')!).render(<main style={{ padding: 16, ...(exercise ? { height: '100dvh', overflow: 'auto' } : {}) }}>
  {parameters.get('screen') === 'bulk'
    ? <BulkActions cards={[card]} catalog={catalog} pending={false} onAction={async () => true} source="sandbox" />
    : <TimelineView snapshot={snapshot} refreshKey={0} onOpenCard={() => {}} />}
  {exercise && <div aria-hidden="true" style={{ height: '100vh' }} />}
</main>);
