/**
 * utils/product-checker.js
 * =========================
 * Enhanced product validation for Market Run.
 *
 * Drop-in replacement for the inline runSmarterChecklist() in day.js and
 * generate-full-plan.js. Same signature, same { pass, score } return shape.
 *
 * Key additions over the original:
 * 1. Prepared-product detection — "Garlic Prawns Marinade" fails for ingredient "garlic"
 * 2. Graduated scoring (0–1) instead of binary 1.0/0
 * 3. Token-overlap scoring so "Woolworths Cheddar Cheese Block" beats
 *    "Chicken Burgers Zucchini & Cheddar Cheese"
 * 4. Plain products first, so "Baby Leaf Spinach" beats "Kale & Baby Spinach"
 *
 * Version: 1.0.0
 */

'use strict';

const { isPreparedProduct, isWholeFood, localName } = require('./ingredient-query-cleaner');
const { isLookalike } = require('./loose-produce');

// ============================================================================
// SCORING
// ============================================================================

/**
 * Enhanced product checklist with graduated scoring.
 * Signature and return type are identical to the existing runSmarterChecklist.
 *
 * @param {object} product - Store API product { product_name, product_category, product_size, ... }
 * @param {object} ingredientData - LLM output { originalIngredient, requiredWords, negativeKeywords, targetSize, allowedCategories, _cleanName?, _isWholeFood? }
 * @param {function} log - Logger
 * @param {object} [ctx] - Extra context: { bannedKeywords, pantryCategories }
 * @returns {{ pass: boolean, score: number, plain?: boolean }} plain: a pass whose name has no other food or dish in it
 */
function runEnhancedChecklist(product, ingredientData, log, ctx = {}) {
  const productNameLower = (product.product_name || '').toLowerCase();
  if (!productNameLower) return { pass: false, score: 0 };

  if (!ingredientData || !ingredientData.originalIngredient) {
    log(`Checklist: Invalid ingredientData for "${product.product_name}"`, 'ERROR', 'CHECKLIST');
    return { pass: false, score: 0 };
  }

  const {
    originalIngredient,
    requiredWords = [],
    negativeKeywords = [],
    targetSize,
    allowedCategories = [],
    _cleanName,
    _isWholeFood,
  } = ingredientData;

  const prefix = `Checklist [${originalIngredient}] → "${product.product_name}"`;
  const bannedKeywords = ctx.bannedKeywords || DEFAULT_BANNED;

  // ── HARD FAILS (score = 0) ──────────────────────────────────────

  // 1. Global banned
  const ownName = originalIngredient.toLowerCase(); // a word from it is fine: "olive oil spray" can be a spray
  const banned = bannedKeywords.find(kw => productNameLower.includes(kw) && !ownName.includes(kw))
    || BANNED_WHOLE_WORDS.find(kw => wordPattern(kw).test(productNameLower) && !ownName.includes(kw));
  if (banned) {
    log(`${prefix}: FAIL (Banned: '${banned}')`, 'DEBUG', 'CHECKLIST');
    return { pass: false, score: 0 };
  }

  // 2. Negative keywords
  if (negativeKeywords.length > 0) {
    const neg = negativeKeywords.find(kw => kw && productNameLower.includes(kw.toLowerCase()));
    if (neg) {
      log(`${prefix}: FAIL (Negative: '${neg}')`, 'DEBUG', 'CHECKLIST');
      return { pass: false, score: 0 };
    }
  }

  // 3. Required words
  if (!passRequiredWords(productNameLower, requiredWords)) {
    log(`${prefix}: FAIL (Required missing: [${requiredWords.join(', ')}])`, 'DEBUG', 'CHECKLIST');
    return { pass: false, score: 0 };
  }

  // 4. Category
  if (!passCategory(product, allowedCategories)) {
    log(`${prefix}: FAIL (Category: "${product.product_category}" not in [${allowedCategories.join(', ')}])`, 'DEBUG', 'CHECKLIST');
    return { pass: false, score: 0 };
  }

  // 5. ★ NEW — Prepared-product check for whole-food ingredients
  const ingredientIsWholeFood = _isWholeFood ?? isWholeFood(_cleanName || originalIngredient);
  if (ingredientIsWholeFood && isPreparedProduct(productNameLower)) {
    log(`${prefix}: FAIL (Prepared product for whole-food ingredient)`, 'DEBUG', 'CHECKLIST');
    return { pass: false, score: 0 };
  }

  // 6. Seeds, sunscreen or soft drink for a fruit or veg
  if (isLookalike(product, originalIngredient)) {
    log(`${prefix}: FAIL (Not the fruit or veg itself)`, 'DEBUG', 'CHECKLIST');
    return { pass: false, score: 0 };
  }

  // 7. Size check (skip for produce/fruit/veg)
  const isProduceOrFruit = allowedCategories.some(c => ['fruit', 'produce', 'veg'].includes(c));
  if (!isProduceOrFruit) {
    const productSizeParsed = parseSize(product.product_size);
    if (!sizeOk(productSizeParsed, targetSize, allowedCategories)) {
      log(`${prefix}: FAIL (Size mismatch)`, 'DEBUG', 'CHECKLIST');
      return { pass: false, score: 0 };
    }
  }

  // ── GRADUATED SCORING (all hard checks passed) ─────────────────

  let score = 0.45; // Base pass score

  // Token overlap — how many ingredient words appear in product name? Weighs enough that tinned "Pink
  // Salmon" stays behind "Salmon Fillets" when fillets are what's needed.
  const cleanName = localName((_cleanName || originalIngredient || '').toLowerCase().replace(/_/g, ' '));
  const ingredientTokens = cleanName.split(/\s+/).filter(w => w.length > 2);
  const productTokens = productNameLower.split(/\s+/);

  if (ingredientTokens.length > 0) {
    let tokenHits = 0;
    for (const tok of ingredientTokens) {
      const sameWord = wordPattern(tok);
      if (productTokens.some(pt => sameWord.test(pt))) {
        tokenHits++;
      }
    }
    score += 0.35 * (tokenHits / ingredientTokens.length);
  }

  // Bonus: simpler product name = more likely the base product
  const idealWordCount = ingredientTokens.length + 2; // +brand +variant
  const extraWords = Math.max(0, productTokens.length - idealWordCount);
  score += 0.10 * Math.max(0, 1 - extraWords * 0.12);

  // Plain products first: every other food or dish in the name counts against it. One is enough to put a
  // mix behind the plain product, however cheap it is (see chooseProduct).
  const own = foodsIn(`${originalIngredient} ${cleanName}`);
  for (const [word, implied] of IMPLIED_FOODS) if (word.test(cleanName)) own.add(implied);
  const others = [...foodsIn(productNameLower)].filter(food => !own.has(food));
  if (others.length > 0) score -= Math.min(0.40, 0.10 + 0.10 * others.length);

  // Bonus: product name starts with store name + ingredient (exact prefix match)
  const storePrefixed = productNameLower.startsWith(cleanName) ||
    productNameLower.replace(/^(woolworths|coles|the odd bunch)\s+/, '').startsWith(cleanName);
  if (storePrefixed && others.length === 0) score += 0.10;

  score = Math.min(1.0, Math.max(0, score));

  log(`${prefix}: PASS (score=${score.toFixed(3)}${others.length > 0 ? `, also names ${others.join(', ')}` : ''})`, 'DEBUG', 'CHECKLIST');
  return { pass: true, score, plain: others.length === 0 };
}


/**
 * Picks the product to buy: the cheapest per 100g among the closest matches. If any of those is sold loose,
 * it's the cheapest way to get the amount needed instead, or a plan with one orange in it buys a 3kg bag.
 *
 * @param {object[]} products - Products that passed, each with _matchScore, unit_price_per_100, and pack_grams if sold loose
 * @param {number} needed - Grams the plan needs
 */
function chooseProduct(products, needed) {
  const score = p => p._matchScore ?? 0;
  const best = Math.max(...products.map(score));
  const close = products.filter(p => best - score(p) <= 0.1 + 1e-9);
  const price = close.some(p => p.pack_grams) ? p => costToBuy(p, needed) : p => p.unit_price_per_100 ?? Infinity;
  return close.reduce((chosen, p) => (price(p) < price(chosen) ? p : chosen));
}

/** What enough of a product costs. The app counts packs and pieces the same way: see getUnitsToBuy in web/src/helpers/packs.js. */
function costToBuy(product, needed) {
  const grams = product.pack_grams || parseSize(product.size)?.value;
  const units = grams ? Math.ceil((needed || 0) / grams - (product.size === 'each' ? 0.25 : 0)) : 1;
  return (product.price || Infinity) * Math.max(1, units);
}


// ============================================================================
// OTHER FOODS
// ============================================================================

const singular = word => word
  .replace(/ies$/, 'y').replace(/(o|sh|ch|x)es$/, '$1').replace(/([^s])s$/, '$1');

const SAME_FOOD = { yoghurt: 'yogurt', chilli: 'chili', hommus: 'hummus', fetta: 'feta', haloumi: 'halloumi', mayo: 'mayonnaise' };
const foodName = word => { const one = singular(word); return SAME_FOOD[one] || one; };

// Foods, flavours and dishes. One of these in a product's name, when the ingredient doesn't have it, means a
// mix or something made from the ingredient: "Kale & Baby Spinach", "Potato Wedges", "Strawberry Yoghurt".
const FOOD_WORDS = new Set(`
  kale rocket spinach lettuce cabbage carrot potato pumpkin corn pea bean beetroot broccoli cauliflower capsicum pepper
  tomato onion leek garlic ginger chili mushroom zucchini eggplant asparagus celery cucumber radish avocado olive lentil chickpea
  apple banana mango peach pear plum apricot berry strawberry blueberry raspberry blackberry cranberry cherry grape orange
  lemon lime pineapple passionfruit coconut fig date raisin sultana kiwi melon watermelon pomegranate
  basil parsley coriander mint dill rosemary thyme oregano herb cinnamon vanilla caramel chocolate cocoa coffee honey maple
  mustard wasabi teriyaki satay bbq barbecue sriracha tikka masala korma laksa pesto miso truffle
  almond cashew walnut pecan hazelnut macadamia pistachio peanut
  rice pasta noodle quinoa couscous oat barley bread tortilla flour cereal granola muesli popcorn
  chicken beef pork lamb turkey duck bacon ham salami chorizo sausage prawn salmon tuna egg tofu
  cheese ricotta feta parmesan mozzarella cheddar brie camembert halloumi bocconcini butter cream milk yogurt
  salad soup sauce paste puree relish chutney jam spread dip hummus mayonnaise aioli dressing gravy stock broth seasoning rub
  marinade marinated seasoned flavoured crumbed battered tempura glazed stuffed loaded smoked pickled pickle
  pie tart turnover strudel danish crumble bun pastry quiche frittata fritter rosti croquette samosa coleslaw pizza lasagne cannelloni ravioli agnolotti tortellini gnocchi gratin bake casserole curry stew risotto
  burger patty nugget schnitzel kiev tender finger bite meatball rissole kebab skewer roast fry wedge chip crisp mash puff
  sandwich wrap roll scroll croissant dumpling loaf cake cheesecake custard muffin biscuit cookie cracker flake bar lunette swirl
  jelly sorbet gelato lolly candy juice smoothie shake cordial drink beer ice oil vinegar powder kit mix medley
`.trim().split(/\s+/).flatMap(word => [foodName(word), foodName(`${word}s`)]));

/** Foods that go without saying: feta is a cheese, so "Feta Cheese" is still plain feta. */
const IMPLIED_FOODS = [
  [/cheddar|mozzarella|parmesan|fett?a|ricotta|brie|camembert|hall?oumi|bocconcini|gouda|edam|cottage/, 'cheese'],
  [/penne|spaghetti|fettuccine|macaroni|linguine|rigatoni|fusilli|spirals/, 'pasta'],
  [/sourdough|ciabatta|pita|bagel/, 'bread'],
  [/tortilla/, 'wrap'],
  [/wrap/, 'tortilla'],
  [/passata/, 'tomato'],
  [/milk/, 'cream'], // full cream milk
  [/muesli|granola|porridge/, 'oat'],
];

/** The foods and dishes named in a text, each once and in the singular. */
const foodsIn = text => new Set(plain(text).split(/[^a-z]+/).map(foodName).filter(word => FOOD_WORDS.has(word)));


// ============================================================================
// HELPERS (carried over from existing code, kept in sync)
// ============================================================================

/** "Jalapeño" → "jalapeno" */
const plain = (text) => String(text).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

const SPELLINGS = [['yogurt', 'yoghurt'], ['chili', 'chilli'], ['hummus', 'hommus'], ['feta', 'fetta'], ['halloumi', 'haloumi']];

/**
 * Finds a word whether it's written as one or many. The AI is asked for singular words, while shops
 * sell "Potatoes", "Blueberries" and "Bay Leaves".
 */
function wordPattern(word) {
  const w = plain(word).trim();
  const spelled = SPELLINGS.find(pair => pair.includes(w)) || [w];
  const forms = spelled.flatMap(one => {
    const all = [one, `${one}s`, `${one}es`];
    if (/[^aeiou]y$/.test(one)) all.push(one.replace(/y$/, 'ies'));
    if (/(?:[aeo]a|l|r)f$/.test(one)) all.push(one.replace(/f$/, 'ves'));
    // Given as many after all
    if (/ies$/.test(one)) all.push(one.replace(/ies$/, 'y'));
    if (/(?:o|sh|ch|x)es$/.test(one)) all.push(one.replace(/es$/, ''));
    if (/[aeo]aves$|[lr]ves$/.test(one)) all.push(one.replace(/ves$/, 'f'));
    if (/[^s]s$/.test(one)) all.push(one.replace(/s$/, ''));
    return all;
  });
  return new RegExp(`\\b(?:${forms.map(form => form.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})\\b`, 'i');
}

function passRequiredWords(title = '', required = []) {
  if (!required || required.length === 0) return true;
  const t = plain(title);
  return required.every(w => !w || wordPattern(w).test(t));
}

function passCategory(product = {}, allowed = []) {
  if (!allowed || allowed.length === 0 || !product.product_category) return true;
  const pc = (product.product_category || '').toLowerCase();
  return allowed.some(a => pc.includes(a.toLowerCase()));
}

function parseSize(sizeString) {
  if (typeof sizeString !== 'string') return null;
  const match = sizeString.toLowerCase().replace(/\s/g, '').match(/(\d+\.?\d*)\s*(g|kg|ml|l)/);
  if (!match) return null;
  const value = parseFloat(match[1]);
  let unit = match[2];
  let v = value;
  if (unit === 'kg') { v *= 1000; unit = 'g'; }
  else if (unit === 'l') { v *= 1000; unit = 'ml'; }
  return { value: v, unit };
}

const PANTRY_CATS = ['pantry', 'grains', 'canned', 'spreads', 'condiments', 'drinks'];

function sizeOk(productSizeParsed, targetSize, allowedCategories = []) {
  if (!productSizeParsed || !targetSize || !targetSize.value || !targetSize.unit) return true;
  if (productSizeParsed.unit !== targetSize.unit) return false;
  const isPantry = PANTRY_CATS.some(c => allowedCategories.some(ac => ac.toLowerCase() === c));
  const maxMul = isPantry ? 3.0 : 2.0;
  const lo = targetSize.value * 0.5;
  const hi = targetSize.value * maxMul;
  return productSizeParsed.value >= lo && productSizeParsed.value <= hi;
}

const DEFAULT_BANNED = [
  'cigarette', 'capsule', 'deodorant', 'cat food', 'dog food',
  'non-food', 'supplement', 'vitamin', 'tobacco', 'vape', 'roll-on',
  'binder', 'folder', 'stationery', 'lighter', 'shampoo', 'conditioner',
  'soap', 'lotion', 'cleaner', 'spray', 'polish', 'air freshener',
  'mouthwash', 'toothpaste', 'floss', 'nappy', 'nappies',
  'dishwashing', 'laundry', 'bleach', 'detergent', 'insect',
];

// These also turn up inside food names ("petite peas", "Birds Eye"), so they only count as whole words
const BANNED_WHOLE_WORDS = ['pet', 'pet food', 'toy', 'gum', 'bird seed', 'birdseed', 'bird food', 'wild bird'];

// ============================================================================
// EXPORTS
// ============================================================================

module.exports = {
  runEnhancedChecklist,
  chooseProduct,
  passRequiredWords,
  passCategory,
  parseSize,
  sizeOk,
  DEFAULT_BANNED,
};