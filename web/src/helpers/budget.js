// web/src/helpers/budget.js
// The three budgets in the setup form, and what a plan's shopping comes to next to the one it was made for.

export const WEEK = 7;
const HEADROOM = 0.15; // of the low end. Only for calories and macros that can't be reached without it.

// The server has the same ones: see utils/budget.js. The choices keep the names they've always had, since saved profiles and
// plans have them. What each costs is for a week.
const BUDGETS = {
  'Extreme Budget': { tier: 'Low', from: 80, to: 100, philosophy: 'Cheapest possible groceries while meeting all nutritional requirements.' },
  'Best Value': { tier: 'Mid', from: 100, to: 140, philosophy: 'A sensible balance between cost, quality and nutrition. Cheffy decides where additional spending is worthwhile.' },
  'Quality Focus': { tier: 'High', from: 140, to: 180, philosophy: 'Best possible grocery quality and nutritional experience within the available budget. Cheffy decides which products justify the additional expense.' },
};
export const CHOICES = Object.keys(BUDGETS);
const USUAL = 'Best Value';

/**
 * A budget for a number of days. A shorter plan has its share of the week, in whole dollars.
 * @param {string} choice - From the setup form
 * @returns {{ choice: string, tier: string, philosophy: string, from: number, to: number, headroom: number, days: number }}
 */
export function budgetFor(choice, days = WEEK) {
  const known = CHOICES.includes(choice) ? choice : USUAL, { tier, philosophy, ...week } = BUDGETS[known];
  const [from, to] = [week.from, week.to].map((dollars) => Math.round(dollars * days / WEEK));
  return { choice: known, tier, philosophy, from, to, headroom: Math.round(from * HEADROOM * 100) / 100, days };
}
