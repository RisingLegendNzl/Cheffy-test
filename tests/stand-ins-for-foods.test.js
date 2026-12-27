'use strict';
// A food the store doesn't have gets the closest thing it does have, and the plan says so. Nothing is replaced in silence.

require('./stand-ins');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { openKitchen, makePlan, COOKBOOK } = require('./stand-ins/kitchen');

const budgetHelpers = import('../web/src/helpers/budget.js');
const BARRA = { meal: 'Dinner', name: 'Baked Barramundi with Rice and Broccoli', foods: { 'barramundi fillets': 170, 'jasmine rice': 85, broccoli: 120, garlic: 5, lemon: 20, 'olive oil': 10 } };
const without = (pattern) => COOKBOOK.filter(({ foods }) => !Object.keys(foods).some((name) => pattern.test(name)));
const foodsIn = ({ results }) => Object.values(results).map(({ originalIngredient }) => originalIngredient);

test('a food they asked for that isn\'t there gets the closest one from the store', async () => {
  openKitchen({ dishes: [BARRA, ...without(/salmon/)], extra: [['Coles Snapper Fillets', '500g', 19, [100, 20, 2, 0]], ['Coles Raw Prawns', '500g', 14, [85, 20, 0.6, 0]]] });
  const plan = await makePlan({ days: '7', cuisine: 'barramundi with rice' }), names = foodsIn(plan);
  assert.ok(names.includes('snapper'), names.join()); // white fish and basa would have been closer, and that shop has neither
  const [standIn] = plan.budget.standIns, instead = Object.values(plan.results).find(({ insteadOf }) => insteadOf);
  assert.equal(standIn.food, 'barramundi fillets');
  assert.equal(instead.insteadOf, 'barramundi fillets');
  assert.equal(standIn.instead, instead.originalIngredient);
  assert.ok(standIn.changes);
  assert.ok(!plan.budget.notThere.includes('barramundi fillets'));
  assert.ok(plan.mealPlan.some(({ meals }) => meals.some(({ items }) => items.some(({ food }) => food === instead.normalizedKey))), 'and it\'s in a meal');
  const { budgetRows } = await budgetHelpers, { note } = budgetRows(plan).find(({ id }) => id === 'changes');
  assert.match(note, new RegExp(`${standIn.instead} instead of barramundi fillets`, 'i'));
});
test('something close that\'s bought already is used before anything else is looked up', async () => {
  openKitchen({ dishes: [BARRA, ...COOKBOOK] });
  const plan = await makePlan({ days: '7', cuisine: 'barramundi' });
  assert.deepEqual(plan.budget.standIns.map(({ food, instead }) => [food, instead]), [['barramundi fillets', 'salmon fillets']]);
  assert.ok(foodsIn(plan).includes('salmon fillets'));
});
test('what takes a food\'s place is something they can have', async () => {
  const CREAMY = { meal: 'Lunch', name: 'Creamy Chicken Pasta', foods: { 'penne pasta': 100, 'chicken breast': 130, 'cooking cream': 60, 'baby spinach': 60, garlic: 5, lemon: 10, 'olive oil': 8 } }, extra = [['Coles Evaporated Milk', '375g', 2, [80, 7, 2, 11], { contains: 'Milk' }]];
  openKitchen({ dishes: [CREAMY, ...COOKBOOK], extra });
  const careful = await makePlan({ days: '7', allergies: ['milk'], cuisine: 'creamy chicken pasta' });
  assert.ok(!foodsIn(careful).some((name) => /milk|cream|yoghurt|cheese/.test(name)), foodsIn(careful).join());
  assert.ok(!careful.budget.standIns.some(({ instead }) => /milk|cream/.test(instead)));
});
test('a food with nothing close to it is named as missing when a dish goes without it, and not when nobody would notice', async () => {
  const FRUITY = COOKBOOK.map((dish) => (dish.meal === 'Snack' ? { ...dish, foods: { ...dish.foods, 'dragon fruit': 40 } } : dish));
  openKitchen({ dishes: FRUITY });
  const plan = await makePlan({ days: '3', eatingOccasions: '4', costPriority: 'Quality Focus' });
  assert.deepEqual([plan.budget.notThere, plan.budget.standIns], [['dragon fruit'], []]);
  openKitchen({ extra: [['Coles Ground Cinnamon', '35g', 1.5, [250, 4, 1, 80]]], dishes: [...COOKBOOK, { meal: 'Dinner', name: 'Dragon Fruit Salad with Prawns', foods: { 'dragon fruit': 200, 'raw prawns': 150, lemon: 10 } }] });
  assert.deepEqual((await makePlan({ days: '3' })).budget.notThere, []); // it was only an idea
});
