import { useSyncExternalStore } from 'react';
import { readStoredValue } from './storage.ts';

const storageKey = 'deckmate-single-key-shortcuts';
const changeEvent = 'deckmate:single-key-shortcuts';
let current: boolean | undefined;

export function singleKeyShortcutsEnabled(): boolean {
  if (current !== undefined) return current;
  try { return current = readStoredValue(localStorage, storageKey) !== 'off'; } catch { return true; }
}

export function setSingleKeyShortcutsEnabled(enabled: boolean): void {
  current = enabled;
  // 2026-11-18: restricted storage must not undo the choice during the current session.
  try { localStorage.setItem(storageKey, enabled ? 'on' : 'off'); } catch {}
  window.dispatchEvent(new Event(changeEvent));
}

function subscribe(listener: () => void): () => void {
  // 2026-11-22: another tab of the same origin writes storage; drop the cache so the next read sees the new value.
  const fromOtherTab = (event: StorageEvent) => {
    if (event.key !== storageKey) return;
    current = undefined;
    listener();
  };
  window.addEventListener(changeEvent, listener);
  window.addEventListener('storage', fromOtherTab);
  return () => {
    window.removeEventListener(changeEvent, listener);
    window.removeEventListener('storage', fromOtherTab);
  };
}

export function useSingleKeyShortcuts(): boolean {
  return useSyncExternalStore(subscribe, singleKeyShortcutsEnabled, () => true);
}
