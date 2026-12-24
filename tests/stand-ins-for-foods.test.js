'use strict';
// A food the store doesn't have gets the closest thing it does have, and the plan says so. Nothing is replaced in silence.

require('./stand-ins');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { openKitchen, makePlan, LIST } = require('./stand-ins/kitchen');

const budgetHelpers = import('../web/src/helpers/budget.js');
const BARRA = { key: 'barramundi fillets', role: 'protein', amount: 600, days: [1, 3], pack: 300, price: 12 };
const without = (pattern) => LIST.filter(({ key }) => !pattern.test(key));
const foodsIn = ({ results }) => Object.values(results).map(({ originalIngredient }) => originalIngredient);

test('a food they asked for that isn\'t there gets the closest one from the store', async () => {
  openKitchen({ list: [BARRA, ...without(/salmon/)], extra: [['Coles Basa Fillets', '500g', 9, [90, 17, 2, 0]], ['Coles Raw Prawns', '500g', 14, [85, 20, 0.6, 0]]] });
  const plan = await makePlan({ days: '7', cuisine: 'barramundi with rice' }), names = foodsIn(plan);
  assert.ok(names.includes('white fish fillets') || names.includes('basa fillets'), names.join());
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
test('something close that\'s on the list already is used before anything else is bought', async () => {
  openKitchen({ list: [BARRA, ...LIST] });
  const plan = await makePlan({ days: '7', cuisine: 'barramundi' });
  assert.deepEqual(plan.budget.standIns.map(({ food, instead }) => [food, instead]), [['barramundi fillets', 'salmon fillets']]);
  assert.ok(foodsIn(plan).includes('salmon fillets'), 'so that one stays now');
});
test('what takes a food\'s place is something they can have', async () => {
  const milk = { key: 'cooking cream', role: 'dairy', amount: 400, days: [2, 4], pack: 300, price: 3 };
  openKitchen({ list: [milk, ...LIST], extra: [['Coles Evaporated Milk', '375g', 2, [80, 7, 2, 11], { contains: 'Milk' }]] });
  const plan = await makePlan({ days: '7' });
  assert.ok(plan.budget.standIns.some(({ food }) => food === 'cooking cream') || plan.budget.notThere.includes('cooking cream'));
  openKitchen({ list: [milk, ...LIST], extra: [['Coles Evaporated Milk', '375g', 2, [80, 7, 2, 11], { contains: 'Milk' }]] });
  const careful = await makePlan({ days: '7', allergies: ['milk'] });
  assert.ok(!foodsIn(careful).some((name) => /milk|cream|yoghurt|cheese/.test(name)));
  assert.deepEqual(careful.budget.standIns, []);
});
test('a food with nothing close to it is still named as missing', async () => {
  openKitchen({ list: [{ key: 'dragon fruit', role: 'fruit', amount: 400, days: [1], pack: 400, price: 6 }, ...LIST] });
  const plan = await makePlan({ days: '3' });
  assert.deepEqual([plan.budget.notThere, plan.budget.standIns], [['dragon fruit'], []]);
});
