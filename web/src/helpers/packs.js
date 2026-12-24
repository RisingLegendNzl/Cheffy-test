// web/src/helpers/packs.js
// Pack sizes, how many packs or pieces cover the amount a plan needs, and what they cost with the shop's deals.

const sizeOf = (product) => product?.size || product?.product_size || '';

/**
 * Reads a pack size: "1.5kg" → { amount: 1500, unit: 'g' }, "4 x 250mL" or "250mL x 4 pack" → { amount: 1000, unit: 'ml' }.
 * Null when the size has no weight or volume ("each", "12 pack"). The server counts the same way: see parseSize in utils/product-checker.js.
 */
export function parsePackSize(size) {
  const match = /(?:(\d+)\s*x\s*)?(\d+(?:\.\d+)?)\s*(kg|g|ml|l)\b(?:\s*x\s*(\d+))?/i.exec(size || '');
  if (!match) return null;
  const unit = match[3].toLowerCase();
  const amount = Number(match[1] || 1) * Number(match[2]) * Number(match[4] || 1) * (unit === 'kg' || unit === 'l' ? 1000 : 1);
  return amount > 0 ? { amount, unit: unit === 'kg' || unit === 'g' ? 'g' : 'ml' } : null;
}

/** True for what's sold one at a time, like a banana or a bunch of spring onions. */
export const isSingle = (product) => /^(1\s*)?(each|ea|bunch)$/i.test(sizeOf(product).trim());

/** A product's price, or null. Older plans have other names for it. */
export function priceOf(product) {
  const price = parseFloat(product?.price ?? product?.current_price ?? product?.product_price);
  return price >= 0 ? price : null;
}

/**
 * What a number of packs costs. A product can have a deal: { buy: 2, for: 7 } is "2 for $7". With that many, every one of them
 * has the deal's price, so three are $10.50. The server counts the same way: see costOf in utils/product-checker.js.
 * @param {number} [counted] - How many count towards the deal, when there's more than one product in it
 */
export function costOf(product, units, counted = units) {
  const price = priceOf(product), deal = product?.deal;
  if (price === null) return null;
  return deal && counted >= deal.buy ? Math.round(units * deal.for / deal.buy * 100) / 100 : price * units;
}

/** What a whole pack weighs, or null. */
const gramsIn = (product) => product?.pack_grams || parsePackSize(sizeOf(product))?.amount || null; // pack_grams: see utils/loose-produce.js

// How much of a pack ends up in a meal. The server counts the same way: see utils/pack-weight.js
const SHELL = 0.11; // of an egg's weight
const NOT_EGGS = /\b(?:whites?|yolks?|noodles?|mayo\w*|liquid|boiled|chocolate|easter|pasta|salad|scotch|replacer|custard|tarts?|powder)\b/i;
const DRAINED = 0.6; // of a can of beans, when its label doesn't say
// ml of stock from a gram of cubes or powder, and from one of the jelly in a stock pot: see utils/stock.js
const MAKES = 50, POT = 18, TO_MAKE_STOCK = /\b(?:stock|broth|bouillon)s?\W+(?:ultra)?(?:cubes?|powders?|granules|pots?|concentrate|sachets?)\b/i;

/**
 * Grams of one egg from a carton, or null for anything else.
 * @param {object} product
 * @param {number|null} grams - What the carton weighs
 */
export function eggWeight(product, grams = gramsIn(product)) {
  const name = product?.name || product?.product_name || '', size = sizeOf(product);
  const text = `${name} ${size}`, count = /\bdozen\b/i.test(text) ? 12 : Number(/\b(\d+)\s*(?:pack|pk|eggs?)\b/i.exec(text)?.[1] || 0);
  if (!/\beggs?\b/i.test(name) || NOT_EGGS.test(name) || !(grams > 0) || !(count >= 4)) return null;
  const each = grams * (1 - SHELL) / count;
  return each >= 30 && each <= 80 ? each : null;
}

/** ml of stock from a gram of a product, or null when it isn't something to make stock with. food: what the plan calls it. */
function stockFrom(product, food) {
  if (!/\b(?:stock|broth|bouillon)\b/i.test(food || '') || TO_MAKE_STOCK.test(food) || !/\d\s*k?g\b/i.test(sizeOf(product))) return null;
  return /\bpots?\b/i.test(product?.name || product?.product_name || '') ? POT : MAKES;
}

/** Grams that can be used from a pack, or ml of stock. food: what the plan calls it. */
export function usableGrams(product, grams, food) {
  if (eggWeight(product, grams)) return grams * (1 - SHELL);
  const makes = stockFrom(product, food);
  if (makes) return grams * makes;
  const { serving = '', servings = 0 } = product.label || {}, canned = /\b(?:canned|tinned|drained)\b/i.test(food || '');
  const held = servings * Number(/(\d+(?:\.\d+)?)\s*g\b/i.exec(serving)?.[1] || 0);
  if ((canned || /\bdrained\b/i.test(serving)) && held >= 0.4 * grams && held <= 0.85 * grams) return held;
  if (canned && !product.label && /\b(?:chick ?peas?|beans?|lentils?)\b/i.test(food) && !/\b(?:baked|refried)\b/i.test(food)) return grams * DRAINED;
  return grams;
}

/** How much of a product the plan needs, and how much one pack or piece has. holds is null when the weight isn't known. */
function amountsOf(result, product) {
  const pack = gramsIn(product), each = result?.eggGrams && eggWeight(product, pack);
  // Eggs are counted: 12 small ones will do where the plan went by 12 large ones
  const needed = (result?.totalGramsRequired || 0) * (each ? each / result.eggGrams : 1);
  return { needed, holds: pack && usableGrams(product, pack, result?.originalIngredient) };
}

/** Packs or pieces that cover the amount needed. g and ml are treated as equal. 1 when the weight isn't known. */
function enoughOf(result, product) {
  const { needed, holds } = amountsOf(result, product);
  // What a piece weighs is an estimate, so up to a quarter of one short is near enough
  return holds ? Math.max(1, Math.ceil(Math.round(needed) / holds - (isSingle(product) ? 0.25 : 0.01))) : 1;
}

/** True when the price at the till depends on what it weighs. */
const isByWeight = (product) => Boolean(product?.by_weight) || /^approx|\d\s*k?g\s*(?:-|–|to)\s*\d/i.test(sizeOf(product).trim());

/** Packs or pieces to buy: the shopper's own choice if they set one, otherwise enough, or as many as a deal takes when that's cheaper. */
export function getUnitsToBuy(result, product) {
  if (result?.userQuantity) return result.userQuantity;
  const units = enoughOf(result, product);
  return units < product?.deal?.buy && product.deal.for < costOf(product, units) ? product.deal.buy : units;
}

/** The product picked for a food: the shopper's or Cheffy's choice, or else the first one. */
export function chosenProduct(result) {
  const products = result?.allProducts || result?.products || [];
  return (result?.currentSelectionURL && products.find((product) => product?.url === result.currentSelectionURL)) || products[result?.selectedIndex ?? 0] || products[0] || null;
}

/**
 * The whole shopping list with its prices. Every price in the app comes from here, so they always add up.
 * Deals count by themselves, as soon as there's enough for them. "Any 2 for $7" also counts across products: `any` is the same
 * for all that belong to it.
 * @param {object} results - The plan's foods
 * @returns {{ lines: object, total: number, saved: number, eaten: number, guessed: number }} lines, by the food's key: { product,
 *   units, enough, cost, saved, applied, counted, others, left, isGuess, atHome }. enough: units that cover what's needed. saved:
 *   what the deal takes off. applied: whether there are enough for the deal. counted: how many there are, and others: which other
 *   foods those are from. left: how much of the packs the plan doesn't use. isGuess: the price is an estimate.
 *   eaten: what the part of the packs costs that the plan uses. guessed: how much of the total is an estimate.
 */
export function priceList(results) {
  const lines = {}, deals = {};
  for (const [key, result] of Object.entries(results || {})) {
    // The shop didn't say what it costs: then it's what that usually is
    const found = chosenProduct(result), product = found || result?.estimate || null, units = product ? getUnitsToBuy(result, product) : 0;
    lines[key] = { product, units, enough: product ? enoughOf(result, product) : 0, applied: false, counted: units, others: [], isGuess: Boolean(product) && (!found || isByWeight(found)), atHome: Boolean(result?.atHome) };
    const deal = product?.deal && (product.deal.any || product.url);
    if (deal) (deals[deal] = deals[deal] || []).push(key);
  }
  for (const keys of Object.values(deals)) {
    const { buy } = lines[keys[0]].product.deal, least = (key) => results[key].userQuantity || lines[key].enough;
    const count = (of) => keys.reduce((sum, key) => sum + of(key), 0);
    if (count(least) >= buy) keys.forEach((key) => { lines[key].units = least(key); }); // enough together, so no extra packs for the deal
    const counted = count((key) => lines[key].units);
    for (const key of keys) Object.assign(lines[key], { counted, applied: counted >= buy, others: keys.filter((other) => other !== key) });
  }
  let total = 0, saved = 0, eaten = 0, guessed = 0;
  for (const [key, line] of Object.entries(lines)) {
    line.cost = line.product ? costOf(line.product, line.units, line.counted) : line.atHome ? 0 : null;
    const { needed, holds } = line.product ? amountsOf(results[key], line.product) : {};
    line.left = holds ? Math.max(0, Math.round(line.units * holds - needed)) : null;
    eaten += (line.cost || 0) * (holds ? Math.min(1, needed / (line.units * holds)) : 1);
    guessed += line.isGuess ? line.cost || 0 : 0;
    line.saved = line.cost === null ? 0 : Math.max(0, Math.round((priceOf(line.product) * line.units - line.cost) * 100) / 100);
    total += line.cost || 0;
    saved += line.saved;
  }
  return { lines, total, saved, eaten, guessed };
}

/** "$3" or "$2.50", the way a shelf label has it */
export const dollars = (value) => `$${value.toFixed(2).replace(/\.00$/, '')}`;

/** A deal in words: { terms: "Buy 2, save $1.40", price: "2 for $7", each: "$3.50" }. Null for a product without one. */
export function describeDeal(product) {
  const { buy, for: total, any } = product?.deal || {}, price = priceOf(product);
  if (!buy || price === null) return null;
  return { terms: `Buy ${any ? 'any ' : ''}${buy}, save ${dollars(buy * price - total)}`, price: `${buy} for ${dollars(total)}`, each: dollars(total / buy) };
}

/** What you buy a product in: "packs", "pieces" or "bunches". In the singular for a count of 1. */
export function unitName(product, count) {
  const [one, many] = !isSingle(product) ? ['pack', 'packs']
    : /\bbunch\b/i.test(`${product.name || product.product_name} ${sizeOf(product)}`) ? ['bunch', 'bunches']
    : ['piece', 'pieces'];
  return count === 1 ? one : many;
}

/** "2 × 500g", "4 pieces", or "1 pack" when there's no size. */
export function describeUnits(units, product) {
  const size = sizeOf(product);
  return size && !isSingle(product) ? `${units} × ${size}` : `${units} ${unitName(product, units)}`;
}

const LEAST_LEFT = 10; // less than that isn't worth saying

/**
 * What the shopping list says about an amount: "1,250g dry", with "250g" left over. Of stock cubes it also says how much goes in.
 * @param {object} row - { food: what the plan calls it, needed, left, unit, state: 'dry' or '', product }
 */
export function describeNeed({ food, needed, left, unit, state = '', product }) {
  const amount = (value, measure = unit) => `${Math.round(value).toLocaleString('en-NZ')}${measure}`, makes = stockFrom(product, food);
  if (makes) return { need: needed > 0 ? `${amount(needed)}, made with ${amount(Math.ceil(needed / makes), 'g')}` : '', left: left / makes >= LEAST_LEFT ? amount(left / makes, 'g') : '' };
  return { need: needed > 0 ? `${amount(needed)}${state && ` ${state}`}` : '', left: left >= LEAST_LEFT ? amount(left) : '' };
}
