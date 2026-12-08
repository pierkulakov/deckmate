import { afterEach, describe, expect, it, vi } from 'vitest';
import { prepareEntrance } from '../client/prepared-motion.ts';

afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

function setup() {
  const frames = new Map<number, FrameRequestCallback>(); let sequence = 0;
  let ready!: () => void;
  const fonts = new Promise<void>(resolve => { ready = resolve; });
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => { frames.set(++sequence, callback); return sequence; });
  vi.stubGlobal('cancelAnimationFrame', (id: number) => frames.delete(id));
  class ElementStub {
    dataset = {};
    isConnected = true;
    style = { willChange: 'contents' };
    querySelectorAll() { return []; }
    matches() { return false; }
  }
  vi.stubGlobal('HTMLElement', ElementStub);
  vi.stubGlobal('SVGElement', class {});
  vi.stubGlobal('HTMLImageElement', class ImageStub extends ElementStub {});
  const element = new ElementStub() as unknown as HTMLElement;
  const target = new ElementStub() as unknown as HTMLElement;
  const faces = { check: vi.fn(() => false), load: vi.fn(() => fonts) };
  vi.stubGlobal('NodeFilter', { SHOW_TEXT: 4 });
  vi.stubGlobal('document', { fonts: faces, createTreeWalker: () => {
    const nodes = [{ nodeValue: 'Shelf', parentElement: target }];
    return { nextNode: () => nodes.shift() };
  } });
  vi.stubGlobal('getComputedStyle', () => ({ visibility: 'visible', fontStyle: 'normal', fontWeight: '500', fontSize: '14px', fontFamily: 'Surface' }));
  let deliver!: () => void;
  vi.stubGlobal('IntersectionObserver', class {
    observed = new Set<Element>();
    constructor(callback: Function) {
      deliver = () => callback([...this.observed].map(target => ({ target, isIntersecting: true, intersectionRect: { width: 20, height: 20 } })), this);
    }
    observe(target: Element) { this.observed.add(target); }
    unobserve(target: Element) { this.observed.delete(target); }
    disconnect() { this.observed.clear(); }
  });
  const animation = { playState: 'running', currentTime: 10, pause: vi.fn(function () { animation.playState = 'paused'; }),
    effect: { target, getKeyframes: () => [{ transform: 'translateY(50px)', opacity: 0 }, { transform: 'none', opacity: 1 }] },
    play: vi.fn(function () { animation.playState = 'running'; }), finished: Promise.resolve() };
  const frame = () => { const current = [...frames.values()]; frames.clear(); current.forEach(callback => callback(0)); };
  const flush = async () => { for (let i = 0; i < 5; i++) await Promise.resolve(); };
  return { element, target, animation, frames, faces, ready, frame, flush, intersect: () => deliver() };
}

describe('preparing existing entrance animations', () => {
  it('waits for the visible face and its layer commit without changing design timing, then releases will-change', async () => {
    const state = setup(); const cancel = prepareEntrance(state.element, [state.animation as unknown as Animation]);
    expect(state.animation.pause).toHaveBeenCalledOnce(); expect(state.animation.currentTime).toBe(0);
    expect(state.target.style.willChange).toBe('transform, opacity');
    expect(state.element.style.willChange).toBe('contents');
    state.frame(); state.intersect(); expect(state.animation.play).not.toHaveBeenCalled();
    expect(state.faces.load).toHaveBeenCalledWith('normal 500 14px Surface', 'Shelf');
    state.ready(); await state.flush(); expect(state.animation.play).not.toHaveBeenCalled();
    state.frame(); expect(state.animation.play).toHaveBeenCalledOnce(); await state.flush();
    expect(state.target.style.willChange).toBe('contents'); cancel?.();
  });

  it('does not restart an unmounted, cancelled or reduced-motion entrance', async () => {
    vi.useFakeTimers();
    const state = setup(); const cancel = prepareEntrance(state.element, [state.animation as unknown as Animation]);
    state.frame(); state.intersect();
    cancel?.(); state.ready(); await state.flush(); state.frame(); state.frame(); expect(state.animation.play).not.toHaveBeenCalled();
    expect(state.frames.size).toBe(0); expect(state.target.style.willChange).toBe('contents');
    expect(vi.getTimerCount()).toBe(0);
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    expect(prepareEntrance(state.element, [state.animation as unknown as Animation])).toBeUndefined();
    expect(state.animation.pause).toHaveBeenCalledOnce();
  });

  it('observes fonts started by later layout effects in the same commit', async () => {
    const state = setup();
    state.faces.check.mockReturnValue(true);
    prepareEntrance(state.element, [state.animation as unknown as Animation]);
    state.faces.check.mockReturnValue(false);
    state.frame(); state.intersect(); await state.flush(); state.frame(); expect(state.animation.play).not.toHaveBeenCalled();
    state.ready(); await state.flush(); state.frame(); expect(state.animation.play).toHaveBeenCalledOnce();
  });

  it('caps the whole preparation and cannot play again when the slow face arrives', async () => {
    vi.useFakeTimers();
    const state = setup();
    const cancel = prepareEntrance(state.element, [state.animation as unknown as Animation]);
    state.frame(); state.intersect();
    await vi.advanceTimersByTimeAsync(119);
    expect(state.animation.play).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1); expect(state.animation.play).toHaveBeenCalledOnce();
    state.ready(); await state.flush(); state.frame(); state.frame();
    expect(state.animation.play).toHaveBeenCalledOnce();
    cancel?.();
    expect(vi.getTimerCount()).toBe(0);
  });
});
