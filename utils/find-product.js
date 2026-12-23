/**
 * utils/find-product.js
 * ======================
 * Finds what to buy for one food: looks for it, keeps the products that really are that food, and picks one.
 *
 * With a saved product list of the shop, it looks there first (utils/product-list.js). Without one, or for what isn't on
 * it, it searches the shop. What to search for and what a name has to say come from utils/search-terms.js. Which of the
 * matches to buy is decided in utils/product-checker.js.
 */

'use strict';

const { fetchPriceData } = require('../api/price-search.js');
const { fetchColesCatalogData } = require('./coles-catalog-client.js');
const { searchList } = require('./find-in-list');
const { runEnhancedChecklist, chooseProduct, unitPrice } = require('./product-checker');
const { looseTerms } = require('./loose-produce');
const { createMatchTrace } = require('./product-match-logger');
const { tracedScoring } = require('./traced-scoring');

const NOT_FOUND_URL = '#';
const STRONG = 0.75;          // a match this good ends the search: the food itself, not a mix or something made from it
const PRICE_OUTLIER_Z = 2.0;
const MOST_CHOICES = 15;      // products kept for "other products" in the app

// After this many failed searches in a row, the shop is taken to be down and the rest of the list isn't looked for
const SHOP_IS_DOWN = 8;

const quiet = () => {}; // the match trace has the reasons, so the checker's own log only repeats them

/** One search at a shop, as { results } or { error }. */
async function searchShop(store, query, log) {
  const search = store === 'Coles' ? fetchColesCatalogData : fetchPriceData;
  return (await search(store, query, 1, log)).data;
}

/** The usual check. From the saved list, what's in another part of the shop or sold out stays behind the rest. */
function checkProduct(raw, ...rest) {
  const result = runEnhancedChecklist(raw, ...rest);
  return result.pass && raw.behind ? { ...result, score: Math.max(0, result.score - 0.11 * raw.behind) } : result;
}

/** The products that are this food, each as the app shows it, with how well it matches in _matchScore. */
function matchesIn(rawProducts, ingredient, attempt) {
  return rawProducts.filter((raw) => raw?.product_name).map((raw) => {
    const { pass, score, plain } = tracedScoring(checkProduct, raw, ingredient, quiet, attempt);
    return pass && {
      name: raw.product_name,
      brand: raw.product_brand,
      price: raw.current_price,
      size: raw.product_size,
      url: raw.url,
      barcode: raw.barcode,
      unit_price_per_100: unitPrice(raw.current_price, raw.product_size),
      ...(raw.pack_grams && { pack_grams: raw.pack_grams, unit_price_per_100: raw.current_price / raw.pack_grams * 100 }), // an "8 pack"
      ...looseTerms(raw, ingredient.originalIngredient, plain), // by the piece or by weight
      ...(raw.checked_at && { checked_at: raw.checked_at }), // from the saved list: when that was its price
      _matchScore: score,
    };
  }).filter(Boolean);
}

/** Leaves out anything priced far above the rest: a gift tin of olive oil among the bottles. */
function withoutOutliers(products, log, name) {
  const prices = products.map((p) => p.unit_price_per_100).filter((price) => price > 0);
  if (prices.length < 3) return products;
  const mean = prices.reduce((sum, price) => sum + price, 0) / prices.length;
  const spread = Math.sqrt(prices.reduce((sum, price) => sum + (price - mean) ** 2, 0) / (prices.length - 1));
  if (spread === 0) return products;
  return products.filter((product) => {
    const far = (product.unit_price_per_100 - mean) / spread;
    if (far > PRICE_OUTLIER_Z) log(`[${name}] Left out for its price: "${product.name}" ($${product.unit_price_per_100.toFixed(2)}/100)`, 'INFO', 'PRICE_OUTLIER');
    return !(far > PRICE_OUTLIER_Z);
  });
}

/** The one to buy, then the closest matches. */
function bestFirst(products, chosen) {
  const others = products.filter((product) => product !== chosen)
    .sort((a, b) => b._matchScore - a._matchScore || a.unit_price_per_100 - b.unit_price_per_100);
  return [...(chosen ? [chosen] : []), ...others].slice(0, MOST_CHOICES);
}

/**
 * @param {object} ingredient - From addSearchTerms in utils/search-terms.js
 * @param {object} options
 * @param {object} [options.list] - The shop's saved products, from loadList in utils/product-list.js
 * @param {{ failures: number }} options.shop - Shared by every food in the plan: failed searches in a row
 * @param {number} [options.giveUpAt] - No new searches after this time
 * @returns {Promise<object>} The ingredient with allProducts, currentSelectionURL and source: 'discovery' or 'failed'
 */
async function findProduct(ingredient, { store, log, list = null, shop = { failures: 0 }, giveUpAt = Infinity }) {
  const name = ingredient.originalIngredient;
  const trace = createMatchTrace(name, ingredient);
  let products = [], best = 0, via = 'none', answers = 0, outOfTime = false;

  /** Goes through what a search or the list came up with. */
  const lookThrough = (rawProducts, type, query, attempt) => {
    let found = matchesIn(rawProducts, ingredient, attempt);
    // Without the shop's name a search finds all sorts, so only the fruit or veg itself counts there
    if (type === 'loose') found = found.filter((product) => product._matchScore >= STRONG);
    found = withoutOutliers(found, log, name);
    attempt.finalize(found.length > 0 ? 'success' : 'no_match', found.length);

    const known = new Set(products.map((product) => product.url));
    products = [...products, ...found.filter((product) => !known.has(product.url))];
    const top = Math.max(0, ...found.map((product) => product._matchScore));
    log(`[${name}] ${query}: ${found.length} of ${rawProducts.length} match (best ${top.toFixed(2)})`, found.length ? 'INFO' : 'WARN', 'MARKET_RUN');
    if (top > best) { best = top; via = type; }
  };

  let spare = null;
  if (list) {
    const query = `${store}'s saved products`;
    lookThrough(searchList(list, ingredient), 'list', query, trace.startAttempt('list', query));
    answers += 1;
    // Only near enough: better look in the shop, and come back to these if that finds nothing at all
    if (best < STRONG) { spare = products; products = []; best = 0; }
  }

  const searches = [['loose', ingredient.looseQuery], ['tight', ingredient.tightQuery], ['normal', ingredient.normalQuery], ['wide', ingredient.wideQuery]]
    .filter(([, query]) => query);
  for (const [type, query] of searches) {
    if (best >= STRONG || shop.failures >= SHOP_IS_DOWN) break;
    if (Date.now() > giveUpAt) { outOfTime = true; break; }
    const attempt = trace.startAttempt(type, query);
    const answer = await searchShop(store, query, log);
    if (!answer || answer.error) {
      log(`[${name}] Search failed: "${query}"`, 'WARN', 'MARKET_RUN', answer?.error);
      attempt.finalize('fetch_error', 0);
      shop.failures += 1;
      if (shop.failures === SHOP_IS_DOWN) log(`${store}'s search isn't answering. Finishing the plan without prices for the rest.`, 'CRITICAL', 'MARKET_RUN');
      continue;
    }
    shop.failures = 0;
    answers += 1;
    lookThrough(answer.results || [], type, `"${query}"`, attempt);
  }
  if (products.length === 0 && spare?.length > 0) { products = spare; via = 'list'; }

  const chosen = products.length > 0 ? chooseProduct(products, ingredient.totalGramsRequired) : null;
  if (chosen) trace.setSelection(chosen, 'discovery', via);
  else trace.setFailed(answers > 0 ? 'Nothing found that matches' : outOfTime ? 'Ran out of time' : `${store}'s search didn't answer`);
  log(`[${name}] ${chosen ? `Buying "${chosen.name}" ${chosen.size} $${chosen.price}` : 'Not found'}`, chosen ? 'INFO' : 'WARN', 'MARKET_RUN');

  return {
    ...ingredient,
    allProducts: bestFirst(products, chosen),
    currentSelectionURL: chosen?.url || NOT_FOUND_URL,
    source: chosen ? 'discovery' : 'failed',
    _matchTrace: trace.build(),
  };
}

module.exports = { findProduct, matchesIn, NOT_FOUND_URL, STRONG };
