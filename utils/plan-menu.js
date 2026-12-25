/**
 * utils/plan-menu.js
 * ===================
 * From what someone wants to a menu they can buy: a dish for every meal of the plan, and the foods those are made of.
 *
 * 1. An AI writes the dishes to choose from (utils/write-menu.js), and what's in them is looked up at the shop in the meantime
 *    (utils/basket.js).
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
const { menuSizeFor } = require('./budget');
const { mealsFor } = require('./plan-prompts');
const { formOf, mainOf, isAlike } = require('./dish-kinds');
const { notInIt } = require('./dish-check');
const { tastesIn, fewestFor } = require('./seasoning');
const { LEVELS, levelOf } = require('./complexity');
const { daysOf, groupsWith } = require('./focus');
const { stepFor, priceSteps } = require('./price-steps');
const { notAllowed } = require('./food-needs');
const { atHomeIn } = require('./food-names');
const { usualPack } = require('./usual-prices');

// In every plan, whatever the budget: grams or ml a day. They're bought like the rest, unless they're at home.
const STAPLES = [['olive oil', 12], ['salt', 4], ['black pepper', 3]];

// What's against a dish, as a part of what one is worth: see utils/choose-dishes.js
const HOUSE = 0.5, MISNAMED = 0.15, MISSING = 0.12, BLAND = 0.1, RECENT = 0.9, OTHER_LEVEL = 0.2;
const ONE_MORE = 1;                       // dish of each kind than the menu needs, so there's something to choose
const TOO_DEAR = 1.03, FEW_NEW = 2, MOST_HELP = 6; // times the top of the budget, and then: house dishes that take a few new foods
const MORE_THAN_THOUGHT = 1.08;           // times what the menu would cost, once the jars have a real price
const MOST_ROUNDS = 6, MOST_OFFERS = 4;
const ROOM = 1.4;                         // times what the menu takes of a food, for what the portions may need

const STEPS = Object.keys(LEVELS);
const isMain = (type) => type === 'Lunch' || type === 'Dinner';
const wordsOf = (name) => new Set(name.toLowerCase().split(/[^a-z]+/).filter((word) => word.length > 3 && !/^(?:with|style|slow|homemade)$/.test(word)).map((word) => word.replace(/(?:es|s|y)$/, '')));
/** Whether they had a dish lately, also under nearly the same name. */
function hadLately(name, recent) {
  const own = wordsOf(name);
  return own.size > 0 && recent.some((other) => { const theirs = wordsOf(other), shared = [...own].filter((word) => theirs.has(word)).length; return shared >= 0.75 * Math.max(own.size, theirs.size); });
}
const shuffled = (list, random) => list.map((one) => [random(), one]).sort(([a], [b]) => a - b).map(([, one]) => one);

/** The house dishes for a plan's meals. A lunch or dinner is for the meal that's as involved as it is. */
function houseFor(meals, { limits, levels, random }) {
  const types = [...new Set(meals)], forMain = types.filter(isMain), place = ({ level }) => forMain.find((type) => levels[type] === level) || forMain.at(level === 'advanced' ? -1 : 0);
  return shuffled([
    ...types.filter((type) => !isMain(type)).flatMap((type) => houseDishes(type, { limits })),
    ...(forMain.length > 0 ? houseDishes('Dinner', { limits }).map((dish) => { const type = place(dish); return { ...dish, type, id: dish.id.replace(/^\w+/, type) }; }) : []),
  ], random);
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
async function planMenu({ days, formData, targets, perMeal, limits, focus, levels, ideas, models, store, shop, ready, isLate, log, sendEvent, random = Math.random }) {
  const meals = mealsFor(parseInt(formData.eatingOccasions, 10)), size = menuSizeFor(formData.costPriority, { variety: formData.mealVariety, days, meals }), slots = Array.from({ length: days }, (_, d) => meals.map((type) => ({ day: d + 1, type }))).flat();
  const wishes = wishesIn(formData.cuisine, limits), groups = daysOf(focus, { limits, formData, days }), isSmall = formData.costPriority === 'Extreme Budget';
  const kcalFor = (type) => (type === 'Snack' ? perMeal.snack : (type === 'Dinner' && perMeal.dinner) || perMeal.main).calories;
  const basket = openBasket({ store, shop, ready, isLate, log, sendEvent, limits, isAtHome: atHomeIn(formData.pantry), isSmall, days }), always = [];
  for (const [name, aDay] of STAPLES) if (!notAllowed(name, limits)) always.push([await basket.put(name, aDay * days), aDay * days]);

  // ── 1. What the AI thinks of ──
  const written = await writeMenu({ days, formData, limits, perMeal, ideas, repeats: size.repeats, wishes, models, log, onDish: basket.add });
  const named = written.filter((dish) => dish.asked && !wishes.some(({ isMet }) => isMet(dish))); // dishes they asked for that Cheffy has no word for
  const wanted = [...wishes, ...named.map(({ id, name }) => ({ said: name.toLowerCase(), isMet: (dish) => dish.id === id }))];
  for (const dish of written) dish.asked = wanted.some(({ isMet }) => isMet(dish));
  let there = await basket.menu();

  // ── 2. What the house can add ──
  const house = houseFor(meals, { limits, levels, random }), isThere = (dish) => there.dishes.some((other) => other.id === dish.id || isAlike(other, dish));
  const takes = new Map(await Promise.all(house.map(async (dish) => [dish, await basket.newIn(dish)]))), dollars = (dish) => takes.get(dish).reduce((sum, name) => sum + usualPack(name).price, 0), cheapest = (list) => [...list].sort((a, b) => dollars(a) - dollars(b));
  const namesOf = (dish) => dish.foods.map(({ name }) => name), help = new Set(), has = (group) => (dish) => groupsWith(namesOf(dish), [group], formData).length > 0;
  const addHelp = async (list) => { for (const dish of list) { help.add(dish); await basket.add(Object.assign(dish, { asked: wanted.some(({ isMet }) => isMet(dish)) })); } there = await basket.menu(); };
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
    if (offered.size === 0) break;
    await addHelp(offered); // the shop can be without what's in those too, so it's looked at again
  }

  // ── 3. The choice ──
  const weighed = ({ dishes, foods }) => {
    const all = dishes.map((dish) => ({ ...dish, foods: dish.parts.map(({ key, grams, forTaste }) => ({ name: foods.get(key).name, grams, forTaste })) })), kin = [];
    return all.map((dish, i) => {
      const other = all.findIndex((one, j) => j < i && isAlike(one, dish)), level = levelOf(levels, dish.type), names = namesOf(dish), items = names.map((key) => ({ key })), misnamed = notInIt(dish.name, items);
      kin.push(other < 0 ? dish.id : kin[other]);
      const harm = (dish.isHouse ? HOUSE : 0) + MISNAMED * misnamed.length + MISSING * dish.missing + (tastesIn(items).length < fewestFor(dish.type, level) ? BLAND : 0) + (hadLately(dish.name, ideas.recent.dishes) ? RECENT : 0) + (dish.level ? OTHER_LEVEL * Math.abs(STEPS.indexOf(dish.level) - STEPS.indexOf(level)) : 0);
      const main = mainOf(dish);
      return { ...dish, harm, form: formOf(dish), main: dish.parts[names.indexOf(main)]?.key, kin: kin[i], meets: wanted.flatMap(({ isMet }, wish) => (isMet(dish) ? [wish] : [])), focus: groupsWith(names, Object.keys(groups), formData) };
    });
  };
  const choose = (more) => chooseDishes({ slots, dishes: weighed(there), foods: there.foods, targets, kcalFor, budget: size, often: size.often, repeats: size.repeats, wishes: wanted.length, focus: groups, always, ...more });

  let chosen = null, isHelped = false, isRepriced = false;
  const checked = new Set(), costNow = () => [...chosen.amounts].reduce((sum, [key, amount]) => sum + stepFor(there.foods.get(key).steps, amount).cost, 0);
  /** Looks up what the menu needs besides, and checks what's on the labels. True when all of it can be bought. */
  async function settle() {
    const used = [...chosen.amounts].map(([key, amount]) => ({ food: there.foods.get(key), product: stepFor(there.foods.get(key).steps, amount)?.product })), jars = used.filter(({ food }) => !food.finding && !food.atHome).map(({ food }) => food);
    // The labels are for later, but there's time for them now
    if (shop) for (const { food, product } of used) if (product && !food.forTaste) shop.label({ id: idAt(store, product), size: product.size }, 1).catch(() => {});
    await basket.find(jars.map(({ key }) => key));
    let isFine = jars.every(({ products, isStaple, ruledOut }) => products?.length > 0 || (isStaple && !ruledOut) || there.isShut);
    if (limits.any) {
      const picked = used.filter(({ food }) => !food.atHome && !food.ruledOut).map(({ food, product }) => ({ food, product: product || stepFor(priceSteps(food.products || [], food.name, food.want), food.want)?.product || { name: '', url: '#' } })).filter(({ food, product }) => !checked.has(`${food.key} ${product.url}`));
      const answers = await Promise.all(picked.map(({ food, product }) => whyNot(product, food, { limits, store, shop, isLate, log })));
      picked.forEach(({ food, product }, i) => { checked.add(`${food.key} ${product.url}`); if (answers[i]) { basket.turnDown(food.key, product.url === '#' ? null : product, answers[i]); isFine = false; } });
    }
    return isFine;
  }
  for (let round = 0; round < MOST_ROUNDS; round += 1) {
    chosen = choose();
    if (!chosen) throw new Error('no dishes for every meal');
    if (chosen.cost > TOO_DEAR * size.to && !isHelped) {
      isHelped = true;
      const cheap = cheapest(house.filter((dish) => !help.has(dish) && !isThere(dish) && takes.get(dish).length <= FEW_NEW)).slice(0, MOST_HELP);
      if (cheap.length > 0) { log(`$${chosen.cost.toFixed(2)} is over the $${size.to}, so the house offers ${cheap.map(({ name }) => `"${name}"`).join(', ')}`, 'INFO', 'BUDGET'); await addHelp(cheap); continue; }
    }
    const isFine = await settle();
    for (const [key, amount] of chosen.amounts) { const food = basket.foods.get(key); food.most = Math.max(food.most, ROOM * amount); }
    there = await basket.menu();
    if (!isFine) continue;
    if (isRepriced || !(costNow() > size.to && costNow() > MORE_THAN_THOUGHT * chosen.cost)) break;
    isRepriced = true; // the jars are dearer than they usually are
  }

  // ── What that makes ──
  const least = choose({ isCheapest: true }), foods = [...chosen.amounts].map(([key, amount]) => {
    const food = there.foods.get(key), { cost, product, units, upTo } = stepFor(food.steps, amount);
    return {
      ...food, amount, cost, product, units, there: Math.min(food.most, upTo), products: food.products || [], steps: product ? priceSteps([product], food.name, 2 * food.most) : food.steps,
      days: food.isStaple ? [...new Set(slots.map(({ day }) => day))] : [...new Set(slots.flatMap(({ day }, s) => (chosen.menu[s].parts.some((part) => part.key === key) ? [day] : [])))],
    };
  });
  const cost = Math.round(foods.reduce((sum, food) => sum + food.cost, 0) * 100) / 100, used = new Set(foods.map(({ name }) => name)), standIns = there.standIns.filter(({ instead }) => used.has(instead) && foods.find(({ name }) => name === instead).insteadOf);
  sendEvent('shopping:chosen', { items: foods.map(({ key, name, cost: price, product, atHome }) => ({ key, name, cost: price, found: Boolean(product), ...(atHome && { atHome }) })) });
  const menu = Array.from({ length: days }, (_, d) => slots.flatMap(({ day, type }, s) => (day === d + 1 ? [{ ...chosen.menu[s], type }] : [])));
  log(`The menu: ${foods.length} foods for $${cost.toFixed(2)}, from ${there.dishes.length} dishes. The least these targets take is $${least.cost.toFixed(2)}.${chosen.isOnTarget ? '' : ' The dishes by themselves aren\'t quite on the targets.'}`, 'INFO', 'BUDGET', {
    menu: menu.map((day) => day.map(({ name, isHouse }) => (isHouse ? `${name} (house)` : name))), foods: foods.map(({ name, amount, unit, units, product, cost: price }) => `${name} ${Math.round(amount)}${unit}: ${units} × ${product?.size || '?'} $${price}`),
  });
  return {
    menu, foods, cost, needed: least.isOnTarget ? Math.min(least.cost, cost) : null, isShut: there.isShut, standIns, notThere: there.notThere, noNumbers: there.noNumbers, unsure: there.unsure,
    wished: wanted.filter(({ isMet }) => chosen.menu.some(isMet)).map(({ said }) => said),
  };
}

module.exports = { planMenu, STAPLES };
