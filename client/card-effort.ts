import type { Lang } from '../src/i18n.ts';

/** The decimal mark people type in the Effort field. */
export function effortDecimal(lang: Lang): string {
  return lang === 'ru' ? ',' : '.';
}

/**
 * 2026-11-29: the one reading of a typed Effort — the properties panel and the new-card form disagreed, and the form
 * took «0x10» for 16. Null for an empty field, NaN for anything that is not a plain decimal number.
 */
export function readEffort(input: string, decimal: string): number | null {
  const normalized = input.trim().replaceAll(decimal, '.');
  if (!normalized) return null;
  return /^\+?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/iu.test(normalized) ? Number(normalized) : NaN;
}
