import { useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type ComponentProps } from 'react';
import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import { Check, ChevronDown, FileUp, GitBranch, Keyboard, Layers, Power, RefreshCw, UserRound } from 'lucide-react';
import * as Dialog from '@radix-ui/react-dialog';
import { defineText, useText } from './i18n.ts';
import { LanguageToggle } from './LanguageToggle.tsx';
import { ThemeToggle } from './ThemeToggle.tsx';
import { useTheme } from './theme-preference.ts';
import { useWorkspace } from './useWorkspace.ts';
import { prepareInitialProjectPulse } from './pulse-cache.ts';
import type { DataSource } from '../src/workspace-contracts.ts';
import { ServerStatus } from './components/ServerStatus.tsx';
import { WatcherWarning } from './components/WatcherWarning.tsx';
import { LevelBadge } from './components/LevelBadge.tsx';
import { emitSignal } from './onboarding/signals.ts';
import { DialogCloseButton } from './components/ui/dialog-header.tsx';
import { Button } from './components/ui/button.tsx';
import { GlobalSearch } from './components/GlobalSearch.tsx';
import { QuickCapture } from './components/QuickCapture.tsx';
import { Notifications } from './components/Notifications.tsx';
import { DocumentPreviewProvider } from './components/DocumentPreview.tsx';
import { WorkspaceProjects } from './WorkspaceProjects.tsx';
import { desktopBoard, useDesktopDirty } from './desktop-bridge.ts';
import './workspace.css';
import './shortcuts-help.css';
import { DeckmateMark } from './components/DeckmateMark.tsx';
import { matchShortcut, shortcutTargetBlocked } from './keyboard-shortcuts.ts';
import { setSingleKeyShortcutsEnabled, useSingleKeyShortcuts } from './single-key-preference.ts';
import { cardNavigation, viewNavigation, type View } from './app-navigation.ts';
import { browserWarmupEnvironment, WarmupQueue, WorkspaceWarmup } from './first-screen-warmup.ts';
import { preparedNavigation, preparedResource, preparedSection, preload, type PreparedResource } from './prepared-resource.ts';
import { journeyResource, previewResource } from './opening-resources.ts';
import { shortcutsHelpResource } from './components/ShortcutsHelpDialog.tsx';
import { FirstScreen } from './FirstScreen.tsx';
import type { materialsToPrepare } from './prepared-materials.ts';
import { InitialScreenPart, InitialScreenReady } from './opening-ready.ts';
import { hintModuleBytes, loadVisionFonts } from './warmup-assets.ts';
import { OpeningScreen } from './OpeningScreen.tsx';
import { prepareEntrance } from './prepared-motion.ts';
import { currentSourceLabels, readOnlyAccess } from './source-access.ts';
import { ErrorState } from './components/ErrorState.tsx';
import { moveFocus } from './focus.ts';
import { useSelectEscapeGuard } from './select-escape.ts';
import { DecisionCount, DecisionPoolMenu } from './components/DecisionPoolMenu.tsx';
import { HandIcon } from './components/HandIcon.tsx';
import { LazySection } from './components/LazySection.tsx';
import { ConfirmStrip } from './components/ConfirmStrip.tsx';
import { exitFocus, HeldLayer } from './components/ui/held-while-closing.tsx';

const deckResource = preparedResource(() => import('./components/Deck.tsx').then(module => ({ default: module.Deck })));
const cardDestination = preparedResource(() => Promise.all([deckResource.load(), previewResource.load()]));
const handResource = preparedResource(() => import('./components/Hand.tsx').then(module => ({ default: module.Hand })));
const decisionsResource = preparedResource(() => import('./components/DecisionPool.tsx').then(module => ({ default: module.DecisionPoolView })));
const timelineResource = preparedResource(() => import('./components/TimelineView.tsx').then(module => ({ default: module.TimelineView })));
const importVision = () => import('./components/Vision.tsx');
const visionResource = preparedResource(() => importVision().then(module => { void loadVisionFonts(); return module; }));
const membersResource = preparedResource(() => import('./components/MembersEditor.tsx').then(module => ({ default: module.MembersEditor })));
const csvResource = preparedResource(() => import('./components/CsvImport.tsx').then(module => ({ default: module.CsvImport })));
const templatesResource = preparedResource(() => import('./components/ProjectTemplates.tsx').then(module => ({ default: module.ProjectTemplates })));
const Deck = preparedSection(deckResource);
const Hand = preparedSection(handResource);
const DecisionPoolView = preparedSection(decisionsResource);
const TimelineView = preparedSection(timelineResource);
const Vision = preparedSection(visionResource);
const MembersEditor = preparedSection(membersResource);
const CsvImport = preparedSection(csvResource);
const ProjectTemplates = preparedSection(templatesResource);
const viewResources = { deck: deckResource, hand: handResource, decisions: decisionsResource, timeline: timelineResource, vision: visionResource };
const tabs: readonly View[] = ['hand', 'deck', 'timeline', 'vision'];
function locationView(): View {
  const selected = new URLSearchParams(location.search).get('view');
  if (selected === 'sprint') return 'timeline';
  return selected === 'decisions' || tabs.includes(selected as View) ? selected as View : 'deck';
}
const text = defineText({
  hand: 'Hand', deck: 'Decks', decisions: 'To apply', timeline: 'Timeline', vision: 'Vision',
  stoppedTitle: 'Deckmate is stopped',
  stoppedDescription: 'To return, start it again from its shortcut or with npx deckmate.',
  project: 'Project',
  liveChanges: 'Changes appear immediately',
  disconnected: 'No connection to the server',
  openMenu: 'Main menu',
  closeMenu: 'Close menu',
  modeDirect: 'Edits the project files directly',
  modeReadOnly: 'Read only',
  appMenu: 'App menu',
  members: 'Members…',
  membersCaption: 'Registry of people and agents',
  importCsv: 'Import CSV…',
  importCaption: 'Cards from a spreadsheet',
  projectTemplates: 'Start from template…',
  singleKeyShortcuts: 'Single-key shortcuts',
  refreshPage: 'Refresh page',
  stop: 'Stop Deckmate',
  stopQuestion: 'Stop Deckmate for every open tab? You will need to start it again to continue.',
  cancelStop: 'Keep running',
  projectSections: 'Project sections',
  refresh: 'Refresh',
}, {
  hand: 'Hand', deck: 'Decks', decisions: 'К внесению', timeline: 'Timeline', vision: 'Vision',
  stoppedTitle: 'Deckmate остановлен',
  stoppedDescription: 'Чтобы вернуться, запустите его снова ярлыком или командой npx deckmate.',
  project: 'Проект',
  liveChanges: 'Изменения видны сразу',
  disconnected: 'Нет связи с сервером',
  openMenu: 'Главное меню',
  closeMenu: 'Закрыть меню',
  modeDirect: 'Правит файлы проекта напрямую',
  modeReadOnly: 'Только чтение',
  appMenu: 'Меню приложения',
  members: 'Участники…',
  membersCaption: 'Реестр людей и агентов',
  importCsv: 'Импорт CSV…',
  importCaption: 'Карточки из таблицы',
  projectTemplates: 'Начать с шаблона…',
  singleKeyShortcuts: 'Однобуквенные клавиши',
  refreshPage: 'Обновить страницу',
  stop: 'Остановить Deckmate',
  stopQuestion: 'Остановить Deckmate во всех открытых вкладках? Чтобы продолжить, его нужно будет запустить снова.',
  cancelStop: 'Не останавливать',
  projectSections: 'Разделы проекта',
  refresh: 'Обновить',
});

export default function App({ navigationStart = 0, hungAfterMs, materials }: { navigationStart?: number; hungAfterMs?: number; materials?: typeof materialsToPrepare }) {
  const workspace = useWorkspace();
  const [queue] = useState(() => new WarmupQueue(browserWarmupEnvironment(), false));
  const [sectionLoaded, setSectionLoaded] = useState(false);
  const [initialView] = useState(locationView);
  const mounted = useRef(false);
  const canMount = Boolean(sectionLoaded && workspace.snapshot || workspace.failure);
  useLayoutEffect(() => { if (canMount) mounted.current = true; }, [canMount]);
  useEffect(() => {
    let active = true;
    const settle = () => { if (active) setSectionLoaded(true); };
    // 2026-11-13: the selected chunk and its CSS load alongside the snapshot, before the shell's first commit.
    // 2026-11-27: started here, with the snapshot read, rather than while the bundle evaluates: inserting the chunk's
    // preload links lengthened that evaluation, the first long block of a cold start.
    // A card URL selects two code boundaries. Rendering the full results grid twice can itself use the budget.
    const section = initialView === 'deck' && new URLSearchParams(location.search).has('card') ? cardDestination : viewResources[initialView];
    void section.load().then(settle, settle);
    return () => { active = false; };
  }, [initialView]);
  useEffect(() => {
    if (initialView === 'deck') return prepareInitialProjectPulse(workspace.source);
  }, [initialView, workspace.source]);
  useEffect(() => {
    // 2026-11-27: the canvas chunk is the largest download; its hint waits for the revealed board and an idle turn
    // rather than competing with the first screen's own chunks and data. It is fetched and compiled, not evaluated:
    // evaluating the canvas and inserting its styles took the longest block after the board opened, so both wait for
    // the person to point at or open Vision.
    if (initialView !== 'vision') queue.add({ key: 'vision-bytes', priority: 9, run: () => { void hintModuleBytes(importVision, import.meta.url); } });
    const resources = { hand: handResource, timeline: timelineResource, decisions: decisionsResource, deck: deckResource,
      members: membersResource, csv: csvResource, templates: templatesResource, shortcuts: shortcutsHelpResource, journey: journeyResource };
    Object.entries(resources).forEach(([key, resource], index) => queue.add({ key, priority: 10 + index, run: resource.load }));
    return () => queue.dispose();
  }, [queue, initialView]);
  return <WorkspaceWarmup value={queue}><FirstScreen navigationStart={navigationStart} hungAfterMs={hungAfterMs} materials={materials} source={workspace.snapshot?.source} projectName={workspace.snapshot?.projectName ?? desktopBoard()?.projectName}>
    {(canMount || mounted.current) && <InitialScreenPart><Workspace workspace={workspace} /></InitialScreenPart>}
  </FirstScreen></WorkspaceWarmup>;
}

type WorkspaceState = ReturnType<typeof useWorkspace>;
function ThemedVision(props: Omit<ComponentProps<typeof Vision>, 'dark'>) {
  const { dark } = useTheme();
  return <Vision {...props} dark={dark} />;
}
function ConnectionStatus({ workspace }: { workspace: WorkspaceState }) {
  const state = useSyncExternalStore(workspace.connection.subscribe, workspace.connection.read);
  return <ServerStatus connection={state} snapshot={workspace.snapshot} updatedAt={workspace.updatedAt} />;
}
function ConnectionFooter({ connection }: Pick<WorkspaceState, 'connection'>) {
  const state = useSyncExternalStore(connection.subscribe, connection.read);
  const t = useText(text);
  return <footer className={`mission-control-foot is-${state}`}><span className="server-status-dot" aria-hidden="true" />{state === 'live' ? t.liveChanges : t.disconnected}</footer>;
}

function Workspace({ workspace }: { workspace: WorkspaceState }) {
  useSelectEscapeGuard();
  const initialScreenReady = useContext(InitialScreenReady);
  const [navigation] = useState(preparedNavigation);
  useEffect(() => () => navigation.cancel(), [navigation]);
  const [legacySprint, setLegacySprint] = useState(() => new URLSearchParams(location.search).get('view') === 'sprint');
  const [view, setView] = useState(locationView);
  useLayoutEffect(() => { if (workspace.failure && !workspace.snapshot) initialScreenReady?.(); }, [workspace.failure, workspace.snapshot, initialScreenReady]);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [globalPanel, setGlobalPanel] = useState<'notifications' | 'level' | null>(null);
  function changeGlobalPanel(panel: 'notifications' | 'level', open: boolean) {
    // A departing surface can dismiss after the next one has already received focus.
    setGlobalPanel(current => {
      if (open) return panel;
      return current === panel ? null : current;
    });
  }
  const menuTrigger = useRef<HTMLButtonElement>(null);
  const panelOpener = useRef<HTMLElement | null>(null);
  const openPanel = useCallback((resource: PreparedResource<unknown>, show: () => void, opener = document.activeElement) => {
    panelOpener.current = opener instanceof HTMLElement ? opener : null;
    navigation.run(resource, show);
  }, [navigation]);
  const restorePanelFocus = useCallback((event: Event) => {
    event.preventDefault();
    const opener = panelOpener.current;
    moveFocus(opener?.isConnected && opener !== document.body ? opener : menuTrigger.current, { preventScroll: true });
  }, []);
  // 2026-12-07: a template applied to a project that already has spaces lands below the fold. When the picker has
  // played its exit, focus moves to the heading of the space it created, which scrolls it into view and reads its name
  // and deck count; without that heading on screen (an open deck, another tab still loading) focus returns as usual.
  const templateLanding = useRef<string | null>(null);
  const revealTemplateLanding = useCallback((event: Event) => {
    const spaceId = templateLanding.current;
    templateLanding.current = null;
    const heading = spaceId ? document.getElementById(`space-heading-${spaceId}`) : null;
    if (!heading) { restorePanelFocus(event); return; }
    event.preventDefault();
    moveFocus(heading);
  }, [restorePanelFocus]);
  const [narrowHeader, setNarrowHeader] = useState(() => matchMedia('(max-width: 860px)').matches);
  const [phoneHeader, setPhoneHeader] = useState(() => matchMedia('(max-width: 480px)').matches);
  // 2026-11-11: the portal target survives responsive relocation, preserving open planning forms and their anchors.
  const [viewActions] = useState(() => {
    const slot = document.createElement('div');
    slot.id = 'topbar-view-actions';
    slot.className = 'topbar-view-actions';
    return slot;
  });
  const attachViewActions = useCallback((host: HTMLDivElement | null) => { host?.append(viewActions); }, [viewActions]);
  const topbar = useRef<HTMLElement>(null);
  useEffect(() => {
    const narrow = matchMedia('(max-width: 860px)'), phone = matchMedia('(max-width: 480px)');
    const update = () => { setNarrowHeader(narrow.matches); setPhoneHeader(phone.matches); };
    narrow.addEventListener('change', update); phone.addEventListener('change', update);
    return () => { narrow.removeEventListener('change', update); phone.removeEventListener('change', update); };
  }, []);
  useLayoutEffect(() => {
    const header = topbar.current;
    if (!header) return;
    // 2026-11-27: the observer's first delivery, after the browser's own layout and before paint, reports the height;
    // reading it in the commit forced the first layout of the whole board. The property lives on the root, so every
    // write restyles the whole document: an unchanged height is not written again.
    let written = '';
    const observer = new ResizeObserver(() => {
      const height = `${header.getBoundingClientRect().height}px`;
      if (height === written) return;
      written = height;
      document.documentElement.style.setProperty('--topbar-height', height);
    });
    observer.observe(header);
    return () => { observer.disconnect(); document.documentElement.style.removeProperty('--topbar-height'); };
  }, []);
  const focusAfterNavigation = useRef(false);
  const main = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    if (!focusAfterNavigation.current) return;
    focusAfterNavigation.current = false;
    moveFocus(main.current, { preventScroll: true });
  }, [view]);
  const [editing, setEditing] = useState(false);
  useEffect(() => { navigation.cancel(); }, [navigation, editing, workspace.source]);
  const [stopped, setStopped] = useState(false);
  const [confirmStop, setConfirmStop] = useState(false);
  const [membersOpen, setMembersOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [templatesOpen, setTemplatesOpen] = useState(false);
  const [mountedPanels, setMountedPanels] = useState({ members: false, csv: false });
  // 2026-11-10: defer closed panels on startup, but retain their drafts after their first opening.
  useEffect(() => {
    if (!membersOpen && !importOpen) return;
    setMountedPanels(previous => ({ members: previous.members || membersOpen, csv: previous.csv || importOpen }));
  }, [membersOpen, importOpen]);
  const [importDeckId, setImportDeckId] = useState<string | null>(null);
  const t = useText(text);
  const sourceLabels = currentSourceLabels();
  const singleKeys = useSingleKeyShortcuts();
  const onEditing = useCallback((value: boolean) => {
    if (value) navigation.cancel();
    setEditing(value);
  }, [navigation]);
  const snapshot = workspace.snapshot;
  // 2026-11-11: workspace rows already include the current project, so its summary needs no repeated tile.
  const board = desktopBoard();
  // The browser tab names the project first, so several open projects tell apart (2026-11-05).
  const projectName = snapshot?.projectName.trim();
  useEffect(() => { document.title = projectName ? `${projectName} — Deckmate` : 'Deckmate'; }, [projectName]);
  useEffect(() => {
    if (!legacySprint) return;
    const url = new URL(location.href);
    url.searchParams.set('view', 'timeline');
    history.replaceState(null, '', url);
  }, [legacySprint]);
  useLayoutEffect(() => {
    const frame = requestAnimationFrame(() => { if (workspace.shell.current) workspace.shell.current.dataset.renderedAt = String(Date.now()); });
    return () => cancelAnimationFrame(frame);
  }, [snapshot, workspace.shell]);
  useDesktopDirty(editing);
  useEffect(() => {
    if (!editing) return;
    const protectDraft = (event: BeforeUnloadEvent) => { event.preventDefault(); };
    window.addEventListener('beforeunload', protectDraft);
    return () => window.removeEventListener('beforeunload', protectDraft);
  }, [editing]);
  const navigate = useCallback((next: View) => {
    navigation.run(viewResources[next], () => {
      const destination = viewNavigation(location.href, view, next, workspace.source);
      history.replaceState(history.state, '', destination.url);
      setLegacySprint(false);
      if (destination.changed) setView(next);
      if (next !== 'decisions') emitSignal({ type: 'view', view: next });
    });
  }, [navigation, view, workspace.source]);
  useEffect(() => {
    // 2026-11-10: a card scope adds browser history; Back must also restore its tab after the person leaves Decks.
    function restoreTab() {
      const next = locationView();
      if (next === view) return;
      if (editing) { history.forward(); return; }
      navigate(next);
    }
    window.addEventListener('popstate', restoreTab);
    return () => window.removeEventListener('popstate', restoreTab);
  }, [view, editing, navigate]);
  useEffect(() => {
    function switchTab(event: KeyboardEvent) {
      if (stopped || editing || shortcutTargetBlocked(event)) return;
      const shortcut = matchShortcut(event);
      const next = tabs.find(tab => shortcut?.id === 'view-' + tab);
      if (!next) return;
      event.preventDefault();
      navigate(next);
    }
    window.addEventListener('keydown', switchTab);
    return () => window.removeEventListener('keydown', switchTab);
  }, [editing, navigate, stopped]);
  const enterDeck = useCallback((destination: URL, focusMain = false) => {
    if (destination.href !== location.href) history.pushState(null, '', destination);
    // 2026-11-26: links to the mounted deck use its Back/Forward reader, including filter resets and focus transfer.
    if (view === 'deck') { window.dispatchEvent(new PopStateEvent('popstate', { state: history.state })); return; }
    focusAfterNavigation.current = focusMain;
    setLegacySprint(false); setView('deck');
  }, [view]);
  const openCard = useCallback((id: string, panel?: 'questions') => {
    if (!editing) navigation.run(cardDestination, () => enterDeck(cardNavigation(location.href, id, workspace.source, panel)));
  }, [editing, navigation, workspace.source, enterDeck]);
  function openDeck(id: string) {
    if (editing) return;
    navigation.run(deckResource, () => {
      const query = new URLSearchParams({ view: 'deck', catalogSource: workspace.source, deck: id });
      enterDeck(new URL(`/?${query}`, location.href), true);
    });
  }
  function selectSource(source: DataSource) {
    // 2026-11-10: a ready import can settle before the source-change effect gets its turn.
    navigation.cancel();
    workspace.setSource(source);
  }
  // 2026-11-26: a header menu takes focus without changing the underlying collection or rerendering its cards.
  const section = useMemo(() => {
    if (stopped) return <div className="empty-state"><Power size={28} /><h1>{t.stoppedTitle}</h1><p>{t.stoppedDescription}</p></div>;
    if (!snapshot && workspace.failure) return <ErrorState message={workspace.failure.message} onRetry={workspace.refresh} />;
    if (!snapshot) return <OpeningScreen projectName={board?.projectName} />;
    if (view === 'deck') return <Deck snapshot={snapshot} refreshKey={workspace.updatedAt} onEditing={onEditing} onInitialReady={initialScreenReady} onStartFromTemplate={() => openPanel(templatesResource, () => setTemplatesOpen(true))} onImportCsv={deckId => openPanel(csvResource, () => { setImportDeckId(deckId); setImportOpen(true); })} />;
    if (view === 'hand') return <Hand key={snapshot.source} snapshot={snapshot} refreshKey={workspace.updatedAt} onInitialReady={initialScreenReady} onOpenCard={openCard} onOpenMembers={() => openPanel(membersResource, () => setMembersOpen(true))} />;
    if (view === 'decisions') return <DecisionPoolView key={snapshot.source} snapshot={snapshot} refreshKey={workspace.updatedAt} onInitialReady={initialScreenReady} onOpen={id => openCard(id, 'questions')} />;
    if (view === 'timeline') return <TimelineView key={snapshot.source} snapshot={snapshot} refreshKey={workspace.updatedAt} onInitialReady={initialScreenReady} selectCurrentRun={legacySprint} onOpenCard={openCard} onEditing={onEditing} />;
    return <ThemedVision snapshot={snapshot} refreshKey={workspace.updatedAt} onInitialReady={initialScreenReady} onEditing={onEditing} onOpenCard={openCard} />;
  }, [stopped, snapshot, t, workspace, board?.projectName, view, initialScreenReady, onEditing, openPanel, openCard, legacySprint]);

  const readOnly = snapshot && !snapshot.writable ? readOnlyAccess(snapshot) : null;
  const tabNavigation = <nav className="global-tabs" aria-label={t.projectSections}>{tabs.map(tab => <button key={tab} disabled={editing || stopped} className={view === tab ? 'selected' : ''} aria-current={view === tab ? 'page' : undefined} onPointerEnter={() => preload(viewResources[tab])} onFocus={() => preload(viewResources[tab])} onClick={() => navigate(tab)}>{t[tab]}</button>)}</nav>;
  return <DocumentPreviewProvider><div ref={workspace.shell} className="app-shell global-shell" data-event-latency="0" data-updated-at={workspace.updatedAt}>
    <Dialog.Root open={sidebarOpen} onOpenChange={open => { if (!open) { navigation.cancel(); setConfirmStop(false); } setSidebarOpen(open); }}>
      <Dialog.Portal><Dialog.Overlay ref={prepareEntrance} className="mission-control-overlay" />
        <Dialog.Content ref={prepareEntrance} className="mission-control" aria-describedby={undefined}
          onCloseAutoFocus={exitFocus(event => { event.preventDefault(); if (!membersOpen && !importOpen && !templatesOpen) moveFocus(menuTrigger.current, { preventScroll: true }); })} onEscapeKeyDown={event => {
          if (confirmStop) { event.preventDefault(); setConfirmStop(false); }
          else if (document.querySelector('.mission-control [role="menu"][data-state="open"]')) event.preventDefault();
        }}>
          <header className="mission-control-head dialog-head"><DeckmateMark /><Dialog.Title className="dialog-title">Deckmate</Dialog.Title><span className="mission-control-version page-number">v{__DECKMATE_VERSION__}</span>
            <Dialog.Close asChild><DialogCloseButton aria-label={t.closeMenu} /></Dialog.Close></header>
          <section className="mission-control-project" aria-label={t.project}><h2>{t.project}</h2>
            <div className={`mission-control-project-row${board ? ' is-workspace-summary' : ''}`}>
              {!board && <span className="mission-control-avatar" aria-hidden="true">{snapshot?.projectName.slice(0, 1) ?? 'D'}</span>}
              <div><strong title={snapshot?.projectName ?? t.project}>{snapshot?.projectName ?? t.project}</strong><span>{!snapshot ? '' : snapshot.editMode === 'direct' ? t.modeDirect
                : snapshot.editMode === 'sandbox' ? (workspace.source === 'sandbox' ? sourceLabels.testCopy : sourceLabels.original) + ' · ' + (snapshot.writable ? sourceLabels.editable : sourceLabels.readOnly)
                : t.modeReadOnly}</span></div></div>
            <WorkspaceProjects open={sidebarOpen} disabled={editing} />
          </section>
          <nav className="mission-control-sections" aria-label={t.projectSections}>
            <button type="button" disabled={editing || !snapshot || stopped} aria-current={view === 'hand' ? 'page' : undefined} onPointerEnter={() => preload(handResource)} onFocus={() => preload(handResource)} onClick={() => { setSidebarOpen(false); navigate('hand'); }}><HandIcon size={18} /><span>{t.hand}</span></button>
            <DecisionPoolMenu snapshot={snapshot} refreshKey={workspace.updatedAt} disabled={editing || !snapshot || stopped} current={view === 'decisions'} onPrepare={() => preload(decisionsResource)} onOpen={() => { setSidebarOpen(false); navigate('decisions'); }} />
          </nav>
          <nav className="mission-control-menu" aria-label={t.appMenu}>
            <button type="button" disabled={editing || !snapshot || stopped} onPointerEnter={() => preload(templatesResource)} onFocus={() => preload(templatesResource)} onClick={event => openPanel(templatesResource, () => { setSidebarOpen(false); setTemplatesOpen(true); }, event.currentTarget)}><Layers size={18} aria-hidden="true" /><span>{t.projectTemplates}</span></button>
            <button type="button" disabled={editing || !snapshot || stopped} onPointerEnter={() => preload(membersResource)} onFocus={() => preload(membersResource)} onClick={event => openPanel(membersResource, () => { setSidebarOpen(false); setMembersOpen(true); }, event.currentTarget)}><UserRound size={18} aria-hidden="true" /><span>{t.members}<small>{t.membersCaption}</small></span></button>
            <button type="button" disabled={editing || !snapshot || stopped} onPointerEnter={() => preload(csvResource)} onFocus={() => preload(csvResource)} onClick={event => openPanel(csvResource, () => { setSidebarOpen(false); setImportDeckId(null); setImportOpen(true); }, event.currentTarget)}><FileUp size={18} aria-hidden="true" /><span>{t.importCsv}<small>{t.importCaption}</small></span></button>
            <LanguageToggle onChange={() => emitSignal({ type: 'preference', name: 'language' })} />
            {phoneHeader && <ThemeToggle variant="menu" onChange={() => emitSignal({ type: 'preference', name: 'theme' })} />}
            <button type="button" role="switch" className="mission-control-shortcuts" aria-checked={singleKeys} onClick={() => setSingleKeyShortcutsEnabled(!singleKeys)}>
              <Keyboard size={18} aria-hidden="true" /><span>{t.singleKeyShortcuts}</span><span className="mission-control-switch-track" aria-hidden="true" />
            </button>
            <button type="button" onClick={() => { setSidebarOpen(false); void workspace.refresh(); }}><RefreshCw size={18} aria-hidden="true" /><span>{t.refreshPage}</span></button>
            <button type="button" className="is-destructive" disabled={editing || stopped} onClick={() => setConfirmStop(true)}><Power size={18} aria-hidden="true" /><span>{t.stop}</span></button>
            {confirmStop && <ConfirmStrip question={t.stopQuestion} keepLabel={t.cancelStop} confirmLabel={t.stop} danger onKeep={() => setConfirmStop(false)} onConfirm={() => { setConfirmStop(false); setSidebarOpen(false); void workspace.shutdown().then(closed => { if (closed) setStopped(true); }); }} />}
          </nav>
          <ConnectionFooter connection={workspace.connection} />
        </Dialog.Content></Dialog.Portal>
    </Dialog.Root>
    {/* 2026-11-11: narrow navigation follows the tools in both reading and keyboard order. */}
    <div className="workspace"><header ref={topbar} className="topbar global-topbar"><div className="breadcrumb"><Button ref={menuTrigger} variant="ghost" size="icon" className="mission-control-trigger" aria-label={t.openMenu} aria-describedby={snapshot ? 'mission-control-pending-count' : undefined} aria-haspopup="dialog" aria-expanded={sidebarOpen} onClick={() => setSidebarOpen(true)}><DeckmateMark />{snapshot && <DecisionCount snapshot={snapshot} refreshKey={workspace.updatedAt} trigger />}</Button>{!phoneHeader && <ConnectionStatus workspace={workspace} />}</div>
      {!narrowHeader && tabNavigation}<div className="topbar-actions">
      {!phoneHeader && <div className="topbar-view-slot" ref={attachViewActions} />}
      {snapshot && !stopped ? <GlobalSearch snapshot={snapshot} refreshKey={workspace.updatedAt} onOpenCard={openCard} onOpenDeck={openDeck} disabled={editing} />
        : <div className="global-search" inert aria-hidden="true"><div className="global-search-field control-field"><input disabled /></div></div>}
      {snapshot && !stopped ? <QuickCapture snapshot={snapshot} refreshKey={workspace.updatedAt} onOpenCard={openCard} />
        : <Button variant="ghost" size="icon" className="quick-capture-trigger" disabled aria-hidden="true" style={{ visibility: 'hidden' }} />}
      {snapshot && !stopped && <Notifications key={snapshot.source} snapshot={snapshot} refreshKey={workspace.updatedAt} onOpenCard={openCard}
        open={globalPanel === 'notifications'} onOpenChange={open => changeGlobalPanel('notifications', open)} />}
      {/* 2026-11-10: only sandbox projects have a source switch; an empty reserved slot would leave a permanent gap in direct projects. */}
      {snapshot?.editMode === 'sandbox' && !stopped && <DropdownMenu.Root><DropdownMenu.Trigger className={`source-switch ${workspace.source === 'sandbox' ? 'sandbox' : ''}`} aria-label={workspace.source === 'sandbox' ? sourceLabels.testCopy : sourceLabels.original} disabled={editing}><GitBranch size={14} /><span>{workspace.source === 'sandbox' ? sourceLabels.testCopy : sourceLabels.original}</span><ChevronDown size={12} /></DropdownMenu.Trigger>
        <DropdownMenu.Portal><DropdownMenu.Content ref={prepareEntrance} className="dropdown" align="end" sideOffset={8}><DropdownMenu.Label className="dropdown-label">{sourceLabels.source}</DropdownMenu.Label>
          <DropdownMenu.RadioGroup value={workspace.source} onValueChange={value => selectSource(value as DataSource)}>
            <DropdownMenu.RadioItem value="sandbox" className="dropdown-item">{sourceLabels.testCopy}<span className="menu-caption">{sourceLabels.editable}</span><DropdownMenu.ItemIndicator className="menu-check"><Check size={14} /></DropdownMenu.ItemIndicator></DropdownMenu.RadioItem>
            <DropdownMenu.RadioItem value="live" className="dropdown-item">{sourceLabels.original}<span className="menu-caption">{sourceLabels.readOnly}</span><DropdownMenu.ItemIndicator className="menu-check"><Check size={14} /></DropdownMenu.ItemIndicator></DropdownMenu.RadioItem>
          </DropdownMenu.RadioGroup>
        </DropdownMenu.Content></DropdownMenu.Portal></DropdownMenu.Root>}
      <div id="topbar-shortcuts" className="topbar-shortcuts button-size-icon" data-launcher={snapshot && !stopped || undefined} />
      {!phoneHeader && <ThemeToggle onChange={() => emitSignal({ type: 'preference', name: 'theme' })} />}
      {snapshot && !stopped ? <LevelBadge snapshot={snapshot} refreshKey={workspace.updatedAt} onNavigate={navigate}
        open={globalPanel === 'level'} onOpenChange={open => changeGlobalPanel('level', open)} />
        : <span className="level-badge" inert aria-hidden="true" style={{ visibility: 'hidden' }}><span className="level-badge-card" /><span className="level-badge-bar" /></span>}
    </div>{narrowHeader && tabNavigation}</header>
      {phoneHeader && !stopped && <div className="phone-server-status"><ConnectionStatus workspace={workspace} /></div>}
      {phoneHeader && <div className="workspace-view-actions" ref={attachViewActions} />}
      {readOnly && <div className="readonly-banner">{readOnly.description}{readOnly.action && <button onClick={() => selectSource('sandbox')}>{readOnly.action}</button>}</div>}
      {/* 2026-11-26: a failed read is drawn under the page (styles.css orders it last): above the page it pushed the
          whole board down. It stays here in the document, so its action follows the top bar in keyboard order. */}
      {snapshot && workspace.failure && !editing && !stopped && <div className="error-banner" role="alert">{workspace.failure.message}<Button variant="ghost" size="sm" onClick={() => { workspace.clearFailure(); void workspace.refresh(); }}>{t.refresh}</Button></div>}
      <main ref={main} tabIndex={-1} className="workspace-main board-main">
        <InitialScreenPart><LazySection key={`${view}-${workspace.source}`} onFailure={initialScreenReady}>{section}</LazySection></InitialScreenPart>
      </main>
      {workspace.watcherStopped && !stopped && <WatcherWarning onRefresh={workspace.refresh} />}
    </div>
    {snapshot && (membersOpen || mountedPanels.members) && <LazySection mode="dialog" active={membersOpen} onClose={() => setMembersOpen(false)}><MembersEditor snapshot={snapshot} refreshKey={workspace.updatedAt} open={membersOpen} onOpenChange={setMembersOpen} onCloseAutoFocus={restorePanelFocus} /></LazySection>}
    {snapshot && (importOpen || mountedPanels.csv) && <LazySection mode="dialog" active={importOpen} onClose={() => setImportOpen(false)}><CsvImport snapshot={snapshot} refreshKey={workspace.updatedAt} open={importOpen} initialDeckId={importDeckId} onOpenChange={setImportOpen} onCloseAutoFocus={restorePanelFocus} /></LazySection>}
    <HeldLayer>{snapshot && templatesOpen && <LazySection mode="dialog" onClose={() => setTemplatesOpen(false)}><ProjectTemplates key={snapshot.source} snapshot={snapshot} refreshKey={workspace.updatedAt} onClose={() => setTemplatesOpen(false)} onApplied={spaceId => { templateLanding.current = spaceId; setTemplatesOpen(false); navigate('deck'); }} onCloseAutoFocus={revealTemplateLanding}
      testCopy={{ notice: readOnly?.description || sourceLabels.originalReadOnly, action: readOnly?.action || sourceLabels.openTestCopy, open: () => selectSource('sandbox') }} /></LazySection>}</HeldLayer>
  </div></DocumentPreviewProvider>;
}
