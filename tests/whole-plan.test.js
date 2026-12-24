'use strict';
// Whole plans, with a pretend AI and a pretend Coles (tests/stand-ins/kitchen.js)

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { openKitchen, makePlan, LIST, SHELVES } = require('./stand-ins/kitchen');

const packs = import('../web/src/helpers/packs.js'), nutrition = import('../web/src/helpers/nutrition.js');
const itemsOf = ({ mealPlan }) => mealPlan.flatMap(({ meals }) => meals).flatMap(({ items }) => items);
const priceOf = async ({ results }) => (await packs).priceList(results).total;

// ── What was there before ──
test('foods whose label could not be read are marked in the plan', async () => {
  openKitchen({ labels: async () => { throw Object.assign(new Error('429'), { response: { status: 429, headers: {}, data: { message: 'You have exceeded the MONTHLY quota' } } }); } });
  const { results } = await makePlan();
  assert.equal(results.rolled_oats.labelMissed, true);
});
test('foods with a label, or without one at the shop, are not marked', async () => {
  const kitchen = openKitchen(), read = kitchen.labels, noLabel = SHELVES.find(({ name }) => /Rice/.test(name)).id;
  kitchen.labels = async (params) => (Number(params.product) === noLabel ? { data: {}, headers: {} } : read(params));
  const { results } = await makePlan({ days: '7' });
  assert.equal(results.rolled_oats.labelMissed, undefined);
  assert.equal(results.jasmine_rice.labelMissed, undefined);
});
test('the portions are fitted with the labels that were read the second time', async () => {
  let failed = 0;
  const kitchen = openKitchen(), read = kitchen.labels;
  kitchen.labels = async (params) => { if (failed < 4) { failed += 1; throw new Error('timeout of 15000ms exceeded'); } return read(params); };
  const { results, mealPlan } = await makePlan();
  assert.equal(failed, 4);
  assert.ok(Object.values(results).every(({ labelMissed }) => !labelMissed));
  const breakfast = mealPlan[0].meals[0], { addUp } = await nutrition;
  assert.ok(Math.abs(addUp(breakfast.items, results).parts.reduce((sum, { kcal }) => sum + kcal, 0) - breakfast.subtotal_kcal) < 1);
  const oats = breakfast.items.find(({ food }) => food === 'rolled_oats');
  assert.ok(Math.abs(addUp([oats], results).parts[0].kcal - oats.amount * 3.8) < 1);
});
test('eggs, cooked rice and light cream are counted as what they are', async () => {
  const kitchen = openKitchen({ list: [...LIST, { key: 'cooking cream', role: 'dairy', amount: 300, days: [1] }, { key: 'light cooking cream', role: 'dairy', amount: 300, days: [1] }].sort((a, b) => /cream|egg/.test(b.key) - /cream|egg/.test(a.key)) });
  SHELVES.push({ id: 91, name: 'Coles Cooking Cream', size: '300ml', price: 1, label: {} }, { id: 92, name: 'Coles Light Cooking Cream', size: '300ml', price: 1, label: {} });
  const usual = kitchen.cook;
  kitchen.cook = (prompt) => { const { meals } = usual(prompt); meals[1].items = meals[1].items.filter(({ key }) => key !== 'jasmine rice').concat({ key: 'cooked jasmine rice', qty_value: 250, qty_unit: 'g', stateHint: 'as_pack' }); return { meals }; };
  const plan = await makePlan({ days: '7', costPriority: 'Quality Focus', mealVariety: 'Low Repetition' }), items = itemsOf(plan), { results } = plan;
  SHELVES.splice(-2);

  const eggs = items.find(({ key }) => /egg/.test(key));
  assert.ok(Math.abs(eggs.amount - eggs.qty * 59.33) < 0.1, `${eggs.qty} eggs, ${eggs.amount}g`);
  assert.ok(Math.abs(results[eggs.food].eggGrams - 59.33) < 0.01);
  const cooked = items.find(({ key }) => key === 'cooked jasmine rice');
  assert.equal(cooked.food, 'jasmine_rice');
  assert.ok(Math.abs(cooked.bought - cooked.amount / 3) < 0.1);
  const [full, light] = ['cooking cream', 'light cooking cream'].map((name) => results[items.find(({ key }) => key === name).food].facts.kcal);
  assert.deepEqual([full, light], [347, 180]);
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
const onTarget = ({ mealPlan }) => mealPlan.forEach(({ dayNumber, totals }) => { for (const [kind, room] of [['calories', 0.04], ['protein', 0.1], ['fat', 0.12], ['carbs', 0.1]]) assert.ok(Math.abs(totals[kind] / EATS[kind] - 1) <= room, `day ${dayNumber}: ${totals[kind]} of ${EATS[kind]} ${kind}`); });

test('all days cook from one list, with every food priced', async () => {
  const { asked } = openKitchen(), plan = await makePlan({ ...WEEK, costPriority: 'Extreme Budget' }, EATS);
  assert.equal(asked.filter((prompt) => /"menu"/.test(prompt)).length, 1);
  assert.equal(plan.mealPlan.length, 7);
  const known = new Set([...LIST.map(({ key }) => key), 'salt', 'black pepper']);
  for (const { key, food } of itemsOf(plan)) { assert.ok(known.has(key), key); assert.ok(plan.results[food].price > 0, key); }
  assert.ok(Object.keys(plan.results).length <= 19 + 9 + 3, `${Object.keys(plan.results).length} foods`); // hardly any repeats: 19 foods, 9 seasonings, and olive oil, salt and pepper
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
  assert.ok(lists[2].includes('salmon_fillet') || lists[2].some((key) => /salmon/.test(key)));
  assert.ok(!lists[0].some((key) => /salmon/.test(key)));
});
test('better products are bought when there is money for them, and the plan says why', async () => {
  openKitchen({ swaps: (prompt) => { const offer = /^(\d+)\. chicken breast/m.exec(prompt); return offer ? [{ food: Number(offer[1]), option: 1, why: 'Free range' }] : []; } });
  const { results, budget } = await makePlan({ ...WEEK, costPriority: 'Quality Focus' }, EATS);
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
  openKitchen();
  const { budget } = await makePlan({ ...WEEK, costPriority: 'Extreme Budget' }, EATS);
  assert.deepEqual([budget.tier, budget.from, budget.to, budget.headroom, budget.days], ['Low', 80, 100, 12, 7]);
  assert.ok(budget.philosophy.length > 0);
  assert.ok(budget.needed > 20 && budget.needed < 100, `${budget.needed}`);
  assert.deepEqual(budget.targets, EATS);
  assert.ok(budget.leftOut.includes('salmon fillets'), budget.leftOut.join(', '));
  assert.deepEqual(budget.notThere, []);
});
test('the cheapest tier gives up variety before it goes over its low end', async () => {
  openKitchen();
  const eats = { calories: 3600, protein: 187, fat: 108, carbs: 439 }, plan = await makePlan({ ...WEEK, costPriority: 'Extreme Budget' }, eats);
  assert.ok(plan.budget.needed < 80, `$${plan.budget.needed}`);
  assert.ok(await priceOf(plan) <= 84, `$${await priceOf(plan)}`); // the portions can take a pack more than was planned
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
  openKitchen({ list: [{ key: 'mango', role: 'fruit', amount: 500, days: [1, 2], pack: 500, price: 4 }, ...LIST] });
  const plan = await makePlan({ ...WEEK, costPriority: 'Extreme Budget' }, EATS);
  assert.deepEqual(plan.budget.notThere, ['mango']);
  assert.ok(!itemsOf(plan).some(({ key }) => key === 'mango'));
});
test('what is at home is cooked with, and is not on the bill', async () => {
  openKitchen({ list: LIST.map((food) => (/rice|oil/.test(food.key) ? { ...food, home: true } : food)) });
  const plan = await makePlan({ ...WEEK, costPriority: 'Extreme Budget', pantry: 'rice, olive oil' }, EATS), rice = plan.results.jasmine_rice;
  assert.equal(rice.atHome, true);
  assert.deepEqual(rice.allProducts, []);
  assert.ok(itemsOf(plan).some(({ food }) => food === 'jasmine_rice'));
  onTarget(plan);
});
test('a food the meals make up is not bought', async () => {
  const kitchen = openKitchen(), usual = kitchen.cook;
  kitchen.cook = (prompt) => { const { meals } = usual(prompt); meals[2].items.push({ key: 'truffle oil', qty_value: 10, qty_unit: 'ml', stateHint: 'as_pack' }); return { meals }; };
  const plan = await makePlan({ ...WEEK, costPriority: 'Extreme Budget' }, EATS);
  assert.ok(!itemsOf(plan).some(({ key }) => /truffle/.test(key)));
  assert.ok(!Object.keys(plan.results).some((key) => /truffle/.test(key)));
});
