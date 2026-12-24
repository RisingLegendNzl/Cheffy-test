/**
 * utils/dish-check.js
 * ====================
 * Whether a dish is what it says it is. The menu is written before the shop is priced, so a dish can be named after a food that
 * was then left out for its price ("Mango Overnight Oats" without mango). And a recipe can forget one of its ingredients.
 */

'use strict';

const FISH = 'fish|salmon|tuna|barramundi|basa|cod|hoki|snapper|sardines?|mackerel|trout|whiting|flathead|hake|ling';
const HOT = 'chill?i|chilies|chillies|jalape[nñ]os?|sriracha|harissa|cayenne|paprika|curry|cajun|peri peri|sambal|gochujang|taco|spices?|spice mix|cumin|masala|tabasco|hot sauce|salsa';
// What a name says, and which foods make it true when it isn't the word itself
const SAID = [
  ...`mango|banana|apple|pineapple|orange|lemon|lime|pear|peach|nectarine|apricot|plum|grape|kiwi|kiwifruit|watermelon|rockmelon|melon|papaya|pomegranate|fig|date|raisin|sultana|passionfruit
    |strawberry|blueberry|raspberry|blackberry|cranberry|avocado|spinach|kale|broccoli|broccolini|cauliflower|carrot|cucumber|zucchini|pumpkin|eggplant|mushroom|cabbage|lettuce|rocket|celery|asparagus|corn|pea
    |beetroot|leek|onion|garlic|ginger|sweet potato|green bean|black bean|kidney bean|edamame|chickpea|lentil|tofu|tempeh|chicken|turkey|duck|lamb|pork|bacon|ham|chorizo|prosciutto|prawn|salmon|tuna
    |barramundi|sardine|quinoa|couscous|barley|rice|almond|cashew|walnut|pecan|pistachio|hazelnut|peanut|tahini|sesame|honey|chocolate|cinnamon|vanilla|coconut|feta|halloumi|ricotta|mozzarella|parmesan
    |hummus|pesto|basil|coriander|parsley|mint|dill|olive|miso|teriyaki|curry`.split('|').map((word) => [word.trim()]),
  ['cherry', 'cherr(?:y|ies)', 'cherr(?:y|ies)(?! tomato)'], ['egg', 'eggs?', 'eggs?(?! noodle)'],
  ['berry', '\\w*berr(?:y|ies)'], ['capsicum', 'capsicums?|bell peppers?'], ['bell pepper', 'capsicums?|bell peppers?'],
  ['potato', '(?<!sweet )potato(?:es)?|gnocchi', '(?<!sweet )potato(?:es)?'], ['tomato', '\\w*tomato(?:es)?|passata|napoletana|marinara|pasta sauce'],
  ['oat', 'oats?|muesli|granola'], ['porridge', 'oats?|muesli|quinoa|rice|semolina|polenta'], ['toast', '\\w*bread|toast|sourdough|loaf|rolls?|buns?|bagels?|muffins?|baguette|ciabatta'],
  ['pasta', 'pasta|penne|spaghetti|fettuccine|linguine|macaroni|fusilli|rigatoni|spirals|lasagne|farfalle|risoni|orzo|tagliatelle'], ['noodle', 'noodles?|ramen|udon|soba|vermicelli'],
  ['wrap', 'wraps?|tortillas?|flatbreads?|lettuce|rice paper'], ['beef', 'beef|mince|steaks?|sirloin|rump'], ['steak', 'beef|steaks?|sirloin|rump|scotch|cauliflower|tuna|salmon|tofu'],
  ['shrimp', 'prawns?|shrimps?'], ['fish', FISH], ['yoghurt', 'yog(?:h)?urt|skyr', 'yogh?urts?'], ['cottage cheese'],
  ['cheese', 'cheese|cheddar|feta|parmesan|mozzarella|ricotta|halloumi|haloumi|tasty|gouda|brie|camembert|bocconcini', 'chees[ey]|cheesy'],
  ['spicy', HOT, 'spicy|spiced'], ['chilli', HOT, 'chill?i|chilies|chillies'],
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

/** "Rolled Oats, Yoghurt and Bananas": for when nobody has a better name. */
function plainName(items) {
  const names = [...new Set(items.map(({ key }) => key.replace(/_/g, ' ').trim().replace(/(^|\s)([a-z])/g, (_, space, letter) => space + letter.toUpperCase())))].slice(0, 3);
  return names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
}

/** What's wrong with a recipe for a meal, in words for the log. */
function recipeProblems({ name, description, instructions }, meal) {
  const unknown = (text, where, how) => { const foods = notInIt(text, meal.items, how); return foods.length > 0 ? [`${where} has ${foods.join(', ')}, which isn't in it`] : []; };
  const forgotten = notUsed(instructions, meal.items);
  return [
    ...unknown(typeof name === 'string' && name.trim() ? name : meal.name, 'the name'), ...unknown(description, 'the description'), ...unknown(instructions.join(' '), 'the steps', { isSteps: true }),
    ...(forgotten.length > 0 ? [`the steps leave out ${forgotten.join(', ')}`] : []),
  ];
}

module.exports = { notInIt, notUsed, plainName, recipeProblems };
