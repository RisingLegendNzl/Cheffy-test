'use strict';
// The AI's list for the whole plan, put in order

require('./stand-ins');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { tidyWeek, needsOf, matcherFor } = require('../utils/week-list');
const { tableFacts } = require('../utils/nutrition-facts');

const row = (key, role, amount, days, more) => ({ key, role, amount, days, pack: 1000, price: 3, ...more });
const tidy = (answer, more) => tidyWeek(answer, { days: 3, meals: 3, ...more });

test('the menu has the dishes of each day, as many as there are meals', () => {
  const { menu } = tidy({ menu: [['Oats', 'Soup', 'Curry', 'Cake'], ['Toast', 7, 'Rice']], foods: [row('oats', 'carbs', 300, [1])] });
  assert.deepEqual(menu.map((dishes) => dishes.map(({ name }) => name)), [['Oats', 'Soup', 'Curry'], ['Toast', 'Rice'], []]);
});
test('foods without a name, amount or place in the shop are left out', () => {
  const { foods } = tidy({ foods: [row('rolled oats', 'carbs', 300, [1]), row('', 'veg', 100, [1]), row('water', 'dairy', 500, [1]), row('salt', 'flavour', 5, [1]), row('black pepper', 'flavour', 5, [1]), row('carrots', 'veg', 0, [1]), null] });
  assert.deepEqual(foods.map(({ key }) => key), ['rolled oats']);
});
test('the same food twice is one food for all of its days', () => {
  const { foods } = tidy({ foods: [row('greek yoghurt', 'dairy', 300, [1]), row('rolled oats', 'carbs', 200, [2]), row('plain greek yogurt', 'dairy', 200, [3, 1])] });
  assert.deepEqual(foods.map(({ key, amount, days }) => [key, amount, days]), [['greek yoghurt', 500, [1, 3]], ['rolled oats', 200, [2]]]);
});
test('a food without days is for all of them, and one with a role nobody knows gets the usual one', () => {
  const { foods } = tidy({ foods: [row('chicken thigh', 'main', 500, []), row('penne pasta', undefined, 300, [9, '2']), row('bananas', 'snack', 300, 'all'), row('soy sauce', '', 40), row('almonds', null, 80)] });
  assert.deepEqual(foods.map(({ role, days }) => [role, days]), [['protein', [1, 2, 3]], ['carbs', [2]], ['fruit', [1, 2, 3]], ['fat', [1, 2, 3]], ['flavour', [1, 2, 3]]]); // the flavours are last
});
test('a food only counts as being at home when the user said so', () => {
  const foods = [row('olive oil', 'fat', 60, [1], { home: true }), row('white rice', 'carbs', 300, [1], { home: true }), row('soy sauce', 'flavour', 40, [1], { home: true })];
  assert.deepEqual(tidy({ foods }, { pantry: 'Olive oil, rice' }).foods.map(({ atHome }) => atHome), [true, true, false]);
  assert.deepEqual(tidy({ foods }).foods.map(({ atHome }) => atHome), [false, false, false]);
  assert.deepEqual(tidy({ foods: [row('jasmine rice', 'carbs', 300, [1]), row('canned chickpeas', 'protein', 300, [1]), row('sesame oil', 'flavour', 10, [1])] }, { pantry: 'rice\ntinned chickpeas and olive oil' }).foods.map(({ atHome }) => atHome), [true, true, false]);
});
test('the usual price and pack are kept for a food the shop has no price for', () => {
  const [oats, rice, eggs] = tidy({ foods: [row('rolled oats', 'carbs', 300, [1], { pack: 750, price: 1.7 }), row('rice', 'carbs', 300, [1], { pack: '1kg', price: '$2.50' }), row('eggs', 'protein', 300, [1], { pack: null, price: 0 })] }).foods;
  assert.deepEqual(oats.usual, { price: 1.7, size: '750g', pack_grams: 750 });
  assert.deepEqual(rice.usual, { price: 2.5, size: '1kg', pack_grams: 1000 });
  assert.equal(eggs.usual, null);
});

// ── What the plan can use ──
const about = async (key, role, more) => needsOf({ key, role, amount: 700, days: [1, 2, 3, 4, 5, 6, 7], ...more }, { facts: await tableFacts(key), days: 7, mealKcal: 600, perDay: 1 });

test('what a gram of a food comes to is worked out as it is bought', async () => {
  const rice = await about('white rice', 'carbs'), milk = await about('low fat milk', 'dairy'), oil = await about('olive oil', 'fat');
  assert.ok(Math.abs(rice.per.kcal - 3.6) < 0.1, `${rice.per.kcal}`);
  assert.equal(milk.unit, 'ml'); assert.equal(oil.unit, 'ml'); assert.equal(rice.unit, 'g');
  assert.ok(oil.per.f > 0.85 && oil.per.f < 0.95, `${oil.per.f}`); // a ml of oil weighs less than a gram
});
test('there is a limit to how much of one food anyone would eat', async () => {
  const oats = await about('rolled oats', 'carbs'), few = needsOf({ key: 'rolled oats', role: 'carbs', amount: 700, days: [1] }, { facts: await tableFacts('rolled oats'), days: 7, mealKcal: 600, perDay: 0.7 });
  assert.equal(oats.most, 7 * 110);
  assert.ok(Math.abs(few.most - 7 * 110 * 0.7) < 0.01);
  assert.ok(few.want <= few.most);
  assert.ok(oats.mostADay >= 110 && oats.leastADay === 25);
});
test('a flavouring is there in the amount the list says', async () => {
  const garlic = await about('garlic', 'flavour', { amount: 40 }), soy = await about('soy sauce', 'flavour', { amount: 60 });
  assert.deepEqual([garlic.want, garlic.most, soy.want, soy.most], [40, 40, 60, 60]);
});
test('it knows what does not keep', async () => {
  for (const [key, role, fresh] of [['cooking cream', 'dairy', false], ['feta', 'dairy', false], ['cream cheese', 'dairy', true], ['chicken thigh', 'protein', true], ['low fat milk', 'dairy', true], ['baby spinach', 'veg', true], ['bananas', 'fruit', true], ['wholemeal bread', 'carbs', true], ['rolled oats', 'carbs', false], ['frozen peas', 'veg', false], ['canned tuna', 'protein', false], ['eggs', 'protein', false], ['potatoes', 'carbs', false], ['carrots', 'veg', false], ['parmesan', 'dairy', false], ['peanut butter', 'fat', false]]) assert.equal((await about(key, role)).fresh, fresh, key);
});

// ── What a day's meals call the foods ──
const SHOP = ['rolled oats', 'white rice', 'plain greek yoghurt', 'free range eggs', 'canned tuna in springwater', 'peanut butter', 'chicken thigh', 'canned chickpeas', 'olive oil', 'coconut milk'].map((key) => ({ key }));
const found = (name, foods = SHOP) => matcherFor(foods)(name)?.key ?? null;

test('a food is known by its name on the list, however it is written', () => {
  for (const [name, key] of [['rolled oats', 'rolled oats'], ['Rolled Oats ', 'rolled oats'], ['rolled_oats', 'rolled oats'], ['egg', 'free range eggs'], ['greek yogurt', 'plain greek yoghurt'], ['cooked white rice', 'white rice'], ['tinned chickpeas, drained', 'canned chickpeas']]) assert.equal(found(name), key, name);
});
test('and by a part of its name, when there is only one it can be', () => {
  assert.equal(found('rice'), 'white rice');
  assert.equal(found('tuna'), 'canned tuna in springwater');
  assert.equal(found('chicken'), 'chicken thigh');
  assert.equal(found('beef', [{ key: 'beef mince' }, { key: 'beef strips' }]), null);
});
test('a short name is the one food on the list that it can be, whatever the shop calls it', () => {
  const list = ['jasmine rice', 'rice noodles', 'wholemeal bread', 'chicken thigh fillets', 'chicken stock', 'light milk', 'coconut milk', 'free range eggs', 'red wine vinegar', 'thickened cream', 'tasty cheese', 'feta', 'lemon', 'garlic', 'potatoes', 'sweet potatoes', 'red onion', 'spring onions', 'peanut butter', 'canned black beans', 'almonds'].map((key) => ({ key }));
  for (const [name, key] of [['rice', 'jasmine rice'], ['white rice', 'jasmine rice'], ['cooked rice', 'jasmine rice'], ['noodles', 'rice noodles'], ['bread', 'wholemeal bread'], ['chicken', 'chicken thigh fillets'], ['stock', 'chicken stock'], ['milk', 'light milk'], ['eggs', 'free range eggs'], ['vinegar', 'red wine vinegar'],
    ['cream', 'thickened cream'], ['cheese', 'tasty cheese'], ['feta cheese', 'feta'], ['lemon juice', 'lemon'], ['garlic powder', 'garlic'], ['potato', 'potatoes'], ['sweet potato', 'sweet potatoes'], ['onion', 'red onion'], ['beans', 'canned black beans']]) assert.equal(found(name, list), key, name);
  // Made from it, or only named after it
  for (const name of ['butter', 'almond milk', 'egg noodles', 'rice paper', 'peanuts', 'cream cheese', 'sour cream', 'green beans', 'brown rice', 'coconut', 'coconut cream', 'rice vinegar', 'sauce', 'chicken sausages']) assert.equal(found(name, list), null, name);
});
test('something else is not taken for it', () => {
  for (const name of ['butter', 'milk', 'salmon fillets', 'cream', 'sesame oil', 'brown rice', '']) assert.equal(found(name), null, name);
});
