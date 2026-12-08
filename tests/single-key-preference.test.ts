import { afterEach, expect, it, vi } from 'vitest';

// The cross-tab sync lives in the store's subscribe; React only has to call it once, which this stub does.
let unsubscribe: (() => void) | undefined;
let snapshot: boolean | undefined;
vi.mock('react', () => ({
  useSyncExternalStore: (subscribe: (listener: () => void) => () => void, getSnapshot: () => boolean) => {
    if (!unsubscribe) unsubscribe = subscribe(() => { snapshot = getSnapshot(); });
    return getSnapshot();
  },
}));

const values = new Map<string, string>();
const listeners = new Map<string, Set<(event: { key: string | null }) => void>>();
vi.stubGlobal('document', { documentElement: { lang: '' }, cookie: '' });
vi.stubGlobal('localStorage', {
  getItem: (key: string) => values.get(key) ?? null,
  setItem: (key: string, value: string) => { values.set(key, value); },
  removeItem: (key: string) => { values.delete(key); },
});
vi.stubGlobal('window', {
  dispatchEvent: (event: { type: string }) => {
    for (const listener of listeners.get(event.type) ?? []) listener(event as unknown as { key: string | null });
    return true;
  },
  addEventListener: (name: string, listener: (event: { key: string | null }) => void) => {
    listeners.set(name, (listeners.get(name) ?? new Set()).add(listener));
  },
  removeEventListener: (name: string, listener: (event: { key: string | null }) => void) => {
    listeners.get(name)?.delete(listener);
  },
});

const { setSingleKeyShortcutsEnabled, singleKeyShortcutsEnabled, useSingleKeyShortcuts } = await import('../client/single-key-preference.ts');

function fire(name: string, key: string | null): void {
  for (const listener of listeners.get(name) ?? []) listener({ key });
}

afterEach(() => {
  unsubscribe?.();
  unsubscribe = undefined;
  snapshot = undefined;
  setSingleKeyShortcutsEnabled(true);
});

it('reads the default preference and keeps explicit changes in this tab', () => {
  useSingleKeyShortcuts();
  expect(singleKeyShortcutsEnabled()).toBe(true);
  setSingleKeyShortcutsEnabled(false);
  expect(singleKeyShortcutsEnabled()).toBe(false);
  expect(values.get('deckmate-single-key-shortcuts')).toBe('off');
});

it('picks up another tab changing the preference through the storage event', () => {
  useSingleKeyShortcuts();
  setSingleKeyShortcutsEnabled(false);
  // The other tab of the same origin writes storage; the browser delivers a storage event here.
  values.set('deckmate-single-key-shortcuts', 'on');
  fire('storage', 'deckmate-single-key-shortcuts');
  expect(singleKeyShortcutsEnabled()).toBe(true);
  expect(snapshot).toBe(true);
});

it('ignores storage events for other keys and stops listening after the last unsubscribe', () => {
  useSingleKeyShortcuts();
  setSingleKeyShortcutsEnabled(false);
  values.set('deckmate-single-key-shortcuts', 'on');
  fire('storage', 'deckmate-language');
  expect(singleKeyShortcutsEnabled()).toBe(false);
  unsubscribe!();
  fire('storage', 'deckmate-single-key-shortcuts');
  expect(singleKeyShortcutsEnabled()).toBe(false);
});
