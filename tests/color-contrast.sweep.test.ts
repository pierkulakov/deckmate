// 2026-11-16: cover-color.ts and color-contrast.ts share one sRGB decoder instead of drifting copies;
// this locks the contract both rely on.
import { expect, it } from 'vitest';
import { toLinear } from '../client/color-contrast.ts';

it('decodes sRGB channels to linear light at the WCAG thresholds', () => {
  expect(toLinear(0)).toBe(0);
  expect(toLinear(1)).toBe(1);
  // The linear and power branches meet at the switch point, so no channel jumps.
  expect(toLinear(.04045)).toBeCloseTo(toLinear(.04045 + 1e-9), 7);
  expect(toLinear(.5)).toBeCloseTo(.21404114, 6);
});
