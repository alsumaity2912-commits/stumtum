import test from 'node:test';
import assert from 'node:assert/strict';
import { bmrMale, calorieGoal, scaleFood, totals } from '../../docs/js/core/nutrition.js';
import { addDays, daysBetween, isDay, shortDay, toDay, weekOf } from '../../docs/js/core/dates.js';
import { beats, groupByExercise, startingWeight, suggestion, weekSummary, withRecords } from '../../docs/js/core/training.js';
import { chartSeries, sevenDayAverage } from '../../docs/js/core/weight.js';

let n = 0;
const set = (day, weight_kg, reps, exercise = 'Bench press') =>
  ({ id: `s${++n}`, day, exercise, weight_kg, reps, created_at: `${day}T10:00:${String(n).padStart(2, '0')}Z` });

test('food values scale from per 100 g', () => {
  const egg = { kcal: 143, protein: 12.6, carbs: 0.72, fat: 9.51 };
  assert.deepEqual(scaleFood(egg, 100), { grams: 100, kcal: 143, protein_g: 12.6, carbs_g: 0.7, fat_g: 9.5 });
  assert.equal(scaleFood(egg, 50).kcal, 71.5);
  assert.deepEqual(totals([scaleFood(egg, 100), scaleFood(egg, 50)]).kcal, 214.5);
  assert.deepEqual(totals([]), { kcal: 0, protein_g: 0, carbs_g: 0, fat_g: 0 });
});

test('calorie goal: Mifflin-St Jeor, male, lightly active, minus the chosen weekly loss', () => {
  // 10*80 + 6.25*180 - 5*30 + 5 = 1780
  assert.equal(bmrMale({ weightKg: 80, heightCm: 180, age: 30 }), 1780);
  const base = { weightKg: 80, heightCm: 180, age: 30 };
  assert.deepEqual(calorieGoal(base), { calculated: 2448, target: 2448 }); // 1780 * 1.375
  assert.equal(calorieGoal({ ...base, lossKgPerWeek: 0.5 }).calculated, 1898); // minus 550 a day
  assert.equal(calorieGoal({ ...base, lossKgPerWeek: 1 }).calculated, 1500); // held at the floor
  assert.deepEqual(calorieGoal({ ...base, lossKgPerWeek: 0.5, override: 2000 }), { calculated: 1898, target: 2000 });
  assert.deepEqual(calorieGoal({ weightKg: null, heightCm: 180, age: 30 }), { calculated: null, target: null });
  assert.deepEqual(calorieGoal({ override: 1800 }), { calculated: null, target: 1800 });
});

test('days and weeks (Monday to Sunday)', () => {
  assert.equal(toDay(new Date(2026, 11, 4, 23, 30)), '2026-12-04');
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(addDays('2028-03-01', -1), '2028-02-29');
  assert.equal(daysBetween('2026-12-01', '2026-12-08'), 7);
  assert.deepEqual(weekOf('2026-12-04'), { from: '2026-11-30', to: '2026-12-06' }); // a Friday
  assert.deepEqual(weekOf('2026-12-06'), { from: '2026-11-30', to: '2026-12-06' }); // Sunday ends it
  assert.deepEqual(weekOf('2026-12-07'), { from: '2026-12-07', to: '2026-12-13' });
  assert.equal(isDay('2026-02-30'), false);
  assert.equal(isDay('2026-12-04'), true);
  assert.equal(shortDay('2026-12-04'), 'Fri 4 Dec');
});

test('records: heavier, or equally heavy with more reps', () => {
  assert.equal(beats({ weight_kg: 62.5, reps: 3 }, { weight_kg: 60, reps: 8 }), true);
  assert.equal(beats({ weight_kg: 60, reps: 9 }, { weight_kg: 60, reps: 8 }), true);
  assert.equal(beats({ weight_kg: 60, reps: 8 }, { weight_kg: 60, reps: 8 }), false);
  assert.equal(beats({ weight_kg: 57.5, reps: 20 }, { weight_kg: 60, reps: 1 }), false);
});

test('a set is flagged when it beats the standing record, never the first one', () => {
  const sets = [
    set('2026-12-01', 60, 6),
    set('2026-12-01', 60, 6),
    set('2026-12-03', 62.5, 5),
    set('2026-12-03', 60, 8),
    set('2026-12-04', 62.5, 6),
    set('2026-12-04', 0, 8, 'Pull-up'),
    set('2026-12-04', 0, 9, 'Pull-up'),
  ];
  const { sets: flagged, records } = withRecords([...sets].reverse());
  assert.deepEqual(flagged.map((s) => s.pr), [false, false, true, false, true, false, true]);
  assert.deepEqual([records.get('Bench press').weight_kg, records.get('Bench press').reps], [62.5, 6]);
  assert.equal(records.get('Pull-up').reps, 9);
});

test('+2.5 kg only when every set of the last session reached 8 reps', () => {
  const all8 = [set('2026-12-01', 60, 8), set('2026-12-01', 60, 8), set('2026-12-01', 60, 8)];
  assert.deepEqual(suggestion(all8, 'Bench press'), { day: '2026-12-01', weight: 62.5 });
  assert.equal(suggestion([...all8, set('2026-12-01', 60, 7)], 'Bench press'), null);
  assert.equal(suggestion(all8, 'Squat'), null);
  // a later session that fell short replaces the earlier success
  assert.equal(suggestion([...all8, set('2026-12-03', 62.5, 6)], 'Bench press'), null);
  // works for every exercise, using the session's top weight
  const ramp = [set('2026-12-02', 100, 10, 'Squat'), set('2026-12-02', 110, 8, 'Squat')];
  assert.equal(suggestion(ramp, 'Squat').weight, 112.5);
});

test('the weight box starts from the right number', () => {
  const sets = [set('2026-12-01', 60, 8), set('2026-12-01', 60, 8)];
  assert.equal(startingWeight(sets, 'Bench press', '2026-12-03'), 62.5); // earned
  assert.equal(startingWeight(sets, 'Bench press', '2026-12-01'), 60); // same session
  assert.equal(startingWeight([set('2026-12-01', 60, 6)], 'Bench press', '2026-12-03'), 60); // not earned
  assert.equal(startingWeight(sets, 'Row', '2026-12-03'), null);
});

test('week summary counts sessions, sets and records beaten from Monday to Sunday', () => {
  const { sets } = withRecords([
    set('2026-11-29', 60, 6), // Sunday before
    set('2026-11-30', 62.5, 6), // Monday: record
    set('2026-11-30', 62.5, 6),
    set('2026-12-02', 65, 5), // record
    set('2026-12-06', 40, 8, 'Row'),
    set('2026-12-07', 70, 5), // next week
  ]);
  assert.deepEqual(weekSummary(sets, '2026-12-04'), { from: '2026-11-30', to: '2026-12-06', sessions: 3, sets: 4, prs: 2 });
  assert.deepEqual(weekSummary(sets, '2026-12-20'), { from: '2026-12-14', to: '2026-12-20', sessions: 0, sets: 0, prs: 0 });
});

test('sets of a day are grouped by exercise in the order done', () => {
  const a = set('2026-12-01', 60, 6);
  const b = set('2026-12-01', 40, 8, 'Row');
  const c = set('2026-12-01', 60, 6);
  assert.deepEqual(groupByExercise([c, b, a]).map((g) => [g.exercise, g.sets.length]), [['Bench press', 2], ['Row', 1]]);
});

test('weight chart: last 90 days and 7-day averages', () => {
  const weights = [
    { day: '2026-09-05', kg: 90 }, // 90 days before 2026-12-04 is 2026-09-06: out
    { day: '2026-09-06', kg: 88 },
    { day: '2026-11-27', kg: 82 }, // outside the 7 days ending 2026-12-04
    { day: '2026-11-28', kg: 81 },
    { day: '2026-12-04', kg: 80 },
  ];
  assert.equal(sevenDayAverage(weights, '2026-12-04'), 80.5);
  assert.equal(sevenDayAverage(weights, '2026-10-30'), null);
  const series = chartSeries(weights, '2026-12-04');
  assert.deepEqual(series.map((p) => p.day), ['2026-09-06', '2026-11-27', '2026-11-28', '2026-12-04']);
  assert.equal(series[0].average, 89); // includes the day just before the window
  assert.equal(series[2].average, 81.5);
});
