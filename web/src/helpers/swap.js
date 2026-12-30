// web/src/helpers/swap.js
// Swapping an ingredient. The server says what would do, and writes the recipes again (utils/make-swap.js). Everything that
// follows from it is worked out here: what the meals and days come to, how much of each food is on the shopping list, and what
// that costs. The plan that goes in is never changed, so a swap can always be put back.

import { addUp, dayWith, factsOf, fibreOf, mealAddedUp, pickedProduct } from './nutrition.js';
import { dollars, eggWeight, priceList } from './packs.js';

const KJ_PER_KCAL = 4.184;
const MOST_KEPT = 8; // swaps that can still be put back. Each keeps the meals it changed the way they were.

/** The meals with a food: [{ id, day, index, dayNumber, meal }]. id is the meal's place in the plan, and stays the same. */
export const placesOf = (mealPlan, key) => (mealPlan || []).flatMap((day, d) => (day?.meals || []).map((meal, m) => ({ id: `${d}.${m}`, day: d, index: m, dayNumber: day.dayNumber || d + 1, meal })))
  .filter(({ meal }) => meal?.items?.some((item) => item?.food === key));

/** Plans from before 23 December 2026 don't have what's needed to work a swap out. */
export const canSwap = ({ mealPlan, results }, key) => Boolean(results?.[key]?.facts) && placesOf(mealPlan, key).some(({ meal }) => addUp(meal.items, results));

/** What a food comes to per 100, in the server's own words. */
function numbersOf(result) {
  const facts = factsOf(result);
  if (!facts || facts.source === 'missing') return null;
  const of = (wanted) => facts.rows.find(({ id }) => id === wanted)?.per100 || 0;
  return { source: facts.source, per: facts.per, state: facts.state, density: facts.density, kcal: of('energy') / KJ_PER_KCAL, protein: of('protein'), fat: of('fat'), carbs: of('carbs') };
}

/**
 * What the server has to know to say what can take a food's place.
 * @param {{ mealPlan: object[], results: object }} plan
 * @param {string} key - The food that has to go
 * @param {object[]} at - The meals it has to go from, from placesOf()
 * @param {{ store: string, postcode?: string, pantry: string, needs: object|null, preferredModel: string, thinking: string, wish?: string }} about - thinking: how hard the model thinks. wish: a food they'd
 *   like instead, which then comes first
 */
export function swapQuestion({ results }, key, at, { store, postcode, pantry, needs = null, preferredModel, thinking, wish }) {
  return {
    ...(wish && { wish }), store: results[key].store || store, ...(postcode && { postcode }), pantry: pantry || '', needs, preferredModel, thinking, food: { key, name: results[key].originalIngredient },
    meals: at.map(({ id, meal }) => {
      const part = addUp(meal.items, results)?.parts.find(({ item }) => item.food === key), { type, name, level, instructions = [], items } = meal;
      return { id, type, name, ...(level && { level }), instructions, items, old: part ? { amount: part.item.amount, kcal: part.kcal, protein: part.protein, fat: part.fat } : null };
    }),
    list: Object.entries(results).filter(([other]) => other !== key).map(([other, result]) => ({
      key: other, name: result.originalIngredient, atHome: Boolean(result.atHome), numbers: numbersOf(result), eggGrams: eggWeight(pickedProduct(result)) || result.eggGrams || undefined,
    })),
  };
}

/** The same question, now to do it. option: one of the server's answers. urls: the products that were fine, the one that was shown first */
export const swapMade = (question, { name, key, by, ratio, how, result }) => ({
  ...question, to: { name, key, by, ratio, how, urls: result ? [result.currentSelectionURL, ...result.allProducts.map(({ url }) => url)] : [] },
});

/** The list without the products, as the plan has it next to its results. */
const listed = ({ allProducts, facts, ...item }) => item;

/** How much of a food the meals take, the way it's bought. */
function neededOf(mealPlan, result, key) {
  const isCooked = factsOf(result)?.state === 'cooked', items = placesOf(mealPlan, key).flatMap(({ dayNumber, meal }) => meal.items.filter(({ food }) => food === key).map((item) => ({ dayNumber, item })));
  return {
    grams: items.reduce((sum, { item }) => sum + (isCooked ? item.amount : item.bought ?? item.amount), 0),
    days: [...new Set(items.map(({ dayNumber }) => dayNumber))].sort((a, b) => a - b), measure: items[0]?.item.measure,
  };
}

/** The plan with the right amounts of some foods on its list. What no meal uses anymore comes off it, and anything new goes on. */
function recounted({ mealPlan, results, uniqueIngredients, ...plan }, keys) {
  const next = { ...results };
  for (const key of keys.filter((one) => next[one])) {
    const { grams, days, measure } = neededOf(mealPlan, next[key], key), { userQuantity, ...food } = next[key]; // the count was for what was needed then
    if (days.length === 0) delete next[key];
    else next[key] = { ...food, dayRefs: days, requested_unit: measure || food.requested_unit, requested_total_g: grams, totalGramsRequired: grams };
  }
  const kept = uniqueIngredients.filter(({ normalizedKey }) => next[normalizedKey]).map((item) => (keys.includes(item.normalizedKey) ? listed(next[item.normalizedKey]) : item));
  const added = keys.filter((key) => next[key] && !kept.some(({ normalizedKey }) => normalizedKey === key)).map((key) => listed(next[key]));
  return { ...plan, mealPlan, results: next, uniqueIngredients: [...kept, ...added] };
}

/** The meals with some of them changed. change: by a meal's place, what's different about it */
function withMeals(mealPlan, results, change) {
  return mealPlan.map((day, d) => {
    const meals = day.meals.map((meal, m) => { const next = change[`${d}.${m}`]; return next ? next(meal) : meal; });
    return meals.some((meal, m) => meal !== day.meals[m]) ? dayWith(day, meals.map((meal, m) => (meal === day.meals[m] ? meal : mealAddedUp(meal, results)))) : day;
  });
}

const amountsOf = ({ requested_total_g, totalGramsRequired, dayRefs, userQuantity }) => ({ requested_total_g, totalGramsRequired, dayRefs, ...(userQuantity && { userQuantity }) });

/**
 * The plan after a swap.
 * @param {{ mealPlan, results, uniqueIngredients, about }} plan
 * @param {object} swap
 * @param {string} swap.key - The food that goes
 * @param {{ name: string, fit: string }} swap.option - What was picked
 * @param {{ key: string, result: object|null, meals: object[] }} swap.made - The server's answer. result: null for a food that's on
 *   the list already. meals: [{ id, items, name, description, instructions, water, minutes }]
 * @param {object[]} swap.at - From placesOf()
 */
export function withSwap(plan, { key, option, made, at }) {
  const from = plan.results[key], results = { ...plan.results, ...(made.result && !plan.results[made.key] && { [made.key]: made.result }) };
  const change = Object.fromEntries(made.meals.map(({ id, ...next }) => [id, ({ water, minutes, active, notes, ...meal }) => ({ ...meal, ...next })]));
  const next = recounted({ ...plan, results, mealPlan: withMeals(plan.mealPlan, results, change) }, [key, made.key]);
  const swaps = [...(plan.about?.swaps || []), {
    id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`, from: from.originalIngredient, to: option.name, fromKey: key, toKey: made.key, fit: option.fit,
    meals: at.map(({ id, dayNumber, meal }) => ({ id, dayNumber, name: made.meals.find((one) => one.id === id)?.name || meal.name, before: meal })),
    food: next.results[key] ? amountsOf(from) : from, // the whole of it once it's off the list
    totals: Object.fromEntries(at.map(({ day }) => [day, plan.mealPlan[day].totals])),
    ...(plan.results[made.key] && { other: amountsOf(plan.results[made.key]) }),
  }];
  return { ...next, about: { ...plan.about, swaps: swaps.map((swap, i) => (i < swaps.length - MOST_KEPT ? { ...swap, food: undefined, meals: swap.meals.map(({ before, ...meal }) => meal) } : swap)) } };
}

/** Whether a swap can be put back: not when one of its meals was swapped again since. Then that one goes first. */
export function canPutBack(about, id) {
  const swaps = about?.swaps || [], place = swaps.findIndex((swap) => swap.id === id), swap = swaps[place];
  return Boolean(swap?.food && swap.meals.every(({ before }) => before)) && !swaps.slice(place + 1).some((later) => later.meals.some((meal) => swap.meals.some((own) => own.id === meal.id)));
}

/** The plan without one of its swaps. */
export function putBack(plan, id) {
  if (!canPutBack(plan.about, id)) return plan;
  const swap = plan.about.swaps.find((one) => one.id === id), { fromKey, toKey, food, other, meals, totals = {} } = swap;
  const isBack = !plan.results[fromKey] && food.originalIngredient, results = isBack ? { ...plan.results, [fromKey]: food } : plan.results;
  const change = Object.fromEntries(meals.map(({ id: place, before }) => [place, () => before]));
  const next = recounted({ ...plan, results, mealPlan: withMeals(plan.mealPlan, results, change) }, [fromKey, toKey]);
  // The meals are what they were, so what they were counted as is right to the gram, and the number of packs can stay too
  const same = (key, was) => {
    const now = next.results[key];
    if (!now || !was || Math.abs(now.totalGramsRequired - was.totalGramsRequired) > 1) return;
    next.results[key] = { ...now, ...amountsOf(was) };
    next.uniqueIngredients = next.uniqueIngredients.map((item) => (item.normalizedKey === key ? listed(next.results[key]) : item));
  };
  same(fromKey, food); same(toKey, other);
  // The server adds a day up before it rounds
  next.mealPlan = next.mealPlan.map((day, d) => (totals[d] && Object.keys(totals[d]).every((kind) => Math.abs(day.totals[kind] - totals[d][kind]) <= 3) ? { ...day, totals: totals[d] } : day));
  return { ...next, about: { ...plan.about, swaps: plan.about.swaps.filter((one) => one.id !== id) } };
}

/**
 * What a swap would do, before it's made: the difference per meal, and on the whole bill.
 * @returns {{ kcal: number, protein: number, fat: number, carbs: number, fibre: number, cost: number }|null} Null when the food's price and
 *   numbers aren't known yet
 */
export function differenceOf(plan, { key, option, at }) {
  if (!option.result && option.from !== 'list') return null;
  const target = option.key || option.result.normalizedKey, meals = at.map(({ id, meal }) => ({ id, items: withItem(meal.items, key, option.items[id]) }));
  const next = withSwap(plan, { key, option, made: { key: target, result: option.result, meals }, at });
  const sum = ({ mealPlan }, kind) => at.reduce((all, { day, index }) => all + (mealPlan[day].meals[index][kind] || 0), 0);
  // The plan's own totals were rounded on the server, so both are added up here
  const now = { mealPlan: withMeals(plan.mealPlan, plan.results, Object.fromEntries(at.map(({ id }) => [id, (meal) => ({ ...meal })]))) };
  const per = (kind) => Math.round((sum(next, kind) - sum(now, kind)) / at.length);
  const fibre = at.reduce((all, { id, meal }) => all + fibreOf(option.items[id], next.results[target]) - fibreOf(meal.items.find(({ food }) => food === key), plan.results[key]), 0);
  return { kcal: per('subtotal_kcal'), protein: per('subtotal_protein'), fat: per('subtotal_fat'), carbs: per('subtotal_carbs'), fibre: Math.round(fibre / at.length), cost: Math.round((priceList(next.results).total - priceList(plan.results).total) * 100) / 100 };
}

const LEAST = { kcal: 5, protein: 3, fat: 3, carbs: 3, fibre: 2 }; // less than this isn't worth mentioning
const listedAs = (words) => (words.length > 1 ? `${words.slice(0, -1).join(', ')} and ${words.at(-1)}` : words[0]);

/** That difference in words. The calories, the two that change most and the fibre are for a meal, the money is for the whole shop. */
export function differenceSaid(difference, meals) {
  if (!difference) return 'Its price and numbers are looked up when you pick it';
  const by = (value) => (value > 0 ? 'more' : 'less'), size = (kind) => Math.abs(difference[kind] || 0);
  const most = ['protein', 'fat', 'carbs'].filter((kind) => size(kind) >= LEAST[kind]).sort((a, b) => size(b) - size(a)).slice(0, 2);
  const facts = [size('kcal') >= LEAST.kcal && `${size('kcal')} kcal ${by(difference.kcal)}`, ...['protein', 'fat', 'carbs', 'fibre'].filter((kind) => (kind === 'fibre' ? size(kind) >= LEAST.fibre : most.includes(kind))).map((kind) => `${size(kind)}g ${by(difference[kind])} ${kind}`)].filter(Boolean);
  const isCheap = size('cost') < 0.05;
  if (facts.length === 0 && isCheap) return 'About the same numbers and price';
  const numbers = facts.length === 0 ? 'About the same numbers' : meals > 1 ? `${listedAs(facts)} a meal` : facts.length > 2 ? `${facts[0]}, ${listedAs(facts.slice(1))}` : facts.join(', ');
  return isCheap ? numbers : `${numbers}, ${dollars(size('cost'))} ${by(difference.cost)} to pay`;
}

/** A meal's items with one of them replaced. */
export const withItem = (items, key, item) => items.map((one) => (one.food === key ? item : one));

/** The swaps that a meal has now, the last one first. */
export const swapsIn = (about, id) => (about?.swaps || []).filter(({ meals }) => meals.some((meal) => meal.id === id)).reverse();
