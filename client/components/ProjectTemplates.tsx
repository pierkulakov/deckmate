import { useEffect, useId, useMemo, useRef, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { Check, Layers, LoaderCircle, Minus, Plus, RefreshCw, Route } from 'lucide-react';
import type { CatalogView, ProjectTemplate, ProjectTemplateCategory, ProjectTemplatePlan, ProjectTemplatePlanItem } from '../../src/catalog-contracts.ts';
import type { WorkspaceSnapshot } from '../../src/workspace-contracts.ts';
import { markdownParser } from '../../src/markdown-model.ts';
import { defineText, formatNumber, useLang, useText, type Lang } from '../i18n.ts';
import { ReservedGroup } from '../ReservedText.tsx';
import { useCatalog } from '../useCatalog.ts';
import { catalogStore } from '../catalog-store.ts';
import { readStoredValue } from '../storage.ts';
import { failureMessage } from '../failure-message.ts';
import { navigateTabs } from '../tab-navigation.ts';
import { templateText } from '../../src/template-text.ts';
import { moveFocus } from '../focus.ts';
import { EmptyState } from './EmptyState.tsx';
import { ErrorState } from './ErrorState.tsx';
import { LoadingState } from './LoadingState.tsx';
import { Markdown } from './Markdown.tsx';
import { DialogCloseButton, DialogHeader } from './ui/dialog-header.tsx';
import { Button } from './ui/button.tsx';
import { HeldWhileClosing, useHeldLayer } from './ui/held-while-closing.tsx';
import '../project-templates.css';

const text = defineText({
  title: 'Start from template',
  description: 'Choose a starter to set up your project with decks and Journeys.',
  choose: 'Choose a starter',
  shelves: 'Template shelves',
  games: 'Games',
  software: 'Software',
  shelfEmpty: 'No starters on this shelf yet.',
  close: 'Close template picker',
  loading: 'Loading templates…',
  loadingPlan: 'Preparing your project…',
  loadFailed: 'Could not load templates. Try again.',
  planFailed: 'Could not load the plan. Try again.',
  empty: 'No project templates are available in this installation.',
  select: 'Choose a template to see its project structure.',
  plan: 'Your project',
  create: 'Will be created',
  resume: 'Will be completed',
  reuse: 'Already exists',
  skip: 'Skipped',
  space: 'Space',
  deck: 'Deck',
  journey: 'Journey',
  tag: 'Tag',
  sample: 'Example card',
  samples: 'Add example cards',
  samplesHint: 'Example Hero cards to explore the workflow.',
  additive: 'Existing spaces, decks and tags are kept.',
  readOnly: 'This project is read-only. Open an editable project to apply a template.',
  stale: 'The project changed. Refresh the plan before applying.',
  refreshPlan: 'Refresh plan',
  cancel: 'Cancel',
  apply: 'Apply',
  applying: 'Applying…',
  noChanges: 'This structure is already in your project.',
  details: 'Template details (original language)',
  changeTemplate: 'Change template',
  viewPlan: 'View plan',
  showMessage: 'Show message',
  // 2026-11-10: card counters are label + Geist Mono value pairs (client/surface.css .page-number), like the pulse.
  decksLabel: 'decks',
  journeysLabel: 'Journeys',
}, {
  title: 'Начать с шаблона',
  description: 'Выберите заготовку, чтобы добавить в проект колоды и Journey.',
  choose: 'Выберите заготовку',
  shelves: 'Полки шаблонов',
  games: 'Игры',
  software: 'Софт',
  shelfEmpty: 'На этой полке заготовок пока нет.',
  close: 'Закрыть выбор шаблона',
  loading: 'Загружаем шаблоны…',
  loadingPlan: 'Готовим план проекта…',
  loadFailed: 'Не удалось загрузить шаблоны. Повторите попытку.',
  planFailed: 'Не удалось загрузить план. Повторите попытку.',
  empty: 'В этой установке нет шаблонов проекта.',
  select: 'Выберите шаблон, чтобы увидеть структуру проекта.',
  plan: 'Ваш проект',
  create: 'Создастся',
  resume: 'Достроится',
  reuse: 'Уже есть',
  skip: 'Пропущено',
  space: 'Пространство',
  deck: 'Колода',
  journey: 'Journey',
  tag: 'Тег',
  sample: 'Пример карточки',
  samples: 'Добавить примеры карточек',
  samplesHint: 'Примеры Hero Cards для знакомства с процессом.',
  additive: 'Существующие пространства, колоды и теги сохраняются.',
  readOnly: 'Проект открыт только для чтения. Для применения шаблона откройте проект с доступом к записи.',
  stale: 'Проект изменился. Обновите план перед применением.',
  refreshPlan: 'Обновить план',
  cancel: 'Отмена',
  apply: 'Применить',
  applying: 'Применяем…',
  noChanges: 'Эта структура уже есть в вашем проекте.',
  details: 'Подробнее о шаблоне (язык оригинала)',
  changeTemplate: 'Сменить шаблон',
  viewPlan: 'Посмотреть план',
  showMessage: 'Показать сообщение',
  decksLabel: 'Колоды',
  journeysLabel: 'Journey',
});

// 2026-11-05: starters sit on two shelves, Games and Software; the key remembers the last opened one.
const shelfStorageKey = 'deckmate:template-shelf';
const templateShelves: readonly ProjectTemplateCategory[] = ['games', 'software'];

/** The remembered shelf, or null when nothing valid is stored. */
export function storedTemplateShelf(): ProjectTemplateCategory | null {
  try {
    const stored = readStoredValue(localStorage, shelfStorageKey);
    return stored === 'games' || stored === 'software' ? stored : null;
  } catch { return null; }
}

/** The project's own shelf: a profile genre key (tasks/deckmate-project.md) means a game project, so Games opens
 * first; software projects have no profile genre. Null when the shelf is unknown (2026-11-05). */
export function projectTemplateShelf(catalog: { cards: ReadonlyArray<{ id: string; markdown: string }> } | null): ProjectTemplateCategory | null {
  const profile = catalog?.cards.find(card => card.id === 'doc:tasks/deckmate-project.md');
  if (!profile) return null;
  // trimStart drops a BOM the way the template parser does, so the frontmatter still matches.
  const header = /^---\r?\n([\s\S]*?)^---/mu.exec(profile.markdown.trimStart());
  // A real genre key marks a game project; an explicit null or a quoted value leaves the shelf unknown.
  return header && /^genre:[ \t]*(?!null[ \t]*$)[a-z0-9][a-z0-9-]*[ \t]*$/mu.test(header[1]) ? 'games' : null;
}

/** 2026-12-07: where an applied template landed — its first new space, else the space of its first new deck; null when
 *  it added neither (tags or example cards only). The board brings that space into view after the picker closes. */
export function landedSpaceId(before: Pick<CatalogView, 'spaces' | 'decks'>, after: Pick<CatalogView, 'spaces' | 'decks'> | null): string | null {
  if (!after) return null;
  const knownSpaces = new Set(before.spaces.map(space => space.id));
  const newSpace = after.spaces.find(space => !knownSpaces.has(space.id));
  if (newSpace) return newSpace.id;
  const knownDecks = new Set(before.decks.map(deck => deck.id));
  return after.decks.find(deck => !knownDecks.has(deck.id))?.spaceId ?? null;
}

async function loadJson<Value>(url: string, signal: AbortSignal, fallback: string): Promise<Value> {
  try {
    const response = await fetch(url, { signal, cache: 'no-store' });
    if (!response.ok) throw new Error(fallback);
    return await response.json() as Value;
  } catch { throw new Error(fallback); }
}

function applyLabel(applying: boolean) {
  return (language: Lang) => applying ? <><LoaderCircle size={14} className="spin" />{text[language].applying}</> : text[language].apply;
}

function PlanGroup({ status, items }: { status: ProjectTemplatePlanItem['status']; items: ProjectTemplatePlanItem[] }) {
  const t = useText(text);
  const StatusIcon = { create: Plus, resume: RefreshCw, reuse: Check, skip: Minus }[status];
  if (items.length === 0) return null;
  return <section className={`project-template-plan-group is-${status}`}>
    <h4><StatusIcon size={14} aria-hidden="true" />{t[status]}<span className="panel-count">{items.length}</span></h4>
    <ul>{items.map((item, index) => <li key={`${item.kind}:${item.title}:${index}`}>
      <div><span>{item.title}</span><small>{t[item.kind]}</small></div>
      {item.reason && <p>{item.reason}</p>}
    </li>)}</ul>
  </section>;
}

export function ProjectTemplates({ snapshot, refreshKey, onClose, onApplied, testCopy, onCloseAutoFocus }: {
  snapshot: WorkspaceSnapshot;
  refreshKey: number;
  onClose: () => void;
  /** Called with the space the template landed in (landedSpaceId), so the board can bring it into view. */
  onApplied: (spaceId: string | null) => void;
  onCloseAutoFocus?: (event: Event) => void;
  /** 2026-11-05: App's own source switch and texts, so the window stays open on the test copy and the wording lives once. */
  testCopy: { notice: string; action: string; open: () => void };
}) {
  const t = useText(text);
  const layer = useHeldLayer();
  const lang = useLang();
  // 2026-11-10: the shared cached formatter keeps the home screen's number formatting in the card counters.
  const amount = (value: number) => formatNumber(value, 2, lang);
  const catalog = useCatalog(snapshot, refreshKey);
  const shelfTabsId = useId();
  const opener = useRef<HTMLElement | null>(null);
  const body = useRef<HTMLDivElement>(null);
  const browser = useRef<HTMLElement>(null);
  const planPane = useRef<HTMLElement>(null);
  const [templates, setTemplates] = useState<ProjectTemplate[]>([]);
  const [selectedId, setSelectedId] = useState('');
  const [samples, setSamples] = useState(false);
  // 2026-11-05: the shelf opens on the project's own shelf; the remembered tab covers projects without a known genre.
  const [rememberedShelf] = useState(storedTemplateShelf);
  const [pickedShelf, setPickedShelf] = useState<ProjectTemplateCategory | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [plan, setPlan] = useState<ProjectTemplatePlan | null>(null);
  const [planning, setPlanning] = useState(false);
  const [planError, setPlanError] = useState('');
  const [reload, setReload] = useState(0);
  const [planRevision, setPlanRevision] = useState(0);
  const [applying, setApplying] = useState(false);
  const [applyMessage, setApplyMessage] = useState('');
  const [viewingPlan, setViewingPlan] = useState(false);
  const projectShelf = useMemo(() => projectTemplateShelf(catalog.catalog), [catalog.catalog]);
  const shelf = pickedShelf ?? projectShelf ?? rememberedShelf ?? 'games';
  const shelfTemplates = useMemo(() => templates.filter(template => template.category === shelf), [templates, shelf]);
  // 2026-11-13: the first template is selected in the data commit, without painting an unselected intermediate pane.
  const selected = shelfTemplates.find(template => template.id === selectedId) ?? shelfTemplates[0];
  const selectedText = selected && templateText(selected, lang);
  const details = useMemo(() => markdownParser.parse(selected?.details ?? ''), [selected?.details]);
  const busy = applying || catalog.pending;
  const canWrite = snapshot.writable && snapshot.source === 'sandbox';
  const originalReadOnly = snapshot.editMode === 'sandbox' && snapshot.source === 'live';
  const currentPlan = plan?.templateId === selected?.id ? plan : null;
  // 2026-12-07: the apply's own write updates the catalog before its request settles; that is not someone else's change.
  const stale = !applying && Boolean(currentPlan && catalog.catalog && currentPlan.manifestHash !== catalog.catalog.manifestHash);
  const items = currentPlan?.items.filter(item => samples || item.kind !== 'sample') ?? [];
  const changes = items.filter(item => item.status === 'create' || item.status === 'resume').length;

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setLoadError('');
    void loadJson<ProjectTemplate[]>(`/api/project-templates?source=${snapshot.source}`, controller.signal, t.loadFailed)
      .then(result => {
        if (controller.signal.aborted) return;
        setTemplates(result);
      }).catch(error => {
        if (!controller.signal.aborted) setLoadError(failureMessage(error, t.loadFailed));
      }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [snapshot.source, lang, reload, t.loadFailed]);

  useEffect(() => {
    if (!selected) return;
    const controller = new AbortController();
    setPlan(null);
    setPlanError('');
    setPlanning(true);
    void loadJson<ProjectTemplatePlan>(`/api/project-templates/${encodeURIComponent(selected.id)}/plan?source=${snapshot.source}`, controller.signal, t.planFailed)
      .then(result => { if (!controller.signal.aborted) setPlan(result); })
      .catch(error => { if (!controller.signal.aborted) setPlanError(failureMessage(error, t.planFailed)); })
      .finally(() => { if (!controller.signal.aborted) setPlanning(false); });
    return () => controller.abort();
  }, [selected?.id, selected?.fileHash, snapshot.source, lang, planRevision, t.planFailed]);

  function chooseShelf(category: ProjectTemplateCategory) {
    if (category === shelf) return;
    setPickedShelf(category);
    setViewingPlan(false);
    try { localStorage.setItem(shelfStorageKey, category); } catch { /* Without localStorage the tab lasts until the picker closes. */ }
  }

  function revealPane(which: 'browser' | 'plan') {
    if (!window.matchMedia('(max-width: 640px)').matches) return;
    setViewingPlan(which === 'plan');
    requestAnimationFrame(() => {
      const scroller = body.current;
      const pane = which === 'browser' ? browser.current : planPane.current;
      if (!scroller || !pane) return;
      const target = pane.querySelector<HTMLElement>(which === 'browser' ? '.project-template-option[aria-pressed="true"]' : 'h3');
      if (!target) return;
      scroller.scrollTo({ top: scroller.scrollTop + target.getBoundingClientRect().top - scroller.getBoundingClientRect().top, behavior: 'instant' });
      moveFocus(target, { preventScroll: true });
    });
  }

  function revealPlanMessage() {
    const message = planPane.current?.querySelector<HTMLElement>('.project-template-error')
      ?? planPane.current?.querySelector<HTMLElement>('.project-template-state button');
    if (!message) return;
    message.scrollIntoView({ block: 'nearest', behavior: 'instant' });
    moveFocus(message, { preventScroll: true });
  }

  async function apply() {
    if (!currentPlan || !selected || !catalog.catalog || busy || planning || stale || !canWrite || changes === 0 ||
      (window.matchMedia('(max-width: 640px)').matches && !viewingPlan)) return;
    const before = catalog.catalog;
    setApplying(true);
    setApplyMessage('');
    try {
      const saved = await catalog.edit({ action: 'apply-project-template', templateId: selected.id,
        templateHash: currentPlan.templateHash, manifestHash: currentPlan.manifestHash, samples });
      // 2026-11-05: capture only this edit's result; later store updates belong to other catalog consumers.
      const result = catalogStore(snapshot.source).getSnapshot();
      const message = saved ? result.warning : result.error;
      setApplyMessage(message ?? '');
      if (saved && !message) onApplied(landedSpaceId(before, result.catalog));
      else {
        setPlan(null);
        setPlanRevision(value => value + 1);
      }
    } finally { setApplying(false); }
  }


  return <Dialog.Root open={layer.open} onOpenChange={open => { if (!open && !busy) onClose(); }}><Dialog.Portal>
    <Dialog.Overlay className="dialog-overlay" />
    <HeldWhileClosing open={layer.open} ref={layer.ref}><Dialog.Content className="project-template-picker dialog-panel" aria-busy={busy}
      onOpenAutoFocus={() => { opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null; }}
      onCloseAutoFocus={onCloseAutoFocus ?? (event => {
        event.preventDefault();
        const target = opener.current;
        moveFocus(target?.isConnected && target !== document.body ? target : document.querySelector<HTMLElement>('.mission-control-trigger'), { preventScroll: true });
      })}>
      <DialogHeader className="project-template-header" headingClassName="project-template-heading" title={t.title} description={t.description}>
        <div className="project-template-tools">
          <div className="project-template-shelves control-segmented" role="tablist" aria-label={t.shelves} onKeyDown={navigateTabs}>
            {templateShelves.map(category => <button type="button" role="tab" key={category}
              id={`${shelfTabsId}-${category}`} aria-controls={`${shelfTabsId}-panel`} tabIndex={shelf === category ? 0 : -1}
              aria-selected={shelf === category} className="project-template-shelf" disabled={busy}
              onClick={() => chooseShelf(category)}>{t[category]}</button>)}
          </div>
          <Dialog.Close asChild><DialogCloseButton disabled={busy} aria-label={t.close} /></Dialog.Close>
        </div>
      </DialogHeader>
      <div ref={body} className="project-template-body" role="tabpanel" id={`${shelfTabsId}-panel`} aria-labelledby={`${shelfTabsId}-${shelf}`} tabIndex={0}>
        <div className="project-template-pane">
          <section ref={browser} className="project-template-browser glass-panel" aria-label={t.choose} aria-busy={loading}>
            <div className="panel-head">
              <h3 className="panel-title">{t[shelf]}</h3>
              <span className="panel-count">{amount(shelfTemplates.length)}</span>
            </div>
            {loading && <LoadingState variant="skeleton" message={t.loading} />}
            {!loading && loadError && <ErrorState variant="banner" className="project-template-state" message={loadError}
              onRetry={() => setReload(value => value + 1)} pending={loading} />}
            {!loading && !loadError && templates.length === 0 && <EmptyState message={t.empty} />}
            {!loading && !loadError && templates.length > 0 && shelfTemplates.length === 0 && <EmptyState message={t.shelfEmpty} />}
            {!loadError && shelfTemplates.length > 0 && <div className="project-template-grid">{shelfTemplates.map(template => {
              const localized = templateText(template, lang);
              return <button type="button" key={template.id}
                className="project-template-option" aria-pressed={selected?.id === template.id} disabled={busy || loading}
                onClick={() => { setSelectedId(template.id); setApplyMessage(''); revealPane('plan'); }}>
                <span className="project-template-option-title"><strong>{localized.title}</strong>{selected?.id === template.id && <Check size={17} aria-hidden="true" />}</span>
                <span className="project-template-description">{localized.description}</span>
                <span className="project-template-counts">
                  <span><Layers size={13} aria-hidden="true" />{t.decksLabel}: <span className="page-number">{amount(template.decks.length)}</span></span>
                  <span><Route size={13} aria-hidden="true" />{t.journeysLabel}: <span className="page-number">{amount(template.decks.filter(deck => deck.journey).length)}</span></span>
                </span>
              </button>;
            })}</div>}
          </section>
        </div>
        <div className="project-template-pane">
          <aside ref={planPane} className="project-template-plan glass-panel" aria-label={t.plan} aria-busy={planning}>
            {(applyMessage || catalog.error) && <p className="project-template-error" role="alert" tabIndex={-1}>{applyMessage || catalog.error}</p>}
            {selected && selectedText ? <>
              <div className="panel-head"><h3 className="panel-title" tabIndex={-1}>{selectedText.title}</h3>
                <Button variant="ghost" size="sm" className="project-template-change" onClick={() => revealPane('browser')}>{t.changeTemplate}</Button></div>
              <p className="project-template-note">{selectedText.description}</p>
              <p className="project-template-note">{t.additive}</p>
              {!planError && (planning || !currentPlan) && <LoadingState variant="skeleton" message={t.loadingPlan} />}
              {planError && <ErrorState variant="banner" className="project-template-state" message={planError}
                onRetry={() => setPlanRevision(value => value + 1)} pending={planning} />}
              {currentPlan && !planning && <div>
                {(['create', 'resume', 'reuse', 'skip'] as const).map(status => <PlanGroup key={status} status={status} items={items.filter(item => item.status === status)} />)}
              </div>}
              {selected.details && !planning && (currentPlan || planError) && <details className="project-template-details"><summary>{t.details}</summary><Markdown tree={details} source={snapshot.source} path={`assets/project-templates/${selected.id}.md`} /></details>}
            </> : !loading && !loadError && shelfTemplates.length > 0 && <EmptyState message={t.select} />}
          </aside>
        </div>
      </div>
      <footer className={`project-template-footer${viewingPlan ? ' is-viewing-plan' : ''}`}>
        {!canWrite && <div className="project-template-stale">
          <p className="project-template-note">{originalReadOnly ? testCopy.notice : t.readOnly}</p>
          {originalReadOnly && <Button variant="outline" size="sm" onClick={testCopy.open}>{testCopy.action}</Button>}
        </div>}
        {stale && <div className="project-template-stale" role="status"><span>{t.stale}</span><Button variant="outline" size="sm" disabled={busy || planning} onClick={() => { setApplyMessage(''); setPlanRevision(value => value + 1); }}><RefreshCw size={13} />{t.refreshPlan}</Button></div>}
        {(applyMessage || catalog.error || planError) && <Button variant="ghost" size="sm" className="project-template-message" onClick={revealPlanMessage}>{t.showMessage}</Button>}
        <div className="project-template-footer-row">
          <label className="project-template-samples"><input type="checkbox" checked={samples} disabled={busy || !selected?.samples.length} onChange={event => setSamples(event.target.checked)} />
            <span><strong>{t.samples}</strong><small>{t.samplesHint}</small></span></label>
          <div className="project-template-actions"><Button variant="ghost" size="sm" disabled={busy} onClick={onClose}>{t.cancel}</Button>
            {selected && <Button variant="ghost" size="sm" className="action-mint project-template-view-plan" disabled={busy || loading} onClick={() => revealPane('plan')}>{t.viewPlan}</Button>}
            <Button variant="ghost" size="sm" className="action-mint project-template-apply" disabled={!canWrite || busy || loading || planning || !currentPlan || !catalog.catalog || Boolean(planError) || Boolean(loadError) || stale || changes === 0} onClick={() => void apply()}>
              {/* 2026-12-07: one box holds Apply and Applying… in both languages, so the spinner never pushes Cancel aside. */}
              <ReservedGroup align="center" alternatives={[applyLabel(!applying)]}>{applyLabel(applying)}</ReservedGroup>
            </Button></div>
        </div>
        <p className="project-template-note project-template-outcome" role={currentPlan && !planning && changes === 0 ? 'status' : undefined}>{currentPlan && !planning && changes === 0 ? t.noChanges : null}</p>
      </footer>
    </Dialog.Content></HeldWhileClosing>
  </Dialog.Portal></Dialog.Root>;
}
