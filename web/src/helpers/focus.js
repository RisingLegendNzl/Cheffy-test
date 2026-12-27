// web/src/helpers/focus.js
// "Libido-focused menu" in the setup form: what there is to choose, what it's called, and what a plan has for it. The server puts
// the foods in: see utils/focus.js, which has the same parts and groups.
//
// No food is proven to do anything for libido, so nothing here says so. Outside the setup form it goes by the name of its foods.

import { pickedProduct } from './nutrition.js';

const ADULT = 18;
export const MOST_PARTS = 3;

/** Only adults see it, and the server doesn't do it for anyone else either. */
export const isAdult = (form) => Number(form?.age) >= ADULT;

// label: for in the plan. least: grams that count for a meal
export const FOOD_GROUPS = {
  oilyFish: { label: 'Oily fish', least: 40, pattern: /\b(?:salmon|trout|sardines?|mackerel|herring|kippers?|anchov(?:y|ies))\b/i },
  plantOmega: { label: 'Chia, linseed and walnuts', least: 5, pattern: /\b(?:walnuts?|chia|linseeds?|flax ?seeds?|hemp)\b/i },
  greens: { label: 'Leafy greens and beetroot', least: 20, pattern: /\b(?:beetroots?|rocket|spinach|silverbeet|kale|celery|bok choy|pak choy|cos lettuce|watercress|salad leaves|mixed leaves)\b/i },
  beans: { label: 'Beans and lentils', least: 30, pattern: /\b(?:lentils?|chickpeas?|(?:black|kidney|cannellini|butter|white|borlotti|navy|pinto|mixed|baked) beans?|bean mix|split peas?|edamame)\b/i },
  nuts: { label: 'Nuts and seeds', least: 8, pattern: /\b(?:almonds?|cashews?|walnuts?|hazelnuts?|pistachios?|pecans?|brazil nuts?|mixed nuts|(?:pumpkin|sunflower|sesame|chia|hemp) seeds?|pepitas|tahini)\b/i },
  zinc: { label: 'Foods with zinc', least: 10, pattern: /\b(?:beef(?! (?:stock|broth|flavou?r\w*))|(?:sirloin|rump|scotch|porterhouse|eye) (?:steaks?|fillets?)|lamb|kangaroo|veal|mussels?|oysters?(?! (?:sauce|mushrooms?))|prawns?|chicken thighs?|pumpkin seeds?|pepitas|tofu)\b/i },
  grains: { label: 'Whole grains', least: 25, pattern: /\b(?:brown rice|quinoa|oats|buckwheat|bulgur|barley|freekeh|whole ?(?:meal|grain|wheat)|multigrain|rye bread)\b/i },
  colour: { label: 'Berries, citrus and kiwi fruit', least: 40, pattern: /\b(?:berries|strawberr(?:y|ies)|blueberr(?:y|ies)|raspberr(?:y|ies)|blackberr(?:y|ies)|oranges?(?! (?:juice|capsicums?|peppers?|sweet|lentils?))|mandarins?|grapefruits?|kiwi ?fruits?|kiwis?|pomegranates?|cherr(?:y|ies)(?! tomato)|watermelon)\b/i },
  cocoa: { label: 'Cocoa and dark chocolate', least: 3, pattern: /\b(?:cocoa|cacao|dark chocolate)\b/i },
};

// groups: what the plan is about for it, and what goes well with it. about: what it puts on the menu
export const FOCUS_PARTS = [
  { id: 'circulation', label: 'Heart and circulation', name: 'heart and circulation', groups: ['oilyFish', 'plantOmega', 'greens', 'beans', 'nuts', 'grains'], about: 'oily fish, leafy greens, beetroot, beans, nuts and olive oil' },
  { id: 'minerals', label: 'Zinc and magnesium', name: 'zinc and magnesium', groups: ['zinc', 'nuts', 'grains', 'beans'], about: 'seafood, lean meat or tofu, nuts, seeds, beans and whole grains' },
  { id: 'dense', label: 'Nutrient-dense foods', name: 'nutrient-dense foods', groups: ['greens', 'colour', 'beans', 'nuts'], about: 'lots of different vegetables, berries, citrus, nuts and beans' },
  { id: 'wellbeing', label: 'General wellbeing', name: 'general wellbeing', groups: ['grains', 'beans', 'greens', 'colour'], about: 'balanced plates with protein, whole grains, plenty of vegetables and a little good fat' },
  { id: 'omega3', label: 'Oily fish', name: 'oily fish', groups: ['oilyFish', 'plantOmega'], about: 'salmon, sardines or trout about twice a week' },
  { id: 'fruit', label: 'Colourful fruit and cocoa', name: 'colourful fruit and cocoa', groups: ['colour', 'cocoa'], about: 'berries, citrus, and cocoa or a little dark chocolate' },
  { id: 'light', label: 'Lighter dinners', name: 'lighter dinners', groups: [], about: 'smaller dinners that aren\'t rich or fried, with more at breakfast and lunch' },
];
const MIX = ['circulation', 'minerals', 'dense'], partOf = (id) => FOCUS_PARTS.find((part) => part.id === id);
export const FOCUS_OPTIONS = [
  { value: '', label: 'Off' }, { value: 'mix', label: 'A balanced mix (recommended)' },
  ...['circulation', 'minerals', 'dense', 'wellbeing'].map((id) => ({ value: id, label: partOf(id).label })), { value: 'own', label: 'My own mix' },
];

const listed = (words) => (words.length > 2 ? `${words.slice(0, -1).join(', ')}, and ${words.at(-1)}` : words.join(' and '));
const capital = (text) => text.charAt(0).toUpperCase() + text.slice(1);

/** The parts of what was chosen: [] when that's nothing. form: { focus, focusParts } */
export const partsIn = ({ focus, focusParts } = {}) => (focus === 'mix' ? MIX : focus === 'own' ? (focusParts || []).filter(partOf).slice(0, MOST_PARTS) : partOf(focus) ? [focus] : []);
/** "heart and circulation, zinc and magnesium, and nutrient-dense foods" */
export const focusName = (form) => listed(partsIn(form).map((id) => partOf(id).name));
/** The parts with one more or one less, up to three */
export const flipPart = (parts, id) => (parts.includes(id) ? parts.filter((one) => one !== id) : parts.length < MOST_PARTS ? [...parts, id] : parts);

/** Whether somebody types it as something they feel like eating, while the menu for it is off. */
export const focusSaid = (text, form) => isAdult(form) && partsIn(form).length === 0 && /\blibido\b|\baphrodisiac|\bsex(?:ual)? ?drive\b/i.test(text || '');

const HONEST = "It's no promise: no food is proven to raise libido. This is everyday food that belongs in a healthy way of eating. If a change in your sex drive lasts or bothers you, a GP can help.";
/** For under the box: what it puts on the menu, and what it can't do. */
export function focusHint(focus, focusParts) {
  if (!focus) return ['Optional, for adults. A menu around foods that often come up for libido: for the heart and circulation, with zinc and magnesium, and plenty of nutrients.'];
  const parts = partsIn({ focus, focusParts });
  const foods = focus === 'mix' ? 'A bit of everything: oily fish, leafy greens, beetroot, seafood or lean meat, nuts, seeds, beans and colourful fruit.' : parts.map((id) => `${capital(partOf(id).about)}.`).join(' ');
  return [parts.length === 0 ? 'Choose up to three things below.' : `${foods} Your diet, allergies and targets still come first.`, HONEST];
}

/** "canned sardines" → "sardines" */
const plain = (name) => String(name || '').toLowerCase().replace(/_/g, ' ').replace(/^(?:(?:canned|tinned|frozen|fresh|dried|raw|extra lean|lean|free range|unsalted) )+/, '');

/**
 * What a plan has for its focus, worked out from its meals the way they are now.
 * @param {{ focus: { id: string, parts: string[] }|null }} about - Of the plan
 * @returns {{ id: string, label: string, value: string, note?: string }[]|null} Null without a focus
 */
export function focusRows(about, mealPlan, results) {
  const parts = (about?.focus?.parts || []).filter(partOf), days = (mealPlan || []).filter((day) => day?.meals?.length > 0);
  if (parts.length === 0 || days.length === 0) return null;
  const itemsOf = (day) => day.meals.flatMap((meal) => meal?.items || []), nameOf = (item) => plain(results?.[item.food]?.originalIngredient || item.key);
  const often = (many) => (many === days.length ? (many === 1 ? 'Yes' : 'Every day') : `${many} of ${days.length} days`);
  const rows = [...new Set(parts.flatMap((id) => partOf(id).groups))].flatMap((id) => {
    const { label, least, pattern } = FOOD_GROUPS[id], has = (item) => pattern.test(nameOf(item)) && item.amount >= least, on = days.filter((day) => itemsOf(day).some(has));
    if (on.length === 0) return [];
    const names = [...new Set(on.flatMap((day) => itemsOf(day).filter(has).map(nameOf)))].slice(0, 4);
    return [{ id, label, value: often(on.length), note: capital(names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names[0]) }];
  });
  const kinds = new Set(days.flatMap((day) => itemsOf(day).filter(({ food }) => ['veg', 'fruit', 'frozen'].includes(results?.[food]?.category) && !/pizza|chips|ice cream/i.test(pickedProduct(results[food])?.name || '')).map(({ food }) => food)));
  if (parts.some((id) => ['dense', 'wellbeing'].includes(id)) && kinds.size > 0) rows.push({ id: 'kinds', label: 'Vegetables and fruit', value: kinds.size === 1 ? '1 kind' : `${kinds.size} kinds` });
  if (parts.includes('light')) {
    const average = (type) => { const all = days.flatMap(({ meals }) => meals.filter((meal) => type.test(meal?.type || ''))); return all.length > 0 && Math.round(all.reduce((sum, meal) => sum + (meal.subtotal_kcal || 0), 0) / all.length); }, [dinner, lunch] = [average(/dinner/i), average(/lunch/i)];
    if (dinner > 0) rows.push({ id: 'light', label: 'Dinner', value: `About ${dinner} kcal`, ...(lunch > 0 && { note: `Lunch is about ${lunch} kcal` }) });
  }
  return rows;
}
