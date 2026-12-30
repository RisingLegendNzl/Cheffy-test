// web/src/helpers/chefNotes.js
// What the chef says next to the steps of a recipe. The server writes and checks these: see utils/chef-notes.js.

const NOTES = [['key', 'Get this right'], ['ahead', 'Make ahead'], ['plate', 'To plate'], ['why', 'Why it works'], ['pro', 'The restaurant way (optional)']];

/** [{ id, label, text }], the most useful first. Empty for a plan from before there were any. */
export const notesOf = (meal) => NOTES.filter(([id]) => typeof meal?.notes?.[id] === 'string' && meal.notes[id].trim()).map(([id, label]) => ({ id, label, text: meal.notes[id].trim() }));

const wordsOf = (text) => new Set(String(text).toLowerCase().split(/[^a-z]+/).filter((word) => word.length > 3 && !/^(?:with|that|this|them|they|then|than|when|from|into|your|have|until|over|about|before|after|minutes?|water|well|more|some|only|will|just|keep|take|because|instead|which|while)$/.test(word)).map((word) => word.replace(/(?:ing|ed|es|s)$/, '')));
/** The step where a note has to be seen: how to plate at the last one, and the moment to get right where it's about the same things. -1 when that isn't clear. */
export function stepOfNote({ id, text }, steps) {
  if (id === 'plate') return steps.length - 1;
  if (id !== 'key') return -1;
  const words = wordsOf(text), scores = steps.map((step) => [...wordsOf(step.text)].filter((word) => words.has(word)).length), most = Math.max(...scores);
  return most >= 2 && scores.filter((score) => score === most).length === 1 ? scores.indexOf(most) : -1;
}
