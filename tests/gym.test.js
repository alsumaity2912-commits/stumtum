// The gym tab in a headless browser: sets, records, progression, cardio, weight, week.
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { startStack } from './stack/stack.js';
import { errorText, idle, launch, openDevice } from './stack/browser.js';
import { addDays, toDay, weekOf } from '../docs/js/core/dates.js';

let stack, browser;
before(async () => { stack = await startStack(); browser = await launch(); });
after(async () => { await browser?.close(); await stack?.close(); });

/** Signed in, showing the gym tab (Food hidden). */
async function openGym() {
  await stack.resetAccount();
  const token = await stack.token();
  await stack.api('/rest/v1/profile', { method: 'POST', token, body: { hidden_tab: 'food' } });
  const d = await openDevice(browser, stack);
  await d.page.getByRole('heading', { name: 'Gym' }).waitFor();
  return d;
}
const addSet = async (page, { exercise, weight, reps, sets }) => {
  if (exercise) await page.selectOption('#exercise', exercise);
  if (weight !== undefined) await page.fill('#set-weight', String(weight));
  await page.fill('#set-reps', String(reps));
  if (sets) await page.fill('#set-count', String(sets));
  await page.getByRole('button', { name: 'Add set' }).click();
  await idle(page);
};
const dayOf = (page, exercise) => page.locator(`#day-sets [data-exercise="${exercise}"]`);
const texts = (locator) => locator.allTextContents();

test('preset exercises, grouped upper and lower; own exercises can be added', async () => {
  const d = await openGym();
  assert.deepEqual(await texts(d.page.locator('#exercise option')),
    ['Bench press', 'Row', 'Overhead press', 'Pull-up', 'Squat', 'Deadlift', 'Leg press', 'Leg curl', 'Calf raise']);
  assert.deepEqual(await d.page.locator('#exercise optgroup').evaluateAll((g) => g.map((x) => x.label)), ['Upper', 'Lower']);

  await d.page.fill('#exercise-name', 'Lat pulldown');
  await d.page.getByRole('button', { name: 'Add exercise' }).click();
  await idle(d.page);
  assert.equal(await d.page.inputValue('#exercise'), 'Lat pulldown');
  assert.deepEqual(await d.page.locator('#exercise optgroup').evaluateAll((g) => g.map((x) => x.label)), ['Upper', 'Lower', 'Mine']);

  for (const bad of ['', 'bench PRESS', 'lat pulldown']) {
    await d.page.fill('#exercise-name', bad);
    await d.page.getByRole('button', { name: 'Add exercise' }).click();
    assert.equal(await errorText(d.page), 'that doesnt work!!!', JSON.stringify(bad));
    await d.page.locator('#error').evaluate((e) => { e.hidden = true; });
  }
  assert.equal((await stack.rows('exercises')).length, 1);
  await d.close();
});

test('a heavier set beats the record and is flagged; the records list follows', async () => {
  const d = await openGym();
  await addSet(d.page, { exercise: 'Bench press', weight: 60, reps: 6 });
  assert.equal(await d.page.locator('.pr').count(), 0); // the first set sets the record
  await addSet(d.page, { weight: 62.5, reps: 5 });
  const bench = dayOf(d.page, 'Bench press');
  assert.deepEqual(await texts(bench.locator('li .what')), ['60 kg × 6', '62.5 kg × 5PR']);
  assert.match(await d.page.locator('#records').textContent(), /Bench press.*62\.5 kg × 5/);
  assert.equal(await d.page.locator('#exercise-info .chip').first().textContent(), 'Best: 62.5 kg × 5');

  await addSet(d.page, { weight: 62.5, reps: 6 }); // same weight, more reps
  assert.equal(await bench.locator('.pr').count(), 2);
  await addSet(d.page, { weight: 60, reps: 8 }); // lighter: no flag
  assert.equal(await bench.locator('.pr').count(), 2);

  await bench.locator('li').nth(2).getByRole('button', { name: 'Remove' }).click();
  await idle(d.page);
  assert.equal(await bench.locator('li').count(), 3);
  assert.match(await d.page.locator('#records').textContent(), /62\.5 kg × 5/);
  await d.close();
});

test('8 reps on every set suggests +2.5 kg next session; one short set does not', async () => {
  const d = await openGym();
  const today = toDay();
  await addSet(d.page, { exercise: 'Squat', weight: 80, reps: 8, sets: 3 });
  assert.equal(await dayOf(d.page, 'Squat').locator('li').count(), 3);
  assert.equal(await dayOf(d.page, 'Squat').locator('.chip.next').textContent(), '+2.5 kg next session: 82.5 kg');
  assert.equal(await d.page.locator('#exercise-info .chip.next').textContent(), '+2.5 kg next session: 82.5 kg');

  await addSet(d.page, { weight: 80, reps: 7 });
  assert.equal(await d.page.locator('.chip.next').count(), 0);

  // next time: the weight box starts at the earned weight
  await d.page.selectOption('#exercise', 'Row');
  await d.page.fill('#gym-day', addDays(today, -7));
  await idle(d.page);
  await addSet(d.page, { weight: 40, reps: 8, sets: 2 });
  await d.page.fill('#gym-day', today);
  await idle(d.page);
  await d.page.selectOption('#exercise', 'Row');
  assert.equal(await d.page.inputValue('#set-weight'), '42.5');
  await d.close();
});

test('bad numbers are refused', async () => {
  const d = await openGym();
  for (const [weight, reps, sets] of [['', 8, 1], ['sixty', 8, 1], [60, 0, 1], [60, 8.5, 1], [60, 8, 50], [-5, 8, 1]]) {
    await d.page.fill('#set-weight', String(weight));
    await d.page.fill('#set-reps', String(reps));
    await d.page.fill('#set-count', String(sets));
    await d.page.getByRole('button', { name: 'Add set' }).click();
    assert.equal(await errorText(d.page), 'that doesnt work!!!', `${weight}/${reps}/${sets}`);
    await d.page.locator('#error').evaluate((e) => { e.hidden = true; });
  }
  await d.page.getByRole('button', { name: 'Save' }).first().click(); // cardio with nothing in it
  assert.equal(await errorText(d.page), 'that doesnt work!!!');
  assert.equal((await stack.rows('workout_sets')).length, 0);
  await d.close();
});

test('cardio and body weight by day; weekly summary from Monday to Sunday', async () => {
  const d = await openGym();
  const today = toDay();
  const { from } = weekOf(today);
  const lastSunday = addDays(from, -1);
  const token = await stack.token();
  await stack.api('/rest/v1/workout_sets', {
    method: 'POST', token, body: [
      { day: addDays(lastSunday, -2), exercise: 'Deadlift', reps: 6, weight_kg: 100, created_at: '2026-01-01T10:00:00Z' },
      { day: lastSunday, exercise: 'Deadlift', reps: 6, weight_kg: 102.5, created_at: '2026-01-02T10:00:00Z' },
      { day: from, exercise: 'Deadlift', reps: 6, weight_kg: 105, created_at: '2026-01-03T10:00:00Z' },
    ],
  });
  await d.page.reload();
  await idle(d.page);
  await addSet(d.page, { exercise: 'Row', weight: 40, reps: 6 });
  const monday = from === today ? 1 : 2; // today may itself be Monday
  assert.equal(await d.page.locator('#week-sessions').textContent(), String(monday));
  assert.equal(await d.page.locator('#week-sets').textContent(), '2');
  assert.equal(await d.page.locator('#week-prs').textContent(), '1'); // Monday's deadlift

  await d.page.fill('#steps', '8000');
  await d.page.fill('#burned', '350');
  await d.page.locator('form', { has: d.page.locator('#steps') }).getByRole('button', { name: 'Save' }).click();
  await idle(d.page);
  await d.page.fill('#body-weight', '79,4');
  await d.page.locator('form', { has: d.page.locator('#body-weight') }).getByRole('button', { name: 'Save' }).click();
  await idle(d.page);
  assert.deepEqual((await stack.rows('cardio')).map((c) => [c.day, c.steps, c.kcal]), [[today, 8000, 350]]);
  assert.deepEqual((await stack.rows('weights')).map((w) => [w.day, w.kg]), [[today, 79.4]]);

  // another day shows that day's entries
  await d.page.fill('#gym-day', lastSunday);
  await idle(d.page);
  assert.deepEqual(await texts(d.page.locator('#day-sets .what')), ['102.5 kg × 6PR']);
  assert.equal(await d.page.inputValue('#steps'), '');
  assert.equal(await d.page.locator('#week-sets').textContent(), '2'); // the week before has two sets too
  assert.equal(await d.page.locator('#week-prs').textContent(), '1');

  // the same body weight appears on the food tab
  await d.tab('Settings');
  await d.page.locator('#hide-tab').getByRole('button', { name: 'Gym' }).click();
  await idle(d.page);
  await d.tab('Food');
  assert.equal(await d.page.locator('#latest-weight').textContent(), 'Weight 79.4 kg');
  await d.close();
});
