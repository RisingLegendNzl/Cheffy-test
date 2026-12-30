/**
 * utils/shop-places.js
 * =====================
 * Where in the shop to look for a food. The categories are the shop's own, from its API (see utils/shop.js). Cheffy only
 * knows what kind of food something is (utils/search-terms.js), and matches that to them by name.
 */

'use strict';

const { NOT_FOOD } = require('./shop-api');
const { foodName, IMPLIED_FOODS } = require('./product-checker');

const FRUIT = /^fruit/i, MEAT = /\b(?:meat|seafood)\b/i, DELI = /^(?:deli|fridge)\b/i, DAIRY = /^(?:dairy|fridge)\b/i, BAKERY = /^bakery/i, FROZEN = /^(?:frozen|freezer)/i;
const PANTRY = /^pantry/i, WORLD = /\b(?:international|world|dietary)\b/i, SNACKS = /\bsnacks?\b/i, HEALTH = /\bhealth\b/i, DRINKS = /^(?:hot & cold )?drinks?\b/i; // in New Zealand there's "Fridge, Deli & Eggs"

/**
 * For each kind of food: the departments it can be in, the likeliest first, and what the shelf for it is called when that
 * doesn't have the food's own name on it.
 */
const KINDS = {
  fruit: { in: [FRUIT], on: 'fruit' },
  veg: { in: [FRUIT, DAIRY, DELI], on: 'vegetable' }, // tofu is with the dairy
  meat: { in: [MEAT, DELI], on: 'meat' },
  seafood: { in: [MEAT, DELI, FROZEN], on: 'seafood fish' },
  deli: { in: [DELI, MEAT, DAIRY, PANTRY], on: 'deli' },
  dairy: { in: [DAIRY, DELI, PANTRY, WORLD], on: '' }, // almond milk is on both sides
  bakery: { in: [BAKERY, WORLD, PANTRY], on: 'bread' },
  frozen: { in: [FROZEN], on: 'frozen vegetable' },
  grain: { in: [PANTRY, WORLD, HEALTH, SNACKS], on: 'grain' },
  nut: { in: [SNACKS, PANTRY, HEALTH, WORLD, FRUIT], on: 'nut seed' },
  spice: { in: [PANTRY, WORLD], on: 'spice herb seasoning' },
  pantry: { in: [PANTRY, WORLD, HEALTH, SNACKS, DAIRY], on: '' },
  snack: { in: [SNACKS, PANTRY, HEALTH], on: '' },
  health: { in: [HEALTH, WORLD, PANTRY, SNACKS], on: 'nutrition sport' },
  drink: { in: [DRINKS, DAIRY, PANTRY], on: '' },
};

// More of what a shelf is called, on top of IMPLIED_FOODS: penne is pasta, feta is cheese
const CALLED = [
  [/\b(?:chickpeas?|lentils?|(?:kidney|black|cannellini|butter|mixed|baked) beans?|bean mix)\b/, 'bean legume lentil'],
  [/\b(?:steaks?|rump|sirloin|porterhouse|scotch|brisket)\b/, 'beef'],
  [/\b(?:chicken|turkey)\b/, 'poultry'],
  [/\b(?:bacon|ham|salami|prosciutto|chorizo)\b/, 'deli'],
  [/\b(?:honey|jam|peanut butter|vegemite)\b/, 'spread'],
  [/\b(?:hummus|tzatziki|guacamole)\b/, 'dip'],
  [/\b(?:muesli|granola|oats?|weet)\b/, 'cereal breakfast'],
  [/\b(?:quinoa|couscous|bulgur|barley|polenta)\b/, 'grain'],
  [/\bfrozen\b.*\b(?:berr(?:y|ies)|\w+berr(?:y|ies)|mango|cherr(?:y|ies)|pineapple|fruit|banana)\b/, 'fruit'],
  [/\b(?:flour|cocoa|cacao|bicarb|yeast|cornflour)\b/, 'baking'],
];

// Says what a food is like, not which shelf it's on
const NOT_A_SHELF = new Set('frozen canned fresh mixed light lite low fat reduced free lean natural extra virgin raw dried baby whole plain sliced grated fillet fillets breast thigh slice slices pieces florets leaves and the with for'.split(' '));

const wordsIn = (text) => String(text || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().split(/[^a-z]+/).filter((word) => word.length > 2 && !NOT_A_SHELF.has(word)).map(foodName);
const everyShelf = (nodes) => (nodes || []).flatMap((node) => [node, ...everyShelf(node.nodes)]);
const isIn = (names, kind) => names.some((name) => KINDS[kind].in.some((pattern) => pattern.test(name)));

/** Pesto and tahini count as deli food, but they're on the pantry's shelves. */
const kindOf = ({ _kind: kind, category }) => (!KINDS[kind] || (kind === 'deli' && category === 'pantry') ? 'pantry' : kind);

/**
 * @param {{ _cleanName: string, _kind: string, category: string }} ingredient - From addSearchTerms in utils/search-terms.js
 * @param {object[]|null} departments - The shop's categories
 * @returns {{ department: object|null, shelf: object|null }} The part of the shop it's in, and the category closest to it
 */
function placeOf({ _cleanName: name, originalIngredient, ...ingredient }, departments) {
  const about = KINDS[kindOf(ingredient)], whole = String(originalIngredient || name).toLowerCase();
  const possible = about.in.map((pattern) => (departments || []).find((department) => pattern.test(department.name))).filter((one, i, all) => one && all.indexOf(one) === i);
  const own = wordsIn(/protein|whey|milk/.test(whole) ? name : name.replace(/\bpowder\b/, '')), main = own.at(-1), usual = new Set(wordsIn(about.on));
  const implied = new Set([...IMPLIED_FOODS.filter(([pattern, food]) => food !== 'cream' && pattern.test(whole)).map(([, food]) => food), ...CALLED.filter(([pattern]) => pattern.test(whole)).flatMap(([, words]) => wordsIn(words))]);
  let shelf = null, department = possible[0] || null, best = 0.5;
  possible.forEach((part, unlikely) => {
    for (const node of everyShelf(part.nodes)) {
      const words = [...new Set(wordsIn(node.name))], ofFood = words.filter((word) => own.includes(word)), like = words.some((word) => implied.has(word));
      const named = (ofFood.includes(main) ? 3 : 0) + 2 * ofFood.filter((word) => word !== main).length + (like ? 1.5 : 0);
      const others = words.filter((word) => !own.includes(word) && !implied.has(word) && !usual.has(word)).length;
      const only = words.length > 0 && ofFood.length === words.length; // "Rice" rather than "Pasta, Rice & Grains"
      const score = named + (only || words.some((word) => usual.has(word)) ? 1 : 0) - 0.15 * others - 0.5 * unlikely;
      if (score <= best + 0.01) continue;
      best = score; shelf = node;
      // Only a shelf with its name on it says it's in another department than usual
      if (named > 0) department = part;
    }
  });
  return { department, shelf };
}

const SHELF_PAGES = 2;

/**
 * The places to look for a food, one after the other until there's a good match:
 *   category  a search in its part of the shop. Woolworths does that by itself. From Coles come products of all kinds, and
 *             what's in another part is left out.
 *   shelf     everything in the category closest to it, for what the shop has another name for
 *   shop      the rest of the shop, for what was put somewhere unexpected
 *
 * @param {object} shop - From openShop in utils/shop.js
 * @param {object} ingredient - From addSearchTerms in utils/search-terms.js, with the days of the plan it's for in dayRefs
 * @param {{ isNeeded?: boolean }} [options] - isNeeded: worth a call, also when there are few left
 * @yields {{ type: string, query: string, look: () => Promise<object[]> }}
 */
async function* placesToLook(shop, ingredient, { isNeeded = false } = {}) {
  const kind = kindOf(ingredient), searches = ingredient._searches, day = ingredient.dayRefs?.[0], { department, shelf } = placeOf(ingredient, await shop.categories());
  const inside = shop.store === 'Woolworths' ? department : null;
  const elsewhere = new Map();
  /** Keeps what's in the right part of the shop, and puts the rest of the food aside for later. */
  const inPlace = (products) => products.filter((product) => {
    if (product.departments.length === 0 || isIn(product.departments, kind)) return true;
    if (product.departments.some((name) => !NOT_FOOD.test(name))) elsewhere.set(product.url, product);
    return false;
  });

  for (const query of searches.slice(0, 2)) {
    yield { type: 'category', query: `${query}${department ? `, in ${department.name}` : ''}`, look: async () => inPlace(await shop.search(query, inside, day, isNeeded)) };
  }
  if (shelf) {
    let pages = 1;
    for (let page = 1; page <= Math.min(pages, SHELF_PAGES); page += 1) {
      yield {
        type: 'shelf',
        query: `everything in ${shelf.name}${page > 1 ? `, page ${page}` : ''}`,
        look: async () => { const found = await shop.shelf(shelf, page, day, isNeeded); pages = found.pages; return found.products; },
      };
    }
  }
  if (inside || elsewhere.size > 0) {
    yield { type: 'shop', query: `${searches[0]}, in the whole shop`, look: async () => [...(inside ? inPlace(await shop.search(searches[0], null, day, isNeeded)) : []), ...elsewhere.values()] };
  }
}

module.exports = { placesToLook, placeOf };
