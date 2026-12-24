/**
 * utils/tidy-meals.js
 * ====================
 * Puts the meal planner's answer in order: which meal each one is, a name that says what's in it, and amounts in
 * grams, ml or whole pieces.
 */

'use strict';

const { tidyName, isFromTheTap } = require('./search-terms');
const { madeUp } = require('./stock');

const SLOTS = [
  ['Breakfast', /^(?:b|breakfast|brunch|brekkie)\b/i],
  ['Lunch', /^(?:l|lunch)\b/i],
  ['Dinner', /^(?:d|dinner|supper|tea)\b/i],
  ['Snack', /^(?:s\d?|snack\d?|morning|afternoon|evening|dessert|pre|post)\b/i],
];
const slotIn = (text) => SLOTS.find(([, pattern]) => pattern.test(String(text || '').trim()))?.[0];

// "Snack 2", "Lunch - Day 1", "Main meal"
const JUST_A_SLOT = /^(?:day \d+\W*)?(?:main |mid[- ]?(?:morning|afternoon) |morning |afternoon |evening |high[- ]protein |healthy )*(?:breakfast|brunch|lunch|dinner|supper|tea|snack|dessert|meal|dish|[bldms])s?\W*(?:\d+|day \d+)?$/i;

// Amounts the planner is asked not to use, and what they come to
const MEASURES = [
  [/^(?:g|grams?|gm|gr)$/, 'g', 1],
  [/^(?:ml|mls|millilit(?:er|re)s?)$/, 'ml', 1],
  [/^(?:kg|kgs|kilos?|kilograms?)$/, 'g', 1000],
  [/^(?:l|lit(?:er|re)s?)$/, 'ml', 1000],
  [/^(?:tbsp|tbs|tablespoons?)$/, 'ml', 15],
  [/^(?:tsp|teaspoons?)$/, 'ml', 5],
  [/^(?:pinch(?:es)?|dash(?:es)?)$/, 'g', 1],
];

function tidyItem(item) {
  if (!item || typeof item.key !== 'string' || !item.key.trim() || isFromTheTap(item.key)) return null;
  let amount = Number(item.qty_value), unit = String(item.qty_unit || 'g').toLowerCase().trim();
  if (!(amount > 0)) return null;
  const measure = MEASURES.find(([pattern]) => pattern.test(unit));
  if (measure) { amount *= measure[2]; unit = measure[1]; }
  const stock = madeUp(item.key, amount, unit); // 5g of stock powder is 250ml of stock
  return stock ? { ...item, key: stock.key, qty_value: stock.amount, qty_unit: stock.unit } : { ...item, key: item.key.trim(), qty_value: amount, qty_unit: unit };
}

// Not what a dish is called after
const ON_THE_SIDE = /\b(?:oil|butter|margarine|salt|pepper(?!s)|spice|herbs?|garlic|ginger|sauce|passata|paste|stock|vinegar|mustard|honey|syrup|sugar|sweetener|seasoning|cumin|paprika|cinnamon|turmeric|oregano|basil|parsley|coriander|chilli|lemon|lime|juice|mayonnaise|dressing|powder|extract|flour|seeds?)\b/;
const MAIN_PROTEIN = /\b(?:chicken|beef|pork|lamb|turkey|salmon|tuna|fish|prawns?|steak|mince|eggs?|tofu|tempeh|kangaroo|ham|bacon|chickpeas?|lentils?|beans)\b/;
const NOT_SAID = /\b(?:canned|frozen|fresh|dried|dry|low fat|reduced fat|fat free|light|lean|extra|virgin|natural|unsweetened|fillets?|florets|in \w+|free range|skim|full cream)\b/g;

/** "Chicken breast, brown rice and broccoli" */
function nameFrom(items, weightOf) {
  const foods = items.map((item) => ({ name: tidyName(item.key).replace(NOT_SAID, ' ').replace(/\s+/g, ' ').trim(), weight: weightOf(item) }))
    .filter(({ name }) => name);
  const main = foods.filter(({ name }) => !ON_THE_SIDE.test(name));
  const solid = main.filter(({ name }) => !/\bmilk$/.test(name));
  const pick = (solid.length > 1 ? solid : main.length ? main : foods)
    .sort((a, b) => MAIN_PROTEIN.test(b.name) - MAIN_PROTEIN.test(a.name) || b.weight - a.weight)
    .map(({ name }) => name).filter((name, i, all) => all.indexOf(name) === i).slice(0, 3);
  const text = pick.length > 1 ? `${pick.slice(0, -1).join(', ')} and ${pick.at(-1)}` : pick[0] || '';
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/**
 * @param {object[]} meals - The planner's answer for one day
 * @param {(item: object) => number} weightOf - Grams of an item, to tell what the dish is mostly made of
 * @returns {object[]} Meals with a type ('Breakfast', 'Snack 2'), a name that no other meal that day has, and tidy items
 */
function tidyMeals(meals, weightOf) {
  const tidy = (meals || []).filter((meal) => Array.isArray(meal?.items))
    .map((meal, i) => ({ ...meal, items: meal.items.map(tidyItem).filter(Boolean), type: slotIn(meal.type) || slotIn(meal.name) || SLOTS[Math.min(i, 3)][0] }))
    .filter((meal) => meal.items.length > 0);

  const snacks = tidy.filter((meal) => meal.type === 'Snack').length;
  let snack = 0;
  const taken = new Set();
  return tidy.map((meal) => {
    const type = meal.type === 'Snack' && snacks > 1 ? `Snack ${++snack}` : meal.type;
    const given = String(meal.name || '').replace(/^(?:breakfast|lunch|dinner|snack(?: \d)?)\s*[:–-]\s*/i, '').trim();
    const base = given && !JUST_A_SLOT.test(given) ? given.charAt(0).toUpperCase() + given.slice(1) : nameFrom(meal.items, weightOf) || type;
    // Recipes and ticked-off meals are kept by name, so two the same would share them
    const name = taken.has(base.toLowerCase()) ? `${base} (${type.toLowerCase()})` : base;
    taken.add(base.toLowerCase()); taken.add(name.toLowerCase());
    return { ...meal, type, name };
  });
}

module.exports = { tidyMeals };
