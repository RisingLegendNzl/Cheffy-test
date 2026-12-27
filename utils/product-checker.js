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
 * The words to look for come from utils/search-terms.js, or from an AI in api/plan/day.js.
 *
 * Version: 1.0.0
 */

'use strict';

const { isPreparedProduct, isWholeFood, localName } = require('./ingredient-query-cleaner');
const { isLookalike } = require('./loose-produce');
const { usableGrams } = require('./pack-weight');

// ============================================================================
// SCORING
// ============================================================================

/**
 * Enhanced product checklist with graduated scoring.
 * Signature and return type are identical to the existing runSmarterChecklist.
 *
 * @param {object} product - Store API product { product_name, product_category, product_size, ... }
 * @param {object} ingredientData - { originalIngredient, requiredWords, negativeKeywords, targetSize, allowedCategories, _cleanName?, _isWholeFood?, _fine? }
 * @param {function} log - Logger
 * @param {object} [ctx] - Extra context: { bannedKeywords, pantryCategories }
 * @returns {{ pass: boolean, score: number, reason?: string, plain?: boolean }} reason: why it failed. plain: a pass whose name has no other food or dish in it
 */
function runEnhancedChecklist(product, ingredientData, log, ctx = {}) {
  let productNameLower = (product.product_name || '').toLowerCase();
  if (!productNameLower) return { pass: false, score: 0 };

  if (!ingredientData || !ingredientData.originalIngredient) {
    log(`Checklist: Invalid ingredientData for "${product.product_name}"`, 'ERROR', 'CHECKLIST');
    return { pass: false, score: 0 };
  }

  const {
    originalIngredient,
    requiredWords = [],
    targetSize,
    allowedCategories = [],
  } = ingredientData;
  const rules = rulesFor(ingredientData), canned = CANNED.test(originalIngredient);
  // Most cans say "Chick Peas". As two words they'd be behind the dried chickpeas.
  if (canned) productNameLower = productNameLower.replace(/\bchick[- ](?=peas?\b)/g, 'chick');
  const named = sameWords(productNameLower);

  const prefix = `Checklist [${originalIngredient}] → "${product.product_name}"`;
  const fail = (reason) => {
    log(`${prefix}: FAIL (${reason})`, 'DEBUG', 'CHECKLIST');
    return { pass: false, score: 0, reason };
  };
  const bannedKeywords = ctx.bannedKeywords || DEFAULT_BANNED;

  // ── HARD FAILS (score = 0) ──────────────────────────────────────

  // 1. Global banned
  const ownName = originalIngredient.toLowerCase(); // a word from it is fine: "olive oil spray" can be a spray
  const saidOnPack = productNameLower.replace(/\bocean spray\b/g, ''); // a brand of cranberries
  const banned = bannedKeywords.find(kw => saidOnPack.includes(kw) && !ownName.includes(kw))
    || BANNED_WHOLE_WORDS.find(kw => wordPattern(kw).test(productNameLower) && !ownName.includes(kw));
  if (banned) {
    return fail(`not food: "${banned}"`);
  }

  // 2. Negative keywords, as whole words: "butter" is no reason to turn down "Buttery Crackers"
  const neg = rules.negative?.exec(named)?.[0];
  if (neg) {
    return fail(`says "${neg}"`);
  }

  // 3. Required words
  const missing = rules.required.findIndex(word => !word.test(named));
  if (missing >= 0) {
    return fail(`doesn't say "${[requiredWords.filter(Boolean)[missing]].flat().join('" or "')}"`);
  }

  // 4. Category
  if (!passCategory(product)) {
    return fail(`in the "${product.product_category}" aisle`);
  }

  // 5. ★ NEW — Prepared-product check for whole-food ingredients
  if (rules.wholeFood && isPreparedProduct(productNameLower)) {
    return fail('ready-made');
  }

  // 6. Seeds, sunscreen or soft drink for a fruit or veg
  if (isLookalike(product, originalIngredient)) {
    return fail('not the fruit or veg itself');
  }

  // 7. A bag of dried ones for something that's canned. The name doesn't say, but no can is that large.
  if (canned && !/\d\s*x\s*\d/i.test(product.product_size || '') && parseSize(product.product_size)?.value > LARGEST_CAN) {
    return fail(`too large for a can: ${product.product_size}`);
  }

  // 8. And a can for something that's dry: 100 g of dry lentils makes 240 g of cooked ones. Red and split ones are never in a can.
  if (!canned && DRY_PULSE.test(originalIngredient) && !NEVER_IN_CANS.test(originalIngredient) && !SAYS_DRY.test(productNameLower) && (IN_A_CAN.test(productNameLower) || isCanSize(parseSize(product.product_size)))) {
    return fail(`a can: ${product.product_size}`);
  }

  // 9. Red and split lentils cook to a puree, and brown and green ones stay whole
  if (WHOLE_LENTILS.test(originalIngredient) ? PUREED.test(productNameLower) : RED_LENTILS.test(originalIngredient) && !PUREED.test(productNameLower)) {
    return fail('another kind of lentil');
  }

  // 10. Fresh leaves or a whole broccoli for something from the freezer
  if (/\bfrozen\b/i.test(originalIngredient) && !/\bfrozen\b/.test(productNameLower) && (FRESH.test(productNameLower) || LOOSE_SIZE.test(product.product_size || ''))) {
    return fail('fresh, not frozen');
  }

  // 11. Low carb or gluten free bread, pasta and wraps are another food by their numbers, and dearer. Only for who asks for them.
  if (OF_WHEAT.test(originalIngredient) && !NO_WHEAT.test(originalIngredient)) {
    const special = SPECIAL_FLOUR.find(kind => kind.test(productNameLower) && !kind.test(originalIngredient));
    if (special) return fail(`says "${special.exec(productNameLower)[0]}"`);
  }

  // 12. Dried herbs in a jar for a bunch of fresh ones, or the other way around. The jar only says "Coriander Leaves", but no bunch is that small.
  if (HERB.test(originalIngredient)) {
    const inBunch = IN_A_BUNCH.test(productNameLower) || LOOSE_SIZE.test(product.product_size || ''), isTiny = parseSize(product.product_size)?.value <= SMALLEST_BUNCH;
    if (DRIED_HERB.test(originalIngredient) || ingredientData._kind === 'spice') {
      if (inBunch && !/\bfresh\b/i.test(originalIngredient)) return fail('fresh, not dried');
    } else if (SAYS_DRIED.test(productNameLower) || (isTiny && !inBunch)) return fail('dried, not fresh');
  }

  // 13. A tin of vegetables for fresh ones. What's in between a small and a large tin is no size for anything fresh.
  if (!canned && ALSO_IN_TINS.test(originalIngredient) && !/\b(?:frozen|cooked)\b/i.test(originalIngredient) && !NOT_IN_A_TIN.test(productNameLower) && (IN_A_TIN.test(productNameLower) || isTinSize(parseSize(product.product_size)))) {
    return fail(`a tin: ${product.product_size}`);
  }

  // 14. Size check (skip for produce/fruit/veg)
  const isProduceOrFruit = allowedCategories.some(c => ['fruit', 'produce', 'veg'].includes(c));
  if (!isProduceOrFruit) {
    const productSizeParsed = parseSize(product.product_size);
    if (!sizeOk(productSizeParsed, targetSize, allowedCategories)) {
      return fail(`wrong size: ${product.product_size}`);
    }
  }

  // ── GRADUATED SCORING (all hard checks passed) ─────────────────

  let score = 0.45; // Base pass score

  // Token overlap — how many ingredient words appear in product name? Weighs enough that tinned "Pink
  // Salmon" stays behind "Salmon Fillets" when fillets are what's needed.
  if (rules.tokens.length > 0) {
    score += 0.35 * (rules.tokens.filter(word => word.test(named)).length / rules.tokens.length);
  }

  // Bonus: simpler product name = more likely the base product. "Washed" and the like make it longer, but not another product.
  const more = named.split(/\s+/).filter(word => !rules.words.has(singular(word)) && !USUAL_WORDS.has(singular(word)));
  const extraWords = Math.max(0, more.length - 2); // the brand, and a variant
  score += 0.10 * Math.max(0, 1 - extraWords * 0.12);

  // Plain products first: every other food or dish in the name counts against it. One is enough to put a
  // mix behind the plain product, however cheap it is (see chooseProduct).
  const others = [...foodsIn(productNameLower)].filter(food => !rules.ownFoods.has(food));
  if (others.length > 0) score -= Math.min(0.40, 0.10 + 0.10 * others.length);
  // A word that says nothing usual about a food or its pack may mean something made from it: "Honey Poppas"
  const odd = oddWords(productNameLower, product.product_brand, rules);
  if (odd.length > 0) score -= 0.11;

  // Bonus: product name starts with store name + ingredient (exact prefix match)
  const storePrefixed = named.startsWith(rules.cleanName) ||
    named.replace(/^(woolworths|coles(?: i'm perfect)?|the odd bunch)\s+/, '').startsWith(rules.cleanName);
  if (storePrefixed && others.length === 0) score += 0.10;

  score = Math.min(1.0, Math.max(0, score));

  log(`${prefix}: PASS (score=${score.toFixed(3)}${others.length > 0 ? `, also names ${others.join(', ')}` : ''}${odd.length > 0 ? `, odd words ${odd.join(', ')}` : ''})`, 'DEBUG', 'CHECKLIST');
  return { pass: true, score, plain: others.length === 0 };
}


/** What to look for in a product's name, worked out once per ingredient. */
const RULES = new WeakMap();
function rulesFor(ingredient) {
  if (RULES.has(ingredient)) return RULES.get(ingredient);
  const { originalIngredient, requiredWords, negativeKeywords, _cleanName, _isWholeFood, _fine } = ingredient;
  const cleanName = sameWords(localName((_cleanName || originalIngredient || '').toLowerCase().replace(/_/g, ' ')));
  const ownFoods = foodsIn([originalIngredient, cleanName, ...(requiredWords || []).flat(), ...(_fine || [])].join(' '));
  for (const [word, implied] of IMPLIED_FOODS) if (word.test(cleanName)) ownFoods.add(implied);
  const negative = (negativeKeywords || []).filter(Boolean).map(sameWords);
  const said = [originalIngredient, cleanName, ...(requiredWords || []).flat(), ...(_fine || [])].join(' ');
  const rules = {
    cleanName,
    ownFoods,
    words: new Set(plain(said).split(/[^a-z']+/).map(singular)),
    required: (requiredWords || []).filter(Boolean).map(word => anyWord([word].flat().map(sameWords))),
    negative: negative.length > 0 ? anyWord(negative) : null,
    tokens: cleanName.split(/\s+/).filter(word => word.length > 2).map(wordPattern),
    wholeFood: _isWholeFood ?? isWholeFood(_cleanName || originalIngredient),
  };
  RULES.set(ingredient, rules);
  return rules;
}


/**
 * Picks the product to buy: the cheapest way to get the amount the plan needs, among the closest matches.
 * For much the same money it's the better value pack, so 1kg at $4.20 beats 500g at $4.00.
 *
 * @param {object[]} products - Products that passed, each with _matchScore, unit_price_per_100, and pack_grams if sold loose
 * @param {number} needed - Grams the plan needs
 * @param {string} [food] - What the plan calls it
 */
function chooseProduct(products, needed, food) {
  const score = p => p._matchScore ?? 0;
  const best = Math.max(...products.map(score));
  const close = products.filter(p => best - score(p) <= 0.1 + 1e-9);
  const cost = p => costToBuy(p, needed, food);
  const least = Math.min(...close.map(cost));
  const worthIt = needed > 0 && Number.isFinite(least) ? close.filter(p => cost(p) <= least * 1.1 + 1e-9) : close;
  const value = p => (p.unit_price_per_100 ?? Infinity) * (p.deal && packsToBuy(p, needed, food) >= p.deal.buy ? p.deal.for / p.deal.buy / p.price : 1);
  return worthIt.reduce((chosen, p) => (value(p) < value(chosen) ? p : chosen));
}

// The app counts packs and what they cost the same way: see getUnitsToBuy and costOf in web/src/helpers/packs.js

/** What a number of packs costs. With enough for its deal, every one of them has the deal's price. */
const costOf = ({ price, deal }, units) => (deal && units >= deal.buy ? Math.round(units * deal.for / deal.buy * 100) / 100 : (price || Infinity) * units);

/** Enough packs or pieces for an amount, or as many as a deal takes when that's cheaper: "3 for $5" instead of two at $3. */
function packsToBuy(product, needed, food) {
  const grams = product.pack_grams || parseSize(product.size)?.value;
  const units = Math.max(1, grams ? Math.ceil((needed || 0) / usableGrams(product, grams, food) - (product.size === 'each' ? 0.25 : 0.01)) : 1);
  return units < product.deal?.buy && product.deal.for < costOf(product, units) ? product.deal.buy : units;
}

/** What enough of a product costs. */
const costToBuy = (product, needed, food) => costOf(product, packsToBuy(product, needed, food));


// ============================================================================
// OTHER FOODS
// ============================================================================

const singular = word => word
  .replace(/ies$/, 'y').replace(/(o|sh|ch|x)es$/, '$1').replace(/([^s])s$/, '$1');

// Two spellings of a food. Without their last s, the way singular() leaves them.
const SAME_FOOD = { yoghurt: 'yogurt', chilli: 'chili', hommu: 'hummu', fetta: 'feta', haloumi: 'halloumi', mayo: 'mayonnaise' };
const foodName = word => { const one = singular(word); return SAME_FOOD[one] || one; };

// Foods, flavours and dishes. One of these in a product's name, when the ingredient doesn't have it, means a
// mix or something made from the ingredient: "Kale & Baby Spinach", "Potato Wedges", "Strawberry Yoghurt".
const FOOD_WORDS = new Set(`
  kale rocket spinach lettuce cabbage carrot potato pumpkin corn pea bean beetroot broccoli cauliflower capsicum pepper
  tomato onion leek garlic ginger chili mushroom zucchini eggplant asparagus celery cucumber radish avocado olive lentil chickpea
  apple banana mango peach pear plum apricot berry strawberry blueberry raspberry blackberry cranberry cherry grape orange
  lemon lime pineapple passionfruit coconut fig date raisin sultana kiwi melon watermelon pomegranate
  basil parsley coriander mint dill rosemary thyme oregano herb cinnamon vanilla caramel chocolate cocoa coffee honey maple
  mustard soy wasabi teriyaki satay bbq barbecue sriracha tikka masala korma laksa pesto miso truffle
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

// Said about a food, how it's cut, what kind it is or how it's packed, without making it something else
const USUAL_WORDS = new Set(`
  the and with without of in on to from for by no not only our your or
  pack prepacked packet bag box tub tray jar bottle can tin tinned canned carton punnet bunch block slice sliced piece portion each loose
  bulk family value twin multipack single serve size sized small medium large extra jumbo mini baby big giant pouch pail squeeze squeezy
  head clove bulb stalk stem spear floret kernel half halves quarter whole cut pre ready cook cooked eat prep go heat set pot
  fresh natural pure organic premium quality classic original traditional essential essentials everyday simply select selected finest best special authentic homestyle real plain
  australian australia aussie tasmanian zealand italian italy spanish mediterranean french dutch english lebanese turkish continental european asian atlantic pacific
  imported local farm farmer market garden country range style type variety blend mixed assorted combo
  free caged cage barn laid rspca approved halal gluten lactose dairy wheat fat sugar salt sodium carb cholesterol low lower lite light reduced less added
  unsweetened sweetened unsalted salted high fibre fiber protein omega calcium vitamin iron vegan vegetarian plant based lean full skim
  raw dried frozen chilled washed unwashed brushed peeled trimmed diced chopped shredded grated crushed ground minced pressed cold virgin refined
  roasted roasting toasted smooth crunchy creamy buttery thick thin chunky chunk soft hard firm tender mellow mild strong strength quick instant cooking
  boneless skinless bone skin fillet steak breast thigh rasher leaf leaves blanched slivered flaked rolled pearl pearled
  white brown red green yellow black golden gold pink purple coloured rainbow
  cavendish hass shepard lady royal gala fuji granny smith jazz navel valencia truss vine ripened roma gourmet cocktail medley snacking
  iceberg cos oakleaf mesclun butternut kent desiree kipfler creme royale telegraph hydroponic swiss portobello cup button flat field odd
  wholemeal wholegrain multigrain grain seeded long short rigate fine loaf sandwich toast
  yellowfin skipjack sea flavour spread sprig pail
  hormone grass fed greenhouse thawed regular elite unflavoured tri colour carisma kestrel spud mashing
  i'm perfect imperfect wellness road graze
`.trim().split(/\s+/).map(singular));

// "Snap Frozen" and "Dry Roasted". On its own, "snap" is a kind of pea.
const HOW_IT_WAS = /\bsnap(?=[- ]frozen\b)|\bdry(?=[- ]roasted\b)/g;

/** Words in a product's name that aren't usual, its brand, or about the ingredient. */
function oddWords(name, brand, rules) {
  const known = new Set(plain(brand || '').split(/[^a-z']+/));
  return plain(name).replace(HOW_IT_WAS, '').split(/[^a-z']+/).filter(word => word.length > 2 && !known.has(word) && !USUAL_WORDS.has(singular(word))
    && !FOOD_WORDS.has(foodName(word)) && !rules.words.has(singular(word)));
}

/** The foods and dishes named in a text, each once and in the singular. */
const foodsIn = text => new Set(plain(text).split(/[^a-z]+/).map(foodName).filter(word => FOOD_WORDS.has(word)));


// ============================================================================
// HELPERS (carried over from existing code, kept in sync)
// ============================================================================

/** "Jalapeño" → "jalapeno" */
const plain = (text) => String(text).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

// One word for what shops say in several ways, so "low fat milk" finds "Lite Milk"
const SAME_MEANING = [
  [/\b(?:9\d ?% fat[- ]free|(?:low|lower|reduced)[- ]fat|lite|semi[- ]skimmed)\b/g, 'light'],
  [/\b(?:skimmed|skinny|no[- ]fat|non[- ]?fat|fat[- ]free|0 ?% fat)\b/g, 'skim'],
  [/\b(?:salt[- ]reduced|(?:reduced|less|low|lower)[- ](?:salt|sodium))\b/g, 'saltreduced'],
  [/\b(?:no|without) added sugar\b/g, 'sugarfree'],
  [/\bsugar[- ]free\b/g, 'sugarfree'],
  [/\b(?:whole ?wheat|whole[- ]?grain|multigrain)\b/g, 'wholemeal'],
  [/\bgrated\b/g, 'shredded'],
  [/\bcous[- ]cous\b/g, 'couscous'],
  [/\b(?:pepitas?(?: pumpkin (?:seeds?|kernels?))?|pumpkin kernels?)\b/g, 'pumpkin seeds'],
  [/\bloaf\b/g, 'bread'],
  [/\btasty(?= (?:shredded |light )?cheese\b)/g, 'cheddar'], // what cheddar is called here
  [/\b(?:long|medium|short)[- ]grain rice\b/g, 'white rice'], // it says so when it's brown
];
const sameWords = (text) => SAME_MEANING.reduce((name, [said, meant]) => name.replace(said, meant), plain(text));

const SPELLINGS = [['yogurt', 'yoghurt'], ['chili', 'chilli'], ['hummus', 'hommus'], ['feta', 'fetta'], ['halloumi', 'haloumi']];

/**
 * Finds a word whether it's written as one or many. The AI is asked for singular words, while shops
 * sell "Potatoes", "Blueberries" and "Bay Leaves".
 */
const wordPattern = word => anyWord([word]);

/** Finds any one of the words. */
function anyWord(words) {
  return new RegExp(`(?<![a-z0-9])(?:${words.flatMap(formsOf).map(form => form.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})(?![a-z0-9])`, 'i');
}

function formsOf(word) {
  const w = plain(word).trim();
  const spelled = SPELLINGS.find(pair => pair.includes(w)) || [w];
  return spelled.flatMap(one => {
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
}

function passRequiredWords(title = '', required = []) {
  if (!required || required.length === 0) return true;
  const t = sameWords(title);
  return required.every(w => !w || anyWord([w].flat().map(sameWords)).test(t));
}

// Shops name their aisles differently, so an aisle only counts against a product when nothing in it is food
const NOT_FOOD = /\b(?:household|homewares?|cleaning|laundry|pets?|pet care|beauty|cosmetics|personal care|toiletries|health (?:&|and) beauty|hair ?care|skin ?care|stationery|clothing|toys?|garden(?:ing)?|hardware|electronics|tobacco|baby)\b/i;

function passCategory(product = {}) {
  return !NOT_FOOD.test(product.product_category || '');
}

/** The weight or volume of a pack: "1.5kg", "4 x 250mL", "250mL x 24 pack". Counted the same way in web/src/helpers/packs.js. */
function parseSize(sizeString) {
  if (typeof sizeString !== 'string') return null;
  const match = /(?:(\d+)\s*x\s*)?(\d+(?:\.\d+)?)\s*(kg|g|ml|l)\b(?:\s*x\s*(\d+))?/i.exec(sizeString);
  if (!match) return null;
  const unit = match[3].toLowerCase();
  const value = Number(match[1] || 1) * Number(match[2]) * Number(match[4] || 1) * (unit === 'kg' || unit === 'l' ? 1000 : 1);
  return { value, unit: unit === 'kg' || unit === 'g' ? 'g' : 'ml' };
}

/** Price per 100g or 100ml, or the price itself for a size without a weight ("each"). */
function unitPrice(price, size) {
  const amount = parseSize(size)?.value;
  return price > 0 && amount > 0 ? price / amount * 100 : price;
}

const CANNED = /\b(?:canned|tinned)\b/i, LARGEST_CAN = 900; // g or ml
const DRY_PULSE = /\b(?:lentils?|chick ?peas?|(?:kidney|black|cannellini|butter|borlotti|pinto|navy|haricot|white|broad) beans?)\b/i, NEVER_IN_CANS = /\b(?:red|split)\b/i, SAYS_DRY = /\b(?:dry|dried|split|soup mix)\b/;
const WHOLE_LENTILS = /\b(?:brown|green|french|puy|black|beluga|whole)\b.*\blentils?\b/i, RED_LENTILS = /\b(?:red|split)\b.*\blentils?\b/i, PUREED = /\b(?:red|split)\b/;
const IN_A_CAN = /\b(?:cans?|canned|tins?|tinned|drained|brine|spring ?water|in water|no added salt|salt reduced|ready to eat|microwave|cooked|steamed|pouch)\b/;
/** Bags of dry ones are 250, 375 or 500 g and up. What's in between, or less, is a can. */
const isCanSize = (size) => size?.value > 0 && ((size.value > 378 && size.value < 445) || (size.value < 340 && Math.abs(size.value - 250) > 5));
const OF_WHEAT = /\b(?:bread|toast|rolls?|buns?|wraps?|tortillas?|pitas?|naan|bagels?|crumpets?|pasta|spaghetti|penne|macaroni|fettuccine|linguine|rigatoni|fusilli|spirals|farfalle|lasagne|noodles?|couscous|breadcrumbs)\b/i;
const NO_WHEAT = /\b(?:rice|corn|lentils?|chickpeas?|pulse|beans?|buckwheat|glass|mung|potato|cauliflower|konjac)\b/i;
const SPECIAL_FLOUR = [/\b(?:low(?:er)?|less|reduced)[- ]carb(?:ohydrates?|s)?\b/i, /\bketo\w*\b/i, /\b(?:gluten|grain|wheat)[- ]free\b/i, /\bkonjac\b/i];
const HERB = /\b(?:basil|parsley|coriander|cilantro|mint|dill|thyme|rosemary|oregano|sage|chives?|tarragon|marjoram)\b/i, DRIED_HERB = /\b(?:dried|ground|flakes|seeds?|powder|mixed)\b/i, SMALLEST_BUNCH = 20; // g
const IN_A_BUNCH = /\b(?:fresh|bunch|punnet|living|potted|sprigs?|clamshell)\b/, SAYS_DRIED = /\b(?:dried|flakes|rubbed|ground|seeds?|granules|paste|squeeze)\b/;
const ALSO_IN_TINS = /\b(?:green beans?|carrots?|beetroots?|asparagus|potato(?:es)?|peas)\b/i, IN_A_TIN = /\b(?:cans?|canned|tins?|tinned|brine|drained|edgell|golden circle|spc)\b/, NOT_IN_A_TIN = /\b(?:frozen|fresh|prepacked|bunch|bag|loose|microwave|steam\w*)\b/;
const isTinSize = (size) => size?.unit === 'g' && ((size.value > 378 && size.value < 445) || (size.value >= 335 && size.value <= 345) || size.value === 825);
const FRESH = /\b(?:fresh|baby leaf|bunch|salad|punnet|loose|prepacked)\b/, LOOSE_SIZE = /^\s*(?:each|bunch|loose|per (?:kg|100 ?g))\b/i;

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
  packsToBuy,
  costOf,
  passRequiredWords,
  passCategory,
  parseSize,
  unitPrice,
  sizeOk,
  foodName,
  sameWords,
  IMPLIED_FOODS,
  DEFAULT_BANNED,
};