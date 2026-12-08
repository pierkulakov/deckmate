import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CatalogCard } from '../src/catalog-contracts.ts';
import { resolveCardStateAction } from '../client/card-state-actions.ts';

vi.stubGlobal('document', { documentElement: { lang: '' }, cookie: '' });
vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => undefined, removeItem: () => undefined });
vi.stubGlobal('window', { dispatchEvent: () => true, addEventListener: () => undefined, removeEventListener: () => undefined });

class FocusTarget {
  constructor(private selector: string, private ancestor = '') {}
  closest(selectors: string) { return selectors.split(', ').some(part => part === this.selector || part === this.ancestor) ? this : null; }
}
vi.stubGlobal('Element', FocusTarget);

const { setLang } = await import('../client/i18n.ts');
const { ALL_SHORTCUTS, BULK_SHORTCUTS, OPEN_CARD_SHORTCUTS, matchDeckShortcut, matchShortcut, resolveCardShortcutAction, resolveHoveredCardShortcut, shortcutGroupsFor } = await import('../client/keyboard-shortcuts.ts');
const { setSingleKeyShortcutsEnabled, singleKeyShortcutsEnabled } = await import('../client/single-key-preference.ts');

function key(code: string, key: string, focus = '', extra: Partial<KeyboardEvent> = {}): KeyboardEvent {
  return { code, key, target: new FocusTarget(focus), altKey: false, ctrlKey: false, metaKey: false, shiftKey: false, ...extra } as KeyboardEvent;
}

beforeEach(() => setLang('en'));
afterAll(() => vi.unstubAllGlobals());

describe('shortcut labels and matching', () => {
  it('exposes the physical key and modifiers for the select-all shortcut', () => {
    expect(ALL_SHORTCUTS.find(item => item.id === 'bulk-select-all')?.combo).toEqual({ key: 'KeyA', modifiers: ['primary'] });
  });
  it('registers open-card H independently of hover and bulk, including the Russian layout', () => {
    const event = key('KeyH', 'р', '.card-preview:not(.card-composer)');
    expect(matchShortcut(event, OPEN_CARD_SHORTCUTS)?.id).toBe('open-card-hand');
    expect(ALL_SHORTCUTS.filter(item => item.code === 'KeyH').map(item => item.group)).toEqual(['mini-card', 'bulk', 'open-card']);
    expect(shortcutGroupsFor(['card'], false).flatMap(group => group.items).some(item => item.id === 'open-card-hand')).toBe(false);
  });
  it('resolves labels after a language switch while preserving registry identity and matching', () => {
    const event = key('KeyW', 'ц', '.card-preview:not(.card-composer)');
    const shortcut = matchShortcut(event, OPEN_CARD_SHORTCUTS);
    expect(shortcut?.id).toBe('open-card-done');
    expect(shortcut?.label).toBe('Mark done or reopen; in Review, focus Accept review');

    setLang('ru');
    expect(matchShortcut(event, OPEN_CARD_SHORTCUTS)).toBe(shortcut);
    expect(shortcut?.label).toBe('Принять или открыть снова; на приёмке — фокус на «Принять результат»');
    expect(ALL_SHORTCUTS.find(item => item.id === shortcut?.id)).toBe(shortcut);
  });

  it('keeps screen and write-permission filtering intact in both languages', () => {
    for (const lang of ['en', 'ru'] as const) {
      setLang(lang);
      const readOnly = shortcutGroupsFor(['app', 'cards'], false).flatMap(group => group.items);
      const writable = shortcutGroupsFor(['app', 'cards'], true).flatMap(group => group.items);
      expect(readOnly.every(item => !item.edits && (item.screen === 'app' || item.screen === 'cards'))).toBe(true);
      expect(readOnly.some(item => item.id === 'focus-search')).toBe(true);
      expect(readOnly.some(item => item.id === 'new-card')).toBe(false);
      expect(writable.some(item => item.id === 'new-card')).toBe(true);
      expect(writable.some(item => item.id === 'open-card-done')).toBe(false);
    }
  });

  it('takes contextual character shortcuts only from the corresponding focused component', () => {
    const panel = '.card-preview:not(.card-composer)';
    expect(matchShortcut(key('KeyE', 'у'), OPEN_CARD_SHORTCUTS)).toBeNull();
    expect(matchShortcut(key('KeyE', 'у', '.catalog-results'), OPEN_CARD_SHORTCUTS)).toBeNull();
    expect(matchShortcut(key('KeyE', 'у', panel), OPEN_CARD_SHORTCUTS)?.id).toBe('open-card-effort');
    expect(matchShortcut(key('KeyJ', 'о', panel))?.id).toBe('next-card');
    expect(matchShortcut(key('KeyN', 'т'))).toBeNull();
    expect(matchShortcut(key('KeyN', 'т', '.deck-action-rail'))?.id).toBe('new-card');
    expect(matchShortcut(key('KeyI', 'ш', '.card-selection-toolbar'))?.id).toBe('bulk-invert');
    expect(matchShortcut(key('KeyQ', 'й'))?.id).toBe('search-my-cards');
  });

  it('runs bulk character keys with focus inside a Timeline planning tile', () => {
    // 2026-11-22: planning tiles live in .planning-cards, outside .catalog-results, so bulk keys must include it.
    expect(matchShortcut(key('KeyI', 'ш', '.planning-cards'), BULK_SHORTCUTS)?.id).toBe('bulk-invert');
    expect(matchShortcut(key('KeyO', 'щ', '.planning-cards'), BULK_SHORTCUTS)?.id).toBe('bulk-owner');
    expect(matchShortcut(key('KeyI', 'ш', '.hand-panel'), BULK_SHORTCUTS)).toBeNull();
  });

  it('routes only the two family commands through the open phone card and yields to text input, nested layers and single-key preference', () => {
    const preview = '.card-preview:not(.card-composer)';
    const visible = (phone: boolean) => ({ matches: (s: string) => phone && s === '.card-focus-mode', querySelector: () => phone ? {} : null, getClientRects: () => [1] });
    const layers = [visible(true)];
    const previous = document;
    vi.stubGlobal('document', { ...previous, querySelectorAll: () => layers });
    const ids = (target: FocusTarget) => [key('KeyS', 'ы'), key('KeyC', 'С', '', { shiftKey: true })].map(event =>
      matchDeckShortcut({ ...event, target } as unknown as KeyboardEvent)?.id ?? null);
    try {
      expect(ids(new FocusTarget(preview))).toEqual(['toggle-subcards', 'new-sub-card']);
      expect(matchDeckShortcut(key('KeyV', 'М', preview, { shiftKey: true }))).toBeNull();
      expect(ids(new FocusTarget('.catalog-results'))).toEqual([null, null]);
      for (const field of ['input', 'textarea', 'select', '[contenteditable]:not([contenteditable="false"])', '[role="textbox"]']) {
        expect(ids(new FocusTarget(field, preview))).toEqual([null, null]);
      }
      layers.push(visible(false));
      expect(ids(new FocusTarget(preview))).toEqual([null, null]);
      layers.pop();
      setSingleKeyShortcutsEnabled(false);
      expect(ids(new FocusTarget(preview))).toEqual([null, 'new-sub-card']);
    } finally { setSingleKeyShortcutsEnabled(true); vi.stubGlobal('document', previous); }
  });

  it('disables character shortcuts and their help rows without affecting modifiers or navigation keys', () => {
    expect(singleKeyShortcutsEnabled()).toBe(true);
    const cases = [
      key('KeyQ', 'й'), key('Slash', '/'), key('Slash', '?', '', { shiftKey: true }),
      key('KeyN', 'т', '.catalog-results'), key('Comma', ',', '.card-preview:not(.card-composer)'),
      key('Digit2', '2', '.deck-table-row[data-card-id]'),
    ];
    const hidden = cases.map(event => matchShortcut(event)?.id);
    expect(hidden).toEqual(['search-my-cards', 'focus-search', 'shortcuts-overview', 'new-card', 'open-card-run', 'hover-effort-number']);
    try {
      setSingleKeyShortcutsEnabled(false);
      for (const event of cases) expect(matchShortcut(event)).toBeNull();
      expect(matchShortcut(key('Digit2', '@', '', { shiftKey: true }))?.id).toBe('view-deck');
      for (const modifier of ['ctrlKey', 'metaKey']) {
        expect(matchShortcut(key('KeyA', 'ф', '', { [modifier]: true }))?.id).toBe('bulk-select-all');
      }
      expect(matchShortcut(key('Escape', 'Escape'))?.id).toBe('close-stepwise');
      expect(matchShortcut(key('ArrowLeft', 'ArrowLeft'))?.id).toBe('move-grid-focus');
      expect(matchShortcut(key('KeyT', 'Е', '', { shiftKey: true }))?.id).toBe('open-tags-panel');
      expect(shortcutGroupsFor(['cards'], false).flatMap(group => group.items.map(item => item.id))).toContain('open-tags-panel');
      const visible = shortcutGroupsFor(['app', 'cards', 'deck', 'card'], true).flatMap(group => group.items.map(item => item.id));
      for (const id of hidden) expect(visible).not.toContain(id);
      expect(visible).toContain('view-deck');
    } finally { setSingleKeyShortcutsEnabled(true); }
    expect(matchShortcut(cases[0])?.id).toBe('search-my-cards');
  });

  it('resolves Space and Backspace on the focused mini card first, keeping the hovered card as the fallback', () => {
    const miniCard = (id: string, pointerOver: boolean) => {
      const element = Object.create(FocusTarget.prototype) as FocusTarget & Record<string, unknown>;
      element.dataset = { cardId: id };
      element.closest = (selectors: string) => selectors.split(', ')
        .some(part => part === '.deck-card-space[data-card-id]' || part === '.deck-table-row[data-card-id]') ? element : null;
      element.getClientRects = () => [{}];
      element.matches = (selector: string) => selector === ':hover' && pointerOver;
      element.querySelector = () => null;
      element.querySelectorAll = () => [];
      return element;
    };
    const cardKey = (code: string, keyValue: string, target: unknown): KeyboardEvent =>
      ({ code, key: keyValue, target, altKey: false, ctrlKey: false, metaKey: false, shiftKey: false }) as KeyboardEvent;
    const cardA = miniCard('card:a', false);
    const cardB = miniCard('card:b', true);
    const miniCardSelector = '.deck-card-space[data-card-id], .deck-table-row[data-card-id]';
    const root = { contains: () => true, querySelectorAll: (selector: string) => selector === miniCardSelector ? [cardB] : [] } as unknown as ParentNode;
    const previous = document;
    vi.stubGlobal('document', { ...previous, querySelectorAll: () => [], contains: () => true });
    try {
      // Focus on card:a, pointer over card:b: both keys must act on the focused card (2026-11-22).
      expect(resolveHoveredCardShortcut(cardKey('Space', ' ', cardA), root)).toMatchObject({ kind: 'action', cardId: 'card:a', action: 'work' });
      expect(resolveHoveredCardShortcut(cardKey('Backspace', 'Backspace', cardA), root)).toMatchObject({ kind: 'action', cardId: 'card:a', action: 'delete' });
      // No mini card focused: the pointer over card:b remains the fallback target.
      expect(resolveHoveredCardShortcut(cardKey('Space', ' ', new FocusTarget('')), root)).toMatchObject({ kind: 'action', cardId: 'card:b', action: 'work' });
    } finally { vi.stubGlobal('document', previous); }
  });
});

const member = { label: 'Maya Chen', aliases: ['Maya'] };
const card = (state: CatalogCard['state'], overrides: Partial<CatalogCard> = {}): CatalogCard => ({
  id: 'card:task', kind: 'task', title: 'Task', markdown: '', path: 'cards/task.md', range: null,
  version: null, state, owner: member.label, sourceHash: 'hash', deckId: null, trackIds: [], parentId: null, ...overrides,
});

describe('one resolver for Play, Space and individual W', () => {
  it.each([null, 'not-started', 'discussing', 'in-iteration', 'started'] as const)('keeps work and two-step assignment for %s', state => {
    const work = { kind: 'state', state: state === 'started' ? 'not-started' : 'started' };
    expect(resolveCardStateAction(card(state), 'play')).toEqual(work);
    expect(resolveCardStateAction(card(state), 'space', { member })).toEqual(work);
    expect(resolveCardStateAction(card(state, { owner: 'Maya' }), 'space', { member })).toEqual(work);
    expect(resolveCardStateAction(card(state, { owner: 'Leo' }), 'space', { member })).toEqual(state === 'started' ? work : { kind: 'assign', owner: member.label });
    expect(resolveCardStateAction(card(state), 'space')).toEqual(state === 'started' ? work : { kind: 'member-required' });
    expect(resolveCardStateAction(card(state), 'done')).toEqual({ kind: 'state', state: 'done' });
    expect(resolveCardStateAction(card(state), 'check')).toEqual({ kind: 'state', state: 'done' });
    expect(resolveCardStateAction(card(state), 'review')).toEqual({ kind: 'state', state: 'review' });
  });

  it.each([null, 'Leo', member.label])('never returns or assigns Review owned by %s, even without a selected member', owner => {
    for (const actingMember of [member, null]) {
      expect(resolveCardStateAction(card('review', { owner }), 'play', { member: actingMember })).toEqual({ kind: 'none' });
      expect(resolveCardStateAction(card('review', { owner }), 'space', { member: actingMember })).toEqual({ kind: 'review', focus: 'popover' });
      expect(resolveCardStateAction(card('review', { owner }), 'done', { member: actingMember })).toEqual({ kind: 'review', focus: 'accept' });
      expect(resolveCardStateAction(card('review', { owner }), 'review', { member: actingMember })).toEqual({ kind: 'review', focus: 'popover' });
      expect(resolveCardStateAction(card('review', { owner }), 'check', { member: actingMember })).toEqual({ kind: 'state', state: 'done' });
    }
  });

  it.each(['done', 'wont-do'] as const)('requires explicit reopening for %s without starting or assigning', state => {
    const task = card(state, { owner: 'Leo' });
    for (const trigger of ['play', 'space'] as const) expect(resolveCardStateAction(task, trigger, { member })).toEqual({ kind: 'reopen-required' });
    expect(resolveCardStateAction(task, 'done', { member })).toEqual({ kind: 'state', state: 'not-started' });
    expect(resolveCardStateAction(task, 'check', { member })).toEqual({ kind: 'state', state: state === 'done' ? 'not-started' : 'done' });
    expect(resolveCardStateAction(task, 'review', { member })).toEqual({ kind: 'state', state: 'review' });
  });

  it.each(['not-started', 'started', 'review', 'done', 'wont-do'] as const)('preserves availability guards for %s', state => {
    for (const trigger of ['play', 'space', 'done', 'check', 'review'] as const) {
      expect(resolveCardStateAction(card(state), trigger, { member, disabled: true })).toEqual({ kind: 'none' });
      expect(resolveCardStateAction(card(state, { archived: true }), trigger, { member })).toEqual({ kind: 'none' });
      expect(resolveCardStateAction(card(state, { deleted: true }), trigger, { member })).toEqual({ kind: 'none' });
      expect(resolveCardStateAction(undefined, trigger, { member })).toEqual({ kind: 'none' });
    }
  });

  it('preserves Doc assignment and the separate manual/aggregate Hero model', () => {
    for (const kind of ['hero', 'doc'] as const) {
      const item = card(null, { kind });
      expect(resolveCardStateAction(item, 'play')).toEqual({ kind: 'none' });
      expect(resolveCardStateAction(item, 'space', { member })).toEqual({ kind: 'none' });
      expect(resolveCardStateAction({ ...item, owner: null }, 'space', { member })).toEqual({ kind: 'assign', owner: member.label });
      expect(resolveCardStateAction(item, 'done')).toEqual({ kind: 'none' });
      expect(resolveCardStateAction(item, 'review')).toEqual({ kind: 'none' });
      expect(resolveCardStateAction(item, 'check')).toEqual({ kind: 'none' });
    }
    expect(resolveCardStateAction(card(null, { kind: 'hero' }), 'done', { manualHeroDone: true })).toEqual({ kind: 'state', state: 'done' });
    expect(resolveCardStateAction(card('done', { kind: 'hero' }), 'done', { manualHeroDone: true })).toEqual({ kind: 'state', state: 'not-started' });
    expect(resolveCardStateAction(card(null, { kind: 'doc' }), 'done', { manualHeroDone: true })).toEqual({ kind: 'none' });
  });

  it('routes open/hover keys identically and leaves bulk W/Space out of the individual resolver', () => {
    for (const state of [null, 'not-started', 'discussing', 'in-iteration', 'started', 'review', 'done', 'wont-do'] as const) {
      for (const suffix of ['work', 'done']) {
        const open = ALL_SHORTCUTS.find(shortcut => shortcut.id === 'open-card-' + suffix)!;
        const hover = ALL_SHORTCUTS.find(shortcut => shortcut.id === 'hover-' + suffix)!;
        expect(resolveCardShortcutAction(open, card(state), { member })).toEqual(resolveCardShortcutAction(hover, card(state), { member }));
        expect(open.label).toBe(hover.label);
      }
    }
    for (const id of ['bulk-done', 'bulk-assign-me']) expect(resolveCardShortcutAction(ALL_SHORTCUTS.find(shortcut => shortcut.id === id)!, card('review'), { member })).toBeNull();
  });

  it.each(['en', 'ru'] as const)('explains the safe Space target and deliberate W decision in %s', lang => {
    setLang(lang);
    const space = ALL_SHORTCUTS.find(shortcut => shortcut.id === 'open-card-work')!;
    const done = ALL_SHORTCUTS.find(shortcut => shortcut.id === 'open-card-done')!;
    expect(space.label).toContain(lang === 'ru' ? 'без выбора решения' : 'without selecting a decision');
    expect(done.label).toContain(lang === 'ru' ? 'фокус на «Принять результат»' : 'focus Accept review');
  });
});
