/**
 * utils/nutrition-facts.js
 * =========================
 * What a food comes to per 100g or 100ml, for working out portions. That's on the label of the product that was picked
 * (utils/nutrition-label.js). Without a label that can be used, it comes from Cheffy's own table (api/nutrition-search.js).
 *
 * Facts: {
 *   source    'label', 'table', or 'missing' for a food without a label that isn't in the table. That one counts for nothing,
 *             and the app says so. Cheffy never estimates: plans from before 24 December 2026 can still have an 'estimate'.
 *   per       'g' or 'ml'
 *   state     'cooked' when the numbers are for the food as it's eaten. Otherwise they're for what's bought.
 *   density   grams in a ml
 *   kcal, protein, fat, carbs without the fibre, and fibre when it's known
 *   micros    vitamins and minerals in Cheffy's own table, for putting meals together: see utils/nutrients.js. Not in plans from
 *             before 25 December 2026.
 *   nutrients all of FSANZ's vitamins and minerals per 100g, for the app to show. Null when it has none, and not in older plans.
 * }
 * The app works a meal out again when another product is picked: see web/src/helpers/nutrition.js, which has to count the
 * same way as amountOf() here.
 */

'use strict';

const { lookupIngredientNutrition } = require('../api/nutrition-search.js');
const { toAsSold, normalizeToGramsOrMl } = require('./transforms.js');
const { numbersOn, madeUpFrom } = require('./nutrition-label');
const { nutrientsOf, listedFor } = require('./nutrients');

const quiet = () => {};

// Grams in a ml, for when an amount is in one and the numbers are per 100 of the other. The first that fits.
const DENSITIES = [
  [/\boils?\b/, 0.92], [/\bhoney\b/, 1.42], [/\b(?:syrup|molasses)\b/, 1.35], [/\b(?:peanut|almond|cashew|nut) butter\b|\btahini\b/, 1.08],
  [/\b(?:powder|flour|cocoa|cacao|oats?|breadcrumbs)\b/, 0.5], [/\b(?:milk|buttermilk|kefir)\b/, 1.03], [/\byogh?urt\b/, 1.05],
  [/\b(?:soy|fish|oyster|hoisin) sauce\b|\btamari\b/, 1.17], [/\b(?:sauce|passata|salsa|puree|paste)\b/, 1.08], [/\bjuice\b/, 1.04],
];

const LIQUID = /\b(?:stock|broth|milk|juice|soup|gravy|coffee|tea|cordial|water)\b(?! (?:powder|cubes?|chocolate|biscuits?))/;

// Labels and FSANZ's numbers have carbohydrate without the fibre in it, and so do the British. The American ones don't.
const FIBRE_APART = /^(?:label|fsanz|cofid)$/i;

/** What Cheffy's own table says about a food, or 'missing' when it isn't in there. */
async function tableFacts(food, log = quiet) {
  const found = await lookupIngredientNutrition(food, log), name = String(food).toLowerCase().replace(/_/g, ' ');
  const number = (value) => (Number(value) > 0 ? Number(value) : 0);
  const missing = found.status !== 'found';
  const [protein, fat, listed, fibre] = missing ? [0, 0, 0, 0] : [found.protein, found.fat, found.carbs, found.fiber].map(number);
  const carbs = FIBRE_APART.test(found.originalSource) ? listed : Math.max(0, Number((listed - fibre).toFixed(2)));
  return {
    source: missing ? 'missing' : 'table',
    per: 'g',
    state: found.state === 'cooked' ? 'cooked' : found.state === 'dry' ? 'dry' : 'as_sold',
    ...(LIQUID.test(name) && { liquid: true }),
    density: Number(found.density) || DENSITIES.find(([pattern]) => pattern.test(name))?.[1] || 1,
    // As listed: the usual 4, 9 and 4 are too much for vegetables, and leave out the fibre
    kcal: missing ? 0 : number(found.calories) || 4 * protein + 9 * fat + 4 * carbs + 2 * fibre,
    protein, fat, carbs,
    ...(!missing && found.fiber >= 0 && { fibre: Number(found.fiber) }),
    micros: nutrientsOf(name, found),
    nutrients: missing ? null : listedFor(name, found),
  };
}

const READY = /\b(?:cooked|roast(?:ed)?|smoked|bbq|barbecued?|rotisserie|microwave|steamed|heat (?:&|and) (?:eat|serve))\b/i;

// Noodles and rice that are sold soft. Their label is for what's in the pack.
const SOFT = /\b(?:hokkien|singapore|microwave|ready to eat|heat (?:&|and) (?:eat|serve))\b/i;

const STRONG = /\b(?:powder(?:ed)?|cubes?|concentrated?|condensed|dehydrated|dried|granules|paste)\b/i;

/**
 * What to multiply a label's numbers by when they aren't for the food the way the plan weighs it. The difference is only
 * water, so the label still counts: a shake is powder and water, and cooked pasta is dry pasta and water.
 * @returns {{ times: number, per?: string, how: string, grams?: number }|null} how:
 *   'mixed'   the label is for the food made up with water, and the plan weighs what's in the pack
 *   'cooked'  the label is for the food once it's cooked, and the plan weighs it dry
 *   'dry'     the other way around
 *   'strong'  the label is for stock powder, and the plan has a cup of stock
 */
function waterBetween(label, numbers, table, product) {
  const made = madeUpFrom(label);
  if (made) return { times: made.times, per: 'g', how: label.per === 'ml' ? 'mixed' : 'cooked', grams: made.grams };
  // The label doesn't say how much water there is. What's in the food stays the same, so its energy shows that.
  if (!(numbers.kcal > 0 && table.kcal > 0)) return null;
  const times = table.kcal / numbers.kcal, known = table.source === 'table';
  if (known && table.state === 'dry' && !SOFT.test(product) && times > 1.65 && times < 4.5) return { times, how: 'cooked' };
  if (known && label.per === 'ml' && !table.liquid && STRONG.test(product) && times > 2.5) return { times, per: 'g', how: 'mixed' };
  if (known && table.state === 'cooked' && !READY.test(product) && times < 0.6) return { times, how: 'dry' };
  if (table.liquid && times < 0.4 && numbers.kcal - table.kcal > 60 && (label.per === 'g' || STRONG.test(product))) return { times, how: 'strong' };
  return null;
}

/**
 * What a food comes to by its label. A label that's right is always used, also when it says something else than Cheffy's
 * table: it's for the very product that's bought.
 * @param {object|null} label
 * @param {object} table - What tableFacts() says about the food
 * @param {string} product - Its name
 * @returns {{ facts: object, water: object|null }|{ why: string }} water: see waterBetween(). why not:
 *   'none'     there are no numbers on it
 *   'numbers'  they don't add up
 *   'mixed'    they include the milk it's made with
 */
function readFacts(label, table, product = '') {
  if (!label?.nutrients?.length) return { why: 'none' };
  const numbers = numbersOn(label);
  if (!numbers) return { why: 'numbers' };
  if (madeUpFrom(label)?.withFood) return { why: 'mixed' };
  const water = waterBetween(label, numbers, table, product), times = water?.times || 1;
  const counted = Object.fromEntries(Object.entries(numbers).map(([kind, value]) => [kind, value * times]));
  if (counted.protein + counted.fat + counted.carbs > 106) return { why: 'numbers' };
  const state = table.state === 'cooked' || (!water && READY.test(product)) ? 'cooked' : 'as_sold';
  return { facts: { source: 'label', per: water?.per || label.per, state, density: table.density, ...counted }, water };
}

/**
 * A label with whether it's used, for the app. Null stays null. It stays the way it's printed: times, by and how say what
 * the meals make of it (see waterBetween), by being what the numbers are per 100 of after that.
 */
function labelForApp(label, table, product) {
  if (!label) return null;
  const { facts, water, why } = readFacts(label, table, product);
  if (!facts) return { ...label, used: false, why };
  return { ...label, used: true, state: facts.state, ...(water && { times: Number(water.times.toPrecision(5)), by: facts.per, how: water.how, ...(water.grams && { grams: water.grams }) }) };
}

/** An item's weight as it's eaten and as it's bought, in the g or ml it's listed in. */
function weightsOf(item) {
  const { value, unit } = normalizeToGramsOrMl(item, quiet);
  return { eaten: value, bought: toAsSold(item, value, quiet).grams_as_sold, measure: unit };
}

/** An item the way the app has it. food, amount, measure and bought are for adding up the nutrition: see web/src/helpers/nutrition.js */
function itemForApp(item) {
  const { eaten, bought, measure } = weightsOf(item), weight = (value) => Math.round(value * 10) / 10;
  return {
    key: item.key, qty: item.qty_value, unit: item.qty_unit, stateHint: item.stateHint,
    food: item.normalizedKey, amount: weight(eaten), measure, ...(bought !== eaten && { bought: weight(bought) }),
    ...(item.unitGrams && { each: item.unitGrams }), // eggs from another carton weigh something else
  };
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

module.exports = { tableFacts, readFacts, labelForApp, weightsOf, itemForApp, macrosOf };
