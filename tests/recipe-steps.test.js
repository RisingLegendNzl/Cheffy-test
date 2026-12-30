'use strict';
// What a recipe tells you to do: how much water, nothing that isn't on the shopping list, and no washing raw chicken

const { answer } = require('./stand-ins');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { waterProblems, waterIn, withWaterMeasured, washedMeat, withoutWashedMeat, withoutNeedlessWashing } = require('../utils/recipe-steps');
const { recipeProblems } = require('../utils/dish-check');
const { recipePrompt, menuPrompt } = require('../utils/plan-prompts');
const { matcherFor } = require('../utils/food-names');
const { openKitchen, makePlan, COOKBOOK, SHELVES } = require('./stand-ins/kitchen');

const items = (...keys) => keys.map((key) => ({ key, qty_value: 50, qty_unit: 'g', stateHint: /rice|pasta|oats/.test(key) ? 'dry' : 'as_pack' }));

// ── Water ──
test('water without an amount is found', () => {
  for (const step of ['Boil the rice in water until tender.', 'Bring a large pot of water to the boil.', 'Cook the pasta in salted water for 10 minutes, then drain.', 'Add a splash of water.', 'Boil 1L of water. Add some water if it gets dry.', 'Simmer in water for 5 minutes.']) {
    assert.equal(waterProblems([step], []).length, 1, step);
  }
});
test('water with an amount is fine, and so is water that is not in the dish', () => {
  for (const steps of [
    ['Bring 1L water to the boil.', 'Add the pasta to the water and cook for 10 minutes, then drain.'], ['Simmer the rice in 160ml of cold water for 12 minutes, until the water is absorbed.'], ['Add 1/2 cup boiling water.'], ['Boil 1.5 litres of salted water.'],
    ['Pour over the water (250ml).'], ['Add 1 cup (250ml) water.'], ['Boil 2L water and keep 50ml of the pasta water.'],
    ['Rinse the rice under cold water.'], ['Wash the spinach in cold water.'], ['Wash your hands with soap and water.'], ['Drain the tuna in springwater.'], ['Drain off the water.'], ['Slice the watermelon.'], ['Mix the oats with 120ml each of milk and water.'], ['Cool the eggs in iced water.'], ['Fry the egg.'],
  ]) assert.deepEqual(waterProblems(steps, []), [], steps.join(' '));
});
test('an amount counts wherever it is in the sentence', () => { // two good recipes that were written again on 27 December 2026
  const RICE = 'Wash the fresh ginger. Rinse 165g dry rice, then simmer it in 330ml water in a covered pan over low heat for 12–15 minutes, until tender and the water is absorbed.';
  assert.deepEqual(waterProblems([RICE], items('rice')), []);
  assert.equal(waterIn({ water: 330, instructions: [RICE] }), 330);
  assert.deepEqual(waterProblems(['Wash the spinach, carrots and potatoes in cold water.', 'Boil 1L water.'], []), []);
  assert.deepEqual(waterProblems(['Simmer the rice in 300ml water until it\'s soft and the water has evaporated.'], items('rice')), []);
  assert.equal(waterProblems(['Rinse the rice, then simmer it in water until tender.'], items('rice')).length, 1);
});
test('rice and pasta cannot be cooked in nothing', () => {
  assert.equal(waterProblems(['Cook the rice for 12 minutes.'], items('jasmine rice')).length, 1);
  assert.equal(waterProblems(['Cook the pasta according to the packet instructions.'], items('penne pasta')).length, 1);
  assert.deepEqual(waterProblems(['Simmer the rice in the stock.'], items('jasmine rice', 'chicken stock')), []);
  assert.deepEqual(waterProblems(['Soak the oats overnight.'], items('rolled oats', 'greek yoghurt')), []);
  assert.deepEqual(waterProblems(['Heat the rice.'], items('cooked jasmine rice')), []);
});
test('the water of a recipe is added up', () => {
  assert.equal(waterIn({ water: 160, instructions: ['Boil the rice in 160ml water.'] }), 160);
  assert.equal(waterIn({ instructions: ['Boil 1.5L water.', 'Add 1/2 cup water to the pan.'] }), 1625);
  assert.equal(waterIn({ water: 1000, instructions: ['Boil 1L water.', 'Pour the 1L of water over it.'] }), 1000); // the same water twice
  assert.equal(waterIn({ water: 9000, instructions: ['Boil 1L water.'] }), 1000);
  assert.equal(waterIn({ water: 0, instructions: ['Slice the banana.'] }), 0);
  assert.equal(waterIn({ water: '250ml', instructions: ['Slice the banana.'] }), 250);
});

test('water without an amount gets one: what the recipe takes in all says how much, or else what a splash is', () => {
  const RICE = 'Simmer the rice in 110ml water for 12 minutes.', pasta = [{ key: 'spaghetti', qty_value: 165, qty_unit: 'g', stateHint: 'dry' }];
  for (const [step, wanted, { water = 0, before = [RICE], foods = [] } = {}] of [
    ['Add a splash of water and scrape up the browned bits.', 'Add a splash of water (30ml) and scrape up the browned bits.'],
    ['If it gets dry, stir in a little more water, then taste it.', 'If it gets dry, stir in a little more water (30ml), then taste it.'],
    ['Add some water. Cover and simmer for 5 minutes.', 'Add some water (60ml). Cover and simmer for 5 minutes.', { water: 170 }],
    ['Add another splash of hot water.', 'Add another splash of hot water (30ml).'],
    ['Loosen it with a splash of water, and later with a little water again.', 'Loosen it with a splash of water (20ml), and later with a little water (20ml) again.', { water: 150 }],
    ['Bring a large pot of salted water to the boil and cook the spaghetti for 10 minutes.', 'Bring a large pot of salted water (1.2L) to the boil and cook the spaghetti for 10 minutes.', { water: 1200, before: [], foods: pasta }],
    ['Bring a pot of water to the boil and cook the spaghetti for 10 minutes.', 'Bring a pot of water (1.5L) to the boil and cook the spaghetti for 10 minutes.', { before: [], foods: pasta }],
    ['Put the potatoes in a saucepan with enough water to cover, and boil them for 15 minutes.', 'Put the potatoes in a saucepan with enough water (1L) to cover, and boil them for 15 minutes.', { before: [] }],
    ['Add the water and simmer until the rice is tender.', 'Add the water (400ml) and simmer until the rice is tender.', { water: 400, before: [] }],
  ]) {
    const steps = withWaterMeasured({ instructions: [...before, step], water }, foods);
    assert.deepEqual(steps, [...before, wanted]);
    assert.deepEqual(waterProblems(steps, foods), [], wanted);
  }
});
test('water that needs no amount is left alone, and so is what nobody can know', () => {
  for (const steps of [['Rinse the rice under cold water.', 'Simmer it in 110ml water.', 'Drain off the water.'], ['Boil 1L water.', 'Loosen the sauce with a splash of the pasta water.'], ['Boil the rice in water until tender.'], ['Slice the banana.']]) {
    assert.deepEqual(withWaterMeasured({ instructions: steps, water: 0 }, []), steps);
  }
});

// ── Raw meat ──
const WASHED = [
  ['Wash the raw chicken.', 'Pat dry the raw chicken.'],
  ['Rinse the chicken thighs under cold water and pat dry, then slice them.', 'Pat dry the chicken thighs, then slice them.'],
  ['Wash and dry the chicken breast.', 'Pat dry the chicken breast.'],
  ['Thoroughly wash the salmon fillet, then season it.', 'Pat dry the salmon fillet, then season it.'],
  ['Wash the broccoli and chicken breast.', 'Wash the broccoli, but not the chicken breast.'],
  ['Wash the carrots, broccoli and raw chicken thighs. Chop the carrots.', 'Wash the carrots, broccoli, but not the raw chicken thighs. Chop the carrots.'],
  ['Wash 150g raw chicken breast and cut it into strips.', 'Pat dry 150g raw chicken breast and cut it into strips.'],
  ['Wash and slice the chicken.', 'Pat dry and slice the chicken.'],
  ['Wash and chop the vegetables and chicken.', 'Wash and chop the vegetables, but not the chicken.'],
  ['After washing the chicken, cut it into strips.', 'After patting dry the chicken, cut it into strips.'],
];
test('washing raw meat is found and put right', () => {
  for (const [step, wanted] of WASHED) {
    assert.ok(washedMeat([step]), step);
    assert.deepEqual(withoutWashedMeat([step]), [wanted]);
    assert.ok(!washedMeat([wanted]), wanted);
  }
});
test('to mince garlic isn\'t mince', () => {
  const steps = ['While the pasta cooks, wash the spinach if its package says it needs washing, and mince the garlic.', 'Wash the parsley and mince 6g garlic.', 'Rinse the ginger, then mince it finely.'];
  assert.equal(washedMeat(steps), false);
  assert.deepEqual(withoutWashedMeat(steps), steps);
  assert.ok(washedMeat(['Rinse the beef mince.']) && washedMeat(['Wash the spinach and mince.']));
});
test('washing anything else is left alone', () => {
  for (const step of ['Wash the spinach and pat the chicken dry.', 'Wash your hands after handling the raw chicken.', 'Wash the carrots, then slice the chicken.', "Don't wash the chicken: pat it dry.", 'Never rinse raw chicken.', 'Wash the knife and board after cutting the chicken.',
    'Wash the broccoli. Dice the chicken.', 'Do not wash the raw chicken, as that spreads bacteria.', 'Rinse the canned chickpeas.', 'Rinse the canned tuna and drain.', 'Wash the spinach, slice the beef and set aside.', 'Wash the vegetables before adding the chicken.', 'Pat the chicken dry without washing the meat.', 'Rinse the rice and cook the chicken.', 'Rinse the lentils and add the chicken stock.', 'Wash and slice the carrots, then fry the chicken.']) {
    assert.ok(!washedMeat([step]), step);
    assert.deepEqual(withoutWashedMeat([step]), [step]);
  }
});
test('hands are washed after raw meat, once, and not after garlic or chickpeas', () => {
  // All from the real plan of 27 December 2026
  const after = (step, ...foods) => withoutNeedlessWashing([step], foods)[0];
  assert.equal(after('Drain and rinse the chickpeas, then pat them dry; wash your hands, knife and board after handling them. Chop the apricots.', 'canned chickpeas', 'dried apricots'), 'Drain and rinse the chickpeas, then pat them dry. Chop the apricots.');
  assert.equal(after('Serve with the yoghurt. Wash your hands, knife and board after handling the raw garlic.', 'greek yoghurt', 'garlic'), 'Serve with the yoghurt.');
  assert.equal(after('Serve the chickpeas with the banana. Wash your hands after handling the chickpeas.', 'canned chickpeas', 'bananas'), 'Serve the chickpeas with the banana.');
  assert.equal(after('Chop the onion, then wash your hands.', 'brown onion'), 'Chop the onion.');
  assert.equal(after('Flake the tuna and wash your hands and the board.', 'canned tuna in springwater'), 'Flake the tuna.');
  const chicken = ['Pat the chicken dry; wash your hands, knife and board after handling the raw chicken.', 'Chop the garlic. Wash your hands after handling the garlic.', 'Fry the chicken. Wash your hands, knife and board after handling the raw chicken.'];
  assert.deepEqual(withoutNeedlessWashing(chicken, ['chicken thigh fillets', 'garlic']), ['Pat the chicken dry; wash your hands, knife and board after handling the raw chicken.', 'Chop the garlic.', 'Fry the chicken.']);
  for (const [step, ...foods] of [['Slice the fresh chilli and wash your hands afterwards, as chilli stings.', 'fresh red chillies'], ['Wash the spinach and the hand-cut chips.', 'baby spinach'], ['Crack the eggs, then wash your hands.', 'free range eggs'], ['Season the salmon. Wash your hands.', 'salmon fillets']]) assert.equal(after(step, ...foods), step);
  assert.deepEqual(withoutNeedlessWashing(['Wash your hands after handling the garlic.', 'Fry it.'], ['garlic']), ['Fry it.']); // no empty step
});
test('a recipe that washes chicken is asked for again', () => {
  const meal = { name: 'Chicken', items: items('chicken breast') };
  assert.equal(recipeProblems({ description: 'Nice', instructions: ['Wash the chicken.', 'Fry it.'] }, meal).length, 1);
  assert.deepEqual(recipeProblems({ description: 'Nice', instructions: ['Pat the chicken dry.', 'Fry it.'] }, meal), []);
});

// ── Seasonings and sauces ──
const plain = { name: 'Chicken Rice', items: items('chicken breast', 'cooked rice') };
const stepsWith = (step) => ({ description: 'Nice', instructions: ['Fry the chicken with the rice.', step] });
test('a seasoning or sauce that is not in the meal is found', () => {
  for (const [step, food] of [['Season with salt.', 'salt'], ['Add a pinch of black pepper.', 'pepper'], ['Stir in the soy sauce.', 'soy sauce'], ['Dust with smoked paprika.', 'paprika'], ['Sprinkle over oregano.', 'oregano'], ['Heat a little oil.', 'oil'], ['Pour in the chicken stock.', 'stock'],
    ['Add a splash of vinegar.', 'vinegar'], ['Serve with mustard.', 'mustard'], ['Melt the butter.', 'butter'], ['Top with fresh herbs.', 'herb'], ['Add cumin.', 'cumin'], ['Drizzle with sriracha.', 'chilli'], ['Boil in 500ml salted water.', 'salt'], ['Add oyster sauce.', 'oyster sauce']]) {
    const problems = recipeProblems(stepsWith(step), plain);
    assert.ok(problems.some((problem) => problem.includes(food)), `${step}: ${problems}`);
  }
});
test('the ones that are in it are fine, and so are words that only look like them', () => {
  for (const [step, ...more] of [['Season with salt and pepper.', 'salt', 'black pepper'], ['Stir in the soy sauce.', 'salt reduced soy sauce'], ['Heat the oil.', 'extra virgin olive oil'], ['Boil in 500ml salted water.', 'salt'], ['Add the red pepper and red peppers.', 'red capsicum'],
    ['Add the peanut butter.', 'peanut butter'], ['Add the unsalted cashews.', 'unsalted cashews'], ['Add the stock.', 'vegetable stock cubes'], ['Top with herbs.', 'fresh parsley'], ['Add the butter beans.', 'canned butter beans'], ['Add the sugar snap peas.', 'sugar snap peas'], ['Add the fish sauce.', 'fish sauce'], ['Add the spices.', 'ground cumin']]) {
    const own = step.includes('fish') ? recipeProblems(stepsWith(step), { ...plain, items: [...plain.items, ...items(...more)] }).filter((text) => !/leave out/.test(text)) : recipeProblems(stepsWith(step), { ...plain, items: [...plain.items, ...items(...more)] }).filter((text) => !/leave out/.test(text));
    assert.deepEqual(own, [], step);
  }
});
test('salt is not taken for soy sauce with less salt', () => {
  const find = matcherFor(['salt', 'black pepper', 'soy sauce'].map((key) => ({ key })));
  assert.deepEqual(['salt', 'sea salt', 'pepper', 'ground black pepper', 'salt reduced soy sauce'].map((name) => find(name)?.key), ['salt', 'salt', 'black pepper', 'black pepper', 'soy sauce']);
});

// ── What the AI is told ──
test('the rules say so', () => {
  const chef = recipePrompt({ name: 'Rice', type: 'Lunch', items: items('jasmine rice') }).systemInstruction.parts[0].text;
  assert.match(chef, /never .*wash.*raw meat/i);
  assert.match(chef, /water.*how much/i);
  assert.doesNotMatch(chef, /pepper and water can be added freely/i);
  const cook = menuPrompt({ types: ['Dinner'], days: 1, formData: {}, perMeal: { main: { calories: 600, protein: 30, fat: 20, carbs: 70 }, snack: {} } }).systemInstruction.parts[0].text;
  assert.match(cook, /leave out water, salt and pepper, they go without saying/i); // they're put in by code: utils/make-meals.js
});

// ── A whole plan ──
const SEASONINGS = [['smoked paprika', 'Coles Smoked Paprika', '45g', 2], ['mixed herbs', 'Coles Mixed Herbs', '30g', 1.5], ['vegetable stock', 'Coles Vegetable Stock', '1L', 1.6], ['sweet chilli sauce', 'Coles Sweet Chilli Sauce', '500ml', 2.5]];
const withSeasonings = async (work) => {
  SEASONINGS.forEach(([, name, size, price], i) => SHELVES.push({ id: 200 + i, name, size, price, label: {} }));
  try { await work(); } finally { SHELVES.splice(-SEASONINGS.length); }
};
test('every seasoning the recipes use is on the shopping list, also on the cheapest budget', () => withSeasonings(async () => {
  const jars = SEASONINGS.map(([key]) => key);
  openKitchen({ dishes: COOKBOOK.map((dish, i) => (/Lunch|Dinner/.test(dish.meal) ? { ...dish, foods: { ...dish.foods, [jars[i % jars.length]]: 5 } } : dish)) });
  const { mealPlan, results, events } = await makePlan({ days: '7', eatingOccasions: '4', costPriority: 'Extreme Budget' }, { calories: 2600, protein: 140, fat: 80, carbs: 310 });
  const bought = events.find(({ name }) => name === 'shopping:chosen').data.items.map(({ name }) => name), meals = mealPlan.flatMap(({ meals: own }) => own);
  assert.ok(bought.filter((name) => ['garlic', 'soy sauce', 'lemon', 'dried oregano', 'smoked paprika', 'ground cumin', ...jars].includes(name)).length >= 3, bought.join(', '));
  for (const key of ['salt', 'black_pepper']) assert.ok(results[key]?.price > 0, `${key} in ${Object.keys(results)}`);
  for (const meal of meals) { for (const { food } of meal.items) assert.ok(results[food], food); assert.deepEqual(recipeProblems(meal, meal), [], meal.name); }
}));
test('salt and pepper that are at home are not bought', async () => {
  openKitchen();
  const { results } = await makePlan({ pantry: 'salt, pepper' });
  assert.deepEqual([results.salt.atHome, results.black_pepper.atHome], [true, true]);
});
test('a meal says how much water it takes', async () => {
  openKitchen();
  const { mealPlan } = await makePlan();
  assert.equal(mealPlan[0].meals[1].water, 400);
});
test('no plan ever tells you to wash raw chicken, even when both models do', async () => {
  openKitchen({ recipe: (usual) => ({ ...usual, instructions: ['Wash the raw chicken under cold water.', ...usual.instructions] }) });
  const { mealPlan } = await makePlan(), steps = mealPlan.flatMap(({ meals }) => meals).flatMap(({ instructions }) => instructions);
  assert.ok(steps.some((step) => /pat dry the raw chicken/i.test(step)));
  assert.ok(!washedMeat(steps));
});
void answer;
