import { afterEach, describe, expect, it, vi } from 'vitest';
import { drawnByGpu, engineBuild, materialsToPrepare } from '../client/prepared-materials.ts';

const storageKey = 'deckmate-gpu-materials';
interface Brand { brand: string; version: string }

function engine(options: { brands?: Brand[]; userAgent?: string; refuses?: boolean } = {}) {
  const getHighEntropyValues = vi.fn(async () => { if (options.refuses) throw new Error('refused'); return { fullVersionList: options.brands }; });
  vi.stubGlobal('navigator', { userAgent: options.userAgent ?? 'Mozilla/5.0 Chrome/158.0.0.0',
    userAgentData: options.brands || options.refuses ? { getHighEntropyValues } : undefined });
  return getHighEntropyValues;
}

function profile(initial: Record<string, string> = {}, options: { blocked?: boolean } = {}) {
  const values = new Map(Object.entries(initial));
  return { values,
    getItem: (key: string) => { if (options.blocked) throw new Error('blocked'); return values.get(key) ?? null; },
    setItem: (key: string, value: string) => { values.set(key, value); },
    removeItem: (key: string) => { values.delete(key); } };
}

function canvas(context: unknown) {
  const getContext = vi.fn(() => context);
  vi.stubGlobal('document', { createElement: () => ({ getContext }) });
  return getContext;
}

function webgl(renderer: string, debugInfo = true) {
  const lose = vi.fn();
  return { lose, RENDERER: 1, getParameter: (name: number) => name === 2 ? renderer : 'WebKit WebGL',
    getExtension: (name: string) => name === 'WEBGL_debug_renderer_info' ? (debugInfo ? { UNMASKED_RENDERER_WEBGL: 2 } : null)
      : name === 'WEBGL_lose_context' ? { loseContext: lose } : null };
}

const chrome158 = [{ brand: 'Chromium', version: '158.0.7400.45' }, { brand: 'Not.A/Brand', version: '8.0.0.0' }, { brand: 'Google Chrome', version: '158.0.7400.45' }];

afterEach(() => vi.unstubAllGlobals());

describe('the mark of prepared GPU materials', () => {
  it('names the engine by the full versions of its brands, whatever their order', async () => {
    engine({ brands: chrome158 });
    const build = await engineBuild();
    expect(build).toBe('Chromium/158.0.7400.45 Google Chrome/158.0.7400.45 Not.A/Brand/8.0.0.0');
    engine({ brands: [...chrome158].reverse() });
    expect(await engineBuild()).toBe(build);
  });

  it('falls back to the user-agent string of a Chromium engine that has no brand versions or refuses them', async () => {
    engine({ userAgent: 'Mozilla/5.0 Chrome/158.0.0.0 Safari/537.36' });
    expect(await engineBuild()).toBe('Mozilla/5.0 Chrome/158.0.0.0 Safari/537.36');
    engine({ userAgent: 'Mozilla/5.0 Chrome/158.0.0.0', refuses: true });
    expect(await engineBuild()).toBe('Mozilla/5.0 Chrome/158.0.0.0');
    engine({ userAgent: 'Mozilla/5.0 Chromium/158.0.0.0', brands: [] });
    expect(await engineBuild()).toBe('Mozilla/5.0 Chromium/158.0.0.0');
  });

  // 2026-12-07: the stall was measured in the Chromium family only; another engine is not held behind the scene.
  it.each(['Mozilla/5.0 (Windows NT 10.0; rv:145.0) Gecko/20100101 Firefox/145.0', 'Mozilla/5.0 (Macintosh) AppleWebKit/605.1.15 Version/19.1 Safari/605.1.15'])(
    'has no build and nothing to prepare in %s', async userAgent => {
      engine({ userAgent });
      const store = profile(), gpu = vi.fn(() => true);
      expect(await engineBuild()).toBe(null);
      expect(await materialsToPrepare(store, gpu)()).toBe(null);
      expect([gpu.mock.calls.length, store.values.size]).toEqual([0, 0]);
    });

  it('prepares once for a build of the engine and again after any update of it', async () => {
    const store = profile(), gpu = vi.fn(() => true);
    engine({ brands: chrome158 });
    const prepared = await materialsToPrepare(store, gpu)();
    expect(prepared).toBeTypeOf('function');
    // Nothing is recorded until the materials have been drawn: a sample cut short is drawn again on the next start.
    expect(store.values.has(storageKey)).toBe(false);
    expect(await materialsToPrepare(store, gpu)()).toBeTypeOf('function');
    prepared!();
    expect(store.values.get(storageKey)).toBe('Chromium/158.0.7400.45 Google Chrome/158.0.7400.45 Not.A/Brand/8.0.0.0');
    gpu.mockClear();
    expect(await materialsToPrepare(store, gpu)()).toBe(null);
    // 2026-12-07: a prepared profile is never asked about its GPU; the question creates a WebGL context.
    expect(gpu).not.toHaveBeenCalled();
    engine({ brands: chrome158.map(brand => ({ ...brand, version: brand.version.replace('.45', '.61') })) });
    const again = await materialsToPrepare(store, gpu)();
    expect(again).toBeTypeOf('function');
    again!();
    expect(store.values.get(storageKey)).toContain('158.0.7400.61');
  });

  it('asks the engine for its build at the call, before the answer is needed', async () => {
    const asked = engine({ brands: chrome158 });
    const unprepared = materialsToPrepare(profile(), () => true);
    expect(asked).toHaveBeenCalledExactlyOnceWith(['fullVersionList']);
    await unprepared();
    expect(asked).toHaveBeenCalledOnce();
  });

  it('prepares nothing on a page drawn in software and leaves no mark', async () => {
    const store = profile();
    engine({ brands: chrome158 });
    expect(await materialsToPrepare(store, () => false)()).toBe(null);
    expect(store.values.size).toBe(0);
  });

  it('prepares nothing in a profile that cannot keep the mark', async () => {
    const gpu = vi.fn(() => true);
    engine({ brands: chrome158 });
    expect(await materialsToPrepare(profile({}, { blocked: true }), gpu)()).toBe(null);
    expect(gpu).not.toHaveBeenCalled();
    // Without an explicit store the page's own is used; a page that is denied it throws on the first access.
    vi.stubGlobal('localStorage', profile({}, { blocked: true }));
    expect(await materialsToPrepare(undefined, gpu)()).toBe(null);
  });

  it('reads a mark written under the previous product name', async () => {
    engine({ brands: chrome158 });
    const store = profile({ 'freetion-gpu-materials': 'Chromium/158.0.7400.45 Google Chrome/158.0.7400.45 Not.A/Brand/8.0.0.0' });
    expect(await materialsToPrepare(store, () => true)()).toBe(null);
  });
});

describe('a page drawn by a GPU', () => {
  it('is one whose WebGL context exists without a software fallback and names a hardware renderer', () => {
    const context = webgl('ANGLE (NVIDIA, NVIDIA GeForce RTX 4070 Direct3D11 vs_5_0 ps_5_0, D3D11)');
    const getContext = canvas(context);
    expect(drawnByGpu()).toBe(true);
    expect(getContext).toHaveBeenCalledExactlyOnceWith('webgl', { failIfMajorPerformanceCaveat: true });
    // The context was only a question: it is released at once.
    expect(context.lose).toHaveBeenCalledOnce();
  });

  it.each(['ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero)), SwiftShader driver)', 'llvmpipe (LLVM 17.0.6, 256 bits)',
    'ANGLE (Microsoft, Microsoft Basic Render Driver Direct3D11 vs_5_0 ps_5_0, D3D11)'])('is not one whose renderer is %s', renderer => {
    canvas(webgl(renderer));
    expect(drawnByGpu()).toBe(false);
  });

  it('is not one that refuses the context or has no canvas', () => {
    canvas(null);
    expect(drawnByGpu()).toBe(false);
    vi.stubGlobal('document', { createElement: () => { throw new Error('no canvas'); } });
    expect(drawnByGpu()).toBe(false);
  });

  it('is one whose engine masks the renderer: the context was granted without a software fallback', () => {
    canvas(webgl('unused', false));
    expect(drawnByGpu()).toBe(true);
  });
});
