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
