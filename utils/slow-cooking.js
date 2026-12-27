/**
 * utils/slow-cooking.js
 * ======================
 * What's cooked slowly: a braise, a stew, a ragu. People ask for it ("I want a slow cooked dinner"), and a dish can promise it in its
 * name. Then it takes meat that gets better by it, and time: mince that's done in a quarter of an hour is another dish.
 */

'use strict';

const word = (text) => new RegExp(`(?<![a-z])(?:${text})(?![a-z])`, 'i');

const SLOWLY = 'slow(?:ly)?[- ]?(?:cook(?:ed|er|ing)?|brais\\w+|simmer\\w*|roast\\w*|baked)', LONG_ONES = `${SLOWLY}|brais(?:e|ed)|pot[- ]roast(?:ed)?|osso ?buco|pulled (?:beef|pork|lamb|chicken)|bourguignon|tagine|rag[uù]|rendang|goulash`;
const SLOW_DISH = word(`${LONG_ONES}|\\w*stews?|casseroles?|ragout|hot ?pot|cassoulet|cacciatore`), PROMISES_IT = word(LONG_ONES);
/** The words of someone who asks for it. */
const ASKED = `(?:${SLOWLY}|crock ?pot)(?: (?:dinners?|meals?|dish(?:es)?|food|meats?|recipes?|things?|beef|lamb|pork|chicken))?`;
const asksForIt = (text) => word(ASKED).test(text);

const TAKES_LONG = word('(?:diced|stewing|gravy|chuck|casserole|braising) (?:beef|steak|lamb|pork|veal)|(?:lamb|beef|veal) shanks?|\\w+ shoulder|brisket|osso ?buco|oxtail|(?:beef|pork) cheeks?|short ribs');
/** Whether a dish has to cook slowly for hours: it says so, or it's a stew of meat that's tough until then. */
const isSlow = (name, foods) => PROMISES_IT.test(name) || (SLOW_DISH.test(name) && foods.some((food) => TAKES_LONG.test(food)));

const LEAST = [75, 40]; // minutes in all, for meat like that and for anything else
/** What's wrong with a recipe for a slow-cooked dish that isn't, in words for the AI. Null when nothing is. */
function tooQuick(name, foods, minutes) {
  if (!minutes || !isSlow(name, foods)) return null;
  const tough = foods.find((food) => TAKES_LONG.test(food)), least = LEAST[tough ? 0 : 1];
  return minutes < least ? `it's a slow-cooked dish and it's done in ${minutes} minutes${tough ? `, while ${tough} is still tough by then` : ''}` : null;
}

const OF_MINCE = word('rag[uù]|bolognese|chill?i|meat ?balls?|meat ?loaf|koftas?|rissoles?|mince|keema|pies?|sloppy joes?'), MINCE = /^(?:(?:extra )?(?:lean|premium|heart smart) )*(beef|lamb|pork|veal|kangaroo|chicken|turkey) mince$/i;
/** The meat for a dish: a braise with mince is made with diced meat instead, unless it's a ragu or has meatballs in it. */
function meatFor(name, food) {
  const [, animal] = MINCE.exec(food) || [];
  if (!animal || !SLOW_DISH.test(name) || OF_MINCE.test(name)) return food;
  return /chicken|turkey/i.test(animal) ? 'chicken thigh fillets' : `diced ${animal.toLowerCase()}`;
}

/** For the AI that thinks of the dishes, when they asked for it. meat: whether they can have any */
const slowDishLine = (meat) => `A slow-cooked dish braises or simmers gently for an hour and a half or more, and is made with ${meat ? 'what gets better by that: diced beef, gravy beef, lamb shoulder, pork shoulder or chicken thighs, or ' : ''}lentils, beans and root vegetables. Never with mince, but for a ragu.`;
/** For the one that writes the recipe. */
const SLOW_RECIPE = `IT'S COOKED SLOWLY
- The slow part is what makes this dish. Brown the main thing, make the sauce, and then let it cook covered, very gently, on the lowest heat or in the oven at 150°C: 1.5 to 2.5 hours for diced beef, lamb or pork, 45 to 60 minutes for chicken, 40 to 60 minutes for lentils, beans or mince. Say how to tell it's done: the meat falls apart under a fork.
- Give the stock or measured water that keeps it covered for all that time, and say when to stir and when to add the vegetables, so they don't fall apart.
- The hands-on part is about 30 minutes. "minutes" is all of it, the slow part too, so this one may take longer than was said above.`;

module.exports = { ASKED, SLOW_DISH, asksForIt, isSlow, tooQuick, meatFor, slowDishLine, SLOW_RECIPE };
