'use strict';
// Whole plans, with a pretend AI and a pretend Coles (tests/stand-ins/kitchen.js)

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { openKitchen, makePlan, COOKBOOK, SHELVES } = require('./stand-ins/kitchen');

const packs = import('../web/src/helpers/packs.js'), nutrition = import('../web/src/helpers/nutrition.js');
const itemsOf = ({ mealPlan }) => mealPlan.flatMap(({ meals }) => meals).flatMap(({ items }) => items);
const priceOf = async ({ results }) => (await packs).priceList(results).total;

// ── What was there before ──
test('foods whose label could not be read are marked in the plan', async () => {
  openKitchen({ labels: async () => { throw Object.assign(new Error('429'), { response: { status: 429, headers: {}, data: { message: 'You have exceeded the MONTHLY quota' } } }); } });
  const { results } = await makePlan(), known = Object.values(results).filter(({ facts }) => facts);
  assert.ok(known.length > 5 && known.filter(({ originalIngredient }) => !/salt|pepper/.test(originalIngredient)).some(({ labelMissed }) => labelMissed === true), JSON.stringify(known.map(({ originalIngredient, labelMissed }) => [originalIngredient, labelMissed])));
});
test('foods with a label, or without one at the shop, are not marked', async () => {
  const kitchen = openKitchen(), read = kitchen.labels, noLabel = SHELVES.find(({ name }) => /Rice/.test(name)).id;
  kitchen.labels = async (params) => (Number(params.product) === noLabel ? { data: {}, headers: {} } : read(params));
  const { results } = await makePlan({ days: '7', cuisine: 'porridge, rice' });
  assert.equal(results.rolled_oats.labelMissed, undefined);
  assert.equal(results.jasmine_rice.labelMissed, undefined);
});
test('the portions are fitted with the labels that were read the second time', async () => {
  let failed = 0;
  const kitchen = openKitchen(), read = kitchen.labels;
  kitchen.labels = async (params) => { if (failed < 4) { failed += 1; throw new Error('timeout of 15000ms exceeded'); } return read(params); };
  const { results, mealPlan } = await makePlan({ cuisine: 'porridge' });
  assert.equal(failed, 4);
  assert.ok(Object.values(results).every(({ labelMissed }) => !labelMissed));
  const breakfast = mealPlan[0].meals[0], { addUp } = await nutrition;
  assert.ok(Math.abs(addUp(breakfast.items, results).parts.reduce((sum, { kcal }) => sum + kcal, 0) - breakfast.subtotal_kcal) < 1);
  const oats = breakfast.items.find(({ food }) => food === 'rolled_oats');
  assert.ok(Math.abs(addUp([oats], results).parts[0].kcal - oats.amount * 3.8) < 1);
});
test('eggs, cooked rice and light cream are counted as what they are', async () => {
  const CREAMY = [['Creamy Tomato Pasta with Chicken', { 'penne pasta': 90, 'cooking cream': 60, 'canned diced tomatoes': 200, 'chicken breast': 120, garlic: 5, 'dried oregano': 1, lemon: 10, 'olive oil': 5 }], ['Creamy Potatoes with Tuna', { potatoes: 350, 'light cooking cream': 60, 'canned tuna in springwater': 100, broccoli: 100, garlic: 5, lemon: 10, 'smoked paprika': 1, 'olive oil': 5 }], ['Egg Fried Rice', { 'cooked jasmine rice': 270, 'free range eggs': 3, 'frozen mixed vegetables': 150, 'soy sauce': 15, garlic: 5, lemon: 5, 'olive oil': 8 }]];
  openKitchen({ dishes: [...CREAMY.map(([name, foods]) => ({ meal: 'Lunch', name, foods })), ...COOKBOOK], extra: [['Coles Cooking Cream', '300ml', 1, [347, 2, 36, 3]], ['Coles Light Cooking Cream', '300ml', 1, [180, 3, 17, 4]]] });
  const plan = await makePlan({ days: '7', costPriority: 'Quality Focus', cuisine: 'creamy tomato pasta, potatoes, fried rice' }), items = itemsOf(plan), { results } = plan;
  const eggs = items.find(({ key }) => /egg/.test(key));
  assert.ok(Math.abs(eggs.amount - eggs.qty * 59.33) < 0.1, `${eggs.qty} eggs, ${eggs.amount}g`);
  assert.ok(Math.abs(results[eggs.food].eggGrams - 59.33) < 0.01);
  const { meals } = plan.mealPlan.find((day) => day.meals.some(({ name }) => name === 'Egg Fried Rice')), rice = meals.find(({ name }) => name === 'Egg Fried Rice').items.find(({ key }) => /rice/.test(key));
  assert.deepEqual([rice.key, rice.food], ['jasmine rice', 'jasmine_rice']);
  assert.ok(rice.qty >= 60 && rice.qty <= 150, `${rice.qty}g dry`); // not the 270g it weighs once it's cooked
  const creams = Object.values(results).filter(({ originalIngredient }) => /cream/.test(originalIngredient)).map(({ originalIngredient, facts }) => [originalIngredient, facts.kcal]);
  assert.ok(creams.length > 0);
  for (const [name, kcal] of creams) assert.ok(Math.abs(kcal - (name === 'cooking cream' ? 347 : 180)) < 10, `${name}: ${kcal}`);
});
test('the app adds the plan up to what the server says', async () => {
  openKitchen();
  const { addUp } = await nutrition, { results, mealPlan } = await makePlan({ days: '3' });
  for (const meal of mealPlan.flatMap(({ meals }) => meals)) {
    const kcal = addUp(meal.items, results).parts.reduce((sum, part) => sum + part.kcal, 0);
    assert.ok(Math.abs(kcal - meal.subtotal_kcal) < 1, `${meal.name}: ${kcal} and ${meal.subtotal_kcal}`);
  }
});

// ── One shop for all days ──
const WEEK = { days: '7', eatingOccasions: '5', mealVariety: 'Low Repetition' }, EATS = { calories: 2600, protein: 140, fat: 80, carbs: 310 };
// A day can be this far off for a dish that's the same every time it's there
const onTarget = ({ mealPlan }) => mealPlan.forEach(({ dayNumber, totals }) => { for (const [kind, room] of [['calories', 0.04], ['protein', 0.1], ['fat', 0.16], ['carbs', 0.12]]) assert.ok(Math.abs(totals[kind] / EATS[kind] - 1) <= room, `day ${dayNumber}: ${totals[kind]} of ${EATS[kind]} ${kind}`); });

test('all days cook from one shop, with every food priced', async () => {
  const { asked } = openKitchen(), plan = await makePlan({ ...WEEK, costPriority: 'Extreme Budget' }, EATS);
  const questions = asked.filter((prompt) => /"dishes"/.test(prompt));
  assert.equal(questions.length, 4); // one for every kind of meal in a week, all at the same time
  assert.equal(plan.mealPlan.length, 7);
  for (const { key, food } of itemsOf(plan)) assert.ok(plan.results[food]?.price > 0, key);
  assert.ok(Object.keys(plan.results).length <= 31, `${Object.keys(plan.results).length} foods`); // hardly any repeats, and still a normal trolley
  onTarget(plan);
});
test('each budget is another shop, inside its own range', async () => {
  const totals = [], lists = [];
  for (const costPriority of ['Extreme Budget', 'Best Value', 'Quality Focus']) {
    openKitchen({ swaps: (prompt) => [...prompt.matchAll(/^(\d+)\. .*Options:/gm)].map(([, food]) => ({ food: Number(food), option: 1, why: 'Better' })) });
    const plan = await makePlan({ ...WEEK, costPriority }, EATS);
    onTarget(plan);
    totals.push(await priceOf(plan)); lists.push(Object.keys(plan.results));
    assert.equal(plan.budget.choice, costPriority);
    assert.ok(totals.at(-1) <= plan.budget.to, `${costPriority}: ${totals.at(-1)}`);
  }
  assert.ok(totals[0] < totals[1] && totals[1] < totals[2], totals.join(', '));
  assert.ok(lists[2].some((key) => /salmon/.test(key)));
  assert.ok(!lists[0].some((key) => /salmon/.test(key)));
});
test('better products are bought when there is money for them, and the plan says why', async () => {
  openKitchen({ swaps: (prompt) => { const offer = /^(\d+)\. chicken breast/m.exec(prompt); return offer ? [{ food: Number(offer[1]), option: 1, why: 'Free range' }] : []; } });
  const { results, budget } = await makePlan({ days: '7', eatingOccasions: '3', mealVariety: 'High Repetition', costPriority: 'Quality Focus', cuisine: 'chicken' }, EATS);
  const chicken = results.chicken_breast;
  assert.equal(chicken.productName, 'Free Range Chicken Breast Fillets');
  assert.deepEqual(budget.better.map(({ food, product, instead, why }) => [food, product, instead, why]), [['chicken breast', 'Free Range Chicken Breast Fillets', 'Coles Chicken Breast Fillets', 'Free range']]);
  assert.ok(budget.better[0].extra > 0);
});
test('the cheapest tier never pays more for a better product', async () => {
  const { asked } = openKitchen();
  const { budget } = await makePlan({ ...WEEK, costPriority: 'Extreme Budget' }, EATS);
  assert.ok(!asked.some((prompt) => /"swaps"/.test(prompt)));
  assert.deepEqual(budget.better, []);
});
test('the plan has what the budget summary needs', async () => {
  openKitchen({ extra: [['Coles Red Capsicum', 'each', 1.7, [26, 1, 0.2, 5]], ['Coles Frozen Spinach', '250g', 1.25, [25, 3, 0.4, 1]], ['Coles Brown Onions', '1kg', 2.5, [35, 1, 0.1, 7]], ['Coles Ground Cinnamon', '35g', 1.5, [250, 4, 1, 80]]] }); // what shops always have
  const { budget } = await makePlan({ ...WEEK, costPriority: 'Extreme Budget' }, EATS);
  assert.deepEqual([budget.tier, budget.from, budget.to, budget.headroom, budget.days], ['Low', 80, 100, 12, 7]);
  assert.ok(budget.philosophy.length > 0);
  assert.ok(budget.needed > 20 && budget.needed < 100, `${budget.needed}`);
  assert.deepEqual(budget.targets, EATS);
  assert.deepEqual([budget.asked, budget.standIns, budget.noNumbers], [[], [], []]);
  assert.deepEqual(budget.notThere, []);
});
test('the cheapest tier gives up variety before it goes over its range', async () => {
  openKitchen();
  const eats = { calories: 3600, protein: 187, fat: 108, carbs: 439 }, plan = await makePlan({ ...WEEK, costPriority: 'Extreme Budget' }, eats);
  assert.ok(plan.budget.needed < 100, `$${plan.budget.needed}`);
  assert.ok(await priceOf(plan) <= 106, `$${await priceOf(plan)}`); // the portions can take a pack more than was planned
  plan.mealPlan.forEach(({ totals }) => assert.ok(Math.abs(totals.calories / eats.calories - 1) < 0.04, `${totals.calories}`));
});
test('what the targets need is bought on any budget, and the tier stays what it is', async () => {
  openKitchen();
  const eats = { calories: 5000, protein: 260, fat: 150, carbs: 610 }, plan = await makePlan({ ...WEEK, costPriority: 'Extreme Budget' }, eats);
  assert.equal(plan.budget.tier, 'Low');
  assert.ok(plan.budget.needed > plan.budget.from + plan.budget.headroom, `$${plan.budget.needed}`);
  assert.ok(await priceOf(plan) >= plan.budget.needed - 5);
  assert.deepEqual(plan.budget.targets, eats);
  plan.mealPlan.forEach(({ totals }) => assert.ok(Math.abs(totals.calories / eats.calories - 1) < 0.05, `${totals.calories}`));
});
test('a food the shop does not have is said, and the plan does without', async () => {
  openKitchen({ dishes: COOKBOOK.map((dish) => (dish.meal === 'Snack' ? { ...dish, foods: { ...dish.foods, mango: 50 } } : dish)) });
  const plan = await makePlan({ ...WEEK, costPriority: 'Best Value' }, EATS);
  assert.ok(plan.budget.notThere.includes('mango'), plan.budget.notThere.join(', '));
  assert.ok(!itemsOf(plan).some(({ key }) => key === 'mango'));
});
test('what is at home is cooked with, and is not on the bill', async () => {
  openKitchen();
  const plan = await makePlan({ ...WEEK, costPriority: 'Extreme Budget', pantry: 'rice, olive oil' }, EATS), rice = plan.results.jasmine_rice;
  assert.equal(rice.atHome, true);
  assert.deepEqual(rice.allProducts, []);
  assert.ok(itemsOf(plan).some(({ food }) => food === 'jasmine_rice'));
  onTarget(plan);
});
test('a seasoning the shop does not have is not in the dish either', async () => {
  openKitchen({ dishes: COOKBOOK.map((dish) => (dish.meal === 'Dinner' ? { ...dish, foods: { ...dish.foods, 'truffle oil': 5 } } : dish)) });
  const plan = await makePlan({ ...WEEK, costPriority: 'Best Value' }, EATS);
  assert.ok(!itemsOf(plan).some(({ key }) => /truffle/.test(key)));
  assert.ok(!Object.keys(plan.results).some((key) => /truffle/.test(key)));
});
