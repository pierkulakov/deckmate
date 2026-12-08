import { expect, it } from 'vitest';
import { parseDecisionTarget } from '../src/open-questions.ts';

// 2026-11-16: without the anchor a trailing c-ref made any longer string resolve to that card.
it('rejects a target whose c-ref carries a prefix or sits inside another URL', () => {
  expect(parseDecisionTarget('https://example.com/c-0123456789')).toBe(null);
  expect(parseDecisionTarget('xc-0123456789')).toBe(null);
  expect(parseDecisionTarget('see c-0123456789')).toBe(null);
  expect(parseDecisionTarget('/r/c-0123456789/')).toBe(null);
});

it('still accepts the documented target forms', () => {
  expect(parseDecisionTarget('c-0123456789')).toEqual({ ref: 'c-0123456789', fragment: null });
  expect(parseDecisionTarget('/r/c-0123456789#section')).toEqual({ ref: 'c-0123456789', fragment: 'section' });
  expect(parseDecisionTarget('c-0123456789#%D0%9A%D0%B0%D0%BC%D0%B5%D1%80%D0%B0'))
    .toEqual({ ref: 'c-0123456789', fragment: '%D0%9A%D0%B0%D0%BC%D0%B5%D1%80%D0%B0' });
});
