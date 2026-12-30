// web/src/helpers/chefNotes.js
// What the chef says next to the steps of a recipe. The server writes and checks these: see utils/chef-notes.js.

const NOTES = [['key', 'Get this right'], ['ahead', 'Make ahead'], ['plate', 'To plate'], ['why', 'Why it works'], ['pro', 'The restaurant way (optional)']];

/** [{ id, label, text }], the most useful first. Empty for a plan from before there were any. */
export const notesOf = (meal) => NOTES.filter(([id]) => typeof meal?.notes?.[id] === 'string' && meal.notes[id].trim()).map(([id, label]) => ({ id, label, text: meal.notes[id].trim() }));
