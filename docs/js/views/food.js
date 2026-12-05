// Today's food log, totals, water and body weight, on one page.
import config from '../../config.js';
import { food, foodData, profile, water, weights } from '../api.js';
import { dayMonth, isDay, shortDay, toDay } from '../core/dates.js';
import { calorieGoal, scaleFood, totals } from '../core/nutrition.js';
import { parseFoodText } from '../core/parser.js';
import { chartSeries, sevenDayAverage } from '../core/weight.js';
import { action, eachTap, fill, fmt, form, h, numberInput, readNumber, showError } from '../ui.js';
import { weightChart } from './chart.js';

/** The row saved for `grams` of a looked-up food. `order` keeps the typed order. */
function entry(day, label, found, grams, order = 0) {
  const brand = found.brand && !found.name.toLowerCase().includes(found.brand.toLowerCase()) ? ` (${found.brand})` : '';
  return {
    day,
    label: label.slice(0, 200),
    food_name: `${found.name}${brand}`.slice(0, 300),
    source: found.source,
    source_id: found.id,
    ...scaleFood(found, grams),
    created_at: new Date(Date.now() + order).toISOString(),
  };
}

const MAX_OWN_KCAL = 10000;
const RECENT_WEIGHTS = 5; // listed under the chart until "Show all"

/** The row saved for your own food: your words and your calories, no weight and nothing looked up. */
function ownEntry(day, label, kcal) {
  const name = label.slice(0, 200);
  return {
    day,
    label: name,
    food_name: name,
    source: 'own',
    source_id: 'own',
    grams: null,
    kcal: Math.round(kcal * 10) / 10,
    protein_g: 0,
    carbs_g: 0,
    fat_g: 0,
    created_at: new Date().toISOString(),
  };
}

export function foodView() {
  let day = toDay();
  let latest = 0; // newest refresh wins

  // ------------------------------------------------------------- totals
  const dateLabel = h('span', { class: 'date' });
  const kcal = h('span', { class: 'big', id: 'kcal' });
  const goalText = h('span', { class: 'of', id: 'goal' });
  const goalBar = h('span');
  const goalTrack = h('div', { class: 'bar' }, goalBar);
  const macro = (id, name) => {
    const value = h('dd', { id });
    return { value, el: h('div', {}, h('dt', {}, name), value) };
  };
  const protein = macro('protein', 'Protein');
  const carbs = macro('carbs', 'Carbs');
  const fat = macro('fat', 'Fat');

  // ------------------------------------------------------------- adding food
  const text = h('input', { type: 'text', id: 'food-text', autocomplete: 'off', enterkeyhint: 'done' });
  const calories = numberInput({ id: 'food-kcal' });
  const pending = h('div', { id: 'pending' });
  const log = h('ul', { class: 'list', id: 'food-log' });
  const logCard = h('section', { class: 'card', hidden: true }, log);
  const addButton = h('button', { type: 'submit' }, 'Add');

  /** With calories typed in, the words are your own food: saved as they are. */
  async function addOwn(kcalValue) {
    const words = text.value.trim();
    if (!words) throw new Error('nothing to add');
    addButton.disabled = true;
    try {
      await food.add([ownEntry(toDay(), words, kcalValue)]);
      text.value = '';
      calories.value = '';
      await refresh();
    } finally {
      addButton.disabled = false;
    }
  }

  async function add() {
    const typed = readNumber(calories, { min: 0, max: MAX_OWN_KCAL, optional: true });
    if (typed !== null) return addOwn(typed);
    const items = parseFoodText(text.value);
    if (!items.length) throw new Error('nothing to add');
    addButton.disabled = true;
    try {
      const unmatched = items.filter((i) => !i.matched);
      const matched = items.filter((i) => i.matched);
      if (matched.length) {
        const found = await foodData.byIds([...new Set(matched.map((i) => i.food.fdcId))]);
        const byId = new Map(found.map((f) => [f.id, f]));
        const rows = [];
        for (const item of matched) {
          const f = byId.get(String(item.food.fdcId));
          if (f) rows.push(entry(toDay(), item.raw, f, item.grams, rows.length));
          else unmatched.push(item);
        }
        if (rows.length) await food.add(rows);
      }
      text.value = '';
      unmatched.forEach(pick);
      await refresh();
    } finally {
      addButton.disabled = false;
    }
  }

  /** An item the rules could not settle: give your own calories, or search, set the grams and tap a food. */
  function pick(item) {
    const grams = numberInput({ value: item.grams ?? null, class: 'pick-grams' });
    const query = h('input', { type: 'search', 'aria-label': 'Search', value: item.name || item.raw, enterkeyhint: 'search' });
    const results = h('ul', { class: 'results' });

    let adding = false; // one entry per card, whichever result is tapped
    const choose = (found) => action(async () => {
      if (adding) return;
      let amount;
      try {
        amount = readNumber(grams, { min: 0.1, max: 10000 });
      } catch (e) {
        grams.focus();
        throw e;
      }
      adding = true;
      try {
        await food.add([entry(toDay(), item.raw, found, amount)]);
      } finally {
        adding = false;
      }
      card.remove();
      await refresh();
    });

    const ownKcal = numberInput({ class: 'pick-kcal' });
    const ownForm = form({
      class: 'row own',
      onsubmit: action(async () => {
        if (adding) return;
        const value = readNumber(ownKcal, { min: 0, max: MAX_OWN_KCAL });
        adding = true;
        try {
          await food.add([ownEntry(toDay(), item.raw, value)]);
        } finally {
          adding = false;
        }
        card.remove();
        await refresh();
      }),
    }, h('label', {}, 'Calories', ownKcal), h('button', { type: 'submit' }, 'Add'));

    const show = (list) => {
      fill(results, list.slice(0, 12).map((f) => h('li', {},
        h('button', { type: 'button', class: 'quiet', onclick: choose(f) },
          f.name,
          h('span', { class: 'small' },
            [`${fmt(f.kcal, 0)} kcal / 100 g`, f.brand, f.source === 'usda' ? 'USDA' : 'Open Food Facts'].filter(Boolean).join(' · '))))));
      if (!list.length) showError();
    };

    const card = h('section', { class: 'card pending' },
      h('div', { class: 'top' },
        h('span', { class: 'raw' }, item.raw),
        h('button', { type: 'button', class: 'icon', 'aria-label': 'Remove', onclick: () => card.remove() }, '×')),
      ownForm,
      form({
        class: 'row',
        onsubmit: action(async () => {
          const q = query.value.trim();
          if (q.length < 2) throw new Error('too short');
          show(await foodData.search(q.slice(0, 100)));
        }),
      }, query, h('button', { type: 'submit' }, 'Search')),
      h('label', { class: 'grams' }, 'Grams', grams),
      results);
    pending.append(card);

    // first suggestions: the listed food if only the weight was missing, else a search
    const name = query.value.trim().slice(0, 100);
    const first = item.food ? foodData.byIds([item.food.fdcId]) : name.length >= 2 ? foodData.search(name) : null;
    first?.then(show).catch(showError);
  }

  const addForm = form({ id: 'add-food', class: 'card stack', onsubmit: action(add) },
    h('label', { for: 'food-text' }, 'Food', text),
    h('div', { class: 'row' }, h('label', { for: 'food-kcal' }, 'Calories', calories), addButton));

  function drawLog(entries) {
    fill(log, entries.map((e) => h('li', {},
      h('div', { class: 'what' },
        e.label,
        // your own food has only what you typed: no looked-up name, weight or macros to show
        e.source !== 'own' && [
          h('span', { class: 'small' }, e.food_name),
          h('span', { class: 'small' }, `${fmt(e.grams)} g · P ${fmt(e.protein_g)} · C ${fmt(e.carbs_g)} · F ${fmt(e.fat_g)}`),
        ]),
      h('span', { class: 'amount' }, `${fmt(e.kcal, 0)} kcal`),
      h('button', {
        type: 'button',
        class: 'icon',
        'aria-label': 'Remove',
        onclick: action(async () => { await food.remove(e.id); await refresh(); }),
      }, '×'))));
    logCard.hidden = !entries.length;
  }

  function drawTotals(entries, goal) {
    const sum = totals(entries);
    kcal.textContent = fmt(sum.kcal, 0);
    goalText.textContent = goal.target ? ` / ${goal.target} kcal` : ' kcal';
    goalTrack.hidden = !goal.target;
    goalBar.style.width = goal.target ? `${Math.min(100, (sum.kcal / goal.target) * 100)}%` : '0';
    protein.value.textContent = `${fmt(sum.protein_g)} g`;
    carbs.value.textContent = `${fmt(sum.carbs_g)} g`;
    fat.value.textContent = `${fmt(sum.fat_g)} g`;
  }

  // ------------------------------------------------------------- water
  const waterTotal = h('span', { class: 'big', id: 'water-total' });
  const waterBar = h('span');
  let lastWater = null;
  const addWater = (ml) => h('button', {
    type: 'button',
    onclick: eachTap(async () => { await water.add(toDay(), ml); await refresh(); }),
  }, `+${ml} ml`);
  const undoWater = h('button', {
    type: 'button',
    class: 'quiet',
    onclick: action(async () => { if (lastWater) { await water.remove(lastWater); await refresh(); } }),
  }, 'Undo');

  function drawWater(list) {
    const total = list.reduce((sum, w) => sum + w.ml, 0);
    lastWater = list.length ? list[list.length - 1].id : null;
    waterTotal.textContent = `${total} ml`;
    waterBar.style.width = `${Math.min(100, (total / config.WATER_GOAL_ML) * 100)}%`;
    undoWater.disabled = !lastWater;
  }

  // ------------------------------------------------------------- body weight
  const weightDay = h('input', { type: 'date', id: 'weight-day', value: day, max: day });
  const weightKg = numberInput({ id: 'weight-kg' });
  const latestKg = h('span', { class: 'weight', id: 'latest-weight' });
  const average = h('span', { class: 'average', id: 'avg7' });
  const legend = h('div', { class: 'legend', hidden: true }, latestKg, average);
  const chartBox = h('div', { id: 'weight-chart' });

  function drawWeight(list) {
    const points = chartSeries(list, day);
    const week = sevenDayAverage(list, day);
    legend.hidden = !points.length;
    latestKg.textContent = points.length ? `Weight ${fmt(points[points.length - 1].kg)} kg` : '';
    average.textContent = week === null ? '7-day average' : `7-day average ${fmt(week)} kg`;
    fill(chartBox, points.length ? weightChart(points, day) : []);
  }

  const weightForm = form({
    id: 'weight-form',
    class: 'row',
    onsubmit: action(async () => {
      const on = weightDay.value;
      if (!isDay(on) || on > toDay()) throw new Error('bad day');
      await weights.save(on, readNumber(weightKg, { min: 20, max: 400 }));
      weightKg.value = '';
      await refresh();
    }),
  },
    h('label', {}, 'Date', weightDay),
    h('label', {}, 'Weight (kg)', weightKg),
    h('button', { type: 'submit' }, 'Save'));

  // every saved weight, newest first, so a wrong one can be changed or removed
  let weighIns = []; // oldest first, as read
  let changing = null; // { day, input } of the one being changed
  let showAll = false;
  const weightList = h('ul', { class: 'list', id: 'weight-list', hidden: true });
  const moreWeights = h('button', {
    type: 'button',
    class: 'quiet',
    id: 'weight-more',
    hidden: true,
    onclick: () => { showAll = !showAll; drawWeighIns(); },
  });

  function weighInRow({ day: on, kg }) {
    const when = h('span', { class: 'what' }, on.startsWith(day.slice(0, 4)) ? dayMonth(on) : `${dayMonth(on)} ${on.slice(0, 4)}`);
    if (changing?.day === on) {
      return h('li', {}, form({
        class: 'row',
        onsubmit: action(async () => {
          await weights.save(on, readNumber(changing.input, { min: 20, max: 400 }));
          changing = null;
          await refresh();
        }),
      }, when, changing.input, h('button', { type: 'submit' }, 'Save')));
    }
    return h('li', {},
      when,
      h('span', { class: 'amount' }, `${fmt(kg, 2)} kg`),
      h('button', {
        type: 'button',
        class: 'quiet',
        onclick: () => {
          changing = { day: on, input: numberInput({ value: fmt(kg, 2), 'aria-label': 'Weight (kg)' }) };
          drawWeighIns();
          changing.input.focus(); // inside the tap, so the phone shows its keyboard
          changing.input.select();
        },
      }, 'Change'),
      h('button', {
        type: 'button',
        class: 'icon',
        'aria-label': 'Remove',
        onclick: action(async () => { await weights.remove(on); await refresh(); }),
      }, '×'));
  }

  function drawWeighIns() {
    const newestFirst = [...weighIns].reverse();
    fill(weightList, (showAll ? newestFirst : newestFirst.slice(0, RECENT_WEIGHTS)).map(weighInRow));
    weightList.hidden = !weighIns.length;
    moreWeights.hidden = weighIns.length <= RECENT_WEIGHTS;
    moreWeights.textContent = showAll ? 'Show less' : 'Show all';
  }

  // ------------------------------------------------------------- page
  const el = h('div', {},
    h('header', {}, h('h1', {}, 'Food'), dateLabel),
    h('section', { class: 'card' },
      h('div', {}, kcal, goalText),
      goalTrack,
      h('dl', { class: 'macros' }, protein.el, carbs.el, fat.el)),
    addForm,
    pending,
    logCard,
    h('section', { class: 'card' },
      h('h2', {}, 'Water'),
      h('div', {}, waterTotal, h('span', { class: 'of' }, ` / ${config.WATER_GOAL_ML} ml`)),
      h('div', { class: 'bar' }, waterBar),
      h('div', { class: 'row' }, addWater(250), addWater(500), undoWater)),
    h('section', { class: 'card' }, h('h2', {}, 'Body weight'), weightForm, legend, chartBox, weightList, moreWeights));

  async function refresh() {
    const run = ++latest;
    const today = toDay();
    if (weightDay.value === day) weightDay.value = today;
    day = today;
    weightDay.max = day;
    dateLabel.textContent = shortDay(day);
    const [entries, drinks, weighed, saved] = await Promise.all([
      food.list(day),
      water.list(day),
      weights.all(),
      profile.get(),
    ]);
    if (run !== latest) return;
    weighIns = weighed;
    const newest = weighIns[weighIns.length - 1];
    const goal = calorieGoal({
      weightKg: newest ? Number(newest.kg) : null,
      heightCm: saved?.height_cm,
      age: saved?.age_years,
      lossKgPerWeek: saved?.loss_kg_per_week,
      override: saved?.calorie_target,
      floor: config.MIN_CALORIE_TARGET,
    });
    drawLog(entries);
    drawTotals(entries, goal);
    drawWater(drinks);
    drawWeight(weighIns);
    drawWeighIns();
  }

  return { el, refresh };
}
