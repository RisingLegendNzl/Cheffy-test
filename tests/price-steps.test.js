'use strict';
// What more and more of a food costs, in whole packs (utils/price-steps.js)

require('./stand-ins');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { priceSteps, usualSteps, stepFor, costOf } = require('../utils/price-steps');

const product = (price, size, more) => ({ name: `${size} at ${price}`, url: `${size}-${price}`, price, size, _matchScore: 0.9, ...more });
const costs = (steps) => steps.map(({ upTo, cost }) => [Math.round(upTo), cost]);

// ── What an amount costs ──

test('an amount costs the fewest dollars that whole packs of it take', () => {
  assert.deepEqual(costs(priceSteps([product(2, '500g'), product(3.5, '1.2kg')], 'oats', 1500)), [[505, 2], [1212, 3.5], [1505, 6], [2412, 7]]);
});
test('a deal counts from the number of packs it takes', () => {
  assert.deepEqual(costs(priceSteps([product(3, '500g', { deal: { buy: 2, for: 4 } })], 'pasta', 900)), [[505, 3], [1005, 4]]);
});
test('a piece can be up to a quarter short', () => {
  assert.deepEqual(costs(priceSteps([product(0.6, 'each', { pack_grams: 120 })], 'bananas', 240)), [[150, 0.6], [270, 1.2]]);
});
test('something that only looks like the food is not counted, however cheap it is', () => {
  assert.deepEqual(costs(priceSteps([product(5, '1kg'), product(1, '1kg', { _matchScore: 0.6 })], 'chicken', 800)), [[1010, 5]]);
});
test('a food without any price has no steps', () => assert.deepEqual(priceSteps([product(null, '1kg')], 'chicken', 800), []));
test('more than all of the packs together is that much more', () => {
  const steps = priceSteps([product(2, '500g')], 'oats', 900);
  assert.deepEqual([costOf(steps, 100), costOf(steps, 506), stepFor(steps, 505).units, stepFor(steps, 5000).units], [2, 4, 1, 2]);
  assert.ok(Math.abs(costOf(steps, 2010) - 8) < 0.01);
  assert.deepEqual([costOf(steps, 0), costOf([], 100)], [0, 0]);
});
test('what a food usually costs goes the same way, without a product', () => {
  const steps = usualSteps({ price: 1.6, size: '12g', pack_grams: 12 }, 'dried thyme', 20);
  assert.deepEqual(steps.map(({ cost, product: one }) => [cost, one]), [[1.6, null], [3.2, null]]);
});
