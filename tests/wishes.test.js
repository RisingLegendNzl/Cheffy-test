'use strict';
// What they feel like eating, as wishes a dish can meet (utils/wishes.js)

const { test } = require('node:test');
const assert = require('node:assert/strict');
require('./stand-ins');
const { wishesIn } = require('../utils/wishes');
const { needsIn } = require('../utils/food-needs');
const { houseDishes } = require('../utils/house-dishes');

const said = (text, limits) => wishesIn(text, limits).map((wish) => wish.said);
const meets = (text, name, ...foods) => wishesIn(text).filter(({ isMet }) => isMet({ name, foods: foods.map((one) => ({ name: one })) })).map((wish) => wish.said);

test('dishes they name are wishes, each as a whole', () => {
  assert.deepEqual(said('Cozy comfort food — mac & cheese, shepherd\'s pie, slow-cooked stews'), ['mac & cheese', 'shepherd\'s pie', 'slow-cooked stews']);
  assert.deepEqual(said('fish and chips, spaghetti bolognese and tacos'), ['fish and chips', 'spaghetti bolognese', 'tacos']);
  assert.deepEqual(said('steak with mushroom sauce'), ['steak', 'mushroom']);
  assert.deepEqual(said('Mediterranean'), []);
  assert.deepEqual(said('something spicy, with lots of herbs'), []);
  assert.deepEqual(said(''), []);
});
test('a wish is for breakfast or for a main meal', () => {
  assert.deepEqual(wishesIn('pancakes, strawberries, steak, mac & cheese').map(({ isEarly }) => isEarly), [true, true, false, false]);
});
test('one of two is enough when they say or, and what they don\'t want isn\'t a wish', () => {
  assert.deepEqual(said('curry or stir fry'), ['curry or stir fry']);
  assert.deepEqual(meets('curry or stir fry', 'Thai Green Curry with Rice', 'chicken'), ['curry or stir fry']);
  assert.deepEqual(said('no fish. More chicken please'), ['chicken']);
});
test('a dish meets a wish by its name, or by what\'s in it', () => {
  const text = 'mac & cheese, shepherd\'s pie, slow-cooked stews';
  assert.deepEqual(meets(text, 'Baked Mac and Cheese with Peas', 'macaroni', 'tasty cheese'), ['mac & cheese']);
  assert.deepEqual(meets(text, 'Beef and Lentil Cottage Pie', 'lean beef mince', 'potatoes'), ['shepherd\'s pie']);
  assert.deepEqual(meets(text, 'Braised Beef Casserole with Barley', 'diced beef'), ['slow-cooked stews']);
  assert.deepEqual(meets(text, 'Cheesy Lentil Bake', 'red lentils', 'cheddar cheese'), []); // cheese isn't mac and cheese
  assert.deepEqual(meets('steak', 'Seared Rump with Chimichurri', 'rump steak'), ['steak']);
  assert.deepEqual(meets('salmon', 'Teriyaki Fish Bowl', 'salmon fillets'), ['salmon']);
});
test('what they can\'t have isn\'t missed', () => {
  assert.deepEqual(said('salmon, tofu curry', needsIn({ diet: 'vegan' })), ['tofu', 'curry']);
  assert.deepEqual(said('steak, mac & cheese', needsIn({ diet: 'vegan' })), ['mac & cheese']); // there's vegan cheese
});
test('the house dishes meet the wishes people have most', () => {
  const mains = houseDishes('Dinner');
  for (const { said: wish, isMet } of wishesIn('mac and cheese, shepherds pie, stew, curry, spaghetti bolognese, fried rice, chilli con carne, soup, stir fry, wraps')) assert.ok(mains.some(isMet), wish);
});
