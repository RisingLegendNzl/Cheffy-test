// The vitamins and minerals per 100g that the app shows with a food (25 December 2026): web/src/helpers/vitamins.js
const test = require('node:test');
const assert = require('node:assert/strict');
require('./stand-ins');
const { tableFacts } = require('../utils/nutrition-facts');

const load = async () => ({ ...await import('../web/src/helpers/vitamins.js'), ...await import('../web/src/helpers/nutrition.js') });
const rowsOf = async (food) => { const { vitaminsOf } = await load(); return vitaminsOf((await tableFacts(food)).nutrients); };

test('an orange, a banana and a carrot say what they have per 100g, and what part of a day that is', async () => {
  const orange = await rowsOf('oranges'), row = (rows, id) => rows.find((one) => one.id === id);
  assert.deepEqual(row(orange, 'vitaminC'), { id: 'vitaminC', name: 'Vitamin C', unit: 'mg', per100: 50, daily: 125 });
  assert.equal(row(await rowsOf('bananas'), 'potassium').per100, 348);
  assert.equal(row(await rowsOf('bananas'), 'potassium').daily, undefined); // the Food Standards Code has no daily intake for it
  assert.equal(Math.round(row(await rowsOf('carrots'), 'vitaminA').daily), 219);
});
test('vitamins come first, then minerals, and one that nobody measured is left out instead of zero', async () => {
  const names = (await rowsOf('bananas')).map(({ name }) => name);
  assert.deepEqual(names.slice(0, 5), ['Vitamin A', 'Thiamin (B1)', 'Riboflavin (B2)', 'Niacin (B3)', 'Pantothenic acid (B5)']);
  assert.equal(names.at(-1), 'Zinc');
  const { vitaminsOf } = await load();
  assert.deepEqual(vitaminsOf({ of: 'A food', vitaminC: 0, zinc: 1.2 }).map(({ id, per100 }) => [id, per100]), [['vitaminC', 0], ['zinc', 1.2]]);
  assert.deepEqual(vitaminsOf(null), []);
  assert.deepEqual(vitaminsOf(undefined), []);
});
test('what a food has most of is named', async () => {
  const { mostOf } = await load();
  assert.deepEqual(mostOf(await rowsOf('oranges')).map(({ id }) => id), ['vitaminC', 'folate']);
  assert.deepEqual(mostOf(await rowsOf('carrots')).map(({ id }) => id)[0], 'vitaminA');
  assert.deepEqual(mostOf(await rowsOf('olive oil')).map(({ id }) => id), ['vitaminE']);
  assert.deepEqual(mostOf(await rowsOf('sugar')), []);
});
test('small amounts keep the figures that matter', async () => {
  const { describeSmall } = await load();
  assert.deepEqual([describeSmall(0, 'mg'), describeSmall(0.022, 'mg'), describeSmall(0.004, 'mg'), describeSmall(0.37, 'mg'), describeSmall(3.56, 'µg'), describeSmall(50, 'mg'), describeSmall(1640, 'µg')], ['0mg', '0.02mg', '<0.01mg', '0.37mg', '3.6µg', '50mg', '1,640µg']);
});
test('a food without a label has saturated fat, sugars and sodium too, and meals count them', async () => {
  const { tableRows, addUp } = await load(), facts = await tableFacts('bananas');
  assert.deepEqual(tableRows(facts).map(({ id }) => id), ['energy', 'protein', 'fat', 'saturated', 'carbs', 'sugars', 'fibre', 'sodium']);
  assert.equal(tableRows(facts).find(({ id }) => id === 'sugars').per100, 13.4);
  const { rows } = addUp([{ food: 'banana', key: 'bananas', amount: 200, measure: 'g' }], { banana: { facts } });
  assert.equal(rows.find(({ id }) => id === 'sugars').amount, 26.8);
  // Only close to it: then the vitamins are shown with the name of that food, and the label's rows stay what they were
  assert.ok(!tableRows(await tableFacts('greek yoghurt')).some(({ id }) => id === 'sugars'));
  assert.deepEqual(tableRows({ source: 'table', kcal: 100, protein: 1, fat: 2, carbs: 3 }).map(({ id }) => id), ['energy', 'protein', 'fat', 'carbs']); // a plan from before
});
