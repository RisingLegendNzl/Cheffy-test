// The vitamins and minerals of foods (25 December 2026), from FSANZ's own file: data/fsanz-nutrients.json and utils/nutrients.js.
// facts.nutrients is what the app shows, and facts.micros what matters for putting meals together.
const test = require('node:test');
const assert = require('node:assert/strict');
require('./stand-ins');
const { tableFacts } = require('../utils/nutrition-facts');
const { goodFor } = require('../utils/nutrients');
const { HOT_PATH_NUTRITION: HOT } = require('../api/nutrition-hotpath');
const MICROS = require('../data/fsanz-nutrients.json');
const FSANZ = require('../data/fsanz-foods.json').foods;

const of = async (food) => (await tableFacts(food)).micros;
const listed = async (food) => (await tableFacts(food)).nutrients;

test('a food has what FSANZ lists for it, and where that comes from', async () => {
  const some = async (food, ...ids) => { const all = await of(food); return Object.fromEntries(['kind', ...ids].map((id) => [id, all[id]])); };
  assert.deepEqual(await some('chicken breast', 'iron', 'zinc'), { kind: 'meat', iron: 0.26, zinc: 0.52 });
  assert.deepEqual(await some('salmon fillets', 'magnesium'), { kind: 'meat', magnesium: 28 });
  assert.ok((await of('salmon fillets')).omega3 > 2100);
  assert.deepEqual(await some('free range eggs', 'iron', 'zinc'), { kind: 'animal', iron: 1.9, zinc: 1.13 });
  assert.deepEqual(await some('dried red lentils', 'iron', 'zinc', 'magnesium'), { kind: 'plant', iron: 9.1, zinc: 1.6, magnesium: 94 });
  assert.equal((await of('olive oil')).kind, 'plant');
  assert.ok(!((await of('olive oil')).iron > 0.5));
});
test('cooking takes vitamin C away, so what\'s cooked counts for half', async () => {
  const { iron, vitaminC, vitaminA } = await of('broccoli'); // 57 boiled, by the same table
  assert.deepEqual({ iron, vitaminC, vitaminA }, { iron: 0.72, vitaminC: 44, vitaminA: 36 });
  assert.equal((await of('red capsicum')).vitaminC, 120);
  assert.equal((await of('oranges')).vitaminC, 50); // eaten raw
  assert.equal((await of('lemon juice')).vitaminC, 35); // 36 in 100ml
  assert.equal((await of('frozen strawberries')).vitaminC, 53);
  assert.equal((await of('fresh strawberries')).vitaminC, 76);
});
test('foods from other tables have FSANZ\'s vitamins and minerals for the same food', async () => {
  const { iron, zinc, magnesium } = await of('canned chickpeas');
  assert.deepEqual({ iron, zinc, magnesium }, { iron: 1.8, zinc: 1, magnesium: 27 });
  assert.equal((await of('canned lentils')).iron, 1.63); // boiled lentils
  assert.equal((await of('rolled oats')).magnesium, 104);
  assert.equal((await of('low fat milk')).calcium, 115); // 119 in 100ml
  assert.equal((await of('greek yoghurt')).calcium, 105); // strained, so less than the 175 of other yoghurt
  assert.equal((await of('dark chocolate')).magnesium, 120);
  assert.equal((await of('cocoa powder')).magnesium, 590);
  assert.equal((await of('canned tuna in springwater')).omega3, 752);
});
test('a fruit or vegetable nobody looked up is unsure, one with next to no vitamin C isn\'t', async () => {
  for (const food of ['dragonfruit', 'starfruit', 'gai lan']) assert.equal((await of(food)).unsure, true, food);
  for (const food of ['guava', 'baby potatoes', 'mixed leaves', 'tomato pasta sauce', 'cucumber', 'brown onion', 'garlic', 'mushrooms', 'apples', 'blueberries', 'firm tofu', 'red capsicum', 'olive oil', 'jasmine rice']) assert.equal((await of(food)).unsure, undefined, food);
});
test('names people use for foods in the table are found', async () => {
  for (const food of ['kiwi fruit', 'dried green lentils', 'dried brown lentils', 'red split lentils']) assert.equal((await tableFacts(food)).source, 'table', food);
  assert.equal((await of('kiwi fruit')).vitaminC, 85);
});
test('every link leads to a food with numbers, and FSANZ\'s names are the same in both files', () => {
  for (const [food, link] of Object.entries(MICROS.links)) assert.ok(MICROS.foods[[link].flat()[0]] && [link].flat()[1], food); // the same food would have its energy from there too
  for (const [fresh, frozen] of Object.entries(MICROS.frozen)) assert.ok(MICROS.foods[fresh] && MICROS.foods[frozen], fresh);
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

const VITAMINS = ['vitaminA', 'vitaminB1', 'vitaminB2', 'vitaminB3', 'vitaminB5', 'vitaminB6', 'vitaminB7', 'folate', 'vitaminB12', 'vitaminC', 'vitaminD', 'vitaminE'];
const MINERALS = ['calcium', 'copper', 'iodine', 'iron', 'magnesium', 'manganese', 'phosphorus', 'potassium', 'selenium', 'sodium', 'zinc'];

test('oranges say how much vitamin C they have, bananas how much potassium, and carrots all of their vitamins', async () => {
  const [orange, banana, carrot] = await Promise.all(['oranges', 'bananas', 'carrots'].map(listed));
  assert.equal(orange.of, 'Orange, peeled, raw');
  assert.equal(orange.vitaminC, 50);
  assert.equal(banana.potassium, 348);
  assert.equal(banana.vitaminB6, 0.22);
  assert.equal(carrot.vitaminA, 1640);
  for (const food of [orange, banana, carrot]) for (const id of [...VITAMINS.filter((one) => one !== 'vitaminB7'), ...MINERALS]) assert.equal(typeof food[id], 'number', `${food.of}: ${id}`);
});
test('what\'s listed is per 100g the way FSANZ has it, so nothing is taken off for cooking', async () => {
  assert.equal((await listed('broccoli')).vitaminC, 88);
  assert.equal((await of('broccoli')).vitaminC, 44);
});
test('every fruit and vegetable in FSANZ\'s tables has its vitamins and minerals', async () => {
  const { termsFor } = require('../utils/search-terms');
  const fresh = Object.entries(FSANZ).filter(([, { keys }]) => ['veg', 'fruit'].includes(termsFor(keys[0].replace(/_/g, ' ')).kind));
  assert.ok(fresh.length > 90, `${fresh.length}`);
  for (const [name, { id }] of fresh) {
    const missing = [...VITAMINS.filter((one) => !['vitaminB5', 'vitaminB7', 'vitaminD'].includes(one)), ...MINERALS.filter((one) => !['iodine', 'copper', 'manganese'].includes(one))].filter((one) => typeof MICROS.foods[id]?.[one] !== 'number');
    assert.deepEqual(missing, [], name);
  }
});
test('nearly every food in Cheffy\'s table has them, and never another food\'s without saying so', async () => {
  const keys = Object.keys(HOT), without = [];
  for (const key of keys) { const { nutrients } = await tableFacts(key.replace(/_/g, ' ')); if (!nutrients) without.push(key); else assert.ok(nutrients.of.length > 3, key); }
  assert.ok(without.length < 0.12 * keys.length, `${without.length} of ${keys.length}: ${without.join(', ')}`);
  assert.equal((await listed('greek yoghurt')).of, 'Yoghurt, natural, regular fat (~3%)');
  assert.equal((await listed('greek yoghurt')).near, true);
  assert.equal(await listed('garam masala'), null); // nobody knows, and that's what the app says
});
test('the numbers of everyday foods are FSANZ\'s, where they used to come from elsewhere', async () => {
  const oats = await tableFacts('rolled oats'), sour = await tableFacts('sour cream'), rice = await tableFacts('jasmine rice');
  assert.equal(oats.protein, 12.2); assert.equal(oats.carbs, 54.5); assert.equal(oats.state, 'dry');
  assert.equal(Math.round(sour.kcal), 338);
  assert.equal(rice.state, 'dry');
});
