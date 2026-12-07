/** 2026-12-07: an exit names only its end, so it starts from the resting picture. A layer closed during its entrance
 *  jumped from the opacity and offset it had reached back to the rest for one frame before fading. The exit returns the
 *  same properties to the same start as its entrance, so its eased progress 1 - p is exactly where an entrance at eased
 *  progress p stands: the exit is moved forward to that point and finishes the way back in the time that remains. */
const entranceOf: Record<string, string> = {
  'overlay-retreat': 'overlay-pop',
  'sheet-retreat': 'sheet-slide',
  'dialog-lift-out': 'dialog-drop',
  'backdrop-out': 'backdrop-fade',
  'toast-retreat': 'toast-rise',
};
const entranceNames = new Set(Object.values(entranceOf));
const entrances = new WeakMap<Element, { name: string; timing: EffectTiming; reached?: number }>();

function animationNamed(element: Element, name: string) {
  return element.getAnimations().find((animation): animation is CSSAnimation => animation instanceof CSSAnimation && animation.animationName === name);
}

/** A CSS animation keeps its timing function on the keyframes, not on the effect; these have a single interval. */
function curveOf(animation: CSSAnimation): EffectTiming | undefined {
  const effect = animation.effect as KeyframeEffect | null;
  if (!effect) return undefined;
  return { duration: effect.getTiming().duration, easing: effect.getKeyframes()[0]?.easing ?? 'linear' };
}

function easedProgress(timing: EffectTiming, time: number) {
  const probe = new Animation(new KeyframeEffect(null, null, { duration: timing.duration, easing: timing.easing, fill: 'both' }));
  probe.currentTime = time;
  return probe.effect?.getComputedTiming().progress ?? 1;
}

function resumeFrom(element: Element) {
  const entrance = entrances.get(element);
  if (entrance?.reached === undefined) return;
  const exitName = Object.keys(entranceOf).find(name => entranceOf[name] === entrance.name);
  const exit = exitName ? animationNamed(element, exitName) : undefined;
  if (!exit) return;
  entrances.delete(element);
  const timing = curveOf(exit);
  const duration = Number(timing?.duration);
  const target = 1 - Math.min(1, Math.max(0, entrance.reached));
  if (!timing || !(duration > 0) || target <= 0) return;
  let low = 0, high = duration;
  for (let step = 0; step < 16; step++) {
    const middle = (low + high) / 2;
    if (easedProgress(timing, middle) < target) low = middle;
    else high = middle;
  }
  exit.currentTime = high;
}

/** Starts following entrances; the page's entry calls it once. Loading this module alone listens to nothing, so a
 *  module that only needs exitWhereEntranceStands can be loaded where there is no page. */
export function followEntrances(): void {
  document.addEventListener('animationstart', event => {
    if (!(event.target instanceof Element)) return;
    if (entranceNames.has(event.animationName)) {
      const entrance = animationNamed(event.target, event.animationName);
      const timing = entrance && curveOf(entrance);
      if (timing) entrances.set(event.target, { name: event.animationName, timing });
    } else if (event.animationName in entranceOf) resumeFrom(event.target);
  }, true);

  document.addEventListener('animationcancel', event => {
    const entrance = event.target instanceof Element ? entrances.get(event.target) : undefined;
    if (!entrance || entrance.name !== event.animationName) return;
    entrance.reached = easedProgress(entrance.timing, event.elapsedTime * 1000);
    resumeFrom(event.target as Element);
  }, true);

  document.addEventListener('animationend', event => {
    if (event.target instanceof Element && entrances.get(event.target)?.name === event.animationName) entrances.delete(event.target);
  }, true);
}

/** A layer that leaves as a copy of itself (QuickSettingsPopover) starts its exit where the original's entrance stands. */
export function exitWhereEntranceStands(source: Element, layer: Element) {
  const entrance = [...entranceNames].map(name => animationNamed(source, name)).find(animation => animation !== undefined && animation.currentTime !== null);
  const timing = entrance && curveOf(entrance);
  if (!entrance || !timing) return;
  entrances.set(layer, { name: entrance.animationName, timing, reached: easedProgress(timing, Number(entrance.currentTime)) });
  resumeFrom(layer);
}
