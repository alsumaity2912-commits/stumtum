// The food tab in a headless browser: free text, picking, totals, water, weight.
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { startStack } from './stack/stack.js';
import { errorText, idle, launch, openDevice } from './stack/browser.js';
import { addDays, toDay } from '../docs/js/core/dates.js';

let stack, browser;
before(async () => { stack = await startStack(); browser = await launch(); });
after(async () => { await browser?.close(); await stack?.close(); });

const text = (page, selector) => page.locator(selector).textContent();
const addFood = async (page, value) => {
  await page.fill('#food-text', value);
  await page.getByRole('button', { name: 'Add' }).click();
  await idle(page);
};
const logLines = (page) => page.locator('#food-log > li').count();

test('free text: listed foods are logged with USDA values and today\'s totals', async () => {
  await stack.resetAccount();
  const d = await openDevice(browser, stack);
  assert.equal(await text(d.page, '#kcal'), '0');
  assert.equal(await d.page.locator('#food-log').isVisible(), false); // no empty-state text

  await addFood(d.page, '2 eggs, 1 slice toast, 200 g chicken.');
  assert.equal(await logLines(d.page), 3);
  assert.equal(await d.page.locator('.pending').count(), 0);
  // 100 g egg 143 + 30 g toast 87 + 200 g chicken 330
  assert.equal(await text(d.page, '#kcal'), '560');
  assert.equal(await text(d.page, '#protein'), '77.3 g');
  assert.equal(await text(d.page, '#carbs'), '17 g'); // 0.7 + 16.3, each entry kept to 0.1 g
  assert.equal(await text(d.page, '#fat'), '17.8 g');
  assert.equal(await d.page.inputValue('#food-text'), '');
  assert.deepEqual(await d.page.locator('#food-log .what').evaluateAll((els) => els.map((e) => e.firstChild.textContent)),
    ['2 eggs', '1 slice toast', '200 g chicken']);

  await d.page.locator('#food-log > li').nth(1).getByRole('button', { name: 'Remove' }).click();
  await idle(d.page);
  assert.equal(await logLines(d.page), 2);
  assert.equal(await text(d.page, '#kcal'), '473');
  await d.close();
});

test('unlisted foods are offered to pick or search', async () => {
  await stack.resetAccount();
  const d = await openDevice(browser, stack);

  // a food that is not on the list: searched, the amount already filled in
  await addFood(d.page, '200 g salmon');
  const salmon = d.page.locator('.pending');
  assert.equal(await salmon.locator('.pick-grams').inputValue(), '200');
  await salmon.getByRole('button', { name: /^Fish, salmon, raw/ }).click();
  await idle(d.page);
  assert.equal(await d.page.locator('.pending').count(), 0);
  assert.equal(await text(d.page, '#kcal'), '376');

  // listed food, unknown weight: needs grams before it can be added
  await addFood(d.page, '1 banana');
  const banana = d.page.locator('.pending');
  await d.tab('Settings'); // waiting items survive a look at another tab
  await d.tab('Food');
  await banana.getByRole('button', { name: /^Bananas, raw/ }).click();
  assert.equal(await errorText(d.page), 'that doesnt work!!!');
  assert.equal(await logLines(d.page), 1);
  await banana.locator('.pick-grams').fill('118');
  await banana.getByRole('button', { name: /^Bananas, raw/ }).click();
  await idle(d.page);
  assert.equal(await logLines(d.page), 2);
  assert.equal(await text(d.page, '#kcal'), '481'); // + 105

  // a packaged product USDA does not have: Open Food Facts
  await addFood(d.page, 'almarai laban');
  const laban = d.page.locator('.pending');
  await laban.locator('.pick-grams').fill('250');
  await laban.getByRole('button', { name: /^Almarai fresh laban full fat.*Open Food Facts/ }).click();
  await idle(d.page);
  const rows = await stack.rows('food_entries', '&order=created_at');
  assert.deepEqual(rows.map((r) => [r.label, r.source, r.grams]), [
    ['200 g salmon', 'usda', 200], ['1 banana', 'usda', 118], ['almarai laban', 'off', 250]]);
  await d.close();
});

test('nothing found shows the one error message; a pending item can be dropped', async () => {
  await stack.resetAccount();
  const d = await openDevice(browser, stack);
  await addFood(d.page, '100 g zzzqx');
  assert.equal(await errorText(d.page), 'that doesnt work!!!');
  assert.equal(await d.page.locator('.pending').count(), 1);
  await d.page.locator('.pending').getByRole('button', { name: 'Remove' }).click();
  assert.equal(await d.page.locator('.pending').count(), 0);

  await d.page.getByRole('button', { name: 'Add' }).click(); // empty box
  assert.equal(await errorText(d.page), 'that doesnt work!!!');
  assert.equal((await stack.rows('food_entries')).length, 0);
  await d.close();
});

test('water: quick-add, total against 2000 ml, undo', async () => {
  await stack.resetAccount();
  const d = await openDevice(browser, stack);
  assert.equal(await text(d.page, '#water-total'), '0 ml');
  for (const [button, total] of [['+250 ml', '250 ml'], ['+500 ml', '750 ml'], ['Undo', '250 ml']]) {
    await d.page.getByRole('button', { name: button }).click();
    await idle(d.page);
    assert.equal(await text(d.page, '#water-total'), total, button);
  }
  assert.match(await d.page.locator('#water-total').locator('..').textContent(), /\/ 2000 ml$/);

  // two quick taps count twice, even while the first is still being saved
  await d.page.getByRole('button', { name: '+250 ml' }).dblclick();
  await idle(d.page);
  assert.equal(await text(d.page, '#water-total'), '750 ml');
  await d.close();
});

test('body weight by date, 90-day chart and 7-day average; the calorie target in the totals', async () => {
  await stack.resetAccount();
  const today = toDay();
  const token = await stack.token();
  await stack.api('/rest/v1/weights', { method: 'POST', token, body: [{ day: addDays(today, -120), kg: 95 }, { day: addDays(today, -40), kg: 84 }] });
  await stack.api('/rest/v1/profile', { method: 'POST', token, body: { height_cm: 180, age_years: 30, loss_kg_per_week: 0.5 } });
  const d = await openDevice(browser, stack);
  assert.equal(await d.page.locator('#weight-chart svg').count(), 1);
  assert.equal(await text(d.page, '#latest-weight'), 'Weight 84 kg');
  assert.equal(await text(d.page, '#avg7'), '7-day average'); // nothing in the last 7 days

  await d.page.fill('#weight-day', addDays(today, -3));
  await d.page.fill('#weight-kg', '81');
  await d.page.getByRole('button', { name: 'Save' }).click();
  await idle(d.page);
  await d.page.fill('#weight-day', today);
  await d.page.fill('#weight-kg', '80,2');
  await d.page.getByRole('button', { name: 'Save' }).click();
  await idle(d.page);
  assert.equal(await text(d.page, '#latest-weight'), 'Weight 80.2 kg');
  assert.equal(await text(d.page, '#avg7'), '7-day average 80.6 kg');
  // 3 points in the last 90 days (the 120-day-old one is left out), each with a dot
  assert.equal(await d.page.locator('#weight-chart circle.dot.weight').count(), 3);
  assert.equal(await d.page.locator('#weight-chart path.line').count(), 2);
  assert.equal(await text(d.page, '#goal'), ' / 1900 kcal'); // 80.2 kg, 180 cm, 30, -0.5 kg/week

  await d.page.fill('#weight-kg', '8000');
  await d.page.getByRole('button', { name: 'Save' }).click();
  assert.equal(await errorText(d.page), 'that doesnt work!!!');

  // no empty space to scroll into below the page, and nothing wider than the phone
  const size = await d.page.evaluate(() => ({
    scroll: document.documentElement.scrollHeight,
    main: Math.ceil(document.querySelector('main').getBoundingClientRect().bottom + window.scrollY),
    wide: document.documentElement.scrollWidth - window.innerWidth,
  }));
  assert.ok(size.scroll <= Math.max(size.main, 844) + 1, `page ${size.scroll}px tall for ${size.main}px of content`);
  assert.ok(size.wide <= 0, `page is ${size.wide}px wider than the screen`);

  // saving again for the same day replaces it
  await d.page.fill('#weight-kg', '80');
  await d.page.getByRole('button', { name: 'Save' }).click();
  await idle(d.page);
  const rows = await stack.rows('weights', `&day=eq.${today}`);
  assert.deepEqual(rows.map((r) => r.kg), [80]);
  await d.close();
});
