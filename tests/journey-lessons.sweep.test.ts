import { expect, it } from 'vitest';
import { appendJourneyLesson } from '../src/journey-lessons.ts';
import { shortReference } from '../src/references.ts';

// 2026-11-16: a step saved with lone CR endings must not gain LF endings, and a retry must stay a no-op.
it('keeps lone CR line endings and does not duplicate the retried lesson', () => {
  const cardId = 'card:ca1d0000-0000-4000-8000-000000000001';
  const step = 'Пройти уровень без урона.\r';
  const saved = appendJourneyLesson(step, 'Звук ломает атмосферу', 'Ася', '2026-11-16', cardId, 'ru', 'en');
  expect(saved).not.toContain('\n');
  // 2026-11-29: one empty line before the new section, as with LF and CRLF.
  expect(saved.startsWith('Пройти уровень без урона.\r\r## ')).toBe(true);
  expect(saved.endsWith(`- Звук ломает атмосферу — Ася, 2026-11-16 ($${shortReference('c', cardId)})\r`)).toBe(true);
  expect(appendJourneyLesson(saved, 'Звук ломает атмосферу', 'Ася', '2026-11-16', cardId, 'ru', 'en')).toBe(saved);
});
