// web/src/helpers/cooking.js
// Where somebody is in a recipe, what they've ticked off, and the timers that run. It's kept on this device, so closing the recipe, the
// app or the phone doesn't lose it. Timers go by the clock: one that ran out while Cheffy was closed has run out.

const KEY = 'cheffy:cache:cooking', TOO_OLD = 12 * 3600 * 1000;

let state = { meals: {}, timers: [], open: null }; // open: { id, step } of the recipe that's on the full screen, or that has to go there
const listeners = new Set();
const put = (next) => {
  state = { ...state, ...next };
  try { localStorage.setItem(KEY, JSON.stringify({ meals: state.meals, timers: state.timers })); } catch { /* it's still there until the app closes */ }
  listeners.forEach((hear) => hear());
};
export const getCooking = () => state;
export const listenToCooking = (hear) => { listeners.add(hear); return () => listeners.delete(hear); };

/** What's kept on this device, without what's from yesterday. */
export function reload(now = Date.now()) {
  let kept = null;
  try { kept = JSON.parse(localStorage.getItem(KEY)); } catch { /* not ours */ }
  const isOf = (one) => one && typeof one === 'object', isNew = (at) => at > now - TOO_OLD;
  state = {
    open: null,
    meals: Object.fromEntries(Object.entries(isOf(kept?.meals) ? kept.meals : {}).filter(([, one]) => isOf(one) && Number.isInteger(one.step) && isNew(one.at))),
    timers: (Array.isArray(kept?.timers) ? kept.timers : []).filter((one) => isOf(one) && one.seconds > 0 && isNew(one.startedAt)),
  };
  listeners.forEach((hear) => hear());
}

/** What a recipe is known by: its name and its steps. After a swap it's another recipe. */
export function idOf(meal) {
  let sum = 7;
  for (const char of (meal?.instructions || []).join('\n')) sum = (sum * 31 + char.codePointAt(0)) % 2147483647;
  return `${meal?.name || ''} ${sum.toString(36)}`;
}

/* ── Its steps ── */

const mealIn = (id) => state.meals[id] || { step: 0, done: [] };
/** The step they're at, or null when they haven't started. */
export const stepIn = (id) => state.meals[id]?.step ?? null;
export const isTicked = (id, line) => Boolean(state.meals[id]?.done?.includes(line));
export const goTo = (id, step, now = Date.now()) => { if (stepIn(id) !== step) put({ meals: { ...state.meals, [id]: { ...mealIn(id), step, at: now } } }); };
/** Ticks a line off, or back on. line: "2.0" for the first one of the third step */
export function tick(id, line, now = Date.now()) {
  const meal = mealIn(id), done = meal.done || [];
  put({ meals: { ...state.meals, [id]: { ...meal, at: now, done: done.includes(line) ? done.filter((one) => one !== line) : [...done, line] } } });
}
export function finish(id) {
  const { [id]: over, ...meals } = state.meals;
  put({ meals, timers: state.timers.filter(({ meal }) => meal !== id), open: null });
}

/** Puts a recipe on the full screen, at a step or where they were. */
export const openCooking = (id, step = stepIn(id) ?? 0) => { goTo(id, step); put({ open: { id, step } }); };
export const closeCooking = () => put({ open: null });

/* ── Timers ── */

const change = (id, how) => put({ timers: state.timers.map((one) => (one.id === id ? { ...one, ...how(one) } : one)) });
export const timerAt = (meal, step, at) => state.timers.find((one) => one.meal === meal && one.step === step && one.at === at);
/** Whole seconds until it goes off, and 0 from then on. */
export const leftOf = (timer, now = Date.now()) => Math.max(0, Math.ceil(timer.left ?? (timer.endsAt - now) / 1000));

/** @param {{ meal: string, step: number, at: number, name: string, what: string, seconds: number, upTo: number }} about - at: which of the times in the step */
export function startTimer(about, now = Date.now()) {
  if (timerAt(about.meal, about.step, about.at)) return;
  put({ timers: [...state.timers, { ...about, id: `${now.toString(36)}${Math.random().toString(36).slice(2, 6)}`, startedAt: now, total: about.seconds, endsAt: now + about.seconds * 1000 }] });
}
export const pauseTimer = (id, now = Date.now()) => change(id, (one) => ({ left: leftOf(one, now) }));
export const resumeTimer = (id, now = Date.now()) => change(id, ({ left }) => ({ left: undefined, endsAt: now + left * 1000 }));
export const moreTime = (id, seconds, now = Date.now()) => change(id, (one) => {
  const left = leftOf(one, now) + seconds;
  return { total: Math.max(one.total, left), ...(one.left != null ? { left } : { endsAt: now + left * 1000 }) };
});
export const stopTimer = (id) => put({ timers: state.timers.filter((one) => one.id !== id) });

/** "12:00", "0:09", "1:02:05" */
export function clock(seconds) {
  const two = (value) => String(value).padStart(2, '0'), hours = Math.floor(seconds / 3600), minutes = Math.floor((seconds % 3600) / 60);
  return hours > 0 ? `${hours}:${two(minutes)}:${two(seconds % 60)}` : `${minutes}:${two(seconds % 60)}`;
}

reload();
