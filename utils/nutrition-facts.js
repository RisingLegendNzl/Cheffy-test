/**
 * utils/nutrition-facts.js
 * =========================
 * What a food comes to per 100g or 100ml, for working out portions. That's on the label of the product that was picked
 * (utils/nutrition-label.js). Without a label that can be used, it comes from Cheffy's own table (api/nutrition-search.js).
 *
 * Facts: {
 *   source    'label', 'table', or 'estimate' for a food that isn't in the table
 *   per       'g' or 'ml'
 *   state     'cooked' when the numbers are for the food as it's eaten. Otherwise they're for what's bought.
 *   density   grams in a ml
 *   kcal, protein, fat, carbs, and fibre when it's known
 * }
 * The app works a meal out again when another product is picked: see web/src/helpers/nutrition.js, which has to count the
 * same way as amountOf() here.
 */

'use strict';

const { lookupIngredientNutrition } = require('../api/nutrition-search.js');
const { toAsSold, normalizeToGramsOrMl } = require('./transforms.js');
const { numbersOn } = require('./nutrition-label');

const quiet = () => {};

// Grams in a ml, for when an amount is in one and the numbers are per 100 of the other. The first that fits.
const DENSITIES = [
  [/\boils?\b/, 0.92], [/\bhoney\b/, 1.42], [/\b(?:syrup|molasses)\b/, 1.35], [/\b(?:peanut|almond|cashew|nut) butter\b|\btahini\b/, 1.08],
  [/\b(?:powder|flour|cocoa|cacao|oats?|breadcrumbs)\b/, 0.5], [/\b(?:milk|buttermilk|kefir)\b/, 1.03], [/\byogh?urt\b/, 1.05],
  [/\b(?:soy|fish|oyster|hoisin) sauce\b|\btamari\b/, 1.17], [/\b(?:sauce|passata|salsa|puree|paste)\b/, 1.08], [/\bjuice\b/, 1.04],
];

/** What Cheffy's own table says about a food. There's always an answer, if only a rough one. */
async function tableFacts(food, log = quiet) {
  const found = await lookupIngredientNutrition(food, log), name = String(food).toLowerCase().replace(/_/g, ' ');
  const number = (value) => (Number(value) > 0 ? Number(value) : 0);
  const protein = number(found.protein), fat = number(found.fat), carbs = number(found.carbs);
  return {
    source: found.source === 'FALLBACK' ? 'estimate' : 'table',
    per: 'g',
    state: found.state === 'cooked' ? 'cooked' : found.state === 'dry' ? 'dry' : 'as_sold',
    density: Number(found.density) || DENSITIES.find(([pattern]) => pattern.test(name))?.[1] || 1,
    kcal: 4 * protein + 9 * fat + 4 * carbs,
    protein, fat, carbs,
    ...(found.fiber >= 0 && found.source !== 'FALLBACK' && { fibre: Number(found.fiber) }),
  };
}

const READY = /\b(?:cooked|roast(?:ed)?|smoked|bbq|barbecued?|rotisserie|microwave|steamed|heat (?:&|and) (?:eat|serve))\b/i;

/**
 * Can a food be worked out from this label?
 * @param {object|null} label
 * @param {object} table - What tableFacts() says about the food
 * @param {string} product - Its name
 * @returns {{ facts: object }|{ why: string }} why not:
 *   'none'     there are no numbers on it
 *   'numbers'  they don't add up
 *   'cooked'   it's for the food once it's cooked, while the plan weighs it dry
 *   'unlike'   it's nothing like this food: stock powder for a cup of stock
 */
function readFacts(label, table, product = '') {
  if (!label?.nutrients?.length) return { why: 'none' };
  const numbers = numbersOn(label);
  if (!numbers) return { why: 'numbers' };
  if (table.source === 'table') {
    if (table.state === 'dry' && numbers.kcal < 0.6 * table.kcal) return { why: 'cooked' };
    if (Math.abs(numbers.kcal - table.kcal) > 60 && (numbers.kcal > 2.5 * table.kcal || numbers.kcal < 0.3 * table.kcal)) return { why: 'unlike' };
  }
  return { facts: { source: 'label', per: label.per, state: table.state === 'cooked' || READY.test(product) ? 'cooked' : 'as_sold', density: table.density, ...numbers } };
}

/** A label with whether it's used, for the app. Null stays null. */
function labelForApp(label, table, product) {
  if (!label) return null;
  const { facts, why } = readFacts(label, table, product);
  return facts ? { ...label, used: true, state: facts.state } : { ...label, used: false, why };
}

/** An item's weight as it's eaten and as it's bought, in the g or ml it's listed in. */
function weightsOf(item) {
  const { value, unit } = normalizeToGramsOrMl(item, quiet);
  return { eaten: value, bought: toAsSold(item, value, quiet).grams_as_sold, measure: unit };
}

/** How much of an item there is, in what its facts are per 100 of. */
function amountOf(item, facts) {
  const { eaten, bought, measure } = weightsOf(item), amount = facts.state === 'cooked' ? eaten : bought;
  if (measure === facts.per) return amount;
  return facts.per === 'ml' ? amount / facts.density : amount * facts.density;
}

/** What an item comes to. Oil is counted once, as its own item: it used to be added again to whatever was fried in it. */
function macrosOf(item, facts) {
  const grams = facts ? amountOf(item, facts) : 0;
  if (!(grams > 0)) return { p: 0, f: 0, c: 0, kcal: 0, grams: 0 };
  return { p: facts.protein * grams / 100, f: facts.fat * grams / 100, c: facts.carbs * grams / 100, kcal: facts.kcal * grams / 100, grams };
}

module.exports = { tableFacts, readFacts, labelForApp, weightsOf, macrosOf };
