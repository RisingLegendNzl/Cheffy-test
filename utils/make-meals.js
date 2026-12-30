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
const { isCourses } = require('./chef');
const { normalizeStateHintForItem } = require('./state-hint');
const { OLIVE_OIL } = require('./food-names');
const { notInIt } = require('./dish-check');

const isMain = (type) => /lunch|dinner/i.test(type);
const OATS = /\b(?:oats|oatmeal)\b/, MILK = /\bmilk\b(?<!coconut milk)/, FLOUR = /\b(?:flour|bread ?crumbs|panko)\b/, CREAM = /\bcream\b/;
const SALTED = /\b(?:soy|fish|oyster|hoisin|teriyaki) sauce\b|\btamari\b|\bmiso\b/, COOKED = /\b(?:eggs?|potato(?:es)?|mushrooms?|tomato(?:es)?|avocados?|tofu|spinach|pumpkin)\b/;
const FRIED_IN = /\b(?:oil|butter|ghee|margarine)\b(?<!(?:peanut|almond|cashew|nut) butter)/;
const A_PINCH = 1, A_SPLASH = [5, 12]; // grams, and ml of olive oil
const THIN = 0.8, THICK = 1.3;         // times what the dish has on a slice

const SLICES = /\b(?:bread|toast|rolls?|muffins?|crumpets?|bagels?|crackers?|crispbread|(?:rice|corn) (?:cakes?|thins?))\b/, SPREAD = /\b(?:peanut|almond|cashew|nut|seed) butter\b|\b(?:hummus|tahini|jam|ricotta|cream cheese)\b/, ON_TOP = /\b(?:cheese|cheddar|ham)\b/, INSTEAD = /\b(?:eggs?|beans?|tuna|sardines?|mushrooms?)\b/;

/** Whether a dish's name is only true with a food in it: the cheese in a mac and cheese. */
const isNamedAfter = (dish, name) => { const keys = dish.foods.map((food) => ({ key: food.name })); return notInIt(dish.name, keys.filter(({ key }) => key !== name)).length > notInIt(dish.name, keys).length; };
/** What has to stay in proportion: oats and flour with their milk, bread with what's spread on it, and the milk in a mash or a sauce with the rest of the dish. */
function tiesOf(dish, name) {
  const has = (pattern) => dish.foods.some((food) => pattern.test(food.name)), isTopping = (food) => SPREAD.test(food) || (ON_TOP.test(food) && !has(INSTEAD));
  if (!isMain(dish.type) && has(SLICES) && (SLICES.test(name) || isTopping(name)) && dish.foods.some((food) => isTopping(food.name))) return { bond: 'bread' };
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

  /** Slices are whole, so what's spread on them goes by how many there are, and not by what's missing from the meal. */
  function bySlice(items, parts) {
    const inDish = ({ normalizedKey }) => parts.find(({ key }) => key === normalizedKey).grams, bread = items.find(({ key, bond }) => bond === 'bread' && SLICES.test(key));
    if (!bread) return items;
    const share = bread.qty_value * (bread.unitGrams || 1) / inDish(bread);
    return items.map((item) => (item.bond === 'bread' && item !== bread ? { ...item, qty_value: Math.round(Math.min(THICK * share * inDish(item), Math.max(THIN * share * inDish(item), item.qty_value))) } : item));
  }

  return menu.map((dishes, d) => {
    const snacks = dishes.filter(({ type }) => type === 'Snack').length, taken = new Set();
    let snack = 0;
    const chosen = dishes.map((dish) => {
      const type = dish.type === 'Snack' && snacks > 1 ? `Snack ${(snack += 1)}` : dish.type, names = dish.parts.map(({ key }) => known.get(key).name), about = { type, name: dish.name, foods: names };
      const items = bySlice(sized(dish.parts, known, kcalFor(dish.type)).amounts.map(([key, grams]) => itemOf(known.get(key), grams, { ...tiesOf(dish, known.get(key).name), ...(isNamedAfter(dish, known.get(key).name) && { isNamed: true }) })), dish.parts).sort((a, b) => names.indexOf(a.key) - names.indexOf(b.key));
      const isCooked = isMain(type) || (!isSweet(about) && names.some((name) => COOKED.test(name)));
      if (isCooked && salt && !names.some((name) => SALTED.test(name))) items.push(itemOf(salt, A_PINCH));
      if (isCooked && pepper) items.push(itemOf(pepper, A_PINCH));
      // Recipes and ticked-off meals are kept by name, so two the same on a day would share them
      const name = taken.has(dish.name.toLowerCase()) ? `${dish.name} (${type.toLowerCase()})` : dish.name;
      taken.add(name.toLowerCase());
      return { type, name, dish: dish.id, level: isCourses(dish.name) ? 'advanced' : levelOf(levels, type), items }; // a menu with courses is never a quick one
    });
    if (oil && !chosen.some(({ items }) => items.some(({ normalizedKey }) => normalizedKey === oil.key))) {
      const mains = chosen.filter(({ type }) => isMain(type)), dry = mains.filter(({ items }) => !items.some(({ key }) => FRIED_IN.test(key))), meal = dry.at(-1) || mains.at(-1);
      if (meal) { meal.items.push(itemOf(oil, Math.min(A_SPLASH[1], Math.max(A_SPLASH[0], oil.amount / menu.length || 0)))); log(`Day ${d + 1}: olive oil with "${meal.name}"`, 'INFO', 'FLAVOUR'); }
    }
    return { dayNumber: d + 1, chosen };
  });
}

module.exports = { mealsFrom };
