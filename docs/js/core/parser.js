// Rule-based reading of free text such as "2 eggs, 1 slice toast, 200 g chicken."
// Each item comes out as { raw, quantity, unit, name, food, grams, matched }.
// matched = the food is on the keyword list AND its weight in grams is known.
import { APPROX, findFood } from './foods.js';

const NUMBER_WORDS = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
};
const FRACTION_CHARS = { '½': 0.5, '¼': 0.25, '¾': 0.75, '⅓': 1 / 3, '⅔': 2 / 3 };
const UNITS = {
  g: ['g', 'gr', 'gm', 'gms', 'gram', 'grams', 'gramme', 'grammes'],
  kg: ['kg', 'kgs', 'kilo', 'kilos', 'kilogram', 'kilograms'],
  ml: ['ml', 'mls', 'millilitre', 'millilitres', 'milliliter', 'milliliters'],
  l: ['l', 'ltr', 'litre', 'litres', 'liter', 'liters'],
  cup: ['cup', 'cups'],
  tbsp: ['tbsp', 'tbsps', 'tbs', 'tablespoon', 'tablespoons'],
  tsp: ['tsp', 'tsps', 'teaspoon', 'teaspoons'],
  slice: ['slice', 'slices'],
  piece: ['piece', 'pieces', 'pc', 'pcs'],
  // measures with no fixed weight: recognised so the food name stays clean for the search
  other: ['can', 'cans', 'tin', 'tins', 'bottle', 'bottles', 'glass', 'glasses', 'bowl', 'bowls',
    'plate', 'plates', 'scoop', 'scoops', 'handful', 'handfuls', 'portion', 'portions', 'serving', 'servings'],
};
const UNIT_OF = new Map(Object.entries(UNITS).flatMap(([unit, words]) => words.map((w) => [w, unit])));
const MAX_GRAMS = 10000;

// "and" only separates items when a new amount follows, so "mac and cheese" stays whole
const AMOUNT_START = '(?=\\d|[½¼¾⅓⅔]|(?:a|an|half|one|two|three|four|five|six|seven|eight|nine|ten)\\s)';
const SEPARATORS = new RegExp(`\\s*(?:[,;\\n+]|(?:\\s(?:and|plus)\\s|\\s*&\\s*)${AMOUNT_START})\\s*`, 'i');

export function splitItems(text) {
  return String(text)
    .replace(/(\d),(?=\d{3}(?!\d))/g, '$1') // 1,000 g
    .split(SEPARATORS)
    .map((s) => s.replace(/[.!?\s]+$/, '').trim())
    .filter(Boolean);
}

/** A number at tokens[i]: "2", "1.5", "1/2", "½", "two", "a", "half a". Returns [value, tokensUsed] or null. */
function readNumber(tokens, i) {
  const t = tokens[i];
  if (t === undefined) return null;
  if (/^(\d+(\.\d+)?|\.\d+)$/.test(t)) {
    const next = tokens[i + 1] ?? '';
    const frac = FRACTION_CHARS[next] ?? (/^[1-9]\/[1-9]$/.test(next) ? ratio(next) : null);
    return frac === null ? [Number(t), 1] : [Number(t) + frac, 2]; // "1 1/2"
  }
  if (/^\d+\/[1-9]\d*$/.test(t)) return [ratio(t), 1];
  if (t in FRACTION_CHARS) return [FRACTION_CHARS[t], 1];
  if (t in NUMBER_WORDS) return [NUMBER_WORDS[t], 1];
  if (t === 'half') return [0.5, /^(a|an)$/.test(tokens[i + 1] ?? '') ? 2 : 1];
  if (t === 'a' || t === 'an') return tokens[i + 1] === 'half' ? [0.5, 2] : [1, 1];
  return null;
}
const ratio = (s) => { const [a, b] = s.split('/').map(Number); return a / b; };

export function parseItem(raw) {
  const text = raw.toLowerCase()
    .replace(/[()[\]]/g, ' ') // chicken (200 g)
    .replace(/(\d)\s*×/g, '$1 x ')
    .replace(/(\d|[½¼¾⅓⅔])(?=[a-z])/g, '$1 ') // 200g, 2x
    .replace(/\bx(?=\d)/g, 'x ') // x2
    .replace(/\s+/g, ' ')
    .trim();
  let tokens = text.split(' ');
  let quantity = null;
  let unit = null;

  const first = readNumber(tokens, 0);
  if (first) {
    let [value, i] = first;
    if (tokens[i] === 'x') {
      i += 1;
      const each = readNumber(tokens, i); // "2 x 50 g"
      if (each && UNIT_OF.has(tokens[i + each[1]])) { value *= each[0]; i += each[1]; }
    }
    quantity = value;
    if (UNIT_OF.has(tokens[i])) { unit = UNIT_OF.get(tokens[i]); i += 1; }
    tokens = tokens.slice(i);
  } else if (UNIT_OF.has(tokens[0]) && tokens.length > 1) { // "cup of rice"
    unit = UNIT_OF.get(tokens[0]);
    tokens = tokens.slice(1);
  } else {
    // amount written after the food: "chicken 200 g", "eggs x2", "milk 250ml"
    const n = tokens.length;
    if (n >= 3 && UNIT_OF.has(tokens[n - 1]) && /^\d+(\.\d+)?$/.test(tokens[n - 2])) {
      unit = UNIT_OF.get(tokens[n - 1]);
      quantity = Number(tokens[n - 2]);
      tokens = tokens.slice(0, n - 2);
    } else if (n >= 2 && /^\d+(\.\d+)?$/.test(tokens[n - 1])) {
      quantity = Number(tokens[n - 1]);
      tokens = tokens.slice(0, tokens[n - 2] === 'x' ? n - 2 : n - 1);
    }
  }
  while (['of', 'some', 'the'].includes(tokens[0])) tokens = tokens.slice(1);

  return { raw: raw.trim(), quantity, unit, name: tokens.join(' ') };
}

/** Grams for this amount of this food, or null when it cannot be known. */
export function gramsFor({ quantity, unit }, match) {
  const food = match?.food;
  const amount = quantity ?? (unit ? 1 : null);
  const perMl = food?.perMl ?? APPROX.GRAMS_PER_ML;
  let grams = null;
  if (unit === 'g') grams = amount;
  else if (unit === 'kg') grams = amount * 1000;
  else if (unit === 'ml') grams = amount * perMl;
  else if (unit === 'l') grams = amount * 1000 * perMl;
  else if (unit === 'cup' && food?.cup) grams = amount * food.cup;
  else if (unit === 'tbsp' && food?.tbsp) grams = amount * food.tbsp;
  else if (unit === 'slice' && food?.slice) grams = amount * food.slice;
  else if ((unit === 'piece' || unit === null) && food?.piece) {
    // "egg" means one egg; "eggs" on its own does not say how many
    const count = amount ?? (match.plural ? null : 1);
    grams = count === null ? null : count * food.piece;
  }
  if (grams === null || !(grams > 0) || grams > MAX_GRAMS) return null;
  return Math.round(grams * 10) / 10;
}

export function parseFoodText(text) {
  return splitItems(text).map((raw) => {
    const item = parseItem(raw);
    const match = item.name ? findFood(item.name) : null;
    const grams = gramsFor(item, match);
    return { ...item, food: match?.food ?? null, grams, matched: Boolean(match && grams !== null) };
  });
}
