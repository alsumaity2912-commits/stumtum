// Workouts by day: sets with records and progression, cardio, body weight, week summary.
import { cardio, exercises, weights, workouts } from '../api.js';
import { dayMonth, isDay, toDay } from '../core/dates.js';
import {
  PRESET_EXERCISES, WEIGHT_STEP_KG, groupByExercise, startingWeight, suggestion, weekSummary, withRecords,
} from '../core/training.js';
import { action, fill, fmt, form, h, numberInput, readNumber } from '../ui.js';

const kg = (n) => `${fmt(n, 2)} kg`;
const setText = (s) => `${kg(s.weight_kg)} × ${s.reps}`;
const nextText = (weight) => `+${WEIGHT_STEP_KG} kg next session: ${kg(weight)}`;

export function gymView() {
  let day = toDay();
  let today = day;
  let all = []; // every set, with .pr
  let records = new Map();
  let custom = [];
  let latest = 0;
  let cardioDirty = false;
  let weightDirty = false;

  // ------------------------------------------------------------- date
  const dayInput = h('input', {
    type: 'date',
    id: 'gym-day',
    'aria-label': 'Date',
    value: day,
    max: day,
    onchange: action(async () => {
      if (!isDay(dayInput.value) || dayInput.value > toDay()) {
        dayInput.value = day;
        throw new Error('bad day');
      }
      day = dayInput.value;
      cardioDirty = weightDirty = false;
      await refresh();
      drawExerciseInfo(true);
    }),
  });

  // ------------------------------------------------------------- adding sets
  const exercise = h('select', { id: 'exercise', onchange: () => drawExerciseInfo(true) });
  const info = h('div', { class: 'chips', id: 'exercise-info' });
  const weight = numberInput({ id: 'set-weight' });
  const reps = numberInput({ id: 'set-reps', inputmode: 'numeric' });
  const count = numberInput({ id: 'set-count', inputmode: 'numeric', value: '1' });
  const addButton = h('button', { type: 'submit' }, 'Add set');

  const setForm = form({
    class: 'card stack',
    onsubmit: action(async () => {
      const row = {
        day,
        exercise: exercise.value,
        weight_kg: readNumber(weight, { min: 0, max: 1000 }),
        reps: readNumber(reps, { min: 1, max: 1000, integer: true }),
      };
      const sets = readNumber(count, { min: 1, max: 20, integer: true });
      addButton.disabled = true;
      try {
        const now = Date.now();
        await workouts.add(Array.from({ length: sets }, (_, i) => ({ ...row, created_at: new Date(now + i).toISOString() })));
        count.value = '1';
        await refresh();
      } finally {
        addButton.disabled = false;
      }
    }),
  },
    h('label', { for: 'exercise' }, 'Exercise', exercise),
    info,
    h('div', { class: 'row' },
      h('label', { for: 'set-weight' }, 'Weight (kg)', weight),
      h('label', { for: 'set-reps' }, 'Reps', reps),
      h('label', { for: 'set-count' }, 'Sets', count)),
    addButton);

  const newName = h('input', { type: 'text', id: 'exercise-name', 'aria-label': 'New exercise', maxlength: '60', autocomplete: 'off' });
  const exerciseForm = form({
    class: 'card row',
    onsubmit: action(async () => {
      const name = newName.value.trim().replace(/\s+/g, ' ');
      const taken = allNames().some((n) => n.toLowerCase() === name.toLowerCase());
      if (!name || name.length > 60 || taken) throw new Error('bad exercise name');
      await exercises.add(name);
      newName.value = '';
      await refresh();
      exercise.value = name;
      drawExerciseInfo(true);
    }),
  }, newName, h('button', { type: 'submit' }, 'Add exercise'));

  const allNames = () => [...PRESET_EXERCISES.flatMap((g) => g.names), ...custom];

  function drawExerciseList() {
    const chosen = exercise.value;
    const groups = [...PRESET_EXERCISES, ...(custom.length ? [{ group: 'Mine', names: custom }] : [])];
    fill(exercise, groups.map((g) => h('optgroup', { label: g.group }, g.names.map((n) => h('option', { value: n }, n)))));
    if (chosen && allNames().includes(chosen)) exercise.value = chosen;
  }

  function drawExerciseInfo(refill) {
    const name = exercise.value;
    const best = records.get(name);
    const next = suggestion(all, name);
    fill(info,
      best && h('span', { class: 'chip' }, `Best: ${setText(best)}`),
      next && h('span', { class: 'chip next' }, nextText(next.weight)));
    if (refill) {
      const start = startingWeight(all, name, day);
      weight.value = start === null ? '' : fmt(start, 2);
    }
  }

  // ------------------------------------------------------------- the day
  const dayList = h('div', { id: 'day-sets' });

  function drawDay() {
    const todays = all.filter((s) => s.day === day);
    fill(dayList, groupByExercise(todays).map(({ exercise: name, sets }) => {
      const next = suggestion(all, name);
      return h('section', { class: 'card', 'data-exercise': name },
        h('p', { class: 'exercise-name' }, name),
        h('ul', { class: 'list' }, sets.map((s) => h('li', {},
          h('span', { class: 'what' }, setText(s), s.pr && h('span', { class: 'pr' }, 'PR')),
          h('button', {
            type: 'button',
            class: 'icon',
            'aria-label': 'Remove',
            onclick: action(async () => { await workouts.remove(s.id); await refresh(); }),
          }, '×')))),
        next && next.day === day && h('div', { class: 'chips' }, h('span', { class: 'chip next' }, nextText(next.weight))));
    }));
  }

  // ------------------------------------------------------------- cardio and body weight
  const steps = numberInput({ id: 'steps', inputmode: 'numeric' });
  const burned = numberInput({ id: 'burned', inputmode: 'numeric' });
  const cardioForm = form({
    class: 'card stack',
    oninput: () => { cardioDirty = true; },
    onsubmit: action(async () => {
      const values = {
        steps: readNumber(steps, { min: 0, max: 200000, integer: true, optional: true }),
        kcal: readNumber(burned, { min: 0, max: 20000, integer: true, optional: true }),
      };
      if (values.steps === null && values.kcal === null) throw new Error('nothing to save');
      await cardio.save(day, values);
      cardioDirty = false;
      await refresh();
    }),
  },
    h('h2', {}, 'Cardio'),
    h('div', { class: 'row' },
      h('label', { for: 'steps' }, 'Steps', steps),
      h('label', { for: 'burned' }, 'Calories burned', burned)),
    h('button', { type: 'submit' }, 'Save'));

  const bodyKg = numberInput({ id: 'body-weight' });
  const bodyForm = form({
    class: 'card row',
    oninput: () => { weightDirty = true; },
    onsubmit: action(async () => {
      await weights.save(day, readNumber(bodyKg, { min: 20, max: 400 }));
      weightDirty = false;
      await refresh();
    }),
  }, h('label', { for: 'body-weight' }, 'Body weight (kg)', bodyKg), h('button', { type: 'submit' }, 'Save'));

  // ------------------------------------------------------------- week and records
  const weekTitle = h('h2', { id: 'week-title' });
  const stat = (id, name) => {
    const value = h('strong', { id });
    return { value, el: h('div', {}, value, h('span', { class: 'small' }, name)) };
  };
  const sessions = stat('week-sessions', 'Sessions');
  const totalSets = stat('week-sets', 'Sets');
  const prs = stat('week-prs', 'PRs');

  const recordList = h('ul', { class: 'list', id: 'records' });
  const recordCard = h('section', { class: 'card', hidden: true }, h('h2', {}, 'Records'), recordList);

  function drawWeek() {
    const week = weekSummary(all, day);
    weekTitle.textContent = `Week ${dayMonth(week.from)} – ${dayMonth(week.to)}`;
    sessions.value.textContent = week.sessions;
    totalSets.value.textContent = week.sets;
    prs.value.textContent = week.prs;
  }

  function drawRecords() {
    const order = allNames();
    const list = [...records.values()].sort((a, b) => order.indexOf(a.exercise) - order.indexOf(b.exercise));
    fill(recordList, list.map((r) => h('li', {},
      h('span', { class: 'what' }, r.exercise, h('span', { class: 'small' }, dayMonth(r.day))),
      h('span', { class: 'amount' }, setText(r)))));
    recordCard.hidden = !list.length;
  }

  // ------------------------------------------------------------- page
  const el = h('div', {},
    h('header', {}, h('h1', {}, 'Gym'), h('div', {}, dayInput)),
    setForm,
    exerciseForm,
    dayList,
    cardioForm,
    bodyForm,
    h('section', { class: 'card' }, weekTitle, h('div', { class: 'stats' }, sessions.el, totalSets.el, prs.el)),
    recordCard);

  async function refresh() {
    const run = ++latest;
    const now = toDay();
    if (day === today && now !== today) day = now; // midnight passed
    today = now;
    dayInput.value = day;
    dayInput.max = today;
    const wasEmpty = !exercise.options.length;
    const [sets, mine, done, weighed] = await Promise.all([
      workouts.all(),
      exercises.list(),
      cardio.get(day),
      weights.between(day, day),
    ]);
    if (run !== latest) return;
    ({ sets: all, records } = withRecords(sets.map((s) => ({ ...s, weight_kg: Number(s.weight_kg) }))));
    custom = mine.map((e) => e.name);
    drawExerciseList();
    drawExerciseInfo(wasEmpty || !weight.value);
    drawDay();
    drawWeek();
    drawRecords();
    if (!cardioDirty) {
      steps.value = done?.steps ?? '';
      burned.value = done?.kcal ?? '';
    }
    if (!weightDirty) bodyKg.value = weighed[0] ? fmt(weighed[0].kg, 2) : '';
  }

  return { el, refresh };
}
