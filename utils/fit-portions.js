/**
 * utils/fit-portions.js
 * ======================
 * Sets how much of each food goes in the meals, so a day lands on its calories, protein, fat and carbs together. Every food can move on its
 * own, but not far, or it's another dish:
 *
 * - the day's four totals count the most, then each meal's share of the calories
 * - the dish's proportions are kept as far as that allows. Oats and their milk stay together, whatever happens
 * - what's only there for its taste keeps its proportion: soy sauce has protein, but nobody wants three times as much of it
 * - and what a dish is named after keeps most of it: mac and cheese has cheese, however little fat there should be
 * - no food goes outside what someone would put on a plate
 * - eggs, slices and bananas stay whole, and weights are round numbers
 * - a dish that's there on two days has the same amounts on both, so it's one recipe
 */

'use strict';

// ── What's there for its taste ──

// With one of these in its name it's a food of its own: garlic bread, chilli tuna, ginger biscuits
const A_FOOD = new RegExp(`\\b(?:${[
  'chicken|beef|pork|lamb|turkey|duck|fillets?|salmon|tuna|prawns?|mince|sausages?|burgers?|bacon|ham|meatballs?', 'bread|rolls?|buns?|wraps?|naan|roti|pizza|pasta|noodles?|couscous|quinoa|rice(?! (?:wine|vinegar))|oats?|muesli|granola|cereal|puffs|flakes(?<!(?:chill?i|salt|yeast) flakes)|crackers?|chips|cakes?|biscuits?|cookies?',
  'beans?|chickpeas?|lentils?|tofu|tempeh|eggs?|cheese|fett?a|hall?oumi|butter|milk|cream|yogh?urt|custard|hummus|dip|soup|cashews?|almonds?|peanuts?|nuts|potato(?:es)?|kumara|pumpkin|capsicums?|greens|salad|con carne|oil|tea|beer|protein|pesto|tahini|salsa|passata|mayo(?:nnaise)?|aioli|dressing|chocolate',
].join('|')})\\b`);
// Used by the pinch, the teaspoon, the clove or the sprig
const SEASONING = new RegExp(`\\b(?:${[
  'salt|(?<!(?:red|green|yellow|orange|bell|sweet) )pepper(?:corns?)?|garlic|ginger|lemongrass|chill?i(?:es)?(?: flakes)?|jalape[nñ]os?', 'herbs?|parsley|basil|coriander|mint|dill|thyme|rosemary|oregano|marjoram|sage|tarragon|chives?|bay(?: leaf| leaves)?|(?:lime|curry) leaves',
  'cumin|paprika|cayenne|turmeric|cinnamon|nutmeg|cloves?|cardamom|allspice|star anise|(?:five|mixed|pumpkin pie) spice|saffron|sumac|za\'?atar|dukkah|ras el hanout|baharat|berbere|masala|cajun|tajin|(?:cumin|coriander|fennel|mustard|caraway|nigella|poppy|celery) seeds?',
  'spices?|seasoning|rub|zest|extract|essence|vanilla|powder|bouillon|(?:stock|broth) (?:cubes?|powder|pots?)|yeast(?: flakes)?|bicarb\\w*|baking soda',
].join('|')})\\b`);
const PINCH = /\b(?:stock|broth|bouillon) (?:cubes?|powder|pots?)\b|\bbouillon\b|\bmustard (?:seeds?|powder)\b/; // not what they're named after
// By the spoon or the splash, in grams or ml for one meal. Stock is what a risotto or a soup is made with.
const SPOONFULS = [
  [/\b(?:stock|broth|dashi)\b/, [40, 450]],
  [/\bwine\b(?! vinegar)|\b(?:sake|sherry|marsala)\b/, [15, 120]],
  [/^(?:(?:fresh|whole) )*(?:lemons?|limes?)(?: juice)?$|\b(?:lemon|lime) juice\b/, [5, 80]],
  [/\b(?:corn ?flour|corn ?starch|arrowroot|tapioca (?:starch|flour))\b/, [2, 25]],
  [/\b(?:honey|syrup|sugar(?! snap)|agave|molasses)\b/, [2, 25]],
  [/\b(?:anchov(?:y|ies)|capers?|preserved lemons?)\b/, [3, 30]],
  [/\b(?:soy|soya|fish|oyster|hoisin|worcestershire|teriyaki|chill?i|hot|black bean|plum|bbq|barbecue|tomato|peri[- ]peri|mint|horseradish|ponzu|buffalo|steak|sriracha|sweet and sour) sauce\b|\b(?:ketchup|tamari|kecap manis|sriracha|sambal(?: oelek)?|gochujang|harissa|chipotle|tabasco|mirin|vinegar|mustard|wasabi|horseradish|miso|tamarind|balsamic|relish|chutney|gherkins?|pickled ginger)\b|\b(?:curry|tomato|miso|tikka|masala|korma|laksa|tom yum|massaman|vindaloo|tandoori|chill?i|garlic|ginger|tamarind|anchovy) paste\b/, [2, 45]],
];

const LESS_SALT = /\b(?:(?:no|without) added|reduced|low|less) salt\b|\bsalt[- ]reduced\b/g; // that's no salt

/** For a food that's there for its taste: [least, most] in a meal, or null when it's used by the pinch. Undefined for any other food. */
function tasteOf(name) {
  if (PINCH.test(name)) return null;
  const spoons = /\b(?:stock|broth)\b/.test(name) ? SPOONFULS[0] : !A_FOOD.test(name) && SPOONFULS.find(([pattern]) => pattern.test(name));
  if (spoons) return spoons[1];
  return SEASONING.test(name) && !A_FOOD.test(name) ? null : undefined;
}
const isForTaste = (name) => tasteOf(String(name || '').toLowerCase().replace(/_/g, ' ').replace(LESS_SALT, ' ')) !== undefined;

// ── The rest ──

// Grams or ml of a food in one meal of about 600 kcal: the least worth using, the most anyone would want, and how much more of it there can
// be in a bigger meal. The first match counts.
const GROWS = 1.6;
const PLATE = [
  [/\boil\b|butter(?! ?milk)|margarine|ghee|mayo|dressing|aioli/, (name) => (/peanut|almond|cashew|nut\b/.test(name) ? [8, 38, 1.3] : [3, 18, 1.5])],
  [/protein powder|whey|casein|collagen|wp[ic]\b/, [15, 45, 1.2]],
  [/almond (?:meal|flour)|coconut flour|breadcrumbs|panko/, [10, 60]],
  [/\bflour\b/, [5, 80]],
  [/corn ?flakes|\bcereal\b|\bweet|bran flakes|puffs\b/, [20, 90]], // Weet-Bix, not sweet potato or unsweetened milk
  [/(?:corn|rice) (?:thins?|cakes?|chips)|crackers?|crispbread|popcorn/, [10, 70, 1.2]],
  [/desiccated|shredded coconut|coconut flakes|(?:crispy|fried) shallots/, [4, 30, 1.2]],
  [/(?:almond|soy|oat|rice|coconut|skim|light|lite|fat|cream|macadamia) milk|\bmilk\b/, (name) => (/coconut/.test(name) ? [30, 200, 1.3] : [60, 320, 1.5])],
  [/coconut cream/, [20, 120, 1.3]],
  [/^(?!.*sauce).*(?:\b(?:hokkien|udon|singapore)\b|\bfresh\b.*\b(?:noodles?|pasta|fettuccine|spaghetti|linguine|pappardelle)\b|gnocchi|ravioli|tortellini)/, [60, 260]], // these are bought soft
  [/cottage|ricotta|quark|skyr/, [40, 200, 1.4]],
  [/parmesan|pecorino|romano/, [5, 35, 1.3]],
  [/cheese|cheddar|feta|fetta|mozzarella|halloumi|haloumi|brie/, [10, 45, 1.4]],
  [/yogurt|yoghurt|kefir/, [50, 260, 1.4]],
  [/jam\b|marmalade|nutella/, [4, 25, 1.3]],
  [/\bcream\b|cr[eè]me fra[iî]che|tzatziki/, [10, 60, 1.3]],
  [/\b(?:nori|wakame|seaweed|kelp)\b/, [2, 12, 1.2]],
  [/chocolate/, [8, 35, 1.2]],
  [/dried (?:\w+ )?mushrooms?|porcini/, [4, 30, 1.2]],
  [/pesto|tahini|hummus/, (name) => (/hummus/.test(name) ? [15, 70, 1.3] : [4, 40, 1.3])],
  [/sauce|passata|salsa|(?:diced|canned|crushed|chopped) tomato/, [30, 220, 1.4]],
  [/\bolives?\b|sun ?-?dried tomato|kimchi|sauerkraut|pickles?\b/, [8, 60, 1.3]],
  [/sesame seeds?|chia seeds?|linseeds?|flax ?seeds?/, [2, 20, 1.3]],
  [/almonds?\b|walnut|cashew|peanut|pistachio|pecan|macadamia|hazelnut|\bnuts?\b|seeds?\b|pepita|granola/, [5, 38, 1.3]],
  [/avocado/, [25, 120, 1.3]],
  [/^(?!.*(?:canned|tinned|cooked|edamame|baked)).*(?:lentils?|split peas?|chickpeas?|(?:black|cannellini|pinto|navy|borlotti) beans?)/, [25, 90, 1.35]], // dry: they weigh two and a half times as much once they're cooked
  [/chickpea|kidney bean|black bean|cannellini|butter bean|bean mix|(?:mixed|pinto|navy|borlotti|white|four) beans?|baked beans|lentil/, [40, 200, 1.4]],
  [/cauliflower rice/, [60, 300]],
  [/\boats?\b|muesli/, [30, 80, 1.5]],
  [/\brice\b|pasta|penne|macaroni|spirals|fusilli|rigatoni|spaghetti|linguine|fettuc+ine|risoni|noodle|quinoa|couscous|barley|bulgur|polenta/, [25, 100]], // dry: cooked weights are allowed for below
  [/wrap|tortilla/, [30, 95, 1.45]],
  [/bread|toast|bun\b|roll\b|bagel|muffin|crumpet/, [30, 115]],
  [/bacon|ham\b|salami|smoked salmon|prosciutto/, [20, 90, 1.2]],
  [/chicken|beef|pork|lamb|turkey|fish|salmon|tuna|prawn|mince|steak|kangaroo|tofu|tempeh|cod|snapper|barramundi|sausage/, (_, mealKcal) => (mealKcal < 450 ? [40, 170] : [75, 220, 1.3])],
  [/spring onions?|shallots?|eschalots?/, [5, 60, 1.2]],
  [/onions?|leeks?|celery/, [15, 150, 1.2]],
  [/lettuce|leaves|spinach|rocket|kale|greens\b|sprouts/, [15, 120, 1.2]],
  [/\beggs?\b/, [50, 200, 1]],
  [/potato|kumara|pumpkin|corn|peas/, [60, 350, 1.5]],
  [/dates?\b|raisin|sultana|currant|dried|cranberr/, [8, 45, 1.3]],
  [/banana|apple|orange|berr|mango|grape|pear|peach|kiwi|melon|pineapple|fruit|plum|apricot|nectarine|mandarin/, [40, 180, 1.4]],
];
const ANYTHING = [20, 240, 1.4];
const COOKED = /\b(?:cooked)\b/;

// How far off a total can be before it matters as much as the next one, as a share of the target
const DAY = { kcal: 0.012, p: 0.02, f: 0.06, c: 0.045 };
const STILL_MATTERS = { p: 4, f: 2, c: 2 }; // times that, and past it these foods just can't get there, so it doesn't pull any harder. Protein is what people go by, so that does for longer.
const MEAL_KCAL = 0.10;
const PROPORTIONS = 0.55, FOLLOWS = 40;
const CLOSE = [0.6, 1.6], LOOSE = [0.4, 2.3]; // times what the dish has of a food: past that it's another dish. Loose is for a day that's far off without

const NAMED = 0.7; // and for what it's named after

const clamp = (value, low, high) => Math.min(high, Math.max(low, value));

/** True for what's counted rather than weighed: 2 eggs, 3 slices. */
const isCounted = (unit) => !/^(?:g|ml|kg|l|grams?|millilit(?:er|re)s?)$/i.test(String(unit || 'g').trim());

/**
 * The least of a food that's worth using in a meal and the most anyone would want, in g or ml.
 * @param {string} name - In lower case
 * @param {number} mealKcal - What the meal should come to
 * @returns {[number, number]|null} Null for seasoning: that's there for flavour
 */
function plateFor(name, mealKcal, isCooked = false) {
  const taste = tasteOf(name.replace(LESS_SALT, ' '));
  if (taste === null) return null;
  const rule = taste ? [null, taste] : PLATE.find(([pattern]) => pattern.test(name));
  let [least, most, grows = GROWS] = typeof rule?.[1] === 'function' ? rule[1](name, mealKcal) : rule?.[1] || ANYTHING;
  if (isCooked && most === 100) [least, most] = [70, 320];
  return [least, Math.round(most * clamp(mealKcal / 600, 1, grows))];
}

/** The least and most of an item, as multiples of the dish's own amount. */
function limitsFor(item, grams, mealKcal, isLoose) {
  const name = String(item.key || '').toLowerCase().replace(/_/g, ' '), plate = plateFor(name, mealKcal, COOKED.test(`${name} ${item.stateHint || ''}`));
  if (!plate || grams <= 0) return { low: 0.7, high: 1.6, fixed: true }; // seasoning only follows the size of the meal
  if (isForTaste(name) || item.follows) { const most = plate[1] / grams; return { low: Math.min(most, 0.7), high: Math.min(most, 1.6), fixed: true }; } // and so do sauces, and the milk in a mash
  // The dish may have a reason for going past these, but not far past
  const least = Math.min(plate[0], grams), most = Math.max(plate[1], Math.min(grams, plate[1] * 1.3)), [low, high] = isLoose ? LOOSE : CLOSE;
  return { low: clamp(least / grams, item.isNamed ? NAMED : low, 1), high: clamp(most / grams, Math.min(1, most / grams), high) };
}

/** How finely an amount is worth weighing out. */
function stepFor(amount, unit) {
  if (isCounted(unit)) return 1;
  if (amount < 15) return 1;
  if (amount < 200) return 5;
  return 10;
}

const roundTo = (value, step) => Math.max(step, Math.round(value / step) * step);
/** An amount in round numbers as a multiple of the dish's, and no more than there is. */
function whole({ start, most }, amount, step) {
  const near = roundTo(amount, step);
  return (near > most * start + 1e-9 ? Math.max(1, Math.floor(most * start / step) * step) : near) / start;
}

/**
 * @param {object} ask
 * @param {object[]} ask.meals - [{ name, type, dish, items: [{ key, qty_value, qty_unit, bond, follows, ... }] }], of one day or of more.
 *   dish: an id, for the same one on another day. bond: items of a meal with the same one keep their proportion, like oats and milk.
 *   follows: it only follows the size of the meal, like the milk in a mash. isNamed: the dish is named after it
 * @param {{ calories: number, protein: number, fat: number, carbs: number }} ask.targets - A day's
 * @param {(meal: object) => number} ask.mealCalories - What each meal should come to
 * @param {(item: object, mealItems: object[]) => { p: number, f: number, c: number, kcal: number }} ask.macrosOf
 * @param {(item: object) => number} ask.gramsOf
 * @param {(item: object) => number} [ask.mostOf] - The most there is of an item, in its own unit
 * @param {(meal: object) => number} [ask.dayOf] - Which day a meal is on, when there are more of them
 * @param {boolean|((meal: object) => boolean)} [ask.isLoose] - Lets the dishes go further from their own proportions
 * @returns {object[]} The same meals with new amounts
 */
function fitPortions({ meals, targets, mealCalories, macrosOf, gramsOf, mostOf = () => Infinity, dayOf = () => 0, isLoose = false }) {
  const goal = { kcal: targets.calories, p: targets.protein, f: targets.fat, c: targets.carbs };
  const kinds = Object.keys(goal).filter((kind) => goal[kind] > 0), wanted = meals.map(mealCalories), days = [...new Set(meals.map(dayOf))], dayAt = meals.map((meal) => days.indexOf(dayOf(meal)));

  // A part is what goes up and down together: a food, or two that belong together, in every meal with the same dish
  const known = new Map();
  meals.forEach((meal, m) => (meal.items || []).filter((item) => item && item.qty_value > 0).forEach((item, i) => {
    const id = `${meal.dish === undefined ? `meal ${m}` : `${meal.dish} ${Math.round(wanted[m])}`} ${item.bond ? `with ${item.bond}` : item.normalizedKey || `${i} ${item.key}`} ${meal.dish !== undefined && !item.bond ? item.qty_value : ''}`;
    const part = known.get(id) || { items: [], uses: new Map(), macros: { kcal: 0, p: 0, f: 0, c: 0 }, start: item.qty_value, unit: item.qty_unit, low: 0, high: Infinity, most: Infinity };
    const { low, high, fixed } = limitsFor(item, gramsOf(item), wanted[m], typeof isLoose === 'function' ? isLoose(meal) : isLoose), most = mostOf(item) / item.qty_value;
    if (isCounted(item.qty_unit) && !isCounted(part.unit)) Object.assign(part, { start: item.qty_value, unit: item.qty_unit }); // whole slices, and what's on them follows
    if (!part.uses.has(m)) part.uses.set(m, []);
    if ([...part.uses.keys()][0] === m) { const macros = macrosOf(item, meal.items); for (const kind in part.macros) part.macros[kind] += macros[kind]; }
    part.uses.get(m).push(item); part.items.push(item);
    Object.assign(part, { low: Math.max(part.low, low), high: Math.min(part.high, high), most: Math.min(part.most, most), ...(fixed && { fixed }) });
    known.set(id, part);
  }));
  const parts = [...known.values()].map((part) => { const high = Math.min(part.high, part.most); return { ...part, x: 1, high, low: Math.min(part.low, high), at: [...part.uses.keys()] }; });
  if (parts.length === 0 || !kinds.length) return meals;

  // How big each meal is next to what it should be. A food's proportion is judged against this, not the dish's own size.
  const size = meals.map((_, m) => {
    const kcal = parts.filter(({ at }) => at.includes(m)).reduce((sum, part) => sum + part.macros.kcal, 0);
    return kcal > 0 ? clamp(wanted[m] / kcal, 0.4, 2.8) : 1;
  });
  const sizeOf = ({ at }) => at.reduce((sum, m) => sum + size[m], 0) / at.length;
  parts.forEach((part) => { part.size = sizeOf(part); });

  // Less for a total that these foods can't reach, or it would drag the others off with it
  const care = days.map(() => Object.fromEntries(kinds.map((kind) => [kind, 1]))), partsOn = days.map((_, d) => parts.map((part) => [part, part.at.filter((m) => dayAt[m] === d).length]).filter(([, times]) => times > 0));
  const sumOn = (d, kind) => partsOn[d].reduce((sum, [part, times]) => sum + times * part.macros[kind] * part.x, 0);
  const solve = (free) => {
    const total = days.map((_, d) => Object.fromEntries(kinds.map((kind) => [kind, sumOn(d, kind)])));
    const mealTotal = meals.map((_, m) => parts.reduce((sum, part) => (part.at.includes(m) ? sum + part.macros.kcal * part.x : sum), 0));
    for (let round = 0; round < 400; round++) {
      let moved = 0;
      for (const part of free) {
        // The best amount of this food with the others as they are: every term is a square, so there's one lowest point
        const { macros, at } = part; let slope = 0, curve = 0;
        for (const m of at) {
          const d = dayAt[m];
          for (const kind of kinds) {
            const weight = care[d][kind] / (DAY[kind] * goal[kind]) ** 2;
            slope += weight * macros[kind] * (total[d][kind] - goal[kind]); curve += weight * macros[kind] ** 2;
          }
          const mealWeight = wanted[m] > 0 ? 1 / (MEAL_KCAL * wanted[m]) ** 2 : 0;
          slope += mealWeight * macros.kcal * (mealTotal[m] - wanted[m]); curve += mealWeight * macros.kcal ** 2;
        }
        const keep = at.length / (PROPORTIONS * part.size) ** 2 * (part.fixed ? FOLLOWS : 1);
        slope += keep * (part.x - part.size); curve += keep;
        const x = clamp(part.x - slope / curve, part.low, part.high), change = x - part.x;
        if (change === 0) continue;
        part.x = x; moved = Math.max(moved, Math.abs(change));
        for (const m of at) { for (const kind of kinds) total[dayAt[m]][kind] += macros[kind] * change; mealTotal[m] += macros.kcal * change; }
      }
      if (moved < 1e-5) break;
    }
  };

  parts.forEach((part) => { part.x = clamp(part.size, part.low, part.high); });
  for (let round = 0; round < 6; round++) {
    solve(parts);
    days.forEach((_, d) => {
      for (const kind of kinds) {
        if (kind === 'kcal') continue;
        const off = Math.abs(sumOn(d, kind) / goal[kind] - 1) / DAY[kind];
        care[d][kind] = off > STILL_MATTERS[kind] ? STILL_MATTERS[kind] / off : 1;
      }
    });
  }
  // Whole eggs and slices first, so the foods that can be weighed make up the difference
  const counted = parts.filter((part) => isCounted(part.unit)), weighed = parts.filter((part) => !counted.includes(part));
  for (const part of counted) part.x = whole(part, part.x * part.start, 1);
  if (counted.length > 0 && weighed.length > 0) solve(weighed);
  for (const part of weighed) { const amount = part.x * part.start; part.x = whole(part, amount, stepFor(amount, part.unit)); }
  settle({ parts, partsOn, sumOn, dayAt, goal, kinds, wanted, care });

  // What belongs together is weighed out in round numbers as well
  const amounts = new Map(parts.flatMap((part) => part.items.map((item) => { const amount = part.x * item.qty_value; return [item, Math.round(item.qty_value === part.start ? amount : Math.max(1, roundTo(amount, stepFor(amount, item.qty_unit))))]; })));
  return meals.map((meal) => ({ ...meal, items: (meal.items || []).map((item) => (amounts.has(item) ? { ...item, qty_value: amounts.get(item) } : item)) }));
}

/** Rounding leaves small gaps. One step more or less of a food here and there closes them. */
function settle({ parts, partsOn, sumOn, dayAt, goal, kinds, wanted, care }) {
  const inMeal = wanted.map((_, m) => parts.filter(({ at }) => at.includes(m)));
  const ofDay = (d) => kinds.reduce((sum, kind) => sum + care[d][kind] * ((sumOn(d, kind) - goal[kind]) / (DAY[kind] * goal[kind])) ** 2, 0);
  const ofMeal = (m) => (wanted[m] > 0 ? ((inMeal[m].reduce((all, part) => all + part.macros.kcal * part.x, 0) - wanted[m]) / (MEAL_KCAL * wanted[m])) ** 2 : 0);
  const ofPart = (part) => part.at.length * ((part.x - part.size) / (PROPORTIONS * part.size)) ** 2 * (part.fixed ? FOLLOWS : 1);
  /** What a part has to do with: only that changes when it does. */
  const around = (part) => part.at.reduce((sum, m) => sum + ofMeal(m), 0) + [...new Set(part.at.map((m) => dayAt[m]))].reduce((sum, d) => sum + ofDay(d), 0) + ofPart(part);
  for (let round = 0; round < 60 * partsOn.length; round++) {
    let best = null;
    for (const part of parts) {
      const amount = part.x * part.start, step = stepFor(amount, part.unit) / part.start, now = around(part);
      for (const x of [part.x - step, part.x + step]) {
        if (x * part.start < 0.99 || x < part.low - 1e-9 || x > part.high + (part.fixed ? 1e-9 : step) || x > part.most + 1e-9) continue;
        const was = part.x; part.x = x; const gain = now - around(part); part.x = was;
        if (gain > 1e-6 && (!best || gain > best.gain)) best = { part, x, gain };
      }
    }
    if (!best) return;
    best.part.x = best.x;
  }
}

module.exports = { fitPortions, plateFor, isForTaste, isCounted };
