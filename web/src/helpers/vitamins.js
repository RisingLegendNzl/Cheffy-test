// web/src/helpers/vitamins.js
// The vitamins and minerals of a food per 100g. They come with the plan, from FSANZ's food composition database (utils/nutrients.js
// on the server): labels hardly ever have them. daily: what an adult needs in a day for a label in Australia and New Zealand, from
// Schedule 1 of the Food Standards Code, read on 25 December 2026. There's none for potassium, and sodium is something to limit.

import { amountOf, factsOf } from './nutrition.js';

const NUTRIENTS = [
  { id: 'vitaminA', name: 'Vitamin A', unit: 'µg', daily: 750 },
  { id: 'vitaminB1', name: 'Thiamin (B1)', unit: 'mg', daily: 1.1 },
  { id: 'vitaminB2', name: 'Riboflavin (B2)', unit: 'mg', daily: 1.7 },
  { id: 'vitaminB3', name: 'Niacin (B3)', unit: 'mg', daily: 10 },
  { id: 'vitaminB5', name: 'Pantothenic acid (B5)', unit: 'mg', daily: 5 },
  { id: 'vitaminB6', name: 'Vitamin B6', unit: 'mg', daily: 1.6 },
  { id: 'vitaminB7', name: 'Biotin (B7)', unit: 'µg', daily: 30 },
  { id: 'folate', name: 'Folate (B9)', unit: 'µg', daily: 200 },
  { id: 'vitaminB12', name: 'Vitamin B12', unit: 'µg', daily: 2 },
  { id: 'vitaminC', name: 'Vitamin C', unit: 'mg', daily: 40 },
  { id: 'vitaminD', name: 'Vitamin D', unit: 'µg', daily: 10 },
  { id: 'vitaminE', name: 'Vitamin E', unit: 'mg', daily: 10 },
  { id: 'calcium', name: 'Calcium', unit: 'mg', daily: 800 },
  { id: 'copper', name: 'Copper', unit: 'mg', daily: 3 },
  { id: 'iodine', name: 'Iodine', unit: 'µg', daily: 150 },
  { id: 'iron', name: 'Iron', unit: 'mg', daily: 12 },
  { id: 'magnesium', name: 'Magnesium', unit: 'mg', daily: 320 },
  { id: 'manganese', name: 'Manganese', unit: 'mg', daily: 5 },
  { id: 'phosphorus', name: 'Phosphorus', unit: 'mg', daily: 1000 },
  { id: 'potassium', name: 'Potassium', unit: 'mg' },
  { id: 'selenium', name: 'Selenium', unit: 'µg', daily: 70 },
  { id: 'sodium', name: 'Sodium', unit: 'mg' },
  { id: 'zinc', name: 'Zinc', unit: 'mg', daily: 12 },
];

/**
 * Rows for a table: [{ id, name, unit, per100, daily: the part of a day that is, in % }]. One that FSANZ has no number for isn't there.
 * @param {object|null} [nutrients] - facts.nutrients of a food in a plan. Older plans don't have it.
 */
export const vitaminsOf = (nutrients) => NUTRIENTS.filter(({ id }) => typeof nutrients?.[id] === 'number')
  .map(({ daily, ...row }) => ({ ...row, per100: nutrients[row.id], ...(daily && { daily: (nutrients[row.id] / daily) * 100 }) }));

const WORTH_NAMING = 10, MOST = 3; // % of a day in 100g
/** What a food has most of, the best first. */
export const mostOf = (rows) => rows.filter(({ daily }) => daily >= WORTH_NAMING).sort((a, b) => b.daily - a.daily).slice(0, MOST);

/** "0.02mg", "3.6µg", "1,640µg". There's a lot of difference between 0.02 and 0.09mg of a B vitamin. */
export function describeSmall(value, unit) {
  const number = value === 0 ? '0' : value < 0.01 ? '<0.01' : value < 1 ? String(Number(value.toFixed(2))) : value < 10 ? String(Number(value.toFixed(1))) : Math.round(value).toLocaleString('en-AU');
  return `${number}${unit}`;
}

// ── A meal, a day or a plan ──

// What each is called on a label, by the id its row has: see utils/nutrition-label.js
const PRINTED = {
  vitaminA: /^vitamin-a\b/, vitaminB1: /^(?:thiamine?|vitamin-b1)\b/, vitaminB2: /^(?:riboflavin|vitamin-b2)\b/, vitaminB3: /^(?:niacin|vitamin-b3)\b/, vitaminB5: /^(?:pantothenic|vitamin-b5)\b/, vitaminB6: /^vitamin-b6\b/, vitaminB7: /^(?:biotin|vitamin-b7)\b/,
  folate: /^(?:folate|folic|vitamin-b9)\b/, vitaminB12: /^vitamin-b12\b/, vitaminC: /^vitamin-c\b/, vitaminD: /^vitamin-d\d?\b/, vitaminE: /^vitamin-e\b/, calcium: /^calcium\b/, copper: /^copper\b/, iodine: /^iodine\b/, iron: /^iron\b/, magnesium: /^magnesium\b/,
  manganese: /^manganese\b/, phosphorus: /^phosphorus\b/, potassium: /^potassium\b/, selenium: /^selenium\b/, sodium: /^sodium\b/, zinc: /^zinc\b/,
};
const IN_MG = { g: 1000, mg: 1, 'µg': 0.001 };

/**
 * What the foods of a day come to: what's on a product's label, or else what FSANZ measured in 100 g of the food.
 * @param {object[]} items - Of one meal or more
 * @param {object} results - The plan's foods, by the name in item.food
 * @returns {{ rows: object[], foods: number, without: string[] }|null} rows: [{ id, name, unit, amount, daily: % of a day, from: how many
 *   foods there's a number for }]. without: foods there's nothing known about. Null for a plan from before the vitamins were kept.
 */
export function vitaminsIn(items, results) {
  const rows = new Map(NUTRIENTS.map((row) => [row.id, { ...row, amount: 0, by: new Set() }])), foods = new Set(), known = new Set();
  for (const item of items || []) {
    const result = results?.[item?.food], table = result?.facts, facts = typeof item?.amount === 'number' ? factsOf(result) : null;
    if (!facts || table?.nutrients === undefined) return null;
    foods.add(item.food);
    const sold = item.bought ?? item.amount, grams = item.measure === 'ml' ? sold * (table.density || 1) : sold;
    for (const row of rows.values()) {
      const own = facts.source === 'label' && facts.rows.find(({ id, unit, per100 }) => PRINTED[row.id].test(id) && per100 > 0 && IN_MG[unit]), per100 = table.nutrients?.[row.id];
      if (!own && typeof per100 !== 'number') continue;
      row.amount += own ? own.per100 * IN_MG[own.unit] / IN_MG[row.unit] * amountOf(item, facts) / 100 : per100 * grams / 100;
      row.by.add(item.food); known.add(item.food);
    }
  }
  if (foods.size === 0) return null;
  return {
    rows: [...rows.values()].filter(({ by }) => by.size > 0).map(({ by, daily, ...row }) => ({ ...row, from: by.size, ...(daily && { daily: row.amount / daily * 100 }) })), foods: foods.size,
    without: [...foods].filter((food) => !known.has(food)).map((food) => results[food].originalIngredient || food),
  };
}

const ALWAYS = new Set(['energy', 'protein', 'fat', 'saturated', 'carbs', 'sugars', 'fibre', 'sodium']);
/** The rows of addUp() that say something about a whole day. One that only a few labels have would look like all there is. */
export const worthListing = ({ rows, foods }) => rows.filter(({ id, from }) => ALWAYS.has(id) || from >= foods / 2);
