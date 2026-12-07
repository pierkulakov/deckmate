/**
 * 2026-12-07: lets a picture be rasterized before anything animates over it. `change(0)` makes the change that needs
 * drawing; each later step must alter a compositor property of what was drawn (a no-op frame is dropped without a
 * commit). A commit cannot finish while the previous one still waits for its tiles, so the frame after the commit of
 * step 2 begins only once the tiles of step 0 are ready. On a first run that includes compiling the GPU programs of
 * every material in the picture: work that freezes any animation running at the same time, and that a caller
 * therefore lets pass behind a still scene. The main thread waits inside that commit, so nothing else should need it.
 * A hidden page gets no frames and shows nothing: the wait ends there at once, and an abort ends it too.
 */
export async function rasterSettled(change: (step: number) => void, signal?: AbortSignal): Promise<void> {
  for (let step = 0; step < 3 && !document.hidden && !signal?.aborted; step += 1) {
    change(step);
    await new Promise<void>(resolve => {
      const wait = new AbortController();
      const done = () => { wait.abort(); cancelAnimationFrame(frame); resolve(); };
      const frame = requestAnimationFrame(done);
      document.addEventListener('visibilitychange', done, { signal: wait.signal });
      signal?.addEventListener('abort', done, { signal: wait.signal });
    });
  }
}
