/**
 * utils/pieces.js
 * ================
 * Foods people count instead of weigh: two bananas, three slices of bread, one wrap. Nobody eats 1.4 wraps, so the portions of these go
 * up and down by whole ones, and the recipe says how many.
 */

'use strict';

const { produceFor } = require('./loose-produce');

// What one is called, what it weighs (the part you eat), and which foods. The first that fits.
const BAKED = [
  ['wrap', 45, /\bwraps?$/], ['tortilla', 40, /\btortillas?$/], ['muffin', 65, /\benglish muffins?$/], ['crumpet', 50, /\bcrumpets?$/], ['bagel', 90, /\bbagels?$/], ['bun', 65, /\bbuns?$/],
  ['roll', 65, /^(?!.*\b(?:paper|sausage|spring|sushi|swiss)\b).*\brolls?$/], ['slice', 38, /^(?!.*\b(?:flat|pita|naan|turkish|lebanese|garlic|banana|pizza|corn|short|ginger)\b).*(?:\bbread|\bsourdough|\btoast|\bloaf)$/],
];
const FRUIT = /\b(banana|apple|orange|mandarin|pear|peach|nectarine|plum|apricot|kiwi)(?:e?s| ?fruits?)?$/;
const NOT_WHOLE = /\b(?:canned|tinned|dried|frozen|sliced|diced|stewed|puree|juice)\b/;
const EGG = 50; // as in utils/transforms.js

/** What one of a food is called and weighs in grams, or null for a food that's weighed. */
function pieceFor(food) {
  const name = String(food || '').toLowerCase().replace(/_/g, ' ').trim();
  if (/\beggs?$/.test(name)) return { unit: 'egg', grams: EGG };
  const [unit, grams] = BAKED.find(([, , pattern]) => pattern.test(name)) || [];
  if (unit) return { unit, grams };
  const [, fruit] = (!NOT_WHOLE.test(name) && FRUIT.exec(name)) || [], each = fruit && produceFor(name)?.each;
  return each ? { unit: fruit === 'kiwi' ? 'kiwi fruit' : fruit, grams: each } : null;
}

/** "bananas", "peaches", and "kiwi fruit" for two of them as well */
const plural = (one) => (/fruit$/.test(one) ? one : /(?:ch|sh|x)$/.test(one) ? `${one}es` : `${one}s`);

module.exports = { pieceFor, plural };
