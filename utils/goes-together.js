/**
 * utils/goes-together.js
 * =======================
 * What belongs in a dish. An AI that has to make a snack of whatever there is comes up with banana and orange wraps, or porridge with
 * cheddar. So every dish is looked at here before it can go on the menu, and so is every food that's added to a meal to reach the
 * day's targets.
 *
 * It's only about what nobody makes. Whether a dish is any good is up to the cook.
 */

'use strict';

const { isFlesh } = require('./food-needs');
const { isCourses } = require('./chef');

const any = (text) => new RegExp(`(?<![a-z])(?:${text.replace(/\s*\n\s*/g, '')})(?![a-z])`, 'i');

const FRUIT = any(`bananas?|apples?(?! (?:cider|sauce))|pears?|\\w*berr(?:y|ies)|mango(?:e?s)?|pineapples?|grapes?(?! ?seed)|\\w*melons?|honeydew|kiwi ?fruits?|kiwis?|peach(?:es)?|nectarines?|plums?|apricots?|cherr(?:y|ies)(?! tomato)|oranges?|mandarins?|grapefruits?
  |papayas?|passionfruit|pomegranates?|figs?|dates?|raisins?|sultanas?|currants?|prunes?|frozen fruit|fruit salad|mixed fruit`);
// Fruit that's also at home in a savoury dish
const IN_SAVOURY = any('apples?|pears?|mango(?:e?s)?|pineapples?|grapes?|peach(?:es)?|oranges?|mandarins?|grapefruits?|pomegranates?|cranberr(?:y|ies)|figs?|dates?|raisins?|sultanas?|currants?|(?:dried )?apricots?|prunes?|watermelon');
const SWEETENED = any('honey|jam|marmalade|(?:maple|golden|rice malt) syrup|(?:brown |caster |icing |raw )?sugar(?! snaps?)|chocolate|cocoa(?: powder)?|cacao(?: powder)?|nutella|vanilla(?: extract| essence)?|custard|condensed milk');
const NUT_BUTTER = any('(?:peanut|almond|cashew|nut) butter|tahini');
const NUTS = any('almonds?|cashews?|walnuts?|hazelnuts?|pecans?|pistachios?|macadamias?|peanuts?|mixed nuts|nuts|(?:chia|pumpkin|sunflower|hemp|sesame) seeds?|pepitas|linseeds?|flax ?seeds?|shredded coconut|desiccated coconut|coconut flakes');
const MILK = any('(?:low fat |light |lite |skim |full cream |whole |lactose free |unsweetened )*(?:(?:almond|oat|soy|rice|macadamia) )?milk|kefir'), YOGHURT = any('yogh?urts?|skyr|quark');
const SOFT_CHEESE = any('ricotta|cottage cheese|cream cheese|mascarpone|goat\'?s? cheese|brie|camembert|blue cheese|feta|fetta|labneh');
const CHEESE = any('cheddar|tasty cheese|cheese(?: slices?)?|parmesan|pecorino|mozzarella|gouda|swiss|colby|edam|halloumi|haloumi|provolone|bocconcini');
const isHardCheese = (food) => CHEESE.test(food) && !SOFT_CHEESE.test(food);
const EGGS = any('eggs?(?! ?plants?| noodles?)'), OATS = any('oats|muesli|granola|oat bran'), OIL = any('oils?|butter|margarine|ghee');
const BREAD = any('\\w*bread|toast|sourdough|rolls?|buns?|bagels?|muffins?|baguettes?|ciabatta|crumpets?|pitas?|naan|roti|raisin toast|loaf|crisp ?breads?'), WRAPS = any('wraps?|tortillas?|flat ?breads?'), CRACKERS = any('crackers?|rice cakes?|corn thins?|crisp ?breads?');
const VEG = any(`onions?|shallots?|leeks?|capsicums?|tomato(?:es)?|broccoli\\w*|cauliflowers?|cabbages?|zucchinis?|eggplants?|mushrooms?|celery|peas|beans?|corn|asparagus|lettuce|rocket|spinach|kale|silverbeet|cucumbers?|carrots?|potato(?:es)?|pumpkins?|beetroots?
  |mixed vegetables|stir[- ]fry vegetables|greens|salad(?: leaves| mix)?|coleslaw|olives?(?! oil)|avocados?`);
const PULSES = any('lentils?|chickpeas?|(?:kidney|black|cannellini|butter|white|borlotti|navy|pinto|mixed|baked|broad) beans?|split peas?|hummus|tofu|tempeh|edamame|falafel');
const STARCH = any('rice(?! cakes?| crackers?)|pasta|penne|spaghetti|macaroni|fusilli|noodles?|couscous|quinoa|gnocchi|polenta|bulgur|barley');
const SAVOURY_TASTE = any(`garlic|stock|broth|soy sauce|tamari|fish sauce|oyster sauce|hoisin|worcestershire(?: sauce)?|tomato (?:paste|sauce)|passata|mustard|vinegar|curry (?:powder|paste|leaves)|garam masala|cumin|paprika|oregano|thyme|rosemary|sage|parsley|coriander|chives|dill
  |basil|bay lea(?:f|ves)|chill?i(?: flakes)?|harissa|miso|gochujang|capers|anchov(?:y|ies)|salsa|pesto|kimchi|gravy|mayonnaise|aioli`);

const isSavouryFood = (food) => isFlesh(food) || PULSES.test(food) || STARCH.test(food) || SAVOURY_TASTE.test(food);

const SAYS_SAVOURY = any('savou?ry|cheesy|eggs? (?:and|with|on)|egg|bacon|ham|spinach|mushrooms?');
const BOWL = any('porridge|oats|oatmeal|bircher|muesli|granola|parfait|chia pudding|yogh?urts? (?:bowls?|cups?|pots?|parfaits?)'), IN_YOGHURT = any('yogh?urts?'), SMOOTHIE = any('smoothies?|shakes?|lassi|milkshakes?'), PANCAKES = any('pancakes?|hotcakes?|pikelets?|waffles?|french toast|crumble|compote|banana bread|baked oats');
const isMain = ({ type }) => /lunch|dinner/i.test(type);
/** Something from a bowl in the morning. Yoghurt next to meat or eggs is a sauce. */
const isBowl = ({ type, name, foods }) => (BOWL.test(name) || (IN_YOGHURT.test(name) && !isMain({ type }) && !foods.some((food) => isFlesh(food) || EGGS.test(food) || PULSES.test(food))) || (OATS.test(foods[0] || '') && foods.some((food) => MILK.test(food) || YOGHURT.test(food)))) && !SAYS_SAVOURY.test(name);

/** Whether a dish is a sweet one: porridge, a smoothie, toast with peanut butter and banana. */
function isSweet(dish) {
  const { name, foods } = dish;
  if (isMain(dish)) return false;
  if (SMOOTHIE.test(name) || PANCAKES.test(name) || isBowl(dish)) return true;
  return foods.some((food) => FRUIT.test(food) || SWEETENED.test(food)) && !foods.some((food) => isSavouryFood(food) || isHardCheese(food) || EGGS.test(food));
}

// In a smoothie, besides fruit and what's sweet
const IN_SMOOTHIE = any('oats|spinach|kale|avocados?|carrots?|beetroots?|cucumbers?|celery|mint|ginger|lemons?|limes?|(?:lemon|lime|orange|apple) juice|cinnamon|nutmeg|cardamom|turmeric|protein powder|whey\\w*|coconut (?:milk|water|yogh?urt)|silken tofu|coffee|matcha|ice');
const suitsSmoothie = (food) => [FRUIT, SWEETENED, NUT_BUTTER, NUTS, MILK, YOGHURT, IN_SMOOTHIE].some((group) => group.test(food));
// Vegetables that are in sweet things as well
const IN_BAKING = any('carrots?|pumpkins?|zucchinis?|beetroots?|sweet potato(?:es)?');
const BOUND_WITH_OATS = any('rissoles?|meat ?balls?|meat ?loaf|burgers?|patt(?:y|ies)|crumb\\w*|crust\\w*|stuff\\w*|koftas?|haggis|savou?ry (?:porridge|oats)|oat risotto');
// "Egg Wrap with a Banana": the fruit is next to it
const FRUIT_ASIDE = any('(?:with|and|plus) (?:an? |some |fresh |sliced )*(?:side of |slices of )?(?:bananas?|apples?|oranges?|mandarins?|fruit|berries|kiwi\\w*|grapes?|pears?)(?: (?:slices|on the side))?$');

/**
 * What's wrong with a dish, in words for the log: "cheddar cheese in porridge". Null when nothing is.
 * @param {{ type: string, name: string, foods: string[] }} dish - foods: all of them by name, seasonings too, what it's about first
 */
function clashIn(dish) {
  const { name, foods } = dish, find = (test) => foods.find(test);
  if (isCourses(name)) return null; // the berries are in the dessert, and the garlic isn't
  if (SMOOTHIE.test(name)) { const odd = find((food) => !suitsSmoothie(food)); if (odd) return `${odd} in a smoothie`; }
  if (isBowl(dish) || PANCAKES.test(name)) {
    const isBatter = PANCAKES.test(name), odd = find((food) => isHardCheese(food) || (isSavouryFood(food) && !/\brice\b/i.test(food)) || (VEG.test(food) && !IN_BAKING.test(food)) || (!isBatter && (OIL.test(food) && !NUT_BUTTER.test(food))) || (!isBatter && EGGS.test(food)));
    if (odd && !(isBatter && SAYS_SAVOURY.test(name))) return `${odd} in something sweet`;
  }
  const oats = isMain(dish) && find((food) => OATS.test(food));
  if (oats && !BOUND_WITH_OATS.test(name)) return `${oats} as a main meal`;
  const fruit = find((food) => FRUIT.test(food));
  if (fruit && !(FRUIT_ASIDE.test(name) && !BOWL.test(name) && !foods.some((food) => OATS.test(food)))) {
    // Bananas and berries only go with what's sweet. The others are also good in a salad, a curry or with cheese.
    const strict = find((food) => FRUIT.test(food) && !IN_SAVOURY.test(food)), odd = strict && find((food) => isHardCheese(food) || SAVOURY_TASTE.test(food) || (isFlesh(food)) || PULSES.test(food));
    if (odd && !SOFT_CHEESE.test(odd)) return `${strict} with ${odd}`;
    const inBread = find((food) => WRAPS.test(food) || BREAD.test(food)), holds = find((food) => [NUT_BUTTER, SOFT_CHEESE, CHEESE, YOGHURT, SWEETENED].some((group) => group.test(food)) || isFlesh(food) || PULSES.test(food) || EGGS.test(food) || /^(?:unsalted |salted )?butter$/i.test(food));
    if (inBread && !holds && !PANCAKES.test(name)) return `nothing that holds the ${fruit} in the ${inBread}`;
  }
  return null;
}

// What a dish can't be without when its name says so: what it needs, and what that is when nobody said which. liquid: only porridge
// that's cooked in water by its own words gets by without milk
const NEEDS = [
  { says: any('mac(?:aroni)? (?:and|&|\'?n\'?) cheese|mac ?(?:n|&) ?cheese'), has: any('macaroni|pasta|penne|shells|elbows|spirals|fusilli|rigatoni'), add: ['macaroni', 90] },
  { says: any('mac(?:aroni)? (?:and|&|\'?n\'?) cheese'), has: CHEESE, add: ['cheddar cheese', 45] },
  { says: any('(?:shepherd|cottage|fisherman)(?:[\'’]?s)? pie'), has: any('potato(?:es)?|cauliflower|kumara|pumpkin|parsnips?'), add: ['potatoes', 300] },
  { says: any('toast(?!ed)|toasties?|sandwich(?:es)?|bruschetta|jaffles?'), has: any('\\w*bread|toast|sourdough|rolls?|buns?|bagels?|muffins?|baguette|ciabatta|loaf|crumpets?'), add: ['wholemeal bread', 80] },
  { says: any('wraps?|quesadillas?|burritos?|tacos?|enchiladas?'), has: any('wraps?|tortillas?|flat ?breads?|lettuce|rice paper|cabbage|taco shells?'), add: ['wholemeal wraps', 90] },
  { says: any('porridge'), has: any('oats|rice|quinoa|semolina|polenta|millet|barley'), add: ['rolled oats', 80] },
  { says: any('porridge|overnight oats|bircher(?: muesli)?'), has: any('milk|kefir|yogh?urt|stock|broth|juice|coconut (?:milk|cream)'), add: ['full cream milk', 250] },
  { says: SMOOTHIE, has: any('milk|kefir|yogh?urt|juice|coconut (?:milk|water)'), add: ['full cream milk', 250] },
  { says: any('fried rice|rice bowl|risotto|pilaf|pilau|biryani'), has: any('rice|risoni|barley|cauliflower|quinoa'), add: ['jasmine rice', 80] },
  { says: any('spaghetti|bolognese|pasta|penne|carbonara|lasagne'), has: any('spaghetti|pasta|penne|fettuccine|linguine|macaroni|fusilli|rigatoni|spirals|lasagne(?: sheets)?|risoni|gnocchi|zucchini|potato(?:es)?'), add: ['penne pasta', 90] },
  { says: any('omelettes?|scrambled eggs?|frittata|poached eggs?|fried eggs?|boiled eggs?'), has: any('eggs?|egg whites|tofu'), add: ['free range eggs', 100] },
  { says: any('(?:pan[- ]|stir[- ]?)?fr(?:y|ied)'), has: OIL, add: ['olive oil', 10] },
];
/** What a dish needs by its name and doesn't have: [{ name, grams }] */
const completed = ({ name, foods }) => NEEDS.filter(({ says, has }) => says.test(name) && !foods.some((food) => has.test(food))).map(({ add: [food, grams] }) => ({ name: food, grams }));

const ASIAN = any('soy sauce|tamari|fish sauce|oyster sauce|hoisin|sesame oil|miso|curry paste|coconut (?:milk|cream)|rice (?:wine )?vinegar|gochujang|curry powder|garam masala|lemongrass'), SAYS_ASIAN = any('stir[- ]?fr(?:y|ied|ies)|fried rice|teriyaki|thai|chinese|japanese|korean|vietnamese|dh?al|curry|laksa|ramen|satay|soy');
const WET = any('soups?|stews?|casseroles?|ragout|goulash|chowder|minestrone|tagine|hot ?pot|braised?|chilli con carne|shakshuka|dips?'), SALAD = any('salads?|slaw|tabb?ouleh');
const SIMMERED = any('curr(?:y|ies)|dh?[ah]+l|chill?i|bolognese|ragu|masala|korma|laksa|cacciatore|rogan josh'), IN_A_BOWL = any('bowls?|tacos?|burritos?|nachos|quesadillas?|couscous|quinoa|tabb?ouleh');
const CHEESY = any('pasta|spaghetti|penne|macaroni|mac|bolognese|lasagn[ea]|pies?|bakes?|baked|gratin|potato(?:es)?|wraps?|quesadillas?|tacos?|burritos?|nachos|toast|toasties?|sandwich(?:es)?|salads?|soups?|minestrone|chill?i|frittata|omelettes?|risotto|pizzas?|burgers?'), NOT_CHEESY = any('stews?|casseroles?|braised?|tagine|goulash|curr(?:y|ies)|roast');
// Vegetables that go with nearly everything, in the dish or next to it. Nobody adds a raw onion.
const A_SIDE = any('peas|green beans|broccoli\\w*|cauliflowers?|carrots?|corn(?: kernels)?|mixed vegetables|stir[- ]fry vegetables|asparagus|cabbages?|spinach|kale|zucchinis?|salad(?: leaves| mix)?|lettuce|rocket|bok choy|silverbeet|cucumbers?|capsicums?|(?<!canned )(?<!diced )tomato(?:es)?'), WITH_EGGS = any('spinach|(?<!canned )(?<!diced )tomato(?:es)?|mushrooms?|capsicums?');
const isDryPulse = (food) => /\b(?:lentils?|split peas?)\b/i.test(food) && !/\b(?:canned|tinned|cooked)\b/i.test(food);

/**
 * Where a food can go when a day is short of something.
 * @param {string} food
 * @param {{ type: string, name: string, foods: string[] }} meal
 * @returns {'in'|'aside'|null} in: it's part of the dish. aside: next to it, like a banana or a glass of milk
 */
function placeFor(food, meal) {
  const { type, name, foods } = meal, isIn = (group) => foods.some((one) => group.test(one));
  if (foods.some((one) => one.toLowerCase() === food.toLowerCase())) return null;
  if (isSweet(meal)) {
    if (SMOOTHIE.test(name)) return [FRUIT, NUT_BUTTER, NUTS, MILK, YOGHURT, OATS].some((group) => group.test(food)) ? 'in' : null;
    if (isIn(BREAD) || isIn(WRAPS) || isIn(CRACKERS)) return NUT_BUTTER.test(food) || (FRUIT.test(food) && isIn(NUT_BUTTER)) ? 'in' : MILK.test(food) || YOGHURT.test(food) ? 'aside' : null;
    const isFine = [MILK, YOGHURT, FRUIT, NUT_BUTTER, NUTS].some((group) => group.test(food)) || (OATS.test(food) && isIn(YOGHURT)) || /^honey$/i.test(food);
    return isFine && !clashIn({ ...meal, foods: [...foods, food] }) ? 'in' : null;
  }
  if (!isMain(meal)) { // a savoury breakfast or snack
    if (FRUIT.test(food) || MILK.test(food)) return 'aside';
    if (YOGHURT.test(food) && !isIn(YOGHURT)) return 'aside';
    if (EGGS.test(food)) return /breakfast/i.test(type) ? 'in' : null;
    if (BREAD.test(food) && !WRAPS.test(food)) return isIn(BREAD) || isIn(WRAPS) || isIn(CRACKERS) || isIn(OATS) ? null : 'aside';
    const hasEggs = isIn(EGGS);
    if (WITH_EGGS.test(food) || OIL.test(food) && !NUT_BUTTER.test(food)) return hasEggs || isIn(any('potato(?:es)?|mushrooms?|tofu')) ? 'in' : null;
    return isHardCheese(food) || /\bavocados?\b/i.test(food) ? 'in' : null;
  }
  const isAsian = isIn(ASIAN) || SAYS_ASIAN.test(name);
  if ([FRUIT, SWEETENED, OATS, NUT_BUTTER, MILK].some((group) => group.test(food)) || CRACKERS.test(food)) return null;
  if (BREAD.test(food) || WRAPS.test(food)) return !isIn(BREAD) && !isIn(WRAPS) && !isAsian && (WET.test(name) || SALAD.test(name)) ? 'aside' : null;
  if (STARCH.test(food)) return isIn(STARCH) || isIn(BREAD) || isIn(WRAPS) || !(isAsian || WET.test(name) || SALAD.test(name)) ? null : 'in';
  if (isHardCheese(food) || SOFT_CHEESE.test(food)) return !isAsian && CHEESY.test(name) && !NOT_CHEESY.test(name) ? 'in' : null;
  if (YOGHURT.test(food)) return isIn(any('cumin|coriander|curry powder|garam masala|smoked paprika|turmeric|harissa')) ? 'in' : null;
  if (EGGS.test(food)) return /\b(?:fried rice|salad|ramen|noodles?|hash|frittata|omelette|tortilla)\b/i.test(name) ? 'in' : null;
  if (NUTS.test(food)) return isAsian || SALAD.test(name) || isIn(any('couscous|quinoa|greens|beans')) ? 'in' : null;
  if (/\bavocados?\b/i.test(food)) return !isAsian && (SALAD.test(name) || IN_A_BOWL.test(name) || isIn(WRAPS) || isIn(BREAD)) ? 'in' : null;
  if (OIL.test(food)) return /\bbutter\b/i.test(food) ? null : 'in';
  const isWet = WET.test(name) || SIMMERED.test(name);
  if (PULSES.test(food)) return isWet || (!isDryPulse(food) && (SALAD.test(name) || IN_A_BOWL.test(name))) ? 'in' : null;
  if (!A_SIDE.test(food)) return null;
  return isWet || isAsian || SALAD.test(name) || IN_A_BOWL.test(name) ? 'in' : 'aside';
}

module.exports = { clashIn, completed, placeFor, isSweet };
