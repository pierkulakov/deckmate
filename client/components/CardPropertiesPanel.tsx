import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { ChevronDown, Info, X } from 'lucide-react';
import * as Tooltip from '@radix-ui/react-tooltip';
import type { BulkChange } from '../../src/bulk-contracts.ts';
import type { CatalogCard, CatalogView } from '../../src/catalog-contracts.ts';
import type { CatalogAction } from '../useCatalog.ts';
import { OwnerLabel } from './CardOwnerAvatar.tsx';
import { cardEffortPresets, cardHeroEffort, cardPriorityOptions, type CardQuickSettingsTab } from './CardQuickSettings.tsx';
import { PriorityIcon } from './PriorityIcon.tsx';
import { memberForOwner } from './CardOwnerAvatar.tsx';
import { TagPicker } from './TagPicker.tsx';
import { Button } from './ui/button.tsx';
import { defineText, locale, useLang, useText } from '../i18n.ts';
import { effortDecimal, readEffort } from '../card-effort.ts';
import { priorityLabel } from '../locales/common.ts';
import { orderedRunChoices, runChoiceLabel } from '../run-label.ts';
import { moveFocus } from '../focus.ts';
import '../card-properties.css';

const text = defineText({
  stale: 'Change not saved. See the error message in Decks and try again.',
  connection: 'Could not save the change. Check the connection and try again.',
  docEffort: (value: string) => `The card became a Doc. Effort draft: ${value}. Discard it to continue.`,
  notSet: 'not set',
  discardEffort: 'Discard Effort',
  clearEffort: 'Clear Effort',
  customEffort: 'Custom Effort',
  saveEffort: 'Save Effort',
  cancel: 'Cancel',
  invalidEffort: 'Enter a non-negative number, for example 1.5.',
  effortConflict: 'The source changed. Discard the Effort draft and edit again with current data.',
  save: 'Save',
  clearDue: 'Clear Due Date',
  dueConflict: 'The properties changed. Discard the due date draft and edit again with current data.',
  projectTags: 'Tags',
  projectTagsInfo: 'Select tags to add or remove them immediately. All tags are shared with the team, including names outside the registry. A #name in the text does not assign a tag.',
  hand: 'Hand',
  handSlot: (slot: number) => `Slot ${slot}`,
  noHandSlot: 'No slot',
  version: 'Version',
  pick: (label: string) => `Pick ${label}`,
  pickButton: 'Pick',
  noRuns: 'No upcoming Runs',
  noMilestones: 'No upcoming milestones',
  none: 'None',
  propertiesAria: 'Properties',
  ownerLabel: 'Owner',
  unassigned: 'Unassigned',
  priority: 'Priority',
  effort: 'Effort',
  totalEffort: 'Total effort incl. Sub Cards: ',
  runLabel: 'Run',
  milestoneLabel: 'Milestone',
  dueDate: 'Due Date',
  immediate: 'Selections save immediately. Custom Effort and Due Date require Save.',
}, {
  stale: 'Изменение не сохранено. Прочитайте сообщение об ошибке в Decks и повторите действие.',
  connection: 'Не удалось сохранить изменение. Проверьте соединение и повторите действие.',
  docEffort: (value: string) => `Карточка стала Doc. Черновик оценки: ${value}. Отмените его, чтобы продолжить.`,
  notSet: 'не задан',
  discardEffort: 'Отменить оценку',
  clearEffort: 'Снять оценку',
  customEffort: 'Своя оценка',
  saveEffort: 'Сохранить оценку',
  cancel: 'Отмена',
  invalidEffort: 'Введите неотрицательное число, например 1,5.',
  effortConflict: 'Источник изменился. Отмените черновик оценки и повторите правку с актуальными данными.',
  save: 'Сохранить',
  clearDue: 'Снять срок',
  dueConflict: 'Свойства изменились. Отмените черновик срока и повторите правку с актуальными данными.',
  projectTags: 'Теги',
  projectTagsInfo: 'Выбор сразу добавляет или снимает тег. Все теги видны команде, включая имена вне реестра. Запись #имя в тексте не назначает тег карточке.',
  hand: 'Hand',
  handSlot: (slot: number) => `Слот ${slot}`,
  noHandSlot: 'Без слота',
  version: 'Версия',
  pick: (label: string) => `Выбрать: ${label}`,
  pickButton: 'Выбрать',
  noRuns: 'Нет предстоящих Run',
  noMilestones: 'Нет предстоящих вех',
  none: 'Нет',
  propertiesAria: 'Свойства',
  ownerLabel: 'Исполнитель',
  unassigned: 'Без исполнителя',
  priority: 'Приоритет',
  effort: 'Оценка',
  totalEffort: 'Суммарная оценка с Sub Cards: ',
  runLabel: 'Run',
  milestoneLabel: 'Веха',
  dueDate: 'Срок',
  immediate: 'Выбор сохраняется сразу. Своя оценка и срок — кнопкой «Сохранить».',
});

type Selector = 'dueDate';
interface DraftRevision { sourceHash: string; manifestHash: string; optionsHash: string; value: string }
type PropertyChange = Partial<Pick<CatalogCard, 'owner' | 'effort' | 'priority'>>;

export { cardHeroEffort } from './CardQuickSettings.tsx';

export function CardPropertiesPanel({ id, card, catalog, handHolders, disabled, visible, onEdit, onActiveChange, onQuickSettings, children }: {
  id: string; card: CatalogCard; catalog: CatalogView; disabled: boolean; visible: boolean;
  handHolders: readonly { id: string; label: string; slot: number | undefined }[];
  onEdit: (action: CatalogAction) => Promise<boolean>; onActiveChange: (active: boolean) => void; children?: ReactNode;
  onQuickSettings: (tab: CardQuickSettingsTab, anchor: HTMLElement) => void;
}) {
  const [selector, setSelector] = useState<Selector | null>(null);
  const t = useText(text);
  const lang = useLang();
  const [effortDraft, setEffortDraft] = useState<DraftRevision | null>(null);
  const [dueDraft, setDueDraft] = useState<DraftRevision | null>(null);
  const [tagManagerOpen, setTagManagerOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const inFlight = useRef(false);
  const mounted = useRef(true);
  const panel = useRef<HTMLElement>(null);
  const effortErrorId = useId();
  const current = catalog.cards.find(candidate => candidate.id === card.id);
  const value = current ?? card;
  const ownerLabel = memberForOwner(value.owner, catalog.members ?? [])?.label ?? value.owner ?? t.unassigned;
  const unavailable = disabled || busy || !current;
  const editing = effortDraft !== null || dueDraft !== null;
  const controlsDisabled = unavailable || editing || tagManagerOpen;
  const decimal = effortDecimal(lang);
  const effortText = effortDraft?.value ?? (value.effort == null ? '' : String(value.effort).replace('.', decimal));
  const effortNumber = readEffort(effortText, decimal);
  const effortValid = effortNumber === null || (Number.isFinite(effortNumber) && effortNumber >= 0);
  const effortConflict = Boolean(effortDraft && (effortDraft.sourceHash !== value.sourceHash || effortDraft.manifestHash !== catalog.manifestHash));
  const dueConflict = Boolean(dueDraft && (dueDraft.sourceHash !== value.sourceHash || dueDraft.manifestHash !== catalog.manifestHash || dueDraft.optionsHash !== (catalog.optionsHash ?? '')));
  const active = busy || editing;
  const heroEffort = cardHeroEffort(value, catalog);
  const dueDate = value.dueDate ? new Date(value.dueDate + 'T00:00:00') : null;
  const dueLabel = dueDate && !Number.isNaN(dueDate.getTime())
    ? new Intl.DateTimeFormat(locale(lang), { dateStyle: 'medium' }).format(dueDate)
    : value.dueDate;

  useEffect(() => { onActiveChange(active); }, [active, onActiveChange]);
  useEffect(() => () => onActiveChange(false), [onActiveChange]);
  useEffect(() => {
    // 2026-11-04: hidden pickers must not lock navigation; an actual date draft stays reopenable.
    if (!visible && !dueDraft) setSelector(null);
  }, [visible, dueDraft]);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  useEffect(() => {
    if (selector) moveFocus(panel.current?.querySelector<HTMLElement>('[data-property-selector] input, [data-property-selector] button'));
  }, [selector]);

  function revision(text: string): DraftRevision {
    return { value: text, sourceHash: value.sourceHash, manifestHash: catalog.manifestHash, optionsHash: catalog.optionsHash ?? '' };
  }

  function toggleSelector(next: Selector) {
    if (controlsDisabled) return;
    setSelector(previous => previous === next ? null : next);
    setMessage('');
  }

  async function save(action: CatalogAction, afterSave?: () => void) {
    if (unavailable || inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setMessage('');
    try {
      const saved = await onEdit(action);
      if (!mounted.current) return;
      if (saved) afterSave?.();
      else setMessage(t.stale);
    } catch {
      if (mounted.current) setMessage(t.connection);
    } finally {
      inFlight.current = false;
      if (mounted.current) setBusy(false);
    }
  }

  function saveProperties(change: PropertyChange, captured = revision(''), afterSave?: () => void) {
    return save({ action: 'set-card-properties', cardId: value.id, sourceHash: captured.sourceHash,
      manifestHash: captured.manifestHash, owner: value.owner, effort: value.effort ?? null,
      priority: value.priority ?? null, ...change }, afterSave);
  }

  function saveBulk(change: BulkChange, captured = revision(''), afterSave?: () => void) {
    return save({ action: 'bulk-edit-cards', manifestHash: captured.manifestHash, optionsHash: captured.optionsHash,
      cards: [{ cardId: value.id, sourceHash: captured.sourceHash }], change }, afterSave);
  }

  function openQuickSettings(tab: CardQuickSettingsTab, anchor: HTMLElement) {
    if (controlsDisabled) return;
    setSelector(null);
    onQuickSettings(tab, anchor);
  }

  function discardEffort() { setEffortDraft(null); setMessage(''); }
  function discardDue() { setDueDraft(null); setSelector(null); setMessage(''); }

  function saveEffort() {
    if (!effortDraft || !effortValid || effortConflict) return;
    if (effortNumber === (value.effort ?? null)) { discardEffort(); return; }
    void saveProperties({ effort: effortNumber }, effortDraft, discardEffort);
  }

  function saveDue() {
    if (!dueDraft || dueConflict) return;
    const date = dueDraft.value || null;
    if (date === (value.dueDate ?? null)) { discardDue(); return; }
    void saveBulk({ kind: 'options', patch: { dueDate: date } }, dueDraft, discardDue);
  }

  function pickButton(field: Selector | 'owner' | 'run' | 'milestone', label: string) {
    return <button type="button" className="card-properties-pick" disabled={controlsDisabled} aria-label={t.pick(label)} aria-expanded={selector === field} onClick={event => {
      if (field === 'owner' || field === 'run' || field === 'milestone') openQuickSettings(field, event.currentTarget);
      else toggleSelector(field);
    }}><span>{t.pickButton}</span><ChevronDown size={16} /></button>;
  }

  function planningSection(field: 'run' | 'milestone', label: string, choices: { value: string; label: string }[]) {
    const selected = value[field];
    const selectedLabel = choices.find(choice => choice.value === selected)?.label ?? selected;
    const emptyLabel = field === 'run' ? t.noRuns : t.noMilestones;
    return <section className="card-properties-section" data-property={field}>
      <div className="card-properties-heading"><h3>{label}</h3>{pickButton(field, label)}</div>
      <p className="card-properties-value">{selectedLabel || (choices.length ? t.none : emptyLabel)}</p>

    </section>;
  }

  return <section ref={panel} id={id} className="card-properties-panel" aria-label={t.propertiesAria} aria-busy={busy}>
    <p className="card-properties-save-hint">{t.immediate}</p>
    <section className="card-properties-section" data-property="owner">
      <div className="card-properties-heading"><h3>{t.ownerLabel}</h3>{pickButton('owner', t.ownerLabel)}</div>
       <div className="card-properties-owner-value"><button type="button" className="card-properties-owner" title={ownerLabel} disabled={controlsDisabled} aria-expanded={false} onClick={event => openQuickSettings('owner', event.currentTarget)}>
        <OwnerLabel owner={value.owner} members={catalog.members ?? []} label={ownerLabel} />
      </button></div>
    </section>
    {planningSection('run', t.runLabel, orderedRunChoices(catalog.runs ?? []).map(run => ({ value: run.id, label: runChoiceLabel(run, lang) })))}
    {planningSection('milestone', t.milestoneLabel, (catalog.milestones ?? []).map(milestone => ({ value: milestone.id, label: milestone.title })))}
    {value.kind === 'doc' && effortDraft && <div className="card-properties-section" role="alert"><p className="card-properties-error">{t.docEffort(effortDraft.value || t.notSet)}</p><Button type="button" variant="outline" size="sm" disabled={busy} onClick={discardEffort}>{t.discardEffort}</Button></div>}
    {value.kind !== 'doc' && <>
      <section className="card-properties-section" data-property="priority">
        <div className="card-properties-heading"><h3>{t.priority}</h3></div>
        <div className="card-properties-priorities" role="group" aria-label={t.priority}>
          {cardPriorityOptions.map(({ value: priority }) => <button key={priority ?? 'none'} type="button" className="control-toggle" disabled={controlsDisabled} aria-pressed={(value.priority ?? null) === priority} onClick={() => void saveProperties({ priority })}>
            <span aria-hidden="true"><PriorityIcon priority={priority} size={16} /></span><span>{priority ? priorityLabel(priority, lang) : t.none}</span>
          </button>)}
        </div>
      </section>
      <section className="card-properties-section" data-property="effort">
        <div className="card-properties-heading"><h3>{t.effort}</h3></div>
        <form className="card-properties-effort-form" onSubmit={event => { event.preventDefault(); saveEffort(); }}>
           <div className="card-properties-effort-scale" role="group" aria-label={t.effort}>
             <button type="button" className="control-toggle" disabled={controlsDisabled} aria-pressed={value.effort == null} aria-label={t.clearEffort} onClick={() => void saveProperties({ effort: null })}>—</button>
             {cardEffortPresets.map(amount => <button key={amount} type="button" className="control-toggle" disabled={controlsDisabled} aria-pressed={value.effort === amount} onClick={() => void saveProperties({ effort: amount })}>{amount}</button>)}
           </div>
           <div className="card-properties-effort-custom-row">
             <label className="card-properties-effort-custom">{t.customEffort}<input className="control-field" type="text" inputMode="decimal" value={effortText} disabled={unavailable || dueDraft !== null || tagManagerOpen} aria-invalid={!effortValid || effortConflict}
               aria-describedby={[!effortValid && effortErrorId, effortConflict && effortErrorId + '-conflict'].filter(Boolean).join(' ') || undefined}
               onChange={event => { setSelector(null); setEffortDraft(previous => ({ ...(previous ?? revision('')), value: event.target.value })); setMessage(''); }} /></label>
             {effortDraft && <div className="card-properties-effort-draft-actions"><Button type="submit" size="sm" disabled={unavailable || !effortValid || effortConflict}>{t.saveEffort}</Button><Button type="button" variant="ghost" size="sm" disabled={busy} onClick={discardEffort}>{t.cancel}</Button></div>}
           </div>
           {!effortValid && <p id={effortErrorId} className="card-properties-error" role="alert">{t.invalidEffort}</p>}
           {effortConflict && <p id={effortErrorId + '-conflict'} className="card-properties-error" role="alert">{t.effortConflict}</p>}
        </form>
        {value.kind === 'hero' && <p className="card-properties-total">{t.totalEffort}<strong>{heroEffort?.toLocaleString(locale(lang), { maximumFractionDigits: 2 }) ?? '—'}</strong></p>}
      </section>
    </>}
    <section className="card-properties-section" data-property="dueDate">
      <div className="card-properties-heading"><h3>{t.dueDate}</h3>{value.dueDate && <button type="button" className="card-properties-clear" aria-label={t.clearDue} title={t.clearDue} disabled={controlsDisabled} onClick={() => void saveBulk({ kind: 'options', patch: { dueDate: null } })}><X size={13} /></button>}{pickButton('dueDate', t.dueDate)}</div>
      <p className="card-properties-value">{dueLabel || t.none}</p>
      {selector === 'dueDate' && <form className="card-properties-date" data-property-selector onSubmit={event => { event.preventDefault(); saveDue(); }}>
        <label><span className="visually-hidden">{t.dueDate}</span><input type="date" className="control-well" value={dueDraft?.value ?? value.dueDate ?? ''} disabled={unavailable} onChange={event => { setDueDraft(previous => ({ ...(previous ?? revision('')), value: event.target.value })); setMessage(''); }} /></label>
        <div><Button type="submit" size="sm" disabled={unavailable || !dueDraft || dueConflict}>{t.save}</Button><Button type="button" variant="ghost" size="sm" disabled={busy} onClick={discardDue}>{t.cancel}</Button></div>
        {dueConflict && <p className="card-properties-error" role="alert">{t.dueConflict}</p>}
      </form>}
    </section>
    <section className="card-properties-section" data-property="hand">
      <div className="card-properties-heading"><h3>{t.hand}</h3></div>
      {handHolders.length ? <ul className="card-properties-hand">{handHolders.map(holder =>
        <li key={holder.id}><span>{holder.label}</span><span>{holder.slot === undefined ? t.noHandSlot : t.handSlot(holder.slot)}</span></li>
      )}</ul> : <p className="card-properties-value">{t.none}</p>}
    </section>
    <section className="card-properties-section" data-property="version">
      <div className="card-properties-heading"><h3>{t.version}</h3></div><p className="card-properties-value">{value.version ?? t.none}</p>
    </section>
    <section className="card-properties-section" data-property="tags" tabIndex={-1} aria-label={t.projectTags}>
      <div className="card-properties-heading"><h3>{t.projectTags}</h3>
        <Tooltip.Provider delayDuration={200}><Tooltip.Root><Tooltip.Trigger asChild>
          <button type="button" className="card-properties-info" aria-label={t.projectTagsInfo}><Info size={14} aria-hidden="true" /></button>
        </Tooltip.Trigger><Tooltip.Portal><Tooltip.Content className="card-properties-info-tip" side="top" align="start" sideOffset={6}>{t.projectTagsInfo}</Tooltip.Content></Tooltip.Portal></Tooltip.Root></Tooltip.Provider>
      </div>
      <TagPicker key={value.id} inline card={value} catalog={catalog} disabled={unavailable || editing} onEdit={onEdit} onOpenChange={setTagManagerOpen} />
    </section>
    {message && <p className="card-properties-error" role="alert">{message}</p>}
    {children}
  </section>;
}
