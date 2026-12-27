'use strict';
// Olive oil is in every plan, like salt and pepper: on the list and in the cost, whatever the budget, unless it's at home.

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { openKitchen, makePlan, COOKBOOK } = require('./stand-ins/kitchen');
const { matcherFor } = require('../utils/food-names');
const { menuPrompt } = require('../utils/plan-prompts');

const itemsOf = ({ mealPlan }) => mealPlan.flatMap(({ meals }) => meals).flatMap(({ items }) => items);
const BUDGETS = ['Extreme Budget', 'Best Value', 'Quality Focus'], EATS = { calories: 2400, protein: 140, fat: 75, carbs: 290 };
const DEAR = ['Coles Olive Oil', '500ml', 24, [823, 0, 91, 0]];
/** What an AI thinks of that never says what it fries in */
const without = COOKBOOK.map((dish) => ({ ...dish, foods: Object.fromEntries(Object.entries(dish.foods).filter(([name]) => name !== 'olive oil')) }));

// ── In the plan ──
test('every plan has it in a meal every day, on the list and in the cost, whatever the budget', async () => {
  for (const costPriority of BUDGETS) for (const days of ['1', '3', '7']) {
    openKitchen({ dishes: without });
    const plan = await makePlan({ costPriority, days }, EATS), name = `${costPriority}, ${days} days`;
    assert.ok(plan.results.olive_oil?.price > 0, name);
    assert.ok(plan.uniqueIngredients.some(({ normalizedKey, requested_total_g: amount }) => normalizedKey === 'olive_oil' && amount > 0), name);
    for (const { dayNumber, meals } of plan.mealPlan) assert.ok(meals.some(({ items }) => items.some(({ food }) => food === 'olive_oil')), `${name}: day ${dayNumber}`);
  }
});
test('it stays when it\'s dear, whatever has to be saved', async () => {
  const { SHELVES } = require('./stand-ins/kitchen'), usual = SHELVES.find(({ name }) => name === 'Coles Olive Oil'), { price } = usual;
  usual.price = DEAR[2];
  try {
    for (const costPriority of BUDGETS) {
      openKitchen({ dishes: without });
      const { results, mealPlan } = await makePlan({ costPriority, days: '7' }, EATS);
      assert.equal(results.olive_oil?.price, DEAR[2], costPriority);
      for (const { dayNumber, meals } of mealPlan) assert.ok(meals.some(({ items }) => items.some(({ food }) => food === 'olive_oil')), `${costPriority}: day ${dayNumber}`);
    }
  } finally { usual.price = price; }
});
test('it is in the meals when no AI thought of using it, in the dish it suits', async () => {
  openKitchen({ dishes: without });
  const { mealPlan } = await makePlan({ days: '3' }, EATS);
  for (const { meals } of mealPlan) {
    const has = meals.filter(({ items }) => items.some(({ food }) => food === 'olive_oil'));
    const main = has.find(({ type }) => /Lunch|Dinner/.test(type)), said = has.map(({ type, name }) => `${type}: ${name}`).join(', ');
    assert.ok(main && !has.some(({ type, name }) => type === 'Breakfast' && !/egg|omelette|potato|bean|pancake/i.test(name)), said); // eggs and pancakes are fried in it, and porridge isn't
    const { qty, unit } = main.items.find(({ food }) => food === 'olive_oil');
    assert.ok(unit === 'ml' && qty >= 3 && qty <= 30, `${qty}${unit}`);
    assert.ok(main.instructions.join(' ').includes('olive oil'));
  }
});
test('olive oil that\'s at home is cooked with and costs nothing', async () => {
  openKitchen({ dishes: without });
  const plan = await makePlan({ days: '3', pantry: 'olive oil' }, EATS);
  assert.equal(plan.results.olive_oil.atHome, true);
  assert.equal(plan.results.olive_oil.price, 0);
  assert.ok(itemsOf(plan).some(({ food }) => food === 'olive_oil'));
});
test('the days stay on their targets with it', async () => {
  for (const costPriority of BUDGETS) {
    openKitchen({ dishes: without });
    const { mealPlan } = await makePlan({ costPriority, days: '7' }, EATS);
    for (const { dayNumber, totals } of mealPlan) for (const [kind, room] of [['calories', 0.04], ['protein', 0.1], ['fat', 0.16], ['carbs', 0.1]]) assert.ok(Math.abs(totals[kind] / EATS[kind] - 1) <= room, `${costPriority}, day ${dayNumber}: ${totals[kind]} of ${EATS[kind]} ${kind}`);
  }
});
test('a store without any still has it on the list, at its usual price, and the plan says it wasn\'t found', async () => {
  const { SHELVES } = require('./stand-ins/kitchen'), at = SHELVES.findIndex(({ name }) => name === 'Coles Olive Oil'), [taken] = SHELVES.splice(at, 1);
  try {
    openKitchen({ dishes: without });
    const { results, budget } = await makePlan({ days: '3' }, EATS), oil = Object.values(results).find(({ originalIngredient }) => /oil/.test(originalIngredient));
    assert.ok(oil, Object.keys(results).join(', '));
    assert.ok(oil.price > 0 || oil.estimate?.price > 0);
    assert.ok(budget.notThere.includes('olive oil') || budget.standIns.some(({ food }) => food === 'olive oil'));
  } finally { SHELVES.splice(at, 0, taken); }
});
// ── What the meals call it ──
test('"oil" in a dish is the olive oil, also when there\'s another one', () => {
  const find = matcherFor([{ key: 'olive oil' }, { key: 'sesame oil' }]);
  for (const name of ['oil', 'cooking oil', 'vegetable oil', 'extra virgin olive oil', 'olive oil']) assert.equal(find(name)?.key, 'olive oil', name);
  assert.equal(find('sesame oil')?.key, 'sesame oil');
  assert.equal(find('truffle oil'), null);
});
test('the AI hears that it\'s what the kitchen cooks with, on a small budget too', () => {
  const perMeal = { main: { calories: 700, protein: 40, fat: 22, carbs: 80 }, snack: { calories: 300, protein: 12, fat: 10, carbs: 40 } };
  for (const costPriority of BUDGETS) assert.match(JSON.stringify(menuPrompt({ types: ['Lunch', 'Dinner'], days: 3, formData: { costPriority, eatingOccasions: '3' }, perMeal })), /olive oil/i);
});
