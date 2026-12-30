/**
 * utils/buy-food.js
 * ==================
 * Puts a food on the shopping list the way the app shows and saves it: with the product that was picked, its label, and the other
 * products that would do. For whole plans (api/plan/generate-full-plan.js) and for one food that takes another's place
 * (utils/make-swap.js).
 */

'use strict';

const { chooseFrom, NOT_FOUND_URL } = require('./find-product');
const { productIdIn } = require('./shop-api');
const { factsFor } = require('./product-facts');
const { eggWeight } = require('./pack-weight');
const { parseSize } = require('./product-checker');
const { termsFor } = require('./search-terms');
const { checkProduct } = require('./food-needs');

/** The number a shop has for a product, which its label is asked for with. The searches of before only have it in the link. */
const idAt = (store, shop, product) => product && (product.product_id || (shop && productIdIn(store, product.url)));

/**
 * Puts a food from the shop on the list and reads its label.
 * @param {object} food - From planMenu() in utils/plan-menu.js
 * @param {() => boolean} options.isOver - True once there's no time left for labels
 * @param {object} options.limits - What they can't have, from needsIn() in utils/food-needs.js
 */
async function buyFood(food, { store, shop, log, sendEvent, isOver, limits }) {
    const { key, name, found, search, product, table, atHome, amount, unit, usual, days, error, insteadOf } = food;
    const about = { originalIngredient: name, normalizedKey: key, category: search?.category || termsFor(name).category, stateHint: table.state === 'dry' ? 'dry' : 'as_pack' };
    let result = { ...about, allProducts: [], currentSelectionURL: NOT_FOUND_URL, source: atHome ? 'home' : error ? 'error' : 'failed', ...(error && { error }) };
    if (found) result = chooseFrom(found, { ...search, requested_total_g: amount, requested_unit: unit, totalGramsRequired: amount }, { store, log, pick: product });
    if (result._matchTrace) sendEvent('ingredient:match_trace', { key: name, trace: result._matchTrace });

    const { facts, label, missed } = await factsFor(product, { food: name, id: idAt(store, shop, product), table, shop, day: days[0], isOver, log });
    if (label !== undefined) product.label = label; // null for a product without one
    const { traces } = checkProduct({}, label, limits);
    if (traces.length > 0) product.traces = traces; // of what they're allergic to: ['peanuts']
    sendEvent('ingredient:label', { key, source: facts.source });
    return {
        result, product, facts, missed,
        eggGrams: product && eggWeight(product, product.pack_grams || parseSize(product.size)?.value),
        ...(atHome && { atHome }),
        ...(insteadOf && { insteadOf }), // a food the shop doesn't have
        ...(!product && !atHome && usual && { estimate: usual }), // what it usually costs, for the app to say so
        ...(!product && !atHome && !error && !(found?.answers > 0) && { noAnswer: true }), // the shop never said whether it has it
    };
}

/**
 * What the app shows and saves for a food. The searches and rules behind it are in the match trace.
 * @param {object} food - From listFoods, with the final amount
 * @param {object} table - Cheffy's own numbers for it, for products without a label
 */
function forApp({ result, product, missed, eggGrams, atHome, insteadOf, estimate, noAnswer }, food, table, store) {
    const { originalIngredient, normalizedKey, stateHint, category, allProducts, currentSelectionURL, source, error } = result;
    return {
        originalIngredient, normalizedKey, dayRefs: food.dayRefs, stateHint, category,
        requested_unit: food.requested_unit, requested_total_g: food.requested_total_g, totalGramsRequired: food.requested_total_g,
        source, ...(error ? { error } : {}),
        allProducts, currentSelectionURL,
        price: product?.price || 0,
        url: product?.url || NOT_FOUND_URL,
        store,
        packSize: product?.size || 'N/A',
        unitPrice: product?.unit_price_per_100 || 0,
        productName: product?.name || originalIngredient,
        facts: table,
        ...(eggGrams && { eggGrams }), // what one of the eggs weighs that the plan goes by
        ...(missed && { labelMissed: true }), // the app says so, and can still read it: see web/src/components/MissingLabels.jsx
        ...(atHome && { atHome }), // nothing to buy
        ...(insteadOf && { insteadOf }), // the food it takes the place of, for the app to say so
        ...(noAnswer && { noAnswer }),
        ...(estimate && { estimate }), // { price, size, pack_grams }: what it usually costs, when the shop didn't say
    };
}

module.exports = { idAt, buyFood, forApp };
