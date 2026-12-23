// web/src/helpers/packs.js
// Pack sizes, and how many packs or pieces cover the amount a plan needs.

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

/**
 * Packs or pieces to buy: the shopper's own choice if they set one, otherwise enough to cover the
 * amount needed. g and ml are treated as equal. 1 when the weight isn't known.
 */
export function getUnitsToBuy(result, product) {
  if (result?.userQuantity) return result.userQuantity;
  const needed = Math.round(result?.totalGramsRequired || 0);
  const grams = parsePackSize(sizeOf(product))?.amount || product?.pack_grams; // pack_grams: see utils/loose-produce.js
  // What a piece weighs is an estimate, so up to a quarter of one short is near enough
  return grams ? Math.max(1, Math.ceil(needed / grams - (isSingle(product) ? 0.25 : 0))) : 1;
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
