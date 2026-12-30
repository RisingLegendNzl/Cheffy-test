// web/src/helpers/order.js
// The order docket in plan setup: what somebody chose, written the way a kitchen writes an order. The quantity comes first, then what it is.

import { CHECKS } from './setupChecks.js';
import { budgetFor } from './budget.js';
import { levelsText } from './complexity.js';
import { takesPostcode } from './countries.js';
import { focusName, isAdult } from './focus.js';
import { ACTIVITIES, GOALS } from './goals.js';
import { ALLERGIES } from './needs.js';
import { dailyTargets } from './targets.js';

/** The stations of plan setup, in the order they're filled in. */
export const STATIONS = [
  { id: 'you', label: 'You', title: 'About you' },
  { id: 'goal', label: 'Goal', title: 'Your goal' },
  { id: 'diet', label: 'Diet', title: 'Diet and allergies' },
  { id: 'meals', label: 'Meals', title: 'Days and meals' },
  { id: 'shop', label: 'Shop', title: 'Shop and budget' },
  { id: 'taste', label: 'Taste', title: 'What you feel like' },
];

const listed = (words, word) => (words.length > 1 ? `${words.slice(0, -1).join(', ')} ${word} ${words.at(-1)}` : words[0]);
const number = (value) => (Number.isFinite(parseFloat(value)) ? parseFloat(value) : null);

function youLine({ weight, height, age, measurementUnits }) {
  const kg = number(weight), cm = number(height), years = number(age), isImperial = measurementUnits === 'imperial', inches = Math.round(cm / 2.54);
  const tall = cm && (isImperial ? `${Math.floor(inches / 12)} ft ${inches % 12} in` : `${cm} cm`);
  return { amount: kg ? String(isImperial ? Math.round(kg * 2.20462) : kg) : '?', says: [isImperial ? 'lb' : 'kg', tall, years && `${years} ${years === 1 ? 'year' : 'years'} old`].filter(Boolean).join(', ') };
}

function goalLine(form) {
  const targets = dailyTargets(form), goal = GOALS.find(({ value }) => value === form.goal), activity = ACTIVITIES.find(({ value }) => value === form.activityLevel);
  return { amount: targets ? targets.calories.toLocaleString('en-NZ') : '?', says: `kcal a day${goal ? `, ${goal.why}` : ''}`, more: [activity?.label, targets && `${targets.protein}\u00a0g protein, ${targets.fat}\u00a0g fat, ${targets.carbs}\u00a0g carbs`].filter(Boolean).join('. ') };
}

const DIET_OUT = { vegetarian: 'meat or fish', vegan: 'animal products', pescatarian: 'meat' };
function dietLine({ diet, allergies = [], avoid = '' }) {
  const foods = [...ALLERGIES.filter(({ id }) => allergies.includes(id)).map(({ label }) => label.toLowerCase()), ...avoid.split(/[,;\n]/).map((word) => word.trim()).filter(Boolean)];
  if (!diet && foods.length === 0) return { amount: 'All', says: 'foods are fine' };
  return { amount: 'No', says: [DIET_OUT[diet], foods.length > 0 && `${DIET_OUT[diet] ? 'or ' : ''}${listed(foods, 'or')}`].filter(Boolean).join(', ') };
}

const VARIETY = { 'High Repetition': 'Meals repeat', 'Balanced Variety': 'Some meals repeat', 'Low Repetition': 'All different meals' };
function mealsLine(form) {
  const days = Number(form.days) || 7;
  return { amount: String(days), says: `${days === 1 ? 'day' : 'days'}, ${form.eatingOccasions} meals a day`, more: `${levelsText(form)}. ${VARIETY[form.mealVariety] || VARIETY['Balanced Variety']}` };
}

function shopLine({ store, postcode, costPriority, days, pantry }) {
  const { tier, from, to } = budgetFor(costPriority, Number(days) || 7), near = takesPostcode(store) && postcode ? ` near ${postcode}` : '';
  return { amount: `$${to}`, says: `at most, at ${store}${near}`, more: `${tier} budget, from $${from}${pantry?.trim() ? `. At home: ${pantry.trim()}` : ''}` };
}

const LONG = 80;
function tasteLine(form) {
  const said = String(form.cuisine || '').split(' — ')[0].replace(/\s+/g, ' ').trim(), focus = isAdult(form) && focusName(form);
  return { amount: said ? 'Like' : 'Any', says: said.length > LONG ? `${said.slice(0, LONG).trim()}…` : said || 'flavour', ...(focus && { more: `Menu focus: ${focus}` }) };
}

const WRITE = { you: youLine, goal: goalLine, diet: dietLine, meals: mealsLine, shop: shopLine, taste: tasteLine };
/** Every line of the docket: [{ station, amount: '7', says: 'days, 4 meals a day', more: 'All simple' }] */
export const orderLines = (form) => STATIONS.map(({ id }) => ({ station: id, ...WRITE[id](form) }));

/** The three numbers that are always in sight: [{ value: '2,220', label: 'kcal a day' }, ...] */
export function headline(form) {
  const amount = (id) => WRITE[id](form).amount;
  return [{ value: amount('goal'), label: 'kcal a day' }, { value: amount('meals'), label: amount('meals') === '1' ? 'day' : 'days' }, { value: amount('shop'), label: 'at most' }];
}

/** The first station that still needs something: { station, errors }, or null when the order can go. */
export function firstProblem(form) {
  for (const { id } of STATIONS) {
    const errors = CHECKS[id](form);
    if (Object.keys(errors).length > 0) return { station: id, errors };
  }
  return null;
}
