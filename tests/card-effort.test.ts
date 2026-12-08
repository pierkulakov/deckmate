import { expect, it } from 'vitest';
import { effortDecimal, readEffort } from '../client/card-effort.ts';

it('reads a typed Effort the same way for every form', () => {
  expect(readEffort('', '.')).toBeNull();
  expect(readEffort('   ', ',')).toBeNull();
  expect(readEffort(' 2 ', '.')).toBe(2);
  expect(readEffort('1,5', effortDecimal('ru'))).toBe(1.5);
  expect(readEffort('1.5', effortDecimal('en'))).toBe(1.5);
  expect(readEffort('.5', '.')).toBe(.5);
  // Number() alone reads these as 16 and 3; a second comma is not a decimal mark either.
  expect(readEffort('0x10', '.')).toBeNaN();
  expect(readEffort('0b11', '.')).toBeNaN();
  expect(readEffort('1,2,3', ',')).toBeNaN();
  expect(readEffort('-1', '.')).toBeNaN();
});
