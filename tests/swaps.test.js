'use strict';
// Better products, for as long as there's money for them

require('./stand-ins');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { offersFor, chosenSwaps } = require('../utils/swaps');

const product = (name, price, size, score = 0.9) => ({ name, url: name, price, size, _matchScore: score });
const YOGHURT = [product('Coles Greek Yoghurt', 5, '1kg'), product('Jalna Greek Yoghurt', 7.5, '1kg'), product('Chobani Greek Yoghurt', 6, '907g'), product('Muesli with Yoghurt', 3, '1kg', 0.6)];
const EGGS = [product('Coles Eggs 12 Pack', 6, '700g'), product('Free Range Eggs 12 Pack', 9, '700g')];
const OATS = [product('Coles Oats', 1.7, '750g')];
const shop = [
  { key: 'greek yoghurt', name: 'greek yoghurt', unit: 'g', amount: 900, products: YOGHURT, product: YOGHURT[0], cost: 5 },
  { key: 'egg', name: 'free range eggs', unit: 'g', amount: 1100, products: EGGS, product: EGGS[0], cost: 12 },
  { key: 'rolled_oats', name: 'rolled oats', unit: 'g', amount: 700, products: OATS, product: OATS[0], cost: 1.7 },
  { key: 'rice', name: 'white rice', unit: 'g', amount: 700, products: [], product: null, cost: 0 },
];
const offers = offersFor(shop);

test('every food with other products like it is offered, with what those add to the bill', () => {
  assert.deepEqual(offers.map(({ name, needed, cost, options }) => [name, needed, cost, options.map(({ product: { name: other }, extra }) => [other, extra])]), [
    ['greek yoghurt', '900g', 5, [['Chobani Greek Yoghurt', 1], ['Jalna Greek Yoghurt', 2.5]]],
    ['free range eggs', '1100g', 12, [['Free Range Eggs 12 Pack', 6]]], // two cartons of each
  ]);
});
test('the swaps are made in order until the money is spent', () => {
  const swaps = chosenSwaps({ swaps: [{ food: 1, option: 2, why: 'Creamier, and no additives.' }, { food: 2, option: 1, why: 'Free range' }] }, offers, 5);
  assert.deepEqual(swaps.map(({ key, product: { name }, extra, why }) => [key, name, extra, why]), [['greek yoghurt', 'Jalna Greek Yoghurt', 2.5, 'Creamier, and no additives']]);
  assert.equal(swaps[0].instead.name, 'Coles Greek Yoghurt');
  assert.equal(chosenSwaps({ swaps: [{ food: 2, option: 1, why: 'x' }, { food: 1, option: 1, why: 'y' }] }, offers, 6.5).length, 1); // the second doesn't fit any more
});
test('what makes no sense in the answer is left out', () => {
  assert.deepEqual(chosenSwaps({ swaps: [{ food: 9, option: 1 }, { food: 1, option: 7 }, null, { food: '1', option: '1', why: 5 }, { food: 1, option: 2, why: 'again' }] }, offers, 50).map(({ key, why }) => [key, why]), [['greek yoghurt', '']]);
  for (const answer of [null, {}, { swaps: 'no' }]) assert.deepEqual(chosenSwaps(answer, offers, 50), []);
});
