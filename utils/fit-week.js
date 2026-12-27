/**
 * utils/fit-week.js
 * ==================
 * Sets the portions of all days of a plan. Each day is fitted to its own calories, protein, fat and carbs
 * (utils/portion-day.js). What a day by itself can't see is put right here:
 *
 * 1. The days together use what was bought. When the meals ask for more of a food than that, they get by with less.
 * 2. A day that can't reach its targets that way gets a bit of another food in a meal where it belongs (utils/goes-together.js): some
 *    olive oil on the vegetables, or a banana next to the toast. What's in the shop anyway goes first.
 * 3. Nobody buys another pack for the last few grams. When the days need just over a pack, they get by with one, as long as
 *    they stay on their targets.
 * 4. A dish that's there on more than one day has the same amounts on all of them, when the days can do with that.
 */

'use strict';

const { portionDay, mealTargets, gramsOf } = require('./portion-day');
const { fitPortions, plateFor, isCounted } = require('./fit-portions');
const { weightsOf, macrosOf } = require('./nutrition-facts');
const { placeFor } = require('./goes-together');
const { pieceFor } = require('./pieces');

const quiet = () => {};

// How far a day's total can be from its target before something is done about it
const FINE = { calories: 0.02, protein: 0.06, fat: 0.1, carbs: 0.08 };
const KINDS = Object.keys(FINE);

const ROUNDS = 6;          // of getting by with what was bought: less of one food means more of the others
const MOST_CHANGES = 5;    // to a day that can't reach its targets
const FOODS_TO_TRY = 5, SPARE_TO_TRY = 3, MEALS_TO_TRY = 2;
const FAR_OFF = 0.8;       // a day misses its targets by this much before its dishes get other proportions: 91% of the protein, say
const HELPS = 0.02;        // of a day's target, for an addition to be any help: 30g of spinach has 1g of protein
const BETTER = 0.85, NOTICED = 0.2; // what's left of the miss after a change, at most, and how much it's at least, unless that's all there was
const A_USUAL_MEAL = 600, A_BIT = 0.15; // kcal, and where between the least worth using and the most anyone would want an addition starts
const NO_COST = 0.5;       // dollars that are added to what a change costs, to weigh it against what it brings
const LARGEST_CUT = 0.4;   // of a food, to save a pack
const WORTH_IT = 0.3;      // dollars
const SLIPS = 0.3;         // how much further off a day may get for that, next to FINE
const MISS_COSTS = 5;      // dollars a day that's as far off again as FINE is worth
const SAME_IS_WORTH = 0.5; // how much further off a day may get for a dish that's the same every time: 15% too much fat instead of 10%, say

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
 * @param {{ dayNumber: number, chosen: object[] }[]} ask.days - Each day's meals, from utils/make-meals.js. They're left as they are.
 * @param {Map<string, object>} ask.facts - What each food comes to, by its normalised name
 * @param {object} ask.targets - A day's { calories, protein, fat, carbs }
 * @param {{ main: object, snack: object }} ask.perMeal - The same for one main meal and one snack
 * @param {Map<string, object>} ask.foods - What's in the shop, by the same name: { key, role, unit, there: how much of it is
 *   bought, steps: from priceSteps() in utils/price-steps.js, for when it takes more }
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
  const about = { facts, targets, perMeal }, fit = ({ dayNumber, chosen, isLoose }, caps, more = { isTrial: true }) => portionDay(dayNumber, chosen, { ...about, isLoose, mostOf: (item) => caps.get(item) ?? Infinity, ...more });
  const missOf = ({ totals }) => KINDS.reduce((sum, kind) => sum + (targets[kind] > 0 ? Math.max(0, Math.abs(totals[kind] / targets[kind] - 1) / FINE[kind] - 1) : 0), 0);
  const plansOf = (all) => all.map(({ plan }) => plan), amounts = (all) => amountsIn(plansOf(all), facts), bill = (all) => billFor(plansOf(all), { facts, foods });
  /** The items of a day with their portions, and the one from the meals as they were given. */
  const itemsOf = ({ day, plan }) => plan.meals.flatMap(({ items }, m) => items.map((item, i) => ({ item, given: day.chosen[m].items[i] })));

  // caps: the most there is of an item in a meal, in its own unit
  let caps = new Map(), state = days.map((day) => ({ day, plan: fit(day, caps) }));
  /** The days again, with the parts in less of the foods they're for. Only days that have those are fitted again. */
  const withLess = (parts) => {
    const next = new Map(caps), changed = new Set(), counted = new Map();
    state.forEach((one, d) => one.plan.meals.forEach(({ items }, m) => items.forEach((item, i) => {
      if (!parts.has(item.normalizedKey)) return;
      const { dish, items: own } = one.day.chosen[m], less = item.qty_value * parts.get(item.normalizedKey);
      changed.add(d);
      if (!isCounted(item.qty_unit)) { next.set(own[i], less); return; }
      next.set(own[i], Math.floor(less + 1e-6));
      const same = `${item.normalizedKey} ${dish === undefined ? `${d} ${m}` : `${dish} ${item.qty_value}`}`, group = counted.get(same) || { key: item.normalizedKey, items: [], left: less % 1, most: item.qty_value };
      group.items.push(own[i]); counted.set(same, group);
    })));
    // Whole slices: what's lost by rounding down goes back, one each to the meals that are the same
    for (const key of new Set([...counted.values()].map((group) => group.key))) {
      const groups = [...counted.values()].filter((group) => group.key === key).sort((a, b) => b.left - a.left), had = groups.reduce((sum, { items, most }) => sum + items.length * most, 0);
      let spare = Math.floor(had * parts.get(key) + 1e-6) - groups.reduce((sum, { items }) => sum + items.reduce((all, one) => all + next.get(one), 0), 0);
      for (const { items, most } of groups) if (spare >= items.length && next.get(items[0]) < most) { items.forEach((one) => next.set(one, next.get(one) + 1)); spare -= items.length; }
    }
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
    const { key, unit = 'g' } = food, numbers = facts.get(normalizedKey), room = plateFor(key.toLowerCase(), A_USUAL_MEAL), piece = pieceFor(key), grams = piece?.unit === 'egg' && food.eggGrams ? food.eggGrams : piece?.grams;
    if (!room) return null;
    const item = { key, normalizedKey, qty_value: piece ? 1 : Math.round(room[0] + A_BIT * (room[1] - room[0])), qty_unit: piece ? piece.unit : unit, stateHint: numbers.state === 'dry' ? 'dry' : 'as_pack', ...(piece && { unitGrams: grams }) };
    const { kcal, p, f, c } = macrosOf(item, numbers), brings = { calories: kcal, protein: p, fat: f, carbs: c };
    return KINDS.some((kind) => brings[kind] >= HELPS * targets[kind]) ? { item, brings } : null;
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
  const has = (meal, { normalizedKey }) => meal.items.some((one) => one.normalizedKey === normalizedKey);
  const withMore = (day, isIt, item) => ({ ...day, chosen: day.chosen.map((meal, m) => (isIt(meal, m) ? { ...meal, items: [...meal.items, { ...item }] } : meal)) });
  /**
   * What can be changed about a day to get more of a food: { days: [[which, the day]], caps, text }. A meal only gets it where it belongs, and
   * the same dish on another day gets it as well, so it's still one recipe.
   */
  const waysToAdd = (d, item) => {
    const { day, plan } = state[d], own = itemsOf({ day, plan }).filter(({ item: one, given }) => one.normalizedKey === item.normalizedKey && caps.has(given));
    const more = own.length > 0 ? [{ days: [[d, day]], caps: new Map([...caps].filter(([given]) => !own.some((one) => one.given === given))), text: `more ${item.key}` }] : [];
    const meals = day.chosen.map((meal, m) => ({ meal, m, place: has(meal, item) ? null : placeFor(item.key, { type: meal.type, name: meal.name, foods: meal.items.map(({ key }) => key) }) }))
      .filter(({ place }) => place).sort((a, b) => a.meal.items.length - b.meal.items.length).slice(0, MEALS_TO_TRY);
    return [...more, ...meals.map(({ meal: { dish, name }, m, place }) => {
      const extra = { ...item, ...(place === 'aside' && { aside: true }) }, isSame = (meal) => dish !== undefined && meal.dish === dish && !has(meal, item);
      return { days: [[d, withMore(day, (_, i) => i === m, extra)], ...state.flatMap(({ day: other }, e) => (e !== d && other.chosen.some(isSame) ? [[e, withMore(other, isSame, extra)]] : []))], caps, text: `${item.key} with "${name}"` };
    })];
  };
  state.forEach((_, d) => {
    for (let changes = 0; changes < MOST_CHANGES && missOf(state[d].plan) > 0; changes += 1) {
      const miss = missOf(state[d].plan), cost = bill(state), weighed = (ways) => ways.map((way) => {
        const next = [...state];
        for (const [e, day] of way.days) next[e] = { day, plan: fit(day, way.caps) };
        const left = missOf(next[d].plan), worse = way.days.reduce((sum, [e]) => sum + (e === d ? 0 : Math.max(0, missOf(next[e].plan) - missOf(state[e].plan))), 0);
        return { ...way, state: next, left: left + worse, worth: (miss - left - worse) / (NO_COST + Math.max(0, bill(next) - cost)) };
      }).filter(({ left }) => left <= miss * BETTER && miss - left >= Math.min(miss, NOTICED)).sort((a, b) => b.worth - a.worth)[0];
      const { day } = state[d], best = weighed(helpersFor(state[d].plan).flatMap((item) => waysToAdd(d, item))) || (miss > FAR_OFF && !day.isLoose && weighed([{ days: [[d, { ...day, isLoose: true }]], caps, text: 'other proportions in its dishes' }]));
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

  // ── 4. The same dish on more than one day ──
  /** All days again, with one set of portions for a dish on all its days, but for the meals that need their own. */
  const unite = (apart) => {
    const meals = state.flatMap(({ day }) => day.chosen.map((meal) => (apart.has(meal) ? { ...meal, dish: `${meal.dish}, day ${day.dayNumber}` } : meal))), dayAt = state.flatMap(({ day }) => day.chosen.map(() => day));
    const kcal = state.flatMap(({ day }) => { const { mealCalories } = mealTargets(day.chosen, about); return day.chosen.map(mealCalories); }), at = (meal) => meals.indexOf(meal);
    const fitted = fitPortions({ meals, targets, mealCalories: (meal) => kcal[at(meal)], macrosOf: (item) => macrosOf(item, facts.get(item.normalizedKey)), gramsOf, mostOf: (item) => caps.get(item) ?? Infinity, dayOf: (meal) => dayAt[at(meal)].dayNumber, isLoose: (meal) => Boolean(dayAt[at(meal)].isLoose) });
    return state.map((one) => { const isSet = fitted.filter((_, m) => dayAt[m] === one.day).map((meal, m) => ({ ...meal, dish: one.day.chosen[m].dish })); return { ...one, isSet, plan: portionDay(one.day.dayNumber, isSet, { ...about, isSet: true, isTrial: true }) }; });
  };
  /** How much more or less a meal has of everything than its day would give it. */
  const movedBy = (meal, own) => ['kcal', 'protein', 'fat', 'carbs'].reduce((sum, kind, k) => sum + Math.abs(meal[`subtotal_${kind}`] - own[`subtotal_${kind}`]) / targets[KINDS[k]] / FINE[KINDS[k]], 0);
  const dishes = state.flatMap(({ day }) => day.chosen.map(({ dish }) => dish)), isAgain = ({ dish }) => dish !== undefined && dishes.indexOf(dish) !== dishes.lastIndexOf(dish), apart = new Set();
  while (state.some(({ day }) => day.chosen.some((meal) => isAgain(meal) && !apart.has(meal)))) {
    const united = unite(apart), further = united.map(({ plan }, d) => missOf(plan) - Math.max(missOf(state[d].plan), SAME_IS_WORTH));
    if (further.every((one) => one <= 0) && bill(united) <= bill(state) + WORTH_IT) { state = united; break; }
    // The day that's furthest off gets its own amounts of one dish: the one that changed the most. In a long plan that's a few days at a time.
    const next = state.flatMap(({ day, plan }, d) => day.chosen.map((meal, m) => ({ d, meal, off: further[d], by: movedBy(united[d].plan.meals[m], plan.meals[m]) }))).filter(({ meal }) => isAgain(meal) && !apart.has(meal)).sort((a, b) => b.off - a.off || b.by - a.by);
    next.filter(({ d, off }, i) => i === 0 || (off > 0 && next.findIndex((one) => one.d === d) === i)).slice(0, Math.ceil(state.length / 3)).forEach(({ meal }) => apart.add(meal));
  }
  return {
    said, cost: bill(state), miss: state.reduce((sum, { plan }) => sum + missOf(plan), SAME_IS_WORTH * apart.size),
    finish: () => state.map(({ day, isSet }) => (isSet ? portionDay(day.dayNumber, isSet, { ...about, log, isSet: true }) : fit(day, caps, { log }))),
  };
}

module.exports = { fitWeek, billFor };
