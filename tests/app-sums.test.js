'use strict';
// What the app adds up from labels: errors 6, 8 and 9 of the audit of 24 December 2026

require('./stand-ins');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readColesLabel, numbersOn, withUnitsRight } = require('../utils/nutrition-label');

const web = import('../web/src/helpers/nutrition.js');
const near = (value, wanted, room = 0.01) => assert.ok(Math.abs(value - wanted) <= room, `${value} instead of ${wanted}`);
const nutrient = (id, unit, per100, more) => ({ id, name: id, unit, per100, perServing: per100 / 2, ...more });
const labelOf = (...nutrients) => ({ used: true, per: 'g', state: 'as_sold', serving: '50g', servings: 1, nutrients });
const MACROS = [nutrient('energy', 'kJ', 418.4), nutrient('protein', 'g', 10), nutrient('fat', 'g', 2), nutrient('carbs', 'g', 11)];
const table = { source: 'table', per: 'g', state: 'as_sold', density: 1, kcal: 300, protein: 5, fat: 5, carbs: 50 };
const foodWith = (label, more) => ({ originalIngredient: 'food', facts: table, currentSelectionURL: 'a', allProducts: [{ url: 'a', name: 'A', ...(label !== undefined && { label }) }, { url: 'b', name: 'B' }], ...more });
const item = (food, amount) => ({ key: food, food, amount, measure: 'g', qty: amount, unit: 'g' });
const planWith = (...items) => [{ meals: [{ name: 'M', items, subtotal_kcal: 300, subtotal_protein: 5, subtotal_fat: 5, subtotal_carbs: 50 }], totals: { calories: 300 } }];

// ── 6 ──
test('reading the label of the picked product updates its meals and the day', async () => {
  const { withLabelRead } = await web;
  const next = withLabelRead({ mealPlan: planWith(item('x', 100)), results: { x: foodWith() } }, 'x', 'a', { label: labelOf(...MACROS), asked: true });
  assert.equal(next.meals, 1);
  assert.equal(next.mealPlan[0].meals[0].subtotal_kcal, 100);
  assert.equal(next.mealPlan[0].totals.calories, 100);
  assert.equal(next.results.x.allProducts[0].label.used, true);
});
test('reading the label of another product leaves the meals alone', async () => {
  const { withLabelRead } = await web, mealPlan = planWith(item('x', 100));
  const next = withLabelRead({ mealPlan, results: { x: foodWith() } }, 'x', 'b', { label: labelOf(...MACROS), asked: true });
  assert.equal(next.meals, 0);
  assert.equal(next.mealPlan, mealPlan);
  assert.equal(next.results.x.allProducts[1].label.used, true);
});
test('a shop that did not answer changes nothing', async () => {
  const { withLabelRead } = await web;
  const next = withLabelRead({ mealPlan: planWith(item('x', 100)), results: { x: foodWith() } }, 'x', 'a', { label: null, asked: false, facts: table });
  assert.equal(next.results.x.allProducts[0].label, undefined);
  assert.equal(next.meals, 0);
});
test('foods with a missing label are listed until it is read', async () => {
  const { missingLabels } = await web, x = foodWith(undefined, { labelMissed: true });
  assert.deepEqual(missingLabels({ x, y: foodWith() }).map(({ key }) => key), ['x']);
  assert.deepEqual(missingLabels({ x: foodWith(null, { labelMissed: true }) }), []);
});
test('foods without any numbers are listed, unless they have a label', async () => {
  const { withoutNumbers } = await web, facts = { ...table, source: 'missing', kcal: 0, protein: 0, fat: 0, carbs: 0 };
  assert.deepEqual(withoutNumbers({ x: foodWith(undefined, { facts }), y: foodWith() }).map(({ key }) => key), ['x']);
  assert.deepEqual(withoutNumbers({ x: foodWith(labelOf(...MACROS), { facts }) }), []);
});
test('a food without numbers is not said to have zero of everything', async () => {
  const { addUp } = await web, facts = { ...table, source: 'missing', kcal: 0, protein: 0, fat: 0, carbs: 0 };
  const { rows, foods } = addUp([item('x', 100), item('y', 100)], { x: foodWith(undefined, { facts }), y: foodWith() });
  assert.equal(foods, 2);
  assert.equal(rows.find(({ id }) => id === 'protein').from, 1);
});
test('eggs weigh what the picked carton says', async () => {
  const { addUp } = await web, eggs = { ...item('x', 118.6), unit: 'egg', qty: 2, each: 59.3 };
  const carton = (size) => ({ x: { ...foodWith(), allProducts: [{ url: 'a', name: 'Eggs 12 Pack', size }] } });
  near(addUp([eggs], carton('800g')).parts[0].kcal, 355.8, 0.5);
  near(addUp([eggs], carton('700g')).parts[0].kcal, 311.5, 0.5);
});

// ── 8 ──
const coles = (per100, perServing) => readColesLabel({ nutrition: { serving_size: '30g', panels: [
  { basis: 'Per 100g', nutrients: [{ name: 'Energy', amount: 1000, unit: 'kJ' }, { name: 'Protein', ...per100 }, { name: 'Fat Total', amount: 10, unit: 'g' }, { name: 'Carbohydrate', amount: 30, unit: 'g' }] },
  { basis: 'Per serving', nutrients: [{ name: 'Protein', ...perServing }] },
] } });
test('"less than" for a serving does not halve the amount per 100g', async () => {
  const label = coles({ amount: 3, unit: 'g' }, { amount: 1, unit: 'g', is_less_than: true }), { isLess } = await web;
  assert.equal(numbersOn(label).protein, 3);
  const row = label.nutrients.find(({ id }) => id === 'protein');
  assert.equal(isLess(row, 'per100'), false);
  assert.equal(isLess(row, 'perServing'), true);
});
test('"less than" per 100g is still taken as half', () => assert.equal(numbersOn(coles({ amount: 1, unit: 'g', is_less_than: true }, { amount: 1, unit: 'g', is_less_than: true })).protein, 0.5));
test('labels kept from before say which column "less than" is for', () => {
  const kept = withUnitsRight(labelOf(nutrient('protein', 'g', 3.2, { perServing: 1, less: true }), nutrient('trans', 'g', 0.1, { perServing: 0.1, less: true })));
  assert.equal(kept.nutrients[0].less, 'perServing');
  assert.equal(kept.nutrients[1].less, true);
});
test('the app adds up "less than" the same way', async () => {
  const { addUp } = await web, sum = (less) => addUp([item('x', 100)], { x: foodWith(labelOf(nutrient('protein', 'g', 3, { less }))) }).parts[0].protein;
  assert.equal(sum('perServing'), 3); assert.equal(sum('per100'), 1.5); assert.equal(sum(true), 1.5);
});

// ── 9 ──
test('a nutrient in g on one label and mg on another is one row', async () => {
  const { addUp } = await web;
  const { rows } = addUp([item('x', 100), item('y', 100)], { x: foodWith(labelOf(nutrient('omega-3', 'g', 0.5))), y: foodWith(labelOf(nutrient('omega-3', 'mg', 250))) });
  assert.equal(rows.length, 1);
  near(rows[0].amount, 0.75); assert.equal(rows[0].unit, 'g'); assert.equal(rows[0].from, 2);
});
test('trans fat has one name', async () => {
  const { addUp } = await web;
  const { rows } = addUp([item('x', 100), item('y', 100)], { x: foodWith(labelOf(nutrient('fat-transfat', 'g', 1, { name: 'Fat - Transfat' }))), y: foodWith(labelOf(nutrient('trans', 'g', 2, { name: 'Trans', part: true }))) });
  assert.equal(rows.length, 1);
  assert.equal(rows[0].name, 'Trans'); near(rows[0].amount, 3);
});
test('part of a day can be put in the unit of the whole day', async () => {
  const { amountIn } = await web;
  near(amountIn({ amount: 250, unit: 'mg' }, 'g'), 0.25);
  assert.equal(amountIn({ amount: 3, unit: 'g' }, 'g'), 3);
});
test('a total is never shown as "less than"', async () => {
  const { isLess } = await web;
  assert.equal(isLess({ amount: 161 }, undefined), false);
  assert.equal(isLess({ less: 'per100' }, undefined), false);
});
test('"nil" without a unit is in the same row as the others', async () => {
  const { addUp, rowKey } = await web;
  for (const units of [['', 'g'], ['mg', '']]) {
    const { rows } = addUp([item('x', 100), item('y', 100)], { x: foodWith(labelOf(nutrient('gluten', units[0], 0))), y: foodWith(labelOf(nutrient('gluten', units[1], 0))) });
    assert.equal(rows.length, 1);
    assert.equal(rows[0].unit, units[0] || units[1]);
  }
  assert.equal(rowKey({ id: 'gluten', unit: '' }), rowKey({ id: 'gluten', unit: 'g' }));
});
