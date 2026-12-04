// Headless browser "devices" (no window ever appears). Each has its own storage, like a
// separate phone or computer. Edge by default; set BROWSER_CHANNEL=chrome elsewhere.
import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';
import { EMAIL, PASSWORD } from './stack.js';

export const launch = () => chromium.launch({ channel: process.env.BROWSER_CHANNEL || 'msedge', headless: true });

/** An iPhone-sized page on the app. `traffic` records every request and reply it makes. */
export async function openDevice(browser, stack, { signIn = true } = {}) {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: 'en-GB',
  });
  const page = await context.newPage();
  page.setDefaultTimeout(15_000);
  const traffic = [];
  const crashes = [];
  const inFlight = new Set();
  pending.set(page, inFlight);
  page.on('pageerror', (e) => crashes.push(e.message));
  // anything the page's Content-Security-Policy blocks is a bug too
  page.on('console', (m) => { if (/Content.Security.Policy/i.test(m.text())) crashes.push(m.text()); });
  context.on('request', (r) => inFlight.add(r));
  context.on('requestfinished', (r) => inFlight.delete(r));
  context.on('requestfailed', (r) => inFlight.delete(r));
  context.on('request', (r) => traffic.push({ url: r.url(), headers: JSON.stringify(r.headers()), body: r.postData() ?? '' }));
  context.on('response', async (r) => {
    try {
      traffic.push({ url: r.url(), headers: JSON.stringify(r.headers()), body: (await r.body()).toString('utf8') });
    } catch { /* no body (preflight, redirect) */ }
  });
  await page.goto(stack.appUrl);
  const device = {
    page,
    context,
    traffic,
    crashes,
    async signIn() {
      await page.fill('#email', EMAIL);
      await page.fill('#password', PASSWORD);
      await page.getByRole('button', { name: 'Sign in' }).click();
      await page.locator('#tabs').waitFor();
      await idle(page);
    },
    async tab(name) {
      await page.locator('#tabs').getByRole('button', { name }).click();
      await idle(page);
    },
    async close() {
      assert.deepEqual(crashes, [], 'the page threw an error');
      await context.close();
    },
  };
  if (signIn) await device.signIn();
  return device;
}

const pending = new WeakMap();

/** Wait until the app has had no request in flight for a moment. */
export async function idle(page, quiet = 300) {
  const inFlight = pending.get(page);
  const deadline = Date.now() + 15_000;
  let calmSince = Date.now();
  while (Date.now() - calmSince < quiet) {
    await page.waitForTimeout(30);
    if (inFlight.size) calmSince = Date.now();
    if (Date.now() > deadline) throw new Error('the app never went quiet');
  }
}

export const errorText = async (page) => {
  const box = page.locator('#error');
  await box.waitFor({ state: 'visible' });
  return box.textContent();
};
