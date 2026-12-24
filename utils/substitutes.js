/**
 * utils/substitutes.js
 * =====================
 * What can take a food's place in a dish, and how much of it. It goes by what the food is there for: see
 * utils/substitute-table.js. What someone can't have is never offered.
 */

'use strict';

const { ROLES, BINDER, BINDER_USE, substitutes, described, useOf } = require('./substitute-table');
const { tidyName } = require('./search-terms');
const { notAllowed, needsIn } = require('./food-needs');
const { plateFor } = require('./fit-portions');
const { itemForApp } = require('./nutrition-facts');
const { normalizeStateHintForItem } = require('./state-hint');

const MEAL_KCAL = 600;

// ── Finding a food in the table ──

// One name for what's the same in a dish
const SAME = [
  [/\byoghurts?\b/g, 'yogurt'], [/\bkiwi fruits?\b|\bkiwis?\b/g, 'kiwifruit'], [/\bpepitas?\b/g, 'pumpkin seed'], [/\blinseeds?\b/g, 'flaxseed'], [/\bsundried\b/g, 'sun dried'],
  [/\b(?:basa|hoki|cod|flathead|ling|whiting|hake|dory|bream|tilapia|gurnard|tarakihi|trevally|haddock|perch|halibut|sole)(?: fillets?)?\b/g, 'white fish fillet'],
  [/\b(?:penne|spaghetti|fettuccine|linguine|macaroni|fusilli|rigatoni|spirals|farfalle|risoni|orzo|tagliatelle|lasagne(?: sheets?)?)(?: pasta)?\b/g, 'pasta'],
  [/(?<!corn )\b(?:flour )?tortillas?(?: wraps?)?\b/g, 'wrap'],
  [/\b(?:(?:burger|brioche|hamburger|hot ?dog|slider|dinner|bread) )*(?:buns?|rolls?|bagels?|english muffins?|baguettes?)\b/g, 'bread roll'],
  [/\bfetta\b/g, 'feta'], [/\bhaloumi\b/g, 'halloumi'], [/\b(parmesan|feta|mozzarella|ricotta|halloumi|bocconcini|pecorino) cheese\b/g, '$1'], [/\bsriracha sauce\b/g, 'sriracha'],
  [/\bfull cream\b/g, 'whole'], [/\bmilk chocolate\b/g, 'chocolate'], [/\bbutter lettuce\b/g, 'lettuce'], [/\b(?:mesclun|leafy greens|mixed lettuce|mixed leaves|salad (?:leaves|leaf|mix|greens))\b/g, 'salad leaf'],
];
// With one of these in its name it's something else: rice paper isn't rice, and orange juice isn't an orange
const CHANGES = new Set('flour paper cake cracker powder sauce juice oil extract stock broth paste vinegar butter milk cream noodle chip syrup jam bar soup dressing seasoning salad pie spread yogurt cheese wine starch meal bran sausage mince bread water drink ice chocolate capsule gravy marinade dip'.split(' '));

const singular = (word) => word.replace(/leaves$/, 'leaf').replace(/ies$/, 'y').replace(/(o|sh|ch|x)es$/, '$1').replace(/([^s])s$/, '$1');
const plain = (name) => tidyName(String(name || '').replace(/_/g, ' '));
const split = (text) => text.split(/[^a-z']+/).filter(Boolean).map(singular);
const inTable = (text) => split(SAME.reduce((name, [theirs, ours]) => name.replace(theirs, ours), text));
const wordsIn = (name) => inTable(plain(name));

const rows = [...substitutes].map(([food, row]) => ({ food, ...row, words: inTable(food) }));

/** The table's row for a food, or null. The one with the most of its words: "peanut butter" before "butter". */
function rowFor(name) {
  const words = wordsIn(name);
  let best = null;
  for (const row of rows) {
    if (row.words.length === 0 || !row.words.every((word) => words.includes(word)) || words.some((word) => CHANGES.has(word) && !row.words.includes(word))) continue;
    if (!best || row.words.length > best.words.length) best = row;
  }
  return best;
}

/** What a food is there for: 'protein', 'veg', 'spice'. Null when it isn't in the table. */
const roleOf = (name) => rowFor(name)?.role || null;
// These hardly add anything to the numbers, so one that Cheffy has none for will do too
const FLAVOURS = new Set(['sour', 'salty', 'aroma', 'herb', 'spice']);
const isFlavour = (name) => FLAVOURS.has(roleOf(name)) || (!roleOf(name) && plateFor(plain(name), MEAL_KCAL) === null);

// ── What can take its place ──

/**
 * @param {string} name - What the plan calls the food
 * @param {{ dishes?: string[], limits?: object }} [about] - dishes: the names of the dishes it's in. limits: what they can't have, from
 *   needsIn() in utils/food-needs.js
 * @returns {{ role: string, does: string, options: { name: string, fit: 'close'|'different', like: string, how: string, by: string, ratio: number }[] }|null}
 *   does: what the food is there for. Null when it isn't in the table. by and ratio: for amountFor().
 */
function substitutesFor(name, { dishes = [], limits = needsIn() } = {}) {
  const row = rowFor(name);
  if (!row) return null;
  const binds = BINDER.food.test(row.food) && dishes.length > 0 && dishes.every((dish) => BINDER.dish.test(dish));
  const { does, by } = binds ? BINDER : ROLES[row.role], { near, far } = binds ? BINDER : row, use = binds ? (food) => BINDER_USE[food] : useOf;
  const own = split(plain(name)), isIt = (other) => split(plain(other)).every((word) => own.includes(word)) && rowFor(other)?.food === row.food;
  const options = (names, fit) => names.filter((other) => !isIt(other) && !notAllowed(other, limits))
    .map((other) => { const { like, how } = described.get(other); return { name: other, fit, like, how, by, ratio: by === 'use' ? use(other) / use(row.food) : 1 }; });
  return { role: binds ? 'binder' : row.role, does, options: [...options(near, 'close'), ...options(far, 'different')] };
}

// ── How much of it ──

const EGG = 50;
const step = (amount) => (amount < 3 ? 0.5 : amount < 20 ? 1 : amount < 200 ? 5 : 10);
const inRound = (amount) => { const by = step(amount); return Math.max(by, Math.round(amount / by) * by); };

/**
 * How much of the new food does what the old one did, in g or ml the way it's weighed.
 * @param {{ by: string, name: string, ratio?: number }} option - From substitutesFor()
 * @param {{ amount: number, protein: number, fat: number, kcal: number }} old - What the old food is and adds in that meal
 * @param {object} facts - What the new food comes to per 100
 */
function amountFor({ by, name, ratio = 1 }, old, facts) {
  const per = (facts[by] || 0) / 100, same = by === 'use' ? old.amount * ratio : by !== 'weight' && per > 0.01 && old[by] > 0 ? old[by] / per : old.amount;
  const plate = plateFor(name.toLowerCase(), MEAL_KCAL);
  return inRound(plate ? Math.min(same, Math.max(plate[1], by === 'use' ? 0 : Math.min(old.amount, plate[1] * 1.3))) : same);
}

const LIQUID = /\b(?:oils?|milk|juice|stock|broth|vinegar|cream|soy sauce|fish sauce|mirin)\b(?! (?:powder|cheese|cubes?|crackers?))/i;
const IS_EGG = /\beggs?\b(?! (?:whites?|yolks?|noodles?|plant))/i;

/**
 * The food as an item of a meal, the way the app has it.
 * @param {{ key: string, food: string }} named - key: its name. food: its key in the plan
 * @param {number} amount - In g or ml
 * @param {{ eggGrams?: number }} [about] - What one egg weighs from the carton that's bought
 */
function itemWith({ key, food }, amount, facts, { eggGrams } = {}) {
  const isEgg = IS_EGG.test(key), item = {
    key, normalizedKey: food, stateHint: facts.state === 'dry' ? 'dry' : facts.state === 'cooked' && /\bcooked\b/i.test(key) ? 'cooked' : isEgg ? 'raw' : '',
    ...(isEgg ? { qty_value: Math.max(1, Math.round(amount / (eggGrams || EGG))), qty_unit: 'egg', ...(eggGrams && { unitGrams: eggGrams }) } : { qty_value: amount, qty_unit: LIQUID.test(key) ? 'ml' : 'g' }),
  };
  normalizeStateHintForItem(item);
  if (!item.stateHint) item.stateHint = 'as_pack';
  return itemForApp(item);
}

module.exports = { rowFor, roleOf, isFlavour, substitutesFor, amountFor, itemWith, describedAs: (name) => described.get(name) || null };
