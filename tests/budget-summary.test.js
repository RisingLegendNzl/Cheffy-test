'use strict';
// What the app says about a plan's shopping: what it costs, what of that is eaten, and how that is next to the budget

require('./stand-ins');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { budgetFor } = require('../utils/budget');

const packs = import('../web/src/helpers/packs.js'), helpers = import('../web/src/helpers/budget.js');
const food = (name, totalGramsRequired, product, more) => ({ originalIngredient: name, normalizedKey: name, totalGramsRequired, requested_unit: 'g', currentSelectionURL: product?.url || '#', allProducts: product ? [product] : [], ...more });
const product = (price, size, more) => ({ name: size, url: `${size}${price}`, price, size, ...more });
const near = (value, wanted) => assert.ok(Math.abs(value - wanted) < 0.02, `${value} instead of ${wanted}`);

// ── What it costs ──
test('the checkout pays for whole packs, and only a part of those is eaten', async () => {
  const { lines, total, eaten } = (await packs).priceList({ rice: food('rice', 250, product(2, '1kg')), milk: food('milk', 1500, product(2, '1L')) });
  assert.equal(total, 6);
  near(eaten, 0.5 + 3);
  assert.deepEqual([lines.rice.left, lines.milk.left], [750, 500]);
});
test('what is at home costs nothing', async () => {
  const { lines, total, eaten } = (await packs).priceList({ oil: food('oil', 100, null, { atHome: true, source: 'home' }) });
  assert.deepEqual([lines.oil.cost, lines.oil.atHome, total, eaten], [0, true, 0, 0]);
});
test('a food without a price has its usual one, marked as an estimate', async () => {
  const { lines, total, guessed } = (await packs).priceList({ oats: food('oats', 900, null, { estimate: { price: 2, size: '750g', pack_grams: 750 } }), rice: food('rice', 250, product(3, '1kg')), chicken: food('chicken', 600, product(12, 'approx. 700g')) });
  assert.deepEqual([lines.oats.cost, lines.oats.units, lines.oats.isGuess, lines.rice.isGuess, lines.chicken.isGuess], [4, 2, true, false, true]); // sold by weight
  assert.deepEqual([total, guessed], [19, 16]);
});
test('a food that was not found still has no cost', async () => assert.equal((await packs).priceList({ x: food('x', 100, null) }).lines.x.cost, null));

// ── The summary ──
const targets = { calories: 2000, protein: 100, fat: 60, carbs: 250 };
const plan = (days, off = {}) => Array.from({ length: days }, (_, i) => ({ dayNumber: i + 1, meals: [], totals: { ...targets, ...off[i + 1] } }));
const facts = (choice, more = {}, days = 7) => ({ ...budgetFor(choice, days), targets, needed: 60, better: [], leftOut: [], notThere: [], ...more });
const costing = (price, eatenPart = 0.5) => ({ rice: food('rice', 1000 * eatenPart, product(price, '1kg')) });
const rowsOf = async (budget, price, mealPlan = plan(budget.days)) => Object.fromEntries((await helpers).budgetRows({ budget, results: costing(price), mealPlan }).map(({ id, value, note = '' }) => [id, `${value} | ${note}`]));

test('it has all ten points, in order', async () => {
  const rows = (await helpers).budgetRows({ budget: facts('Extreme Budget'), results: costing(84), mealPlan: plan(7) });
  assert.deepEqual(rows.map(({ id }) => id), ['tier', 'philosophy', 'range', 'total', 'eaten', 'headroom', 'daily', 'macros', 'changes', 'over']);
  assert.ok(rows.every(({ label, value }) => label && value));
});
test('the costs are those of the list as it is now', async () => {
  const rows = await rowsOf(facts('Extreme Budget'), 84);
  assert.match(rows.range, /\$80 to \$100/); assert.match(rows.total, /^\$84\.00/); assert.match(rows.eaten, /^\$42\.00.*\$42\.00/); assert.match(rows.daily, /^\$6\.00.*\$12\.00/);
});
test('low uses headroom from its low end on, and says how much there is', async () => {
  assert.match((await rowsOf(facts('Extreme Budget'), 70)).headroom, /^None/);
  assert.match((await rowsOf(facts('Extreme Budget'), 84)).headroom, /^\$4\.00 of \$12\.00/);
  assert.match((await rowsOf(facts('Extreme Budget', { needed: 97 }), 98)).headroom, /^\$12\.00 of \$12\.00.*\$6\.00/); // more, but inside the range
});
test('the other tiers only use it for what the targets need', async () => {
  assert.match((await rowsOf(facts('Best Value'), 125)).headroom, /^None.*\$60/);
  assert.match((await rowsOf(facts('Best Value', { needed: 108 }), 125)).headroom, /^\$8\.00 of \$15\.00/);
});
test('it says which days miss which target', async () => {
  assert.match((await rowsOf(facts('Best Value'), 120)).macros, /every day/i);
  const { macros } = await rowsOf(facts('Best Value'), 120, plan(7, { 3: { fat: 45 } }));
  assert.match(macros, /1 day/); assert.match(macros, /Wed.*fat 45g of 60g/);
});
test('it says what was left out, swapped and not there', async () => {
  const { changes } = await rowsOf(facts('Best Value', { leftOut: ['salmon', 'prawns'], notThere: ['mango'], better: [{ food: 'eggs', product: 'Free Range Eggs', instead: 'Eggs', extra: 2.5, why: 'Free range' }] }), 120);
  for (const part of [/salmon and prawns/, /mango/, /Free Range Eggs.*\$2\.50.*free range/i]) assert.match(changes, part);
  assert.match((await rowsOf(facts('Best Value'), 120)).changes, /^None/);
});
test('going over is explained, with the least extra that is needed', async () => {
  assert.match((await rowsOf(facts('Extreme Budget'), 90)).over, /^No.*\$10\.00/);
  const { over } = await rowsOf(facts('Extreme Budget', { needed: 112 }), 115);
  assert.match(over, /^\$15\.00 over/); assert.match(over, /at least \$12\.00 more/); assert.match(over, /hasn't changed your tier/);
  assert.match((await rowsOf(facts('Extreme Budget', { needed: 20 }, 1), 30)).over, /whole packs/);
  assert.match((await rowsOf(facts('Extreme Budget'), 130)).over, /cheaper products/);
});
test('over the budget it says what olive oil, salt and pepper are of that, since most kitchens have them', async () => {
  const kitchen = { olive_oil: food('olive oil', 36, product(7, '250ml')), salt: food('salt', 12, product(2, '500g')), black_pepper: food('black pepper', 9, product(2.7, '50g')) }, budget = facts('Extreme Budget', {}, 3), { budgetRows } = await helpers;
  const overOf = (results) => budgetRows({ budget, results, mealPlan: plan(3) }).find(({ id }) => id === 'over').note;
  assert.match(overOf({ ...costing(45), ...kitchen }), /Olive oil, salt and black pepper are \$11\.70 of the total.*already at home/i);
  assert.doesNotMatch(overOf({ ...costing(45) }), /olive oil/i);
  assert.doesNotMatch(overOf({ ...costing(5), ...kitchen }), /already at home/i); // inside the range nobody needs to hear it
  assert.match(overOf({ ...costing(45), olive_oil: kitchen.olive_oil }), /Olive oil is \$7\.00/);
});
test('it says what stayed because they asked for it, and what has no nutrition', async () => {
  assert.match((await rowsOf(facts('Extreme Budget', { asked: ['sirloin steak'] }), 130)).over, /You asked for sirloin steak, so that stayed in/);
  assert.doesNotMatch((await rowsOf(facts('Extreme Budget', { asked: ['sirloin steak'] }), 90)).over, /asked/);
  assert.match((await rowsOf(facts('Best Value', { noNumbers: ['moon cheese'] }), 120)).changes, /^1 .*no nutrition label or table entry to count: moon cheese/);
});
test('a plan from before the budgets has no summary', async () => assert.equal((await helpers).budgetRows({ budget: null, results: costing(5), mealPlan: plan(7) }), null));

test('the setup form says what each tier costs', async () => {
  const { budgetOptions, budgetHint } = await helpers;
  assert.deepEqual(budgetOptions.map(({ value, label }) => [value, label]), [['Extreme Budget', 'Low: $80 to $100 a week'], ['Best Value', 'Mid: $100 to $140 a week'], ['Quality Focus', 'High: $140 to $180 a week']]);
  assert.ok(!/3 days/.test(budgetHint('Best Value', 7))); assert.match(budgetHint('Best Value', '3'), /\$43 to \$60 for 3 days/);
  assert.match(budgetHint('Quality Focus', '1'), /can cost more.*whole packs/); assert.ok(!/whole packs/.test(budgetHint('Quality Focus', '5')));
});
test('the budget is saved with a plan', async () => {
  const kept = {}; globalThis.localStorage = { getItem: (key) => kept[key] ?? null, setItem: (key, value) => { kept[key] = value; }, removeItem: (key) => { delete kept[key]; } }; globalThis.sessionStorage = globalThis.localStorage;
  const { cachePlan, getCachedPlan, keepChanges } = await import('../web/src/services/localPlanCache.js'), budget = facts('Best Value');
  cachePlan({ mealPlan: plan(1), results: {}, budget });
  assert.deepEqual(getCachedPlan().budget, budget);
  keepChanges({ mealPlan: plan(1), results: { a: 1 }, uniqueIngredients: [], budget });
  assert.deepEqual(getCachedPlan().budget, budget);
});
