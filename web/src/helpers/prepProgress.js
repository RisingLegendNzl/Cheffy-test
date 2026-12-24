// web/src/helpers/prepProgress.js
// What the server has reported so far while it makes a plan. The loading screen is drawn from this.
import { costOf, getUnitsToBuy } from './packs';

export const EMPTY_PREP = {
  days: {},      // day number → meals, each with its name, type and items [{ key, name }]
  items: {},     // ingredient key → { name, status: 'waiting' | 'finding' | 'found' | 'missing', cost, checked: its label was looked for }
  recipes: null, // { done, total }
};

export const PREP_EVENTS = ['day:planned', 'shopping:list', 'shopping:chosen', 'ingredient:searching', 'ingredient:priced', 'ingredient:label', 'recipe:written'];

/** The progress after one more message from the server. */
export function applyPrepEvent(prep, type, data) {
  const setItem = (key, change) => ({ ...prep, items: { ...prep.items, [key]: { ...prep.items[key], ...change } } });
  switch (type) {
    case 'day:planned':
      return { ...prep, days: { ...prep.days, [data.day]: data.meals || [] } };
    case 'shopping:list':
      return { ...prep, items: Object.fromEntries((data.items || []).map(({ key, name }) => [key, { name, status: 'waiting' }])) };
    case 'shopping:chosen': // what's left of the list once the prices are known
      return { ...prep, items: Object.fromEntries((data.items || []).map(({ key, name, cost, found, atHome }) => [key, { name, status: found || atHome ? 'found' : 'missing', cost: cost || null }])) };
    case 'ingredient:searching':
      return setItem(data.key, { status: 'finding', ...(data.name && { name: data.name }) }); // it can be one that wasn't on the list
    case 'ingredient:priced': {
      if (!data.found) return setItem(data.key, { status: 'missing' });
      const packs = getUnitsToBuy({ totalGramsRequired: data.needed }, data);
      return setItem(data.key, { status: 'found', cost: data.price > 0 ? costOf(data, packs) : null });
    }
    case 'ingredient:label':
      return setItem(data.key, { checked: true });
    case 'recipe:written':
      return { ...prep, recipes: { done: data.done, total: data.total } };
    default:
      return prep;
  }
}
