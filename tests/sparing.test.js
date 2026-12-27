'use strict';
// On 27 December 2026 Coles had 99 of its 1,000 calls left for the next four weeks, and a plan took about 28. When there are few left, they're
// for the labels, which nobody else has. The older search gives prices too.

const { answer, quiet } = require('./stand-ins');
const { test, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { openShop } = require('../utils/shop');
const { lookFor } = require('../utils/find-product');
const { addSearchTerms } = require('../utils/search-terms');
const { inTurns } = require('../utils/in-turns');

const FEW = 120, ENOUGH = 700, WEEK = 7 * 24 * 60 * 60 * 1000;
const categories = [{ id: 1, name: 'Pantry', children: [], sub_categories: [] }];
const at = (left) => ({ limit: 1000, left, resetAt: Date.now() + 3 * WEEK, at: Date.now(), problem: null });
let older, newer;
beforeEach(() => {
  answer.stored.clear(); older = []; newer = [];
  answer.stored.set('cheffy:shop:v1:coles:categories', JSON.stringify({ at: Date.now(), departments: [{ id: 1, name: 'Pantry', nodes: [] }] }));
  answer.axios = async (url, { params = {} } = {}) => {
    const { query } = params;
    if (/scraper-free/.test(url)) { // the new one, with the labels
      newer.push(query || url);
      if (url.endsWith('/products/details')) return { data: { nutrition: { panels: [{ basis: 'Per 100g', nutrients: [['Energy', 1500, 'kJ'], ['Protein', 12, 'g'], ['Fat Total', 8, 'g'], ['Carbohydrate', 55, 'g']].map(([name, amount, unit]) => ({ name, amount, unit })) }], serving_size: '40g' } }, headers: {} };
      if (!query) return { data: { categories }, headers: {} };
      return { data: { products: [{ id: 7, name: `Coles ${query}`, size: '500g', pricing: { price: 3 }, categories: [{ name: 'Pantry' }], url: 'https://www.coles.com.au/product/x-7' }] }, headers: {} };
    }
    older.push(query);
    const isThere = !/tahini/.test(query);
    return { status: 200, headers: {}, data: { results: isThere ? [{ product_name: 'Rolled Oats', product_brand: 'Coles', product_size: '750g', current_price: 1.7, url: 'https://www.coles.com.au/product/coles-rolled-oats-750g-123' }] : [] } };
  };
});
async function visit(left) { answer.stored.set('cheffy:shop:v1:coles:calls', JSON.stringify(at(left))); const shop = openShop('Coles', { apart: 0 }); await shop.start(); return shop; }
const find = (name, shop) => lookFor(addSearchTerms([{ originalIngredient: name, normalizedKey: name.replace(/ /g, '_'), requested_total_g: 200, requested_unit: 'g', dayRefs: [1] }], 'Coles')[0], { store: 'Coles', log: quiet, shop, before: { failures: 0, inTurn: inTurns(5) } });

test('with enough calls, a food is looked for in its own part of the shop', async () => {
  const shop = await visit(ENOUGH);
  assert.equal(shop.isSparing, false);
  await find('rolled oats', shop);
  assert.equal(older.length, 0);
  assert.ok(newer.length > 0);
});
test('with few calls left, prices come from the older search, and the calls are for labels', async () => {
  const shop = await visit(FEW);
  assert.equal(shop.isSparing, true);
  const { products } = await find('rolled oats', shop);
  assert.equal(products[0].name, 'Coles Rolled Oats');
  assert.deepEqual([newer.length, older.length > 0], [0, true]);
  assert.ok(await shop.label({ id: 123, size: '750g' }));
  assert.equal(newer.length, 1);
  assert.equal(shop.open, true);
});
test('what was found earlier this week is used, also with few calls left', async () => {
  const before = await visit(ENOUGH);
  await find('rolled oats', before);
  await before.leave();
  newer = [];
  const { products } = await find('rolled oats', await visit(FEW));
  assert.match(products[0].name, /rolled oats/i);
  assert.deepEqual([newer.length, older.length], [0, 0]);
});
test('a food the older search hasn\'t got is still worth a call', async () => {
  const { products } = await find('tahini', await visit(FEW));
  assert.ok(older.length > 0);
  assert.match(products[0].name, /tahini/i);
});
