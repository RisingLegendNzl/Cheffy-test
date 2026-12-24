// web/src/helpers/nutrition.js
// What a food, a meal or a day comes to: every nutrient there's a number for, not only the calories and macros.
// The numbers come with the plan, on the label of the product that was picked or from Cheffy's own table. The server sets
// the portions with the same ones, so this has to count the way amountOf in utils/nutrition-facts.js does.

import { eggWeight } from './packs.js';

const KJ_PER_KCAL = 4.184;

// In the order labels are printed in. Anything else a label mentions comes after these.
const ORDER = ['energy', 'protein', 'fat', 'saturated', 'trans', 'polyunsaturated', 'monounsaturated', 'cholesterol', 'carbs', 'sugars', 'fibre', 'sodium'];
const place = ({ id }) => (ORDER.includes(id) ? ORDER.indexOf(id) : ORDER.length);

// What Cheffy's own table has. The ones in it that a label prints under another one come from FSANZ, as far as that's for the very
// same food. Its vitamins and minerals are in vitamins.js.
const listed = (id) => ({ nutrients }) => (nutrients && !nutrients.near ? nutrients[id] : undefined);
const IN_TABLE = [
  { id: 'energy', name: 'Energy', unit: 'kJ', of: ({ kcal }) => kcal * KJ_PER_KCAL },
  { id: 'protein', name: 'Protein', unit: 'g', of: ({ protein }) => protein },
  { id: 'fat', name: 'Fat, total', unit: 'g', of: ({ fat }) => fat },
  { id: 'saturated', name: 'Saturated', unit: 'g', part: true, of: listed('saturated') },
  { id: 'carbs', name: 'Carbohydrate', unit: 'g', of: ({ carbs }) => carbs },
  { id: 'sugars', name: 'Sugars', unit: 'g', part: true, of: listed('sugars') },
  { id: 'fibre', name: 'Dietary fibre', unit: 'g', of: ({ fibre }) => fibre },
  { id: 'sodium', name: 'Sodium', unit: 'mg', of: listed('sodium') },
];

/** Cheffy's own numbers per 100g as label rows. None for a food it knows nothing about: that isn't zero. */
export const tableRows = (facts) => (facts.source === 'missing' ? [] : IN_TABLE).map(({ of, ...row }) => ({ ...row, per100: of(facts) })).filter(({ per100 }) => typeof per100 === 'number');

export const pickedProduct = (result) => result?.allProducts?.find((product) => product?.url === result.currentSelectionURL) || null;

/** A label's rows the way the meals count them: per 100g of powder, say, when the label is for the shake. See waterBetween in utils/nutrition-facts.js. */
export const countedRows = ({ nutrients, times = 1 }) => nutrients.filter(({ per100 }) => per100 !== null).map((row) => (times === 1 ? row : { ...row, per100: row.per100 * times }));

/**
 * The numbers that count for a food: { source, per, state, density, rows }. source: 'label', 'table', or 'estimate' in
 * plans from before 24 December 2026.
 * Null for a plan from before they were kept.
 */
export function factsOf(result) {
  const label = pickedProduct(result)?.label, table = result?.facts;
  if (label?.used) return { source: 'label', per: label.by || label.per, state: label.state, density: table?.density || 1, rows: countedRows(label) };
  return table ? { source: table.source, per: table.per, state: table.state, density: table.density || 1, rows: tableRows(table) } : null;
}

/** True when a row's amount in a column ('per100' or 'perServing') is the most it can be. Older labels don't say which column. */
export const isLess = ({ less }, column) => less === true || less === 'both' || (Boolean(less) && less === column);

const MILLIGRAMS = { g: 1000, mg: 1, 'µg': 0.001 };
/** A row's amount in another unit, as far as it can be. */
export const amountIn = ({ amount, unit }, wanted) => (unit === wanted || !MILLIGRAMS[unit] || !MILLIGRAMS[wanted] ? amount : amount * MILLIGRAMS[unit] / MILLIGRAMS[wanted]);

/** The same for amounts that can be added up. */
export const rowKey = ({ id, unit }) => (MILLIGRAMS[unit] || !unit ? id : `${id} ${unit}`);

// Labels from before 24 December 2026 can have these under the shop's own name
const NOW_CALLED = { 'fat-transfat': { id: 'trans', name: 'Trans', part: true }, transfat: { id: 'trans', name: 'Trans', part: true } };

/** How much of an item there is, in what its numbers are per 100 of. egg: what one weighs from the carton that's picked now. */
export function amountOf(item, facts, egg) {
  const weighed = facts.state === 'cooked' ? item.amount : item.bought ?? item.amount;
  const amount = item.each && egg ? weighed * egg / item.each : weighed;
  if (item.measure === facts.per) return amount;
  return facts.per === 'ml' ? amount / facts.density : amount * facts.density;
}

/** How much fibre an item has. Labels don't have to say it, so then it's Cheffy's own number, and 0 when that isn't known either. */
export function fibreOf(item, result) {
  const facts = factsOf(result), table = result?.facts, printed = facts?.rows.find(({ id }) => id === 'fibre');
  if (printed) return printed.per100 * amountOf(item, facts) / 100;
  return table?.fibre >= 0 ? table.fibre * amountOf(item, table) / 100 : 0;
}

/**
 * Adds up the items of a meal or a day.
 * @param {object[]} items
 * @param {object} results - The plan's foods, by the name in item.food
 * @returns {{ rows: object[], parts: object[], foods: number }|null}
 *   rows: [{ id, name, unit, part, amount, from }]. from: how many of the foods say something about it, since a label that
 *   doesn't mention it isn't zero.
 *   parts: what each item adds, with its source. foods: how many there are. Null for a plan that's too old for this.
 */
export function addUp(items, results) {
  const rows = new Map(), foods = new Set(), parts = [];
  for (const item of items || []) {
    const result = results?.[item?.food], facts = item?.food && typeof item.amount === 'number' ? factsOf(result) : null;
    if (!facts) return null;
    foods.add(item.food);
    const share = amountOf(item, facts, item.each && eggWeight(pickedProduct(result))) / 100, own = {};
    for (const printed of facts.rows) {
      const { id, name, unit, part, per100 } = { ...printed, ...NOW_CALLED[printed.id] };
      const amount = share * (isLess(printed, 'per100') ? per100 / 2 : per100); // "less than 1g" is somewhere in between
      // One label has omega 3 in g and another in mg. Together they're in g.
      const key = rowKey({ id, unit }), row = rows.get(key) || { id, name, unit, part: Boolean(part), amount: 0, by: new Set() };
      row.unit = row.unit || unit; // "nil" is printed without one
      if (MILLIGRAMS[unit] > MILLIGRAMS[row.unit]) { row.amount = amountIn(row, unit); row.unit = unit; }
      row.amount += amountIn({ amount, unit }, row.unit);
      row.by.add(item.food);
      rows.set(key, row);
      own[id] = (own[id] || 0) + amount;
    }
    parts.push({ item, source: facts.source, kcal: (own.energy || 0) / KJ_PER_KCAL, protein: own.protein || 0, fat: own.fat || 0, carbs: own.carbs || 0 });
  }
  if (parts.length === 0) return null;
  return { rows: [...rows.values()].map(({ by, ...row }) => ({ ...row, from: by.size })).sort((a, b) => place(a) - place(b)), parts, foods: foods.size };
}

/** A meal with what its items come to. The same meal when that isn't known, or didn't change. */
export function mealAddedUp(meal, results) {
  const sum = addUp(meal?.items, results);
  if (!sum) return meal;
  const total = (kind) => Math.round(sum.parts.reduce((all, part) => all + part[kind], 0));
  const next = { ...meal, subtotal_kcal: total('kcal'), subtotal_protein: total('protein'), subtotal_fat: total('fat'), subtotal_carbs: total('carbs') };
  return ['subtotal_kcal', 'subtotal_protein', 'subtotal_fat', 'subtotal_carbs'].every((kind) => next[kind] === meal[kind]) ? meal : next;
}

/** A day with these meals, and what they come to together. */
export function dayWith(day, meals) {
  const sumOf = (kind) => meals.reduce((all, meal) => all + (meal?.[kind] || 0), 0);
  return { ...day, meals, totals: { ...day.totals, calories: sumOf('subtotal_kcal'), protein: sumOf('subtotal_protein'), fat: sumOf('subtotal_fat'), carbs: sumOf('subtotal_carbs') } };
}

/** A day's meals after another product was picked for a food. The portions stay as they are. */
export function withNewNutrition(mealPlan, results, food) {
  let meals = 0;
  const plan = (mealPlan || []).map((day) => {
    const before = day?.meals || [], after = before.map((meal) => (meal?.items?.some((item) => item?.food === food) ? mealAddedUp(meal, results) : meal));
    const changed = after.filter((meal, i) => meal !== before[i]).length;
    meals += changed;
    return changed > 0 ? dayWith(day, after) : day;
  });
  return { plan, meals };
}

/**
 * The plan after a product's label was looked up. It's kept with the product, and when that's the one that's picked, the
 * meals with the food count with it from then on.
 * @param {{ mealPlan: object[], results: object }} plan
 * @param {string} key - The food
 * @param {string} url - The product's
 * @param {{ label: object|null, asked: boolean, facts: object, checked?: object }} answer - asked: false when the shop couldn't
 *   be asked. checked: { checkedFor, problem, traces, open }: whether it's something they can have, see checkProduct in utils/food-needs.js
 * @returns {{ mealPlan: object[], results: object, meals: number }} meals: how many come to something else now
 */
export function withLabelRead({ mealPlan, results }, key, url, { label, asked, facts, checked }) {
  const food = results?.[key];
  if (!food) return { mealPlan, results, meals: 0 };
  const next = { ...results, [key]: {
    ...food,
    facts: food.facts || (facts && { ...facts, added: true }), // the meals of an older plan don't go by them
    allProducts: (food.allProducts || []).map((product) => (product?.url === url ? { ...product, ...(asked && { label }), ...checked } : product)),
  } };
  const { plan, meals } = asked && food.currentSelectionURL === url ? withNewNutrition(mealPlan, next, key) : { plan: mealPlan, meals: 0 };
  return { mealPlan: meals > 0 ? plan : mealPlan, results: next, meals };
}

const named = ([key, result]) => ({ key, name: result.originalIngredient || key, product: pickedProduct(result) });

/** The foods whose label the shop didn't give when the plan was made, and that nobody read since: [{ key, name, product }] */
export const missingLabels = (results) => Object.entries(results || {}).filter(([, result]) => result?.labelMissed && pickedProduct(result)?.label === undefined).map(named).filter(({ product }) => product);

/** The foods that count for nothing, because neither a label nor Cheffy's own table has numbers for them. */
export const withoutNumbers = (results) => Object.entries(results || {}).filter(([, result]) => factsOf(result)?.source === 'missing').map(named);

const inGrams = (value) => (value === 0 ? '0' : value < 0.1 ? '<0.1' : value < 10 ? String(Number(value.toFixed(1))) : Math.round(value).toLocaleString());

/** "12g", "<1g", "345mg" or "1,590 kJ" */
export function describeAmount(value, unit, less = false) {
  if (value === null || value === undefined) return '';
  const number = unit === 'kJ' ? Math.round(value).toLocaleString() : inGrams(value);
  return `${less && !number.startsWith('<') ? '<' : ''}${number}${unit === 'kJ' ? ' kJ' : unit}`;
}

// Energy is kept in kJ, as it is on a label
export const inKcal = (kj) => Math.round(kj / KJ_PER_KCAL).toLocaleString();
export const inKj = (kj) => Math.round(kj).toLocaleString();
