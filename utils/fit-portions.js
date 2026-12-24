/**
 * utils/fit-portions.js
 * ======================
 * Sets how much of each food goes in a day's meals, so the day lands on its calories, protein, fat and carbs together.
 *
 * The meal planner's own amounts are a rough start: main meals came out up to a third too small, and scaling a whole
 * meal up to its calories pushed protein far over. Here every food can move on its own:
 *
 * - the day's four totals count the most, then each meal's share of the calories
 * - the recipe's proportions are kept as far as that allows
 * - no food goes outside what someone would put on a plate
 * - eggs, slices and the like stay whole, and weights are round numbers
 */

'use strict';

// Grams or ml of a food in one meal of about 600 kcal: the least worth using, and the most anyone would want.
// The first match counts. Bigger meals can have more (see limitsFor).
const PLATE = [
  [/\boil\b|butter(?! ?milk)|margarine|ghee|mayo|dressing|aioli/, (name) => (/peanut|almond|cashew|nut\b/.test(name) ? [8, 40] : [3, 18])],
  [/protein powder|whey|casein|collagen|wp[ic]\b/, [15, 45]],
  [/almond (?:meal|flour)|coconut flour/, [10, 60]],
  [/(?:almond|soy|oat|rice|coconut|skim|light|lite|fat|cream|macadamia) milk|\bmilk\b/, (name) => (/coconut/.test(name) ? [30, 150] : [60, 350])],
  [/cottage|ricotta|quark|skyr/, [40, 220]],
  [/cheese|cheddar|feta|fetta|mozzarella|parmesan|halloumi|haloumi|brie/, [10, 45]],
  [/yogurt|yoghurt|kefir/, [50, 300]],
  [/honey|syrup|sugar|jam\b|marmalade|nutella/, [4, 25]],
  [/\bcream\b/, [10, 60]],
  [/soy sauce|fish sauce|vinegar|mustard|pesto|curry paste|tomato paste|miso|tahini|hummus|sriracha|stock/, [4, 45]],
  [/sauce|passata|salsa|(?:diced|canned|crushed|chopped) tomato/, [30, 180]],
  [/almonds?\b|walnut|cashew|peanut|pistachio|pecan|macadamia|hazelnut|\bnuts?\b|seeds?\b|pepita|linseed|granola/, [5, 40]],
  [/avocado/, [25, 120]],
  [/chickpea|kidney bean|black bean|cannellini|butter bean|bean mix|baked beans|lentil/, [40, 200]],
  [/cauliflower rice/, [60, 300]],
  [/\brice\b|pasta|penne|spaghetti|noodle|quinoa|couscous|oats?\b|muesli|barley|bulgur|polenta/, [25, 110]], // dry: cooked weights are allowed for below
  [/bread|toast|wrap|tortilla|bun\b|roll\b|bagel|muffin/, [30, 140]],
  [/bacon|ham\b|salami|smoked salmon|prosciutto/, [20, 90]],
  [/chicken|beef|pork|lamb|turkey|fish|salmon|tuna|prawn|mince|steak|kangaroo|tofu|tempeh|cod|snapper|barramundi/, (_, mealKcal) => (mealKcal < 450 ? [40, 180] : [75, 240])],
  [/lettuce|leaves|spinach|rocket|kale|greens\b|sprouts/, [15, 120]],
  [/\beggs?\b/, [50, 200]],
  [/potato|kumara|pumpkin|corn|peas/, [60, 350]],
  [/dates?\b|raisin|sultana|dried|cranberr/, [8, 50]],
  [/banana|apple|orange|berr|mango|grape|pear|peach|kiwi|melon|pineapple|fruit|plum|apricot/, [40, 220]],
  [/garlic|ginger|herbs?|parsley|basil|coriander|mint\b|dill|chilli|spice|cumin|paprika|cinnamon|turmeric|oregano|seasoning|pepper\b(?!s)|salt|powder|extract/, null],
];
const ANYTHING = [20, 260];
const COOKED = /\b(?:cooked)\b/;

// How far off a total can be before it matters as much as the next one, as a share of the target
const DAY = { kcal: 0.012, p: 0.03, f: 0.06, c: 0.045 };
const MEAL_KCAL = 0.10;
const PROPORTIONS = 0.9;

const clamp = (value, low, high) => Math.min(high, Math.max(low, value));

/** True for what's counted rather than weighed: 2 eggs, 3 slices. */
const isCounted = (unit) => !/^(?:g|ml|kg|l|grams?|millilit(?:er|re)s?)$/i.test(String(unit || 'g').trim());

/**
 * The least of a food that's worth using in a meal and the most anyone would want, in g or ml.
 * @param {string} name - In lower case
 * @param {number} mealKcal - What the meal should come to
 * @returns {[number, number]|null} Null for seasoning: that's there for flavour
 */
function plateFor(name, mealKcal, isCooked = false) {
  const rule = PLATE.find(([pattern]) => pattern.test(name));
  if (rule && rule[1] === null) return null;
  let [least, most] = typeof rule?.[1] === 'function' ? rule[1](name, mealKcal) : rule?.[1] || ANYTHING;
  if (isCooked && most === 110) [least, most] = [70, 320];
  return [least, most * clamp(mealKcal / 600, 1, 1.8)];
}

/** The least and most of an item, as multiples of the planner's amount. */
function limitsFor(item, grams, mealKcal) {
  const name = String(item.key || '').toLowerCase().replace(/_/g, ' '), plate = plateFor(name, mealKcal, COOKED.test(`${name} ${item.stateHint || ''}`));
  if (!plate || grams <= 0) return { low: 0.7, high: 1.6, fixed: true }; // seasoning only follows the size of the meal
  // The planner may have a reason for going past these, but not far past
  const least = Math.min(plate[0], grams), most = Math.max(plate[1], Math.min(grams, plate[1] * 1.3));
  return { low: clamp(least / grams, 0.3, 1), high: clamp(most / grams, Math.min(1, most / grams), 3.5) };
}

/** How finely an amount is worth weighing out. */
function stepFor(amount, unit) {
  if (isCounted(unit)) return 1;
  if (amount < 15) return 1;
  if (amount < 200) return 5;
  return 10;
}

const roundTo = (value, step) => Math.max(step, Math.round(value / step) * step);
/** An amount in round numbers as a multiple of the planner's, and no more than there is. */
function whole({ start, most }, amount, step) {
  const near = roundTo(amount, step);
  return (near > most * start + 1e-9 ? Math.max(1, Math.floor(most * start / step) * step) : near) / start;
}

/**
 * @param {object} day
 * @param {object[]} day.meals - [{ name, type, items: [{ key, qty_value, qty_unit, ... }] }]
 * @param {{ calories: number, protein: number, fat: number, carbs: number }} day.targets
 * @param {(meal: object) => number} day.mealCalories - What each meal should come to
 * @param {(item: object, mealItems: object[]) => { p: number, f: number, c: number, kcal: number }} day.macrosOf
 * @param {(item: object) => number} day.gramsOf
 * @param {(item: object) => number} [day.mostOf] - The most there is of an item, in its own unit
 * @returns {object[]} The same meals with new amounts
 */
function fitPortions({ meals, targets, mealCalories, macrosOf, gramsOf, mostOf = () => Infinity }) {
  const goal = { kcal: targets.calories, p: targets.protein, f: targets.fat, c: targets.carbs };
  const kinds = Object.keys(goal).filter((kind) => goal[kind] > 0);
  const parts = meals.flatMap((meal, m) => (meal.items || []).filter((item) => item && item.qty_value > 0).map((item) => {
    const macros = macrosOf(item, meal.items), { low, high, ...rest } = limitsFor(item, gramsOf(item), mealCalories(meal)), most = mostOf(item) / item.qty_value;
    return { item, m, macros, start: item.qty_value, x: 1, ...rest, low: Math.min(low, most), high: Math.min(high, most), most };
  }));
  if (parts.length === 0 || !kinds.length) return meals;

  const wanted = meals.map(mealCalories);
  // How big each meal is next to what it should be. A food's proportion is judged against this, not the planner's size.
  const size = meals.map((_, m) => {
    const kcal = parts.filter((part) => part.m === m).reduce((sum, part) => sum + part.macros.kcal, 0);
    return kcal > 0 ? clamp(wanted[m] / kcal, 0.4, 2.8) : 1;
  });

  // Less for a total that these foods can't reach, or it would drag the others off with it
  const care = Object.fromEntries(kinds.map((kind) => [kind, 1]));
  const solve = (free) => {
    const total = Object.fromEntries(kinds.map((kind) => [kind, parts.reduce((sum, part) => sum + part.macros[kind] * part.x, 0)]));
    const mealTotal = meals.map((_, m) => parts.reduce((sum, part) => (part.m === m ? sum + part.macros.kcal * part.x : sum), 0));
    for (let round = 0; round < 400; round++) {
      let moved = 0;
      for (const part of free) {
        // The best amount of this food with the others as they are: every term is a square, so there's one lowest point
        const { macros, m } = part; let slope = 0, curve = 0;
        for (const kind of kinds) {
          const weight = care[kind] / (DAY[kind] * goal[kind]) ** 2;
          slope += weight * macros[kind] * (total[kind] - goal[kind]); curve += weight * macros[kind] ** 2;
        }
        const mealWeight = wanted[m] > 0 ? 1 / (MEAL_KCAL * wanted[m]) ** 2 : 0;
        slope += mealWeight * macros.kcal * (mealTotal[m] - wanted[m]); curve += mealWeight * macros.kcal ** 2;
        const keep = 1 / (PROPORTIONS * size[m]) ** 2 * (part.fixed ? 40 : 1);
        slope += keep * (part.x - size[m]); curve += keep;
        const x = clamp(part.x - slope / curve, part.low, part.high), change = x - part.x;
        if (change === 0) continue;
        part.x = x; moved = Math.max(moved, Math.abs(change));
        for (const kind of kinds) total[kind] += macros[kind] * change;
        mealTotal[m] += macros.kcal * change;
      }
      if (moved < 1e-5) break;
    }
  };

  parts.forEach((part) => { part.x = clamp(size[part.m], part.low, part.high); });
  for (let round = 0; round < 6; round++) {
    solve(parts);
    for (const kind of kinds) {
      if (kind === 'kcal') continue;
      const off = Math.abs(parts.reduce((sum, part) => sum + part.macros[kind] * part.x, 0) / goal[kind] - 1) / DAY[kind];
      care[kind] = off > 2 ? 2 / off : 1;
    }
  }
  // Whole eggs and slices first, so the foods that can be weighed make up the difference
  const counted = parts.filter((part) => isCounted(part.item.qty_unit)), weighed = parts.filter((part) => !counted.includes(part));
  for (const part of counted) part.x = whole(part, part.x * part.start, 1);
  if (counted.length > 0 && weighed.length > 0) solve(weighed);
  for (const part of weighed) { const amount = part.x * part.start; part.x = whole(part, amount, stepFor(amount, part.item.qty_unit)); }
  settle(parts, { goal, kinds, wanted, size, care });

  const amounts = new Map(parts.map((part) => [part.item, Math.round(part.x * part.start)]));
  return meals.map((meal) => ({ ...meal, items: (meal.items || []).map((item) => (amounts.has(item) ? { ...item, qty_value: amounts.get(item) } : item)) }));
}

/** Rounding leaves small gaps. One step more or less of a food here and there closes them. */
function settle(parts, { goal, kinds, wanted, size, care }) {
  const miss = () => {
    const off = kinds.reduce((sum, kind) => sum + care[kind] * ((parts.reduce((all, part) => all + part.macros[kind] * part.x, 0) - goal[kind]) / (DAY[kind] * goal[kind])) ** 2, 0);
    const meals = wanted.reduce((sum, kcal, m) => sum + (kcal > 0 ? ((parts.reduce((all, part) => (part.m === m ? all + part.macros.kcal * part.x : all), 0) - kcal) / (MEAL_KCAL * kcal)) ** 2 : 0), 0);
    return off + meals + parts.reduce((sum, part) => sum + ((part.x - size[part.m]) / (PROPORTIONS * size[part.m])) ** 2 * (part.fixed ? 40 : 1), 0);
  };
  let now = miss();
  for (let round = 0; round < 60; round++) {
    let best = null;
    for (const part of parts) {
      const amount = part.x * part.start, step = stepFor(amount, part.item.qty_unit) / part.start;
      for (const x of [part.x - step, part.x + step]) {
        if (x * part.start < 0.99 || x < part.low - 1e-9 || x > part.high + step || x > part.most + 1e-9) continue;
        const was = part.x; part.x = x; const then = miss(); part.x = was;
        if (then < now - 1e-6 && (!best || then < best.then)) best = { part, x, then };
      }
    }
    if (!best) return;
    best.part.x = best.x; now = best.then;
  }
}

module.exports = { fitPortions, plateFor, isCounted };
