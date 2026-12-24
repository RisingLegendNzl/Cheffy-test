/**
 * utils/focus.js
 * ===============
 * A menu with a focus: "Libido-focused menu" in the setup form. What food can do for that is slow and modest at best: it goes by
 * way of the heart and the blood vessels, enough energy and fat, zinc and magnesium, and no single food is proven to do anything.
 * So a focus is a way of eating with certain foods in it, and that's all the AI hears and the plan says.
 *
 * The foods come from the Nutrition Coach skill (azanko/nutrition-coach-skill, MIT), for what shops here sell.
 *
 * It comes after everything somebody needs: what they can't have, the dishes they ask for, the targets and the budget. The foods
 * in it are still put on the list by code when the AI forgot them. web/src/helpers/focus.js has the same groups, and says what a
 * plan has of them.
 */

'use strict';

const { needsIn, notAllowed } = require('./food-needs');

const ADULT = 18, MOST_PARTS = 3, WEEK = 7;

// say: for the AI. cheap and good: what goes on the list for it on a small budget and on the others, the first that will do. portion:
// grams as it's bought. aWeek: on how many days of a week, at least. dear: not on a small budget. instead: for who can't have any
const GROUPS = {
  oilyFish: { say: 'oily fish', role: 'protein', portion: 120, aWeek: 2, instead: 'plantOmega', dear: /\b(?:fillets?|smoked|steaks?)\b/i,
    pattern: /\b(?:salmon|trout|sardines?|mackerel|herring|kippers?|anchov(?:y|ies))\b/i, cheap: ['canned sardines', 'canned salmon'], good: ['salmon fillets', 'canned sardines', 'canned salmon'] },
  plantOmega: { say: 'chia seeds, linseed or walnuts', role: 'fat', portion: 15, aWeek: 5, pattern: /\b(?:walnuts?|chia|linseeds?|flax ?seeds?|hemp)\b/i, cheap: ['chia seeds', 'linseed'], good: ['walnuts', 'chia seeds', 'linseed'] },
  greens: { say: 'dark leafy greens or beetroot', role: 'veg', portion: 70, aWeek: 4,
    pattern: /\b(?:beetroots?|rocket|spinach|silverbeet|kale|celery|bok choy|pak choy|cos lettuce|watercress|salad leaves|mixed leaves)\b/i, cheap: ['frozen spinach', 'canned beetroot', 'celery'], good: ['baby spinach', 'beetroot', 'rocket'] },
  beans: { say: 'lentils, chickpeas or beans', role: 'protein', portion: 110, aWeek: 2,
    pattern: /\b(?:lentils?|chickpeas?|(?:black|kidney|cannellini|butter|white|borlotti|navy|pinto|mixed|baked) beans?|bean mix|split peas?|edamame)\b/i, cheap: ['canned chickpeas', 'dried brown lentils', 'canned black beans'], good: ['canned chickpeas', 'canned black beans', 'dried brown lentils'] },
  nuts: { say: 'nuts or seeds', role: 'fat', portion: 20, aWeek: 5,
    pattern: /\b(?:almonds?|cashews?|walnuts?|hazelnuts?|pistachios?|pecans?|brazil nuts?|mixed nuts|(?:pumpkin|sunflower|sesame|chia|hemp) seeds?|pepitas|tahini)\b/i, cheap: ['sunflower seeds', 'pumpkin seeds'], good: ['pumpkin seeds', 'cashews', 'almonds', 'sunflower seeds'] },
  zinc: { say: 'seafood, lean red meat, chicken thigh, tofu or pumpkin seeds', role: 'protein', portion: 120, aWeek: 3, dear: /\b(?:steaks?|lamb|oysters?|mussels?|prawns?|kangaroo|veal)\b/i,
    pattern: /\b(?:beef(?! (?:stock|broth|flavou?r\w*))|(?:sirloin|rump|scotch|porterhouse|eye) (?:steaks?|fillets?)|lamb|kangaroo|veal|mussels?|oysters?(?! (?:sauce|mushrooms?))|prawns?|chicken thighs?|pumpkin seeds?|pepitas|tofu)\b/i, cheap: ['chicken thigh fillets', 'lean beef mince', 'firm tofu', 'pumpkin seeds'], good: ['lean beef mince', 'prawns', 'chicken thigh fillets', 'firm tofu', 'pumpkin seeds'] },
  grains: { say: 'whole grains', role: 'carbs', portion: 60, aWeek: 5, pattern: /\b(?:brown rice|quinoa|oats|buckwheat|bulgur|barley|freekeh|whole ?(?:meal|grain|wheat)|multigrain|rye bread)\b/i, cheap: ['rolled oats', 'brown rice'], good: ['brown rice', 'quinoa', 'rolled oats'] },
  colour: { say: 'berries, citrus or kiwi fruit', role: 'fruit', portion: 110, aWeek: 4,
    pattern: /\b(?:berries|strawberr(?:y|ies)|blueberr(?:y|ies)|raspberr(?:y|ies)|blackberr(?:y|ies)|oranges?(?! juice)|mandarins?|grapefruits?|kiwi ?fruits?|kiwis?|pomegranates?|cherr(?:y|ies)|watermelon)\b/i, cheap: ['oranges', 'frozen mixed berries'], good: ['strawberries', 'oranges', 'frozen mixed berries'] },
  cocoa: { say: 'cocoa or a little dark chocolate', role: 'flavour', portion: 12, aWeek: 3, pattern: /\b(?:cocoa|cacao|dark chocolate)\b/i, cheap: ['cocoa powder'], good: ['dark chocolate', 'cocoa powder'] },
};

// groups: what has to be in the plan. more: what's welcome too, for the AI. rules: how to cook for it
const PARTS = {
  circulation: { name: 'heart and circulation', groups: ['oilyFish', 'greens'], more: ['beans', 'nuts', 'grains'], rules: ['plenty of vegetables', 'olive oil or avocado more than butter and cream', 'little salt and processed meat'] },
  minerals: { name: 'zinc and magnesium', groups: ['zinc', 'nuts'], more: ['beans', 'grains', 'greens', 'cocoa'], rules: ['something with zinc and something with magnesium every day'] },
  dense: { name: 'nutrient-dense foods', groups: ['greens', 'colour'], more: ['beans', 'nuts', 'grains'], rules: ['as many different vegetables and fruits as the list has room for', 'little that\'s fried or mostly sugar'] },
  wellbeing: { name: 'general wellbeing', groups: ['grains', 'beans'], more: ['greens', 'colour', 'nuts'], rules: ['some protein, a whole grain or a starchy vegetable, two handfuls of vegetables and a little good fat in each main meal'] },
  omega3: { name: 'oily fish', groups: ['oilyFish'], more: ['plantOmega'], rules: ['fish that\'s baked, grilled or straight from the tin'] },
  fruit: { name: 'colourful fruit and cocoa', groups: ['colour', 'cocoa'], more: [], rules: ['fruit as it is, not as juice or jam'] },
  light: { name: 'lighter dinners', groups: [], more: [], rules: ['dinner is the lightest main meal, and nothing in it is fried', 'little cream and cheese in it', 'the rich dishes are for lunch'] },
};
const CHOICES = { mix: ['circulation', 'minerals', 'dense'], ...Object.fromEntries(['circulation', 'minerals', 'dense', 'wellbeing'].map((id) => [id, [id]])) };

const NONE = Object.freeze({ id: '', parts: [], any: false, isLight: false });
const listed = (words, word = 'and') => (words.length > 2 ? `${words.slice(0, -1).join(', ')}, ${word} ${words.at(-1)}` : words.join(` ${word} `));

/**
 * The focus somebody chose. For adults only: without an age there's none either.
 * @param {object} [form] - formData: focus ('mix', one of the parts, or 'own' with up to three in focusParts) and age
 * @returns {{ id: string, parts: string[], any: boolean, isLight: boolean }}
 */
function focusIn(form) {
  if (!(Number(form?.age) >= ADULT)) return NONE;
  const own = form.focus === 'own' && Array.isArray(form.focusParts) ? [...new Set(form.focusParts)].filter((id) => typeof id === 'string' && Object.hasOwn(PARTS, id)).slice(0, MOST_PARTS) : [];
  const parts = Object.hasOwn(CHOICES, form.focus || '') ? CHOICES[form.focus] : own;
  return parts.length > 0 ? { id: form.focus, parts, any: true, isLight: parts.includes('light') } : NONE;
}

const nameOf = ({ parts }) => listed(parts.map((id) => PARTS[id].name));
const isSmall = (form) => form?.costPriority === 'Extreme Budget';

/** The foods of a group they can have, the best one first, or those of the one that takes its place. */
function foodsIn(id, { limits, form }) {
  const group = GROUPS[id], foods = group[isSmall(form) ? 'cheap' : 'good'].filter((food) => !notAllowed(food, limits));
  if (foods.length > 0) return { id, foods };
  return group.instead ? foodsIn(group.instead, { limits, form }) : null;
}

/** The groups a focus is about that they can have, each once: [{ id, foods }] */
function groupsOf(ids, about) {
  const known = new Map();
  for (const found of ids.map((id) => foodsIn(id, about))) if (found && !known.has(found.id)) known.set(found.id, found);
  return [...known.values()];
}
const daysFor = (id, days) => Math.max(1, Math.round(GROUPS[id].aWeek * days / WEEK));
const everyTime = (many, days) => (many >= days ? (days === 1 ? '' : 'every day') : many === 1 ? 'on 1 day' : `on ${many} days`);

/** What a group is called for someone who can't have all of it: only the foods that are left. */
const saidOf = ({ id, foods }, limits) => (limits.any && [...GROUPS[id].good, GROUPS[id].say].some((food) => notAllowed(food, limits)) ? listed(foods, 'or') : GROUPS[id].say);

/**
 * What the AI hears about it. An empty text without a focus.
 * @param {object} focus - From focusIn()
 * @param {{ limits?: object, formData?: object, days?: number, isDay?: boolean }} about - isDay: for the meals of one day, when the shopping is done
 */
function describeFocus(focus, { limits = needsIn(), formData, days = WEEK, isDay = false } = {}) {
  if (!focus.any) return '';
  const rules = focus.parts.flatMap((id) => PARTS[id].rules).filter((rule) => !limits.any || !notAllowed(rule, limits)), about = { limits, form: formData };
  const intro = `The focus of the menu is ${nameOf(focus)}${rules.length > 0 ? `. That means ${rules.join('; ')}` : ''}.`;
  if (isDay) return `${intro} Do that as far as the foods on the list allow, in dishes people love. Don't mention the focus or anybody's health in a name.`;
  const groups = groupsOf(focus.parts.flatMap((id) => PARTS[id].groups), about), more = groupsOf(focus.parts.flatMap((id) => PARTS[id].more), about).filter(({ id }) => !groups.some((one) => one.id === id));
  return [
    intro,
    groups.length > 0 && `It has to have ${groups.map((group) => `${saidOf(group, limits)}${everyTime(daysFor(group.id, days), days) ? ` ${everyTime(daysFor(group.id, days), days)}` : ''} (${group.foods.slice(0, 3).join(', ')})`).join('; ')}.`,
    more.length > 0 && `Welcome too: ${more.map((group) => saidOf(group, limits)).join('; ')}.`,
    'This comes after what they can\'t eat, the dishes they ask for, the targets and the budget, and only in dishes people love. No alcohol. Don\'t mention the focus or anybody\'s health in a name.',
  ].filter(Boolean).join(' ');
}

/** Some days, spread out: 2 of 7 are the 2nd and the 6th */
const spread = (many, days) => Array.from({ length: many }, (_, i) => Math.min(days, Math.max(1, Math.round((i + 0.5) * days / many + 0.5))));

/**
 * The list with what the focus is about. A food for it that's on there already stays on, whatever comes off for the budget, and
 * what the AI forgot is put on.
 * @param {{ foods: object[] }} list - With the menu, from tidyWeek() in utils/week-list.js
 * @param {{ focus: object, limits: object, formData: object, days: number, isAtHome: (name: string) => boolean }} about
 */
function withFocus({ foods, ...rest }, { focus, limits, formData, days, isAtHome }) {
  const next = [...foods];
  for (const { id, foods: ideas } of focus.any ? groupsOf(focus.parts.flatMap((part) => PARTS[part].groups), { limits, form: formData }) : []) {
    const { pattern, dear, portion, role } = GROUPS[id], often = daysFor(id, days);
    let at = next.findIndex(({ key }) => pattern.test(key) && !(isSmall(formData) && dear?.test(key) && !ideas.includes(key)));
    if (at < 0) at = next.push({ key: ideas[0], role, amount: 0, days: [], usual: null, atHome: isAtHome(ideas[0]) }) - 1;
    const food = next[at], on = new Set(food.days);
    for (const day of [...spread(often, days), ...Array.from({ length: days }, (_, i) => i + 1)]) if (on.size < often) on.add(day);
    next[at] = { ...food, amount: Math.max(food.amount, often * portion), days: [...on].sort((a, b) => a - b), ...(!food.asked && { asked: true, focus: true }) };
  }
  return { ...rest, foods: next };
}

module.exports = { focusIn, describeFocus, withFocus, GROUPS, PARTS };
