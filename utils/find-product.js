/**
 * utils/find-product.js
 * ======================
 * Finds what to buy for one food: looks for it, keeps the products that really are that food, and picks one.
 *
 * It looks in the food's own part of the shop first (utils/shop-places.js). Without that API, when it stops answering, or when it has few
 * calls left for the month, it does the searches Cheffy had before. Stores in New Zealand don't have those. What to search for and what a name has to say come from utils/search-terms.js.
 * Which of the matches to buy is decided in utils/product-checker.js, once it's known how much the plan needs.
 */

'use strict';

const { fetchPriceData } = require('../api/price-search.js');
const { fetchColesCatalogData } = require('./coles-catalog-client.js');
const { placesToLook } = require('./shop-places');
const { fullName, isSearchOnly } = require('./shop-api');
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

/**
 * One search the way Cheffy did before, as { results } or { error }. Coles has two APIs for it. When the first turns Cheffy
 * away or doesn't answer, the rest of the plan goes to the second. What was found earlier this week doesn't wait for its turn.
 */
async function plainSearch(store, query, log, before, inTurn) {
  if (store === 'Coles' && !before.noCatalog) {
    const { data } = await fetchColesCatalogData(store, query, 1, log, { inTurn });
    if (data && !data.error) return data;
    before.noCatalog = true;
    log('The first Coles search can\'t be used. Going on with the second.', 'WARN', 'MARKET_RUN');
  }
  const { data } = await fetchPriceData(store, query, 1, log, { inTurn });
  if (store !== 'Coles' || !data?.results) return data;
  // This one leaves the brand out of the name
  return { ...data, results: data.results.map((raw) => ({ ...raw, product_name: raw.product_name && fullName(raw.product_brand, raw.product_name) })) };
}

/** The usual check. What's sold out stays behind the rest. */
function checkProduct(raw, ...rest) {
  const result = runEnhancedChecklist(raw, ...rest);
  return result.pass && raw.behind ? { ...result, score: Math.max(0, result.score - 0.11 * raw.behind) } : result;
}

/** The products that are this food, each as the app shows it, with how well it matches in _matchScore. */
function matchesIn(rawProducts, ingredient, attempt) {
  return rawProducts.filter((raw) => raw?.product_name).map((raw) => {
    const { pass, score, plain } = tracedScoring(checkProduct, raw.known_as ? { ...raw, product_name: raw.known_as } : raw, ingredient, quiet, attempt);
    if (!pass) return null;
    const loose = looseTerms(raw, ingredient.originalIngredient, plain); // by the piece or by weight
    return {
      name: raw.product_name,
      brand: raw.product_brand,
      price: raw.current_price,
      size: raw.product_size,
      url: raw.url,
      barcode: raw.barcode,
      unit_price_per_100: unitPrice(raw.current_price, raw.product_size),
      ...(raw.pack_grams && { pack_grams: raw.pack_grams, unit_price_per_100: raw.current_price / raw.pack_grams * 100 }), // an "8 pack"
      ...loose,
      // Both are for a whole pack, so they say nothing about 100 g of it
      ...((loose?.price ?? raw.current_price) === raw.current_price && { ...(raw.was && { was: raw.was }), ...(raw.deal && { deal: raw.deal }) }),
      ...(raw.sold_at && { sold_at: raw.sold_at }), ...(raw.card && { card: true }), // whose price it is, and that it takes a membership card
      ...(raw.checked_at && { product_id: raw.id, checked_at: raw.checked_at }), // when that was its price: see utils/shop.js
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
 * Looks for a food until there's a good match. How much of it the plan needs doesn't matter yet, so this can start before
 * all the meals are known.
 *
 * @param {object} ingredient - From addSearchTerms in utils/search-terms.js
 * @param {object} options
 * @param {object|null} [options.shop] - From openShop in utils/shop.js
 * @param {{ failures: number, inTurn: function }} options.before - For the searches from before, shared by every food in the
 *   plan: how many failed in a row, and from inTurns() how many go on at once
 * @param {() => boolean} [options.isLate] - True once there's no time left for new searches
 * @returns {Promise<object>} What chooseFrom() needs: the matching products, and how they were found
 */
async function lookFor(ingredient, { store, log, shop = null, before, isLate = () => false }) {
  const name = ingredient.originalIngredient, day = ingredient.dayRefs?.[0];
  const trace = createMatchTrace(name, ingredient);
  let products = [], best = 0, via = 'none', answers = 0, outOfTime = false;

  /** Goes through what a search came up with. */
  const lookThrough = (rawProducts, type, query, attempt) => {
    let found = matchesIn(rawProducts, ingredient, attempt);
    // These come up with all sorts, so only the food itself counts there, not something that has it in its name
    if (type === 'loose' || type === 'shop') found = found.filter((product) => product._matchScore >= STRONG);
    found = withoutOutliers(found, log, name);
    attempt.finalize(found.length > 0 ? 'success' : 'no_match', found.length);

    const known = new Set(products.map((product) => product.url));
    products = [...products, ...found.filter((product) => !known.has(product.url))];
    const top = Math.max(0, ...found.map((product) => product._matchScore));
    log(`[${name}] ${query}: ${found.length} of ${rawProducts.length} match (best ${top.toFixed(2)})`, found.length ? 'INFO' : 'WARN', 'MARKET_RUN');
    if (top > best) { best = top; via = type; }
  };

  /** isNeeded: worth a call, also when there are few left */
  const lookInShop = async (isNeeded) => {
    for await (const { type, query, look } of shop ? placesToLook(shop, ingredient, { isNeeded }) : []) {
      if (best >= STRONG) break;
      if (isLate()) { outOfTime = true; break; }
      const attempt = trace.startAttempt(type, query);
      try {
        const found = await look();
        answers += 1;
        lookThrough(found, type, query, attempt);
      } catch (error) {
        attempt.finalize(error.kind === 'spared' ? 'not_asked' : 'fetch_error', 0);
        if (!shop.open) break; // it wasn't remembered either
        if (error.kind !== 'spared') log(`[${name}] No answer: ${query} (${error.message})`, 'WARN', 'MARKET_RUN');
      }
    }
  };
  await lookInShop(false);

  if (!isSearchOnly(store) && (!shop?.open || answers === 0 || (shop.isSparing && best < STRONG))) {
    /** One search. False if there's no point in going on. A food that was looked for once goes on before others begin. */
    const search = async (type, query, isFirst) => {
      const attempt = trace.startAttempt(type, query);
      let isOver = false;
      const answer = await plainSearch(store, query, log, before, (ask) => before.inTurn(async () => {
        if (isLate()) outOfTime = true;
        isOver = outOfTime || before.failures >= SHOP_IS_DOWN;
        return isOver ? { data: { error: { message: 'not asked' } } } : ask();
      }, isFirst ? day : 0));
      if (isOver) { attempt.finalize('fetch_error', 0); return false; }
      if (!answer || answer.error) {
        log(`[${name}] Search failed: "${query}"`, 'WARN', 'MARKET_RUN', answer?.error);
        attempt.finalize('fetch_error', 0);
        before.failures += 1;
        if (before.failures === SHOP_IS_DOWN) log(`${store}'s search isn't answering. Finishing the plan without prices for the rest.`, 'CRITICAL', 'MARKET_RUN');
        return true;
      }
      before.failures = 0;
      answers += 1;
      lookThrough(answer.results || [], type, `"${query}"`, attempt);
      return true;
    };
    const searches = [['loose', ingredient.looseQuery], ['tight', ingredient.tightQuery], ['normal', ingredient.normalQuery], ['wide', ingredient.wideQuery]]
      .filter(([, query]) => query);
    for (const [type, query] of searches) {
      if (best >= STRONG || !(await search(type, query, query === searches[0][1]))) break;
    }
  }
  if (shop?.open && shop.isSparing && products.length === 0) await lookInShop(true);
  return { products, via, trace, record: trace.build(), answers, outOfTime }; // built here, so it says how long looking took
}

/**
 * Picks what to buy from what lookFor() found, for as much as the plan needs.
 * @param {object} ingredient - The same food, with the amount in totalGramsRequired
 * @param {object} [options.pick] - The product, when that's been decided
 * @returns {object} The ingredient with allProducts, currentSelectionURL and source: 'discovery' or 'failed'
 */
function chooseFrom({ products, via, trace, record, answers, outOfTime }, ingredient, { store, log, pick }) {
  const name = ingredient.originalIngredient;
  const chosen = pick || (products.length > 0 ? chooseProduct(products, ingredient.totalGramsRequired, name) : null);
  if (chosen) trace.setSelection(chosen, 'discovery', via);
  else trace.setFailed(answers > 0 ? 'Nothing found that matches' : outOfTime ? 'Ran out of time' : `${store}'s search didn't answer`);
  log(`[${name}] ${chosen ? `Buying "${chosen.name}" ${chosen.size} $${chosen.price}` : 'Not found'}`, chosen ? 'INFO' : 'WARN', 'MARKET_RUN');

  return {
    ...ingredient,
    allProducts: bestFirst(products, chosen),
    currentSelectionURL: chosen?.url || NOT_FOUND_URL,
    source: chosen ? 'discovery' : 'failed',
    _matchTrace: record,
  };
}

module.exports = { lookFor, chooseFrom, matchesIn, NOT_FOUND_URL, STRONG };
