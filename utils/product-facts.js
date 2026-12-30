/**
 * utils/product-facts.js
 * =======================
 * What the product that was picked for a food comes to: by its label, or by Cheffy's own table when there's none to use.
 * The shop's API can stop answering for a while. Then a label is asked for again once it's back, and if that doesn't work
 * out, the plan says so: the food's numbers can be well off without it.
 */

'use strict';

const { readFacts, labelForApp } = require('./nutrition-facts');

const MOST_TRIES = 3; // the shop can stop answering in the middle of the second

/**
 * @param {object|undefined} product - The one that was picked. None when the shop doesn't have the food.
 * @param {object} options
 * @param {string} options.food - What the plan calls it
 * @param {number|null} options.id - The shop's number for the product
 * @param {object} options.table - Cheffy's own numbers for the food, from tableFacts()
 * @param {object|null} options.shop - From openShop()
 * @param {number} [options.day] - The first day it's for
 * @param {() => boolean} options.isOver - True once there's no time left for labels
 * @returns {Promise<{ facts: object, label: object|null|undefined, missed: boolean }>} label: null when the product has
 *   none, undefined when that isn't known. missed: it couldn't be read, though the shop may well have one.
 */
async function factsFor(product, { food, id, table, shop, day = 0, isOver, log }) {
  if (product && shop?.hasLabels === false) return { facts: table, label: null, missed: false }; // there's none to read in New Zealand
  if (!product || !id || !shop) return { facts: table, label: undefined, missed: false };
  for (let tries = 1; ; tries += 1) {
    try {
      if (isOver()) throw new Error('no time left');
      const label = await shop.label({ id, size: product.size }, day), read = readFacts(label, table, product.name);
      log(`[${food}] ${read.facts ? 'Nutrition from the label' : `Nutrition from Cheffy's table (label: ${read.why})`}`, 'INFO', 'NUTRITION');
      return { facts: read.facts || table, label: labelForApp(label, table, product.name), missed: false };
    } catch (error) {
      if (tries < MOST_TRIES && !isOver() && await shop.back()) continue;
      const missed = shop.problem?.kind !== 'refused'; // without a subscription there are no labels at all
      if (missed) log(`[${food}] The label couldn't be read, so this food has Cheffy's own numbers: ${error.message}`, 'WARN', 'NUTRITION');
      return { facts: table, label: undefined, missed };
    }
  }
}

module.exports = { factsFor };
