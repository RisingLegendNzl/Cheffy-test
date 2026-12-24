/**
 * utils/swaps.js
 * ===============
 * Better products for some of the foods in the shop. For the larger budgets there's money left once every food has its
 * cheapest product. The AI says which ones are worth it (SWAPPER in utils/plan-prompts.js), and here that's kept to what
 * there is to spend.
 */

'use strict';

const { packsToBuy, costOf } = require('./product-checker');

const MOST_OPTIONS = 6;
const TOO_DEAR = 4, AND_MORE = 5; // times what it costs now, plus so many dollars
const LONGEST_WHY = 90;

const cents = (value) => Math.round(value * 100) / 100;

/**
 * What there is to choose from.
 * @param {object[]} shop - [{ key, name, unit, amount, products: everything that was found, product: the one picked, cost }]
 * @returns {object[]} Only foods with other products of the same kind: [{ key, name, needed, now, cost, options: [{ product, extra }] }].
 *   extra: dollars it adds to the bill.
 */
function offersFor(shop) {
  return shop.filter(({ product }) => product).map(({ key, name, unit, amount, products, product: now, cost }) => {
    const best = Math.max(...products.map(({ _matchScore }) => _matchScore ?? 0));
    const options = products.filter((product) => product.url !== now.url && product.price > 0 && best - (product._matchScore ?? 0) <= 0.1 + 1e-9)
      .map((product) => ({ product, extra: cents(costOf(product, packsToBuy(product, amount, name)) - cost) }))
      .filter(({ extra }) => cost + extra <= cost * TOO_DEAR + AND_MORE)
      .sort((a, b) => a.extra - b.extra).slice(0, MOST_OPTIONS);
    return { key, name, needed: `${Math.round(amount)}${unit}`, now, cost, options };
  }).filter(({ options }) => options.length > 0);
}

/**
 * The swaps from the AI's answer that there's money for, in its order.
 * @param {object} answer - { swaps: [{ food, option, why }] }, by their numbers in offers, from 1
 * @param {object[]} offers - From offersFor()
 * @param {number} room - Dollars to spend
 * @returns {{ key: string, name: string, product: object, instead: object, extra: number, why: string }[]}
 */
function chosenSwaps(answer, offers, room) {
  const swaps = [];
  let left = room;
  for (const { food, option, why } of (Array.isArray(answer?.swaps) ? answer.swaps : []).filter(Boolean)) {
    const offer = offers[Number(food) - 1], chosen = offer?.options[Number(option) - 1];
    if (!chosen || chosen.extra > left || swaps.some(({ key }) => key === offer.key)) continue;
    left -= chosen.extra;
    swaps.push({ key: offer.key, name: offer.name, product: chosen.product, instead: offer.now, extra: chosen.extra, why: typeof why === 'string' ? why.trim().replace(/\.$/, '').slice(0, LONGEST_WHY) : '' });
  }
  return swaps;
}

module.exports = { offersFor, chosenSwaps };
