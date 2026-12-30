// web/src/helpers/prepProgress.js
// What the server has reported so far while it makes a plan. The loading screen is drawn from this.
import { costOf, getUnitsToBuy } from './packs.js';

const money = (value) => `$${value.toFixed(2)}`;

export const EMPTY_PREP = {
  days: {},      // day number → meals, each with its name, type and items [{ key, name }]
  items: {},     // ingredient key → { name, status: 'waiting' | 'finding' | 'found' | 'missing', cost, checked: its label was looked for }
  recipes: null, // { done, total }
  isChosen: false, // items are what's on the menu now. Before that they're what all the dishes to choose from take
};

export const PREP_EVENTS = ['day:planned', 'shopping:chosen', 'ingredient:searching', 'ingredient:priced', 'ingredient:label', 'recipe:written'];

/** The progress after one more message from the server. */
export function applyPrepEvent(prep, type, data) {
  const setItem = (key, change) => ({ ...prep, items: { ...prep.items, [key]: { ...prep.items[key], ...change } } });
  switch (type) {
    case 'day:planned':
      return { ...prep, days: { ...prep.days, [data.day]: data.meals || [] } };
    case 'shopping:chosen': // the menu is known, and what it takes
      return { ...prep, isChosen: true, items: Object.fromEntries((data.items || []).map(({ key, name, cost, found, atHome }) => [key, { name, status: found || atHome ? 'found' : 'missing', cost: cost || null }])) };
    case 'ingredient:searching':
      return setItem(data.key, { status: 'finding', ...(data.name && { name: data.name }) });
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

// What there is to say while nothing happens yet, by how hard the AI thinks
const THINKING = { high: 'Thinking your dishes through. That can take a minute', xhigh: 'Thinking your menu through. That can take two minutes' };

/** What the scale says while dishes are thought of and the shop is asked for prices: { share, big, unit, small }. */
export function marketDial({ items, isChosen }, store, thinking) {
  const all = Object.values(items), found = all.filter(({ status }) => status === 'found').length, isPriced = all.every(({ status }) => /found|missing/.test(status));
  if (all.length === 0) return { share: 0, big: 'Dishes', small: THINKING[thinking] || 'Thinking of dishes for you' };
  const small = isChosen ? `About ${money(all.reduce((sum, { cost }) => sum + (cost || 0), 0))} at ${store}` : isPriced ? THINKING[thinking] || 'Choosing what fits you and your budget' : `Checking what the dishes take at ${store}`;
  return { share: found / all.length, big: `${found} of ${all.length}`, unit: 'found', small };
}

/** The same for the recipes: { share, big, unit, small }. */
export function recipesDial({ recipes }, thinking) {
  const small = THINKING[thinking] ? 'Writing each recipe with care. That can take a minute' : 'Writing the steps for each meal';
  return recipes ? { share: recipes.done / recipes.total, big: `${recipes.done} of ${recipes.total}`, unit: 'recipes', small } : { share: 1, big: 'Recipes', small };
}
