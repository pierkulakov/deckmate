import { readStoredValue } from '../storage.ts';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import { CaptureUpdateAction, Excalidraw, convertToExcalidrawElements, restore, serializeAsJSON } from '@excalidraw/excalidraw';
import type { AppState, ExcalidrawImperativeAPI, ExcalidrawProps } from '@excalidraw/excalidraw/types';
import type { ExcalidrawEmbeddableElement } from '@excalidraw/excalidraw/element/types';
import '@excalidraw/excalidraw/index.css';
import { ArrowUpRight, Check, Clapperboard, Copy, Gauge, Link2, MoreHorizontal, PencilLine, Plus, Save, Search, Type } from 'lucide-react';
import { BOARD_ACCESS_KEY, boardAccesses, boardCardIdOf, boardCustomValue, isBoardProtocolLink } from '../../src/board-contracts.ts';
import type { BoardAccess, BoardDocument, BoardScene, BoardSmartQuery, BoardSummary } from '../../src/board-contracts.ts';
import type { CatalogCard } from '../../src/catalog-contracts.ts';
import type { WorkspaceSnapshot } from '../../src/workspace-contracts.ts';
import { boardColumns } from '../../src/catalog-contracts.ts';
import { SMART_DONE_STATE } from '../../src/board-smart.ts';
import { defineText, englishPlural, locale, russianPlural, textNow, useLang, useText, type Lang } from '../i18n.ts';
import { kindLabel, stateLabel } from '../locales/common.ts';
import { useCatalog } from '../useCatalog.ts';
import { useInitialSection, type InitialReady } from '../opening-ready.ts';
import { emitSignal } from '../onboarding/signals.ts';
import type { ShortcutScreen } from '../keyboard-shortcuts.ts';
import { ShortcutsHelp } from './ShortcutsHelp.tsx';
import { ConfirmStrip } from './ConfirmStrip.tsx';
import { useMenuHandoff } from '../useMenuHandoff.ts';
import { moveFocus } from '../focus.ts';
import { Button } from './ui/button.tsx';
import { CardTags } from './CardTags.tsx';
import { CardFaceStatus, cardFaceStatus } from './CardIndicators.tsx';
import { buildCatalogLookups } from '../catalog-lookups.ts';
import { EmptyState } from './EmptyState.tsx';
import { LoadingState } from './LoadingState.tsx';
import { shortReference } from '../../src/references.ts';
import { CatalogReferenceLink } from './JourneyPanel.tsx';
import VisionCardNode, { visionCardSize, visionCardViewOf, visionCardViewOptions } from './VisionCardNode.tsx';
import VisionSmartNode, { visionSmartSize } from './VisionSmartNode.tsx';
import { fitVisionContent, fitVisionOnOpen, resetVisionZoom } from '../vision-viewport.ts';
import { desktopBoard } from '../desktop-bridge.ts';
import { deferredVisionScene, sanitizeVisionScene, type VisionSceneInput } from '../vision-scene.ts';
import { useVisionLayers } from '../useVisionLayers.ts';
import { ReservedGroup, ReservedText } from '../ReservedText.tsx';
import { BoardSceneSafetyError, boardImageMimeTypes, boardSafetyText, boardVideoAddress, isSafeBoardEmbed, isSafeBoardImage, isSafeBoardLink, maximumBoardBytes, maximumBoardImageBytes, sanitizeBoardScene, type BoardSafetyIssue } from '../../src/board-scene-safety.ts';
import '../vision.css';

const maxBoardTitleLength = 120;
function boardCopyTitle(title: string, suffix: string): string {
  const limit = maxBoardTitleLength - suffix.length;
  // 2026-11-18: reserve the copy marker within the file's UTF-16 limit without splitting a character in the name.
  const end = new Intl.Segmenter().segment(title).containing(limit)?.index ?? title.length;
  return title.slice(0, end).trimEnd() + suffix;
}

const text = defineText({
  newScheme: 'New board',
  agent: 'agent',
  human: 'person',
  editable: 'Editable',
  readonly: 'Read only',
  locked: 'Locked',
  editableHint: 'Anyone with access can edit (default).',
  readonlyHint: 'Editing is disabled; you can switch back here.',
  lockedHint: 'Editing is disabled for everyone; only editing the board file can unlock it.',
  openFailed: 'Could not open the board.',
  loadingBoard: 'Opening board…',
  chooseBoard: 'Choose a saved board',
  saveFailed: 'Could not save the board.',
  retry: 'Retry',
  restoreFailed: 'Could not restore the board. It has not been replaced with an empty board.',
  notResponding: 'Deckmate is not responding. Check that it is running, then try again.',
  notSavedOffline: 'Not saved: Deckmate is not responding. Check that it is running, then try again.',
  copyTitle: (title: string) => boardCopyTitle(title, ' — copy'),
  noDecksForSmart: 'The project has no decks for Smart Node.',
  youtubeError: 'Video nodes support YouTube links (https://youtube.com/… or https://youtu.be/…).',
  saveBeforeCard: 'Save or discard the board edits before opening the card.',
  board: 'Vision board',
  boardAccess: 'Board access',
  schemeTitle: 'Board title',
  overview: 'Overview',
  actualSize: 'Zoom to 100%',
  toSelection: 'To selection',
  viewport: 'Board navigation',
  dirty: 'Unsaved changes',
  saved: 'Saved',
  newBoard: 'New board',
  save: 'Save',
  copy: 'Save a copy',
  discard: 'Discard changes',
  discardQuestion: 'Discard all unsaved changes to this board?',
  keepEditing: 'Keep editing',
  lockQuestion: (name: string) => `Save and lock “${name}” for everyone? Only editing the board file can unlock it.`,
  keepAccess: 'Keep current access',
  lockBoard: 'Lock board',
  stale: 'The board file was updated externally. Your drawing is preserved in the editor.',
  loadNewVersion: 'Load new version',
  openedAs: (access: string) => `The board is open as ${access}. Editing is unavailable.`,
  switchEditable: ' Switch access to Editable through the “…” menu.',
  cardsOnBoard: 'Cards on the board',
  cardLinksDescription: 'Links open the source cards. Arrows on the board show connections in your diagram.',
  findCard: 'Find a card…',
  addCard: 'Add card',
  findCardForBoard: 'Find a card for the board',
  noMatches: 'No matches.',
  noCards: 'The project has no cards yet.',
  cardNotFound: 'Card not found',
  emptyLinked: 'Find a card and click + to add it to the board.',
  emptyLinkedReadOnly: 'No cards are linked to this board yet.',
  smartNode: 'Smart Node',
  smartDescription: (done: string) => `A “${done} / total” bar for a deck; recalculated on every catalog update.`,
  nodeDeck: 'Smart Node deck',
  nodeState: 'Smart Node state filter',
  allStates: 'All states',
  noDecks: 'No decks',
  addNode: 'Add node',
  youtubeTitle: 'YouTube video',
  youtubeDescription: 'A YouTube link creates a video node; pasting a link directly onto the board works the same way.',
  desktopVideo: 'Videos do not play in the app. Add the video as a link and open it in your browser.',
  addVideoLink: 'Add as link',
  openInBrowser: 'Open in browser',
  youtubeLink: 'YouTube link',
  add: 'Add',
  selected: 'Selected',
  view: 'View',
  nodes: (count: number) => `(${new Intl.NumberFormat(locale('en')).format(count)} ${englishPlural(count, 'node', 'nodes')})`,
  cardNodeView: 'Card node view',
  mixed: 'Mixed',
  imageCaption: 'Image caption',
  ok: 'OK',
  captionNote: 'The caption is text below the image and moves with it. Double-click the text on the board to edit it.',
  textRefs: 'References in text',
  textRefHint: 'In text nodes, use $c-… for a card, $$Name for a deck and @name for a member.',
  deckNotFound: 'Deck not found',
  memberNotFound: 'Member not found',
  noTextRefs: 'There are no references in text nodes yet.',
  importFailed: 'Could not import the drawing. Use an Excalidraw scene, library, PNG, JPEG or WebP image.',
}, {
  newScheme: 'Новая доска',
  agent: 'агент',
  human: 'человек',
  editable: 'Можно править',
  readonly: 'Только чтение',
  locked: 'Заблокировано',
  editableHint: 'Каждый с доступом может править (по умолчанию).',
  readonlyHint: 'Правка закрыта; переключить обратно можно здесь.',
  lockedHint: 'Правка закрыта для всех; снять — только правкой файла доски.',
  openFailed: 'Не удалось открыть доску.',
  loadingBoard: 'Открываем доску…',
  chooseBoard: 'Выберите сохранённую доску',
  saveFailed: 'Не удалось сохранить доску.',
  retry: 'Повторить',
  restoreFailed: 'Не удалось восстановить доску. Она не заменена пустой доской.',
  notResponding: 'Deckmate не отвечает. Проверьте, что он запущен, и повторите.',
  notSavedOffline: 'Не сохранено: Deckmate не отвечает. Проверьте, что он запущен, и повторите.',
  copyTitle: (title: string) => boardCopyTitle(title, ' — копия'),
  noDecksForSmart: 'В проекте нет колод для умного узла.',
  youtubeError: 'Видеоузлы поддерживают ссылки YouTube (https://youtube.com/… или https://youtu.be/…).',
  saveBeforeCard: 'Сохраните или отмените правки доски перед открытием карточки.',
  board: 'Доска Vision',
  boardAccess: 'Доступ к доске',
  schemeTitle: 'Название доски',
  overview: 'Обзор',
  actualSize: 'Масштаб 100%',
  toSelection: 'К выбранному',
  viewport: 'Навигация по доске',
  dirty: 'Есть изменения',
  saved: 'Сохранено',
  newBoard: 'Новая доска',
  save: 'Сохранить',
  copy: 'Сохранить копию',
  discard: 'Отбросить правки',
  discardQuestion: 'Отбросить все несохранённые изменения на доске?',
  keepEditing: 'Продолжить правку',
  lockQuestion: (name: string) => `Сохранить и заблокировать доску «${name}» для всех? Снять блокировку можно только в файле доски.`,
  keepAccess: 'Оставить доступ',
  lockBoard: 'Заблокировать доску',
  stale: 'Файл доски обновлён извне. Ваш рисунок сохранён в редакторе.',
  loadNewVersion: 'Загрузить новую версию',
  openedAs: (access: string) => `Доска открыта как ${access}. Правка недоступна.`,
  switchEditable: ' Выберите доступ «Можно править» через меню «…».',
  cardsOnBoard: 'Карточки на доске',
  cardLinksDescription: 'Ссылки ведут к исходным карточкам. Стрелки на доске показывают связи.',
  findCard: 'Найти карточку…',
  addCard: 'Добавить карточку',
  findCardForBoard: 'Найти карточку для доски',
  noMatches: 'Совпадений нет.',
  noCards: 'В проекте пока нет карточек.',
  cardNotFound: 'Карточка не найдена',
  emptyLinked: 'Найдите карточку и нажмите +, чтобы добавить её на доску.',
  emptyLinkedReadOnly: 'К этой доске пока не привязаны карточки.',
  smartNode: 'Умный узел',
  smartDescription: (done: string) => `Полоса «${done} / всего» по колоде; пересчитывается при каждом обновлении каталога.`,
  nodeDeck: 'Колода умного узла',
  nodeState: 'Фильтр по состоянию для умного узла',
  allStates: 'Все состояния',
  noDecks: 'Нет колод',
  addNode: 'Добавить узел',
  youtubeTitle: 'Видео YouTube',
  youtubeDescription: 'Ссылка YouTube создаёт видеоузел; вставка ссылки прямо на доску работает так же.',
  desktopVideo: 'В приложении видео не проигрывается. Добавьте его как ссылку и откройте в браузере.',
  addVideoLink: 'Добавить как ссылку',
  openInBrowser: 'Открыть в браузере',
  youtubeLink: 'Ссылка YouTube',
  add: 'Добавить',
  selected: 'Выделено',
  view: 'Вид',
  nodes: (count: number) => `(${new Intl.NumberFormat(locale('ru')).format(count)} ${russianPlural(count, 'узел', 'узла', 'узлов')})`,
  cardNodeView: 'Вид карточного узла',
  mixed: 'Разные',
  imageCaption: 'Подпись изображения',
  ok: 'ОК',
  captionNote: 'Подпись — текст под картинкой, двигается вместе с ней. Текст меняют двойным кликом на доске.',
  textRefs: 'Ссылки в тексте',
  textRefHint: 'В текстовом узле укажите $c-… для карточки, $$Название для колоды и @имя для участника.',
  deckNotFound: 'Колода не найдена',
  memberNotFound: 'Участник не найден',
  noTextRefs: 'Ссылок в текстовых узлах пока нет.',
  importFailed: 'Не удалось импортировать рисунок. Используйте сцену Excalidraw, библиотеку, PNG, JPEG или WebP.',
});

const emptyScene: BoardScene = { type: 'excalidraw', version: 2, elements: [], appState: {}, files: {} };
// Vision has no shortcuts of its own: the overview lists the app-wide ones, as in Hand.
const visionShortcutScreens: readonly ShortcutScreen[] = ['app'];
type Props = { snapshot: WorkspaceSnapshot; refreshKey: number; dark: boolean; onEditing: (value: boolean) => void; onOpenCard: (id: string) => void };
type BoardRetry = { kind: 'list' } | { kind: 'open'; id: string; recovering: boolean } | { kind: 'save'; copy: boolean; accessOverride?: BoardAccess };
type BoardError = { message: string; retry: BoardRetry | null };

/** A fully-formed embeddable element: updateScene does not run restore, so every base field is explicit. */
function embeddableElement(seed: { x: number; y: number; width: number; height: number; link: string; customData: Record<string, unknown> }): Record<string, unknown> {
  const skeleton = { type: 'embeddable', ...seed, angle: 0,
    strokeColor: 'transparent', backgroundColor: 'transparent', fillStyle: 'solid', strokeWidth: 0, strokeStyle: 'solid',
    roughness: 0, opacity: 100, roundness: null, index: null, isDeleted: false, groupIds: [], frameId: null,
    boundElements: null, locked: false, updated: Date.now(),
    seed: Math.floor(Math.random() * 2 ** 31), version: 1, versionNonce: Math.floor(Math.random() * 2 ** 31) };
  const [element] = convertToExcalidrawElements([skeleton as unknown as NonNullable<Parameters<typeof convertToExcalidrawElements>[0]>[number]]);
  return element as unknown as Record<string, unknown>;
}

function isSmartQuery(value: unknown): value is BoardSmartQuery {
  return Boolean(value) && typeof value === 'object' && typeof (value as BoardSmartQuery).deckId === 'string'
    && ((value as BoardSmartQuery).state === null || typeof (value as BoardSmartQuery).state === 'string');
}

type SceneElement = Record<string, unknown> & { id: string; isDeleted?: boolean; type?: string; customData?: Record<string, unknown> };

function panelSignature(elements: BoardScene['elements']) {
  return JSON.stringify(elements.filter(el => !el.isDeleted).map(el => [el.id, el.type, boardCardIdOf(el),
    boardCustomValue(el.customData, 'CardView'), el.text, boardCustomValue(el.customData, 'CaptionFor')]));
}

// Text-node references: $c-… = card, $$Title = deck, @name = member.
type TextRef = { token: string; kind: 'card' | 'deck' | 'member'; title: string | null; cardId: string | null };
function referenceIndex(catalog: ReturnType<typeof useCatalog>['catalog'], lang: Lang) {
  const index = new Map<string, Pick<TextRef, 'title' | 'cardId'>>();
  for (const card of catalog?.cards ?? []) {
    const token = '$' + shortReference('c', card.id);
    index.set(token, index.has(token) ? { title: null, cardId: null } : { title: card.title, cardId: card.id });
  }
  for (const deck of catalog?.decks ?? []) {
    const token = '$$' + deck.title.toLocaleLowerCase();
    if (!index.has(token)) index.set(token, { title: deck.title, cardId: null });
  }
  for (const member of catalog?.members ?? []) for (const alias of [member.label, ...member.aliases]) {
    const token = '@' + alias.toLocaleLowerCase();
    if (!index.has(token)) index.set(token, { title: `${member.label} (${member.kind === 'agent' ? text[lang].agent : text[lang].human})`, cardId: null });
  }
  return index;
}

function textReferences(scene: BoardScene, index: () => ReturnType<typeof referenceIndex>): TextRef[] {
  const found: TextRef[] = [];
  const seen = new Set<string>();
  const push = (kind: TextRef['kind'], token: string) => {
    if (seen.has(token)) return;
    seen.add(token); const match = index().get(token.toLocaleLowerCase());
    found.push({ kind, token, title: match?.title ?? null, cardId: match?.cardId ?? null });
  };
  for (const raw of scene.elements) {
    const element = raw as SceneElement;
    if (element.isDeleted || element.type !== 'text') continue;
    const nodeText = typeof element.text === 'string' ? element.text : '';
    if (!nodeText) continue;
    for (const match of nodeText.matchAll(/(?<!\$)\$c-[a-z0-9]+/gu)) push('card', match[0]);
    for (const match of nodeText.matchAll(/\$\$[^\s]+/gu)) push('deck', match[0]);
    for (const match of nodeText.matchAll(/@[A-Za-zА-Яа-яЁё0-9_-]+/gu)) push('member', match[0]);
  }
  return found;
}

function accessTitle(access: BoardAccess, lang: Lang): string {
  return { editable: text[lang].editable, readonly: text[lang].readonly, locked: text[lang].locked }[access];
}
function accessHint(access: BoardAccess, lang: Lang): string {
  return { editable: text[lang].editableHint, readonly: text[lang].readonlyHint, locked: text[lang].lockedHint }[access];
}
/** 2026-11-10: the quiet caption under the board name reports the editing state as one plain word. */
function boardSaveStateText(dirty: boolean, opened: BoardDocument | null, opening: boolean, states: { dirty: string; saved: string; newBoard: string }): string {
  if (opening) return '';
  if (dirty) return states.dirty;
  if (opened) return states.saved;
  return states.newBoard;
}
const lastBoardKey = (source: string) => `deckmate-vision-board-${source}`;
/** 2026-11-06: the board a fresh Vision mount will open (URL request first, then the last opened one), or null for a new board.
 * Knowing it before the first paint lets the canvas wait for that board instead of mounting an empty one and replacing it. */
function boardToRestore(source: string): { id: string } | null {
  const requested = new URLSearchParams(location.search).get('board');
  if (requested) return { id: requested };
  const last = readStoredValue(localStorage, lastBoardKey(source));
  return last ? { id: last } : null;
}

/** 2026-11-06: errors read as sentences, not «TypeError: Failed to fetch»: a server reply keeps its message, a stopped server
 * (fetch rejects with a TypeError) reads as Deckmate not responding. */
function failureText(failure: unknown, offline: string, fallback: string): string {
  if (failure instanceof TypeError) return offline;
  if (failure instanceof Error) return failure.message;
  return fallback;
}

async function responseJson<T>(response: Response): Promise<T> {
  const result = await response.json();
  if (!response.ok) throw new Error(result.message ?? textNow(text).openFailed);
  return result as T;
}

export default function Vision({ snapshot, refreshKey, dark, onEditing, onOpenCard, onInitialReady }: Props & { onInitialReady?: InitialReady }) {
  const t = useText(text);
  const lang = useLang();
  const desktop = Boolean(desktopBoard());
  const { catalog, error: catalogError, refresh: refreshCatalog } = useCatalog(snapshot, refreshKey, 'read');
  const lookups = useMemo(() => buildCatalogLookups(catalog?.cards ?? []), [catalog]);
  const [boards, setBoards] = useState<BoardSummary[]>([]);
  const duplicateTitles = useMemo(() => {
    const seen = new Set([t.newScheme]);
    const duplicates = new Set<string>();
    for (const board of boards) {
      if (seen.has(board.title)) duplicates.add(board.title);
      seen.add(board.title);
    }
    return duplicates;
  }, [boards, t.newScheme]);
  const [document, setDocument] = useState<BoardDocument | null>(null);
  const [title, setTitle] = useState(() => textNow(text).newScheme);
  const [titleHintDismissed, setTitleHintDismissed] = useState(false);
  const [initialData, setInitialData] = useState<ExcalidrawProps['initialData']>(null);
  const [canvasKey, setCanvasKey] = useState(0);
  const [canvasReady, setCanvasReady] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [panelRevision, setPanelRevision] = useState('');
  const [pending, setPending] = useState(false);
  const [openingId, setOpeningId] = useState<string | null>(null);
  const [confirmation, setConfirmation] = useState<'lock' | 'discard' | null>(null);
  const accessTrigger = useRef<HTMLButtonElement>(null);
  const accessHandoff = useMenuHandoff();
  // 2026-11-16: the remembered-board effect calls open() through a render closure whose pending state can predate
  // the reset of an abandoned open from another source; the guard must read the live flag, like source.current.
  const pendingRef = useRef(false);
  const [boardError, setBoardError] = useState<BoardError | null>(null);
  const error = boardError?.message ?? null;
  const retryAction = boardError?.retry ?? null;
  const [restoreFailed, setRestoreFailed] = useState(false);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [restoring, setRestoring] = useState(() => boardToRestore(snapshot.source) !== null);
  const [listReady, setListReady] = useState(false);
  const shellReady = Boolean((catalog || catalogError) && !restoring && listReady);
  useInitialSection(onInitialReady, shellReady && (canvasReady || restoreFailed), shellReady);
  const [query, setQuery] = useState('');
  const searchInput = useRef<HTMLInputElement>(null);
  const [linkedIds, setLinkedIds] = useState<string[]>([]);
  const [selectionKey, setSelectionKey] = useState('');
  const [smartDeckId, setSmartDeckId] = useState('');
  const [smartState, setSmartState] = useState('');
  const [videoUrl, setVideoUrl] = useState('');
  const [videoError, setVideoError] = useState<string | null>(null);
  const [captionDraft, setCaptionDraft] = useState('');
  const api = useRef<ExcalidrawImperativeAPI | null>(null);
  const canvasHost = useRef<HTMLDivElement | null>(null);
  useVisionLayers(canvasHost);
  const fitOnOpen = useRef(true);
  const draftId = useRef<string>(crypto.randomUUID());
  const scene = useRef(emptyScene);
  const deferredScene = useMemo(() => deferredVisionScene(({ elements, appState, files }) => {
    scene.current = JSON.parse(serializeAsJSON(elements as never, appState as never, files as never, 'local')) as BoardScene;
  }), []);
  // 2026-11-05: quests count cards newly placed on the board; a ref, not the linkedIds state, so rapid canvas
  // changes diff against the latest set and loading another board resets the baseline without counting as additions.
  const boardCardIds = useRef<Set<string>>(new Set());
  const baseline = useRef('');
  const baselineTitle = useRef(textNow(text).newScheme);
  const currentTitle = useRef(title);
  const titleEdited = useRef(false);
  const previousLang = useRef(lang);
  currentTitle.current = title;
  const source = useRef(snapshot.source);
  source.current = snapshot.source;
  pendingRef.current = pending;
  const editing = dirty || pending;
  const accessBlocked = document ? document.access !== 'editable' : false;
  // Read Only and Locked disable canvas editing while keeping the access menu available.
  const editable = snapshot.writable && !accessBlocked && !restoring && !restoreFailed;
  // 2026-11-10: in read-only the sidebar states facts instead of inviting actions the mode cannot take.
  const readOnly = !snapshot.writable || accessBlocked;
  // 2026-11-06: while the remembered board is read, the toolbar agrees with the loading state: no «New board» title and no Save
  // that would write an empty board in its place.
  const opening = (restoring || restoreFailed) && !initialData;
  const recovery = restoreFailed && !restoring;
  const destination = openingId ? boards.find(board => board.id === openingId) : null;
  const shownTitle = destination?.title ?? (opening || openingId ? '' : title);

  useEffect(() => { if (!deferredScene.inGesture) deferredScene.flush(); onEditing(editing); return () => onEditing(false); }, [editing, onEditing, deferredScene]);
  useEffect(() => {
    // 2026-11-10: unloading or leaving Vision can precede the debounce, including in a background window.
    if (typeof window === 'undefined') return () => deferredScene.flush();
    const flush = () => deferredScene.flush();
    window.addEventListener('beforeunload', flush, true);
    window.addEventListener('pagehide', flush);
    return () => {
      flush();
      window.removeEventListener('beforeunload', flush, true);
      window.removeEventListener('pagehide', flush);
    };
  }, [deferredScene]);
  useEffect(() => {
    if (previousLang.current === lang) return;
    const previousDefault = text[previousLang.current].newScheme;
    if (!document && !titleEdited.current && title === previousDefault) {
      const nextDefault = text[lang].newScheme;
      setTitle(nextDefault);
      currentTitle.current = nextDefault;
      if (baselineTitle.current === previousDefault) baselineTitle.current = nextDefault;
    }
    previousLang.current = lang;
  }, [lang, document, title]);

  function reportError(message: string | null, retry: BoardRetry | null = null) {
    setBoardError(message ? { message, retry } : null);
  }

  function reportListError(message: string | null) {
    // 2026-11-10: background list refreshes must not erase the failed board's restore/save retry target.
    setBoardError(previous => {
      if (previous && previous.retry?.kind !== 'list') return previous;
      return message ? { message, retry: { kind: 'list' } } : null;
    });
  }

  function display(next: BoardDocument | null, mountCanvas = true) {
    setConfirmation(null);
    fitOnOpen.current = true;
    const safe = sanitizeVisionScene(next?.scene ?? emptyScene);
    setWarnings([...new Set([...(next?.warnings ?? []), ...safe.issues.map(issue => boardSafetyText[lang][issue])])]);
    const restored = restore(safe.scene as unknown as Parameters<typeof restore>[0], null, null);
    const serialized = serializeAsJSON(restored.elements, restored.appState, restored.files, 'local');
    scene.current = JSON.parse(serialized) as BoardScene;
    setPanelRevision(panelSignature(scene.current.elements));
    deferredScene.reset(restored as unknown as VisionSceneInput);
    baseline.current = deferredScene.signature;
    baselineTitle.current = next?.title ?? textNow(text).newScheme;
    currentTitle.current = baselineTitle.current;
    titleEdited.current = false;
    setDocument(next); setTitle(next?.title ?? textNow(text).newScheme);
    draftId.current = next?.id ?? crypto.randomUUID();
    setLinkedIds(next?.linkedCardIds ?? []); setDirty(false); reportError(null); setRestoreFailed(false);
    boardCardIds.current = new Set(next?.linkedCardIds ?? []);
    // A pending restore keeps the canvas unmounted so the loading state shows instead of an empty board.
    setCanvasReady(false);
    setInitialData(mountCanvas ? { ...restored, scrollToContent: true } : null); setCanvasKey(value => value + 1);
  }

  async function refreshList() {
    const requested = snapshot.source;
    reportListError(null);
    try {
      const result = await responseJson<BoardSummary[]>(await fetch(`/api/boards?source=${requested}`));
      if (source.current === requested) setBoards(result);
    } catch (failure) { if (source.current === requested) reportListError(failureText(failure, textNow(text).notResponding, textNow(text).openFailed)); }
  }

  useEffect(() => {
    // The Vision tab returns to the last opened board; an empty board mounts only when there is nothing to restore.
    const wanted = boardToRestore(snapshot.source);
    display(null, !wanted); setBoards([]); setSelectionKey(''); setRestoring(wanted !== null);
    // 2026-11-16: an open from the previous source that is still in flight skips its pending reset (source guard),
    // so without this reset the tab stays pending forever and never loads the remembered board.
    setPending(false); setOpeningId(null);
    void (async () => {
      await refreshList();
      if (source.current === snapshot.source) setListReady(true);
      if (!wanted || source.current !== snapshot.source) return;
      // 2026-11-10: a failed restore must keep its retry target, not mount a writable empty replacement.
      await open(wanted.id, true);
    })();
  }, [snapshot.source]);
  useEffect(() => { void refreshList(); }, [refreshKey]);

  async function open(id: string, recovering = false): Promise<boolean> {
    if (hasUnsavedChanges() || pendingRef.current) return false;
    const requested = snapshot.source;
    setPending(true); setOpeningId(recovering && !restoreFailed ? null : id); setConfirmation(null); reportError(null);
    if (recovering) { setRestoring(true); setRestoreFailed(false); }
    try {
      const result = await responseJson<BoardDocument>(await fetch(`/api/boards/${id}?source=${requested}`));
      if (source.current !== requested) return false;
      display(result); localStorage.setItem(lastBoardKey(requested), id); return true;
    }
    catch (failure) {
      if (source.current === requested) {
        const message = failureText(failure, textNow(text).notResponding, textNow(text).openFailed);
        reportError(recovering ? `${textNow(text).restoreFailed} ${message}` : message, { kind: 'open', id, recovering });
        if (recovering) setRestoreFailed(true);
      }
      return false;
    }
    finally { if (source.current === requested) { setPending(false); setOpeningId(null); if (recovering) setRestoring(false); } }
  }

  async function save(copy = false, accessOverride?: BoardAccess) {
    deferredScene.flush();
    const token = (snapshot as WorkspaceSnapshot & { token?: string }).token;
    if (!token || !snapshot.writable || pending || opening) return;
    setPending(true); reportError(null);
    // The access state travels inside the scene appState; the editor never emits it, so inject it on every save.
    const access = accessOverride ?? (copy ? 'editable' : document?.access ?? 'editable');
    const payloadScene: BoardScene = { ...scene.current, appState: { ...scene.current.appState, [BOARD_ACCESS_KEY]: access } };
    const savedSignature = deferredScene.signature;
    const requested = snapshot.source;
    try {
      const result = await responseJson<BoardDocument>(await fetch('/api/boards', { method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-deckmate-token': token },
        body: JSON.stringify({ source: snapshot.source, id: copy ? crypto.randomUUID() : document?.id ?? draftId.current,
          title: copy ? t.copyTitle(title) : title, hash: copy ? '' : document?.hash ?? '', scene: payloadScene }),
      }));
      // 2026-11-16: a save resolving after a source switch must not install the old board as the new project's
      // document or remember its id under the new source's last-board key.
      if (source.current !== requested) return;
      deferredScene.flush();
      setDocument(result); setTitle(result.title);
      baseline.current = savedSignature;
      baselineTitle.current = result.title;
      currentTitle.current = result.title;
      setDirty(hasUnsavedChanges());
      localStorage.setItem(lastBoardKey(source.current), result.id);
      await refreshList();
    } catch (failure) { if (source.current === requested) reportError(failureText(failure, t.notSavedOffline, t.saveFailed), { kind: 'save', copy, accessOverride }); }
    finally { setPending(false); }
  }

  function retryBoard() {
    if (!retryAction || pending) return;
    if (retryAction.kind === 'list') void refreshList();
    else if (retryAction.kind === 'open') void open(retryAction.id, retryAction.recovering);
    else if (retryAction.accessOverride === 'locked') setConfirmation('lock');
    else void save(retryAction.copy, retryAction.accessOverride);
  }

  function chooseAccess(access: BoardAccess) {
    if (!document || document.access === access) return;
    if (access !== 'locked') { void save(false, access); return; }
    accessHandoff.defer(() => {
      moveFocus(accessTrigger.current, { preventScroll: true });
      setConfirmation('lock');
    });
  }

  const onChange: ExcalidrawProps['onChange'] = (elements, appState, files) => {
    if (fitOnOpen.current && api.current) fitOnOpen.current = !fitVisionOnOpen(api.current);
    if (deferredScene.update({ elements, appState, files } as unknown as VisionSceneInput)) {
      // 2026-11-10: panels need the live elements immediately, but disk-format serialization can wait for the batch.
      scene.current = { ...scene.current, elements: elements as unknown as BoardScene['elements'], appState: appState as unknown as BoardScene['appState'], files };
      setPanelRevision(panelSignature(scene.current.elements));
      setDirty(deferredScene.signature !== baseline.current || currentTitle.current !== baselineTitle.current);
      const ids = [...new Set(elements.filter(element => !element.isDeleted).map(boardCardIdOf).filter((id): id is string => id !== null))];
      for (const id of ids) if (!boardCardIds.current.has(id)) emitSignal({ type: 'vision-card-added', cardId: id });
      boardCardIds.current = new Set(ids);
      setLinkedIds(previous => previous.join('\n') === ids.join('\n') ? previous : ids);
    }
    const selection = Object.keys(appState.selectedElementIds).sort().join('\n');
    setSelectionKey(previous => previous === selection ? previous : selection);
  };

  function hasUnsavedChanges(): boolean {
    deferredScene.flush();
    return deferredScene.signature !== baseline.current || currentTitle.current !== baselineTitle.current;
  }

  function viewportAnchor(): { x: number; y: number } {
    if (!api.current) return { x: 100, y: 100 };
    const state = api.current.getAppState();
    const cascade = (api.current.getSceneElements().length % 5) * 24;
    return { x: -state.scrollX + (100 + cascade) / state.zoom.value, y: -state.scrollY + (100 + cascade) / state.zoom.value };
  }

  // 2026-11-06: edits made from the side panel (card, widget, video, card view, caption) enter the undo stack at once, like
  // canvas edits; the default EVENTUALLY folded them into the next canvas action, so Undo skipped them and later undid them with it.
  function commitScene(elements: NonNullable<Parameters<ExcalidrawImperativeAPI['updateScene']>[0]['elements']>) {
    api.current?.updateScene({ elements, captureUpdate: CaptureUpdateAction.IMMEDIATELY });
  }

  function addElement(element: Record<string, unknown>) {
    if (!api.current || !editable || pending) return;
    commitScene([...api.current.getSceneElements(), element as never]);
    api.current.scrollToContent([element as never]);
  }

  function addCard(card: CatalogCard) {
    const { x, y } = viewportAnchor();
    addElement(embeddableElement({ x, y, ...visionCardSize.mini,
      link: `/r/${shortReference('c', card.id)}?source=${snapshot.source}`,
      customData: { deckmateCardId: card.id, deckmateCardView: 'mini' } }));
  }

  function addSmartNode() {
    const deckId = smartDeckId || catalog?.decks[0]?.id;
    if (!deckId) return;
    const queryValue: BoardSmartQuery = { deckId, state: smartState || null };
    const { x, y } = viewportAnchor();
    addElement(embeddableElement({ x, y, ...visionSmartSize,
      link: `deckmate://smart/${deckId}`, customData: { deckmateSmart: queryValue } }));
  }

  function addVideoNode() {
    const link = boardVideoAddress(videoUrl.trim());
    if (!link) { setVideoError(t.youtubeError); return; }
    setVideoError(null);
    const { x, y } = viewportAnchor();
    addElement(embeddableElement({ x, y, width: 560, height: 315, link, customData: { deckmateVideo: link } }));
    setVideoUrl('');
  }

  function openCardFromBoard(cardId: string) {
    if (hasUnsavedChanges() || pending) reportError(t.saveBeforeCard);
    else onOpenCard(cardId);
  }

  const renderEmbeddable = useCallback<NonNullable<ExcalidrawProps['renderEmbeddable']>>((element: ExcalidrawEmbeddableElement, appState: AppState) => {
    const cardId = boardCardIdOf(element);
    const smartQuery = boardCustomValue(element.customData, 'Smart');
    const active = appState.activeEmbeddable?.element?.id === element.id && appState.activeEmbeddable?.state === 'active';
    if (cardId !== null) {
      const card = catalog?.cards.find(candidate => candidate.id === cardId);
      return <VisionCardNode card={card} cardId={cardId} view={visionCardViewOf(boardCustomValue(element.customData, 'CardView'))}
        catalog={catalog} lookups={lookups} interactive={active} onOpen={openCardFromBoard} />;
    }
    if (isSmartQuery(smartQuery)) return <VisionSmartNode query={smartQuery} catalog={catalog} />;
    const video = boardCustomValue(element.customData, 'Video');
    const link = typeof element.link === 'string' ? element.link : '';
    if (desktop && (typeof video === 'string' || boardVideoAddress(link))) {
      const address = boardVideoAddress(link);
      return <div className="deckmate-vision-video">
        <Clapperboard size={24} aria-hidden="true" />
        <strong>{t.youtubeTitle}</strong><p>{t.desktopVideo}</p>
        <span className="vision-video-address">{link || String(video)}</span>
        {address && <a className="ui-button button-outline button-size-sm" href={address} target="_blank" rel="noreferrer">{t.openInBrowser}<ArrowUpRight size={14} /></a>}
      </div>;
    }
    if (boardVideoAddress(link) && isSafeBoardEmbed(link)) return null;
    // 2026-11-10: an internal link without a matching project node must never fall back to a same-origin iframe.
    return <div />;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [catalog, lookups, editing, onOpenCard, t, desktop]);

  // Allow only our own embeddables and YouTube links to render.
  const validateEmbeddable = useCallback(isSafeBoardEmbed, []);

  function reportSafety(issues: BoardSafetyIssue[]) {
    if (issues.length) setWarnings(previous => [...new Set([...previous, ...issues.map(issue => boardSafetyText[lang][issue])])]);
  }
  function importFailure(failure: unknown) {
    reportError(failure instanceof BoardSceneSafetyError ? boardSafetyText[lang][failure.code] : t.importFailed);
  }
  const onPaste: NonNullable<ExcalidrawProps['onPaste']> = data => {
    if (!data.elements) return true;
    try {
      const elements = data.programmaticAPI ? convertToExcalidrawElements(data.elements as never) : data.elements;
      const safe = sanitizeVisionScene({ elements: elements as unknown as Record<string, unknown>[], appState: {}, files: data.files ?? {} });
      reportSafety(safe.issues);
      data.elements = safe.scene.elements as never;
      data.files = safe.scene.files as never;
      data.programmaticAPI = false;
      return safe.scene.elements.length > 0;
    } catch (failure) { importFailure(failure); return false; }
  };
  const onDuplicate: NonNullable<ExcalidrawProps['onDuplicate']> = (elements, previous) => {
    try {
      const safe = sanitizeVisionScene({ elements: elements as unknown as Record<string, unknown>[], appState: {}, files: {} });
      reportSafety(safe.issues);
      return safe.scene.elements as never;
    } catch (failure) { importFailure(failure); return [...previous]; }
  };

  async function importDrawing(file: File) {
    if (!api.current || !editable || pending) return;
    try {
      if (file.size > maximumBoardBytes) throw new BoardSceneSafetyError('limit');
      if (/\.(?:excalidraw|json|excalidrawlib)$/iu.test(file.name)) {
        const input = JSON.parse(await file.text());
        if (input.type === 'excalidrawlib') {
          const items = input.libraryItems ?? input.library;
          if (!Array.isArray(items)) throw new BoardSceneSafetyError('invalid');
          // 2026-11-10: sanitize the complete library in one pass so per-item limits cannot multiply.
          const all = items.flatMap((item: { elements?: unknown[] } | unknown[]) => Array.isArray(item) ? item : item.elements ?? []);
          const safe = sanitizeBoardScene({ type: 'excalidraw', version: 2, elements: all, appState: {}, files: {} });
          reportSafety(safe.issues);
          const kept = new Map(safe.scene.elements.map(element => [element.id, element]));
          await api.current.updateLibrary({ libraryItems: items.map((item: { elements: Record<string, unknown>[] } | Record<string, unknown>[]) => {
            const elements = Array.isArray(item) ? item : item.elements;
            return { ...(Array.isArray(item) ? {} : item), elements: elements.map(element => kept.get(element.id)).filter(Boolean) };
          }) as never, merge: true, openLibraryMenu: true });
          return;
        }
        importScene(input);
        return;
      }
      // 2026-11-10: never decode PNG metadata as a scene: the native drop loader bypasses UIOptions.loadScene.
      if (!boardImageMimeTypes.includes(file.type) || file.size > maximumBoardImageBytes) throw new Error();
      const dataURL = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result)); reader.onerror = () => reject(reader.error);
        reader.readAsDataURL(file);
      });
      if (!isSafeBoardImage({ mimeType: file.type, dataURL })) throw new Error();
      const image = new Image(); image.src = dataURL; await image.decode();
      const fileId = crypto.randomUUID();
      api.current.addFiles([{ id: fileId, mimeType: file.type, dataURL, created: Date.now() }] as never);
      const { x, y } = viewportAnchor();
      const elements = convertToExcalidrawElements([{ type: 'image', fileId, x, y, width: image.naturalWidth, height: image.naturalHeight, status: 'saved' } as never]);
      commitScene([...api.current.getSceneElements(), ...elements]);
    } catch (failure) { importFailure(failure); }
  }
  function importScene(input: unknown) {
    const safe = sanitizeBoardScene(input);
    reportSafety(safe.issues);
    const restored = restore(safe.scene as unknown as Parameters<typeof restore>[0], null, null);
    api.current?.addFiles(Object.values(restored.files));
    api.current?.updateScene({ elements: restored.elements, appState: safe.scene.appState as unknown as AppState, captureUpdate: CaptureUpdateAction.IMMEDIATELY });
    api.current?.scrollToContent();
  }

  const selectedElements = useMemo<SceneElement[]>(() => {
    if (!selectionKey) return [];
    const wanted = new Set(selectionKey.split('\n'));
    return scene.current.elements.filter(element => wanted.has(element.id as string) && !(element as SceneElement).isDeleted) as SceneElement[];
  }, [selectionKey, panelRevision, document]);
  const selectedCardNodes = selectedElements.filter(element => element.type === 'embeddable' && boardCardIdOf(element));
  const selectedImages = selectedElements.filter(element => element.type === 'image');
  const selectedImage = selectedImages.length === 1 ? selectedImages[0] : null;
  const captionElement = useMemo(() => {
    if (!selectedImage) return null;
    return scene.current.elements.find(element => {
      const candidate = element as SceneElement;
      return !candidate.isDeleted && candidate.type === 'text' && boardCustomValue(candidate.customData, 'CaptionFor') === selectedImage.id;
    }) as (SceneElement & { text?: string }) | null;
  }, [selectedImage, selectionKey, panelRevision]);
  useEffect(() => { setCaptionDraft(typeof captionElement?.text === 'string' ? captionElement.text : ''); }, [captionElement]);

  function switchCardView(view: string) {
    if (!api.current || !editable || pending) return;
    const size = visionCardSize[visionCardViewOf(view)];
    commitScene(api.current.getSceneElements().map(element => {
      const cardId = boardCardIdOf(element);
      if (!cardId || !selectedCardNodes.some(node => node.id === element.id)) return element;
      return { ...element, width: size.width, height: size.height, version: element.version + 1,
        versionNonce: Math.floor(Math.random() * 2 ** 31),
        customData: { ...(element as SceneElement).customData, deckmateCardView: view } };
    }));
  }

  // Captions are small text elements grouped with their images.
  // Text itself is edited natively on the canvas afterwards; the panel creates, positions and groups.
  function applyImageCaption() {
    if (!api.current || !selectedImage || !editable || pending) return;
    // 2026-11-26: dragging the image doesn't change the caption controls. Position the caption from the live scene.
    const image = api.current.getSceneElements().find(el => el.id === selectedImage.id);
    if (!image) return;
    const text = captionDraft.trim();
    if (!text) return;
    const groupId = `deckmate-caption-${crypto.randomUUID().slice(0, 8)}`;
    if (captionElement) {
      commitScene(api.current.getSceneElements().map(element => element.id === captionElement.id
        ? { ...element, x: image.x, y: image.y + image.height + 8, text, originalText: text, version: element.version + 1, versionNonce: Math.floor(Math.random() * 2 ** 31) }
        : element));
      return;
    }
    const caption = convertToExcalidrawElements([{ type: 'text', text, x: image.x, y: image.y + image.height + 8,
      fontSize: 14, fontFamily: 2, groupIds: [groupId], customData: { deckmateCaptionFor: image.id } }]);
    commitScene(api.current.getSceneElements().map(element => element.id === image.id
      ? { ...element, groupIds: [...(image.groupIds ?? []), groupId], version: element.version + 1, versionNonce: Math.floor(Math.random() * 2 ** 31) }
      : element).concat(caption as never));
  }

  const results = query.trim() ? catalog?.cards.filter(card => `${card.title} ${card.path}`.toLocaleLowerCase().includes(query.toLocaleLowerCase())).slice(0, 16) ?? [] : [];
  const stale = document && boards.some(board => board.id === document.id && board.hash !== document.hash);
  const index = useMemo(() => {
    let cached: ReturnType<typeof referenceIndex> | undefined;
    return () => cached ??= referenceIndex(catalog, lang);
  }, [catalog, lang]);
  const textRefs = useMemo(() => textReferences(scene.current, index), [index, panelRevision, document]);
  const smartStates = boardColumns.filter(column => column.id !== 'inbox');
  const commonCardView = selectedCardNodes.length
    ? (new Set(selectedCardNodes.map(node => visionCardViewOf(boardCustomValue(node.customData, 'CardView'))))).size === 1
      ? visionCardViewOf(boardCustomValue(selectedCardNodes[0].customData, 'CardView')) : ''
    : '';
  const defaultTitle = !openingId && !document && !titleEdited.current;
  const dismissConfirmation = () => setConfirmation(null);
  const confirmingLock = confirmation === 'lock' && document && document.access !== 'locked' && snapshot.writable;
  return <section className="vision-workspace page-light">
    <header className="vision-toolbar page-head" aria-busy={restoring} data-initial-wait={restoring && !destination || undefined}>
      <div className="page-head-main">
        {recovery ? <h1 className="page-title">{t.board}</h1> : <>
        <div className="page-title-block">
          <div className="vision-title-field">
            {defaultTitle && <span className="page-title vision-title-reserve" aria-hidden="true"><ReservedText values={{ en: text.en.newScheme, ru: text.ru.newScheme }} /></span>}
            <input className="page-title vision-board-name" aria-label={t.schemeTitle} title={shownTitle} value={shownTitle} maxLength={maxBoardTitleLength} disabled={!editable || pending || opening}
              onBlur={() => setTitleHintDismissed(false)}
              onKeyDown={event => { if (event.key === 'Escape' && !titleHintDismissed) { event.preventDefault(); event.stopPropagation(); setTitleHintDismissed(true); } }}
              onChange={event => { titleEdited.current = true; currentTitle.current = event.target.value; setTitle(event.target.value); setDirty(hasUnsavedChanges()); }} />
            <span className="vision-title-full" aria-hidden="true" data-dismissed={titleHintDismissed || undefined}>{shownTitle}</span>
          </div>
          <div className="page-caption">{openingId ? <LoadingState variant="keep-data" message={t.loadingBoard} />
            : <span className="vision-save-state"><ReservedText values={{ en: boardSaveStateText(dirty, document, opening, text.en), ru: boardSaveStateText(dirty, document, opening, text.ru) }} /></span>}
            {document && !openingId && <CatalogReferenceLink kind="v" id={document.id} source={snapshot.source} />}
          </div>
        </div>
        <button type="button" className="action-mint vision-new-board" aria-label={t.newBoard} title={t.newBoard} disabled={editing || opening} onClick={() => display(null)}><ReservedGroup align="center">{language => <><Plus size={15} aria-hidden="true" /><span>{text[language].newBoard}</span></>}</ReservedGroup></button>
        </>}
      </div>
      <div className="page-tools">
        <select className="control-field vision-board-picker" aria-label={t.board} value={destination?.id ?? document?.id ?? ''} disabled={editing || restoring || (recovery && !boards.length)} onChange={event => { if (event.target.value) void open(event.target.value, recovery); else if (!opening) display(null); }}>
          <option value="" disabled={recovery || restoring}>{opening ? t.chooseBoard : t.newScheme}</option>
          {boards.map(board => <option key={board.id} value={board.id}>{duplicateTitles.has(board.title) && `${shortReference('v', board.id)} · `}{board.title}</option>)}
        </select>
        {restoring && !destination && <span className="control vision-access" aria-hidden="true"><MoreHorizontal size={14} /><ReservedText className="vision-access-state" values={{ en: text.en.editable, ru: text.ru.editable }} /></span>}
        {document && !openingId && <DropdownMenu.Root>
          <DropdownMenu.Trigger ref={accessTrigger} className="control vision-access" aria-label={t.boardAccess} disabled={!snapshot.writable || pending || !title.trim() || document.access === 'locked'}>
            <MoreHorizontal size={14} /><ReservedText className={`vision-access-state${document.access === 'locked' ? ' is-locked' : ''}`} values={{ en: accessTitle(document.access, 'en'), ru: accessTitle(document.access, 'ru') }} />
          </DropdownMenu.Trigger>
          <DropdownMenu.Portal><DropdownMenu.Content className="dropdown dialog-panel" align="start" sideOffset={6} onCloseAutoFocus={accessHandoff.onCloseAutoFocus}>
            <DropdownMenu.Label className="dropdown-label">{t.boardAccess}</DropdownMenu.Label>
            {boardAccesses.map(access => <DropdownMenu.Item key={access} className="dropdown-item" onSelect={() => chooseAccess(access)}>
              {accessTitle(access, lang)}{document.access === access && <Check size={14} className="menu-check" />}
            </DropdownMenu.Item>)}
            <DropdownMenu.Label className="dropdown-label">{accessHint(document.access, lang)}</DropdownMenu.Label>
          </DropdownMenu.Content></DropdownMenu.Portal>
        </DropdownMenu.Root>}
        <span className="vision-toolbar-actions" hidden={recovery}>
          <Button size="sm" disabled={!editable || pending || opening || !title.trim()} onClick={() => void save()}><ReservedGroup align="center">{language => <><Save size={14} aria-hidden="true" />{text[language].save}</>}</ReservedGroup></Button>
          <Button size="sm" variant="outline" disabled={!editable || pending || opening || !title.trim()} onClick={() => void save(true)}><ReservedGroup align="center">{language => <><Copy size={14} aria-hidden="true" />{text[language].copy}</>}</ReservedGroup></Button>
          <Button size="sm" variant="ghost" disabled={pending || !dirty} onClick={() => setConfirmation('discard')}><ReservedText values={{ en: text.en.discard, ru: text.ru.discard }} /></Button>
        </span>
      </div>
      {(confirmingLock || (confirmation === 'discard' && dirty)) && !pending && <div className="vision-confirm-row" onBlur={event => {
        if (!event.currentTarget.contains(event.relatedTarget)) dismissConfirmation();
      }}><ConfirmStrip danger onEscape={dismissConfirmation} onKeep={dismissConfirmation}
        question={confirmingLock ? t.lockQuestion(title.trim() || document!.title) : t.discardQuestion}
        keepLabel={confirmingLock ? t.keepAccess : t.keepEditing} confirmLabel={confirmingLock ? t.lockBoard : t.discard}
        onConfirm={() => { dismissConfirmation(); if (confirmingLock) void save(false, 'locked'); else display(document); }} /></div>}
    </header>
    {error && <div className="error-banner vision-error" role="alert"><span>{error}</span>
      {retryAction && <Button size="sm" variant="outline" disabled={pending} onClick={retryBoard}>{t.retry}</Button>}
      {restoreFailed && <Button size="sm" variant="ghost" disabled={pending} onClick={() => display(null)}>{t.newBoard}</Button>}
    </div>}
    {catalogError && <div className="catalog-error vision-error" role="alert"><span>{catalogError}</span><Button size="sm" variant="outline" onClick={() => void refreshCatalog()}>{t.retry}</Button></div>}
    {warnings.map(warning => <div className="notice" role="status" key={warning}>{warning}</div>)}
    {stale && !openingId && <div className="notice">{t.stale} <button disabled={editing} onClick={() => void open(document.id)}>{t.loadNewVersion}</button></div>}
    {accessBlocked && !openingId && <div className="notice"><ReservedText values={{
      en: text.en.openedAs(accessTitle(document!.access, 'en')) + (document!.access === 'readonly' ? text.en.switchEditable : ''),
      ru: text.ru.openedAs(accessTitle(document!.access, 'ru')) + (document!.access === 'readonly' ? text.ru.switchEditable : ''),
    }} /></div>}
    <div className="vision-body" hidden={recovery}><div className="vision-board">
      <div className="vision-viewport-tools" role="group" aria-label={t.viewport}>
        <Button size="sm" variant="ghost" data-vision-viewport="overview" disabled={!initialData} onClick={() => { if (api.current) fitVisionContent(api.current); }}><ReservedText values={{ en: text.en.overview, ru: text.ru.overview }} /></Button>
        <Button size="sm" variant="ghost" data-vision-viewport="actual" aria-label={t.actualSize} disabled={!initialData} onClick={() => { if (api.current) resetVisionZoom(api.current); }}>100%</Button>
        <Button size="sm" variant="ghost" data-vision-viewport="selection" disabled={!selectedElements.length} onClick={() => { if (api.current) fitVisionContent(api.current, true); }}><ReservedText values={{ en: text.en.toSelection, ru: text.ru.toSelection }} /></Button>
        {editable && Boolean(catalog?.cards.length) && <Button className="vision-add-card" size="sm" variant="outline" disabled={pending || !canvasReady} onClick={() => {
          searchInput.current?.scrollIntoView({ block: 'center' }); moveFocus(searchInput.current, { preventScroll: true });
        }}><ReservedText values={{ en: text.en.addCard, ru: text.ru.addCard }} /></Button>}
      </div>
      <div className="vision-canvas" ref={canvasHost}
      onDropCapture={event => {
        const file = event.dataTransfer.files[0];
        if (!file) return;
        event.preventDefault(); event.stopPropagation();
        void importDrawing(file);
      }}
      onPasteCapture={event => {
        const data = event.clipboardData;
        const file = data.files[0];
        // 2026-11-10: rich HTML/image paste runs before Excalidraw's onPaste hook; do not let it import SVG or remote images.
        if ((file && (!boardImageMimeTypes.includes(file.type) || file.size > maximumBoardImageBytes))
          || (!file && (data.getData('text/plain').trimStart().startsWith('<svg')
            || /<(?:img|svg|iframe|object)\b/iu.test(data.getData('text/html'))))) {
          event.preventDefault(); event.stopPropagation(); reportSafety(['files']);
        }
      }}>
      {!canvasReady && !restoreFailed && <LoadingState className="vision-loading" message={t.loadingBoard} />}
      {initialData && <Excalidraw key={`${snapshot.source}-${canvasKey}`} initialData={initialData} excalidrawAPI={instance => { api.current = instance; setCanvasReady(true); }}
        theme={dark ? 'dark' : 'light'} langCode={locale(lang)} viewModeEnabled={!snapshot.writable || pending || accessBlocked} onChange={onChange}
        validateEmbeddable={validateEmbeddable} renderEmbeddable={renderEmbeddable} aiEnabled={false}
        onPaste={onPaste} onDuplicate={onDuplicate}
        onLinkOpen={(element, event) => {
          const cardId = boardCardIdOf(element);
          const link = typeof element.link === 'string' ? element.link : '';
          if (!isSafeBoardLink(link)) { event.preventDefault(); return; }
          if (isBoardProtocolLink(link)) { event.preventDefault(); return; }
          if (typeof cardId === 'string') { event.preventDefault(); openCardFromBoard(cardId); }
        }} UIOptions={{ canvasActions: { loadScene: false, saveToActiveFile: false } }} />}
    </div></div><aside className="vision-links">
      {!recovery && !openingId && (restoring || (!catalog && !catalogError) ? <LoadingState message={t.loadingBoard} /> : <>
      {/* 2026-11-10: the sidebar is a stack of glass panels over the tab's page light (surface.css), like the home's spaces. */}
      <div className="glass-sheet vision-stack">
        <section className="glass-panel vision-panel">
          <div className="panel-head"><h2 className="panel-title"><Link2 size={16} aria-hidden="true" /><ReservedText values={{ en: text.en.cardsOnBoard, ru: text.ru.cardsOnBoard }} /></h2><span className="panel-count">{linkedIds.length}</span></div>
          <p className="vision-note"><ReservedText values={{ en: text.en.cardLinksDescription, ru: text.ru.cardLinksDescription }} /></p>
          <label className="vision-search control-field"><Search size={15} aria-hidden="true" /><input ref={searchInput} placeholder={t.findCard} aria-label={t.findCardForBoard} value={query} onChange={event => setQuery(event.target.value)} /></label>
          {/* 2026-11-10: no matches is a filtered state with a reset; an empty project is a quiet fact, not a failed search. */}
          {query && <div className="vision-results">{results.map(card => <div className="vision-card-row" key={card.id}>
            <button type="button" className="vision-card-row-open" disabled={!editable || pending} onClick={() => addCard(card)}><Plus size={13} /><span title={card.title}>{card.title}<small>{kindLabel(card.kind, lang)} · ${shortReference('c', card.id)}</small><CardFaceStatus status={cardFaceStatus(card, lookups, lang)} /></span></button>
            <div className="vision-card-row-tags"><CardTags tags={card.tags} definitions={catalog?.projectTags} compact maxVisible={1} /></div>
          </div>)}{!results.length && (catalog?.cards.length
            ? <EmptyState variant="filtered" message={<ReservedText values={{ en: text.en.noMatches, ru: text.ru.noMatches }} />} onReset={() => setQuery('')} />
            : <EmptyState variant="quiet" message={<ReservedText values={{ en: text.en.noCards, ru: text.ru.noCards }} />} />)}</div>}
          <div className="vision-linked-list">{linkedIds.map(id => { const card = lookups.cardById.get(id); return <div className="vision-card-row" key={id}>
            <button type="button" className="vision-card-row-open" disabled={editing || !card} onClick={() => onOpenCard(id)}><span title={card?.title}>{card?.title ?? t.cardNotFound}<small>{card ? kindLabel(card.kind, lang) : id}</small>{card && <CardFaceStatus status={cardFaceStatus(card, lookups, lang)} />}</span><ArrowUpRight size={14} /></button>
            <div className="vision-card-row-tags"><CardTags tags={card?.tags} definitions={catalog?.projectTags} compact maxVisible={1} /></div>
          </div>; })}</div>
          {!linkedIds.length && <EmptyState variant="quiet" message={<ReservedText values={{ en: readOnly ? text.en.emptyLinkedReadOnly : text.en.emptyLinked, ru: readOnly ? text.ru.emptyLinkedReadOnly : text.ru.emptyLinked }} />} />}
        </section>

        <section className="glass-panel vision-panel vision-tools">
          <div className="panel-head"><h3 className="panel-title"><Gauge size={14} aria-hidden="true" /><ReservedText values={{ en: text.en.smartNode, ru: text.ru.smartNode }} /></h3></div>
          <p className="vision-note"><ReservedText values={{ en: text.en.smartDescription(stateLabel(SMART_DONE_STATE, 'en').toLocaleLowerCase(locale('en'))), ru: text.ru.smartDescription(stateLabel(SMART_DONE_STATE, 'ru').toLocaleLowerCase(locale('ru'))) }} /></p>
          <div className="vision-tool-row vision-smart-controls">
            <select className="control-field" aria-label={t.nodeDeck} value={smartDeckId} disabled={!editable || pending} onChange={event => setSmartDeckId(event.target.value)}>
              {catalog?.decks.length ? catalog.decks.map(deck => <option key={deck.id} value={deck.id}>{deck.title}</option>) : <option value="">{t.noDecks}</option>}
            </select>
            <select className="control-field" aria-label={t.nodeState} value={smartState} disabled={!editable || pending} onChange={event => setSmartState(event.target.value)}>
              <option value="">{t.allStates}</option>
              {smartStates.map(column => <option key={column.id} value={column.id}>{stateLabel(column.id, lang)}</option>)}
            </select>
            <Button size="sm" disabled={!editable || pending || !catalog?.decks.length} onClick={addSmartNode}><ReservedGroup align="center">{language => <><Plus size={13} aria-hidden="true" />{text[language].addNode}</>}</ReservedGroup></Button>
          </div>
          {/* 2026-11-10: no decks is a fact, not a failure: a quiet note like the other hints, no alert before any attempt. */}
          {catalog && !catalog.decks.length && <p className="vision-note"><ReservedText values={{ en: text.en.noDecksForSmart, ru: text.ru.noDecksForSmart }} /></p>}
        </section>

        <section className="glass-panel vision-panel vision-tools">
          <div className="panel-head"><h3 className="panel-title"><Clapperboard size={14} aria-hidden="true" /><ReservedText values={{ en: text.en.youtubeTitle, ru: text.ru.youtubeTitle }} /></h3></div>
          <p className="vision-note"><ReservedText values={{ en: desktop ? text.en.desktopVideo : text.en.youtubeDescription, ru: desktop ? text.ru.desktopVideo : text.ru.youtubeDescription }} /></p>
          <div className="vision-tool-row">
            <input className="control-field" placeholder="https://youtube.com/watch?v=…" aria-label={t.youtubeLink} aria-invalid={Boolean(videoError)} aria-describedby={videoError ? 'vision-video-error' : undefined} value={videoUrl} disabled={!editable || pending} onChange={event => { setVideoUrl(event.target.value); setVideoError(null); }} />
            <Button size="sm" disabled={!editable || pending || !videoUrl.trim()} onClick={addVideoNode}><ReservedGroup align="center">{language => <><Plus size={13} aria-hidden="true" />{desktop ? text[language].addVideoLink : text[language].add}</>}</ReservedGroup></Button>
          </div>
          {videoError && <p className="inline-error" id="vision-video-error" role="alert">{videoError}</p>}
        </section>

        {(selectedCardNodes.length > 0 || selectedImage) && <section className="glass-panel vision-panel vision-selected">
          <div className="panel-head"><h3 className="panel-title"><ReservedText values={{ en: text.en.selected, ru: text.ru.selected }} /></h3>{selectedCardNodes.length > 1 && <span className="panel-count"><ReservedText values={{ en: text.en.nodes(selectedCardNodes.length), ru: text.ru.nodes(selectedCardNodes.length) }} /></span>}</div>
          {selectedCardNodes.length > 0 && <div className="vision-selected-row">
            <ReservedText values={{ en: text.en.view + ':', ru: text.ru.view + ':' }} />
            <select className="control-field" aria-label={t.cardNodeView} value={commonCardView} disabled={!editable || pending} onChange={event => switchCardView(event.target.value)}>
              {!commonCardView && <option value="">{t.mixed}</option>}
              {visionCardViewOptions.map(option => <option key={option.id} value={option.id}>{option.title}</option>)}
            </select>
          </div>}
          {selectedImage && <div className="vision-selected-row">
            <PencilLine size={13} />
            <input className="control-field" placeholder={t.imageCaption} aria-label={t.imageCaption} value={captionDraft} disabled={!editable || pending} onChange={event => setCaptionDraft(event.target.value)} />
            <Button size="sm" variant="outline" disabled={!editable || pending || !captionDraft.trim()} onClick={applyImageCaption}><ReservedText values={{ en: text.en.ok, ru: text.ru.ok }} /></Button>
          </div>}
          {selectedImage && <p className="vision-ref-note"><ReservedText values={{ en: text.en.captionNote, ru: text.ru.captionNote }} /></p>}
        </section>}

        <section className="glass-panel vision-panel vision-text-refs">
          <div className="panel-head"><h3 className="panel-title"><Type size={14} aria-hidden="true" /><ReservedText values={{ en: text.en.textRefs, ru: text.ru.textRefs }} /></h3><span className="panel-count">{textRefs.length}</span></div>
          <p className="vision-ref-note"><ReservedText values={{ en: text.en.textRefHint, ru: text.ru.textRefHint }} /></p>
          {textRefs.map(ref => ref.kind === 'card' && ref.cardId
            ? <button key={ref.token} className="vision-ref-row" onClick={() => openCardFromBoard(ref.cardId!)}>
                <span className="vision-ref-kind">$</span><span title={ref.title ?? undefined}>{ref.title ?? t.cardNotFound}<small>{ref.token}</small></span><ArrowUpRight size={13} />
              </button>
            : <span key={ref.token} className="vision-ref-row"><span className="vision-ref-kind">{ref.kind === 'deck' ? '$$' : '@'}</span>
                <span title={ref.title ?? undefined}>{ref.title ?? (ref.kind === 'deck' ? t.deckNotFound : t.memberNotFound)}<small>{ref.token}</small></span></span>)}
          {!textRefs.length && <EmptyState variant="quiet" message={<ReservedText values={{ en: text.en.noTextRefs, ru: text.ru.noTextRefs }} />} />}
        </section>
      </div>
      </>)}
    </aside></div>
    <ShortcutsHelp screens={visionShortcutScreens} writable={snapshot.writable && snapshot.source === 'sandbox'} vision />
  </section>;
}
