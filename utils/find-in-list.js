/**
 * utils/find-in-list.js
 * ======================
 * Looks for a food in a shop's saved product list (utils/product-list.js), the way a search at the shop would: it gives
 * back what might be that food. utils/find-product.js then checks and chooses, the same as for a search.
 */

'use strict';

const { hasRequiredWords } = require('./product-checker');

const MOST = 300;

// Where a food is, by its kind (see utils/search-terms.js). Its name can be the same elsewhere: "Edgell Beetroot Sliced"
// is in the pantry and comes in a tin, while beetroot is with the fruit and veg.
const PANTRY = /^(?:pantry|international|health|snacks)/i;
const PLACES = {
  fruit: /^fruit/i,
  veg: /^fruit/i,
  meat: /^(?:poultry|meat)/i,
  seafood: /^(?:poultry|meat)/i,
  deli: /^(?:deli|dairy|poultry|meat|pantry)/i,
  dairy: /^(?:dairy|deli|pantry)/i, // almond milk is on both sides
  bakery: /^(?:bakery|international)/i,
  frozen: /^freezer/i,
  grain: PANTRY, nut: PANTRY, spice: PANTRY, pantry: PANTRY, snack: PANTRY,
  health: /^health/i,
  drink: /^(?:drinks|pantry)/i,
};

/**
 * @param {{ products: object[] }} list - From loadList in utils/product-list.js
 * @param {object} ingredient - From addSearchTerms in utils/search-terms.js
 * @returns {object[]} In the shape a search answers with. behind: 1 for what's in another part of the shop, or sold out
 *   when it was last checked, and 2 for both. It then stays behind the others.
 */
function searchList(list, ingredient) {
  const place = PLACES[ingredient._kind];
  return list.products.filter((product) => hasRequiredWords(product.words, ingredient)).map((product) => ({
    product_name: product.name,
    product_brand: product.brand,
    current_price: product.price,
    product_size: product.size,
    pack_grams: product.grams || undefined,
    url: product.url,
    barcode: product.barcode || null,
    checked_at: product.checkedAt,
    behind: (place && !place.test(product.path[0]) ? 1 : 0) + (product.sold ? 0 : 1),
  })).sort((a, b) => a.behind - b.behind).slice(0, MOST);
}

module.exports = { searchList };
