// web/src/helpers/packs.js
// Pack sizes, and how many packs cover the amount a plan needs.

/**
 * Reads a pack size: "1.5kg" → { amount: 1500, unit: 'g' }, "4 x 250mL" → { amount: 1000, unit: 'ml' }.
 * Null when the size has no weight or volume ("each", "12 pack").
 */
export function parsePackSize(size) {
  const match = /(?:(\d+)\s*x\s*)?(\d+(?:\.\d+)?)\s*(kg|g|ml|l)\b/i.exec(size || '');
  if (!match) return null;
  const unit = match[3].toLowerCase();
  const amount = Number(match[1] || 1) * Number(match[2]) * (unit === 'kg' || unit === 'l' ? 1000 : 1);
  return amount > 0 ? { amount, unit: unit === 'kg' || unit === 'g' ? 'g' : 'ml' } : null;
}

/**
 * Packs to buy: the shopper's own choice if they set one, otherwise enough packs to
 * cover the amount needed. g and ml are treated as equal. 1 when the size can't be read.
 */
export function getUnitsToBuy(result, product) {
  if (result?.userQuantity) return result.userQuantity;
  const pack = parsePackSize(product?.size || product?.product_size);
  const needed = Math.round(result?.totalGramsRequired || 0);
  return pack ? Math.max(1, Math.ceil(needed / pack.amount)) : 1;
}
