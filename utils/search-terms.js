/**
 * utils/search-terms.js
 * ======================
 * What each food in a plan is called in the shops: the words to search for, the words the right product has in
 * its name, and the words that give away the wrong one ("Butter Chicken" for butter).
 *
 * An AI used to write these for every plan, which took longer than anything else and changed from one plan to the
 * next. The words are now looked up here, so they're instant and the same every time.
 *
 * Two parts:
 * 1. tidyName() turns what the meal planner wrote into what a shop would call it.
 *    "Chicken breast, skinless (raw)" → "chicken breast", "ground beef" → "beef mince"
 * 2. FOODS has the foods that need more than their own name. Everything else follows the general rules in termsFor().
 *
 * It also tells which names are for one thing to buy, so "greek yoghurt" and "plain greek yoghurt" get one line on the
 * shopping list: see same in termsFor().
 */

'use strict';

const { TAXONOMY_RULES, localName, isWholeFood, getPreparedProductNegatives } = require('./ingredient-query-cleaner');
const { PRODUCE_DERIVATIVE_MARKERS } = require('./ingredient-preprocessor');
const { produceFor, looseSearch } = require('./loose-produce');
const { sameWords, foodName } = require('./product-checker');

// ============================================================================
// 1. NAMES
// ============================================================================

// Said another way in shops here. Checked in this order.
const SHOP_NAMES = [
  [/\b(low|reduced|part|fat|sugar|gluten|dairy|lactose|full|stir|sun|semi|salt|no|plant|air|free|hard|soft|pan)-(?=[a-z])/g, '$1 '],
  [/\bwhole[- ]?wheat\b/g, 'wholemeal'],
  [/\bwhole[- ]grain\b/g, 'wholegrain'],
  [/\b(?:semi[- ]skimmed|(?:1|2) ?% ?(?:fat )?)\b/g, 'low fat'],
  [/\b(?:0 ?% fat|fat[- ]free|non[- ]?fat|no fat)\b/g, 'fat free'],
  [/\b\d+(?:\.\d+)? ?%(?: ?(?:fat|lean|cocoa|cacao))?/g, ' '],
  [/\b\d+ ?stars?\b/g, ' '],
  [/\b(?:whole|full[- ](?:cream|fat)|regular) milk\b/g, 'full cream milk'],
  [/\b(?:skimmed|fat free|trim) milk\b/g, 'skim milk'],
  [/\b(?:extra )?(lean )?ground (extra lean |lean )?(beef|pork|lamb|turkey|chicken|veal|kangaroo)\b/g, '$1$2$3 mince'],
  [/\b(lean |extra lean )?minced (beef|pork|lamb|turkey|chicken|veal)\b/g, '$1$2 mince'],
  [/\bmince(?:d)? meat\b/g, 'beef mince'],
  [/\bshrimps?\b/g, 'prawns'],
  [/\bgarbanzo beans?\b/g, 'chickpeas'],
  [/\bground almonds?\b/g, 'almond meal'],
  [/\b(?:heavy|whipping|double|pouring) cream\b/g, 'thickened cream'],
  [/\b(?:corn ?starch|corn ?flour)\b/g, 'cornflour'],
  [/\ball[- ]purpose flour\b/g, 'plain flour'],
  [/\b(?:powdered|confectioners'?) sugar\b/g, 'icing sugar'],
  [/\bketchup\b/g, 'tomato sauce'],
  [/\b(chicken|beef|vegetable|veggie|fish) (?:broth|stock (?:cubes?|powder)|bouillon)\b/g, '$1 stock'],
  [/\bkumara\b/g, 'sweet potato'],
  [/\bcantaloupe\b/g, 'rockmelon'],
  [/\b(?:string|french) beans?\b/g, 'green beans'],
  [/\boatmeal\b/g, 'rolled oats'],
  [/\bcorn (?:on (?:the )?)?cobs?\b/g, 'corn cobs'],
  [/\bapplesauce\b/g, 'apple sauce'],
  [/\bclarified butter\b/g, 'ghee'],
  [/\bbutternut squash\b/g, 'butternut pumpkin'],
  [/\bbaking soda\b/g, 'bicarb soda'],
  [/\b(?:maize|sweet ?corn)\b/g, 'corn'],
  [/\bchili\b/g, 'chilli'],
  [/\byoghurt\b/g, 'yogurt'],
  [/\bjalapeños?\b/g, 'jalapeno'],
  [/\bboneless[, ]+skinless\b/g, ' '],
  // The same thing with or without these words, or with them at the end
  [/\bthai (?=(?:green|red|yellow|panang|massaman) curry paste\b)/g, ''],
  [/\bwhite (?=potato|quinoa)/g, ''],
  [/\bnatural (?=(?:\w+ )?(?:peanut|almond|cashew|nut) butter\b)/g, ''],
  [/\b(?:green|garden) (?=peas\b)/g, ''],
  [/\bred (?=kidney beans?\b)/g, ''],
  [/\bsriracha\b(?! (?:sauce|mayo|hot|chilli))/g, 'sriracha sauce'],
  [/\b(?:(?:frozen|shelled) )*edamame(?: beans?)?(?! (?:in )?pods?\b)(?: frozen)?\b/g, 'edamame beans'], // what's in pods is half pod
  [/\b(?:wheat|wholemeal|wholegrain) noodles?\b/g, 'noodles'],
  [/\b(?:breakfast )?wheat (?:cereal )?biscuits?(?: cereal)?\b/g, 'wheat biscuits'],
  [/\b(broccoli|cauliflower) (?:florets?|heads?)\b/g, '$1'],
  [/\b(margarine|butter|cream cheese|vegemite|honey) spread\b/g, '$1'],
  [/\b(humm?us|tzatziki|guacamole) dip\b/g, '$1'],
  [/^(.+?) (frozen|canned|tinned|(?:low|reduced) fat|fat free|light|lite|(?:extra )?lean|unsweetened|unsalted|salt reduced|reduced salt|low sodium|(?:gluten|lactose) free)$/, '$2 $1'], // "mixed vegetables frozen"
];

// Said of how a food is cut, cooked or measured, not of what to buy
const NOT_ON_PACKS = new RegExp(`\\b(?:${[
  'fresh', 'raw(?! prawns?)', 'ripe', 'uncooked', 'cooked(?! prawns?)', 'dry(?! (?:roasted|ginger))', 'hard[- ]boiled', 'soft[- ]boiled', 'boiled', 'poached', 'scrambled', 'steamed', 'grilled',
  'pan[- ]fried', 'stir[- ]fried', 'air[- ]fried', 'fried', 'baked(?! beans)', 'mashed', 'roasted(?! (?:peanuts?|almonds?|cashews?|nuts?|red capsicum|capsicum))',
  'peeled', 'deveined', 'pitted', 'trimmed', 'drained', 'rinsed', 'cubed', 'halved', 'quartered', 'julienned', 'crumbled', 'melted', 'softened',
  'chopped(?! tomato)', 'diced(?! (?:tomato|beef|lamb|pork|chicken|bacon))', 'sliced(?! (?:almonds?|ham|turkey|chicken|roast|cheese|bread))', 'crushed(?! (?:tomato|garlic|ginger))',
  'grated(?! (?:cheese|cheddar|parmesan|mozzarella|tasty))', 'shredded(?! (?:cheese|cheddar|mozzarella|coconut|parmesan))', 'minced',
  'finely', 'thinly', 'roughly', 'freshly', 'lightly', 'cold', 'hot(?! (?:sauce|smoked|chilli|dog))', 'warm', 'chilled', 'leftover', 'optional', 'to taste', 'for \\w+', 'into \\w+',
  'extra[- ]large', 'large', 'medium', 'small', 'thick[- ]cut', 'thin[- ]cut', 'bite[- ]sized?', 'cooking weight', 'dry weight', 'weight',
  'zest(?: of)?', 'boneless', 'skinless', 'skin[- ]?(?:on|off)', 'bone[- ]?(?:in|out)', 'organic', 'free[- ]range', 'grass[- ]fed', 'cage[- ]free', 'wild[- ]caught', 'fillets? portions?',
  'premium', 'quality', 'good', 'generic', 'australian', 'any', 'your choice(?: of)?', 'handful(?: of)?', 'pinch(?: of)?', 'dash(?: of)?', 'cubes', 'chunks', 'wedges', 'halves', 'rounds', 'ribbons', 'sticks(?= |$)(?<!celery sticks)',
].join('|')})\\b`, 'g');

/**
 * A food's name the way a shop would write it, in lower case.
 * @param {string} raw - "Chickpeas (canned), drained", "milk_low_fat_cow"
 * @returns {string} "canned chickpeas", "low fat milk"
 */
function tidyName(raw) {
  const text = String(raw || '').trim();
  const key = text.toLowerCase().replace(/[\s-]+/g, '_').replace(/[^a-z0-9_]/g, '');
  const known = TAXONOMY_RULES.find(([pattern]) => pattern.test(key));
  if (known) return known[1].replace(/^fresh /, '');

  // What comes after a comma or in brackets only matters if it changes the product
  const whole = text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/_/g, ' ');
  const [main, ...rest] = whole.replace(/\(([^)]*)\)/g, ', $1').split(/\s*[,;]\s*/).filter(Boolean);
  const kinds = [...new Set(rest.join(' ').match(/\b(?:canned|tinned|frozen|dried|smoked|unsweetened|unsalted|lean|gluten[- ]free|lactose[- ]free|dairy[- ]free|vegan|light|lite|(?:low|reduced)[- ]fat|fat[- ]free|non[- ]?fat|low[- ]sodium)\b/g) || [])];
  let name = [...kinds.filter((kind) => !main.includes(kind)), main].join(' ');

  for (const [theirs, ours] of SHOP_NAMES) name = name.replace(theirs, ours);
  name = name.replace(/\btinned\b/g, 'canned').replace(/\bnon[- ]?fat\b/g, 'fat free');
  if (!/\b(?:flour|chocolate)\b/.test(name)) name = name.replace(/\bplain\b/g, /yogurt/.test(name) ? 'natural' : ' ');
  name = name.replace(/\bnatural (greek|fat free greek|low fat greek)\b/, '$1').replace(/\bgreek( style)? natural\b/, 'greek');

  const short = name.replace(NOT_ON_PACKS, ' ').replace(/[^a-z0-9&' -]/g, ' ').replace(/\s+/g, ' ').trim();
  const tidy = localName(short || name.replace(/\s+/g, ' ').trim());
  // A tidied name can be one of the known ones after all: "potatoes, peeled"
  const again = TAXONOMY_RULES.find(([pattern]) => pattern.test(tidy.replace(/[\s-]+/g, '_')));
  return again ? again[1].replace(/^fresh /, '') : tidy;
}

// ============================================================================
// 2. FOODS
// ============================================================================

const words = (text) => text.split(/\s*,\s*/).filter(Boolean);

// Products that only have the food in their name. A word that's in the food's own name never counts (see termsFor).
const MEATS = 'chicken, beef, pork, lamb, prawn, tuna, salmon, bacon, ham, sausage, duck, turkey';
const PET = 'cat, cats, dog, dogs, puppy, kitten, treats, whiskas, dine, fancy feast, purina';
const NOT = {
  meat: words(`${PET}, nugget, schnitzel, kiev, crumbed, battered, tempura, burger, patty, patties, pattie, sausage, kransky, meatball, rissole, pie, pasty, pasties, soup, stock, broth, gravy, seasoning, rub, salt, flavour, flavoured, noodle, chips, crisps, jerky, salad, sandwich, wrap, pizza, curry, satay, stir fry, kebab, skewer, marinated, marinade, smoked, roasted, cooked, shredded, carved, sliced, deli, luncheon, loaf, pate, dumpling, wonton, lasagne, pasta, casserole, stew, bites, popcorn, tender, tenders, giblets, liver, livers, bone, bones, baby food, corned, stuffing, springwater, canned, with rice, massaman, korma, tikka, teriyaki, kung pao, fried, finger, roll, quiche, risotto, cannelloni, ravioli, bao, bun, instant, jelly, feet, neck, frame, peri peri, portuguese, chilli, garlic, herb, honey, lemon, southern, bbq, barbecue, mexican, moroccan, thai, greek, spicy, tandoori, butter, sticky, smoky, mustard, sesame, parmigiana, buffalo, karaage, cajun, lime, ginger, wrapped`),
  seafood: words(`${PET}, crumbed, battered, tempura, cake, cakes, finger, fingers, burger, patties, dip, mousse, sushi, pasta, spread, paste, pate, salad, salt, sauce, oil, capsule, chips, cracker, soup, stock, curry, pie, lasagne, risotto, dumpling, marinated, with rice, laksa, twister, wonton, toast, roll`),
  veg: words(`${MEATS}, spicy, coat, simmer, soup, chips, crisps, dip, juice, seed, seeds, seedling, powder, pickled, burger, patties, fritters, fritter, bites, pie, quiche, sauce, puree, pouch, marinated, relish, cracker, stuffed, pasta, lasagne, noodles, slice, loaf, muffin, muffins, frittata, bread, cake, chutney, flavour, flavoured, crumbed, tempura, hash, gnocchi, ravioli, risotto, pizza, stock, jam, gravy, schnitzel, bake, tart, roll, rolls, snack, snacks, kit, bowl, yoghurt`),
  fruit: words(`${MEATS}, sugared, dream, yoghurt, juice, jam, muffin, muffins, bar, bars, pouch, smoothie, ice cream, lolly, lollies, cordial, flavour, flavoured, tea, drink, cake, pie, crumble, sauce, puree, jelly, chips, loaf, bread, custard, cereal, muesli, dried, canned, in juice, in syrup, cider, vinegar, spread, curd, marmalade, sorbet, gelato, soda, sparkling, kombucha, gummies, coated, chocolate, protein, shampoo, wash, soap, candle, baby food, danish, cheesecake, mousse, milk, water, pudding, waffle, waffles, pancake, scone, scones, tart, slice, salad, straps, sticks, conserve, topping, syrup, nectar`),
  dairy: words('cracker, crackers, cake, cheesecake, biscuit, biscuits, cookie, cookies, chocolate, chips, crisps, popcorn, dip, sauce, soup, pizza, pasta, ravioli, bread, roll, rolls, twist, scroll, muffin, burger, pie, quiche, shampoo, lotion, hand, body, powder, bar, bars, pudding, ice cream, dressing, flavour, flavoured, snack, bites, bake, lasagne, macaroni, salad'),
  grain: words('milk, bar, bars, biscuit, biscuits, cookie, cookies, cracker, crackers, crispbread, cake, cakes, chips, crisps, flour, bran, sauce, soup, salad, bake, meal, pudding, paper, vinegar, wine, cup, drink, flavoured, bread, loaf, slice, bubbles, crispies, krispies, puffs, snack, snacks, with, kit, cheese, chicken, beef, tuna, curry, satay, pilaf, microwave, steamed, ready, shampoo, wash, muffin, muffins, balls, cream'),
  nut: words('milk, butter, meal, flour, croissant, biscuit, biscuits, bar, bars, oil, granola, muesli, extract, essence, coated, chocolate, choc, clusters, lunette, lunettes, pudding, cereal, cookie, cookies, cake, yoghurt, spread, slice, nougat, marzipan, brittle, paste, bliss, balls, ice cream, drink, protein, crackers, sauce, body, shampoo, bread, loaf, danish, pesto, dip'),
  spice: words('chips, crisps, cracker, crackers, hummus, dip, tea, scroll, scrolls, donut, bread, roll, rolls, muffin, cereal, porridge, gum, candle, capsule, capsules, latte, kombucha, sauce, sausage, popcorn, almonds, nuts, cheese, salami, oil, biscuits, soup, chicken, beef, steak, squid, toothpaste, chocolate, oats, yoghurt, juice, shot, cookies'),
  pantry: words('chips, crisps, cracker, crackers, dip, soup, noodle, noodles, popcorn, chicken, beef, pizza, salad, biscuits, shampoo, soap, body, hand, candle, lip, capsules, tea, ice cream'),
};

const LIGHT = /\b(?:light|lite|low fat|reduced fat|skim)\b/;
const RICES = /brown|basmati|jasmine|arborio|sushi|wild|black|red/, RICES_G = new RegExp(RICES, 'g');
const PASTA = ['pasta', 'penne', 'spaghetti', 'spirals', 'fusilli', 'macaroni', 'rigatoni', 'linguine', 'fettuccine', 'farfalle', 'shells', 'bows', 'elbows', 'orzo', 'risoni'];
// What the name says, what to search for, and any of the words that will do
const BREADS = [
  [/gluten free/, 'gluten free', ['gluten free']],
  [/protein/, 'high protein', ['protein']],
  [/rye/, 'rye', ['rye']],
  [/white/, 'white', ['white']],
  [/wholegrain|multigrain|seed|mixed grain/, 'wholegrain', ['wholegrain', 'multigrain', 'grain', 'seed', 'soy', 'wholemeal']],
  [/./, 'wholemeal', ['wholemeal', 'wholegrain', 'multigrain', 'grain']],
];
const FLAVOURS = 'vanilla, strawberry, blueberry, raspberry, mango, passionfruit, honey, peach, berry, banana, caramel, coconut, lemon, lime, cherry, apple, muesli, granola, coffee, choc, chocolate, maple';
const MILK_NOT = words(`almond, oat, soy, soya, coconut, rice, macadamia, cashew, hemp, ${FLAVOURS}, flavoured, iced, condensed, evaporated, powder, powdered, buttermilk, kefir, shake, thickshake, drink, malt, malted, bottles, lollies, breast, toddler, infant, formula, bar, bath, goat, chai, up & go, custard, frother, thistle, crackers, bread, roll, biscuit`);
const POTATO_NOT = 'wedge, gems, mash, mashed, starch, flour, scallop, croquette, smiles, fries, loaded, minis, rosti, rosemary, garlic, cooked, sliced, whole, creamy, topped, masher, peeler';
// Loaves are named after what's on them: "Helga's Pumpkin Seed & Grain"
const SEED_NOT = 'oil, bread, crackers, pudding, yates, garden, bird, muesli, soup, pie, halva, loaf, grain, roll, panini, bun, wrap, toast, helga, abbott, burgen, vogel, tip top, bakery, butternut, kent';
const NOT_COUSCOUS = 'moroccan, roasted, lemon, garlic, chicken, baby, vegetable, tagine, harissa, salad, tabouli, chickpea, pouch';
const PROTEIN_NOT = 'bar, shake, cookie, ball, water, crisps, chips, yoghurt, pudding, bites, wafer, bread, drink, ready to drink, oat, noodles, muesli, cereal, pancake, snack, brownie, custard';

/**
 * is:     the tidied name. Any of the words in DESCRIBING may come before it.
 * unless: names it isn't about after all.
 * find:   what to search for, if not the name itself. More than one is tried in turn. anyBrand: the second one without the shop's name in front.
 * need:   words the product's name must have. A list inside it means any one of them.
 * not:    words that mean it's something else, on top of the ones for its kind.
 * own:    words from its kind's list that are fine for this one.
 * kind:   which list above, and which part of the shop it's in.
 * group:  where it goes on the shopping list, if not with the rest of its kind.
 *
 * Words are matched whole, one or many: "berry" finds "Berries". Each can be a function of the match and the name.
 */
const FOODS = [
  // ── Eggs and dairy ──
  { is: '(?:chicken )?eggs?(?: whole)?', find: ['free range eggs', 'eggs'], need: ['egg'], not: 'easter, chocolate, mayonnaise, mayo, noodle, custard, caramel, creme, sandwich, salad, bites, quail, muffin, tart, white, bacon, ring, timer, slicer, substitute, nog, fried rice, solid, hollow, hunt, cadbury, spinach, pot', kind: 'dairy' },
  { is: '(?:liquid )?egg whites?', find: ['egg whites'], need: ['egg', 'white'], not: 'mayonnaise, chocolate, protein, easter', kind: 'dairy' },
  { is: '(?:light|lite|low fat|reduced fat) milk', find: ['lite milk', 'light milk'], need: ['milk', ['light', 'skim']], not: [...MILK_NOT, 'lactose'], own: 'bottle', kind: 'dairy' }, // both shops call their own "Lite"
  { is: 'skim milk', need: ['milk', ['skim', 'light']], not: [...MILK_NOT, 'lactose'], own: 'bottle', kind: 'dairy' },
  { is: 'full cream milk|milk', find: (m, name) => [/lactose/.test(name) ? 'lactose free milk' : 'full cream milk'], need: ['milk'], not: (m, name) => [...MILK_NOT, 'skim', 'light', ...(/lactose/.test(name) ? [] : ['lactose'])], kind: 'dairy' },
  { is: '(almond|oat|soy|rice|macadamia|cashew) milk', find: (m, name) => [`${/unsweetened/.test(name) ? 'unsweetened ' : ''}${m[1]} milk`], need: (m) => [m[1], 'milk'], not: `${FLAVOURS}, powder, yoghurt, biscuits`, kind: 'dairy' },
  { is: 'coconut milk', find: (m, name) => [LIGHT.test(name) ? 'light coconut milk' : 'coconut milk'], need: ['coconut', 'milk'], not: 'yoghurt, almond, drink, powder, curry, chocolate, ice, barista, shampoo, soap, body, wash, biscuits, unsweetened', kind: 'pantry' },
  { is: 'coconut cream', need: ['coconut', 'cream'], not: 'yoghurt, ice, body, hand, biscuits, chocolate, bar', kind: 'pantry' },
  { is: '(?:spreadable )?butter', need: ['butter'], not: 'peanut, almond, cashew, nut, chicken, garlic, bean, buttermilk, butternut, lettuce, puff, menthol, cocoa, shea, cup, scotch, margarine, knife, dish, popcorn, shortbread, croissant, naan, herb, truffle, brandy, corn, cookie', kind: 'dairy' },
  { is: 'margarine|(?:olive oil |canola )spread', find: ['margarine'], need: [['margarine', 'spread', 'nuttelex', 'flora']], not: 'cooking, cheese, peanut, hazelnut, chocolate, vegemite, sandwich, fruit, honey, jam, cream, almond, biscoff, bed, sheet', kind: 'dairy' },
  { is: 'ghee', kind: 'dairy' },
  { is: 'coconut (?:greek )?yogurt', find: ['coconut yoghurt'], need: ['coconut', 'yogurt'], not: 'pouch, bar, muesli', kind: 'dairy' },
  { is: 'greek(?: style)? yogurt', find: (m, name) => [`${/fat free/.test(name) ? 'fat free ' : LIGHT.test(name) ? 'light ' : ''}greek yoghurt`], need: ['yogurt', 'greek'], not: `${FLAVOURS}, pouch, dressing, tzatziki, frozen, marinade, fetta, coconut, plant`, kind: 'dairy' },
  { is: 'yogurt', unless: /frozen/, find: (m, name) => [/protein/.test(name) ? 'high protein yoghurt' : 'natural yoghurt'], need: ['yogurt'], not: `${FLAVOURS}, pouch, dressing, frozen, coated, covered, raisins, drink, plant`, kind: 'dairy' },
  { is: 'cottage cheese', need: ['cottage', 'cheese'], not: 'chive, pineapple, onion, pie', own: 'creamed', kind: 'dairy' },
  { is: 'cream cheese', need: ['cream', 'cheese'], not: 'dip, icing, frosting, cracker, bagel, chive, sweet chilli, salmon, chocolate, smoked, onion, stuffed', own: 'spreadable', kind: 'dairy' },
  { is: 'ricotta(?: cheese)?', find: (m, name) => [LIGHT.test(name) ? 'light ricotta' : 'ricotta'], need: ['ricotta'], not: 'ravioli, agnolotti, cannelloni, tortellini, tortelloni, spinach, stuffed, honey', kind: 'dairy' },
  { is: '(mozzarella|parmesan|fett?a|hall?oumi|bocconcini)(?: cheese)?', find: (m, name) => [`${/grated|shredded/.exec(name)?.[0] || ''} ${m[1] === 'feta' ? 'fetta' : m[1]}`.trim()], need: (m) => [m[1] === 'parmesan' ? ['parmesan', 'parmigiano', 'grana'] : m[1]], not: 'arancini, stick, crumbed, cannelloni, spinach, chicken, olive, tomato, fries, lunette, swirl, marinated, stuffed, pumpkin, beetroot, basil, prosciutto, onion, pane, casa', kind: 'dairy' },
  { is: '(?:cheddar|cheese|tasty)(?: cheese)?(?: (slices?))?', find: (m, name) => [`${LIGHT.test(name) ? 'light ' : ''}${/slice/.test(name) ? 'cheese slices' : /grated|shredded/.test(name) ? 'grated tasty cheese' : 'tasty cheese'}`, 'cheddar cheese'], need: [['cheddar', 'tasty', 'colby', 'cheese']], not: 'cream, cottage, ricotta, fetta, blue, brie, camembert, parmesan, mozzarella, halloumi, kransky, sausage, stick, stringers, vegan, onion, jalapeno, smoked, ham, bacon, platter, spread, beef, chicken, swiss, goat, mac, spinach, vegemite, crispy, straws, twisties, corn, savoury, mexican, cabanossi, crackers', kind: 'dairy' },
  { is: 'sour cream', need: ['sour', 'cream'], not: 'onion, chives, pringles, wafers, rice, jalapeno, dressing', kind: 'dairy' },
  { is: '(thickened |cooking )?cream', find: (m) => [m[1] ? `${m[1]}cream` : 'thickened cream'], need: ['cream'], not: 'ice, sour, cheese, coconut, shaving, face, custard, corn, mushroom, egg, moisturising, moisturiser, sunscreen, antiseptic, nappy, foot, night, day, whipped, horseradish, irish, vanilla, brandy, donut, bun, cracker, biscuit, creamy, soda, tartar, cookies, caramel, profiteroles', kind: 'dairy' },
  { is: '(kefir|skyr|quark|buttermilk|custard|tzatziki)', kind: 'dairy' },
  { is: '(?:goat|goats|goat\'?s) (milk|cheese|yogurt)', find: (m) => [`goat ${m[1]}`], need: (m) => [['goat', 'goats'], m[1]], own: 'milk', kind: 'dairy' },

  // ── Meat ──
  { is: 'chicken breasts?(?: fillets?| steaks?)?', find: ['chicken breast fillets', 'chicken breast'], need: ['chicken', 'breast'], kind: 'meat' },
  { is: 'chicken thighs?(?: fillets?)?', find: ['chicken thigh fillets', 'chicken thigh'], need: ['chicken', 'thigh'], not: 'cutlet, drumstick', kind: 'meat' }, // cutlets have the bone in
  { is: 'chicken (?:tenders?|tenderloins?)', find: ['chicken tenderloins'], need: ['chicken', ['tenderloin', 'tender']], kind: 'meat' },
  { is: 'whole chicken', find: ['whole chicken'], need: ['chicken', 'whole'], own: 'roast', kind: 'meat' },
  { is: 'chicken', find: ['chicken breast fillets'], need: ['chicken', ['breast', 'thigh']], kind: 'meat' },
  { is: '(?:rotisserie|roast|roasted|bbq|barbecue) chicken', find: ['roast chicken'], need: ['chicken', ['roast', 'roasted', 'bbq', 'rotisserie']], own: 'cooked, smoked, shredded, carved', kind: 'meat' },
  { is: 'beef mince', find: (m, name) => [/lean/.test(name) ? 'lean beef mince' : 'beef mince'], need: ['beef', 'mince'], not: 'pork, plant, sauce', kind: 'meat' },
  { is: '(?:beef )?(rump|flank|skirt|topside|blade|chuck|round|oyster blade)(?: (?:beef|steaks?|roast))*', find: (m, name) => [`beef ${m[1]} ${/roast/.test(name) ? 'roast' : 'steak'}`], need: (m) => [m[1].split(' ').at(-1)], not: 'lamb, pork, minute', own: 'beef, steak, whole, cap', kind: 'meat' },
  { is: '(?:beef )?(?:sirloin|porterhouse|new york)(?: steaks?)?', find: ['porterhouse steak', 'sirloin steak'], need: [['sirloin', 'porterhouse']], not: 'pork', own: 'beef, sirloin, porterhouse, steak, new york', kind: 'meat' },
  { is: '(?:beef )?(?:scotch(?: fillet)?|rib ?eye)(?: steaks?)?', find: ['scotch fillet steak'], need: [['scotch', 'rib eye', 'ribeye']], not: 'finger, egg, whisky', own: 'beef, scotch, fillet, steak, rib eye, ribeye', kind: 'meat' },
  { is: '(?:beef )?(?:eye fillet|tenderloin|fillet)(?: steaks?)?', find: ['beef eye fillet'], need: [['eye fillet', 'tenderloin', 'fillet steak']], not: 'pork, chicken, fish', own: 'beef, eye, steak', kind: 'meat' },
  { is: '(?:beef )?steaks?', find: ['beef steak', 'rump steak'], need: ['beef', 'steak'], not: 'minute, sauce, knife', kind: 'meat' },
  { is: 'diced beef|beef (?:casserole|stewing|chunks|stew)', find: ['diced beef'], need: ['beef', ['diced', 'casserole', 'gravy', 'chuck', 'stewing']], own: 'casserole, gravy, stew', kind: 'meat' },
  { is: 'beef (?:strips?|stir[- ]fry(?: strips?)?)', find: ['beef stir fry strips'], need: ['beef', ['stir', 'strips']], own: 'stir fry', kind: 'meat' },
  { is: '(?:(shortcut|turkey|middle|streaky|rindless|smoked) )*bacon(?: rashers?)?', find: (m, name) => [`${/turkey|shortcut|streaky/.exec(name)?.[0] || ''} bacon rashers`.trim(), 'bacon'], need: ['bacon'], not: 'bits, egg, quiche, cheese, bbq, dogs, plant', own: 'smoked, sliced', kind: 'meat' },
  { is: '(?:leg |shaved |smoked |honey |deli |virginian |champagne )*ham(?: slices?)?', find: ['leg ham'], need: ['ham'], not: 'pizza, cheese, croissant, quiche, pea, pineapple, stock, hock', own: 'smoked, sliced, deli, roasted, carved, cooked, honey', kind: 'deli' },
  { is: '(?:deli |smoked |roast |sliced )*turkey(?: breast)?(?: slices?)', find: ['turkey breast slices'], need: ['turkey'], own: 'smoked, sliced, shaved, deli, roasted, carved, cooked', kind: 'deli' },
  { is: '(roast beef|pastrami|prosciutto|salami|pepperoni|chorizo)(?: slices)?', need: (m) => [m[1].split(' ').at(-1)], not: 'pizza, cheese, croissant, quiche, stock', own: 'smoked, sliced, deli, roasted, carved, cooked', kind: 'deli' },
  { is: '(?:(beef|pork|chicken|lamb|turkey|italian|breakfast) )?(sausages?|kransky|frankfurts?|meatballs?)', need: (m) => [...(m[1] && !/breakfast/.test(m[1]) ? [m[1]] : []), m[2]], not: 'roll, pizza, pasta, plant, casing, sauce', own: 'burger, sausage, meatball', kind: 'meat' },

  // ── Fish ──
  { is: '(?:cold |hot )?smoked salmon', find: ['smoked salmon'], need: ['smoked', 'salmon'], not: 'cream cheese, quiche, bagel', kind: 'seafood' },
  { is: '(?:pink|red|tasmanian|atlantic )?salmon(?: (?:fillets?|steaks?|portions?|in \\w+))?', find: (m, name) => (/canned|pink|red| in /.test(name) ? ['pink salmon', 'red salmon'] : ['salmon fillets']), need: (m, name) => (/canned|pink|red| in /.test(name) ? ['salmon', ['pink', 'red', 'springwater', 'brine']] : ['salmon']), not: (m, name) => (/canned|pink|red| in /.test(name) ? 'smoked, fillet' : 'smoked, pink, red, springwater, miso, maple, kit, greens'), kind: (m, name) => (/canned|pink|red| in /.test(name) ? 'pantry' : 'seafood') },
  { is: 'tuna steaks?', find: ['tuna steaks'], need: ['tuna', 'steak'], kind: 'seafood' },
  { is: 'tuna(?: chunks?| slices?| flakes)?(?: in .*)?', find: ['tuna in springwater'], need: ['tuna'], not: 'mayo, mornay, bean, rice, kit, chilli, tomato, onion, lemon, curry, corn, mayonnaise, pepper, smoked, frozen', own: 'oil, springwater, olive', kind: 'pantry' },
  { is: '(?:(cooked|raw|tiger|king|banana) )*prawns?(?: (?:meat|tails?|cutlets?))?', find: (m, name) => [/cooked/.test(name) ? 'cooked prawns' : 'raw prawns', 'prawns'], need: ['prawn'], not: 'garlic, crackers, chilli, cutlets, satay, gyoza, hargow, spring', own: 'cooked', kind: 'seafood' },
  { is: '(?:white )?fish(?: fillets?)?', find: ['white fish fillets', 'basa fillets'], need: [['fish', 'basa', 'hoki', 'ling', 'barramundi', 'snapper', 'cod', 'dory', 'flathead', 'whiting']], not: 'chilli, lemon, garlic', kind: 'seafood' },
  { is: 'canned (sardines?|mackerel|herrings?|anchov(?:y|ies))(?: in .*)?', find: (m) => [m[1]], need: (m) => [m[1]], not: `${PET}, jelly, sauce, paste, pate, curry, chilli, fresh, pizza, salad`, own: 'oil, olive, springwater, smoked, brisling, king, oscar', kind: 'pantry' },
  { is: '(?:rainbow |atlantic |blue |(?:new zealand )?green[- ]?(?:lipped |shell(?:ed)? ))?(barramundi|snapper|basa|hoki|cod|ling|flathead|whiting|trout|mackerel|sardines?|kingfish|tarakihi|tilapia|haddock|trevally|perch|halibut|sole|swordfish|gurnard|bream|mullet|sea ?bass|john dory|monkfish|herrings?|eel|mussels?|squid|calamari|scallops?|oysters?|octopus|anchov(?:y|ies)|crab|lobster|clams?)(?: (?:fillets?|meat|steaks?|rings|tubes?|in .*))?', find: (m, name) => [name, m[1]], need: (m) => [m[1]], own: 'oil, cooked', kind: 'seafood' },

  // ── Fruit and veg ──
  // Shops only say the colour of the red one
  { is: '(?:green |white |drumhead )?cabbages?', find: ['cabbage'], need: ['cabbage'], not: 'red, chinese, wombok, sauerkraut, slaw, coleslaw, kimchi, salad, roll, pickled', kind: 'veg' },
  { is: '(?:mixed )?(?:salad (?:leaves|leaf|mix|greens)|(?:mixed )?(?:leaves|greens|lettuce leaves|lettuce)|leafy greens|lettuce mix|mesclun|green salad|garden salad)', unless: /^lettuce$/, find: ['salad mix', 'mixed salad leaves'], need: [['leaf', 'mesclun', 'greens', 'salad mix', 'lettuce mix']], not: 'dressing, chicken, potato, bowl, tea, kit, bay, seaweed, vine, curry, beetroot, caesar, coleslaw, slaw, fruit, seafood, coriander, rosemary, oregano, thyme, basil, parsley, mint, sage, kaffir, lime, bean, pasta', own: 'salad, lettuce', kind: 'veg' },
  { is: '(?:mixed |stir[- ]fry |frozen )*(?:veg|veggies|vegetables?)(?: mix)?', find: (m, name) => [/stir/.test(name) ? 'stir fry vegetables' : 'frozen mixed vegetables', 'mixed vegetables'], need: [['vegetable', 'veg', 'veggies']], not: 'oil, spring, samosa, dumpling, garlic, plant, sausages', kind: 'frozen' },
  { is: 'spinach(?: leaves)?', find: (m, name) => (/frozen/.test(name) ? ['frozen spinach', 'chopped spinach'] : ['baby spinach']), anyBrand: true, need: ['spinach'], not: (m, name) => `ricotta, cheese, fetta, filo${/frozen/.test(name) ? '' : ', frozen'}`, kind: (m, name) => (/frozen/.test(name) ? 'frozen' : 'veg') },
  { is: '(?:cherry|grape) tomato(?:es)?', find: ['cherry tomatoes'], need: ['tomato', ['cherry', 'grape', 'cocktail', 'solanato', 'medley', 'perino', 'snacking']], not: 'canned, sundried', kind: 'veg' },
  { is: '(?:canned |diced |chopped |crushed )+tomato(?:es)?', find: ['diced tomatoes', 'crushed tomatoes'], need: ['tomato', ['diced', 'chopped', 'crushed', 'peeled', 'polpa', 'canned']], not: 'paste, ketchup, passata, sundried, semi, salsa, tuna, bean, baked, spaghetti, garlic, chilli, basil, onion', kind: 'pantry' },
  { is: '(?:sun|semi)[- ]?dried tomato(?:es)?', find: ['sundried tomatoes', 'semi dried tomatoes'], need: ['tomato', ['sundried', 'sun dried', 'sun-dried', 'semi dried', 'semi-dried', 'semidried']], not: 'pesto', own: 'dried, oil', kind: 'deli', group: 'pantry' },
  { is: 'baby corn(?: spears?)?', find: ['baby corn'], need: ['baby', 'corn'], not: 'cob, kernels, creamed', kind: 'veg' },
  { is: 'corn cobs|corn', unless: /canned|frozen/, find: ['corn cobs', 'corn'], need: ['corn', ['cob', 'corn cob', 'sweet corn', 'sweetcorn', 'corn sweet']], not: 'mini, kernels, thins, starch, popcorn, flakes, creamed, tortilla, tuna, baby', kind: 'veg' },
  { is: 'corn(?: kernels?)?', find: (m, name) => [/frozen/.test(name) ? 'frozen corn kernels' : 'corn kernels'], need: ['corn', ['kernel', 'super sweet', 'supersweet']], not: 'thins, starch, popcorn, flakes, creamed, tortilla, tuna, peas, carrot, capsicum', kind: (m, name) => (/frozen/.test(name) ? 'frozen' : 'pantry') },
  { is: '(?:garden |green )?peas', find: ['frozen peas'], need: ['pea'], not: 'snow, sugar, snap, split, protein, corn, carrot, ham, mint, dried', kind: 'frozen' },
  { is: '(snow|sugar snap|snap) peas', need: (m) => [m[1] === 'snow' ? ['snow', 'snap'] : ['snap', 'snow'], 'pea'], kind: 'veg' }, // the other one if it has to be
  { is: 'green beans?', need: [['green', 'round', 'stringless', 'french'], 'bean'], not: 'coffee, kidney, baked, jelly, carrot, almond, chicken', kind: 'veg' },
  { is: 'edamame beans', find: ['edamame'], need: ['edamame'], not: 'fettuccine, spaghetti', kind: 'frozen' },
  { is: '(?:coleslaw|slaw)(?: mix)?', find: ['coleslaw mix', 'coleslaw'], need: [['coleslaw', 'slaw']], own: 'salad, kit, dressing', kind: 'veg' },
  { is: '(?:mixed )?berr(?:y|ies)(?: mix)?', find: ['frozen mixed berries'], need: ['berry', ['mixed', 'medley', 'mix']], not: 'nut, tea, muesli', kind: 'frozen' },
  { is: '(?:gold |red |purple |orange )?sweet potato(?:es)?', find: ['sweet potato', 'gold sweet potato'], need: ['sweet', 'potato'], not: `${POTATO_NOT}, chilli`, kind: 'veg' },
  { is: '(?:(baby|chat|new) |washed |white |red |brushed |desiree |dutch cream )*potato(?:es)?', find: (m, name) => [/baby|chat|new/.test(name) ? 'baby potatoes' : 'washed potatoes', 'potatoes'], need: ['potato'], not: `${POTATO_NOT}, sweet`, kind: 'veg' },
  { is: '(?:(butter|oak ?leaf|gem|green|red|cos|iceberg) )lettuces?', find: (m) => [`${m[1]} lettuce`, 'lettuce'], need: ['lettuce'], not: 'salad, kit, caesar', own: 'butter', kind: 'veg' },
  { is: '(?:(?:flat[- ]leaf|flat|curly|italian|continental) )*parsley(?: leaves)?', find: ['parsley'], need: ['parsley'], not: 'butter, sauce, lemon', kind: 'veg' }, // "Continental" is the flat one, and most only say parsley
  { is: '(?:(brown|red|white|yellow) )?onions?', find: (m) => [m[1] ? `${m[1]} onion` : 'onions'], need: (m) => ['onion', ...(m[1] ? [m[1]] : [])], not: 'spring, shallot, eschalot, ring, rings, fried, crispy, salad, ciabatta', kind: 'veg' },
  { is: 'garlic(?: bulbs?| cloves?| heads?)?', find: ['garlic'], need: ['garlic'], not: 'tofu, ciabatta, baguette, prawn, naan, paste, crushed, minced, granules, aioli, salt, butter, sausage, olive, oil, chicken, kiev, pita, crouton, mayonnaise, herb, capsules, chives, press, chilli, ginger, parmesan, sundried, pepper, cheese, steak', kind: 'veg' },
  { is: 'ground ginger|ginger powder', find: ['ground ginger'], need: ['ginger', ['ground', 'powder']], kind: 'spice' },
  { is: 'ginger(?: root)?', find: ['fresh ginger', 'ginger'], need: ['ginger'], not: 'beer, ale, biscuit, snap, nut, kisses, tea, crushed, ground, paste, minced, uncrystallised, crystallised, lolly, kombucha, shot, dressing, bread, gingerbread, lemon, lemonade, honey, naked, wine, garlic, chicken', kind: 'veg' },
  { is: '(portobello |button |swiss(?: brown)? |brown |cup |flat |field |shiitake |oyster |enoki )?mushrooms?', find: (m) => [`${m[1] || ''}mushrooms`, 'mushrooms'], need: ['mushroom'], not: 'gravy, truffle, dried, garlic, canned, mix, sachet, champignon, stroganoff, chicken, beef, pate, agogo', kind: 'veg' },
  { is: '(broccoli|cauliflower)', find: (m, name) => [`${/frozen/.test(name) ? 'frozen ' : ''}${m[1]}`], need: (m) => [m[1]], not: 'rice, cheese, steamed, butter, spicy', kind: (m, name) => (/frozen/.test(name) ? 'frozen' : 'veg') },

  // ── Bakery ──
  { is: '(?:(corn|flour) )?(?:wraps?|tortillas?|tortilla wraps?)', find: (m, name) => [`${/meal|grain/.test(name) ? 'wholemeal ' : m[1] === 'corn' ? 'corn ' : /low carb/.test(name) ? 'low carb ' : ''}${m[1] === 'corn' ? 'tortillas' : 'wraps'}`, 'tortilla wraps'], need: (m, name) => [['wrap', 'tortilla'], ...(m[1] === 'corn' ? ['corn'] : /meal|grain/.test(name) ? [['wholemeal', 'grain', 'soy']] : [])], not: 'chips, cling, foil, plastic, chicken, salad, gift, kit, paper, beeswax, bacon, strips, cream, sandwich, falafel, caesar, blt, tuna, vege, veg, press', kind: 'bakery' },
  { is: '(garlic )?(pita|naan|bagels?|crumpets?|sourdough|focaccia|ciabatta|croissants?|lavash|turkish)(?: bread| loaf)?(?: slices?)?', find: (m, name) => [name], need: (m) => [m[2], ...(m[1] ? ['garlic'] : [])], not: 'chips, crackers, crisps, pizza, kebab, ham, cheese, starter, kit, chocolate, almond, chicken', kind: 'bakery' },
  { is: 'english muffins?', need: ['english', 'muffin'], not: 'blueberry, bacon', kind: 'bakery' },
  { is: '(?:(burger|brioche|hamburger|hot ?dog|slider) )?buns?|(?:dinner |bread )?rolls?', find: (m, name) => [/roll/.test(name) ? 'bread rolls' : /brioche/.test(name) ? 'brioche buns' : 'burger buns'], need: [['bun', 'roll']], not: 'sausage, spring, toilet, paper, foil, cinnamon, swiss, sushi, hot cross, fruit, cream, chicken, egg, custard, pork, bao, on, garlic, coffee, chocolate, chelsea, bath', kind: 'bakery' },
  { is: '(?:rye |white |soy |linseed |spelt |seeded |sandwich |soy and linseed |mixed grain )*(?:bread|toast)(?: slices?)?', find: (m, name) => [`${BREADS.find(([kind]) => kind.test(name))[1]} bread`], need: (m, name) => [['bread', 'loaf', 'sandwich', 'toast'], BREADS.find(([kind]) => kind.test(name))[2]], not: 'crumb, breadcrumbs, garlic, roll, mix, banana, fruit, raisin, pita, naan, crispbread, shortbread, gingerbread, breadstick, maker, board, bin, knife, pudding, stick, dip, butter, pickles, chicken, ham, egg, salad, cheese, tuna, flour, cutter, bags, thins, crackers, press, paper, ice cream, turkey, lebanese, turkish, flat, flatbread', kind: 'bakery' },

  // ── Grains ──
  { is: '(?:rolled |quick |instant |porridge |traditional |steel cut )*oats?', find: (m, name) => [/steel/.test(name) ? 'steel cut oats' : /quick|instant/.test(name) ? 'quick oats' : 'rolled oats'], need: ['oat'], not: 'milk, muesli, granola, cluster, honey, cinnamon, apple, brown sugar, sachet, protein, berry, hand, slice, overnight, vanilla, chocolate, golden syrup, bites', kind: 'grain' },
  { is: '(?:microwave|ready|90 second) (?:\\w+ )?rice', find: ['microwave rice'], need: ['rice'], not: 'cauliflower, noodles', own: 'microwave, cup, steamed, ready', kind: 'grain' },
  { is: 'cauliflower rice', need: ['cauliflower', 'rice'], own: 'steamed, microwave', kind: 'frozen' },
  { is: '(?:(brown|basmati|jasmine|arborio|sushi|wild|black|red|white|long grain|medium grain) )*rice', find: (m, name) => [`${RICES.exec(name)?.[0] || 'long grain'} rice`, 'white rice'], need: (m, name) => ['rice', ...(name.match(RICES_G) || [])], not: (m, name) => `noodles, sushi, seaweed, thins, stick, cauliflower, vegetable, bean, risotto, thai, mexican, saffron, quinoa, express, sachet, family size, bowl, cooker${RICES.test(name) ? '' : ', brown, wild, black, red'}`, kind: 'grain' },
  { is: '(?:(egg|rice|udon|soba|hokkien|singapore|ramen) )?(?:(vermicelli)(?: noodles?)?|noodles?)', find: (m, name) => [/^noodle/.test(name) ? 'hokkien noodles' : name, ...(m[1] === 'rice' ? ['vermicelli noodles'] : [])], anyBrand: (m) => m[1] === 'rice', need: (m) => [m[2] || ['noodle', 'vermicelli'], ...(m[1] ? [m[1]] : [])], not: (m) => `soup, flavour, flavoured, prawn, tom yum, sesame, laksa, kids, pad thai, stir fry kit${m[1] || m[2] ? '' : ', instant, cup, bowl, goreng'}`, own: 'hokkien, ready', kind: 'grain' }, // hokkien ones say "Ready To Eat"
  { is: `(?:(pulse|chickpea|lentil|egg|fresh|brown rice) )?(${PASTA.join('|')})(?: pasta)?`, find: (m, name) => [`${/meal|grain/.test(name) ? 'wholemeal ' : /gluten free/.test(name) ? 'gluten free ' : /pulse|chickpea|lentil/.test(m[1]) ? 'pulse ' : /protein/.test(name) ? 'protein ' : ''}${m[2]}`, ...(m[2] === 'pasta' ? [/meal|grain/.test(name) ? 'wholemeal spaghetti' : 'penne pasta'] : [])], anyBrand: (m, name) => m[2] === 'pasta' && /meal|grain/.test(name), need: (m, name) => [m[2] === 'pasta' ? PASTA : m[2], ...(/meal|grain/.test(name) ? [['wholemeal', 'wholegrain']] : [])], not: (m, name) => `carbonara, bolognese, alfredo, napoletana, ravioli, tortellini, agnolotti, creamy, hoops, tomato, cooker, maker, server, bacon, pesto, meatball, prawn, garlic, tacos, mac, basil, vegetable, lamb, salmon${/gluten free/.test(name) ? '' : ', gluten free'}`, kind: 'grain' },
  // The pearls are pasta: they boil for ten minutes, and ordinary couscous only soaks
  { is: '(?:pearl|israeli|giant) cous ?cous', find: ['pearl couscous'], need: ['couscous', ['pearl', 'israeli', 'giant', 'moghrabiyeh', 'moghrabieh']], not: NOT_COUSCOUS, kind: 'grain' },
  { is: 'cous ?cous', find: ['cous cous', 'couscous'], need: ['couscous'], not: `${NOT_COUSCOUS}, pearl, israeli, giant, moghrabiyeh, moghrabieh, fregola`, kind: 'grain' },
  { is: '(?:pearl |white |tri[- ]?colou?r |red |black )*(quinoa|bulgur|buckwheat|barley|freekeh|polenta|farro|millet)', need: (m) => [m[1]], not: 'muesli, flakes, brown rice, burger, patties, porridge, falafel, puffed, water, sugar', kind: 'grain' },
  { is: 'weet[- ]?bix|weetabix|wheat biscuits?', find: ['weet-bix'], need: [['weet-bix', 'weetbix', 'weet bix', 'wheat biscuit']], not: 'bites, go, blends, honey', own: 'biscuit', kind: 'grain' },
  { is: '(muesli|granola|bran flakes|corn ?flakes)', need: (m) => [/corn/.test(m[1]) ? ['corn flakes', 'cornflakes'] : m[1]], own: 'bran, cream', kind: 'grain' },
  { is: '(?:(rice|rye|water)|wholegrain|wholemeal|multigrain|seeded) (?:crackers?|crispbreads?)|crispbreads?', find: (m) => [m[1] ? `${m[1]} crackers` : 'wholegrain crackers', 'crispbread'], anyBrand: true, need: (m) => [['cracker', 'crispbread', 'vita weat', 'ryvita'], ...(m[1] ? [m[1]] : [['wholegrain', 'wholemeal', 'multigrain', 'grain', 'seed', 'rye', 'oat']])], not: 'nut, peanut, prawn, christmas, cheese, chicken, barbecue, bbq, seaweed, chocolate, dip, kit, snacks', own: 'crackers', kind: 'grain' },
  { is: '(?:brown )?rice cakes?', find: ['rice cakes'], need: ['rice', 'cake'], not: 'chocolate, caramel, yoghurt, korean, cheese, choc', own: 'snack', kind: 'grain' },
  { is: 'corn (?:thins|cakes?)', find: ['corn thins'], need: ['corn', ['thins', 'cakes']], own: 'cake, snack', kind: 'grain' },
  { is: '(?:panko |japanese )?(?:bread ?crumbs?|panko)', find: ['panko breadcrumbs', 'breadcrumbs'], need: [['breadcrumbs', 'bread crumbs', 'panko', 'crumbs']], not: 'fish, prawn', own: 'bread', kind: 'grain' },

  // ── Beans and lentils ──
  { is: 'chick ?peas?', find: ['chickpeas'], need: [['chickpea', 'chick pea']], not: 'flour, curry, hummus, roasted, falafel, puffs, tuna, sweet potato, snack, moroccan, pasta, grain, tagine, couscous, nut, vegetable, mix', kind: 'pantry' },
  { is: '(?:(red|brown|green|french|black|puy) )*lentils?', find: (m, name) => [/red/.test(name) ? 'red lentils' : 'lentils'], need: ['lentil'], not: 'curry, dal, dahl, daal, dhal, tarka, pasta, bolognese, patties, rice, tuna, quinoa, burger, puffs, pie', kind: 'pantry' },
  { is: '(?:red )?(black|kidney|cannellini|butter|pinto|borlotti|broad|white|navy|baked) beans?', find: (m) => [`${m[1]} beans`], need: (m) => [m[1], 'bean'], not: 'stir, patties, burger, spaghetti, coffee, jelly, ham, mexican, sausages', own: (m) => (m[1] === 'baked' ? 'canned, tomato, sauce' : 'canned'), kind: 'pantry' },
  { is: '(?:(?:three|four|3|4|five) )?(?:mixed beans?|bean mix)', find: ['four bean mix'], need: ['bean', ['mix', 'mixed']], not: 'chilli, mexican, coffee, soup', kind: 'pantry' },
  { is: '(?:firm |silken |soft |smoked )*tofu', find: (m, name) => [/silken|soft/.test(name) ? 'silken tofu' : 'firm tofu'], need: ['tofu'], not: 'puffs, noodles, marinated, honey, satay, japanese, dessert, crumbed, burger', kind: 'veg' },
  { is: '(?:basil )?(tempeh|falafel|hummus|guacamole|salsa|pesto|tahini)', need: (m) => [m[1]], not: 'chips, crackers, wrap, carrot, celery, mix, pasta', own: 'dip, sauce, roasted', kind: 'deli', group: (m) => (/salsa|pesto|tahini/.test(m[1]) ? 'pantry' : /hummus|guacamole/.test(m[1]) ? 'dairy' : 'veg') },

  // ── Nuts, seeds and protein ──
  { is: '(?:desiccated|shredded|flaked) coconut|coconut flakes', find: ['shredded coconut', 'desiccated coconut'], need: ['coconut', ['shredded', 'desiccated', 'flake', 'flaked']], not: 'yoghurt, water, milk, cream, bar, chips, chocolate, cereal, muesli', kind: 'pantry' },
  { is: '(peanut|almond|cashew|nut) butter', find: (m, name) => [`${/smooth|crunchy/.exec(name)?.[0] || ''} ${m[1]} butter`.trim()], need: (m) => [m[1], 'butter'], not: 'cup, chocolate, choc, cookie, ice, bar, puffs, pretzel, powder, powdered, ball, biscuit, popcorn, dog, cereal, jelly, protein, shake, honey, oil, hazelnut, salted caramel, bites, granola, flavoured', kind: 'pantry' },
  { is: '(almond|coconut) (?:meal|flour)', find: (m) => [m[1] === 'almond' ? 'almond meal' : 'coconut flour'], need: (m) => [m[1], ['meal', 'flour']], own: 'meal, flour', kind: 'pantry' },
  { is: '(almond|walnut|cashew|peanut|pistachio|pecan|macadamia|hazelnut|brazil|pine|mixed)s?(?: (?:nuts?|kernels?|halves|pieces))?', find: (m, name) => [`${/roasted/.test(name) ? 'roasted ' : /sliced|flaked/.test(name) ? 'flaked ' : ''}${/brazil|pine|mixed/.test(m[1]) ? `${m[1]} nuts` : `${m[1]}s`}`], need: (m) => (/brazil|pine|mixed/.test(m[1]) ? [m[1], 'nut'] : [m[1]]), not: 'honey, tamari, bbq, smoked, flavoured, chilli, wasabi, salt & vinegar, caramel, pods, sauce, fruit, seaweed, satay', kind: 'nut' },
  { is: '(chia|hemp|flax|pumpkin|sunflower|sesame|poppy)[- ]?seeds?', find: (m) => [m[1] === 'flax' ? 'linseed' : `${m[1]} seeds`], need: (m) => [m[1] === 'flax' ? ['flax', 'flaxseed', 'linseed'] : m[1] === 'pumpkin' ? 'pumpkin seed' : m[1], ...(m[1] === 'flax' || m[1] === 'chia' || m[1] === 'pumpkin' ? [] : ['seed'])], not: SEED_NOT, kind: 'nut' },
  { is: '(linseeds?|pepitas|psyllium(?: husk)?|lsa)', need: (m) => [/linseed/.test(m[1]) ? ['linseed', 'flaxseed'] : /pepita/.test(m[1]) ? ['pepita', 'pumpkin'] : m[1].split(' ')[0]], not: SEED_NOT, kind: 'nut' },
  { is: '(?:vanilla |chocolate )?(?:whey(?: protein)?(?: isolate| concentrate)?(?: powder)?|wp[ic])', find: ['whey protein'], need: [['whey', 'wpi', 'wpc'], 'protein'], not: PROTEIN_NOT, own: 'vanilla, chocolate', kind: 'health' },
  { is: '(?:(plant|pea|soy|casein|collagen|vanilla|chocolate) )*(?:protein powder|collagen powder|protein isolate)', find: (m, name) => [/plant|vegan|pea|soy/.test(name) ? 'plant protein powder' : /casein/.test(name) ? 'casein protein' : /collagen/.test(name) ? 'collagen powder' : 'protein powder'], need: (m, name) => (/collagen/.test(name) ? ['collagen'] : ['protein', ['powder', 'whey', 'isolate', 'blend', 'wpi'], ...(/plant|vegan|pea|soy/.test(name) ? [['plant', 'vegan', 'pea', 'soy']] : [])]), not: PROTEIN_NOT, own: 'vanilla, chocolate', kind: 'health' },

  { is: 'protein (bars?|shakes?|balls?|cookies?|yogurt|pudding|water|chips)', find: (m, name) => [name], need: (m) => ['protein', m[1]], kind: 'health' },

  // ── Oils, sauces and the rest of the pantry ──
  { is: '(?:cooking |olive oil |canola |oil |avocado oil )+spray', find: ['olive oil spray', 'cooking oil spray'], need: ['oil', 'spray'], own: 'spray', not: 'hair, body, insect', kind: 'pantry' },
  { is: '(?:(olive|coconut|avocado|sesame|canola|vegetable|sunflower|peanut|rice bran|walnut|flaxseed|grapeseed|macadamia|truffle) )?oil', find: (m, name) => [`${/extra virgin/.test(name) ? 'extra virgin ' : ''}${m[1] || 'olive'} oil`], need: (m) => [...(m[1] || 'olive').split(' '), 'oil'], not: 'copha, solid, shortening, spray, margarine, spread, tuna, salmon, soap, sardine, hair, body, truffle, garlic, chilli, lemon, bread, mayonnaise, in olive oil, in vegetable oil, bath, massage, capers, anchovies, wipes, moisturiser', kind: 'pantry' }, // Copha is a block of coconut fat
  { is: '(?:pure |manuka |runny )*honey', find: ['honey'], need: ['honey'], not: 'mustard, soy, bbq, ham, cereal, nut, loaf, crumpet, lozenge, cough, honeydew, roasted, cashew, almond, peanut, oat, yoghurt, granola, sauce, dressing, crackle, honeycomb, wash, drink, whisky, puffs, cheerios, jumbles, marinade, glaze, kit, muesli, lemon, ginger, macadamia, milk, tofu, prawn, wings, joys, snaps, bread, cake, vinegar, gluten, garlic, bar, poppas, coated, almonds', kind: 'pantry' },
  { is: '(?:pure )?maple syrup', find: (m, name) => [/sugar free/.test(name) ? 'sugar free maple syrup' : 'maple syrup'], need: ['maple', 'syrup'], not: 'bacon, porridge, pancake, oat, sausage, biscuit, granola', kind: 'pantry' },
  { is: '(?:(brown|white|caster|raw|icing|coconut) )?sugar', find: (m) => [`${m[1] || 'white'} sugar`], need: (m) => ['sugar', ...(m[1] ? [m[1]] : [])], not: 'free, no, no added, less, low, lower, reduced, zero, snap, scrub, cookie, lolly, syrup, substitute, plum, oat, cubes, sauce, donut, cinnamon, unsweetened, wax, cane mulch', kind: 'pantry' },
  { is: '(?:sea |table |iodised |himalayan |rock )*salt', find: ['table salt', 'sea salt'], need: ['salt'], not: 'reduced, no added, low, vinegar, caramel, epsom, bath, salted, nut, peanut, lamp, dishwasher, squid, chocolate, butter, almond, cashew, lightly, pool, water, wafers, garlic, onion, celery, chicken, rosemary, unsalted, no, foot, wheels, bread, pretzel, less, & pepper, and pepper', kind: 'spice' },
  { is: 'cinnamon (?:sticks?|quills?)', find: ['cinnamon sticks', 'cinnamon quills'], need: ['cinnamon', ['stick', 'quill']], kind: 'spice' },
  { is: '(?:ground )?cinnamon(?: powder)?', find: ['ground cinnamon', 'cinnamon'], need: ['cinnamon'], not: 'sugar, stick, quill, apple, swirl, doughnut, bun, mints, muesli, granola', kind: 'spice' },
  { is: '(?:(smoked|hot) |sweet |mild |hungarian |ground )*paprika', find: (m) => [`${m[1] === 'smoked' ? 'smoked ' : ''}paprika`], need: (m) => ['paprika', ...(m[1] ? [m[1]] : [])], not: (m) => (m[1] ? '' : 'smoked, hot'), kind: 'spice' },
  { is: '(?:(?:black|white|ground|cracked|salt and|salt &) )*(?:pepper|peppercorns?)', find: ['ground black pepper', 'black pepper'], need: [['pepper', 'peppercorn']], not: 'salt &, sriracha, lemon, cayenne, jerky, pastrami, bell, sweet, red, roasted, tuna, pie, pate, water crackers, chilli, spray, brie, gravy, cashew, pork, lamb, garlic', kind: 'spice' },
  { is: '(chicken|beef|vegetable|fish) stock', need: (m) => [m[1], 'stock'], not: 'gravy, noodles', own: 'chicken, beef, vegetable, fish, salt, stock, liquid', kind: 'pantry' },
  { is: '(?:tomato )?passata', find: ['passata'], need: ['passata'], not: 'meatballs, garlic, chilli', kind: 'pantry' },
  { is: 'tomato paste', need: ['tomato', 'paste'], not: 'ketchup, curry, tamarind, garlic', kind: 'pantry' },
  { is: 'tomato sauce', need: ['tomato', 'sauce'], not: 'pasta, sardine, bean, baked, spaghetti, meatball, fish, bbq, tuna, chilli, basil, sachet', kind: 'pantry' },
  { is: '(?:tomato )?(?:pasta|marinara|napoletana|bolognese) sauce', find: ['pasta sauce', 'tomato pasta sauce'], need: ['sauce', ['pasta', 'bolognese', 'napoletana', 'marinara']], own: 'pasta, tomato, basil, garlic, herb, onion', not: 'creamy, alfredo, carbonara, meal, kit, bake', kind: 'pantry' },
  { is: 'fish sauce', find: ['fish sauce', 'thai fish sauce'], need: ['fish', 'sauce'], not: 'sardine, tuna, mackerel, tomato, barramundi, fillet, whole, taco, battered, finger', kind: 'pantry' },
  { is: '(?:dark |salt )*soy sauce', find: (m, name) => [/low|reduced|light/.test(name) ? 'salt reduced soy sauce' : 'soy sauce'], need: ['soy', 'sauce'], not: 'honey, marinade, rice, almond, ginger, sweet chilli, sushi, wasabi, garlic', kind: 'pantry' },
  { is: 'dijon(?: mustard)?', find: ['dijon mustard'], need: ['dijon'], not: 'honey, vinaigrette, dressing, mayonnaise, chicken, ham', kind: 'pantry' },
  { is: '(?:wholegrain |seeded )mustard', find: ['wholegrain mustard'], need: ['mustard', ['wholegrain', 'seeded', 'seed']], not: 'honey, dressing, mayonnaise', kind: 'pantry' },
  { is: '(?:kewpie |egg |whole egg )*mayo(?:nnaise)?', find: (m, name) => [`${LIGHT.test(name) ? 'light ' : /kewpie/.test(name) ? 'kewpie ' : ''}mayonnaise`], need: [['mayonnaise', 'mayo']], not: 'tuna, chicken, garlic, sriracha, chipotle, truffle, wasabi, coleslaw, potato, burger, chilli', kind: 'pantry' },
  { is: '(?:(apple cider|balsamic|red wine|white wine|rice wine|rice|white|malt) )?vinegar', find: (m) => [`${m[1] || 'white'} vinegar`, ...(m[1] === 'rice' ? ['rice wine vinegar'] : [])], anyBrand: (m) => m[1] === 'rice', need: (m) => ['vinegar', ...(m[1] ? [m[1] === 'apple cider' ? 'cider' : m[1].split(' ')[0]] : [])], not: 'dressing, glaze, gummies, tonic, onion, gherkin, beetroot, cleaning, drink, mother capsules', own: 'cider, wine, rice', kind: 'pantry' },
  { is: '(cocoa|cacao)(?: powder)?', find: (m) => [`${m[1]} powder`], need: [['cocoa', 'cacao']], not: 'butter, bar, drinking, pops, coco, puffs, nibs, body, oat, bites, ball, lotion, muesli, granola, dates, hazelnut, spread, chocolate, almond, crunch', kind: 'pantry' },
  { is: '(?:(dark|milk|white) )?chocolate(?: (chips|bits|block|squares|bar))?', find: (m) => [`${m[1] || 'dark'} chocolate ${/chips|bits/.test(m[2]) ? 'chips' : 'block'}`, `${m[1] || 'dark'} chocolate`], need: (m) => ['chocolate', m[1] || 'dark'], not: 'biscuit, ice, coated, almond, sultanas, nut, drink, cookie, mousse, pudding, cake, muffin, granola, easter, protein, cluster, ginger, orange, mint, caramel, raspberry, coffee, honeycomb, wafer, santa, bullets, liquorice, coconut, hazelnut, cherry, fudge, egg, custard, macadamia, peanut, spread, topping, rice, cereal, pretzel, gift, box', own: 'milk, bits, chips, bar', kind: 'snack' },
  { is: 'bicarb(?:onate)?(?: (?:of )?soda)?', find: ['bicarb soda'], need: [['bicarb', 'bi-carb', 'bicarbonate', 'baking soda']], not: 'cleaning, toothpaste', kind: 'pantry' },
  { is: '(?:(?:dried|pitted|medjool|chopped|fresh) )*(?:dates?|sultanas?|raisins?|currants?|prunes?|apricots|cranberries|figs)', unless: /^(?!.*dried).*(?:apricots|cranberries|figs)$/, not: `bar, bars, ball, balls, bite, bites, slice, cake, loaf, bread, toast, bun, buns, scone, scones, muffin, muffins, muesli, granola, cereal, bran, flakes, oats, porridge, cookie, cookies, sauce, spread, syrup, paste, jam, chutney, relish, yoghurt, coated, covered, choc, chocolate, almond, cashew, nut, nuts, mix, juice, drink, tart, protein, flavour, flavoured`, kind: 'pantry' },
  { is: 'coconut water', need: ['coconut', 'water'], not: 'shampoo, wash, pineapple, mango, chocolate', kind: 'drink' },
  { is: '(orange|apple|lemon|lime|cranberry|pineapple|tomato|mango|pear|grapefruit) juice', need: (m) => [m[1], 'juice'], not: 'cordial, soda, sparkling, lemonade, pops, gummies, in juice, tuna, pouch, concentrate, drink, chunks, slices, pieces, rings', own: 'juice', kind: 'drink' },
  { is: '(?:black |instant |ground )*coffee(?: (beans|granules|powder))?', find: (m) => [m[1] === 'beans' ? 'coffee beans' : 'instant coffee', 'coffee'], need: ['coffee'], not: 'iced, milk, chocolate, cake, table, mug, machine, filter, liqueur, ice, creamer, scroll, biscuit, body, scrub', kind: 'drink' },
  { is: 'popcorn(?: kernels)?', find: (m, name) => [name], need: ['popcorn'], not: 'chicken, prawn, maker, shrimp, cauliflower', own: 'popcorn, snack, kernels, flavoured, chips', kind: 'snack' },
];

// Words that describe a food and can come before any of the names above: "low fat greek yogurt"
const DESCRIBING = 'light|lite|low fat|reduced fat|fat free|low carb|low sugar|sugar free|no added sugar|no added salt|salt reduced|reduced salt|low sodium|high protein|high fibre|gluten free|lactose free|dairy free|vegan|plant based|extra|lean|virgin|natural|smooth|crunchy|creamy|unsalted|salted|unsweetened|roasted|toasted|raw|canned|frozen|dried|baby|grated|shredded|sliced|flaked|mild|tasty|thick|whole|wholemeal|wholegrain|multigrain|soft|hard|fancy|loose|young|mini|long life|barista|part skim|skim|ground|air popped';
for (const food of FOODS) food.is = new RegExp(`^(?:(?:${DESCRIBING}) )*?(?:${food.is})$`);

// Where a food is when it isn't in FOODS. Checked in this order.
const PLACES = [
  ['frozen', /^frozen\b|\bice cream\b/],
  ['spice', /\b(?:cumin|paprika|turmeric|cinnamon|nutmeg|oregano|seasoning|chilli (?:flakes|powder)|curry powder|garam masala|mixed herbs|bay lea(?:f|ves)|ground \w+|cayenne|cloves|cardamom|za'?atar|sumac|five spice|cajun|allspice|dried (?:basil|parsley|thyme|rosemary|mint|dill|sage|coriander|chives|herbs))\b/],
  ['health', /\b(?:protein|collagen|creatine|bcaa|electrolytes|spirulina|casein)\b/],
  ['pantry', /\b(?:sauce|paste|vinegar|oil|stock|syrup|jam|marmalade|flour|sugar|yeast|gelatine?|extract|essence|powder|mustard|relish|chutney|pickles?|gherkins?|olives?|capers?|kimchi|sauerkraut|spread|vegemite|nutella|molasses|soup|canned|baking|cornflour|mirin|sriracha|stevia|dates?|raisins?|sultanas?|cranberr(?:y|ies)|dried|crackers?|soda|jalapenos?|dressing|gnocchi|taco shells?|nori|agave|breadcrumbs|cereal|artichoke hearts|water chestnuts?|split peas)\b/],
  ['drink', /\b(?:water|tea|kombucha|wine|beer|cordial|lemonade|cola|soft drink|smoothie|drink)\b/],
  ['snack', /\b(?:chips|bars?|popcorn|pretzels|biscuits?|cookies?|lollies|trail mix|chocolate|balls?)\b/],
  ['seafood', /\b(?:fish|salmon|tuna|prawns?|seafood|mussels?|oysters?|scallops?|squid|calamari|octopus|crab|lobster|clams?)\b/],
  ['meat', /\b(?:chicken|beef|pork|lamb|turkey|duck|veal|kangaroo|venison|goat|rabbit|mince|steaks?|chops?|cutlets?|ribs?|brisket)\b/],
  ['dairy', /\b(?:milk|yogurt|cheese|cream|creme fraiche|butter|brie|camembert|gouda|edam|havarti|swiss|provolone|paneer|labneh|eggs?)\b/],
  ['bakery', /\b(?:bread|buns?|rolls?|loaf|muffins?|crumpets?|pastry|pizza bases?)\b/],
  ['grain', /\b(?:rice|pasta|noodles?|oats?|wheat|bran|semolina|lasagne sheets?)\b/],
  ['fruit', /\b(?:apples?|bananas?|oranges?|mandarins?|berries|\w+berr(?:y|ies)|grapes?|pears?|peach(?:es)?|plums?|cherr(?:y|ies)|mango(?:e?s)?|melon|\w+melon|honeydew|pineapple|kiwi\w*|papaya|passionfruit|pomegranate|figs?|apricots?|nectarines?|lychees?|lemons?|limes?|grapefruits?|rhubarb|feijoas?|tamarillos?|persimmons?|coconuts?|fruit)\b/],
  ['veg', /\b(?:kale|rocket|spinach|lettuce|cabbage|wombok|bok choy|pak choy|choy sum|gai lan|silverbeet|chard|leeks?|fennel|radish(?:es)?|parsnips?|turnips?|swedes?|pumpkin|squash|beetroots?|celery|celeriac|asparagus|artichokes?|okra|sprouts?|shoots?|peas?|beans?|chill(?:i|ies)|capsicums?|onions?|shallots?|carrots?|corn|cucumbers?|eggplants?|zucchinis?|tomato(?:es)?|potato(?:es)?|mushrooms?|broccoli(?:ni)?|cauliflower|basil|parsley|coriander|mint|dill|thyme|rosemary|sage|chives|lemongrass|galangal|curry leaves|salad|greens|herbs|horseradish|yams?|taro|cassava|daikon|kohlrabi|chestnuts|microgreens|watercress|endive|radicchio|witlof)\b/],
];

// Which shopping list group each kind goes in. The app sorts by these: see AISLES in ShoppingListWithDetails.jsx.
const GROUPS = { fruit: 'fruit', veg: 'veg', meat: 'meat', deli: 'deli', seafood: 'seafood', dairy: 'dairy', bakery: 'bakery', grain: 'grains', nut: 'pantry', spice: 'pantry', pantry: 'pantry', health: 'pantry', snack: 'snacks', drink: 'drinks', frozen: 'frozen' };

const FRUIT = PLACES.find(([kind]) => kind === 'fruit')[1];

const NOT_FOR = { deli: NOT.meat, frozen: NOT.veg, bakery: [], health: [], snack: NOT.pantry, drink: [] };

// Said on some packs and not others, so nice to have but never required
const EXTRAS = new RegExp(`\\b(?:${DESCRIBING})\\b|\\b(?:fillets?|florets?|leaves|leaf|spears?|cloves?|kernels?|halves|pieces|strips?|style|and|with|in|of|the|a|or|mixed|washed|sprigs?|stalks?|root|bulbs?|pods?|cubes?|cooked)\\b|&`, 'g');

// Worth insisting on: someone who asked for it may not be able to eat the ordinary one
const DIET_WORDS = /\b(gluten|lactose|dairy) free\b|\bvegan\b|\bplant[- ]based\b/;

// Two names for a food may differ in these and still be one thing to buy: "greek style yoghurt", "garlic cloves". Any other
// word can mean another product, also where Cheffy looks for both in the same way: "smoked tofu", "baby broccoli".
const NO_DIFFERENCE = new Set(`
  clove floret leaf leave piece root shaved sliced spear sprig stalk whole
  atlantic beef brown cheese egg garden gold king lean middle natural pure raw salted sea seed style tiger toasted tomato unsalted
  bread concentrate cooking extra flour isolate loaf mix mixed noodle porridge powder
  vanilla chocolate avocado canola
`.trim().split(/\s+/));
// And these go without saying in their part of the shop
const UNDERSTOOD = { pantry: ['canned'], frozen: ['frozen'], spice: ['dried', 'ground'], seafood: ['fillet', 'portion'] };

const singular = (word) => (word.length <= 3 ? word : word.replace(/ies$/, 'y').replace(/(o|sh|ch|x|ss)es$/, '$1').replace(/([^su])s$/, '$1'));
const list = (value) => (Array.isArray(value) ? value : value ? words(value) : []);

/** A name's words, one way for what can be said or written in several. */
const wordsOf = (text) => sameWords(text).split(/[\s-]+/).filter(Boolean).map(foodName);

/** The part of the shop an ordinary name points to. */
function kindOf(name) {
  const place = (skip) => PLACES.find(([kind, pattern]) => !skip?.includes(kind) && pattern.test(name))?.[0];
  if (produceFor(name)) return FRUIT.test(name) ? 'fruit' : 'veg';
  return place() || 'pantry';
}

/**
 * What to search for, and how to recognise the right product.
 *
 * @param {string} ingredient - The name from the meal plan
 * @returns {{ name: string, searches: string[], requiredWords: Array<string|string[]>, negativeKeywords: string[], fine: string[], category: string, kind: string, same: string }}
 *   A list inside requiredWords means any one of its words will do. fine: other foods its name can mention.
 *   same: the same text for every name of one thing to buy.
 */
function workOutTerms(ingredient) {
  const name = tidyName(ingredient);
  let match = null;
  const food = FOODS.find(({ is, unless }) => !unless?.test(name) && (match = is.exec(name)));
  const from = (value) => (typeof value === 'function' ? value(match, name) : value);

  const kind = from(food?.kind) || kindOf(name);
  const parts = name.split(/[\s-]+/).filter(Boolean);
  const main = name.replace(EXTRAS, ' ').split(/[\s-]+/).filter(Boolean);
  let need = from(food?.need) || (main.length ? main : parts).map(singular);
  const diet = DIET_WORDS.exec(name)?.[0];
  if (diet && !need.flat().includes(diet)) need = [...need, diet.startsWith('plant') ? ['plant', 'vegan'] : diet];

  // Anything in its own name, or that the food is known to come in, is fine to see on the pack
  const own = new Set([...`${name} ${String(ingredient).toLowerCase()}`.split(/[^a-z0-9&']+/), ...need.flat(), ...list(from(food?.own))].map(singular));
  const fruitOrVeg = PRODUCE_DERIVATIVE_MARKERS[singular(main.length === 1 ? main[0] : '')] || [];
  const against = ['pudding', 'dessert', ...(kind === 'frozen' && FRUIT.test(name) ? NOT.fruit : NOT[kind] || NOT_FOR[kind] || []), ...list(from(food?.not)), ...fruitOrVeg, ...(isWholeFood(name) ? getPreparedProductNegatives(name) : [])];
  const not = [...new Set(against)].filter((word) => !word.split(' ').every((part) => own.has(singular(part))));

  // The full name first, then only the words that matter
  const searches = [...new Set([...(from(food?.find) || [name.replace(/\b(?:canned|air popped)\b ?/g, '').trim() || name]), ...(food?.find ? [] : [main.join(' ')])].filter(Boolean))];

  // What's looked for and what it's called, but only the words that matter and in any order
  const required = need.map((word) => [word].flat().map((one) => wordsOf(one).join(' '))), asked = new Set(required.flat().join(' ').split(' '));
  const more = new Set(wordsOf(`${searches[0]} ${name}`).filter((word) => !asked.has(word) && !NO_DIFFERENCE.has(word) && !UNDERSTOOD[kind]?.includes(word)));
  const same = JSON.stringify([kind, required, [...more].sort()]);

  return { name, searches, anyBrand: Boolean(from(food?.anyBrand)), requiredWords: need, negativeKeywords: not, fine: [...own], category: from(food?.group) || GROUPS[kind] || 'pantry', kind, same };
}

// The same few hundred names come by thousands of times while a plan is made
const KNOWN_TERMS = new Map(), MOST_KNOWN = 4000;
/** The same as workOutTerms(), which is only done once for a name. Nobody changes what's in it. */
function termsFor(ingredient) {
  const said = String(ingredient ?? '');
  if (!KNOWN_TERMS.has(said)) {
    if (KNOWN_TERMS.size >= MOST_KNOWN) KNOWN_TERMS.clear();
    KNOWN_TERMS.set(said, Object.freeze(workOutTerms(ingredient)));
  }
  return KNOWN_TERMS.get(said);
}

// ============================================================================
// 3. FOR A PLAN
// ============================================================================

// Nobody shops for these
const NOT_BOUGHT = /^(?:(?:tap|cold|warm|hot|boiling|filtered|iced|plain|ice) )*(?:water|ice(?: cubes?)?)$/i;

/** True for tap water and ice: in the recipe, but not on the shopping list. */
const isFromTheTap = (ingredient) => NOT_BOUGHT.test(String(ingredient || '').trim().replace(/_/g, ' '));

// These only say how it's sold, and shops leave them off the label
const NOT_ON_LABELS = /\b(?:canned|cooked|air popped|and|with)\b/g;

/**
 * Adds to each food what the price search needs.
 * @param {object[]} ingredients - [{ originalIngredient, requested_total_g, ... }]
 * @param {string} store
 */
function addSearchTerms(ingredients, store) {
  return ingredients.map((item) => {
    const { name, searches, anyBrand, requiredWords, negativeKeywords, fine, category, kind } = termsFor(item.originalIngredient);
    const loose = looseSearch(item.originalIngredient, store);
    // The shop's own name goes first. Search ranks brands above products, so "greek yoghurt" alone finds the New South
    // Wales Yoghurt Co's mango one. Without it comes next, for what the shop doesn't make itself: whey, margarine, passata.
    const [first, second = first] = searches;
    return {
      ...item,
      _cleanName: name.replace(NOT_ON_LABELS, ' ').replace(/\s+/g, ' ').trim() || name,
      _kind: kind,
      _fine: fine,
      _searches: searches, // for utils/shop-places.js. The three below are for the searches without categories.
      category,
      allowedCategories: [category],
      looseQuery: loose,
      tightQuery: `${store} ${first}`,
      normalQuery: second === first ? first : anyBrand ? second : `${store} ${second}`, // the shop's own brand hasn't got everything
      wideQuery: second === first ? null : first,
      requiredWords,
      negativeKeywords,
      targetSize: null, // what fits is decided by how much the plan needs: see chooseProduct
      totalGramsRequired: item.requested_total_g,
    };
  });
}

module.exports = { tidyName, termsFor, addSearchTerms, isFromTheTap };
