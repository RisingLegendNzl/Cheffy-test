'use strict';
// Diets, allergies and foods to avoid in whole plans: on the list, at the shop, in the meals and in the recipes

const { callApi } = require('./stand-ins');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { openKitchen, makePlan, COOKBOOK } = require('./stand-ins/kitchen');
const { needsIn, notAllowed } = require('../utils/food-needs');
const { askedButNot } = require('../utils/asked-for');
const { menuPrompt, recipePrompt } = require('../utils/plan-prompts');

const textOf = ({ contents }) => contents[0].parts[0].text;
const FORM = { store: 'Coles', costPriority: 'Best Value', mealVariety: 'Balanced Variety', eatingOccasions: '3', gender: 'female', age: '30', height: '170', weight: '65', goal: 'maintain' };
const TARGETS = { calories: 2000, protein: 110, fat: 60, carbs: 240 };
const VEGAN_FOODS = [
  ['Coles Firm Tofu', '450g', 3.5, [125, 14, 7, 1.5], { contains: 'Soy' }], ['Coles Red Lentils', '1kg', 4, [336, 24, 2, 50]], ['Coles Red Kidney Beans', '420g', 1, [98, 7, 0.6, 12]], ['Coles Almond Milk', '1L', 2, [30, 1, 2, 2], { contains: 'Tree Nuts' }],
];
const TOFU = { meal: 'Dinner', name: 'Soy Tofu with Rice and Broccoli', foods: { 'firm tofu': 180, 'jasmine rice': 85, broccoli: 120, 'soy sauce': 15, garlic: 5, lemon: 10, 'olive oil': 10 } }, LENTILS = { meal: 'Lunch', name: 'Red Lentil Stew with Rice', foods: { 'red lentils': 80, 'jasmine rice': 70, 'canned diced tomatoes': 200, 'baby spinach': 60, garlic: 5, 'ground cumin': 2, lemon: 10, 'olive oil': 10 } };
/** What the AI thinks of, with these first */
const and = (...dishes) => [...dishes, ...COOKBOOK];
const foodsIn = ({ results }) => Object.values(results).map(({ originalIngredient }) => originalIngredient);
const productsIn = ({ results }) => Object.values(results).flatMap(({ allProducts }) => allProducts.map(({ name }) => name));

// ── What's asked for ──
test('a food they asked for but can\'t have is named', () => {
  const limits = needsIn({ allergies: ['shellfish'] }), foods = [{ key: 'rice noodles' }, { key: 'rump steak' }];
  assert.deepEqual(askedButNot('Prawns and a steak', foods, limits), [{ food: 'prawns', say: 'shellfish', why: 'allergy' }]);
  assert.deepEqual(askedButNot('cheesy pasta', [{ key: 'vegan cheese' }, { key: 'penne' }], needsIn({ diet: 'vegan' })), []); // there's one they can have
  assert.deepEqual(askedButNot('prawns', foods, needsIn({})), []);
});
test('the AI hears about it in every question, before what they feel like', () => {
  const formData = { ...FORM, diet: 'vegetarian', allergies: ['peanut'], avoid: 'mushrooms', cuisine: 'burgers' }, ask = (types, form = formData) => textOf(menuPrompt({ types, days: 3, formData: { ...form, eatingOccasions: '4' }, perMeal: { main: TARGETS, snack: TARGETS }, wishes: form.cuisine ? [form.cuisine] : [] }));
  for (const question of [ask(['Breakfast', 'Snack']), ask(['Lunch', 'Dinner']), textOf(recipePrompt({ name: 'Tofu Bowl', type: 'Lunch', items: [{ key: 'tofu', qty_value: 200, qty_unit: 'g' }] }, [], formData))]) assert.match(question, /vegetarian[^]*peanuts[^]*mushrooms/, question);
  const mains = ask(['Lunch', 'Dinner']);
  assert.ok(mains.indexOf('vegetarian') < mains.indexOf('burgers'));
  assert.doesNotMatch(ask(['Lunch', 'Dinner'], { ...FORM, diet: '', allergies: [], avoid: '' }), /allerg|don't eat/i);
});

// ── Whole plans ──
test('a vegan plan has nothing from animals in it, also when the AI does', async () => {
  const { asked } = openKitchen({ dishes: and(TOFU, LENTILS), extra: VEGAN_FOODS }), plan = await makePlan({ days: '3', diet: 'vegan' }, { protein: 90 });
  const limits = needsIn({ diet: 'vegan' });
  assert.deepEqual([...foodsIn(plan), ...productsIn(plan)].filter((name) => notAllowed(name, limits)), []);
  assert.ok(foodsIn(plan).includes('firm tofu'));
  assert.ok(plan.mealPlan.every(({ meals }) => meals.length === 3));
  assert.ok(asked.filter((prompt) => /"dishes"/.test(prompt)).every((prompt) => /vegan/.test(prompt)));
  assert.equal(plan.about.needs.diet, 'vegan');
  assert.deepEqual(plan.about.needs.notUsed, []);
});
test('with an allergy or something they avoid, no meal has any of it', async () => {
  openKitchen();
  const plan = await makePlan({ days: '7', allergies: ['gluten', 'milk'], avoid: 'salmon' }), limits = needsIn({ allergies: ['gluten', 'milk'], avoid: 'salmon' });
  assert.deepEqual([...foodsIn(plan), ...productsIn(plan)].filter((name) => notAllowed(name, limits)), []);
  assert.ok(foodsIn(plan).includes('jasmine rice'));
  openKitchen();
  assert.ok(!foodsIn(await makePlan({ days: '1', avoid: 'pepper' })).some((name) => /pepper/.test(name))); // nor what every plan has
});
test('a plan without needs is what it was', async () => {
  openKitchen();
  const plan = await makePlan({ days: '1' });
  assert.equal(plan.about.needs, null);
});
test('an allergy wins from what they asked for, and the plan says so', async () => {
  openKitchen({ extra: [['Coles Raw Prawns', '500g', 14, [85, 20, 0.6, 0], { contains: 'Crustacea' }]], dishes: and({ meal: 'Dinner', name: 'Garlic Prawns with Rice', foods: { 'raw prawns': 180, 'jasmine rice': 85, broccoli: 120, garlic: 8, lemon: 15, 'olive oil': 12 }, asked: true }, ...COOKBOOK.filter(({ name }) => /Baked Salmon/.test(name))) });
  const plan = await makePlan({ days: '1', cuisine: 'Garlic prawns, and salmon for dinner', allergies: ['shellfish'] });
  assert.ok(!foodsIn(plan).some((food) => /prawn/.test(food)));
  assert.ok(foodsIn(plan).some((food) => /salmon/.test(food)));
  assert.deepEqual(plan.about.needs.notUsed, [{ food: 'prawns', say: 'shellfish', why: 'allergy' }]);
});
test('a label with something in it they can\'t have means another product, or another food', async () => {
  // A soup that takes stock whatever else is in it, and a dish with a spice mix that's good without it too
  const soup = { meal: 'Lunch', name: 'Potato and Carrot Soup', foods: { potatoes: 300, carrots: 150, 'vegetable stock': 300, garlic: 5, 'ground cumin': 1, lemon: 10, 'olive oil': 10 } }, taco = { meal: 'Dinner', name: 'Taco Beef with Rice', foods: { 'lean beef mince': 150, 'jasmine rice': 80, 'canned diced tomatoes': 200, 'taco seasoning': 10, garlic: 5, 'ground cumin': 1, lemon: 10, 'olive oil': 8 } };
  const extra = [['Coles Vegetable Stock', '1L', 1.5, [5, 0.3, 0, 1], { contains: 'Gluten', ingredients: 'Water, Yeast Extract (Barley)' }], ['Campbells Vegetable Stock', '1L', 3, [6, 0.3, 0, 1], { ingredients: 'Water, Vegetables, Salt' }], ['Coles Taco Seasoning', '30g', 1, [250, 8, 4, 40], { contains: 'Gluten, Wheat', ingredients: 'Spices, Wheat Flour' }]];
  openKitchen({ extra, dishes: and(soup, taco) });
  const usual = await makePlan({ days: '7', cuisine: 'soup and tacos' });
  assert.equal(usual.results.vegetable_stock.productName, 'Coles Vegetable Stock');
  assert.ok(foodsIn(usual).includes('taco seasoning'));
  openKitchen({ extra, dishes: and(soup, taco) });
  const plan = await makePlan({ days: '7', cuisine: 'soup and tacos', allergies: ['gluten'] });
  assert.equal(plan.results.vegetable_stock.productName, 'Campbells Vegetable Stock');
  assert.ok(!plan.results.vegetable_stock.allProducts.some(({ name }) => name === 'Coles Vegetable Stock'), 'the other one isn\'t offered either');
  assert.ok(!foodsIn(plan).includes('taco seasoning'));
  assert.ok(plan.about.needs.unsure.some(({ food, say }) => food === 'taco seasoning' && say === 'gluten'), JSON.stringify(plan.about.needs.unsure));
});
test('a food that depends on the brand isn\'t used while its label can\'t be read', async () => {
  const soup = { meal: 'Lunch', name: 'Potato and Carrot Soup', foods: { potatoes: 300, carrots: 150, 'vegetable stock': 300, garlic: 5, 'ground cumin': 1, lemon: 10, 'olive oil': 10 } };
  openKitchen({ extra: [['Coles Vegetable Stock', '1L', 1.5, [5, 0.3, 0, 1]]], dishes: and(soup), labels: async () => { throw Object.assign(new Error('timeout'), { code: 'ECONNABORTED' }); } });
  const plan = await makePlan({ days: '1', cuisine: 'soup', allergies: ['gluten'] });
  assert.ok(!foodsIn(plan).includes('vegetable stock'));
  assert.deepEqual(plan.about.needs.unsure.map(({ food }) => food), ['vegetable stock']);
  assert.ok(foodsIn(plan).some((food) => /potatoes|rice/.test(food)), 'plain foods don\'t need one');
});
test('traces on a label are passed on', async () => {
  openKitchen({ extra: [['Coles Red Lentils', '1kg', 4, [336, 24, 2, 50], { mayContain: 'Gluten, Soy' }]], dishes: and(LENTILS) });
  const plan = await makePlan({ days: '7', cuisine: 'lentils', allergies: ['gluten', 'milk'] });
  const traces = Object.entries(plan.results).flatMap(([key, { allProducts, currentSelectionURL }]) => { const picked = allProducts.find(({ url }) => url === currentSelectionURL); return picked?.traces ? [[key, picked.traces]] : []; });
  assert.deepEqual(traces, [['red_lentils', ['gluten']]]);
});
test('better products are checked before they\'re picked', async () => {
  const kitchen = {
    extra: [['Farmhouse Red Lentils', '1kg', 6, [336, 25, 2, 50], { contains: 'Gluten' }], ['Coles Red Lentils', '1kg', 4, [336, 24, 2, 50]]], dishes: and(LENTILS),
    swaps: (prompt) => { const food = Number(/^(\d+)\. red lentils/m.exec(prompt)?.[1]); return food ? [{ food, option: 1, why: 'More protein' }] : []; },
  };
  openKitchen(kitchen);
  assert.equal((await makePlan({ days: '7', cuisine: 'lentils', costPriority: 'Quality Focus' })).results.red_lentils.productName, 'Farmhouse Red Lentils');
  openKitchen(kitchen);
  const plan = await makePlan({ days: '7', cuisine: 'lentils', costPriority: 'Quality Focus', allergies: ['gluten'] });
  assert.equal(plan.results.red_lentils.productName, 'Coles Red Lentils');
  assert.ok(!plan.budget.better.some(({ product }) => product.startsWith('Farmhouse')));
});
test('a recipe that adds something they can\'t have is never used', async () => {
  openKitchen({ recipe: (usual) => ({ ...usual, instructions: [...usual.instructions, 'Top it with grated parmesan.'] }) });
  const plain = await makePlan({ days: '1' });
  assert.ok(plain.mealPlan[0].meals.some(({ instructions }) => /parmesan/.test(instructions.join(' '))), 'without an allergy the best one there is has to do');
  openKitchen({ recipe: (usual) => ({ ...usual, instructions: [...usual.instructions, 'Top it with grated parmesan.'] }) });
  const plan = await makePlan({ days: '1', allergies: ['milk'] });
  assert.ok(plan.mealPlan[0].meals.every(({ instructions }) => !/parmesan/.test(instructions.join(' '))));
});

// ── Another product, picked in the app ──
test('the label of another product is checked for what they can\'t have, without putting that in the address', async () => {
  const serve = require('../api/nutrition-search'), about = { store: 'Coles', size: '1L', food: 'vegetable stock' };
  openKitchen({ extra: [['Coles Vegetable Stock', '1L', 1.5, [5, 0.3, 0, 1], { contains: 'Gluten', mayContain: 'Milk' }], ['Campbells Vegetable Stock', '1L', 3, [6, 0.3, 0, 1], { ingredients: 'Water, Salt' }], ['Plain Stock', '1L', 2, [6, 0.3, 0, 1]]] });
  const read = async (product, name, needs) => (await callApi(serve, { method: 'POST', body: { ...about, product: String(product), name, needs } })).body;
  const first = await read(1001, 'Coles Vegetable Stock', { allergies: ['gluten', 'milk'] });
  assert.deepEqual([first.problem, first.traces], [{ say: 'gluten', why: 'allergy' }, ['milk']]);
  assert.equal(first.label.used, true);
  const second = await read(1002, 'Campbells Vegetable Stock', { allergies: ['gluten'] });
  assert.deepEqual([second.problem, second.traces, second.open], [null, [], []]);
  const third = await read(1003, 'Plain Stock', { allergies: ['gluten'] });
  assert.deepEqual([third.problem, third.open], [null, ['gluten']], 'nothing on it says so');
  const none = await read(1001, 'Coles Vegetable Stock', undefined);
  assert.deepEqual([none.problem, none.traces, none.open], [null, [], []]);
  const before = (await callApi(serve, { query: { ...about, product: '1001', name: 'Coles Vegetable Stock' } })).body;
  assert.equal(before.label.used, true);
});
