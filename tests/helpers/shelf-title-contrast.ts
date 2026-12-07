import { contrastRatio } from '../../client/color-contrast.ts';
import type { HeadlessPage } from '../../tools/headless-browser.ts';

export async function shelfTitleContrast(page: HeadlessPage, coverSelector: string): Promise<number> {
  // 2026-11-28: the glass behind the face is a gradient. Hide just the glyphs to measure their actual
  // backing pixels, without substituting a flat page token or sampling antialiased text as background.
  const title = `${coverSelector} .catalog-cover-title`;
  const { ink, clip, visibility } = await page.callFunction(`selector => {
    const el = document.querySelector(selector), r = el.getBoundingClientRect(), crop = el.closest('.deck-neighbor-window').getBoundingClientRect();
    const x = Math.ceil(Math.max(r.left, crop.left)), y = Math.ceil(Math.max(r.top, crop.top));
    const clip = { x, y, width: Math.floor(Math.min(r.right, crop.right)) - x, height: Math.floor(Math.min(r.bottom, crop.bottom)) - y, scale: 1 };
    const ink = getComputedStyle(el).color, visibility = el.style.visibility;
    el.style.visibility = 'hidden'; return { ink, clip, visibility };
  }`, title);
  try {
    const shot = await page.send('Page.captureScreenshot', { format: 'png', clip });
    const colors: { ink: number[]; faces: number[][] } = await page.callFunction(`async (data, ink) => {
      const image = new Image(); image.src = 'data:image/png;base64,' + data; await image.decode();
      const canvas = document.createElement('canvas'); canvas.width = image.width; canvas.height = image.height;
      const ctx = canvas.getContext('2d'); ctx.drawImage(image, 0, 0);
      const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data, faces = new Map();
      for (let i = 0; i < pixels.length; i += 4) {
        const rgb = [pixels[i], pixels[i+1], pixels[i+2]]; faces.set(rgb.join(), rgb);
      }
      ctx.fillStyle = ink; ctx.fillRect(0, 0, 1, 1);
      return { ink: [...ctx.getImageData(0, 0, 1, 1).data].slice(0, 3), faces: [...faces.values()] };
    }`, shot.result.data, ink);
    return Math.min(...colors.faces.map(face => contrastRatio(colors.ink, face)));
  } finally {
    await page.callFunction(`(selector, visibility) => { document.querySelector(selector).style.visibility = visibility; }`, title, visibility);
  }
}
