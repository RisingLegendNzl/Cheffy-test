// web/src/helpers/needs.js
// What someone doesn't eat, in the setup form and in words. The server decides what that means for a food or a label: see
// utils/food-needs.js, which has the same ids.

export const DIETS = [
  { value: '', label: 'I eat everything' },
  { value: 'vegetarian', label: 'Vegetarian' },
  { value: 'vegan', label: 'Vegan' },
  { value: 'pescatarian', label: 'Pescatarian (fish, but no meat)' },
];
export const ALLERGIES = [
  { id: 'gluten', label: 'Gluten or wheat' }, { id: 'milk', label: 'Milk' }, { id: 'egg', label: 'Egg' }, { id: 'peanut', label: 'Peanuts' }, { id: 'treenut', label: 'Tree nuts' },
  { id: 'soy', label: 'Soy' }, { id: 'sesame', label: 'Sesame' }, { id: 'fish', label: 'Fish' }, { id: 'shellfish', label: 'Shellfish' }, { id: 'lupin', label: 'Lupin' },
];
const allergyName = (id) => (ALLERGIES.find((one) => one.id === id)?.label || id).toLowerCase();
// What each diet leaves out anyway
const COVERED = { vegetarian: ['meat', 'fish', 'shellfish'], pescatarian: ['meat'], vegan: ['meat', 'fish', 'shellfish', 'milk', 'egg', 'honey'] };

const listed = (names, word = 'and') => (names.length > 1 ? `${names.slice(0, -1).join(', ')} ${word} ${names.at(-1)}` : names[0]);
const capital = (text) => text.charAt(0).toUpperCase() + text.slice(1);
const wordsOf = (text) => String(text || '').toLowerCase().split(/[,;\n]|\band\b/).map((word) => word.trim()).filter(Boolean);

/** Only that part of the form, for the server. Null when they eat everything. */
export function needsOf(form) {
  const diet = form?.diet || '', allergies = Array.isArray(form?.allergies) ? form.allergies : [], avoid = String(form?.avoid || '').trim();
  return diet || allergies.length > 0 || avoid ? { diet, allergies, avoid } : null;
}

/** "Vegetarian, no gluten or wheat, no mushrooms" */
export function describeNeeds({ diet, allergies = [], avoid = [] }) {
  const parts = [DIETS.find(({ value }) => value && value === diet)?.label.replace(/ \(.*/, ''), ...allergies.map((id) => `no ${allergyName(id)}`), ...(Array.isArray(avoid) ? avoid : wordsOf(avoid)).map((word) => `no ${word}`)].filter(Boolean);
  return parts.length > 0 ? capital(parts.join(', ')) : '';
}

const SAID = [
  ['an allergy', /\ballerg|\bintoleran|\banaphyla/i, ({ allergies }) => allergies.length > 0],
  ['gluten free', /\bgluten[- ]?free\b|\bno (?:gluten|wheat)\b|\bco?eliac\b/i, ({ allergies }) => allergies.includes('gluten')],
  ['dairy free', /\b(?:dairy|milk|lactose)[- ]?free\b|\bno (?:dairy|milk|lactose)\b|\blactose intoleran/i, ({ allergies, diet }) => allergies.includes('milk') || diet === 'vegan'],
  ['nut free', /\bnut[- ]?free\b|\bno (?:pea|tree )?nuts\b/i, ({ allergies }) => ['peanut', 'treenut'].some((id) => allergies.includes(id))],
  ['vegan', /\b(?:vegan|plant[- ]based)\b/i, ({ diet }) => diet === 'vegan'],
  ['vegetarian', /\b(?:vegetarian|meat[- ]?free|no meat)\b/i, ({ diet }) => ['vegetarian', 'vegan'].includes(diet)],
  ['pescatarian', /\bpescatarian\b/i, ({ diet }) => Boolean(diet)],
];
/** What a text under "What do you feel like eating?" says about their diet that isn't set yet: ["an allergy", "gluten free"]. */
export function needsSaid(text, form) {
  const set = { diet: form?.diet || '', allergies: form?.allergies || [] };
  return SAID.filter(([, pattern, isSet]) => pattern.test(text || '') && !isSet(set)).map(([name]) => name);
}

/** What they need now that a plan was never checked for: ["milk", "a vegan diet"]. Plans from before 25 December 2026 have no record. */
export function notCheckedFor(about, form) {
  const { diet = '', allergies = [], avoid = [] } = about?.needs || {}, now = needsOf(form);
  if (!now) return [];
  const covered = new Set([...allergies, ...(COVERED[diet] || [])]);
  return [
    ...now.allergies.filter((id) => !covered.has(id)).map(allergyName),
    ...(now.diet && COVERED[now.diet].some((kind) => !covered.has(kind)) ? [`a ${now.diet} diet`] : []),
    ...wordsOf(now.avoid).filter((word) => !avoid.includes(word)),
  ];
}

/**
 * What a plan did about them, for the card on the Shopping screen.
 * @param {{ needs: object|null }} about - From the server, see generate-full-plan.js
 * @returns {{ id: string, label: string, value: string, note?: string }[]|null}
 */
export function needsRows(about) {
  const { needs } = about || {};
  if (!needs) return null;
  const { notUsed = [], unsure = [] } = needs, missing = [...new Set(unsure.map(({ say }) => say))];
  return [
    { id: 'kept', label: 'Kept out', value: describeNeeds(needs) },
    notUsed.length > 0 && { id: 'notUsed', label: 'Asked for, not used', value: String(notUsed.length), note: `${capital(listed(notUsed.map(({ food, say }) => (say === food ? food : `${food} (${say})`))))}.` },
    unsure.length > 0 && { id: 'unsure', label: 'Left out to be safe', value: String(unsure.length), note: `${capital(listed(unsure.map(({ food }) => food)))}. No label showed ${unsure.length === 1 ? 'it was' : 'they were'} free from ${listed(missing, 'or')}.` },
    { id: 'pack', label: 'Still read the pack', value: '', note: 'Cheffy goes by the names of foods and by the labels it can read. Products change, and a factory or kitchen can leave traces.' },
  ].filter(Boolean);
}
