/**
 * utils/shop-api.js
 * ==================
 * Coles and Woolworths through OmkarCloud's APIs on RapidAPI: a shop's categories, a search, what's in a category, and a
 * product's nutrition label. Both shops come out in the same shape.
 *   https://rapidapi.com/OmkarCloud/api/best-coles-scraper-free-1000-calls
 *   https://rapidapi.com/OmkarCloud/api/best-woolworths-scraper-free-1000-calls
 * PAK'nSAVE, New World and Woolworths in New Zealand are all in another API. That one has a search and nothing else: no categories, and no
 * labels, so their foods go by Cheffy's own food table.
 *   https://rapidapi.com/highbrowfame/api/new-zealand-supermarket-prices-api-woolworths-countdown
 *
 * Every call counts towards the month: 1,000 on the free plan, and 50 in New Zealand. utils/shop.js remembers the answers, so the rest of
 * Cheffy goes through there.
 */

'use strict';

const axios = require('axios');
const { parseSize } = require('./product-checker');
const { readColesLabel, readWoolworthsLabel } = require('./nutrition-label');
const { searchThere, nameHere } = require('./nz-words');

const TIMEOUT_MS = 15000;
// Most answers are there in 1 to 2 seconds, and some take nearly 4. But about one call in four hangs for ten seconds or more,
// and asking again nearly always helps (from a real plan on 24 December 2026). Each time counts towards the month.
const LATE_MS = 4000, MOST_ASKS = 3;
const APART_MS = Math.ceil(1150 / (Number(process.env.SHOP_CALLS_PER_SECOND) || 5)); // the free plan allows 5 calls a second

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Why a call failed, as `kind`:
 *   refused  the key is wrong or missing, or its account isn't subscribed to this API
 *   used-up  the month's calls are gone
 *   busy     too many calls in one second
 *   missing  no such product, category or page
 *   failed   no answer, or an error on their side
 */
class ShopError extends Error {
  constructor(kind, message, quota = null) { super(message); this.kind = kind; this.quota = quota; }
}

// ============================================================================
// CALLS
// ============================================================================

// One account for three stores, so they share the month's calls. An answer takes 3 to 4 seconds, and more when there are others at the same
// time. Asking twice costs two of not so many calls.
const NEW_ZEALAND = {
  account: 'New Zealand', isSearchOnly: true, timeout: 30000, asks: 1, atOnce: 3,
  host: 'new-zealand-supermarket-prices-api-woolworths-countdown.p.rapidapi.com',
  keys: ['NZ_STORES_API_KEY', 'OMKAR_WOOLWORTHS_API_KEY', 'OMKAR_COLES_API_KEY', 'RAPIDAPI_KEY', 'WOOLWORTHS_CATALOG_API_KEY', 'COLES_CATALOG_API_KEY'],
};
const SHOPS = {
  Coles: {
    host: 'best-coles-scraper-free-1000-calls.p.rapidapi.com',
    keys: ['OMKAR_COLES_API_KEY', 'COLES_CATALOG_API_KEY', 'RAPIDAPI_KEY'],
  },
  Woolworths: {
    host: 'best-woolworths-scraper-free-1000-calls.p.rapidapi.com',
    keys: ['OMKAR_WOOLWORTHS_API_KEY', 'WOOLWORTHS_CATALOG_API_KEY', 'RAPIDAPI_KEY', 'COLES_CATALOG_API_KEY'],
  },
  // site: what the API calls it. isLocal: each of its stores has its own prices, and the API finds one by postcode
  'PAK\'nSAVE': { ...NEW_ZEALAND, site: 'paknsave', home: 'https://www.paknsave.co.nz/', isLocal: true },
  'New World': { ...NEW_ZEALAND, site: 'new-world', home: 'https://www.newworld.co.nz/', isLocal: true },
  'Woolworths NZ': { ...NEW_ZEALAND, site: 'woolworths-nz', home: 'https://www.woolworths.co.nz/' },
};
const hasApi = (store) => Object.hasOwn(SHOPS, store);
/** A store that only has a search: nothing to browse, no labels, and no older API to go on with. */
const isSearchOnly = (store) => Boolean(SHOPS[store]?.isSearchOnly);
const isLocal = (store) => Boolean(SHOPS[store]?.isLocal);
/** How many calls a store takes at the same time, if that's few. */
const mostAtOnce = (store) => SHOPS[store]?.atOnce || Infinity;
/** Whose calls a store takes: its own, or those of all stores in the same API. */
const accountOf = (store) => SHOPS[store]?.account || store;
/** Each account with a store that shows how it's doing. */
const ACCOUNTS = Object.fromEntries(Object.keys(SHOPS).reverse().map((store) => [accountOf(store), store]));

// An account on RapidAPI has one key for everything it's subscribed to, so a key that Cheffy already had may do. The
// shop's own goes first, then the others. An account without a subscription is turned away, which costs nothing.
const keysFor = (store) => [...new Set(SHOPS[store].keys.map((name) => (process.env[name] || '').trim()).filter(Boolean))];
const accepted = {}; // which of an account's keys works

const nextTurn = {};
/** Waits until there's room for another call this second. */
async function takeTurn(store) {
  const account = accountOf(store), now = Date.now(), turn = Math.max(now, nextTurn[account] || 0);
  nextTurn[account] = turn + APART_MS;
  if (turn > now) await wait(turn - now);
}

/** What's left of the month's calls, which RapidAPI sends along with every answer. Null when it doesn't. */
function quotaFrom(headers = {}) {
  const read = (name) => { const value = parseInt(headers[`x-ratelimit-requests-${name}`], 10); return Number.isFinite(value) ? value : null; };
  const limit = read('limit'), left = read('remaining'), reset = read('reset');
  return left === null ? null : { limit, left: Math.max(0, left), resetAt: reset === null ? null : Date.now() + reset * 1000 };
}

function errorFrom(error) {
  const status = error.response?.status, quota = quotaFrom(error.response?.headers);
  const said = String(error.response?.data?.message || error.response?.data?.error || '').slice(0, 200);
  if (status === 401 || status === 403) return new ShopError('refused', said || `status ${status}`, quota);
  if (status === 429) return new ShopError(/quota/i.test(said) || quota?.left === 0 ? 'used-up' : 'busy', said || 'too many calls', quota);
  if (status === 400 || status === 404) return new ShopError('missing', said || 'not found', quota);
  return new ShopError('failed', status ? `status ${status}${said ? `: ${said}` : ''}` : error.message, quota);
}

/** Asks, and asks again when there's no answer after LATE_MS, up to MOST_ASKS times. The first answer counts. */
function keepAsking(store, ask) {
  const { timeout = TIMEOUT_MS, asks: most = MOST_ASKS } = SHOPS[store];
  return new Promise((resolve, reject) => {
    const stop = new AbortController(), until = Date.now() + timeout;
    let asks = 0, going = 0, timer = null;
    const over = (settle, value) => { clearTimeout(timer); stop.abort(); settle(value); };
    const go = () => {
      asks += 1; going += 1;
      if (asks < most) timer = setTimeout(async () => { await takeTurn(store); if (!stop.signal.aborted) go(); }, LATE_MS);
      ask(Math.max(1, until - Date.now()), stop.signal)
        .then((answer) => over(resolve, answer), (error) => { going -= 1; if (going === 0) over(reject, error); });
    };
    go();
  });
}

/**
 * One call. When it's refused or fails, it's only made again with another key, or if there were too many in one second.
 *
 * A key of an account that isn't subscribed is refused once, and after that RapidAPI says "too many requests" to it, just like to somebody who
 * is subscribed and too fast. Only the second also hears how many calls are left. So with a key that hasn't worked yet, that's no reason to
 * wait, but to try the next one.
 */
async function call(store, path, params = {}) {
  const { host } = SHOPS[store], keys = keysFor(store), account = accountOf(store);
  if (keys.length === 0) throw new ShopError('refused', 'There is no RapidAPI key.');
  for (let busy = 0; ; busy += 1) {
    const works = keys.includes(accepted[account]) ? accepted[account] : null;
    let refused = null, crowded = null;
    for (const key of works ? [works, ...keys.filter((other) => other !== works)] : keys) {
      await takeTurn(store);
      try {
        const { data, headers } = await keepAsking(store, (timeout, signal) => axios.get(`https://${host}${path}`, { params, timeout, signal, headers: { 'x-rapidapi-host': host, 'x-rapidapi-key': key } }));
        accepted[account] = key;
        return { data: data || {}, quota: quotaFrom(headers) };
      } catch (error) {
        const why = errorFrom(error);
        if (why.kind === 'refused') { refused = refused || why; continue; }
        if (why.kind !== 'busy') throw why;
        crowded = why;
        if (why.quota || key === accepted[account]) break; // it's this one, and it's too fast
      }
    }
    if (!crowded) throw refused;
    if (busy >= 2) throw crowded;
    await wait(1200 * (busy + 1));
  }
}

const listIn = (data, name, quota) => {
  if (!Array.isArray(data[name])) throw new ShopError('failed', `no ${name} in the answer`, quota);
  return data[name];
};

// ============================================================================
// CATEGORIES
// ============================================================================

const NO_SHELF = /\b(?:specials?|offers|christmas|easter|gifts?|entertaining|party|platters?|clearance|new products?)\b/i;
const NOT_FOOD = /\b(?:household|homewares?|cleaning|laundry|pets?|beauty|personal care|baby|liquor\w*|tobacco|stationery|clothing|toys?|electronics|pharmacy|cook & dine|back to school)\b/i;

/** The categories with food in them, without shelves that only repeat products: { id, name, nodes }. */
function tidyCategories(nodes, level = 1) {
  return (nodes || []).filter((node) => node?.id && node.name && !node.is_special && !node.is_seasonal && !NO_SHELF.test(node.name)
    && (level > 1 || !NOT_FOOD.test(node.name) || /\bhealth\b/i.test(node.name))) // protein powder can be under health and beauty
    .map((node) => ({ id: String(node.id), name: node.name, nodes: tidyCategories(node.children || node.subcategories, level + 1) }));
}

/** Everything the shop calls a category, three levels deep. */
async function categoriesOf(store) {
  const { data, quota } = await call(store, '/categories', { depth: 3 });
  const departments = tidyCategories(listIn(data, 'categories', quota));
  if (departments.length === 0) throw new ShopError('failed', 'no categories in the answer', quota);
  return { departments, quota };
}

// ============================================================================
// PRODUCTS
// ============================================================================

const GRAMS = { g: 1, ml: 1, kg: 1000, l: 1000 };

/** "Coles", "Bananas" → "Coles Bananas". Woolworths has the brand in the name already. */
const fullName = (brand, name) => (brand && !name.toLowerCase().startsWith(brand.toLowerCase()) ? `${brand} ${name}` : name);

/**
 * "2 for $7" as { buy: 2, for: 7 }, or null when there's no such deal or it saves nothing. From that many on, every one costs
 * the deal's price: three come to $10.50. any: the deal's number, when it also counts with other products in the same deal.
 */
function dealOf({ buy, total, any, price }) {
  const deal = { buy: Number(buy), for: Math.round(Number(total) * 100) / 100, ...(any && { any: String(any) }) };
  return deal.buy >= 2 && Number.isInteger(deal.buy) && deal.for > 0 && deal.for < deal.buy * price - 0.004 ? deal : null;
}

/** "Woolworths White Wrap 8 pack" → "Woolworths White Wrap" */
function withoutSize(name, size) {
  const text = String(name).trim();
  return size && text.toLowerCase().endsWith(size.toLowerCase()) && text.length > size.length ? text.slice(0, -size.length).trim() : text;
}

function fromColes(raw) {
  const { id, name, brand, size, link, pricing, categories, purchase_limits: limits } = raw || {}, price = Number(pricing?.price) || 0;
  if (!id || !name || !(price > 0) || limits?.is_liquor_age_restricted || limits?.is_tobacco_age_restricted) return null; // no price: not sold at this store
  const unit = pricing.unit_price || {}, per = (Number(unit.quantity) || 0) * (GRAMS[unit.unit] || 0);
  // The price of each is rounded, so "3 for $5" is only right in the words
  const multi = pricing.multi_buy || {}, [, buy, total] = /\b(\d+) for \$(\d+(?:\.\d+)?)/.exec(pricing.offer_description || '') || [];
  const said = Number(buy) === multi.min_quantity ? total : null;
  return {
    id, name: fullName(brand, name), brand, size, price,
    grams: !parseSize(size) && per && unit.amount > 0 ? price / unit.amount * per : 0,
    url: /^https:\/\/www\.coles\.com\.au\//.test(link) ? link : `https://www.coles.com.au/product/${id}`,
    departments: (categories || []).map(({ department }) => department?.name),
    sold: raw.is_available !== false,
    was: pricing.was_price,
    deal: dealOf({ buy: multi.min_quantity, total: said || multi.total_price, any: /MultiSku/i.test(multi.type || '') && multi.id, price }),
  };
}

function fromWoolworths(raw) {
  const { id, name, brand, barcode, package_size: size, pricing = {}, availability = {}, promotion, categories } = raw || {};
  if (!id || !name || raw.is_marketplace_item || raw.is_tobacco || raw.is_age_restricted) return null;
  const byWeight = /^per\b/i.test(size || ''); // "per 150g", from the counter
  const [, amount = 1, unit] = /^(\d+)?\s*(kg|g|ml|l)$/i.exec(String(pricing?.unit_price_measure || '').replace(/\s/g, '')) || [];
  const unitPrice = Number(pricing?.unit_price) || 0, per = unit ? Number(amount) * GRAMS[unit.toLowerCase()] : 0;
  // A pack of 1.5kg to 2.2kg has the price of the heaviest, as in the shop. What's sold by weight has the price per kilo.
  // See utils/loose-produce.js
  let price = Number(pricing?.price) || Number(pricing?.weight_range_price?.max_price) || 0;
  if (byWeight && per && unitPrice > 0) price = unitPrice / per * 1000;
  if (!(price > 0)) return null;
  return {
    id, name: withoutSize(name, size), brand, size, price, barcode,
    grams: byWeight || parseSize(size) ? 0 : Number(raw.unit_weight_grams) || (per && unitPrice > 0 ? price / unitPrice * per : 0),
    url: `https://www.woolworths.com.au/shop/productdetails/${id}`,
    departments: (categories?.departments || []).map((department) => department?.name),
    sold: availability?.is_available !== false && availability?.is_in_stock !== false,
    was: byWeight ? null : pricing?.was_price,
    // Not for everyone when it takes a rewards card
    deal: byWeight || promotion?.is_rewards_card_required ? null : dealOf({ buy: promotion?.multibuy?.quantity, total: promotion?.multibuy?.price, any: promotion?.offer_group_id, price }),
  };
}

// What an egg weighs at least, with its shell: the grades of the Egg Producers Federation of New Zealand
const EGGS = { 5: 44, 6: 53, 7: 62, 8: 68 }, MIXED_EGGS = 48.5;
/** What a carton of eggs weighs. The pack only says "Size 7" and how many there are. 0 for anything else. */
function eggsWeigh(name, size) {
  if (!/\beggs?\b/i.test(name) || /\b(?:noodles?|whites?|mayo\w*|chocolate|custard|pasta)\b/i.test(name)) return 0;
  const text = `${size} ${name.replace(/\bsize\s*\d\b/i, ' ')}`, count = /\bdozen\b/i.test(text) ? 12 : Number(/\b(\d+)\s*(?:pack|pk|eggs?)\b/i.exec(text)?.[1] || 0);
  return count * (EGGS[/\bsize\s*(\d)\b/i.exec(name)?.[1]] || MIXED_EGGS);
}

const NZ_SITES = /^https:\/\/(?:[\w-]+\.)*(?:paknsave|newworld|woolworths|countdown)\.co\.nz\//;
const slug = (text) => String(text).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const IS_LIQUOR = /\b(?:beers?|wines?|cider|liquor|spirits)\b/i;

function fromNewZealand(store, raw) {
  const { name, brand, packageSize: size, barcode, department, unitPrice, multiBuy } = raw || {}, isMailer = /catalogue|mailer/i.test(raw?.source || '');
  if (!name || !(Number(raw.price) > 0) || IS_LIQUOR.test(department || '')) return null;
  const said = String(size || '').trim(), [, amount = 1, unit] = /^(\d+)?\s*(kg|g|ml|l)$/i.exec(String(raw.unitMeasure || '').replace(/\s/g, '')) || [];
  const per = unit ? Number(amount) * GRAMS[unit.toLowerCase()] : 0, one = parseSize(said);
  const byWeight = /^(?:per\s*)?kg$/i.test(said) || (raw.soldByWeight === true && (!one || one.value === 1000)); // then the price is for a kilo
  // Some prices are only for members. When there's another one, that's everybody's
  const isForMembers = raw.isClubPrice === true, usual = Number(raw.wasPrice) || 0, price = isForMembers && usual > 0 ? usual : Number(raw.price);
  const link = NZ_SITES.test(raw.url || '') ? raw.url : SHOPS[store].home, isOwn = link === raw.url && !isMailer;
  return {
    id: productIdIn(store, link), name: withoutSize(fullName(brand, name), said), brand, size: byWeight ? 'per 100g' : said, barcode,
    price: byWeight && per && unitPrice > 0 && !isForMembers ? unitPrice / per * 1000 : price,
    grams: byWeight || one ? 0 : eggsWeigh(name, said) || (per && unitPrice > 0 ? price / unitPrice * per : 0),
    url: isOwn ? link : `${link}#${slug(raw.catalogueItemId || `${name} ${said}`)}`, // everything in the mailer has the same link
    departments: [department],
    sold: raw.isAvailable !== false && raw.isInStock !== false,
    was: isForMembers ? null : raw.wasPrice,
    deal: byWeight || isForMembers ? null : dealOf({ buy: raw.multiBuyQuantity ?? multiBuy?.quantity, total: raw.multiBuyPrice ?? multiBuy?.price, price }),
    soldAt: isMailer ? 'the weekly mailer' : raw.storeName, card: isForMembers && !(usual > 0),
  };
}

/**
 * A product the way utils/find-product.js checks them, or null for what has no price or isn't food.
 * pack_grams: what a pack weighs when its size doesn't say ("8 pack"). behind: 1 when the shop is out of it.
 * was: the price before, when it's on special. deal: see dealOf(). In New Zealand also known_as: what it would be called in Australia, if
 * that's something else, sold_at: whose price it is, and card: true when it takes a membership card.
 */
function toProduct(store, raw) {
  const product = isSearchOnly(store) ? fromNewZealand(store, raw) : (store === 'Coles' ? fromColes : fromWoolworths)(raw);
  if (!product) return null;
  const { id, name, brand, size, price, grams, url, barcode, departments, sold, was, deal, soldAt, card } = product, said = String(size || '').trim();
  const shown = String(name).replace(/\s+/g, ' ').trim(), here = isSearchOnly(store) ? nameHere(shown) : shown;
  return {
    id: id === null ? null : Number(id),
    product_name: shown,
    product_brand: brand || '',
    product_size: !said || /^(?:1\s*)?(?:each|ea)$/i.test(said) ? 'each' : said,
    current_price: Math.round(price * 100) / 100,
    ...(grams > 0 && { pack_grams: Math.round(grams) }),
    url,
    barcode: barcode ? String(barcode) : null,
    departments: [...new Set(departments.filter(Boolean))],
    ...(!sold && { behind: 1 }),
    ...(was > price && { was: Math.round(was * 100) / 100 }),
    ...(deal && { deal }),
    ...(here !== shown && { known_as: here }),
    ...(soldAt && { sold_at: String(soldAt) }),
    ...(card && { card }),
  };
}

const productsIn = (store, data, quota) => listIn(data, 'products', quota).map((raw) => toProduct(store, raw)).filter(Boolean);

const MOST_FOUND = 50; // for one search in New Zealand. It's one call however many there are.

/** A search in New Zealand. The API says it went well when the store didn't answer, and has that in a list of problems. */
async function searchNewZealand(store, query, postcode) {
  const { data, quota } = await call(store, '/grocery-nz/search', { store: SHOPS[store].site, query: searchThere(query), limit: MOST_FOUND, ...(postcode && isLocal(store) && { postcode }) });
  const results = listIn(data, 'results', quota), problem = (Array.isArray(data.problems) ? data.problems : []).find((one) => /fail/i.test(one?.status || ''));
  if (results.length === 0 && problem) throw new ShopError('failed', String(problem.error || 'the store did not answer').slice(0, 200), quota);
  return { products: results.map((raw) => toProduct(store, raw)).filter(Boolean), quota };
}

/** The first page of a search. Only Woolworths can search inside a department. postcode: for a store with other prices in every place */
async function searchShop(store, query, department = null, { postcode = '' } = {}) {
  if (isSearchOnly(store)) return searchNewZealand(store, query, postcode);
  const { data, quota } = await call(store, '/products/search', { query, ...(department && { category: department }) });
  return { products: productsIn(store, data, quota), quota };
}

/** The smallest question there is, to see if a shop answers. */
const knock = async (store) => ({ quota: (await (isSearchOnly(store) ? call(store, '/grocery-nz/sites') : categoriesOf(store))).quota });

/** One page of what's in a category, most popular first. */
async function openCategory(store, id, page = 1) {
  const { data, quota } = await call(store, '/categories/products', { category: id, page });
  return { products: productsIn(store, data, quota), pages: Math.max(1, Number(data.total_pages) || 1), quota };
}

/** What's on a product's label: see utils/nutrition-label.js. Null when it has none. */
async function labelOf(store, id, size) {
  if (store === 'Coles') {
    const { data, quota } = await call(store, '/products/details', { product: id });
    return { label: readColesLabel(data, size), quota };
  }
  const { data, quota } = await call(store, '/products/nutrition', { product: id });
  return { label: readWoolworthsLabel(data, size), quota };
}

/** The product number in a link to the shop, or null. */
function productIdIn(store, url) {
  const found = (isSearchOnly(store) ? /\.co\.nz\/shop\/product\/(\d+)|[?&]stockcode=(\d+)/i : store === 'Coles' ? /coles\.com\.au\/product\/(?:[^/?#]*-)?(\d+)(?:[/?#]|$)/ : /woolworths\.com\.au\/shop\/productdetails\/(\d+)/).exec(url || '');
  return found ? Number(found[1] || found[2]) : null;
}

module.exports = { hasApi, isSearchOnly, isLocal, mostAtOnce, accountOf, ACCOUNTS, knock, categoriesOf, searchShop, openCategory, labelOf, productIdIn, fullName, toProduct, tidyCategories, ShopError, NOT_FOOD, APART_MS };
