// web/src/prep/dishKind.js
// What a meal is (toast, a smoothie, an omelette, a salad…) and how each of its ingredients looks in it.
// The name decides first, because that's what the meal is called. The ingredients decide where the name doesn't say.
import { foodFor, itemName } from './food.js';
import { ART } from './dishArt.js';

/* ── Ingredients ── */

// More exact than the drawings on the shelves: red kidney beans aren't black, and a bag of mixed berries has three kinds.
// Checked from the top. What isn't here gets the look of its shelf drawing.
const LOOKS = [
  [/\b(coconut water|sparkling water|water)\b|\b(sugar|sweetener|stevia|vanilla|baking (soda|powder)|gelatine?|milk powder|fish sauce|vinegar|ginger)\b(?! snap)/, 'water'],
  [/\bchoc\w*\b.*\b(protein|whey|casein)\b|\b(protein|whey|casein)\b.*\bchoc/, 'choc-powder'],
  [/nutella|(choc\w*|hazelnut) spread/, 'choc-spread'],
  [/\b(cocoa|cacao)\b/, 'cocoa'], [/\b(coffee|espresso)\b/, 'coffee'], [/\bchoc(olate)?\b(?! milk)/, 'chocolate'],
  [/\b(cinnamon|nutmeg|mixed spice)\b/, 'cinnamon'],

  // Sauces and pastes
  [/\bgreen\b.*\bcurry|\bcurry\b.*\bgreen\b/, 'green-curry'],
  [/\b(yellow|korma|massaman|madras|mild|japanese|katsu|keens?)\b.*\bcurry|\bcurry\b.*\b(yellow|powder|leaves|roux)\b|\bkorma\b/, 'yellow-curry'],
  [/\b(curry|laksa|tikka|tandoori|masala|harissa|rogan|vindaloo|tom yum|gochujang)\b.*\b(paste|sauce)|butter chicken|simmer sauce|^gochujang|^harissa/, 'red-curry'],
  [/\bmiso\b/, 'miso'], [/\bkimchi\b/, 'kimchi'], [/\bpesto\b/, 'pesto'], [/\bsatay\b|\btahini\b/, 'tahini'],
  [/\b(salsa|relish|chutney)\b/, 'salsa'],
  [/passata|marinara|napoletana|bolognese|(tomato|pasta|pizza|enchilada) (paste|sauce|puree|soup)|(tinned|canned|crushed|diced|chopped|peeled) tomato|tomatoes? (tinned|canned|crushed)/, 'passata'],
  [/ketchup|sriracha|sambal|(chilli|chili|hot|peri.?peri|buffalo|taco) sauce/, 'chilli-sauce'],
  [/\b(teriyaki|hoisin|oyster sauce|black bean sauce|stir.?fry sauce|bbq|barbecue|kecap)\b/, 'teriyaki'], [/\bgravy\b/, 'gravy'],
  [/\b(alfredo|carbonara|bechamel|white sauce)\b/, 'cream'],
  [/\b(ranch|caesar|mayo|mayonnaise|aioli|mustard)\b/, 'mayo'], [/\b(dressing|vinaigrette)\b/, 'oil'], [/\bh(u|o)mm?us\b/, 'hummus'], [/\btzatziki\b/, 'yogurt'],
  [/\b(jam|marmalade|conserve)\b/, 'jam'], [/\b(maple|golden syrup|molasses?|treacle)\b/, 'maple'], [/\bguacamole\b/, 'avocado'],
  [/coconut (milk|cream)/, 'coconut-milk'], [/\bcoconut\b(?! (oil|sugar|yogh?urt|flour|aminos))/, 'coconut'],
  [/(thickened|cooking|pouring|double|heavy|light|whipping) cream\b(?! cheese)/, 'cream'], [/\b(lemon|lime)\b/, (text) => (/lime/.test(text) ? 'lime' : 'lemon')], [/\bjuice\b/, 'juice'], [/\bhalf and half\b/, 'milk'],

  // Fruit
  [/^(?=.*\bberr(y|ies)\b)(?!.*(straw|blue|rasp|black|cran|goji))/, ['strawberries', 'blueberries', 'raspberries']],
  [/raspberr/, 'raspberries'], [/blackberr|boysenberr|acai/, 'blackberries'], [/\bcherr(y|ies)\b(?! tom)/, 'cherries'],
  [/\b(sultanas?|raisins?|currants?|cranberr(y|ies)|prunes?|dried (mixed )?fruit|goji)\b/, 'sultanas'], [/\b(dates?|figs?)\b/, 'dates'],
  [/\bfruit salad|(mixed|fresh) fruit\b/, ['strawberries', 'kiwi', 'orange', 'grapes']],
  [/\b(peach(es)?|nectarines?|apricots?|plums?)\b/, 'peach'], [/\bpineapple\b/, 'pineapple'],

  // Beans and vegetables
  [/\bbaked beans?\b/, 'baked-beans'], [/\b(four|mixed|three|5|3|4) beans?\b/, ['kidney-beans', 'chickpeas', 'white-beans']], [/\b(kidney|red|pinto|borlotti) beans?\b/, 'kidney-beans'],
  [/\b(cannellini|white|butter|navy|lima|haricot) ?beans?\b/, 'white-beans'], [/\b(fava|broad) beans?\b/, 'edamame'], [/\bfalafels?\b/, 'falafel'], [/\bred lentils?|split peas?|\bdh?all?\b/, 'red-lentils'],
  [/stir.?fr(y|ied).*\bveg|\bveg\w*.*stir.?fr(y|ied)|asian (veg|greens)/, ['broccoli', 'carrot', 'red-capsicum', 'snow-peas']],
  [/\b(roast(ed|ing)?|grilled|mediterranean)\b.*\bveg/, ['capsicum', 'zucchini', 'red-onion']],
  [/\b(vegetables?|veggies?|veg)\b(?! (oil|stock|broth))/, ['peas', 'corn', 'carrot']],
  [/\b(snow|sugar snap|snap|mange.?tout) ?peas?\b|\bsnowpeas?\b|\bmange.?tout\b/, 'snow-peas'], [/\b(green |garden |frozen |baby )*peas?\b(?! protein)/, 'peas'],
  [/\b(bean|mung|alfalfa) ?sprouts?\b/, 'sprouts'], [/\b(red|purple) cabbage\b/, 'red-cabbage'], [/\b(bok ?choy|pak ?cho[iy]|choy sum|gai lan)\b/, 'bok-choy'],
  [/\b(beetroots?|beets?)\b/, 'beetroot'], [/\bradish/, 'radish'], [/\b(olives?|capers?)\b(?! oil)/, 'olives'], [/\b(gherkins?|pickles?|dill cucumber)\b/, 'gherkin'], [/\bleeks?\b/, 'leek'],
  [/\b(kale|silver ?beet|chard|cavolo)\b/, 'kale'], [/\b(rocket|arugula|watercress)\b/, 'rocket'],
  [/\b(basil|parsley|coriander|cilantro|mint|dill|thyme|rosemary|sage|tarragon|herbs?)\b(?!.*(ground|dried))/, 'herbs'],
  [/\b(jalape[nñ]os?|(red |green |fresh |birds? ?eye )?chill?i(es)?)\b(?! (powder|flakes|con))/, 'chilli'],
  [/\bred\b.*\b(capsicum|pepper)\b(?! flakes)/, 'red-capsicum'], [/\b(yellow|orange)\b.*\b(capsicum|pepper)\b/, 'yellow-capsicum'], [/\bgreen\b.*\b(capsicum|pepper)\b/, 'green-capsicum'],

  // Meat, egg, cheese and nuts
  [/\begg ?whites?\b/, 'egg-white'],
  [/\b(sliced|shaved|deli|smoked)\b.*\b(turkey|chicken)\b|\bturkey\b(?!.*(mince|ground|burger|patt))/, 'turkey'], [/\b(ham|prosciutto|pastrami)\b/, 'ham'],
  [/\b(salami|pepperoni|chorizo)\b/, 'salami'], [/\b(sausages?|bratwurst|frankfurts?|kransky|hot ?dogs?)\b/, 'sausage'], [/\bmeat ?balls?\b/, 'meatballs'], [/\blamb\b(?!.*mince)/, 'lamb'], [/\b(duck|goose)\b(?!.*(egg|fat))/, 'chicken'],
  [/\bhall?oumi\b/, 'halloumi'], [/\b(cream cheese|mascarpone|labneh)\b/, 'cream-cheese'], [/\bmixed nuts\b|\btrail mix\b/, ['almonds', 'cashews', 'walnuts']], [/\bpeanuts?\b(?! (butter|spread|oil))/, 'peanuts'], [/\bpistachios?\b/, 'pistachios'],
  [/\b(pepitas?|pumpkin seeds?|sunflower seeds?)\b/, 'pumpkin-seeds'], [/\bsesame seeds?\b/, 'sesame'],

  // Grains, noodles and bread
  [/\bquinoa flakes\b/, 'oat-flakes'], [/\b(granola|muesli|cornflakes|cereal|weet.?bix|bran flakes|clusters?)\b(?! bar)/, 'granola'], [/\b(couscous|bulgh?ur|polenta|semolina)\b/, 'couscous'],
  [/\bcauliflower rice\b/, 'rice'], [/\b(rice (noodles?|vermicelli|sticks?)|vermicelli|pad thai|glass noodles?)\b/, 'rice-noodles'], [/\bsoba\b|(whole ?(meal|wheat|grain)|buckwheat)( \w+)? noodles?/, 'soba'],
  [/\b(spaghetti|linguine|fettuccine|tagliatelle|angel hair|pappardelle)\b/, 'spaghetti'], [/\bgnocchi\b/, 'gnocchi'],
  [/\b(rice|corn) (cakes?|thins?)\b/, 'rice-cake'], [/\b(corn|tortilla|nacho) chips?\b|\bdoritos\b/, 'chips'], [/\b(crackers?|crispbreads?|vita.?weats?|cruskits?|ryvitas?)\b/, 'crackers'],
  [/\b(whole ?(meal|wheat|grain)|multigrain|brown|spinach)\b.*\b(wraps?|tortillas?)\b/, 'wholemeal-tortilla'], [/\btaco shells?\b|\bcorn tortillas?\b/, 'taco-shell'], [/\b(wraps?|tortillas?|mountain bread)\b/, 'tortilla'],
  [/\bpitt?as?\b/, 'pita'], [/\b(naan|roti|chapatti?|paratha|flat ?breads?|pizza bases?|lebanese bread|turkish bread)\b/, 'naan'], [/\b(pancakes?|pikelets?|waffles?)\b/, 'pancakes'],
  [/\bbagels?\b/, 'bagel'], [/\b(crumpets?|(english|breakfast) muffins?)\b/, 'crumpet'], [/\b(buns?|brioche|(bread|dinner|burger|crusty|wholemeal|white) rolls?|croissants?)\b/, 'bun'],
  [/\b(sourdough|ciabatta|baguette|focaccia)\b/, 'sourdough'], [/\b(rye|pumpernickel)\b/, 'rye'], [/\b(whole ?(meal|wheat|grain)|multigrain|grain|soy.?linseed|brown)\b.*\b(bread|toast)\b/, 'wholemeal'],
];
const SAME_AS = { 'curry-paste': 'red-curry', spices: 'spice', 'chicken-breast': 'chicken' };

const known = new Map();

/** How an ingredient looks on a plate: names from dishArt.js, usually one ("rolled oats" → ["oats"]). */
export function looksOf(name) {
  const text = String(name || '').toLowerCase().replace(/[_-]+/g, ' ').replace(/[(),]/g, ' ').replace(/\s+/g, ' ').trim();
  if (known.has(text)) return known.get(text);
  const rule = LOOKS.find(([pattern]) => pattern.test(text));
  let look = rule ? (typeof rule[1] === 'function' ? rule[1](text) : rule[1]) : foodFor(text);
  if (typeof look === 'string') look = [SAME_AS[look] || look];
  look = (look || []).filter((key) => ART[key]);
  known.set(text, look);
  return look;
}

/** Weight in g, and how many when it's counted: "2 eggs", "3 slices". */
function sizeOf(item) {
  const qty = Number(item?.qty_value ?? item?.qty ?? item?.quantity ?? 0) || 0, unit = String(item?.qty_unit ?? item?.unit ?? '').toLowerCase();
  const counted = qty > 0 && qty <= 12 && !/^(g|ml|kg|l|grams?|tbsp|tsp|cups?)$/.test(unit);
  if (/^(kg|l)$/.test(unit)) return { grams: qty * 1000, count: 0 };
  return { grams: Number(item?.amount) || (counted ? qty * 50 : qty), count: counted ? Math.max(1, Math.round(qty)) : 0 };
}

/** A meal's ingredients as they look, the same one only once: [{ key, grams, count, …its entry in ART }] */
export function foodsOf(meal) {
  const foods = new Map();
  for (const item of meal?.items?.length ? meal.items : meal?.ingredients || []) {
    if (!item) continue;
    const looks = looksOf(itemName(item)), { grams, count } = sizeOf(item);
    for (const key of looks) {
      const had = foods.get(key);
      if (had) { had.grams += grams / looks.length; had.count += count; } else foods.set(key, { ...ART[key], key, grams: grams / looks.length, count });
    }
  }
  return [...foods.values()];
}

/* ── Kinds of dish ── */

const KINDS = [
  ['pancakes', /\b(pan ?cakes?|hot ?cakes?|pikelets?|waffles?|french toast|cr[eê]pes?|fritters?|hash browns?|r[oö]sti)\b/g],
  ['smoothieBowl', /\b(smoothie|a[cç]a[ií]) bowls?\b/g],
  ['grainBowl', /\b(burrito|taco|burger|sushi|poke|buddha|nourish|kebab|souvlaki|gyros?|fajita|grain) bowls?\b|\bpoke\b|\bbibimbap\b/g],
  ['smoothie', /\b(smoothies?|(milk|thick|protein)?[ -]?shakes?|frapp[eé]s?|lassi|iced (coffee|latte|chocolate)|juice)\b/g],
  ['skewers', /\b(skewers?|satay sticks?|kebab sticks?|yakitori)\b/g],
  ['stuffed', /\b(stuffed|jacket|loaded|baked) (sweet )?(potato(es)?|capsicums?|peppers?|zucchinis?|egg ?plants?|kumara)\b/g],
  ['rolls', /\b(rice paper rolls?|summer rolls?|spring rolls?|vietnamese rolls?)\b/g],
  ['sushi', /\b(sushi|nori rolls?|maki|onigiri)\b/g],
  ['bites', /\b(protein|bliss|energy|power|oat|date|peanut butter|snack) (balls?|bites?)\b/g],
  ['bars', /\b(bars?|brownies?|flapjacks?|banana (bread|loaf))\b/g],
  ['muffins', /\b(?<!english )(?<!breakfast )(muffins?|cup ?cakes?)\b/g],
  ['nachos', /\bnachos\b/g],
  ['pizza', /\b(pizzas?|pizzettas?|flat ?breads?)\b/g],
  ['burger', /\b(burgers?|sliders?)\b/g],
  ['tacos', /\b(tacos?|tostadas?)\b/g],
  ['wrap', /\b(wraps?|burritos?|fajitas?|quesadillas?|kebabs?|souvlaki|gyros?|yiros|twisters?)\b/g],
  ['pocket', /\bpitt?as?( pockets?)?\b/g],
  ['sandwich', /\b(toasted sandwich(es)?|open sandwich|sandwich(es)?|toasties?|sangas?|panini|blt|jaffles?|subs?|melts?|(bread|crusty|salad) rolls?)\b/g],
  ['toast', /\b(toasts?|bruschetta|crostini|crumpets?|(rice|corn) ?(cakes?|thins?)|crispbreads?|(english|breakfast) muffins?|bagels?|sourdough|soldiers)\b/g],
  ['omelette', /\b(omm?elett?e?s?|omlett?e?s?)\b/g],
  ['frittata', /\b(frittatas?|quiches?|egg (bake|slice|muffins?))\b/g],
  ['shakshuka', /\b(shakshu[kc]a|baked eggs?)\b/g],
  ['scramble', /\bscrambled?\b/g],
  ['noodleSoup', /\b(laksas?|ramen|pho|tom yum|(noodles?|udon|miso) soup)\b/g],
  ['soup', /\b(soups?|chowders?|broths?|bisques?|minestrone|gazpacho)\b/g],
  ['stew', /\b(stews?|chill?i con carne|(beef|bean|turkey|lentil|vegetarian|chicken) chill?i|dh?all?s?|goulash|gumbo|stroganoff|hot ?pots?|tagines?|braised?)\b/g],
  ['riceDish', /\b((egg )?fried rice|nasi goreng|biryani|pilaf|pilau|risotto|paella|jambalaya|kedgeree|congee|egg rice)\b/g],
  ['stirfry', /\b(stir[ -]?fr(y|ies|ied)|chow mein|lo mein|pad thai|pad see ew|mee goreng|teppanyaki|skillet)\b/g],
  ['salad', /\b(salads?|slaw|coleslaw|tabbouleh|tabouli|fattoush|caprese|ni[cç]oise)\b/g],
  ['bake', /\b((pasta|potato|fish|tuna|chicken|veggie|vegetable|bean) (pie|bake)|bakes?|casseroles?|gratin|lasagn[ea]|moussaka|(shepherd|cottage)\S* pie|enchiladas?|cannelloni|crumble|cobbler|mac(aroni)? (and|&|n) cheese)\b/g],
  ['traybake', /\b(tray ?bakes?|sheet[ -]?pan|one[ -]pan|roast (veg\w*|dinner))\b/g],
  ['pasta', /\b(pasta|spaghetti|bolognese|spag bol|carbonara|linguine|fettuccine|penne|rigatoni|fusilli|alfredo|gnocchi|ravioli|tortellini|macaroni|orzo|risoni)\b/g],
  ['curry', /\b(curry|curries|kormas?|vindaloo|tikka|masala|butter chicken|rogan josh|rendang)\b/g],
  ['layers', /\b(parfaits?|chia puddings?|overnight oats|trifles?|(fruit|yogh?urt|breakfast|berry) (cups?|pots?|jars?))\b/g],
  ['oats', /\b(oat ?meal|porridge|oats?|bircher|muesli|granola|cereal|weet.?bix)\b/g],
  ['noodles', /\b(noodles?|udon|soba)\b/g],
];
const HOLDERS = new Set(['sandwich', 'wrap', 'toast', 'pocket', 'burger', 'tacos', 'pizza', 'rolls']);
const COMES_WITH = /\b(with|w\/|topped|served|alongside|plus|over|(and|&) (?=(a |green |garden |side )*salad))\b| \+ /;

/** The kind a name gives away, or null: "Egg Salad on Toast" is toast, "Omelette with Toast" an omelette. */
export function kindInName(name) {
  const text = String(name || '').toLowerCase().replace(/[’`]/g, "'");
  let found = [];
  for (const [kind, pattern] of KINDS) for (const m of text.matchAll(pattern)) found.push({ kind, from: m.index, to: m.index + m[0].length });
  // "Noodle soup" is one thing, not noodles and a soup
  found = found.filter((a, i) => !found.some((b, j) => i !== j && b.from <= a.from && b.to >= a.to && (b.to - b.from > a.to - a.from || j < i)));
  found.sort((a, b) => a.from - b.from);
  if (!found.length) return null;
  const side = COMES_WITH.exec(text);
  const main = side ? found.filter((f) => f.from < side.index) : found;
  if (main.length) found = main;
  else if (side.index > 0) found = found.filter((f) => f.kind !== 'salad' && f.kind !== 'soup'); // "Pork Chops with Slaw" is a plate
  if (!found.length) return null;
  const first = found[0], last = found[found.length - 1];
  if (first === last) return first.kind;
  const between = text.slice(first.to, last.from);
  if (/\band\b|&|,/.test(between) && !(first.kind === 'salad' && HOLDERS.has(last.kind))) return first.kind;
  return last.kind;
}

const has = (foods, ...keys) => foods.some((f) => keys.includes(f.key));
const grams = (foods, test) => foods.filter(test).reduce((sum, f) => sum + f.grams, 0);
const CREAMY = ['yogurt', 'cottage-cheese'], WHOLE_GRAIN = ['rice', 'brown-rice', 'quinoa', 'couscous'];
const isNoodle = (f) => Boolean(f.strands && !f.pasta);
const isMeat = (f) => Boolean(f.main || ['turkey', 'ham', 'bacon', 'mince', 'turkey-mince', 'meatballs', 'sausage', 'tuna', 'prawns', 'tofu', 'tempeh', 'eggs', 'egg-white', 'halloumi', 'falafel', 'salami'].includes(f.key));

/** The kind that fits the ingredients, for names like "Bananas and rolled oats" or "Power Bowl". */
function kindFromFoods(foods, text) {
  const bread = foods.filter((f) => f.is === 'bread'), meat = foods.some(isMeat), wet = grams(foods, (f) => f.key === 'coconut-milk' || f.key === 'cream');
  const oats = grams(foods, (f) => f.key === 'oats'), creamy = grams(foods, (f) => CREAMY.includes(f.key)), milk = grams(foods, (f) => f.key === 'milk');
  const curry = foods.some((f) => f.curry), grain = foods.some((f) => WHOLE_GRAIN.includes(f.key));
  const sweet = !meat && foods.some((f) => f.fruit || f.key === 'honey' || f.key === 'peanut-butter');

  if (foods.some(isNoodle)) return curry || wet >= 80 || foods.some((f) => f.broth && f.grams >= 150) ? 'noodleSoup' : 'stirfry';
  if (foods.some((f) => f.pasta)) return 'pasta';
  if (oats >= 60 && oats * 2 >= creamy) return 'oats';
  if (creamy >= 60 && !meat && !curry && !bread.length && creamy >= grams(foods, (f) => WHOLE_GRAIN.includes(f.key))) return 'yogurt';
  if (has(foods, 'granola') && !meat && (milk || !creamy)) return 'oats';
  if (curry || (wet >= 40 && grain && meat)) return 'curry';
  if (bread.length) {
    const shape = bread[0].shape;
    if (shape === 'chips') return 'nachos';
    if (bread[0].pocket) return 'pocket';
    if (bread[0].soft) return 'wrap';
    if (['puffed', 'cracker', 'ring'].includes(shape) || bread[0].key === 'crumpet') return 'toast';
    if (shape !== 'naan' && !(grain || has(foods, 'potato', 'sweet-potato'))) {
      if (/\bsandwich/.test(text)) return 'sandwich';
      if (/\btoast/.test(text) || has(foods, 'eggs', 'egg-white', 'avocado', 'baked-beans', 'chickpeas') || sweet) return 'toast';
      return meat ? 'sandwich' : 'toast';
    }
  }
  const pieces = foods.filter((f) => f.r && !f.is);
  if (grain) return /\bbowl/.test(text) || pieces.length >= 3 || !foods.some((f) => f.main) ? 'grainBowl' : 'plate';
  const leaves = grams(foods, (f) => f.leafy);
  if (leaves >= 40 && !has(foods, 'potato', 'sweet-potato') && pieces.length >= 3) return 'salad';
  if (/\b(bowl|pot|cup)\b/.test(text) && pieces.length >= 2 && !foods.some((f) => f.main)) return 'salad';
  if (milk >= 150 && sweet) return 'smoothie';
  return 'plate';
}

const EGG_WORDS = [['curds', /scrambl/], ['half-egg', /(hard|soft|medium)[ -]?boil|boil(ed)? (the )?eggs?|egg salad|jammy|devilled/], ['eggs', /bibimbap|nasi goreng|fried egg|poach|sunny|fry (the |an? )?eggs?/]];
const EGG_IN = { sandwich: 'half-egg', salad: 'half-egg', grainBowl: 'half-egg', noodleSoup: 'half-egg', curry: 'half-egg', soup: 'half-egg', stew: 'half-egg', stirfry: 'curds', wrap: 'curds', pocket: 'half-egg', tacos: 'curds', scramble: 'curds', riceDish: 'curds', sushi: 'curds' };

const COOKED = new Set(['soup', 'stew', 'curry', 'shakshuka', 'bake', 'pasta', 'noodleSoup', 'riceDish', 'nachos', 'tacos']);

/** What a meal looks like: { kind, foods, name } */
export function readMeal(meal) {
  const name = String(meal?.name || ''), foods = foodsOf(meal);
  const told = `${name} ${meal?.description || ''} ${(meal?.instructions || []).join(' ')}`.toLowerCase();
  let kind = kindInName(name);
  // "Noodles" can be fried or in a broth, and an "oat bowl" can be mostly yoghurt
  if (kind === 'noodles') kind = kindFromFoods(foods, name.toLowerCase());
  if (kind === 'noodles' || (kind === 'curry' && foods.some(isNoodle))) kind = 'noodleSoup';
  if (kind === 'oats' && foods.length) {
    const oats = grams(foods, (f) => f.key === 'oats'), creamy = grams(foods, (f) => CREAMY.includes(f.key)), milk = grams(foods, (f) => f.key === 'milk');
    if (creamy >= 40 && oats * 2 < creamy && milk < creamy) kind = 'yogurt';
    else if (!has(foods, 'oats', 'granola')) kind = kindFromFoods(foods, told);
  }
  if (kind === 'layers' && !has(foods, 'yogurt', 'cottage-cheese', 'oats', 'chia', 'seeds', 'cream')) kind = kindFromFoods(foods, name.toLowerCase());
  if (!kind) kind = kindFromFoods(foods, told);

  const lower = name.toLowerCase();
  const style = (EGG_WORDS.find(([, words]) => words.test(lower)) || EGG_WORDS.find(([, words]) => words.test(told)) || [EGG_IN[kind] || 'eggs'])[0];
  const eggs = foods.findIndex((f) => f.key === 'eggs');
  if (eggs >= 0) {
    const count = foods[eggs].count || Math.max(1, Math.round(foods[eggs].grams / 50));
    // As many eggs as the meal has: two eggs are four halves
    foods[eggs] = { ...ART[style], key: style, grams: foods[eggs].grams, count, most: { eggs: count, 'half-egg': count * 2 }[style] };
  }

  if (/carbonara/.test(lower)) foods.splice(0, foods.length, ...foods.filter((f) => f.key !== style)); // it's in the sauce

  // The foods the name mentions come first, then the heavier ones
  const words = new Set(lower.split(/[^a-z]+/).map((w) => w.replace(/(ies|y|e?s)$/, '')).filter((w) => w.length > 2));
  const isNamed = (f) => f.key.split('-').some((part) => words.has(part.replace(/(ies|y|e?s)$/, '')));
  foods.forEach((f) => { f.named = isNamed(f); });
  foods.sort((a, b) => Number(b.named) - Number(a.named) || b.grams - a.grams);
  // Onion cooked into a sauce can't be seen, unless the meal is about it
  const shown = COOKED.has(kind) ? foods.filter((f) => f.named || !['onion', 'garlic'].includes(f.key)) : foods;
  return { kind, foods: shown, name };
}
