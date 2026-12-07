import { afterEach, expect, it, vi } from 'vitest';
import { loadEditorFont, loadInterfaceFonts, prepareInitialImages } from '../client/warmup-assets.ts';
import { loadDecodedImage } from '../client/decoded-image.ts';

afterEach(() => vi.unstubAllGlobals());

it('loads both editor scripts with the first-action code, independently of interface metrics', async () => {
  const load = vi.fn(async () => []);
  vi.stubGlobal('document', { fonts: { load } });
  await loadInterfaceFonts(); expect(load).toHaveBeenCalledTimes(6);
  expect(load).toHaveBeenCalledWith('700 14px "Source Sans 3"', 'Deckmate Карточка');
  await loadEditorFont(); expect(load).toHaveBeenCalledWith('400 14px "Roboto Mono Variable"', 'Deckmate Карточка');
});

it('gates only intersecting local images, sharing the cover decode with its real tile', async () => {
  const location = new URL('http://localhost/');
  vi.stubGlobal('location', location); vi.stubGlobal('document', { baseURI: location.href });
  vi.stubGlobal('innerHeight', 800); vi.stubGlobal('innerWidth', 1200);
  const decode = vi.fn(async () => {});
  vi.stubGlobal('Image', class { naturalWidth = 50; decode = decode; });
  const image = (src: string, top: number, left = 0) => ({ src, dataset: {}, loading: 'lazy', hasAttribute: () => true,
    getBoundingClientRect: () => ({ top, left, right: left + 20, bottom: top + 20, width: 20, height: 20 }) });
  const visible = image('/visible.webp', 20), offscreen = image('/near.webp', 801);
  const images = [visible, offscreen, image('/side.webp', 0, -25), image('https://example.com/external.webp', 0)];
  await Promise.all([prepareInitialImages({ querySelectorAll: () => images } as unknown as HTMLElement), loadDecodedImage(visible.src)]);
  expect(decode).toHaveBeenCalledOnce(); expect(visible.loading).toBe('eager');
  expect(visible.dataset).toHaveProperty('initialImage'); expect(offscreen.dataset).not.toHaveProperty('initialImage');
});
