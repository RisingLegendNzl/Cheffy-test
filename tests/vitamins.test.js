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
// ── A day's ──
const dayOf = async (foods, labels = {}) => {
  const results = {}, items = [];
  for (const [food, amount, more] of foods) { const facts = await tableFacts(food); results[food] = { originalIngredient: food, facts, ...(labels[food] && { currentSelectionURL: food, allProducts: [{ url: food, name: food, label: { used: true, per: 'g', nutrients: labels[food] } }] }) }; items.push({ key: food, food, amount, measure: 'g', qty: amount, unit: 'g', ...more }); }
  const { vitaminsIn } = await load();
  return vitaminsIn(items, results);
};
test('a day\'s vitamins and minerals come from every food there are numbers for, not only from the few labels that have them', async () => {
  const day = await dayOf([['oranges', 200], ['bananas', 100], ['rolled oats', 80]]), row = (id) => day.rows.find((one) => one.id === id);
  assert.equal(row('vitaminC').from >= 2, true);
  assert.ok(Math.abs(row('vitaminC').amount - (2 * 50 + (await rowsOf('bananas')).find(({ id }) => id === 'vitaminC').per100)) < 1, `${row('vitaminC').amount}`);
  assert.ok(row('potassium').from === 3 && row('potassium').amount > 600, JSON.stringify(row('potassium')));
  assert.equal(row('potassium').daily, undefined);
  assert.equal(Math.round(row('vitaminC').daily), Math.round(row('vitaminC').amount / 40 * 100));
  assert.deepEqual([day.foods, day.without], [3, []]);
});
test('what\'s on a product\'s own label goes first, in whatever unit it\'s printed', async () => {
  const milk = [{ id: 'energy', name: 'Energy', unit: 'kJ', per100: 270 }, { id: 'calcium', name: 'Calcium', unit: 'mg', per100: 160 }, { id: 'vitamin-d', name: 'Vitamin D', unit: 'mg', per100: 0.001 }], day = await dayOf([['full cream milk', 200]], { 'full cream milk': milk });
  assert.equal(day.rows.find(({ id }) => id === 'calcium').amount, 320);
  assert.equal(day.rows.find(({ id }) => id === 'vitaminD').amount, 2);
  assert.ok(day.rows.find(({ id }) => id === 'vitaminB12').amount > 0); // the rest still comes from the tables
});
test('rice counts dry, a food FSANZ hasn\'t got is named, and an older plan has nothing to say', async () => {
  const dry = await dayOf([['jasmine rice', 240, { bought: 80 }]]), raw = (await rowsOf('jasmine rice')).find(({ id }) => id === 'magnesium');
  assert.ok(Math.abs(dry.rows.find(({ id }) => id === 'magnesium').amount - raw.per100 * 0.8) < 0.01);
  assert.deepEqual((await dayOf([['oranges', 100], ['gnocchi', 200]])).without, ['gnocchi']);
  const { vitaminsIn } = await load();
  assert.equal(vitaminsIn([{ key: 'x', food: 'x', amount: 100, measure: 'g' }], { x: { facts: { source: 'table', kcal: 1 } } }), null);
  assert.equal(vitaminsIn([], {}), null);
});
test('a day\'s own table has what most of its foods say something about', async () => {
  const { worthListing } = await load(), row = (id, from) => ({ id, from });
  const rows = [row('energy', 23), row('fibre', 9), row('sodium', 4), row('potassium', 3), row('fat-polyunsaturated-omega-3-epa', 1), row('polyunsaturated', 14)];
  assert.deepEqual(worthListing({ rows, foods: 23 }).map(({ id }) => id), ['energy', 'fibre', 'sodium', 'polyunsaturated']);
});
