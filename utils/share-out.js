/**
 * utils/share-out.js
 * ===================
 * Shares the foods of the shop out over the days of the plan. Every day is planned by itself (utils/plan-prompts.js), so each
 * gets foods that come to its own calories and macros, and together they use up what was bought.
 *
 * The list says on which days a food is for. Where there isn't enough for all of those, it goes to fewer, the ones with a dish that
 * needs it first, and where a food was left out of the shop, others take its place.
 */

'use strict';

const KINDS = ['kcal', 'p', 'f', 'c'];
const OFF = { kcal: 0.015, p: 0.05, f: 0.08, c: 0.06 };  // how far off a day's total can be before it matters as much as the next one
const NEAR = { kcal: 0.03, p: 0.07, f: 0.1, c: 0.08 };   // and what's near enough
const USE_UP = 0.1;    // the same for how much is used of a food
const TOO_MUCH = 0.01; // and for more than there is
const EVENLY = 0.6;    // and for one day's part next to the others
const EVERY_DAY = ['protein', 'carbs', 'veg'];
const NEARLY = 0.1;    // of a portion: two tins of 110g do for two days
const MORE_FOODS = 3;  // that a day can get when it doesn't come to its targets

const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
const isFlavour = ({ role }) => role === 'flavour';

const isNeeded = ({ needed = [] }, day) => needed.includes(day);
/** The least of a food on a day: a proper portion for every dish that's about it. */
const leastOn = ({ least, most, needed = [], proper = 0 }, day) => Math.min(most, Math.max(least, proper * needed.filter((one) => one === day).length));

/** Which days each food is for: a list of days for every food. */
function daysFor(foods, days) {
  const every = Array.from({ length: days }, (_, i) => i + 1), load = new Map(every.map((day) => [day, {}]));
  const has = (day, role) => load.get(day)[role] || 0;
  const take = (food, day, chosen) => { chosen.push(day); load.get(day)[food.role] = has(day, food.role) + 1; };
  const portions = (food) => Math.max(1, Math.floor(food.there / food.least + NEARLY)); // there's enough for

  const chosenFor = foods.map((food) => {
    const asked = every.filter((day) => food.days.includes(day)), wished = asked.length > 0 ? asked : every;
    if (isFlavour(food)) return wished;
    const count = clamp(wished.length, Math.ceil(food.amount / food.most - 0.01), Math.min(days, portions(food))), chosen = [];
    while (chosen.length < count) {
      const gap = (day) => Math.min(days, ...chosen.map((other) => Math.abs(other - day)));
      const [next] = every.filter((day) => !chosen.includes(day))
        .sort((a, b) => isNeeded(food, b) - isNeeded(food, a) || wished.includes(b) - wished.includes(a) || has(a, food.role) - has(b, food.role) || gap(b) - gap(a) || a - b);
      take(food, next, chosen);
    }
    return chosen;
  });
  for (const role of EVERY_DAY) {
    for (const day of every.filter((one) => has(one, role) === 0)) {
      const [i] = foods.map((food, at) => at).filter((at) => foods[at].role === role && chosenFor[at].length < portions(foods[at]))
        .sort((a, b) => foods[b].amount / foods[b].least / chosenFor[b].length - foods[a].amount / foods[a].least / chosenFor[a].length);
      if (i !== undefined) take(foods[i], day, chosenFor[i]);
    }
  }
  return chosenFor;
}

/** Sets the amounts in parts, each { f, d, x, low }: a food on a day, and the least of it. The totals of the days come first, then using up the foods. */
function setAmounts(parts, foods, goal, days) {
  const weight = KINDS.map((kind) => (goal[kind] > 0 ? 1 / (OFF[kind] * goal[kind]) ** 2 : 0)), per = foods.map((food) => KINDS.map((kind) => food.per[kind]));
  const total = Array.from({ length: days }, () => KINDS.map(() => 0)), used = foods.map(() => 0), count = foods.map(() => 0);
  for (const { f, d, x } of parts) { KINDS.forEach((_, k) => { total[d][k] += per[f][k] * x; }); used[f] += x; count[f] += 1; }
  for (let round = 0; round < 300; round += 1) {
    let moved = 0;
    for (const part of parts) {
      const { f, d, x, low } = part, food = foods[f], share = food.amount / count[f];
      // The best amount with the others as they are: every term is a square, so there's one lowest point
      const even = 1 / (EVENLY * share) ** 2, use = 1 / (USE_UP * food.amount) ** 2, over = used[f] > food.there ? 1 / (TOO_MUCH * food.there) ** 2 : 0;
      let slope = even * (x - share) + use * (used[f] - food.amount) + over * (used[f] - food.there), curve = even + use + over;
      for (let k = 0; k < KINDS.length; k += 1) { slope += weight[k] * per[f][k] * (total[d][k] - goal[KINDS[k]]); curve += weight[k] * per[f][k] ** 2; }
      const next = clamp(x - slope / curve, low, food.most), change = next - x;
      if (change === 0) continue;
      part.x = next; used[f] += change; moved = Math.max(moved, Math.abs(change) / share);
      for (let k = 0; k < KINDS.length; k += 1) total[d][k] += per[f][k] * change;
    }
    if (moved < 1e-3) break;
  }
  const missOf = (sums) => KINDS.reduce((sum, kind, k) => sum + (goal[kind] > 0 ? Math.max(0, Math.abs(sums[k] / goal[kind] - 1) - NEAR[kind]) / OFF[kind] : 0), 0);
  const tooMuch = foods.reduce((sum, { there }, f) => sum + Math.max(0, used[f] / there - 1.02) / USE_UP, 0);
  return { parts, misses: total.map(missOf), miss: total.reduce((sum, sums) => sum + missOf(sums), 0) + tooMuch };
}

/**
 * @param {object} ask
 * @param {object[]} ask.foods - { key, role, per: { kcal, p, f, c } of a gram, amount: how much the plan uses, there: how much was
 *   bought, days: the ones the list has it on, least and most: grams that make sense in one day. needed: the days with a dish that's
 *   about it, twice when there are two, and proper: how much each of those dishes should have at least }
 * @param {{ kcal: number, p: number, f: number, c: number }} ask.goal - For one day
 * @param {number} ask.days
 * @returns {{ key: string, amount: number }[][]} Each day's foods. A flavouring comes with all there is.
 */
function shareOut({ foods, goal, days }) {
  const main = foods.filter((food) => !isFlavour(food)), chosen = daysFor(foods, days);
  const start = main.flatMap((food, f) => chosen[foods.indexOf(food)].map((day) => { const low = leastOn(food, day); return { f, d: day - 1, low, x: clamp(food.amount / chosen[foods.indexOf(food)].length, low, food.most) }; }));
  let state = setAmounts(start, main, goal, days);
  for (let d = 0; d < days; d += 1) {
    for (let more = 0; more < MORE_FOODS && state.misses[d] > 0; more += 1) {
      const here = new Set(state.parts.filter((part) => part.d === d).map(({ f }) => f));
      const [best] = main.map((_, f) => f).filter((f) => !here.has(f))
        .map((f) => setAmounts([...state.parts.map((part) => ({ ...part })), { f, d, low: main[f].least, x: main[f].least }], main, goal, days))
        .sort((a, b) => a.miss - b.miss);
      if (!best || best.miss >= state.miss * 0.9) break;
      state = best;
    }
  }
  const used = main.map((_, f) => state.parts.reduce((sum, part) => sum + (part.f === f ? part.x : 0), 0));
  return Array.from({ length: days }, (_, d) => foods.flatMap((food, i) => {
    if (isFlavour(food)) return chosen[i].includes(d + 1) ? [{ key: food.key, amount: food.amount }] : [];
    const part = state.parts.find(({ f, d: on }) => on === d && main[f] === food);
    return part ? [{ key: food.key, amount: part.x * Math.min(1, food.there / used[part.f]) }] : [];
  }));
}

module.exports = { shareOut };
