/**
 * utils/dish-kinds.js
 * ====================
 * What kind of dish something is, what it's mainly about, and what each food does in it. A menu with a stew at lunch and another one at
 * dinner is dull, also when they have other names, so utils/choose-dishes.js goes by this.
 */

'use strict';

const { isFlesh } = require('./food-needs');
const { isForTaste } = require('./fit-portions');
const { familyOf } = require('./food-names');

const said = (text) => new RegExp(`(?<![a-z])(?:${text})(?![a-z])`, 'i');

// By its name, the first that fits. What it's served with comes after "with", so that counts last.
const FORMS = [
  ['soup', 'soup|chowder|minestrone|laksa|ramen|ph[oở]|bisque|broth'], ['curry', 'curr(?:y|ied)|dh?[ah]+l|masala|korma|tikka|vindaloo|rendang|massaman|butter chicken|saag'], ['pie', 'pies?|pasty|quiche|tart'],
  ['stew', 'stews?|casserole|ragout|goulash|tagine|hot ?pot|braise[ds]?|bourguignon|cacciatore|slow[- ]cooked|pot roast|chill?i con carne|\\w+ chill?i(?= with|$)|cassoulet'], ['stir-fry', 'stir[- ]?fr(?:y|ied)|fried rice|chow mein|nasi goreng|teriyaki|kung pao|noodles?|pad thai'],
  ['pasta', 'pasta|spaghetti|penne|mac(?:aroni)?|bolognese|carbonara|lasagn[ea]|linguine|fettuccine|gnocchi|rigatoni|risoni'], ['wrap', 'wraps?|tacos?|burritos?|quesadillas?|fajitas?|enchiladas?|gyros|souvlaki|nachos'], ['patties', '\\w*burgers?|patt(?:y|ies)|rissoles?|meat ?balls?|meat ?loaf|koftas?|fritters?'],
  ['salad', 'salads?|slaw|tabb?ouleh'], ['risotto', 'risotto|paella|pilaf|pilau|biryani'], ['toast', 'toast|toast?ies?|sandwich(?:es)?|bruschetta|jaffles?|rolls?|bagels?|muffins?|crumpets?|melt'], ['roast', 'roast(?:ed)?|tray ?bakes?|sheet[- ]pan'], ['eggs', 'omelettes?|frittata|scrambled|shakshuka|eggs?|hash'],
  ['mash', 'mash'], ['potato', '(?:baked|loaded|jacket) potato(?:es)?'], ['bowl', 'bowls?'], ['bake', 'bakes?|baked|gratin'],
], EARLY = [
  ['oats', 'porridge|oatmeal|overnight oats|bircher|oats'], ['smoothie', 'smoothies?|shakes?|lassi'], ['pancakes', 'pancakes?|hotcakes?|pikelets?|waffles?|french toast'], ['wrap', 'wraps?|quesadillas?|burritos?'], ['toast', 'toast|toast?ies?|sandwich(?:es)?|bagels?|muffins?|crumpets?|bruschetta|rolls?'],
  ['eggs', 'omelettes?|frittata|scrambled?|shakshuka|eggs?|hash'], ['yoghurt', 'yogh?urts?|parfait|muesli|granola|cereal'], ['balls', 'balls|bars?|bites|slice'], ['crackers', 'crackers?|rice cakes?|corn thins?|crisp ?breads?'], ['dip', 'dip|hummus|sticks'], ['potato', 'potato(?:es)?'], ['fruit', 'fruit|apples?|oranges?|bananas?|pears?'],
];
const patternsOf = (forms) => forms.map(([form, text]) => [form, said(text)]), MAIN_FORMS = patternsOf(FORMS), EARLY_FORMS = patternsOf(EARLY);
const isMain = ({ type }) => /lunch|dinner/i.test(type);

/** 'pasta', 'stew' or 'toast'. The first food when its name says nothing. */
function formOf(dish) {
  const forms = isMain(dish) ? MAIN_FORMS : EARLY_FORMS, [itself] = dish.name.split(/ (?:with|and a|on the side of) /i);
  return forms.find(([, pattern]) => pattern.test(itself))?.[0] || forms.find(([, pattern]) => pattern.test(dish.name))?.[0] || dish.foods[0]?.name || '';
}

// ── What a food is in a dish ──
const FAT = said('oils?|butter(?! (?:beans?|lettuce|chicken))|margarine|ghee|avocados?|mayo(?:nnaise)?|aioli|tahini|hummus|pesto|coconut (?:milk|cream)|almonds?(?! milk)|cashews?|walnuts?|hazelnuts?|pecans?|pistachios?|macadamias?(?! milk)|peanuts?|(?:mixed )?nuts|(?:chia|pumpkin|sunflower|hemp|sesame) seeds?|pepitas|linseeds?|flax ?seeds?|shredded coconut|desiccated coconut|dark chocolate|chocolate|cream(?! (?:cheese|milk))');
const CARBS = said('rice(?! (?:milk|vinegar|wine))|pasta|penne|spaghetti|macaroni|fusilli|rigatoni|spirals|linguine|fettuccine|lasagne|risoni|noodles?|gnocchi|couscous|quinoa|barley|bulgur|polenta|freekeh|oats|muesli|granola|cereal|corn ?flakes|\\w*bread|sourdough|toast|rolls?|buns?|bagels?|muffins?|crumpets?|baguettes?|pitas?|naan|roti|wraps?|tortillas?|crackers?|rice cakes?|corn thins?|flour|bread ?crumbs|panko|potato(?:es)?|kumara|corn chips|popcorn');
const DAIRY = said('(?:\\w+ )?milk|yogh?urts?|skyr|kefir|quark|cheese|cheddar|parmesan|pecorino|mozzarella|ricotta|fett?a|hall?oumi|mascarpone|brie|camembert|gouda|swiss|sour cream|cream cheese|custard');
const PROTEIN = said('eggs?|tofu|tempeh|lentils?|chickpeas?|(?:kidney|black|cannellini|butter|white|borlotti|navy|pinto|mixed|baked|broad) beans|bean mix|split peas?|edamame|falafels?|protein powder|whey|seitan|mince');
const FRUIT = said('bananas?|apples?|pears?|\\w*berr(?:y|ies)|mango(?:e?s)?|pineapples?|grapes?|\\w*melons?|honeydew|kiwi ?fruits?|kiwis?|peach(?:es)?|nectarines?|plums?|apricots?|cherries|oranges?|mandarins?|grapefruits?|papayas?|passionfruit|pomegranates?|figs?|dates?|raisins?|sultanas?|currants?|prunes?|fruit');

/** 'protein', 'carbs', 'veg', 'fruit', 'dairy', 'fat' or 'flavour'. */
function roleOf(food) {
  const name = String(food || '').toLowerCase().replace(/_/g, ' ');
  if (isForTaste(name)) return 'flavour';
  if (isFlesh(name) || PROTEIN.test(name) && !/\bnoodles?\b/.test(name)) return 'protein';
  if (FAT.test(name) && !/\bsour cream\b/.test(name)) return 'fat';
  if (CARBS.test(name)) return 'carbs';
  if (DAIRY.test(name)) return 'dairy';
  return FRUIT.test(name) ? 'fruit' : 'veg';
}

const ANYWAY = said('oats|milk|bread|toast|wraps?|crackers?|yogh?urts?|muesli|flour'); // what half of the breakfasts are made with
/** What a dish is about, by name: its meat, fish, eggs or beans, or else its cheese. At breakfast that's the fruit, or what's on the toast. */
function mainOf(dish) {
  const foods = dish.foods.filter(({ forTaste }) => !forTaste).map(({ name }) => name), first = (role) => foods.find((name) => roleOf(name) === role);
  if (isMain(dish)) return first('protein') || foods.find((name) => /chees|cheddar|fett?a|hall?oumi|ricotta/i.test(name)) || foods[0];
  return first('fruit') || foods.find((name) => !ANYWAY.test(name) && roleOf(name) !== 'fat') || foods.find((name) => !ANYWAY.test(name)) || foods[0];
}

const SAME = 0.7; // of the foods in the smaller one
const idOf = (name) => familyOf(name, { isSmall: true }) || name;
/** Whether two dishes are the same kind, about the same thing and with nearly the same in them. */
function isAlike(one, other) {
  if (isMain(one) !== isMain(other) || formOf(one) !== formOf(other) || idOf(mainOf(one)) !== idOf(mainOf(other))) return false;
  const [a, b] = [one, other].map(({ foods }) => new Set(foods.filter(({ name, forTaste }) => !forTaste && !/\boil\b/.test(name)).map(({ name }) => idOf(name)))), shared = [...a].filter((id) => b.has(id)).length;
  return shared >= SAME * Math.min(a.size, b.size);
}

module.exports = { formOf, mainOf, isAlike, roleOf };
