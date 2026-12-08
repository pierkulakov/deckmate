import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import {
  Activity, AlarmClock, Archive, ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Award, Axe,
  Banknote, Bell, Book, Bookmark, Box, Boxes, Briefcase, Brush, Bug, Calendar,
  Camera, Car, Check, CircleCheck, Clock, Cloud, Code, Compass, Copy, Cpu,
  Crown, Database, Droplet, Eye, File, FileText, Flag, Flame, Folder, Gamepad2,
  Gauge, Gem, Gift, Globe, Hammer, Heart, Hourglass, Image, ImagePlus, Inbox,
  Key, Layers, Lightbulb, Link, ListChecks, LoaderCircle, Lock, Map as MapIcon, MapPin, Medal,
  Megaphone, MessageCircle, Mic, Monitor, Moon, Music, Package, Paintbrush, Palette, Paperclip,
  Pencil, Play, Plug, Plus, Printer, Puzzle, Rocket, Route, Save, Scale,
  Scissors, Search, Send, Server, Settings, Shield, ShoppingBag, ShoppingCart, Shuffle, Skull,
  SlidersHorizontal, Smartphone, Snowflake, Sparkles, Speaker, Square, Star, Stethoscope, Sun, Swords,
  Table, Tag, Tags, Target, Terminal, ThumbsUp, Timer, Trash2, TreePine, Trophy,
  Truck, Umbrella, Upload, User, Users, Video, Volume2, Wrench, X, Zap,
  type LucideIcon,
} from 'lucide-react';
import type { CatalogCard, CatalogView } from '../../src/catalog-contracts.ts';
import { collectProjectTags, defaultTagColor, maxTagIconLength, sanitizeTagSvg, tagDecoration, validTagName, validateProjectTag, type ProjectTag, type TagDecoration } from '../../src/project-tags.ts';
import type { CatalogAction } from '../useCatalog.ts';
import { findTagEmojis } from '../tag-emoji.ts';
import { DialogCloseButton, DialogHeader } from './ui/dialog-header.tsx';
import { Button } from './ui/button.tsx';
import { HeldWhileClosing } from './ui/held-while-closing.tsx';
import { CardTags, TagBadge } from './CardTags.tsx';
import { defineText, textNow, useText } from '../i18n.ts';
import { navigateTabs } from '../tab-navigation.ts';
import { moveFocus } from '../focus.ts';
import { EmptyState } from './EmptyState.tsx';

const text = defineText({
  squareSvg: 'The SVG must be square: viewBox width and height must match.',
  findTag: 'Find a tag', tagPlaceholder: 'Find a tag…', projectTags: 'Project tags', configureTag: (name: string) => 'Configure tag: ' + name,
  emptyTags: 'No tags yet.', firstTags: 'Showing the first 100 tags. Refine your search.',
  tagNotSaved: 'The tag was not saved. See the error message in Decks and try again.', svgLimit: 'Choose an SVG up to 16 KB.',
  svgReadFailed: 'Could not read the SVG.', svgPrepareFailed: 'Could not prepare the SVG icon.', checkProperties: 'Check the tag properties.',
  tagExists: 'This tag already exists. Select it in the list to configure it.', appearanceSaved: 'Tag appearance saved.',
  tagCreated: 'Tag created. Assign it from the card’s tag list.', appearanceNotSaved: 'Appearance was not saved. Check the current version and try again.',
  configureTags: 'Configure tags', configure: 'Configure tag', newTag: 'New tag',
  description: 'Decoration and the tag card are shared across all cards in the project.', close: 'Close tags', allTags: 'All tags', name: 'Name',
  nameHelp: 'The name is kept so existing assignments stay in place.', tagColor: 'Tag color', color: (color: string) => 'Color ' + color,
  customColor: 'Custom tag color', icon: 'Icon', iconType: 'Icon type', emoji: 'Emoji', icons: 'Icons', customSvg: 'Custom SVG',
  decoration: 'Decoration', decorationNone: 'None', decorationColor: 'Color', iconColor: 'Icon color',
  decorationHelp: 'The marker accompanies the tag name. On card tiles, emoji and icons precede the title; colors appear in a dot.',
  pickEmoji: 'Choose an emoji.', pickIcon: 'Choose an icon or upload an SVG.',
  findEmoji: 'Find emoji', emojiPlaceholder: 'Find emoji: star…', emojiName: (emoji: string) => 'Emoji ' + emoji,
  findIcon: 'Find an icon', iconPlaceholder: 'Find an icon by name…', lucideIcons: 'Lucide icons', iconName: (name: string) => 'Icon ' + name,
  uploadSvg: 'Upload a square SVG',
  svgHelp: 'Up to 16 KB. The viewBox width and height must match. Simple vector shapes without scripts, styles or external links.',
  tagCard: 'Tag card', cardPlaceholder: 'Find a catalog card…', removeCard: 'Remove card', projectCards: 'Project cards', emptyCards: 'The project has no cards yet.',
  cardHelp: 'The card describes the tag in the catalog, for example a faction in a “Factions” deck; each tag has one card.',
  preview: 'Preview', tag: 'Tag', conflict: 'Tags changed in the files. Loading the current version replaces this draft.',
  tagRemoved: 'This tag is no longer in the registry. The draft cannot be saved.',
  newTagConflict: 'Tags changed in the files. This name is still available.',
  useCurrent: 'Use current version', keepNew: 'Keep new tag draft', cancel: 'Cancel', save: 'Save', create: 'Create tag',
  discardPrompt: 'This tag has unsaved changes.', continueEditing: 'Keep editing', discard: 'Discard changes',
  outsideRegistry: 'Outside registry', sharedTags: 'These tags are also visible to the team.',
  selected: (count: number) => `Selected: ${count}`, noSelected: 'No tags selected.',
  saving: 'Saving…', assigning: (name: string) => `Adding tag: ${name}`, removing: (name: string) => `Removing tag: ${name}`,
  presentOn: (count: number, total: number) => `On ${count} of ${total} cards`,
  hex: 'HEX', invalidHex: 'Enter a color in #RRGGBB format.',
}, {
  squareSvg: 'SVG должен быть квадратным: ширина и высота viewBox должны совпадать.',
  findTag: 'Найти тег', tagPlaceholder: 'Найти тег…', projectTags: 'Теги проекта', configureTag: (name: string) => 'Настроить тег: ' + name,
  emptyTags: 'Тегов пока нет.', firstTags: 'Показаны первые 100 тегов. Уточните поиск.',
  tagNotSaved: 'Тег не сохранён. Прочитайте сообщение об ошибке в Decks и повторите действие.', svgLimit: 'Выберите SVG до 16 КБ.',
  svgReadFailed: 'Не удалось прочитать SVG.', svgPrepareFailed: 'Не удалось подготовить SVG-иконку.', checkProperties: 'Проверьте свойства тега.',
  tagExists: 'Такой тег уже существует. Выберите его в списке для настройки.', appearanceSaved: 'Оформление тега сохранено.',
  tagCreated: 'Тег создан. Назначьте его в списке тегов карточки.', appearanceNotSaved: 'Оформление не сохранено. Проверьте актуальную версию и повторите.',
  configureTags: 'Настроить теги', configure: 'Настроить тег', newTag: 'Новый тег',
  description: 'Оформление и карточка тега общие для всех карточек проекта.', close: 'Закрыть теги', allTags: 'Все теги', name: 'Название',
  nameHelp: 'Название сохраняется, чтобы существующие назначения оставались на месте.', tagColor: 'Цвет тега', color: (color: string) => 'Цвет ' + color,
  customColor: 'Свой цвет тега', icon: 'Значок', iconType: 'Тип значка', emoji: 'Эмодзи', icons: 'Иконки', customSvg: 'Свой SVG',
  decoration: 'Оформление', decorationNone: 'Нет', decorationColor: 'Цвет', iconColor: 'Цвет значка',
  decorationHelp: 'Маркер стоит рядом с именем тега. На плитке эмодзи и значки — перед названием, цвет — точкой.',
  pickEmoji: 'Выберите эмодзи.', pickIcon: 'Выберите иконку или загрузите SVG.',
  findEmoji: 'Найти эмодзи', emojiPlaceholder: 'Найти эмодзи: star или звезда…', emojiName: (emoji: string) => 'Эмодзи ' + emoji,
  findIcon: 'Найти иконку', iconPlaceholder: 'Найти иконку по имени…', lucideIcons: 'Иконки Lucide', iconName: (name: string) => 'Иконка ' + name,
  uploadSvg: 'Загрузить квадратный SVG',
  svgHelp: 'До 16 КБ. Ширина и высота viewBox должны совпадать. Простые векторные фигуры без скриптов, стилей и внешних ссылок.',
  tagCard: 'Карточка тега', cardPlaceholder: 'Найти карточку каталога…', removeCard: 'Снять карточку', projectCards: 'Карточки проекта', emptyCards: 'В проекте пока нет карточек.',
  cardHelp: 'Карточка описывает тег в каталоге, например сторону в колоде «Фракции»; у тега она одна.',
  preview: 'Предпросмотр', tag: 'Тег', conflict: 'Теги изменились в файлах. Актуальная версия заменит черновик.',
  tagRemoved: 'Этого тега больше нет в реестре. Сохранить черновик нельзя.',
  newTagConflict: 'Теги изменились в файлах. Это название по-прежнему свободно.',
  useCurrent: 'Использовать актуальную версию', keepNew: 'Оставить черновик нового тега', cancel: 'Отмена', save: 'Сохранить', create: 'Создать тег',
  discardPrompt: 'У тега есть несохранённые изменения.', continueEditing: 'Продолжить правку', discard: 'Отменить изменения',
  outsideRegistry: 'Вне реестра', sharedTags: 'Эти теги тоже видны команде.',
  selected: (count: number) => `Выбрано: ${count}`, noSelected: 'Теги не выбраны.',
  saving: 'Запись…', assigning: (name: string) => `Добавление тега: ${name}`, removing: (name: string) => `Снятие тега: ${name}`,
  presentOn: (count: number, total: number) => `Есть у ${count} из ${total}`,
  hex: 'HEX', invalidHex: 'Введите цвет в формате #RRGGBB.',
});

type TagFeedbackKey = 'squareSvg' | 'tagNotSaved' | 'svgLimit' | 'svgReadFailed' | 'svgPrepareFailed' | 'checkProperties'
  | 'tagExists' | 'appearanceSaved' | 'tagCreated' | 'appearanceNotSaved' | 'pickEmoji' | 'pickIcon';
type TagFeedback = { key: TagFeedbackKey } | { message: string };

class TagSvgShapeError extends Error {}

function tagFailure(error: unknown, fallback: TagFeedbackKey): TagFeedback {
  if (error instanceof TagSvgShapeError) return { key: 'squareSvg' };
  return error instanceof Error ? { message: error.message } : { key: fallback };
}

const tagIcons = [
  ['Activity', Activity], ['Alarm Clock', AlarmClock], ['Archive', Archive], ['Arrow Down', ArrowDown], ['Arrow Left', ArrowLeft],
  ['Arrow Right', ArrowRight], ['Arrow Up', ArrowUp], ['Award', Award], ['Axe', Axe], ['Banknote', Banknote],
  ['Bell', Bell], ['Book', Book], ['Bookmark', Bookmark], ['Box', Box], ['Boxes', Boxes],
  ['Briefcase', Briefcase], ['Brush', Brush], ['Bug', Bug], ['Calendar', Calendar], ['Camera', Camera],
  ['Car', Car], ['Check', Check], ['Circle Check', CircleCheck], ['Clock', Clock], ['Cloud', Cloud],
  ['Code', Code], ['Compass', Compass], ['Copy', Copy], ['Cpu', Cpu], ['Crown', Crown],
  ['Database', Database], ['Droplet', Droplet], ['Eye', Eye], ['File', File], ['File Text', FileText],
  ['Flag', Flag], ['Flame', Flame], ['Folder', Folder], ['Gamepad 2', Gamepad2], ['Gauge', Gauge],
  ['Gem', Gem], ['Gift', Gift], ['Globe', Globe], ['Hammer', Hammer], ['Heart', Heart],
  ['Hourglass', Hourglass], ['Image', Image], ['Image Plus', ImagePlus], ['Inbox', Inbox], ['Key', Key],
  ['Layers', Layers], ['Lightbulb', Lightbulb], ['Link', Link], ['List Checks', ListChecks], ['Loader Circle', LoaderCircle],
  ['Lock', Lock], ['Map', MapIcon], ['Map Pin', MapPin], ['Medal', Medal], ['Megaphone', Megaphone],
  ['Message Circle', MessageCircle], ['Mic', Mic], ['Monitor', Monitor], ['Moon', Moon], ['Music', Music],
  ['Package', Package], ['Paintbrush', Paintbrush], ['Palette', Palette], ['Paperclip', Paperclip], ['Pencil', Pencil],
  ['Play', Play], ['Plug', Plug], ['Plus', Plus], ['Printer', Printer], ['Puzzle', Puzzle],
  ['Rocket', Rocket], ['Route', Route], ['Save', Save], ['Scale', Scale], ['Scissors', Scissors],
  ['Search', Search], ['Send', Send], ['Server', Server], ['Settings', Settings], ['Shield', Shield],
  ['Shopping Bag', ShoppingBag], ['Shopping Cart', ShoppingCart], ['Shuffle', Shuffle], ['Skull', Skull], ['Sliders Horizontal', SlidersHorizontal],
  ['Smartphone', Smartphone], ['Snowflake', Snowflake], ['Sparkles', Sparkles], ['Speaker', Speaker], ['Square', Square],
  ['Star', Star], ['Stethoscope', Stethoscope], ['Sun', Sun], ['Swords', Swords], ['Table', Table],
  ['Tag', Tag], ['Tags', Tags], ['Target', Target], ['Terminal', Terminal], ['Thumbs Up', ThumbsUp],
  ['Timer', Timer], ['Trash 2', Trash2], ['Tree Pine', TreePine], ['Trophy', Trophy], ['Truck', Truck],
  ['Umbrella', Umbrella], ['Upload', Upload], ['User', User], ['Users', Users], ['Video', Video],
  ['Volume 2', Volume2], ['Wrench', Wrench], ['X', X], ['Zap', Zap],
] as const;

type IconTab = 'icons' | 'svg';

function squareTagSvg(value: string) {
  const iconSvg = sanitizeTagSvg(value);
  const viewBox = /\bviewBox="([^"]+)"/u.exec(iconSvg);
  const parts = viewBox?.[1].trim().split(/[\s,]+/u).map(Number);
  if (!parts || parts.length !== 4 || parts[2] !== parts[3]) throw new TagSvgShapeError(textNow(text).squareSvg);
  return iconSvg;
}

const loadTagRenderer = () => import('react-dom/server');

async function lucideTagSvg(Icon: LucideIcon) {
  // 2026-11-10: SVG export is only needed after choosing an icon, not for displaying the board or tag list.
  const { renderToStaticMarkup } = await loadTagRenderer();
  const markup = renderToStaticMarkup(<Icon size={24} strokeWidth={2} />);
  // The sanitizer accepts geometry only; React/Lucide presentation attributes are not needed in the stored file.
  return squareTagSvg(markup.replace(/\s(?:class|aria-hidden)="[^"]*"/gu, ''));
}

type TagAssignment = { name: string; mode: 'add' | 'remove' };

export function TagSelectionList({ tags, definitions = [], selected, query, onQueryChange, onToggle, onConfigure, disabled = false, assignment,
  assignedCards, showSelected = false, autoFocus = true, inputId, choiceClassName = '' }: {
  tags: ProjectTag[]; definitions?: readonly ProjectTag[]; selected: readonly string[]; query: string; onQueryChange: (value: string) => void;
  onToggle?: (name: string) => void; onConfigure?: (tag: ProjectTag) => void; disabled?: boolean;
  assignment?: TagAssignment | null;
  assignedCards?: readonly { tags?: readonly string[] }[]; showSelected?: boolean; autoFocus?: boolean; inputId?: string; choiceClassName?: string;
}) {
  const t = useText(text);
  const activated = useRef<HTMLButtonElement | null>(null);
  useLayoutEffect(() => {
    // 2026-11-18: moving a checked row to a new position can drop native focus even when React keeps the node.
    const button = activated.current;
    if (button?.isConnected && !button.disabled && document.activeElement === document.body) moveFocus(button);
    if (!assignment) activated.current = null;
  }, [assignment, selected]);
  const definitionsByName = new Map(definitions.map(tag => [tag.name, tag]));
  const counts = new Map<string, number>();
  for (const card of assignedCards ?? []) for (const name of new Set(card.tags)) counts.set(name, (counts.get(name) ?? 0) + 1);
  const matching = tags.filter(tag => tag.name.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()))
    .sort((a, b) => Number(selected.includes(b.name)) - Number(selected.includes(a.name)) || a.name.localeCompare(b.name));
  const visible = matching.slice(0, 100);
  const assignmentStatus = assignment?.mode === 'add' ? t.assigning(assignment.name) : t.removing(assignment?.name ?? '');
  const groups = [
    { label: t.projectTags, tags: visible.filter(tag => definitionsByName.has(tag.name)) },
    { label: t.outsideRegistry, tags: visible.filter(tag => !definitionsByName.has(tag.name)) },
  ];
  return <div>
    <label className="tag-search control-well"><Search size={15} aria-hidden="true" /><span className="visually-hidden">{t.findTag}</span><input id={inputId} type="search" autoFocus={autoFocus} value={query} disabled={disabled} onChange={event => onQueryChange(event.target.value)} placeholder={t.tagPlaceholder} /></label>
    {showSelected && <div className="tag-selected-summary"><p className="tag-help">{t.selected(selected.length)}</p>
      {selected.length ? <CardTags tags={selected} definitions={definitions} /> : <p className="tag-help">{t.noSelected}</p>}
      <span className="visually-hidden" role="status">{assignment ? assignmentStatus : t.selected(selected.length)}</span>
    </div>}
    <div className="tag-choice-list" role="group" aria-label={t.allTags}>
      {groups.filter(group => group.tags.length).map(group => <div className="tag-choice-group" role="group" aria-label={group.label} key={group.label}>
        <p className="tag-choice-heading">{group.label}</p>
        {group.tags.map(tag => <div className="tag-choice-row" key={tag.name}>
          <button type="button" className={('tag-choice ' + choiceClassName).trim()} role={onConfigure ? undefined : 'checkbox'}
            aria-checked={onConfigure ? undefined : selected.includes(tag.name)}
            aria-label={onConfigure ? t.configureTag(tag.name) : tag.name} disabled={disabled && !assignment} aria-disabled={assignment ? true : undefined}
            onBlur={event => { if (event.relatedTarget && activated.current === event.currentTarget) activated.current = null; }}
            onClick={event => {
              if (disabled || assignment) return;
              if (onConfigure) onConfigure(tag);
              else {
                if (assignment !== undefined && document.activeElement === event.currentTarget) activated.current = event.currentTarget;
                onToggle?.(tag.name);
              }
            }}>
            {!onConfigure && <span className="tag-choice-check" aria-hidden="true" />}
            <TagBadge name={tag.name} definition={definitionsByName.get(tag.name)} />
            {onConfigure && <Pencil className="tag-choice-action" size={14} aria-hidden="true" />}
            {assignment?.name === tag.name && <span className="tag-choice-pending" aria-hidden="true">{t.saving}</span>}
          </button>
          {assignedCards && <span className="tag-choice-count">{t.presentOn(counts.get(tag.name) ?? 0, assignedCards.length)}</span>}
        </div>)}
        {group.label === t.outsideRegistry && <p className="tag-help">{t.sharedTags}</p>}
      </div>)}
      {!matching.length && (query.trim()
        ? <EmptyState variant="filtered" onReset={() => onQueryChange('')} />
        : <EmptyState message={t.emptyTags} />)}
    </div>
    {matching.length > 100 && <p className="tag-help">{t.firstTags}</p>}
  </div>;
}

interface TagDraft extends ProjectTag { hash: string; existing: boolean }
type DraftExit = 'list' | 'dialog';
const colors = ['#687e9c', '#cc5c65', '#c27d38', '#8c8d39', '#3b9573', '#3c8caa', '#677bc5', '#a56bad'];
const dotColors = colors.filter(color => color !== defaultTagColor);
const decorations: readonly TagDecoration[] = ['none', 'color', 'emoji', 'icon'];

export function TagPicker({ card, catalog, disabled, onEdit, onOpenChange, inline = false }: {
  card: CatalogCard; catalog: CatalogView; disabled: boolean;
  onEdit: (action: CatalogAction) => Promise<boolean>; onOpenChange?: (open: boolean) => void;
  inline?: boolean;
}) {
  const t = useText(text);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [cardQuery, setCardQuery] = useState('');
  const [emojiQuery, setEmojiQuery] = useState('');
  const [iconQuery, setIconQuery] = useState('');
  const [iconTab, setIconTab] = useState<IconTab>('icons');
  const [decoration, setDecoration] = useState<TagDecoration>('none');
  const [selectedIconName, setSelectedIconName] = useState('');
  const [draft, setDraft] = useState<TagDraft | null>(null);
  const [draftExit, setDraftExit] = useState<DraftExit | null>(null);
  const [hexDraft, setHexDraft] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [assignment, setAssignment] = useState<TagAssignment | null>(null);
  const [message, setMessage] = useState<TagFeedback | null>(null);
  const inFlight = useRef(false);
  const originalDraft = useRef<TagDraft | null>(null);
  const exitOpener = useRef<HTMLElement | null>(null);
  const continueButton = useRef<HTMLButtonElement>(null);
  const nameInput = useRef<HTMLInputElement>(null);
  useEffect(() => () => onOpenChange?.(false), [onOpenChange]);
  const inputId = useId();
  const cardInputId = useId();
  const iconPanelId = useId();
  const formId = useId();
  const tags = useMemo(() => collectProjectTags(catalog.cards, catalog.projectTags), [catalog.cards, catalog.projectTags]);
  const cardsById = useMemo(() => new Map(catalog.cards.map(item => [item.id, item])), [catalog.cards]);
  const current = catalog.cards.find(item => item.id === card.id) ?? card;
  const conflict = Boolean(draft && draft.hash !== (catalog.tagsHash ?? ''));
  const savedTag = conflict && draft ? catalog.projectTags?.find(tag => tag.name === draft.name.trim()) : undefined;
  const missingTagMessage = draft?.existing ? t.tagRemoved : t.newTagConflict;
  const original = originalDraft.current;
  const dirty = Boolean(draft && original && (draft.name !== original.name || draft.color !== original.color ||
    draft.emoji !== original.emoji || draft.iconSvg !== original.iconSvg || draft.cardId !== original.cardId ||
    decoration !== tagDecoration(original) || (hexDraft !== null && hexDraft !== original.color)));
  const invalidHex = hexDraft !== null && !/^#[0-9a-f]{6}$/iu.test(hexDraft);
  const unavailable = disabled || busy;
  const cardMatches = useMemo(() => {
    const needle = cardQuery.trim().toLocaleLowerCase('ru');
    if (!needle) return [];
    return catalog.cards.filter(item => !item.deleted && !item.archived && item.title.toLocaleLowerCase('ru').includes(needle)).slice(0, 8);
  }, [cardQuery, catalog.cards]);
  const linkedCard = draft?.cardId ? cardsById.get(draft.cardId) : undefined;
  const matchingEmojis = findTagEmojis(emojiQuery);
  const matchingIcons = tagIcons.filter(([name]) => name.toLocaleLowerCase().includes(iconQuery.trim().toLocaleLowerCase()));
  useLayoutEffect(() => {
    if (draftExit) moveFocus(continueButton.current);
    else if (exitOpener.current) {
      const opener = exitOpener.current;
      exitOpener.current = null;
      if (draft) moveFocus(opener.isConnected ? opener : nameInput.current);
    }
  }, [draftExit, draft]);

  function leaveEditor(target: DraftExit) {
    setDraft(null); setDraftExit(null); setMessage(null);
    if (target === 'dialog') { setOpen(false); onOpenChange?.(false); setCardQuery(''); }
  }

  function requestExit(target: DraftExit) {
    if (inFlight.current || busy || draftExit) return;
    if (!dirty) { leaveEditor(target); return; }
    const focused = document.activeElement;
    exitOpener.current = focused instanceof HTMLElement && focused.closest('.tag-picker-dialog') ? focused : nameInput.current;
    setDraftExit(target);
  }

  function keepEditing() {
    setDraftExit(null);
  }

  function changeOpen(next: boolean) {
    if (inFlight.current || busy || (!open && disabled)) return;
    if (!next) { requestExit('dialog'); return; }
    setOpen(true); onOpenChange?.(true); setDraft(null); setMessage(null); setCardQuery(''); setQuery('');
  }
  function configure(tag?: ProjectTag) {
    const next = { name: tag?.name ?? query.trim(), color: tag?.color ?? defaultTagColor,
      ...(tag?.emoji ? { emoji: tag.emoji } : {}), ...(tag?.iconSvg ? { iconSvg: tag.iconSvg } : {}), ...(tag?.cardId ? { cardId: tag.cardId } : {}),
      hash: catalog.tagsHash ?? '', existing: Boolean(tag && catalog.projectTags?.some(item => item.name === tag.name)) };
    originalDraft.current = next;
    setDraft(next);
    setDecoration(tag ? tagDecoration(tag) : 'none');
    setIconTab(tag?.iconSvg ? 'svg' : 'icons');
    setSelectedIconName('');
    setEmojiQuery(''); setIconQuery(''); setCardQuery(''); setHexDraft(null); setMessage(null);
  }
  async function toggle(name: string) {
    if (unavailable || inFlight.current) return;
    const mode = current.tags?.includes(name) ? 'remove' : 'add';
    inFlight.current = true; setBusy(true); setAssignment({ name, mode }); setMessage(null);
    try {
      const saved = await onEdit({ action: 'bulk-edit-cards', manifestHash: catalog.manifestHash, optionsHash: catalog.optionsHash ?? '',
        cards: [{ cardId: current.id, sourceHash: current.sourceHash }],
        change: { kind: 'tags', tags: [name], mode } });
      if (!saved) setMessage({ key: 'tagNotSaved' });
    } catch { setMessage({ key: 'tagNotSaved' }); }
    finally { inFlight.current = false; setBusy(false); setAssignment(null); }
  }
  async function chooseIcon(file?: File) {
    if (!file || unavailable || !draft || inFlight.current) return;
    if (file.size > maxTagIconLength) { setMessage({ key: 'svgLimit' }); return; }
    inFlight.current = true; setBusy(true); setMessage(null);
    try {
      const iconSvg = squareTagSvg(await file.text());
      setDraft(current => current ? { ...current, iconSvg, emoji: undefined } : current);
      setSelectedIconName('');
    } catch (error) { setMessage(tagFailure(error, 'svgReadFailed')); }
    finally { inFlight.current = false; setBusy(false); }
  }
  async function chooseLucideIcon(name: string, Icon: LucideIcon) {
    if (!draft || unavailable || inFlight.current) return;
    inFlight.current = true; setBusy(true); setMessage(null);
    try {
      const iconSvg = await lucideTagSvg(Icon);
      setDraft({ ...draft, iconSvg, emoji: undefined }); setSelectedIconName(name); setMessage(null);
    } catch (error) { setMessage(tagFailure(error, 'svgPrepareFailed')); }
    finally { inFlight.current = false; setBusy(false); }
  }
  function chooseDecoration(next: TagDecoration) {
    if (!draft || unavailable || next === decoration) return;
    // 2026-11-10: selecting icon decoration gives the local renderer a head start before an icon is chosen.
    if (next === 'icon') void loadTagRenderer().catch(() => {});
    setDecoration(next); setHexDraft(null); setMessage(null);
    if (next !== 'icon') setSelectedIconName('');
    // Keep one decoration at a time: switching clears the previous decoration's stored value.
    if (next === 'none') setDraft({ ...draft, color: defaultTagColor, emoji: undefined, iconSvg: undefined });
    else if (next === 'color') setDraft({ ...draft, color: draft.color === defaultTagColor ? dotColors[0] : draft.color, emoji: undefined, iconSvg: undefined });
    else if (next === 'emoji') setDraft({ ...draft, color: defaultTagColor, iconSvg: undefined });
    else { setDraft({ ...draft, emoji: undefined }); setIconTab(draft.iconSvg ? 'svg' : 'icons'); }
  }
  async function saveDefinition() {
    if (!draft || unavailable || draftExit || conflict || invalidHex || inFlight.current) return;
    if (decoration === 'emoji' && !draft.emoji) { setMessage({ key: 'pickEmoji' }); return; }
    if (decoration === 'icon' && !draft.iconSvg) { setMessage({ key: 'pickIcon' }); return; }
    let tag: ProjectTag;
    try { tag = validateProjectTag({ name: draft.name.trim(), color: draft.color,
      ...(draft.emoji ? { emoji: draft.emoji } : {}), ...(draft.iconSvg ? { iconSvg: draft.iconSvg } : {}), ...(draft.cardId ? { cardId: draft.cardId } : {}) }); }
    catch (error) { setMessage(tagFailure(error, 'checkProperties')); return; }
    if (!draft.existing && catalog.projectTags?.some(item => item.name === tag.name)) { setMessage({ key: 'tagExists' }); return; }
    inFlight.current = true; setBusy(true); setMessage(null);
    try {
      if (await onEdit({ action: 'save-project-tag', tag, tagsHash: draft.hash })) {
        setDraft(null); setQuery(tag.name); setMessage({ key: draft.existing ? 'appearanceSaved' : 'tagCreated' });
      } else setMessage({ key: 'appearanceNotSaved' });
    } catch { setMessage({ key: 'appearanceNotSaved' }); }
    finally { inFlight.current = false; setBusy(false); }
  }
  const selection = <TagSelectionList tags={tags} definitions={catalog.projectTags} selected={current.tags ?? []} query={query} onQueryChange={setQuery}
    onToggle={name => void toggle(name)} disabled={unavailable || open} assignment={assignment} showSelected autoFocus={false} choiceClassName="card-properties-tag-chip" />;
  let heading = t.configureTags;
  if (draft) heading = draft.existing ? t.configure : t.newTag;
  return <div className={'card-tag-control' + (inline ? ' is-inline' : '')}>
    {inline ? selection : <CardTags tags={current.tags} definitions={catalog.projectTags} cardsById={cardsById} />}
    <Dialog.Root open={open} onOpenChange={changeOpen}>
      <Dialog.Trigger asChild><Button type="button" variant="ghost" size="sm" className="card-tag-open" disabled={unavailable} title={t.configureTags}><Tags size={14} />{t.configureTags}</Button></Dialog.Trigger>
      <Dialog.Portal><Dialog.Overlay className="card-journey-overlay" /><HeldWhileClosing open={open}><Dialog.Content className="tag-picker-dialog dialog-panel" aria-busy={busy}
        onEscapeKeyDown={event => {
          if (busy || draftExit || dirty) event.preventDefault();
          if (draftExit) keepEditing();
          else if (dirty) requestExit('dialog');
        }} onPointerDownOutside={event => {
          if (busy || draftExit || dirty) event.preventDefault();
          if (dirty) requestExit('dialog');
        }}>
        <DialogHeader className="tag-picker-heading" title={heading} description={t.description}>
          <DialogCloseButton disabled={busy || Boolean(draftExit)} aria-label={t.close} onClick={() => requestExit('dialog')} />
        </DialogHeader>
        <div className="tag-picker-body dialog-body">
        {draft && <form id={formId} className="tag-editor" onSubmit={event => { event.preventDefault(); void saveDefinition(); }}>
           <Button type="button" variant="ghost" size="sm" disabled={busy || Boolean(draftExit)} onClick={() => requestExit('list')}><ArrowLeft size={14} />{t.allTags}</Button>
          <div className="tag-preview" aria-label={t.preview}><span className="tag-preview-label">{t.preview}</span><TagBadge name={draft.name || t.tag} definition={{ name: draft.name || t.tag, color: draft.color, emoji: draft.emoji, iconSvg: draft.iconSvg }} /></div>
           <fieldset disabled={unavailable || Boolean(draftExit)}>
             <label>{t.name}<input className="control-well" ref={nameInput} value={draft.name} maxLength={80} readOnly={draft.existing} onChange={event => setDraft({ ...draft, name: event.target.value })} required autoFocus={!draft.existing} /></label>
            {draft.existing && <p className="tag-help">{t.nameHelp}</p>}
            <section className="tag-icon-editor" aria-label={t.decoration}>
              <div className="tag-icon-heading"><span>{t.decoration}</span></div>
              <div className="tag-icon-tabs" role="radiogroup" aria-label={t.decoration}>
                {decorations.map(choice => <button type="button" role="radio" aria-checked={decoration === choice} className="tag-icon-tab" key={choice} tabIndex={decoration === choice ? 0 : -1} onClick={() => chooseDecoration(choice)}
                  onKeyDown={event => {
                    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
                    const index = event.key === 'Home' ? 0 : event.key === 'End' ? decorations.length - 1 : step === undefined ? -1 : (decorations.indexOf(choice) + step + decorations.length) % decorations.length;
                    if (index < 0) return;
                    event.preventDefault(); chooseDecoration(decorations[index]);
                    moveFocus(event.currentTarget.parentElement?.children[index] as HTMLElement | undefined);
                  }}>{{ none: t.decorationNone, color: t.decorationColor, emoji: t.emoji, icon: t.icon }[choice]}</button>)}
              </div>
              <p className="tag-help">{t.decorationHelp}</p>
              {(decoration === 'color' || decoration === 'icon') && <>
                <div className="tag-colors" role="group" aria-label={decoration === 'icon' ? t.iconColor : t.tagColor}>{(decoration === 'icon' ? colors : dotColors).map(color => <button type="button" key={color} className="tag-color-swatch" aria-label={t.color(color)} aria-pressed={draft.color.toLowerCase() === color} style={{ backgroundColor: color }} onClick={() => { setDraft({ ...draft, color }); setHexDraft(null); }}>{draft.color.toLowerCase() === color && <Check size={14} />}</button>)}<label className="tag-custom-color"><span className="visually-hidden">{t.customColor}</span><input type="color" value={draft.color} onChange={event => { setDraft({ ...draft, color: event.target.value }); setHexDraft(null); }} /></label></div>
                <label className="tag-hex">{t.hex}<input className="control-well" value={hexDraft ?? draft.color} spellCheck={false} maxLength={7} aria-invalid={invalidHex} aria-describedby={invalidHex ? formId + '-hex-error' : undefined}
                  onChange={event => { const color = event.target.value; setHexDraft(color); if (/^#[0-9a-f]{6}$/iu.test(color)) setDraft({ ...draft, color }); }} /></label>
                {invalidHex && <p id={formId + '-hex-error'} className="tag-help" role="alert">{t.invalidHex}</p>}
              </>}
              {decoration === 'emoji' && <div className="tag-icon-panel">
                <label className="tag-search control-well"><Search size={15} aria-hidden="true" /><span className="visually-hidden">{t.findEmoji}</span><input type="search" value={emojiQuery} onChange={event => setEmojiQuery(event.target.value)} placeholder={t.emojiPlaceholder} /></label>
                <div className="tag-symbol-grid" role="group" aria-label={t.emoji}>
                  {matchingEmojis.map(item => <button type="button" className="tag-symbol-choice" key={item.emoji} aria-label={t.emojiName(item.emoji)} aria-pressed={draft.emoji === item.emoji} title={item.keywords} onClick={() => { setDraft({ ...draft, emoji: item.emoji, iconSvg: undefined }); setMessage(null); }}>{item.emoji}</button>)}
                </div>
                {!matchingEmojis.length && <EmptyState variant="filtered" onReset={() => setEmojiQuery('')} />}
              </div>}
              {decoration === 'icon' && <>
                <div className="tag-icon-tabs" role="tablist" aria-label={t.iconType} onKeyDown={navigateTabs}>
                  {([['icons', t.icons], ['svg', t.customSvg]] as const).map(([tab, label]) => <button type="button" role="tab" id={iconPanelId + '-' + tab} aria-controls={iconPanelId + '-panel'} aria-selected={iconTab === tab} tabIndex={iconTab === tab ? 0 : -1} className="tag-icon-tab" key={tab} onClick={() => { setIconTab(tab); setMessage(null); }}>{label}</button>)}
                </div>
                <div className="tag-icon-panel" role="tabpanel" id={iconPanelId + '-panel'} aria-labelledby={iconPanelId + '-' + iconTab}>
                  {iconTab === 'icons' && <>
                <label className="tag-search control-well"><Search size={15} aria-hidden="true" /><span className="visually-hidden">{t.findIcon}</span><input type="search" value={iconQuery} onChange={event => setIconQuery(event.target.value)} placeholder={t.iconPlaceholder} /></label>
                    <div className="tag-symbol-grid" role="group" aria-label={t.lucideIcons}>
                      {matchingIcons.map(([name, Icon]) => <button type="button" className="tag-symbol-choice" key={name} aria-label={t.iconName(name)} aria-pressed={Boolean(draft.iconSvg) && selectedIconName === name} title={name} onClick={() => chooseLucideIcon(name, Icon)}><Icon size={20} /></button>)}
                    </div>
                    {!matchingIcons.length && <EmptyState variant="filtered" onReset={() => setIconQuery('')} />}
                  </>}
                  {iconTab === 'svg' && <>
                    <div className="tag-icon-upload"><label htmlFor={inputId}><ImagePlus size={15} />{t.uploadSvg}</label><input id={inputId} type="file" accept="image/svg+xml,.svg" onChange={event => { void chooseIcon(event.target.files?.[0]); event.target.value = ''; }} /></div>
                    <p className="tag-help">{t.svgHelp}</p>
                  </>}
                </div>
              </>}
            </section>
            <div className="tag-card-link">
              <label htmlFor={cardInputId}><Search size={15} />{t.tagCard}</label>
              <input className="control-well" id={cardInputId} type="search" value={cardQuery} placeholder={t.cardPlaceholder} disabled={unavailable}
                onChange={event => setCardQuery(event.target.value)} />
              {linkedCard && <div className="tag-card-selected"><span className="tag-card-selected-title">{linkedCard.title}</span><Button type="button" variant="ghost" size="sm" disabled={busy} onClick={() => setDraft({ ...draft, cardId: undefined })}>{t.removeCard}</Button></div>}
              {cardMatches.length > 0 && <div className="tag-card-results" role="listbox" aria-label={t.projectCards}>
                {cardMatches.map(item => <button type="button" key={item.id} role="option" aria-selected={draft.cardId === item.id} className="tag-card-result" disabled={busy}
                  onClick={() => { setDraft({ ...draft, cardId: item.id }); setCardQuery(''); }}>
                  <span>{item.version && <small>{item.version} </small>}{item.title}</span>{draft.cardId === item.id && <Check size={13} />}
                </button>)}
              </div>}
              {cardQuery.trim() && cardMatches.length === 0 && <EmptyState variant="filtered" onReset={() => setCardQuery('')} />}
              {!cardQuery.trim() && !catalog.cards.some(item => !item.deleted && !item.archived) && <EmptyState message={t.emptyCards} />}
              <p className="tag-help">{t.cardHelp}</p>
            </div>
          </fieldset>
        </form>}
        {!draft && <><TagSelectionList tags={tags} definitions={catalog.projectTags} selected={[]} query={query} onQueryChange={setQuery} onConfigure={configure} disabled={unavailable} />
          <Button type="button" variant="ghost" size="sm" className="tag-create" disabled={unavailable} onClick={() => configure()}><Plus size={15} />{t.create}{validTagName(query.trim()) && !tags.some(tag => tag.name === query.trim()) ? ' «' + query.trim() + '»' : ''}</Button>
        </>}
        {message && <p className="tag-feedback" role="status">{'key' in message ? t[message.key] : message.message}</p>}
        </div>
         {draft && <footer className="tag-editor-actions dialog-foot">
           {draftExit ? <><p className="tag-editor-notice" role="alert">{t.discardPrompt}</p>
             <Button ref={continueButton} type="button" variant="outline" onClick={keepEditing}>{t.continueEditing}</Button>
             <Button type="button" className="destructive" onClick={() => leaveEditor(draftExit)}>{t.discard}</Button></>
           : <>{conflict && <>
             <p className="tag-editor-notice" role="alert">{savedTag ? t.conflict : missingTagMessage}</p>
             {savedTag && <Button type="button" variant="outline" size="sm" disabled={unavailable} onClick={() => { configure(savedTag); moveFocus(nameInput.current); }}>{t.useCurrent}</Button>}
             {!savedTag && !draft.existing && <Button type="button" variant="outline" size="sm" disabled={unavailable} onClick={() => {
               setDraft({ ...draft, hash: catalog.tagsHash ?? '' }); setMessage(null); moveFocus(nameInput.current);
             }}>{t.keepNew}</Button>}
           </>}
             <Button type="button" variant="ghost" disabled={busy} onClick={() => requestExit('list')}>{t.cancel}</Button>
             <Button type="submit" form={formId} disabled={unavailable || conflict || invalidHex || !validTagName(draft.name.trim())}>{busy && <LoaderCircle size={14} className="spin" />}{draft.existing ? t.save : t.create}</Button></>}
         </footer>}
      </Dialog.Content></HeldWhileClosing></Dialog.Portal>
    </Dialog.Root>
    {inline && !open && message && <p className="tag-feedback" role="status">{'key' in message ? t[message.key] : message.message}</p>}
  </div>;
}
