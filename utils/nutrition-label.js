/**
 * utils/nutrition-label.js
 * =========================
 * Reads a product's nutrition label. Coles and Woolworths each send it their own way (see utils/shop-api.js), and here it
 * gets one shape, with everything on it:
 *
 *   serving, servings   what one serving is, "30g", and how many are in the pack
 *   per                 'g' or 'ml': what the numbers per 100 are for
 *   nutrients           [{ id, name, unit, per100, perServing, daily }] in the order labels are printed in
 *                       part: it belongs to the one above, like sugars to carbohydrate
 *                       less: the label says "less than" this much, in 'per100', 'perServing' or 'both'. Older labels have true.
 *                       daily: percent of an average adult's day in one serving
 *   ingredients, contains, mayContain, claims, stars
 *
 * web/src/helpers/nutrition.js adds these up for meals and days.
 */

'use strict';

const KJ_PER_KCAL = 4.184;

// As printed, in that order. said: how the shops write it, in lower case and without punctuation.
const NUTRIENTS = [
  { id: 'energy', name: 'Energy', unit: 'kJ', said: /^energy(?: kj| kilojoules)?$/ },
  { id: 'protein', name: 'Protein', unit: 'g', said: /^(?:total )?protein(?: total)?$/ },
  { id: 'fat', name: 'Fat, total', unit: 'g', said: /^(?:total )?fat(?: total)?$/ },
  { id: 'saturated', name: 'Saturated', unit: 'g', part: true, said: /^(?:fat )?saturated(?: fat(?:s|ty acids)?)?(?: total)?$/ },
  { id: 'trans', name: 'Trans', unit: 'g', part: true, said: /^(?:fat )?trans ?(?:fat(?:s|ty acids)?)?(?: total)?$/ },
  { id: 'polyunsaturated', name: 'Polyunsaturated', unit: 'g', part: true, said: /^(?:fat )?poly ?unsaturated(?: fat(?:s|ty acids)?)?(?: total)?$/ },
  { id: 'monounsaturated', name: 'Monounsaturated', unit: 'g', part: true, said: /^(?:fat )?mono ?unsaturated(?: fat(?:s|ty acids)?)?(?: total)?$/ },
  { id: 'cholesterol', name: 'Cholesterol', unit: 'mg', said: /^cholesterol$/ },
  { id: 'carbs', name: 'Carbohydrate', unit: 'g', said: /^(?:total )?carbohydrates?(?: total)?$/ },
  { id: 'sugars', name: 'Sugars', unit: 'g', part: true, said: /^(?:total )?sugars?(?: total)?$/ },
  { id: 'fibre', name: 'Dietary fibre', unit: 'g', said: /^(?:total )?(?:dietary )?fib(?:re|er)(?: total)?$/ },
  { id: 'sodium', name: 'Sodium', unit: 'mg', said: /^sodium(?: na)?(?: total)?$/ },
];
const CALORIES = /^(?:energy )?(?:calories|cals?|kcals?)$/; // "Energy (Cal)": the same number again

/** True when a row's amount in a column is the most it can be. */
const isLess = ({ less }, column) => less === true || less === 'both' || less === column;
const plain = (name) => String(name || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const round = (value, digits = 3) => (value === null ? null : Number(value.toPrecision(digits)));

/**
 * One amount: { value, unit, less }, or null when there isn't one.
 * @param {{ amount: number|null, unit: string|null, less?: boolean, text?: string }} said
 */
function amountOf({ amount = null, unit = null, less = false, text = null } = {}) {
  let value = amount, of = unit;
  if (value === null || value === undefined) {
    const words = String(text ?? unit ?? '').trim();
    if (/^(?:nil|none|not detected|n\/?d)\b/i.test(words)) return { value: 0, unit: null, less: false };
    if (/^trace/i.test(words)) return { value: 0, unit: null, less: true };
    const found = /(<|less than)?\s*(\d+(?:\.\d+)?)\s*([a-zµμ]+)?/i.exec(words);
    if (!found) return null;
    value = Number(found[2]); of = found[3] || null; less = Boolean(found[1]);
  }
  if (!(value >= 0)) return null;
  return { value: Number(value), unit: unitName(of), less: Boolean(less) };
}

function unitName(unit) {
  const said = String(unit || '').toLowerCase().replace('μ', 'µ');
  if (/^(?:kj|kilojoules?)$/.test(said)) return 'kJ';
  if (/^(?:k?cals?|calories)$/.test(said)) return 'kcal';
  if (/^(?:ug|mcg|µg)$/.test(said)) return 'µg';
  return { g: 'g', gm: 'g', grams: 'g', mg: 'mg' }[said] || (said ? String(unit) : null);
}

/** An amount in the unit it's usually printed in: 0.12 g of sodium is 120 mg. */
function inUnit(amount, unit) {
  if (!amount || !amount.unit || amount.unit === unit) return amount;
  const times = { 'g>mg': 1000, 'mg>g': 0.001, 'kcal>kJ': KJ_PER_KCAL }[`${amount.unit}>${unit}`];
  return times ? { ...amount, value: amount.value * times, unit } : amount;
}

/** "30g" → { value: 30, per: 'g' } */
function servingAmount(text) {
  const found = /(\d+(?:\.\d+)?)\s*(kg|g|ml|l)\b/i.exec(text || '');
  if (!found) return null;
  const unit = found[2].toLowerCase(), value = Number(found[1]) * (unit === 'kg' || unit === 'l' ? 1000 : 1);
  return value > 0 ? { value, per: unit === 'kg' || unit === 'g' ? 'g' : 'ml' } : null;
}

/** Every amount in what a serving is: "160mL (35g powder + 150mL water)" → 160 ml, 35 g and 150 ml, with the words around each. */
const amountsIn = (text) => [...String(text || '').matchAll(/([^\d(+,/]*)(\d+(?:\.\d+)?)\s*(kg|g|ml|l)\b([^\d(+,/)]*)/gi)].map(([, before, value, unit, after]) => ({
  value: Number(value) * (/^(?:kg|l)$/i.test(unit) ? 1000 : 1), per: /^k?g$/i.test(unit) ? 'g' : 'ml', words: `${before} ${after}`.toLowerCase(),
})).filter(({ value }) => value > 0);

/** The one the numbers are for: a serving is that much times what's in 100. */
function amountOfNumbers(nutrients, serving) {
  const row = nutrients.filter(({ per100, perServing }) => per100 > 0 && perServing > 0).sort((a, b) => b.per100 - a.per100)[0];
  const counted = row ? row.perServing / row.per100 * 100 : 0;
  return amountsIn(serving).find(({ value }) => Math.abs(value - counted) <= 0.06 * counted) || null;
}

const AS_SOLD = /\b(?:powder|dry|dried|uncooked|raw|mix|sachet|concentrate|granules|scoops?|as sold)\b/;

/**
 * Some labels are for the food once it's made up. Then this says how much of what's in the pack goes into that.
 * @returns {{ grams: number, times: number, withFood: boolean }|null} times: from the label's numbers to those for the same
 *   weight as sold. withFood: it's made with more than water, so the numbers aren't only for this food.
 */
function madeUpFrom({ nutrients, serving }) {
  const made = amountOfNumbers(nutrients || [], serving);
  if (!made) return null;
  const sold = amountsIn(serving).find(({ value, per, words }) => per === 'g' && made.value >= 1.5 * value && (made.per === 'ml' || AS_SOLD.test(words)));
  if (!sold) return null;
  return { grams: sold.value, times: made.value / sold.value, withFood: /\b(?:milk|juice|yogh?urt|eggs?|butter|margarine)\b(?! powder)/i.test(serving) };
}

/** "74.0 G" → "74g" */
const tidyServing = (text) => String(text || '').trim().replace(/(\d+)\.0+(?=\D|$)/g, '$1').replace(/(\d)\s+(?=(?:kg|g|ml|l)\b)/gi, '$1')
  .replace(/(\d)(KG|G|ML|L)\b/g, (_, digit, unit) => digit + unit.toLowerCase());

const listOf = (value) => (Array.isArray(value) ? value : String(value || '').split(/[,;\n]/)).map((word) => String(word || '').trim()).filter(Boolean);
const unique = (words) => { const seen = new Set(); return words.filter((word) => !seen.has(word.toLowerCase()) && seen.add(word.toLowerCase())); };

// Said after "less than": "less than 1g", "<0.1g"
const isRound = (value) => [0.01, 0.05, 0.1, 0.2, 0.5, 1, 2, 5, 10].includes(value);
/** Labels from before 25 December 2026 don't say which column "less than" was in. An amount like 3.2g was no "less than". */
function whichIsLess(row) {
  if (row.less !== true || isRound(row.per100) === isRound(row.perServing)) return row;
  return { ...row, less: isRound(row.per100) ? 'per100' : 'perServing' };
}

/**
 * Now and then a shop has g and mg mixed up in one of its columns: Coles says 54 mg of sodium for a 170 g tub of yoghurt, and
 * 32 g for 100 g of it. The other rows show how the columns should compare. In one that's a thousand times off, the wrong amount
 * is the one that makes no sense in the unit it's usually printed in: too much sodium, or too little protein.
 * @param {object|null} label - From here, or kept from before this was looked at
 */
function withUnitsRight(kept) {
  const label = kept && { ...kept, nutrients: (kept.nutrients || []).map(whichIsLess) };
  const compared = (label?.nutrients || []).filter(({ per100, perServing }) => per100 > 0 && perServing > 0).map((row) => ({ row, times: row.perServing / row.per100 }));
  if (compared.length < 3) return label;
  const usual = compared.map(({ times }) => times).sort((a, b) => a - b)[Math.floor(compared.length / 2)];
  const right = new Map();
  for (const { row, times } of compared) {
    const off = Math.log10(times / usual); // 3 when the serving's amount is a thousand times too large next to the other, -3 when it's too small
    if (Math.abs(Math.abs(off) - 3) > 0.2 || !NUTRIENTS.some(({ id, unit }) => id === row.id && unit === row.unit)) continue;
    const column = (off > 0) === (row.unit === 'mg') ? 'perServing' : 'per100';
    right.set(row, { ...row, [column]: round(row[column] * (row.unit === 'mg' ? 0.001 : 1000)) });
  }
  return right.size > 0 ? { ...label, nutrients: label.nutrients.map((row) => right.get(row) || row) } : label;
}

/**
 * Puts a label together.
 * @param {object[]} rows - [{ name, part, per100, perServing, daily }], with amounts as amountOf() takes them
 * @param {{ serving: string, servings: number, size: string }} about - size: the pack's, for when the serving doesn't say g or ml
 */
function labelFrom(rows, { serving, servings, size, ...rest }) {
  const one = servingAmount(serving), per = one?.per || servingAmount(size)?.per || 'g';
  const known = [], others = [];
  let calories = null;
  for (const row of rows) {
    const said = plain(row.name);
    if (!said) continue;
    const printed = NUTRIENTS.find((nutrient) => nutrient.said.test(said));
    const unit = printed?.unit;
    let per100 = inUnit(amountOf(row.per100), unit), perServing = inUnit(amountOf(row.perServing), unit);
    if (!per100 && !perServing) continue;
    // Some only say one of the two
    if (!per100 && one) per100 = { ...perServing, value: perServing.value / one.value * 100 };
    if (!perServing && one) perServing = { ...per100, value: per100.value * one.value / 100 };
    const entry = {
      id: printed?.id || said.replace(/ /g, '-'),
      name: printed?.name || String(row.name).replace(/\s*-\s*total$/i, '').replace(/\s+/g, ' ').trim(),
      unit: unit || per100?.unit || perServing?.unit || '',
      per100: per100 ? round(per100.value) : null,
      perServing: perServing ? round(perServing.value) : null,
      ...(row.daily >= 0 && row.daily !== null && { daily: row.daily }),
      ...((printed?.part || (!printed && row.part)) && { part: true }),
      ...((per100?.less || perServing?.less) && { less: per100?.less && perServing?.less ? 'both' : per100?.less ? 'per100' : 'perServing' }),
    };
    if (CALORIES.test(said)) { calories = entry; continue; }
    const list = printed ? known : others;
    if (!list.some(({ id }) => id === entry.id)) list.push(entry);
  }
  if (calories && !known.some(({ id }) => id === 'energy')) {
    const inKj = (value) => (value === null ? null : round(value * KJ_PER_KCAL));
    known.push({ ...calories, id: 'energy', name: 'Energy', unit: 'kJ', per100: inKj(calories.per100), perServing: inKj(calories.perServing) });
  }
  known.sort((a, b) => NUTRIENTS.findIndex(({ id }) => id === a.id) - NUTRIENTS.findIndex(({ id }) => id === b.id));

  const { nutrients: right } = withUnitsRight({ nutrients: known });
  const printedFor = one && rows.some((row) => amountOf(row.per100) && amountOf(row.perServing)) ? amountOfNumbers(right, serving) : null;
  const words = { ingredients: String(rest.ingredients || '').replace(/\s+/g, ' ').trim().slice(0, 1500), contains: unique(listOf(rest.contains)), mayContain: unique(listOf(rest.mayContain)), claims: unique(listOf(rest.claims)).slice(0, 16) };
  if (known.length === 0 && !words.ingredients && words.contains.length === 0) return null; // nothing on it
  return {
    serving: tidyServing(serving), servings: servings > 0 ? Number(servings) : null, per: printedFor?.per || per,
    nutrients: [...right, ...others],
    ...words,
    stars: rest.stars > 0 && rest.stars <= 5 ? Number(rest.stars) : null,
  };
}

/** Coles' answer to /products/details. Null for a product without a label. */
function readColesLabel(data, size) {
  const { nutrition, ingredients, allergens } = data || {}, rows = new Map();
  for (const panel of nutrition?.panels || []) {
    const about = `${panel.basis || ''} ${panel.title || ''}`;
    const column = /100/.test(about) ? 'per100' : /serv/i.test(about) ? 'perServing' : /di\b|daily/i.test(about) ? 'daily' : null;
    if (!column) continue;
    for (const { name, amount, unit, is_less_than: less, daily_intake_percent: daily, text } of panel.nutrients || []) {
      const row = rows.get(plain(name)) || { name };
      if (column === 'daily') { if (amount !== null && amount !== undefined) row.daily = amount; } else row[column] = { amount, unit, less, text };
      if (column === 'perServing' && daily !== null && daily !== undefined) row.daily = daily;
      rows.set(plain(name), row);
    }
  }
  // "Contains Gluten, Wheat\nMay Contain Egg, Peanut"
  const said = (pattern) => [...String(allergens || '').matchAll(pattern)].map((match) => match[1]).join(', ');
  return labelFrom([...rows.values()], {
    serving: nutrition?.serving_size, servings: nutrition?.servings_per_package, size: size || data?.size,
    ingredients, contains: said(/^\s*contains:?\s+(.+)$/gim), mayContain: said(/^\s*may (?:contain|be present):?\s+(.+)$/gim),
    claims: [data?.nutritional_claims, data?.dietary_claims, data?.lifestyle].flatMap(listOf),
    stars: parseFloat(data?.information?.health_star_rating),
  });
}

/** Woolworths' answer to /products/nutrition. Null for a product without a label. */
function readWoolworthsLabel(data, size) {
  const { nutrition, ingredients, dietary } = data || {};
  const amount = (said) => said && { amount: said.amount, unit: said.unit, less: said.qualifier === '<' };
  return labelFrom((nutrition?.nutrients || []).map((row) => ({ name: row.name, part: row.is_sub_nutrient, per100: amount(row.per_100) || undefined, perServing: amount(row.per_serving) || undefined })), {
    serving: nutrition?.serving_size, servings: nutrition?.servings_per_pack, size: size || data?.product?.package_size,
    ingredients, contains: dietary?.contains, mayContain: dietary?.may_contain,
    claims: [...listOf(dietary?.lifestyle), ...listOf(dietary?.allergen_free_claims)],
    stars: dietary?.health_star_rating,
  });
}

// Counted as carbohydrate on the label, with hardly any energy in them
const POLYOLS = /erythritol|xylitol|maltitol|sorbitol|isomalt|polyols?|allulose|polydextrose/;

/**
 * What a label says per 100, as plain numbers, or null when they don't belong together: the energy should follow from the
 * protein, fat and carbohydrate. That catches a number in the wrong column, or one that's missing.
 * @returns {{ kcal: number, protein: number, fat: number, carbs: number }|null}
 */
function numbersOn(label) {
  const per100 = (id) => { const row = label?.nutrients.find((nutrient) => nutrient.id === id); return row && row.per100 !== null ? (isLess(row, 'per100') ? row.per100 / 2 : row.per100) : null; };
  const [energy, protein, fat, carbs] = ['energy', 'protein', 'fat', 'carbs'].map(per100);
  if ([energy, protein, fat, carbs].includes(null) || protein + fat + carbs > 106) return null;
  const polyols = (label.nutrients || []).filter(({ id }) => POLYOLS.test(id)).reduce((sum, { per100: grams }) => sum + (grams || 0), 0);
  const most = 17 * protein + 37 * fat + 17 * carbs + 8 * (per100('fibre') || 0), least = most - 17 * Math.min(polyols, carbs);
  const room = Math.max(80, 0.2 * Math.max(energy, most));
  if (energy > most + room || energy < least - room) return null;
  return { kcal: energy / KJ_PER_KCAL, protein, fat, carbs };
}

module.exports = { readColesLabel, readWoolworthsLabel, withUnitsRight, numbersOn, madeUpFrom, KJ_PER_KCAL };
