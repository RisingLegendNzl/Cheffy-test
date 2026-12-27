'use strict';
// How much of a food goes on a plate

require('./stand-ins');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { plateFor } = require('../utils/fit-portions');

test('a plate has room for so much of a food, and for more in a bigger meal', () => {
  assert.deepEqual(plateFor('rolled oats', 600), [30, 80]);
  assert.deepEqual(plateFor('rolled oats', 900), [30, 120]);
  assert.deepEqual(plateFor('rolled oats', 1500), plateFor('rolled oats', 960)); // nobody eats a pan full of porridge
  assert.deepEqual(plateFor('chicken breast', 300), [40, 170]); // a snack
  assert.deepEqual(plateFor('jasmine rice', 600, true), [70, 320]); // cooked
});
test('big eaters get a big plate, and still one that somebody would eat', () => {
  const most = (name) => plateFor(name, 960)[1];
  for (const [name, limit] of [['wholemeal wraps', 150], ['wholemeal bread', 190], ['bananas', 260], ['red lentils', 125], ['canned lentils', 290], ['peanut butter', 50], ['free range eggs', 200], ['low fat milk', 480], ['chicken breast', 290], ['tasty cheese', 65], ['jasmine rice', 165], ['almonds', 50]]) assert.ok(most(name) <= limit, `${name}: ${most(name)}`);
  assert.ok(most('potatoes') >= 450 && most('penne pasta') >= 140 && most('free range eggs') >= 200);
});
test('dry lentils aren\'t canned ones', () => {
  assert.ok(plateFor('red lentils', 600)[1] <= 100 && plateFor('dried brown lentils', 600)[1] <= 100);
  assert.ok(plateFor('canned brown lentils', 600)[1] >= 180 && plateFor('canned chickpeas', 600)[1] >= 180);
});
test('a sweet potato is a potato, not a breakfast cereal, and soft noodles aren\'t weighed dry', () => {
  assert.deepEqual(plateFor('sweet potato', 600), plateFor('potatoes', 600));
  assert.deepEqual(plateFor('frozen sweet corn', 600), plateFor('potatoes', 600));
  assert.deepEqual(plateFor('weet-bix', 600), [20, 90]);
  for (const soft of ['hokkien noodles', 'udon noodles', 'singapore noodles', 'fresh egg noodles', 'fresh fettuccine', 'potato gnocchi', 'spinach and ricotta ravioli']) assert.ok(plateFor(soft, 600)[1] >= 220 && plateFor(soft, 600)[0] >= 50, soft);
  assert.deepEqual(plateFor('rice noodles', 600), [25, 100]);
  assert.deepEqual(plateFor('fresh pasta sauce', 600), [30, 220]);
  assert.deepEqual(plateFor('unsweetened almond milk', 600), [60, 320]); // a bowl of porridge takes 250ml
});
test('seasoning is only there for the flavour', () => assert.equal(plateFor('garlic', 600), null));

// ── No more than there is ──
const { fitPortions } = require('../utils/fit-portions');
const PER = { rice: [355, 7, 1, 80], chicken: [125, 20, 5, 0], yoghurt: [97, 9, 5, 4], eggs: [139, 13, 10, 1] };
const item = (key, qty_value, qty_unit = 'g') => ({ key, qty_value, qty_unit });
const gramsOf = ({ qty_value, qty_unit }) => qty_value * (qty_unit === 'egg' ? 50 : 1);
const fit = (items, more) => fitPortions({
  meals: [{ name: 'A', items }], targets: { calories: 900, protein: 55, fat: 25, carbs: 110 }, mealCalories: () => 900, gramsOf,
  macrosOf: (one) => { const [kcal, p, f, c] = PER[one.key]; const grams = gramsOf(one); return { kcal: kcal * grams / 100, p: p * grams / 100, f: f * grams / 100, c: c * grams / 100 }; }, ...more,
})[0].items.map(({ qty_value }) => qty_value);

test('a food never gets more than the most there is for it', () => {
  const items = [item('rice', 100), item('chicken', 150), item('yoghurt', 150)], free = fit(items);
  assert.ok(free[2] > 120, `${free}`);
  const capped = fit(items, { mostOf: ({ key }) => (key === 'yoghurt' ? 117 : Infinity) });
  assert.ok(capped[2] <= 117, `${capped}`);
  assert.ok(capped[0] > 0 && capped[1] >= free[1], 'the others make up for it');
});
test('nor does what is counted', () => {
  const items = [item('rice', 100), item('eggs', 4, 'egg')];
  assert.ok(fit(items)[1] >= 3);
  assert.equal(fit(items, { mostOf: ({ key }) => (key === 'eggs' ? 2.6 : Infinity) })[1], 2);
});

// ── What a dish tastes of stays the way the cook meant it ──
const { portionDay } = require('../utils/portion-day');
const { tableFacts } = require('../utils/nutrition-facts');
const { normalizeKey } = require('../scripts/normalize.js');
const { isForTaste } = require('../utils/fit-portions');

const as = (key, qty_value, qty_unit = 'g', stateHint = 'as_pack') => ({ key, normalizedKey: normalizeKey(key), qty_value, qty_unit, stateHint });
const BREAKFAST = { type: 'Breakfast', name: 'Oats', items: [as('rolled oats', 80, 'g', 'dry'), as('low fat milk', 250, 'ml'), as('banana', 120)] };
/** A day with one dish that matters, and by how much each of its foods changed. */
async function changed(items, targets = { calories: 2400, protein: 140, fat: 75, carbs: 290 }) {
  const day = [BREAKFAST, { type: 'Lunch', name: 'Chicken and Rice', items: [as('chicken breast', 180, 'g', 'raw'), as('jasmine rice', 100, 'g', 'dry'), as('broccoli', 150), as('olive oil', 10, 'ml')] }, { type: 'Dinner', name: 'The Dish', items }];
  const facts = new Map(); for (const { key, normalizedKey } of day.flatMap((meal) => meal.items)) facts.set(normalizedKey, await tableFacts(key));
  const part = (share) => Object.fromEntries(Object.entries(targets).map(([kind, value]) => [kind, value * share]));
  const { meals, totals } = portionDay(1, day, { facts, targets, perMeal: { main: part(1 / 3), snack: part(0) }, log() {} });
  return { by: Object.fromEntries(meals[2].items.map(({ key, qty_value }, i) => [key, qty_value / items[i].qty_value])), off: Math.abs(totals.calories / targets.calories - 1) };
}
const RISOTTO = [as('arborio rice', 85, 'g', 'dry'), as('chicken stock', 350, 'ml'), as('chicken thigh', 150, 'g', 'raw'), as('mushrooms', 100), as('brown onion', 50), as('parmesan', 20), as('olive oil', 12, 'ml'), as('dried thyme', 1)];
const CURRY = [as('beef strips', 150, 'g', 'raw'), as('potatoes', 200), as('light coconut milk', 140, 'ml'), as('red curry paste', 25), as('jasmine rice', 70, 'g', 'dry'), as('oyster sauce', 10, 'ml'), as('fish sauce', 8, 'ml'), as('garam masala', 2), as('brown sugar', 5), as('lime', 20)];

test('a risotto keeps the stock it\'s cooked in, and a curry its paste and sauces', async () => {
  const risotto = await changed(RISOTTO), curry = await changed(CURRY);
  assert.ok(risotto.by['chicken stock'] > 0.75 && risotto.by['chicken stock'] < 1.6, `stock × ${risotto.by['chicken stock']}`);
  for (const key of ['red curry paste', 'oyster sauce', 'fish sauce', 'garam masala', 'brown sugar', 'lime']) assert.ok(curry.by[key] >= 0.5 && curry.by[key] <= 1.6, `${key} × ${curry.by[key]}`);
  assert.ok(risotto.off < 0.03 && curry.off < 0.03, `${risotto.off}, ${curry.off}`);
});
test('sauces and sugar aren\'t there to reach the protein or the carbs', async () => {
  const dish = [as('firm tofu', 150), as('jasmine rice', 70, 'g', 'dry'), as('soy sauce', 15, 'ml'), as('honey', 8), as('tomato paste', 10)];
  const { by } = await changed(dish, { calories: 2400, protein: 190, fat: 60, carbs: 270 });
  for (const key of ['soy sauce', 'honey', 'tomato paste']) assert.ok(by[key] <= 1.7, `${key} × ${by[key]}`); // 1.6, in round numbers
});
test('far too much of a sauce comes down to what a dish can take', async () => {
  const { by } = await changed([as('chicken breast', 180, 'g', 'raw'), as('jasmine rice', 80, 'g', 'dry'), as('soy sauce', 150, 'ml'), as('broccoli', 150)]);
  assert.ok(by['soy sauce'] * 150 <= 95, `${by['soy sauce'] * 150} ml`);
});
test('spices, herbs and what\'s used by the teaspoon are seasoning, however they are written', () => {
  for (const name of ['garam masala', 'nutmeg', 'ground cardamom', 'cloves', 'saffron', 'sumac', 'za\'atar', 'ras el hanout', 'dukkah', 'dried oregano', 'dried thyme', 'fresh thyme', 'fresh rosemary', 'chives', 'bay leaves', 'cumin seeds', 'mustard seeds', 'fennel seeds', 'sichuan peppercorns', 'lemongrass', 'kaffir lime leaves',
    'chicken stock cubes', 'vegetable stock powder', 'vanilla essence', 'nutritional yeast', 'cajun seasoning', 'chinese five spice', 'ginger', 'red chilli', 'sea salt', 'black pepper', 'smoked paprika', 'curry powder', 'baking powder']) assert.equal(plateFor(name, 600), null, name);
});
test('foods with a seasoning in their name are still food', () => {
  for (const name of ['garlic bread', 'chilli tuna', 'herb and garlic chicken', 'lemon pepper tuna', 'salt reduced chickpeas', 'peppermint tea', 'vanilla yoghurt', 'ginger biscuits', 'cinnamon granola', 'garlic butter', 'basil pesto', 'herb mayonnaise', 'red capsicum', 'chilli beans', 'coriander naan']) assert.ok(plateFor(name, 600), name);
});
test('a thickener, a cereal and a squeeze of lemon have a size of their own', () => {
  assert.ok(plateFor('cornflour', 600)[1] <= 30);
  assert.ok(plateFor('corn flakes', 600)[0] <= 30);
  assert.ok(plateFor('lemon', 600)[1] <= 100 && plateFor('lime juice', 600)[1] <= 100);
  assert.ok(plateFor('chicken stock', 600)[1] >= 400);
  assert.ok(plateFor('anchovies', 600)[1] <= 60 && plateFor('capers', 600)[1] <= 60);
});
test('what\'s only there for its taste is known as that', () => {
  for (const name of ['soy sauce', 'garlic', 'lemon', 'chicken stock', 'dijon mustard', 'honey', 'red wine vinegar', 'gochujang', 'worcestershire sauce', 'sea salt flakes', 'reduced salt soy sauce', 'salt reduced chicken stock']) assert.equal(isForTaste(name), true, name);
  for (const name of ['chicken breast', 'canned diced tomatoes', 'passata', 'light coconut milk', 'olive oil', 'brown onion', 'pesto', 'tahini', 'parmesan', 'peanut butter', 'almonds', 'mustard greens', 'honey puffs', 'herb salad mix', 'chilli con carne', 'no added salt diced tomatoes', 'corn flakes', 'garlic bread']) assert.equal(isForTaste(name), false, name);
});

// ── A dish stays the dish it is ──
const TWO = { oats: [380, 12, 8, 58], milk: [46, 3.6, 1.4, 5], rice: [355, 7, 1, 80], chicken: [110, 22, 2.5, 0], oil: [823, 0, 91, 0], broccoli: [31, 3.5, 0.4, 1], 'peanut butter': [620, 25, 52, 12] };
const macrosIn = (one) => { const [kcal, p, f, c] = TWO[one.key], grams = one.qty_value; return { kcal: kcal * grams / 100, p: p * grams / 100, f: f * grams / 100, c: c * grams / 100 }; };
const PORRIDGE = () => ({ name: 'Porridge', type: 'Breakfast', dish: 'porridge', items: [{ ...item('oats', 80), bond: 'bowl' }, { ...item('milk', 240, 'ml'), bond: 'bowl' }, item('peanut butter', 20)] });
const BOWL = (chicken = 160) => ({ name: 'Bowl', type: 'Lunch', dish: `bowl ${chicken}`, items: [item('rice', 90), item('chicken', chicken), item('broccoli', 120), item('oil', 10, 'ml')] });
const ask = (meals, targets, more) => fitPortions({ meals, targets, mealCalories: () => targets.calories / 2, macrosOf: macrosIn, gramsOf: ({ qty_value }) => qty_value, ...more });

test('oats keep three times as much milk, whatever the day needs', () => {
  for (const targets of [{ calories: 1300, protein: 75, fat: 40, carbs: 160 }, { calories: 1500, protein: 60, fat: 50, carbs: 210 }, { calories: 1100, protein: 80, fat: 35, carbs: 110 }]) {
    const [{ items: [oats, milk] }] = ask([PORRIDGE(), BOWL()], targets);
    assert.ok(Math.abs(milk.qty_value / oats.qty_value - 3) < 0.25, `${oats.qty_value}g and ${milk.qty_value}ml`);
  }
});
test('no food grows or shrinks so much that it\'s another dish', () => {
  const [, { items }] = ask([PORRIDGE(), BOWL()], { calories: 1500, protein: 140, fat: 30, carbs: 160 });
  const given = BOWL().items;
  items.forEach(({ key, qty_value: amount }, i) => assert.ok(amount >= 0.55 * given[i].qty_value && amount <= 1.7 * given[i].qty_value, `${key}: ${amount} of ${given[i].qty_value}`));
});
test('a dish keeps most of what it\'s named after, however little fat there should be', () => {
  // On 27 December 2026 a day short of carbs got mac and cheese with 25g of cheese on 160g of pasta
  const per = { pasta: [355, 12, 2, 71], 'tasty cheese': [410, 25, 34, 1], 'full cream milk': [65, 3.4, 3.5, 5], 'frozen peas': [74, 5, 0.6, 9] };
  const macrosOf = (one) => { const [kcal, p, f, c] = per[one.key], share = one.qty_value / 100; return { kcal: kcal * share, p: p * share, f: f * share, c: c * share }; };
  const mac = { name: 'Baked Mac and Cheese with Peas', items: [item('pasta', 120), { ...item('tasty cheese', 70), isNamed: true }, item('full cream milk', 200), item('frozen peas', 100)] };
  for (const isLoose of [false, true]) {
    const [{ items }] = fitPortions({ meals: [mac], targets: { calories: 980, protein: 45, fat: 18, carbs: 150 }, mealCalories: () => 980, gramsOf: ({ qty_value }) => qty_value, macrosOf, isLoose });
    assert.ok(items[1].qty_value >= 45, `${items[1].qty_value}g of cheese`);
  }
});
test('the same dish on two days is the same recipe, and both days are on their targets', () => {
  const targets = { calories: 1300, protein: 78, fat: 40, carbs: 155 }, meals = [PORRIDGE(), BOWL(), PORRIDGE(), BOWL(130)];
  const fitted = ask(meals, targets, { dayOf: (meal) => (meals.indexOf(meal) < 2 ? 1 : 2) });
  assert.deepEqual(fitted[0].items.map(({ qty_value }) => qty_value), fitted[2].items.map(({ qty_value }) => qty_value));
  for (const day of [fitted.slice(0, 2), fitted.slice(2)]) {
    const total = (kind) => day.flatMap(({ items }) => items).reduce((sum, one) => sum + macrosIn(one)[kind], 0);
    assert.ok(Math.abs(total('kcal') / targets.calories - 1) < 0.025 && Math.abs(total('p') / targets.protein - 1) < 0.08, `${total('kcal')} kcal, ${total('p')}g`);
  }
});
