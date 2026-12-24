/**
 * utils/budget.js
 * ================
 * The three budgets in the setup form: what each may cost, and what it's for. The app has the same ones, in
 * web/src/helpers/budget.js.
 */

'use strict';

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

// What goes in a week's shop.
//   foods    how many different ones, for meals that may repeat often, now and then, or hardly ever
//   aim      where in the range the list should come to with the cheapest products. Low has none: that's as cheap as it can be.
//   top      where in the range it may get to with better products
//   loyalty  how much a food's place on the list counts next to its price
//   flavours how many of the foods on the list are only there for their taste
const SHOPS = {
  'Extreme Budget': { foods: [16, 19, 22], loyalty: 1.5, flavours: 4 },
  'Best Value': { foods: [22, 26, 30], aim: 0.35, top: 0.8, loyalty: 1.8, flavours: 5 },
  'Quality Focus': { foods: [26, 31, 36], aim: 0.5, top: 0.95, loyalty: 2.4, flavours: 7 },
};
const VARIETIES = ['High Repetition', 'Balanced Variety', 'Low Repetition'], PER_DAY = [1.4, 1, 0.72];
const LEAN = 14; // foods a week needs at the very least
const MORE_ON_THE_LIST = 1.3; // to choose from, once the prices are known

/**
 * How large the shop for a plan is.
 * @param {string} choice - The budget
 * @param {{ variety: string, days: number }} plan - variety: as in the setup form
 * @returns {{ wished: number, mostFoods: number, fewestFoods: number, leanFoods: number, flavours: number, aim: number, top: number, limit: number, loyalty: number, perDay: number }}
 *   wished: foods to ask for. aim and top: in dollars, or 0 for as little as possible and nothing better. limit: past this many
 *   dollars variety goes first, down to leanFoods. perDay: in how many meals a day the same main food can be.
 */
function shopSizeFor(choice, { variety, days }) {
  const { from, to, choice: known } = budgetFor(choice, days), { foods, aim, top, loyalty, flavours } = SHOPS[known];
  const often = VARIETIES.includes(variety) ? VARIETIES.indexOf(variety) : 1;
  const inPlan = (forAWeek) => Math.round(forAWeek * (0.45 + 0.55 * days / WEEK)), mostFoods = inPlan(foods[often]); // one day needs about half of what a week does
  const dollars = (part) => (part === undefined ? 0 : Math.round((from + part * (to - from)) * 100) / 100);
  return {
    wished: Math.round(mostFoods * MORE_ON_THE_LIST), mostFoods, fewestFoods: aim === undefined ? mostFoods - 2 : Math.round(mostFoods * 0.8),
    leanFoods: inPlan(LEAN), flavours, aim: dollars(aim), top: dollars(top), limit: dollars(top) || from, loyalty, perDay: PER_DAY[often],
  };
}

module.exports = { budgetFor, shopSizeFor, CHOICES, WEEK };
