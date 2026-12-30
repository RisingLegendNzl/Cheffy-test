/**
 * utils/make-swap.js
 * ===================
 * Swaps an ingredient in a plan, in two steps. First what could take its place: from the table (utils/substitutes.js), judged by an
 * AI for these very dishes, with what's at home and on the list before anything from the store. Then the swap itself: the product,
 * how much of it, and the recipes written again. When any of that doesn't work out, nothing changes.
 *
 * The app does the sums: see web/src/helpers/swap.js.
 */

'use strict';

const { normalizeKey } = require('../scripts/normalize.js');
const { needsIn, notAllowed, unsure } = require('./food-needs');
const { substitutesFor, amountFor, itemWith, roleOf, isFlavour, describedAs } = require('./substitutes');
const { matcherFor, atHomeIn } = require('./food-names');
const { tableFacts } = require('./nutrition-facts');
const { addSearchTerms } = require('./search-terms');
const { lookFor } = require('./find-product');
const { chooseProduct } = require('./product-checker');
const { whyNot } = require('./basket');
const { factsFor } = require('./product-facts');
const { buyFood, forApp, idAt } = require('./buy-food');
const { inTurns } = require('./in-turns');
const { openShop } = require('./shop');
const { askAI } = require('./ask-ai');
const { modelsFor } = require('./llm-provider.js');
const { swapCoachPrompt } = require('./plan-prompts');
const { rewriteRecipe } = require('./recipe-writer');
const { isLevel } = require('./complexity');
const { thinkingIn } = require('./thinking');

const SECOND = 1000;
// It's a short question while somebody waits, so it's answered without much thought. The recipe that comes after it does get that.
const COACH_AI = { timeoutMs: 16 * SECOND, backupAfterMs: 6 * SECOND };
const LOOKING_MS = 20 * SECOND, MAKING_MS = 60 * SECOND; // no new searches or labels after that
const MOST_OPTIONS = 8, MOST_LOOKED_FOR = 4;  // each food that's looked for takes one to three of the month's calls
const FEW_CALLS = 60;                         // with fewer left, prices wait until a food is picked: a plan needs them more
const ENOUGH_IDEAS = 3;
const MOST_PRODUCTS = 4;                      // that can have something in them they can't have, before the food is given up on
const MOST_MEALS = 21, MOST_FOODS = 80;
const MOST_ITEMS = 40, MOST_STEPS = 20, LONGEST_FOOD = 100, LONGEST_NAME = 160, LONGEST_STEP = 800; // of a meal, more than any plan has
const PLACES = ['home', 'list', 'store'];

/** Said to the person as it is. */
const refusal = (message, status = 422) => Object.assign(new Error(message), { status, isForUser: true });
const capital = (text) => text.charAt(0).toUpperCase() + text.slice(1);
const quiet = () => {};

/** A meal without anything that isn't one, and not longer than meals get: all of it goes to the AI. */
const tidied = ({ level, ...meal }) => ({
  ...meal, ...(isLevel(level) && { level }), name: meal.name.slice(0, LONGEST_NAME), items: meal.items.filter((item) => typeof item?.key === 'string').map((item) => ({ ...item, key: item.key.slice(0, LONGEST_FOOD) })).slice(0, MOST_ITEMS),
  instructions: (Array.isArray(meal.instructions) ? meal.instructions : []).filter((step) => typeof step === 'string').slice(0, MOST_STEPS).map((step) => step.slice(0, LONGEST_STEP)),
});

/** What the app asks, with anything it shouldn't have left out. */
function asked({ store, postcode, food, meals, list, pantry, needs, preferredModel, thinking, wish }) {
  if (typeof food?.name !== 'string' || food.name.length > LONGEST_FOOD || typeof food.key !== 'string' || !Array.isArray(meals) || meals.length === 0 || typeof store !== 'string') throw refusal('Something is missing in the question.', 400);
  const fine = meals.slice(0, MOST_MEALS).filter((meal) => typeof meal?.id === 'string' && typeof meal.name === 'string' && Array.isArray(meal.items) && meal.items.some((item) => item?.food === food.key) && meal.old?.amount > 0).map(tidied);
  if (fine.length === 0) throw refusal('Something is missing in the question.', 400);
  return { store, postcode, food, meals: fine, list: (Array.isArray(list) ? list : []).slice(0, MOST_FOODS).filter((one) => typeof one?.name === 'string' && one.name.length <= LONGEST_FOOD && typeof one.key === 'string'), pantry: String(pantry || '').slice(0, 1000), needs: needs || null, preferredModel, thinking, wish: typeof wish === 'string' ? wish : null };
}

/** Looks for a food at the store and picks the product, like a plan does. Null when it isn't there, or nothing says it's fine. */
async function atTheStore(name, { grams, urls = [], store, shop, ready, limits, isLate, log, hasToBeSure }) {
  const table = await tableFacts(name), key = normalizeKey(name), unit = itemWith({ key: name, food: key }, 100, table).unit === 'ml' ? 'ml' : 'g';
  const [search] = addSearchTerms([{ originalIngredient: name, normalizedKey: key, requested_total_g: grams, requested_unit: unit, stateHint: table.state === 'dry' ? 'dry' : 'as_pack', dayRefs: [1] }], store);
  await ready;
  const found = await lookFor(search, { store, log, shop, before: { failures: 0, inTurn: inTurns(2) }, isLate });
  let products = found.products.filter((product) => !notAllowed(product.name, limits)), why = null;
  const shown = products.filter(({ url }) => urls.includes(url)); // some were turned down when the options were made
  if (shown.length > 0) products = shown;
  for (let tries = 0; products.length > 0 && tries < MOST_PRODUCTS; tries += 1) {
    const product = products.find(({ url }) => url === urls[0]) || chooseProduct(products, grams, name);
    why = hasToBeSure ? await whyNot(product, { name, table }, { limits, store, shop, isLate, log }) : null;
    if (!why) return { food: { key, name, search, unit, table, days: [1], amount: grams, product, products, found: { ...found, products } }, didAnswer: true };
    products = products.filter((one) => one !== product);
  }
  return { food: null, why, didAnswer: found.answers > 0 };
}

/** A food as the plan's list has it, with its label read. key: the name it gets in the plan */
async function bought(food, { key, store, shop, limits, isLate, log, atHome }) {
  const one = await buyFood({ ...food, key, days: [1], atHome }, { store, shop, log, sendEvent: quiet, isOver: isLate, limits });
  const entry = { normalizedKey: key, dayRefs: [], requested_unit: food.unit || 'g', requested_total_g: food.amount || 0 };
  return { result: forApp(one, entry, food.table, store), facts: one.facts, eggGrams: one.eggGrams };
}

/** A name of its own in the plan, like the others have. */
function ownKey(name, list) {
  const usual = normalizeKey(name), taken = new Set(list.map(({ key }) => key));
  let key = usual;
  for (let i = 2; taken.has(key); i += 1) key = `${usual}_${i}`;
  return key;
}

const HEALTH = /\b(?:healthy|healthier|boosts?|immun\w*|libido|testoster\w*|aphrodisiac\w*|cures?|detox\w*|anti-?inflammatory|weight loss|slimming|super ?food)\b/i;
const text = (value, usual = '') => { const said = typeof value === 'string' ? value.trim().replace(/\.$/, '') : ''; return said && said.length <= 110 && !HEALTH.test(said) ? said : usual; };

/**
 * What could take a food's place. question.wish: a food they'd like instead. That one comes first, when the table has it.
 * @returns {Promise<{ does: string, options: object[] }>} options: [{ name, fit, changes, how, by, ratio, from, key, result, items, isWish, check }]
 *   from: 'home', 'list' or 'store'. key: its name in the plan. result: the new entry for the list, null for a food that's on it
 *   already, or whose price wasn't looked up. items: by meal, the food with its amount. check: what may be in it, to look for on the pack
 */
async function swapOptions(question, { log }) {
  const { store, postcode, food, meals, list, pantry, needs, preferredModel, wish } = asked(question), startedAt = Date.now(), isLate = () => Date.now() - startedAt > LOOKING_MS;
  const limits = needsIn(needs), known = substitutesFor(food.name, { dishes: meals.map(({ name }) => name), limits }), grams = meals.reduce((sum, { old }) => sum + old.amount, 0);
  const onList = matcherFor(list.map((one) => ({ ...one, id: one.key, key: one.name }))), isAtHome = atHomeIn(pantry), inDish = matcherFor(meals.flatMap(({ items }) => items.map(({ key }) => ({ key }))));

  /** Where an idea comes from. Null for a food that's in one of the dishes already. */
  const placed = (idea) => {
    if (inDish(idea.name)) return null;
    const there = onList(idea.name);
    if (there) return { ...idea, name: there.name, from: there.atHome ? 'home' : 'list', key: there.id, numbers: there.numbers, eggGrams: there.eggGrams };
    return { ...idea, from: isAtHome(idea.name) ? 'home' : 'store' };
  };
  const ideas = (known?.options || []).map(({ like, ...idea }) => placed({ ...idea, changes: like, isWish: idea.name === wish })).filter(Boolean).sort((a, b) => b.isWish - a.isWish);
  // Something else on the list that does the same job saves a trip, and leftovers. Rice does the job of oats, but not in a porridge:
  // the table can't tell, so the AI has to say yes to these
  if (known && !isFlavour(food.name)) {
    const others = list.filter(({ name }) => roleOf(name) === known.role && !ideas.some((idea) => idea.name === name) && !notAllowed(name, limits) && !inDish(name)).slice(0, 2);
    ideas.push(...others.map(({ name }) => placed({ name, fit: 'different', changes: describedAs(name)?.like || '', how: describedAs(name)?.how || '', by: known.options[0]?.by === 'use' ? 'weight' : known.options[0]?.by || 'weight', ratio: 1, isGuess: true })));
  }
  const first = ideas.slice(0, MOST_OPTIONS + 2);

  const shop = openShop(store, { log, isOver: isLate, postcode }), ready = shop?.start().catch(quiet);
  await ready;
  const isScarce = shop?.calls?.left !== undefined && shop?.calls?.left !== null && shop.calls.left < FEW_CALLS;
  let looked = 0;
  /** The idea with its numbers, its product and how much of it. Null when it can't be used after all. */
  const worked = async (idea) => {
    let numbers = idea.numbers, result = null, key = idea.key, eggGrams = idea.eggGrams;
    const table = numbers || await tableFacts(idea.name), isUnknown = table.source === 'missing' && !isFlavour(idea.name) && !isFlavour(food.name);
    if (!key) {
      key = ownKey(idea.name, list);
      if (idea.from === 'home') {
        if (isUnknown) return null; // there's no label of what's at home
        ({ result, eggGrams } = await bought({ name: idea.name, table, unit: itemWith({ key: idea.name, food: key }, 100, table).unit === 'ml' ? 'ml' : 'g' }, { key, store, shop: null, limits, isLate, log, atHome: true }));
      } else if (!isScarce && looked < MOST_LOOKED_FOR) {
        looked += 1;
        const { food: there, didAnswer } = await atTheStore(idea.name, { grams: grams * (idea.ratio || 1), store, shop, ready, limits, isLate, log, hasToBeSure: limits.any && unsure(idea.name, limits).length > 0 });
        if (!there && didAnswer) return null;
        if (there) {
          // Not in Cheffy's table: then the label has to say what it comes to
          if (isUnknown) numbers = (await factsFor(there.product, { food: idea.name, id: idAt(store, shop, there.product), table, shop, isOver: isLate, log })).facts;
          if (isUnknown && numbers.source !== 'label') return null;
          ({ result, eggGrams } = await bought(there, { key, store, shop: isUnknown ? shop : null, limits, isLate, log }));
        } else if (isUnknown) return null;
      } else if (isUnknown || idea.from === 'store' && !isScarce) return null; // enough was looked for
    }
    const facts = numbers || table, items = Object.fromEntries(meals.map(({ id, old }) => [id, itemWith({ key: idea.name, food: key }, amountFor(idea, old, facts), facts, { eggGrams })]));
    const { name, fit, changes, how, by, ratio, from, isWish } = idea, check = result && from !== 'home' ? [] : unsure(name, limits);
    return { name, fit, changes, how, by, ratio, from, key, result, items, ...(isWish && { isWish }), ...(check.length > 0 && { check }) };
  };

  const coach = askAI({
    models: modelsFor(preferredModel, log), payload: swapCoachPrompt({ food: food.name, meals: meals.slice(0, 4), ideas: first.map(({ name }) => name), more: first.length < ENOUGH_IDEAS ? 4 : 0, needs }), task: 'chefRecipe', label: `What can replace ${food.name}`, log, ...COACH_AI,
    check: (answer) => { if (!Array.isArray(answer?.ideas) && !Array.isArray(answer?.more)) throw new Error('no ideas in the answer'); },
  }).catch((error) => { log(`The ideas go by the table: ${error.message}`, 'WARN', 'LLM'); return null; });
  const [answer, options] = await Promise.all([coach, Promise.all(first.map(worked))]);

  // What the AI says about these dishes counts for more than the table
  const judged = options.map((option, i) => {
    const said = answer?.ideas?.find?.((idea) => Number(idea?.idea) === i + 1);
    if (!option || !said) return option && !first[i].isGuess && { ...option, said: null };
    return { ...option, said: said.fit, fit: said.fit === 'close' ? 'close' : 'different', changes: text(said.changes, option.changes), how: typeof said.how === 'string' ? text(said.how) || option.how : option.how };
  }).filter(Boolean);
  let usable = judged.filter(({ said, changes }) => said !== 'no' && changes);
  if (usable.length === 0) usable = judged.filter(({ fit }) => fit === 'close').map((option) => ({ ...option, fit: 'different' })); // an AI that likes nothing
  if (usable.length < ENOUGH_IDEAS && Array.isArray(answer?.more)) {
    looked = Math.min(looked, MOST_LOOKED_FOR - 2);
    const more = answer.more.filter((idea) => typeof idea?.name === 'string' && idea.name.trim() && idea.name.length <= 40 && idea.fit !== 'no' && !notAllowed(idea.name, limits) && !judged.some(({ name }) => name === idea.name.toLowerCase().trim())).slice(0, 4)
      .map(({ name, fit, changes, how, instead }) => placed({ name: name.toLowerCase().trim(), fit: fit === 'close' ? 'close' : 'different', changes: text(changes), how: text(how), by: 'use', ratio: Math.min(4, Math.max(0.02, Number(instead) / 100 || 1)) })).filter((idea) => idea?.changes);
    usable.push(...(await Promise.all(more.map(worked))).filter(Boolean));
  }
  await shop?.leave();
  const place = ({ fit, from, isWish }) => (isWish ? -20 : 0) + (fit === 'close' ? 0 : 10) + PLACES.indexOf(from);
  return {
    does: text(answer?.does, known?.does || ''),
    options: usable.map(({ said, ...option }) => option).sort((a, b) => place(a) - place(b)).slice(0, MOST_OPTIONS),
  };
}

/**
 * Makes a swap.
 * @param {object} question - The same as for swapOptions(), with to: { name, key, by, ratio, how, urls } of the option that was picked
 * @returns {Promise<{ key: string, result: object|null, meals: object[] }>} meals: [{ id, items, name, description, instructions, water }]
 */
async function makeSwap(question, { log }) {
  const { store, postcode, food, meals, list, pantry, needs, preferredModel, thinking } = asked(question), { to } = question, startedAt = Date.now(), isLate = () => Date.now() - startedAt > MAKING_MS;
  if (typeof to?.name !== 'string' || !to.name.trim() || to.name.length > LONGEST_FOOD) throw refusal('Something is missing in the question.', 400);
  const limits = needsIn(needs), banned = notAllowed(to.name, limits);
  if (banned) throw refusal(`${capital(to.name)} has ${banned.say === to.name ? 'something' : banned.say} in it that you don't have, so nothing was changed.`);
  const idea = { name: to.name, by: ['protein', 'kcal', 'fat', 'weight', 'use'].includes(to.by) ? to.by : 'weight', ratio: Math.min(10, Math.max(0.01, Number(to.ratio) || 1)) }, how = text(to.how);

  const there = list.find(({ key }) => key === to.key), shop = there ? null : openShop(store, { log, isOver: isLate, postcode });
  let key = there?.key, result = null, facts = there && (there.numbers || await tableFacts(there.name)), eggGrams = there?.eggGrams;
  try {
    if (!there) {
      key = ownKey(to.name, list);
      const table = await tableFacts(to.name), grams = meals.reduce((sum, { old }) => sum + amountFor(idea, old, table), 0);
      if (atHomeIn(pantry)(to.name)) ({ result, facts } = await bought({ name: to.name, table }, { key, store, shop: null, limits, isLate, log, atHome: true }));
      else {
        const { food: found, why } = await atTheStore(to.name, { grams, urls: Array.isArray(to.urls) ? to.urls : [], store, shop, ready: shop?.start().catch(quiet), limits, isLate, log, hasToBeSure: limits.any });
        if (!found) throw refusal(why ? `No ${to.name} at ${store} could be shown to be without ${why.say}, so nothing was changed.` : `${capital(to.name)} isn't at ${store} right now, so nothing was changed.`);
        ({ result, facts, eggGrams } = await bought(found, { key, store, shop, limits, isLate, log }));
        if (facts.source === 'missing' && !isFlavour(to.name) && !isFlavour(food.name)) throw refusal(`There are no nutrition numbers for ${to.name}, so nothing was changed.`);
      }
    }
  } finally { await shop?.leave(); }

  const models = modelsFor(preferredModel, log);
  const written = await Promise.all(meals.map(async (meal) => {
    const item = itemWith({ key: to.name, food: key }, amountFor(idea, meal.old, facts), facts, { eggGrams }), items = meal.items.map((one) => (one.food === food.key ? item : one));
    const recipe = await rewriteRecipe({ ...meal, items }, { from: food.name, to: to.name, how, needs, models, thinking: thinkingIn(thinking, models[0]), log });
    return recipe && { id: meal.id, items, ...recipe };
  }));
  if (written.some((meal) => !meal)) throw refusal(`${meals.length > 1 ? 'The recipes' : 'The recipe'} couldn't be written well with ${to.name}, so nothing was changed. You can try again.`);
  log(`${to.name} instead of ${food.name} in ${meals.length} ${meals.length === 1 ? 'meal' : 'meals'}`, 'SUCCESS', 'SWAP');
  return { key, result, meals: written };
}

module.exports = { swapOptions, makeSwap };
