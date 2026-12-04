// Which tab is hidden, the calorie goal, and signing out.
import { profile, weights } from '../api.js';
import config from '../../config.js';
import { calorieGoal } from '../core/nutrition.js';
import { action, fmt, form, h, numberInput, readNumber } from '../ui.js';

export function settingsView({ hiddenTab, setHiddenTab, signOut }) {
  // ------------------------------------------------------------- hidden tab
  const choices = ['food', 'gym'].map((tab) =>
    h('button', {
      type: 'button',
      'data-tab': tab,
      onclick: action(async () => { await setHiddenTab(tab); drawChoice(); }),
    }, tab === 'food' ? 'Food' : 'Gym'));
  const drawChoice = () => {
    for (const b of choices) b.setAttribute('aria-pressed', String(b.dataset.tab === hiddenTab()));
  };

  // ------------------------------------------------------------- calorie goal
  const height = numberInput({ id: 'height' });
  const age = numberInput({ id: 'age', inputmode: 'numeric' });
  const loss = numberInput({ id: 'loss' });
  const target = numberInput({ id: 'target', inputmode: 'numeric' });
  const calculated = h('p', { id: 'calculated', class: 'small' });
  let latestKg = null;
  let dirty = false;

  function values() {
    return {
      height_cm: readNumber(height, { min: 100, max: 250, optional: true }),
      age_years: readNumber(age, { min: 10, max: 110, integer: true, optional: true }),
      loss_kg_per_week: readNumber(loss, { min: 0, max: config.MAX_LOSS_KG_PER_WEEK, optional: true }) ?? 0,
      calorie_target: readNumber(target, { min: 1000, max: 10000, integer: true, optional: true }),
    };
  }

  function drawCalculated(saved) {
    const goal = calorieGoal({
      weightKg: latestKg,
      heightCm: saved?.height_cm,
      age: saved?.age_years,
      lossKgPerWeek: saved?.loss_kg_per_week,
      floor: config.MIN_CALORIE_TARGET,
    });
    calculated.textContent = goal.calculated ? `Calculated: ${goal.calculated} kcal` : '';
    calculated.hidden = !goal.calculated;
  }

  const goalForm = form({
    class: 'card stack',
    oninput: () => { dirty = true; },
    onsubmit: action(async () => {
      const next = values();
      await profile.save(next);
      dirty = false;
      drawCalculated(next);
    }),
  },
    h('h2', {}, 'Calorie goal'),
    h('div', { class: 'row' },
      h('label', { for: 'height' }, 'Height (cm)', height),
      h('label', { for: 'age' }, 'Age', age)),
    h('label', { for: 'loss' }, 'Weight loss (kg per week)', loss),
    h('label', { for: 'target' }, 'Calorie target (kcal)', target),
    calculated,
    h('button', { type: 'submit' }, 'Save'));

  const el = h('div', {},
    h('header', {}, h('h1', {}, 'Settings')),
    h('section', { class: 'card' }, h('h2', {}, 'Hide tab'), h('div', { class: 'choice', id: 'hide-tab' }, choices)),
    goalForm,
    h('button', { type: 'button', class: 'quiet', onclick: action(signOut) }, 'Sign out'));

  async function refresh() {
    drawChoice();
    const [saved, latest] = await Promise.all([profile.get(), weights.latest()]);
    latestKg = latest ? Number(latest.kg) : null;
    drawCalculated(saved);
    if (dirty) return;
    height.value = saved?.height_cm ? fmt(saved.height_cm) : '';
    age.value = saved?.age_years ?? '';
    loss.value = saved ? fmt(saved.loss_kg_per_week, 2) : '';
    target.value = saved?.calorie_target ?? '';
  }

  return { el, refresh };
}
