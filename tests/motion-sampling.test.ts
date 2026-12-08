import { expect, it } from 'vitest';
import { lateRevealError, lateReveals, motionClockError, withoutClocks, type MotionClock, type MotionSample } from './helpers/motion-sampling.ts';

function sample(): MotionSample {
  const clock: MotionClock = { id: 0, role: 'target', currentTime: 0, startTime: 100, documentTimeline: true,
    playbackRate: 1, playState: 'running', pending: false, duration: 300, delay: 0, endTime: 300, easing: 'linear', progress: 0 };
  return { longFrames: [], longTasks: [], resources: [], frames: [0, 16.7, 83.4, 200, 350].map(time => ({
    time, timelineTime: 100 + time, box: [0, 0, 100, 100], running: time < 300, fontsReady: true, progress: Math.min(time / 300, 1),
    clocks: [{ ...clock, currentTime: Math.min(time, 300), playState: time < 300 ? 'running' : 'finished' }],
  })) };
}

it('accepts missed host frames when local animation time advances on the same document clock', () => {
  expect(motionClockError(sample())).toBeLessThan(.01);
});

it('detects a seek and a restart even when the restarted animation agrees with its new origin', () => {
  const seek = sample();
  seek.frames[2].clocks[0].currentTime! += 16;
  expect(motionClockError(seek)).toBeCloseTo(16);
  const restart = sample();
  restart.frames[2].clocks[0].startTime! += 16;
  restart.frames[2].clocks[0].currentTime! -= 16;
  expect(motionClockError(restart)).toBeCloseTo(16);
});

it('detects a companion released on another clock and motion during preparation', () => {
  const shifted = sample();
  for (const frame of shifted.frames) frame.clocks.push({ ...frame.clocks[0], id: 1, role: 'clip',
    startTime: 90, currentTime: Math.min(frame.time + 10, 300) });
  expect(motionClockError(shifted)).toBeCloseTo(10);
  const preparing = sample();
  preparing.frames[0].clocks[0] = { ...preparing.frames[0].clocks[0], playState: 'paused', startTime: null, currentTime: 5 };
  expect(motionClockError(preparing)).toBeCloseTo(5);
});

it('retains the shared origin after travel disappears and rejects a reveal held past its release', () => {
  const delayed = sample();
  const reveal = { ...delayed.frames[0].clocks[0], id: 1, role: 'reveal', duration: 150, delay: 300, endTime: 450 };
  for (const frame of delayed.frames) frame.clocks.push({ ...reveal, currentTime: frame.time });
  delayed.frames[4].clocks = [{ ...reveal, startTime: 110, currentTime: 340 }];
  expect(motionClockError(delayed)).toBeCloseTo(10);
  const paused = sample();
  paused.frames[2].clocks.push({ ...reveal, playState: 'paused', currentTime: 0, startTime: null });
  expect(motionClockError(paused)).toBeCloseTo(83.4);
});

function lateGrid(): MotionSample {
  const travel: MotionClock = { id: 0, role: 'target', currentTime: 0, startTime: 100, documentTimeline: true,
    playbackRate: 1, playState: 'running', pending: false, duration: 300, delay: 0, endTime: 300, easing: 'linear', progress: 0 };
  const reveal: MotionClock = { ...travel, id: 2, role: 'reveal', duration: 150, delay: 240, endTime: 390 };
  const frames = [100, 200, 300, 383.3, 400, 416.7, 500, 600].map(timelineTime => {
    const local = timelineTime - 100;
    const clocks: MotionClock[] = local <= 300 ? [travel, { ...travel, id: 1, role: 'clip' }].map(clock =>
      ({ ...clock, currentTime: local, playState: local < 300 ? 'running' : 'finished' })) : [];
    // Drawn 43.3 ms after its nominal moment: held at its delay until the frame that draws it, then a whole fade.
    if (timelineTime === 383.3 || timelineTime === 400) clocks.push({ ...reveal, pending: true, startTime: null, currentTime: 240 });
    else if (timelineTime > 400) clocks.push({ ...reveal, startTime: 160, currentTime: Math.min(390, timelineTime - 160) });
    return { time: local, timelineTime, box: [0, 0, 100, 100], running: true, fontsReady: true, progress: null, clocks };
  });
  return { longFrames: [], longTasks: [], resources: [], frames };
}

it('keeps a late grid out of the shared clock only when its fade starts whole in the frame that draws it', () => {
  const late = lateGrid();
  expect(motionClockError(late)).toBeCloseTo(300);
  expect([...lateReveals(late)]).toEqual([2]);
  expect(motionClockError(withoutClocks(late, lateReveals(late)))).toBeLessThan(.01);
  expect(lateRevealError(late, 2)).toBeLessThan(.01);
  const skipped = lateGrid();
  for (const frame of skipped.frames) for (const clock of frame.clocks) if (clock.id === 2) {
    Object.assign(clock, { pending: false, startTime: 40, currentTime: Math.min(390, frame.timelineTime - 40) });
  }
  expect(lateRevealError(skipped, 2)).toBeCloseTo(20);
  const held = lateGrid();
  for (const frame of held.frames) for (const clock of frame.clocks) if (clock.id === 2 && !clock.pending) {
    Object.assign(clock, { startTime: 200, currentTime: frame.timelineTime - 200 });
  }
  expect(lateRevealError(held, 2)).toBeCloseTo(23.3);
  const early = lateGrid();
  for (const frame of early.frames.filter(frame => frame.timelineTime >= 300)) {
    frame.clocks = [...frame.clocks.filter(clock => clock.id !== 2), { ...lateGrid().frames[5].clocks[0], startTime: 160,
      currentTime: Math.min(390, frame.timelineTime - 160) }];
  }
  expect(lateReveals(early).size).toBe(0);
  expect(motionClockError(withoutClocks(early, lateReveals(early)))).toBeCloseTo(60);
});
