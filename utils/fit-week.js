/**
 * utils/fit-week.js
 * ==================
 * Sets the portions of all days of a plan. Each day is fitted to its own calories, protein, fat and carbs
 * (utils/portion-day.js). What a day by itself can't see is put right here:
 *
 * 1. The days together use what was bought. When the meals ask for more of a food than that, they get by with less.
 * 2. A day that can't reach its targets that way gets more of something, or a bit of another food in a meal where it belongs:
 *    some peanut butter at breakfast, or some olive oil at dinner. What's in the shop anyway goes first. A dish with chicken doesn't
 *    get tuna as well, and pasta gets no rice, unless the day would be far from its targets without that.
 * 3. Nobody buys another pack for the last few grams. When the days need just over a pack, they get by with one, as long as
 *    they stay on their targets.
 */

'use strict';

const { portionDay } = require('./portion-day');
const { plateFor } = require('./fit-portions');
const { weightsOf, macrosOf } = require('./nutrition-facts');

const quiet = () => {};

// How far a day's total can be from its target before something is done about it
const FINE = { calories: 0.02, protein: 0.05, fat: 0.08, carbs: 0.06 };
const KINDS = Object.keys(FINE);

const ROUNDS = 6;          // of getting by with what was bought: less of one food means more of the others
const MOST_CHANGES = 5;    // to a day that can't reach its targets
const FOODS_TO_TRY = 5, SPARE_TO_TRY = 3, MEALS_TO_TRY = 2;
const ONE_IS_ENOUGH = new Set(['protein', 'carbs']); // in a dish
const FAR_OFF = 0.8;       // a day misses its targets by this much before a dish gets a second one: 91% of the protein, say
const BETTER = 0.85;       // what's left of the miss after a change, at most
const NO_COST = 0.5;       // dollars that are added to what a change costs, to weigh it against what it brings
const LARGEST_CUT = 0.4;   // of a food, to save a pack
const WORTH_IT = 0.3;      // dollars
const SLIPS = 0.3;         // how much further off a day may get for that, next to FINE
const MISS_COSTS = 5;      // dollars a day that's as far off again as FINE is worth

const ANY_TIME = /\b(?:bread|toast|eggs?|avocados?|cheese|wraps?)\b/i;
const FOR_BREAKFAST = /\b(?:milk|yogh?urt|kefir|skyr|honey|jam|syrup|oats?|muesli|granola|cereal|weet\w*|corn ?flakes|bananas?|apples?|\w*berr(?:y|ies)|mango(?:e?s)?|grapes?|pears?|peach(?:es)?|oranges?|mandarins?|kiwi\w*|melon|watermelon|pineapple|fruit|dates?|raisins?|sultanas?|(?:peanut|almond|cashew|nut) butter|almonds?|cashews?|walnuts?|hazelnuts?|pecans?|peanuts?|nuts?|seeds?|protein powder|whey\w*|cocoa)\b/i;
/** Whether a food can go along with a meal without making it another dish. */
const goesWith = (name, type) => ANY_TIME.test(name) || FOR_BREAKFAST.test(name) === /breakfast|snack/i.test(type);

/** How much the days take of each food, the way it's bought. */
function amountsIn(plans, facts) {
  const sums = new Map();
  for (const item of plans.flatMap(({ meals }) => meals).flatMap(({ items }) => items)) {
    const { eaten, bought } = weightsOf(item), key = item.normalizedKey;
    sums.set(key, (sums.get(key) || 0) + (facts.get(key)?.state === 'cooked' ? eaten : bought));
  }
  return sums;
}

/** The place in a food's steps that covers an amount: the last one when none does. */
function stepAt(steps, amount) {
  const at = steps.findIndex(({ upTo }) => upTo >= amount - 1e-6);
  return at < 0 ? steps.length - 1 : at;
}

/** What the packs for a number of days cost. */
const billFor = (plans, { facts, foods }) => [...amountsIn(plans, facts)].reduce((sum, [key, amount]) => {
  const steps = foods.get(key)?.steps;
  if (!steps?.length) return sum;
  const { cost, upTo } = steps[stepAt(steps, amount)];
  return sum + cost * Math.max(1, amount / upTo);
}, 0);

/**
 * @param {object} ask
 * @param {{ dayNumber: number, chosen: object[] }[]} ask.days - Each day's meals, from utils/tidy-meals.js. They're left as they are.
 * @param {Map<string, object>} ask.facts - What each food comes to, by its normalised name
 * @param {object} ask.targets - A day's { calories, protein, fat, carbs }
 * @param {{ main: object, snack: object }} ask.perMeal - The same for one main meal and one snack
 * @param {Map<string, object>} ask.foods - What's in the shop, by the same name: { key, role, unit, there: how much of it is
 *   bought, steps: from priceSteps() in utils/week-shop.js, for when it takes more }
 * @returns {object[]} Each day as portionDay() gives it
 */
function fitWeek(ask) {
  // Sometimes the days get further with the meals' own portions, when what they need more of comes in the same pack
  const [best] = [true, false].map((isFrugal) => fitOnce({ ...ask, isFrugal })).sort((a, b) => a.cost + MISS_COSTS * a.miss - b.cost - MISS_COSTS * b.miss);
  best.said.forEach((text) => ask.log?.(text, 'INFO', 'PORTIONS'));
  return best.finish();
}

/** One way to go about it. isFrugal: starts with getting by with what was bought. */
function fitOnce({ days, facts, targets, perMeal, foods, log = quiet, isFrugal }) {
  const said = [];
  const fit = ({ dayNumber, chosen }, caps, say = quiet) => portionDay(dayNumber, chosen, { facts, targets, perMeal, log: say, mostOf: (item) => caps.get(item) ?? Infinity });
  const missOf = ({ totals }) => KINDS.reduce((sum, kind) => sum + (targets[kind] > 0 ? Math.max(0, Math.abs(totals[kind] / targets[kind] - 1) / FINE[kind] - 1) : 0), 0);
  const plansOf = (all) => all.map(({ plan }) => plan), amounts = (all) => amountsIn(plansOf(all), facts), bill = (all) => billFor(plansOf(all), { facts, foods });
  /** The items of a day with their portions, and the one from the meals as they were given. */
  const itemsOf = ({ day, plan }) => plan.meals.flatMap(({ items }, m) => items.map((item, i) => ({ item, given: day.chosen[m].items[i] })));

  // caps: the most there is of an item in a meal, in its own unit
  let caps = new Map(), state = days.map((day) => ({ day, plan: fit(day, caps) }));
  /** The days again, with the parts in less of the foods they're for. Only days that have those are fitted again. */
  const withLess = (parts) => {
    const next = new Map(caps), changed = new Set();
    state.forEach((one, d) => itemsOf(one).forEach(({ item, given }) => {
      if (!parts.has(item.normalizedKey)) return;
      next.set(given, item.qty_value * parts.get(item.normalizedKey));
      changed.add(d);
    }));
    return { caps: next, state: state.map((one, d) => (changed.has(d) ? { ...one, plan: fit(one.day, next) } : one)) };
  };

  // ── 1. What was bought ──
  for (let round = 0; isFrugal && round < ROUNDS; round += 1) {
    const over = [...amounts(state)].map(([key, amount]) => [key, (foods.get(key)?.there ?? Infinity) / amount]).filter(([, part]) => part < 0.999);
    if (over.length === 0) break;
    ({ caps, state } = withLess(new Map(over)));
  }

  // ── 2. Days that are short of something ──
  const extras = [...foods].filter(([key, { role }]) => role !== 'flavour' && facts.has(key)).map(([normalizedKey, food]) => {
    const { key, unit = 'g' } = food, about = facts.get(normalizedKey), room = plateFor(key.toLowerCase(), perMeal.main.calories), isEgg = /\beggs?\b/i.test(key) && !/\b(?:whites?|noodles?)\b/i.test(key);
    if (!room) return null;
    const amount = isEgg ? 1 : Math.round(room[0] + 0.3 * (room[1] - room[0]));
    const item = { key, normalizedKey, qty_value: amount, qty_unit: isEgg ? 'egg' : unit, stateHint: about.state === 'dry' ? 'dry' : 'as_pack', ...(isEgg && food.eggGrams && { unitGrams: food.eggGrams }) };
    const { kcal, p, f, c } = macrosOf(item, about);
    return { item, brings: { calories: kcal, protein: p, fat: f, carbs: c } };
  }).filter(Boolean);
  /** The foods that have most of what a day is short of, and least of what it has enough of. Also the best ones that there's some left of. */
  const helpersFor = ({ totals }) => {
    const gap = KINDS.map((kind) => (targets[kind] > 0 ? (1 - totals[kind] / targets[kind]) / FINE[kind] : 0)), used = amounts(state);
    const helpers = extras.map(({ item, brings }) => {
      const parts = KINDS.map((kind) => (targets[kind] > 0 ? brings[kind] / targets[kind] / FINE[kind] : 0)), size = Math.hypot(...parts);
      return { item, fits: size > 0 ? parts.reduce((sum, part, k) => sum + part * gap[k], 0) / size : 0 };
    }).filter(({ fits }) => fits > 0).sort((a, b) => b.fits - a.fits).map(({ item }) => item);
    const isLeft = ({ normalizedKey, qty_value: amount }) => (used.get(normalizedKey) || 0) + amount <= (foods.get(normalizedKey).there ?? 0);
    return [...new Set([...helpers.slice(0, FOODS_TO_TRY), ...helpers.filter(isLeft).slice(0, SPARE_TO_TRY)])];
  };
  const roleOf = ({ normalizedKey }) => foods.get(normalizedKey)?.role;
  /** Whether a meal has its main protein or its starch already, and this would be another one. */
  const isSecond = (item, meal) => ONE_IS_ENOUGH.has(roleOf(item)) && meal.items.some((other) => roleOf(other) === roleOf(item));
  /** What can be changed about a day to get more of a food. suits: only where it doesn't make a mess of the dish */
  const waysToAdd = ({ day, plan }, item, suits) => {
    const own = itemsOf({ day, plan }).filter(({ item: one, given }) => one.normalizedKey === item.normalizedKey && caps.has(given));
    const more = own.length > 0 ? [{ day, caps: new Map([...caps].filter(([given]) => !own.some((one) => one.given === given))), text: `more ${item.key}` }] : [];
    const meals = day.chosen.map((meal, m) => ({ meal, m })).filter(({ meal }) => goesWith(item.key, meal.type) && !meal.items.some(({ normalizedKey }) => normalizedKey === item.normalizedKey) && !(suits && isSecond(item, meal)))
      .sort((a, b) => a.meal.items.length - b.meal.items.length).slice(0, MEALS_TO_TRY);
    return [...more, ...meals.map(({ m }) => ({ day: { ...day, chosen: day.chosen.map((meal, i) => (i === m ? { ...meal, items: [...meal.items, { ...item }] } : meal)) }, caps, text: `${item.key} with "${day.chosen[m].name}"` }))];
  };
  state.forEach((_, d) => {
    for (let changes = 0; changes < MOST_CHANGES && missOf(state[d].plan) > 0; changes += 1) {
      const miss = missOf(state[d].plan), cost = bill(state);
      const bestOf = (suits) => helpersFor(state[d].plan).flatMap((item) => waysToAdd(state[d], item, suits)).map((way) => {
        const next = state.with(d, { day: way.day, plan: fit(way.day, way.caps) }), left = missOf(next[d].plan);
        return { ...way, state: next, left, worth: (miss - left) / (NO_COST + Math.max(0, bill(next) - cost)) };
      }).filter(({ left }) => left <= miss * BETTER).sort((a, b) => b.worth - a.worth)[0];
      const best = bestOf(true) || (miss > FAR_OFF && bestOf(false));
      if (!best) break;
      ({ caps, state } = best);
      said.push(`Day ${state[d].day.dayNumber} was short of a target, so there's ${best.text}`);
    }
  });

  // ── 3. The last few grams ──
  const tried = new Set();
  for (;;) {
    const [next] = [...amounts(state)].map(([key, amount]) => {
      const steps = foods.get(key)?.steps || [], at = stepAt(steps, amount);
      return at > 0 && { key, part: steps[at - 1].upTo / amount, saves: steps[at].cost - steps[at - 1].cost };
    }).filter((one) => one && !tried.has(one.key) && one.part >= 1 - LARGEST_CUT && one.saves >= WORTH_IT).sort((a, b) => b.saves - a.saves);
    if (!next) break;
    const trial = withLess(new Map([[next.key, next.part]]));
    const isFine = trial.state.every((one, d) => one === state[d] || missOf(one.plan) <= Math.max(missOf(state[d].plan), SLIPS));
    if (isFine && bill(trial.state) <= bill(state) - WORTH_IT) ({ caps, state } = trial);
    else tried.add(next.key);
  }
  return { said, cost: bill(state), miss: state.reduce((sum, { plan }) => sum + missOf(plan), 0), finish: () => state.map(({ day }) => fit(day, caps, log)) };
}

module.exports = { fitWeek, billFor, goesWith };
