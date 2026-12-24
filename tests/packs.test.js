'use strict';
// How much is in a pack: errors 4 and 10 of the audit of 24 December 2026

require('./stand-ins');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { eggWeight, usableGrams } = require('../utils/pack-weight');
const { weightsOf } = require('../utils/nutrition-facts');

const web = import('../web/src/helpers/packs.js');
const EGGS = { name: 'Free Range Eggs 12pack', size: '800g', price: 8 }, SMALL = { name: 'Free Range Eggs 12 Pack', size: '700g', price: 7 };
const CHICKPEAS = { name: 'Chick Peas', size: '420g', price: 1, label: { serving: '75g (Drained)', servings: 3, nutrients: [] } };
const near = (value, wanted, room = 0.5) => assert.ok(Math.abs(value - wanted) <= room, `${value} instead of ${wanted}`);

for (const where of ['server', 'app']) {
  const helpers = async () => (where === 'app' ? web : { eggWeight, usableGrams });
  test(`${where}: an egg weighs what the carton says, without its shell`, async () => {
    const { eggWeight: weigh } = await helpers();
    near(weigh(EGGS, 800), 59.3); near(weigh(SMALL, 700), 51.9);
    near(weigh({ name: 'Cage Free Eggs', size: '12 pack', pack_grams: 700 }, 700), 51.9);
    near(weigh({ name: 'Large Eggs One Dozen', size: '700g' }, 700), 51.9);
  });
  test(`${where}: only for cartons of eggs`, async () => {
    const { eggWeight: weigh } = await helpers();
    for (const name of ['Egg Noodles 4 Pack', 'Liquid Egg Whites', 'Whole Egg Mayonnaise', 'Chocolate Eggs 12 Pack', 'Free Range Eggs']) assert.equal(weigh({ name, size: '400g' }, 400), null, name);
  });
  test(`${where}: a pack of stock cubes makes litres of stock, and a carton holds what it says`, async () => {
    const { usableGrams: usable } = await helpers(), holds = (name, size, grams, food = 'chicken stock') => usable({ name, size }, grams, food);
    assert.equal(holds('Oxo Chicken Stock Cubes', '71g', 71), 3550);
    assert.equal(holds('Massel Chicken Style Stock Powder', '168g', 168), 8400); // which is what it says on the tin
    assert.equal(holds('Continental Stock Pot Chicken 4 Pack', '112g', 112), 2016);
    assert.equal(holds('Campbells Real Stock Chicken', '1L', 1000), 1000);
    assert.equal(holds('Oxo Chicken Stock Cubes', '71g', 71, 'chicken stock cubes'), 71);
    assert.equal(holds('Coles Chicken Breast', '500g', 500, 'chicken breast'), 500);
  });
  test(`${where}: a can holds what's left after draining`, async () => {
    const { usableGrams: usable } = await helpers();
    assert.equal(usable(CHICKPEAS, 420, 'canned chickpeas'), 225);
    near(usable({ name: 'Chick Peas', size: '400g' }, 400, 'canned chickpeas'), 240);                       // no label
    assert.equal(usable({ name: 'Diced Tomatoes', size: '400g', label: { serving: 'Approximately 200g', servings: 2 } }, 400, 'canned diced tomatoes'), 400);
    assert.equal(usable({ name: 'Baked Beans', size: '420g' }, 420, 'canned baked beans'), 420);
    assert.equal(usable({ name: 'Chickpeas', size: '375g', label: { serving: '50g', servings: 7 } }, 375, 'dried chickpeas'), 375);
    assert.equal(usable({ name: 'Rice', size: '1kg' }, 1000, 'rice'), 1000);
  });
}

test('an egg in a meal weighs what the ones that were bought do', () => {
  assert.equal(weightsOf({ key: 'free range eggs', qty_value: 2, qty_unit: 'egg', stateHint: 'raw' }).eaten, 100);
  near(weightsOf({ key: 'free range eggs', qty_value: 2, qty_unit: 'egg', stateHint: 'raw', unitGrams: 59.3 }).eaten, 118.6, 0.01);
});

test('13 eggs take two cartons of 12, and 12 take one', async () => {
  const { getUnitsToBuy } = await web, each = eggWeight(EGGS, 800);
  const food = (count) => ({ originalIngredient: 'free range eggs', eggGrams: each, totalGramsRequired: count * each });
  assert.equal(getUnitsToBuy(food(12), EGGS), 1);
  assert.equal(getUnitsToBuy(food(13), EGGS), 2);
  assert.equal(getUnitsToBuy(food(12), SMALL), 1); // still 12 eggs
  assert.equal(getUnitsToBuy(food(13), SMALL), 2);
});

test('410g of drained chickpeas takes two cans', async () => {
  const { getUnitsToBuy } = await web;
  assert.equal(getUnitsToBuy({ originalIngredient: 'canned chickpeas', totalGramsRequired: 410 }, CHICKPEAS), 2);
});

// ── Stock ──
const { openKitchen, makePlan, cook, LIST } = require('./stand-ins/kitchen');
const CUBES = ['Oxo Chicken Stock Cubes', '71g', 2, [230, 12, 9, 22]], CARTON = ['Campbells Real Stock Chicken', '1L', 3.5, [8, 1, 0.1, 0.6]];
/** A plan with 300ml of stock at dinner, by whatever name the AI has for it. */
const withStock = async (onSale, key, amount, unit) => {
  openKitchen({ extra: onSale, list: [...LIST, { key, role: 'flavour' }], menu: [[{ dish: 'Morning Bowl', taste: [] }, { dish: 'Lunch Bowl', taste: [] }, { dish: 'Dinner Plate', taste: [key] }]],
    cook: (prompt) => ({ meals: cook(prompt).meals.map((meal) => ({ ...meal, items: [...meal.items.filter((item) => !/stock/.test(item.key)), ...(meal.type === 'Dinner' ? [{ key, qty_value: amount, qty_unit: unit }] : [])] })) }) });
  const { mealPlan, results } = await makePlan({ costPriority: 'Quality Focus', days: '1' }), result = Object.values(results).find(({ originalIngredient }) => /stock/.test(originalIngredient));
  return { item: mealPlan[0].meals.flatMap(({ items }) => items).find((one) => /stock/.test(one.key)), result, bought: result.allProducts.find(({ url }) => url === result.currentSelectionURL) };
};
test('the list says how much of the cubes that takes', async () => {
  const { describeNeed } = await import('../web/src/helpers/packs.js'), cubes = { name: 'Oxo Chicken Stock Cubes', size: '71g' }, carton = { name: 'Campbells Real Stock Chicken', size: '1L' };
  assert.deepEqual(describeNeed({ food: 'chicken stock', needed: 320, left: 3230, unit: 'ml', product: cubes }), { need: '320ml, made with 7g', left: '65g' });
  assert.deepEqual(describeNeed({ food: 'chicken stock', needed: 320, left: 680, unit: 'ml', product: carton }), { need: '320ml', left: '680ml' });
  assert.deepEqual(describeNeed({ food: 'rice', needed: 1250, left: 4, unit: 'g', state: 'dry', product: { name: 'Rice', size: '1kg' } }), { need: '1,250g dry', left: '' });
  assert.deepEqual(describeNeed({ food: 'rice', needed: 0, left: 0, unit: 'g', product: null }), { need: '', left: '' });
});
test('a dish gets all of its stock when that\'s made from a cube', async () => {
  const { getUnitsToBuy } = await import('../web/src/helpers/packs.js');
  for (const onSale of [[CUBES], [CARTON], [CUBES, CARTON]]) {
    const { item, result, bought } = await withStock(onSale, 'chicken stock', 300, 'ml');
    assert.ok(item.qty >= 200 && item.unit === 'ml', `${bought.name}: ${item.qty}${item.unit}`);
    assert.equal(getUnitsToBuy(result, bought), 1);
  }
});
test('a recipe has stock in it, also when the AI says cubes or powder', async () => {
  for (const [key, amount, unit] of [['chicken stock cubes', 6, 'g'], ['chicken stock powder', 5, 'g'], ['chicken stock cube', 1, 'each']]) {
    const { item, result } = await withStock([CARTON], key, amount, unit);
    assert.deepEqual([item.key, item.unit, result.originalIngredient], ['chicken stock', 'ml', 'chicken stock'], key);
    assert.ok(item.qty >= 150 && item.qty <= 480, `${key}: ${item.qty}ml`); // 300ml, or up to 1.6 times that in a big bowl
  }
});
