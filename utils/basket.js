/**
 * utils/basket.js
 * ================
 * What the dishes on a menu are made of, at the shop. A food is looked up as soon as a dish that has it is written, while the AI is still
 * busy with the next one, so there's hardly any waiting for the shop afterwards.
 *
 *   What nearly every plan takes is looked up before there's any dish, since the AI thinks for a second or two first. Those stand at the
 *   back of the line, and nobody waits for one that no dish needs.
 *   What's as good as the same is bought as one: "tasty cheese" and "grated cheddar" (utils/food-names.js).
 *   Where every call counts, as in New Zealand, nothing is looked up until it's on the menu. Until then it has its usual price.
 *   Seasonings are looked up last, once it's known which dishes are on the menu. Until then they have their usual price. There are a lot of
 *   them, and they all cost about the same.
 *   A food the shop hasn't got is replaced by the closest one there is, and only when that's hardly noticed. Otherwise the dish does
 *   without if it can, and isn't made if it can't.
 */

'use strict';

const { normalizeKey } = require('../scripts/normalize.js');
const { addSearchTerms, termsFor } = require('./search-terms');
const { lookFor, chooseFrom } = require('./find-product');
const { inTurns } = require('./in-turns');
const { tableFacts, macrosOf } = require('./nutrition-facts');
const { priceSteps, usualSteps, stepFor } = require('./price-steps');
const { factsFor } = require('./product-facts');
const { productIdIn, isSearchOnly } = require('./shop-api');
const { needsIn, notAllowed, checkProduct } = require('./food-needs');
const { substitutesFor } = require('./substitutes');
const { familyOf, unitOf, matcherFor } = require('./food-names');
const { roleOf } = require('./dish-kinds');
const { isForTaste } = require('./fit-portions');
const { isNamedAfter, isMadeBy } = require('./seasoning');
const { notInIt } = require('./dish-check');
const { pieceFor } = require('./pieces');
const { usualPack } = require('./usual-prices');

const SEARCHES_AT_ONCE = 5;      // without the new APIs. Those shops answer one search in about a second, but ten at once took over five each.
const FIRST_IN_LINE = 8;         // foods that are looked for at a time, those of the first dishes first
const LAST_IN_LINE = 9;          // for a food there's no dish for yet
const IS_SHUT = 0.3;             // with fewer of the foods found than this, it's the shop that doesn't answer
const MOST_STAND_INS = 4, TRIES = 2; // foods another one is looked up for, and how many are tried each time
const MOST_LABELS = 4;           // products of one food that can turn out to have something in them they can't have, before it's left out
const MOST_OF_IT = 0.35;         // of a dish's energy: without a food like that it's another dish
const FROM_A_CAN = 2.4;          // grams of lentils from a can for one of dry ones, drained
const FRESH_FOR = [[/^frozen (?:chopped )?spinach$/i, 'baby spinach'], [/^frozen broccoli(?: florets)?$/i, 'broccoli'], [/^frozen cauliflower(?: florets)?$/i, 'cauliflower'], [/^frozen (?:green )?beans$/i, 'green beans']];
const PLENTY = 2;                // times what a dish takes on every day, for how many packs there could be
const AT_HOME = [{ upTo: Infinity, cost: 0, product: null, units: 0 }];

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

const idAt = (store, product) => product.product_id || productIdIn(store, product.url);
const hintFor = (table) => (table.state === 'dry' ? 'dry' : 'as_pack');

/**
 * Why someone can't have a product, by its label: { say: 'gluten and wheat' }. Null when they can.
 * Of a food that can go either way, like stock, there has to be a label that says what's in it.
 */
async function whyNot(product, { name, table }, { limits, store, shop, isLate, log }) {
  const { label } = await factsFor(product, { food: name, id: idAt(store, product), table, shop, isOver: isLate, log });
  const { problem, open } = checkProduct({ name: product.name, food: name }, label, limits);
  return problem || (open.length > 0 ? { say: open[0] } : null);
}

/** What a gram or ml of a food comes to. */
function perOf(name, facts) {
  const { kcal, p, f, c } = macrosOf({ key: name, qty_value: 1000, qty_unit: unitOf(name), stateHint: hintFor(facts) }, facts);
  return { kcal: kcal / 1000, p: p / 1000, f: f / 1000, c: c / 1000 };
}

const SAYS_LITTLE = /^(?:fresh|tasty|white|light|low|fat|lean|free|range|large|small|baby|dried|ground|plain|full|cream|extra|with|and)$/;
const wordsIn = (text) => new Set(text.toLowerCase().split(/[^a-z]+/).filter((word) => word.length > 2 && !SAYS_LITTLE.test(word)).map((word) => word.replace(/(?:es|s)$/, '')));
/** Whether a dish says in its name that it's this one of a family: "Penne with Broccoli" isn't made with macaroni, and "Tuna Pasta" can be. */
const isSaidIn = (dish, food, { name, family }) => { const said = wordsIn(dish), other = new Set([...wordsIn(name), ...wordsIn(family)]); return [...wordsIn(food)].some((word) => said.has(word) && !other.has(word)); };

/** How much of the new food does what a gram of the old one did. */
function shareInstead(old, { by, ratio }, facts) {
  const same = by === 'use' ? ratio : by !== 'weight' && old.table[by] > 1 && facts[by] > 1 ? old.table[by] / facts[by] : 1;
  return Math.min(2, Math.max(0.5, same));
}

/**
 * @param {object} about
 * @param {object|null} about.shop - From openShop() in utils/shop.js, and ready: a promise for when it can be asked
 * @param {() => boolean} about.isLate - True once there's no time left for new searches
 * @param {object} [about.limits] - What they can't have, from needsIn() in utils/food-needs.js
 * @param {(name: string) => boolean} [about.isAtHome] - From atHomeIn() in utils/food-names.js
 * @param {boolean} [about.isSmall] - A small budget: one kind of stock does for all dishes
 * @param {number} [about.days]
 */
function openBasket({ store, shop, ready, isLate, log, sendEvent, limits = needsIn(), isAtHome = () => false, isSmall = false, days = 1 }) {
  const foods = new Map(), byName = new Map(), families = new Map(), all = [], ownKey = ownKeys(), before = { failures: 0, inTurn: inTurns(SEARCHES_AT_ONCE) };
  const isFrugal = isSearchOnly(store); // only what's on the menu is looked up
  let inLine = 0, adding = Promise.resolve();

  const nameOf = async (name) => { const table = await tableFacts(name); return { table, id: `${termsFor(name).same}${table.state === 'dry' ? ' dry' : ''}` }; };
  /** The food in the basket that a dish gets for this one, if there is one. What was only expected comes after what another dish has, and lean mince isn't the usual one. */
  function knownAs(name, { id, table }, dish) {
    const relative = families.get(familyOf(name, { isSmall })), own = byName.get(id);
    if (own && !own.isGuess) return own;
    if (relative && !isSaidIn(dish, name, relative)) return relative;
    return own && own.table.kcal === table.kcal && own.table.fat === table.fat ? own : null;
  }

  /** The food in the basket for a name, which can be there under another one. isApart: not one that's only as good as the same. isGuess: no dish has it yet */
  async function foodFor(name, dish = '', { isApart = false, isGuess = false } = {}) {
    const { table, id } = await nameOf(name), known = isApart || isGuess ? byName.get(id) : knownAs(name, { id, table }, dish), family = familyOf(name, { isSmall });
    /** The first one that a dish has stands for all that are as good as the same. */
    const claim = (food) => { if (!isGuess) food.isGuess = false; if (family && !isGuess && !families.has(family)) families.set(family, food); return food; };
    if (known) { known.names.add(name); return claim(known); }
    const food = { key: ownKey(name), name, names: new Set([name]), role: roleOf(name), forTaste: isForTaste(name), unit: unitOf(name), table, per: perOf(name, table), atHome: isAtHome(name), usual: usualPack(name, store), family, isGuess, most: 0, want: 0 };
    foods.set(food.key, food); byName.set(id, food);
    return claim(food);
  }

  // ── Looking them up ──
  /** Looks for a food and puts down what the shop has. Asking twice is asking once. */
  const find = (food) => { food.finding = food.finding || (food.atHome ? Promise.resolve() : look(food)); return food.finding; };
  async function look(food) {
    const { key, name, want, unit, table } = food;
    sendEvent('ingredient:searching', { key, name });
    [food.search] = addSearchTerms([{ originalIngredient: name, normalizedKey: key, requested_total_g: want, requested_unit: unit, stateHint: hintFor(table), dayRefs: [food.isGuess ? LAST_IN_LINE : 1 + Math.floor((inLine++) / FIRST_IN_LINE)] }], store);
    food.products = [];
    try {
      await ready;
      food.found = await lookFor(food.search, { store, log, shop, before, isLate });
      food.products = food.found.products.filter((product) => !notAllowed(product.name, limits));
      if (food.products.length === 0 && food.found.products.length > 0) food.ruledOut = notAllowed(food.found.products[0].name, limits);
      food.found = { ...food.found, products: food.products };
      food.isUnknown = food.found.answers === 0; // nobody said whether it's there, such as when the month's calls ran out halfway. It has its usual price
    } catch (error) {
      food.error = error.message;
      log(`Looking for "${name}" failed: ${error.message}`, 'CRITICAL', 'MARKET_RUN', { stack: error.stack?.substring(0, 300) });
    }
    const { product } = stepFor(priceSteps(food.products, name, want), want) || {};
    // Not in Cheffy's table: then what's on the pack says what it comes to. Without that there's nothing to plan with.
    if (table.source === 'missing' && !food.forTaste && product) {
      const { facts } = await factsFor(product, { food: name, id: idAt(store, product), table, shop, isOver: isLate, log });
      if (facts.source === 'label') Object.assign(food, { per: perOf(name, facts), isKnown: true });
    }
    food.isLooked = true;
    sendEvent('ingredient:priced', { key, found: Boolean(product), price: product?.price ?? null, size: product?.size ?? null, pack_grams: product?.pack_grams ?? null, deal: product?.deal ?? null, needed: want });
  }

  /** Puts a dish in, from tidyDish() in utils/dishes.js. Its foods are looked up right away, but for its seasonings. */
  function add(dish) {
    adding = adding.then(async () => {
      const parts = new Map();
      for (const { name, grams, forTaste } of dish.foods) {
        const food = await foodFor(name, dish.name), known = parts.get(food.key), amount = (known?.grams || 0) + grams, each = pieceFor(food.name)?.grams;
        parts.set(food.key, { key: food.key, grams: each ? Math.max(1, Math.round(amount / each)) * each : amount, forTaste, ...(each && { each }) });
        food.want = Math.max(food.want, amount); food.most = Math.max(food.most, PLENTY * days * amount);
      }
      all.push(Object.assign(dish, { parts: [...parts.values()] })); // the same one: whether it was asked for is only known at the end
      for (const { key } of parts.values()) if (!isFrugal && !foods.get(key).forTaste && !isOil(foods.get(key))) void find(foods.get(key));
    }).catch((error) => log(`"${dish.name}" can't be used: ${error.message}`, 'WARN', 'MENU'));
    return adding;
  }
  const isOil = ({ name }) => /\bolive oil\b/.test(name);
  /** Looks up foods there's no dish for yet, and most likely will be. */
  const expect = (names) => {
    if (isFrugal) return adding;
    adding = adding.then(async () => { for (const name of names) if (!isAtHome(name) && !notAllowed(name, limits)) void find(await foodFor(name, '', { isGuess: true })); });
    return adding;
  };
  /** A food that isn't from a dish: the olive oil, salt and pepper that every plan has. */
  const put = async (name, amount) => { await adding; const food = await foodFor(name); food.isStaple = true; food.want = Math.max(food.want, amount); food.most = Math.max(food.most, PLENTY * amount); return food.key; };

  /** What the dishes take, and what's in every plan. */
  const needed = () => { const keys = new Set(all.flatMap(({ parts }) => parts.map(({ key }) => key))); return [...foods.values()].filter((food) => food.isStaple || keys.has(food.key)); };
  const priced = async () => { await adding; await Promise.all(needed().map(({ finding }) => finding)); };
  /** The names of a dish's foods that no other dish has yet, or that the shop hasn't got. Its seasonings don't count. */
  async function newIn(dish) {
    await adding;
    const names = [], there = new Set(needed());
    for (const { name, forTaste } of dish.foods) {
      if (forTaste || isOil({ name }) || isAtHome(name)) continue;
      const food = knownAs(name, await nameOf(name), dish.name);
      if (!there.has(food) || !(food.atHome || food.products?.length > 0 || (food.finding && !food.isLooked) || (isFrugal && !food.finding))) names.push(name);
    }
    return names;
  }

  // ── What there is ──
  /** What more and more of a food costs. None when the shop hasn't got it, or when nobody knows what's in it. */
  function stepsOf(food, isShut) {
    if (food.atHome) return AT_HOME;
    if (food.ruledOut || (!isCounted(food) && !food.isAsked)) return [];
    if (food.products?.length > 0) return priceSteps(food.products, food.name, food.most);
    return !food.finding || isShut || food.isStaple || food.isUnknown ? usualSteps(food.usual, food.name, food.most) : [];
  }
  const isCounted = ({ forTaste, isKnown, table }) => forTaste || isKnown || table.source !== 'missing';

  /** The same food as something else, for one that the shop hasn't got: low fat milk, fresh spinach for frozen, and lentils from a can for dry ones. */
  async function inAnotherForm({ name, names, family, table, want, most }) {
    const relative = families.get(family);
    if (relative && relative.name !== name && relative.products?.length > 0) return { food: relative, option: {}, share: 1, isSame: true, isQuiet: true };
    for (const said of names) {
      const other = said !== name && !isLate() && await foodFor(said, '', { isApart: true });
      if (!other || other.name === name) continue;
      other.want = Math.max(other.want, want); other.most = Math.max(other.most, most);
      await find(other);
      if (other.products?.length > 0) return { food: other, option: {}, share: 1, isSame: true, isQuiet: true }; // a dish had it like that
    }
    const fresh = FRESH_FOR.find(([pattern]) => pattern.test(name))?.[1], plain = name.replace(/\b(?:dried|dry|whole|french|green|brown|black(?! beans)|puy)\b ?/gi, '').trim();
    if (!fresh && (table.state !== 'dry' || !/\b(?:lentils?|chick ?peas?|beans?)$/i.test(plain) || /\b(?:red|split)\b/i.test(name))) return null;
    const other = await foodFor(fresh || `canned ${plain}`), share = fresh ? 1 : FROM_A_CAN;
    if (!other.atHome && !other.finding && isLate()) return null;
    other.want = Math.max(other.want, share * want); other.most = Math.max(other.most, share * most);
    await find(other);
    return other.atHome || other.products?.length > 0 ? { food: other, option: { like: fresh ? 'It\'s fresh, and cooks faster' : 'They\'re cooked already' }, share, isSame: true } : null;
  }

  /** The closest thing to a food that the shop hasn't got. isWorthIt: also when it has to be looked up first */
  async function closestTo(food, isWorthIt) {
    const same = await inAnotherForm(food);
    if (same) return same;
    const close = (substitutesFor(food.name, { limits })?.options || []).filter(({ fit }) => fit === 'close'), there = matcherFor([...foods.values()].filter((one) => one !== food && (one.atHome || one.products?.length > 0)).map((one) => ({ key: one.name, food: one })));
    for (const option of close) { const found = there(option.name); if (found) return { food: found.food, option }; }
    let left = isWorthIt ? TRIES : 0;
    for (const option of close) {
      if (left === 0 || isLate()) return null;
      const next = await foodFor(option.name);
      if (next === food || next.finding) continue; // basa is white fish, and there's none of that
      left -= 1;
      next.want = Math.max(next.want, food.want); next.most = Math.max(next.most, food.most);
      await find(next);
      if (next.products?.length > 0) return { food: next, option };
    }
    return null;
  }

  const became = new Map(); // foods that are another one now, by their key: { food, share }
  const now = (key) => { let at = { food: foods.get(key), share: 1 }; for (let i = 0; became.has(at.food.key) && i < became.size; i += 1) { const { food, share } = became.get(at.food.key); at = { food, share: at.share * share }; } return at; };
  const standIns = [];
  let tried = new Set(), lookedUp = 0;

  /** What a dish is made of: its first food, one with most of what it comes to, or the paste that makes it that dish. */
  function isMadeOf(dish, part) {
    const food = foods.get(part.key), energy = (one) => foods.get(one.key).per.kcal * one.grams;
    if (food.forTaste) return isMadeBy(dish.name, food.name);
    return dish.parts.find(({ forTaste }) => !forTaste) === part || energy(part) >= MOST_OF_IT * dish.parts.reduce((sum, one) => sum + energy(one), 0);
  }
  /** Whether a dish is another one without a food: it's what it's made of, or what it's named after. */
  function isTheDish(dish, part) {
    const food = foods.get(part.key), others = dish.parts.filter((one) => one !== part).map(({ key }) => ({ key: foods.get(key).name }));
    if (isMadeOf(dish, part)) return true;
    return food.forTaste ? isNamedAfter(dish.name, food.name) : notInIt(dish.name, others).some((word) => notInIt(dish.name, [...others, { key: food.name }]).every((one) => one !== word));
  }

  /**
   * The dishes that can be made from what the shop has, with what everything costs. Can be asked again once more was added or looked up.
   * @returns {Promise<{ dishes: object[], lost: object[], foods: Map<string, object>, notThere: string[], standIns: object[], noNumbers: string[], unsure: object[], isShut: boolean }>}
   *   dishes: with parts: [{ key, grams, forTaste, each }], without: the foods it gets by without, and swapped: those that have a stand-in
   *   lost: [{ dish, food }] dishes that can't be made, and what they can't do without
   *   foods: { key, name, role, unit, table, per, atHome, usual, steps, products, product: ..., insteadOf }
   *   notThere: what the shop hasn't got. standIns: [{ food, instead, changes }]. noNumbers: foods nobody has the nutrition of
   *   unsure: [{ food, say }] foods no product was found for that's sure to be without something they can't have
   */
  async function menu() {
    await priced();
    const looked = needed().filter(({ finding, atHome }) => finding && !atHome), empty = looked.filter(({ products, ruledOut }) => !(products?.length > 0) && !ruledOut), isShut = looked.length > 0 && looked.length - empty.length < IS_SHUT * looked.length;
    const without = empty.filter(({ isUnknown }) => !isUnknown);
    if (isShut) log(`${store} gave prices for ${looked.length - empty.length} of ${looked.length} foods. The rest have their usual price.`, 'WARN', 'MARKET_RUN');
    for (const { name, found, search } of without) if (found && !tried.has(name)) sendEvent('ingredient:match_trace', { key: name, trace: chooseFrom(found, search, { store, log })._matchTrace });

    // One after the other: two missing foods can have the same closest one
    const uses = (food) => all.filter(({ parts }) => parts.some(({ key }) => key === food.key)), isAsked = (food) => uses(food).some((dish) => dish.asked && isTheDish(dish, dish.parts.find(({ key }) => key === food.key)));
    for (const food of isShut ? [] : [...without].sort((a, b) => isAsked(b) - isAsked(a) || uses(b).length - uses(a).length)) {
      if (tried.has(food.name) || food.isStaple) continue;
      tried.add(food.name);
      const isWorthIt = isAsked(food) && lookedUp < MOST_STAND_INS, found = await closestTo(food, isWorthIt);
      if (isWorthIt) lookedUp += 1;
      if (!found) continue;
      const { food: instead, option, share = shareInstead(food, option, instead.table), isSame = false, isQuiet = false } = found;
      became.set(food.key, { food: instead, share, isSame, isQuiet });
      if (isQuiet) continue;
      instead.insteadOf = instead.insteadOf || food.name;
      standIns.push({ food: food.name, instead: instead.name, changes: option.like });
      log(`${store} has no ${food.name}, so it's ${instead.name}`, 'INFO', 'MARKET_RUN');
    }
    // Two names can turn out to be the very same product: rolled oats and quick oats
    const byProduct = new Map();
    for (const food of foods.values()) {
      const url = !became.has(food.key) && stepFor(stepsOf(food, isShut), food.want)?.product?.url, first = url && byProduct.get(url);
      if (first) { became.set(food.key, { food: first, share: 1 }); first.most = Math.max(first.most, food.most); } else if (url) byProduct.set(url, food);
    }

    const noNumbers = [...foods.values()].filter((food) => !isCounted(food) && !became.has(food.key) && (food.atHome || food.products?.length > 0));
    for (const food of foods.values()) food.steps = stepsOf(food, isShut);
    const lost = [], dishes = all.map((dish) => {
      const parts = new Map(), without = [], swapped = [], own = new Set(dish.parts.map(({ key }) => key));
      for (const part of dish.parts) {
        const { food, share } = now(part.key), known = parts.get(food.key), each = pieceFor(food.name)?.grams, grams = (known?.grams || 0) + part.grams * share;
        if (food.steps.length === 0) { if ((dish.asked ? isMadeOf : isTheDish)(dish, part)) { lost.push({ dish, food: food.name }); return null; } without.push(food.name); continue; }
        if (food.key !== part.key && foods.get(part.key).steps.length === 0) {
          if (!dish.asked && !became.get(part.key).isSame && isTheDish(dish, part)) { lost.push({ dish, food: foods.get(part.key).name }); return null; } // rice cakes on bread are toast
          if (part.forTaste && own.has(food.key)) { without.push(foods.get(part.key).name); continue; } // garlic for ginger is no use in a dish with garlic
          if (!became.get(part.key).isQuiet) swapped.push(foods.get(part.key).name);
        }
        parts.set(food.key, { key: food.key, grams: each ? Math.max(1, Math.round(grams / each)) * each : grams, forTaste: food.forTaste, ...(each && { each }) });
      }
      return parts.size > 1 ? { ...dish, parts: [...parts.values()], without, swapped } : null;
    }).filter(Boolean);
    return {
      dishes, lost, foods, isShut, standIns, notThere: isShut ? [] : without.filter(({ key }) => !became.has(key)).map(({ name }) => name), noNumbers: noNumbers.map(({ name }) => name),
      unsure: [...foods.values()].filter(({ ruledOut }) => ruledOut).map(({ name, ruledOut }) => ({ food: name, say: ruledOut.say })),
    };
  }

  /** Takes a product out of a food's, since there's something in it that they can't have. After a few of those the food isn't used at all. */
  function turnDown(key, product, why) {
    const food = foods.get(key);
    food.turnedDown = (food.turnedDown || 0) + 1;
    food.products = (food.products || []).filter(({ url }) => url !== product?.url);
    food.found = food.found && { ...food.found, products: food.products };
    if (!product || food.turnedDown >= MOST_LABELS || food.products.length === 0) food.ruledOut = why;
    log(`"${product?.name || food.name}" can't be used for ${food.name}: ${why.say}`, 'INFO', 'NEEDS');
  }

  return { isFrugal, add, put, expect, priced, menu, newIn, turnDown, foods, find: async (keys) => { await adding; await Promise.all([...keys].map((key) => foods.get(key)).filter(Boolean).map(find)); }, get size() { return all.length; } };
}

module.exports = { openBasket, whyNot, idAt };
