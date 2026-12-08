import { moveFocus } from '../focus.ts';
import { useLayoutEffect, useRef, useState } from 'react';
import { CircleAlert, LoaderCircle, RotateCcw } from 'lucide-react';
import { defineText, useText } from '../i18n.ts';
import { useLoadingVisibility } from './LoadingState.tsx';
import { Button } from './ui/button.tsx';
import './states.css';

const text = defineText({ connection: 'Deckmate is not responding. Check that it is running, then try again.', retry: 'Retry',
  retrying: 'Retrying…', savedInput: 'Did not save. Nothing was lost — try again.' },
{ connection: 'Deckmate не отвечает. Проверьте, что он запущен, и повторите.', retry: 'Повторить',
  retrying: 'Повторяем…', savedInput: 'Не сохранилось. Ничего не потерялось — повторите.' });

export function ErrorState({ variant = 'banner', message, onRetry, pending = false, className = '', title, help, details, detailsLabel, retryLabel, retryingLabel }: {
  variant?: 'banner' | 'inline' | 'saved-input' | 'recovery'; message?: string | null; onRetry: () => void | Promise<unknown>;
  pending?: boolean; className?: string; title?: string; help?: string; details?: string; detailsLabel?: string; retryLabel?: string; retryingLabel?: string;
}) {
  const t = useText(text);
  const [retrying, setRetrying] = useState(false);
  const [retryFailure, setRetryFailure] = useState('');
  const inFlight = useRef(false);
  const button = useRef<HTMLButtonElement>(null);
  const focusedRetry = useRef(false);
  const container = useRef<HTMLElement>(null);
  const previousMessage = useRef(message);
  const shown = message !== null && message !== '' || retrying || Boolean(retryFailure);
  const busy = shown && (pending || retrying);
  // 2026-11-18: match --busy-dim-delay so a fast retry neither flashes nor announces a transient state.
  const feedback = useLoadingVisibility(busy, 300);
  useLayoutEffect(() => {
    if (message) previousMessage.current = message;
    // 2026-11-18: recover focus in the success commit, even if the tab is in the background, so it has a
    // useful focus target on return. Do not take focus from another control in the document.
    if (shown || !focusedRetry.current) return;
    focusedRetry.current = false;
    if (document.activeElement !== button.current && document.activeElement !== document.body) return;
    const surface = container.current?.parentElement;
    if (!surface) return;
    const temporary = !surface.hasAttribute('tabindex');
    if (temporary) surface.tabIndex = -1;
    moveFocus(surface, { preventScroll: true });
    if (!temporary) return;
    const removeTemporaryTabIndex = () => { if (surface.getAttribute('tabindex') === '-1') surface.removeAttribute('tabindex'); };
    if (document.activeElement === surface) surface.addEventListener('blur', removeTemporaryTabIndex, { once: true });
    else removeTemporaryTabIndex();
  }, [message, shown]);
  async function retry() {
    if (pending || inFlight.current) return;
    inFlight.current = true;
    focusedRetry.current = document.activeElement === button.current;
    setRetrying(true);
    setRetryFailure('');
    try { await onRetry(); }
    catch { setRetryFailure(t.connection); }
    finally {
      inFlight.current = false;
      setRetrying(false);
    }
  }
  let fallback = t.connection;
  if (variant === 'saved-input') fallback = t.savedInput;
  const reason = retryFailure || message || previousMessage.current || fallback;
  const recovery = variant === 'recovery';
  const iconSize = recovery ? 16 : 13;
  const retryButton = <Button ref={button} type="button" variant="outline" size={recovery ? 'default' : 'sm'}
    className="ui-error-retry" aria-disabled={busy} data-feedback={feedback || undefined}
    onFocus={() => { focusedRetry.current = true; }}
    onBlur={() => { if (shown) focusedRetry.current = false; }}
    onClick={() => { void retry(); }}>
    <span className="ui-error-retry-icon" aria-hidden="true" style={{ inlineSize: iconSize, blockSize: iconSize }}>
      {feedback && <LoaderCircle size={iconSize} className="spin" />}
      {!feedback && recovery && <RotateCcw size={iconSize} />}
    </span>
    <span>{retryLabel ?? t.retry}</span>
  </Button>;
  const retryStatus = shown && <span className="visually-hidden" role="status">{feedback ? (retryingLabel ?? t.retrying) : ''}</span>;
  // 2026-11-13: the primary catalog failure is one recovery surface; the same guarded button and focus handoff serve every variant.
  if (recovery) return <section ref={container} hidden={!shown} className={`catalog-space gallery-resolution ui-error ui-error-recovery ${className}`}
    role={shown ? 'alert' : undefined} aria-busy={busy || undefined}>
    <div className="ui-empty ui-empty-first-run ui-empty-scene">
      <CircleAlert className="resolution-icon" size={24} aria-hidden="true" />
      <h2>{title}</h2><p>{help}</p>
      {retryButton}
      <details><summary>{detailsLabel}</summary><p>{reason}</p></details>
      {retryStatus}
    </div>
  </section>;
  const base = variant === 'banner' ? 'catalog-error error-banner' : 'inline-error';
  // 2026-11-18: keep the status mounted so only its content changes after the feedback delay.
  return <div ref={node => { container.current = node; }} hidden={!shown} className={`${base} ui-error ui-error-${variant} ${className}`} role={shown ? 'alert' : undefined}>
    <span>{reason}</span>
    {retryStatus}
    {retryButton}
  </div>;
}
