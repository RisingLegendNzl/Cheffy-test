/**
 * utils/wishes.js
 * ================
 * What someone feels like eating, as wishes that a dish can meet: "mac & cheese, steak" is two of them. Every wish is in the plan,
 * whatever the budget. A dish they name counts as a whole: cheese on toast isn't a bit of mac and cheese.
 */

'use strict';

const { groupsIn, wantedIn } = require('./asked-for');
const { needsIn, notAllowed } = require('./food-needs');
const { ASKED, SLOW_DISH } = require('./slow-cooking');
const { ASKED_COURSES, COURSES } = require('./chef');

const word = (text) => new RegExp(`(?<![a-z])(?:${text})(?![a-z])`, 'i');
const FOR_THE_MORNING = /pancakes|french toast|porridge|overnight|smoothies|benedict|big breakfast/, FRUIT = /^(?:banana|apple|pear|peach|nectarine|apricot|plum|grape|kiwi|kiwifruit|melon|watermelon|rockmelon|strawberry|blueberry|raspberry|blackberry|berry|cherry|date|fig|oat|yoghurt)$/;
// Dishes people ask for: how they say it, and what else it's called on a menu. foods: what makes it that dish when the name doesn't say so
const DISHES = [
  [ASKED_COURSES, COURSES],
  ['mac(?:aroni)?[ -]*(?:and|&|\'?n\'?)[ -]*cheese', 'mac(?:aroni)?[ -]*(?:and|&|\'?n\'?)[ -]*cheese|cheesy mac(?:aroni)?|macaroni cheese|cheese macaroni'],
  ['(?:shepherd|cottage)[\'’]?s?[\'’]? pies?', '(?:shepherd|cottage)[\'’]?s?[\'’]? pie|pie with (?:potato|mash)|potato[- ]topped pie'],
  ['(?:slow[- ]cooked |hearty |beef |lamb |irish )*(?:stews?|casseroles?|hot ?pots?)', '\\w*stew|casserole|ragout|hot ?pot|brais\\w+|goulash|bourguignon|tagine|slow[- ]cooked|cassoulet|cacciatore|pot roast'],
  [ASKED, SLOW_DISH.source], // after the stews: "slow-cooked stews" is one wish
  ['fish (?:and|&|\'?n\'?) chips', 'fish (?:and|&|\'?n\'?) chips|(?:crumbed|battered|baked) fish with .*(?:chips|wedges)'], ['bangers (?:and|&) mash|sausages? (?:and|&|with) mash', 'bangers|sausages?.*mash'],
  ['spag(?:hetti)?[ -]*bol(?:ognese|ognaise)?|bolognese', 'bolognese|bolognaise|spag bol|meat sauce'], ['lasagn[ea]', 'lasagn[ea]'], ['carbonara', 'carbonara'], ['pasta bakes?', 'pasta bake|baked (?:pasta|penne|ziti|rigatoni)'], ['(?:chicken )?parm(?:a|igiana|y)?(?!esan)', 'parm(?:a|igiana|y)'],
  ['pizzas?', 'pizza|flatbread'], ['burgers?|hamburgers?', '\\w*burger|patt(?:y|ies)'], ['tacos?', 'tacos?'], ['burritos?|burrito bowls?', 'burrito'], ['nachos', 'nachos'], ['quesadillas?', 'quesadillas?'], ['fajitas?', 'fajitas?'], ['enchiladas?', 'enchiladas?'], ['chill?i con carne|bean chill?i', 'chill?i con carne|bean chill?i|\\w+ chill?i(?= with|$)'],
  ['butter chicken', 'butter chicken'], ['tikka(?: masala)?', 'tikka'], ['satay', 'satay|peanut (?:chicken|noodles)'], ['pad thai', 'pad thai'], ['laksa', 'laksa'], ['ramen', 'ramen'], ['ph[oở](?![a-z])', 'ph[oở]'], ['nasi goreng', 'nasi goreng'], ['teriyaki', 'teriyaki'], ['katsu', 'katsu'], ['sushi|poke(?: bowls?)?', 'sushi|poke'], ['dumplings?', 'dumplings?|gyoza|potstickers?'],
  ['curr(?:y|ies)', 'curr(?:y|ied)|masala|korma|tikka|butter chicken|rendang|massaman|vindaloo|laksa|dh?[ah]+l|rogan josh|saag'], ['dh?[ah]+l', 'dh?[ah]+l'], ['stir[ -]?fr(?:y|ies|ied)', 'stir[ -]?fr(?:y|ied)|chow mein|chop suey|kung pao'], ['fried rice', 'fried rice|nasi goreng'],
  ['risottos?', 'risotto'], ['paella', 'paella'], ['gnocchi', 'gnocchi'], ['noodles?(?: soups?| dish(?:es)?)?', '\\w*noodles?|ramen|laksa|pad thai|chow mein|ph[oở]|udon|soba|mee goreng'], ['pastas?', 'pasta|spaghetti|penne|fettuccine|linguine|lasagn[ea]|carbonara|bolognese|mac(?:aroni)? (?:and|&) cheese|rigatoni|gnocchi'],
  ['soups?', 'soup|broth|chowder|minestrone|laksa|ramen|ph[oở]|bisque'], ['salads?', 'salad|slaw|tabb?ouleh'], ['(?:sunday )?roasts?(?: dinners?| chicken| beef| lamb)?', 'roast(?:ed)?'], ['schnitzels?', 'schnitzel|crumbed'], ['meat ?balls?', 'meat ?balls?|koftas?'], ['ribs', 'ribs'], ['kebabs?|souvlaki|gyros', 'kebabs?|souvlaki|gyros|skewers?|kofta'], ['falafels?', 'falafel'], ['shakshuka', 'shakshuka|eggs in .*tomato'],
  ['wraps?', 'wraps?|burrito|quesadilla|gyros'], ['toasties?|toasted sandwich(?:es)?|grilled cheese', 'toasties?|toasted sandwich|grilled cheese|cheese (?:and \\w+ )?toast'], ['sandwich(?:es)?', 'sandwich(?:es)?|toasties?|rolls?|banh mi'], ['(?:meat )?pies?(?! chart)', 'pie|pasty|pasties'], ['quiches?|frittatas?', 'quiche|frittata|tart'], ['omelettes?', 'omelettes?|frittata'],
  ['pancakes?|hotcakes?|pikelets?', 'pancakes?|hotcakes?|pikelets?|crepes?'], ['french toast', 'french toast'], ['porridge|oatmeal', 'porridge|oatmeal'], ['overnight oats|bircher(?: muesli)?', 'overnight oats|bircher'], ['smoothies?', 'smoothies?|shake'], ['eggs benedict', 'benedict'], ['big breakfasts?|fry[- ]?ups?|full english', 'big breakfast|fry[- ]?up|full english'],
].map(([says, called]) => ({ says: word(says), called: word(called), isEarly: FOR_THE_MORNING.test(says) }));

const MOST = 8;
const namesOf = ({ foods }) => foods.map(({ name }) => name);

/**
 * @param {string} text - What they typed at "What do you feel like eating?"
 * @param {object} [limits] - What they can't have, from needsIn() in utils/food-needs.js. A wish for that isn't one the plan can meet.
 * @returns {{ said: string, isEarly: boolean, isMet: (dish: { name: string, foods: { name: string }[] }) => boolean }[]} said: in their
 *   words. isEarly: it's for breakfast or a snack, and not for lunch or dinner
 */
function wishesIn(text, limits = needsIn()) {
  const found = [], own = wantedIn(text).replace(/\s+/g, ' ');
  // Whole dishes first, so the cheese in "mac & cheese" isn't a wish by itself
  let left = own;
  for (const { says, called, isEarly } of DISHES) for (let match = says.exec(left); match; match = says.exec(left)) {
    found.push({ said: match[0].trim(), at: own.toLowerCase().indexOf(match[0].trim().toLowerCase()), isEarly, isMet: ({ name }) => called.test(name) });
    left = `${left.slice(0, match.index)} §${found.length - 1}§ ${left.slice(match.index + match[0].length)}`;
  }
  const wishes = [], placeOf = (pattern) => { const at = own.search(pattern); return at < 0 ? own.length : at; };
  for (const part of left.split(/[.,;:!?\n—–+/]|\b(?:and|with|then|plus)\b|&/)) {
    const dishes = [...part.matchAll(/§(\d+)§/g)].map(([, i]) => found[i]), isEither = /\bor\b/i.test(part);
    const foods = groupsIn(part.replace(/§\d+§/g, ' ')).map((group) => group.filter((one) => !notAllowed(one.word, limits))).filter((group) => group.length > 0)
      .map((group) => ({ said: group.map((one) => one.word).join(' or '), at: placeOf(group[0].own), isEarly: group.every((one) => FRUIT.test(one.word)), isMet: (dish) => group.some(({ own: name, foods: any }) => namesOf(dish).some((food) => name.test(food) || any.test(food))) }));
    const all = [...dishes, ...foods];
    if (isEither && all.length > 1) wishes.push({ said: all.map(({ said }) => said).join(' or '), at: all[0].at, isEarly: all.every((one) => one.isEarly), isMet: (dish) => all.some(({ isMet }) => isMet(dish)) });
    else wishes.push(...all);
  }
  return wishes.filter(({ said }, i) => wishes.findIndex((other) => other.said.toLowerCase() === said.toLowerCase()) === i).sort((a, b) => a.at - b.at).slice(0, MOST).map(({ at, ...wish }) => wish);
}

module.exports = { wishesIn };
