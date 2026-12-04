// The keyword list for free-text entry: which words mean which USDA food, and
// how much common measures weigh. Anything not listed is searched and picked by hand.

// APPROXIMATE weights for common measures. Real eggs, slices and cups vary.
export const APPROX = {
  EGG_G: 50, // approximate: 1 egg
  BREAD_SLICE_G: 30, // approximate: 1 slice of bread
  RICE_CUP_G: 158, // approximate: 1 cup cooked rice
  PASTA_CUP_G: 140, // approximate: 1 cup cooked pasta
  MILK_CUP_G: 245, // approximate: 1 cup milk
  OIL_TBSP_G: 14, // approximate: 1 tbsp oil
  PEANUT_BUTTER_TBSP_G: 16, // approximate: 1 tbsp peanut butter
  CUP_ML: 240, // approximate: millilitres in a cup (turns ml of milk into grams)
  TBSP_ML: 15, // approximate: millilitres in a tablespoon (turns ml of oil into grams)
  GRAMS_PER_ML: 1, // approximate: anything else measured in ml is treated like water
};

const egg = { piece: APPROX.EGG_G };
const bread = { slice: APPROX.BREAD_SLICE_G, piece: APPROX.BREAD_SLICE_G };
const rice = { cup: APPROX.RICE_CUP_G };
const milk = { cup: APPROX.MILK_CUP_G, perMl: APPROX.MILK_CUP_G / APPROX.CUP_ML };

// fdcId = USDA FoodData Central id (SR Legacy). `aliases` are singular, lower case.
// "rice", "pasta" and "chicken" mean cooked (chicken: roasted breast, an approximation for other cooking).
export const FOODS = [
  { fdcId: 171287, ...egg, aliases: ['egg', 'whole egg', 'large egg', 'medium egg', 'raw egg'] },
  { fdcId: 173424, ...egg, aliases: ['boiled egg', 'hard boiled egg', 'hard-boiled egg', 'soft boiled egg', 'soft-boiled egg'] },
  { fdcId: 173423, ...egg, aliases: ['fried egg'] },
  { fdcId: 172187, ...egg, aliases: ['scrambled egg'] },
  { fdcId: 174924, ...bread, aliases: ['bread', 'white bread'] },
  { fdcId: 174925, ...bread, aliases: ['toast', 'white toast', 'toasted bread', 'toasted white bread'] },
  {
    fdcId: 172688,
    ...bread,
    aliases: ['whole wheat bread', 'wholewheat bread', 'whole-wheat bread', 'wholemeal bread', 'brown bread',
      'whole wheat toast', 'wholewheat toast', 'whole-wheat toast', 'wholemeal toast', 'brown toast'],
  },
  { fdcId: 168878, ...rice, aliases: ['rice', 'white rice', 'cooked rice', 'cooked white rice', 'boiled rice', 'steamed rice'] },
  { fdcId: 169704, ...rice, aliases: ['brown rice', 'cooked brown rice'] },
  { fdcId: 168928, cup: APPROX.PASTA_CUP_G, aliases: ['pasta', 'cooked pasta', 'spaghetti', 'cooked spaghetti', 'penne', 'macaroni'] },
  { fdcId: 171265, ...milk, aliases: ['milk', 'whole milk', 'full fat milk', 'full-fat milk'] },
  { fdcId: 171269, ...milk, aliases: ['skim milk', 'skimmed milk', 'nonfat milk', 'non-fat milk', 'fat free milk', 'fat-free milk'] },
  { fdcId: 171413, tbsp: APPROX.OIL_TBSP_G, perMl: APPROX.OIL_TBSP_G / APPROX.TBSP_ML, aliases: ['oil', 'olive oil', 'vegetable oil', 'cooking oil'] },
  { fdcId: 172470, tbsp: APPROX.PEANUT_BUTTER_TBSP_G, aliases: ['peanut butter', 'smooth peanut butter'] },
  {
    fdcId: 171477,
    aliases: ['chicken', 'chicken breast', 'grilled chicken', 'grilled chicken breast', 'cooked chicken',
      'cooked chicken breast', 'boiled chicken', 'roast chicken', 'roasted chicken', 'roasted chicken breast'],
  },
  { fdcId: 173944, aliases: ['banana'] },
  { fdcId: 171688, aliases: ['apple'] },
  { fdcId: 173904, aliases: ['oats', 'oat', 'rolled oats', 'dry oats'] },
];

const BY_ALIAS = new Map(FOODS.flatMap((f) => f.aliases.map((a) => [a, f])));

/**
 * Whole-phrase match only, so "chicken soup" is never logged as chicken.
 * Returns { food, plural } or null.
 */
export function findFood(name) {
  // digits and % stay: "2% milk" must not become "milk"
  const phrase = name.toLowerCase().replace(/[.,!?'"()]/g, ' ').replace(/\s+/g, ' ').trim();
  if (BY_ALIAS.has(phrase)) return { food: BY_ALIAS.get(phrase), plural: false };
  const singular = phrase.replace(/s$/, '');
  if (singular !== phrase && BY_ALIAS.has(singular)) return { food: BY_ALIAS.get(singular), plural: true };
  return null;
}
