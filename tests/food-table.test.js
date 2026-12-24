'use strict';
// The foods from the USDA's list, next to what Health Canada says about them, and that Cheffy never makes numbers up

require('./stand-ins');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { foods } = require('../data/usda-foods.json');
const { tableFacts } = require('../utils/nutrition-facts');
const { lookupIngredientNutrition, fetchNutritionData } = require('../api/nutrition-search');

// Nutrient Value of Some Common Foods (Health Canada, 2008): grams, kcal, protein, carbs with fibre, fat. Whole numbers for a
// serving, so a small one says little: lime juice and icing sugar aren't here for that. null: "trace". Beetroot, swede and
// parsnip are cooked there. Its older numbers for turnip, gherkins, beer and the carbs of pumpkin seeds aren't the USDA's any more.
const CANADA = {
  jalapenos: [14, 4, null, 1, null], 'artichoke hearts': [120, 60, 4, 13, null], beetroot: [90, 40, 2, 9, null], 'canned beetroot': [90, 28, 1, 6, null], witlof: [53, 9, null, 2, null], radicchio: [21, 5, null, 1, null], radish: [14, 2, null, null, null],
  sauerkraut: [75, 14, 1, 3, null], swede: [90, 35, 1, 8, null], parsnip: [82, 59, 1, 14, null], 'sundried tomatoes': [2, 5, null, 1, null], 'alfalfa sprouts': [8, 2, null, null, null],
  peach: [98, 38, 1, 9, null], nectarine: [136, 60, 1, 14, null], apricot: [105, 50, 1, 12, null], lychee: [96, 63, 1, 16, null], 'honeydew melon': [90, 32, null, 8, null], rockmelon: [85, 29, 1, 7, null], 'dried cranberries': [31, 95, null, 25, null],
  dates: [25, 70, 1, 19, null], prunes: [25, 60, 1, 16, null], sultanas: [37, 110, 1, 29, null], fig: [50, 37, null, 10, null], mandarin: [84, 45, 1, 11, null], 'canned pears': [131, 66, null, 17, null], 'apple sauce': [129, 55, null, 15, null], 'canned pineapple': [132, 79, 1, 21, null], papaya: [74, 29, null, 7, null],
  'orange juice': [132, 58, 1, 13, null], 'apple juice': [126, 59, null, 15, null], 'pineapple juice': [132, 74, null, 18, null], 'lemon juice': [15, 3, null, 1, null],
  'oat bran': [50, 122, 9, 33, 3], 'rice flour': [83, 305, 5, 67, 1], 'chickpea flour': [49, 188, 11, 28, 3], 'wheat germ': [7, 27, 2, 4, 1], 'rice cakes': [9, 35, 1, 7, null], popcorn: [8, 32, 1, 7, null], pretzels: [5, 19, null, 4, null], 'potato chips': [43, 230, 3, 21, 15],
  jam: [20, 56, null, 14, null], marmalade: [20, 50, null, 13, 0], 'chocolate chips': [43, 204, 2, 27, 13], 'milk chocolate': [50, 268, 4, 30, 15], 'beef jerky': [20, 81, 7, 2, 5], 'trail mix': [38, 176, 5, 17, 11], 'american mustard': [16, 11, 1, 1, 1],
  'roast chicken': [75, 179, 20, 0, 10], anchovies: [8, 17, 2, 0, 1], caviar: [16, 41, 4, 1, 3], 'goat cheese': [50, 134, 9, null, 11], brie: [50, 167, 10, null, 14], camembert: [50, 150, 10, null, 12], gruyere: [50, 207, 15, null, 16], edam: [50, 179, 12, 1, 14], 'rice milk': [259, 127, null, 26, 2],
  'pumpkin seeds': [35, 189, 9, null, 16], 'pine nuts': [34, 230, 5, 4, 23], 'brazil nuts': [36, 233, 5, 4, 24], 'mixed nuts': [35, 206, 6, 9, 18], 'cashew butter': [32, 190, 6, 9, 16], tahini: [30, 181, 5, 6, 16],
};
test('the numbers agree with Health Canada', () => {
  const off = [];
  for (const [name, [grams, kcal, protein, carbs, fat]] of Object.entries(CANADA)) {
    const food = foods[name];
    assert.ok(food, name);
    for (const [kind, said] of Object.entries({ kcal, protein, carbs, fat })) {
      if (said === null) continue;
      const here = food[kind] * grams / 100, room = 0.55 + 0.13 * said; // rounded, and another harvest
      if (Math.abs(here - said) > room) off.push(`${name}: ${here.toFixed(1)} ${kind} instead of ${said} in ${grams}g`);
    }
  }
  assert.deepEqual(off, []);
  assert.ok(Object.keys(CANADA).length > 50);
});
test('black pepper has the numbers of black pepper', async () => {
  const facts = await tableFacts('black pepper');
  assert.deepEqual([facts.source, facts.kcal, facts.protein, facts.fat, facts.carbs, facts.fibre], ['table', 1138 / 4.184, 10.4, 3.3, 38.6, 25.3]);
});
test('the calories fit the protein, fat and carbs', () => {
  const alcohol = /wine|beer|vanilla|lime juice/, plants = /pepper|allspice|seeds?$|dried |bay|cardamom|cloves|coriander|fenugreek|garlic|marjoram|nutmeg|onion|rosemary|saffron|sage|tarragon|thyme|turmeric|mushrooms|yeast|baking|bran/; // the USDA counts those in their own way
  for (const [name, { kcal, protein, fat, carbs, fiber }] of Object.entries(foods)) {
    assert.ok(fiber <= carbs + 1e-9 && protein + fat + carbs <= 100.5, name);
    if (alcohol.test(name) || plants.test(name)) continue;
    const sum = 4 * protein + 9 * fat + 4 * (carbs - fiber) + 2 * fiber;
    assert.ok(Math.abs(sum - kcal) <= 6 + 0.16 * kcal, `${name}: ${kcal} kcal, and ${sum.toFixed(0)} from what's in it`);
  }
});
test('every name goes to its own food, with the Australian numbers when FSANZ has it', async () => {
  const { normalizeKey } = require('../scripts/normalize'), { HOT_PATH_NUTRITION: ours } = require('../api/nutrition-hotpath');
  for (const [name, { kcal, also }] of Object.entries(foods)) {
    const fsanz = ours[normalizeKey(name)];
    for (const one of [name, ...also]) {
      const { calories, originalSource } = await lookupIngredientNutrition(one, () => {});
      if (fsanz) assert.equal(originalSource, 'FSANZ', one); else if (originalSource !== 'FSANZ') assert.equal(calories, kcal, one);
    }
  }
});
test('seasonings that go by another name have the numbers of the same food', async () => {
  const { tableFacts } = require('../utils/nutrition-facts');
  for (const [name, same] of [['thai basil', 'fresh basil'], ['thai red curry paste', 'red curry paste'], ['black vinegar', 'rice vinegar'], ['cooking sake', 'sake']]) {
    const [one, other] = [await tableFacts(name), await tableFacts(same)];
    assert.ok(one.source === 'table' && one.kcal === other.kcal, `${name}: ${one.source} ${one.kcal}, and ${same} ${other.kcal}`);
  }
});
test('a food on no list has no numbers, wherever it is asked for', async () => {
  for (const found of [await lookupIngredientNutrition('gochujang', () => {}), await fetchNutritionData(null, 'gochujang', () => {})]) assert.deepEqual([found.status, found.calories, found.protein], ['not_found', null, null]);
});
