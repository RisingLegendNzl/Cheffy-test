// What foods have of the vitamins and minerals that matter for putting meals together (25 December 2026), from FSANZ's tables:
// data/fsanz-micros.json and utils/nutrients.js.
const test = require('node:test');
const assert = require('node:assert/strict');
require('./stand-ins');
const { tableFacts } = require('../utils/nutrition-facts');
const { goodFor } = require('../utils/nutrients');
const MICROS = require('../data/fsanz-micros.json');
const FSANZ = require('../data/fsanz-foods.json').foods;

const of = async (food) => (await tableFacts(food)).micros;

test('a food has what FSANZ lists for it, and where that comes from', async () => {
  assert.deepEqual(await of('chicken breast'), { kind: 'meat', iron: 0.26, zinc: 0.52 });
  assert.deepEqual(await of('salmon fillets'), { kind: 'meat', magnesium: 28, omega3: 2190 });
  assert.deepEqual(await of('free range eggs'), { kind: 'animal', iron: 1.9, zinc: 1.13 });
  assert.deepEqual(await of('dried red lentils'), { kind: 'plant', iron: 9.1, zinc: 1.6, magnesium: 94 });
  assert.deepEqual(await of('olive oil'), { kind: 'plant' }); // nothing that matters here, which the app has to know too
});
test('cooking takes vitamin C away, so what\'s cooked counts for half', async () => {
  assert.deepEqual(await of('broccoli'), { kind: 'plant', iron: 0.72, vitaminC: 44, vitaminA: 36 }); // 57 boiled, by the same table
  assert.equal((await of('red capsicum')).vitaminC, 120);
  assert.equal((await of('oranges')).vitaminC, 50); // eaten raw
  assert.equal((await of('lemon juice')).vitaminC, 36);
  assert.equal((await of('frozen strawberries')).vitaminC, 53);
  assert.equal((await of('fresh strawberries')).vitaminC, 76);
});
test('foods from other tables have FSANZ\'s vitamins and minerals for the same food', async () => {
  assert.deepEqual(await of('canned chickpeas'), { kind: 'plant', iron: 1.8, zinc: 1, magnesium: 27 });
  assert.equal((await of('canned lentils')).iron, 1.63); // boiled lentils, though their calories are looked up as white beans
  assert.equal((await of('rolled oats')).magnesium, 104);
  assert.equal((await of('low fat milk')).calcium, 119);
  assert.equal((await of('greek yoghurt')).calcium, 109); // strained, so less than the 182 of other yoghurt
  assert.equal((await of('dark chocolate')).magnesium, 120);
  assert.equal((await of('milk chocolate')).magnesium, undefined);
  assert.equal((await of('cocoa powder')).magnesium, 590);
  assert.equal((await of('canned tuna in springwater')).omega3, 752);
});
test('a fruit or vegetable nobody looked up is unsure, one with next to no vitamin C isn\'t', async () => {
  for (const food of ['guava', 'baby potatoes', 'mixed leaves', 'tomato pasta sauce']) assert.equal((await of(food)).unsure, true, food);
  for (const food of ['cucumber', 'brown onion', 'garlic', 'mushrooms', 'apples', 'blueberries', 'firm tofu', 'red capsicum', 'olive oil', 'jasmine rice']) assert.equal((await of(food)).unsure, undefined, food);
});
test('names people use for foods in the table are found', async () => {
  for (const food of ['kiwi fruit', 'dried green lentils', 'dried brown lentils', 'red split lentils']) assert.equal((await tableFacts(food)).source, 'table', food);
  assert.equal((await of('kiwi fruit')).vitaminC, 85);
});
test('every link leads to a food with numbers, and FSANZ\'s names are the same in both files', () => {
  for (const [food, link] of Object.entries(MICROS.links)) assert.ok(MICROS.foods[[link].flat()[0]], food);
  for (const [raw, frozen] of Object.entries(MICROS.frozen)) assert.ok(MICROS.foods[raw]?.raw && MICROS.foods[frozen]?.raw, raw);
  const names = Object.fromEntries(Object.entries(FSANZ).map(([name, { id }]) => [id, name]));
  for (const [id, { name }] of Object.entries(MICROS.foods)) if (names[id]) assert.equal(name, names[id]);
});
test('the AI hears what an amount of a food is good for', async () => {
  assert.deepEqual(goodFor(await of('canned chickpeas'), 120), ['plant iron']);
  assert.deepEqual(goodFor(await of('canned chickpeas'), 40), []); // too little to matter
  assert.deepEqual(goodFor(await of('red capsicum'), 100), ['vitamin C']);
  assert.deepEqual(goodFor(await of('baby spinach'), 80), ['plant iron', 'vitamin A']);
  assert.deepEqual(goodFor(await of('carrots'), 80), ['vitamin A']);
  assert.deepEqual(goodFor(await of('lean beef mince'), 200), []); // its iron needs no help
  assert.deepEqual(goodFor(undefined, 100), []);
});
