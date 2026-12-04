// Draws the home-screen icons (violet "s" on the app's background) with headless Edge or Chrome.
//   npm run icons
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const svg = (size) => `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 100 100">
  <rect width="100" height="100" fill="#0F0A1A"/>
  <circle cx="50" cy="50" r="36" fill="#1B1330"/>
  <path d="M63 35c-3-4-8-6-13-6-8 0-13 4-13 10 0 14 27 7 27 22 0 6-6 10-14 10-6 0-11-2-14-7"
        fill="none" stroke="#8B5CF6" stroke-width="9" stroke-linecap="round"/>
</svg>`;

const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || 'msedge', headless: true });
try {
  for (const size of [180, 192, 512]) {
    const page = await browser.newPage({ viewport: { width: size, height: size } });
    await page.setContent(`<style>body{margin:0}</style>${svg(size)}`);
    await page.screenshot({ path: fileURLToPath(new URL(`../docs/icons/icon-${size}.png`, import.meta.url)), omitBackground: false });
    await page.close();
  }
  console.log('icons written to docs/icons');
} finally {
  await browser.close();
}
