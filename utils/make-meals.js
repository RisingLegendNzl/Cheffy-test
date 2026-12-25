/**
 * utils/make-meals.js
 * ====================
 * Turns the dishes on a menu into meals: each food with an amount to start from, at the size of the meal, in grams, ml or whole pieces.
 * utils/fit-week.js sets the final portions. No AI is needed for this: the dishes say what's in them.
 *
 * What a dish doesn't have to say is put in here: salt and pepper in what's cooked, and some olive oil every day.
 */

'use strict';

const { sized } = require('./choose-dishes');
const { formOf } = require('./dish-kinds');
const { isSweet } = require('./goes-together');
const { pieceFor } = require('./pieces');
const { levelOf } = require('./complexity');
const { normalizeStateHintForItem } = require('./state-hint');
const { OLIVE_OIL } = require('./food-names');

const isMain = (type) => /lunch|dinner/i.test(type);
const OATS = /\b(?:oats|oatmeal)\b/, MILK = /\bmilk\b(?<!coconut milk)/, FLOUR = /\b(?:flour|bread ?crumbs|panko)\b/, CREAM = /\bcream\b/;
const SALTED = /\b(?:soy|fish|oyster|hoisin|teriyaki) sauce\b|\btamari\b|\bmiso\b/, COOKED = /\b(?:eggs?|potato(?:es)?|mushrooms?|tomato(?:es)?|avocados?|tofu|spinach|pumpkin)\b/;
const FRIED_IN = /\b(?:oil|butter|ghee|margarine)\b(?<!(?:peanut|almond|cashew|nut) butter)/;
const A_PINCH = 1, A_SPLASH = [5, 12]; // grams, and ml of olive oil

/** What has to stay in proportion: oats and flour with their milk, and the milk in a mash or a sauce with the rest of the dish. */
function tiesOf(dish, name) {
  if (/oats|pancakes/.test(formOf(dish))) return OATS.test(name) || FLOUR.test(name) || MILK.test(name) ? { bond: 'milk' } : {};
  return isMain(dish.type) && (MILK.test(name) || FLOUR.test(name) || CREAM.test(name) || OATS.test(name)) ? { follows: true } : {};
}

/**
 * @param {object} ask
 * @param {object[][]} ask.menu - Each day's dishes, from planMenu() in utils/plan-menu.js
 * @param {object[]} ask.foods - What's bought, from there too
 * @param {object} ask.levels - How involved each meal is, from levelsIn() in utils/complexity.js
 * @param {(type: string) => number} ask.kcalFor - What a meal comes to
 * @returns {{ dayNumber: number, chosen: object[] }[]} chosen: [{ type, name, dish: an id, level, items: [{ key, normalizedKey, qty_value, qty_unit, unitGrams, stateHint, bond, follows }] }]
 */
function mealsFrom({ menu, foods, levels, kcalFor, log = () => {} }) {
  const known = new Map(foods.map((food) => [food.key, food])), staple = (pattern) => foods.find(({ name }) => pattern.test(name)), oil = staple(OLIVE_OIL), salt = staple(/^salt$/), pepper = staple(/^black pepper$/);
  const itemOf = ({ key, name, unit, table }, grams, more = {}) => {
    const piece = pieceFor(name), item = { key: name, normalizedKey: key, ...(piece ? { qty_value: Math.max(1, Math.round(grams / piece.grams)), qty_unit: piece.unit, unitGrams: piece.grams } : { qty_value: Math.max(1, Math.round(grams)), qty_unit: unit }), stateHint: table?.state === 'dry' ? 'dry' : '', ...more };
    normalizeStateHintForItem(item, () => {});
    return { ...item, stateHint: item.stateHint || 'as_pack' };
  };

  return menu.map((dishes, d) => {
    const snacks = dishes.filter(({ type }) => type === 'Snack').length, taken = new Set();
    let snack = 0;
    const chosen = dishes.map((dish) => {
      const type = dish.type === 'Snack' && snacks > 1 ? `Snack ${(snack += 1)}` : dish.type, names = dish.parts.map(({ key }) => known.get(key).name), about = { type, name: dish.name, foods: names };
      const items = sized(dish.parts, known, kcalFor(dish.type)).amounts.map(([key, grams]) => itemOf(known.get(key), grams, tiesOf({ ...dish, foods: dish.foods }, known.get(key).name))).sort((a, b) => names.indexOf(a.key) - names.indexOf(b.key));
      const isCooked = isMain(type) || (!isSweet(about) && names.some((name) => COOKED.test(name)));
      if (isCooked && salt && !names.some((name) => SALTED.test(name))) items.push(itemOf(salt, A_PINCH));
      if (isCooked && pepper) items.push(itemOf(pepper, A_PINCH));
      // Recipes and ticked-off meals are kept by name, so two the same on a day would share them
      const name = taken.has(dish.name.toLowerCase()) ? `${dish.name} (${type.toLowerCase()})` : dish.name;
      taken.add(name.toLowerCase());
      return { type, name, dish: dish.id, level: levelOf(levels, type), items };
    });
    if (oil && !chosen.some(({ items }) => items.some(({ normalizedKey }) => normalizedKey === oil.key))) {
      const mains = chosen.filter(({ type }) => isMain(type)), dry = mains.filter(({ items }) => !items.some(({ key }) => FRIED_IN.test(key))), meal = dry.at(-1) || mains.at(-1);
      if (meal) { meal.items.push(itemOf(oil, Math.min(A_SPLASH[1], Math.max(A_SPLASH[0], oil.amount / menu.length || 0)))); log(`Day ${d + 1}: olive oil with "${meal.name}"`, 'INFO', 'FLAVOUR'); }
    }
    return { dayNumber: d + 1, chosen };
  });
}

module.exports = { mealsFrom };
