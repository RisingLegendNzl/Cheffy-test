'use strict';
// A dish is called after what's in it, and its recipe uses all of that and nothing else

require('./stand-ins');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { notInIt, notUsed, plainName, recipeProblems } = require('../utils/dish-check');
const { openKitchen, makePlan, COOKBOOK } = require('./stand-ins/kitchen');

const items = (...keys) => keys.map((key) => ({ key, qty_value: 50, qty_unit: 'g' }));

test('a food in the name that is not in the dish is found', () => {
  assert.deepEqual(notInIt('Mango Overnight Oats', items('rolled oats', 'Greek style yoghurt')), ['mango']);
  assert.deepEqual(notInIt('Berry Overnight Oats', items('rolled oats', 'bananas')), ['berry']);
  assert.deepEqual(notInIt('Cheddar, Apple and Crackers', items('tasty cheese', 'apples')), ['cracker']);
  assert.deepEqual(notInIt('Beef Kofta Pita with Yoghurt', items('beef mince', 'wholemeal bread', 'greek yoghurt')), ['pita']);
  for (const [name, bread] of [['Cheese and Crackers', 'wholegrain crackers'], ['Tomato Crackers', 'crispbread'], ['Beef Kofta Pita', 'wholemeal pita bread'], ['Beef Kofta Pita', 'lebanese bread'], ['Beef Kofta Pita', 'wholemeal wraps']]) assert.deepEqual(notInIt(name, items('beef mince', 'tasty cheese', 'tomatoes', bread)), [], `${name}: ${bread}`);
  assert.deepEqual(notInIt('Chickpea Tofu Curry Rice Bowl', items('canned chickpeas', 'firm tofu', 'white rice')), ['curry']);
  assert.deepEqual(notInIt('Spicy Lentil & Veggie Soup', items('canned lentils', 'carrots')), ['spicy']);
});
test('a name that fits is left alone', () => {
  for (const [name, ...keys] of [
    ['Berry Overnight Oats', 'rolled oats', 'frozen mixed berries'], ['Blueberry Porridge', 'rolled oats', 'frozen blueberries'], ['Egg and Veggie Breakfast Wraps', 'eggs', 'wholemeal wraps', 'carrots'],
    ['Scrambled Eggs with Spinach Toast', 'eggs', 'frozen spinach', 'wholemeal bread'], ['Greek Yoghurt Banana Bowl', 'Greek style yoghurt', 'bananas'], ['Beef Bolognese', 'lean mince', 'spaghetti', 'passata'],
    ['Pineapple Rice', 'pineapple', 'white rice'], ['Tomato Penne', 'canned diced tomatoes', 'penne'], ['Spicy Chickpeas', 'canned chickpeas', 'paprika'], ['Cheesy Potato Bake', 'potatoes', 'parmesan'], ['Fish Tacos', 'basa fillets', 'tortillas'],
  ]) assert.deepEqual(notInIt(name, items(...keys)), [], name);
});
test('a sauce that\'s made from scratch counts: teriyaki is soy sauce and honey', () => {
  for (const [name, ...keys] of [['Teriyaki Salmon', 'salmon fillets', 'soy sauce', 'honey', 'garlic'], ['Chickpea Curry', 'canned chickpeas', 'garam masala', 'ground turmeric'], ['Pesto Penne', 'penne pasta', 'fresh basil', 'parmesan', 'almonds'], ['Satay Chicken', 'chicken thigh', 'peanut butter', 'soy sauce'], ['Chicken with Hummus', 'chicken thigh', 'canned chickpeas', 'tahini']]) assert.deepEqual(notInIt(name, items(...keys)), [], name);
  for (const [name, word, ...keys] of [['Teriyaki Salmon', 'teriyaki', 'salmon fillets', 'honey'], ['Chickpea Curry', 'curry', 'canned chickpeas', 'ground cumin'], ['Pesto Penne', 'pesto', 'penne pasta', 'parmesan'], ['Satay Chicken', 'satay', 'chicken thigh', 'soy sauce']]) assert.deepEqual(notInIt(name, items(...keys)), [word], name);
});
test('words that are also something else are not taken for a food', () => {
  assert.deepEqual(notInIt('Cherry Tomato Pasta', items('cherry tomatoes', 'penne')), []);
  assert.deepEqual(notInIt('Egg Noodle Stir Fry', items('hokkien noodles', 'carrots')), []);
  const meal = { name: 'Nutty Oats', items: items('almonds', 'rolled oats') };
  assert.deepEqual(recipeProblems({ description: 'Nice', instructions: ['Toast the almonds.', 'Wrap the bowl, and soak the oats overnight.'] }, meal), []);
});
test('porridge with cinnamon is spiced, though it isn\'t spicy', () => {
  assert.deepEqual(notInIt('Creamy, cinnamon-spiced oats', items('rolled oats', 'ground cinnamon')), []);
  assert.deepEqual(notInIt('Creamy spicy oats', items('rolled oats', 'ground cinnamon')), ['spicy']);
  assert.deepEqual(notInIt('Creamy spiced oats', items('rolled oats', 'honey')), ['spiced']);
});
test('what richer recipes reach for is found too, when it was never bought', () => {
  const said = (text, ...keys) => notInIt(text, items('chicken thigh', 'olive oil', 'garlic', ...keys), { isSteps: true });
  for (const [text, word] of [['Pour in a splash of white wine and let it bubble.', 'wine'], ['Stir in the cream.', 'cream'], ['Scatter over the capers.', 'capers'], ['Melt in two anchovies.', 'anchovies'], ['Stir in a spoon of harissa.', 'harissa'], ['Add the gochujang.', 'gochujang'], ['Top with panko.', 'breadcrumbs']]) assert.deepEqual(said(text), [word], text);
  for (const [text, ...keys] of [['Add the wine.', 'shaoxing wine'], ['Add the red wine vinegar.', 'red wine vinegar'], ['Stir in the cream.', 'coconut cream'], ['Whisk until creamy and smooth.'], ['Spread over the cream cheese.', 'cream cheese', 'tasty cheese'], ['Scatter over the crumbs.', 'wholemeal bread'], ['Fry the breadcrumbs until golden.', 'sourdough bread'], ['Stir in the crème fraîche.', 'creme fraiche']]) assert.deepEqual(said(text, ...keys), [], text);
});
test('less usual foods are known as well', () => {
  for (const [name, wrong, right] of [['Steamed Mussels', 'raw prawns', 'mussels'], ['Crispy Calamari', 'white fish fillets', 'squid rings'], ['Bangers and Mash', 'chicken breast', 'beef sausages'], ['Kangaroo Stew', 'diced beef', 'kangaroo steak'], ['Smoky Beans', 'red lentils', 'canned cannellini beans'], ['Creamy Polenta', 'rice', 'polenta'], ['Bok Choy Stir-Fry', 'broccoli', 'bok choy']]) {
    assert.equal(notInIt(name, items(wrong)).length, 1, name);
    assert.deepEqual(notInIt(name, items(right)), [], name);
  }
  for (const [name, ...own] of [['Vanilla Bean Yoghurt', 'vanilla essence', 'greek yoghurt'], ['Beef in Oyster Sauce', 'rump steak', 'oyster sauce'], ['Chicken with Bean Sprouts', 'chicken breast', 'bean sprouts'], ['Green Bean Salad', 'green beans']]) assert.deepEqual(notInIt(name, items(...own)), [], name);
});
test('blueberries are not any berry, and sweet potato is not potato', () => {
  assert.deepEqual(notInIt('Strawberry Oats', items('rolled oats', 'frozen blueberries')), ['strawberry']);
  assert.deepEqual(notInIt('Sweet Potato Mash', items('potatoes')), ['sweet potato']);
});
test('an ingredient the steps leave out is found', () => {
  const steps = ['Soak the oats in the milk.', 'Top with yogurt.'];
  assert.deepEqual(notUsed(steps, items('rolled oats', 'lite milk', 'Greek style yoghurt', 'mangoes')), ['mangoes']);
  assert.deepEqual(notUsed(['Fry the chicken.', 'Stir in the veg and pasta.'], items('chicken thigh fillets', 'frozen mixed vegetables', 'penne pasta')), []);
});
test('a dish gets a plain name from what is in it', () => assert.equal(plainName(items('rolled oats', 'Greek style yoghurt', 'bananas', 'lite milk')), 'Rolled Oats, Greek Style Yoghurt and Bananas'));
test('a recipe is checked for its name, its steps and its description', () => {
  const meal = { name: 'Mango Oats', items: items('rolled oats', 'bananas') }, good = { name: 'Banana Oats', description: 'Creamy oats.', instructions: ['Soak the oats.', 'Slice the banana on top.'] };
  assert.deepEqual(recipeProblems(good, meal), []);
  assert.equal(recipeProblems({ ...good, name: 'Mango Oats' }, meal).length, 1);
  assert.equal(recipeProblems({ ...good, instructions: ['Soak the oats.', 'Add the mango.'] }, meal).length, 2);
  assert.equal(recipeProblems({ ...good, description: 'Oats with juicy mango.' }, meal).length, 1);
});

const FORM = { days: '3', costPriority: 'Extreme Budget' };
// An AI that calls a dish after a mango that isn't in it
const MANGO = [{ ...COOKBOOK[0], name: 'Mango Morning Porridge', asked: true }, ...COOKBOOK.slice(1)];
const mealsOf = ({ mealPlan }) => mealPlan.flatMap(({ meals }) => meals);
test('a whole plan has no dish named after a food that was not bought', async () => {
  openKitchen({ dishes: MANGO });
  const plan = await makePlan({ ...FORM, cuisine: 'something with mango' });
  for (const { name, items: own } of mealsOf(plan)) assert.deepEqual(notInIt(name, own), [], name);
  assert.ok(mealsOf(plan).some(({ name }) => name === 'Renamed Bowl'));
  assert.ok(mealsOf(plan).some(({ name }) => COOKBOOK.some((dish) => dish.name === name))); // the ones that fit keep theirs
});
test('when the AI keeps the wrong name, the dish gets a plain one', async () => {
  openKitchen({ dishes: MANGO, rename: (name) => name });
  for (const { name, items: own } of mealsOf(await makePlan({ ...FORM, cuisine: 'something with mango' }))) assert.deepEqual(notInIt(name, own), [], name);
});
test('a recipe that leaves an ingredient out is asked for again', async () => {
  let asked = 0;
  openKitchen({ recipe: (usual) => { asked += 1; return asked === 1 ? { ...usual, instructions: ['Cook it.'] } : usual; } });
  for (const { instructions, items: own } of mealsOf(await makePlan({ ...FORM, days: '1' }))) assert.deepEqual(notUsed(instructions, own.map(({ key }) => ({ key }))), []);
  assert.equal(asked, 4);
});
