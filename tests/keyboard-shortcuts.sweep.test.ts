import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';

vi.stubGlobal('document', { documentElement: { lang: '' }, cookie: '' });
vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => undefined, removeItem: () => undefined });
vi.stubGlobal('window', { dispatchEvent: () => true, addEventListener: () => undefined, removeEventListener: () => undefined });

const { setLang } = await import('../client/i18n.ts');
const { shortcutGroupsFor } = await import('../client/keyboard-shortcuts.ts');

beforeEach(() => setLang('en'));
afterAll(() => vi.unstubAllGlobals());

describe('shortcut dialog group titles', () => {
  it('re-read the title after a language switch without rebuilding the groups', () => {
    const groups = shortcutGroupsFor(['app'], true);
    const general = groups.find(group => group.id === 'general')!;
    expect(general.items.length).toBeGreaterThan(0);
    expect(general.title).toBe('General');
    setLang('ru');
    expect(general.title).toBe('Общие');
  });
});
