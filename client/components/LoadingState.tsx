import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { LoaderCircle } from 'lucide-react';
import { defineText, useText } from '../i18n.ts';
import './states.css';

const text = defineText({ loading: 'Loading…', updating: 'Updating…' }, { loading: 'Загружаем…', updating: 'Обновляем…' });
// 2026-11-13: code and the screen's first data read are one wait, rather than two consecutive indicator delays.
export const InitialLoadingStarted = createContext<number | undefined>(undefined);

// 2026-11-18: a custom skeleton or refresh slot can use the same threshold without changing its layout.
export function useLoadingVisibility(active: boolean, delayMs = 150, initialStart?: number) {
  const startedAt = useRef(initialStart);
  const [visible, setVisible] = useState(() => active && initialStart !== undefined && performance.now() - initialStart >= delayMs);
  useEffect(() => {
    if (!active) {
      startedAt.current = undefined;
      setVisible(false);
      return;
    }
    startedAt.current ??= performance.now();
    const remaining = startedAt.current + delayMs - performance.now();
    if (remaining <= 0) { setVisible(true); return; }
    setVisible(false);
    const timer = setTimeout(() => setVisible(true), remaining);
    return () => clearTimeout(timer);
  }, [active, delayMs]);
  return active && visible;
}

export function LoadingState({ variant = 'plate', active = true, message, children, delayMs, className = '' }: {
  variant?: 'plate' | 'skeleton' | 'keep-data'; active?: boolean; message?: string;
  children?: ReactNode; delayMs?: number; className?: string;
}) {
  const t = useText(text);
  const started = useContext(InitialLoadingStarted);
  const shown = useLoadingVisibility(active, delayMs ?? (variant === 'keep-data' ? 500 : undefined), variant === 'plate' ? started : undefined);
  const label = message ?? (variant === 'keep-data' ? t.updating : t.loading);
  // 2026-11-13: reserve the indicator before revealing it so the delay never moves neighbouring content.
  const reserved = active && variant !== 'keep-data';
  return <div className={`ui-loading ui-loading-${variant} ${className}`} aria-busy={active}>
    {variant === 'keep-data' && children}
    {(reserved || shown) && <div className={variant === 'plate' ? 'loading-state' : 'ui-loading-indicator'} role={shown ? 'status' : undefined} style={{ visibility: shown ? undefined : 'hidden' }}>
      {variant === 'skeleton'
        ? <><span className="visually-hidden">{label}</span><span className="ui-state-skeleton" aria-hidden="true"><i /><i /><i /></span></>
        : <><LoaderCircle size={16} className={variant === 'keep-data' ? 'spin' : undefined} aria-hidden="true" /><span>{label}</span></>}
    </div>}
  </div>;
}
