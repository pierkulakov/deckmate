type Evaluate = (expression: string) => Promise<any>;

/**
 * The smallest touch target, as a measured box reports it. A box under a fractional offset — a popup placed by its
 * anchor, a dialog in its entrance — is read back from single-precision quads and can come out a few
 * hundred-thousandths of a pixel short of the 44 px it is laid out at (2026-12-08).
 */
export const touchTargetPx = 44 - .001;

export async function waitForLayout(evaluate: Evaluate, selector: string, timeoutMs = 5000): Promise<void> {
  // 2026-11-10: fonts, ResizeObserver work and finite animations must settle before measuring geometry;
  // a fixed sleep both wastes fast frames and samples an unfinished layout under load.
  await evaluate(`new Promise((resolve, reject) => {
    let frame;
    const timer = setTimeout(() => { cancelAnimationFrame(frame); reject(new Error('Layout did not settle: ' + ${JSON.stringify(selector)})); }, ${timeoutMs});
    let previous = '', stable = 0;
    function sample() {
      const elements = [...document.querySelectorAll(${JSON.stringify(selector)})];
      const geometry = JSON.stringify(elements.map(element => {
        const box = element.getBoundingClientRect();
        return [box.x, box.y, box.width, box.height, element.scrollLeft, element.scrollTop, element.scrollWidth, element.scrollHeight];
      }));
      // 2026-12-25: a card that opens beside an empty column lands over the others first, and they set off on a later
      // frame. Nothing moves in between, on a slow machine for longer than the frames counted here.
      const animating = Boolean(document.querySelector('.is-landing')) || document.getAnimations().some(animation => animation.playState === 'running'
        && animation.effect?.getComputedTiming().iterations !== Infinity);
      stable = elements.length && document.fonts.status === 'loaded' && !animating && geometry === previous ? stable + 1 : 0;
      previous = geometry;
      if (stable >= 3) { clearTimeout(timer); resolve(); }
      else frame = requestAnimationFrame(sample);
    }
    frame = requestAnimationFrame(sample);
  })`);
}

/** The centre of an element once it is at rest, scrolled into view. */
export async function restingPoint(evaluate: Evaluate, selector: string, timeoutMs = 5000): Promise<{ x: number; y: number }> {
  // 2026-12-08: an element matches its selector while it is still on its way: a menu plays its entrance, a popover is
  // not placed yet, a sheet takes its fitted height a frame after it mounts. A press aimed at the first measured centre
  // then lands beside it. The point is taken once the box has stayed the same for three frames and no finite animation
  // runs on the element or on anything that contains it.
  return evaluate(`new Promise((resolve, reject) => {
    let frame;
    const timer = setTimeout(() => { cancelAnimationFrame(frame); reject(new Error('Target did not come to rest: ' + ${JSON.stringify(selector)})); }, ${timeoutMs});
    let previous = '', stable = 0, shown = null;
    function sample() {
      const element = document.querySelector(${JSON.stringify(selector)});
      if (element && element !== shown) { element.scrollIntoView({ block: 'nearest' }); shown = element; }
      const box = element?.getBoundingClientRect();
      const geometry = box ? [box.x, box.y, box.width, box.height].join() : '';
      const moving = Boolean(document.querySelector('.is-landing')) || Boolean(element) && document.getAnimations().some(animation => animation.playState === 'running'
        && animation.effect?.getComputedTiming().iterations !== Infinity && animation.effect.target?.contains(element));
      stable = element && !moving && geometry === previous ? stable + 1 : 0;
      previous = geometry;
      if (stable >= 3) { clearTimeout(timer); resolve({ x: box.x + box.width / 2, y: box.y + box.height / 2 }); }
      else frame = requestAnimationFrame(sample);
    }
    sample();
  })`);
}

export async function expectPageStateDuring(evaluate: Evaluate, expression: string, durationMs: number): Promise<void> {
  // 2026-11-10: negative assertions need the whole debounce/reconnect observation window, not an early successful poll.
  await evaluate(`new Promise((resolve, reject) => {
    const deadline = performance.now() + ${durationMs};
    function sample() {
      if (!(${expression})) return reject(new Error('Unexpected browser state: ' + ${JSON.stringify(expression)}));
      if (performance.now() >= deadline) resolve();
      else setTimeout(sample, 20);
    }
    sample();
  })`);
}
