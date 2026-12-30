'use strict';
// New Zealand's supermarkets: PAK'nSAVE, New World and Woolworths NZ, all from one API. It has a search and nothing else: no categories and no
// labels. The answers here are written the way its own examples are.

const { answer, quiet, callApi } = require('./stand-ins');
const { test, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { openShop, connectionOf, checkConnection, untilNewSpecials } = require('../utils/shop');
const { toProduct, searchShop, isSearchOnly, productIdIn } = require('../utils/shop-api');
const { countryOf, COUNTRIES } = require('../utils/countries');
const { lookFor } = require('../utils/find-product');
const { addSearchTerms } = require('../utils/search-terms');
const { factsFor } = require('../utils/product-facts');
const { tableFacts } = require('../utils/nutrition-facts');
const { inTurns } = require('../utils/in-turns');
const { notAllowed, needsIn } = require('../utils/food-needs');
const { adviceFor } = require('../utils/budget');
const { usualPack } = require('../utils/usual-prices');
const { menuPrompt } = require('../utils/plan-prompts');
const { openKitchen, makePlan, SHELVES } = require('./stand-ins/kitchen');

const HOST = 'new-zealand-supermarket-prices-api-woolworths-countdown.p.rapidapi.com', DAY = 24 * 60 * 60 * 1000;
/** One product the way the API has it. */
const raw = (name, more = {}) => ({
  name, brand: 'Pams', packageSize: '500g', price: 4, wasPrice: null, isOnSpecial: false, isClubPrice: false, savings: 0, unitPrice: 0.8, unitMeasure: '100g', soldByWeight: false, isAvailable: true, barcode: null,
  department: 'Pantry', category: 'Pantry / All / All', url: 'https://www.paknsave.co.nz/shop/product/5023660_ea_000pns', store: 'paknsave-nz', currency: 'NZD', storeId: 'abc', storeName: 'PAK\'nSAVE Albany', storePostcode: '0632', ...more,
});
const answers = (results, more = {}) => ({ data: { site: 'paknsave', count: results.length, results, problems: [], notes: [], ...more }, headers: { 'x-ratelimit-requests-limit': '2500', 'x-ratelimit-requests-remaining': '2400' } });
let asked;
beforeEach(() => { answer.stored.clear(); asked = []; });
const says = (make) => { answer.axios = async (url, { params = {}, headers = {} } = {}) => { asked.push({ url, params, headers }); return make(params, url); }; };
const find = (name, shop, store = 'PAK\'nSAVE') => lookFor(addSearchTerms([{ originalIngredient: name, normalizedKey: name.replace(/ /g, '_'), requested_total_g: 200, requested_unit: 'g', dayRefs: [1] }], store)[0], { store, log: quiet, shop, before: { failures: 0, inTurn: inTurns(2) } });

test('there are two countries, and every store is in one of them', () => {
  assert.deepEqual(Object.values(COUNTRIES).map(({ name }) => name), ['Australia', 'New Zealand']);
  assert.deepEqual(['Woolworths', 'Coles', 'PAK\'nSAVE', 'New World', 'Woolworths NZ', 'something else', undefined].map((store) => countryOf(store).id), ['AU', 'AU', 'NZ', 'NZ', 'NZ', 'AU', 'AU']);
});
test('a search goes to the store that was chosen, near a postcode', async () => {
  says(() => answers([raw('Pams Spaghetti Pasta')]));
  await searchShop('PAK\'nSAVE', 'spaghetti', null, { postcode: '3204' });
  await searchShop('New World', 'spaghetti');
  await searchShop('Woolworths NZ', 'spaghetti', null, { postcode: '3204' }); // it has one price for the whole island
  assert.ok(asked.every(({ url, headers }) => url === `https://${HOST}/grocery-nz/search` && headers['x-rapidapi-host'] === HOST));
  assert.deepEqual(asked.map(({ params }) => params), [{ store: 'paknsave', query: 'spaghetti', limit: 50, postcode: '3204' }, { store: 'new-world', query: 'spaghetti', limit: 50 }, { store: 'woolworths-nz', query: 'spaghetti', limit: 50 }]);
});
test('foods are asked for by the names they have there', async () => {
  says(() => answers([]));
  for (const query of ['sweet potato', 'gold sweet potato', 'zucchini', 'skim milk', 'light milk', 'full cream milk', 'thickened cream', 'bicarb soda', 'fetta', 'chicken breast fillets']) await searchShop('New World', query);
  assert.deepEqual(asked.map(({ params }) => params.query), ['kumara', 'kumara', 'courgette', 'trim milk', 'lite milk', 'standard milk', 'fresh cream', 'baking soda', 'feta', 'chicken breast fillets']);
});
test('a product comes out the way the other stores have it', () => {
  const product = toProduct('PAK\'nSAVE', raw('Pams Butter', { price: 6.99, wasPrice: 8.49, isOnSpecial: true, multiBuyQuantity: 2, multiBuyPrice: 13, department: 'Fridge, Deli & Eggs' }));
  assert.deepEqual(product, {
    id: 5023660, product_name: 'Pams Butter', product_brand: 'Pams', product_size: '500g', current_price: 6.99, url: 'https://www.paknsave.co.nz/shop/product/5023660_ea_000pns', barcode: null,
    departments: ['Fridge, Deli & Eggs'], was: 8.49, deal: { buy: 2, for: 13 }, sold_at: 'PAK\'nSAVE Albany',
  });
  assert.equal(toProduct('PAK\'nSAVE', raw('Pams Butter', { price: null })), null);
  assert.equal(toProduct('PAK\'nSAVE', raw('Pams Butter', { isAvailable: false })).behind, 1);
  assert.equal(toProduct('New World', raw('Cider 6pk', { department: 'Beer, Cider & Wine' })), null);
});
test('a price for club members only isn\'t everybody\'s price', () => {
  const club = toProduct('New World', raw('Pams Oats', { price: 2, wasPrice: 3.5, isClubPrice: true, isOnSpecial: true }));
  assert.deepEqual([club.current_price, club.was, club.card], [3.5, undefined, undefined]);
  const only = toProduct('New World', raw('Pams Oats', { price: 2, isClubPrice: true }));
  assert.deepEqual([only.current_price, only.card], [2, true]); // the only price there is, so the app says so
});
test('what\'s sold by weight has the price of a kilo', async () => {
  for (const more of [{ packageSize: 'kg', soldByWeight: true }, { packageSize: null, soldByWeight: true }, { packageSize: 'kg' }, { packageSize: '1kg', soldByWeight: true }]) {
    const { product_size: size, current_price: price, deal } = toProduct('PAK\'nSAVE', raw('NZ Beef Mince', { price: 18.99, unitPrice: 18.99, unitMeasure: '1kg', multiBuyQuantity: 2, multiBuyPrice: 30, department: 'Meat, Poultry & Seafood', ...more }));
    assert.deepEqual([size, price, deal], ['per 100g', 18.99, undefined], JSON.stringify(more));
  }
  assert.equal(toProduct('PAK\'nSAVE', raw('Pams Rice', { packageSize: '1kg', price: 2.5, unitPrice: 0.25 })).product_size, '1kg');
  says(() => answers([raw('NZ Beef Mince', { price: 18.99, unitPrice: 18.99, unitMeasure: '1kg', packageSize: 'kg', soldByWeight: true, brand: null, department: 'Meat, Poultry & Seafood' })]));
  const { products: [mince] } = await find('beef mince', openShop('PAK\'nSAVE'));
  assert.deepEqual([mince.price, mince.size, mince.pack_grams, mince.by_weight], [1.9, '100g', 100, true]);
});
test('eggs weigh what their size says', () => {
  const eggs = (name, packageSize) => toProduct('PAK\'nSAVE', raw(name, { packageSize, unitPrice: 0.8, unitMeasure: '1ea' })).pack_grams;
  assert.equal(eggs('Pams Free Range Size 7 Eggs', '12pk'), 744);
  assert.equal(eggs('Pams Size 6 Eggs Dozen', 'ea'), 636);
  assert.equal(eggs('Farmer Brown Mixed Grade Eggs', '18pk'), 873);
  assert.equal(eggs('Pams Egg Noodles', 'ea'), undefined);
});
test('something without a weight on it has the one its unit price gives', () => assert.equal(toProduct('PAK\'nSAVE', raw('Pams Wraps', { packageSize: '8pk', price: 4, unitPrice: 1, unitMeasure: '100g' })).pack_grams, 400));
test('mailer products all have the same link, and still are products of their own', () => {
  const mailer = (id, name) => toProduct('Woolworths NZ', { name, packageSize: '1kg', price: 5, source: 'woolworths-nz-catalogue', catalogueItemId: id, url: 'https://www.woolworths.co.nz/shop/catalogue', department: null, category: null, brand: null, barcode: null, multiBuy: { quantity: 2, price: 8 } });
  const [first, second] = [mailer(11, 'Macro Oats'), mailer(12, 'Countdown Rice')];
  assert.notEqual(first.url, second.url);
  assert.ok(first.url.startsWith('https://www.woolworths.co.nz/shop/catalogue#'));
  assert.deepEqual([first.deal, first.departments, first.sold_at], [{ buy: 2, for: 8 }, [], 'the weekly mailer']);
});
test('a link to somewhere else is never shown as the store\'s', () => {
  for (const url of ['https://evil.example/shop/product/1', 'javascript:alert(1)', null]) assert.ok(toProduct('New World', raw('Pams Oats', { url })).url.startsWith('https://www.newworld.co.nz/'));
  assert.equal(productIdIn('New World', 'https://www.newworld.co.nz/shop/product/5023660_ea_000nw'), 5023660);
});
test('a store that failed isn\'t a store without the food', async () => {
  says(() => answers([], { problems: [{ input: 'oats', status: 'FAILED', error: 'The store did not answer. Try again later.' }] }));
  await assert.rejects(searchShop('PAK\'nSAVE', 'oats'), { kind: 'failed' });
  says(() => answers([]));
  assert.deepEqual((await searchShop('PAK\'nSAVE', 'oats')).products, []);
});

// ── A visit ──
test('starting costs no calls, and there are no categories and no labels to ask for', async () => {
  says(() => answers([]));
  const shop = openShop('PAK\'nSAVE');
  await shop.start();
  assert.deepEqual([await shop.categories(), await shop.label({ id: 5, size: '500g' }), shop.open, shop.hasLabels, asked.length], [null, null, true, false, 0]);
  assert.equal(isSearchOnly('PAK\'nSAVE'), true);
  assert.equal(isSearchOnly('Coles'), false);
});
test('a food is found with one call, and not looked for again this week', async () => {
  says(() => answers([raw('Fresh Courgettes', { packageSize: 'kg', soldByWeight: true, price: 6, unitPrice: 6, unitMeasure: '1kg', brand: null, department: 'Fruit & Vegetables' }), raw('Pams Courgette Relish', { url: 'https://www.paknsave.co.nz/shop/product/2_ea_000pns' })]));
  const shop = openShop('PAK\'nSAVE');
  const { products } = await find('zucchini', shop);
  await shop.leave();
  assert.deepEqual([products.map(({ name }) => name), products[0].sold_at, asked.length], [['Fresh Courgettes'], 'PAK\'nSAVE Albany', 1]);
  await find('zucchini', openShop('PAK\'nSAVE'));
  assert.equal(asked.length, 1);
  await find('zucchini', openShop('PAK\'nSAVE', { postcode: '3204' })); // another store has other prices
  assert.deepEqual([asked.length, asked[1].params.postcode], [2, '3204']);
});
test('kumara, trim milk and standard milk are what was meant', async () => {
  const shelf = [['Red Kumara', 'Fruit & Vegetables'], ['Pams Trim Milk', 'Fridge, Deli & Eggs'], ['Pams Value Standard Milk', 'Fridge, Deli & Eggs'], ['Anchor Blue Milk', 'Fridge, Deli & Eggs'], ['Pams Lite Milk', 'Fridge, Deli & Eggs'], ['Edmonds Baking Soda', 'Pantry'], ['Fresh Tarakihi Fillets', 'Meat, Poultry & Seafood']]
    .map(([name, department], i) => raw(name, { department, brand: /^Pams Value/.test(name) ? 'Pams Value' : /^(Pams|Anchor|Edmonds)/.exec(name)?.[0] || null, packageSize: /Milk/.test(name) ? '2l' : '500g', url: `https://www.paknsave.co.nz/shop/product/${i + 1}_ea_000pns` }));
  says(() => answers(shelf));
  const shop = openShop('PAK\'nSAVE'), best = async (food) => { const { products } = await find(food, shop), top = Math.max(...products.map(({ _matchScore: score }) => score)); return products.filter(({ _matchScore: score }) => score > top - 0.11).map(({ name }) => name).sort(); };
  assert.deepEqual(await best('sweet potato'), ['Red Kumara']);
  assert.deepEqual(await best('kumara'), ['Red Kumara']);
  assert.deepEqual(await best('skim milk'), ['Pams Trim Milk']);
  assert.deepEqual(await best('full cream milk'), ['Anchor Blue Milk', 'Pams Value Standard Milk']);
  assert.deepEqual(await best('bicarb soda'), ['Edmonds Baking Soda']);
  assert.deepEqual(await best('white fish fillets'), ['Fresh Tarakihi Fillets']);
});
test('a slow answer is waited for, since every try costs a call', async () => {
  let calls = 0;
  answer.axios = async () => { calls += 1; await new Promise((resolve) => setTimeout(resolve, 4300)); return answers([raw('Pams Oats')]); };
  assert.equal((await searchShop('PAK\'nSAVE', 'oats')).products.length, 1);
  assert.equal(calls, 1);
});
test('the key of another account doesn\'t look like a busy store', async () => {
  // On 31 December 2026: Cheffy had keys of two accounts, and only the second was subscribed. RapidAPI refuses one call with the first, and says
  // "Too many requests" to the rest, so every plan took PAK'nSAVE to be busy and gave up on it
  const { NZ_STORES_API_KEY: before } = process.env, refusedAt = [];
  process.env.NZ_STORES_API_KEY = 'another account'; process.env.OMKAR_COLES_API_KEY = 'subscribed';
  delete require.cache[require.resolve('../utils/shop-api')]; // it hasn't found out yet which key works
  const { searchShop: search } = require('../utils/shop-api');
  try {
    answer.axios = async (url, { headers, params }) => {
      asked.push(headers['x-rapidapi-key']);
      if (headers['x-rapidapi-key'] === 'subscribed') return answers([raw(`Pams ${params.query}`)]);
      const isFirst = refusedAt.length === 0; refusedAt.push(Date.now());
      throw Object.assign(new Error('no'), { response: isFirst ? { status: 403, headers: {}, data: { message: 'You are not subscribed to this API.' } } : { status: 429, headers: {}, data: { message: 'Too many requests' } } });
    };
    const began = Date.now(), found = await Promise.all(['oats', 'rice', 'milk', 'eggs', 'bread', 'butter'].map((query) => search('PAK\'nSAVE', query)));
    assert.ok(found.every(({ products }) => products.length === 1) && Date.now() - began < 1000, `${Date.now() - began} ms`);
    asked = [];
    await search('PAK\'nSAVE', 'cheese');
    assert.deepEqual(asked, ['subscribed']); // that's known now
  } finally {
    if (before === undefined) delete process.env.NZ_STORES_API_KEY; else process.env.NZ_STORES_API_KEY = before;
    delete process.env.OMKAR_COLES_API_KEY;
    delete require.cache[require.resolve('../utils/shop-api')];
  }
});
test('too many calls with the right key are made again a little later', async () => {
  let calls = 0;
  says(() => { calls += 1; if (calls === 1) throw Object.assign(new Error('429'), { response: { status: 429, headers: { 'x-ratelimit-requests-limit': '50', 'x-ratelimit-requests-remaining': '40' }, data: { message: 'Too many requests' } } }); return answers([raw('Pams Oats')]); });
  assert.equal((await searchShop('PAK\'nSAVE', 'oats')).products.length, 1);
  assert.equal(calls, 2);
});
test('there are never more than a few calls at the same time', async () => {
  let now = 0, most = 0;
  answer.axios = async () => { now += 1; most = Math.max(most, now); await new Promise((resolve) => setTimeout(resolve, 20)); now -= 1; return answers([raw('Pams Oats')]); };
  const shop = openShop('PAK\'nSAVE', { apart: 0 });
  await Promise.all(Array.from({ length: 12 }, (_, i) => shop.search(`food ${i}`)));
  assert.ok(most <= 3, `${most}`);
});
test('the app can look up one food at a store there', async () => {
  says(() => answers([raw('Pams Butter')]));
  const { status, body } = await callApi(require('../api/price-search.js'), { query: { store: 'PAK\'nSAVE', query: 'butter', postcode: '3204' } });
  assert.deepEqual([status, body.results[0].product_name, body.results[0].sold_at, asked[0].params.postcode], [200, 'Pams Butter', 'PAK\'nSAVE Albany', '3204']);
  says(() => { throw Object.assign(new Error('403'), { response: { status: 403, headers: {}, data: { message: 'You are not subscribed to this API.' } } }); });
  assert.equal((await callApi(require('../api/price-search.js'), { query: { store: 'New World', query: 'butter' } })).status, 502);
});
test('without calls there\'s no older search to go on with, and no other store is asked', async () => {
  says(() => { throw Object.assign(new Error('429'), { response: { status: 429, headers: {}, data: { message: 'You have exceeded the MONTHLY quota for Requests' } } }); });
  const { products, answers: count } = await find('rolled oats', openShop('PAK\'nSAVE'));
  assert.deepEqual([products, count], [[], 0]);
  assert.ok(asked.every(({ url }) => url.includes(HOST)));
});
test('the three stores share the month\'s calls, but not each other\'s trouble', async () => {
  says(() => { throw new Error('timeout of 20000ms exceeded'); });
  const down = openShop('Woolworths NZ', { waits: [] });
  await Promise.allSettled(['a', 'b', 'c', 'd', 'e', 'f'].map((query) => down.search(query)));
  assert.equal(down.open, false);
  await down.leave();
  const other = openShop('PAK\'nSAVE'), same = openShop('Woolworths NZ');
  await Promise.all([other.start(), same.start()]);
  assert.deepEqual([other.open, same.open], [true, false]);
  says(() => { throw Object.assign(new Error('429'), { response: { status: 429, headers: { 'x-ratelimit-requests-limit': '50', 'x-ratelimit-requests-remaining': '0', 'x-ratelimit-requests-reset': '864000' }, data: { message: 'quota' } } }); });
  await other.search('oats').catch(quiet);
  await other.leave();
  const third = openShop('New World');
  await third.start();
  assert.deepEqual([third.open, third.problem.kind], [false, 'used-up']);
});
test('new specials are there on Monday, and in Australia on Wednesday', () => {
  const sunday = Date.UTC(2027, 0, 3, 17), wednesday = Date.UTC(2027, 0, 5, 20); // 6 in the morning on Monday in Auckland, and 7 on Wednesday in Sydney
  assert.ok(untilNewSpecials(sunday, 'New World') <= DAY / 12 && untilNewSpecials(wednesday, 'New World') > 4 * DAY);
  assert.ok(untilNewSpecials(wednesday, 'Coles') <= DAY / 12 && untilNewSpecials(wednesday) <= DAY / 12);
});

// ── When a store's own online shop is offline ──
// PAK'nSAVE and New World took theirs down on 24 December 2026. The API takes ten to twenty seconds to say so, and every answer costs a call
const OFFLINE = { problems: [{ input: 'oats', status: 'FAILED', error: 'The PAK\'nSAVE online shop is not available right now. The problem is on the store\'s side, not in this service: please try again later.' }] };
const eight = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'], askAll = (shop) => Promise.allSettled(eight.map((query) => shop.search(query)));
/** As if it was that long ago. */
const later = async (hours, run) => { const key = 'cheffy:shop:v1:new-zealand:calls', record = JSON.parse(answer.stored.get(key)); if (record.problem) record.problem.at = Date.now() - hours * 60 * 60 * 1000; answer.stored.set(key, JSON.stringify(record)); return run(); };
test('a store that\'s offline isn\'t asked again for hours, and then with one call', async () => {
  says(() => answers([], OFFLINE));
  const first = openShop('PAK\'nSAVE', { apart: 0 });
  await first.start(); await askAll(first); await first.leave();
  assert.deepEqual([first.open, first.isOffline, asked.length <= 3], [false, true, true], `${asked.length} calls`);
  asked = [];
  await later(1, async () => { const soon = openShop('PAK\'nSAVE'); await soon.start(); await askAll(soon); assert.deepEqual([soon.isOffline, asked.length], [true, 0]); });
  await later(4, async () => { const again = openShop('PAK\'nSAVE', { apart: 0 }); await again.start(); await askAll(again); await again.leave(); assert.equal(asked.length, 1); });
  says(() => answers([raw('Pams Oats')])); asked = [];
  await later(8, async () => { const back = openShop('PAK\'nSAVE', { apart: 0 }); await back.start(); const found = await askAll(back); assert.ok(back.open && found.every(({ status }) => status === 'fulfilled')); });
});
test('Settings says that the connection works and the store is offline, and the next plan tries again', async () => {
  says((params, url) => (url.endsWith('/sites') ? { data: { sites: [] }, headers: { 'x-ratelimit-requests-limit': '50', 'x-ratelimit-requests-remaining': '20' } } : answers([], OFFLINE)));
  const plan = openShop('PAK\'nSAVE', { apart: 0 });
  await plan.start(); await askAll(plan); await plan.leave();
  const { state, problem, calls } = await checkConnection('New Zealand', quiet);
  assert.deepEqual([state, problem.isOffline, problem.store, calls.left], ['down', true, 'PAK\'nSAVE', 20]);
  assert.deepEqual((await connectionOf('New Zealand')).problem.isOffline, true);
  asked = [];
  const next = openShop('PAK\'nSAVE', { apart: 0 });
  await next.start(); await askAll(next);
  assert.equal(asked.length, 1);
});
test('the shopping list says that the store is offline', async () => {
  openNzKitchen(); answer.axios = async (url, { params }) => { asked.push({ url, params }); return answers([], OFFLINE); };
  const { results, budget } = await makePlan({ ...NZ_FORM, days: '1' }), { noPriceNote } = await import('../web/src/helpers/budget.js');
  assert.ok(asked.length <= 3 && budget.shopProblem === 'offline', `${asked.length} calls, ${budget.shopProblem}`);
  assert.match(noPriceNote({ results, budget }, 'PAK\'nSAVE'), /^PAK'nSAVE's online shop is offline right now, so \d+ of \d+ prices are what those foods usually cost\./);
});

// ── Settings ──
test('Settings has one connection for New Zealand, and checking it takes one call', async () => {
  says((params, url) => { assert.ok(url.endsWith('/grocery-nz/sites')); return { data: { sites: [] }, headers: { 'x-ratelimit-requests-limit': '50', 'x-ratelimit-requests-remaining': '49' } }; });
  assert.deepEqual((await connectionOf('New Zealand')).state, 'unknown');
  const { store, state, calls } = await checkConnection('New Zealand', quiet);
  assert.deepEqual([store, state, calls.left, calls.limit, asked.length], ['New Zealand', 'ready', 49, 50, 1]);
  assert.equal((await connectionOf('New Zealand')).state, 'ready');
  const { body } = await callApi(require('../api/price-search.js'), { query: { connections: '1' } });
  assert.deepEqual(body.stores.map((one) => one.store), ['Coles', 'Woolworths', 'New Zealand']);
});
test('without a subscription it says so', async () => {
  says(() => { throw Object.assign(new Error('403'), { response: { status: 403, headers: {}, data: { message: 'You are not subscribed to this API.' } } }); });
  const { state, problem } = await checkConnection('New Zealand', quiet);
  assert.deepEqual([state, problem.message], ['refused', 'You are not subscribed to this API.']);
});

// ── Plans ──
test('without labels, the numbers are the food table\'s, and nothing says a label was missed', async () => {
  const table = await tableFacts('rolled oats'), { facts, label, missed } = await factsFor({ name: 'Pams Oats', size: '750g' }, { food: 'rolled oats', id: null, table, shop: openShop('PAK\'nSAVE'), isOver: () => true, log: quiet });
  assert.deepEqual([facts, label, missed], [table, null, false]);
});
test('someone who leaves out kumara gets no sweet potato, and the other way around', () => {
  const pairs = [['kumara', 'sweet potato'], ['sweet potato', 'Red Kumara'], ['courgettes', 'zucchini'], ['zucchini', 'Fresh Courgettes']];
  for (const [avoid, food] of pairs) assert.equal(notAllowed(food, needsIn({ avoid }))?.why, 'avoid', `${avoid}: ${food}`);
  assert.equal(notAllowed('potatoes', needsIn({ avoid: 'kumara' })), null);
});
test('fish and shellfish from there are fish and shellfish', () => {
  const needs = needsIn({ allergies: ['fish', 'shellfish'] });
  for (const fish of ['tarakihi fillets', 'gurnard', 'hoki', 'blue cod', 'monkfish', 'warehou', 'trevally', 'kahawai', 'hapuka', 'groper', 'lemonfish', 'whitebait', 'orange roughy', 'moki']) assert.equal(notAllowed(fish, needs)?.id, 'fish', fish);
  for (const shell of ['paua', 'kina', 'pipis', 'tuatua', 'cockles', 'greenshell mussels', 'crayfish', 'scampi', 'bluff oysters']) assert.equal(notAllowed(shell, needs)?.id, 'shellfish', shell);
});
test('the same money buys less there, so it\'s spent more carefully', () => {
  assert.ok(usualPack('jasmine rice', 'New World').price > usualPack('jasmine rice', 'Coles').price);
  assert.deepEqual(usualPack('jasmine rice'), usualPack('jasmine rice', 'Woolworths'));
  const plan = { days: 7, calories: 2600 };
  assert.deepEqual([adviceFor('Quality Focus', { ...plan, store: 'Coles' }).advice, adviceFor('Quality Focus', { ...plan, store: 'New World' }).advice], ['Quality Focus', 'Best Value']);
});
test('the chef knows which country the food is from', () => {
  const ask = (store) => JSON.stringify(menuPrompt({ types: ['Lunch', 'Dinner'], days: 3, formData: { store, eatingOccasions: '3', gender: 'male', age: 30, height: 180, weight: 80, goal: 'maintain', costPriority: 'Best Value', postcode: '3204' }, perMeal: { main: { calories: 600, protein: 40, fat: 20, carbs: 60 }, snack: { calories: 200, protein: 10, fat: 5, carbs: 20 } }, now: new Date('2026-12-31') }));
  assert.match(ask('New World'), /Shops at New World, in December, summer in New Zealand/);
  assert.doesNotMatch(ask('New World'), /Australia\.|3204/);
  assert.match(ask('Coles'), /Shops at Coles, in December, summer in Australia/);
});

/** The pretend Coles as a PAK'nSAVE: the same shelves under its own brand, and only a search. */
function openNzKitchen(limit = Infinity) {
  const kitchen = openKitchen();
  answer.axios = async (url, { params = {} }) => {
    asked.push({ url, params });
    assert.ok(url.includes(HOST), `asked ${url}`);
    if (asked.length > limit) throw Object.assign(new Error('429'), { response: { status: 429, headers: {}, data: { message: 'You have exceeded the MONTHLY quota for Requests' } } });
    const words = String(params.query).toLowerCase().split(' ').filter((word) => word.length > 3).map((word) => word.replace(/(?:e?s)$/, ''));
    return answers(SHELVES.filter(({ name }) => words.some((word) => name.toLowerCase().includes(word))).map(({ id, name, size, price }) => raw(name.replace(/^Coles/, 'Pams'), { packageSize: size, price, url: `https://www.paknsave.co.nz/shop/product/${id}_ea_000pns`, department: 'Pantry' })));
  };
  return kitchen;
}
const NZ_FORM = { store: 'PAK\'nSAVE', country: 'NZ', postcode: '3204' };
test('a whole plan in New Zealand: its prices, and Cheffy\'s own food table for the nutrition', async () => {
  openNzKitchen();
  const { results, mealPlan } = await makePlan({ ...NZ_FORM, days: '3' }), foods = Object.values(results), bought = foods.filter(({ source }) => source === 'discovery');
  assert.equal(mealPlan.length, 3);
  assert.ok(bought.length > 8 && foods.every(({ store }) => store === 'PAK\'nSAVE'));
  assert.ok(bought.every(({ url, facts, labelMissed }) => /^https:\/\/www\.paknsave\.co\.nz\//.test(url) && facts.source === 'table' && !labelMissed), JSON.stringify(bought.map(({ originalIngredient, facts }) => [originalIngredient, facts.source])));
  assert.ok(bought.every(({ allProducts, currentSelectionURL }) => allProducts.find(({ url }) => url === currentSelectionURL).label === null || allProducts.find(({ url }) => url === currentSelectionURL).label === undefined));
  assert.ok(asked.every(({ params }) => params.postcode === '3204' && params.limit === 50));
});
test('only what\'s on the menu is looked up there, since every call counts', async () => {
  for (const days of ['1', '3', '7']) {
    openNzKitchen(); asked = [];
    const { results } = await makePlan({ ...NZ_FORM, days }), foods = Object.values(results);
    assert.ok(asked.length <= 2 * foods.length, `${days} days: ${asked.length} calls for ${foods.length} foods`);
    assert.ok(foods.every(({ source }) => source === 'discovery'), foods.filter(({ source }) => source !== 'discovery').map(({ originalIngredient }) => originalIngredient).join());
  }
});
test('when the calls run out halfway, the rest has its usual price and stays in the meals', async () => {
  openNzKitchen(14);
  const { results, mealPlan, budget } = await makePlan({ ...NZ_FORM, days: '3' }), foods = Object.values(results), guessed = foods.filter(({ estimate }) => estimate);
  assert.equal(mealPlan.length, 3);
  assert.ok(guessed.length > 0 && foods.some(({ source }) => source === 'discovery'));
  assert.deepEqual([budget.standIns, budget.shopProblem], [[], 'used-up']);
  const answered = asked.slice(0, 14).map(({ params }) => params.query).join();
  for (const food of budget.notThere) assert.ok(answered.includes(food.split(' ').at(-1)), food); // only what the store said it hasn't got
  assert.ok(guessed.every(({ noAnswer }) => noAnswer));
  const { noPriceNote } = await import('../web/src/helpers/budget.js');
  assert.equal(noPriceNote({ results, budget }, 'PAK\'nSAVE'), `Cheffy has no calls to PAK'nSAVE left this month, so ${guessed.length} of ${foods.filter(({ atHome }) => !atHome).length} prices are what those foods usually cost.`);
});
test('an allergy is still kept to without labels', async () => {
  openNzKitchen();
  const { results } = await makePlan({ ...NZ_FORM, days: '2', allergies: ['peanut'] });
  assert.ok(Object.values(results).every(({ originalIngredient, productName }) => !/peanut/i.test(`${originalIngredient} ${productName}`)));
});

// ── The app ──
const app = import('../web/src/helpers/countries.js'), form = import('../web/src/helpers/setupForm.js');
test('the app and the server have the same countries and stores', async () => {
  const { COUNTRIES: shown, storesIn } = await app;
  assert.deepEqual(shown.map(({ id, name }) => [id, name, storesIn(id).map(({ value }) => value)]), Object.values(COUNTRIES).map(({ id, name, stores }) => [id, name, stores]));
});
test('choosing a country chooses one of its stores', async () => {
  const { withCountry } = await app, { STANDARD } = await form;
  assert.deepEqual([STANDARD.country, STANDARD.store], ['AU', 'Woolworths']);
  const there = withCountry({ ...STANDARD, store: 'Coles' }, 'NZ');
  assert.deepEqual([there.country, there.store], ['NZ', 'PAK\'nSAVE']);
  assert.equal(withCountry({ ...there, store: 'New World' }, 'NZ').store, 'New World');
  assert.deepEqual([withCountry(there, 'AU').store, withCountry(there, 'somewhere').country], ['Woolworths', 'AU']);
});
test('a profile from before there were countries is in the one its store is in', async () => {
  const { formFrom, STANDARD } = await form, { country, postcode, ...before } = { ...STANDARD, store: 'Coles' };
  assert.deepEqual([formFrom(before).country, formFrom(before).store, formFrom(before).postcode], ['AU', 'Coles', '']);
  assert.deepEqual([formFrom({ country: 'NZ', store: 'New World', postcode: '3204' })].map((one) => [one.country, one.store, one.postcode]), [['NZ', 'New World', '3204']]);
  assert.equal(formFrom({ country: 'NZ', store: 'Coles' }).store, 'PAK\'nSAVE');
});
test('opening an old plan doesn\'t move anyone to another country', async () => {
  const { withPlanForm, STANDARD } = await form, now = { ...STANDARD, country: 'NZ', store: 'New World', postcode: '3204' };
  const opened = withPlanForm(now, { days: 3, store: 'Coles' });
  assert.deepEqual([opened.country, opened.store, opened.postcode, opened.days], ['NZ', 'New World', '3204', 3]);
  assert.equal(withPlanForm(now, { ...STANDARD, country: 'NZ', store: 'PAK\'nSAVE' }).store, 'PAK\'nSAVE');
});
test('a link says which store it is, in both countries', async () => {
  const { storeAt } = await app;
  assert.deepEqual(['https://www.woolworths.com.au/shop/productdetails/1', 'https://www.woolworths.co.nz/shop/productdetails?stockcode=1', 'https://www.coles.com.au/product/x-1', 'https://www.paknsave.co.nz/shop/product/1', 'https://www.newworld.co.nz/shop/product/1', '#'].map(storeAt),
    ['Woolworths', 'Woolworths NZ', 'Coles', 'PAK\'nSAVE', 'New World', null]);
});
test('a postcode has four digits, or is left out', async () => {
  const { STEP_VALIDATORS } = await import('../web/src/components/wizard/wizardValidation.js'), check = (postcode, store = 'New World') => Object.keys(STEP_VALIDATORS.preferences({ country: 'NZ', store, postcode }));
  assert.deepEqual([check(''), check('3204'), check('32'), check('32a4'), check('32', 'Woolworths NZ')], [[], [], ['postcode'], ['postcode'], []]);
});
test('the app knows when there were new specials in each country', async () => {
  const { lastSpecials } = await import('../web/src/helpers/dates.js'), now = Date.UTC(2026, 11, 30, 20);
  assert.deepEqual(['Coles', 'New World'].map((store) => new Date(lastSpecials(store, now)).toISOString()), ['2026-12-29T21:00:00.000Z', '2026-12-27T18:00:00.000Z']);
});
test('a swap is looked for at the same store as the plan', async () => {
  const { swapQuestion } = await import('../web/src/helpers/swap.js');
  assert.equal(swapQuestion({ results: { oats: { originalIngredient: 'oats', store: 'New World' } } }, 'oats', [], { store: 'New World', postcode: '3204' }).postcode, '3204');
});
test('nothing is said about prices when the store gave them all', async () => {
  const { noPriceNote } = await import('../web/src/helpers/budget.js');
  assert.equal(noPriceNote({ results: { oats: { source: 'discovery' } }, budget: {} }, 'Coles'), null);
  assert.match(noPriceNote({ results: { oats: { noAnswer: true } }, budget: { shopProblem: 'refused' } }, 'New World'), /isn't connected to New World yet.*Settings/);
  assert.match(noPriceNote({ results: { oats: { noAnswer: true }, rice: {} }, budget: { shopProblem: 'down' } }, 'New World'), /New World didn't answer.*1 of 2 prices is/);
});
