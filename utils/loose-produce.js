/**
 * utils/loose-produce.js
 * =======================
 * Fruit and veg sold loose, which the shop's search and labels make hard to buy for:
 *
 * 1. It has no brand. "Woolworths bananas" only finds Woolworths-brand banana loaf and chips, while the
 *    real ones are listed as "Cavendish Bananas". These get a search of their own.
 * 2. It's sold "each", so how many to buy depends on what one weighs.
 * 3. Some of it is priced per kilo but labelled with the step it's sold in: 12.50, "per 200g". So are fish and
 *    meat from the counter.
 * 4. A pack of meat that weighs "1.5kg - 2.2kg" is labelled with the price of the heaviest.
 * 5. Coles sells it by the piece, with what one weighs, peel and all: 0.77, "approx. 170g".
 */

'use strict';

const { cleanIngredientName } = require('./ingredient-query-cleaner');

// name:   the ingredient after cleaning (see produceFor).
// each:   grams you can eat from an average one, without peel, stone or core. Left out if it isn't sold by the piece.
// bunch:  grams in a bunch, for what's sold both ways.
// search: finds it at Woolworths, without the shop's name. Set only where that was tried and brings up the real thing.
const PRODUCE = [
  // Fruit
  { name: /^(cavendish )?bananas?$/, each: 120, search: 'cavendish bananas' },
  { name: /^(pink lady )?apples?$/, each: 165, search: 'pink lady apples' },
  { name: /^(red|green|granny smith|royal gala|gala|fuji|jazz) apples?$/, each: 165 },
  { name: /^(navel )?oranges?$/, each: 175, search: 'navel oranges' },
  { name: /^(hass |shepard )?avocado(e?s)?$/, each: 150, search: 'hass avocado' },
  { name: /^limes?$/, each: 60, search: 'limes' },
  { name: /^lemons?$/, each: 90 },
  { name: /^mandarins?$/, each: 75 },
  { name: /^pears?$/, each: 160 },
  { name: /^(yellow |white )?(peach(es)?|nectarines?)$/, each: 140 },
  { name: /^plums?$/, each: 80 },
  { name: /^apricots?$/, each: 45 },
  { name: /^mango(e?s)?$/, each: 230 },
  { name: /^(green |gold )?kiwi( ?fruits?|s)?$/, each: 75 },
  { name: /^grapefruits?$/, each: 230 },
  { name: /^pineapples?$/, each: 800 },
  { name: /^(rockmelon|cantaloupe|honeydew)s?( melons?)?$/, each: 800 },
  // Vegetables
  { name: /^(truss )?tomato(es)?$/, each: 115, search: 'truss tomatoes' },
  { name: /^(field|roma|gourmet) tomato(es)?$/, each: 115 },
  { name: /^brown onions?$/, each: 150, search: 'brown onion' },
  { name: /^(red|white) onions?$/, each: 150 },
  { name: /^(red )?capsicums?$/, each: 200, search: 'red capsicum' },
  { name: /^(green|yellow|orange) capsicums?$/, each: 200 },
  { name: /^(green )?zucchinis?$/, each: 190, search: 'zucchini' },
  { name: /^(lebanese |continental )?cucumbers?$/, each: 140, search: 'cucumber' },
  { name: /^carrots?$/, each: 130, bunch: 300, search: 'carrots' },
  { name: /^broccoli$/, each: 300, search: 'broccoli' },
  { name: /^cauliflowers?$/, each: 700, search: 'cauliflower' },
  { name: /^(broccoli|cauliflower) (florets?|heads?)$/, each: 300 },
  { name: /^(iceberg )?lettuces?$/, each: 500, search: 'iceberg lettuce' },
  { name: /^(baby )?cos( lettuces?)?$/, each: 300 },
  { name: /^(cup )?mushrooms?$/, search: 'mushrooms' },
  { name: /^(washed |brushed |white )?potato(es)?$/, each: 180 },
  { name: /^(gold )?sweet potato(es)?$/, each: 350 },
  { name: /^garlic( bulbs?| cloves?)?$/, each: 45 }, // one is a bulb
  { name: /^ginger( root)?$/, search: 'fresh ginger' },
  { name: /^eggplants?$/, each: 350 },
  { name: /^(green |red |savoy )?cabbages?$/, each: 900 },
  { name: /^celery( stalks?| sticks?)?$/, each: 450 },
  { name: /^(sweet ?)?corn( cobs?| on the cob)?$/, each: 100 },
  { name: /^beetroots?$/, each: 120, bunch: 300 },
  { name: /^leeks?$/, each: 150 },
  // One of these is a bunch
  { name: /^spring onions?$/, each: 100, search: 'spring onions' },
  { name: /^asparagus( spears?)?$/, each: 150 },
  { name: /^broccolini$/, each: 175 },
  { name: /^kale$/, each: 200 },
];

// Said of an ingredient without changing what to buy. "Diced tomatoes" stays as it is: that's a tin.
const PREPARATION = /\b(fresh|raw|ripe|whole|loose|medium|large|small|peeled|sliced|cubed|grated|shredded|(diced|chopped)(?! tomato))\b/g;

function produceFor(ingredient) {
  const name = cleanIngredientName(String(ingredient || '')).toLowerCase()
    .replace(/[_,()]+/g, ' ').replace(PREPARATION, ' ').replace(/\s+/g, ' ').trim();
  return PRODUCE.find(item => item.name.test(name)) || null;
}

/** The search that finds an ingredient sold loose, or null if the usual ones do. */
function looseSearch(ingredient, store) {
  return (store === 'Woolworths' && produceFor(ingredient)?.search) || null;
}

/** Grams you can eat from one of a product. Its name can say that it's smaller or larger than most. */
function gramsEach(item, productName) {
  const name = String(productName || '').toLowerCase();
  if (item.bunch && /\bbunch\b/.test(name)) return item.bunch;
  if (/\b(continental|telegraph)\b/.test(name)) return 320; // the long cucumbers
  if (/\bquarter\b/.test(name)) return item.each / 4;
  return /\b(half|mini|baby|hearts?)\b/.test(name) ? item.each / 2 : item.each;
}

/** How many are in "each", "1EA", "Bunch" or "5 pack". 0 for a size with a weight. */
function piecesIn(size) {
  if (/^(1\s*)?(each|ea|bunch)$/i.test(size)) return 1;
  return Number(/^(\d+)\s*(?:pack|pk|pieces?)$/i.exec(size)?.[1] || 0);
}

/**
 * The price, size and weight of a product sold loose, to use in place of what the label says.
 *
 * @param {object} product - Store API product { product_name, current_price, product_size }
 * @param {string} ingredient
 * @param {boolean} plain - The product is the ingredient itself. A 5 pack of banana bread isn't 5 bananas.
 * @returns {{ price: number, size: string, pack_grams: number, unit_price_per_100: number }|null}
 *   Null for an ordinary pack. pack_grams is an estimate for anything sold by the piece, and halfway for a pack that
 *   can weigh more or less. by_weight: the till has the last word on the price.
 */
function looseTerms(product, ingredient, plain) {
  const price = Number(product.current_price), size = String(product.product_size || '').trim();
  if (!(price > 0)) return null;

  const perKilo = /^per\s*(\d+(?:\.\d+)?)?\s*(kg|g)$/i.exec(size);
  if (perKilo) {
    const step = perKilo[1] ? Number(perKilo[1]) * (/^kg$/i.test(perKilo[2]) ? 1000 : 1) : 100;
    return { price: Math.round(price * step / 10) / 100, size: `${step}g`, pack_grams: step, unit_price_per_100: price / 10, by_weight: true };
  }

  const range = /^(\d+(?:\.\d+)?)\s*(kg|g)\s*(?:-|–|to)\s*(\d+(?:\.\d+)?)\s*(kg|g)$/i.exec(size);
  if (range) {
    const grams = (value, unit) => Number(value) * (/^kg$/i.test(unit) ? 1000 : 1);
    const least = grams(range[1], range[2]), most = grams(range[3], range[4]), usual = (least + most) / 2;
    if (most > least) return { price: Math.round(price * usual / most * 100) / 100, size, pack_grams: usual, unit_price_per_100: price / most * 100, by_weight: true };
  }

  const item = plain ? produceFor(ingredient) : null;
  const one = /^approx\.?\s*(\d+(?:\.\d+)?)\s*(kg|g)(?: each)?$/i.exec(size), weighs = one ? Number(one[1]) * (/^kg$/i.test(one[2]) ? 1000 : 1) : 0;
  const pieces = item?.each && weighs > 0 && weighs <= 2.5 * item.each ? 1 : piecesIn(size);
  if (!item?.each || pieces === 0) return null;
  const grams = Math.round(pieces * gramsEach(item, product.product_name));
  return { price, size: pieces === 1 ? 'each' : size, pack_grams: grams, unit_price_per_100: price / grams * 100, ...(one && { by_weight: true }) };
}

// Has the word in its name, but isn't something to eat, or not the fruit or veg itself
const NOT_PRODUCE = /\b(seeds?|seedlings?|banana boat|sunscreen|spf ?\d*|saver(?! pack)|slicer|animated|plush|games?|magazine|hat|christmas|crumb|spring gully)\b/i;

/** True for a product that only shares its name with a fruit or veg: seeds to plant, sunscreen, soft drink. */
function isLookalike(product, ingredient) {
  if (!produceFor(ingredient)) return false;
  const size = String(product.product_size || product.size || '');
  return NOT_PRODUCE.test(product.product_name || product.name || '') || /\d\s*m?l\b/i.test(size) || piecesIn(size) > 20;
}

module.exports = { looseSearch, looseTerms, isLookalike, produceFor };
