import { createElement, use, type ComponentType } from 'react';

export interface PreparedResource<Value> {
  load: () => Promise<Value>;
  ready: () => boolean;
}

export function preparedResource<Value>(loader: () => Promise<Value>): PreparedResource<Value> {
  type Tracked = Promise<Value> & { status: 'pending' | 'fulfilled' | 'rejected'; value?: Value; reason?: unknown };
  let request: Tracked | undefined;
  return {
    load: () => {
      if (!request) {
        const tracked = loader().then(value => {
          tracked.status = 'fulfilled'; tracked.value = value; return value;
        }, reason => { tracked.status = 'rejected'; tracked.reason = reason; throw reason; }) as Tracked;
        tracked.status = 'pending';
        request = tracked;
      }
      return request;
    },
    ready: () => request?.status === 'fulfilled',
  };
}

// 2026-11-26: use reads a tracked, fulfilled thenable synchronously. A cold render and its retry must
// consume the same thenable, or React loses the suspended hook even though the import has settled.
export function preparedSection<Props extends object>(resource: PreparedResource<{ default: ComponentType<Props> }>) {
  return function Section(props: Props) {
    const module = use(resource.load());
    return createElement(module.default, props);
  };
}

// 2026-11-12: intent preloads must leave failures to the foreground error boundary.
export function preload(resource: PreparedResource<unknown>): void {
  void resource.load().catch(() => {});
}

// 2026-11-10: keep the old screen interactive until import evaluation and CSS installation finish.
// A later navigation wins even when an older chunk arrives last; failed imports still reach React's boundary.
export function preparedNavigation() {
  let generation = 0;
  return {
    run(resource: PreparedResource<unknown>, commit: () => void) {
      const current = ++generation;
      if (resource.ready()) { commit(); return; }
      const finish = () => { if (generation === current) commit(); };
      void resource.load().then(finish, finish);
    },
    cancel() { generation += 1; },
  };
}
