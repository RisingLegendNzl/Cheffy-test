'use strict';
// Cheffy's own table: errors 2, 3, 5 and 7 of the audit of 24 December 2026

const { quiet } = require('./stand-ins');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { lookupIngredientNutrition } = require('../api/nutrition-search');
const { CANON } = require('../api/_canon');
const { getHotPathKeys } = require('../api/nutrition-hotpath');
const { tableFacts, macrosOf, readFacts } = require('../utils/nutrition-facts');

const near = (value, wanted, room = 0.5) => assert.ok(Math.abs(value - wanted) <= room, `${value} instead of ${wanted}`);
const eaten = async (key, qty_value, stateHint = 'as_pack', qty_unit = 'g') => macrosOf({ key, qty_value, qty_unit, stateHint }, await tableFacts(key));

// ── 2. Foods that got a generic guess ──
for (const [name, kcal] of Object.entries({
  'canned mackerel in springwater': 156, 'smoked mackerel fillets': 354, 'curry roux block': 512, 'Japanese curry sauce mix': 512,
  'medium grain white rice': 340, 'short grain brown rice': 347, cornflakes: 370, 'black olives': 207, 'canned red kidney beans': 105,
  'dried udon noodles': 356, 'pasta spirals': 348, hazelnuts: 643, 'white miso paste': 183, 'wheat breakfast biscuits': 339,
})) {
  test(`${name} is on the list`, async () => {
    const facts = await tableFacts(name);
    assert.equal(facts.source, 'table');
    near(facts.kcal, kcal, 12);
  });
}

test('a food nobody knows has no numbers, instead of made-up ones', async () => {
  const facts = await tableFacts('zorblatt');
  assert.equal(facts.source, 'missing');
  assert.deepEqual([facts.kcal, facts.protein, facts.fat, facts.carbs], [0, 0, 0, 0]);
});

test('a label still counts for a food nobody knows', async () => {
  const label = { per: 'g', serving: '10g', nutrients: [['energy', 'kJ', 1000], ['protein', 'g', 10], ['fat', 'g', 10], ['carbs', 'g', 27]].map(([id, unit, per100]) => ({ id, unit, per100, perServing: per100 / 10 })) };
  const { facts } = readFacts(label, await tableFacts('zorblatt'), 'Zorblatt');
  near(facts.kcal, 239);
});

test('a food that only sounds like one Cheffy knows has no numbers either', async () => {
  for (const name of ['dragon beans', 'glass onions', 'moon cheese']) { const facts = await tableFacts(name); assert.deepEqual([facts.source, facts.kcal, facts.protein, facts.fat, facts.carbs], ['missing', 0, 0, 0, 0], name); }
});

// ── 3. Cooked amounts ──
for (const [name, kcal] of Object.entries({ 'cooked sushi rice': 113, 'cooked quinoa': 123, 'cooked pasta': 139, 'cooked red lentils': 130, 'cooked chicken breast': 131 })) {
  test(`100g of ${name} is counted cooked, whatever the AI says`, async () => near((await eaten(name, 100)).kcal, kcal, 8));
}
test('a table entry for cooked rice is not converted twice', async () => near((await eaten('cooked white rice', 100)).kcal, 157.5, 1));
test('uncooked rice stays uncooked', async () => near((await eaten('uncooked jasmine rice', 100)).kcal, 340, 1));

// ── 5. Calories and fibre ──
test('fresh food has the calories the table lists', async () => {
  const listed = async (name) => (await lookupIngredientNutrition(name, quiet)).calories;
  for (const name of ['broccoli', 'orange', 'mushroom', 'almonds', 'rolled oats']) assert.equal((await tableFacts(name)).kcal, await listed(name));
});
test('carbs leave out the fibre, as Australian labels do', async () => {
  const { carbs, fibre } = await tableFacts('pinto beans'); // 62.6 with the fibre, the American way
  near(carbs, 47.1, 0.01); near(fibre, 15.5, 0.01);
});
test('numbers from an Australian label have their fibre apart already', async () => near((await tableFacts('oat milk')).carbs, 10.2, 0.01));
test('no food has less than no carbs', async () => {
  for (const name of [...Object.keys(CANON), ...getHotPathKeys()]) assert.ok((await tableFacts(name)).carbs >= 0, name);
});

// ── 7. Light versions ──
for (const [name, kcal] of Object.entries({ 'light cooking cream': 180, 'light thickened cream': 180, 'extra light cream cheese': 175, 'light cream cheese': 175, 'light sour cream': 207, 'light tasty cheese': 328, 'light milk': 42 })) {
  test(`${name} is not the full-fat one`, async () => near((await tableFacts(name)).kcal, kcal, 15));
}
test('light still means nothing for foods without a light version', async () => near((await tableFacts('light rye bread')).kcal, 234, 1));
