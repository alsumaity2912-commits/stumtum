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
const addButton = (page) => page.locator('#add-food').getByRole('button', { name: 'Add' });
const addFood = async (page, value) => {
  await page.fill('#food-text', value);
  await addButton(page).click();
  await idle(page);
};
const logLines = (page) => page.locator('#food-log > li').count();
const hideError = (page) => page.locator('#error').evaluate((e) => { e.hidden = true; });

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

  await addButton(d.page).click(); // empty box
  assert.equal(await errorText(d.page), 'that doesnt work!!!');
  assert.equal((await stack.rows('food_entries')).length, 0);
  await d.close();
});

test('your own food and calories: logged as typed, with no lookup and no list', async () => {
  await stack.resetAccount();
  const d = await openDevice(browser, stack);
  await d.page.fill('#food-kcal', '450');
  await addFood(d.page, 'chicken shawarma');
  assert.equal(await d.page.locator('.pending').count(), 0);
  assert.equal(await text(d.page, '#kcal'), '450');
  // only your words and your calories: no made-up weight or macros
  assert.equal(await d.page.locator('#food-log .what').textContent(), 'chicken shawarma');
  assert.equal(await d.page.locator('#food-log .amount').textContent(), '450 kcal');
  assert.equal(await d.page.inputValue('#food-text'), '');
  assert.equal(await d.page.inputValue('#food-kcal'), '');

  // a food the list knows is still yours when you give the calories (a comma works too)
  await d.page.fill('#food-kcal', '120,4');
  await addFood(d.page, '2 eggs');
  assert.equal(await text(d.page, '#kcal'), '570');
  assert.equal(await text(d.page, '#protein'), '0 g');
  assert.deepEqual((await stack.rows('food_entries', '&order=created_at')).map((r) => [r.label, r.source, r.grams, r.kcal]),
    [['chicken shawarma', 'own', null, 450], ['2 eggs', 'own', null, 120.4]]);
  assert.equal(d.traffic.filter((t) => t.url.includes('/functions/v1/food')).length, 0, 'nothing was looked up');

  // calories that are not a number, or no food: nothing saved, what you typed stays
  for (const [food, kcal] of [['burger', 'lots'], ['burger', '-5'], ['burger', '20000'], ['', '100']]) {
    await d.page.fill('#food-text', food);
    await d.page.fill('#food-kcal', kcal);
    await addButton(d.page).click();
    assert.equal(await errorText(d.page), 'that doesnt work!!!', `${food} / ${kcal}`);
    await hideError(d.page);
    assert.equal(await d.page.inputValue('#food-kcal'), kcal);
  }
  assert.equal((await stack.rows('food_entries')).length, 2);

  await d.page.locator('#food-log > li').first().getByRole('button', { name: 'Remove' }).click();
  await idle(d.page);
  assert.equal(await text(d.page, '#kcal'), '120');
  await d.close();
});

test('the list is never forced: a waiting item takes your own calories instead', async () => {
  await stack.resetAccount();
  const d = await openDevice(browser, stack);
  const card = d.page.locator('.pending');
  const own = card.getByRole('button', { name: 'Add', exact: true });

  await addFood(d.page, '200 g salmon'); // a list is offered, but not needed
  await own.click(); // no calories typed
  assert.equal(await errorText(d.page), 'that doesnt work!!!');
  await hideError(d.page);
  await card.locator('.pick-kcal').fill('300');
  await own.click();
  await idle(d.page);
  assert.equal(await card.count(), 0);
  assert.equal(await text(d.page, '#kcal'), '300');

  // also when the search finds nothing at all
  await addFood(d.page, 'zzzqx');
  await card.locator('.pick-kcal').fill('80');
  await own.click();
  await idle(d.page);
  assert.equal(await card.count(), 0);
  assert.deepEqual((await stack.rows('food_entries', '&order=created_at')).map((r) => [r.label, r.source, r.grams, r.kcal]),
    [['200 g salmon', 'own', null, 300], ['zzzqx', 'own', null, 80]]);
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

test('a saved weight can be changed or removed, so mistakes can be fixed', async () => {
  await stack.resetAccount();
  const today = toDay();
  const lastYear = addDays(today, -400);
  const token = await stack.token();
  await stack.api('/rest/v1/weights', {
    method: 'POST', token, body: [
      { day: today, kg: 150 }, // typed wrong
      ...[1, 2, 3, 4, 5].map((n) => ({ day: addDays(today, -n), kg: 80 + n })),
      { day: lastYear, kg: 70 },
    ],
  });
  const d = await openDevice(browser, stack);
  const rows = d.page.locator('#weight-list > li');
  const amounts = () => d.page.locator('#weight-list .amount').allTextContents();
  assert.deepEqual(await amounts(), ['150 kg', '81 kg', '82 kg', '83 kg', '84 kg']); // newest first, five of seven

  await d.page.getByRole('button', { name: 'Show all' }).click();
  assert.equal(await rows.count(), 7);
  assert.ok((await rows.last().textContent()).includes(lastYear.slice(0, 4)), 'another year is written out');
  await d.page.getByRole('button', { name: 'Show less' }).click();
  assert.equal(await rows.count(), 5);

  await rows.first().getByRole('button', { name: 'Change' }).click();
  const box = rows.first().getByLabel('Weight (kg)');
  assert.equal(await box.inputValue(), '150');
  await box.fill('8000');
  await rows.first().getByRole('button', { name: 'Save' }).click();
  assert.equal(await errorText(d.page), 'that doesnt work!!!');
  await hideError(d.page);
  await box.fill('80,5');
  await box.press('Enter');
  await idle(d.page);
  assert.equal((await amounts())[0], '80.5 kg');
  assert.equal(await text(d.page, '#latest-weight'), 'Weight 80.5 kg');
  assert.deepEqual((await stack.rows('weights', `&day=eq.${today}`)).map((r) => r.kg), [80.5]);

  await rows.nth(1).getByRole('button', { name: 'Remove' }).click();
  await idle(d.page);
  assert.equal((await amounts())[1], '82 kg');
  assert.equal((await stack.rows('weights', `&day=eq.${addDays(today, -1)}`)).length, 0);
  assert.equal((await stack.rows('weights')).length, 6); // only that one went
  await d.close();
});

test('the date under Body weight shows in full on narrow phones', async () => {
  await stack.resetAccount();
  const d = await openDevice(browser, stack);
  for (const width of [320, 360, 375, 390, 430]) {
    await d.page.setViewportSize({ width, height: 844 });
    const box = await d.page.locator('#weight-day').evaluate((e) => {
      const { width: has, left } = e.getBoundingClientRect();
      const formLeft = e.form.getBoundingClientRect().left;
      e.style.width = 'max-content';
      e.style.minWidth = '0';
      const needs = e.getBoundingClientRect().width; // what this browser needs for the whole date
      e.style.width = '';
      e.style.minWidth = '';
      return { has, needs, indent: left - formLeft, wide: document.documentElement.scrollWidth - window.innerWidth };
    });
    assert.ok(box.has >= box.needs, `cut off at ${width}px: ${box.has}px of ${box.needs}px`);
    assert.equal(box.indent, 0, `at ${width}px the box is not under its "Date" label`);
    assert.ok(box.wide <= 0, `at ${width}px the page is ${box.wide}px wider than the screen`);
  }
  await d.close();
});
