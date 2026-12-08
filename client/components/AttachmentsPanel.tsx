import { useCallback, useEffect, useEffectEvent, useId, useRef, useState, type ReactNode } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import { ArrowDownUp, Check, Copy, Download, Eye, File, FileText, Filter, FolderOpen, Image as ImageIcon, LoaderCircle, ExternalLink, Trash2, X } from 'lucide-react';
import type { Node as MarkdownNode } from 'unist';
import type { CardAttachment, CardAttachments, CatalogCard, CatalogView } from '../../src/catalog-contracts.ts';
import { markdownParser } from '../../src/markdown-model.ts';
import type { CatalogAction } from '../useCatalog.ts';
import { Button } from './ui/button.tsx';
import { AttachmentImageViewer } from './AttachmentImageViewer.tsx';
import { DecodedImage } from './DecodedImage.tsx';
import { CardOwnerAvatar } from './CardQuickSettings.tsx';
import {
  attachmentAddedByLabel, attachmentFileUrl, attachmentSource,
  fetchCardAttachments, formatAttachmentDate, formatAttachmentSize, readAttachmentAsDataUrl,
  readAttachmentSortOrder, sortAttachmentFiles, validateAttachmentFile, writeAttachmentSortOrder,
  type AttachmentSortOrder, type AttachmentTypeFilter,
} from '../attachments.ts';
import { defineText, englishPlural, russianPlural, textNow, useText } from '../i18n.ts';
import { failureMessage } from '../failure-message.ts';
import { copyText } from '../clipboard.ts';
import { attachmentMarkdown, removeAttachmentLinks } from '../attachment-markdown.ts';
import { subscribeCardAttachments } from '../card-attachment-events.ts';
import { ErrorState } from './ErrorState.tsx';
import { LoadingState } from './LoadingState.tsx';
import { EmptyState } from './EmptyState.tsx';
import { formatShortcut } from '../shortcut-format.ts';
import { moveFocus } from '../focus.ts';
import { useHeldWhileClosing } from './ui/held-while-closing.tsx';
import { usePanelExit } from '../usePanelExit.ts';
import '../attachments-panel.css';

const text = defineText({
  loadFailed: 'Could not load attachments.',
  loading: 'Loading attachments…',
  empty: 'No attachments yet.',
  attachments: 'Attachments',
  pasteFailed: 'The attachment was saved, but the image could not be inserted into the text because the card text changed. Paste it again.',
  readFailed: 'Could not read the file.',
  notSaved: (name: string) => `“${name}”: attachment not saved. Check that the list is current and try again.`,
  notRemoved: 'Attachment not removed. Refresh the list and try again.',
  linksNotRemoved: 'Nothing was deleted: the card text changed. Try again.',
  usedInText: (count: number) => count === 1 ? 'This file is inserted in the card text. Remove the link from the text too?'
    : `This file is inserted in the card text ${count} times. Remove the links from the text too?`,
  deleteCopy: 'This permanently deletes the attached copy.',
  deleteCopyWithLinks: 'This permanently deletes the attached copy. Any links you keep will stop working.',
  removeWithLinks: 'Delete and remove from text',
  removeKeepText: 'Delete, keep text',
  cancel: 'Cancel',
  heading: (count: number) => `${count} attached ${englishPlural(count, 'file', 'files')}`,
  previousNewest: 'Previous image (newer)',
  previousOldest: 'Previous image (older)',
  nextNewest: 'Next image (older)',
  nextOldest: 'Next image (newer)',
  panel: (title: string) => `Card attachments ${title}`,
  uploadHint: (shortcut: string) => `PNG, JPEG, WebP, GIF, PDF · up to 10 MB · ${shortcut} — paste`,
  saving: 'Saving…',
  copyLink: 'Copy link for the card text',
  copied: 'Copied',
  copyFailed: 'Could not copy',
  download: (name: string) => `Download ${name}`,
  remove: (name: string) => `Delete ${name}`,
  removeAttachment: 'Delete attachment',
  view: (name: string) => `View ${name}`,
  missing: 'file missing',
  emptyFilter: 'No attachments of this type.',
  allFiles: 'All files',
  images: 'Images',
  documents: 'Documents',
  newestFirst: 'Newest first',
  oldestFirst: 'Oldest first',
  filterByType: 'Filter by type',
  sort: 'Sort',
  closePanel: 'Close attachments',
  dropAttachmentOr: 'Drop attachment or',
  browse: 'browse',
  projectFile: 'Project file',
  projectFiles: 'Project files',
  projectPath: 'Path relative to the project root',
  attachFile: 'Attach link',
  openFile: 'Open',
  revealFile: 'Show in folder',
  detachFile: 'Detach link',
  fileNotFound: 'File not found',
  openFailed: 'Could not open the project file.',
  unsafeFileType: 'Opening this file type is blocked; use Show in folder instead.',
}, {
  loadFailed: 'Не удалось загрузить вложения.',
  loading: 'Загружаем вложения…',
  empty: 'Вложений пока нет.',
  attachments: 'Вложения',
  pasteFailed: 'Вложение сохранено, но вставить картинку в текст не удалось — текст карточки изменился. Повторите вставку.',
  readFailed: 'Не удалось прочитать файл.',
  notSaved: (name: string) => `«${name}»: вложение не сохранено. Проверьте актуальность списка и повторите.`,
  notRemoved: 'Вложение не удалено. Обновите список и повторите действие.',
  linksNotRemoved: 'Ничего не удалено: текст карточки изменился. Повторите действие.',
  usedInText: (count: number) => count === 1 ? 'Файл вставлен в текст карточки. Убрать ссылку из текста тоже?'
    : `Файл вставлен в текст карточки (${count}). Убрать ссылки из текста тоже?`,
  deleteCopy: 'Прикреплённая копия будет удалена без возможности отмены.',
  deleteCopyWithLinks: 'Прикреплённая копия будет удалена без возможности отмены. Оставленные в тексте ссылки перестанут работать.',
  removeWithLinks: 'Удалить и убрать из текста',
  removeKeepText: 'Удалить, текст оставить',
  cancel: 'Отмена',
  heading: (count: number) => `${count} ${russianPlural(count, 'вложение', 'вложения', 'вложений')}`,
  previousNewest: 'Предыдущее изображение (новее)',
  previousOldest: 'Предыдущее изображение (старее)',
  nextNewest: 'Следующее изображение (старее)',
  nextOldest: 'Следующее изображение (новее)',
  panel: (title: string) => `Вложения карточки ${title}`,
  uploadHint: (shortcut: string) => `PNG, JPEG, WebP, GIF, PDF · до 10 МБ · ${shortcut} — вставка из буфера`,
  saving: 'Сохранение…',
  copyLink: 'Скопировать ссылку для текста',
  copied: 'Скопировано',
  copyFailed: 'Не удалось скопировать',
  download: (name: string) => `Скачать ${name}`,
  remove: (name: string) => `Удалить ${name}`,
  removeAttachment: 'Удалить вложение',
  view: (name: string) => `Просмотреть ${name}`,
  missing: 'файл отсутствует',
  emptyFilter: 'Вложений этого типа нет.',
  allFiles: 'Все файлы',
  images: 'Изображения',
  documents: 'Документы',
  newestFirst: 'Сначала новые',
  oldestFirst: 'Сначала старые',
  filterByType: 'Фильтр по типу',
  sort: 'Сортировка',
  closePanel: 'Закрыть вложения',
  dropAttachmentOr: 'Перетащите вложение или',
  browse: 'выберите файл',
  projectFile: 'Файл проекта',
  projectFiles: 'Файлы проекта',
  projectPath: 'Путь от корня проекта',
  attachFile: 'Прикрепить ссылку',
  openFile: 'Открыть',
  revealFile: 'Показать в папке',
  detachFile: 'Открепить ссылку',
  fileNotFound: 'Файл не найден',
  openFailed: 'Не удалось открыть файл проекта.',
  unsafeFileType: 'Открытие этого типа заблокировано; доступно «Показать в папке».',
});

interface AttachmentsPanelProps {
  card: CatalogCard;
  catalog: CatalogView;
  writable: boolean;
  onEdit: (action: CatalogAction) => Promise<boolean>;
  resource?: ReturnType<typeof useCardAttachments>;
  token?: string;
  /** The open card passes its section close; a standalone panel has no head control. */
  onClose?: () => void;
}

type UploadOrigin = 'browse' | 'drop' | 'paste';

function attachmentDescription(card: CatalogCard, image: CardAttachment): string | undefined {
  function find(node: MarkdownNode): string | undefined {
    if (node.type === 'image' && 'alt' in node && typeof node.alt === 'string' && node.position) {
      const alt = node.alt.trim();
      const link = card.markdown.slice(node.position.start.offset, node.position.end.offset);
      if (alt && alt !== image.name && removeAttachmentLinks(link, card.path, image.file).count) return alt;
    }
    if ('children' in node && Array.isArray(node.children)) {
      for (const child of node.children) {
        const alt = find(child);
        if (alt) return alt;
      }
    }
  }
  return find(markdownParser.parse(card.markdown));
}

/** The preview count and open panel share one revision and the same attachment event subscription. */
export function useCardAttachments(cardId: string, source = attachmentSource(), enabled = true) {
  const [view, setView] = useState<CardAttachments | null>(null);
  const [loadedIdentity, setLoadedIdentity] = useState('');
  const [listFailure, setListFailure] = useState('');
  const [loading, setLoading] = useState(true);
  const operationInFlight = useRef(false);
  const reloadPending = useRef(false);
  const loadEpoch = useRef(0);
  const mounted = useRef(false);
  const identity = source + ':' + cardId;
  const currentIdentity = useRef(identity);
  currentIdentity.current = identity;
  const load = useCallback(async () => {
    if (!mounted.current || currentIdentity.current !== identity) return;
    const epoch = ++loadEpoch.current;
    setLoading(true);
    try {
      const next = await fetchCardAttachments(source, cardId);
      if (epoch !== loadEpoch.current || currentIdentity.current !== identity) return;
      if (!next || !Array.isArray(next.files) || (next.projectFiles !== undefined && !Array.isArray(next.projectFiles)) || !Array.isArray(next.warnings) || typeof next.hash !== 'string') {
        throw new Error(textNow(text).loadFailed);
      }
      setView(next);
      setLoadedIdentity(identity);
      setListFailure('');
      return next;
    } catch (failure) {
      if (epoch !== loadEpoch.current) return;
      setListFailure(failureMessage(failure, textNow(text).loadFailed));
    } finally {
      if (epoch === loadEpoch.current) setLoading(false);
    }
  }, [cardId, source, identity]);

  useEffect(() => {
    if (!enabled) return;
    mounted.current = true;
    const unsubscribe = subscribeCardAttachments(source, cardId, () => {
      if (operationInFlight.current) { reloadPending.current = true; return; }
      void load();
    });
    setView(null);
    setListFailure('');
    reloadPending.current = false;
    void load();
    return () => { mounted.current = false; loadEpoch.current += 1; unsubscribe(); };
  }, [cardId, source, load, enabled]);

  return { view: loadedIdentity === identity ? view : null, listFailure, loading, setLoading, operationInFlight, reloadPending, loadEpoch, load, source };
}

export function AttachmentsPanel({ card, catalog, writable, onEdit, resource, token, onClose }: AttachmentsPanelProps) {
  const local = useCardAttachments(card.id, undefined, !resource);
  const { view, listFailure, loading, setLoading, operationInFlight, reloadPending, loadEpoch, load, source } = resource ?? local;
  const t = useText(text);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [uploadError, setUploadError] = useState('');
  const [notice, setNotice] = useState('');
  const [filter, setFilter] = useState<AttachmentTypeFilter>('all');
  const [sortOrder, setSortOrder] = useState<AttachmentSortOrder>(readAttachmentSortOrder);
  const [dragActive, setDragActive] = useState(false);
  const [viewerIndex, setViewerIndex] = useState<number | null>(null);
  const [pendingRemoval, setPendingRemoval] = useState<{ attachment: CardAttachment; opener: HTMLButtonElement } | null>(null);
  const [projectFile, setProjectFile] = useState('');
  const fileInput = useRef<HTMLInputElement>(null);
  const panel = useRef<HTMLElement>(null);
  const cancelRemoval = useRef<HTMLButtonElement>(null);
  const uploadHintId = useId();
  const projectPathId = useId();
  // 2026-11-18: an empty hash from a successful read is the valid first-write revision.
  // 2026-11-22: a background reload keeps the last confirmed view and must not block uploads: a stale hash is
  // rejected by the server with a visible error, while blocking silently dropped pasted and dragged files.
  const writeReady = writable && view !== null && !listFailure;
  const uploadDisabled = !writeReady || busy || Boolean(pendingRemoval) || viewerIndex !== null;
  const sortedFiles = view ? sortAttachmentFiles([...view.files, ...(view.projectFiles ?? [])], sortOrder) : [];
  const images = sortedFiles.filter(file => file.kind === 'image' && !file.missing);
  // 2026-11-29: a list refresh can take the viewed image away (another tab, an agent, a file that went missing). The
  // viewer unmounts then; an index left behind kept every way to add a file disabled with nothing on screen to close.
  if (viewerIndex !== null && !images[viewerIndex]) setViewerIndex(null);
  const visibleFiles = sortedFiles.filter(file => filter === 'all' || file.kind === filter);
  const members = catalog.members ?? [];
  const filterOptions: { key: AttachmentTypeFilter; label: string }[] = [
    { key: 'all', label: t.allFiles }, { key: 'image', label: t.images }, { key: 'pdf', label: t.documents },
    { key: 'project-file', label: t.projectFiles },
  ];
  const sortOptions: { key: AttachmentSortOrder; label: string }[] = [
    { key: 'newest', label: t.newestFirst }, { key: 'oldest', label: t.oldestFirst },
  ];

  function finishOperation() {
    operationInFlight.current = false;
    setBusy(false);
    setLoading(false);
    if (reloadPending.current) {
      reloadPending.current = false;
      void load();
    }
  }

  /** Pasting also inserts the uploaded images into the card text; every pasted link is collected
   *  and written in a single edit, because each write replaces the text and would drop earlier links. */
  async function uploadFiles(selected: File[], origin: UploadOrigin) {
    if (uploadDisabled || operationInFlight.current || selected.length === 0 || !view) return;
    let revision = view;
    operationInFlight.current = true;
    loadEpoch.current += 1;
    setBusy(true);
    setError('');
    setUploadError('');
    setNotice('');
    const pastedImages: string[] = [];
    try {
      for (const file of selected) {
        const problem = validateAttachmentFile(file);
        if (problem) { setUploadError(problem); continue; }
        let dataUrl: string;
        try { dataUrl = await readAttachmentAsDataUrl(file); }
        catch (failure) { setUploadError(failure instanceof Error ? failure.message : t.readFailed); continue; }
        const saved = await onEdit({ action: 'upload-attachment', cardId: card.id, attachmentsHash: revision.hash,
          dataUrl, fileName: file.name, addedBy: null }); // The server sets the author from x-deckmate-actor.
        if (!saved) { setUploadError(t.notSaved(file.name)); break; }
        const next = await load();
        // 2026-11-18: a failed refresh cannot authorize the next write in this batch.
        if (!next) break;
        revision = next;
        if (origin === 'paste' && file.type !== 'application/pdf') {
          const newest = sortAttachmentFiles(next.files, 'newest')[0];
          if (newest && newest.kind === 'image') pastedImages.push(attachmentMarkdown(card.path, newest));
        }
      }
      if (!pastedImages.length) return;
      const markdown = `${card.markdown.replace(/\s+$/u, '')}\n\n${pastedImages.join('\n')}\n`;
      const inserted = await onEdit({ action: 'update-card-content', cardId: card.id, sourceHash: card.sourceHash, title: card.title, markdown });
      if (!inserted) setNotice(t.pasteFailed);
    } finally {
      finishOperation();
    }
  }

  function requestRemoval(attachment: CardAttachment, opener: HTMLButtonElement) {
    if (!writeReady || operationInFlight.current) return;
    if (attachment.kind === 'project-file') { void removeAttachment(attachment, false); return; }
    setPendingRemoval({ attachment, opener });
  }

  async function removeAttachment(attachment: CardAttachment, dropLinks: boolean) {
    if (!writeReady || !view || operationInFlight.current) return;
    const { file, kind } = attachment;
    const entries = kind === 'project-file' ? view.projectFiles : view.files;
    if (!entries?.some(entry => entry.file === file && entry.name === attachment.name)) return;
    operationInFlight.current = true;
    loadEpoch.current += 1;
    setPendingRemoval(null);
    setBusy(true);
    setError('');
    setNotice('');
    try {
      // The text goes first: if it changed meanwhile, nothing is deleted and the person can retry on fresh text.
      if (dropLinks) {
        const { markdown } = removeAttachmentLinks(card.markdown, card.path, file);
        const cleaned = await onEdit({ action: 'update-card-content', cardId: card.id, sourceHash: card.sourceHash, title: card.title, markdown });
        if (!cleaned) { setError(t.linksNotRemoved); return; }
      }
      const action = kind === 'project-file' ? 'detach-project-file' : 'remove-attachment';
      const saved = await onEdit({ action, cardId: card.id, attachmentsHash: view.hash, file });
      if (saved) await load();
      else setError(t.notRemoved);
    } finally { finishOperation(); }
  }

  function changeSortOrder(next: AttachmentSortOrder) {
    setSortOrder(next);
    writeAttachmentSortOrder(next);
  }

  async function attachProjectFile() {
    if (!writeReady || !view || operationInFlight.current || !projectFile.trim()) return;
    operationInFlight.current = true;
    loadEpoch.current += 1;
    setBusy(true);
    setError('');
    try {
      const saved = await onEdit({ action: 'attach-project-file', cardId: card.id, attachmentsHash: view.hash,
        file: projectFile.trim().replaceAll('\\', '/') });
      if (saved) { setProjectFile(''); await load(); }
      else setError(t.notSaved(projectFile));
    } finally { finishOperation(); }
  }

  async function openProjectFile(file: string, action: 'open' | 'reveal') {
    if (!token || operationInFlight.current) return;
    operationInFlight.current = true;
    setBusy(true);
    setError('');
    try {
      const response = await fetch(`/api/attachments/${action}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'x-deckmate-token': token },
        body: JSON.stringify({ source, cardId: card.id, file }),
      });
      if (!response.ok) {
        const result = await response.json().catch(() => null) as { message?: string } | null;
        throw new Error(result?.message || t.openFailed);
      }
    } catch (failure) {
      setError(failureMessage(failure, t.openFailed));
      await load();
    } finally { finishOperation(); }
  }

  const onPaste = useEffectEvent((event: ClipboardEvent) => {
      if (uploadDisabled || operationInFlight.current) return;
      // 2026-11-07: the listener is on document so a screenshot pasted onto the open card lands here even with no focus;
      // a paste into some other text field belongs to that field and must not become an attachment.
      const target = event.target instanceof HTMLElement ? event.target : null;
      const editingElsewhere = target !== null && (target.isContentEditable || target.matches('input, textarea, select'));
      if (editingElsewhere) return;
      const files = Array.from(event.clipboardData?.files ?? []);
      if (files.length === 0) return;
      event.preventDefault();
      void uploadFiles(files, 'paste');
  });
  useEffect(() => {
    if (!writable) return;
    const listener = (event: ClipboardEvent) => onPaste(event);
    document.addEventListener('paste', listener);
    return () => document.removeEventListener('paste', listener);
  }, [writable]);

  const count = sortedFiles.length;
  // Empty panels invite uploads; populated panels show the attached file count.
  let heading = t.attachments;
  // 2026-11-22: the head names the section like every other card section; a count replaces the name once files exist.
  if (view && count > 0) heading = t.heading(count);
  const hasMessages = Boolean(error || notice || (view && view.warnings.length > 0));
  const previousImageLabel = sortOrder === 'newest' ? t.previousNewest : t.previousOldest;
  const nextImageLabel = sortOrder === 'newest' ? t.nextNewest : t.nextOldest;
  const removalCount = pendingRemoval ? removeAttachmentLinks(card.markdown, card.path, pendingRemoval.attachment.file).count : 0;
  const removalAvailable = writeReady && view?.files.some(file => file.file === pendingRemoval?.attachment.file && file.name === pendingRemoval.attachment.name);

  return <section ref={panel} tabIndex={-1} className={'attachments-panel' + (dragActive && !uploadDisabled ? ' is-drop-target' : '')} aria-label={t.panel(card.title)} aria-busy={busy || loading}
    onDragOver={event => { if (!uploadDisabled) { event.preventDefault(); setDragActive(true); } }}
    onDragLeave={event => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragActive(false); }}
    onDrop={event => { event.preventDefault(); setDragActive(false); if (!uploadDisabled) void uploadFiles(Array.from(event.dataTransfer.files), 'drop'); }}>
    <header className="attachments-heading">
      <h2 className="panel-title">{heading}</h2>
      {count > 0 && <div className="attachments-tools">
        <AttachmentsMenu label={t.filterByType} icon={<Filter size={16} />} active={filter !== 'all'} value={filter} options={filterOptions} onChange={setFilter} />
        <AttachmentsMenu label={t.sort} icon={<ArrowDownUp size={16} />} active={false} value={sortOrder} options={sortOptions} onChange={changeSortOrder} />
      </div>}
      {onClose && <Button type="button" variant="ghost" size="icon" aria-label={t.closePanel} title={t.closePanel} onClick={onClose}><X size={16} aria-hidden="true" /></Button>}
    </header>
    {/* 2026-11-22: the empty line answers first, right under the head; the ways to add a file follow it. */}
    {view && count === 0 && !loading && !listFailure && <EmptyState className="attachments-empty" message={t.empty} />}
    {(writable || hasMessages) && <div className="attachments-add">
      {writable && <div className="attachments-drop">
        <input ref={fileInput} type="file" multiple hidden disabled={uploadDisabled} accept="image/png,image/jpeg,image/webp,image/gif,application/pdf"
          onChange={(event) => { void uploadFiles(Array.from(event.target.files ?? []), 'browse'); event.target.value = ''; }} />
        <span className="attachments-drop-text">{t.dropAttachmentOr} <button type="button" className="attachments-browse" disabled={uploadDisabled}
           aria-describedby={uploadHintId} onClick={() => fileInput.current?.click()}>{t.browse}</button></span>
        <p className="attachments-hint" id={uploadHintId}>{t.uploadHint(formatShortcut({ key: 'KeyV', modifiers: ['primary'] }).display)}</p>
        {uploadError && <p className="attachments-message is-error" role="alert">{uploadError}</p>}
        {busy && <LoaderCircle size={14} className="spin attachments-busy" aria-label={t.saving} />}
      </div>}
      {writable && <form className="attachments-project-form" onSubmit={event => { event.preventDefault(); void attachProjectFile(); }}>
        <label><span>{t.projectFile}</span><input className="control-field" value={projectFile} maxLength={1000} spellCheck={false} aria-describedby={projectPathId} disabled={uploadDisabled}
           onChange={event => setProjectFile(event.target.value)} /></label>
        <p className="attachments-hint" id={projectPathId}>{t.projectPath}</p>
        <Button type="submit" variant="outline" size="sm" disabled={uploadDisabled || !projectFile.trim()}>{t.attachFile}</Button>
      </form>}
      {error && <p className="attachments-message is-error" role="alert">{error}</p>}
      {notice && <p className="attachments-message" role="status">{notice}</p>}
      {view !== null && view.warnings.length > 0 && <p className="attachments-message" role="status">{view.warnings.join(' · ')}</p>}
    </div>}
    <ErrorState variant="inline" className="attachments-message is-error" message={listFailure} pending={loading} onRetry={load} />
    {loading && !view && !listFailure && <LoadingState variant="skeleton" message={t.loading} />}
    <LoadingState variant="keep-data" active={loading && Boolean(view)} message={t.loading} />
    <ul className="attachments-list">
      {visibleFiles.map(file => {
        const viewable = file.kind === 'image' && !file.missing;
        const author = attachmentAddedByLabel(catalog, file.addedBy);
        let fileIcon = <FileText size={16} />;
        if (file.kind === 'image') fileIcon = <ImageIcon size={16} />;
        if (file.kind === 'project-file') fileIcon = <File size={16} />;
        return <li key={file.file} className="attachments-row">
          <div className="attachments-row-head">
            <CardOwnerAvatar owner={file.addedBy} members={members} />
            <span className="attachments-row-author" title={author}>{author}</span>
            <time className="attachments-row-when" dateTime={file.addedAt}>{formatAttachmentDate(file.addedAt)}</time>
            <span className="attachments-row-size">{formatAttachmentSize(file.bytes)}</span>
            <div className="attachments-row-actions">
              {viewable && <Button type="button" variant="ghost" size="icon" aria-label={t.view(file.name)} title={t.view(file.name)}
                onClick={() => setViewerIndex(images.indexOf(file))}><Eye size={16} /></Button>}
              {file.kind !== 'project-file' && <AttachmentCopyButton cardPath={card.path} attachment={file} />}
              {!file.missing && file.kind !== 'project-file' && <a className="ui-button button-ghost button-size-icon" href={attachmentFileUrl(source, file.file)} download={file.name} aria-label={t.download(file.name)} title={t.download(file.name)}><Download size={16} /></a>}
              {writable && <Button type="button" variant="ghost" size="icon" className="attachments-remove" aria-label={file.kind === 'project-file' ? t.detachFile : t.remove(file.name)} title={file.kind === 'project-file' ? t.detachFile : t.removeAttachment} disabled={busy || !writeReady} onClick={event => requestRemoval(file, event.currentTarget)}><Trash2 size={16} /></Button>}
            </div>
          </div>
          <div className={'attachments-file' + (viewable ? ' has-preview' : '')}>{fileIcon}<span dir="auto">{file.name}</span>{file.missing && <small>{file.kind === 'project-file' ? t.fileNotFound : t.missing}</small>}</div>
          {viewable && <button type="button" className="attachments-preview" aria-label={t.view(file.name)} onClick={() => setViewerIndex(images.indexOf(file))}><DecodedImage src={attachmentFileUrl(source, file.file)} alt="" loading="lazy" /></button>}
          {file.kind === 'project-file' && <>
            <p className="attachments-project-path">{file.file}</p>
            {!file.missing && <div className="attachments-project-actions">
              {file.canOpen === true && <Button type="button" variant="outline" size="sm" disabled={busy || !token} onClick={() => void openProjectFile(file.file, 'open')}><ExternalLink size={14} />{t.openFile}</Button>}
              <Button type="button" variant="outline" size="sm" disabled={busy || !token} onClick={() => void openProjectFile(file.file, 'reveal')}><FolderOpen size={14} />{t.revealFile}</Button>
            </div>}
            {!file.missing && file.canOpen !== true && <p className="attachments-message">{t.unsafeFileType}</p>}
          </>}
        </li>;
      })}
    </ul>
    {count > 0 && visibleFiles.length === 0 && <EmptyState variant="filtered" message={t.emptyFilter} onReset={() => setFilter('all')} />}
    {pendingRemoval && <Dialog.Root open onOpenChange={open => { if (!open) setPendingRemoval(null); }}>
      <Dialog.Portal>
        <Dialog.Overlay className="attachments-confirm-overlay" />
        <Dialog.Content className="dialog-panel attachments-confirm" onOpenAutoFocus={event => {
          event.preventDefault(); if (cancelRemoval.current) moveFocus(cancelRemoval.current);
        }} onCloseAutoFocus={event => {
          event.preventDefault();
          const { opener } = pendingRemoval;
          if (opener.isConnected && !opener.disabled) moveFocus(opener);
          else if (panel.current) moveFocus(panel.current);
        }}>
          <header className="dialog-head"><Dialog.Title className="dialog-title">{t.removeAttachment}</Dialog.Title></header>
          <div className="dialog-body attachments-confirm-body">
            <strong dir="auto">{pendingRemoval.attachment.name}</strong>
            <Dialog.Description>{removalCount ? t.deleteCopyWithLinks : t.deleteCopy}</Dialog.Description>
            {removalCount > 0 && <p>{t.usedInText(removalCount)}</p>}
          </div>
          <footer className="dialog-foot attachments-confirm-actions">
            <Dialog.Close asChild><Button ref={cancelRemoval} type="button" size="sm" variant="ghost">{t.cancel}</Button></Dialog.Close>
            {removalCount > 0 && <Button type="button" size="sm" variant="outline" className="destructive" disabled={!removalAvailable} onClick={() => void removeAttachment(pendingRemoval.attachment, false)}>{t.removeKeepText}</Button>}
            <Button type="button" size="sm" className="destructive" disabled={!removalAvailable} onClick={() => void removeAttachment(pendingRemoval.attachment, removalCount > 0)}>{removalCount ? t.removeWithLinks : t.removeAttachment}</Button>
          </footer>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>}
    {viewerIndex !== null && images[viewerIndex] && <AttachmentImageViewer images={images} index={viewerIndex} source={source} description={attachmentDescription(card, images[viewerIndex])}
      previousLabel={previousImageLabel} nextLabel={nextImageLabel} onIndexChange={setViewerIndex} onClose={() => setViewerIndex(null)} />}
  </section>;
}

/** Panel dropdown button shared visually with the Sub Cards order and filter controls. */
function AttachmentsMenu<T extends string>({ label, icon, active, value, options, onChange }: {
  label: string; icon: ReactNode; active: boolean; value: T; options: { key: T; label: string }[]; onChange: (value: T) => void;
}) {
  const current = options.find(option => option.key === value)?.label ?? '';
  return <DropdownMenu.Root modal={false}>
    <DropdownMenu.Trigger asChild><Button type="button" variant="ghost" size="icon" className={'control-toggle control-disclosure' + (active ? ' is-on' : '')} aria-label={label} title={label + ' · ' + current}>{icon}</Button></DropdownMenu.Trigger>
    <DropdownMenu.Portal><DropdownMenu.Content className="dropdown attachments-menu" align="end" sideOffset={6} collisionPadding={12}>
      <DropdownMenu.Label className="dropdown-label">{label}</DropdownMenu.Label>
      <DropdownMenu.RadioGroup value={value} onValueChange={next => onChange(next as T)}>
        {options.map(option => <DropdownMenu.RadioItem key={option.key} value={option.key} className="dropdown-item">
          <span className="attachments-menu-check"><DropdownMenu.ItemIndicator><Check size={14} /></DropdownMenu.ItemIndicator></span>{option.label}
        </DropdownMenu.RadioItem>)}
      </DropdownMenu.RadioGroup>
    </DropdownMenu.Content></DropdownMenu.Portal>
  </DropdownMenu.Root>;
}

function AttachmentCopyButton({ cardPath, attachment }: { cardPath: string; attachment: CardAttachment }) {
  const [feedback, setFeedback] = useState<'' | 'copied' | 'failed'>('');
  const t = useText(text);
  // 2026-12-07: the chip leaves the way it rose and keeps its words until it is gone; the live region stays mounted.
  const message = useRef<HTMLSpanElement>(null);
  const shown = useHeldWhileClosing(Boolean(feedback), feedback);
  const exit = usePanelExit(Boolean(feedback), message);
  const visible = exit.mounted ? shown : '';
  useEffect(() => {
    if (!feedback) return;
    const timer = window.setTimeout(() => setFeedback(''), 1400);
    return () => window.clearTimeout(timer);
  }, [feedback]);
  async function copyLink() {
    setFeedback(await copyText(attachmentMarkdown(cardPath, attachment)) ? 'copied' : 'failed');
  }
  return <span className="attachment-copy-control">
    <Button type="button" variant="ghost" size="icon" aria-label={t.copyLink} title={t.copyLink} data-copied={feedback === 'copied' || undefined}
      onClick={() => void copyLink()}><Copy size={16} /></Button>
    <span ref={message} className="card-id-feedback attachment-copy-feedback" role="status" data-state={visible || undefined} data-leaving={exit.mounted && exit.state === 'closed' || undefined}>
      {visible === 'copied' && <><Check size={12} aria-hidden="true" />{t.copied}</>}{visible === 'failed' && t.copyFailed}
    </span>
  </span>;
}
