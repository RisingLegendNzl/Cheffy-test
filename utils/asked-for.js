/**
 * utils/asked-for.js
 * ===================
 * The foods someone asked for in "What do you feel like eating?". Those are always in the plan, whatever the budget: they
 * used to be left out for their price like any other food, steak first.
 *
 * The AI marks them on its list ("asked"), and here the words themselves are read too, so it doesn't depend on the AI.
 */

'use strict';

const { DISH_WORDS } = require('./dish-check');
const { notAllowed } = require('./food-needs');

// Not something anyone asks for by itself: "spicy", "with herbs". What it takes is up to the dish.
const NOT_ASKED = new Set(['spicy', 'herbs', 'spices', 'salt', 'pepper', 'oil', 'butter', 'stock', 'sugar', 'garlic', 'onion', 'wine', 'breadcrumbs']);
// A dish can be called a steak when it's tuna. Someone who asks for steak wants beef.
const MEANT = { steak: /\b(?:beef|steaks?|sirloin|rump|porterhouse|scotch fillet|eye fillet|rib ?eye|t[- ]bone)\b(?!.*(?:mince|stock|jerky|sausage))/i };
const WORDS = DISH_WORDS.filter(({ word }) => !NOT_ASKED.has(word)).map((one) => ({ ...one, foods: MEANT[one.word] || one.foods }));
// "No mushrooms or fish": what they don't want isn't asked for. With an allergy it's better to miss something that is.
const NOT_WANTED = /\b(?:no|not|without|avoid|skip|except|hate|dislike|allerg\w*|intoleran\w*|can'?t (?:have|eat|stand)|don'?t (?:like|want|eat|give me|include)|anything but|instead of|rather than|sick of|tired of)\b[^.;:!?\n—–]*?(?=\bbut\b|\bi(?:'d| would)? (?:want|like|love|feel)\b|[.;:!?\n—–]|$)/gi;
const MOST = 10; // foods. An AI that marks everything has marked nothing.

/** What they typed, without what they don't want, and only that. */
const wantedIn = (text) => String(text || '').replace(/[’`]/g, "'").replace(NOT_WANTED, ' ');
const notWantedIn = (text) => (String(text || '').replace(/[’`]/g, "'").match(NOT_WANTED) || []).join('. ');

/**
 * What a text asks for, as groups of words. Of "chicken or beef" one is enough, and that's a group of two.
 * @param {string} text
 * @returns {{ word: string, own: RegExp, foods: RegExp }[][]}
 */
function groupsIn(text) {
  const wanted = wantedIn(text).toLowerCase();
  const wordsIn = (part) => WORDS.filter(({ own }) => own.test(part));
  const groups = wanted.split(/[.,;:!?\n—–&+/]|\b(?:and|with|then|plus)\b/).flatMap((part) => (/\bor\b/.test(part) ? [wordsIn(part)] : wordsIn(part).map((word) => [word])));
  return groups.filter((group, i) => group.length > 0 && groups.findIndex((other) => other.map(({ word }) => word).join() === group.map(({ word }) => word).join()) === i);
}

/** The first food for a group: one with the word itself in its name, or another that makes it true (mince for "beef"). */
const foodFor = (group, foods) => group.map(({ own }) => foods.find(({ key }) => own.test(key))).find(Boolean) || group.map(({ foods: any }) => foods.find(({ key }) => any.test(key))).find(Boolean);

/** The list with asked: true on what they asked for, and those first. */
function markAsked(foods, text) {
  const asked = new Set(groupsIn(text).map((group) => foodFor(group, foods)).filter(Boolean));
  if (String(text || '').trim()) for (const food of foods) if (food.asked && asked.size < MOST) asked.add(food);
  const marked = foods.map(({ asked: _, ...food }, i) => (asked.has(foods[i]) ? { ...food, asked: true } : food));
  return [...marked.filter((food) => food.asked), ...marked.filter((food) => !food.asked)];
}

/**
 * What they asked for that nothing on the list is for: ["steak", "chicken or beef"]
 * @param {object} [limits] - From needsIn() in utils/food-needs.js. A food they can't have isn't missed.
 */
const notListed = (foods, text, limits) => groupsIn(text).map((group) => (limits ? group.filter(({ word }) => !notAllowed(word, limits)) : group))
  .filter((group) => group.length > 0 && !foodFor(group, foods)).map((group) => group.map(({ word }) => word).join(' or '));

/**
 * What they asked for and can't have, for the plan to say so. Not when there's one they can have, like vegan cheese.
 * @param {{ key: string }[]} foods - What's in the plan
 * @returns {{ food: string, say: string, why: string }[]} food: in their own words. say: what's in it that they can't have
 */
function askedButNot(text, foods, limits) {
  const said = String(text || '').toLowerCase(), as = ({ word, own }) => { const [found] = own.exec(said) || []; return found?.endsWith('s') ? found : word; };
  return groupsIn(text).filter((group) => group.every(({ word }) => notAllowed(word, limits)) && !foodFor(group, foods))
    .map((group) => { const { say, why } = notAllowed(group[0].word, limits); return { food: group.map(as).join(' or '), say, why }; });
}

module.exports = { markAsked, notListed, askedButNot, groupsIn, wantedIn, notWantedIn };
