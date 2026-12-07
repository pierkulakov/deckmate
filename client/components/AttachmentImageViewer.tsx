import { useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { ChevronLeft, ChevronRight, Download, Maximize, X, ZoomIn, ZoomOut } from 'lucide-react';
import type { CardAttachment } from '../../src/catalog-contracts.ts';
import type { DataSource } from '../../src/workspace-contracts.ts';
import { attachmentFileUrl } from '../attachments.ts';
import { Button } from './ui/button.tsx';
import { defineText, useText } from '../i18n.ts';
import { moveFocus } from '../focus.ts';
import { formatShortcut } from '../shortcut-format.ts';
import { DecodedImage } from './DecodedImage.tsx';

const text = defineText({
  zoomOut: 'Zoom out',
  zoomIn: 'Zoom in',
  resetZoom: 'Reset zoom',
  download: (name: string) => `Download ${name}`,
  close: 'Close viewer',
  closeShortcut: (key: string) => `Close (${key})`,
  hint: (key: string) => `Wheel — zoom · ${key} — close`,
  panHint: 'Drag or press Shift + arrow keys to pan.',
  touchHint: 'Use the zoom and close buttons above.',
  touchPanHint: 'Drag to pan.',
  noDescription: (name: string) => `${name} — no image description`,
}, {
  zoomOut: 'Уменьшить',
  zoomIn: 'Увеличить',
  resetZoom: 'Сбросить масштаб',
  download: (name: string) => `Скачать ${name}`,
  close: 'Закрыть просмотр',
  closeShortcut: (key: string) => `Закрыть (${key})`,
  hint: (key: string) => `Колесо — масштаб · ${key} — закрыть`,
  panHint: 'Для сдвига перетащите изображение или нажмите Shift + стрелки.',
  touchHint: 'Кнопки масштаба и закрытия — вверху.',
  touchPanHint: 'Перетащите изображение, чтобы сдвинуть его.',
  noDescription: (name: string) => `${name} — нет описания изображения`,
});

interface AttachmentImageViewerProps {
  images: CardAttachment[];
  index: number;
  source: DataSource;
  description?: string;
  /** Arrow direction follows the selected list order. */
  previousLabel: string;
  nextLabel: string;
  onIndexChange: (index: number) => void;
  onClose: () => void;
}

function clampZoom(value: number): number {
  return Math.min(8, Math.max(1, Math.round(value * 100) / 100));
}

/** Image viewer with zoom, pan, and navigation between the card's images. */
export function AttachmentImageViewer({ images, index, source, description, previousLabel, nextLabel, onIndexChange, onClose }: AttachmentImageViewerProps) {
  const [{ zoom, offset }, setView] = useState({ zoom: 1, offset: { x: 0, y: 0 } });
  const t = useText(text);
  const [dragging, setDragging] = useState(false);
  const dragStart = useRef<{ id: number; pointerX: number; pointerY: number; offsetX: number; offsetY: number } | null>(null);
  const stage = useRef<HTMLDivElement>(null);
  const pan = useRef<HTMLDivElement>(null);
  const opener = useRef(document.activeElement instanceof HTMLElement ? document.activeElement : null);
  const image = images[index];
  const first = index === 0;
  const last = index === images.length - 1;

  useEffect(() => { reset(); }, [image?.file]);
  useEffect(() => {
    if (zoom === 1) endPan();
  }, [zoom]);

  useEffect(() => {
    const node = stage.current;
    if (!node) return;
    // 2026-11-18: resizing can reduce the range of a previously panned image.
    const observer = new ResizeObserver(() => {
      setView(previous => {
        const offset = limitOffset(previous.offset, previous.zoom);
        return offset.x === previous.offset.x && offset.y === previous.offset.y ? previous : { ...previous, offset };
      });
    });
    observer.observe(node);
    // 2026-11-18: wheel zoom needs a non-passive listener to prevent the page from scrolling.
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      changeZoom(event.deltaY < 0 ? 1.15 : 1 / 1.15);
    };
    node.addEventListener('wheel', onWheel, { passive: false });
    window.addEventListener('blur', endPan);
    return () => { observer.disconnect(); node.removeEventListener('wheel', onWheel); window.removeEventListener('blur', endPan); };
  }, []);

  function limitOffset(offset: { x: number; y: number }, zoom: number) {
    const image = pan.current?.querySelector('img');
    const stageBox = stage.current;
    if (!image?.naturalWidth || !stageBox || zoom === 1) return { x: 0, y: 0 };
    const fit = Math.min(1, image.clientWidth / image.naturalWidth, image.clientHeight / image.naturalHeight);
    const x = Math.max(0, (image.naturalWidth * fit * zoom - stageBox.clientWidth) / 2);
    const y = Math.max(0, (image.naturalHeight * fit * zoom - stageBox.clientHeight) / 2);
    return { x: Math.max(-x, Math.min(x, offset.x)), y: Math.max(-y, Math.min(y, offset.y)) };
  }

  function changeZoom(factor: number) {
    setView(previous => {
      const zoom = clampZoom(previous.zoom * factor);
      // 2026-11-11: zoom and offset change together so a fitted image is never painted off-centre.
      return { zoom, offset: limitOffset(previous.offset, zoom) };
    });
  }

  function reset() { setView({ zoom: 1, offset: { x: 0, y: 0 } }); endPan(); }

  function startPan(event: ReactPointerEvent<HTMLDivElement>) {
    if (zoom === 1 || event.button !== 0 || dragStart.current) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    dragStart.current = { id: event.pointerId, pointerX: event.clientX, pointerY: event.clientY, offsetX: offset.x, offsetY: offset.y };
    setDragging(true);
  }

  function movePan(event: ReactPointerEvent<HTMLDivElement>) {
    const start = dragStart.current;
    if (!start || start.id !== event.pointerId || zoom === 1) return;
    const offset = { x: start.offsetX + event.clientX - start.pointerX, y: start.offsetY + event.clientY - start.pointerY };
    setView(previous => ({ ...previous, offset: limitOffset(offset, previous.zoom) }));
  }

  function endPan() {
    const start = dragStart.current;
    dragStart.current = null;
    if (start && pan.current?.hasPointerCapture(start.id)) pan.current.releasePointerCapture(start.id);
    setDragging(false);
  }

  function endPointerPan(event: ReactPointerEvent<HTMLDivElement>) {
    if (dragStart.current?.id === event.pointerId) endPan();
  }

  function onKeyDown(event: ReactKeyboardEvent<HTMLDivElement>) {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.shiftKey && zoom > 1 && ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) {
      event.preventDefault();
      event.stopPropagation();
      const step = 40;
      const dx = Number(event.key === 'ArrowLeft') - Number(event.key === 'ArrowRight');
      const dy = Number(event.key === 'ArrowUp') - Number(event.key === 'ArrowDown');
      setView(previous => ({ ...previous, offset: limitOffset({ x: previous.offset.x + dx * step, y: previous.offset.y + dy * step }, previous.zoom) }));
      return;
    }
    if (event.shiftKey) return;
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    event.stopPropagation();
    if (event.key === 'ArrowLeft' && !first) onIndexChange(index - 1);
    if (event.key === 'ArrowRight' && !last) onIndexChange(index + 1);
  }

  if (!image) return null;
  const escapeShortcut = formatShortcut({ key: 'Escape' });
  return <Dialog.Root open onOpenChange={open => { if (!open) onClose(); }}>
    <Dialog.Portal>
      <Dialog.Overlay className="attachment-viewer-overlay" />
      <Dialog.Content className="attachment-viewer" onKeyDown={onKeyDown}
        onCloseAutoFocus={event => { event.preventDefault(); if (opener.current?.isConnected) moveFocus(opener.current); }}>
        <header className="attachment-viewer-bar">
          <div className="attachment-viewer-name"><Dialog.Title dir="auto">{image.name}</Dialog.Title><span aria-live="polite">{index + 1} / {images.length}</span></div>
          <div className="attachment-viewer-tools">
            <Button type="button" variant="ghost" size="icon" aria-label={t.zoomOut} title={t.zoomOut} disabled={zoom <= 1} onClick={() => changeZoom(1 / 1.25)}><ZoomOut size={17} /></Button>
            <span className="attachment-viewer-zoom" aria-live="polite">{Math.round(zoom * 100)}%</span>
            <Button type="button" variant="ghost" size="icon" aria-label={t.zoomIn} title={t.zoomIn} disabled={zoom >= 8} onClick={() => changeZoom(1.25)}><ZoomIn size={17} /></Button>
            <Button type="button" variant="ghost" size="icon" aria-label={t.resetZoom} title={t.resetZoom} disabled={zoom === 1 && offset.x === 0 && offset.y === 0} onClick={reset}><Maximize size={17} /></Button>
            <a className="ui-button button-ghost button-size-icon" href={attachmentFileUrl(source, image.file)} download={image.name} aria-label={t.download(image.name)} title={t.download(image.name)}><Download size={17} /></a>
            <Dialog.Close asChild><Button type="button" variant="ghost" size="icon" aria-label={t.close} title={t.closeShortcut(escapeShortcut.display)}><X size={19} /></Button></Dialog.Close>
          </div>
        </header>
        <div ref={stage} className="attachment-viewer-stage">
          <div ref={pan} className={'attachment-viewer-pan' + (dragging ? ' is-dragging' : '')} data-zoomed={zoom > 1 || undefined}
            onPointerDown={startPan} onPointerMove={movePan} onPointerUp={endPointerPan} onPointerCancel={endPointerPan} onLostPointerCapture={endPointerPan} onDoubleClick={reset}>
            <DecodedImage src={attachmentFileUrl(source, image.file)} alt={description || t.noDescription(image.name)} draggable={false}
              style={{ transform: `translate(${offset.x}px, ${offset.y}px) scale(${zoom})` }} />
          </div>
          {!first && <Button type="button" variant="ghost" size="icon" className="attachment-viewer-arrow attachment-viewer-previous" aria-label={previousLabel} title={previousLabel} onClick={() => onIndexChange(index - 1)}><ChevronLeft size={26} /></Button>}
          {!last && <Button type="button" variant="ghost" size="icon" className="attachment-viewer-arrow attachment-viewer-next" aria-label={nextLabel} title={nextLabel} onClick={() => onIndexChange(index + 1)}><ChevronRight size={26} /></Button>}
        </div>
        <Dialog.Description className="attachment-viewer-hint" asChild><footer>
          <span className="attachment-viewer-hint-pointer">{t.hint(escapeShortcut.display)}</span>
          <span className="attachment-viewer-hint-touch">{t.touchHint}</span>
          {zoom > 1 && <><span className="attachment-viewer-hint-pointer">{t.panHint}</span><span className="attachment-viewer-hint-touch">{t.touchPanHint}</span></>}
        </footer></Dialog.Description>
      </Dialog.Content>
    </Dialog.Portal>
  </Dialog.Root>;
}
