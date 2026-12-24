// web/src/helpers/pairing.js
// Which foods help each other in a meal, and how a day fits together: iron from plants with vitamin C, orange and dark green
// vegetables with some fat, and protein and fibre over the meals. It's worked out from what's really in the meals, with the vitamins
// and minerals in FSANZ's tables (utils/nutrients.js), so a swap or a new portion changes it too.
//
// The words are written here, not by an AI. They say what goes with what and which foods are a source of something. They never say
// how much anybody takes in, or what it does for their health. What goes with what comes from the Nutrition Coach skill
// (azanko/nutrition-coach-skill, MIT), as far as there's good evidence for it.
//
// Where the limits come from:
//   A meal is a source of something from 10% of what the Food Standards Code has for a day, and for vitamin C from 25%. That's also
//   the least iron from plants, and vitamin A, that a pair is about. For omega 3 it's 60 mg.
//   25 mg of vitamin C in a meal clearly helps with iron from plants, and so do meat and fish (FAO/WHO, Human vitamin and mineral
//   requirements, chapter 13).
//   Three to five grams of fat in a meal is enough for the vitamin A in vegetables.
//   Fibre: 30 g a day for men and 25 g for women (NHMRC, Nutrient Reference Values).

import { addUp, amountOf, factsOf, fibreOf } from './nutrition.js';
import { withItem } from './swap.js';

const NUTRIENTS = [
  { id: 'iron', name: 'Iron', least: 1.2, printed: /^iron\b/, unit: 'mg' }, { id: 'zinc', name: 'Zinc', least: 1.2, printed: /^zinc\b/, unit: 'mg' },
  { id: 'magnesium', name: 'Magnesium', least: 32, printed: /^magnesium\b/, unit: 'mg' }, { id: 'calcium', name: 'Calcium', least: 80, printed: /^calcium\b/, unit: 'mg' },
  { id: 'vitaminC', name: 'Vitamin C', least: 10, printed: /^vitamin-c\b/, unit: 'mg' }, { id: 'vitaminA', name: 'Vitamin A', least: 75, printed: /^vitamin-a\b/, unit: 'µg' },
  { id: 'omega3', name: 'Omega-3', least: 60 }, // labels count the plant kind too, which isn't the same
];
const LEAST = Object.fromEntries(NUTRIENTS.map(({ id, least }) => [id, least]));
const LEAST_C = 25, LEAST_FAT = 5, LEAST_MEAT = 50;
const FIBRE = { male: 30, female: 25 }, FIBRE_ROOM = 3;
const IN_MG = { g: 1000, mg: 1, 'µg': 0.001 };

const MOST_IDEAS = 2;
const EVEN = 0.6;          // of the average, for the main meal with the least protein
const LITTLE_PROTEIN = 15; // grams in a main meal

const listed = (words) => (words.length > 1 ? `${words.slice(0, -1).join(', ')} and ${words.at(-1)}` : words[0]);
const capital = (text) => text.charAt(0).toUpperCase() + text.slice(1);
const isMany = (name) => /[^su]s$/i.test(name);

/** "dried red lentils" → "red lentils": how it's sold doesn't matter here */
const plain = (name) => String(name || '').toLowerCase().replace(/^(?:(?:canned|tinned|frozen|fresh|dried|raw|extra lean|lean|extra virgin|free range|no added salt|unsalted|skinless|boneless) )+/, '');
const the = (foods) => listed(foods.map(({ name }) => `the ${name}`));

/** Everything about a meal's foods that counts here. Null for a plan from before 25 December 2026, which doesn't have the vitamins. */
function read(meal, results) {
  const sum = addUp(meal?.items, results);
  if (!sum || !meal.items.every(({ food }) => results[food].facts?.micros)) return null;
  return sum.parts.map(({ item, protein, fat }) => {
    const result = results[item.food], table = result.facts, { micros } = table, facts = factsOf(result), sold = item.bought ?? item.amount;
    const grams = item.measure === 'ml' ? sold * (table.density || 1) : sold;
    const row = (pattern) => facts.source === 'label' && facts.rows.find(({ id, unit, per100 }) => pattern?.test(id) && per100 > 0 && IN_MG[unit]);
    const has = Object.fromEntries(NUTRIENTS.map(({ id, printed, unit }) => {
      const own = row(printed); // the product's own label comes first
      return [id, own ? own.per100 * IN_MG[own.unit] / IN_MG[unit] * amountOf(item, facts) / 100 : (micros[id] || 0) * grams / 100];
    }));
    return {
      key: item.food, name: plain(result.originalIngredient || item.key), kind: micros.kind, isUnsure: Boolean(micros.unsure), grams, protein, fat, has, fibre: fibreOf(item, result),
    };
  });
}

const total = (foods, of) => foods.reduce((sum, food) => sum + of(food), 0);
/** The food that has the most of something, and a second one when that has a quarter of it or more */
function most(foods, of) {
  const all = total(foods, of);
  return [...foods].sort((a, b) => of(b) - of(a)).filter((food, i) => i < 2 && of(food) > 0 && (i === 0 || of(food) >= all / 4));
}

const BEANS = /\b(?:beans?|chickpeas?|lentils?|split peas?)\b/, NOT_BEANS = /\b(?:green|broad|runner|string|snake) beans?\b|\bbean sprouts?\b|\bsoy|\bsprouts?\b/;
const GRAINS = /\b(?:rice|pasta|spaghetti|penne|fusilli|macaroni|spirals|noodles?|bread|rolls?|wraps?|tortillas?|pita|couscous|quinoa|oats|barley|bulgur|buckwheat|polenta)\b/;

const plantIron = (foods) => foods.filter(({ kind }) => kind === 'plant');
const vitaminC = ({ has }) => has.vitaminC, iron = ({ has }) => has.iron, vitaminA = ({ has }) => has.vitaminA, fatIn = ({ fat }) => fat;

/**
 * The foods that iron comes from in a meal and what helps with it: { helped, sour, meat, isHelped }. Null without enough iron from
 * plants. Broccoli has both, and then it helps the others. isHelped: there's enough vitamin C, or meat, whatever it's in
 */
function ironIn(foods) {
  const plants = plantIron(foods);
  if (total(plants, iron) < LEAST.iron) return null;
  const hasC = total(foods, vitaminC) >= LEAST_C, sour = hasC ? most(foods, vitaminC) : [], others = plants.filter((food) => !sour.includes(food));
  const meat = foods.filter(({ kind, grams }) => kind === 'meat' && grams >= LEAST_MEAT).slice(0, 1), isHelped = hasC || meat.length > 0;
  return total(others, iron) >= LEAST.iron ? { helped: most(others, iron), sour, meat, isHelped } : { helped: most(plants, iron), sour: [], meat, isHelped };
}

function vegetablesIn(foods) {
  const greens = foods.filter(({ kind }) => kind === 'plant');
  if (total(greens, vitaminA) < LEAST.vitaminA) return null;
  const helped = most(greens, vitaminA), others = foods.filter((food) => !helped.includes(food));
  return { helped, fat: total(others, fatIn) >= LEAST_FAT ? most(others, fatIn) : [] };
}

const PAIRS = [
  ['iron', (foods) => {
    const { helped, sour, meat } = ironIn(foods) || {};
    if (!helped || sour.length + meat.length === 0) return null;
    const [who, does] = sour.length === 0 ? [capital(the(meat)), isMany(meat[0].name) ? 'help' : 'helps'] : [`The vitamin C in ${the(sour)}${meat.length > 0 ? ` and ${the(meat)}` : ''}`, meat.length > 0 ? 'both help' : 'helps'];
    return { helpers: [...sour, ...meat], helped, text: `${who} ${does} your body take in more of the iron in ${the(helped)}.` };
  }],
  ['vitaminA', (foods) => {
    const { helped, fat } = vegetablesIn(foods) || {};
    return helped && fat.length > 0 ? { helpers: fat, helped, text: `The fat in ${the(fat)} helps your body take in the vitamin A in ${the(helped)}.` } : null;
  }],
  ['amino', (foods) => {
    if (total(foods.filter(({ kind }) => kind !== 'plant'), ({ protein }) => protein) >= 5) return null;
    const find = (pattern, not, least) => most(foods.filter(({ name, protein }) => pattern.test(name) && !not?.test(name) && protein >= least), ({ protein }) => protein).slice(0, 1);
    const beans = find(BEANS, NOT_BEANS, 4), grains = find(GRAINS, BEANS, 3);
    return beans.length > 0 && grains.length > 0 ? { helpers: grains, helped: beans, text: `Together, ${the([...beans, ...grains])} have all the amino acids your body can't make itself.` } : null;
  }],
];

const keysOf = (foods) => foods.map(({ key }) => key);
const pairsOf = (foods) => PAIRS.map(([id, find]) => ({ id, ...find(foods) })).filter(({ text }) => text).map(({ helpers, helped, ...pair }) => ({ ...pair, helpers: keysOf(helpers), helped: keysOf(helped) }));

/**
 * What goes well together in a meal.
 * @returns {{ id: 'iron'|'vitaminA'|'amino', text: string, helpers: string[], helped: string[] }[]} helpers and helped: foods, by their key
 */
export function pairsIn(meal, results) {
  const foods = read(meal, results);
  return foods ? pairsOf(foods) : [];
}

// ── A day ──

/** "Snack" in the plan: "lunch", and "your snack" */
const slotOf = (type, i) => capital(String(type || '').replace(/[_-]+/g, ' ').trim().toLowerCase() || `meal ${i + 1}`);
const isSnack = ({ slot }) => /snack/i.test(slot);
const atMeal = (meal) => (isSnack(meal) ? 'in your snack' : `at ${meal.slot.toLowerCase()}`);
const sum = (foods, kind) => Math.round(total(foods, (food) => food[kind]));

// What to have instead of a food with little vitamin C: [the food, what instead, mg in 100 g of that the way it's eaten, foods to check it
// with, not for who leaves this out]. The server has all of these: see utils/substitute-table.js.
export const WITH_VITAMIN_C = [
  [/\b(?:mixed berries|blueberries)\b/, 'strawberries', 53, ['frozen mixed berries', 'blueberries'], /berr/], [/\bapples?\b/, 'oranges', 50, ['apples'], /orange|citrus/],
  [/\b(?:cucumbers?|zucchini|celery|eggplants?)\b/, 'capsicum', 120, ['cucumber', 'zucchini', 'celery', 'eggplant'], /capsicum|pepper/], [/\b(?:mixed vegetables|peas)\b/, 'broccoli', 44, ['frozen mixed vegetables', 'frozen peas'], /broccoli/],
];

// Fruit that's as good next to a meal as by itself
const WITH_A_MEAL = /\b(?:oranges?|mandarins?|kiwi ?fruits?|kiwis?|strawberr(?:y|ies)|grapefruits?|pineapple|papaya|pawpaw|mango(?:es)?|rockmelon|raspberr(?:y|ies))\b/;
const SOUR = [['a squeeze of lemon', /lemon|citrus/], ['some capsicum', /capsicum|pepper/], ['some tomatoes', /tomato/], ['some broccoli', /broccoli/]];
const SWEET = [['kiwi fruit', /kiwi/], ['strawberries', /berr/], ['an orange', /orange|citrus/]]; // for porridge and the like
/** "A squeeze of lemon or some capsicum": the first two that they don't leave out */
function twoOf(ideas, avoid) {
  const [first, second] = ideas.filter(([, word]) => !word.test(String(avoid || '').toLowerCase())).map(([text]) => text);
  if (!second) return capital(first || 'something with vitamin C');
  return `${capital(first)} or ${first.startsWith('some') ? second.replace('some ', '') : second}`;
}

// And for fibre, with what the food isn't: [the food, not when it's this, what instead, foods to check it with]
export const WITH_FIBRE = [
  [/\brice\b(?! (?:noodles?|vinegar|paper|milk|flour|cakes?|bran|bubbles?))/, /\b(?:brown|wild|red|black|arborio|sushi|risotto|cauliflower)\b/, 'brown rice', ['jasmine rice', 'white rice', 'basmati rice']],
  [/\b(?:pasta|spaghetti|penne|fusilli|macaroni|linguine|fettuccine|rigatoni|farfalle|spirals)\b/, /\b(?:wholemeal|whole ?wheat|whole ?grain|pulse|lentil|chickpea|gluten|sauce)\b/, 'wholemeal pasta', ['penne pasta', 'spaghetti']],
  [/\bwhite (?:bread|rolls?|wraps?)\b/, /\bgluten\b/, 'wholemeal bread', ['white bread', 'white wraps']],
];

const IDEAS = [
  // Iron from plants with nothing to help it
  (meals, { avoid }) => {
    const [meal] = meals.map((one) => ({ ...one, ...ironIn(one.foods) })).filter(({ helped, isHelped, foods }) => helped && !isHelped && !foods.some(({ isUnsure }) => isUnsure))
      .sort((a, b) => total(plantIron(b.foods), iron) - total(plantIron(a.foods), iron));
    if (!meal) return null;
    const helped = the(meal.helped), slot = isSnack(meal) ? 'your snack' : meal.slot.toLowerCase(), would = 'would help your body take in more of it.';
    const fruit = !isSnack(meal) && meals.filter(isSnack).flatMap(({ foods }) => foods).find(({ name, has }) => WITH_A_MEAL.test(name) && has.vitaminC >= LEAST_C);
    if (fruit) return { id: 'iron', text: `Have the ${fruit.name} from your snack with ${slot}. Its vitamin C helps your body take in more of the iron in ${helped}.` };
    const missing = `${capital(slot)} has iron from ${helped}, but little vitamin C to go with it.`, left = String(avoid || '').toLowerCase();
    const [swap] = [...meal.foods].sort((a, b) => b.grams - a.grams).flatMap((food) => WITH_VITAMIN_C.filter(([pattern, , has, , not]) => pattern.test(food.name) && !not.test(left) && has * food.grams / 100 >= LEAST_C).map(([, to]) => ({ food, to })));
    if (swap) return { id: 'iron', text: `${missing} ${capital(swap.to)} instead of the ${swap.food.name} ${would}`, swap: { key: swap.food.key, index: meal.index, wish: swap.to } };
    return { id: 'iron', text: `${missing} ${twoOf(isSnack(meal) || meal.slot === 'Breakfast' ? SWEET : SOUR, avoid)} ${would}` };
  },
  // White rice, pasta or bread on a day with little fibre
  (meals, { fibre, avoid }) => {
    if (fibre.grams >= fibre.aim - FIBRE_ROOM) return null;
    const white = meals.flatMap((meal) => meal.foods.map((food) => ({ ...food, meal, instead: WITH_FIBRE.find(([pattern, not, to]) => pattern.test(food.name) && !not.test(food.name) && !String(avoid || '').toLowerCase().includes(to))?.[2] }))).filter(({ instead }) => instead).sort((a, b) => b.grams - a.grams)[0];
    return white ? { id: 'fibre', text: `The day comes to about ${fibre.grams}g of fibre, and ${fibre.aim}g is suggested. ${capital(white.instead)} ${atMeal(white.meal)} instead of ${white.name} would add some.`, swap: { key: white.key, index: white.meal.index, wish: white.instead } } : null;
  },
  // Most of the protein in one meal
  (meals) => {
    const main = meals.filter((meal) => !isSnack(meal)).sort((a, b) => a.protein - b.protein), least = main[0], top = main.at(-1);
    if (main.length < 2 || least.protein >= LITTLE_PROTEIN || least.protein >= total(main.slice(1), ({ protein }) => protein) / (main.length - 1) / 2) return null;
    const snack = meals.filter(isSnack).flatMap(({ foods }) => foods).filter(({ protein }) => protein >= 6).sort((a, b) => b.protein - a.protein)[0], [low, high] = [least, top].map(({ slot }) => slot.toLowerCase());
    return { id: 'protein', text: `${least.slot} has ${least.protein}g of protein and ${high} ${top.protein}g. ${snack ? `Having the ${snack.name} from your snack with ${low}` : `A little more at ${low} and less at ${high}`} would spread it more evenly.` };
  },
  // Orange and dark green vegetables without fat
  (meals) => {
    const meal = meals.map((one) => ({ ...one, ...vegetablesIn(one.foods) })).find(({ helped, fat }) => helped && fat.length === 0);
    return meal ? { id: 'vitaminA', text: `${meal.slot} has vitamin A from ${the(meal.helped)}, but little fat to go with it. A teaspoon of olive oil would help your body take it in.` } : null;
  },
];

/**
 * How a day's meals fit together.
 * @param {object} day - From the plan
 * @param {object} results
 * @param {{ gender?: string, avoid?: string }} about - Of the person, from the setup form
 * @returns {{ pairs, meals, isEven, fibre, sources, ideas, tea }|null} Null for an older plan.
 *   pairs: pairsIn() of every meal, with its slot and its place in the day. meals: [{ slot, protein, fibre }] in grams, and protein for the day.
 *   isEven: the protein is spread over the main meals. fibre: { grams, aim, isEnough }.
 *   sources: [{ id, name, text }] where the vitamins and minerals come from. One that isn't there isn't known to be missing.
 *   ideas: [{ id, text, swap?: { key, index, wish } }] at most two. wish: what to have instead. tea: there's iron from plants, which tea and coffee get in the way of
 */
export function dayTogether(day, results, { gender, avoid } = {}) {
  const planned = (day?.meals || []).map((meal, index) => ({ meal, index })).filter(({ meal }) => meal?.items?.length > 0);
  const meals = planned.map(({ meal, index }) => { const foods = read(meal, results); return foods && { index, slot: slotOf(meal.type, index), foods, protein: sum(foods, 'protein'), fibre: sum(foods, 'fibre') }; });
  if (meals.length === 0 || meals.some((meal) => !meal)) return null;

  const main = meals.filter((meal) => !isSnack(meal)), average = total(main, ({ protein }) => protein) / main.length;
  const aim = FIBRE[gender] || FIBRE.female, grams = Math.round(total(meals, ({ foods }) => total(foods, (food) => food.fibre))), fibre = { grams, aim, isEnough: grams >= aim };
  const sources = NUTRIENTS.map(({ id, name, least }) => {
    const of = ({ has }) => has[id], from = meals.map((meal) => ({ meal, amount: total(meal.foods, of) })).filter(({ amount }) => amount >= least).sort((a, b) => b.amount - a.amount).slice(0, 3);
    return { id, name, text: from.map(({ meal }) => `${listed(most(meal.foods, of).map((food) => food.name))} ${atMeal(meal)}`).join(', ') };
  }).filter(({ text }) => text);
  return {
    pairs: meals.flatMap(({ slot, index, foods }) => pairsOf(foods).map((pair) => ({ slot, place: index, ...pair }))),
    meals: meals.map(({ slot, protein, fibre: own }) => ({ slot, protein, fibre: own })),
    protein: Math.round(total(meals, ({ foods }) => total(foods, (food) => food.protein))),
    isEven: main.length > 1 && main.every(({ protein }) => protein >= average * EVEN), fibre, sources,
    ideas: IDEAS.map((idea) => idea(meals, { avoid, fibre })).filter(Boolean).slice(0, MOST_IDEAS),
    tea: meals.some(({ foods }) => total(plantIron(foods), iron) >= LEAST.iron),
  };
}

// ── A swap ──

const LOST = {
  iron: (before, foods) => { const now = ironIn(foods); return now && !now.isHelped && `That leaves the iron in ${the(now.helped)} without ${before.sour.length > 0 ? 'much vitamin C' : 'anything'} to go with it.`; },
  vitaminA: (_, foods) => { const now = vegetablesIn(foods); return now && now.fat.length === 0 && `That leaves the vitamin A in ${the(now.helped)} without much fat to go with it.`; },
};

/**
 * What a swap does for the pairs in its meals, before it's made. See differenceOf() in helpers/swap.js.
 * @returns {{ made: string[], lost: string[] }}
 */
export function pairChanges({ results }, { key, option, at }) {
  const made = new Set(), lost = new Set(), target = option.key || option.result?.normalizedKey, next = option.result ? { ...results, [target]: results[target] || option.result } : results;
  for (const { id, meal } of at) {
    const before = read(meal, results), after = option.items?.[id] && next[target] ? read({ ...meal, items: withItem(meal.items, key, option.items[id]) }, next) : null;
    if (!before || !after) continue;
    const had = pairsOf(before), has = pairsOf(after);
    has.filter((pair) => !had.some((one) => one.id === pair.id)).forEach(({ text }) => made.add(text));
    had.filter((pair) => !has.some((one) => one.id === pair.id)).forEach((pair) => { const text = LOST[pair.id]?.(ironIn(before), after); if (text) lost.add(text); });
  }
  return { made: [...made].slice(0, 2), lost: [...lost].slice(0, 2) };
}
