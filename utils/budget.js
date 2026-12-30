/**
 * utils/budget.js
 * ================
 * The three budgets in the setup form: what each may cost, and what it's for. The app has the same ones, in
 * web/src/helpers/budget.js.
 */

'use strict';

const { countryOf } = require('./countries');

const WEEK = 7;
const HEADROOM = 0.15; // of the low end. Only for calories and macros that can't be reached without it.

// The choices keep the names they've always had: saved profiles and plans have them. What each costs is for a week.
const BUDGETS = {
  'Extreme Budget': { tier: 'Low', from: 80, to: 100, philosophy: 'Cheapest possible groceries while meeting all nutritional requirements.' },
  'Best Value': { tier: 'Mid', from: 100, to: 140, philosophy: 'A sensible balance between cost, quality and nutrition. Cheffy decides where additional spending is worthwhile.' },
  'Quality Focus': { tier: 'High', from: 140, to: 180, philosophy: 'Best possible grocery quality and nutritional experience within the available budget. Cheffy decides which products justify the additional expense.' },
};
const CHOICES = Object.keys(BUDGETS), USUAL = 'Best Value';

/**
 * A budget for a number of days. A shorter plan has its share of the week, in whole dollars.
 * @param {string} choice - From the setup form
 * @param {number} [days]
 * @returns {{ choice: string, tier: string, philosophy: string, from: number, to: number, headroom: number, days: number }}
 */
function budgetFor(choice, days = WEEK) {
  const known = CHOICES.includes(choice) ? choice : USUAL, { tier, philosophy, ...week } = BUDGETS[known];
  const [from, to] = [week.from, week.to].map((dollars) => Math.round(dollars * days / WEEK));
  return { choice: known, tier, philosophy, from, to, headroom: Math.round(from * HEADROOM * 100) / 100, days };
}

// What a plan takes whatever is in it, such as olive oil and packs that aren't finished, and what a thousand kcal of the cheapest foods come
// to on top of that. From real plans at both shops in December 2026.
const WHOLE_PACKS = 45, A_THOUSAND_KCAL = 2.3;
const ROOMY = 1.8, TIGHT = 1.3; // times that: from there on High is what it says, and below it there's little to choose from
/**
 * How far the money goes. For someone who eats 3,600 kcal a day, High is as tight for three days as Low is for others in a week. The AI that
 * hears "High" comes up with salmon and berries then, and there's no menu for the money.
 * @param {string} choice - The budget
 * @param {{ days: number, calories: number, store?: string }} plan - calories: a day's. store: the same dollars buy less in New Zealand
 * @returns {{ advice: string, isTight: boolean }} advice: the budget whose way of shopping suits it, one below theirs at most
 */
function adviceFor(choice, { days = WEEK, calories, store }) {
  const { choice: known, to } = budgetFor(choice, days), room = to / (WHOLE_PACKS + A_THOUSAND_KCAL * days * (calories || 2000) / 1000) / countryOf(store).costs, isTight = room < TIGHT, at = CHOICES.indexOf(known);
  return { advice: CHOICES[Math.max(0, at - (isTight || (at === 2 && room < ROOMY) ? 1 : 0))], isTight };
}

// How a budget is spent.
//   aim    where in the range the shop should come to. Low has none: that's as cheap as it can be.
//   top    where in the range it may get to with better products
//   aDish  what a dish they'd like better is worth, in dollars
//   below  what a dollar counts as long as the shop is under its aim, and over: past the end of the range
//   off    how many dollars past the range a day is worth that would be well off its targets otherwise
const SPENDING = {
  'Extreme Budget': { aDish: 4, below: 1, over: 12, off: 1.25 },
  'Best Value': { aim: 0.35, top: 0.8, aDish: 9, below: 0.35, over: 12, off: 2.5 },
  'Quality Focus': { aim: 0.5, top: 0.95, aDish: 14, below: 0.12, over: 12, off: 2.5 },
};
const VARIETIES = ['High Repetition', 'Balanced Variety', 'Low Repetition'];
// For each of those: how many different ones there are in a week, and how many times one can be there
const KINDS = { Breakfast: [3, 4.5, 7], Lunch: [3.3, 5, 7], Dinner: [3.6, 6, 7], Snack: [3, 4.5, 7] }, TIMES = { Breakfast: [7, 3, 1], Lunch: [4, 2, 1], Dinner: [4, 2, 1], Snack: [6, 3, 2] };
const FEWER_DAYS = 0.35;                      // a short plan needs more different dishes than its share of a week
const NEVER_AGAIN = 2, TWICE = 2;             // who doesn't mind a dish now and then can have one twice in a few days
const SPARES = 1, MORE_FOR_LESS = 1, LONG = 5; // dishes to choose from on top of that, a cheap dinner more on Low, and one more of each for a long plan
const MOST_KINDS = 9;

/**
 * What a menu needs, for a budget, how much variety they like and how long it is.
 * @param {string} choice - The budget
 * @param {{ variety: string, days: number, meals: string[] }} plan - variety: as in the setup form. meals: of a day, from mealsFor()
 * @returns {{ aim: number, top: number, from: number, to: number, aDish: number, below: number, over: number, off: number, often: 0|1|2, repeats: object }}
 *   aim and top: in dollars, or 0 for as little as possible and nothing better. often: 0 for who likes to repeat.
 *   repeats: for each kind of meal { kinds: how many different ones, most: times one can be there, ask: how many the AI writes }
 */
function menuSizeFor(choice, { variety, days, meals }) {
  const { from, to, choice: known } = budgetFor(choice, days), { aim, top, ...rest } = SPENDING[known], often = VARIETIES.includes(variety) ? VARIETIES.indexOf(variety) : 1;
  const dollars = (part) => (part === undefined ? 0 : Math.round((from + part * (to - from)) * 100) / 100);
  const repeats = Object.fromEntries([...new Set(meals)].map((type) => {
    const places = days * meals.filter((meal) => meal === type).length, kinds = Math.min(MOST_KINDS, places, Math.max(1, Math.round(KINDS[type][often] * (FEWER_DAYS + (1 - FEWER_DAYS) * days / WEEK))));
    const ask = kinds + SPARES + (type === 'Dinner' && known === 'Extreme Budget' ? MORE_FOR_LESS : 0) + (days >= LONG ? 1 : 0);
    return [type, { kinds, most: Math.max(Math.ceil(places / kinds), often < NEVER_AGAIN ? Math.min(TWICE, days) : 1, Math.round(TIMES[type][often] * days / WEEK)), ask }];
  }));
  return { aim: dollars(aim), top: dollars(top), from, to, ...rest, often, repeats };
}

module.exports = { budgetFor, menuSizeFor, adviceFor, CHOICES, WEEK };
