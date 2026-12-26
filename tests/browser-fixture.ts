import type { ServerResponse } from 'node:http';
import { inject } from 'vitest';
import type { BrowserFixture } from './browser-files.ts';

declare module 'vitest' {
  export interface ProvidedContext {
    browserFixtureOrigin: string;
  }
}

export function browserFixtureUrl(fixture: BrowserFixture): string {
  return new URL(`/${fixture}/`, inject('browserFixtureOrigin')).href;
}

export function desktopFixtureUrl(page: 'index.html' | 'startup.html' | 'whats-new.html' = 'index.html'): string {
  if (page === 'index.html') return browserFixtureUrl('launcher');
  return new URL(`/desktop/${page}`, inject('browserFixtureOrigin')).href;
}

/**
 * Answers a test proxy's request from the built fixture.
 * 2026-12-07: only the path and query come from the request; the origin stays the fixture's, so a request line
 * with an absolute URL cannot send a test proxy to another host.
 */
export async function forwardToFixture(fixture: URL, url: URL, response: ServerResponse): Promise<void> {
  const target = new URL(fixture.origin);
  target.pathname = url.pathname;
  target.search = url.search;
  const upstream = await fetch(target);
  response.writeHead(upstream.status, { 'Content-Type': upstream.headers.get('content-type') ?? 'text/plain' });
  response.end(Buffer.from(await upstream.arrayBuffer()));
}
