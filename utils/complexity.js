/**
 * utils/complexity.js
 * ====================
 * How involved someone likes breakfast, lunch and dinner to be: Simple, Intermediate or Advanced, each by itself. It isn't about
 * the number of steps. It decides what kind of dish is on the menu, how many foods and seasonings are bought for it, how its taste
 * is built up, and which techniques the recipe uses. web/src/helpers/complexity.js has the same levels, for the setup form.
 *
 * What a level never changes: what they can't eat, the targets, and what the shop may cost.
 */

'use strict';

// foods and tastes: how many of each a meal has, without salt, pepper and olive oil. more: what it adds to the shop, next to a simple
// meal (see shopSizeFor() in utils/budget.js). menu: for the AI that thinks of the dishes. recipe: for the one that writes them down.
const LEVELS = {
  simple: {
    more: 0, foods: [3, 5], tastes: [1, 3], steps: [1, 6], minutes: [0, 35],
    menu: 'quick and straightforward. 10 to 25 minutes, one pan, pot or bowl, and hardly any chopping. One clear idea for its taste, such as garlic and lemon, or soy sauce and ginger',
    recipe: `- Quick and straightforward: 3 to 5 steps and no more than 25 minutes in all, with one pan, one pot or one bowl wherever that can be.
- Hardly any preparation, and nothing that has to be watched for long.
- Few things in it doesn't mean little taste. Let the seasonings do the work: rub them on before frying, or stir them into a quick dressing.`,
  },
  intermediate: {
    more: 1, foods: [4, 7], tastes: [3, 5], steps: [4, 9], minutes: [15, 65], techniques: 1,
    menu: 'a proper home-cooked dish. 30 to 45 minutes, with a sauce, marinade, dressing or spice mix that\'s made for it, and something fresh or crunchy to finish',
    recipe: `- A proper home-cooked dish: 5 to 8 steps, 30 to 45 minutes.
- Make its sauce, marinade, dressing or spice mix from the ingredients in a step of its own, and say what it should taste like.
- Have two things on the go where that saves time, and finish with something fresh or crunchy from the list.`,
  },
  advanced: {
    more: 2, foods: [5, 9], tastes: [4, 8], steps: [7, 14], minutes: [35, 240], techniques: 3,
    menu: 'a dish for someone who loves to cook. 45 to 90 minutes, with two or three parts that belong together (the main, a side, and a sauce, salsa or pickle), each seasoned by itself, and real technique: braising, slow roasting, searing with a pan sauce, toasting spices, reducing, charring, quick pickling',
    recipe: `- For someone who loves to cook: 8 to 12 steps, 45 to 90 minutes.
- The dish has two or three parts that belong together, such as the main, a side, and a sauce, salsa or pickle, each seasoned by itself. Start the first step of a part with its name: "For the salsa: ...".
- Use the techniques that make the difference in this dish, and say how: salting ahead, marinating, toasting and grinding spices, searing and then cooking slowly, deglazing and reducing, charring, quick pickling, resting. Say what to look, smell and listen for, not only the minutes.
- Put the steps in an order that works in a real kitchen: what can be done ahead, and what to do while something else cooks, so that all of it is ready together.
- Only use what an ordinary kitchen has: a stove, an oven, pans, and a blender at most. No deep-frying, and nothing with raw egg, meat or fish in it to eat.
- A marinade that raw meat, fish or poultry was in is boiled for a full minute or thrown out.`,
  },
};
const FIELDS = { Breakfast: 'breakfastLevel', Lunch: 'lunchLevel', Dinner: 'dinnerLevel' };
const USUAL = { Breakfast: 'simple', Lunch: 'simple', Dinner: 'intermediate' };
const an = (level) => `${level === 'simple' ? 'a' : 'an'} ${level} meal`;
const isLevel = (level) => typeof level === 'string' && Object.hasOwn(LEVELS, level);

/** The level of each main meal: { Breakfast, Lunch, Dinner }. form: formData, with breakfastLevel, lunchLevel and dinnerLevel */
const levelsIn = (form) => Object.fromEntries(Object.entries(FIELDS).map(([meal, field]) => [meal, isLevel(form?.[field]) ? form[field] : USUAL[meal]]));

/** The level of a meal by its type. Snacks are always simple. */
const levelOf = (levels, type) => levels[String(type || '').split(' ')[0]] || 'simple';

/** How much more the main meals take than simple ones: 0 to 6 */
const moreOf = (levels) => Object.keys(FIELDS).reduce((sum, meal) => sum + LEVELS[levels[meal]].more, 0);

/** For the AI: "How involved each meal is: Breakfast simple, Lunch simple, Dinner advanced." */
function describeLevels(levels, { meals, isSmall = false }) {
  const said = [...new Set(meals)].map((type) => `${type} ${levelOf(levels, type)}`);
  const isRich = isSmall && Object.values(levels).includes('advanced');
  return `How involved each meal is: ${said.join(', ')}.${isRich ? ' On this budget an advanced dish is about technique, time and spices, and not dearer foods.' : ''}`;
}

/** What the levels are, for the AI that thinks of the dishes. withNumbers: also how many foods and seasonings a meal has */
const levelRules = ({ withNumbers = false } = {}) => Object.entries(LEVELS).map(([level, { menu, foods, tastes }]) => `- ${level}: ${menu}.${withNumbers ? ` ${foods.join(' to ')} foods and ${tastes.join(' to ')} seasonings.` : ''}`).join('\n');

// ── What a recipe says ──

const TECHNIQUES = ['sear', 'brown(?:s|ed|ing)?\\b(?! (?:rice|onions?|sugar|lentils?|bread))', 'caramelis', 'toast(?:ed|ing)?\\b', 'bloom', 'until fragrant', 'deglaz', 'reduc', 'brais', 'roast', 'resting', 'rest (?:for|it|the)\\b', 'let .{2,30}\\brest\\b', 'char(?:s|red|ring)?\\b', 'marinat', 'pickl', 'poach',
  'simmer', 'whisk', 'emulsif', 'glaz', 'crisp', 'cure', 'fold', 'infus', 'bast', 'sweat', 'soften', 'render', 'blister', 'steam', 'grill', 'bak(?:e|es|ed|ing)\\b(?! (?:tray|paper|dish|powder|soda))', 'strain', 'blend', 'pound', 'grind', 'knead', 'rub', 'dry-?salt', 'confit'].map((word) => new RegExp(`\\b${word}`, 'i'));
/** What's off about a recipe for its level, in words for the log and for the AI's second try. Nothing without a level. */
function levelProblems({ instructions, ...recipe }, level) {
  if (!isLevel(level)) return [];
  const { steps: [fewest, most], minutes: [least, longest], techniques = 0 } = LEVELS[level], minutes = minutesIn({ ...recipe, instructions }), text = instructions.join(' ');
  const used = techniques > 0 ? TECHNIQUES.filter((word) => word.test(text)).length : 0;
  return [
    ...(instructions.length < fewest || instructions.length > most ? [`it has ${instructions.length} steps, for ${an(level)}`] : []),
    ...(minutes && (minutes < least || minutes > longest) ? [`it takes ${minutes} minutes, for ${an(level)}`] : []),
    ...(used < techniques ? [`it has hardly any technique, for ${an(level)}`] : []),
  ];
}

const LONGEST = 480;
const TIME = /(\d+)(?:\s*(?:to|–|-)\s*(\d+))?\s*(min(?:ute)?s?|h(?:ou)?rs?)\b/gi;
const NOBODY_WAITS = /\b(?:overnight|soak\w*|fridge|chill\w*|marinat\w*|freez\w*|refrigerat\w*|ahead|the (?:day|night) before)\b/i;
/** How long a recipe takes in minutes: what it says itself, but never less than its longest step. Null when it doesn't say. */
function minutesIn({ minutes, instructions = [] }) {
  const said = parseFloat(minutes);
  if (!(said > 0 && said <= LONGEST)) return null;
  const waits = instructions.flatMap((step) => step.split(/(?<=[.!?])\s+/)).filter((sentence) => !NOBODY_WAITS.test(sentence))
    .flatMap((sentence) => [...sentence.matchAll(TIME)].map(([, from, to, unit]) => Number(to || from) * (/^h/i.test(unit) ? 60 : 1)));
  return Math.round(Math.max(said, ...waits.filter((wait) => wait <= LONGEST)));
}

module.exports = { LEVELS, isLevel, levelsIn, levelOf, moreOf, describeLevels, levelRules, levelProblems, minutesIn };
