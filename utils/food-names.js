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

// Foods that are as good as the same in a dish. One pack does for all dishes, whatever each of them calls it.
const any = (...names) => new RegExp(`^(?:${names.join('|')})$`);
const FAMILIES = [
  ['milk', any('(?:(?:full|cream|whole|low|reduced|fat|light|lite|skim|fresh|dairy) )*milk')],
  ['tasty cheese', any('(?:(?:grated|shredded|sliced|mature|vintage|light|extra|sharp|mild|strong|reduced|low|fat|white) )*(?:cheddar|tasty|colby)(?: cheese)?(?: (?:slices?|block))?', '(?:(?:grated|shredded|sliced) )*cheese(?: slices?)?')],
  ['yoghurt', any('(?:(?:greek|natural|plain|low|reduced|full|fat|free|light|unsweetened|style|thick) )*yogh?urt')],
  ['white rice', any('(?:(?:jasmine|basmati|long|medium|grain|white|steamed|uncooked|dry) )*rice')],
  ['short pasta', any('(?:(?:dried|dry|wholemeal|elbow|large|small|short|mini) )*(?:penne|macaroni|elbows?|spirals?|fusilli|rigatoni|shells?|farfalle|pasta)(?: rigate)?(?: pasta)?')],
  ['long pasta', any('(?:(?:dried|dry|wholemeal|thin) )*(?:spaghetti|linguine|fettuc+ine|tagliatelle|angel hair)(?: pasta)?')],
  ['bread', any('(?:(?:wholemeal|wholegrain|whole|grain|white|multigrain|mixed|seeded|sandwich|sliced|soft|sourdough|crusty|soy|linseed|and|rye|helga\'s) )*(?:bread|sourdough|toast)(?: (?:slices?|loaf))?')],
  ['wraps', any('(?:(?:wholemeal|wholegrain|white|flour|soft|large|mini|plain|tortilla|multigrain) )*(?:wraps?|tortillas?)')],
  ['beef mince', any('(?:(?:extra|lean|premium|regular|heart|smart) )*beef mince', '(?:lean )?(?:minced|ground) beef')],
  ['stewing beef', any('(?:(?:diced|stewing|casserole|gravy|braising|slow|cooking|chuck|blade|lean) )*beef(?: (?:chuck|blade|casserole|stewing|gravy|cheeks?|shin))?(?: (?:steaks?|pieces|cubes))?(?<!^beef)', '(?:chuck|blade|braising) steaks?')],
  ['potatoes', any('(?:(?:white|washed|brushed|baby|chat|red|creme|royale|desiree|small|large|mashing|roasting|floury|waxy) )*potato(?:es)?')],
  ['brown onion', any('(?:(?:brown|yellow|white|small|large) )*onions?')],
  ['lemon', any('(?:fresh )?lemons?(?: juice)?')], ['lime', any('(?:fresh )?limes?(?: juice)?')],
  ['paprika', any('(?:(?:smoked|sweet|ground|mild|hungarian|spanish) )*paprika')], ['chilli', any('(?:(?:dried|ground|red|crushed|hot) )*chill?i (?:flakes|powder)', 'cayenne(?: pepper)?')],
  ['mixed herbs', any('(?:(?:dried|mixed|italian) )*(?:herbs?|italian seasoning)(?: mix)?')], ['oats', any('(?:(?:rolled|quick|instant|traditional|wholegrain|porridge) )*oats')],
  ['frozen berries', any('(?:frozen )?mixed berries', 'frozen berries')], ['frozen vegetables', any('frozen (?:(?:mixed|stir[- ]?fry|garden|winter) )*(?:vegetables|veg(?:gies)?)(?: mix)?')],
  ['canned tomatoes', any('(?:canned|tinned) (?:(?:diced|crushed|chopped|whole|peeled|cherry) )*tomatoes')], ['peanut butter', any('(?:(?:crunchy|smooth|natural) )*peanut butter')],
  ['white fish', any('(?:(?:white|firm|frozen|skinless) )*(?:fish|basa|hoki|hake|whiting)(?: fillets?)?')], ['parsley', any('(?:(?:flat|leaf|curly|continental|fresh|dried) )*parsley')], ['thyme', any('(?:(?:fresh|dried) )*thyme')], ['rosemary', any('(?:(?:fresh|dried) )*rosemary')],
];
// And when every dollar counts
const NEARLY = [['stock', any('(?:(?:salt|reduced|beef|chicken|vegetable|low|liquid) )*(?:stock|broth)')], ['mustard', any('(?:(?:dijon|wholegrain|english|american|seeded) )*mustard')], ['vinegar', any('(?:(?:white|red|wine|apple|cider|malt) )*vinegar')], ['kidney beans', any('(?:canned )?(?:(?:red|kidney|black|four|bean|mixed|mix|pinto) )*beans?(?: mix)?(?<!^beans)(?<!^(?:mixed|red) beans)')]];

const IN_ML = /\b(?:oils?|milk|juice|stock|broth|vinegar|cream|soy sauce|tamari|fish sauce|oyster sauce|mirin|worcestershire(?: sauce)?)\b(?! (?:powder|cheese|cubes?|crackers?))/i;
/** What a food is measured in: 'g' or 'ml'. */
const unitOf = (food) => (IN_ML.test(String(food || '').replace(/_/g, ' ')) ? 'ml' : 'g');

/**
 * The family a food is in, or null when nothing else will do.
 * @param {string} food
 * @param {{ isSmall?: boolean }} [about] - isSmall: on a small budget one kind of stock does for all dishes
 */
function familyOf(food, { isSmall = false } = {}) {
  const names = [String(food || '').toLowerCase().replace(/_/g, ' ').replace(/[-,]/g, ' ').replace(/\s+/g, ' ').trim(), tidyName(food)];
  return [...FAMILIES, ...(isSmall ? NEARLY : [])].find(([, pattern]) => names.some((name) => pattern.test(name)))?.[0] || null;
}

module.exports = { matcherFor, atHomeIn, familyOf, unitOf, GOES_WITHOUT_SAYING, OLIVE_OIL, FRYING_OIL };
