'use strict';
// From the dishes on a menu to meals with amounts (utils/make-meals.js)

const { test } = require('node:test');
const assert = require('node:assert/strict');
require('./stand-ins');
const { mealsFrom } = require('../utils/make-meals');
const { describeItem } = require('../utils/amounts');
const { tidyDish } = require('../utils/dishes');
const { tableFacts, macrosOf } = require('../utils/nutrition-facts');
const { isForTaste } = require('../utils/fit-portions');
const { normalizeKey } = require('../scripts/normalize.js');
const { levelsIn } = require('../utils/complexity');
const { unitOf } = require('../utils/food-names');
const { pieceFor } = require('../utils/pieces');

const web = import('../web/src/helpers/amounts.js');
const STAPLES = ['olive oil', 'salt', 'black pepper'];
/** A menu the way planMenu() gives it: [[type, name, foods], ...] for each day */
async function meals(...days) {
  const foods = new Map(), add = async (name) => { const key = normalizeKey(name), table = await tableFacts(name), { kcal, p, f, c } = macrosOf({ key: name, qty_value: 100, qty_unit: unitOf(name), stateHint: table.state === 'dry' ? 'dry' : 'as_pack' }, table); foods.set(key, { key, name, unit: unitOf(name), table, per: { kcal: kcal / 100, p: p / 100, f: f / 100, c: c / 100 } }); return key; };
  for (const name of STAPLES) await add(name);
  const menu = [];
  for (const day of days) menu.push(await Promise.all(day.map(async ([type, name, raw]) => {
    const dish = tidyDish({ meal: type, name, foods: raw }, { types: [type] }), parts = [];
    if (dish.why) throw new Error(dish.why);
    for (const { name: food, grams } of dish.foods) parts.push({ key: await add(food), grams, forTaste: isForTaste(food), ...(pieceFor(food) && { each: pieceFor(food).grams }) });
    return { ...dish, parts };
  })));
  return mealsFrom({ menu, foods: [...foods.values()], levels: levelsIn({ dinnerLevel: 'advanced' }), kcalFor: (type) => (type === 'Snack' ? 380 : 670), log: () => {} });
}
const PORRIDGE = ['Breakfast', 'Banana Porridge', { 'rolled oats': 80, 'low fat milk': 240, bananas: 1, honey: 10 }], TOAST = ['Snack', 'Peanut Butter and Banana Toast', { 'wholemeal bread': 2, 'peanut butter': 25, bananas: 1 }];
const STEW = ['Dinner', 'Beef Stew with Mash', { 'diced beef': 170, potatoes: 300, 'full cream milk': 30, carrots: 100, 'brown onion': 70, 'beef stock': 200, 'dried thyme': 1 }], SALAD = ['Lunch', 'Chicken Salad Wraps', { 'wholemeal wraps': 2, 'chicken breast': 130, 'cos lettuce': 40, tomatoes: 80, lemon: 10, 'olive oil': 8 }];
const itemIn = (meal, name) => meal.items.find(({ key }) => key === name);

test('every meal has its dish, at the size of a meal, and what people count is counted', async () => {
  const [{ dayNumber, chosen: [breakfast, lunch, dinner, snack] }] = await meals([PORRIDGE, SALAD, STEW, TOAST]);
  assert.equal(dayNumber, 1);
  assert.deepEqual([breakfast, lunch, dinner, snack].map(({ type, name, level }) => [type, name, level]), [['Breakfast', 'Banana Porridge', 'simple'], ['Lunch', 'Chicken Salad Wraps', 'simple'], ['Dinner', 'Beef Stew with Mash', 'advanced'], ['Snack', 'Peanut Butter and Banana Toast', 'simple']]);
  assert.deepEqual([itemIn(snack, 'wholemeal bread'), itemIn(snack, 'bananas')].map(({ qty_unit, unitGrams, qty_value }) => [qty_unit, unitGrams, Number.isInteger(qty_value)]), [['slice', 38, true], ['banana', 120, true]]);
  assert.equal(itemIn(lunch, 'wholemeal wraps').qty_unit, 'wrap');
  assert.deepEqual([itemIn(breakfast, 'rolled oats').stateHint, itemIn(dinner, 'diced beef').stateHint, itemIn(breakfast, 'low fat milk').qty_unit], ['dry', 'raw', 'ml']);
});
test('what belongs together stays together', async () => {
  const [{ chosen: [breakfast, dinner, snack] }] = await meals([PORRIDGE, STEW, TOAST]);
  assert.equal(itemIn(breakfast, 'rolled oats').bond, itemIn(breakfast, 'low fat milk').bond);
  assert.ok(itemIn(breakfast, 'rolled oats').bond);
  assert.equal(itemIn(breakfast, 'bananas').bond, undefined);
  assert.ok(itemIn(snack, 'peanut butter').bond && itemIn(snack, 'peanut butter').bond === itemIn(snack, 'wholemeal bread').bond); // a spread goes with the slices
  assert.equal(itemIn(snack, 'bananas').bond, undefined);
  assert.equal(itemIn(dinner, 'full cream milk').follows, true); // nobody wants soup for mash
});
test('it\'s known what a dish is named after', async () => {
  const [{ chosen: [lunch, snack] }] = await meals([['Lunch', 'Baked Mac and Cheese with Peas', { macaroni: 120, 'tasty cheese': 70, 'full cream milk': 200, 'frozen peas': 100, 'dijon mustard': 5 }], TOAST]), named = ({ items }) => items.filter(({ isNamed }) => isNamed).map(({ key }) => key);
  assert.deepEqual(named(lunch), ['tasty cheese', 'frozen peas']);
  assert.deepEqual(named(snack), ['wholemeal bread', 'peanut butter', 'bananas']);
});
test('what\'s spread on bread goes by the slice, whatever the slices are rounded to', async () => {
  for (const spread of [25, 30, 35]) {
    const [{ chosen: [snack] }] = await meals([['Snack', 'Peanut Butter and Banana Toast', { 'wholemeal bread': 2, 'peanut butter': spread, bananas: 1 }]]), slices = itemIn(snack, 'wholemeal bread').qty_value, each = itemIn(snack, 'peanut butter').qty_value / slices;
    assert.ok(each >= 0.75 * spread / 2 && each <= 1.35 * spread / 2, `${each}g on each of ${slices} slices instead of ${spread / 2}g`);
  }
});
test('salt and pepper go in what\'s cooked, and not in porridge or on a peanut butter toast', async () => {
  const [{ chosen: [breakfast, lunch, dinner, snack] }] = await meals([PORRIDGE, SALAD, STEW, TOAST]), has = (meal) => ['salt', 'black pepper'].filter((name) => itemIn(meal, name)).length;
  assert.deepEqual([breakfast, lunch, dinner, snack].map(has), [0, 2, 2, 0]);
  const [{ chosen: [stirFry] }] = await meals([['Dinner', 'Soy Chicken with Rice', { 'chicken breast': 150, 'jasmine rice': 80, 'soy sauce': 15, garlic: 5 }]]);
  assert.ok(!itemIn(stirFry, 'salt') && itemIn(stirFry, 'black pepper')); // soy sauce is salt enough
});
test('every day has olive oil, in the dish it suits best', async () => {
  const oiled = (day) => day.chosen.filter((meal) => itemIn(meal, 'olive oil')).map(({ type }) => type);
  const [first, second] = await meals([PORRIDGE, SALAD, STEW], [PORRIDGE, STEW, TOAST]);
  assert.deepEqual(oiled(first), ['Lunch']); // it's in a dish already
  assert.deepEqual(oiled(second), ['Dinner']);
  assert.ok(itemIn(second.chosen[1], 'olive oil').qty_value >= 5);
});
test('two snacks a day have a number, and the same dish has the same id every day', async () => {
  const APPLE = ['Snack', 'Apple with Peanut Butter', { apples: 1, 'peanut butter': 25 }], [first, second] = await meals([PORRIDGE, TOAST, APPLE], [PORRIDGE, APPLE, TOAST]);
  assert.deepEqual(first.chosen.map(({ type }) => type), ['Breakfast', 'Snack 1', 'Snack 2']);
  assert.equal(first.chosen[1].dish, second.chosen[2].dish);
  assert.deepEqual(first.chosen[0].items.map(({ qty_value }) => qty_value), second.chosen[0].items.map(({ qty_value }) => qty_value));
});
test('pieces are written the way people say them, on the server and in the app', async () => {
  const app = await web;
  for (const [key, unit, grams, one, two] of [['bananas', 'banana', 120, '1 banana', '2 bananas'], ['peaches', 'peach', 140, '1 peach', '2 peaches'], ['kiwi fruit', 'kiwi fruit', 75, '1 kiwi fruit', '2 kiwi fruit'], ['wholemeal wraps', 'wrap', 45, '1 wholemeal wrap', '2 wholemeal wraps'], ['wholemeal bread', 'slice', 38, '1 slice of wholemeal bread', '2 slices of wholemeal bread'], ['free range eggs', 'egg', 50, '1 free range egg', '2 free range eggs'], ['pink lady apples', 'apple', 165, '1 pink lady apple', '2 pink lady apples']]) {
    for (const [value, said] of [[1, one], [2, two]]) {
      assert.equal(describeItem({ key, qty_value: value, qty_unit: unit, unitGrams: grams }), said);
      assert.equal(app.describeItem({ key, qty: value, unit }), said);
    }
  }
  assert.equal(app.amountOf({ key: 'peaches', qty: 2, unit: 'peach' }), '2 peaches');
});
