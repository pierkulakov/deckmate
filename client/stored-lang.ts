// 2026-11-22: the opening scene is filled before React loads, so the saved language is read by a module without React.
import { defaultLang, parseLang, type Lang } from '../src/i18n.ts';
import { readStoredValue } from './storage.ts';

export const languageStorageKey = 'deckmate-language';

/** The desktop shell's preference wins; a browser falls back to its own stored choice. */
export function storedLang(): Lang {
  // Unit tests load this module without a window; the rest of the lookup still applies there.
  const shell = typeof window === 'undefined' ? undefined : window.deckmateBoard ?? window.deckmateDesktop;
  const language = shell?.language ?? document.documentElement.getAttribute?.('data-shell-lang');
  if (language === 'en' || language === 'ru') return language;
  try { return parseLang(readStoredValue(localStorage, languageStorageKey)); } catch { return defaultLang; }
}
