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
  '\\b(?:wash|rins)[a-z]*\\b(?:(?!\\d ?(?:ml|l|cups?)\\b)[^.;])*?\\bwater', '\\bunder (?:the )?(?:(?:cold|cool|running|warm|hot|tap) )*water', '\\bdrain[a-z]* (?:off |away )?(?:(?:the|any|excess|all|remaining) )*(?:[a-z]+ )?water',
  '\\b(?:pasta|cooking|starchy|soaking|reserved) water', '\\buntil (?:(?:all|most|of|the) )*water', '\\bwater (?:is|has|has been|gets) (?:(?:fully|mostly|almost|all|completely|nearly|been) )*(?:absorbed|evaporated|gone|cooked off)', '\\b(?:spring|coconut|iced?|ice[- ]cold) water', '\\b(?:in|from) (?:its|their) (?:own )?water',
].join('|'), 'gi');
const UNMEASURED = /\b(?:some|enough|more|extra|(?:a|the|another) (?:large |small |big |little |good )?(?:splash|little|bit|dash|pot|pan|saucepan) of|a little) (?:(?!the\b)[a-z]+ ){0,2}water\b/i;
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

const A_SPLASH = 30, SPLASHES = [15, 120], A_POT = 1000, A_GRAM_OF_PASTA = 10; // ml
const blank = (text) => text.replace(/./gs, '\u0000'), said = (ml) => (ml >= 1000 ? `${Math.round(ml / 100) / 10}L` : `${5 * Math.round(ml / 5)}ml`);
/** A pot of water, for what's boiled in it. */
const potFor = (items) => Math.max(A_POT, 500 * Math.floor(items.reduce((sum, item) => sum + (/pasta|spaghetti|penne|macaroni|fettuccine|linguine|noodle/i.test(item.key) && weighedAs(item) === 'dry' ? item.qty_value : 0), 0) * A_GRAM_OF_PASTA / 500));

/**
 * The steps with an amount for the water that has none: "a splash of water (30ml)". What the recipe takes in all says how much, or else what a
 * splash or a pot usually is. That's no reason to wait for another recipe. When nobody can know, it stays the way it is.
 * @param {{ instructions: string[], water?: number|string }} recipe - water: all of it, in ml, as the AI added it up
 */
function withWaterMeasured({ instructions, water }, items) {
  if (waterProblems(instructions, items).length === 0) return instructions;
  const found = [];
  let isKnown = false;
  instructions.forEach((step, s) => {
    let from = 0;
    for (const sentence of step.split(/(?<=[.!?])\s+/)) {
      const start = step.indexOf(sentence, from), text = sentence.replace(OTHER_WATER, blank), isTold = amountsIn([text]).length > 0, open = text.replace(MEASURED, blank), before = found.length;
      from = start + sentence.length;
      for (const match of open.matchAll(new RegExp(UNMEASURED.source, 'gi'))) found.push({ s, at: start + match.index + match[0].length, kind: /\b(?:enough|pot|pan|saucepan)\b/i.test(match[0]) ? 'pot' : 'splash' });
      const plain = found.length === before && !isTold && !isKnown && /\bwater\b/i.exec(open);
      if (plain) found.push({ s, at: start + plain.index + plain[0].length, kind: 'all' });
      isKnown = isKnown || isTold || found.length > before;
    }
  });
  const splashes = found.filter(({ kind }) => kind === 'splash').length, left = Math.max(0, (parseFloat(water) || 0) - amountsIn(instructions).reduce((sum, one) => sum + one, 0));
  const splash = left > 0 && splashes === found.length ? Math.min(SPLASHES[1], Math.max(SPLASHES[0], left / splashes)) : A_SPLASH;
  let rest = left - splashes * splash;
  const steps = [...instructions], put = [];
  for (const one of found) {
    let ml = splash;
    if (one.kind !== 'splash') { ml = rest >= (one.kind === 'pot' ? 200 : 20) ? rest : one.kind === 'pot' ? potFor(items) : 0; rest = 0; }
    if (ml === 0) return instructions;
    put.push({ ...one, ml });
  }
  for (const { s, at, ml } of put.reverse()) steps[s] = `${steps[s].slice(0, at)} (${said(ml)})${steps[s].slice(at)}`;
  return steps;
}

/** All the water a recipe takes, in ml. The AI adds it up, since a step can mention the same water again. */
function waterIn({ water, instructions }) {
  const said = Math.max(0, parseFloat(water) || 0), told = amountsIn(instructions);
  if (told.length === 0) return Math.round(said);
  const sum = told.reduce((all, one) => all + one, 0);
  return Math.round(said > 0 ? Math.min(sum, Math.max(said, ...told)) : sum);
}

// ── Raw meat ──

// "Mince" is meat, but not in "mince the garlic"
const MEAT = '(?:chicken|turkey|duck|poultry|beef|pork|lamb|veal|kangaroo|meat|mince(?! (?:it|them|the|your|all|both|half|some|\\d|garlic|ginger|onions?|shallots?|chill|fresh|parsley|coriander|herbs?|finely))|steaks?|fish|salmon|barramundi|basa|snapper|cod|hoki|prawns?)\\b(?! (?:stock|broth|salt|seasoning))';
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

module.exports = { waterProblems, waterIn, withWaterMeasured, washedMeat, withoutWashedMeat, withoutNeedlessWashing };
