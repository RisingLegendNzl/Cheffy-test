// web/src/helpers/motion.js
// The sums behind how things move. What moves is in prep/motion.jsx.

const NUMBER = /^(\D*?)(\d[\d,]*(?:\.\d+)?)(\D*)$/;
const parts = (text) => {
  const [, before, digits, after] = String(text ?? '').match(NUMBER) || [];
  return digits ? { before, after, value: Number(digits.replace(/,/g, '')) } : null;
};

/** What to show on the way from one number to another: share (0 to 1) => text. null when there's nothing to roll. */
export function between(from, to) {
  const a = parts(from), b = parts(to);
  if (!a || !b || a.before !== b.before || a.after !== b.after || a.value === b.value) return null;
  return (share) => (share >= 1 ? to : share <= 0 ? from : `${b.before}${Math.round(a.value + (b.value - a.value) * share).toLocaleString('en-NZ')}${b.after}`);
}

/** Which way the next thing comes in, from where the old and the new are in their row: 'next', 'back' or '' */
export const wayTo = (was, now) => (was < 0 || now < 0 || was === now ? '' : now > was ? 'next' : 'back');

const FAR = 28, FAST = 0.11, NUDGE = 10; // px, px a ms, px
/** Whether letting go here puts a message away. moved: px, up is less than 0. ms: how long it was held */
export const isFlung = (moved, ms) => moved < -FAR || (moved < -NUDGE && -moved / Math.max(ms, 1) > FAST);

const MOST = 24;
/** How far something follows the finger: all the way up, and less and less down. */
export const give = (moved) => (moved <= 0 ? moved : MOST * (1 - 1 / (1 + moved / (MOST * 2))));
