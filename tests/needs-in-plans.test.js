'use strict';
// Diets, allergies and foods to avoid in whole plans: on the list, at the shop, in the meals and in the recipes

const { callApi } = require('./stand-ins');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { openKitchen, makePlan, LIST } = require('./stand-ins/kitchen');
const { needsIn, notAllowed } = require('../utils/food-needs');
const { tidyWeek, withStaples } = require('../utils/week-list');
const { notListed, askedButNot } = require('../utils/asked-for');
const { weekPrompt, mealPlanPrompt, recipePrompt } = require('../utils/plan-prompts');

const textOf = ({ contents }) => contents[0].parts[0].text;
const FORM = { store: 'Coles', costPriority: 'Best Value', mealVariety: 'Balanced Variety', eatingOccasions: '3', gender: 'female', age: '30', height: '170', weight: '65', goal: 'maintain' };
const TARGETS = { calories: 2000, protein: 110, fat: 60, carbs: 240 };
const VEGAN_FOODS = [
  ['Coles Firm Tofu', '450g', 3.5, [125, 14, 7, 1.5], { contains: 'Soy' }], ['Coles Red Lentils', '1kg', 4, [336, 24, 2, 50]], ['Coles Red Kidney Beans', '420g', 1, [98, 7, 0.6, 12]], ['Coles Almond Milk', '1L', 2, [30, 1, 2, 2], { contains: 'Tree Nuts' }],
];
const WITH_TOFU = [
  { key: 'firm tofu', role: 'protein', amount: 1200, days: [1, 2, 3, 4, 5, 6, 7], pack: 450, price: 3.5 }, { key: 'red lentils', role: 'protein', amount: 700, days: [1, 2, 3, 4, 5, 6, 7], pack: 1000, price: 4 },
  { key: 'canned kidney beans', role: 'protein', amount: 800, days: [2, 4, 6], pack: 420, price: 1 }, { key: 'almond milk', role: 'dairy', amount: 1000, days: [1, 2, 3, 4, 5, 6, 7], pack: 1000, price: 2 }, ...LIST,
];
const foodsIn = ({ results }) => Object.values(results).map(({ originalIngredient }) => originalIngredient);
const productsIn = ({ results }) => Object.values(results).flatMap(({ allProducts }) => allProducts.map(({ name }) => name));

// ── What's asked for and what's on the list ──
test('a food they asked for but can\'t have isn\'t insisted on, and is named', () => {
  const limits = needsIn({ allergies: ['shellfish'] }), foods = [{ key: 'rice noodles' }, { key: 'rump steak' }];
  assert.deepEqual(notListed(foods, 'prawn laksa and a steak'), ['prawn']);
  assert.deepEqual(notListed(foods, 'prawn laksa and a steak', limits), []);
  assert.deepEqual(askedButNot('Prawns and a steak', foods, limits), [{ food: 'prawns', say: 'shellfish', why: 'allergy' }]);
  assert.deepEqual(askedButNot('cheesy pasta', [{ key: 'vegan cheese' }, { key: 'penne' }], needsIn({ diet: 'vegan' })), []); // there's one they can have
  assert.deepEqual(askedButNot('prawns', foods, needsIn({})), []);
});
test('what they can\'t have comes off the AI\'s list, whatever it says', () => {
  const answered = { menu: [['Porridge', 'Pasta', 'Curry']], foods: LIST }, limits = needsIn({ allergies: ['gluten', 'milk'], avoid: 'salmon' });
  const { foods } = tidyWeek(answered, { days: 1, meals: 3, limits });
  assert.deepEqual(foods.map(({ key }) => key).filter((key) => notAllowed(key, limits)), []);
  for (const gone of ['rolled oats', 'wholemeal bread', 'penne pasta', 'soy sauce', 'low fat milk', 'greek yoghurt', 'tasty cheese', 'salmon fillets']) assert.ok(!foods.some(({ key }) => key === gone), gone);
  assert.ok(foods.some(({ key }) => key === 'jasmine rice') && foods.some(({ key }) => key === 'peanut butter'));
  assert.equal(tidyWeek(answered, { days: 1, meals: 3 }).foods.length, LIST.length);
  assert.ok(!withStaples({ menu: [], foods }, { days: 1, limits: needsIn({ avoid: 'pepper' }) }).foods.some(({ key }) => /pepper/.test(key)));
});
test('the AI hears about it in every question, before what they feel like', () => {
  const formData = { ...FORM, diet: 'vegetarian', allergies: ['peanut'], avoid: 'mushrooms', cuisine: 'burgers' };
  for (const question of [
    textOf(weekPrompt({ days: 3, formData, targets: TARGETS })),
    textOf(mealPlanPrompt({ day: 1, days: 3, formData, targets: TARGETS, perMeal: { main: TARGETS, snack: TARGETS }, foods: [{ key: 'tofu', role: 'protein', amount: 200, unit: 'g' }] })),
    textOf(recipePrompt({ name: 'Tofu Bowl', type: 'Lunch', items: [{ key: 'tofu', qty_value: 200, qty_unit: 'g' }] }, [], formData)),
  ]) assert.match(question, /vegetarian[^]*peanuts[^]*mushrooms/, question);
  const week = textOf(weekPrompt({ days: 3, formData, targets: TARGETS }));
  assert.ok(week.indexOf('vegetarian') < week.indexOf('burgers'));
  assert.doesNotMatch(textOf(weekPrompt({ days: 3, formData: { ...FORM, diet: '', allergies: [], avoid: '' }, targets: TARGETS })), /allerg|don't eat/i);
});

// ── Whole plans ──
test('a vegan plan has nothing from animals in it, also when the AI does', async () => {
  const { asked } = openKitchen({ list: WITH_TOFU, extra: VEGAN_FOODS }), plan = await makePlan({ days: '3', diet: 'vegan' }, { protein: 90 });
  const limits = needsIn({ diet: 'vegan' });
  assert.deepEqual([...foodsIn(plan), ...productsIn(plan)].filter((name) => notAllowed(name, limits)), []);
  assert.ok(foodsIn(plan).includes('firm tofu'));
  assert.ok(plan.mealPlan.every(({ meals }) => meals.length === 3));
  assert.match(asked.find((prompt) => /"menu"/.test(prompt)), /vegan/);
  assert.equal(plan.about.needs.diet, 'vegan');
  assert.deepEqual(plan.about.needs.notUsed, []);
});
test('a plan without needs is what it was', async () => {
  openKitchen();
  const plan = await makePlan({ days: '1' });
  assert.equal(plan.about.needs, null);
});
test('an allergy wins from what they asked for, and the plan says so', async () => {
  openKitchen({ extra: [['Coles Raw Prawns', '500g', 14, [85, 20, 0.6, 0], { contains: 'Crustacea' }]], list: [{ key: 'raw prawns', role: 'protein', amount: 500, days: [1], pack: 500, price: 14, asked: true }, ...LIST] });
  const plan = await makePlan({ days: '1', cuisine: 'Garlic prawns, and salmon for dinner', allergies: ['shellfish'] });
  assert.ok(!foodsIn(plan).some((food) => /prawn/.test(food)));
  assert.ok(foodsIn(plan).some((food) => /salmon/.test(food)));
  assert.deepEqual(plan.about.needs.notUsed, [{ food: 'prawns', say: 'shellfish', why: 'allergy' }]);
});
test('a label with something in it they can\'t have means another product, or another food', async () => {
  const stock = { key: 'vegetable stock', role: 'flavour', amount: 500, days: [1, 4], pack: 1000, price: 2 }, spice = { key: 'taco seasoning', role: 'flavour', amount: 30, days: [1, 5], pack: 30, price: 1.5 };
  const extra = [['Coles Vegetable Stock', '1L', 1.5, [5, 0.3, 0, 1], { contains: 'Gluten', ingredients: 'Water, Yeast Extract (Barley)' }], ['Campbells Vegetable Stock', '1L', 3, [6, 0.3, 0, 1], { ingredients: 'Water, Vegetables, Salt' }], ['Coles Taco Seasoning', '30g', 1, [250, 8, 4, 40], { contains: 'Gluten, Wheat', ingredients: 'Spices, Wheat Flour' }]];
  openKitchen({ extra, list: [stock, spice, ...LIST] });
  const usual = await makePlan({ days: '7' });
  assert.equal(usual.results.vegetable_stock.productName, 'Coles Vegetable Stock');
  assert.ok(foodsIn(usual).includes('taco seasoning'));
  openKitchen({ extra, list: [stock, spice, ...LIST] });
  const plan = await makePlan({ days: '7', allergies: ['gluten'] });
  assert.equal(plan.results.vegetable_stock.productName, 'Campbells Vegetable Stock');
  assert.ok(!plan.results.vegetable_stock.allProducts.some(({ name }) => name === 'Coles Vegetable Stock'), 'the other one isn\'t offered either');
  assert.ok(!foodsIn(plan).includes('taco seasoning'));
  assert.deepEqual(plan.about.needs.unsure, [{ food: 'taco seasoning', say: 'gluten' }]);
});
test('a food that depends on the brand isn\'t used while its label can\'t be read', async () => {
  const stock = { key: 'vegetable stock', role: 'flavour', amount: 500, days: [1], pack: 1000, price: 2 };
  openKitchen({ extra: [['Coles Vegetable Stock', '1L', 1.5, [5, 0.3, 0, 1]]], list: [stock, ...LIST], labels: async () => { throw Object.assign(new Error('timeout'), { code: 'ECONNABORTED' }); } });
  const plan = await makePlan({ days: '1', allergies: ['gluten'] });
  assert.ok(!foodsIn(plan).includes('vegetable stock'));
  assert.deepEqual(plan.about.needs.unsure.map(({ food }) => food), ['vegetable stock']);
  assert.ok(foodsIn(plan).some((food) => /rice/.test(food)), 'plain foods don\'t need one');
});
test('traces on a label are passed on', async () => {
  openKitchen({ extra: [['Coles Red Lentils', '1kg', 4, [336, 24, 2, 50], { mayContain: 'Gluten, Soy' }]], list: [WITH_TOFU[1], ...LIST] });
  const plan = await makePlan({ days: '7', allergies: ['gluten', 'milk'] });
  const traces = Object.entries(plan.results).flatMap(([key, { allProducts, currentSelectionURL }]) => { const picked = allProducts.find(({ url }) => url === currentSelectionURL); return picked?.traces ? [[key, picked.traces]] : []; });
  assert.deepEqual(traces, [['red_lentils', ['gluten']]]);
});
test('better products are checked before they\'re picked', async () => {
  const kitchen = {
    extra: [['Farmhouse Red Lentils', '1kg', 6, [336, 25, 2, 50], { contains: 'Gluten' }], ['Coles Red Lentils', '1kg', 4, [336, 24, 2, 50]]], list: [WITH_TOFU[1], ...LIST],
    swaps: (prompt) => { const food = Number(/^(\d+)\. red lentils/m.exec(prompt)?.[1]); return food ? [{ food, option: 1, why: 'More protein' }] : []; },
  };
  openKitchen(kitchen);
  assert.equal((await makePlan({ days: '7', costPriority: 'Quality Focus' })).results.red_lentils.productName, 'Farmhouse Red Lentils');
  openKitchen(kitchen);
  const plan = await makePlan({ days: '7', costPriority: 'Quality Focus', allergies: ['gluten'] });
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
