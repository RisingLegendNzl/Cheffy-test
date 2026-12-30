// web/src/helpers/complexity.js
// How involved breakfast, lunch and dinner are, each by itself, for the setup form and the recipes. The server makes the shop, the
// dishes and the recipes for it: see utils/complexity.js, which has the same levels.

export const LEVEL_OPTIONS = [
  { value: 'simple', label: 'Simple', about: 'quick and straightforward, 10 to 25 minutes, with few ingredients and hardly any prep.' },
  { value: 'intermediate', label: 'Intermediate', about: 'a proper home-cooked dish, 30 to 45 minutes, with its own sauce, marinade or dressing.' },
  { value: 'advanced', label: 'Advanced', about: 'for when you love to cook. 45 to 90 minutes, with several parts, more seasonings and real technique.' },
];
// name: what it's called in the form. usual: what everyone starts with
export const MEAL_LEVELS = [
  { meal: 'Breakfast', name: 'breakfastLevel', usual: 'simple' },
  { meal: 'Lunch', name: 'lunchLevel', usual: 'simple' },
  { meal: 'Dinner', name: 'dinnerLevel', usual: 'intermediate' },
];

const optionOf = (level) => LEVEL_OPTIONS.find(({ value }) => value === level);

/** "Advanced". Empty for a plan from before there were levels. */
export const levelName = (level) => optionOf(level)?.label || '';

/** The level of each meal in the form, with the usual one where it doesn't say. */
export const levelsOf = (form) => MEAL_LEVELS.map(({ meal, name, usual }) => ({ meal, name, level: optionOf(form?.[name]) ? form[name] : usual }));

/** What the levels that are chosen mean, each once, and what else there is to know: ["Simple: ...", ...] */
export function levelHints(form) {
  const chosen = levelsOf(form).map(({ level }) => level);
  return [
    ...LEVEL_OPTIONS.filter(({ value }) => chosen.includes(value)).map(({ label, about }) => `${label}: ${about}`),
    form?.costPriority === 'Extreme Budget' && chosen.includes('advanced') && 'On the Low budget, Advanced is about technique and spices, not dearer foods.',
    Number(form?.eatingOccasions) > 3 && 'Snacks are always simple.',
  ].filter(Boolean);
}

const listed = (words) => (words.length > 2 ? `${words.slice(0, -1).join(', ')} and ${words.at(-1)}` : words.join(' and '));
/** For the overview: "Simple breakfast and lunch, advanced dinner" */
export function levelsText(form) {
  const levels = levelsOf(form), said = LEVEL_OPTIONS.map(({ value, label }) => ({ label, meals: levels.filter(({ level }) => level === value).map(({ meal }) => meal.toLowerCase()) })).filter(({ meals }) => meals.length > 0);
  if (said.length === 1) return `All ${said[0].label.toLowerCase()}`;
  return said.map(({ label, meals }, i) => `${i === 0 ? label : label.toLowerCase()} ${listed(meals)}`).join(', ');
}

/** How long a recipe takes, the way anyone would say it: "About 35 min", "About 1 hr 15 min". Empty when it isn't known. */
function timeText(minutes, before = 'About ') {
  if (!(minutes > 0)) return '';
  const near = minutes < 10 ? Math.max(1, Math.round(minutes)) : Math.round(minutes / 5) * 5, hours = Math.floor(near / 60), rest = near % 60;
  return `${before}${[hours > 0 && `${hours} hr`, rest > 0 && `${rest} min`].filter(Boolean).join(' ')}`;
}

/** What a meal asks of the cook: "About 1 hr, 20 min of it hands-on, advanced". Empty for a plan from before there were levels. */
export function effortText({ minutes, active, level }) {
  const time = timeText(minutes), busy = time && active > 0 && active < minutes ? `, ${timeText(active, '')} of it hands-on` : '', name = levelName(level);
  return time && name ? `${time}${busy}, ${name.toLowerCase()}` : `${time}${busy}` || name;
}
