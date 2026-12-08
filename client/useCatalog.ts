import { useCallback, useEffect, useMemo, useRef, useSyncExternalStore } from 'react';
import type { BulkOutcome } from '../src/bulk-contracts.ts';
import type { WorkspaceSnapshot } from '../src/workspace-contracts.ts';
import { catalogStore, type CatalogAction } from './catalog-store.ts';

export type { CatalogAction } from './catalog-store.ts';

// 2026-11-05: refreshKey remains the screen contract; workspace events invalidate the shared store once.
export function useCatalog<Mode extends 'data' | 'read' | 'all' = 'all'>(snapshot: WorkspaceSnapshot, _refreshKey: number, mode?: Mode) {
  const token = (snapshot as WorkspaceSnapshot & { token?: string }).token;
  const store = catalogStore(snapshot.source, token);
  const read = useMemo(() => {
    if (!mode || mode === 'all') return store.getSnapshot;
    let seen = store.getSnapshot();
    // 2026-11-26: a header count doesn't change when a write starts or an equal catalog finishes revalidation.
    return () => {
      const next = store.getSnapshot();
      if (seen.catalog !== next.catalog || mode === 'read' && seen.error !== next.error) seen = next;
      return seen;
    };
  }, [store, mode]);
  type State = ReturnType<typeof read>;
  type Slice = Mode extends 'data' ? Pick<State, 'catalog'> : Mode extends 'read' ? Pick<State, 'catalog' | 'error'> : State;
  const state = useSyncExternalStore(store.subscribe, read) as Slice;
  const currentStore = useRef(store);
  const mounted = useRef(true);
  currentStore.current = store;
  useEffect(() => {
    mounted.current = true;
    // 2026-11-26: mounting consumers of a failed startup read must leave the retry to its recovery action.
    if (!store.getSnapshot().error || store.getSnapshot().catalog) void store.load();
    return () => { mounted.current = false; };
  }, [store]);
  const refresh = useCallback(() => store.refresh(), [store]);
  async function edit(action: CatalogAction, onOutcome?: (outcome: BulkOutcome) => void): Promise<boolean> {
    const current = () => mounted.current && currentStore.current === store;
    const saved = await store.edit(snapshot, action, outcome => { if (current()) onOutcome?.(outcome); });
    return current() && saved;
  }
  return { ...state, edit, refresh, dismissWarning: store.dismissWarning };
}
