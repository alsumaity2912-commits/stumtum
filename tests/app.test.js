// The app in a headless browser, against the local stack.
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { startStack } from './stack/stack.js';
import { errorText, idle, launch, openDevice } from './stack/browser.js';
import { toDay } from '../docs/js/core/dates.js';

let stack, browser;
before(async () => { stack = await startStack(); browser = await launch(); });
after(async () => { await browser?.close(); await stack?.close(); });

const navNames = (page) => page.locator('#tabs button').allTextContents();

test('sign-in: only email and password; a wrong password shows the one error message', async () => {
  await stack.resetAccount();
  const d = await openDevice(browser, stack, { signIn: false });
  assert.equal(await d.page.locator('input').count(), 2);
  assert.deepEqual(await d.page.locator('button').allTextContents(), ['Sign in']);
  assert.equal(await d.page.locator('a').count(), 0);

  await d.page.getByRole('button', { name: 'Sign in' }).click(); // nothing typed
  assert.equal(await errorText(d.page), 'that doesnt work!!!');
  await d.page.fill('#email', 'me@example.com');
  await d.page.fill('#password', 'wrong');
  await d.page.getByRole('button', { name: 'Sign in' }).click();
  await idle(d.page);
  assert.equal(await errorText(d.page), 'that doesnt work!!!');

  await d.signIn();
  assert.deepEqual(await navNames(d.page), ['Food', 'Settings']);
  await d.page.reload(); // stays signed in
  await d.page.locator('#tabs').waitFor();
  await d.close();
});

test('no hints, placeholders or tooltips anywhere', async () => {
  await stack.resetAccount();
  const d = await openDevice(browser, stack);
  for (const tab of ['Settings', 'Food']) {
    await d.tab(tab);
    assert.equal(await d.page.locator('[placeholder], [title], [data-tooltip]').count(), 0, tab);
  }
  await d.close();
});

test('settings: hide a tab; the app then opens on the other one, on every device', async () => {
  await stack.resetAccount();
  const phone = await openDevice(browser, stack);
  assert.deepEqual(await navNames(phone.page), ['Food', 'Settings']); // Food is the default
  await phone.tab('Settings');
  await phone.page.locator('#hide-tab').getByRole('button', { name: 'Food' }).click();
  await idle(phone.page);
  assert.deepEqual(await navNames(phone.page), ['Gym', 'Settings']);
  await phone.page.reload();
  await phone.page.getByRole('heading', { name: 'Gym' }).waitFor();

  const laptop = await openDevice(browser, stack);
  await laptop.page.getByRole('heading', { name: 'Gym' }).waitFor();
  assert.deepEqual(await navNames(laptop.page), ['Gym', 'Settings']);

  // changeable anytime
  await laptop.tab('Settings');
  await laptop.page.locator('#hide-tab').getByRole('button', { name: 'Gym' }).click();
  await idle(laptop.page);
  assert.deepEqual(await navNames(laptop.page), ['Food', 'Settings']);
  await phone.close();
  await laptop.close();
});

test('settings: calorie goal from Mifflin-St Jeor, editable; bad numbers are refused', async () => {
  await stack.resetAccount();
  const token = await stack.token();
  await stack.api('/rest/v1/weights', { method: 'POST', token, body: { day: toDay(), kg: 80 } });
  const d = await openDevice(browser, stack);
  await d.tab('Settings');
  await d.page.fill('#height', '180');
  await d.page.fill('#age', '30');
  await d.page.fill('#loss', '0,5'); // a comma works too
  await d.page.getByRole('button', { name: 'Save' }).click();
  await idle(d.page);
  assert.equal(await d.page.locator('#calculated').textContent(), 'Calculated: 1898 kcal');

  await d.page.fill('#target', '2000');
  await d.page.getByRole('button', { name: 'Save' }).click();
  await idle(d.page);
  let [saved] = await stack.rows('profile');
  assert.deepEqual([saved.height_cm, saved.age_years, saved.loss_kg_per_week, saved.calorie_target], [180, 30, 0.5, 2000]);

  for (const [field, bad] of [['#height', '5'], ['#age', 'ten'], ['#loss', '3'], ['#target', '200']]) {
    const before = await d.page.inputValue(field);
    await d.page.fill(field, bad);
    await d.page.getByRole('button', { name: 'Save' }).click();
    assert.equal(await errorText(d.page), 'that doesnt work!!!', field);
    await d.page.fill(field, before);
  }
  [saved] = await stack.rows('profile');
  assert.equal(saved.calorie_target, 2000); // nothing bad was saved

  await d.page.fill('#target', ''); // back to the calculated one
  await d.page.getByRole('button', { name: 'Save' }).click();
  await idle(d.page);
  [saved] = await stack.rows('profile');
  assert.equal(saved.calorie_target, null);

  await d.page.getByRole('button', { name: 'Sign out' }).click();
  await d.page.getByRole('button', { name: 'Sign in' }).waitFor();
  assert.equal(await d.page.locator('#tabs').isVisible(), false);
  await d.close();
});
