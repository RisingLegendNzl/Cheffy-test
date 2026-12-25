// web/src/helpers/amounts.js
// An ingredient with its amount, the way you'd say it: "80g jasmine rice (dry weight)", "1 free range egg", "2 slices of
// wholemeal bread". The recipes are written with the same words: see utils/amounts.js on the server.

// Weigh two to three times as much once they're cooked. Plans go by the dry weight, unless the food says otherwise.
const GRAIN = /\b(?:rice|pasta|penne|spaghetti|fettuccine|linguine|macaroni|fusilli|rigatoni|spirals|farfalle|risoni|orzo|tagliatelle|lasagne sheets|quinoa|couscous|barley|bulgh?ur|farro|freekeh|buckwheat|millet|polenta|oats?)\b/;
const SOMETIMES_DRY = /\b(?:noodles?|ramen|soba|vermicelli|lentils?|split peas)\b/; // also sold soft, or in a can
const NOT_THE_GRAIN = /\b(?:canned|tinned|cauliflower rice|fried rice|(?:rice|oat|quinoa|barley) (?:milk|cakes?|crackers?|thins?|paper|flour|vinegar|bran|syrup|wine|pudding|bubbles|drink|bars?|biscuits?)|pasta (?:sauce|bake|salad)|hokkien|udon|singapore|fresh)\b/;
const COOKED = /\b(?:cooked|microwave|steamed|ready to eat|heat (?:&|and) (?:eat|serve))\b/;
const MEAT = /\b(?:beef|steaks?|veal|lamb|mutton|pork|chicken|turkey|duck|kangaroo|venison|mince|bacon|sausages?|fish|salmon|barramundi|snapper|hoki|basa|cod|flathead|trout|prawns?|squid|calamari|scallops?|mussels|kingfish|bream|whiting|tilapia|gurnard|tarakihi|trevally|octopus|lobster|shark|quail|rabbit)\b/;
// Ready to eat, made from it, or something else with its name. Tuna is nearly always the canned kind.
const NOT_RAW_MEAT = /\b(?:raw|canned|tinned|in (?:oil|water|springwater|brine)|smoked|roast(?:ed)?|rotisserie|bbq|deli|ham|salami|jerky|stock|broth|sauce|soup|gravy|paste|seasoning|powder|cubes?|fat|tallow|dripping|eggs?|noodles?|vegetarian|vegan|plant|tomato(?:es)?|mushrooms?|pies?|nuggets|fingers|schnitzels?)\b/;
const WEIGHT = /^(?:g|ml|kg|l|grams?|millilit(?:er|re)s?)$/i;

const nameIn = (item) => String((typeof item === 'string' ? item : item?.key || item?.name || item?.ingredient) || '').replace(/_/g, ' ');
const valueIn = (item) => item?.qty ?? item?.qty_value ?? item?.quantity_display ?? item?.quantity ?? item?.amount ?? '';
const unitIn = (item) => String(item?.unit ?? item?.qty_unit ?? '').trim();
const singular = (unit) => unit.replace(/s$/i, '');
/** "bananas", "peaches", and "kiwi fruit" for two of them as well. The same as in utils/pieces.js */
const plural = (one) => (/fruit$/i.test(one) ? one : /(?:ch|sh|x)$/i.test(one) ? `${one}es` : `${one}s`);

/** 'dry', 'raw' or 'cooked', for a food that makes a difference to. '' for the rest. */
export function weighedAs(item) {
  const name = nameIn(item).toLowerCase(), sometimes = SOMETIMES_DRY.test(name), hint = item?.stateHint;
  if (MEAT.test(name)) return NOT_RAW_MEAT.test(name) ? '' : hint === 'cooked' || COOKED.test(name) ? 'cooked' : 'raw';
  if (NOT_THE_GRAIN.test(name) || !(sometimes || GRAIN.test(name))) return '';
  if (hint === 'cooked' || COOKED.test(name)) return 'cooked';
  return sometimes && hint !== 'dry' ? '' : 'dry';
}

/** The food without its amount: "free range egg" when there's one of them. */
export function nameOf(item) {
  const name = nameIn(item), unit = unitIn(item);
  if (!unit || WEIGHT.test(unit) || valueIn(item) === '') return name;
  const many = Number(valueIn(item)) !== 1;
  return name.replace(new RegExp(`\\b(${singular(unit)}(?: (?:white|yolk))?)(?:e?s)?\\b`, 'i'), (_, said) => (many ? plural(said) : said));
}

/** The amount by itself: "80g dry", "2 eggs", "1 slice" */
export function amountOf(item) {
  if (typeof item !== 'object' || item === null) return '';
  const value = valueIn(item), unit = unitIn(item);
  if (value === '') return '';
  if (!unit) return String(value);
  if (WEIGHT.test(unit)) { const state = weighedAs(item); return `${value}${unit}${state && ` ${state}`}`; }
  if (/^(?:tsp|tbsp)$/i.test(unit)) return `${value} ${unit}`;
  return `${value} ${Number(value) === 1 ? singular(unit) : plural(singular(unit))}`;
}

/** The same for right next to the name, so it doesn't say "2 eggs free range eggs": "2", "80g dry", "1 slice" */
export function tagOf(item) {
  const unit = unitIn(item);
  return unit && !WEIGHT.test(unit) && valueIn(item) !== '' && new RegExp(`\\b${singular(unit)}(?:e?s)?\\b`, 'i').test(nameIn(item)) ? String(valueIn(item)) : amountOf(item);
}

/** Both together: "1 free range egg", "80g jasmine rice (dry weight)" */
export function describeItem(item) {
  const name = nameIn(item), value = valueIn(item), unit = unitIn(item);
  if (value === '') return name;
  if (!unit) return `${value} ${name}`;
  if (WEIGHT.test(unit)) { const state = weighedAs(item); return `${value}${unit} ${name}${state && ` (${state} weight)`}`; }
  if (new RegExp(`\\b${singular(unit)}(?:e?s)?\\b`, 'i').test(name)) return `${value} ${nameOf(item)}`;
  return `${amountOf(item)} of ${name}`;
}

/** The water a recipe takes: "180ml", "1.5L". It's in the recipe, but not on the shopping list. */
export const describeWater = (ml) => (!(ml > 0) ? '' : ml < 1000 ? `${Math.round(ml)}ml` : `${Number((ml / 1000).toFixed(2))}L`);
