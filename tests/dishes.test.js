'use strict';
// Reading the dishes an AI writes (utils/dishes.js), and the foods people count instead of weigh (utils/pieces.js)

const { test } = require('node:test');
const assert = require('node:assert/strict');
require('./stand-ins');
const { dishesSoFar, tidyDish } = require('../utils/dishes');
const { pieceFor, plural } = require('../utils/pieces');
const { needsIn } = require('../utils/food-needs');

const read = (raw, about = {}) => tidyDish(raw, { types: ['Breakfast', 'Snack'], ...about });
const foods = (dish) => Object.fromEntries(dish.foods.map(({ name, grams }) => [name, grams]));

test('dishes are read while the answer is still coming in', () => {
  const text = '{"dishes":[{"meal":"Breakfast","name":"Porridge {big}","foods":{"rolled oats":80}},{"meal":"Snack","name":"Toast \\"special\\"","foods":{"wholemeal bread":2}},{"meal":"Sna';
  assert.deepEqual(dishesSoFar(text).map(({ name }) => name), ['Porridge {big}', 'Toast "special"']);
  assert.deepEqual(dishesSoFar('{"dis'), []);
  assert.deepEqual(dishesSoFar('{"dishes":[{"name":"One","foods":{"a":1}}]}').length, 1);
  assert.deepEqual(dishesSoFar('nonsense'), []);
});
test('a dish has its foods by their everyday name, in grams, and without what goes in by itself', () => {
  const dish = read({ meal: 'Breakfast', name: 'peanut butter and banana porridge', foods: { 'Rolled Oats': 90, 'full cream milk': '300ml', bananas: 1, 'peanut butter': 20, water: 100, salt: 1, 'ground cinnamon': 2 } });
  assert.equal(dish.name, 'Peanut butter and banana porridge');
  assert.equal(dish.type, 'Breakfast');
  assert.deepEqual(foods(dish), { 'rolled oats': 90, 'full cream milk': 300, bananas: 120, 'peanut butter': 20, 'ground cinnamon': 2 });
});
test('eggs, slices, wraps and whole fruit can be said by how many', () => {
  assert.deepEqual(foods(read({ meal: 'Breakfast', name: 'Eggs on Toast', foods: { 'free range eggs': 2, 'wholemeal bread': 2, tomatoes: 100 } })), { 'free range eggs': 100, 'wholemeal bread': 76, tomatoes: 100 });
  assert.deepEqual(foods(read({ meal: 'Snack', name: 'Apple with Peanut Butter', foods: { apples: 1, 'peanut butter': 20 } })), { apples: 165, 'peanut butter': 20 });
  assert.deepEqual(pieceFor('wholemeal wraps'), { unit: 'wrap', grams: 45 });
  assert.deepEqual(pieceFor('bananas'), { unit: 'banana', grams: 120 });
  assert.deepEqual(pieceFor('kiwi fruit'), { unit: 'kiwi fruit', grams: 75 });
  assert.deepEqual(pieceFor('wholemeal bread'), { unit: 'slice', grams: 38 });
  for (const name of ['rolled oats', 'breadcrumbs', 'canned peaches', 'dried apricots', 'orange juice', 'apple cider vinegar', 'frozen mango', 'eggplant', 'egg noodles', 'egg whites', 'jasmine rice', 'turkish bread', 'banana bread', 'rice paper rolls']) assert.equal(pieceFor(name), null, name);
  assert.deepEqual(['banana', 'peach', 'kiwi fruit', 'egg'].map(plural), ['bananas', 'peaches', 'kiwi fruit', 'eggs']);
});
test('a dish nobody would make, or without anything in it, is not used, and says why', () => {
  assert.match(read({ meal: 'Snack', name: 'Banana and Orange Wraps', foods: { 'wholemeal wraps': 2, bananas: 1, oranges: 1 } }).why, /banana/);
  assert.match(read({ meal: 'Breakfast', name: 'Cheesy Porridge with Berries', foods: { 'rolled oats': 80, milk: 250, 'cheddar cheese': 30, 'mixed berries': 80 } }).why, /cheddar|berries/);
  assert.ok(read({ meal: 'Snack', name: 'Snack', foods: { bananas: 1, 'greek yoghurt': 150 } }).why);
  assert.ok(read({ meal: 'Snack', name: 'Air', foods: {} }).why);
  assert.ok(read({ meal: 'Dinner', name: 'Beef Stew', foods: { 'diced beef': 200, potatoes: 200 } }).why); // not asked for here
  assert.ok(read(null).why);
});
test('what a dish promises is in it', () => {
  const dish = read({ meal: 'Lunch', name: 'Mac and Cheese', foods: { 'cheddar cheese': 50, milk: 150, 'plain flour': 10 } }, { types: ['Lunch', 'Dinner'] });
  assert.equal(foods(dish).macaroni, 90);
  assert.equal(foods(read({ meal: 'Dinner', name: 'Lemon and Garlic Chicken with Rice', foods: { 'chicken thigh fillets': 180, 'jasmine rice': 80, 'baby spinach': 60 } }, { types: ['Dinner'] })).garlic, 5);
});
test('one oil to cook with, one line for one food, and stock as the liquid', () => {
  const dish = read({ meal: 'Dinner', name: 'Chicken Fried Rice', foods: { 'chicken breast': 150, 'jasmine rice': 80, 'vegetable oil': 10, 'olive oil': 5, 'sesame oil': 5, 'chicken stock powder': 4, carrots: 60, carrot: 20 } }, { types: ['Dinner'] });
  assert.deepEqual(foods(dish), { 'chicken breast': 150, 'jasmine rice': 80, 'olive oil': 15, 'sesame oil': 5, 'chicken stock': 200, carrots: 80 });
});
test('what\'s said by its cooked weight is bought dry or raw', () => {
  const lunch = (own) => foods(read({ meal: 'Lunch', name: 'Something Warm', foods: own }, { types: ['Lunch'] }));
  assert.deepEqual(lunch({ 'cooked jasmine rice': 240, 'free range eggs': 2 }), { 'jasmine rice': 80, 'free range eggs': 100 });
  assert.deepEqual(lunch({ 'penne pasta (cooked)': 250, 'pasta sauce': 100 }), { 'penne pasta': 100, 'pasta sauce': 100 });
  assert.deepEqual(lunch({ 'leftover cooked chicken breast': 120, 'steamed rice': 150 }), { 'chicken breast': 160, rice: 50 });
  assert.deepEqual(lunch({ 'hard-boiled eggs': 2, 'cooked lentils': 150 }), { eggs: 100, 'canned lentils': 150 });
  assert.deepEqual(lunch({ 'cooked prawns': 150, 'boiled potatoes': 200 }), { 'cooked prawns': 150, potatoes: 222 }); // the prawns are sold that way
});
test('on a small budget spinach that\'s cooked comes from the freezer, and in a salad it doesn\'t', () => {
  const own = { 'free range eggs': 2, 'wholemeal bread': 2, 'baby spinach': 50 }, at = (name, isSmall) => Object.keys(foods(read({ meal: 'Lunch', name, foods: own }, { types: ['Lunch'], isSmall })));
  assert.ok(at('Scrambled Eggs with Spinach on Toast', true).includes('frozen spinach'));
  assert.ok(at('Scrambled Eggs with Spinach on Toast', false).includes('baby spinach'));
  for (const name of ['Egg and Spinach Salad with Toast', 'Egg and Spinach Sandwich', 'Egg and Spinach Wrap']) assert.ok(at(name, true).includes('baby spinach'), name);
});
test('what\'s slow-cooked is made with meat that gets better by it, and not with mince', () => {
  const dinner = (name, own) => foods(read({ meal: 'Dinner', name, foods: own }, { types: ['Dinner'] }));
  assert.deepEqual(Object.keys(dinner('Slow-Braised Lebanese Beef with Rice', { 'beef mince': 150, 'jasmine rice': 80, 'ground cumin': 2 })), ['diced beef', 'jasmine rice', 'ground cumin']);
  assert.ok('diced lamb' in dinner('Lamb and Apricot Tagine', { 'lamb mince': 150, 'dried apricots': 30, couscous: 80 }));
  for (const name of ['Slow-Cooked Beef Ragu with Penne', 'Slow-Cooked Bolognese', 'Beef and Bean Chilli', 'Meatball Casserole', 'Savoury Mince Stew with Mash', 'Beef Kofta with Rice']) assert.ok('beef mince' in dinner(name, { 'beef mince': 150, 'penne pasta': 80, 'canned diced tomatoes': 200, 'canned kidney beans': 100 }), name);
});
test('what they can\'t have never gets in: not the main food, and no seasoning either', () => {
  const vegan = needsIn({ diet: 'vegan' });
  assert.match(read({ meal: 'Breakfast', name: 'Yoghurt Bowl', foods: { 'greek yoghurt': 200, bananas: 1 } }, { limits: vegan }).why, /yoghurt/);
  const curry = read({ meal: 'Dinner', name: 'Chickpea Curry with Rice', foods: { 'canned chickpeas': 200, 'jasmine rice': 80, 'coconut milk': 100, 'curry powder': 5, garlic: 5, 'fish sauce': 10 } }, { types: ['Dinner'], limits: vegan });
  assert.ok(!('fish sauce' in foods(curry)) && foods(curry).garlic === 5);
  assert.match(read({ meal: 'Dinner', name: 'Honey Soy Tofu with Rice', foods: { 'firm tofu': 200, 'jasmine rice': 80, honey: 15, 'soy sauce': 15 } }, { types: ['Dinner'], limits: vegan }).why, /honey/); // it's named after it
});
