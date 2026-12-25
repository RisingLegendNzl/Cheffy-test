/**
 * utils/seasoning.js
 * ===================
 * What a dish gets its taste from: how much of each seasoning one person's dish takes, how many it needs, and which ones it's nothing
 * without. "Chicken Souvlaki" of only chicken, rice, salt and pepper isn't one.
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

module.exports = { spoonful, measured, tastesIn, isNamedAfter, isMadeBy, fewestFor };
