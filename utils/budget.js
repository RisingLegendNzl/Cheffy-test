/**
 * utils/budget.js
 * ================
 * The three budgets in the setup form: what each may cost, and what it's for. The app has the same ones, in
 * web/src/helpers/budget.js.
 */

'use strict';

const { levelsIn, moreOf } = require('./complexity');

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
//   foods    how many different ones, for meals that may repeat often, now and then, or hardly ever. What's only there for its
//            taste isn't one of them.
//   flavours how many seasonings, sauces and the like: at least so many whatever they cost, and at most. Food without them is
//            what nobody wants to eat, and most of them cost less than two dollars and last for weeks.
//   more     how many of both come with each level a main meal is more involved than a simple one (utils/complexity.js)
//   aim      where in the range the list should come to with the cheapest products. Low has none: that's as cheap as it can be.
//   top      where in the range it may get to with better products
//   loyalty  how much a food's place on the list counts next to its price
//   aDish    what a dish on the menu is worth, in dollars, and for that it may cost up to forDishes: where in the range that is
const SHOPS = {
  'Extreme Budget': { foods: [13, 16, 19], flavours: [6, 8], more: { foods: 0.4, flavours: 0.5 }, loyalty: 1.5, aDish: 4, forDishes: 0.5 },
  'Best Value': { foods: [18, 22, 26], flavours: [8, 11], more: { foods: 0.7, flavours: 0.9 }, aim: 0.35, top: 0.8, loyalty: 1.8, aDish: 9, forDishes: 0.8 },
  'Quality Focus': { foods: [21, 26, 31], flavours: [10, 15], more: { foods: 0.9, flavours: 1.2 }, aim: 0.5, top: 0.95, loyalty: 2.4, aDish: 14, forDishes: 0.95 },
};
const VARIETIES = ['High Repetition', 'Balanced Variety', 'Low Repetition'], PER_DAY = [1.4, 1, 0.72];
const REPEATS = [[7, 4], [3, 2], [1, 1]]; // how many times a week the same breakfast, and the same lunch or dinner, can be there
const MOST_SPARES = 4;
const LEAN = 11; // foods a week needs at the very least
const USUAL_MORE = moreOf(levelsIn()); // what the numbers above are for
const MORE_ON_THE_LIST = 1.3; // to choose from, once the prices are known

/**
 * How large the shop for a plan is.
 * @param {string} choice - The budget
 * @param {{ variety: string, days: number, levels?: object }} plan - variety: as in the setup form. levels: from levelsIn()
 * @returns {{ wished: number, mostFoods: number, fewestFoods: number, leanFoods: number, mostFlavours: number, fewestFlavours: number, leanFlavours: number, aim: number, top: number, limit: number, loyalty: number, perDay: number }}
 *   wished: foods to ask for. Flavours are counted apart from the foods. leanFlavours: what's left of those when it gets too dear. aim and top: in dollars, or 0 for as little as possible and nothing better. limit: past this many
 *   dollars variety goes first, down to leanFoods. perDay: in how many meals a day the same main food can be. spares: dishes to
 *   ask for on top of the menu. repeats: see REPEATS.
 */
function shopSizeFor(choice, { variety, days, levels = levelsIn() }) {
  const { from, to, choice: known } = budgetFor(choice, days), { foods, flavours: [fewest, most], more, aim, top, loyalty, aDish, forDishes } = SHOPS[known];
  const often = VARIETIES.includes(variety) ? VARIETIES.indexOf(variety) : 1, extra = moreOf(levels) - USUAL_MORE;
  const inPlan = (forAWeek) => Math.round(forAWeek * (0.45 + 0.55 * days / WEEK)), mostFoods = inPlan(foods[often] + extra * more.foods); // one day needs about half of what a week does
  const fewestFlavours = inPlan(fewest + extra * more.flavours / 2);
  const dollars = (part) => (part === undefined ? 0 : Math.round((from + part * (to - from)) * 100) / 100);
  return {
    wished: Math.round(mostFoods * MORE_ON_THE_LIST), mostFoods, fewestFoods: aim === undefined ? mostFoods - 2 : Math.round(mostFoods * 0.8),
    leanFoods: inPlan(LEAN), fewestFlavours, leanFlavours: Math.max(3, Math.round(fewestFlavours * 0.7)), mostFlavours: inPlan(most + extra * more.flavours), aim: dollars(aim), top: dollars(top), limit: dollars(top) || from, loyalty, aDish, forDishes: dollars(forDishes), from, perDay: PER_DAY[often],
    spares: Math.min(MOST_SPARES, Math.max(1, Math.round(days / 2))), repeats: REPEATS[often],
  };
}

module.exports = { budgetFor, shopSizeFor, CHOICES, WEEK };
