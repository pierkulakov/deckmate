import { expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { ReservedGroup } from '../client/ReservedText.tsx';

vi.hoisted(() => {
  vi.stubGlobal('document', { documentElement: { lang: '' }, cookie: '' });
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: vi.fn() });
  vi.stubGlobal('window', new EventTarget());
});

const labels = { en: 'Open tasks', ru: 'Открыть задачи' };

it('shows the group in one language and sizes it with a hidden copy in the other', () => {
  const html = renderToStaticMarkup(<ReservedGroup lang="en">{language => <>{labels[language]}<svg data-arrow="" /></>}</ReservedGroup>);
  // The shown copy keeps the words and the arrow together; the reserve is the other language, hidden from everyone.
  expect(html).toMatch(/<span class="reserved-group-shown">Open tasks<svg data-arrow=""><\/svg><\/span>/);
  expect(html).toMatch(/<span class="reserved-group-reserve" aria-hidden="true" inert="">Открыть задачи<svg data-arrow=""><\/svg><\/span>/);
  expect(html).toContain('data-align="start"');
});

it('passes the alignment of the shown copy and keeps its own class', () => {
  const html = renderToStaticMarkup(<ReservedGroup lang="ru" align="center" className="pill">{language => labels[language]}</ReservedGroup>);
  expect(html).toMatch(/^<span class="reserved-group pill" data-align="center">/);
  expect(html).toContain('<span class="reserved-group-shown">Открыть задачи</span>');
  expect(html).toContain('>Open tasks</span>');
});

it('also reserves the other states of a toggle in both languages', () => {
  const states = { en: ['Details', 'Collapse'], ru: ['Подробнее', 'Свернуть'] };
  const html = renderToStaticMarkup(<ReservedGroup lang="en" alternatives={[language => states[language][1]]}>{language => states[language][0]}</ReservedGroup>);
  expect(html).toContain('<span class="reserved-group-shown">Details</span>');
  for (const hidden of ['Подробнее', 'Collapse', 'Свернуть']) expect(html).toContain(`aria-hidden="true" inert="">${hidden}</span>`);
});
