/**
 * utils/week-list.js
 * ===================
 * Puts the AI's answer for the whole plan in order: the dishes of each day, and the list of foods for all of them, the most
 * important first. And it works out how much of each food the plan can use, for utils/week-shop.js and utils/share-out.js.
 */

'use strict';

const { termsFor, tidyName, isFromTheTap } = require('./search-terms');
const { parseSize } = require('./product-checker');
const { plateFor } = require('./fit-portions');
const { macrosOf } = require('./nutrition-facts');
const { markAsked } = require('./asked-for');
const { notAllowed } = require('./food-needs');
const { withoutClaims } = require('./claims');

const ROLES = ['protein', 'carbs', 'veg', 'fruit', 'dairy', 'fat', 'flavour'];
// When the AI has another word for it: by the part of the shop it's in, as in utils/search-terms.js
const USUAL_ROLE = { meat: 'protein', seafood: 'protein', deli: 'protein', health: 'protein', dairy: 'dairy', grain: 'carbs', bakery: 'carbs', snack: 'carbs', veg: 'veg', frozen: 'veg', fruit: 'fruit', nut: 'fat' };

const NOT_LISTED = /^(?:(?:sea|table|cooking|rock|black|white|ground|cracked|fresh) )*(?:salt|pepper|salt (?:and|&) pepper)$/i;
const IN_ML = /\b(?:oils?|milk|juice|stock|broth|vinegar|cream|soy sauce|fish sauce|mirin)\b(?! (?:powder|cheese|cubes?|crackers?))/i;
// Fresh, but good for weeks
const KEEPS = /\b(?:eggs?|carrots?|potato(?:es)?|onions?|garlic|ginger|pumpkin|cabbages?|beetroots?|apples?|oranges?|lemons?|limes?|butter|margarine|parmesan|cheddar|tasty|halloumi|haloumi)\b/i;
const FRESH = new Set(['meat', 'seafood', 'deli', 'dairy', 'bakery', 'veg', 'fruit']);

const number = (value) => (typeof value === 'number' ? value : Number(String(value ?? '').replace(/[^0-9.]/g, ''))) || 0;
const unitOf = (name) => (IN_ML.test(name) ? 'ml' : 'g');
const singular = (text) => text.split(/[^a-z0-9&']+/).filter(Boolean).map((word) => word.replace(/([^s])s$/, '$1'));
/** The words of a food's name, the way a shop would write it. */
const wordsOf = (name) => singular(tidyName(name));

/** The usual price of a pack, for when the shop's own can't be found. */
function usualPack({ key, pack, price }) {
  const size = typeof pack === 'string' && parseSize(pack), grams = size ? size.value : number(pack), dollars = number(price);
  return grams > 0 && dollars > 0 ? { price: dollars, size: size ? pack.trim() : `${grams}${unitOf(key)}`, pack_grams: grams } : null;
}

/** Gives a function that says whether the user has a food at home. "Rice" is any rice, but olive oil isn't sesame oil. */
function atHomeIn(pantry) {
  const isPart = (some, all) => some.length > 0 && some.every((word) => all.includes(word)), asWritten = (text) => singular(text.toLowerCase());
  const there = String(pantry || '').split(/[,;.\n&]|\band\b/i).filter((text) => text.trim());
  return (name) => there.some((one) => [wordsOf, asWritten].some((words) => isPart(words(one), words(name)) || isPart(words(name), words(one))));
}

/**
 * @param {object} answer - See SHOPPER in utils/plan-prompts.js
 * @param {{ days: number, meals: number, pantry?: string, cuisine?: string, limits?: object }} ask - meals: how many a day has.
 *   pantry: what the user has at home. cuisine: what they feel like eating. limits: what they can't have, from needsIn() in
 *   utils/food-needs.js. That comes off the list, whatever the AI put on it.
 * @returns {{ menu: string[][], foods: { key: string, role: string, amount: number, days: number[], usual: object|null, atHome: boolean, asked?: true }[] }}
 *   menu: the names of each day's dishes. amount: for the whole plan, in g or ml as it's bought. usual: see usualPack().
 *   asked: they asked for it, so it stays. Those are first.
 */
function tidyWeek(answer, { days, meals, pantry, cuisine, limits }) {
  const every = Array.from({ length: days }, (_, i) => i + 1), isAtHome = atHomeIn(pantry), foods = new Map();
  for (const row of Array.isArray(answer?.foods) ? answer.foods : []) {
    const key = typeof row?.key === 'string' ? row.key.trim() : '', amount = number(row?.amount);
    if (!key || !(amount > 0) || isFromTheTap(key) || NOT_LISTED.test(key) || (limits && notAllowed(key, limits))) continue;
    const { same, kind } = termsFor(key), asked = every.filter((day) => Array.isArray(row.days) && row.days.map(Number).includes(day)), on = asked.length > 0 ? asked : every;
    const known = foods.get(same);
    if (known) {
      known.amount += amount;
      known.asked = known.asked || row.asked === true;
      known.days = every.filter((day) => known.days.includes(day) || on.includes(day));
    } else foods.set(same, { key, role: ROLES.includes(row.role) ? row.role : USUAL_ROLE[kind] || 'flavour', amount, days: on, usual: usualPack(row), atHome: isAtHome(key), asked: row.asked === true });
  }
  const menu = every.map((day) => (Array.isArray(answer?.menu?.[day - 1]) ? answer.menu[day - 1] : []).filter((name) => typeof name === 'string' && name.trim()).map((name) => withoutClaims(name) || name).slice(0, meals));
  return { menu, foods: markAsked([...foods.values()], cuisine) };
}

// Nearly every savoury dish has these, so they don't depend on the AI thinking of them. What they usually cost is for when the
// shop's own price can't be found.
const STAPLES = [
  { key: 'salt', aDay: 4, usual: { price: 1.5, size: '500g', pack_grams: 500 } },
  { key: 'black pepper', aDay: 3, usual: { price: 3, size: '50g', pack_grams: 50 } },
];

/** The list with salt and pepper at the end. They're bought like the rest, unless they're at home. */
function withStaples({ menu, foods }, { days, pantry, limits }) {
  const isAtHome = atHomeIn(pantry), every = Array.from({ length: days }, (_, i) => i + 1);
  return { menu, foods: [...foods, ...STAPLES.filter(({ key }) => !(limits && notAllowed(key, limits))).map(({ key, aDay, usual }) => ({ key, role: 'flavour', amount: aDay * days, days: every, usual, atHome: isAtHome(key), staple: true }))] };
}

// Words that say little about a food by themselves: butter isn't peanut butter, and milk isn't coconut milk
const TOO_LITTLE = /^(?:salt|butter|milk|cream|cheese|sauce|paste|powder|stock|seed|nut|bean|noodle|spice|herb|flour|sugar|juice|vinegar)$/;

/**
 * Gives a function that finds a food by what a meal calls it. The AI is asked for the names on the list, but it can leave a
 * word out or write one another way.
 * @param {{ key: string }[]} foods
 * @returns {(name: string) => object|null}
 */
function matcherFor(foods) {
  const known = foods.map((food) => ({ food, plain: food.key.toLowerCase().trim(), words: wordsOf(food.key), same: termsFor(food.key).same }));
  return (name) => {
    const plain = String(name || '').replace(/_/g, ' ').toLowerCase().trim(), words = wordsOf(plain);
    if (words.length === 0) return null;
    const { same } = termsFor(plain), exact = known.find((one) => one.plain === plain) || known.find((one) => one.same === same);
    if (exact) return exact.food;
    const isPart = (some, all) => some.every((word) => all.includes(word)) && !(some.length === 1 && TOO_LITTLE.test(some[0]));
    const like = known.filter((one) => isPart(words, one.words) || isPart(one.words, words));
    return like.length === 1 ? like[0].food : null;
  };
}

const A_PORTION = 0.35;                         // between the least worth using and the most anyone would want
const A_DAY = 1.7;                              // plates of one food in a day, at most
const OFTEN = { protein: 1, carbs: 1 }, REST = 1.4; // what goes with a meal can be there more often than what it's about

/**
 * How much of a food the plan can use.
 * @param {object} food - From tidyWeek()
 * @param {object} plan
 * @param {object} plan.facts - What the food comes to, from tableFacts() in utils/nutrition-facts.js
 * @param {number} plan.days
 * @param {number} plan.mealKcal - What a main meal comes to
 * @param {number} plan.perDay - In how many meals a day the same main food can be: see shopSizeFor() in utils/budget.js
 * @returns {{ per: object, unit: string, want: number, least: number, most: number, leastADay: number, mostADay: number, fresh: boolean }}
 *   per: the kcal, p, f and c of one g or ml. want, least and most: for all days together.
 */
function needsOf({ key, role, amount, asked }, { facts, days, mealKcal, perDay }) {
  const name = key.toLowerCase().replace(/_/g, ' '), unit = unitOf(name), plate = role === 'flavour' ? null : plateFor(name, mealKcal);
  const { kcal, p, f, c } = macrosOf({ key, qty_value: 1000, qty_unit: unit, stateHint: facts.state === 'dry' ? 'dry' : 'as_pack' }, facts);
  const about = { per: { kcal: kcal / 1000, p: p / 1000, f: f / 1000, c: c / 1000 }, unit, fresh: FRESH.has(termsFor(key).kind) && !KEEPS.test(name) };
  if (!plate) return { ...about, want: amount, least: amount, most: amount, leastADay: 1, mostADay: amount };
  const most = plate[1] * Math.max(1, days * perDay * (OFTEN[role] || REST)), portion = plate[0] + A_PORTION * (plate[1] - plate[0]);
  const want = Math.min(asked ? Math.max(amount, portion) : amount, most), leastADay = asked ? Math.min(want, portion) : plate[0]; // what they asked for is a proper portion
  return { ...about, want, least: Math.min(want, Math.max(leastADay, plate[0] * Math.min(2, days))), most, leastADay, mostADay: Math.min(most, plate[1] * A_DAY) };
}

module.exports = { tidyWeek, withStaples, needsOf, matcherFor, atHomeIn };
