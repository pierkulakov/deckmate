import { beforeEach, expect, it, vi } from 'vitest';
import { deckText } from '../client/components/Deck.tsx';

vi.hoisted(() => {
  vi.stubGlobal('document', { documentElement: { lang: '' }, cookie: '' });
});

beforeEach(() => {
  vi.stubGlobal('document', { documentElement: { lang: '' }, cookie: '' });
  vi.stubGlobal('window', new EventTarget());
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: vi.fn() });
});

it('declines the Russian noun after «из» with the total', () => {
  expect(deckText.ru.deckResults(1, 1)).toBe('1 из 1 колоды');
  expect(deckText.ru.deckResults(1, 21)).toBe('1 из 21 колоды');
  expect(deckText.ru.deckResults(3, 5)).toBe('3 из 5 колод');
  expect(deckText.ru.foundDecks(1, 1)).toBe('Найдено 1 из 1 колоды');
  expect(deckText.ru.foundDecks(2, 4)).toBe('Найдено 2 из 4 колод');
  expect(deckText.ru.trackProgress(1, 1)).toContain('1 из 1 задачи принято');
  expect(deckText.ru.trackProgress(2, 5)).toContain('2 из 5 задач принято');
});

it('names the space move actions in Russian', () => {
  expect(deckText.ru.moveSpaceUp).toBe('Переместить пространство выше');
  expect(deckText.ru.moveSpaceDown).toBe('Переместить пространство ниже');
});
