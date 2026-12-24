/**
 * utils/seasoning.js
 * ===================
 * What a dish gets its taste from. The menu says it for every dish (utils/plan-prompts.js), so it's on the shopping list, and it's put
 * back in a meal that was made without: "Chicken Souvlaki" of only chicken, rice, salt and pepper isn't one.
 */

'use strict';

const { isForTaste } = require('./fit-portions');
const { LEVELS } = require('./complexity');

// About how much one person's dish takes, in grams or ml. The first that fits
const SPOONFULS = [
  [/^(?:(?:sea|table|rock|cooking|pink|himalayan|iodised|fine|flaky) )*salt(?: flakes)?$|^(?:(?:black|white|ground|cracked|freshly) )*pepper(?:corns?)?$/, 1],
  [/\b(?:stock|broth|bouillon) (?:cubes?|powder|pots?)\b/, 4], [/\b(?:stock|broth|dashi)\b/, 200], [/\bwine\b(?! vinegar)|\bsake\b|\bsherry\b/, 40],
  [/\bsaffron\b|\bbay\b|\b(?:lime|curry) leaves\b|\bchill?i flakes\b|\bcayenne\b|\bcloves?\b(?<!garlic cloves?)|\bnutmeg\b|\bcardamom\b|\ballspice\b|\bstar anise\b/, 1],
  [/\bcurry powder\b|\bseasoning\b|\bdukkah\b|\bza'?atar\b|\bras el hanout\b|\bspice mix\b/, 4], [/\b(?:garlic|onion|mustard|ginger|chill?i) powder\b|\bground ginger\b|\bseeds?\b(?<!sesame seeds?)/, 2],
  [/\bgarlic\b|\bginger\b/, 5], [/\blemongrass\b/, 10], [/\bground\b|\bcumin\b|\bpaprika\b|\bturmeric\b|\bcinnamon\b|\bmasala\b|\bspices?\b|\bsumac\b|\bcajun\b/, 2],
  [/\bdried\b|\b(?:mixed|italian) (?:herbs?|seasoning)\b/, 1], [/\bthyme\b|\brosemary\b|\bsage\b|\btarragon\b/, 2], [/\bparsley\b|\bbasil\b|\bcoriander\b|\bmint\b|\bdill\b|\bchives?\b|\bherbs?\b|\boregano\b/, 8],
  [/\b(?:curry|tikka|korma|laksa|masala|massaman|vindaloo|tandoori) paste\b/, 25], [/\btomato paste\b|\bmiso\b/, 15], [/\blemons?\b|\blimes?\b/, 20], [/\bhoney\b|\bsyrup\b|\bsugar\b|\bmustard\b|\bcapers?\b|\banchov/, 8],
  [/\bsesame\b|\bnori\b|\bcornflour\b|\bcocoa\b|\bhot sauce\b|\btabasco\b|\bworcestershire\b|\bhorseradish\b|\bwasabi\b/, 5], [/\bparmesan\b|\bpecorino\b/, 15], [/\bchill?i(?:es)?\b|\bjalape/, 5],
];
const USUAL = 10;
const plain = (name) => String(name || '').toLowerCase().replace(/_/g, ' ').trim();
const usualFor = (name) => SPOONFULS.find(([pattern]) => pattern.test(plain(name)))?.[1];
/** @returns {number} */
const spoonful = (name) => usualFor(name) || USUAL;

const TOO_LITTLE = 0.25, TOO_MUCH = 3; // spoonfuls
/** The items of a meal, with what can't be meant put right: 1g of lemon, 10g of salt. Only for seasonings that are known. */
const measured = (items) => items.map((item) => {
  const one = isForTaste(item.key) && /^(?:g|ml)$/.test(item.qty_unit) && usualFor(item.key);
  if (!one || (item.qty_value >= one * TOO_LITTLE && item.qty_value <= one * TOO_MUCH)) return item;
  return { ...item, qty_value: item.qty_value < one ? one : one * TOO_MUCH };
});

const NOT_COUNTED = /^(?:(?:sea|table|rock|cooking|black|white|ground|cracked|freshly) )*(?:salt|pepper(?:corns?)?)$|\bolive oil\b/;
// Foods with enough of a taste to season a dish with
const STRONG = /\b(?:parmesan|pecorino|fett?a|blue cheese|goat'?s? cheese|olives?(?! oil)|sun ?-?dried|semi ?-?dried|pesto|tahini|kimchi|sesame oil|spring onions?|bacon|chorizo|prosciutto|peanut butter|sauerkraut|pickles?)\b/;
/** What a meal gets its taste from, besides salt, pepper and olive oil. */
const tastesIn = (items) => items.filter(({ key }) => { const name = plain(key); return !NOT_COUNTED.test(name) && (isForTaste(name) || STRONG.test(name)); });

/** The fewest a meal needs. Breakfasts and snacks are often sweet, and get by with less. */
const fewestFor = (type, level) => { const [fewest] = LEVELS[level]?.tastes || [1], isMain = /lunch|dinner/i.test(type); return isMain ? fewest : Math.max(0, Math.floor(fewest / 2)); };

// Words that don't say which seasoning it is: a red lentil soup isn't named after red curry paste, nor fish tacos after fish sauce
const ANY = /^(?:fresh|dried|ground|smoked|sauce|paste|powder|lea(?:f|ves)|flakes?|seeds?|red|green|yellow|white|black|light|dark|wine|rice|stock|chicken|beef|fish|vegetable|tomato|extra|virgin|whole|mixed|sweet|hot|oil|vinegar|sea|salt|reduced)$/;
const root = (word) => word.replace(/chili/, 'chilli').replace(/(?:ies|ied)$/, 'y').replace(/(?:ed|s)$/, '').replace(/y$/, ''); // curried, lemony and limes
const rootsOf = (name) => plain(name).split(/[^a-z]+/).filter((word) => word.length > 2);
/** Whether a dish says in its name that it has a seasoning: a lemon chicken has lemon, and a smoky one smoked paprika. */
function isNamedAfter(dish, food) {
  const said = new Set(rootsOf(dish).map(root));
  return rootsOf(food).some((word) => !ANY.test(word) && said.has(root(word))) || (/\bsmok(?:e?y)\b/i.test(dish) && /\bsmoked paprika\b|\bchipotle\b/i.test(food));
}
// And with one of these it isn't that dish at all without: a pesto chicken, or a red curry
const IS_THE_DISH = /\b(?:(?!tomato )\w+ paste|pesto|miso|curry powder|masala|teriyaki|satay|laksa|hoisin|harissa|gochujang|jerk|cajun|taco|enchilada|black bean sauce)\b/;
const isMadeBy = (dish, food) => IS_THE_DISH.test(plain(food)) && isNamedAfter(dish, food);

const IS_MAIN = [false, true, true]; // breakfast, lunch and dinner. The snacks come after those.
/**
 * The seasonings of a menu in the order they're worth buying: each time the one that most dishes are still waiting for. A dish waits for
 * two of its own, a breakfast or a snack for one, and that one counts half.
 * @param {{ taste: string[] }[][]} menu - Each day's dishes
 * @returns {{ order: string[], enough: number }} enough: how many it takes for every lunch and dinner to have two, or all it has
 */
function orderOfTastes(menu) {
  const dishes = menu.flatMap((day) => day.map(({ taste }, place) => ({ taste, isMain: Boolean(IS_MAIN[place]), waits: Math.min(IS_MAIN[place] ? 2 : 1, taste.length) })));
  const uses = new Map(), order = [];
  for (const key of dishes.flatMap(({ taste }) => taste)) uses.set(key, (uses.get(key) || 0) + 1);
  let enough = 0;
  for (const left = new Set(uses.keys()); left.size > 0;) {
    const helps = new Map([...left].map((key) => [key, dishes.reduce((sum, { taste, isMain, waits }) => sum + (waits > 0 && taste.includes(key) ? (isMain ? 1 : 0.5) : 0), 0)]));
    const [next] = [...left].sort((a, b) => helps.get(b) - helps.get(a) || uses.get(b) - uses.get(a));
    left.delete(next); order.push(next);
    for (const dish of dishes) if (dish.waits > 0 && dish.taste.includes(next)) { dish.waits -= 1; if (dish.isMain) enough = order.length; }
  }
  return { order, enough };
}

const words = (name) => new Set(plain(name).split(/[^a-z]+/).filter((word) => word.length > 3 && !/^(?:with|bowl|plate|salad|style|and)$/.test(word)));
/**
 * A meal with the seasonings of its dish back in it, when it has fewer than a dish needs. The very same meal when it's fine.
 * @param {object} meal - { type, name, items }
 * @param {{ name: string, taste: string[] }} [dish] - What the menu had for it
 * @param {{ find: (name: string) => object|null, level: string }} about - find: a food in the shop by its name, with its normalizedKey
 */
function seasoned(meal, dish, { find, level }) {
  const tastes = tastesIn(meal.items), short = fewestFor(meal.type, level) - tastes.length;
  if (!dish || short <= 0) return meal;
  const own = dish.taste.map(find).filter((food, i, all) => food && all.indexOf(food) === i), there = new Set(meal.items.map(({ normalizedKey }) => normalizedKey));
  // When it became another dish, its seasonings went with it
  const known = words(dish.name), isTheDish = [...words(meal.name)].some((word) => known.has(word)) || own.some(({ normalizedKey }) => there.has(normalizedKey));
  const added = isTheDish ? own.filter(({ normalizedKey }) => !there.has(normalizedKey)).slice(0, short) : [];
  if (added.length === 0) return meal;
  return { ...meal, items: [...meal.items, ...added.map(({ key, normalizedKey, unit = 'g' }) => ({ key, normalizedKey, qty_value: spoonful(key), qty_unit: unit, stateHint: 'as_pack' }))] };
}

module.exports = { spoonful, measured, tastesIn, seasoned, orderOfTastes, isNamedAfter, isMadeBy, fewestFor };
