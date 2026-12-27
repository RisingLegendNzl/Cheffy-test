'use strict';
// The first of the two searches Coles had before (utils/coles-catalog-client.js). Its subscription ended, and every plan found that out again

process.env.COLES_CATALOG_API_KEY = 'test';
const { answer, quiet } = require('./stand-ins');
const { test, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { fetchColesCatalogData } = require('../utils/coles-catalog-client');

const DAY = 24 * 60 * 60 * 1000;
let asked, status;
beforeEach(() => {
  asked = [];
  answer.axios = async (url, { params: { query } }) => {
    asked.push(query);
    if (status !== 200) throw Object.assign(new Error(`${status}`), { response: { status, data: { message: 'You are not subscribed to this API.' } } });
    return { status: 200, headers: {}, data: { results: [{ name: 'Coles Rolled Oats', brand: 'Coles', size: '750g', price: 1.7 }], total: 1 } };
  };
});

test('a search that turns Cheffy away isn\'t asked again for a day, by any server', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.UTC(2026, 11, 27) });
  status = 403;
  const { data } = await fetchColesCatalogData('Coles', 'Coles rolled oats', 1, quiet);
  assert.equal(data.error.status, 403);
  await fetchColesCatalogData('Coles', 'Coles honey', 1, quiet);
  assert.deepEqual(asked, ['Coles rolled oats']);
  const [[key, kept]] = [...answer.stored].filter(([name]) => /refused/.test(name));
  assert.ok(kept.until > Date.now() && answer.keptFor.get(key) <= DAY); // another server reads it there
  status = 200;
  t.mock.timers.tick(DAY + 1000);
  answer.stored.clear();
  assert.equal((await fetchColesCatalogData('Coles', 'Coles honey', 1, quiet)).data.results[0].product_name, 'Coles Rolled Oats'); // it's back
});
