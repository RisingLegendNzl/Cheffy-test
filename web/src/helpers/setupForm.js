// web/src/helpers/setupForm.js
// The setup form: what's in it before anyone answers, what the account keeps of it, and how that comes back. It's one list for
// all three, because an answer that's missing from one of them is lost without a word. With an allergy that matters.

import { MEAL_LEVELS } from './complexity.js';
import { countryOf, withCountry } from './countries.js';

export const STANDARD = {
  name: '', country: 'AU', postcode: '', height: '180', weight: '75', age: '30', gender: 'male', bodyFat: '',
  activityLevel: 'moderate', goal: 'cut_moderate',
  diet: '', allergies: [], avoid: '', // what they don't eat: see helpers/needs.js
  days: 7, eatingOccasions: '3', store: 'Woolworths', costPriority: 'Best Value', mealVariety: 'Balanced Variety', pantry: '',
  ...Object.fromEntries(MEAL_LEVELS.map(({ name, usual }) => [name, usual])), // how involved each meal is: see helpers/complexity.js
  cuisine: '', focus: '', focusParts: [], // what the menu is about: see helpers/focus.js
  measurementUnits: 'metric',
};
// These are about the person, whichever plan is open
const OF_THE_PERSON = ['diet', 'allergies', 'avoid', 'country', 'postcode'];

/** A form out of what was saved, with the standard answer where there's none. Its store is always one in its country. */
export function formFrom(saved) {
  const form = Object.fromEntries(Object.entries(STANDARD).map(([name, standard]) => {
    const value = saved?.[name];
    if (Array.isArray(standard)) return [name, Array.isArray(value) ? value.filter((one) => typeof one === 'string') : standard];
    return [name, value || standard];
  }));
  return withCountry(form, saved?.country || countryOf(form.store).id); // from before there were countries, the store says which one it is
}

/** What the account keeps of the form and the day's targets. */
export const profileOf = (form, targets) => ({
  ...formFrom(form), name: form.name, // while a box is being emptied it stays the way it is
  ...Object.fromEntries(['height', 'weight', 'age', 'bodyFat'].map((name) => [name, form[name] ?? STANDARD[name]])),
  nutritionalTargets: { calories: targets?.calories, protein: targets?.protein, fat: targets?.fat, carbs: targets?.carbs },
});

/** The form the way it was for a saved plan. An allergy that was set since then stays, and so does the country with its store. */
export function withPlanForm(form, planForm) {
  if (!planForm || Object.keys(planForm).length === 0) return form;
  const opened = { ...form, ...planForm, ...Object.fromEntries(OF_THE_PERSON.filter((name) => form[name] !== undefined).map((name) => [name, form[name]])) };
  return form.country && countryOf(opened.store).id !== form.country ? { ...opened, store: form.store } : opened;
}
