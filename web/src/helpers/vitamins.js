// web/src/helpers/vitamins.js
// The vitamins and minerals of a food per 100g. They come with the plan, from FSANZ's food composition database (utils/nutrients.js
// on the server): labels hardly ever have them. daily: what an adult needs in a day for a label in Australia and New Zealand, from
// Schedule 1 of the Food Standards Code, read on 25 December 2026. There's none for potassium, and sodium is something to limit.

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
