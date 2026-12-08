import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import type { CatalogImportEdit, CatalogView, ProjectTemplate, ProjectTemplatePlan } from '../../src/catalog-contracts.ts';
import type { WorkspaceSnapshot } from '../../src/workspace-contracts.ts';
import { CsvImport } from '../../client/components/CsvImport.tsx';
import { ProjectTemplates } from '../../client/components/ProjectTemplates.tsx';
import { setLang } from '../../client/i18n.ts';
import '../../client/styles.css';
import '../../client/motion.css';
import '../../client/surface.css';
import '../../client/project-templates.css';
import '../../client/csv-import.css';
import '../../client/components/states.css';

// 2026-11-10: the shared-grammar pass over the CSV import dialog and the template picker — both dialogs rendered
// for real over a stubbed catalog, driven from import-templates.test.ts over CDP at phone and desk widths.
const root = createRoot(document.getElementById('root')!);
let instance = 0;
const noop = () => {};
let releasePlan = noop;
let releaseApply = noop;
const applied: (string | null)[] = [];
const imports: CatalogImportEdit[] = [];
const importActors: (string | null)[] = [];

const catalog: CatalogView = { rootIdentity: 'import-templates', documents: [], cards: [], warnings: [],
  spaces: [{ id: 'space:one', title: 'Work' }],
  decks: [
    { id: 'deck:one', title: 'Concepts', kind: 'task', spaceId: 'space:one', description: '', color: '#9258e5', icon: 'layers' },
    { id: 'deck:art', title: 'Art', kind: 'asset', spaceId: 'space:one', description: '', color: '#878787', icon: 'layers' },
  ],
  members: [{ id: 'ira', label: 'Ira', kind: 'human', aliases: [] }, { id: 'ann', label: 'Ann', kind: 'human', aliases: [] }],
  tracks: [], formatLanguage: 'en', manifestHash: 'manifest-hash', configured: true, indexedAt: '', inboxDeckId: null } as CatalogView;

const templates: ProjectTemplate[] = [
  { id: 'demo-rpg', title: 'RPG', description: 'A party of heroes with a production Journey.', category: 'games',
    genre: 'rpg', order: 1, spaces: [{ id: 'production', title: 'Production', kind: 'tasks' }],
    decks: [
      { id: 'party', space: 'production', title: 'Party', kind: 'asset', icon: 'users', color: '#9258e5', description: '', journey: 'party-units' },
      { id: 'quests', space: 'production', title: 'Quests', kind: 'task', icon: 'scroll', color: '#878787', description: '' },
    ],
    tags: [], samples: [], details: 'Two decks and one Journey.', fileHash: 'hash-rpg' },
  { id: 'demo-platformer', title: 'Platformer', description: 'Levels and a coding deck.', category: 'games',
    genre: 'platformer', order: 2, spaces: [{ id: 'production', title: 'Production', kind: 'tasks' }],
    decks: [
      { id: 'levels', space: 'production', title: 'Levels', kind: 'asset', icon: 'map', color: '#9258e5', description: '' },
      { id: 'code', space: 'production', title: 'Coding', kind: 'task', icon: 'code', color: '#878787', description: '' },
    ],
    tags: [], samples: [], details: '', fileHash: 'hash-platformer' },
];

const plans: Record<string, ProjectTemplatePlan> = {
  'demo-rpg': { templateId: 'demo-rpg', templateHash: 'hash-rpg', manifestHash: 'manifest-hash', items: [
    { kind: 'space', title: 'Production', status: 'create' },
    { kind: 'deck', title: 'Party', status: 'create' },
    { kind: 'deck', title: 'Quests', status: 'create' },
    { kind: 'journey', title: 'Party units', status: 'create' },
  ] },
  'demo-platformer': { templateId: 'demo-platformer', templateHash: 'hash-platformer', manifestHash: 'manifest-hash', items: [
    { kind: 'space', title: 'Production', status: 'reuse', reason: 'already exists' },
    { kind: 'deck', title: 'Levels', status: 'create' },
    { kind: 'deck', title: 'Coding', status: 'resume', reason: 'cover to repair' },
  ] },
};

const snapshot: WorkspaceSnapshot & { token: string } = { source: 'sandbox', token: 'test-token',
  projectName: 'Import templates', writable: true, editMode: 'direct', iteration: { number: 1, goal: '', start: '' } };

function TemplateProbe({ focusTest, keepOpener, readOnly }: { focusTest: boolean; keepOpener: boolean; readOnly: boolean }) {
  const [open, setOpen] = useState(!focusTest);
  const [menuVisible, setMenuVisible] = useState(focusTest);
  return <>
    {focusTest && <button type="button" className="mission-control-trigger">Menu</button>}
    {menuVisible && <button type="button" className="template-menu-item" onClick={() => { if (!keepOpener) setMenuVisible(false); setOpen(true); }}>Templates</button>}
    {open && <ProjectTemplates snapshot={readOnly ? { ...snapshot, writable: false } : snapshot} refreshKey={0} onClose={() => setOpen(false)} onApplied={spaceId => { applied.push(spaceId); setOpen(false); }}
      testCopy={{ notice: 'read only', action: 'Open test copy', open: noop }} />}
  </>;
}

const realFetch = window.fetch.bind(window);
function stubFetch(failures: { list?: boolean; plan?: boolean } = {}, existingPlan = false, planWait?: Promise<void>, applyWait?: Promise<void>) {
  window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    if (url.startsWith('/api/catalog?')) return Response.json(structuredClone(catalog));
    // 2026-12-07: an applied template answers with the written catalog: a new manifest hash, a new space and its decks.
    if (url === '/api/catalog' && init?.method === 'POST') {
      await applyWait;
      return Response.json({ ...structuredClone(catalog), manifestHash: 'manifest-after-template',
        spaces: [...catalog.spaces, { id: 'space:production', title: 'Production' }],
        decks: [...catalog.decks, { id: 'deck:party', title: 'Party', kind: 'asset', spaceId: 'space:production', description: '', color: '#9258e5', icon: 'users' }] });
    }
    if (url === '/api/catalog-import') {
      const edit = JSON.parse(String(init?.body)) as CatalogImportEdit;
      imports.push(edit);
      importActors.push(new Headers(init?.headers).get('x-deckmate-actor'));
      return Response.json({ created: edit.cards.map((_, index) => String(index)), unchanged: [], skipped: [], warnings: [] });
    }
    if (url.startsWith('/api/project-templates/') && url.includes('/plan')) {
      await planWait;
      if (failures.plan) return Response.json({ message: 'plan unavailable' }, { status: 500 });
      const id = decodeURIComponent(new URL(url, location.origin).pathname.split('/')[3] ?? '');
      const plan = plans[id] ?? plans['demo-rpg'];
      return Response.json(existingPlan ? { ...plan, items: plan.items.map(item => ({ ...item, status: 'reuse' })) } : plan);
    }
    if (url.startsWith('/api/project-templates')) {
      // 2026-11-10: no server message, so the picker's own localized fallback text reaches the error state.
      if (failures.list) return Response.json({}, { status: 500 });
      return Response.json(structuredClone(templates));
    }
    return realFetch(input, init);
  };
}

/** Puts a real File on the hidden input and fires the change event, the way a file picker does. */
function chooseCsv(name: string, content: string) {
  const input = document.querySelector<HTMLInputElement>('.csv-import-file-label input');
  if (!input) return false;
  const transfer = new DataTransfer();
  transfer.items.add(new File([content], name, { type: 'text/csv' }));
  input.files = transfer.files;
  input.dispatchEvent(new Event('change', { bubbles: true }));
  return true;
}

function render(scene: 'csv' | 'templates', options: Record<string, unknown> = {}) {
  imports.length = 0;
  importActors.length = 0;
  setLang(options.lang === 'ru' ? 'ru' : 'en');
  const planWait = options.holdPlan ? new Promise<void>(resolve => { releasePlan = resolve; }) : undefined;
  const applyWait = options.holdApply ? new Promise<void>(resolve => { releaseApply = resolve; }) : undefined;
  applied.length = 0;
  stubFetch(options.failures as { list?: boolean; plan?: boolean } | undefined, options.existingPlan === true, planWait, applyWait);
  const key = ++instance;
  if (scene === 'csv') {
    flushSync(() => root.render(<CsvImport key={key} snapshot={snapshot} refreshKey={0} open initialDeckId={null}
      onOpenChange={noop} />));
    return;
  }
  flushSync(() => root.render(<TemplateProbe key={key} focusTest={options.focusTest === true} keepOpener={options.keepOpener === true} readOnly={options.readOnly === true} />));
}

Object.assign(window, { importTemplatesTest: { render, chooseCsv, releasePlan: () => releasePlan(), releaseApply: () => releaseApply(), applied, actions: [], imports, importActors } });
render('templates');
