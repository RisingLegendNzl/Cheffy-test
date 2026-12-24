'use strict';
// A whole plan of one day, with a pretend AI and a pretend Coles

const { answer } = require('./stand-ins');
const { test, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const makePlan = require('../api/plan/generate-full-plan.js');

const row = (name, amount, unit = 'g') => ({ name, amount, unit });
const label = (kj, protein, fat, carbs, serving = '100g', servings = 1) => ({ nutrition: { serving_size: serving, servings_per_package: servings, panels: [
  { basis: 'Per 100g', nutrients: [row('Energy', kj, 'kJ'), row('Protein', protein), row('Fat Total', fat), row('Carbohydrate', carbs)] }] } });
const PRODUCTS = [
  { id: 1, name: 'Free Range Eggs 12 Pack', size: '800g', price: 8, label: label(530, 12.7, 8.4, 1) },
  { id: 2, name: 'Rolled Oats', size: '900g', price: 3, label: label(1590, 12, 8, 58) },
  { id: 3, name: 'Jasmine Rice', size: '1kg', price: 4, label: label(1490, 7, 0.6, 79) },
  { id: 4, name: 'Chicken Breast', size: '500g', price: 7, label: {} },
];
const MEALS = [
  { type: 'Breakfast', name: 'Oats', items: [{ key: 'rolled oats', qty_value: 80, qty_unit: 'g', stateHint: 'dry' }] },
  { type: 'Lunch', name: 'Eggs', items: [{ key: 'free range eggs', qty_value: 3, qty_unit: 'egg', stateHint: 'raw' }, { key: 'cooked jasmine rice', qty_value: 250, qty_unit: 'g', stateHint: 'as_pack' }] },
  { type: 'Dinner', name: 'Chicken', items: [{ key: 'chicken breast', qty_value: 200, qty_unit: 'g', stateHint: 'raw' }, { key: 'jasmine rice', qty_value: 90, qty_unit: 'g', stateHint: 'dry' }] },
];

let labels;
beforeEach(() => {
  answer.stored.clear();
  labels = async ({ product }) => ({ data: PRODUCTS.find(({ id }) => id === Number(product)).label, headers: {} });
  answer.ai = (prompt) => (/instructions/.test(prompt) ? { description: 'Nice', instructions: ['Cook it.', 'Serve it.', 'Eat it.'] } : { meals: MEALS });
  answer.axios = async (url, { params }) => {
    if (url.endsWith('/categories')) return { data: { categories: [{ id: 9, name: 'Pantry', children: [] }] }, headers: {} };
    if (url.endsWith('/products/details')) return labels(params);
    const products = PRODUCTS.filter(({ name }) => String(params.query || '').split(' ').some((word) => word.length > 3 && name.toLowerCase().includes(word.replace(/s$/, ''))));
    return { data: { products: products.map(({ id, name, size, price }) => ({ id, name, size, pricing: { price }, categories: [{ department: { name: 'Pantry' } }] })), total_pages: 1 }, headers: {} };
  };
});

async function plan() {
  let sent = '';
  const response = { setHeader() {}, on() {}, write(text) { sent += text; return true; }, end() { this.writableEnded = true; }, status() { return this; }, json() { return this; }, writableEnded: false };
  await makePlan({ method: 'POST', body: {
    formData: { store: 'Coles', days: '1', eatingOccasions: '3', costPriority: 'Best Value', mealVariety: 'Balanced', dietary: 'None', cuisine: '' },
    nutritionalTargets: { calories: 2000, protein: 130, fat: 55, carbs: 230 },
  } }, response);
  const events = sent.split('\n\n').filter(Boolean).map((event) => { const [, name, data] = /^event: (.*)\ndata: (.*)$/s.exec(event) || []; return { name, data: data && JSON.parse(data) }; });
  const done = events.find(({ name }) => name === 'plan:complete');
  assert.ok(done, `no plan: ${JSON.stringify(events.filter(({ name }) => /error/i.test(name)))}`);
  return { ...done.data, logs: events.filter(({ name }) => name === 'log' || name === 'log_message').map(({ data }) => data) };
}

test('foods whose label could not be read are marked in the plan', async () => {
  labels = async () => { throw Object.assign(new Error('429'), { response: { status: 429, headers: {}, data: { message: 'You have exceeded the MONTHLY quota' } } }); };
  const { results } = await plan();
  assert.equal(results.rolled_oats.labelMissed, true);
});

test('foods with a label, or without one at the shop, are not marked', async () => {
  const { results } = await plan();
  assert.equal(results.rolled_oats.labelMissed, undefined);
  assert.equal(results.chicken_breast.labelMissed, undefined);
});

test('the portions are fitted with the labels that were read the second time', async () => {
  let failed = 0;
  const read = labels;
  labels = async (params) => { if (failed < 4) { failed += 1; throw new Error('timeout of 15000ms exceeded'); } return read(params); };
  const { results, mealPlan } = await plan();
  assert.ok(Object.values(results).every(({ labelMissed }) => !labelMissed));
  const oats = mealPlan[0].meals[0], grams = oats.items[0].amount;
  assert.ok(Math.abs(oats.subtotal_kcal - grams * 1590 / 4.184 / 100) < 1);
});

test('eggs, cooked rice and light cream are counted as what they are', async () => {
  MEALS[0].items.push({ key: 'cooking cream', qty_value: 30, qty_unit: 'g', stateHint: 'as_pack' });
  MEALS[2].items.push({ key: 'light cooking cream', qty_value: 30, qty_unit: 'g', stateHint: 'as_pack' });
  const { results, mealPlan } = await plan(), items = mealPlan[0].meals.flatMap((meal) => meal.items);
  MEALS[0].items.pop(); MEALS[2].items.pop();

  const eggs = items.find(({ key }) => /egg/.test(key));
  assert.ok(Math.abs(eggs.amount - eggs.qty * 59.33) < 0.1, `${eggs.qty} eggs, ${eggs.amount}g`);
  assert.ok(Math.abs(results.egg.eggGrams - 59.33) < 0.01);

  const cooked = items.find(({ key }) => key === 'cooked jasmine rice');
  assert.ok(Math.abs(cooked.bought - cooked.amount / 3) < 0.1);

  const [full, light] = ['cooking cream', 'light cooking cream'].map((name) => results[items.find(({ key }) => key === name).food].facts.kcal);
  assert.deepEqual([full, light], [347, 180]);
});

test('the app adds the plan up to what the server says', async () => {
  const { addUp } = await import('../web/src/helpers/nutrition.js'), { results, mealPlan } = await plan();
  for (const meal of mealPlan[0].meals) {
    const kcal = addUp(meal.items, results).parts.reduce((sum, part) => sum + part.kcal, 0);
    assert.ok(Math.abs(kcal - meal.subtotal_kcal) < 1, `${meal.name}: ${kcal} and ${meal.subtotal_kcal}`);
  }
});
