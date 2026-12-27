'use strict';
// The searches Cheffy had before the shops' new APIs, and still falls back on (api/price-search.js, utils/find-product.js)

const { answer, quiet } = require('./stand-ins');
const { test, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { fetchPriceData } = require('../api/price-search');
const { lookFor } = require('../utils/find-product');
const { addSearchTerms } = require('../utils/search-terms');
const { inTurns } = require('../utils/in-turns');

const HOUR = 60 * 60 * 1000, WEEK = 7 * 24 * HOUR;
const SHELF = { oats: ['Woolworths Rolled Oats', '750g', 1.7], berries: ['Woolworths Frozen Mixed Berries', '500g', 7], rice: ['Woolworths Jasmine Rice', '1kg', 3.2], salsify: null };
let asked;
beforeEach(() => {
  answer.stored.clear(); answer.keptFor.clear(); asked = [];
  answer.axios = async (url, { params: { query } }) => {
    asked.push(query);
    const row = Object.entries(SHELF).find(([word]) => query.includes(word))?.[1];
    return { status: 200, headers: {}, data: { results: row ? [{ product_name: row[0], product_brand: 'Woolworths', product_size: row[1], current_price: row[2], url: `https://www.woolworths.com.au/shop/productdetails/${row[2] * 100}` }] : [], total_pages: 1, current_page: 1 } };
  };
});
const find = (name, inTurn, day = 1) => lookFor(addSearchTerms([{ originalIngredient: name, normalizedKey: name.replace(/ /g, '_'), requested_total_g: 200, requested_unit: 'g', dayRefs: [day] }], 'Woolworths')[0], { store: 'Woolworths', log: quiet, before: { failures: 0, inTurn } });

test('what a search found is right until the shop has new prices, and says from when it is', async () => {
  const first = await fetchPriceData('Woolworths', 'Woolworths rolled oats', 1, quiet), again = await fetchPriceData('Woolworths', 'Woolworths rolled oats', 1, quiet);
  assert.equal(asked.length, 1);
  assert.equal(again.data.results[0].product_name, 'Woolworths Rolled Oats');
  assert.ok(Math.abs(Date.now() - again.data.results[0].checked_at) < 5000 && first.data.results[0].checked_at === again.data.results[0].checked_at);
  const [kept] = [...answer.keptFor.values()];
  assert.ok(kept > 0 && kept <= WEEK, `${kept / HOUR} hours`);
  answer.keptFor.clear();
  await fetchPriceData('Woolworths', 'Woolworths salsify', 1, quiet); // it may be there again tomorrow
  assert.ok([...answer.keptFor.values()].every((ms) => ms <= 3 * HOUR));
});
test('a search gets as many products as the shop gives for one', async () => {
  let params = null;
  const ask = answer.axios; answer.axios = (url, config) => { params = config.params; return ask(url, config); };
  await fetchPriceData('Woolworths', 'Woolworths rolled oats', 1, quiet);
  assert.deepEqual({ ...params, size: Number(params.size) }, { query: 'Woolworths rolled oats', page: '1', size: 20 }); // 20 is the most. By another name it's left out, and then there are 10.
});
test('only what has to be asked at the shop waits for its turn', async () => {
  await find('rolled oats', inTurns(5));
  const { products } = await find('rolled oats', () => new Promise(() => {})); // a line that never moves
  assert.deepEqual([products[0].name, asked.length], ['Woolworths Rolled Oats', 1]);
  assert.ok(products[0].checked_at > 0);
});
test('a food that\'s been looked for once goes on before others begin', async () => {
  const inTurn = inTurns(1), names = ['salsify', 'rolled oats', 'jasmine rice'];
  await Promise.all(names.map((name, i) => find(name, inTurn, i + 1)));
  const last = asked.findLastIndex((query) => /salsify/.test(query));
  assert.ok(last > 0 && asked.slice(0, last + 1).filter((query) => !/salsify/.test(query)).length <= 1, asked.join(', '));
});
const refusal = (message) => Object.assign(new Error('Request failed with status code 429'), { response: { status: 429, data: { message } } });
test('a search that\'s turned away for coming too fast comes again, a bit later, and the rest slow down', async () => {
  // From Sydney a search takes a tenth of a second, so many more go out than the shop may be used to
  const shopSays = answer.axios, starts = [];
  answer.axios = async (url, config) => {
    const now = Date.now(), soFar = starts.filter((at) => now - at < 1000).length;
    starts.push(now);
    if (soFar >= 8) throw refusal('You have exceeded the rate limit per second for your plan, PRO, by the API provider');
    return shopSays(url, config);
  };
  const inTurn = inTurns(5), found = await Promise.all(Array.from({ length: 30 }, (_, i) => fetchPriceData('Woolworths', `Woolworths rolled oats ${i}`, 1, quiet, { inTurn })));
  assert.deepEqual(found.map(({ data }) => data.results?.length || 0), Array(30).fill(1));
  const refused = starts.length - 30;
  assert.ok(refused > 0 && refused < 15, `${refused} turned away`);
});
test('when the month\'s searches are used up it\'s no use to ask again', async () => {
  let count = 0;
  answer.axios = async () => { count += 1; throw refusal('You have exceeded the MONTHLY quota for Requests on your current plan, BASIC.'); };
  const { data } = await fetchPriceData('Woolworths', 'Woolworths plums', 1, quiet);
  assert.equal(data.error.status, 429);
  assert.equal(count, 1);
});
