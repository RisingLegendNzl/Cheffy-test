// web/src/prep/food.js
// Which drawing in /public/food goes with an ingredient, and which three foods to show in a meal's tray.

// Checked from the top, so the more exact names come first.
const RULES = [
  // Things named after a food they are not
  [/\b(water|tea|soda|cola|kombucha|bamboo shoots)\b/, null],
  [/\bvinegar\b|\b(soy|soya|fish|oyster|hoisin|worcestershire|teriyaki|bbq|barbecue|ponzu|kecap|sweet and sour|black bean) sauce|\b(tamari|teriyaki|shoyu|balsamic|worcestershire|coconut aminos|liquid aminos|vegemite|marmite)\b/, 'soy-sauce'],
  [/\b(stock|broth|bouillon|dashi|mirin|sake|wine|cider)\b/, 'stock'],
  [/protein powder|\bwhey\b|\bcasein\b|\bwp[ic]\b|\bcollagen\b|(pea|soy|rice|hemp|plant) protein|protein isolate|mass gainer/, 'protein-powder'],
  [/protein (bar|ball|bite)|muesli bar/, 'oats'],
  [/^(?!.*\boil\b).*(\b(pumpkin|sunflower|sesame|chia|hemp|poppy|flax|mixed) ?seeds?\b|\b(chia|lsa|linseed|flaxseeds?|pepitas?)\b)/, 'seeds'],
  [/\bchoc(olate)?\b/, 'spices'],
  [/\b(rice|corn) (cakes?|crackers?|thins?)\b|\bflour tortillas?\b|vita.?weat/, 'bread'],
  [/\b(egg|rice|hokkien|singapore) noodles?\b/, 'noodles'],
  [/\b(almond|coconut|oat|rice|hazelnut) (flour|meal)\b/, 'flour'],
  [/\b(minced|crushed|chopped) (garlic|ginger)\b|\b(garlic|ginger)\b.*\b(minced|crushed|chopped)\b/, 'garlic'],
  [/(peanut|almond|cashew|nut|seed) (butter|spread)|\btahini\b|\bnutella\b/, 'peanut-butter'],
  [/\b(oil|ghee|dripping|lard|tallow|suet)\b|(duck|goose|chicken|beef) fat\b|cooking spray|oil spray/, 'oil'],
  [/cream cheese|sour cream|cr[eè]me fra[iî]che|ice cream|\b(yogh?urt|yoghourt|skyr|quark|labneh|mascarpone|gelato|custard)\b(?! powder)/, 'yogurt'],
  [/\b(milk|kefir|buttermilk)\b(?! (powder|chocolate|bread))|coconut (milk|cream)|(cooking|thickened|heavy|pouring|light|double|whipping) cream|\bevaporated\b|protein shake/, 'milk'],
  [/(milk|cocoa|cacao|baking|custard|garlic|onion|chilli|chili|curry|mustard|espresso|coffee) powder|\bspices?\b|seasoning|\brub\b|garam masala|\b(cumin|paprika|turmeric|cinnamon|nutmeg|cardamom|cayenne|oregano|za.?atar|dukkah|sumac|allspice|five spice|peppercorns?|cocoa|cacao|coffee|yeast)\b|vanilla (extract|essence|bean)|^((sea|table|rock|kosher|himalayan|pink) )*salt\b|\bsalt$|(black|white|ground|cracked) pepper|(chilli|chili|red pepper) flakes|bay lea(f|ves)|brown sugar|coconut sugar|dried (mixed )?(herbs?|thyme|basil|rosemary|parsley|dill)|ground (coriander|ginger|cloves?|fennel|mustard)/, 'spices'],
  [/\b(honey|maple|syrup|agave|jam|marmalade|golden syrup|molasses)\b/, 'honey'],
  [/passata|marinara|napoletana|\bsalsa\b|\bketchup\b|tomato (sauce|soup|puree)|(tinned|canned|crushed|diced|chopped|peeled) tomato|tomatoes? (tinned|canned|crushed|chopped)|pasta sauce|pizza sauce|bolognese sauce|\bbolognese\b/, 'passata'],
  [/(curry|tomato|miso|chilli|chili|harissa|tikka|tandoori|laksa|garlic|ginger|chipotle) paste|\b(miso|harissa|sriracha|gochujang|sambal|chipotle|relish|chutney|pesto)\b|(chilli|chili|hot|sweet chilli|enchilada|satay|peri.?peri) sauce/, 'curry-paste'],
  [/\b(hummus|hommus|mustard|mayo|mayonnaise|aioli|dressing|tzatziki|dip)\b/, 'peanut-butter'],
  [/(peanut|cashew|almond|walnut|pecan|macadamia|pistachio|hazelnut|brazil)s?\b/, m => ({ cashew: 'cashews', walnut: 'walnuts', pecan: 'walnuts', macadamia: 'cashews', peanut: 'cashews' })[m[1]] || 'almonds'],
  [/\b(mixed )?nuts\b|trail mix/, 'almonds'],

  // Meat, fish and other protein
  [/\b(chicken|turkey|pork)\b.*\b(mince|minced|ground)\b|\bground (chicken|turkey|pork)\b/, 'turkey-mince'],
  [/\bmince\b|\bground (beef|lamb|meat|kangaroo|venison|veal)\b|\b(rissoles?|burger patt(y|ies)|meatballs?|beef patt(y|ies))\b/, 'mince'],
  [/\b(bacon|pancetta|prosciutto|ham|salami|chorizo|pastrami|speck|jerky|pepperoni)\b/, 'bacon'],
  [/\b(salmon|trout|ocean trout)\b/, 'salmon'],
  [/\b(tuna|sardines?|mackerel|anchov(y|ies)|kipper)\b/, 'tuna'],
  [/\b(prawns?|shrimps?|crab|lobster|scallops?|mussels?|calamari|squid|octopus|seafood|marinara mix|oysters?)\b/, 'prawns'],
  [/\b(fish|cod|snapper|barramundi|basa|hoki|tilapia|flathead|whiting|dory|haddock|halibut|ling|gurnard|tarakihi|kingfish|monkfish|bream|sole|pollock|trevally)\b/, 'white-fish'],
  [/\b(chicken|turkey|poultry|duck|quail|rabbit)\b/, 'chicken'],
  [/\b(pork|sausages?|bratwurst|frankfurt|hot dog)\b/, 'pork'],
  [/\b(beef|steak|lamb|veal|kangaroo|venison|goat|rump|sirloin|scotch fillet|eye fillet|porterhouse|brisket|roast|liver)\b/, 'steak'],
  [/\btofu\b|\bpaneer\b|\bhall?oumi\b/, 'tofu'],
  [/\b(tempeh|seitan)\b/, 'tempeh'],
  [/\bedamame\b|\bsoy ?beans?\b/, 'edamame'],
  [/\beggs?\b(?! ?plant)|egg whites?/, 'eggs'],

  // Dairy
  [/cottage cheese|\bricotta\b/, 'cottage-cheese'],
    [/\b(feta|fetta|goat.?s? cheese|blue cheese|brie|camembert)\b/, 'feta'],
  [/\b(mozzarella|bocconcini|burrata|provolone)\b/, 'mozzarella'],
  [/\b(parmesan|parmigiano|pecorino|romano|grana)\b/, 'parmesan'],
  [/\b(cheddar|cheese|gouda|edam|swiss|colby|tasty|gruyere|monterey)\b/, 'cheddar'],
  [/\b(butter|margarine)\b(?!nut| ?beans?| lettuce)/, 'butter'],

  // Grains and pulses
  [/\b(oats?|oatmeal|porridge|muesli|granola|bran|weet.?bix|cereal|cornflakes)\b/, 'oats'],
  [/\b(noodles?|ramen|udon|soba|vermicelli|pad thai)\b/, 'noodles'],
  [/\b(pasta|spaghetti|penne|fusilli|macaroni|fettuccine|linguine|lasagne|lasagna|orzo|risoni|rigatoni|farfalle|ravioli|gnocchi|tortellini|tagliatelle|spirals)\b/, 'pasta'],
  [/\bcauliflower rice\b/, 'cauliflower'],
  [/\b(brown|wild|black|red) rice\b/, 'brown-rice'],
  [/\brice\b(?! (paper|cakes?|crackers?|vinegar|flour))|\barborio\b/, 'rice'],
  [/\b(quinoa|couscous|bulgh?ur|freekeh|farro|barley|millet|buckwheat|polenta|semolina|amaranth)\b/, 'quinoa'],
  [/bread ?crumbs?|\bpanko\b|\bcrumbs\b/, 'breadcrumbs'],
  [/\bflour\b|\bsugar\b(?! snap)|\b(corn ?starch|corn ?flour|starch|tapioca|sweetener|stevia|erythritol|creatine|maltodextrin|gelatine?|baking soda|bicarb)\b/, 'flour'],
  [/\b(bread|toast|bun|buns|rolls?|baguette|sourdough|bagels?|wraps?|tortillas?|pita|naan|roti|focaccia|ciabatta|muffins?|crumpets?|flatbreads?|crackers?|crispbreads?|rice cakes?|taco shells?|pizza base|brioche|croissants?|pastry|filo|pancakes?)\b/, 'bread'],
  [/\blentils?\b|\bdhal\b|\bdal\b|split peas?/, 'lentils'],
  [/\b(chick ?peas?|garbanzo|cannellini|butter ?beans?|white beans?|navy beans?|lima beans?|four bean|mixed beans|falafels?)\b/, 'chickpeas'],
  [/\b(green|french|runner|string) beans?\b|\b(snow|sugar snap|snap|snap) peas?\b|\bsnow ?peas?\b/, 'green-beans'],
  [/\b(black|kidney|pinto|baked|borlotti|refried|red) ?beans?\b|\bbeans\b/, 'black-beans'],
  [/\b(corn|sweetcorn|popcorn|baby corn)\b/, 'corn'],
  [/\bpeas?\b/, 'edamame'],

  // Vegetables
  [/sweet potato(es)?|\bkumara\b|\byams?\b/, 'sweet-potato'],
  [/\bpotato(es)?\b|\bchips\b|hash browns?|\bparsnips?\b|\bturnips?\b|\bswede\b/, 'potato'],
  [/\b(broccoli|broccolini)\b/, 'broccoli'],
  [/\bcauliflower\b/, 'cauliflower'],
  [/\b(spinach|kale|silver ?beet|chard|rocket|arugula|watercress|baby greens|basil|parsley|coriander|cilantro|mint|dill|thyme|rosemary|sage|tarragon|herbs?|mixed greens)\b/, 'spinach'],
  [/\b(lettuce|cos|romaine|iceberg|salad|mesclun|leaves|leafy greens)\b/, 'lettuce'],
  [/\b(cabbage|coleslaw|slaw|brussels? sprouts?|bok ?choy|pak ?cho[iy]|wombok|sauerkraut|kimchi|bean sprouts?)\b/, 'cabbage'],
  [/\b(pumpkin|butternut|squash|carrots? and pumpkin)\b/, 'pumpkin'],
  [/\b(carrots?|beetroots?|beets?|radish(es)?)\b/, 'carrot'],
  [/\btomato(es)?\b/, 'tomato'],
  [/\b(cucumbers?|gherkins?|pickles?)\b/, 'cucumber'],
  [/\b(zucchinis?|courgettes?)\b/, 'zucchini'],
  [/\b(capsicums?|bell peppers?|peppers?|chill?i(es)?|jalape[nñ]os?)\b/, 'capsicum'],
  [/\b(egg ?plants?|aubergines?)\b/, 'eggplant'],
  [/\b(mushrooms?|shiitake|portobello)\b/, 'mushroom'],
  [/\b(spring|green) onions?\b|\bscallions?\b|\bchives?\b|\bleeks?\b/, 'spring-onion'],
  [/\b(red|spanish) onions?\b/, 'red-onion'],
  [/\b(onions?|shallots?|eschalots?|fennel)\b/, 'onion'],
  [/\b(garlic|ginger)\b/, 'garlic'],
  [/\bcelery\b/, 'celery'],
  [/\basparagus\b/, 'asparagus'],
  [/\b(nori|seaweed|wakame|kelp)\b/, 'nori'],
  [/\bolives?\b|\bcapers?\b/, 'grapes'],
  [/\b(stir.?fry|mixed|frozen|steamed|roast(ed)?) (veg|vegetables?|veggies)\b|\bvegetables?\b/, 'broccoli'],

  // Fruit
  [/\bbananas?\b|\bplantains?\b/, 'banana'],
  [/\bapples?\b|\bapple ?sauce\b|\bpeach(es)?\b|\bnectarines?\b|\bplums?\b|\bapricots?\b/, 'apple'],
  [/\bpears?\b/, 'pear'],
  [/\b(oranges?|mandarins?|clementines?|tangerines?|grapefruit)\b/, 'orange'],
  [/\b(lemons?|limes?)\b/, 'lemon'],
  [/\b(strawberr(y|ies)|raspberr(y|ies)|cherr(y|ies)|cranberr(y|ies)|pomegranate)\b/, 'strawberries'],
  [/\b(blueberr(y|ies)|blackberr(y|ies)|berr(y|ies)|acai|currants?)\b/, 'blueberries'],
  [/\b(grapes?|raisins?|sultanas?|dates?|prunes?|figs?)\b/, 'grapes'],
  [/\bkiwi( ?fruit)?s?\b/, 'kiwi'],
  [/\b(mango(es)?|pineapples?|papaya|paw ?paw|passion ?fruit)\b/, 'mango'],
  [/\b(watermelon|melon|rock ?melon|honeydew|cantaloupe)\b/, 'watermelon'],
  [/\b(avocados?|guacamole)\b/, 'avocado'],
  [/\b(seeds?|chia|flax(seed)?|linseed|sesame|pepitas?|quinoa flakes|coconut|poppy)\b/, 'seeds'],
  [/\bcream\b/, 'milk'],
  [/\bjuice\b/, 'orange'],
  [/\bsauce\b|\bmarinade\b/, 'soy-sauce'],
  [/\bcurry\b/, 'spices'],
];

const cache = new Map();

/** The drawing for an ingredient ("extra virgin olive oil" → "oil"), or null when there isn't one. */
export function foodFor(name) {
  const text = String(name || '').toLowerCase().replace(/[_-]+/g, ' ').replace(/[(),]/g, ' ').replace(/\s+/g, ' ').trim();
  if (!text) return null;
  if (cache.has(text)) return cache.get(text);
  let found = null;
  for (const [pattern, drawing] of RULES) {
    const match = pattern.exec(text);
    if (!match) continue;
    found = typeof drawing === 'function' ? drawing(match) : drawing;
    break;
  }
  cache.set(text, found);
  return found;
}

export const foodSrc = (drawing) => `/food/${drawing}.svg`;

/** The name of an ingredient in a plan, whichever shape it arrives in. */
export const itemName = (item) => (typeof item === 'string' ? item : item?.key || item?.name || item?.ingredient || item?.originalIngredient || '');

/** Its amount in the plan, in g or ml. */
export const itemAmount = (item) => Number(item?.qty_value ?? item?.qty ?? item?.quantity ?? 0) || 0;

// Used in small amounts, so never what a meal looks like
const SMALL_PARTS = new Set(['oil', 'spices', 'stock', 'soy-sauce', 'garlic', 'flour', 'lemon', 'honey', 'curry-paste', 'butter', 'seeds']);

/**
 * Up to three drawings for a meal's tray, the main food first.
 * Foods in the meal's name come in the order it names them, then the heavier ones.
 */
export function trayFor(meal) {
  const title = String(meal?.name || '').toLowerCase();
  const seen = new Set(), foods = [];
  for (const item of meal?.items || []) {
    const name = itemName(item), drawing = foodFor(name);
    if (!drawing || seen.has(drawing)) continue;
    seen.add(drawing);
    const places = name.toLowerCase().split(/[\s_]+/).filter((word) => word.length > 3 && !/^(protein|powder|whole|fresh|light|lean|mixed|with)$/.test(word)).map((word) => title.indexOf(word.replace(/e?s$/, ''))).filter((at) => at >= 0);
    const small = SMALL_PARTS.has(drawing);
    foods.push({ drawing, small, rank: (small ? -1000 : 0) + (places.length ? 900 - Math.min(...places, 300) : Math.min(itemAmount(item), 500)) });
  }
  foods.sort((a, b) => b.rank - a.rank);
  const main = foods.filter((f) => !f.small);
  return (main.length ? main : foods).slice(0, 3).map((f) => f.drawing);
}

// Words that describe the pack or the cut, dropped where there's only room for a short name
const EXTRA_WORDS = /\b(fresh|raw|dry|dried|cooked|uncooked|skinless|boneless|trimmed|free range|organic|extra virgin|reduced fat|low fat|fat free|no added salt|salt reduced|unsalted|salted|large|medium|small|whole ?meal|plain|natural|baby|sliced|diced|chopped|grated|shredded|minced|ripe|fillets?|florets?|cloves?|breast|canned|tinned|frozen|lean)\b/gi;

/** A short label for the rail under a tub: "Skinless chicken breast" → "Chicken". */
export function shortName(name, max = 13) {
  const full = String(name || '').replace(/[_-]+/g, ' ').replace(/\s*\(.*?\)\s*/g, ' ').replace(/\s+/g, ' ').trim();
  const tidy = (s) => { const t = s.replace(/\s+/g, ' ').trim(); return t.charAt(0).toUpperCase() + t.slice(1).toLowerCase(); };
  if (full.length <= max) return tidy(full);
  const cut = full.replace(EXTRA_WORDS, ' ').replace(/\s+/g, ' ').trim();
  return tidy(cut.length >= 3 ? cut : full);
}
