import { createRoot } from 'react-dom/client';
import { useState } from 'react';
import type { ProjectPulse } from '../../src/pulse-contracts.ts';
import type { DataSource } from '../../src/workspace-contracts.ts';
import { ProjectPulseStrip } from '../../client/components/ProjectPulse.tsx';
import '../../client/tokens.css';
import '../../client/deck-gallery.css';

// 2026-11-10: drive the strip like the Decks home does — one fetch per mount, a refreshKey bump on file changes —
// and let the test flip the served numbers to prove the stale-while-revalidate cache.
let pulseCount = 3;
let pulseFail = false;
const pulseRequests: string[] = [];
let releaseLive: () => void;
const liveResponse = new Promise<void>(resolve => { releaseLive = resolve; });

function servedPulse(): ProjectPulse {
  return {
    inProgress: { count: pulseCount, ownerIds: [] },
    review: { count: 0, oldestSince: null, deckId: null },
    accepted: { days: Array(14).fill(0), total: 0 },
    run: null,
    withoutDeck: 0,
  };
}

const realFetch = window.fetch.bind(window);
window.fetch = async (input, init) => {
  const url = new URL(String(input), location.href);
  if (url.pathname !== '/api/project-pulse') return realFetch(input, init);
  pulseRequests.push(url.search);
  if (url.searchParams.get('source') === 'live') await liveResponse;
  if (pulseFail) return Response.json({ message: 'pulse unavailable' }, { status: 500 });
  return Response.json(servedPulse());
};

function Host({ source }: { source: DataSource }) {
  const [refreshKey, setRefreshKey] = useState(0);
  const [mounted, setMounted] = useState(true);
  // Returning from an open deck remounts the gallery; the frame gap is the moment a skeleton would flash.
  const remount = () => { setMounted(false); requestAnimationFrame(() => setMounted(true)); };
  return <>
    <button type="button" className="pulse-refresh" onClick={() => setRefreshKey(key => key + 1)}>refresh</button>
    <button type="button" className="pulse-remount" onClick={remount}>remount</button>
    {mounted && <ProjectPulseStrip source={source} refreshKey={refreshKey} members={[]} disabled={false}
      onInProgress={() => {}} onReview={() => {}} onWithoutDeck={() => {}} onRun={() => {}} />}
  </>;
}

const root = createRoot(document.getElementById('root')!);
const showSource = (source: DataSource) => root.render(<Host source={source} />);
showSource('sandbox');

(window as unknown as { pulseTest: unknown }).pulseTest = {
  setCount: (count: number) => { pulseCount = count; },
  setFail: (fail: boolean) => { pulseFail = fail; },
  showSource, releaseLive: () => releaseLive(),
  pulseRequests,
};
