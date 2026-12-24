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
 * useUp: the caps are what's bought, so fresh food goes up to them. least: how much there has to be of each, when that's there.
 */
function solverFor(foods, goal) {
  const per = foods.map(partsOf), wanted = KINDS.map((kind) => goal[kind] || 0), weight = weightsFor(goal);
  return (caps, start, useUp, least) => {
    const amounts = new Float64Array(foods.length), total = KINDS.map(() => 0);
    const listed = foods.reduce((sum, food, i) => (caps[i] > 0 ? sum + food.want * per[i][0] : sum), 0);
    const size = clamp(wanted[0] / (listed || 1), 0.5, 3); // with fewer foods, there's more of each
    const put = (i, amount) => { for (let k = 0; k < KINDS.length; k += 1) total[k] += per[i][k] * (amount - amounts[i]); amounts[i] = amount; };
    const lows = foods.map((food, i) => Math.min(caps[i], isFlavour(food) ? food.want : least[i]));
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
const PROPER = 0.75, ON_THE_SIDE = 0.3; // of a portion, for a dish that's about a food and for one that has it on the side
// What a food is worth to the dishes on the menu, where 1 is a whole dish
const A_SIDE = 0.2;      // what a dish loses without its vegetable, or something on top
const ITS_SIDE = 0.4;    // when that's in its name
const A_TASTE = 0.08;    // without one of its seasonings
const ITS_NAME = 0.2;    // when that's in its name
const LAST_TASTE = 0.3;  // and when it has too few of those left
const A_PART = 0.1;      // what a food adds that no dish is about, for every day the list has it on
const ASKED_FOR = 3;     // times that for the dish they asked for, and nothing takes its place
const AGAIN = 0.8;       // a dish that takes the place of another, every time it's in the plan already: less when it may be there more often
const A_SPARE = 0.3;     // a spare counts as being there a little: it's new, but it isn't what they'd have had
const BY_ITSELF = 0.2;   // the first food on the list, apart from all that
const NO_HARM = 0.01;    // one dish less can leave more for the others, so there's nothing against it
const A_FEW_MORE = 1.2;  // times as many foods as there should be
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
 * @param {{ id?: string, kind?: string, needs: { key: string, makesIt: boolean, isNamed?: boolean }[], tastes?: string[], named?: string[], fewest?: number, weight: number, isSpare?: boolean, isAsked?: boolean }[]} [ask.dishes]
 *   What each dish on the menu can't do without, and what it's seasoned with: fewest of those at least, and the named ones are in its
 *   name. makesIt: see utils/mend-menu.js. Salmon with potatoes isn't a dish anymore without the salmon, so one dish goes as a whole
 *   before three of them lose something. id: the same for a dish that's there twice. kind: only a breakfast can take a breakfast's
 *   place. isSpare: for when one of the others can't be made. isAsked: they asked for it, or for what it's about.
 * @param {number[]} [ask.repeats] - How many times the same breakfast, and the same lunch or dinner, can be there
 * @param {number} [ask.limit] - Once the shop costs no more than this, nothing goes that a dish is worth more than:
 * @param {number} [ask.aDish]   what that is, in dollars. It's twice as much below what the budget starts at:
 * @param {number} [ask.from]
 * @returns {{ foods: { key: string, amount: number, cost: number, product: object, units: number }[], dropped: string[], cost: number, met: boolean }}
 *   met: whether the foods come to the calories and macros
 */
function chooseFoods({ foods: listed, goal, aim, mostFoods, fewestFoods, mostFlavours = Infinity, fewestFlavours = 3, loyalty, dishes = [], repeats = [3, 2], limit = aim, from = 0, aDish = 6 }) {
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

  // Each dish as places in foods, for what the shop is worth to the menu
  const at = (key) => foods.findIndex((food) => food.key === key);
  const menu = dishes.map(({ id, kind = 'main', needs, tastes = [], named = [], fewest = 1, weight: counts, isSpare = false, isAsked = false }, n) => ({ id: id ?? n, kind, counts, isSpare, isAsked, fewest, parts: needs.map(({ key, ...part }) => ({ i: at(key), ...part })), tastes: tastes.map(at).filter((i) => i >= 0), named: named.map(at).filter((i) => i >= 0) }));
  const inDishes = new Set(menu.flatMap(({ parts, tastes }) => [...parts.map(({ i }) => i), ...tastes]));
  const goesAlong = foods.map((food, i) => (inDishes.has(i) || isFlavour(food) ? 0 : A_PART * (food.days?.length || 0)));
  const wholeWith = (levels) => menu.filter(({ parts }) => parts.every(({ i, makesIt }) => !makesIt || (i >= 0 && levels[i] >= 0)));
  /** What the dishes need of each food: a proper portion of what they're about, and of the rest no more than the list asks for. */
  const enoughFor = (whole) => {
    const main = foods.map(() => 0), side = foods.map(() => 0);
    for (const { parts, isSpare } of whole) if (!isSpare) for (const { i, makesIt } of parts) if (i >= 0) (makesIt ? main : side)[i] += 1;
    return foods.map(({ want, most, portion = 0 }, i) => { const own = main[i] * PROPER * portion; return Math.min(most, Math.max(own, Math.min(want, own + side[i] * ON_THE_SIDE * portion))); });
  };
  /** What a dish is worth with this in the shop: 1 with enough of what it's about, its vegetables and its taste. */
  const worthOf = ({ parts, tastes, named, fewest }, levels, enough) => {
    const full = Math.min(1, ...parts.filter(({ i, makesIt }) => makesIt && enough[i] > 0).map(({ i }) => capOf(i, levels[i]) / enough[i]));
    const sides = parts.filter(({ i, makesIt }) => !makesIt && (i < 0 || levels[i] < 0)).reduce((sum, { isNamed }) => sum + (isNamed ? ITS_SIDE : A_SIDE), 0), left = tastes.filter((i) => levels[i] >= 0).length;
    const bland = A_TASTE * (tastes.length - left) + ITS_NAME * named.filter((i) => levels[i] < 0).length + LAST_TASTE * Math.max(0, Math.min(fewest, tastes.length) - left);
    return full * (1 - Math.min(0.6, sides)) * (1 - Math.min(0.9, bland));
  };
  /** What a shop is worth to the menu. A dish that can't be made has a spare in its place, or one of another day, and that's worth less every time. */
  const valueOf = (levels) => {
    const whole = new Set(wholeWith(levels)), enough = enoughFor([...whole]);
    let sum = goesAlong.reduce((all, value, i) => all + (levels[i] >= 0 ? value : 0), 0);
    for (const kind of new Set(menu.map((dish) => dish.kind))) {
      const pool = new Map(), most = repeats[kind === 'main' ? 1 : 0], again = 1 - AGAIN / most, gone = [];
      for (const dish of menu.filter((one) => one.kind === kind)) {
        if (!whole.has(dish)) { if (!dish.isSpare) gone.push(dish.counts); continue; }
        const known = pool.get(dish.id), one = known || { worth: worthOf(dish, levels, enough), times: dish.isSpare ? A_SPARE : 0 };
        if (!known) pool.set(dish.id, one);
        if (!dish.isSpare) { one.times += 1; sum += dish.counts * (dish.isAsked ? ASKED_FOR : 1) * one.worth; }
      }
      for (const counts of gone) {
        const best = [...pool.values()].filter(({ times }) => times < most || (kind !== 'main' && most > 1)).reduce((a, b) => (b.worth * again ** b.times > (a ? a.worth * again ** a.times : 0) ? b : a), null);
        if (!best) break;
        sum += counts * best.worth * again ** best.times; best.times += 1;
      }
    }
    return sum;
  };

  /** What the shop comes to with these many packs at most. levels: a place in each food's steps, or -1 for none. */
  const lookAt = (most, start, useUp = true) => {
    const enough = enoughFor(wholeWith(most)), { amounts, total } = solve(most.map((level, i) => capOf(i, level)), start, useUp, foods.map(({ least }, i) => Math.max(least, enough[i])));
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
    const worthNow = valueOf(state.levels);
    let best = null;
    foods.forEach((food, i) => {
      const level = state.levels[i], { cost } = food.steps[level] || {}, forTaste = isFlavour(food);
      if (level < 0 || food.staple || (isFull ? food.asked || forTaste !== (isFull === 'flavours') || (forTaste && isFree(food)) : cost === 0)) return;
      const isSpare = forTaste ? isFull || jars > fewestJars
        : (isFull || foodsIn.length > fewestFoods) && foodsIn.filter(({ role }) => role === food.role).length > (menu.length > 0 && food.role === 'fat' ? 0 : fewestOf(food.role, fewestFoods)); // some of every kind stays. With a menu, nuts are only there for their dishes.
      const tries = [
        ...(!isFull && level > 0 && (!food.asked || food.steps[level - 1].upTo >= ENOUGH * food.least) ? [level - 1] : []), // a pack less
        ...(!food.asked && isSpare ? [-1] : []),
      ];
      for (const to of tries) {
        const next = withLess(i, to), saving = next && state.cost - next.cost;
        if (!next || (!isFull && saving < WORTH_IT)) continue;
        const lost = Math.max(0.05, 1 - next.amounts[i] / state.amounts[i]); // of the food
        const counts = forTaste ? JAR_LOYALTY : loyalty, byItself = lost * place[i] ** counts;
        // By what it is to the dishes on the menu, and without those by its place on the list
        const harm = menu.length > 0 ? Math.max(NO_HARM, BY_ITSELF * byItself + worthNow - valueOf(state.levels.with(i, to))) : byItself;
        const score = !isFull ? saving / harm : menu.length > 0 ? saving - aDish * harm : saving - PLACE * counts * place[i];
        if (!best || score > best.score) best = { ...next, score };
      }
    });
    return best;
  };

  /** The shop with something back in it that a dish needs, for the money there is. Null when nothing's worth it. */
  const putBack = () => {
    const worthNow = valueOf(state.levels), gone = (i) => i >= 0 && state.levels[i] < 0;
    const tries = menu.flatMap(({ parts, tastes }) => { const missing = parts.filter(({ i, makesIt }) => makesIt && gone(i)).map(({ i }) => i); return missing.length > 0 ? [missing] : [...parts.map(({ i }) => i), ...tastes].filter(gone).map((i) => [i]); });
    let best = null;
    for (const missing of new Map(tries.map((one) => [[...one].sort().join(), one])).values()) {
      const next = lookAt(state.levels.map((level, i) => (missing.includes(i) ? foods[i].steps.length - 1 : level)), state.amounts), gain = valueOf(next.levels) - worthNow, score = gain / Math.max(0.1, next.cost - state.cost);
      const fits = ['foods', 'flavours'].every((sort) => countIn(next, sort) <= Math.max(countIn(state, sort), A_FEW_MORE * mostOf[sort]));
      if (gain > 0.05 && fits && isFine(next) && next.cost <= limit && score * worthAt(next.cost) >= 1 && (!best || score > best.score)) best = { ...next, score };
    }
    return best;
  };

  const worthAt = (cost) => (cost < from ? 2 : 1) * aDish;
  const mostOf = { foods: mostFoods, flavours: mostFlavours }, countIn = (one, sort) => isIn(one, sort === 'flavours').filter((food) => sort === 'foods' || !isFree(food)).length;
  // With a menu the money comes first: what's dear for what it does goes, and that's often enough
  for (const isFull of menu.length > 0 ? [false, 'foods', 'flavours'] : ['foods', 'flavours', false]) {
    while (isFull ? countIn(state, isFull) > mostOf[isFull] : state.cost > aim) {
      const next = leaveOut(isFull);
      if (!next) break;
      // A few more foods than that are fine when dishes need them, and so is a shop that isn't as cheap as it could be
      if (menu.length > 0 && (isFull ? next.score < 0 && countIn(state, isFull) <= A_FEW_MORE * mostOf[isFull] : state.cost <= limit && next.score < worthAt(next.cost))) break;
      state = next;
    }
  }
  for (let next = menu.length > 0 && putBack(); next; next = putBack()) state = next;
  const inShop = foods.flatMap(({ key, steps }, i) => (state.levels[i] < 0 ? [] : [{ key, amount: state.amounts[i], ...steps[state.levels[i]] }]))
    .map(({ key, amount, cost, product, units }) => ({ key, amount, cost, product, units }));
  const names = new Set(inShop.map(({ key }) => key));
  return { foods: inShop, dropped: listed.map(({ key }) => key).filter((key) => !names.has(key)), cost: cents(state.cost), met: state.miss === 0 };
}

module.exports = { priceSteps, chooseFoods, PROPER };
