import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';

vi.stubGlobal('document', { documentElement: { lang: '' }, cookie: '' });
vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => undefined, removeItem: () => undefined });
vi.stubGlobal('window', { dispatchEvent: () => true, addEventListener: () => undefined, removeEventListener: () => undefined });

const { formatNumber, setLang } = await import('../client/i18n.ts');
const { JourneyBulkActions } = await import('../client/components/JourneyBulkActions.tsx');

beforeEach(() => setLang('en'));
afterAll(() => vi.unstubAllGlobals());

describe('JourneyBulkActions counts', () => {
  const actions = { disabled: false, targets: [], onSelectAll() {}, onClear() {}, onChain() {}, onDuplicate() {}, onDelete() {} };

  it('groups thousands through the shared number formatter in both languages', () => {
    const english = renderToStaticMarkup(createElement(JourneyBulkActions, { ...actions, count: 1500, total: 2000 }));
    expect(english).toContain(`<span>${formatNumber(1500, 3, 'en')}</span> steps selected`);
    expect(english).toContain(`title="${formatNumber(1500, 3, 'en')} of ${formatNumber(2000, 3, 'en')} steps selected"`);

    setLang('ru');
    const russian = renderToStaticMarkup(createElement(JourneyBulkActions, { ...actions, count: 1500, total: 2000 }));
    expect(russian).toContain(`<span>${formatNumber(1500, 3, 'ru')}</span> шагов выбрано`);
    expect(russian).toContain(`Выбрано ${formatNumber(1500, 3, 'ru')} из ${formatNumber(2000, 3, 'ru')} шагов`);
  });
});
