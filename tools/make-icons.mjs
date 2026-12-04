// Draws the home-screen icons: the 🐍 emoji, centred on the app's background, using this
// computer's emoji font in headless Edge or Chrome (the picture is then fixed in the PNG files).
//   npm run icons
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const EMOJI = '🐍';
const BACKGROUND = '#0F0A1A';
const FILL = 0.76; // how much of the icon the emoji spans

const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || 'msedge', headless: true });
try {
  const page = await browser.newPage();
  for (const size of [180, 192, 512]) {
    const png = await page.evaluate(({ size, emoji, background, fill }) => {
      // draw the emoji large on its own, then find the box of the pixels it really covers
      const big = Object.assign(document.createElement('canvas'), { width: 1400, height: 1400 });
      const g = big.getContext('2d', { willReadFrequently: true });
      g.font = '1000px "Segoe UI Emoji", "Apple Color Emoji", "Noto Color Emoji"';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(emoji, 700, 700);
      const { data } = g.getImageData(0, 0, 1400, 1400);
      let left = 1400, top = 1400, right = 0, bottom = 0;
      for (let y = 0; y < 1400; y++) {
        for (let x = 0; x < 1400; x++) {
          if (data[(y * 1400 + x) * 4 + 3] > 8) {
            left = Math.min(left, x); right = Math.max(right, x);
            top = Math.min(top, y); bottom = Math.max(bottom, y);
          }
        }
      }
      if (right <= left) throw new Error('no emoji font drew anything');
      const w = right - left + 1;
      const h = bottom - top + 1;

      const icon = Object.assign(document.createElement('canvas'), { width: size, height: size });
      const c = icon.getContext('2d');
      c.fillStyle = background;
      c.fillRect(0, 0, size, size);
      c.imageSmoothingQuality = 'high';
      const scale = (size * fill) / Math.max(w, h);
      c.drawImage(big, left, top, w, h, (size - w * scale) / 2, (size - h * scale) / 2, w * scale, h * scale);
      return icon.toDataURL('image/png');
    }, { size, emoji: EMOJI, background: BACKGROUND, fill: FILL });
    writeFileSync(fileURLToPath(new URL(`../docs/icons/icon-${size}.png`, import.meta.url)), Buffer.from(png.split(',')[1], 'base64'));
  }
  console.log('icons written to docs/icons');
} finally {
  await browser.close();
}
