/**
 * utils/asked-for.js
 * ===================
 * What someone says they feel like eating, as the foods in it: "a steak, and chicken or beef with rice". utils/wishes.js makes that
 * what a dish has to have, and those dishes are always in the plan, whatever the budget.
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
const NOT_WANTED = /\b(?:no|not|nothing|without|avoid|skip|except|hate|dislike|allerg\w*|intoleran\w*|can'?t (?:have|eat|stand)|don'?t (?:like|want|eat|give me|include)|anything but|instead of|rather than|sick of|tired of)\b[^.;:!?\n—–]*?(?=\bbut\b|\bi(?:'d| would)? (?:want|like|love|feel)\b|[.;:!?\n—–]|$)/gi;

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

module.exports = { askedButNot, groupsIn, wantedIn, notWantedIn };
