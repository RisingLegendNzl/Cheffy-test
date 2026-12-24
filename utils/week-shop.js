/**
 * utils/week-shop.js
 * ===================
 * Decides what goes in the one shop for all days of a plan: which foods, and how many packs of each.
 *
 * The AI writes a longer list than is needed, the most important foods first (utils/plan-prompts.js). Here that's cut down
 * with the shop's real prices, until it costs what the budget is for. What counts is the total at the checkout, so foods are
 * bought by the pack: using up a pack that's paid for is free, and one gram more takes another. The calories and macros of
 * the whole plan always have to be there, and some of every kind of food.
 */

'use strict';

const { costOf, parseSize } = require('./product-checker');
const { usableGrams } = require('./pack-weight');

const MOST_PACKS = 20;
const cents = (value) => Math.round(value * 100) / 100;
const clamp = (value, low, high) => Math.min(high, Math.max(low, value));

/**
 * What more and more of a food costs in whole packs, the fewest dollars first. Only of the products that are the food itself:
 * the ones chooseProduct() in utils/product-checker.js picks from.
 * @param {object[]} products - From lookFor() in utils/find-product.js
 * @param {string} food - What the plan calls it
 * @param {number} most - The most the plan could use, in grams or ml
 * @returns {{ upTo: number, cost: number, product: object, units: number }[]} upTo: how much of the food that gives
 */
function priceSteps(products, food, most) {
  const best = Math.max(...products.map((product) => product._matchScore ?? 0)), ways = [];
  for (const product of products.filter(({ price, _matchScore }) => price > 0 && best - (_matchScore ?? 0) <= 0.1 + 1e-9)) {
    const pack = product.pack_grams || parseSize(product.size)?.value, holds = pack ? usableGrams(product, pack, food) : Infinity;
    const spare = product.size === 'each' ? 0.25 : 0.01; // as in packsToBuy()
    for (let units = 1; units <= MOST_PACKS; units += 1) {
      ways.push({ upTo: holds * (units + spare), cost: cents(costOf(product, units)), product, units });
      if (holds * units >= most) break;
    }
  }
  ways.sort((a, b) => a.cost - b.cost || b.upTo - a.upTo);
  return ways.reduce((steps, way) => (steps.length === 0 || way.upTo > steps.at(-1).upTo ? [...steps, way] : steps), []);
}

const KINDS = ['kcal', 'p', 'f', 'c', 'veg', 'fruit']; // the last two in grams, and there can be more of those than asked for
const FLOORS = new Set([4, 5]);
// How far off a total can be before it matters as much as the next one, and what's near enough. Each day's portions are
// fitted to its own targets afterwards (utils/fit-portions.js).
const AIM = { kcal: 0.01, p: 0.03, f: 0.05, c: 0.04, veg: 0.1, fruit: 0.1 };
const NEAR = { kcal: [0.985, 1.02], p: [0.97, 1.12], f: [0.93, 1.08], c: [0.93, 1.06], veg: [0.95, Infinity], fruit: [0.95, Infinity] };
const PULL = 0.25, USE_UP = 4; // how much the list's own proportions count next to that, and using up a pack of what doesn't keep
const isFlavour = ({ role }) => role === 'flavour';

/** What a gram of a food adds to each of KINDS. */
const partsOf = ({ per, role }) => KINDS.map((kind) => per[kind] ?? (kind === role ? 1 : 0));
const weightsFor = (goal) => KINDS.map((kind) => (goal[kind] > 0 ? 1 / (AIM[kind] * goal[kind]) ** 2 : 0));

/**
 * Gives a function that works out how much of each food to use, with no more of it than its cap. No cap means it isn't there.
 * useUp: the caps are what's bought, so fresh food goes up to them.
 */
function solverFor(foods, goal) {
  const per = foods.map(partsOf), wanted = KINDS.map((kind) => goal[kind] || 0), weight = weightsFor(goal);
  return (caps, start, useUp) => {
    const amounts = new Float64Array(foods.length), total = KINDS.map(() => 0);
    const listed = foods.reduce((sum, food, i) => (caps[i] > 0 ? sum + food.want * per[i][0] : sum), 0);
    const size = clamp(wanted[0] / (listed || 1), 0.5, 3); // with fewer foods, there's more of each
    const put = (i, amount) => { for (let k = 0; k < KINDS.length; k += 1) total[k] += per[i][k] * (amount - amounts[i]); amounts[i] = amount; };
    const lows = foods.map((food, i) => Math.min(caps[i], isFlavour(food) ? food.want : food.least));
    foods.forEach((food, i) => { if (caps[i] > 0) put(i, clamp(start?.[i] || food.want * size, lows[i], isFlavour(food) ? lows[i] : caps[i])); });
    for (let round = 0; round < 150; round += 1) {
      let moved = 0;
      for (let i = 0; i < foods.length; i += 1) {
        if (!(caps[i] > 0) || isFlavour(foods[i])) continue;
        // The best amount of this food with the others as they are: every term is a square, so there's one lowest point
        const all = useUp && foods[i].fresh, want = all ? caps[i] : foods[i].want * size, keep = (all ? USE_UP : PULL) / (want * want), was = amounts[i];
        let slope = keep * (was - want), curve = keep;
        for (let k = 0; k < KINDS.length; k += 1) {
          if (FLOORS.has(k) && total[k] >= wanted[k]) continue;
          slope += weight[k] * per[i][k] * (total[k] - wanted[k]); curve += weight[k] * per[i][k] ** 2;
        }
        put(i, clamp(was - slope / curve, lows[i], caps[i]));
        moved = Math.max(moved, Math.abs(amounts[i] - was) / want);
      }
      if (moved < 1e-3) break;
    }
    return { amounts, total };
  };
}

/** The fewest foods of a kind that a shop with this many foods has. */
const fewestOf = (role, foods) => ({ protein: Math.max(2, Math.round(foods * 0.24)), carbs: Math.max(2, Math.round(foods * 0.24)), veg: Math.max(2, Math.round(foods * 0.24)), fruit: Math.max(1, Math.round(foods * 0.12)), fat: 1 }[role] || 0);

const WORTH_IT = 0.2;    // dollars. For less than that, the list stays as it is.
const ENOUGH = 0.95;     // of the least there has to be of what they asked for
const HELPERS = 4;       // foods that are tried to make up for another one
const PLACE = 20;        // dollars a place on the list is worth, between the first food and none at all
const JARS = 2;          // seasonings that are bought at least, however many there are at home
const IDLE = 0.1;        // the place of a seasoning that no dish on the menu has
const JAR_LOYALTY = 2;   // the first seasonings are in most dishes, so with these the place always counts

/**
 * @param {object} ask
 * @param {object[]} ask.foods - The most important first: { key, role, per: { kcal, p, f, c } of a gram, want: grams the list
 *   asks for, least and most: grams that make sense in the whole plan, fresh: true for what doesn't keep, steps: from
 *   priceSteps() }. One step of no cost is a food that's at home. staple: true for olive oil, salt and pepper, which always stay
 *   and don't count as one of the foods. asked: true for what they asked for, which stays too. idle: true for a seasoning that no
 *   dish has, so it's the first to go.
 * @param {{ kcal: number, p: number, f: number, c: number, veg: number, fruit: number }} ask.goal - For all days together. veg and
 *   fruit are the fewest grams of those.
 * @param {number} ask.aim - What the shop may cost. Foods come off until it does.
 * @param {number} ask.mostFoods - Without what's only there for its taste
 * @param {number} ask.fewestFoods - None come off after that, whatever it costs
 * @param {number} ask.mostFlavours - The same two for what is there for its taste. It adds nothing to the macros, so it would all be
 * @param {number} ask.fewestFlavours   the first to go, and what's left is a pile of plain food. There's no limit to what's at home, and
 *   what's there counts for the fewest, but not for all of them: dried herbs don't make up for garlic and lemon.
 * @param {number} ask.loyalty - How much a food's place on the list counts next to its price
 * @returns {{ foods: { key: string, amount: number, cost: number, product: object, units: number }[], dropped: string[], cost: number, met: boolean }}
 *   met: whether the foods come to the calories and macros
 */
function chooseFoods({ foods: listed, goal, aim, mostFoods, fewestFoods, mostFlavours = Infinity, fewestFlavours = 3, loyalty }) {
  const foods = listed.filter(({ steps }) => steps.length > 0), solve = solverFor(foods, goal), weight = weightsFor(goal), per = foods.map(partsOf);
  // How much each one matters by its place on the list, next to the others of its sort
  const place = foods.map((food) => { const sort = foods.filter((other) => isFlavour(other) === isFlavour(food)); return food.idle ? IDLE : 1 - 0.75 * sort.indexOf(food) / Math.max(1, sort.length - 1); });
  const isIn = (state, flavours = false) => foods.filter((food, i) => state.levels[i] >= 0 && !food.staple && isFlavour(food) === flavours);
  const isFree = ({ steps: [first] }) => first.cost === 0;
  const missOf = (total) => KINDS.reduce((sum, kind, k) => {
    const share = goal[kind] > 0 ? total[k] / goal[kind] : 1, [low, high] = NEAR[kind];
    return sum + ((Math.max(0, low - share) + Math.max(0, share - high)) / AIM[kind]) ** 2;
  }, 0);
  const capOf = (i, level) => (level < 0 ? 0 : Math.min(foods[i].most, foods[i].steps[level].upTo));

  /** What the shop comes to with these many packs at most. levels: a place in each food's steps, or -1 for none. */
  const lookAt = (most, start, useUp = true) => {
    const { amounts, total } = solve(most.map((level, i) => capOf(i, level)), start, useUp);
    const levels = most.map((level, i) => (level < 0 ? -1 : foods[i].steps.findIndex(({ upTo }, step) => step === level || upTo >= amounts[i] - 1e-6)));
    return { levels, amounts, total, miss: missOf(total), cost: levels.reduce((sum, level, i) => (level < 0 ? sum : sum + foods[i].steps[level].cost), 0) };
  };

  let state = lookAt(foods.map(({ steps }) => steps.length - 1), null, false); // as much as the list asks for
  state = lookAt(state.levels, state.amounts);
  const isFine = ({ miss }) => miss <= state.miss * 1.02 + 1e-9; // no worse than it is, when that isn't quite there

  /** The shop with less of a food or none, and if need be a pack more of another. Null when that doesn't work out. */
  const withLess = (i, level) => {
    const most = state.levels.with(i, level), next = lookAt(most, state.amounts);
    if (isFine(next)) return next;
    const helpers = foods.map((food, j) => {
      if (j === i || most[j] < 0 || most[j] + 1 >= food.steps.length || isFlavour(food)) return null;
      const extra = capOf(j, most[j] + 1) - capOf(j, most[j]);
      let gain = 0, size = 0;
      KINDS.forEach((kind, k) => {
        const step = per[j][k] * extra, gap = (goal[kind] || 0) - next.total[k];
        if (FLOORS.has(k) && gap <= 0) return;
        gain += weight[k] * gap * step; size += weight[k] * step * step;
      });
      const part = clamp(gain / (size || 1), 0, 1);
      return { j, worth: (2 * part * gain - part * part * size) / Math.max(0.1, food.steps[most[j] + 1].cost - food.steps[most[j]].cost) };
    }).filter((helper) => helper?.worth > 0).sort((a, b) => b.worth - a.worth).slice(0, HELPERS);
    // Where the targets can't be reached anyway, the few calories in a jar don't decide which ones stay
    return helpers.map(({ j }) => lookAt(most.with(j, most[j] + 1), next.amounts)).filter(isFine).sort((a, b) => a.cost - b.cost)[0] || (isFlavour(foods[i]) && state.miss > 0 ? next : null);
  };

  /** The shop after the best thing to leave out. isFull: for the number of foods, rather than for the money. Then it's 'foods' or 'flavours'. */
  const leaveOut = (isFull) => {
    const foodsIn = isIn(state), flavoursIn = isIn(state, true), jars = flavoursIn.filter((food) => !isFree(food)).length;
    const fewestJars = Math.max(Math.min(JARS, fewestFlavours), fewestFlavours - (flavoursIn.length - jars));
    let best = null;
    foods.forEach((food, i) => {
      const level = state.levels[i], { cost } = food.steps[level] || {}, forTaste = isFlavour(food);
      if (level < 0 || food.staple || (isFull ? food.asked || forTaste !== (isFull === 'flavours') || (forTaste && isFree(food)) : cost === 0)) return;
      const isSpare = forTaste ? isFull || jars > fewestJars
        : (isFull || foodsIn.length > fewestFoods) && foodsIn.filter(({ role }) => role === food.role).length > fewestOf(food.role, fewestFoods); // some of every kind stays
      const tries = [
        ...(!isFull && level > 0 && (!food.asked || food.steps[level - 1].upTo >= ENOUGH * food.least) ? [level - 1] : []), // a pack less
        ...(!food.asked && isSpare ? [-1] : []),
      ];
      for (const to of tries) {
        const next = withLess(i, to), saving = next && state.cost - next.cost;
        if (!next || (!isFull && saving < WORTH_IT)) continue;
        const lost = Math.max(0.05, 1 - next.amounts[i] / state.amounts[i]); // of the food
        const counts = forTaste ? JAR_LOYALTY : loyalty, score = isFull ? saving - PLACE * counts * place[i] : saving / (lost * place[i] ** counts);
        if (!best || score > best.score) best = { ...next, score };
      }
    });
    return best;
  };

  for (const isFull of ['foods', 'flavours', false]) {
    while (isFull === 'foods' ? isIn(state).length > mostFoods : isFull ? isIn(state, true).filter((food) => !isFree(food)).length > mostFlavours : state.cost > aim) {
      const next = leaveOut(isFull);
      if (!next) break;
      state = next;
    }
  }
  const inShop = foods.flatMap(({ key, steps }, i) => (state.levels[i] < 0 ? [] : [{ key, amount: state.amounts[i], ...steps[state.levels[i]] }]))
    .map(({ key, amount, cost, product, units }) => ({ key, amount, cost, product, units }));
  const names = new Set(inShop.map(({ key }) => key));
  return { foods: inShop, dropped: listed.map(({ key }) => key).filter((key) => !names.has(key)), cost: cents(state.cost), met: state.miss === 0 };
}

module.exports = { priceSteps, chooseFoods };
