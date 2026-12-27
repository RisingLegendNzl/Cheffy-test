/**
 * utils/dishes.js
 * ================
 * Reads the dishes an AI writes for a menu (utils/plan-prompts.js) and puts them in order. Each one comes complete, with what goes in it
 * for one person, and stays that way: the shop is made for the dishes, and not the other way around. When meals were put together from
 * whatever the shop had, there were banana and orange wraps.
 *
 * They're read while the answer is still coming in, so the first foods are looked up at the store before the last dish is written.
 */

'use strict';

const { termsFor, isFromTheTap } = require('./search-terms');
const { madeUp } = require('./stock');
const { notAllowed, needsIn } = require('./food-needs');
const { isForTaste } = require('./fit-portions');
const { spoonful, measured, isNamedAfter } = require('./seasoning');
const { withoutClaims } = require('./claims');
const { notInIt } = require('./dish-check');
const { completed, clashIn } = require('./goes-together');
const { produceFor } = require('./loose-produce');
const { pieceFor } = require('./pieces');
const { getYield } = require('./transforms');
const { meatFor } = require('./slow-cooking');
const { GOES_WITHOUT_SAYING, OLIVE_OIL, FRYING_OIL } = require('./food-names');

const TYPES = ['Breakfast', 'Lunch', 'Dinner', 'Snack'];
const LONGEST_NAME = 70, LONGEST_FOOD = 60, MOST_FOODS = 20, MOST_GRAMS = 1500;
const JUST_A_MEAL = /^(?:day \d+\W*)?(?:(?:main|light|quick|easy|simple|healthy|morning|afternoon|evening|high[- ]protein) )*(?:breakfast|brunch|lunch|dinner|snack|meal|dish)s?\W*(?:\d+|bowl|plate)?$/i;

/**
 * The dishes that are complete in an answer so far: {"dishes":[{...},{...},{..
 * @param {string} text
 * @returns {object[]}
 */
function dishesSoFar(text) {
  const start = /"dishes"\s*:\s*\[/.exec(text), found = [];
  if (!start) return found;
  let depth = 0, from = 0, isText = false;
  for (let i = start.index + start[0].length; i < text.length; i += 1) {
    const char = text[i];
    if (isText) { if (char === '\\') i += 1; else if (char === '"') isText = false; continue; }
    if (char === '"') isText = true;
    else if (char === '{') { if (depth === 0) from = i; depth += 1; } else if (char === '}') {
      depth -= 1;
      if (depth === 0) { try { found.push(JSON.parse(text.slice(from, i + 1))); } catch { /* not a dish */ } }
    } else if (char === ']' && depth === 0) break;
  }
  return found;
}

const MEASURES = [[/^(?:g|gr|grams?|ml|mls|millilit(?:er|re)s?)$/, 1], [/^(?:kg|kilos?|l|lit(?:er|re)s?)$/, 1000], [/^(?:tbsp|tbs|tablespoons?)$/, 15], [/^(?:tsp|teaspoons?)$/, 5], [/^cups?$/, 250], [/^cloves?$/, 5], [/^(?:pinch|pinches|dash)$/, 1]];
const MOST_PIECES = 8, MOST_WHOLE = 3; // "2" is two eggs or two slices, and "1" one carrot
/** How much an amount is in grams or ml: 80, "80g", "2 slices", or 2 for eggs. */
function gramsIn(name, value) {
  const [, number, unit = ''] = /^\s*(\d+(?:[.,]\d+)?|\d+\/\d+)\s*([a-z]*)/i.exec(String(value ?? '')) || [], [top, bottom] = String(number || 0).replace(',', '.').split('/');
  const amount = bottom ? top / bottom : Number(top), measure = MEASURES.find(([pattern]) => pattern.test(unit.toLowerCase()));
  if (!(amount > 0)) return 0;
  if (measure) return amount * measure[1];
  if (/\b(?:stock|broth|bouillon) (?:cubes?|pots?|sachets?)\b/.test(name)) return amount * (amount <= MOST_WHOLE ? 5 : 1); // one is for a cup
  const piece = pieceFor(name);
  if (piece && (unit || amount <= MOST_PIECES)) return amount * piece.grams;
  if (/\bgarlic$/.test(name) && amount <= MOST_WHOLE) return amount * 5;
  const whole = amount <= MOST_WHOLE && produceFor(name)?.each;
  return whole ? amount * whole : amount;
}

const nameIn = (text) => String(text ?? '').replace(/_/g, ' ').replace(/\([^)]*\)/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase().slice(0, LONGEST_FOOD);
/** The foods of a dish: [name, amount] pairs, however they're written down. */
const pairsIn = (foods) => (Array.isArray(foods) ? foods.map((one) => [one?.name ?? one?.key, one?.grams ?? one?.amount]) : foods && typeof foods === 'object' ? Object.entries(foods) : []).slice(0, MOST_FOODS);

// "250g cooked rice" is 80g of rice from the shop. Lentils and the like come cooked, in a tin.
const COOKED = /\b(?:pre-?|freshly |leftover )*(?:cooked|steamed|reheated|(?:hard |soft |hard-|soft-)?boiled|leftover)\b/i, SOLD_COOKED = /\b(?:prawns?|shrimps?|ham|bacon|beetroots?|mussels?|crab)\b/i, PULSES = /^(?:(?:red|green|brown|black|white|dried) )*(?:lentils?|chickpeas?|(?:kidney |cannellini |butter |borlotti |black )?beans?|split peas?)$/;
function asBought([food, value]) {
  const said = String(food ?? '').replace(/_/g, ' '), name = nameIn(said);
  if (!COOKED.test(said) || SOLD_COOKED.test(said)) return { name, grams: gramsIn(name, value) };
  const plain = nameIn(said.replace(COOKED, ' ')), grams = gramsIn(plain, value);
  if (PULSES.test(plain)) return { name: `canned ${plain}`, grams };
  return { name: plain, grams: pieceFor(plain) ? grams : grams / (getYield(plain.replace(/ /g, '_')).yieldFactor || 1) };
}

// Words in a name that say what a dish tastes of, and what that takes
const TASTES = { spicy: 'chilli flakes', chilli: 'chilli flakes', curry: 'curry powder', pesto: 'basil pesto', teriyaki: 'soy sauce', satay: 'peanut butter', cinnamon: 'ground cinnamon', mint: 'fresh mint', basil: 'fresh basil', coriander: 'fresh coriander', parsley: 'fresh parsley', dill: 'fresh dill', ginger: 'fresh ginger', cumin: 'ground cumin', paprika: 'smoked paprika', oregano: 'dried oregano', thyme: 'dried thyme', rosemary: 'dried rosemary' };
const BUTTER = /^(?:(?:un)?salted |salt reduced )?(?:butter|margarine)$/, A_BIT = 20; // grams for one person
const FRESH_SPINACH = /^(?:(?:baby|english|fresh) )*spinach(?: leaves)?$/, EATEN_RAW = /\b(?:salads?|wraps?|sandwich(?:es)?|rolls?|burgers?|pitas?|smoothies?|slaw|bruschetta|tacos?|toasties?)\b/i;
const AS_IT_IS = /^(?:lemon|lime|garlic|honey|mustard|miso|sesame|parmesan)$/;

/**
 * One dish, put in order.
 * @param {object} raw - From dishesSoFar(): { meal, name, foods: { "rolled oats": 80 }, asked }
 * @param {{ types: string[], limits?: object, isSmall?: boolean }} about - types: the meals that were asked for. limits: what they can't have,
 *   from needsIn(). isSmall: a small budget, where olive oil does for the bit of butter in a mash or a white sauce
 * @returns {{ id: string, type: string, name: string, foods: { name: string, grams: number, forTaste: boolean }[], asked: boolean, misnamed: string[] }|{ why: string }}
 *   foods: what it's about first, as it's bought. Salt and pepper aren't in it. misnamed: foods that only its name has. why: it can't be used
 */
function tidyDish(raw, { types, limits = needsIn(), isSmall = false }) {
  const type = TYPES.find((one) => new RegExp(`^${one}`, 'i').test(String(raw?.meal ?? '').trim())) || (types.length === 1 ? types[0] : null);
  const given = String(raw?.name ?? '').replace(/^(?:breakfast|lunch|dinner|snack)(?: \d)?\s*[:–-]\s*/i, '').replace(/\s+/g, ' ').trim().slice(0, LONGEST_NAME), said = withoutClaims(given) || given;
  if (!type || !types.includes(type)) return { why: `it isn't for ${types.join(' or ').toLowerCase()}` };
  if (!said || JUST_A_MEAL.test(said)) return { why: 'it has no name' };
  const name = said.charAt(0).toUpperCase() + said.slice(1), foods = new Map();
  const put = (food, grams) => {
    if (!food || !(grams > 0) || isFromTheTap(food) || GOES_WITHOUT_SAYING.test(food)) return;
    const stock = madeUp(food, grams), isBit = isSmall && /lunch|dinner/i.test(type) && BUTTER.test(food) && grams <= A_BIT && !isNamedAfter(name, 'butter'), oil = (OLIVE_OIL.test(food) || FRYING_OIL.test(food) || isBit) && !notAllowed('olive oil', limits), own = stock?.key || (oil ? 'olive oil' : food), { same } = termsFor(own), known = foods.get(same);
    if (known) known.grams = Math.min(MOST_GRAMS, known.grams + (stock?.amount || grams));
    else foods.set(same, { name: own, grams: Math.min(MOST_GRAMS, stock?.amount || grams) });
  };
  // On a small budget cooked spinach is the frozen one: a third of the price, and nobody can tell
  const cheaper = (food) => (isSmall && FRESH_SPINACH.test(food) && !EATEN_RAW.test(name) ? 'frozen spinach' : food);
  for (const pair of pairsIn(raw?.foods)) { const { name: food, grams } = asBought(pair); put(cheaper(meatFor(name, food)), grams); }

  // Not in it, also not a little of it. What it's only seasoned with can be left out, unless it's named after that.
  for (const [same, { name: food }] of [...foods]) {
    if (!notAllowed(food, limits)) continue;
    if (!isForTaste(food) || isNamedAfter(name, food)) return { why: `they can't have ${food}` };
    foods.delete(same);
  }
  const listed = () => [...foods.values()].map((food) => food.name), items = () => listed().map((key) => ({ key }));
  if (foods.size < 2) return { why: 'there\'s nothing in it' };
  for (const { name: food, grams } of completed({ type, name, foods: listed() })) if (!notAllowed(food, limits)) put(food, grams);
  for (const word of notInIt(name, items())) { const food = TASTES[word] || (AS_IT_IS.test(word) ? word : null); if (food && !notAllowed(food, limits)) put(food, spoonful(food)); }
  const clash = clashIn({ type, name, foods: listed() });
  if (clash) return { why: clash };

  const right = measured([...foods.values()].map(({ name: key, grams }) => ({ key, qty_value: grams, qty_unit: 'g' })));
  return {
    id: `${type}: ${name.toLowerCase()}`, type, name, asked: raw.asked === true, misnamed: notInIt(name, items()),
    foods: right.map(({ key, qty_value: grams }) => ({ name: key, grams: Math.round(grams), forTaste: isForTaste(key) })),
  };
}

module.exports = { dishesSoFar, tidyDish, TYPES };
