/**
 * utils/plan-menu.js
 * ===================
 * From what someone wants to a menu they can buy: a dish for every meal of the plan, and the foods those are made of.
 *
 * 1. An AI writes the dishes to choose from (utils/write-menu.js), and what's in them is looked up at the shop in the meantime
 *    (utils/basket.js), after what nearly every menu takes.
 * 2. The house dishes help out (utils/house-dishes.js): the ones that can be made with what's there anyway, and others for what the AI
 *    forgot, or when the menu gets too dear.
 * 3. Code chooses the menu that's worth the most for the money (utils/choose-dishes.js).
 * 4. Only then the seasonings are looked up, and for who can't have everything, the labels. When something can't be bought after all,
 *    it's back to 3.
 */

'use strict';

const { openBasket, whyNot, idAt } = require('./basket');
const { writeMenu } = require('./write-menu');
const { houseDishes } = require('./house-dishes');
const { chooseDishes } = require('./choose-dishes');
const { wishesIn } = require('./wishes');
const { menuSizeFor, adviceFor } = require('./budget');
const { mealsFor } = require('./plan-prompts');
const { formOf, mainOf, isAlike } = require('./dish-kinds');
const { notInIt } = require('./dish-check');
const { tastesIn, fewestFor, isNamedAfter, isMadeBy } = require('./seasoning');
const { LEVELS, levelOf } = require('./complexity');
const { daysOf, likelyFor, groupsWith } = require('./focus');
const { stepFor, priceSteps } = require('./price-steps');
const { notAllowed } = require('./food-needs');
const { atHomeIn } = require('./food-names');
const { usualPack } = require('./usual-prices');
const { isForTaste } = require('./fit-portions');

// In every plan, whatever the budget: grams or ml a day. They're bought like the rest, unless they're at home.
const STAPLES = [['olive oil', 12], ['salt', 4], ['black pepper', 3]];
// In nearly every menu, so there's no need to wait for the dishes to look these up. More of them on some budgets.
const USUAL = ['free range eggs', 'wholemeal bread', 'rolled oats', 'brown onion', 'garlic', 'canned diced tomatoes', 'bananas', 'carrots', 'jasmine rice', 'potatoes', 'chicken thigh fillets', 'tasty cheese'];
const USUAL_ON = { 'Extreme Budget': ['full cream milk', 'beef mince', 'frozen spinach', 'frozen peas', 'peanut butter'], 'Best Value': ['low fat milk', 'plain greek yoghurt', 'beef mince'] };

// What's against a dish, as a part of what one is worth: see utils/choose-dishes.js
const LEANER = 0.08;                      // for every jar a dish does without
const MOST_LEANER = 2, TASTY = 2;         // jars, and how many seasonings a lunch or dinner always keeps
const A_POT_OF_IT = 150;                  // grams or ml: stock is what a stew is made with
const HOUSE = 0.5, MISNAMED = 0.4, MISSING = 0.12, BLAND = 0.12, OTHER_LEVEL = 0.6, SWAPPED = 0.12;
const RECENT = [0.4, 1.2, 1.5];           // a dish from the last plan, for who likes to repeat, now and then, or hardly ever
const ONE_MORE = 1;                       // dish of each kind than the menu needs, so there's something to choose
const TOO_DEAR = 1.03, FEW_NEW = 2, MOST_HELP = 6; // times the top of the budget, and then: house dishes that take a few new foods
const MORE_THAN_THOUGHT = 1.08;           // times what the menu would cost, once the jars have a real price
const A_LITTLE_MORE = 1.05, PAST_IT = 5;  // times what the cheapest menu takes, and what a dollar over that counts: there's no range to stay in by then
const A_LITTLE_LESS = 0.98;               // of the budget: the portions can take a pack more than the dishes did
const MOST_ROUNDS = 6, MOST_OFFERS = 4;
const ROOM = 1.4;                         // times what the menu takes of a food, for what the portions may need

const STEPS = Object.keys(LEVELS);
/** What's against a dish of another level than the meal it's for. One step is hardly noticed, and beans on toast are no advanced dinner. */
const unlike = (one, other) => OTHER_LEVEL * (STEPS.indexOf(one) - STEPS.indexOf(other)) ** 2;
const isMain = (type) => type === 'Lunch' || type === 'Dinner';
const wordsOf = (name) => new Set(name.toLowerCase().split(/[^a-z]+/).filter((word) => word.length > 3 && !/^(?:with|style|slow|homemade)$/.test(word)).map((word) => word.replace(/(?:es|s|y)$/, '')));
/** Whether they had a dish lately, also under nearly the same name. */
function hadLately(name, recent) {
  const own = wordsOf(name);
  return own.size > 0 && recent.some((other) => { const theirs = wordsOf(other), shared = [...own].filter((word) => theirs.has(word)).length; return shared >= 0.75 * Math.max(own.size, theirs.size); });
}
const shuffled = (list, random) => list.map((one) => [random(), one]).sort(([a], [b]) => a - b).map(([, one]) => one);

const breathe = () => new Promise(setImmediate); // for whoever else has something to say

/** The house dishes for a plan's meals. A lunch or dinner is for the meal that's as involved as it is. It takes some computing, so a bit at a time. */
async function houseFor(meals, { limits, levels, isSmall, random }) {
  const types = [...new Set(meals)], forMain = types.filter(isMain), place = ({ level }) => forMain.find((type) => levels[type] === level) || forMain.at(level === 'advanced' ? -1 : 0), all = [];
  for (const type of [...types.filter((one) => !isMain(one)), ...(forMain.length > 0 ? ['Dinner'] : [])]) {
    await breathe();
    all.push(...houseDishes(type, { limits, isSmall }).map((dish) => { const own = isMain(type) ? place(dish) : type; return { ...dish, type: own, id: dish.id.replace(/^\w+/, own) }; }));
  }
  return shuffled(all, random);
}

/**
 * @param {object} ask
 * @param {number} ask.days
 * @param {object} ask.formData
 * @param {object} ask.targets - A day's { calories, protein, fat, carbs }
 * @param {{ main: object, snack: object, dinner?: object }} ask.perMeal - The same for one meal
 * @param {object} ask.limits - What they can't have, from needsIn(). focus: from focusIn(). levels: from levelsIn(). ideas: from ideasFor()
 * @param {object|null} ask.shop - From openShop() in utils/shop.js, and ready: a promise for when it can be asked
 * @param {() => boolean} ask.isLate - True once there's no time left for new searches
 * @returns {Promise<{ menu: object[][], foods: object[], cost: number, needed: number|null, notThere: string[], standIns: object[], noNumbers: string[], unsure: object[], wished: string[], isShut: boolean }>}
 *   menu: each day's meals: { type, name, parts: [{ key, grams, forTaste, each }], ... }
 *   foods: { key, name, role, unit, table, per, amount: planned for all days, there: how much is bought, days, product, products, cost, steps, ... }
 *   needed: the least the calories and macros take with these dishes, in dollars. Null when they can't reach them.
 *   wished: what they asked for and gets. notThere: foods the shop hasn't got. standIns: [{ food, instead, changes }]
 */
async function planMenu({ days, formData, targets, perMeal, limits, focus, levels, ideas, models, thinking, store, shop, ready, isLate, log, sendEvent, random = Math.random }) {
  const meals = mealsFor(parseInt(formData.eatingOccasions, 10)), size = menuSizeFor(formData.costPriority, { variety: formData.mealVariety, days, meals }), slots = Array.from({ length: days }, (_, d) => meals.map((type) => ({ day: d + 1, type }))).flat();
  const spend = adviceFor(formData.costPriority, { days, calories: targets.calories, store }), isSmall = spend.isTight || spend.advice === 'Extreme Budget', form = { ...formData, costPriority: isSmall ? 'Extreme Budget' : spend.advice }; // form: how they'd shop with the money there is
  const wishes = wishesIn(formData.cuisine, limits), groups = daysOf(focus, { limits, formData: form, days });
  const kcalFor = (type) => (type === 'Snack' ? perMeal.snack : (type === 'Dinner' && perMeal.dinner) || perMeal.main).calories;
  const basket = openBasket({ store, shop, ready, isLate, log, sendEvent, limits, isAtHome: atHomeIn(formData.pantry), isSmall, days }), always = [];
  for (const [name, aDay] of STAPLES) if (!notAllowed(name, limits)) always.push([await basket.put(name, aDay * days), aDay * days]);

  // ── 1. What the AI thinks of ──
  const expected = basket.expect([...USUAL, ...(USUAL_ON[form.costPriority] || []), ...likelyFor(focus, { limits, formData: form }), ...STAPLES.map(([name]) => name)]);
  const writing = writeMenu({ days, formData, limits, perMeal, ideas, repeats: size.repeats, spend, wishes, models, thinking, log, onDish: basket.add });
  const cooking = expected.then(() => houseFor(meals, { limits, levels, isSmall, random })); // while the AI thinks and the shop looks
  const [written, house] = await Promise.all([writing, cooking]);
  const named = written.filter((dish) => dish.asked && !wishes.some(({ isMet }) => isMet(dish))); // dishes they asked for that Cheffy has no word for
  const wanted = [...wishes, ...named.map(({ id, name }) => ({ said: name.toLowerCase(), isMet: (dish) => dish.id === id }))];
  for (const dish of written) dish.asked = wanted.some(({ isMet }) => isMet(dish));
  let there = { dishes: written };

  // ── 2. What the house can add ──
  // The first time as if the shop has everything that's in the AI's dishes, so it can be asked for all of it at once
  const isThere = (dish) => there.dishes.some((other) => other.id === dish.id || isAlike(other, dish));
  const takes = new Map(await Promise.all(house.map(async (dish) => [dish, await basket.newIn(dish)]))), dollars = (dish) => takes.get(dish).reduce((sum, name) => sum + usualPack(name).price, 0), cheapest = (list) => [...list].sort((a, b) => dollars(a) - dollars(b));
  const namesOf = (dish) => dish.foods.map(({ name }) => name), help = new Set(), has = (group) => (dish) => groupsWith(namesOf(dish), [group], form).length > 0;
  const addHelp = async (list) => { for (const dish of list) { help.add(dish); await basket.add(Object.assign(dish, { asked: wanted.some(({ isMet }) => isMet(dish)) })); } };
  const isEasy = (dish) => takes.get(dish).length <= FEW_NEW;
  /** The seasonings that more than one dish has: some of those dishes will be on the menu. The rest are looked up once that's chosen. */
  const jarsOf = (dishes) => { const often = new Map(); for (const { parts = [] } of dishes) for (const { key, forTaste } of parts) if (forTaste) often.set(key, (often.get(key) || 0) + 1); return [...often].filter(([, count]) => count > 1).map(([key]) => key); };
  for (let round = 0; round < MOST_OFFERS; round += 1) {
    const offered = new Set(), pool = () => [...there.dishes, ...offered];
    const offer = (list, count) => cheapest(list.filter((dish) => !help.has(dish) && !offered.has(dish) && !isThere(dish))).slice(0, Math.max(0, count)).forEach((dish) => offered.add(dish));
    for (const { isMet } of wanted) if (!pool().some(isMet)) offer(house.filter(isMet), 1);
    for (const [group, often] of Object.entries(groups)) offer(house.filter(has(group)), Math.min(2, often) - pool().filter(has(group)).length);
    for (const type of Object.keys(size.repeats)) {
      const isFor = (dish) => dish.type === type || (isMain(type) && isMain(dish.type)), count = Object.entries(size.repeats).reduce((sum, [one, { kinds }]) => sum + (one === type || (isMain(type) && isMain(one)) ? kinds : 0), 0);
      offer(house.filter(isFor), count + ONE_MORE - pool().filter(isFor).length);
    }
    if (round === 0) house.filter((dish) => takes.get(dish).length === 0 && !isThere(dish)).forEach((dish) => offered.add(dish)); // these take nothing new
    if (round === 0 && isSmall) offer(house.filter(isEasy), MOST_HELP);
    if (round > 0 && offered.size === 0) break;
    await addHelp(offered);
    if (round === 0 && !basket.isFrugal) void basket.find(jarsOf(written));
    there = await basket.menu(); // the shop can be without what's in those too, so it's looked at again
  }

  // ── 3. The choice ──
  const weighed = ({ dishes, foods }) => {
    const asWritten = (dish) => ({ ...dish, foods: dish.foods.filter(({ name }) => !dish.without.includes(name)) }); // barramundi that's another fish is still what they asked for
    const all = dishes.map((dish) => ({ ...dish, foods: dish.parts.map(({ key, grams, forTaste }) => ({ name: foods.get(key).name, grams, forTaste })) })), kin = [];
    return all.map((dish, i) => {
      const other = all.findIndex((one, j) => j < i && isAlike(one, dish)), level = levelOf(levels, dish.type), own = dish.level || level, names = namesOf(dish), items = names.map((key) => ({ key })), misnamed = notInIt(dish.name, items);
      kin.push(other < 0 ? dish.id : kin[other]);
      const harm = (dish.isHouse ? HOUSE : 0) + MISNAMED * misnamed.length + MISSING * dish.without.filter((name) => !isForTaste(name)).length + BLAND * Math.max(0, fewestFor(dish.type, level) - tastesIn(items).length) + (hadLately(dish.name, ideas.recent.dishes) ? RECENT[size.often] : 0) + unlike(own, level);
      const main = mainOf(dish), elsewhere = isMain(dish.type) ? SWAPPED + unlike(own, levelOf(levels, dish.type === 'Lunch' ? 'Dinner' : 'Lunch')) - unlike(own, level) : undefined;
      return { ...dish, harm, elsewhere, form: formOf(dish), main: dish.parts[names.indexOf(main)]?.key, kin: kin[i], meets: wanted.flatMap(({ isMet }, wish) => (isMet(dish) || isMet(asWritten(dishes[i])) ? [wish] : [])), focus: groupsWith(names, Object.keys(groups), form) };
    });
  };
  /**
   * When money is tight: the same dishes without a jar or two, the dear ones that hardly any other dish needs. Only as long as there's enough
   * left for its taste, and never what it's named after.
   */
  const andLeaner = (dishes) => dishes.flatMap((dish) => {
    const nameOf = ({ key }) => there.foods.get(key).name, priceOf = ({ key }) => { const { atHome, steps } = there.foods.get(key); return atHome ? 0 : (steps[0]?.cost || 0) / dishes.filter(({ parts }) => parts.some((part) => part.key === key)).length; };
    const spare = tastesIn(dish.parts.map((part) => ({ key: nameOf(part) }))).length - Math.max(isMain(dish.type) ? TASTY : 0, fewestFor(dish.type, levelOf(levels, dish.type)));
    const jars = dish.parts.filter((part) => part.forTaste && part.grams < A_POT_OF_IT && !isNamedAfter(dish.name, nameOf(part)) && !isMadeBy(dish.name, nameOf(part)) && priceOf(part) > 0).sort((a, b) => priceOf(b) - priceOf(a)).slice(0, Math.max(0, Math.min(MOST_LEANER, spare)));
    return [dish, ...jars.map((_, i) => { const gone = new Set(jars.slice(0, i + 1)), left = (list) => list.filter((_, at) => !gone.has(dish.parts[at])); return { ...dish, id: `${dish.id}, ${i + 1} leaner`, parts: left(dish.parts), foods: left(dish.foods), harm: dish.harm + LEANER * (i + 1) }; }).filter((leaner) => { const wrong = (one) => notInIt(dish.name, one.parts.map((part) => ({ key: nameOf(part) }))).length; return wrong(leaner) <= wrong(dish); })]; // eggs in a spiced sauce keep a spice
  });
  let chosen = null;
  const choose = ({ to = A_LITTLE_LESS * size.to, over = size.over, ...more } = {}) => {
    const dishes = weighed(there);
    const asked = { slots, dishes: isSmall ? andLeaner(dishes) : dishes, foods: there.foods, targets, kcalFor, budget: { ...size, to, over }, often: size.often, repeats: size.repeats, wishes: wanted.length, focus: groups, always, ...more }, answer = chooseDishes(asked);
    if (globalThis.tried) globalThis.tried.push({ asked, answer }); // only on the test branch
    return answer;
  };
  const idsOf = ({ menu }) => menu.map(({ id }) => id);
  /** The best menu. When even the cheapest one with what they asked for is over the budget, that's what it's measured by. */
  const chooseBest = () => {
    const best = choose({ from: chosen && idsOf(chosen) });
    if (!best || best.cost <= A_LITTLE_MORE * size.to) return best;
    const cheapest = choose({ isCheapest: true, keepsWishes: true, from: idsOf(best) });
    if (cheapest.cost > size.to) return choose({ to: A_LITTLE_MORE * Math.min(cheapest.cost, best.cost), over: PAST_IT, from: idsOf(best) });
    const other = choose({ from: idsOf(cheapest) }); // it can be done, so there's a good one near that
    return other.score < best.score ? other : best;
  };

  /** What the cheapest food for a group costs, among the dishes there are. */
  const isOf = (group) => (name) => groupsWith([name], [group], form).length > 0, priceOfGroup = (group) => Math.min(...there.dishes.flatMap(({ parts }) => parts.map(({ key }) => there.foods.get(key))).filter(({ name }) => isOf(group)(name)).map(({ steps }) => steps[0]?.cost ?? Infinity));
  let isHelped = isSmall, isRepriced = false; // on a small budget the cheap dishes were there from the start
  const checked = new Set(), costNow = () => [...chosen.amounts].reduce((sum, [key, amount]) => sum + stepFor(there.foods.get(key).steps, amount).cost, 0);
  /** Looks up what the menu needs besides, and checks what's on the labels. True when all of it can be bought. */
  async function settle() {
    const used = [...chosen.amounts].map(([key, amount]) => ({ food: there.foods.get(key), product: stepFor(there.foods.get(key).steps, amount)?.product })), jars = used.filter(({ food }) => !food.finding && !food.atHome).map(({ food }) => food);
    // The labels are for later, but there's time for them now. On a larger budget it can still be another product.
    if (shop && !shop.isSparing && !size.top) for (const { food, product } of used) if (product && !food.forTaste) shop.label({ id: idAt(store, product), size: product.size }, 1).catch(() => {});
    await basket.find(jars.map(({ key }) => key));
    let isFine = jars.every(({ products, isStaple, isUnknown, ruledOut }) => products?.length > 0 || ((isStaple || isUnknown) && !ruledOut) || there.isShut);
    if (limits.any) {
      const picked = used.filter(({ food }) => !food.atHome && !food.ruledOut).map(({ food, product }) => ({ food, product: product || stepFor(priceSteps(food.products || [], food.name, food.want), food.want)?.product || { name: '', url: '#' } })).filter(({ food, product }) => !checked.has(`${food.key} ${product.url}`));
      const answers = await Promise.all(picked.map(({ food, product }) => whyNot(product, food, { limits, store, shop, isLate, log })));
      picked.forEach(({ food, product }, i) => { checked.add(`${food.key} ${product.url}`); if (answers[i]) { basket.turnDown(food.key, product.url === '#' ? null : product, answers[i]); isFine = false; } });
    }
    return isFine;
  }
  for (let round = 0; round < MOST_ROUNDS; round += 1) {
    chosen = chooseBest();
    // Too much of it has something in it they can't have, or may have: then it's what else the house can make
    while (!chosen) {
      const isLeft = (type) => there.dishes.some((dish) => dish.type === type || (isMain(type) && isMain(dish.type))), short = meals.filter((type) => !isLeft(type));
      const more = cheapest(house.filter((dish) => !help.has(dish) && short.some((type) => type === dish.type || (isMain(type) && isMain(dish.type))))).slice(0, MOST_HELP);
      if (more.length === 0) throw new Error('no dishes for every meal');
      await addHelp(more); there = await basket.menu();
      chosen = chooseBest();
    }
    const isDear = chosen.cost > TOO_DEAR * size.to;
    if (!isHelped && (isDear || chosen.lacks.length > 0)) {
      isHelped = true;
      const spare = house.filter((dish) => !help.has(dish) && !isThere(dish)), cheap = isDear ? cheapest(spare.filter(isEasy)).slice(0, MOST_HELP) : [];
      // What the focus asks for can be dear in what there is: salmon, when sardines would do
      for (const group of isDear ? Object.keys(groups) : chosen.lacks) { const other = cheapest(spare.filter((dish) => takes.get(dish).some(isOf(group))))[0]; if (other && !cheap.includes(other) && dollars(other) < priceOfGroup(group)) cheap.push(other); }
      if (cheap.length > 0) {
        log(`${isDear ? `$${chosen.cost.toFixed(2)} is over the $${size.to}` : `There's no room for ${chosen.lacks.join(' or ')} in the $${size.to}`}, so the house offers ${cheap.map(({ name }) => `"${name}"`).join(', ')}`, 'INFO', 'BUDGET');
        await addHelp(cheap); there = await basket.menu(); continue;
      }
    }
    const isFine = await settle();
    for (const [key, amount] of chosen.amounts) { const food = basket.foods.get(key); food.most = Math.max(food.most, ROOM * amount); }
    there = await basket.menu();
    if (!isFine) continue;
    if (isRepriced || !(costNow() > size.to && costNow() > MORE_THAN_THOUGHT * chosen.cost)) break;
    isRepriced = true; // the jars are dearer than they usually are
  }

  // ── What that makes ──
  const least = choose({ isCheapest: true });
  // A jar that's bought anyway goes in after all
  const full = new Map(weighed(there).map((dish) => [dish.id, dish]));
  chosen.menu = chosen.menu.map((dish) => { const whole = full.get(dish.id.replace(/, \d leaner$/, '')); return whole && whole.parts.every(({ key }) => chosen.amounts.has(key)) ? whole : dish; });
  const foods = [...chosen.amounts].map(([key, amount]) => {
    const food = there.foods.get(key), { cost, product, units, upTo } = stepFor(food.steps, amount);
    return {
      ...food, insteadOf: there.standIns.find((one) => one.instead === food.name && chosen.menu.some((dish) => dish.swapped.includes(one.food) && dish.parts.some((part) => part.key === key)))?.food, amount, cost, product, units, there: Math.min(food.most, upTo), products: food.products || [], steps: product ? priceSteps([product], food.name, 2 * food.most) : food.steps,
      days: food.isStaple ? [...new Set(slots.map(({ day }) => day))] : [...new Set(slots.flatMap(({ day }, s) => (chosen.menu[s].parts.some((part) => part.key === key) ? [day] : [])))],
    };
  });
  // What the plan has to say about: what its dishes go without, and what they asked for and can't be made
  const unmet = wanted.filter((_, wish) => !chosen.menu.some(({ meets }) => meets.includes(wish))), missed = new Set([...chosen.menu.flatMap(({ without }) => without), ...there.lost.filter(({ dish }) => unmet.some(({ isMet }) => isMet(dish))).map(({ food }) => food), ...foods.filter(({ isStaple, product, atHome }) => isStaple && !product && !atHome).map(({ name }) => name)]), ofThis = (names) => names.filter((name) => missed.has(name));
  const cost = Math.round(foods.reduce((sum, food) => sum + food.cost, 0) * 100) / 100, used = new Set(foods.map(({ name }) => name)), swapped = new Set(chosen.menu.flatMap((dish) => dish.swapped)), standIns = there.standIns.filter(({ food, instead }) => used.has(instead) && swapped.has(food));
  sendEvent('shopping:chosen', { items: foods.map(({ key, name, cost: price, product, atHome }) => ({ key, name, cost: price, found: Boolean(product), ...(atHome && { atHome }) })) });
  const menu = Array.from({ length: days }, (_, d) => slots.flatMap(({ day, type }, s) => (day === d + 1 ? [{ ...chosen.menu[s], type }] : [])));
  log(`The menu: ${foods.length} foods for $${cost.toFixed(2)}, from ${there.dishes.length} dishes. The least these targets take is $${least.cost.toFixed(2)}.${chosen.isOnTarget ? '' : ' The dishes by themselves aren\'t quite on the targets.'}`, 'INFO', 'BUDGET', {
    menu: menu.map((day) => day.map(({ name, isHouse }) => (isHouse ? `${name} (house)` : name))), foods: foods.map(({ name, amount, unit, units, product, cost: price }) => `${name} ${Math.round(amount)}${unit}: ${units} × ${product?.size || '?'} $${price}`),
  });
  return {
    menu, foods, cost, needed: least.isOnTarget ? Math.round(100 * Math.min(least.cost, cost)) / 100 : null, isShut: there.isShut, standIns, notThere: ofThis(there.notThere), noNumbers: ofThis(there.noNumbers), unsure: there.unsure.filter(({ food }) => missed.has(food)),
    wished: wanted.filter((wish) => !unmet.includes(wish)).map(({ said }) => said),
  };
}

module.exports = { planMenu, STAPLES };
