/**
 * utils/price-steps.js
 * =====================
 * What more and more of a food costs. What counts is the total at the checkout, so foods are bought by the pack: using up a pack that's
 * paid for is free, and one gram more takes another.
 */

'use strict';

const { costOf: priceOf, parseSize } = require('./product-checker');
const { usableGrams } = require('./pack-weight');

const NO_LINK = '#'; // as in utils/find-product.js
const MOST_PACKS = 20;
const cents = (value) => Math.round(value * 100) / 100;

/**
 * What more and more of a food costs in whole packs, the fewest dollars first. Only of the products that are the food itself:
 * the ones chooseProduct() in utils/product-checker.js picks from.
 * @param {object[]} products - From lookFor() in utils/find-product.js
 * @param {string} food - What the plan calls it
 * @param {number} most - The most the plan could use, in grams or ml
 * @returns {{ upTo: number, cost: number, product: object, units: number }[]} upTo: how much of the food that gives
 */
function priceSteps(products, food, most) {
  const best = Math.max(...products.map((product) => product._matchScore ?? 0)), ways = [];
  for (const product of products.filter(({ price, _matchScore }) => price > 0 && best - (_matchScore ?? 0) <= 0.1 + 1e-9)) {
    const pack = product.pack_grams || parseSize(product.size)?.value, holds = pack ? usableGrams(product, pack, food) : Infinity;
    const spare = product.size === 'each' ? 0.25 : 0.01; // as in packsToBuy()
    for (let units = 1; units <= MOST_PACKS; units += 1) {
      ways.push({ upTo: holds * (units + spare), cost: cents(priceOf(product, units)), product, units });
      if (holds * units >= most) break;
    }
  }
  ways.sort((a, b) => a.cost - b.cost || b.upTo - a.upTo);
  return ways.reduce((steps, way) => (steps.length === 0 || way.upTo > steps.at(-1).upTo ? [...steps, way] : steps), []);
}

/** The same for what a food usually costs, without a product. usual: from usualPack() in utils/usual-prices.js */
const usualSteps = (usual, food, most) => priceSteps([{ name: food, url: NO_LINK, _matchScore: 1, ...usual }], food, most).map((step) => ({ ...step, product: null }));

/** What an amount takes of a food: one of its steps, or the last one when that isn't enough. */
const stepFor = (steps, amount) => steps.find(({ upTo }) => upTo >= amount - 1e-6) || steps.at(-1);

/** What an amount of a food costs in whole packs. More than all of its steps is that much more. */
function costOf(steps, amount) {
  if (!(amount > 0) || steps.length === 0) return 0;
  for (let i = 0; i < steps.length; i += 1) if (steps[i].upTo >= amount - 1e-6) return steps[i].cost; // this is asked millions of times
  const { cost, upTo } = steps.at(-1);
  return cost * amount / upTo;
}

module.exports = { priceSteps, usualSteps, stepFor, costOf };
