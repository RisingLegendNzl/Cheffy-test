/**
 * utils/chef-notes.js
 * ====================
 * What a recipe says besides its steps: the moment that decides it, what can be made ahead, how to plate it, why it works, and how a
 * restaurant would do it. How many of those there are goes by the level in Settings (MODES in utils/chef.js).
 *
 * They're extra. So one that isn't right is left out, and nobody waits for another recipe because of it.
 */

'use strict';

const { notInIt } = require('./dish-check');
const { notAllowed } = require('./food-needs');
const { claimIn } = require('./claims');
const { washedMeat } = require('./recipe-steps');
const { modeFor } = require('./chef');

// asks: what the AI is told it's for
const NOTES = {
  key: 'the critical moment of this dish: what usually goes wrong there, how to see it coming, and how to save it',
  ahead: 'what can be made ahead and how long it keeps in the fridge, and what has to wait until the last minute. Leave it out when nothing can',
  plate: 'how to put it on the plate, from the bottom up',
  why: 'why the main decision in this dish works: the flavours, or the science',
  pro: 'how a professional kitchen would do one part of it, as an extra that can be skipped. With no other food than what\'s on the list',
};
const LONGEST = 320;
const MADE_UP = /\b(?:(?:well |thoroughly |kitchen[- ]?|taste[- ]?|home[- ]?)tested|tested (?:by|in|and|recipe)|we(?:'ve|’ve| have)? tested|tried and (?:tested|true)|award[- ]winning|(?:customers?|guests?|family|crowd)(?:['’]s?)? favou?rites?|michelin)\b/i;

/** The lines about "notes" and "active" in the question for a recipe. Empty when there are none at this level. */
function askForNotes(thinking) {
  const { notes } = modeFor(thinking);
  if (notes.length === 0) return { rules: '', shape: '' };
  return {
    rules: `- "active": how many of those minutes the cook is really busy. The rest is oven, simmering or resting time.
- "notes": what a good chef would tell them next to the steps, each one or two short sentences, and nothing the steps already say. Only foods on the ingredient list.
${notes.map((id) => `  - "${id}": ${NOTES[id]}.`).join('\n')}\n`,
    shape: `,"active":15,"notes":{${notes.map((id) => `"${id}":"..."`).join(',')}}`,
  };
}

/** A text of at most so long, cut after a sentence. */
const fitted = (text) => { let left = ''; for (const sentence of text.replace(/\s+/g, ' ').trim().match(/[^.!?]+(?:[.!?]+(?=\s|$)|[.!?]+|$)/g) || []) { if (left.length + sentence.length > LONGEST) break; left += sentence; } return left.trim(); };

/**
 * The notes of a recipe that can be used.
 * @param {object} answer - What the AI wrote
 * @param {{ items: object[], limits: object, thinking: string }} about - limits: what they can't have, from needsIn()
 * @returns {object|null} By id: { key: "...", ahead: "..." }
 */
function notesIn(answer, { items, limits, thinking }) {
  const said = answer?.notes && typeof answer.notes === 'object' ? answer.notes : {}, good = {};
  for (const id of modeFor(thinking).notes) {
    const text = typeof said[id] === 'string' ? fitted(said[id]) : '';
    if (!text || /^(?:none|n\/?a|nothing|-)\.?$/i.test(text)) continue;
    const isWrong = notInIt(text, items, { isSteps: true }).length > 0 || claimIn(text) || MADE_UP.test(text) || washedMeat([text]) || (limits?.any && limits.avoid.some(({ pattern }) => pattern.test(text))) || (limits?.any && notAllowed(text, limits));
    if (!isWrong) good[id] = text;
  }
  return Object.keys(good).length > 0 ? good : null;
}

/** How many minutes of a recipe the cook is busy. Null when it doesn't say, or when that's nearly all of it. */
function activeIn({ active }, minutes) {
  const said = Math.round(Number(active));
  return said > 0 && minutes > 0 && said <= 0.8 * minutes && minutes - said >= 10 ? said : null;
}

module.exports = { askForNotes, notesIn, activeIn };
