// web/src/helpers/dates.js
// Short dates, for how old a price is.

const WEEK = 7 * 24 * 60 * 60 * 1000;

/** When Coles and Woolworths last changed their specials. That's every Wednesday morning: see untilNewSpecials in utils/shop.js. */
export function lastSpecials(now = Date.now()) {
  const change = Date.UTC(2026, 11, 22, 21); // a Tuesday evening in UTC
  return change + Math.floor((now - change) / WEEK) * WEEK;
}

/** "16 Dec" */
export const shortDay = (time) => new Date(time).toLocaleDateString('en-NZ', { day: 'numeric', month: 'short' });

/** "16 Dec", "14 to 16 Dec" or "28 Nov to 3 Dec" */
export function dayRange(from, to) {
  const first = shortDay(from), last = shortDay(to);
  if (first === last) return last;
  const [day, month] = first.split(' ');
  return `${month === last.split(' ')[1] ? day : first} to ${last}`;
}
