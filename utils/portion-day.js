/**
 * utils/portion-day.js
 * =====================
 * Turns a day of chosen meals into portions: looks up every food's nutrition, sets the amounts to the day's targets
 * (utils/fit-portions.js) and adds up what each meal comes to.
 */

'use strict';

const { normalizeKey } = require('../scripts/normalize.js');
const { lookupIngredientNutrition } = require('../api/nutrition-search.js');
const { toAsSold, normalizeToGramsOrMl } = require('./transforms.js');
const { validateDayPlan } = require('./validation');
const { fitPortions } = require('./fit-portions');

const quiet = () => {};
const gramsOf = (item) => normalizeToGramsOrMl(item, quiet).value;
const sumOf = (parts, kind) => parts.reduce((sum, part) => sum + part[kind], 0);

/**
 * What an item comes to. Oil is counted once, as its own item: it used to be added again to whatever was fried in it.
 * @returns {{ p: number, f: number, c: number, kcal: number, grams: number }} grams: the weight as sold
 */
function macrosOf(item, nutrition) {
  const eaten = gramsOf(item);
  // Cooked rice is listed by its cooked weight, so that weight is used as it is
  const grams = nutrition?.state === 'cooked' ? eaten : toAsSold(item, eaten, quiet).grams_as_sold;
  if (nutrition?.status !== 'found' || !(grams > 0)) return { p: 0, f: 0, c: 0, kcal: 0, grams: grams || 0 };
  const per100 = (...names) => Number(names.map((name) => nutrition[name]).find(Boolean)) || 0;
  const p = per100('protein', 'protein_g_per_100g') * grams / 100;
  const f = per100('fat', 'fat_g_per_100g') * grams / 100;
  const c = per100('carbs', 'carb_g_per_100g') * grams / 100;
  return { p, f, c, kcal: 4 * p + 9 * f + 4 * c, grams };
}

const isSnack = (meal) => /snack/i.test(meal.type || '');
const rounded = ({ p, f, c, kcal }) => ({ calories: Math.round(kcal), protein: Math.round(p), fat: Math.round(f), carbs: Math.round(c) });

/**
 * @param {number} dayNumber
 * @param {object[]} chosen - Meals from utils/tidy-meals.js
 * @param {object} options
 * @param {object} options.targets - The day's { calories, protein, fat, carbs }
 * @param {{ main: object, snack: object }} options.perMeal - The same for one main meal and one snack
 * @returns {Promise<{ dayNumber: number, meals: object[], totals: object, validation: object, debug: object }>}
 */
async function portionDay(dayNumber, chosen, { targets, perMeal, log }) {
  const nutrition = new Map(); // by the item's normalised name
  for (const meal of chosen) {
    for (const item of meal.items) {
      item.normalizedKey = normalizeKey(item.key);
      if (!nutrition.has(item.normalizedKey)) nutrition.set(item.normalizedKey, await lookupIngredientNutrition(item.key, log));
    }
  }
  const macros = (item) => macrosOf(item, nutrition.get(item.normalizedKey || normalizeKey(item.key)));

  // Each meal's share of the day, for however many meals there turned out to be
  const targetFor = (meal) => (isSnack(meal) && perMeal.snack.calories > 0 ? perMeal.snack : perMeal.main);
  const share = targets.calories / chosen.reduce((sum, meal) => sum + targetFor(meal).calories, 0);
  const meals = fitPortions({ meals: chosen, targets, mealCalories: (meal) => targetFor(meal).calories * share, macrosOf: macros, gramsOf });

  const debug = { dayIndex: dayNumber - 1, dayLabel: `Day ${dayNumber}`, meals: [] };
  for (const meal of meals) {
    const parts = meal.items.map(macros);
    const total = { p: sumOf(parts, 'p'), f: sumOf(parts, 'f'), c: sumOf(parts, 'c'), kcal: sumOf(parts, 'kcal') };
    Object.assign(meal, { subtotal_kcal: total.kcal, subtotal_protein: total.p, subtotal_fat: total.f, subtotal_carbs: total.c });

    const target = targetFor(meal), got = rounded(total);
    const targetMacros = Object.fromEntries(Object.keys(got).map((kind) => [kind, Math.round(target[kind] || 0) || null]));
    debug.meals.push({
      mealName: meal.name,
      mealId: null,
      targetMacros,
      computedTotals: got,
      deviation: Object.fromEntries(Object.keys(got).map((kind) => [`${kind}Diff`, targetMacros[kind] === null ? null : got[kind] - targetMacros[kind]])),
      items: meal.items.map((item, i) => {
        const facts = nutrition.get(item.normalizedKey) || {};
        return {
          key: item.key,
          displayName: item.key,
          qtyValue: item.qty_value,
          qtyUnit: item.qty_unit,
          stateHint: item.stateHint || null,
          gramsInput: gramsOf(item),
          gramsAsSold: parts[i].grams,
          nutritionKey: item.normalizedKey,
          per100: { kcal: facts.calories ?? null, protein: facts.protein ?? null, fat: facts.fat ?? null, carbs: facts.carbs ?? null },
          computedMacros: rounded(parts[i]),
          source: String(facts.source || 'missing').toLowerCase(),
          notes: facts.status === 'found' ? null : 'Nutrition data missing or not found.',
          lookupMethod: 'ingredient-centric',
        };
      }),
    });
  }

  const totals = {
    calories: sumOf(meals, 'subtotal_kcal'), protein: sumOf(meals, 'subtotal_protein'),
    fat: sumOf(meals, 'subtotal_fat'), carbs: sumOf(meals, 'subtotal_carbs'),
  };
  const words = ({ calories, protein, fat, carbs }) => `${Math.round(calories)} kcal, ${Math.round(protein)}g protein, ${Math.round(fat)}g fat, ${Math.round(carbs)}g carbs`;
  log(`Day ${dayNumber}: ${words(totals)}. Target: ${words(targets)}.`, 'INFO', 'SOLVER');

  const validation = validateDayPlan({ meals, dayTotals: totals, targets, nutritionDataMap: nutrition, getMacros: macros, log });
  return { dayNumber, meals, totals, validation: validation.toJSON(), debug };
}

module.exports = { portionDay, gramsOf };
