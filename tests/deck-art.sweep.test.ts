// 2026-11-16: artwork lookup failures surface in the CLI and server log during demo and template creation,
// so both messages come from defineText and stay translatable.
import { expect, it } from 'vitest';
import { bundledDeckArt } from '../server/deck-art.ts';

it('reports artwork lookup failures with localized messages', async () => {
  await expect(bundledDeckArt('Не имя!')).rejects.toThrow(/Invalid artwork name/u);
  await expect(bundledDeckArt('artwork-without-a-file')).rejects.toThrow(/Missing bundled artwork/u);
  await expect(bundledDeckArt('coding')).resolves.toMatch(/deck-art[\\/]coding\.webp$/u);
});
