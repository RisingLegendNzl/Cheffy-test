/**
 * utils/stock.js
 * ===============
 * Stock is sold in cartons, and as cubes, powder or jelly to make it with. A plan and its recipes always have the liquid, in ml. What
 * gets bought can be either, whichever is the better buy, so here's what one makes of the other.
 * The app counts the same way: see usableGrams in web/src/helpers/packs.js
 */

'use strict';

const MAKES = 50; // ml from a gram of cubes or powder: FSANZ counts 2g for 100ml, and so do the packs
const POT = 18;   // the jelly in a stock pot is mostly water: 28g makes half a litre
const CUP = 250;  // what one cube is for

const IS_STOCK = /\b(?:stock|broth|bouillon)\b/i;
const TO_MAKE_IT = /\b(?:stock|broth|bouillon)s?\W+(?:ultra)?(?:cubes?|powders?|granules|pots?|concentrate|sachets?)\b/i;

/**
 * Something to make stock with, as the stock itself: 5g of "chicken stock powder" is 250ml of "chicken stock". Null for anything else.
 * @returns {{ key: string, amount: number, unit: string }|null}
 */
function madeUp(key, amount, unit = 'g') {
  if (!TO_MAKE_IT.test(key)) return null;
  const name = key.replace(TO_MAKE_IT, 'stock').replace(/\s+/g, ' ').trim().toLowerCase();
  const ml = /^(?:g|grams?|ml)$/i.test(unit) ? amount * MAKES : amount * CUP;
  return { key: /^stock$/.test(name) ? 'vegetable stock' : name, amount: Math.round(ml), unit: 'ml' };
}

/** ml of stock a pack makes, or null when it isn't something to make stock with. food: what the plan calls it. */
function stockFrom({ name = '', size = '' }, grams, food) {
  if (!IS_STOCK.test(food || '') || TO_MAKE_IT.test(food) || !/\d\s*k?g\b/i.test(size)) return null;
  return grams * (/\bpots?\b/i.test(name) ? POT : MAKES);
}

module.exports = { madeUp, stockFrom };
