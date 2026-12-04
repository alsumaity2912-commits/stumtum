import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseFoodText, splitItems } from '../../docs/js/core/parser.js';
import { FOODS, findFood } from '../../docs/js/core/foods.js';

const one = (text) => {
  const items = parseFoodText(text);
  assert.equal(items.length, 1, `${text} -> ${items.length} items`);
  return items[0];
};
const grams = (text) => one(text).grams;
const fdc = (text) => one(text).food?.fdcId ?? null;

test('the example sentence from the brief', () => {
  const items = parseFoodText('2 eggs, 1 slice toast, 200 g chicken.');
  assert.deepEqual(items.map((i) => [i.name, i.grams, i.food?.fdcId, i.matched]), [
    ['eggs', 100, 171287, true],
    ['toast', 30, 174925, true],
    ['chicken', 200, 171477, true],
  ]);
});

test('the conversions from the brief', () => {
  assert.equal(grams('1 egg'), 50);
  assert.equal(grams('1 slice bread'), 30);
  assert.equal(grams('1 cup cooked rice'), 158);
  assert.equal(grams('1 cup cooked pasta'), 140);
  assert.equal(grams('1 cup milk'), 245);
  assert.equal(grams('1 tbsp oil'), 14);
  assert.equal(grams('1 tbsp peanut butter'), 16);
});

test('amounts written in different ways', () => {
  assert.equal(grams('200g chicken'), 200);
  assert.equal(grams('200 grams of chicken'), 200);
  assert.equal(grams('0.5 kg chicken breast'), 500);
  assert.equal(grams('chicken 150 g'), 150);
  assert.equal(grams('chicken 150g'), 150);
  assert.equal(grams('2 x 50g eggs'), 100);
  assert.equal(grams('2x eggs'), 100);
  assert.equal(grams('eggs x2'), 100);
  assert.equal(grams('eggs 3'), 150);
  assert.equal(grams('two boiled eggs'), 100);
  assert.equal(grams('an egg'), 50);
  assert.equal(grams('egg'), 50);
  assert.equal(grams('toast'), 30);
  assert.equal(grams('2 slices of whole wheat bread'), 60);
  assert.equal(grams('slice of toast'), 30);
  assert.equal(grams('half a cup of rice'), 79);
  assert.equal(grams('1/2 cup pasta'), 70);
  assert.equal(grams('1 1/2 cups milk'), 367.5);
  assert.equal(grams('½ cup rice'), 79);
  assert.equal(grams('2 tbsp olive oil'), 28);
  assert.equal(grams('240 ml milk'), 245);
  assert.equal(grams('1,000 g rice'), 1000);
  assert.equal(grams('100 g oats'), 100);
});

test('the right food is picked for variations', () => {
  assert.equal(fdc('1 fried egg'), 173423);
  assert.equal(fdc('3 scrambled eggs'), 172187);
  assert.equal(fdc('1 slice brown toast'), 172688);
  assert.equal(fdc('100 g brown rice'), 169704);
  assert.equal(fdc('200 ml skimmed milk'), 171269);
  assert.equal(fdc('100 g grilled chicken breast'), 171477);
});

test('items the rules cannot settle are left to pick or search', () => {
  for (const text of [
    '200 g chicken soup', // not on the list: never silently logged as chicken
    '1 banana', // no weight per piece is known
    'eggs', // how many?
    'rice', // how much?
    '1 cup yogurt',
    '1 tsp oil',
    '2 egg whites',
    '200 g salmon',
    '1 slice cheese',
    '200 ml 2% milk', // a different milk: never logged as whole milk
    '1 cup 1% milk',
    '2 x 2 eggs',
  ]) assert.equal(one(text).matched, false, text);
  assert.deepEqual([grams('chicken (200 g)'), fdc('chicken (200 g)')], [200, 171477]);
  assert.equal(one('200 g salmon').grams, 200); // the known amount is kept for the picker
  assert.equal(one('1 banana').food.fdcId, 173944); // food known, only the weight is missing
  assert.equal(one('1 cup yogurt').name, 'yogurt');
  assert.equal(one('chicken 200').name, 'chicken');
  assert.deepEqual([one('1 can of tuna').name, one('1 can of tuna').matched], ['tuna', false]);
  assert.deepEqual([one('a glass of milk').food.fdcId, one('a glass of milk').matched], [171265, false]);
});

test('splitting into items', () => {
  assert.deepEqual(splitItems('2 eggs and 1 toast + 250 ml milk\n1 banana; an apple'), ['2 eggs', '1 toast', '250 ml milk', '1 banana', 'an apple']);
  assert.deepEqual(splitItems('mac and cheese'), ['mac and cheese']);
  assert.deepEqual(splitItems('bread and butter, 2 eggs and a banana'), ['bread and butter', '2 eggs', 'a banana']);
  assert.deepEqual(splitItems('1.5 l milk.'), ['1.5 l milk']);
  assert.deepEqual(splitItems('   ,  '), []);
});

test('nonsense does not become a number', () => {
  assert.equal(one('0 g rice').grams, null);
  assert.equal(one('999999 g rice').grams, null);
  assert.deepEqual(parseFoodText('???'), []);
  assert.equal(one('!!! eggs').matched, false);
});

test('every listed food has a recorded USDA response', () => {
  const recorded = JSON.parse(readFileSync(new URL('../fixtures/usda-foods.json', import.meta.url), 'utf8')).map((f) => f.fdcId);
  assert.deepEqual(FOODS.map((f) => f.fdcId).sort(), recorded.sort());
  // no word means two different foods
  const aliases = FOODS.flatMap((f) => f.aliases);
  assert.equal(new Set(aliases).size, aliases.length);
  for (const f of FOODS) for (const a of f.aliases) assert.equal(findFood(a).food, f, a);
});
