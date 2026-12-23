/**
 * utils/woolworths-catalog.js
 * ============================
 * OmkarCloud's Woolworths API on RapidAPI, which can list everything on a shelf:
 * https://rapidapi.com/OmkarCloud/api/best-woolworths-scraper-free-1000-calls
 *
 * Only used to keep the saved product list up to date (utils/product-list.js). The key is WOOLWORTHS_CATALOG_API_KEY.
 * Without one, Cheffy searches the shop for each food instead.
 */

'use strict';

const axios = require('axios');
const { parseSize } = require('./product-checker');

const HOST = 'best-woolworths-scraper-free-1000-calls.p.rapidapi.com';
const TIMEOUT_MS = 20000; // answers take about 4 seconds on average

const key = () => (process.env.WOOLWORTHS_CATALOG_API_KEY || '').trim();
const hasKey = () => key().length > 0;

// Prices and specials change overnight to Wednesday. This is one of those nights: 3 in the morning in Sydney.
const PRICE_CHANGE = Date.UTC(2026, 0, 6, 16);

/**
 * The shelves worth keeping, by the names on Woolworths' website. Left out is what nobody cooks with (cakes, ready meals,
 * drinks), and other ways to the same products (organic, gluten free).
 *
 * aisles:     only these, if given
 * skipAisles: not these
 * skip:       shelves in the other aisles to leave out
 * pages:      the most to keep of one shelf, 36 products each and the popular ones first
 * first:      fresh food, which plans use most: kept whole, and checked before the rest
 */
const SHELVES = [
  { department: /^fruit/i, pages: 9, first: true, skipAisles: /organic|flowers?|plants|gifts?|juice|platters?|snack|dried/i },
  { department: /^(?:poultry|meat)/i, pages: 5, first: true, skipAisles: /organic|bbq|slow cooked|entertain|christmas/i, skip: /crumbed|kebab|marinated|oven ready|organic|gluten free|deli meat|meals?\b|party/i },
  { department: /^dairy/i, pages: 3, skipAisles: /ready|meals?\b|pizza|lunch|juice|organic|christmas/i, skip: /entertaining|kids|snack|thick & creamy|everyday yoghurt|probiotic|custard|dessert|flavoured|iced|organic/i },
  { department: /^deli/i, pages: 3, aisles: /meats?\b|antipasto|olives|cheese/i, skip: /entertaining|platter|p[aâ]t[eé]/i },
  { department: /^bakery/i, pages: 3, skipAisles: /christmas|easter|party/i, skip: /\bcakes?\b|cookies|donut|dessert|pastr|pies?\b|^muffins & scones|bake at home|organic|christmas/i },
  { department: /^freezer/i, pages: 4, aisles: /vegetable|fruit|seafood|poultry|chicken|meat/i, skip: /fingers|crumbed|nugget|meals?\b|party|chips|wedges/i },
  { department: /^pantry/i, pages: 3, skipAisles: /bars|tea|coffee|dessert|international|christmas/i, skip: /snack|drinks|pancake|instant|soup|canned meat|ready meals|pasta meals|pasta sheets|mix(?:es)?\b|decorat|icing|jelly|baby/i },
  { department: /^international/i, pages: 2, aisles: /asian|indian|mexican|middle eastern|mediterranean|italian/i, skip: /snack|drinks|instant|confectionery|biscuits/i },
  { department: /^snacks/i, pages: 3, aisles: /snacks?\b|biscuits|crackers/i, only: /nuts|dried fruit|crackers|crispbread|rice cakes|corn thins/i },
  { department: /^health/i, pages: 2, aisles: /health foods|nutrition/i, only: /nuts|seeds|baking|cooking|nutrition powders/i },
];

/**
 * Why a call failed, as `kind`:
 *   refused  the key is wrong, or its account isn't subscribed to this API
 *   used-up  the plan's calls for the month are gone
 *   busy     too many calls at once
 *   missing  no such shelf (any more)
 *   failed   no answer, an error on their side, or nothing from Woolworths
 */
class CatalogError extends Error {
  constructor(kind, message, quota = null) { super(message); this.kind = kind; this.quota = quota; }
}

/** What's left of the month's calls, which RapidAPI sends along with every answer. Null when it doesn't. */
function quotaFrom(headers = {}) {
  const read = (name) => { const value = parseInt(headers[`x-ratelimit-requests-${name}`], 10); return Number.isFinite(value) ? value : null; };
  const limit = read('limit'), remaining = read('remaining'), reset = read('reset');
  return remaining === null ? null : { limit, remaining, resetAt: reset === null ? null : Date.now() + reset * 1000 };
}

/** One call. Never tries again by itself, since every call counts. */
async function call(path, params = {}) {
  if (!hasKey()) throw new CatalogError('refused', 'WOOLWORTHS_CATALOG_API_KEY is not set.');
  try {
    const { data, headers } = await axios.get(`https://${HOST}${path}`, {
      params, timeout: TIMEOUT_MS, headers: { 'x-rapidapi-host': HOST, 'x-rapidapi-key': key() },
    });
    return { data: data || {}, quota: quotaFrom(headers) };
  } catch (error) {
    const status = error.response?.status, quota = quotaFrom(error.response?.headers);
    const said = String(error.response?.data?.message || error.response?.data?.error || '').slice(0, 200);
    if (status === 401 || status === 403) throw new CatalogError('refused', said || `status ${status}`, quota);
    if (status === 429) throw new CatalogError(/quota/i.test(said) || quota?.remaining === 0 ? 'used-up' : 'busy', said || 'too many calls', quota);
    if (status === 404) throw new CatalogError('missing', said || 'not found', quota);
    throw new CatalogError('failed', status ? `status ${status}${said ? `: ${said}` : ''}` : error.message, quota);
  }
}

/** Departments, their aisles, and the shelves on them. */
async function shopTree() {
  const { data, quota } = await call('/categories', { depth: 3 });
  if (!Array.isArray(data.categories) || data.categories.length === 0) throw new CatalogError('failed', 'no categories in the answer', quota);
  return { departments: data.categories, quota };
}

/** One page of what's on a shelf, most popular first. */
async function shelfPage(id, page) {
  const { data, quota } = await call('/categories/products', { category: id, page, sort: 'relevance' });
  if (!Array.isArray(data.products)) throw new CatalogError('failed', 'no products in the answer', quota);
  return { products: data.products.map(toProduct).filter(Boolean), pages: Math.max(1, Number(data.total_pages) || 1), quota };
}

// How many grams or ml a unit price is for
const MEASURES = { '100g': 100, '100ml': 100, '10g': 10, '10ml': 10, '1g': 1, '1ml': 1, '1kg': 1000, '1l': 1000 };

/**
 * A product as it's saved, or null for what nobody would cook with or has no price.
 * @returns {{ id: number, name: string, brand: string, size: string, price: number, grams: number, barcode: string, sold: boolean }|null}
 *   grams: what a pack weighs, when its size doesn't say ("8 pack"). Otherwise 0. sold: false when the shop is out of it.
 */
function toProduct(raw) {
  const { id, name, brand, barcode, package_size } = raw || {};
  if (!id || !name || raw.is_marketplace_item || raw.is_tobacco || raw.is_age_restricted) return null;
  const pricing = raw.pricing || {}, availability = raw.availability || {};

  const size = String(package_size || '').trim(), byWeight = /^per\b/i.test(size); // "per 150g", from the counter
  const unitPrice = Number(pricing.unit_price) || 0, per = MEASURES[String(pricing.unit_price_measure || '').toLowerCase().replace(/\s/g, '')];
  // A pack of 1.5kg to 2.2kg has the price of the heaviest, as in the shop. What's sold by weight has the price per kilo.
  // See utils/loose-produce.js
  let price = Number(pricing.price) || Number(pricing.weight_range_price?.max_price) || 0;
  if (byWeight && per && unitPrice > 0) price = unitPrice / per * 1000;
  if (!(price > 0)) return null;

  const grams = byWeight || parseSize(size) ? 0 : Number(raw.unit_weight_grams) || (per && unitPrice > 0 ? price / unitPrice * per : 0);
  return {
    id,
    name: withoutSize(name, size),
    brand: brand || '',
    size: !size || /^each$/i.test(size) ? 'each' : size,
    price: Math.round(price * 100) / 100,
    grams: Math.round(grams),
    barcode: String(barcode || ''),
    sold: availability.is_available !== false && availability.is_in_stock !== false,
  };
}

/** "Woolworths White Wrap 8 pack" → "Woolworths White Wrap" */
function withoutSize(name, size) {
  const text = String(name).trim();
  return size && text.toLowerCase().endsWith(size.toLowerCase()) && text.length > size.length ? text.slice(0, -size.length).trim() : text;
}

const productUrl = (id) => `https://www.woolworths.com.au/shop/productdetails/${id}`;

module.exports = { hasKey, shopTree, shelfPage, toProduct, productUrl, CatalogError, SHELVES, PRICE_CHANGE };
