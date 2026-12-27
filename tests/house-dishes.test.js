'use strict';
// The dishes to fall back on (utils/house-dishes.js): each one is a proper dish, and there are some for everybody

const { test } = require('node:test');
const assert = require('node:assert/strict');
require('./stand-ins');
const { houseDishes, DISHES } = require('../utils/house-dishes');
const { tidyDish } = require('../utils/dishes');
const { needsIn } = require('../utils/food-needs');
const { tableFacts } = require('../utils/nutrition-facts');
const { tastesIn, fewestFor } = require('../utils/seasoning');
const { isForTaste } = require('../utils/fit-portions');

const TYPES = { Breakfast: ['Breakfast'], Snack: ['Snack'], Main: ['Lunch', 'Dinner'] };

test('every house dish is one that goes together, with a name that says what\'s in it', () => {
  for (const [group, dishes] of Object.entries(DISHES)) for (const type of TYPES[group]) for (const [name, , foods] of dishes) {
    const dish = tidyDish({ meal: type, name, foods }, { types: [type] });
    assert.equal(dish.why, undefined, `${name}: ${dish.why}`);
    assert.deepEqual(dish.misnamed, [], name);
    assert.equal(dish.foods.length, Object.keys(foods).length, `${name}: ${dish.foods.map((food) => food.name).join(', ')}`); // nothing was missing, and nothing's there twice
  }
});
test('Cheffy has the nutrition of everything in them, and they\'re the size of a meal', async () => {
  for (const [group, dishes] of Object.entries(DISHES)) for (const [name, level, foods] of dishes) {
    const { foods: all } = tidyDish({ meal: TYPES[group][0], name, foods }, { types: TYPES[group] });
    let kcal = 0;
    for (const { name: food, grams } of all) { const facts = await tableFacts(food); assert.equal(facts.source, 'table', food); kcal += facts.kcal * grams / 100; }
    const [least, most] = { Breakfast: [380, 760], Snack: [170, 540], Main: [430, 900] }[group];
    assert.ok(kcal >= least && kcal <= most, `${name}: ${Math.round(kcal)} kcal`);
    if (group === 'Main') assert.ok(tastesIn(all.map((food) => ({ key: food.name }))).length >= fewestFor('Dinner', level === 'advanced' ? 'intermediate' : level), name);
  }
});
test('porridge with soy or rice milk is for who can\'t have cow\'s milk, not for everybody', () => {
  const milks = (form) => houseDishes('Breakfast', { limits: needsIn(form) }).flatMap(({ foods }) => foods.map(({ name }) => name)).filter((name) => /\bmilk\b/.test(name));
  assert.deepEqual([...new Set(milks({}))], ['full cream milk']);
  assert.ok(milks({ allergies: ['milk'] }).length >= 2 && milks({ allergies: ['milk'] }).every((name) => name !== 'full cream milk'));
});
test('there\'s enough for every diet and allergy, also for some together', () => {
  const forms = [{}, { diet: 'vegetarian' }, { diet: 'vegan' }, { diet: 'pescatarian' }, ...['gluten', 'milk', 'egg', 'peanut', 'nuts', 'soy', 'fish', 'shellfish', 'sesame', 'wheat'].map((one) => ({ allergies: [one] })), { diet: 'vegan', allergies: ['gluten'] }, { diet: 'vegan', allergies: ['gluten', 'soy', 'peanut'] }, { allergies: ['gluten', 'milk', 'egg'] }];
  for (const form of forms) {
    const limits = needsIn(form), count = (type) => houseDishes(type, { limits }).length;
    assert.ok(count('Breakfast') >= 2 && count('Snack') >= 2 && count('Dinner') >= 2, `${JSON.stringify(form)}: ${['Breakfast', 'Snack', 'Dinner'].map(count).join(', ')}`);
  }
  assert.ok(houseDishes('Dinner', { limits: needsIn({ diet: 'vegan' }) }).every(({ foods }) => foods.every(({ name }) => !/chicken|beef|milk$|cheese|egg|tuna|fish|honey/.test(name) || /coconut milk/.test(name))));
  assert.ok(houseDishes('Snack').every(({ foods }) => foods.filter(({ name }) => !isForTaste(name) && name !== 'olive oil').length <= 4));
});
