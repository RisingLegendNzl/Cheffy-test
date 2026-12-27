'use strict';
// A time limit that's fair to who's answering (utils/within.js): on 27 December 2026 the server was busy computing for most of a second, and
// all of its storage's answers in that time counted as too late. Nothing it looked up was kept.

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { answer } = require('./stand-ins');
const { within } = require('../utils/within');

const wait = (ms, value) => new Promise((resolve) => setTimeout(resolve, ms, value));
/** The server doing something else, and hearing nobody. */
const busy = (ms) => { const until = Date.now() + ms; while (Date.now() < until); };

test('who doesn\'t answer in time is given up on, and who does isn\'t', async () => {
  await assert.rejects(within(120, new Promise(() => {}), 'no answer'), /no answer/);
  assert.equal(await within(400, wait(60, 'here')), 'here');
  await assert.rejects(within(400, Promise.reject(new Error('broken'))), /broken/);
});
test('the time the server was busy itself doesn\'t count', async () => {
  const saved = within(200, wait(100, 'here'));
  await wait(10);
  busy(400);
  assert.equal(await saved, 'here');
  const began = Date.now(), never = within(200, new Promise(() => {}), 'no answer');
  await wait(10);
  busy(300);
  await assert.rejects(never, /no answer/);
  assert.ok(Date.now() - began >= 400, `${Date.now() - began} ms`);
});
test('a busy server still finds what it looked up earlier', async () => {
  const { fetchPriceData } = require('../api/price-search');
  answer.stored.clear();
  answer.axios = async () => ({ data: { results: [{ product_name: 'Woolworths Carrots', current_price: 1, product_size: '1kg', url: 'https://x/1' }] } });
  await fetchPriceData('Woolworths', 'carrots', 1, () => {});
  let asked = 0; answer.axios = async () => { asked += 1; throw new Error('not again'); };
  const kv = require('@vercel/kv').createClient(), get = kv.get;
  kv.get = async (key) => { await wait(150); await new Promise(setImmediate); return get(key); }; // answers over the line come after the timers
  try {
    const again = fetchPriceData('Woolworths', 'carrots', 1, () => {});
    await wait(5);
    busy(1000); // longer than anybody waits for storage
    assert.equal((await again).data.results.length, 1);
    assert.equal(asked, 0);
  } finally { kv.get = get; }
});
