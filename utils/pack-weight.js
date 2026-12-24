/**
 * utils/pack-weight.js
 * =====================
 * How much of a pack ends up in a meal: eggs without their shell, what's in a can without the water, and the stock that cubes make.
 * The app counts the same way: see eggWeight and usableGrams in web/src/helpers/packs.js
 */

'use strict';

const { stockFrom } = require('./stock');

const SHELL = 0.11; // of an egg's weight
const NOT_EGGS = /\b(?:whites?|yolks?|noodles?|mayo\w*|liquid|boiled|chocolate|easter|pasta|salad|scotch|replacer|custard|tarts?|powder)\b/i;
const DRAINED = 0.6; // of a can of beans, when its label doesn't say

/**
 * Grams of one egg from a carton, or null for anything else.
 * @param {{ name: string, size: string }} product
 * @param {number|null} grams - What the carton weighs
 */
function eggWeight({ name = '', size = '' }, grams) {
  const text = `${name} ${size}`, count = /\bdozen\b/i.test(text) ? 12 : Number(/\b(\d+)\s*(?:pack|pk|eggs?)\b/i.exec(text)?.[1] || 0);
  if (!/\beggs?\b/i.test(name) || NOT_EGGS.test(name) || !(grams > 0) || !(count >= 4)) return null;
  const each = grams * (1 - SHELL) / count;
  return each >= 30 && each <= 80 ? each : null;
}

/** Grams that can be used from a pack, or ml of stock. food: what the plan calls it. */
function usableGrams(product, grams, food) {
  if (eggWeight(product, grams)) return grams * (1 - SHELL);
  const stock = stockFrom(product, grams, food);
  if (stock) return stock;
  const { serving = '', servings = 0 } = product.label || {}, canned = /\b(?:canned|tinned|drained)\b/i.test(food || '');
  const held = servings * Number(/(\d+(?:\.\d+)?)\s*g\b/i.exec(serving)?.[1] || 0);
  if ((canned || /\bdrained\b/i.test(serving)) && held >= 0.4 * grams && held <= 0.85 * grams) return held;
  if (canned && !product.label && /\b(?:chick ?peas?|beans?|lentils?)\b/i.test(food) && !/\b(?:baked|refried)\b/i.test(food)) return grams * DRAINED;
  return grams;
}

module.exports = { eggWeight, usableGrams };
