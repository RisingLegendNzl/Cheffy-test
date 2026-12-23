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
 *
 * Version: 1.0.0
 */

'use strict';

const { isPreparedProduct, isWholeFood } = require('./ingredient-query-cleaner');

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
 * @returns {{ pass: boolean, score: number }}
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

  // 6. Size check (skip for produce/fruit/veg)
  const isProduceOrFruit = allowedCategories.some(c => ['fruit', 'produce', 'veg'].includes(c));
  if (!isProduceOrFruit) {
    const productSizeParsed = parseSize(product.product_size);
    if (!sizeOk(productSizeParsed, targetSize, allowedCategories)) {
      log(`${prefix}: FAIL (Size mismatch)`, 'DEBUG', 'CHECKLIST');
      return { pass: false, score: 0 };
    }
  }

  // ── GRADUATED SCORING (all hard checks passed) ─────────────────

  let score = 0.65; // Base pass score

  // Bonus: token overlap — how many ingredient words appear in product name?
  const cleanName = (_cleanName || originalIngredient || '').toLowerCase().replace(/_/g, ' ');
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
    score += 0.15 * (tokenHits / ingredientTokens.length);
  }

  // Bonus: simpler product name = more likely the base product
  const idealWordCount = ingredientTokens.length + 2; // +brand +variant
  const extraWords = Math.max(0, productTokens.length - idealWordCount);
  score += 0.10 * Math.max(0, 1 - extraWords * 0.12);

  // Bonus: product name starts with store name + ingredient (exact prefix match)
  const storePrefixed = productNameLower.startsWith(cleanName) ||
    productNameLower.replace(/^(woolworths|coles)\s+/, '').startsWith(cleanName);
  if (storePrefixed) score += 0.10;

  score = Math.min(1.0, Math.max(0, score));

  log(`${prefix}: PASS (score=${score.toFixed(3)})`, 'DEBUG', 'CHECKLIST');
  return { pass: true, score };
}


// ============================================================================
// HELPERS (carried over from existing code, kept in sync)
// ============================================================================

/** "Jalapeño" → "jalapeno" */
const plain = (text) => String(text).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

const SPELLINGS = [['yogurt', 'yoghurt'], ['chili', 'chilli'], ['hummus', 'hommus']];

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
  passRequiredWords,
  passCategory,
  parseSize,
  sizeOk,
  DEFAULT_BANNED,
};