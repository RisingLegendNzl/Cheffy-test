/**
 * utils/nutrients.js
 * ===================
 * What a food has of the vitamins and minerals that matter for putting meals together, from FSANZ's tables
 * (data/fsanz-micros.json). Per 100 g, the way it's bought. The app works with them in web/src/helpers/pairing.js: it says which
 * foods are a source of something and what helps what, and never shows them as amounts.
 *
 * Only what was read from the tables is in here. A nutrient that's missing wasn't looked up, so nothing is ever said to be
 * without one.
 */

'use strict';

const FSANZ = require('../data/fsanz-foods.json');
const { foods: MICROS, links: LINKS, frozen: FROZEN } = require('../data/fsanz-micros.json');
const { needsIn, notAllowed, isFlesh } = require('./food-needs');
const { termsFor } = require('./search-terms');

const VEGAN = needsIn({ diet: 'vegan' });
const NAMES_TO_IDS = Object.fromEntries(Object.values(FSANZ.foods).flatMap(({ id, keys }) => keys.map((key) => [key, id])));

// Boiled vegetables in FSANZ's tables have 55 to 80% of the vitamin C that the raw ones have: broccoli 57 of 88 mg, white cabbage 22
// of 38. What's usually eaten raw counts in full.
const LEFT_AFTER_COOKING = 0.5;

// By name, for foods that are looked up as another one
const BY_NAME = [
  [/^(?=.*\blentils?\b)(?=.*\b(?:canned|tinned)\b)/i, 'F005177'], // boiled lentils
  [/^(?=.*\bchocolate\b)(?=.*(?:\bdark\b|\b(?:70|8\d|9\d) ?%))/i, 'F002921'],
];

const FRUIT_OR_VEG = ['veg', 'fruit'], IN_PACKS = /\b(?:guava|dragonfruit|star ?fruit|salsa|sauerkraut|kimchi|coleslaw|slaw|frozen (?:stir[ -]?fry|fruit|tropical)|canned (?:fruit|pineapple|mango)|pasta sauce|passata)\b/i;
const NOT_QUITE = /\b(?:tofu|tempeh|hummus|dip|egg|noodles?)\b/i; // on the same shelves
// Less than about 10 mg in 100 g
const LITTLE_VITAMIN_C = /\b(?:apples?|pears?|grapes?|bananas?|blueberr(?:y|ies)|cherr(?:y|ies)|peach(?:es)?|nectarines?|plums?|figs?|dates?|raisins?|sultanas?|cucumbers?|onions?|shallots?|garlic|celery|carrots?|beetroot|mushrooms?|eggplants?|corn|green beans|olives?|lettuce|leeks?|avocados?|ginger|zucchini|pumpkin)\b/i;

/** Which of FSANZ's foods it is: [id, changes to its numbers] */
function rowOf(food, { matchedKey, notes } = {}) {
  const named = BY_NAME.find(([pattern]) => pattern.test(food));
  if (named) return [named[1]];
  const id = /\((F\d{6})\)$/.exec(notes || '')?.[1] || NAMES_TO_IDS[matchedKey];
  if (id) return [/\bfrozen\b/i.test(food) && FROZEN[id] ? FROZEN[id] : id];
  return [LINKS[matchedKey] || []].flat();
}

const short = (value) => Number(value.toPrecision(3));

/**
 * @param {string} food - Its name
 * @param {object} found - What the food table says about it, from lookupIngredientNutrition(): { matchedKey, notes }
 * @returns {{ kind: 'meat'|'animal'|'plant', iron?: number, zinc?: number, magnesium?: number, calcium?: number, vitaminC?: number,
 *   vitaminA?: number, omega3?: number, unsure?: true }} kind: meat is fish and seafood too, and animal is eggs and dairy. In mg, and
 *   µg for vitamin A. unsure: a fruit or vegetable that can have more vitamin C than Cheffy knows
 */
function nutrientsOf(food, found) {
  const kind = isFlesh(food) ? 'meat' : notAllowed(food, VEGAN) ? 'animal' : 'plant';
  const [id, { share = 1, ...changes } = {}] = rowOf(food, found), { name, raw, ...listed } = { ...MICROS[id], ...changes };
  const counted = { ...listed, ...(listed.vitaminC && { vitaminC: listed.vitaminC * (raw ? 1 : LEFT_AFTER_COOKING) }) };
  const isUnsure = kind === 'plant' && counted.vitaminC === undefined && (FRUIT_OR_VEG.includes(termsFor(food).category) || IN_PACKS.test(food)) && !NOT_QUITE.test(food) && !LITTLE_VITAMIN_C.test(food);
  return { kind, ...Object.fromEntries(Object.entries(counted).filter(([, value]) => value > 0).map(([nutrient, value]) => [nutrient, short(value * share)])), ...(isUnsure && { unsure: true }) };
}

// The least of something that makes a difference in a meal. web/src/helpers/pairing.js has where they come from.
const LEAST = { iron: 1.2, vitaminC: 25, vitaminA: 150 };

/**
 * What an amount of a food is good for, in the words the AI gets with the shopping list.
 * @param {object} [micros] - From nutrientsOf()
 * @param {number} grams
 */
function goodFor(micros, grams) {
  const has = (nutrient) => micros?.kind === 'plant' && (micros[nutrient] || 0) * grams / 100 >= LEAST[nutrient];
  return [has('iron') && 'plant iron', has('vitaminC') && 'vitamin C', has('vitaminA') && 'vitamin A'].filter(Boolean);
}

module.exports = { nutrientsOf, goodFor };
