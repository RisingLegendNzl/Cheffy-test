'use strict';
// How much of a food goes on a plate

require('./stand-ins');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { plateFor } = require('../utils/fit-portions');

test('a plate has room for so much of a food, and for more in a bigger meal', () => {
  assert.deepEqual(plateFor('rolled oats', 600), [25, 110]);
  assert.deepEqual(plateFor('rolled oats', 900), [25, 165]);
  assert.deepEqual(plateFor('chicken breast', 300), [40, 180]); // a snack
  assert.deepEqual(plateFor('jasmine rice', 600, true), [70, 320]); // cooked
});
test('seasoning is only there for the flavour', () => assert.equal(plateFor('garlic', 600), null));

// ── No more than there is ──
const { fitPortions } = require('../utils/fit-portions');
const PER = { rice: [355, 7, 1, 80], chicken: [125, 20, 5, 0], yoghurt: [97, 9, 5, 4], eggs: [139, 13, 10, 1] };
const item = (key, qty_value, qty_unit = 'g') => ({ key, qty_value, qty_unit });
const gramsOf = ({ qty_value, qty_unit }) => qty_value * (qty_unit === 'egg' ? 50 : 1);
const fit = (items, more) => fitPortions({
  meals: [{ name: 'A', items }], targets: { calories: 900, protein: 55, fat: 25, carbs: 110 }, mealCalories: () => 900, gramsOf,
  macrosOf: (one) => { const [kcal, p, f, c] = PER[one.key]; const grams = gramsOf(one); return { kcal: kcal * grams / 100, p: p * grams / 100, f: f * grams / 100, c: c * grams / 100 }; }, ...more,
})[0].items.map(({ qty_value }) => qty_value);

test('a food never gets more than the most there is for it', () => {
  const items = [item('rice', 100), item('chicken', 150), item('yoghurt', 150)], free = fit(items);
  assert.ok(free[2] > 120, `${free}`);
  const capped = fit(items, { mostOf: ({ key }) => (key === 'yoghurt' ? 117 : Infinity) });
  assert.ok(capped[2] <= 117, `${capped}`);
  assert.ok(capped[0] > 0 && capped[1] >= free[1], 'the others make up for it');
});
test('nor does what is counted', () => {
  const items = [item('rice', 100), item('eggs', 4, 'egg')];
  assert.ok(fit(items)[1] >= 3);
  assert.equal(fit(items, { mostOf: ({ key }) => (key === 'eggs' ? 2.6 : Infinity) })[1], 2);
});
