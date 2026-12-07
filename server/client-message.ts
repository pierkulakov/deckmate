import { defineText, serverText } from './i18n.ts';

const text = defineText({
  readOnly: 'A project file is read-only or open in another program. Check its permissions or close that program, then try again.',
  busy: 'A project file is in use by another program or a sync tool. Wait for it to finish, then try again.',
  diskFull: 'The disk is full. Free some space, then try again.',
}, {
  readOnly: 'Файл проекта доступен только для чтения или открыт в другой программе. Проверьте права на файл или закройте программу и повторите.',
  busy: 'Файл проекта занят другой программой или синхронизацией. Дождитесь её окончания и повторите.',
  diskFull: 'Диск заполнен. Освободите место и повторите.',
});

const actionableCodes: Record<string, 'readOnly' | 'busy' | 'diskFull'> = {
  EPERM: 'readOnly', EACCES: 'readOnly', EROFS: 'readOnly', EBUSY: 'busy', ENOSPC: 'diskFull', EDQUOT: 'diskFull',
};

/**
 * 2026-11-07: Node filesystem errors (EACCES, EBUSY, ...) carry absolute paths, so the browser gets the fallback
 * text and the original error stays in the server log. Our own validation errors keep their message.
 * 2026-12-07: a read-only, locked or full disk is named, because the fallback alone leads to retries that cannot succeed.
 */
export function clientMessage(error: unknown, fallback: string): string {
  if (error instanceof Error && !isSystemError(error)) return error.message;
  if (error !== null && error !== undefined) console.error('Deckmate:', error);
  return diskCause(error) ?? fallback;
}

function isSystemError(error: unknown): boolean {
  return Boolean(error) && typeof error === 'object' && ['code', 'errno', 'syscall'].some(key => key in (error as object));
}

/** The cause of a filesystem failure that the person can remove, or null for every other error. */
export function diskCause(error: unknown): string | null {
  const code = isSystemError(error) ? String((error as { code?: unknown }).code) : '';
  return Object.hasOwn(actionableCodes, code) ? serverText(text)[actionableCodes[code]] : null;
}
