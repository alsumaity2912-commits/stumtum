// Food values and the calorie goal.

export const ACTIVITY_LIGHT = 1.375; // "lightly active"
export const KCAL_PER_KG_BODY_FAT = 7700; // approximate energy in 1 kg of body weight lost

const round1 = (n) => Math.round(n * 10) / 10;

/** Values for `grams` of a food whose numbers are per 100 g. */
export function scaleFood(food, grams) {
  const f = grams / 100;
  return {
    grams: round1(grams),
    kcal: round1(food.kcal * f),
    protein_g: round1(food.protein * f),
    carbs_g: round1(food.carbs * f),
    fat_g: round1(food.fat * f),
  };
}

export function totals(entries) {
  const sum = { kcal: 0, protein_g: 0, carbs_g: 0, fat_g: 0 };
  for (const e of entries) for (const k of Object.keys(sum)) sum[k] += Number(e[k]) || 0;
  return sum;
}

/** Mifflin-St Jeor resting energy, male. */
export function bmrMale({ weightKg, heightCm, age }) {
  return 10 * weightKg + 6.25 * heightCm - 5 * age + 5;
}

/**
 * calculated: lightly-active daily need minus the deficit for the chosen weekly loss,
 *             never below `floor`. null until weight, height and age are known.
 * target:     your own number when set, otherwise the calculated one.
 */
export function calorieGoal({ weightKg, heightCm, age, lossKgPerWeek = 0, override = null, floor = 1500 }) {
  let calculated = null;
  if (weightKg > 0 && heightCm > 0 && age > 0) {
    const need = bmrMale({ weightKg, heightCm, age }) * ACTIVITY_LIGHT;
    const deficit = (Number(lossKgPerWeek) || 0) * KCAL_PER_KG_BODY_FAT / 7;
    calculated = Math.round(Math.max(need - deficit, floor));
  }
  const own = override ? Math.round(Number(override)) : null;
  return { calculated, target: own ?? calculated };
}
