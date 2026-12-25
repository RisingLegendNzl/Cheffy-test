'use strict';
// What someone asked for is in the plan, whatever the budget. And a food without numbers gets them from its label, or not at all.

require('./stand-ins');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { wishesIn } = require('../utils/wishes');
const { openKitchen, makePlan, COOKBOOK, SHELVES } = require('./stand-ins/kitchen');

const dishOf = (...names) => ({ name: 'A dish', foods: names.map((name) => ({ name })) });
/** The foods that are what a text asks for, and what it asks for that none of them is */
const askedOf = (text, ...names) => names.filter((name) => wishesIn(text).some(({ isMet }) => isMet(dishOf(name))));
const missedIn = (text, ...names) => wishesIn(text).filter(({ isMet }) => !isMet(dishOf(...names))).map(({ said }) => said);

// ── What a text asks for ──
test('a food in the text is asked for, whatever the shop calls it', () => {
  assert.deepEqual(askedOf('Steak with peppercorn sauce', 'rolled oats', 'canned tuna', 'sirloin steak'), ['sirloin steak']);
  assert.deepEqual(askedOf('I want steak!', 'canned tuna', 'beef rump'), ['beef rump']);
  assert.deepEqual(askedOf('Clean high-protein — grilled salmon, chicken stir-fry, fresh bowls', 'white rice', 'salmon fillets', 'chicken thigh', 'chicken breast'), ['salmon fillets', 'chicken thigh', 'chicken breast']);
  assert.deepEqual(askedOf('spicy comfort food with herbs', 'white rice', 'fresh parsley', 'chilli flakes'), []);
  assert.deepEqual(askedOf('', 'sirloin steak'), []);
  assert.deepEqual(missedIn('something for a dinner with a glass of wine', 'white rice'), []);
});
test('what they do not want is not asked for', () => {
  for (const text of ['No steak please', "I don't like steak", 'Italian, without steak or mushrooms', "allergic to steak", 'anything but steak']) assert.deepEqual(askedOf(text, 'sirloin steak', 'mushrooms'), [], text);
  assert.deepEqual(askedOf('No mushrooms, but steak would be great', 'mushrooms', 'sirloin steak'), ['sirloin steak']);
});
test('of two foods with "or" between them, one is enough', () => {
  assert.deepEqual(missedIn('chicken or beef with rice', 'chicken breast', 'white rice'), []);
  assert.deepEqual(missedIn('chicken or beef with rice', 'tofu').length, 2);
});
// ── A whole plan ──
const withShelf = async (rows, work) => {
  rows.forEach((row, i) => SHELVES.push({ id: 300 + i, label: {}, ...row }));
  try { await work(); } finally { SHELVES.splice(-rows.length); }
};
const STEAK = { name: 'Coles Beef Sirloin Steak', size: '300g', price: 15 };
const STEAK_DINNER = { meal: 'Dinner', name: 'Seared Steak with Garlic Potatoes and Broccoli', foods: { 'sirloin steak': 180, potatoes: 300, broccoli: 120, garlic: 5, lemon: 10, 'olive oil': 10 } }, WITH_STEAK = [STEAK_DINNER, ...COOKBOOK];
const ONE_DAY = { days: '1', costPriority: 'Quality Focus' }, EATS = { calories: 2220, protein: 120, fat: 62, carbs: 296 };
const itemsOf = ({ mealPlan }) => mealPlan.flatMap(({ meals }) => meals).flatMap(({ items }) => items);
const steakIn = (plan) => itemsOf(plan).filter(({ food }) => /steak/.test(food)).reduce((sum, { amount }) => sum + amount, 0);

test('steak goes when nobody asked for it, and stays when they did', () => withShelf([STEAK], async () => {
  openKitchen({ dishes: WITH_STEAK });
  assert.equal(steakIn(await makePlan({ ...ONE_DAY, costPriority: 'Extreme Budget' }, EATS)), 0, 'the test needs a budget that leaves steak out');
  for (const costPriority of ['Extreme Budget', 'Best Value', 'Quality Focus']) {
    openKitchen({ dishes: WITH_STEAK });
    const plan = await makePlan({ ...ONE_DAY, costPriority, cuisine: 'Steak with peppercorn sauce' }, EATS);
    assert.ok(steakIn(plan) >= 100, `${costPriority}: ${steakIn(plan)}g of steak`);
    assert.ok(plan.budget.asked.includes('steak'), plan.budget.asked.join(', '));
    assert.ok(plan.results[itemsOf(plan).find(({ food }) => /steak/.test(food)).food].price > 0);
    assert.ok(Math.abs(plan.mealPlan[0].totals.calories / EATS.calories - 1) < 0.05, `${plan.mealPlan[0].totals.calories} kcal`);
  }
}));
test('in a week it is there too, on a proper plate', () => withShelf([STEAK], async () => {
  openKitchen({ dishes: WITH_STEAK });
  const plan = await makePlan({ days: '7', costPriority: 'Extreme Budget', cuisine: 'steak' }, EATS);
  const plates = itemsOf(plan).filter(({ food }) => /steak/.test(food)).map(({ amount }) => amount);
  assert.ok(plates.length >= 1 && Math.max(...plates) >= 100, plates.join());
}));
test('a menu without it is asked for again', () => withShelf([STEAK], async () => {
  let menus = 0;
  openKitchen({ menu: (usual, _, { Dinner }) => { if (!Dinner) return usual; menus += 1; return menus === 1 ? usual : [STEAK_DINNER, ...usual]; } });
  const plan = await makePlan({ ...ONE_DAY, cuisine: 'steak' }, EATS);
  assert.equal(menus, 2);
  assert.ok(steakIn(plan) > 0);
}));

// ── No made-up numbers ──
const numbers = (kcal, protein, fat, carbs) => ({ nutrition: { serving_size: '100g', servings_per_package: 1, panels: [{ basis: 'Per 100g', nutrients: [['Energy', Math.round(kcal * 4.184), 'kJ'], ['Protein', protein, 'g'], ['Fat Total', fat, 'g'], ['Carbohydrate', carbs, 'g']].map(([name, amount, unit]) => ({ name, amount, unit })) }] } });
const PUDDING = { meal: 'Lunch', name: 'Moonroot Stir-Fry with Chicken', foods: { moonroot: 220, 'chicken breast': 130, 'frozen mixed vegetables': 150, 'soy sauce': 15, garlic: 5, 'olive oil': 8 } }; // a food that's in no table
test('a food that is not in the table is planned with its label', () => withShelf([{ name: 'Coles Moonroot', size: '440g', price: 1.5, label: numbers(155, 5, 1.5, 29) }], async () => {
  openKitchen({ dishes: [PUDDING, ...COOKBOOK] });
  const plan = await makePlan({ days: '3', cuisine: 'stir fry' }, EATS), moonroot = Object.values(plan.results).find(({ originalIngredient }) => originalIngredient === 'moonroot');
  assert.ok(moonroot, Object.keys(plan.results).join(', '));
  assert.equal(moonroot.facts.source, 'missing'); // the table still has nothing for it
  assert.equal(moonroot.allProducts.find(({ url }) => url === moonroot.currentSelectionURL).label.used, true);
  plan.mealPlan.forEach(({ totals }) => assert.ok(Math.abs(totals.calories / EATS.calories - 1) < 0.05, `${totals.calories} kcal`));
}));
test('without a label either the dish isn\'t made, and the plan says so when they asked for it', () => withShelf([{ name: 'Coles Moonroot', size: '440g', price: 1.5 }], async () => {
  openKitchen({ dishes: [{ ...PUDDING, asked: true }, ...COOKBOOK] });
  const plan = await makePlan({ days: '3', cuisine: 'moonroot' }, EATS);
  assert.ok(!itemsOf(plan).some(({ key }) => /moonroot/.test(key)));
  assert.deepEqual(plan.budget.noNumbers, ['moonroot']);
}));
test('nothing in a plan is estimated', async () => {
  openKitchen();
  const { results } = await makePlan({ days: '7' });
  for (const { facts, originalIngredient } of Object.values(results)) assert.ok(['table', 'missing'].includes(facts.source), originalIngredient);
  assert.equal(results.black_pepper.facts.protein, 10.4);
});
