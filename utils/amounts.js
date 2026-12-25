/**
 * utils/amounts.js
 * =================
 * An ingredient with its amount, the way you'd say it: "80g jasmine rice (dry weight)", "1 free range egg", "2 slices of
 * wholemeal bread". The app writes them the same way: see web/src/helpers/amounts.js.
 */

'use strict';

const { isCounted } = require('./fit-portions');
const { plural } = require('./pieces');

// Weigh two to three times as much once they're cooked. Plans go by the dry weight, unless the food says otherwise.
const GRAIN = /\b(?:rice|pasta|penne|spaghetti|fettuccine|linguine|macaroni|fusilli|rigatoni|spirals|farfalle|risoni|orzo|tagliatelle|lasagne sheets|quinoa|couscous|barley|bulgh?ur|farro|freekeh|buckwheat|millet|polenta|oats?)\b/;
const SOMETIMES_DRY = /\b(?:noodles?|ramen|soba|vermicelli|lentils?|split peas)\b/; // also sold soft, or in a can
const NOT_THE_GRAIN = /\b(?:canned|tinned|cauliflower rice|fried rice|(?:rice|oat|quinoa|barley) (?:milk|cakes?|crackers?|thins?|paper|flour|vinegar|bran|syrup|wine|pudding|bubbles|drink|bars?|biscuits?)|pasta (?:sauce|bake|salad)|hokkien|udon|singapore|fresh)\b/;
const COOKED = /\b(?:cooked|microwave|steamed|ready to eat|heat (?:&|and) (?:eat|serve))\b/;
const MEAT = /\b(?:beef|steaks?|veal|lamb|mutton|pork|chicken|turkey|duck|kangaroo|venison|mince|bacon|sausages?|fish|salmon|barramundi|snapper|hoki|basa|cod|flathead|trout|prawns?|squid|calamari|scallops?|mussels|kingfish|bream|whiting|tilapia|gurnard|tarakihi|trevally|octopus|lobster|shark|quail|rabbit)\b/;
// Ready to eat, made from it, or something else with its name. Tuna is nearly always the canned kind.
const NOT_RAW_MEAT = /\b(?:raw|canned|tinned|in (?:oil|water|springwater|brine)|smoked|roast(?:ed)?|rotisserie|bbq|deli|ham|salami|jerky|stock|broth|sauce|soup|gravy|paste|seasoning|powder|cubes?|fat|tallow|dripping|eggs?|noodles?|vegetarian|vegan|plant|tomato(?:es)?|mushrooms?|pies?|nuggets|fingers|schnitzels?)\b/;

const nameIn = (key) => String(key || '').replace(/_/g, ' ');

/** 'dry', 'raw' or 'cooked', for a food that makes a difference to. '' for the rest. */
function weighedAs({ key, stateHint }) {
  const name = nameIn(key).toLowerCase(), sometimes = SOMETIMES_DRY.test(name);
  if (MEAT.test(name)) return NOT_RAW_MEAT.test(name) ? '' : stateHint === 'cooked' || COOKED.test(name) ? 'cooked' : 'raw';
  if (NOT_THE_GRAIN.test(name) || !(sometimes || GRAIN.test(name))) return '';
  if (stateHint === 'cooked' || COOKED.test(name)) return 'cooked';
  return sometimes && stateHint !== 'dry' ? '' : 'dry';
}

/** A counted food's name for that many: "free range egg" for one. one: what's counted, "egg". */
function nameFor(name, one, amount) {
  const part = new RegExp(`\\b(${one}(?: (?:white|yolk))?)(?:e?s)?\\b`, 'i');
  return name.replace(part, (_, said) => (amount === 1 ? said : plural(said)));
}

/** "130g chicken thigh (raw weight)", "80g jasmine rice (dry weight)", "3 slices of wholemeal bread", "2 eggs" */
function describeItem(item) {
  const { qty_value: amount, qty_unit: unit } = item, name = nameIn(item.key), state = weighedAs(item);
  if (!isCounted(unit)) return `${amount}${unit} ${name}${state && ` (${state} weight)`}`;
  const one = unit.replace(/s$/, '');
  return new RegExp(`\\b${one}(?:e?s)?\\b`, 'i').test(name) ? `${amount} ${nameFor(name, one, amount)}` : `${amount} ${amount === 1 ? one : plural(one)} of ${name}`;
}

module.exports = { weighedAs, describeItem };
