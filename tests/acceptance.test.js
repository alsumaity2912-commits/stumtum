// The acceptance tests from the project brief, one test per line of the brief, run in
// headless browsers against the local stack with recorded USDA responses.
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { REAL, startStack, EMAIL, PASSWORD } from './stack/stack.js';
import { errorText, idle, launch, openDevice } from './stack/browser.js';
import { addDays, toDay } from '../docs/js/core/dates.js';

const SITE = fileURLToPath(new URL('../docs/', import.meta.url));
/** Every file of the website, as paths relative to docs/ with forward slashes. */
const siteFiles = (dir = '') => readdirSync(join(SITE, dir)).flatMap((name) => {
  const rel = dir ? `${dir}/${name}` : name;
  return statSync(join(SITE, rel)).isDirectory() ? siteFiles(rel) : [rel];
});
/** The files written for this app (not the copied library, not pictures). */
const ownFiles = () => siteFiles().filter((f) => !f.startsWith('vendor/') && !f.endsWith('.png'));

let stack, browser;
before(async () => { stack = await startStack(); browser = await launch(); });
after(async () => { await browser?.close(); await stack?.close(); });

const text = (page, selector) => page.locator(selector).textContent();
const click = async (page, name) => { await page.getByRole('button', { name, exact: true }).click(); await idle(page); };
const addFood = async (page, value) => { await page.fill('#food-text', value); await click(page, 'Add'); };
const hide = async (tab) => {
  const token = await stack.token();
  await stack.api('/rest/v1/profile?on_conflict=user_id', {
    method: 'POST', token, headers: { Prefer: 'resolution=merge-duplicates' },
    body: { user_id: (await stack.api('/auth/v1/user', { token })).data.id, hidden_tab: tab },
  });
};
const addSet = async (page, weight, reps, sets = 1) => {
  await page.fill('#set-weight', String(weight));
  await page.fill('#set-reps', String(reps));
  await page.fill('#set-count', String(sets));
  await click(page, 'Add set');
};

let twoEggsKcal = null;

test('1. "2 eggs" is logged as 2 x 50 g eggs with USDA data', async () => {
  await stack.resetAccount();
  const d = await openDevice(browser, stack);
  await addFood(d.page, '2 eggs');
  const [row] = await stack.rows('food_entries');
  assert.deepEqual([row.grams, row.source, row.source_id, row.food_name], [100, 'usda', '171287', 'Egg, whole, raw, fresh']);
  assert.equal(row.kcal, 143); // USDA: whole raw egg, 143 kcal per 100 g
  twoEggsKcal = Number(await text(d.page, '#kcal'));
  assert.equal(twoEggsKcal, 143);
  await d.close();
});

test('1. "2 eggs" adds about 100 kcal (as written in the brief)', {
  todo: 'USDA data gives 143 kcal for 2 x 50 g eggs. The expected number needs your decision: see FAILURE_LOG.md',
}, () => {
  assert.ok(Math.abs(twoEggsKcal - 100) <= 10, `"2 eggs" adds ${twoEggsKcal} kcal, not about 100`);
});

test('2. adding 250 ml water updates the daily total to 250 ml', async () => {
  await stack.resetAccount();
  const d = await openDevice(browser, stack);
  assert.equal(await text(d.page, '#water-total'), '0 ml');
  await click(d.page, '+250 ml');
  assert.equal(await text(d.page, '#water-total'), '250 ml');
  assert.deepEqual((await stack.rows('water_entries')).map((w) => [w.day, w.ml]), [[toDay(), 250]]);
  await d.close();
});

test('3. a bench press set heavier than the stored record beats it and is flagged', async () => {
  await stack.resetAccount();
  await hide('food');
  const token = await stack.token();
  await stack.api('/rest/v1/workout_sets', { method: 'POST', token, body: { day: addDays(toDay(), -3), exercise: 'Bench press', reps: 6, weight_kg: 60 } });
  const d = await openDevice(browser, stack);
  assert.match(await text(d.page, '#records'), /Bench press.*60 kg × 6/);
  await d.page.selectOption('#exercise', 'Bench press');
  await addSet(d.page, 62.5, 6);
  assert.equal(await d.page.locator('#day-sets li', { hasText: '62.5 kg × 6' }).locator('.pr').textContent(), 'PR');
  assert.match(await text(d.page, '#records'), /Bench press.*62\.5 kg × 6/);
  assert.equal(await text(d.page, '#week-prs'), '1');
  await d.close();
});

test('4. hitting 8 reps on every set suggests +2.5 kg next session', async () => {
  await stack.resetAccount();
  await hide('food');
  const d = await openDevice(browser, stack);
  await d.page.selectOption('#exercise', 'Bench press');
  await addSet(d.page, 60, 8, 3);
  assert.equal(await text(d.page, '#day-sets .chip.next'), '+2.5 kg next session: 62.5 kg');
  await d.close();
});

test('5. data written on one device appears on another after sign-in', async () => {
  await stack.resetAccount();
  const phone = await openDevice(browser, stack);
  await addFood(phone.page, '200 g chicken');
  await click(phone.page, '+500 ml');
  await phone.page.fill('#weight-kg', '82.4');
  await click(phone.page, 'Save');

  const laptop = await openDevice(browser, stack, { signIn: false });
  assert.equal(await laptop.page.locator('#food-log').count(), 0); // nothing before sign-in
  await laptop.signIn();
  assert.match(await text(laptop.page, '#food-log'), /200 g chicken.*330 kcal/s);
  assert.equal(await text(laptop.page, '#water-total'), '500 ml');
  assert.equal(await text(laptop.page, '#latest-weight'), 'Weight 82.4 kg');

  // and the other way, when the first device comes back to the foreground
  await click(laptop.page, '+250 ml');
  await phone.page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await idle(phone.page);
  assert.equal(await text(phone.page, '#water-total'), '750 ml');

  // gym data too
  for (const device of [phone, laptop]) await device.tab('Settings');
  await phone.page.locator('#hide-tab').getByRole('button', { name: 'Food' }).click();
  await idle(phone.page);
  await phone.tab('Gym');
  await phone.page.selectOption('#exercise', 'Deadlift');
  await addSet(phone.page, 100, 6);
  await phone.page.fill('#steps', '7000');
  await phone.page.locator('form', { has: phone.page.locator('#steps') }).getByRole('button', { name: 'Save' }).click();
  await idle(phone.page);
  await laptop.page.reload();
  await idle(laptop.page);
  await laptop.page.getByRole('heading', { name: 'Gym' }).waitFor();
  assert.match(await text(laptop.page, '#day-sets'), /Deadlift.*100 kg × 6/s);
  assert.equal(await laptop.page.inputValue('#steps'), '7000');
  await phone.close();
  await laptop.close();
});

test('6. sign-up is closed; a second account cannot be created', async () => {
  await stack.resetAccount();
  // the public sign-up endpoint refuses (sign-ups are switched off)
  const signup = await stack.api('/auth/v1/signup', { method: 'POST', body: { email: 'stranger@example.com', password: 'another password' } });
  assert.ok(signup.status >= 400, `sign-up answered ${signup.status}`);
  const settings = await stack.api('/auth/v1/settings');
  assert.equal(settings.data.disable_signup, true);
  // even the admin route cannot add a second account (the database refuses)
  const second = await stack.admin('', { method: 'POST', body: { email: 'second@example.com', password: 'another password', email_confirm: true } });
  assert.ok(second.status >= 400, `second account answered ${second.status}`);
  assert.equal((await stack.admin('')).data.users.length, 1);
  // the app has no way to sign up
  for (const file of ownFiles()) {
    assert.doesNotMatch(readFileSync(join(SITE, file), 'utf8'), /signUp|auth\/v1\/signup|create account|register/i, file);
  }
});

test('6. with sign-ups left switched on by mistake, the database still allows only one account', { skip: REAL && 'needs the stand-in' }, async () => {
  const open = await startStack({ signupEnabled: true });
  try {
    await open.resetAccount();
    const signup = await open.api('/auth/v1/signup', { method: 'POST', body: { email: 'stranger@example.com', password: 'another password' } });
    assert.ok(signup.status >= 400);
    assert.deepEqual((await open.admin('')).data.users.map((u) => u.email), [EMAIL]);
  } finally {
    await open.close();
  }
});

test('7. the USDA key appears in no browser-visible file or network request', async () => {
  await stack.resetAccount();
  const d = await openDevice(browser, stack);
  await addFood(d.page, '2 eggs, 200 g salmon');
  await d.page.locator('.pending').getByRole('button', { name: /^Fish, salmon, raw/ }).click();
  await idle(d.page);
  await addFood(d.page, '100 g almarai laban');
  await d.page.reload();
  await idle(d.page);

  // the key really was in use, server side only
  if (!REAL) {
    const usda = stack.upstream.state.requests.filter((r) => r.path.startsWith('/fdc/'));
    assert.ok(usda.length >= 3 && usda.every((r) => r.headers['x-api-key'] === stack.usdaKey));
  }
  // nothing the browser sent or received contains it
  assert.ok(d.traffic.length > 20, 'traffic was recorded');
  assert.ok(d.traffic.some((t) => t.url.includes('/functions/v1/food')), 'lookups happened');
  for (const t of d.traffic) {
    for (const part of [t.url, t.headers, t.body]) assert.ok(!part.includes(stack.usdaKey), `key seen in ${t.url}`);
  }
  // the browser only ever talks to the app's own site and the project
  const hosts = new Set(d.traffic.map((t) => new URL(t.url).origin));
  assert.deepEqual([...hosts].sort(), [new URL(stack.appUrl).origin, new URL(stack.url).origin].sort());
  // nor does any file of the website, and the app never names the USDA service
  for (const file of siteFiles()) {
    const content = readFileSync(join(SITE, file), 'latin1');
    assert.ok(!content.includes(stack.usdaKey), file);
    assert.doesNotMatch(content, /api\.nal\.usda\.gov|USDA_API_KEY\s*[:=]|X-Api-Key/i, file);
  }
  await d.close();
});

// ---------------------------------------------------------------- rules from the brief

test('every error shown is exactly "that doesnt work!!!" (also when the network is gone)', async () => {
  await stack.resetAccount();
  const d = await openDevice(browser, stack);
  await d.context.route(`${stack.url}/**`, (route) => route.abort());
  await d.page.getByRole('button', { name: '+250 ml' }).click();
  assert.equal(await errorText(d.page), 'that doesnt work!!!');
  await d.page.locator('#error').evaluate((e) => { e.hidden = true; });
  await d.page.fill('#food-text', '2 eggs');
  await d.page.getByRole('button', { name: 'Add' }).click();
  assert.equal(await errorText(d.page), 'that doesnt work!!!');
  assert.equal(await d.page.inputValue('#food-text'), '2 eggs'); // kept for another try
  await d.context.close();
});

test('the app never mentions help, versions, assistants or exports', async () => {
  for (const file of ownFiles()) {
    const content = readFileSync(join(SITE, file), 'utf8');
    assert.doesNotMatch(content, /claude|anthropic|artificial intelligence|\bFAQ\b|\bcsv\b|delete all/i, file);
    assert.doesNotMatch(content, /\bAI\b/, file);
    assert.doesNotMatch(content, /placeholder\s*[=:]|title\s*[=:]\s*['"]/i, file);
  }
  await stack.resetAccount();
  const d = await openDevice(browser, stack);
  for (const tab of ['Food', 'Settings']) {
    await d.tab(tab);
    assert.doesNotMatch(await d.page.locator('body').innerText(), /version|v\d+\.\d+|help|about/i, tab);
  }
  await d.close();
});
