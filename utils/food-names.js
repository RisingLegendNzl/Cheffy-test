/**
 * utils/food-names.js
 * ====================
 * One food goes by many names: "rice" at home is the jasmine rice in a dish, but not the rice noodles. Here's what belongs together.
 */

'use strict';

const { termsFor, tidyName } = require('./search-terms');

// These go in by themselves, so a dish doesn't have to say them
const GOES_WITHOUT_SAYING = /^(?:(?:sea|table|cooking|rock|black|white|ground|cracked|fresh) )*(?:salt|pepper|salt (?:and|&) pepper)$/i;
const OLIVE_OIL = /\bolive oil\b(?! spray)/i;
// Oils that are only for frying. One of those is enough, and Cheffy cooks with olive oil.
const FRYING_OIL = /^(?:(?:light|extra|virgin|pure|refined|neutral|cold[- ]pressed|high oleic|organic) )*(?:(?:canola|rapeseed|vegetable|sunflower|safflower|soy ?bean|rice bran|grape ?seed|corn|cottonseed|blended|cooking|frying|salad|olive) )?(?:oil(?: spray)?|cooking spray)$/i;

// "No olive oil" and "out of rice" are said there too
const NOT_THERE = /^\s*(?:no|not|without|(?:ran |we're |i'm )?out of|need|need to buy)\b/i;
const WHITE_RICE = /\b(?:jasmine|basmati|(?:long|medium)[- ]grain|sushi|arborio)\b.*\brice\b/;
/** The words of a name, each for one: "potatoes" is "potato". And jasmine rice is a white one. */
const singular = (text) => text.replace(WHITE_RICE, 'white $&').split(/[^a-z0-9&']+/).filter(Boolean).map((word) => word.replace(/ies$/, 'y').replace(/oes$/, 'o').replace(/([^s])s$/, '$1'));
/** The words of a food's name, the way a shop would write it. */
const wordsOf = (name) => singular(tidyName(name));

// Made from a food, or only named after it, so having that doesn't mean having this: tomatoes and tomato paste, almonds and almond milk
const MADE_OF_IT = /^(?:oil|paste|sauce|stock|broth|powder|juice|vinegar|flour|syrup|jam|noodle|paper|cracker|cake|chip|crumb|soup|seasoning|extract|milk|cream|butter|beer|seed|sausage|salt|relish|chutney|salsa|passata|pesto)$/;
const SHORT_FOR_IT = /^(?:soy|curry|bbq|barbecue|worcestershire|hoisin|teriyaki|oyster|balsamic|cocoa|cacao|baking|protein|maple|vanilla)$/, THAT = /^(?:sauce|paste|powder|syrup|vinegar|extract)$/; // "soy" is the sauce
const SQUEEZED = /^(?:lemon|lime|orange|grapefruit)$/;
// And with this word in front or after it, it's another food: peanut butter isn't butter
const PLANTS = '(?:almond|oat|soy|rice|coconut|cashew|macadamia|hazelnut|peanut|nut|corn|chickpea|tapioca|potato)', isOne = (words) => new RegExp(`^(?:${words})$`);
const ANOTHER = { milk: isOne(`${PLANTS}|condensed|evaporated`), butter: isOne(`${PLANTS}|bean|lettuce`), flour: isOne(PLANTS), yogurt: isOne(PLANTS), yoghurt: isOne(PLANTS), cream: isOne(`${PLANTS}|sour|ice|cheese`), cheese: isOne('cream|cottage|feta|goat|blue|ricotta|halloumi'), potato: isOne('sweet'), onion: isOne('spring|green'), bean: isOne('green'), corn: isOne('flake|thin|tortilla|bread') };

/** Whether two names, each as words, can be one food that's only said shorter. "Rice" is jasmine rice, but not rice noodles. */
function isLike(one, other) {
  const [short, long] = one.length <= other.length ? [one, other] : [other, one], extra = long.filter((word) => !short.includes(word));
  const isIt = (word) => (THAT.test(word) && short.some((food) => SHORT_FOR_IT.test(food))) || (word === 'juice' && short.some((food) => SQUEEZED.test(food)));
  return short.length > 0 && short.every((word) => long.includes(word)) && !extra.some((word) => (MADE_OF_IT.test(word) && !isIt(word)) || short.some((food) => ANOTHER[food]?.test(word)));
}
const LESS_SALT = /\b(?:(?:low|reduced|less|no)(?: added)? salt|salt[- ]reduced)\b/gi; // still the same food
/** A name the way a shop would write it, and the way it's written. */
const waysToSay = (name) => { const plain = name.replace(LESS_SALT, ' '); return [wordsOf(plain), singular(plain.toLowerCase())]; };

/** Gives a function that says whether the user has a food at home. "Rice" is any rice, but olive oil isn't sesame oil. */
function atHomeIn(pantry) {
  const there = String(pantry || '').replace(/\bevoo\b/gi, 'extra virgin olive oil').split(/[,;.\n&]|\band\b/i).filter((text) => text.trim() && !NOT_THERE.test(text)).map(waysToSay);
  return (name) => { const ways = waysToSay(name); return there.some((one) => one.some((words, i) => isLike(words, ways[i]))); };
}

// Words that say too little about a food by themselves
const TOO_LITTLE = /^(?:salt|sauce|paste|powder|seed|nut|spice|herb|juice)$/;

/**
 * Gives a function that finds a food by what a meal calls it. The AI is asked for the names on the list, but it can leave a
 * word out or write one another way.
 * @param {{ key: string }[]} foods
 * @returns {(name: string) => object|null}
 */
function matcherFor(foods) {
  const known = foods.map((food) => ({ food, plain: food.key.toLowerCase().trim(), ways: waysToSay(food.key), same: termsFor(food.key).same }));
  const oil = foods.find(({ key, staple }) => staple && OLIVE_OIL.test(key));
  return (name) => {
    const plain = String(name || '').replace(/_/g, ' ').toLowerCase().trim();
    if (wordsOf(plain).length === 0) return null;
    const { same } = termsFor(plain), exact = known.find((one) => one.plain === plain) || known.find((one) => one.same === same);
    if (exact) return exact.food;
    if (oil && FRYING_OIL.test(plain)) return oil; // "oil" is the one they cook with
    const saysEnough = (words) => !(words.length === 1 && TOO_LITTLE.test(words[0])), ways = waysToSay(plain.replace(/\b(garlic|ginger) powder\b/, '$1')); // the fresh one is better than none
    for (const i of [0, 1]) {
      const like = known.filter((one) => saysEnough(ways[i]) && saysEnough(one.ways[i]) && isLike(ways[i], one.ways[i]));
      if (like.length > 0) return like.length === 1 ? like[0].food : null;
    }
    return null;
  };
}


module.exports = { matcherFor, atHomeIn, GOES_WITHOUT_SAYING, OLIVE_OIL, FRYING_OIL };
