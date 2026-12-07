import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readCardDraft, removeCardDraft, writeCardDraft } from '../client/card-drafts.ts';

// 2026-11-05 write path: a Cancelled edit returns as a draft; damaged storage must read as no draft, never as a
// half-parsed baseline whose missing title or body would reach the editor as «undefined» text.
const source = 'sandbox';
const cardId = 'card:draft';
const key = 'deckmate:card-draft:sandbox:card:draft';
const record = { draft: '# Черновик\n\nТекст', baseline: { cardId, title: 'Карточка', markdown: 'Текст', sourceHash: 'rev-1', manifestHash: 'manifest-1' } };

let values: Record<string, string> = {};

beforeEach(() => {
  values = {};
  vi.stubGlobal('localStorage', {
    getItem: (name: string) => values[name] ?? null,
    setItem: (name: string, value: string) => { values[name] = value; },
    removeItem: (name: string) => { delete values[name]; },
  });
});

afterEach(() => vi.unstubAllGlobals());

describe('card draft storage', () => {
  it('round-trips a written draft and removes it on demand', () => {
    writeCardDraft(source, cardId, record);
    expect(readCardDraft(source, cardId)).toEqual(record);
    removeCardDraft(source, cardId);
    expect(readCardDraft(source, cardId)).toBeNull();
  });

  it('reads damaged storage as no draft', () => {
    values[key] = '{ не JSON';
    expect(readCardDraft(source, cardId)).toBeNull();
    // JSON.stringify drops an undefined property, so this record has no draft.
    values[key] = JSON.stringify({ ...record, draft: undefined });
    expect(readCardDraft(source, cardId)).toBeNull();
    // A baseline without its text fields must not open as «undefined» in the editor.
    values[key] = JSON.stringify({ ...record, baseline: { sourceHash: 'rev-1' } });
    expect(readCardDraft(source, cardId)).toBeNull();
    values[key] = JSON.stringify({ ...record, baseline: { sourceHash: 'rev-1', title: 'Карточка' } });
    expect(readCardDraft(source, cardId)).toBeNull();
  });
});
