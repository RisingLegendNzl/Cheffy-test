'use strict';
// The foods from Food Standards Australia New Zealand's list, and that nothing says it's Australian without being on it

require('./stand-ins');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { foods } = require('../data/fsanz-foods.json');
const { HOT_PATH_NUTRITION } = require('../api/nutrition-hotpath');
const { CANON } = require('../api/_canon');
const { tableFacts } = require('../utils/nutrition-facts');

const quiet = () => {}, KJ = 4.184;
const facts = async (name) => { const { source, kcal, protein, fat, carbs, fibre } = await tableFacts(name, quiet); return [source, Math.round(kcal * KJ), protein, fat, carbs, fibre]; };

test('rump steak has the numbers of raw rump, not of sirloin', async () => {
  for (const name of ['beef rump steak', 'rump steak', 'steak']) assert.deepEqual(await facts(name), ['table', 546, 20, 5.6, 0, 0], name);
});
test('every cut of steak has its own numbers, under each of its names, and so does each capsicum', async () => {
  for (const [names, kj] of [[['sirloin steak', 'sirloin', 'beef sirloin', 'porterhouse steak'], 599], [['scotch fillet steak', 'scotch fillet', 'rib eye steak', 'ribeye steak', 'ribeye'], 751], [['eye fillet steak', 'eye fillet', 'beef tenderloin'], 710], [['t-bone steak'], 988], [['green capsicum'], 69], [['red capsicum', 'capsicum'], 115]]) {
    for (const name of names) assert.equal((await facts(name))[1], kj, name);
  }
});
test('potatoes have the Australian numbers, and their fibre is not taken off the carbs a second time', async () => {
  for (const name of ['potatoes', 'washed potatoes']) assert.deepEqual(await facts(name), ['table', 242, 2, 0, 11.5, 1.1], name);
  assert.deepEqual(await facts('kumara'), ['table', 273, 1.4, 0.2, 13.2, 2.6]);
});
test('every food on the list is used the way FSANZ gives it', async () => {
  for (const [name, { keys, kj, protein, fat, carbs, fibre }] of Object.entries(foods)) {
    for (const key of keys) assert.deepEqual(await facts(key), ['table', kj, protein, fat, carbs, fibre], `${key}: ${name}`);
  }
  assert.ok(Object.keys(foods).length >= 50);
});
test('the energy is what FSANZ counts for the protein, fat, carbs and fibre', () => {
  for (const [name, { id, kj, protein, fat, carbs, fibre }] of Object.entries(foods)) {
    const sum = 17 * protein + 37 * fat + 16.5 * carbs + 8 * fibre;
    // Fruit and some vegetables also have acids and sugar alcohols, which count and aren't in here
    assert.ok(sum <= kj + 8 && sum >= kj * (carbs + fibre > 0.5 ? 0.74 : 0.98) - 5, `${name}: ${kj} kJ, and ${sum.toFixed(0)} from what's in it`);
    assert.match(id, /^F\d{6}$/, name);
  }
});
test('nothing says it is Australian without being on the list', () => {
  const listed = new Set(Object.values(foods).flatMap(({ keys }) => keys)), says = ({ source }) => /ausnut|afcd|fsanz/i.test(source);
  assert.deepEqual(Object.keys(HOT_PATH_NUTRITION).filter((key) => says(HOT_PATH_NUTRITION[key]) && !listed.has(key)), []);
  assert.deepEqual(Object.keys(CANON).filter((key) => says(CANON[key])), []);
});
