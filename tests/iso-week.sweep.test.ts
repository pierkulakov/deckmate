import { expect, it } from 'vitest';
import { isoWeek } from '../src/iso-week.ts';

// Week 1 always holds the year's first Thursday, so dates before it belong to the previous ISO year.
it('returns week 1 across the New Year boundary', () => {
  expect(isoWeek('2026-01-01')).toBe(1); // Thursday, first week of 2026
  expect(isoWeek('2025-12-29')).toBe(1); // Monday of the week holding 2026-01-01
  expect(isoWeek('2025-12-28')).toBe(52); // Sunday still inside 2025-W52
});

it('keeps late-December dates in week 53 when the year spans 53 ISO weeks', () => {
  expect(isoWeek('2026-12-28')).toBe(53); // Monday of 2026-W53
  expect(isoWeek('2027-01-01')).toBe(53); // Friday still inside 2026-W53
  expect(isoWeek('2027-01-04')).toBe(1); // Monday starts 2027-W1
  expect(isoWeek('2020-12-31')).toBe(53); // Thursday closing a 53-week leap year
});

it('stays inside one ISO year for every day of a week', () => {
  for (const day of ['2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02', '2027-01-03']) {
    expect(isoWeek(day)).toBe(53);
  }
});
