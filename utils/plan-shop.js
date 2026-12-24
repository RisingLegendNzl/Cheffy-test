/**
 * utils/plan-shop.js
 * ===================
 * From the AI's list to the shop for a whole plan. Every food on the list is looked for, and with what they cost today,
 * utils/week-shop.js decides which ones go in and how much of each. Then each day gets its part (utils/share-out.js).
 */

'use strict';

const { normalizeKey } = require('../scripts/normalize.js');
const { addSearchTerms } = require('./search-terms');
const { lookFor, chooseFrom, NOT_FOUND_URL } = require('./find-product');
const { inTurns } = require('./in-turns');
const { tableFacts } = require('./nutrition-facts');
const { goodFor } = require('./nutrients');
const { needsOf, matcherFor } = require('./week-list');
const { mendMenu, makesIt, kindAt, MEALS } = require('./mend-menu');
const { fewestFor, isNamedAfter } = require('./seasoning');
const { levelsIn, levelOf } = require('./complexity');
const { priceSteps, chooseFoods, PROPER } = require('./week-shop');
const { factsFor } = require('./product-facts');
const { productIdIn } = require('./shop-api');
const { shareOut } = require('./share-out');
const { needsIn, notAllowed, checkProduct } = require('./food-needs');
const { substitutesFor } = require('./substitutes');

const VEG = 250, FRUIT = 150;    // grams a day at least, on any budget
const SEARCHES_AT_ONCE = 5;      // without the new APIs. Those shops answer one search in about a second, but ten at once took over five each.
const FIRST_IN_LINE = 8;         // foods that are looked for at a time, the most important ones first
const IS_SHUT = 0.3;             // with fewer of the foods found than this, it's the shop that doesn't answer
const COUNTS = [0.7, 1, 1, 0.4];  // how much it matters that a breakfast, a lunch, a dinner and a snack can be made as they were meant
const WHOLE_PACKS = 1.35;        // times the least that's possible, for a plan that can't stay in its budget anyway
const MOST_STAND_INS = 4, TRIES = 2; // foods that get another one in their place, and how many are looked for each time
const MOST_LABELS = 4;           // products of one food that can turn out to have something in them they can't have, before it's left out
const usualSteps = ({ name, most, usual }) => priceSteps([{ name, url: NOT_FOUND_URL, _matchScore: 1, ...usual }], name, most).map((step) => ({ ...step, product: null }));
const AT_HOME = [{ upTo: Infinity, cost: 0, product: null, units: 0 }];

/** What an amount takes of a food: one of its steps, or the last one when that isn't enough. */
const stepFor = (steps, amount) => steps.find(({ upTo }) => upTo >= amount - 1e-6) || steps.at(-1);

/** The steps of a food with only the product that was picked for it, also for more than was planned. */
const stepsWith = (product, { name, most }) => priceSteps([product], name, most * 2);

/** Gives each food a name of its own in the plan. Light cooking cream and cooking cream have the same normalised one. */
function ownKeys() {
  const taken = new Set();
  return (name) => {
    const usual = normalizeKey(name);
    let key = usual;
    for (let i = 2; taken.has(key); i += 1) key = `${usual}_${i}`;
    taken.add(key);
    return key;
  };
}

/**
 * Why someone can't have a product, by its label: { say: 'gluten and wheat' }. Null when they can.
 * Of a food that can go either way, like stock, there has to be a label that says what's in it.
 */
async function whyNot(product, { name, table }, { limits, store, shop, isLate, log }) {
  const { label } = await factsFor(product, { food: name, id: product.product_id || productIdIn(store, product.url), table, shop, isOver: isLate, log });
  const { problem, open } = checkProduct({ name: product.name, food: name }, label, limits);
  return problem || (open.length > 0 ? { say: open[0] } : null);
}

/** Looks for a food and puts down what it costs. */
async function findFood(food, search, { store, shop, ready, before, isLate, log, sendEvent, amountsFor, limits }) {
  const { key, name, want, most } = food;
  sendEvent('ingredient:searching', { key, name });
  Object.assign(food, { search, steps: [] });
  try {
    await ready;
    food.found = await lookFor(search, { store, log, shop, before, isLate });
    const fine = food.found.products.filter((product) => !notAllowed(product.name, limits));
    if (fine.length < food.found.products.length) {
      if (fine.length === 0) food.ruledOut = notAllowed(food.found.products[0].name, limits);
      food.found = { ...food.found, products: fine };
    }
    food.steps = priceSteps(fine, name, most);
  } catch (error) {
    food.error = error.message;
    log(`Looking for "${name}" failed: ${error.message}`, 'CRITICAL', 'MARKET_RUN', { stack: error.stack?.substring(0, 300) });
  }
  const { product } = stepFor(food.steps, want) || {};
  // Not in Cheffy's table: then what's on the pack says what it comes to. Without that there's nothing to plan with.
  if (food.table.source === 'missing' && food.role !== 'flavour' && product) {
    const { facts } = await factsFor(product, { food: name, id: product.product_id || productIdIn(store, product.url), table: food.table, shop, isOver: isLate, log });
    if (facts.source === 'label') Object.assign(food, amountsFor(food, facts), { isKnown: true });
  }
  sendEvent('ingredient:priced', { key, found: Boolean(product), price: product?.price ?? null, size: product?.size ?? null, pack_grams: product?.pack_grams ?? null, deal: product?.deal ?? null, needed: want });
}

/** How much of the new food does what the old one was on the list for. */
function amountInstead({ amount, table }, { by, ratio }, facts) {
  const same = by === 'use' ? amount * ratio : by !== 'weight' && table[by] > 1 && facts[by] > 1 ? amount * table[by] / facts[by] : amount;
  return Math.min(2 * amount, Math.max(amount / 2, same));
}

/**
 * The closest thing to a food that the shop doesn't have: one that's on the list already, or else one that it does have.
 * @returns {Promise<{ food: object, option: object, isNew: boolean }|null>} food: with its products and prices
 */
async function closestTo(food, { foods, days, size, mealKcal, ownKey, limits, isLate, store, about }) {
  const close = (substitutesFor(food.name, { limits })?.options || []).filter(({ fit }) => fit === 'close'), onList = matcherFor(foods.filter(({ steps }) => steps?.length > 0).map((one) => ({ key: one.name, food: one })));
  for (const option of close) { const there = onList(option.name); if (there) return { food: there.food, option, isNew: false }; }
  for (const option of close.slice(0, TRIES)) {
    if (isLate()) return null;
    const table = await tableFacts(option.name), amount = amountInstead(food, option, table), { role, days: on, asked, focus, staple } = food;
    const next = { role, days: on, ...(asked && { asked }), ...(focus && { focus }), ...(staple && { staple }), name: option.name, key: ownKey(option.name), table, usual: null, atHome: false, ...needsOf({ key: option.name, role, amount, asked }, { facts: table, days, mealKcal, perDay: size.perDay }), amount };
    const [search] = addSearchTerms([{ originalIngredient: next.name, normalizedKey: next.key, requested_total_g: next.want, requested_unit: next.unit, stateHint: table.state === 'dry' ? 'dry' : 'as_pack', dayRefs: [1] }], store);
    await findFood(next, search, about);
    if (next.steps.length > 0) return { food: next, option, isNew: true };
  }
  return null;
}

/** Two foods can turn out to be the very same product: rolled oats and quick oats. They're bought as the first. became: see fillShop() */
function withoutTwins(foods, became) {
  const known = new Map();
  return foods.filter((food) => {
    const url = food.steps[0]?.product?.url, first = url && known.get(url);
    if (!first) { if (url) known.set(url, food); return true; }
    first.want = Math.min(first.most, first.want + food.want);
    if (food.asked && (!first.asked || first.focus)) Object.assign(first, { asked: true, focus: food.focus });
    first.days = [...new Set([...first.days, ...food.days])].sort((a, b) => a - b);
    became.set(food.name, first.name);
    return false;
  });
}

/**
 * @param {object} ask
 * @param {object[]} ask.listed - The foods from tidyWeek() in utils/week-list.js, the most important first
 * @param {object[][]} [ask.menu] - Each day's dishes, and spares: the ones to fall back on. Both are from there too.
 * @param {number} ask.days
 * @param {object} ask.size - From shopSizeFor() in utils/budget.js
 * @param {object} ask.targets - A day's { calories, protein, fat, carbs }
 * @param {number} ask.mealKcal - What a main meal comes to
 * @param {object|null} ask.shop - From openShop() in utils/shop.js, and ready: a promise for when it can be asked
 * @param {() => boolean} ask.isLate - True once there's no time left for new searches
 * @param {object} [ask.limits] - What they can't have, from needsIn() in utils/food-needs.js
 * @param {object} [ask.levels] - How involved each meal is, from levelsIn() in utils/complexity.js. That says how many tastes it has.
 * @returns {Promise<{ foods: object[], cost: number, needed: number|null, reached: boolean, leftOut: string[], notThere: string[], unsure: object[] }>}
 *   foods: { key, name, role, unit, days, table, per, amount: planned for all days, there: how much is bought, product, products,
 *     cost, steps, ... }
 *   menu: the dishes that can be made with those, from mendMenu() in utils/mend-menu.js
 *   needed: the least the calories and macros take. Null when these foods can't reach them (reached: false).
 *   leftOut: important foods that cost too much. notThere: foods the shop doesn't have. asked: what they asked for and gets, without
 *     what only the focus of their menu asks for (utils/focus.js).
 *   noNumbers: foods nobody has the nutrition of, not the label and not Cheffy's table. They're only used when they were asked for.
 *   standIns: [{ food, instead, changes }] foods the shop doesn't have, with what's in the plan for them.
 *   unsure: [{ food, say }] foods no product was found for that's sure to be without something they can't have.
 */
async function fillShop({ listed, menu = [], spares = [], days, size, targets, mealKcal, store, shop, ready, isLate, log, sendEvent, limits = needsIn(), levels = levelsIn() }) {
  const ownKey = ownKeys(), known = await Promise.all(listed.map(async (food) => ({ food, table: await tableFacts(food.key) })));
  const amountsFor = ({ name, ...food }, facts) => needsOf({ ...food, key: name }, { facts, days, mealKcal, perDay: size.perDay });
  let foods = known.map(({ food, table }) => ({ ...food, name: food.key, key: ownKey(food.key), table, ...amountsFor({ ...food, name: food.key }, table) }));

  const before = { failures: 0, inTurn: inTurns(SEARCHES_AT_ONCE) }, toFind = foods.filter(({ atHome }) => !atHome);
  foods.filter(({ atHome }) => atHome).forEach((food) => { food.steps = AT_HOME; });
  sendEvent('shopping:list', { items: foods.map(({ key, name, atHome }) => ({ key, name, ...(atHome && { atHome }) })) });
  const searches = addSearchTerms(toFind.map(({ key, name, want, unit, table }, place) => ({
    originalIngredient: name, normalizedKey: key, requested_total_g: want, requested_unit: unit, stateHint: table.state === 'dry' ? 'dry' : 'as_pack', dayRefs: [1 + Math.floor(place / FIRST_IN_LINE)],
  })), store);
  const about = { store, shop, ready, before, isLate, log, sendEvent, amountsFor, limits };
  await Promise.all(toFind.map((food, i) => findFood(food, searches[i], about)));

  // When the shop doesn't answer, the plan goes by what these foods usually cost, and says so
  const without = toFind.filter(({ steps, ruledOut }) => steps.length === 0 && !ruledOut), isShut = toFind.length - without.length < IS_SHUT * toFind.length;
  for (const { name, found, search } of without) if (found) sendEvent('ingredient:match_trace', { key: name, trace: chooseFrom(found, search, { store, log })._matchTrace });
  if (isShut) {
    log(`${store} gave prices for ${toFind.length - without.length} of ${toFind.length} foods. The rest have their usual price.`, 'WARN', 'MARKET_RUN');
    for (const food of without.filter(({ usual }) => usual)) food.steps = usualSteps(food);
  }

  // What they asked for comes first, then what matters most. One after the other: two missing foods can have the same closest one.
  const became = new Map(); // foods on the list that are another one in the shop, by name
  const standIns = [], isNeeded = ({ asked, staple, role }) => asked || (staple && role !== 'flavour');
  const missed = isShut ? [] : [...without.filter(isNeeded), ...without.filter((food) => !isNeeded(food) && food.role !== 'flavour' && foods.indexOf(food) < size.mostFoods)].slice(0, MOST_STAND_INS);
  for (const food of missed) {
    const found = await closestTo(food, { foods, days, size, mealKcal, ownKey, limits, isLate, store, about });
    if (!found) continue;
    const { food: instead, option, isNew } = found;
    if (isNew) foods = foods.map((one) => (one === food ? instead : one));
    else {
      foods = foods.filter((one) => one !== food);
      Object.assign(instead, { days: [...new Set([...instead.days, ...food.days])].sort((a, b) => a - b), want: Math.min(instead.most, instead.want + amountInstead(food, option, instead.table)), ...(food.asked && !instead.asked && { asked: true, focus: food.focus }), ...(food.staple && { staple: true }) });
    }
    instead.insteadOf = instead.insteadOf || food.name;
    became.set(food.name, instead.name);
    standIns.push({ food: food.name, instead: instead.name, changes: option.like });
    log(`${store} has no ${food.name}, so it's ${instead.name}`, 'INFO', 'MARKET_RUN');
  }
  // Every plan has these, also when the shop is out of them
  for (const food of foods.filter(({ staple, usual, steps, ruledOut }) => staple && usual && steps.length === 0 && !ruledOut)) food.steps = usualSteps(food);

  const isCounted = (food) => food.role === 'flavour' || food.isKnown || food.table.source !== 'missing', noNumbers = foods.filter((food) => !isCounted(food) && (food.steps.length > 0 || food.atHome));
  if (noNumbers.length > 0) log(`Nobody has the nutrition of ${noNumbers.map(({ name }) => name).join(', ')}`, 'WARN', 'NUTRITION');
  const choices = withoutTwins(foods.filter((food) => isCounted(food) || food.asked), became), goal = { kcal: targets.calories * days, p: targets.protein * days, f: targets.fat * days, c: targets.carbs * days, veg: VEG * days, fruit: FRUIT * days };
  const { aim, limit, mostFoods, fewestFoods, leanFoods, mostFlavours, fewestFlavours, leanFlavours, loyalty, aDish, forDishes } = size;
  const nowIs = (name) => { let now = name; for (let i = 0; became.has(now) && i < became.size; i += 1) now = became.get(now); return now; };
  const roles = new Map([...listed.map(({ key, role }) => [key, role]), ...foods.map(({ name, role }) => [name, role])]), keyFor = (name) => choices.find((food) => food.name === nowIs(name))?.key;
  /** A dish on the menu, or a spare one, the way utils/week-shop.js weighs it. */
  const partsOf = ({ name: dish, needs = [], taste = [] }, at) => ({
    id: dish, kind: kindAt(at), weight: COUNTS[Math.min(at, COUNTS.length - 1)],
    needs: needs.map((name, i) => ({ key: keyFor(name), makesIt: makesIt(roles.get(name), i), isNamed: isNamedAfter(dish, name) })),
    isAsked: needs.some((name) => { const food = choices.find(({ key }) => key === keyFor(name)); return food?.asked && !food.focus; }), // the focus of a menu is in more dishes than one
    tastes: taste.map(keyFor), named: taste.filter((name) => isNamedAfter(dish, name)).map(keyFor), fewest: fewestFor(MEALS[Math.min(at, MEALS.length - 1)], levelOf(levels, MEALS[Math.min(at, MEALS.length - 1)])),
  });
  let most = forDishes; // what the shop may cost for the sake of the dishes
  const choose = (more) => chooseFoods({ foods: choices, goal, aim, mostFoods, fewestFoods, mostFlavours, fewestFlavours, loyalty, repeats: size.repeats?.map((times) => Math.min(times, days)), limit: most, from: size.from, aDish, ...more });
  const leastOf = () => choose({ foods: choices.map((food) => ({ ...food, asked: false, staple: food.staple && food.role === 'flavour' })), aim: 0, mostFoods: Infinity, fewestFoods: leanFoods, fewestFlavours: 0, loyalty: 0 });
  const chooseAll = (more) => {
    // Too dear: then with fewer foods, and if need be with less regard for which ones matter most
    const tooDear = more.dishes.length > 0 ? most : limit;
    let best = choose(more);
    for (const share of [1, 0.5, 0]) {
      if (best.cost <= tooDear) break;
      const leaner = choose({ ...more, aim: tooDear, fewestFoods: leanFoods, fewestFlavours: leanFlavours, loyalty: loyalty * share });
      if (leaner.cost < best.cost) best = leaner;
    }
    return best;
  };
  // The products that were picked have to be without what they can't have. When one isn't, the next one's turn comes, and that
  // can make another food the better choice.
  const checked = new Set();
  const settleOn = async (more) => {
    for (;;) {
      const chosen = chooseAll(more), picked = limits.any ? chosen.foods.map(({ key, product }) => ({ product: product || { name: '', url: NOT_FOUND_URL }, food: choices.find((food) => food.key === key) }))
        .filter(({ food, product }) => !food.atHome && !checked.has(`${food.key} ${product.url}`)) : [];
      const answers = await Promise.all(picked.map(({ food, product }) => whyNot(product, food, { limits, store, shop, isLate, log })));
      picked.forEach(({ food, product }, i) => {
        checked.add(`${food.key} ${product.url}`);
        if (!answers[i]) return;
        food.turnedDown = (food.turnedDown || 0) + 1;
        const rest = food.found?.products.filter(({ url }) => url !== product.url) || [];
        food.found = food.found && { ...food.found, products: rest };
        food.steps = food.turnedDown < MOST_LABELS && product.url !== NOT_FOUND_URL ? priceSteps(rest, food.name, food.most) : [];
        if (food.steps.length === 0) food.ruledOut = answers[i];
        log(`"${product.name || food.name}" can't be used for ${food.name}: ${answers[i].say}`, 'INFO', 'NEEDS');
      });
      if (!answers.some(Boolean)) return chosen;
    }
  };
  /** The shop for a menu, and the menu that can be made from it. on: the days each food is for */
  const shopFor = async (dishes, { others = [], among = choices, on }) => {
    const chosen = await settleOn({ foods: among, dishes: [...dishes.flatMap((day) => day.map(partsOf)), ...others.map((dish) => ({ ...partsOf(dish, MEALS.indexOf(dish.meal || 'Dinner')), isSpare: true }))].filter(({ needs }) => needs.length > 0) });
    const there = new Map(chosen.foods.map(({ key, amount }) => { const food = choices.find((one) => one.key === key); return [food.name, food.portion > 0 ? Math.round(stepFor(food.steps, amount).upTo / (PROPER * food.portion)) : Infinity]; }));
    return { chosen, mended: mendMenu({ menu: dishes, spares: others, listed: on, nameFor: (name) => (there.has(nowIs(name)) ? nowIs(name) : null), most: size.repeats, portionsOf: (name) => there.get(name) ?? 0 }) };
  };
  // Whole packs for a day or two cost more than their share of the budget, whatever's left out. Then the dishes needn't suffer for it as well.
  let least = menu.length > 0 && leastOf();
  if (least?.met && least.cost > most) most = least.cost * WHOLE_PACKS;
  const plain = menu.map((day) => day.map((dish) => ({ needs: [], ...dish }))), asListed = [...roles].map(([key, role]) => { const { days: on, asked, focus } = listed.find((food) => food.key === key) || foods.find((food) => food.name === key); return { key, role, days: on, asked: asked && !focus }; });
  let { chosen, mended } = await shopFor(plain, { others: spares, on: asListed }), { changes } = mended;
  if (changes.length > 0) {
    // A dish that lost what it's made of has made room for another one. So once more, for enough of what that needs.
    const { days: on } = mended, isIn = new Set(chosen.foods.map(({ key }) => key));
    ({ chosen, mended } = await shopFor(mended.menu, { among: choices.filter(({ key }) => isIn.has(key)), on: [...on].map(([key, days]) => ({ key, role: roles.get(key), days, asked: asListed.find((food) => food.key === key)?.asked })) }));
    changes = [...changes, ...mended.changes];
  }
  if (!least || choices.some(({ turnedDown }) => turnedDown)) least = leastOf(); // with other products it can be another one

  const inShop = new Map(chosen.foods.map((food) => [food.key, food]));
  const kept = choices.filter(({ key }) => inShop.has(key)).map((food) => {
    const { amount, cost, product, units } = inShop.get(food.key), { upTo } = stepFor(food.steps, amount);
    return {
      ...food, amount, cost, product, units, there: Math.min(food.most, upTo), products: food.found?.products || [], steps: product ? stepsWith(product, food) : food.steps,
      days: mended.days.get(food.name) || food.days, needed: mended.needed.get(food.name) || [], // the days go along with the dishes
    };
  });
  for (const { day, from, to } of changes) log(`Day ${day}: "${from}" can't be made from this shop, so it's ${to ? `"${to}"` : 'for the AI to think of another one'}`, 'INFO', 'BUDGET');
  const inPlace = standIns.filter(({ instead }) => kept.some(({ name }) => name === instead));
  sendEvent('shopping:chosen', { items: kept.map(({ key, name, cost, product, atHome }) => ({ key, name, cost, found: Boolean(product), ...(atHome && { atHome }) })) });
  log(`The shop: ${kept.length} of ${foods.length} foods for $${chosen.cost.toFixed(2)}. The least these targets take is $${least.cost.toFixed(2)}.${chosen.met ? '' : " The foods can't quite reach the targets."}`, 'INFO', 'BUDGET', {
    foods: kept.map(({ name, amount, unit, units, product, cost }) => `${name} ${Math.round(amount)}${unit}: ${units} × ${product?.size || '?'} $${cost}`),
  });
  return {
    foods: kept, menu: mended.menu, cost: chosen.cost, reached: chosen.met, needed: least.met ? Math.min(least.cost, chosen.cost) : null,
    leftOut: choices.filter(({ key, steps }, place) => place < mostFoods && steps.length > 0 && !inShop.has(key)).map(({ name }) => name),
    notThere: isShut ? [] : without.map(({ name }) => name).filter((name) => !inPlace.some(({ food }) => food === name)),
    standIns: inPlace,
    asked: kept.filter((food) => food.asked && !food.focus).map(({ name, insteadOf }) => insteadOf || name),
    noNumbers: noNumbers.filter((food) => !food.asked).map(({ name }) => name),
    unsure: foods.filter(({ ruledOut }) => ruledOut).map(({ name, ruledOut }) => ({ food: name, say: ruledOut.say })),
  };
}

/** Each day's part of the shop: [{ key, name, role, amount, unit, asked, good }]. good: what that much of it is good for, for the AI */
function foodsPerDay(foods, { days, targets }) {
  const known = new Map(foods.map((food) => [food.key, food])), goal = { kcal: targets.calories, p: targets.protein, f: targets.fat, c: targets.carbs };
  const every = Array.from({ length: days }, (_, i) => i + 1); // a jar that's open can go in any dish
  const parts = shareOut({ foods: foods.map(({ key, role, per, amount, there, days: on, leastADay, mostADay, portion, needed = [], fresh }) => ({
    key, role, per, amount, there, days: role === 'flavour' && !fresh ? every : on, least: leastADay, most: mostADay, needed, proper: Math.min(PROPER * (portion || 0), there / Math.max(1, needed.length)),
  })), goal, days });
  // What they asked for has to be in a meal on the days with a dish for it. Where it's only there to reach the targets it's a food like any other.
  const first = (key) => parts.findIndex((part) => part.some((one) => one.key === key)) + 1, isAsked = ({ key, asked, days: on }, day) => asked && (on.length > 0 ? on.includes(day) : first(key) === day);
  return parts.map((part, i) => part.map(({ key, amount }) => { const { name, role, unit, staple, table } = known.get(key), good = goodFor(table?.micros, amount); return { key, name, role, amount, unit, ...(isAsked(known.get(key), i + 1) && { asked: true }), ...(staple && role !== 'flavour' && { staple }), ...(good.length > 0 && { good }) }; }));
}

module.exports = { fillShop, foodsPerDay, stepsWith, stepFor, whyNot };
