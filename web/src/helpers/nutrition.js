// web/src/helpers/nutrition.js
// What a food, a meal or a day comes to: every nutrient there's a number for, not only the calories and macros.
// The numbers come with the plan, on the label of the product that was picked or from Cheffy's own table. The server sets
// the portions with the same ones, so this has to count the way amountOf in utils/nutrition-facts.js does.

const KJ_PER_KCAL = 4.184;

// In the order labels are printed in. Anything else a label mentions comes after these.
const ORDER = ['energy', 'protein', 'fat', 'saturated', 'trans', 'polyunsaturated', 'monounsaturated', 'cholesterol', 'carbs', 'sugars', 'fibre', 'sodium'];
const place = ({ id }) => (ORDER.includes(id) ? ORDER.indexOf(id) : ORDER.length);

// Cheffy's own table only knows these
const IN_TABLE = [
  { id: 'energy', name: 'Energy', unit: 'kJ', of: ({ kcal }) => kcal * KJ_PER_KCAL },
  { id: 'protein', name: 'Protein', unit: 'g', of: ({ protein }) => protein },
  { id: 'fat', name: 'Fat, total', unit: 'g', of: ({ fat }) => fat },
  { id: 'carbs', name: 'Carbohydrate', unit: 'g', of: ({ carbs }) => carbs },
  { id: 'fibre', name: 'Dietary fibre', unit: 'g', of: ({ fibre }) => fibre },
];

/** Cheffy's own numbers per 100g as label rows. */
export const tableRows = (facts) => IN_TABLE.map(({ of, ...row }) => ({ ...row, per100: of(facts) })).filter(({ per100 }) => typeof per100 === 'number');

export const pickedProduct = (result) => result?.allProducts?.find((product) => product?.url === result.currentSelectionURL) || null;

/** A label's rows the way the meals count them: per 100g of powder, say, when the label is for the shake. See waterBetween in utils/nutrition-facts.js. */
export const countedRows = ({ nutrients, times = 1 }) => nutrients.filter(({ per100 }) => per100 !== null).map((row) => (times === 1 ? row : { ...row, per100: row.per100 * times }));

/**
 * The numbers that count for a food: { source, per, state, density, rows }. source: 'label', 'table' or 'estimate'.
 * Null for a plan from before they were kept.
 */
export function factsOf(result) {
  const label = pickedProduct(result)?.label, table = result?.facts;
  if (label?.used) return { source: 'label', per: label.by || label.per, state: label.state, density: table?.density || 1, rows: countedRows(label) };
  return table ? { source: table.source, per: table.per, state: table.state, density: table.density || 1, rows: tableRows(table) } : null;
}

/** How much of an item there is, in what its numbers are per 100 of. */
function amountOf(item, facts) {
  const amount = facts.state === 'cooked' ? item.amount : item.bought ?? item.amount;
  if (item.measure === facts.per) return amount;
  return facts.per === 'ml' ? amount / facts.density : amount * facts.density;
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
    const facts = item?.food && typeof item.amount === 'number' ? factsOf(results?.[item.food]) : null;
    if (!facts) return null;
    foods.add(item.food);
    const share = amountOf(item, facts) / 100, own = {};
    for (const { id, name, unit, part, less, per100 } of facts.rows) {
      const amount = share * (less ? per100 / 2 : per100); // "less than 1g" is somewhere in between
      const key = `${id} ${unit}`, row = rows.get(key) || { id, name, unit, part: Boolean(part), amount: 0, by: new Set() };
      row.amount += amount;
      row.by.add(item.food);
      rows.set(key, row);
      own[id] = (own[id] || 0) + amount;
    }
    parts.push({ item, source: facts.source, kcal: (own.energy || 0) / KJ_PER_KCAL, protein: own.protein || 0, fat: own.fat || 0, carbs: own.carbs || 0 });
  }
  if (parts.length === 0) return null;
  return { rows: [...rows.values()].map(({ by, ...row }) => ({ ...row, from: by.size })).sort((a, b) => place(a) - place(b)), parts, foods: foods.size };
}

/** A day's meals after another product was picked for a food. The portions stay as they are. */
export function withNewNutrition(mealPlan, results, food) {
  let meals = 0;
  const plan = (mealPlan || []).map((day) => {
    let changed = false;
    const dayMeals = (day?.meals || []).map((meal) => {
      const sum = meal?.items?.some((item) => item?.food === food) && addUp(meal.items, results);
      if (!sum) return meal;
      const total = (kind) => Math.round(sum.parts.reduce((all, part) => all + part[kind], 0));
      const next = { ...meal, subtotal_kcal: total('kcal'), subtotal_protein: total('protein'), subtotal_fat: total('fat'), subtotal_carbs: total('carbs') };
      if (['subtotal_kcal', 'subtotal_protein', 'subtotal_fat', 'subtotal_carbs'].every((kind) => next[kind] === meal[kind])) return meal;
      changed = true; meals += 1;
      return next;
    });
    if (!changed) return day;
    const sumOf = (kind) => dayMeals.reduce((all, meal) => all + (meal?.[kind] || 0), 0);
    return { ...day, meals: dayMeals, totals: { ...day.totals, calories: sumOf('subtotal_kcal'), protein: sumOf('subtotal_protein'), fat: sumOf('subtotal_fat'), carbs: sumOf('subtotal_carbs') } };
  });
  return { plan, meals };
}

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
