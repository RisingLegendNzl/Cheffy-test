// web/src/helpers/budget.js
// The three budgets in the setup form, and what a plan's shopping comes to next to the one it was made for.

import { priceList } from './packs.js';

export const WEEK = 7;
const SHORT = 5; // days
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

/** The choices for the setup form. */
export const budgetOptions = CHOICES.map((choice) => { const { tier, from, to } = budgetFor(choice); return { value: choice, label: `${tier}: $${from} to $${to} a week` }; });

/** What a choice means, for under the box in the setup form. */
export function budgetHint(choice, days) {
  const count = Number(days) || WEEK, { philosophy, from, to } = budgetFor(choice, count);
  const short = count < SHORT ? ' A plan this short can cost more, since the store only sells whole packs.' : '';
  return count < WEEK ? `${philosophy} That's $${from} to $${to} for ${count === 1 ? '1 day' : `${count} days`}.${short}` : philosophy;
}

const money = (value) => `$${value.toFixed(2)}`;
const listed = (names) => (names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names[0]);
const capital = (text) => text.charAt(0).toUpperCase() + text.slice(1);
const DAY_NAMES = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
// How far a day can be off a target and still count as on it
const ROOM = { calories: 0.05, protein: 0.1, fat: 0.1, carbs: 0.1 };

/** "Wed: fat 45g of 60g", for every day that misses a target */
const missesOf = (mealPlan, targets) => (mealPlan || []).flatMap(({ dayNumber, totals }, i) => {
  const off = Object.keys(ROOM).filter((kind) => targets[kind] > 0 && Math.abs((totals?.[kind] || 0) / targets[kind] - 1) > ROOM[kind]);
  const said = (kind) => (kind === 'calories' ? `${Math.round(totals?.calories || 0)} of ${Math.round(targets.calories)} kcal` : `${kind} ${Math.round(totals?.[kind] || 0)}g of ${Math.round(targets[kind])}g`);
  return off.length > 0 ? [`${DAY_NAMES[((dayNumber || i + 1) - 1) % 7]}: ${off.map(said).join(', ')}`] : [];
});

/** What was used of the 15% on top of the low end. Low pays nothing for quality, so all it costs above that counts. */
function headroomRow({ tier, from, to, headroom, needed }, total) {
  const wanted = Math.max(needed || 0, tier === 'Low' ? total : 0) - from, used = Math.min(Math.max(0, wanted), headroom), more = wanted - headroom;
  if (used < 0.005) return { value: 'None', note: tier !== 'Low' && needed ? `Your calories and macros could be met for about $${Math.round(needed)}. The rest went on better food.` : undefined };
  const why = needed > from ? "Your calories and macros can't be met for less." : 'The packs came to a little more than the low end.';
  return { value: `${money(used)} of ${money(headroom)}`, note: more > 0.005 && total <= to ? `${why} It took ${money(more)} more than that, which is still inside your range.` : why };
}

/** What every plan has and most kitchens do too, when it's on the bill: "Olive oil, salt and black pepper are $11.70 of the total." */
function staplesIn(results, { lines }) {
  const bought = Object.entries(results || {}).filter(([key, { originalIngredient: name }]) => /\bolive oil$|^(?:table |sea )?salt$|^(?:ground )?black pepper$/i.test(name || '') && lines[key]?.cost > 0), cost = bought.reduce((sum, [key]) => sum + lines[key].cost, 0);
  return bought.length > 0 ? ` ${capital(listed(bought.map(([, { originalIngredient }]) => originalIngredient)))} ${bought.length > 1 ? 'are' : 'is'} ${money(cost)} of the total and will last for months. If you have ${bought.length > 1 ? 'them' : 'it'}, put ${bought.length > 1 ? 'them' : 'it'} under "Already at home".` : '';
}

/**
 * Why some prices are only what a food usually costs: the store never answered about it. Null when it answered about everything.
 * @param {{ results: object, budget: object|null }} plan - budget.shopProblem: 'used-up', 'refused', 'offline' or 'down'
 */
export function noPriceNote({ results, budget }, store) {
  const foods = Object.values(results || {}).filter(({ atHome }) => !atHome), count = foods.filter(({ noAnswer }) => noAnswer).length;
  if (count === 0) return null;
  const are = `${count} of ${foods.length} ${foods.length === 1 ? 'price' : 'prices'} ${count === 1 ? 'is what that food usually costs' : 'are what those foods usually cost'}.`;
  if (budget?.shopProblem === 'used-up') return `Cheffy has no calls to ${store} left this month, so ${are}`;
  if (budget?.shopProblem === 'refused') return `Cheffy isn't connected to ${store} yet, so ${are} You can connect it in Settings, under Store connections.`;
  if (budget?.shopProblem === 'offline') return `${store}'s online shop is offline right now, so ${are}`;
  return `${store} didn't answer about everything, so ${are}`;
}

/** Why the shopping costs more than the budget goes up to, and what can be done about it. */
function overRow({ to, needed, days, asked = [] }, { total, eaten }, staples) {
  if (total <= to + 0.005) return { value: 'No', note: `There's ${money(to - total)} left in your range.` };
  const least = needed > to && `at least ${money(needed - to)} more than this tier goes up to, at today's prices.`;
  const why = days < WEEK ? `The store only sells whole packs, so a short plan pays for ${money(total - eaten)} of food that's left over.${least ? ` Your calories and macros take ${least}` : ''}`
    : least ? `Your calories and macros take ${least}`
    : 'Some foods took more packs than planned, or dearer products were chosen. Picking cheaper products in the list brings it down.';
  const kept = asked.length > 0 ? ` You asked for ${listed(asked)}, so ${asked.length > 1 ? 'those' : 'that'} stayed in whatever the budget.` : '';
  return { value: `${money(total - to)} over`, note: `${why}${kept}${staples} Cheffy hasn't changed your tier or your targets. You can pay the extra, choose a higher tier, or lower your targets.` };
}

/**
 * The budget summary of a plan. It goes by the products and packs that are picked now.
 * @param {{ budget: object|null, about?: object, results: object, mealPlan: object[] }} plan - budget: from the server, see
 *   generate-full-plan.js
 * @returns {{ id: string, label: string, value: string, note?: string }[]|null} Null for a plan from before there was one
 */
export function budgetRows({ budget, about, results, mealPlan }) {
  if (!budget?.tier) return null;
  const { tier, philosophy, from, to, days, targets = {}, better = [], leftOut = [], notThere = [], standIns = [], noNumbers = [] } = budget, bill = priceList(results), { total, eaten, guessed } = bill;
  const misses = missesOf(mealPlan, targets), swaps = about?.swaps || []; // made since, by hand: see helpers/swap.js
  const changes = [
    leftOut.length > 0 && `Left out to save money: ${listed(leftOut)}.`,
    ...standIns.map(({ food, instead }) => `${capital(instead)} instead of ${food}, which the store doesn't have.`),
    ...swaps.map(({ from, to, meals }) => `You swapped ${from} for ${to} in ${meals.length === 1 ? '1 meal' : `${meals.length} meals`}.`),
    notThere.length > 0 && `Not found at the store: ${listed(notThere)}.`,
    noNumbers.length > 0 && `Left out because there's no nutrition label or table entry to count: ${listed(noNumbers)}.`,
    ...better.map(({ product, instead, extra, why }) => `${product} instead of ${instead}, for ${money(extra)} more${why ? `: ${why.charAt(0).toLowerCase()}${why.slice(1)}` : ''}.`),
  ].filter(Boolean);
  const count = leftOut.length + notThere.length + standIns.length + swaps.length + noNumbers.length + better.length;
  return [
    { id: 'tier', label: 'Budget tier', value: tier },
    { id: 'philosophy', label: 'How Cheffy shopped', value: philosophy },
    { id: 'range', label: 'Target range', value: `$${from} to $${to}`, note: `For ${days === 1 ? '1 day' : `${days} days`}` },
    { id: 'total', label: 'Checkout total', value: money(total), note: guessed > 0 ? `${money(guessed)} of this is estimated: sold by weight, or without a price from the store.` : undefined },
    { id: 'eaten', label: 'Cost of what you eat', value: money(eaten), note: `The other ${money(total - eaten)} is left over in the packs.` },
    { id: 'headroom', label: 'Headroom used', ...headroomRow(budget, total) },
    { id: 'daily', label: 'Food cost a day', value: money(eaten / days), note: `${money(total / days)} a day at the checkout` },
    { id: 'macros', label: 'Calories and macros', value: misses.length === 0 ? 'On target every day' : `Off target on ${misses.length === 1 ? '1 day' : `${misses.length} days`}`, note: misses.join('. ') || undefined },
    { id: 'changes', label: 'Compromises and swaps', value: count === 0 ? 'None' : String(count), note: changes.join(' ') || undefined },
    { id: 'over', label: 'Over budget', ...overRow(budget, bill, staplesIn(results, bill)) },
  ];
}
