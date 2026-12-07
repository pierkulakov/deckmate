// 2026-11-27: background warmup waits while finite motion is on screen. Asking document.getAnimations() brought the
// whole document's style up to date before every answer, inside the idle turn that was meant to stay short. Scripted
// animations register here, CSS animations and transitions announce themselves with their events, and the question
// itself reads no style.
const ignoredTargets = '[inert], [role="status"], .first-screen-status[data-state="loading"]';
const scripted = new Set<Animation>();
const declared = new Map<Element, Set<string>>();

/** Registers a scripted animation until it finishes or is cancelled. */
export function trackMotion<Motion extends Animation>(animation: Motion): Motion {
  scripted.add(animation);
  const settle = () => { scripted.delete(animation); };
  animation.finished.then(settle, settle);
  return animation;
}

function declaredKey(event: Event): string | null {
  if ('animationName' in event) return `${(event as AnimationEvent).pseudoElement} animation ${(event as AnimationEvent).animationName}`;
  if ('propertyName' in event) return `${(event as TransitionEvent).pseudoElement} transition ${(event as TransitionEvent).propertyName}`;
  return null;
}

function started(event: Event) {
  const target = event.target, key = declaredKey(event);
  if (!(target instanceof Element) || key === null) return;
  let keys = declared.get(target);
  if (!keys) { keys = new Set(); declared.set(target, keys); }
  keys.add(key);
}

function ended(event: Event) {
  const target = event.target, key = declaredKey(event);
  if (!(target instanceof Element) || key === null) return;
  const keys = declared.get(target);
  keys?.delete(key);
  if (keys && !keys.size) declared.delete(target);
}

const startEvents = ['animationstart', 'transitionrun'];
// A repeating animation, such as a spinner, stops counting at its first iteration: reading its iteration count would
// bring styles up to date inside the event.
const endEvents = ['animationiteration', 'animationend', 'animationcancel', 'transitionend', 'transitioncancel'];

/** Follows CSS animations and transitions under the window until the returned function stops it. */
export function listenForDeclaredMotion(target: Window): () => void {
  for (const name of startEvents) target.addEventListener(name, started, { capture: true, passive: true });
  for (const name of endEvents) target.addEventListener(name, ended, { capture: true, passive: true });
  return () => {
    for (const name of startEvents) target.removeEventListener(name, started, true);
    for (const name of endEvents) target.removeEventListener(name, ended, true);
  };
}

function shown(target: Element | null | undefined): boolean {
  return target ? target.isConnected && !target.closest(ignoredTargets) : false;
}

/** True while a finite animation or transition plays on an element a person can see and use. */
export function motionRunning(): boolean {
  for (const animation of scripted) if (shown((animation.effect as KeyframeEffect | null)?.target)) return true;
  for (const target of declared.keys()) {
    // A removed element cancels its CSS motion without the event reaching the window.
    if (!target.isConnected) { declared.delete(target); continue; }
    if (shown(target)) return true;
  }
  return false;
}
