/**
 * utils/portion-day.js
 * =====================
 * Turns a day of chosen meals into portions: sets the amounts to the day's targets (utils/fit-portions.js) and adds up
 * what each meal comes to. What the foods are made of comes from utils/nutrition-facts.js.
 */

'use strict';

const { normalizeKey } = require('../scripts/normalize.js');
const { normalizeToGramsOrMl } = require('./transforms.js');
const { macrosOf } = require('./nutrition-facts');
const { validateDayPlan } = require('./validation');
const { fitPortions } = require('./fit-portions');

const quiet = () => {};
const gramsOf = (item) => normalizeToGramsOrMl(item, quiet).value;
const sumOf = (parts, kind) => parts.reduce((sum, part) => sum + part[kind], 0);

const isSnack = (meal) => /snack/i.test(meal.type || '');
const rounded = ({ p, f, c, kcal }) => ({ calories: Math.round(kcal), protein: Math.round(p), fat: Math.round(f), carbs: Math.round(c) });

/** What each meal of a day is for, and what it should come to in kcal, for however many meals there turned out to be. */
function mealTargets(chosen, { targets, perMeal }) {
  const targetFor = (meal) => (isSnack(meal) && perMeal.snack.calories > 0 ? perMeal.snack : perMeal.dinner && /dinner/i.test(meal.type || '') ? perMeal.dinner : perMeal.main);
  const share = targets.calories / chosen.reduce((sum, meal) => sum + targetFor(meal).calories, 0);
  return { targetFor, mealCalories: (meal) => targetFor(meal).calories * share };
}

/**
 * @param {number} dayNumber
 * @param {object[]} chosen - Meals from utils/make-meals.js. They're left as they are.
 * @param {object} options
 * @param {Map<string, object>} options.facts - What each food comes to, by its normalised name
 * @param {object} options.targets - The day's { calories, protein, fat, carbs }
 * @param {{ main: object, snack: object, dinner?: object }} options.perMeal - The same for one main meal and one snack, and for a lighter dinner
 * @param {(item: object) => number} [options.mostOf] - The most there is of an item, in its own unit
 * @param {boolean} [options.isLoose] - Lets the dishes go further from their own proportions
 * @param {boolean} [options.isSet] - The amounts are right already, and only have to be added up
 * @param {boolean} [options.isTrial] - Only for the meals and totals
 * @returns {{ dayNumber: number, meals: object[], totals: object, validation: object, debug: object }}
 */
function portionDay(dayNumber, chosen, { facts, targets, perMeal, log = quiet, mostOf, isLoose, isSet, isTrial }) {
  const factsOf = (item) => facts.get(item.normalizedKey || normalizeKey(item.key));
  const macros = (item) => macrosOf(item, factsOf(item));

  const { targetFor, mealCalories } = mealTargets(chosen, { targets, perMeal });
  const meals = isSet ? chosen.map((meal) => ({ ...meal })) : fitPortions({ meals: chosen, targets, mealCalories, macrosOf: macros, gramsOf, mostOf, isLoose });

  const debug = { dayIndex: dayNumber - 1, dayLabel: `Day ${dayNumber}`, meals: [] };
  for (const meal of meals) {
    const parts = meal.items.map(macros);
    const total = { p: sumOf(parts, 'p'), f: sumOf(parts, 'f'), c: sumOf(parts, 'c'), kcal: sumOf(parts, 'kcal') };
    Object.assign(meal, { subtotal_kcal: total.kcal, subtotal_protein: total.p, subtotal_fat: total.f, subtotal_carbs: total.c });
    if (isTrial) continue;

    const target = targetFor(meal), got = rounded(total);
    const targetMacros = Object.fromEntries(Object.keys(got).map((kind) => [kind, Math.round(target[kind] || 0) || null]));
    debug.meals.push({
      mealName: meal.name,
      mealId: null,
      targetMacros,
      computedTotals: got,
      deviation: Object.fromEntries(Object.keys(got).map((kind) => [`${kind}Diff`, targetMacros[kind] === null ? null : got[kind] - targetMacros[kind]])),
      items: meal.items.map((item, i) => {
        const about = factsOf(item);
        return {
          key: item.key,
          displayName: item.key,
          qtyValue: item.qty_value,
          qtyUnit: item.qty_unit,
          stateHint: item.stateHint || null,
          gramsInput: gramsOf(item),
          gramsAsSold: parts[i].grams,
          nutritionKey: item.normalizedKey,
          per100: { kcal: about?.kcal ?? null, protein: about?.protein ?? null, fat: about?.fat ?? null, carbs: about?.carbs ?? null },
          computedMacros: rounded(parts[i]),
          source: about?.source || 'missing',
          notes: about ? null : 'Nutrition data missing or not found.',
        };
      }),
    });
  }

  const totals = {
    calories: sumOf(meals, 'subtotal_kcal'), protein: sumOf(meals, 'subtotal_protein'),
    fat: sumOf(meals, 'subtotal_fat'), carbs: sumOf(meals, 'subtotal_carbs'),
  };
  if (isTrial) return { dayNumber, meals, totals };
  const words = ({ calories, protein, fat, carbs }) => `${Math.round(calories)} kcal, ${Math.round(protein)}g protein, ${Math.round(fat)}g fat, ${Math.round(carbs)}g carbs`;
  log(`Day ${dayNumber}: ${words(totals)}. Target: ${words(targets)}.`, 'INFO', 'SOLVER');

  const validation = validateDayPlan({ meals, dayTotals: totals, targets, nutritionDataMap: Object.fromEntries(facts), getMacros: macros, log });
  return { dayNumber, meals, totals, validation: validation.toJSON(), debug };
}

module.exports = { portionDay, mealTargets, gramsOf };
