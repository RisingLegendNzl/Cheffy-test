// web/src/helpers/dates.js
// Short dates, for how old a price is.

import { countryOf } from './countries.js';

const WEEK = 7 * 24 * 60 * 60 * 1000;

/** When a store last changed its specials. That's every week, on a day that depends on the country: see untilNewSpecials in utils/shop.js. */
export function lastSpecials(store, now = Date.now()) {
  const { newSpecials: change } = countryOf(store);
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
