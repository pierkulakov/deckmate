import { useCallback, type RefObject } from 'react';
import { loadDecodedImage } from './decoded-image.ts';

export function usePreparedEntrance<Element extends HTMLElement>(ref: RefObject<Element | null>) {
  return useCallback((element: Element | null) => {
    ref.current = element;
    return prepareEntrance(element);
  }, [ref]);
}

const preparationLimit = 120;

// 2026-11-10: mounting, font application and the first layer commit belong before motion, not in its first frame.
// Pause existing animations rather than replaying them: their design-token duration, delay and easing stay intact.
export function prepareEntrance(element: HTMLElement | null, supplied?: Animation[]): (() => void) | undefined {
  if (!element || element.dataset.state === 'closed' || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const animations = [...new Set(supplied ?? element.getAnimations({ subtree: true }).filter(animation =>
    animation instanceof CSSAnimation && animation.playState === 'running' && animation.effect?.getComputedTiming().iterations !== Infinity))];
  if (!animations.length) return;
  // 2026-11-13: promote the actual moving targets, not their ancestor; a preview's content and its shell are different layers.
  const layers = new Map<HTMLElement | SVGElement, { previous: string; properties: Set<string> }>();
  for (const animation of animations) {
    const effect = animation.effect as KeyframeEffect | null;
    const target = effect?.target;
    if (!(target instanceof HTMLElement || target instanceof SVGElement)) continue;
    const properties = ['transform', 'translate', 'scale', 'opacity', 'clipPath'].filter(property =>
      effect!.getKeyframes().some(keyframe => property in keyframe));
    if (!properties.length) continue;
    let layer = layers.get(target);
    if (!layer) {
      layer = { previous: target.style.willChange, properties: new Set() };
      layers.set(target, layer);
    }
    for (const property of properties) layer.properties.add(property === 'clipPath' ? 'clip-path' : property);
  }
  for (const [target, layer] of layers) target.style.willChange = [...layer.properties].join(', ');
  const restoreLayers = () => { for (const [target, layer] of layers) target.style.willChange = layer.previous; };
  for (const animation of animations) { animation.pause(); animation.currentTime = 0; }
  let frame = 0, released = false, cancelled = false;
  let observer: IntersectionObserver | undefined;
  function release() {
    if (released || cancelled) return;
    released = true;
    clearTimeout(timer);
    observer?.disconnect(); cancelAnimationFrame(frame);
    if (!element?.isConnected) { restoreLayers(); return; }
    for (const animation of animations) if (animation.playState === 'paused') animation.play();
    void Promise.allSettled(animations.map(animation => animation.finished)).then(() => {
      if (!cancelled) restoreLayers();
    });
  }
  // 2026-11-26: one deadline includes the first layer commit, font selection and decoding. A slow
  // shared font may still finish later, but cannot hold this surface at frame zero indefinitely.
  const timer = setTimeout(release, preparationLimit);
  frame = requestAnimationFrame(() => {
    const text = new Map<Element, string>();
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const value = node.nodeValue?.trim(), owner = node.parentElement;
      if (value && owner) text.set(owner, (text.get(owner) ?? '') + value);
    }
    // Form controls paint their current value or placeholder, which need not have a text node.
    for (const field of element.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('input, textarea')) {
      const sample = field.value || field.placeholder;
      if (sample) text.set(field, sample);
    }
    const targets = new Set<Element>([...element.querySelectorAll('img'), ...text.keys()]);
    if (element instanceof HTMLImageElement) targets.add(element);
    if (!targets.size) { frame = requestAnimationFrame(release); return; }
    const pending: Promise<unknown>[] = [], fonts = new Map<string, string>();
    observer = new IntersectionObserver((entries, delivered) => {
      if (released || cancelled) return;
      for (const { target, isIntersecting, intersectionRect } of entries) {
        targets.delete(target); delivered.unobserve(target);
        if (!isIntersecting || !intersectionRect.width || !intersectionRect.height) continue;
        const style = getComputedStyle(target);
        if (style.visibility !== 'visible') continue;
        if (target instanceof HTMLImageElement) {
          pending.push(target.hasAttribute('data-image-state') ? loadDecodedImage(target.currentSrc || target.src) : target.decode());
        } else {
          const face = target.matches(':placeholder-shown') ? getComputedStyle(target, '::placeholder') : style;
          const font = `${face.fontStyle} ${face.fontWeight} ${face.fontSize} ${face.fontFamily}`;
          fonts.set(font, (fonts.get(font) ?? '') + text.get(target)!);
        }
      }
      if (targets.size) return;
      for (const [font, sample] of fonts) if (!document.fonts.check(font, sample)) pending.push(document.fonts.load(font, sample));
      void Promise.allSettled(pending).then(() => {
        if (!released && !cancelled) frame = requestAnimationFrame(release);
      });
    });
    for (const target of targets) observer.observe(target);
  });
  return () => {
    cancelled = true;
    clearTimeout(timer); observer?.disconnect();
    cancelAnimationFrame(frame);
    restoreLayers();
  };
}
