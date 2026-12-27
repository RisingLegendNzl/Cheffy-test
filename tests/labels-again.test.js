'use strict';
// Error 1 of the audit of 24 December 2026: the shop's API hung, and 20 labels were left out without a word

const { answer, quiet } = require('./stand-ins');
const { test, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { openShop } = require('../utils/shop');
const { factsFor } = require('../utils/product-facts');

const UDON = { panels: [
  { basis: 'Per 100g', nutrients: [['Energy', 610, 'kJ'], ['Protein', 4, 'g'], ['Fat Total', 1, 'g'], ['Carbohydrate', 30, 'g']].map(([name, amount, unit]) => ({ name, amount, unit })) },
], serving_size: '100g' };
const table = { source: 'table', per: 'g', state: 'dry', density: 1, kcal: 350, protein: 12, fat: 1, carbs: 72 };
const product = { name: 'Udon Noodles', size: '200g', url: 'https://x/udon' };

let asked;
beforeEach(() => { answer.stored.clear(); asked = []; });
/** A shop that doesn't answer for so many calls. */
const downFor = (calls) => { answer.axios = async (url) => {
  asked.push(url);
  if (asked.length <= calls) throw new Error('timeout of 15000ms exceeded');
  if (url.endsWith('/products/details')) return { data: { nutrition: UDON }, headers: {} };
  return { data: { categories: [{ id: 1, name: 'Pantry', children: [], sub_categories: [] }] }, headers: {} };
}; };
const visit = (options) => openShop('Coles', { waits: [5, 5], ...options });
/** What the plan does until the shop is given up on. */
async function wearOut(shop) { for (const id of [1, 2, 3, 4]) await shop.label({ id }).catch(quiet); }

test('a shop that answers again is used again', async () => {
  downFor(4);
  const shop = visit();
  await wearOut(shop);
  assert.equal(shop.open, false);
  assert.equal(await shop.back(), true);
  assert.equal(shop.open, true);
});

test('a label that was missed is read once the shop answers again', async () => {
  downFor(4);
  const shop = visit();
  await wearOut(shop);
  const { facts, label, missed } = await factsFor(product, { food: 'udon noodles', id: 9, table, shop, log: quiet, isOver: () => false });
  assert.equal(facts.source, 'label');
  assert.equal(label.used, true);
  assert.equal(missed, false);
});

test('a label that stays missing is reported and logged', async () => {
  downFor(Infinity);
  const shop = visit(), said = [];
  await wearOut(shop);
  const { facts, label, missed } = await factsFor(product, { food: 'udon noodles', id: 9, table, shop, log: (message) => said.push(message), isOver: () => false });
  assert.equal(facts, table);
  assert.equal(label, undefined);
  assert.equal(missed, true);
  assert.ok(said.some((message) => /udon noodles.*label/i.test(message)));
});

test('the shop is only waited for once in a plan', async () => {
  downFor(Infinity);
  const shop = visit();
  await wearOut(shop);
  await Promise.all([shop.back(), shop.back()]);
  const before = asked.length;
  assert.equal(await shop.back(), false);
  assert.equal(asked.length, before);
});

test('nobody waits for a shop whose own website is offline', async () => {
  answer.axios = async (url) => { asked.push(url); throw Object.assign(new Error('503'), { response: { status: 503, data: { message: 'Coles has taken its website and app offline (its notice: "Our website and app are temporarily unavailable"), so no data can be fetched.' }, headers: {} } }); };
  const shop = openShop('Coles', { waits: [60000] }), began = Date.now();
  await shop.start();
  assert.equal(shop.open, false);
  const { missed } = await factsFor(product, { food: 'udon noodles', id: 9, table, shop, log: quiet, isOver: () => false });
  assert.equal(missed, true); // it can still be read later, from the app
  assert.ok(Date.now() - began < 5000);
});
test('once a shop can\'t be asked, what was still waiting for its turn is let go at once', async () => {
  downFor(Infinity);
  const shop = visit({ apart: 400 }), began = Date.now();
  await shop.start();
  assert.equal(shop.open, false);
  const answers = await Promise.allSettled(Array.from({ length: 12 }, (_, i) => shop.search(`food ${i}`)));
  assert.ok(answers.every(({ status }) => status === 'rejected'));
  assert.ok(Date.now() - began < 1500, `it took ${Date.now() - began} ms`);
});
test('storage is far away, so it\'s asked as few times as possible', async () => {
  const kept = answer.stored, reads = [];
  answer.stored = { get: (key) => new Promise((resolve) => { reads.push(key); setTimeout(() => resolve(kept.get(key)), 80); }), set: (key, value) => kept.set(key, value), delete: (key) => kept.delete(key) };
  try {
    downFor(Infinity);
    const shop = visit(), began = Date.now();
    await shop.start();
    assert.ok(Date.now() - began < 150, `starting took ${Date.now() - began} ms`); // both at the same time: how it went last, and the categories
    await shop.label({ id: 1 }).catch(quiet); await shop.label({ id: 1 }).catch(quiet);
    assert.equal(reads.filter((key) => /label:1$/.test(key)).length, 1); // it wasn't there the first time
  } finally { answer.stored = kept; }
});
test('without time left, nobody waits', async () => {
  downFor(Infinity);
  const shop = visit({ isOver: () => true });
  const { missed } = await factsFor(product, { food: 'udon noodles', id: 9, table, shop, log: quiet, isOver: () => true });
  assert.equal(missed, true);
  assert.equal(asked.length, 0);
});

test('a product without a label is not missing one', async () => {
  answer.axios = async () => ({ data: {}, headers: {} });
  const { label, missed } = await factsFor(product, { food: 'udon noodles', id: 9, table, shop: visit(), log: quiet, isOver: () => false });
  assert.equal(label, null);
  assert.equal(missed, false);
});

test('an account without a subscription has no labels to miss', async () => {
  answer.axios = async () => { throw Object.assign(new Error('403'), { response: { status: 403, data: { message: 'You are not subscribed to this API.' } } }); };
  const { missed } = await factsFor(product, { food: 'udon noodles', id: 9, table, shop: visit(), log: quiet, isOver: () => false });
  assert.equal(missed, false);
});
