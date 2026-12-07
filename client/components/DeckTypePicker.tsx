import { useEffect, useId, useMemo, useRef, useState } from 'react';
import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import { BookOpen, Crown, LayoutGrid, ListChecks, LoaderCircle, TriangleAlert, type LucideIcon } from 'lucide-react';
import { deckAcceptsCard, type CatalogCard, type CatalogDeck, type CatalogJourney, type DeckKind } from '../../src/catalog-contracts.ts';
import { deckTypeChangeIssue } from '../../src/deck-type-policy.ts';
import { Button } from './ui/button.tsx';
import { HeldWhileClosing } from './ui/held-while-closing.tsx';
import '../deck-type-picker.css';
import { defineText, textNow, useLang, useText } from '../i18n.ts';

const text = defineText({
  asset: 'Asset Deck', task: 'Task Deck', knowledge: 'Knowledge', mixed: 'Mixed Deck',
  assetAccepts: 'Accepts Hero Cards', taskAccepts: 'Accepts Task Cards', knowledgeAccepts: 'Accepts Doc Cards', mixedAccepts: 'Accepts Hero, Task and Doc Cards',
  assetDescription: 'Hero Cards for the core parts of the project: characters, levels, features. Holds Journey templates that create repeatable Sub Cards.',
  taskDescription: 'Implementation work that brings Assets to life. One deck per discipline gives each team a focused backlog; Journey steps can target it.',
  knowledgeDescription: 'Standalone reference material: wikis, handbooks, meeting notes. Doc Cards stay documents without a task state.',
  mixedDescription: 'A flexible deck for any card kind, for workflows the Asset / Task split does not fit. Can hold Journeys and receive their steps.',
  sandboxOnly: 'This catalog is read-only.',
  catalogChanged: 'The catalog changed. Close and reopen the type picker.', saveFailed: 'Could not save the deck type.',
  notSaved: 'The type was not saved. Reopen the picker and try again.',
  saving: (label: string) => 'Saving type ' + label + '…', pending: 'The catalog is saving another change. Type selection will be available afterward.',
  type: (label: string) => 'Deck type: ' + label, change: ' · change', heading: 'Set deck type',
  why: 'Why unavailable?', hide: 'Hide details',
  examples: (names: string, rest: string) => 'For example: ' + names + rest + '.',
  remaining: (count: number) => ' and ' + new Intl.NumberFormat('en-US').format(count) + ' more',
  trash: ' · Trash', archive: ' · Archive',
}, {
  asset: 'Колода Asset', task: 'Колода Task', knowledge: 'Knowledge', mixed: 'Колода Mixed',
  assetAccepts: 'Принимает Hero Cards', taskAccepts: 'Принимает Task Cards', knowledgeAccepts: 'Принимает Doc Cards', mixedAccepts: 'Принимает Hero, Task и Doc Cards',
  assetDescription: 'Hero Cards для ключевых частей проекта: персонажи, уровни, фичи. Хранит шаблоны Journey, из которых создаются повторяемые Sub Cards.',
  taskDescription: 'Работа, которая воплощает Asset. Колода на направление даёт команде сфокусированный бэклог; шаги Journey могут приходить сюда.',
  knowledgeDescription: 'Самостоятельные справочные материалы: вики, руководства, заметки встреч. Doc Cards остаются документами без состояния задачи.',
  mixedDescription: 'Гибкая колода для любых карточек — для процессов, где деления Asset / Task мало. Может хранить Journey и принимать их шаги.',
  sandboxOnly: 'Этот каталог доступен только для чтения.',
  catalogChanged: 'Каталог изменился. Закройте и снова откройте выбор типа.', saveFailed: 'Не удалось сохранить тип колоды.',
  notSaved: 'Тип не сохранён. Снова откройте выбор типа и повторите попытку.',
  saving: (label: string) => 'Сохраняем тип ' + label + '…', pending: 'Каталог сохраняет другое изменение. Выбор станет доступен после него.',
  type: (label: string) => 'Тип колоды: ' + label, change: ' · изменить', heading: 'Выбрать тип колоды',
  why: 'Почему недоступно?', hide: 'Скрыть подробности',
  examples: (names: string, rest: string) => 'Например: ' + names + rest + '.',
  remaining: (count: number) => ' и ещё ' + new Intl.NumberFormat('ru-RU').format(count),
  trash: ' · корзина', archive: ' · архив',
});

interface DeckTypeOption {
  kind: DeckKind;
  label: string;
  Icon: LucideIcon;
  description: string;
  accepts: string;
}

type DeckTypeError = { key: 'catalogChanged' | 'saveFailed' | 'notSaved' } | { message: string };

// Deck type tiles show accepted card kinds using the same rules as deckAcceptsCard.
function deckTypeOptions(t: typeof text.en): Record<DeckKind, DeckTypeOption> {
  return {
    asset: { kind: 'asset', label: t.asset, Icon: Crown, accepts: t.assetAccepts, description: t.assetDescription },
    task: { kind: 'task', label: t.task, Icon: ListChecks, accepts: t.taskAccepts, description: t.taskDescription },
    knowledge: { kind: 'knowledge', label: t.knowledge, Icon: BookOpen, accepts: t.knowledgeAccepts, description: t.knowledgeDescription },
    mixed: { kind: 'mixed', label: t.mixed, Icon: LayoutGrid, accepts: t.mixedAccepts, description: t.mixedDescription },
  };
}
const deckTypeOrder: DeckKind[] = ['asset', 'task', 'knowledge', 'mixed'];

interface DeckTypePickerProps {
  deck: CatalogDeck;
  cards: CatalogCard[];
  journeys: CatalogJourney[];
  pending: boolean;
  writable: boolean;
  manifestHash: string;
  onChange: (kind: DeckKind, manifestHash: string) => Promise<boolean>;
}

/** Header control that shows the saved Deck Type and changes it only through onChange. */
export function DeckTypePicker({ deck, cards, journeys, pending, writable, manifestHash, onChange }: DeckTypePickerProps) {
  const t = useText(text);
  const lang = useLang();
  const options = deckTypeOptions(t);
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState<DeckKind | null>(null);
  const [error, setError] = useState<DeckTypeError | null>(null);
  const [details, setDetails] = useState<DeckKind | null>(null);
  const [shownDeck, setShownDeck] = useState({ id: deck.id, kind: deck.kind });
  const request = useRef(0);
  const baselineHash = useRef(manifestHash);
  const headingId = useId();
  const current = options[deck.kind];

  // Another deck or a refreshed type makes the open picker's message and any in-flight answer stale.
  if (shownDeck.id !== deck.id || shownDeck.kind !== deck.kind) {
    if (shownDeck.id !== deck.id) { setOpen(false); setSaving(null); }
    setShownDeck({ id: deck.id, kind: deck.kind });
    setError(null);
    setDetails(null);
  }
  useEffect(() => () => { request.current += 1; }, [deck.id]);

  const issues = useMemo(() => new Map(deckTypeOrder.map((kind): [DeckKind, string | null] => [kind,
    kind === deck.kind ? null : deckTypeChangeIssue(deck.id, kind, cards, journeys, lang)])), [deck.id, deck.kind, cards, journeys, lang]);
  let errorMessage = '';
  if (error && 'key' in error) errorMessage = t[error.key];
  else if (error) errorMessage = error.message;

  function changeOpen(next: boolean) {
    // The answer of a running save must land in the open picker.
    if (!next && saving) return;
    if (next) baselineHash.current = manifestHash;
    setOpen(next);
    setError(null);
    setDetails(null);
  }

  async function choose(option: DeckTypeOption) {
    if (saving || pending) return;
    if (option.kind === deck.kind) { setOpen(false); return; }
    if (!writable || issues.get(option.kind)) return;
    if (baselineHash.current !== manifestHash) { setError({ key: 'catalogChanged' }); return; }
    request.current += 1;
    const requestId = request.current;
    setSaving(option.kind);
    setError(null);
    let saved = false;
    let failure: DeckTypeError | null = null;
    try { saved = await onChange(option.kind, baselineHash.current); }
    catch (reason) { failure = reason instanceof Error && reason.message ? { message: reason.message } : { key: 'saveFailed' }; }
    if (requestId !== request.current) return;
    setSaving(null);
    if (saved) { setOpen(false); return; }
    setError(failure ?? { key: 'notSaved' });
  }

  let status = '';
  if (saving) status = t.saving(options[saving].label);
  else if (pending && open) status = t.pending;

  return <DropdownMenu.Root open={open} onOpenChange={changeOpen}>
    <DropdownMenu.Trigger asChild>
      <Button type="button" variant="ghost" size="icon" className="deck-type-trigger" disabled={pending && !open}
        aria-label={t.type(current.label)} title={t.type(current.label) + (writable ? t.change : '')}>
        <current.Icon size={16} aria-hidden="true" />
      </Button>
    </DropdownMenu.Trigger>
    <DropdownMenu.Portal><HeldWhileClosing open={open}>
      <DropdownMenu.Content className="deck-type-menu dialog-panel" align="start" sideOffset={8} collisionPadding={12} aria-labelledby={headingId} aria-busy={saving !== null}
        onEscapeKeyDown={event => { if (saving) event.preventDefault(); }}>
        <DropdownMenu.Label id={headingId} className="deck-type-heading dialog-head dialog-title">{t.heading}</DropdownMenu.Label>
        <p className="deck-type-current">{t.type(current.label)}</p>
        {!writable && <p className="deck-type-note">{t.sandboxOnly}</p>}
        <DropdownMenu.RadioGroup className="deck-type-options" value={deck.kind}>
          {deckTypeOrder.map(kind => <DeckTypeTile key={kind} option={options[kind]} deckId={deck.id} cards={cards}
            issue={issues.get(kind) ?? null} saving={saving === kind}
            expanded={details === kind} onDetails={() => { setDetails(details === kind ? null : kind); setError(null); }}
            disabled={pending || saving !== null || (!issues.get(kind) && !writable && kind !== deck.kind)}
            onChoose={() => void choose(options[kind])} />)}
        </DropdownMenu.RadioGroup>
        <p className="deck-type-status" role="status">{status}</p>
        {error && <p className="deck-type-error" role="alert">{errorMessage}</p>}
      </DropdownMenu.Content>
    </HeldWhileClosing></DropdownMenu.Portal>
  </DropdownMenu.Root>;
}

function DeckTypeTile({ option, deckId, cards, issue, saving, disabled, expanded, onDetails, onChoose }: {
  option: DeckTypeOption; deckId: string; cards: CatalogCard[]; issue: string | null; saving: boolean; disabled: boolean;
  expanded: boolean; onDetails: () => void; onChoose: () => void;
}) {
  const t = useText(text);
  const id = useId();
  const tile = useRef<HTMLDivElement>(null);
  useEffect(() => { if (expanded) tile.current?.scrollIntoView({ block: 'nearest' }); }, [expanded]);
  const content = <>
    <span className="deck-type-option-heading">
      <span id={id + '-title'} className="deck-type-option-title">{option.label}<option.Icon size={16} aria-hidden="true" /></span>
      {!issue && <span className="deck-type-radio" aria-hidden="true">{saving && <LoaderCircle size={13} className="spin" />}</span>}
    </span>
    <span id={id + '-description'} className="visually-hidden">{option.description}</span>
    <span id={id + '-accepts'} className="deck-type-option-accepts">{option.accepts}</span>
  </>;
  const describedBy = `${id}-description ${id}-accepts`;
  if (!issue) return <DropdownMenu.RadioItem value={option.kind} textValue={option.label} className="deck-type-option" disabled={disabled}
    aria-labelledby={id + '-title'} aria-describedby={describedBy} onSelect={event => { event.preventDefault(); onChoose(); }}>{content}</DropdownMenu.RadioItem>;
  // 2026-11-18: an incompatible type offers a disclosure instead of a selection action. Radix keeps its menu focus on that item.
  return <DropdownMenu.Item ref={tile} className="deck-type-option is-blocked" textValue={option.label} disabled={disabled}
    aria-labelledby={`${id}-title ${id}-why`} aria-describedby={expanded ? `${describedBy} ${id}-reason` : describedBy}
    aria-expanded={expanded} aria-controls={expanded ? id + '-reason' : undefined} onSelect={event => { event.preventDefault(); onDetails(); }}>
    {content}<span id={id + '-why'} className="deck-type-option-issue"><TriangleAlert size={13} aria-hidden="true" />{expanded ? t.hide : t.why}</span>
    {expanded && <span id={id + '-reason'} className="deck-type-error deck-type-reason">{issue} {incompatibleExamples(deckId, option.kind, cards)}</span>}
  </DropdownMenu.Item>;
}

/** Names up to three cards that block the type, marking inactive ones; the count itself comes from the shared policy. */
function incompatibleExamples(deckId: string, kind: DeckKind, cards: CatalogCard[]): string {
  const t = textNow(text);
  const blocked = cards.filter(card => card.deckId === deckId && !deckAcceptsCard(kind, card.kind));
  if (blocked.length === 0) return '';
  const names = blocked.slice(0, 3).map(card => '«' + card.title + '»' + cardPlace(card));
  const rest = blocked.length > 3 ? t.remaining(blocked.length - 3) : '';
  return t.examples(names.join(', '), rest);
}

function cardPlace(card: CatalogCard): string {
  const t = textNow(text);
  if (card.deleted) return t.trash;
  if (card.archived) return t.archive;
  return '';
}
