'use strict';
// What belongs in a dish and what doesn't (utils/goes-together.js). The first ones are from a real plan of 25 December 2026.

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { clashIn, completed, placeFor, isSweet } = require('../utils/goes-together');

const dish = (type, name, ...foods) => ({ type, name, foods });
const clash = (...about) => clashIn(dish(...about));

test('the meals of a real plan that nobody would make are turned down', () => {
  for (const one of [
    ['Snack', 'Banana and Orange Wraps', 'wholemeal wraps', 'banana', 'orange', 'rolled oats'],
    ['Snack', 'Banana Oat Wrap with Cheddar', 'wholemeal wraps', 'banana', 'rolled oats', 'cheddar cheese', 'milk', 'olive oil'],
    ['Snack', 'Banana and Oat Smoothie with Cheddar', 'banana', 'rolled oats', 'milk', 'olive oil'],
    ['Breakfast', 'Creamy Oat Porridge with Banana and Orange', 'rolled oats', 'milk', 'banana', 'orange', 'cheddar cheese'],
    ['Lunch', 'Creamy Cheddar Mac-Style Oats', 'rolled oats', 'cheddar cheese', 'milk', 'carrot'],
    ['Dinner', 'Golden Lentil and Cheese Bake with Thyme', 'cheddar cheese', 'red lentils', 'frozen spinach', 'rolled oats', 'milk'],
  ]) assert.ok(clash(...one), one[1]);
});
test('real dishes are fine, also the ones that mix sweet and savoury', () => {
  for (const one of [
    ['Breakfast', 'Peanut Butter and Banana Porridge', 'rolled oats', 'low fat milk', 'bananas', 'peanut butter', 'ground cinnamon'],
    ['Breakfast', 'Savoury Porridge with a Fried Egg', 'rolled oats', 'chicken stock', 'free range eggs', 'spring onions', 'soy sauce'],
    ['Breakfast', 'Ricotta Toast with Berries and Honey', 'wholemeal bread', 'ricotta', 'strawberries', 'honey'],
    ['Breakfast', 'Egg and Cheese Wrap with a Banana', 'wholemeal wraps', 'free range eggs', 'cheddar cheese', 'bananas'],
    ['Breakfast', 'Carrot Cake Overnight Oats', 'rolled oats', 'milk', 'greek yoghurt', 'carrots', 'sultanas', 'ground cinnamon'],
    ['Snack', 'Peanut Butter and Banana Wrap', 'wholemeal wraps', 'peanut butter', 'bananas'],
    ['Snack', 'Apple with Cheddar and Crackers', 'apples', 'cheddar cheese', 'wholegrain crackers'],
    ['Snack', 'Green Smoothie', 'baby spinach', 'bananas', 'low fat milk', 'peanut butter'],
    ['Lunch', 'Chicken and Mango Wrap', 'chicken breast', 'mango', 'wholemeal wraps', 'baby spinach', 'greek yoghurt', 'limes'],
    ['Lunch', 'Roast Pumpkin, Orange and Feta Salad', 'pumpkin', 'oranges', 'feta', 'rocket', 'olive oil'],
    ['Dinner', 'Moroccan Chicken with Apricots and Couscous', 'chicken thigh fillets', 'dried apricots', 'couscous', 'brown onion', 'ground cinnamon', 'garlic'],
    ['Dinner', 'Beef Rissoles with Mash', 'lean beef mince', 'rolled oats', 'potatoes', 'milk', 'brown onion'],
    ['Dinner', 'Satay Chicken with Rice', 'chicken thigh fillets', 'peanut butter', 'jasmine rice', 'light coconut milk', 'soy sauce'],
    ['Dinner', 'Mac and Cheese with Peas', 'macaroni', 'cheddar cheese', 'milk', 'frozen peas'],
  ]) assert.equal(clash(...one), null, one[1]);
});
test('yoghurt next to meat or lentils is a sauce, and no sweet bowl', () => {
  for (const one of [
    ['Lunch', 'Beef Kofta Pita with Yoghurt', 'beef mince', 'wholemeal pita bread', 'greek yoghurt', 'cucumber', 'tomatoes', 'ground cumin', 'garlic'],
    ['Dinner', 'Lebanese Chicken with Garlic Yoghurt', 'chicken thigh fillets', 'potatoes', 'greek yoghurt', 'lemon', 'garlic', 'olive oil'],
    ['Dinner', 'Lentil Soup with Lemon Yoghurt', 'brown lentils', 'carrots', 'brown onion', 'greek yoghurt', 'lemon', 'ground cumin'],
    ['Breakfast', 'Turkish Eggs with Yoghurt and Toast', 'free range eggs', 'greek yoghurt', 'wholemeal bread', 'garlic', 'smoked paprika', 'butter'],
    ['Dinner', 'Yoghurt-Marinated Chicken with Rice', 'chicken thigh fillets', 'greek yoghurt', 'jasmine rice', 'garam masala'],
  ]) assert.equal(clash(...one), null, one[1]);
  for (const one of [
    ['Breakfast', 'Yoghurt with Berries and Cheddar', 'greek yoghurt', 'mixed berries', 'cheddar cheese'],
    ['Breakfast', 'Banana Yoghurt Bowl', 'bananas', 'greek yoghurt', 'garlic'],
  ]) assert.ok(clash(...one), one[1]);
});
test('a dish that promises something and forgot to say so gets it', () => {
  const added = (type, name, ...foods) => completed(dish(type, name, ...foods)).map(({ name: food }) => food);
  assert.deepEqual(added('Dinner', 'Creamy Mac and Cheese', 'cheddar cheese', 'milk'), ['macaroni']);
  assert.deepEqual(added('Dinner', 'Lentil Shepherd’s Pie', 'red lentils', 'carrots'), ['potatoes']);
  assert.deepEqual(added('Lunch', 'Cheesy Bean Toastie', 'canned cannellini beans', 'cheddar cheese'), ['wholemeal bread']);
  assert.deepEqual(added('Breakfast', 'Apple Porridge', 'rolled oats', 'apples'), ['full cream milk']);
  assert.deepEqual(added('Breakfast', 'Apple Porridge', 'rolled oats', 'apples', 'soy milk'), []);
  assert.deepEqual(added('Snack', 'Banana Smoothie', 'bananas', 'greek yoghurt'), []);
  assert.deepEqual(added('Dinner', 'Slow-Cooked Beef Stew with Potatoes', 'diced beef', 'potatoes'), []);
  assert.deepEqual(added('Dinner', 'Roast Potatoes and Toasted Almonds', 'potatoes', 'almonds'), []); // toasted isn't toast
  assert.deepEqual(added('Dinner', 'Egg Fried Rice', 'jasmine rice', 'free range eggs', 'frozen peas', 'soy sauce'), ['olive oil']); // nothing's fried in nothing
  assert.deepEqual(added('Dinner', 'Ginger Beef Stir-Fry with Rice', 'beef strips', 'jasmine rice', 'sesame oil'), []);
});
test('what fills up a day goes where people have it: in the dish, next to it, or not at all', () => {
  const at = (food, ...about) => placeFor(food, dish(...about));
  assert.equal(at('peanut butter', 'Breakfast', 'Banana Porridge', 'rolled oats', 'milk', 'bananas'), 'in');
  assert.equal(at('cheddar cheese', 'Breakfast', 'Banana Porridge', 'rolled oats', 'milk', 'bananas'), null);
  assert.equal(at('olive oil', 'Snack', 'Banana Smoothie', 'bananas', 'milk'), null);
  assert.equal(at('wholemeal bread', 'Snack', 'Banana Smoothie', 'bananas', 'milk'), null);
  assert.equal(at('bananas', 'Breakfast', 'Spinach and Cheddar Breakfast Wrap', 'wholemeal wraps', 'frozen spinach', 'cheddar cheese'), 'aside');
  assert.equal(at('low fat milk', 'Snack', 'Cheese on Toast', 'wholemeal bread', 'cheddar cheese'), 'aside');
  assert.equal(at('bananas', 'Dinner', 'Beef Stew', 'diced beef', 'potatoes'), null);
  assert.equal(at('wholemeal bread', 'Dinner', 'Beef and Carrot Stew', 'diced beef', 'carrots'), 'aside');
  assert.equal(at('rolled oats', 'Dinner', 'Beef and Carrot Stew', 'diced beef', 'carrots'), null);
  assert.equal(at('olive oil', 'Dinner', 'Beef and Carrot Stew', 'diced beef', 'carrots'), 'in');
  assert.equal(at('cheddar cheese', 'Dinner', 'Smoky Bean Chilli', 'canned kidney beans', 'jasmine rice'), 'in');
  assert.equal(at('cheddar cheese', 'Dinner', 'Soy Ginger Tofu Stir-Fry', 'firm tofu', 'jasmine rice', 'soy sauce'), null);
  assert.equal(at('free range eggs', 'Dinner', 'Thai Green Curry', 'chicken thigh', 'jasmine rice'), null);
  assert.equal(at('almonds', 'Snack', 'Yoghurt with Berries', 'greek yoghurt', 'frozen mixed berries'), 'in');
});
test('sweet or savoury', () => {
  assert.equal(isSweet(dish('Breakfast', 'Cinnamon Apple Porridge', 'rolled oats', 'apples')), true);
  assert.equal(isSweet(dish('Snack', 'Peanut Butter and Banana on Toast', 'wholemeal bread', 'peanut butter', 'bananas')), true);
  assert.equal(isSweet(dish('Breakfast', 'Scrambled Eggs on Toast', 'free range eggs', 'wholemeal bread')), false);
  assert.equal(isSweet(dish('Dinner', 'Honey Soy Chicken', 'chicken thigh', 'jasmine rice', 'honey')), false);
  assert.equal(isSweet(dish('Snack', 'Hummus with Carrot Sticks', 'hummus', 'carrots')), false);
});
test('what\'s added doesn\'t turn a dish into something nobody makes', () => {
  const at = (food, type, name, ...foods) => placeFor(food, { type, name, foods });
  const BEANS = ['Breakfast', 'Baked Beans on Cheesy Toast', 'canned baked beans', 'wholemeal bread', 'tasty cheese', 'smoked paprika'], MAC = ['Lunch', 'Baked Mac and Cheese', 'pasta', 'tasty cheese', 'full cream milk', 'garlic'], STEW = ['Dinner', 'Lentil and Potato Stew', 'canned lentils', 'potatoes', 'carrots', 'beef stock'];
  for (const food of ['frozen peas', 'brown onion', 'broccoli', 'potatoes', 'canned kidney beans']) assert.equal(at(food, ...BEANS), null, `${food} at breakfast`);
  for (const food of ['canned kidney beans', 'red lentils', 'potatoes', 'brown onion']) assert.equal(at(food, ...MAC), null, `${food} with mac and cheese`);
  assert.equal(at('frozen peas', ...MAC), 'aside');
  assert.equal(at('broccoli', 'Dinner', 'Beef Shepherd\'s Pie', 'beef mince', 'potatoes', 'carrots'), 'aside');
  assert.equal(at('frozen peas', ...STEW), 'in');
  assert.equal(at('red lentils', ...STEW), 'in');
  assert.equal(at('red lentils', 'Lunch', 'Chicken Fried Rice', 'chicken breast', 'jasmine rice', 'soy sauce'), null);
  assert.equal(at('canned chickpeas', 'Lunch', 'Greek Chicken Salad', 'chicken breast', 'cos lettuce', 'tomatoes'), 'in');
  assert.equal(at('tasty cheese', ...STEW), null);
  assert.equal(at('tasty cheese', 'Dinner', 'Spaghetti Bolognese', 'spaghetti', 'beef mince', 'canned diced tomatoes'), 'in');
  assert.equal(at('baby spinach', 'Breakfast', 'Scrambled Eggs on Toast', 'free range eggs', 'wholemeal bread'), 'in');
  assert.equal(at('bananas', ...BEANS), 'aside');
  assert.equal(at('frozen spinach', 'Snack', 'Banana and Oat Smoothie', 'bananas', 'full cream milk', 'rolled oats'), null);
});
