'use strict';
// Olive oil is in every plan, like salt and pepper: on the list and in the cost, whatever the budget, unless it's at home.

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { openKitchen, makePlan, cook, LIST } = require('./stand-ins/kitchen');
const { withStaples, tidyWeek, matcherFor, atHomeIn } = require('../utils/week-list');
const { mealPlanPrompt } = require('../utils/plan-prompts');
const { needsIn } = require('../utils/food-needs');

const row = (key, role, amount, days = [1], more) => ({ key, role, amount, days, pack: 500, price: 3, ...more });
const listed = (foods, { days = 7, pantry = '', cuisine = '', limits = needsIn() } = {}) => withStaples(tidyWeek({ foods }, { days, meals: 3, pantry, cuisine, limits }), { days, pantry, limits }).foods;
const oils = (foods, more) => listed(foods, more).filter(({ key }) => /\boil\b/.test(key)).map(({ key }) => key);
const itemsOf = ({ mealPlan }) => mealPlan.flatMap(({ meals }) => meals).flatMap(({ items }) => items);
const OATS = row('rolled oats', 'carbs', 500);

// ── On the list ──
test('a list without olive oil gets it, for every day', () => {
  const oil = listed([OATS]).find(({ key }) => key === 'olive oil');
  assert.deepEqual([oil.role, oil.staple, oil.atHome, oil.days], ['fat', true, false, [1, 2, 3, 4, 5, 6, 7]]);
  assert.ok(oil.amount >= 50 && oil.amount <= 140, `${oil.amount} ml`);
  assert.ok(oil.usual.price > 0);
});
test('olive oil the AI thought of is the same one, however it is called', () => {
  assert.deepEqual(oils([OATS, row('extra virgin olive oil', 'fat', 150)]), ['extra virgin olive oil']);
  const [oil] = listed([row('olive oil', 'fat', 160, [2])]);
  assert.deepEqual([oil.key, oil.amount, oil.staple, oil.days.length], ['olive oil', 160, true, 7]);
});
test('one oil to cook with is enough, and the ones with a taste of their own stay', () => {
  for (const plain of ['canola oil', 'vegetable oil', 'sunflower oil', 'cooking oil', 'olive oil spray', 'rice bran oil']) assert.deepEqual(oils([OATS, row(plain, 'fat', 90)]), ['olive oil'], plain);
  assert.deepEqual(oils([OATS, row('sesame oil', 'flavour', 20), row('coconut oil', 'fat', 40)]).sort(), ['coconut oil', 'olive oil', 'sesame oil']);
  assert.ok(listed([OATS, row('canola oil', 'fat', 130)]).find(({ key }) => key === 'olive oil').amount >= 130); // what the dishes are fried in
});
test('it only counts as being at home when they say so', () => {
  const isAtHome = (pantry) => listed([OATS], { pantry }).find(({ key }) => key === 'olive oil').atHome;
  for (const pantry of ['olive oil', 'Rice, extra virgin olive oil', 'salt, pepper and olive oil', 'EVOO', 'oil']) assert.equal(isAtHome(pantry), true, pantry);
  for (const pantry of ['', 'rice', 'vegetable oil', 'canola oil, sesame oil', 'olives', 'no olive oil', 'out of olive oil']) assert.equal(isAtHome(pantry), false, pantry);
  assert.deepEqual(oils([OATS, row('canola oil', 'fat', 90)], { pantry: 'canola oil' }), ['canola oil', 'olive oil']); // that one is free
  assert.equal(atHomeIn('not much rice left, no eggs')('free range eggs'), false);
  // What's made from a food is something else
  for (const [there, food, isThere] of [['tomatoes', 'tomato paste', false], ['chicken', 'chicken stock', false], ['garlic', 'garlic powder', false], ['chicken', 'chicken thigh fillets', true], ['soy', 'soy sauce', true], ['curry powder', 'curry powder', true], ['stock', 'chicken stock', true], ['pasta', 'penne pasta', true],
    ['white rice', 'jasmine rice', true], ['rice', 'rice paper', false], ['milk', 'light milk', true], ['milk', 'coconut milk', false], ['milk', 'almond milk', false], ['almonds', 'almond milk', false], ['soy', 'soy milk', false], ['butter', 'peanut butter', false], ['peanut butter', 'butter', false], ['peanuts', 'peanut butter', false],
    ['cream', 'sour cream', false], ['cheese', 'tasty cheese', true], ['cheese', 'cream cheese', false], ['potatoes', 'sweet potatoes', false], ['onions', 'spring onions', false], ['onions', 'brown onion', true], ['flour', 'plain flour', true], ['flour', 'almond flour', false], ['mustard', 'dijon mustard', true], ['mustard', 'mustard seeds', false], ['lemons', 'lemon juice', true]]) assert.equal(atHomeIn(there)(food), isThere, `${there}: ${food}`);
});
test('someone who can\'t have it or doesn\'t want it doesn\'t get it', () => {
  for (const avoid of ['olive oil', 'olives, olive oil']) assert.deepEqual(oils([OATS], { limits: needsIn({ avoid }) }), [], avoid);
});

// ── In the plan ──
const BUDGETS = ['Extreme Budget', 'Best Value', 'Quality Focus'], EATS = { calories: 2400, protein: 140, fat: 75, carbs: 290 };
const DEAR = ['Coles Olive Oil', '500ml', 24, [823, 0, 91, 0]];
const without = LIST.filter(({ key }) => key !== 'olive oil');

test('every plan has it in a meal every day, on the list and in the cost, whatever the budget', async () => {
  for (const costPriority of BUDGETS) for (const days of ['1', '3', '7']) {
    openKitchen({ list: without });
    const plan = await makePlan({ costPriority, days }, EATS), name = `${costPriority}, ${days} days`;
    assert.ok(plan.results.olive_oil?.price > 0, name);
    assert.ok(plan.uniqueIngredients.some(({ normalizedKey, requested_total_g: amount }) => normalizedKey === 'olive_oil' && amount > 0), name);
    for (const { dayNumber, meals } of plan.mealPlan) assert.ok(meals.some(({ items }) => items.some(({ food }) => food === 'olive_oil')), `${name}: day ${dayNumber}`);
  }
});
test('it stays when it\'s dear and last on the list, and it\'s never what was left out to save money', async () => {
  const { SHELVES } = require('./stand-ins/kitchen'), usual = SHELVES.find(({ name }) => name === 'Coles Olive Oil'), { price } = usual;
  usual.price = DEAR[2];
  try {
    for (const costPriority of BUDGETS) {
      openKitchen({ list: [...without, LIST.find(({ key }) => key === 'olive oil')] });
      const { results, budget } = await makePlan({ costPriority, days: '7' }, EATS);
      assert.equal(results.olive_oil?.price, DEAR[2], costPriority);
      assert.ok(!budget.leftOut.some((food) => /oil/.test(food)), costPriority);
    }
  } finally { usual.price = price; }
});
test('it is in the meals when no AI thought of using it, in the dish it suits', async () => {
  openKitchen({ list: without, cook: (prompt) => { const { meals } = cook(prompt); return { meals: meals.map((meal) => ({ ...meal, items: meal.items.filter(({ key }) => !/oil/.test(key)) })) }; } });
  const { mealPlan } = await makePlan({ days: '3' }, EATS);
  for (const { meals } of mealPlan) {
    const has = meals.filter(({ items }) => items.some(({ food }) => food === 'olive_oil'));
    assert.ok(has.some(({ type }) => type === 'Dinner') && !has.some(({ type }) => type === 'Breakfast'), has.map(({ type }) => type).join(', '));
    const dinner = has.find(({ type }) => type === 'Dinner'), { qty, unit } = dinner.items.find(({ food }) => food === 'olive_oil');
    assert.ok(unit === 'ml' && qty >= 3 && qty <= 30, `${qty}${unit}`);
    assert.ok(dinner.instructions.join(' ').includes('olive oil'));
  }
});
test('olive oil that\'s at home is cooked with and costs nothing', async () => {
  openKitchen({ list: without });
  const plan = await makePlan({ days: '3', pantry: 'olive oil' }, EATS);
  assert.equal(plan.results.olive_oil.atHome, true);
  assert.equal(plan.results.olive_oil.price, 0);
  assert.ok(itemsOf(plan).some(({ food }) => food === 'olive_oil'));
});
test('the days stay on their targets with it', async () => {
  for (const costPriority of BUDGETS) {
    openKitchen({ list: without });
    const { mealPlan } = await makePlan({ costPriority, days: '7' }, EATS);
    for (const { dayNumber, totals } of mealPlan) for (const [kind, room] of [['calories', 0.04], ['protein', 0.1], ['fat', 0.12], ['carbs', 0.1]]) assert.ok(Math.abs(totals[kind] / EATS[kind] - 1) <= room, `${costPriority}, day ${dayNumber}: ${totals[kind]} of ${EATS[kind]} ${kind}`);
  }
});
test('a store without any still has it on the list, at its usual price, and the plan says it wasn\'t found', async () => {
  const { SHELVES } = require('./stand-ins/kitchen'), at = SHELVES.findIndex(({ name }) => name === 'Coles Olive Oil'), [taken] = SHELVES.splice(at, 1);
  try {
    openKitchen({ list: without });
    const { results, budget } = await makePlan({ days: '3' }, EATS), oil = Object.values(results).find(({ originalIngredient }) => /oil/.test(originalIngredient));
    assert.ok(oil, Object.keys(results).join(', '));
    assert.ok(oil.price > 0 || oil.estimate?.price > 0);
    assert.ok(budget.notThere.includes('olive oil') || budget.standIns.some(({ food }) => food === 'olive oil'));
  } finally { SHELVES.splice(at, 0, taken); }
});
test('what the calories need at the least doesn\'t count it', async () => {
  const needed = async (list, form) => { openKitchen({ list }); return (await makePlan({ days: '7', costPriority: 'Extreme Budget', ...form }, EATS)).budget.needed; };
  assert.equal(await needed(without), await needed(without, { avoid: 'olive oil' }));
});

// ── What the meals call it ──
test('"oil" in a meal is the olive oil, also when there\'s another one', () => {
  const find = matcherFor(listed([OATS, row('sesame oil', 'flavour', 20)]));
  for (const name of ['oil', 'cooking oil', 'vegetable oil', 'extra virgin olive oil', 'olive oil']) assert.equal(find(name)?.key, 'olive oil', name);
  assert.equal(find('sesame oil')?.key, 'sesame oil');
  assert.equal(find('truffle oil'), null);
});
test('the AI that makes a day hears that it\'s what the kitchen cooks with', () => {
  const { systemInstruction } = mealPlanPrompt({ day: 1, days: 1, formData: {}, targets: {}, perMeal: { main: {}, snack: {} }, foods: [] });
  assert.match(systemInstruction.parts[0].text, /olive oil/i);
});
