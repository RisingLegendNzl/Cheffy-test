/**
 * utils/week-list.js
 * ===================
 * Puts the AI's answer for the whole plan in order: the dishes of each day, and the list of foods for all of them, the most
 * important first. And it works out how much of each food the plan can use, for utils/week-shop.js and utils/share-out.js.
 */

'use strict';

const { termsFor, tidyName, isFromTheTap } = require('./search-terms');
const { parseSize } = require('./product-checker');
const { plateFor, isForTaste } = require('./fit-portions');
const { spoonful, orderOfTastes, isMadeBy } = require('./seasoning');
const { macrosOf } = require('./nutrition-facts');
const { markAsked } = require('./asked-for');
const { notAllowed } = require('./food-needs');
const { withoutClaims } = require('./claims');
const { madeUp } = require('./stock');

const ROLES = ['protein', 'carbs', 'veg', 'fruit', 'dairy', 'fat', 'flavour'];
// When the AI has another word for it: by the part of the shop it's in, as in utils/search-terms.js
const USUAL_ROLE = { meat: 'protein', seafood: 'protein', deli: 'protein', health: 'protein', dairy: 'dairy', grain: 'carbs', bakery: 'carbs', snack: 'carbs', veg: 'veg', frozen: 'veg', fruit: 'fruit', nut: 'fat' };

const NOT_LISTED = /^(?:(?:sea|table|cooking|rock|black|white|ground|cracked|fresh) )*(?:salt|pepper|salt (?:and|&) pepper)$/i;
const IN_ML = /\b(?:oils?|milk|juice|stock|broth|vinegar|cream|soy sauce|fish sauce|mirin)\b(?! (?:powder|cheese|cubes?|crackers?))/i;
// Fresh, but good for weeks
const KEEPS = /\b(?:eggs?|carrots?|potato(?:es)?|onions?|garlic|ginger|pumpkin|cabbages?|beetroots?|apples?|oranges?|lemons?|limes?|butter|margarine|parmesan|cheddar|tasty|halloumi|haloumi|fett?a|cream(?! cheese))\b/i;
const FRESH = new Set(['meat', 'seafood', 'deli', 'dairy', 'bakery', 'veg', 'fruit']);

const number = (value) => (typeof value === 'number' ? value : Number(String(value ?? '').replace(/[^0-9.]/g, ''))) || 0;
const unitOf = (name) => (IN_ML.test(name) ? 'ml' : 'g');
// "No olive oil" and "out of rice" are said there too
const NOT_THERE = /^\s*(?:no|not|without|(?:ran |we're |i'm )?out of|need|need to buy)\b/i;
const WHITE_RICE = /\b(?:jasmine|basmati|(?:long|medium)[- ]grain|sushi|arborio)\b.*\brice\b/;
/** The words of a name, each for one: "potatoes" is "potato". And jasmine rice is a white one. */
const singular = (text) => text.replace(WHITE_RICE, 'white $&').split(/[^a-z0-9&']+/).filter(Boolean).map((word) => word.replace(/ies$/, 'y').replace(/oes$/, 'o').replace(/([^s])s$/, '$1'));
/** The words of a food's name, the way a shop would write it. */
const wordsOf = (name) => singular(tidyName(name));

/** The usual price of a pack, for when the shop's own can't be found. */
function usualPack({ key, pack, price }) {
  const size = typeof pack === 'string' && parseSize(pack), grams = size ? size.value : number(pack), dollars = number(price);
  return grams > 0 && dollars > 0 ? { price: dollars, size: size ? pack.trim() : `${grams}${unitOf(key)}`, pack_grams: grams } : null;
}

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

/**
 * @param {object} answer - See SHOPPER in utils/plan-prompts.js
 * @param {{ days: number, meals: number, pantry?: string, cuisine?: string, limits?: object }} ask - meals: how many a day has.
 *   pantry: what the user has at home. cuisine: what they feel like eating. limits: what they can't have, from needsIn() in
 *   utils/food-needs.js. That comes off the list, whatever the AI put on it.
 * @returns {{ menu: { name: string, taste: string[] }[][], foods: { key: string, role: string, amount: number, days: number[], usual: object|null, atHome: boolean, asked?: true }[] }}
 *   menu: each day's dishes, with the foods on the list that give them their taste. amount: for the whole plan, in g or ml as it's
 *   bought. usual: see usualPack(). asked: they asked for it, so it stays. Those are first. The flavours are last, in the order that
 *   gives the dishes their taste soonest. idle: no dish on the menu has it.
 */
function tidyWeek(answer, { days, meals, pantry, cuisine, limits }) {
  const every = Array.from({ length: days }, (_, i) => i + 1), isAtHome = atHomeIn(pantry), foods = new Map();
  for (const row of Array.isArray(answer?.foods) ? answer.foods : []) {
    const named = typeof row?.key === 'string' ? row.key.trim() : '', listed = number(row?.amount), stock = madeUp(named, listed);
    const key = stock?.key || named, amount = stock?.amount || listed; // stock is always the liquid, see utils/stock.js
    if (!key || !(amount > 0) || isFromTheTap(key) || NOT_LISTED.test(key) || (limits && notAllowed(key, limits))) continue;
    const { same, kind } = termsFor(key), asked = every.filter((day) => Array.isArray(row.days) && row.days.map(Number).includes(day)), on = asked.length > 0 ? asked : every;
    const known = foods.get(same);
    if (known) {
      known.amount += amount;
      known.asked = known.asked || row.asked === true;
      known.days = every.filter((day) => known.days.includes(day) || on.includes(day));
    } else foods.set(same, { key, role: ROLES.includes(row.role) ? row.role : USUAL_ROLE[kind] || 'flavour', amount, days: on, usual: usualPack(row), atHome: isAtHome(key), asked: row.asked === true });
  }
  const named = every.map((day) => dishesIn(answer?.menu?.[day - 1]).slice(0, meals));
  const { menu, foods: all } = withTastes(named, [...foods.values()], { isAtHome, limits }), marked = markAsked(all, cuisine), isFlavour = ({ role }) => role === 'flavour';
  const { order } = orderOfTastes(menu), turn = ({ key, asked }) => (asked ? -1 : order.includes(key) ? order.indexOf(key) : order.length);
  const flavours = marked.filter(isFlavour).sort((a, b) => turn(a) - turn(b)).map((food) => (order.length > 0 && turn(food) === order.length ? { ...food, idle: true } : food));
  const inOrder = [...marked.filter((food) => !isFlavour(food)), ...flavours];
  return { menu, spares: sparesFrom(answer?.spares, inOrder, limits), foods: inOrder };
}

const namesIn = (list) => [list].flat().filter((name) => typeof name === 'string' && name.trim() && name.length <= 60);
/** Which meal a spare dish is for, if that's said: "lunch or dinner" is a lunch. */
const mealOf = (one) => ['Breakfast', 'Lunch', 'Dinner', 'Snack'].find((meal) => new RegExp(`^${meal}`, 'i').test(String(one?.meal ?? '').trim()));
/** A dish on the menu, what it's made of, and what it gets its taste from. An AI can also send only its name. */
const dishFrom = (one) => (typeof one === 'string' ? { name: one, needs: [], taste: [] } : { name: one?.dish ?? one?.name, needs: namesIn(one?.made_of), taste: namesIn(one?.taste), ...(mealOf(one) && { meal: mealOf(one) }) });
/** The dishes in a part of the answer, without what a name can't say. */
const dishesIn = (list) => (Array.isArray(list) ? list : []).map(dishFrom).filter(({ name }) => typeof name === 'string' && name.trim()).map((dish) => ({ ...dish, name: withoutClaims(dish.name) || dish.name }));

/** Whether a dish is made of something they can't have. That's not on the list, so then it can't be made. */
const isBanned = ({ needs }, find, limits) => Boolean(limits) && needs.some((name) => !find(name) && notAllowed(name, limits));
/** What a dish is made of, by the names on the list. What it's seasoned with is its taste, unless it's named after a paste or a sauce. */
const madeOf = ({ name, needs }, taste, find) => [...new Set([...needs.map(find).filter((food) => food && food.role !== 'flavour' && !OLIVE_OIL.test(food.key)).map(({ key }) => key), ...taste.filter((key) => isMadeBy(name, key))])];

/** Dishes to fall back on. They're made with what's on the list already, so one that's about something else is no use. */
function sparesFrom(listed, foods, limits) {
  const find = matcherFor(foods), isFlavour = (food) => food?.role === 'flavour';
  return dishesIn(listed).filter((dish) => dish.needs.length > 0 && find(dish.needs[0]) && !isBanned(dish, find, limits)).map((dish) => {
    const taste = [...new Set(dish.taste.map(find).filter(isFlavour).map(({ key }) => key))];
    return { ...dish, needs: madeOf(dish, taste, find), taste };
  }).filter(({ needs }) => needs.length > 0);
}

const NOT_FOR_THEM = '(something they can\'t have)'; // no food has this name, so utils/mend-menu.js finds another dish
const MOST_ADDED = 6; // seasonings that dishes have and the list doesn't

/**
 * The menu with every dish's seasonings by the name they have on the list, and the list with enough of them. One that a dish needs and
 * the AI forgot is put on.
 */
function withTastes(menu, listed, { isAtHome, limits }) {
  const foods = listed.map((food) => ({ ...food })), find = matcherFor(foods), added = new Map(), uses = new Map();
  const foodFor = (name) => {
    if (NOT_LISTED.test(name.trim()) || OLIVE_OIL.test(name)) return null; // those go without saying
    const key = madeUp(name, 1)?.key || name.trim(), { same } = termsFor(key), known = find(key) || added.get(same);
    if (known || !isForTaste(key) || isFromTheTap(key) || (limits && notAllowed(key, limits)) || added.size >= MOST_ADDED) return known || null;
    added.set(same, { key: key.toLowerCase(), role: 'flavour', amount: 0, days: [], usual: null, atHome: isAtHome(key), asked: false });
    return added.get(same);
  };
  const next = menu.map((dishes, d) => dishes.map((dish) => {
    const own = [...new Set(dish.taste.map(foodFor).filter(Boolean))], taste = own.map(({ key }) => key);
    for (const food of own) { food.days = [...new Set([...food.days, d + 1])].sort((a, b) => a - b); uses.set(food.key, (uses.get(food.key) || 0) + 1); }
    return { name: dish.name, needs: isBanned(dish, find, limits) ? [NOT_FOR_THEM] : madeOf(dish, taste, find), taste };
  }));
  const all = [...foods, ...added.values()].map((food) => (food.role === 'flavour' ? { ...food, amount: Math.max(food.amount, spoonful(food.key) * (uses.get(food.key) || 1)) } : food));
  return { menu: next, foods: all };
}

// Nearly every savoury dish has these, so they don't depend on the AI thinking of them. What they usually cost is for when the
// shop's own price can't be found.
const STAPLES = [
  { key: 'salt', aDay: 4, usual: { price: 1.5, size: '500g', pack_grams: 500 } },
  { key: 'black pepper', aDay: 3, usual: { price: 3, size: '50g', pack_grams: 50 } },
];

// And this is what Cheffy cooks with. It's in every plan, whatever the budget, unless it's at home or they can't have it.
const OIL = { key: 'olive oil', aDay: 12, usual: { price: 8.5, size: '500ml', pack_grams: 500 } };
const OLIVE_OIL = /\bolive oil\b(?! spray)/i;
// Other oils that are only for frying. One oil for that is enough, so olive oil takes their place.
const FRYING_OIL = /^(?:(?:light|extra|virgin|pure|refined|neutral|cold[- ]pressed|high oleic|organic) )*(?:(?:canola|rapeseed|vegetable|sunflower|safflower|soy ?bean|rice bran|grape ?seed|corn|cottonseed|blended|cooking|frying|salad|olive) )?(?:oil(?: spray)?|cooking spray)$/i;

/** The olive oil of a plan, and the list without it and what it takes the place of. A frying oil that's at home or asked for stays. */
function takeOil(foods, { days, every, isAtHome }) {
  const olive = foods.filter(({ key }) => OLIVE_OIL.test(key)), instead = foods.filter(({ key, asked, atHome }) => !OLIVE_OIL.test(key) && FRYING_OIL.test(key) && !asked && !atHome);
  const { key, usual, asked, focus } = olive[0] || OIL, amount = [...olive, ...instead].reduce((sum, food) => sum + food.amount, 0);
  return {
    oil: { key, role: 'fat', amount: Math.max(OIL.aDay * days, amount), days: every, usual: usual || OIL.usual, atHome: isAtHome(key), ...(asked && { asked }), ...(focus && { focus }), staple: true },
    others: foods.filter((food) => !olive.includes(food) && !instead.includes(food)),
  };
}

/** The list with olive oil, salt and pepper at the end. They're bought like the rest, unless they're at home. */
function withStaples({ foods, ...rest }, { days, pantry, limits }) {
  const isAtHome = atHomeIn(pantry), every = Array.from({ length: days }, (_, i) => i + 1), isFine = ({ key }) => !(limits && notAllowed(key, limits));
  const { oil, others } = isFine(OIL) ? takeOil(foods, { days, every, isAtHome }) : { oil: null, others: foods };
  return { ...rest, foods: [...others, ...(oil ? [oil] : []), ...STAPLES.filter(isFine).map(({ key, aDay, usual }) => ({ key, role: 'flavour', amount: aDay * days, days: every, usual, atHome: isAtHome(key), staple: true }))] };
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

const A_PORTION = 0.35;                         // between the least worth using and the most anyone would want
const A_DAY = 1.7;                              // plates of one food in a day, at most
const A_SPLASH = 5;                             // ml of olive oil a day at least
const OFTEN = { protein: 1, carbs: 1 }, REST = 1.4; // what goes with a meal can be there more often than what it's about

/**
 * How much of a food the plan can use.
 * @param {object} food - From tidyWeek()
 * @param {object} plan
 * @param {object} plan.facts - What the food comes to, from tableFacts() in utils/nutrition-facts.js
 * @param {number} plan.days
 * @param {number} plan.mealKcal - What a main meal comes to
 * @param {number} plan.perDay - In how many meals a day the same main food can be: see shopSizeFor() in utils/budget.js
 * @returns {{ per: object, unit: string, want: number, least: number, most: number, portion: number, leastADay: number, mostADay: number, fresh: boolean }}
 *   per: the kcal, p, f and c of one g or ml. want, least and most: for all days together. portion: a proper one, in a dish that's about it.
 */
function needsOf({ key, role, amount, asked, focus, staple, days: on = [] }, { facts, days, mealKcal, perDay }) {
  const name = key.toLowerCase().replace(/_/g, ' '), unit = unitOf(name), plate = role === 'flavour' ? null : plateFor(name, mealKcal);
  const { kcal, p, f, c } = macrosOf({ key, qty_value: 1000, qty_unit: unit, stateHint: facts.state === 'dry' ? 'dry' : 'as_pack' }, facts);
  const about = { per: { kcal: kcal / 1000, p: p / 1000, f: f / 1000, c: c / 1000 }, unit, fresh: FRESH.has(termsFor(key).kind) && !KEEPS.test(name) };
  if (!plate) return { ...about, want: amount, least: amount, most: amount, portion: 0, leastADay: 1, mostADay: amount };
  const most = plate[1] * Math.max(1, days * perDay * (OFTEN[role] || REST)), portion = plate[0] + A_PORTION * (plate[1] - plate[0]);
  const want = Math.min(asked ? Math.max(amount, portion) : amount, most), leastADay = asked ? Math.min(want, portion) : staple ? A_SPLASH : plate[0]; // what they asked for is a proper portion
  // The focus of a menu is on so many days, and olive oil on all of them
  return { ...about, want, least: Math.min(want, Math.max(leastADay * (focus ? on.length : 1), staple ? A_SPLASH * days : plate[0] * Math.min(2, days))), most, portion, leastADay, mostADay: Math.min(most, plate[1] * A_DAY) };
}

module.exports = { tidyWeek, withStaples, needsOf, matcherFor, atHomeIn };
