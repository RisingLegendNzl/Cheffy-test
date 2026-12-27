/**
 * utils/recipe-steps.js
 * ======================
 * What's checked in the steps of a recipe besides its foods (that's utils/dish-check.js): whether they say how much water to
 * use, and that nobody is told to wash raw meat. Washing doesn't make it safer, it spreads the bacteria around the kitchen.
 */

'use strict';

const { weighedAs } = require('./amounts');
const { isFlesh } = require('./food-needs');

// ── Water ──

const ML = { ml: 1, millilitre: 1, milliliter: 1, l: 1000, litre: 1000, liter: 1000, cup: 250, tbsp: 15, tablespoon: 15, tsp: 5, teaspoon: 5 };
const UNIT = '(ml|millilit(?:re|er)s?|l|lit(?:re|er)s?|cups?|tbsps?|tablespoons?|tsps?|teaspoons?)';
const NUMBER = '(\\d+ ?[½¼¾]|[½¼¾]|\\d+ \\d/\\d|\\d/\\d|\\d+(?:[.,]\\d+)?|an?)';
// "160ml of cold water", "1 cup (250ml) water", "the water (250ml)"
const MEASURED = new RegExp(`(?<![a-z\\d])${NUMBER} ?${UNIT}(?: ?\\([^)]*\\))? (?:each )?(?:of )?(?:(?!water\\b)[a-z]+,? ){0,3}water\\b|\\bwater \\(${NUMBER} ?${UNIT}\\b`, 'gi');
// Not water that goes in the dish
const OTHER_WATER = new RegExp([
  '\\b(?:wash|rins)[a-z]*\\b[^.;]*?\\bwater', '\\bunder (?:the )?(?:(?:cold|cool|running|warm|hot|tap) )*water', '\\bdrain[a-z]* (?:off |away )?(?:(?:the|any|excess|all|remaining) )*(?:[a-z]+ )?water',
  '\\b(?:pasta|cooking|starchy|soaking|reserved) water', '\\buntil (?:(?:all|most|of|the) )*water', '\\b(?:spring|coconut|iced?|ice[- ]cold) water', '\\b(?:in|from) (?:its|their) (?:own )?water',
].join('|'), 'gi');
const UNMEASURED = /\b(?:some|enough|more|extra|(?:a|the) (?:large |small |big |little )?(?:splash|little|bit|dash|pot|pan|saucepan) of|a little) (?:(?!the\b)[a-z]+ ){0,2}water\b/i;
const LIQUID = /\b(?:stock|broth|milk|passata|soup|tomato(?:es)?)\b/i;
const PER_PACKET = /\b(?:packet|package|pack|packaging|label) (?:instructions|directions)\b|\b(?:instructions|directions) on the (?:packet|package|pack)\b/i;

const SMALL = { '½': 0.5, '¼': 0.25, '¾': 0.75 };
function numberIn(text) {
  if (/^an?$/i.test(text)) return 1;
  return text.replace(/([½¼¾])/, ' $1').trim().split(' ').reduce((sum, part) => {
    const [top, bottom] = part.split('/');
    return sum + (SMALL[part] ?? (bottom ? top / bottom : Number(part.replace(',', '.'))));
  }, 0);
}
/** The amounts of water in the steps, in ml. */
const amountsIn = (steps) => [...steps.join('\n').matchAll(MEASURED)].map(([, n1, u1, n2, u2]) => numberIn(n1 || n2) * ML[(u1 || u2).toLowerCase().replace(/s$/, '')]);

/** What's wrong with the water in the steps, in words for the log. */
function waterProblems(steps, items) {
  let isKnown = false, isMissing = false;
  for (const sentence of steps.flatMap((step) => step.split(/(?<=[.!?])\s+/))) {
    const text = sentence.replace(OTHER_WATER, ' '), told = amountsIn([text]).length > 0;
    if (UNMEASURED.test(text.replace(MEASURED, ' ')) || (/\bwater\b/i.test(text) && !told && !isKnown)) isMissing = true;
    isKnown = isKnown || told;
  }
  if (isMissing) return ["the steps don't say how much water"];
  const all = steps.join(' '), dry = items.find((item) => weighedAs(item) === 'dry' && !/\boats?\b/i.test(item.key));
  if (dry && !isKnown && (PER_PACKET.test(all) || !items.some(({ key }) => LIQUID.test(key)))) return [`the steps don't say how much water the ${dry.key} takes`];
  return [];
}

/** All the water a recipe takes, in ml. The AI adds it up, since a step can mention the same water again. */
function waterIn({ water, instructions }) {
  const said = Math.max(0, parseFloat(water) || 0), told = amountsIn(instructions);
  if (told.length === 0) return Math.round(said);
  const sum = told.reduce((all, one) => all + one, 0);
  return Math.round(said > 0 ? Math.min(sum, Math.max(said, ...told)) : sum);
}

// ── Raw meat ──

const MEAT = '(?:chicken|turkey|duck|poultry|beef|pork|lamb|veal|kangaroo|meat|mince|steaks?|fish|salmon|barramundi|basa|snapper|cod|hoki|prawns?)\\b(?! (?:stock|broth|salt|seasoning))';
const CUT = '(?: (?:breasts?|thighs?|drumsticks?|wings?|tenderloins?|fillets?|steaks?|strips?|pieces?|mince|chops?|cutlets?|loin|shoulder))*';
const ABOUT = '(?:\\d[\\d.]* ?k?g |the |your |each |all |of |raw |fresh |boneless |skinless |lean |whole )*';
const NOT_TOLD = "(?<!\\b(?:not|never|don't|don’t|avoid|without|no need to|instead of|rather than) (?:[a-z]+ )?)";
const WASH = `${NOT_TOLD}\\b(wash|rins)(e|es|ing)?\\b`;
const AND_DRY = '(?:,? (?:and|then|gently|thoroughly|well|pat|dry|drain|clean))*';
const AND_CUT = '(,? and (?:then )?(?:slice|cut|chop|dice|trim|peel|season))?';
// The meat itself, or the last thing in a list: "wash the carrots, broccoli and chicken"
const WASHED = new RegExp(`${WASH}${AND_DRY}${AND_CUT} (${ABOUT}${MEAT}${CUT})(?: (?:under|in|with) (?:(?:cold|cool|running|warm|tap|the) )*water)?(?:,? (?:and |then )(?:pat |dry )+(?:it |them )?(?:dry\\b)?)?(?: ?with paper towels?)?`, 'gi');
const NEXT_STEP = 'then|before|after|while|until|pat|dry|slice|cut|chop|dice|trim|cook|fry|season|add|place|put|set|coat|hands?|knife|knives|board|canned|tinned';
const LISTED = new RegExp(`(${NOT_TOLD}\\b(?:wash|rins)(?:e|es|ing)?\\b${AND_CUT}(?: (?!(?:${NEXT_STEP})\\b)[a-z-]+,?){1,10}?),? (?:and|&) (${ABOUT}${MEAT}${CUT})`, 'gi');

const matches = (pattern, text) => { pattern.lastIndex = 0; return pattern.test(text); };

/** Whether the steps have raw meat, poultry or fish washed. */
const washedMeat = (steps) => steps.some((step) => matches(WASHED, step) || matches(LISTED, step));

/** The steps with raw meat patted dry instead. */
const withoutWashedMeat = (steps) => steps.map((step) => step
  .replace(new RegExp(`\\b(?:thoroughly |gently |carefully )(?=(?:wash|rins)[a-z]* ${ABOUT}${MEAT})`, 'gi'), '')
  .replace(WASHED, (_, _verb, ending, cut, meat) => `${ending === 'ing' ? 'patting' : 'pat'} dry${cut || ''} ${meat}`)
  .replace(LISTED, (_, rest, _cut, meat) => `${rest}, but not ${/^(?:the|your|all|each) /i.test(meat) ? '' : 'the '}${meat}`)
  .replace(/(^|[.!?]\s+)([a-z])/g, (_, before, letter) => before + letter.toUpperCase()));

// ── Clean hands ──

const READY_TO_EAT = /\b(?:canned|tinned|smoked|cooked|roast(?:ed)?|bbq|rotisserie|ham|salami|prosciutto|pastrami)\b/i, STINGS = /\bchill?i(?:es|s)?\b/i, EGGS = /\beggs?\b/i;
const HANDS = /(^|[.!?] +|[;:] *|,? (?:and |then )+)wash (?:your |both )*hands\b[^.;!?]*([.;!?] *|$)/gi;
/**
 * The steps without the washing of hands that nobody needs: only after raw meat, poultry, fish or eggs, and once. An AI that's told to say it
 * says it after garlic too. foods: the names of what's in the dish
 */
function withoutNeedlessWashing(steps, foods) {
  const isRaw = foods.some((food) => isFlesh(food) && !READY_TO_EAT.test(food)), hasEggs = foods.some((food) => EGGS.test(food));
  let isSaid = false;
  return steps.map((step) => step.replace(HANDS, (all, before, end) => {
    const what = /\b(?:handling|touching|cutting|chopping) (?:the |your |any |raw )*([a-z ]+)/i.exec(all)?.[1] || '', isAbout = !what || /^(?:it|them|that)\b/i.test(what) || isFlesh(what) || EGGS.test(what);
    if (STINGS.test(all) || (isAbout && (hasEggs && EGGS.test(step) || (isRaw && !isSaid)))) { isSaid = isSaid || isRaw; return all; }
    const isWhole = !before || /^[.!?]/.test(before);
    return isWhole ? before : `. ${/^[.;!?]/.test(end) ? '' : end}`;
  }).trim()).filter(Boolean);
}

module.exports = { waterProblems, waterIn, washedMeat, withoutWashedMeat, withoutNeedlessWashing };
