/**
 * utils/dish-check.js
 * ====================
 * Whether a dish is what it says it is. The menu is written before the shop is priced, so a dish can be named after a food that
 * was then left out for its price ("Mango Overnight Oats" without mango). And a recipe can forget one of its ingredients, or
 * use a sauce or a spice that nobody bought.
 */

'use strict';

const { waterProblems, washedMeat } = require('./recipe-steps');

const FISH = 'fish|salmon|tuna|barramundi|basa|cod|hoki|snapper|sardines?|mackerel|trout|whiting|flathead|hake|ling';
const HOT = 'chill?i|chilies|chillies|jalape[nñ]os?|sriracha|harissa|cayenne|paprika|curry|cajun|peri peri|sambal|gochujang|taco|spices?|spice mix|cumin|masala|tabasco|hot sauce|salsa';
const HERBS = 'herbs?|basil|parsley|coriander|mint|dill|thyme|oregano|rosemary|chives?|sage|tarragon|spring onions?|italian seasoning';
const SALT = '(?<!no added |low |reduced |less |no |without )salt(?![- ](?:reduced|free))';
const PEPPER = '(?<!bell |red |green |yellow |orange |sweet |cayenne |lemon |chilli )pepper';
const BUTTER = '(?<!peanut |almond |cashew |nut |seed |cocoa )butter(?! (?:beans?|chicken|lettuce))';
const SUGAR = '(?<!no added |low |reduced |less |no )sugar(?! snaps?)(?![- ]free)';
// What a name says, and which foods make it true when it isn't the word itself
const SAID = [
  ...`mango|banana|apple|pineapple|orange|lemon|lime|pear|peach|nectarine|apricot|plum|grape|kiwi|kiwifruit|watermelon|rockmelon|melon|papaya|pomegranate|fig|date|raisin|sultana|passionfruit
    |strawberry|blueberry|raspberry|blackberry|cranberry|avocado|spinach|kale|broccoli|broccolini|cauliflower|carrot|cucumber|zucchini|pumpkin|eggplant|mushroom|cabbage|lettuce|rocket|celery|asparagus|corn|pea
    |beetroot|leek|onion|garlic|ginger|sweet potato|green bean|black bean|kidney bean|edamame|chickpea|lentil|tofu|tempeh|chicken|turkey|duck|lamb|pork|bacon|ham|chorizo|prosciutto|prawn|salmon|tuna
    |barramundi|sardine|quinoa|couscous|barley|rice|almond|cashew|walnut|pecan|pistachio|hazelnut|peanut|tahini|sesame|honey|chocolate|cinnamon|vanilla|coconut|feta|halloumi|ricotta|mozzarella|parmesan
    |basil|coriander|parsley|mint|dill|olive|miso|mussel|scallop|crab|lobster|octopus|kangaroo|venison|veal|salami|artichoke|fennel|radish|parsnip|brussels sprout|bok choy|silverbeet|kimchi|polenta`.split('|').map((word) => [word.trim()]),
  // These can be made from scratch
  ['teriyaki', 'teriyaki|soy sauce|tamari|kecap manis'], ['curry', 'curry|garam masala|turmeric|tikka|korma|laksa|massaman|vindaloo|rendang', 'curr(?:y|ies)|curried'], ['pesto', 'pesto|basil'], ['hummus', 'hummus|tahini'], ['satay', 'satay|peanuts?(?: butter)?'],
  ['calamari', 'calamari|squid'], ['squid', 'squid|calamari'], ['sausage', 'sausages?|chorizo|kransky|bratwurst|chipolatas?|frankfurts?', 'sausages?|bangers|snags'], ['bean', '\\w*beans?|bean mix|edamame', '(?<!vanilla |coffee |cocoa |cacao )beans?(?! (?:sprouts?|sauce|paste|curd|shoots?))'],
  ['cherry', 'cherr(?:y|ies)', 'cherr(?:y|ies)(?! tomato)'], ['egg', 'eggs?', 'eggs?(?! noodle)'],
  ['berry', '\\w*berr(?:y|ies)'], ['capsicum', 'capsicums?|bell peppers?'], ['bell pepper', 'capsicums?|bell peppers?'],
  ['potato', '(?<!sweet )potato(?:es)?|gnocchi', '(?<!sweet )potato(?:es)?'], ['tomato', '\\w*tomato(?:es)?|passata|napoletana|marinara|pasta sauce'],
  ['oat', 'oats?|muesli|granola'], ['porridge', 'oats?|muesli|quinoa|rice|semolina|polenta'], ['toast', '\\w*bread|toast|sourdough|loaf|rolls?|buns?|bagels?|muffins?|baguette|ciabatta'],
  ['pasta', 'pasta|penne|spaghetti|fettuccine|linguine|macaroni|fusilli|rigatoni|spirals|lasagne|farfalle|risoni|orzo|tagliatelle'], ['noodle', 'noodles?|ramen|udon|soba|vermicelli'],
  ['wrap', 'wraps?|tortillas?|flatbreads?|lettuce|rice paper'], ['pita', 'pitas?|pit+a|flatbreads?|wraps?|lebanese bread|naan'], ['cracker', 'crackers?|crispbreads?|rice cakes?'], ['beef', 'beef|mince|steaks?|sirloin|rump'], ['steak', 'beef|steaks?|sirloin|rump|scotch|cauliflower|tuna|salmon|tofu'],
  ['shrimp', 'prawns?|shrimps?'], ['fish', FISH], ['yoghurt', 'yog(?:h)?urt|skyr', 'yogh?urts?'], ['cottage cheese'],
  ['cheese', 'cheese|cheddar|feta|parmesan|mozzarella|ricotta|halloumi|haloumi|tasty|gouda|brie|camembert|bocconcini', 'chees[ey]|cheesy'],
  ['spicy', HOT, 'spicy'], ['spiced', `${HOT}|cinnamon|nutmeg|cardamom|cloves|ginger|turmeric|coriander`, 'spiced'], ['chilli', HOT, 'chill?i|chilies|chillies|sriracha|tabasco|hot sauce'],
  // What dishes are seasoned with. It has to be on the shopping list too.
  ['salt', SALT, `${SALT}|salted (?:boiling )?water`], ['pepper', `${PEPPER}(?:corns?)?`, PEPPER], ['oil', '\\w*oil(?: spray)?|cooking spray', 'oil'], ['butter', `${BUTTER}|margarine|ghee`, BUTTER],
  ['soy sauce', 'soy sauce|tamari|kecap manis'], ['oyster sauce'], ['hoisin', 'hoisin(?: sauce)?'], ['worcestershire'], ['ketchup', 'ketchup|tomato sauce'], ['mustard'], ['mayonnaise', 'mayo(?:nnaise)?|aioli', 'mayo(?:nnaise)?'],
  ['wine', '(?<!vinegar )wine(?! vinegar)|sherry|marsala|sake|mirin', 'wine(?! vinegar)'], ['cream', 'cream|cr[eè]me fra[iî]che', 'cream(?! cheese)'], ['capers', 'capers?'], ['anchovies', 'anchov(?:y|ies)|fish sauce', 'anchov(?:y|ies)'], ['harissa'], ['gochujang'],
  ['breadcrumbs', '\\w*bread ?crumbs?|panko|\\w*bread|sourdough|rolls?|baguette|ciabatta', 'bread ?crumbs?|panko'],
  ['vinegar'], ['stock', 'stock|broth|bouillon', '(?:stock|broth)(?! ?pots?)'], ['sugar', `${SUGAR}|sweetener|stevia`, SUGAR], ['syrup'], ['cornflour', 'corn ?flour|corn ?starch', 'corn ?flour|corn ?starch'],
  ...'paprika|cumin|turmeric|oregano|thyme|rosemary|sage|nutmeg|cardamom|garam masala|za\'atar|sumac|chives'.split('|').map((word) => [word, `${word}|mixed herbs|italian (?:herbs|seasoning)|spice mix|seasoning`, word]),
  ['herbs', HERBS, 'herbs?'], ['spices', `${HOT}|cinnamon|nutmeg|turmeric|cardamom|coriander|ginger|seasoning|\\w+ powder`, 'spices'],
].map(([word, foods, said]) => {
  const own = said || (/[^aeiou]y$/.test(word) ? `${word.slice(0, -1)}(?:y|ies)` : /o$/.test(word) ? `${word}(?:s|es)?` : `${word}s?`);
  const pattern = (text) => new RegExp(`(?<![a-z])(?:${text})(?![a-z])`, 'i');
  return { word, own: pattern(own), foods: pattern(foods || own) };
});

const ALSO_A_VERB = new Set(['toast', 'wrap']); // "toast the almonds"

/** The foods a text talks about that aren't in the dish. isSteps: it's what to do, not what it's called. */
function notInIt(text, items, { isSteps = false } = {}) {
  const said = String(text || '');
  return SAID.filter(({ word, own, foods }) => !(isSteps && ALSO_A_VERB.has(word)) && own.test(said) && !items.some(({ key }) => foods.test(key.replace(/_/g, ' ')))).map(({ word }) => word);
}

// Words of a food's name that don't say which food it is
const SAYS_LITTLE = new Set('fresh frozen canned tinned dried raw cooked lean low lite light full fat free range style whole wholemeal white brown red green baby large small sliced diced chopped mixed plain natural extra virgin firm rolled greek smooth crunchy skinless boneless reduced salt with and the'.split(' '));
const stem = (word) => word.replace(/yoghurt/, 'yogurt').replace(/ies$/, 'y').replace(/(?<=o|sh|ch)es$/, '').replace(/([^s])s$/, '$1');
const stems = (text) => text.toLowerCase().split(/[^a-zñ]+/).filter((word) => word.length > 2).map(stem);
const PASTA = SAID.find(({ word }) => word === 'pasta').foods;

/** The ingredients the steps say nothing about. */
function notUsed(instructions, items) {
  const text = instructions.join(' '), said = new Set(stems(text));
  return items.filter(({ key }) => {
    const all = stems(key.replace(/_/g, ' ')), words = all.filter((word) => !SAYS_LITTLE.has(word)), names = words.length > 0 ? words : all;
    if (names.length === 0 || names.some((word) => said.has(word))) return false;
    if (names.includes('vegetable') && /\bveg(?:gies?)?\b/i.test(text)) return false;
    if (PASTA.test(key) && PASTA.test(text)) return false;
    return !/\ball (?:of )?(?:the )?(?:remaining |other )?ingredients\b/i.test(text);
  }).map(({ key }) => key);
}

// Words that go for many foods, so they don't point to one
const COMMON = new Set('ground smoked quick instant sweet yellow black steak fillet strip stock sauce powder paste oil seed nut bean cheese milk cream juice leaf leaves spray rice pasta noodle bread flour vinegar meat fish pepper head clove bunch portion loin leg'.split(' ').map(stem));
/**
 * The words of a food that's gone from a dish, as far as they give it away: "kangaroo", or "breast" when it's thigh now. The ones
 * notInIt() knows aren't here.
 * @param {string} food - What was replaced
 * @param {object[]} items - What the dish has now
 */
function wordsLeftOf(food, items) {
  const now = new Set(items.flatMap(({ key }) => stems(key.replace(/_/g, ' '))));
  return stems(food.replace(/_/g, ' ')).filter((word) => !SAYS_LITTLE.has(word) && !COMMON.has(word) && !now.has(word) && !SAID.some(({ own }) => own.test(word)));
}
/** The words that a text has. */
const saidIn = (text, words) => { const said = new Set(stems(String(text || ''))); return words.filter((word) => said.has(word)); };

const NOT_NAMED = /^(?:(?:sea|black|white|ground|cracked) )*(?:salt|pepper)$|\boil$/i;

/** The first foods of a dish, without its oil, salt and pepper. */
function mainOnes(items) {
  const main = items.filter(({ key }) => !NOT_NAMED.test(key.replace(/_/g, ' ')));
  return [...new Set((main.length > 0 ? main : items).map(({ key }) => key.replace(/_/g, ' ').trim()))].slice(0, 3);
}
/** "Rolled Oats, Yoghurt and Bananas": for when nobody has a better name. */
function plainName(items) {
  const names = mainOnes(items).map((name) => name.replace(/(^|\s)([a-z])/g, (_, space, letter) => space + letter.toUpperCase()));
  return names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
}

/** A description without what it says that isn't in the dish: the rest of it, or else what the dish is made of. */
function trueDescription(description, items) {
  if (notInIt(description, items).length === 0) return description;
  const left = String(description).split(/(?<=[.!?])\s+/).filter((sentence) => notInIt(sentence, items).length === 0).join(' ');
  return left || `Made with ${mainOnes(items).map((name) => name.toLowerCase()).join(', ').replace(/, ([^,]*)$/, ' and $1')}.`;
}

/** What's wrong with a recipe for a meal, in words for the log. */
function recipeProblems({ name, description, instructions }, meal) {
  const unknown = (text, where, how) => { const foods = notInIt(text, meal.items, how); return foods.length > 0 ? [`${where} has ${foods.join(', ')}, which isn't in it`] : []; };
  const forgotten = notUsed(instructions, meal.items);
  return [
    ...unknown(typeof name === 'string' && name.trim() ? name : meal.name, 'the name'), ...unknown(description, 'the description'), ...unknown(instructions.join(' '), 'the steps', { isSteps: true }),
    ...(forgotten.length > 0 ? [`the steps leave out ${forgotten.join(', ')}`] : []),
    ...waterProblems(instructions, meal.items), ...(washedMeat(instructions) ? ['the steps have raw meat washed'] : []),
  ];
}

module.exports = { notInIt, notUsed, plainName, trueDescription, recipeProblems, wordsLeftOf, saidIn, DISH_WORDS: SAID };
