import { readStoredValue } from './storage.ts';

const storageKey = 'deckmate-gpu-materials';

/**
 * 2026-12-07: the sample plays for about a second and a half on a first run of the GPU, most of it the compilation
 * it is there for. One that has not finished within this budget is ended, and the board opens. A profile whose sample
 * was on the screen by then still counts as prepared: what the sample compiled stays, and a machine this slow must not
 * be held behind the scene on every start.
 */
export const sampleBudgetMs = 4000;

type PreferenceStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
interface BrandVersion { brand: string; version: string }
interface UserAgentData { getHighEntropyValues?: (hints: string[]) => Promise<{ fullVersionList?: BrandVersion[] }> }

/**
 * 2026-12-07: a Chromium engine keeps the GPU programs it compiled in a cache keyed by its own build, so every update
 * of the engine starts with none. The user-agent string names only the major version; the full versions of the brands,
 * where the engine offers them, change with a patch update as well. Other engines have no build here: the stall that
 * preparing prevents was measured in this family only, and they would wait behind the opening scene for nothing.
 */
export async function engineBuild(): Promise<string | null> {
  const data = (navigator as Navigator & { userAgentData?: UserAgentData }).userAgentData;
  try {
    const brands = (await data?.getHighEntropyValues?.(['fullVersionList']))?.fullVersionList;
    if (brands?.length) return brands.map(({ brand, version }) => `${brand}/${version}`).sort().join(' ');
  } catch { /* An engine that refuses the hint still has its user-agent string. */ }
  return /\bChrom(?:e|ium)\/\d/u.test(navigator.userAgent) ? navigator.userAgent : null;
}

/**
 * A page drawn in software compiles no GPU programs. A WebGL context that must not fall back to software exists only
 * with a GPU; some engines grant it anyway and name the software renderer.
 */
export function drawnByGpu(): boolean {
  try {
    const context = document.createElement('canvas').getContext('webgl', { failIfMajorPerformanceCaveat: true });
    if (!context) return false;
    const info = context.getExtension('WEBGL_debug_renderer_info');
    const renderer = String(context.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : context.RENDERER));
    context.getExtension('WEBGL_lose_context')?.loseContext();
    return !/swiftshader|llvmpipe|softpipe|software|basic render/iu.test(renderer);
  } catch { return false; }
}

/**
 * 2026-12-07: a profile remembers the engine build whose GPU programs it has prepared (material-sample.tsx). The call
 * asks the engine for its build at once; the returned function answers, when the opening needs it, with what records
 * that build once its materials have been drawn, or with null when there is nothing to prepare: the engine is of
 * another family, the mark already names this build, the page is drawn in software, or the profile forbids storage and
 * would otherwise prepare on every start. The GPU is asked only when the mark is missing or stale, since the
 * question creates a WebGL context.
 */
export function materialsToPrepare(storage?: PreferenceStorage, gpu: () => boolean = drawnByGpu): () => Promise<(() => void) | null> {
  const asked = engineBuild();
  return async () => {
    const build = await asked;
    if (build === null) return null;
    try {
      const store = storage ?? localStorage;
      if (readStoredValue(store, storageKey) === build || !gpu()) return null;
      return () => { try { store.setItem(storageKey, build); } catch { /* A full store prepares again on the next start. */ } };
    } catch { return null; }
  };
}
