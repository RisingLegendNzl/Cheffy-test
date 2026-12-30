/**
 * utils/food-needs.js
 * ====================
 * What someone doesn't eat: their diet, their allergies, and foods they'd rather not have, from the setup form.
 *
 * The AI is told, but nothing depends on it listening. A food is judged by its name before it's looked for, and a product by its
 * label before it's bought. Some foods can go either way, like sausages and stock: only the label of the product says so.
 *
 * It can't be a guarantee. Labels change and shops leave things out, so the app says to read the pack as well.
 */

'use strict';

const words = (text) => `(?<![a-z])(?:${text.replace(/\s*\n\s*/g, '')})(?![a-z])`;
const any = (...lists) => new RegExp(lists.map(words).join('|'), 'i');

// Made without it, whatever else the name says
const FROM_PLANTS = 'vegan|vegetarian|veggie|plant[- ]based|meat[- ]free|meatless|mock|meat alternative';

/**
 * has: foods that always have it. not: names that only sound like it. can: it's up to the brand. label: how a label says it.
 * say: what the app calls it. tell: what the AI hears, with the foods it's easily forgotten in.
 */
const KINDS = {
  meat: {
    say: 'meat',
    has: any(`beef|steaks?|sirloin|rump|porterhouse|scotch fillet|eye fillet|brisket|veal|lamb|mutton|pork|bacon|hams?|salami|chorizo|prosciutto|pancetta|pastrami|pepperoni|sausages?|frankfurts?|kransky|mince|meat ?balls?|rissoles?
      |chicken|poultry|turkey|duck|goose|quail|kangaroo|venison|goat|rabbit|offal|livers?|kidneys?|jerky|biltong|lard|tallow|dripping|suet|gelatine?|bone broth|p[aâ]t[eé]|schnitzels?|spare ribs?|short ribs?|collagen`),
    not: any(`${FROM_PLANTS}|soy|tofu|tempeh|cauliflower|mushrooms?|lentil|jackfruit|kidney beans?|goat(?:'?s)? (?:cheese|milk|yogh?urt|feta|curd)|(?:quail|duck|turkey|goose) eggs?|fruit mince|chicken salt|(?:chicken|beef)[- ]style|steak (?:seasoning|sauce|spice|rub)|duck sauce|beefsteak tomato(?:es)?`),
    can: any('stock|broth|bouillon|gravy|soup|refried beans|pasta sauce|dumplings?|marshmallows?|jelly|gummies|nuggets|baked beans'),
    label: any('beef|pork|chicken|lamb|bacon|ham|turkey|duck|veal|gelatine?|animal fat|lard|tallow|collagen|meat|(?<!non[- ])animal rennet|calf rennet'),
  },
  fish: {
    say: 'fish', tell: 'fish (so no fish sauce, Worcestershire sauce or anchovies)',
    has: any(`fish|salmon|tuna|barramundi|basa|bassa|cod|hoki|snapper|sardines?|pilchards?|mackerel|trout|whiting|flathead|hake|ling|tilapia|bream|kingfish|gurnard|tarakihi|trevally|haddock|herrings?|swordfish|sea bass|monkfish|dory|warehou|kahawai|hapuka|groper|lemonfish|whitebait|orange roughy|moki|shark
      |anchov(?:y|ies)|worcestershire|caviar|roe|bonito|dashi|surimi|seafood(?: mix| marinara)?|marinara mix|taramasalata|kippers?`),
    not: any(`${FROM_PLANTS}|fishless`),
    can: any('caesar dressing|kimchi|tapenade|puttanesca|thai (?:\\w+ )?curry paste|tom yum(?: paste)?|laksa(?: paste)?|omega[- ]3 (?:oil|spread|eggs?|milk)'),
    label: any('fish|anchov(?:y|ies)|tuna|salmon|sardines?|bonito'),
  },
  shellfish: {
    say: 'shellfish', tell: 'shellfish (so no prawns, crab, mussels, squid, oyster sauce or shrimp paste)',
    has: any('prawns?|shrimps?|crabs?|lobsters?|crayfish|marron|yabb(?:y|ies)|scampi|mussels?|oysters?|scallops?|clams?|pipis?|cockles?|squid|calamari|octopus|cuttlefish|abalone|paua|kina|tuatuas?|toheroa|seafood(?: mix| marinara)?|marinara mix|krill|shellfish|xo sauce|belacan'),
    not: any(`${FROM_PLANTS}|oyster mushrooms?|(?:king )?oyster (?:blade|cut)|crab ?apples?`),
    can: any('kimchi|sambal|thai (?:\\w+ )?curry paste|tom yum(?: paste)?|laksa(?: paste)?|nasi goreng(?: paste)?|surimi|seafood sticks?'),
    label: any('shellfish|crustacea(?:ns?)?|molluscs?|prawns?|shrimps?|crabs?|oysters?|squid|mussels?'),
  },
  milk: {
    say: 'milk', tell: 'milk (so no cheese, butter, cream, yoghurt, whey, pesto or milk chocolate)',
    has: any(`milk|buttermilk|cheeses?|cheddar|colby|tasty|parmesan|pecorino|grana padano|mozzarella|ricotta|feta|fetta|halloumi|haloumi|bocconcini|burrata|brie|camembert|gouda|edam|gruy[eè]re|provolone|swiss|paneer|mascarpone|quark|labneh
      |butter|ghee|cream|cr[eè]me fra[iî]che|yogh?urts?|skyr|kefir|custard|whey|casein|ice ?cream|gelato|tzatziki|pesto|alfredo|b[eé]chamel|raita|dulce de leche|hot chocolate|milo|protein powder|brioche`),
    not: any(`${FROM_PLANTS}|dairy[- ]free|milk[- ]free|coconut|almond|soya?|oat|rice|cashew|macadamia|hazelnut|hemp|pea|pea protein|nut|peanut|sunflower seed|cocoa|cacao|shea|apple|butter ?(?:beans?|lettuce|nut)|cream of tartar|creamed corn|butterfly|ice[- ]?cream cones?`),
    can: any('margarine|spread|dark chocolate|chocolate|cooking chocolate|bread|naan|sausages?|stock|gravy|muesli bars?|granola|crackers?|biscuits?|pastry|crumbed|soup|salami|falafel|dip|seasoning|curry paste|muffins?|wraps?|hummus|protein bars?'),
    label: any('milk|dairy|lactose|whey|casein(?:ate)?|butter|cream|cheese|ghee|yogh?urt'),
    labelNot: any('coconut milk|coconut cream|soy milk|almond milk|oat milk|rice milk|cocoa butter|cream of tartar|peanut butter|shea butter|lactic acid'),
  },
  egg: {
    say: 'egg', tell: 'egg (so no mayonnaise, aioli or egg noodles)',
    has: any('eggs?|egg (?:whites?|yolks?)|mayo(?:nnaise)?|aioli|meringues?|hollandaise|custard|frittata|omelettes?|quiche|brioche|tartare? sauce|pavlova|sponge fingers'),
    not: any(`${FROM_PLANTS}|egg[- ]free|eggless|egg replacer`),
    can: any('fresh pasta|pasta|gnocchi|noodles|ramen|crumbed|schnitzels?|caesar dressing|burger buns?|muffins?|pancake mix|fritters?|falafel|nougat|ice ?cream|meat ?balls?|rissoles?|veggie burgers?|fishcakes?'),
    label: any('eggs?|albumen'),
  },
  gluten: {
    say: 'gluten', tell: 'gluten and wheat (so no bread, pasta, noodles, couscous, oats, barley, breadcrumbs, or soy, teriyaki and hoisin sauce, except gluten free ones)',
    has: any(`wheat|breads?|bread ?crumbs|panko|toast|sourdough|rolls?|buns?|bagels?|baguettes?|ciabatta|focaccia|brioche|croissants?|crumpets?|muffins?|pitas?|naan|roti|flat ?breads?|wraps?|tortillas?|pasta|spaghetti|penne|fettuccine|linguine|macaroni|fusilli
      |rigatoni|spirals|farfalle|risoni|orzo|tagliatelle|lasagne(?: sheets)?|ravioli|tortellini|gnocchi|noodles?|ramen|udon|hokkien|couscous|bulg[uh]+r|burghul|semolina|freekeh|farro|spelt|barley|rye|triticale|malt|malt vinegar|seitan|flour|crackers?
      |crisp ?breads?|weet[- ]?bix|muesli|granola|oats?|oatmeal|porridge|oat bran|wheat ?germ|cereals?|biscuits?|cookies?|cakes?|pastry|filo|pies?|soy sauce|kecap manis|teriyaki(?: sauce)?|hoisin(?: sauce)?|beer|vegemite|marmite|crumbed|schnitzels?|fish fingers?|nuggets`),
    not: any(`gluten[- ]free|(?:corn|rice|buckwheat|quinoa|almond|coconut|chickpea|besan|tapioca|potato|lentil|konjac|glass|mung ?bean|pea|pulse|cassava|arrowroot|maize|soy|lupin|banana|zucchini|kelp|sweet potato|lettuce) (?:flour|pasta|noodles?|spaghetti|penne|fusilli|spirals|tortillas?|wraps?|breads?|cakes?|crackers?|thins?|bran|cereal|chips|crumbs)
      |rice paper|rice vermicelli|shirataki(?: noodles?)?|corn ?flour|egg ?rolls? wrapper|oat ?milk`),
    can: any(`sausages?|stock|broth|bouillon|gravy|curry (?:paste|powder)|(?:oyster|bbq|barbecue|worcestershire|sweet chilli|tomato|black bean|fish|pasta|stir[- ]fry|satay|hot|steak) sauce|ketchup|salami|hams?|chorizo|falafel|burgers?|patt(?:y|ies)|meat ?balls?|rissoles?|baked beans|chocolate
      |seasoning|spice mix|taco|miso|mustard|soups?|protein bars?|protein powder|ice ?cream|soba(?: noodles)?|rice crackers?|dukkah|corn ?flour|chips|fries|dressing|mayonnaise|tempeh|vinegar|dumplings?|oat ?milk`),
    label: any('gluten|wheat|barley|rye|oats?|spelt|triticale|malt'),
    labelNot: any('gluten[- ]free|no gluten|buckwheat'),
  },
  peanut: {
    say: 'peanuts',
    has: any('peanuts?|peanut butter|satay(?: sauce)?|ground ?nuts?|beer nuts|mixed nuts|trail mix'),
    not: any('peanut[- ]free|nut[- ]free'),
    can: any('muesli|granola|(?:muesli|nut|protein) bars?|chocolate|massaman|curry paste|dukkah|nuts?|nut butter|hoisin|cereal'),
    label: any('peanuts?|groundnuts?'),
  },
  treenut: {
    say: 'tree nuts', tell: 'tree nuts (so no almonds, cashews, walnuts, pine nuts, almond milk or pesto)',
    has: any('almonds?|cashews?|walnuts?|pecans?|pistachios?|hazelnuts?|macadamias?|brazil nuts?|pine ?nuts?|tree ?nuts?|nuts?|marzipan|praline|nutella|frangipane|dukkah|trail mix|pesto|gianduja'),
    not: any('nut[- ]free|water chestnuts?|tiger nuts?|beer nuts|ground nuts?|soy nuts'),
    can: any('muesli|granola|(?:muesli|protein) bars?|chocolate|curry paste|cereal|plant[- ]based cheese|vegan cheese|halva'),
    label: any('tree ?nuts?|almonds?|cashews?|walnuts?|pecans?|pistachios?|hazelnuts?|macadamias?|brazil nuts?|pine ?nuts?'),
  },
  soy: {
    say: 'soy', tell: 'soy (so no tofu, tempeh, edamame, miso, tamari or soy sauce)',
    has: any('soya?|soya? ?beans?|tofu|tempeh|edamame|miso|natto|tamari|teriyaki(?: sauce)?|hoisin(?: sauce)?|kecap manis|textured vegetable protein|tvp|yuba|black bean sauce'),
    not: any('soya?[- ]free'),
    can: any('breads?|chocolate|margarine|spread|mayonnaise|sausages?|noodles|ramen|stock|gravy|protein (?:powder|bars?)|burgers?|patt(?:y|ies)|vegan \\w+|plant[- ]based \\w+|oyster sauce|worcestershire|crackers?|seasoning|cooking spray|wraps?|nuggets|crumbed'),
    label: any('soya?|soya? ?beans?|soya? lecithin'),
  },
  sesame: {
    say: 'sesame', tell: 'sesame (so no tahini, hummus or sesame oil)',
    has: any('sesame|tahini|hummus|hommus|houmous|halva|halwa|za\'?atar|dukkah|furikake|gomashio|baba ?gh?anoush|everything bagel(?: seasoning)?'),
    not: any('sesame[- ]free'),
    can: any('breads?|rolls?|buns?|bagels?|crackers?|crisp ?breads?|granola|muesli(?: bars?)?|falafel|flat ?breads?|sushi|noodles|burgers?'),
    label: any('sesame'),
  },
  lupin: {
    say: 'lupin',
    has: any('lupins?|lupin \\w+'),
    can: any('low carb \\w+|high protein (?:breads?|pasta|wraps?)|gluten[- ]free \\w+'),
    label: any('lupins?'),
  },
  honey: { say: 'honey', has: any('honey|honeycomb'), not: any('vegan|honey ?dew'), label: any('honey') },
};
const ALLERGIES = ['gluten', 'milk', 'egg', 'peanut', 'treenut', 'soy', 'sesame', 'fish', 'shellfish', 'lupin'];
const DIETS = {
  vegetarian: { say: 'vegetarian: no meat, poultry, fish or seafood, and nothing made from them, such as chicken stock, fish sauce and gelatine', not: ['meat', 'fish', 'shellfish'] },
  pescatarian: { say: 'pescatarian: fish and seafood are fine, but no meat or poultry, and nothing made from them, such as chicken stock and gelatine', not: ['meat'] },
  vegan: { say: 'vegan: nothing from animals, so no meat, fish, eggs, milk, cheese, butter, yoghurt or honey', not: ['meat', 'fish', 'shellfish', 'milk', 'egg', 'honey'] },
};

// "Nuts" and "seafood" are more than one food. The rest is looked for as it's written.
const GROUPS = [
  [/^(?:dairy|dairy products?|lactose|milk)$/, ['milk']], [/^(?:gluten|wheat)$/, ['gluten']], [/^eggs?$/, ['egg']], [/^nuts?$/, ['treenut', 'peanut']], [/^tree ?nuts?$/, ['treenut']], [/^peanuts?$/, ['peanut']],
  [/^(?:soya?|soya? ?beans?)$/, ['soy']], [/^sesame(?: seeds?)?$/, ['sesame']], [/^sea ?food$/, ['fish', 'shellfish']], [/^fish$/, ['fish']], [/^shell ?fish$/, ['shellfish']], [/^meats?$/, ['meat']], [/^honey$/, ['honey']],
];
const ALSO = [
  [/^pork$/, any('pork|bacon|hams?|prosciutto|pancetta|chorizo|salami|pepperoni|spare ribs?')], [/^red meat$/, any('beef|steaks?|sirloin|rump|veal|lamb|mutton|pork|bacon|hams?|kangaroo|venison|goat|mince')],
  [/^(?:alcohol|wine)$/, any('wine|beer|sherry|brandy|rum|vodka|whisky|mirin|marsala|liqueur|shaoxing')], [/^(?:chill?i(?:es|s)?|spicy(?: food)?)$/, any('chill?i(?:es|s)?|jalape[nñ]os?|sriracha|cayenne|harissa|sambal|gochujang|hot sauce|tabasco')],
  [/^onions?$/, any('onions?|shallots?|leeks?|spring onions?')], [/^(?:coriander|cilantro)$/, any('coriander|cilantro')], [/^capsicums?$/, any('capsicums?|bell peppers?')],
  [/^(?:kumaras?|sweet potato(?:es)?)$/, any('kumaras?|sweet potato(?:es)?')], [/^(?:courgettes?|zucchinis?)$/, any('courgettes?|zucchinis?')], // the same thing in New Zealand
];
const MOST_AVOIDED = 12;

/** "mushrooms" and "mushroom", as whole words. "Potato" isn't sweet potato. */
function asWritten(text) {
  const stem = text.replace(/[^a-z' -]/g, '').trim().replace(/ies$/, 'y').replace(/(?<=o|sh|ch|x)es$/, '').replace(/([^s])s$/, '$1');
  if (stem.length < 3) return null;
  const pattern = /y$/.test(stem) ? `${stem.slice(0, -1)}(?:y|ies)` : /(?:o|sh|ch|x)$/.test(stem) ? `${stem}(?:es|s)?` : `${stem}s?`;
  return new RegExp(`${stem === 'potato' ? '(?<!sweet )' : ''}(?<![a-z])${pattern}(?![a-z])`, 'i');
}

const NOTHING = Object.freeze({ diet: '', allergies: [], avoid: [], kinds: [], any: false });

/**
 * The needs in a setup form.
 * @param {object} [form] - formData: diet ('vegetarian', 'pescatarian' or 'vegan'), allergies (from ALLERGIES), avoid (free text)
 * @returns {{ diet: string, allergies: string[], avoid: { said: string, pattern: RegExp }[], kinds: { id: string, why: string }[], any: boolean }}
 *   kinds: what's ruled out altogether. why: 'allergy', 'diet' or 'avoid'
 */
function needsIn(form) {
  const diet = Object.hasOwn(DIETS, form?.diet) ? form.diet : '', allergies = ALLERGIES.filter((id) => Array.isArray(form?.allergies) && form.allergies.includes(id));
  const kinds = new Map(allergies.map((id) => [id, 'allergy'])), avoid = [];
  if (diet) DIETS[diet].not.forEach((id) => { if (!kinds.has(id)) kinds.set(id, 'diet'); });
  for (const said of String(typeof form?.avoid === 'string' ? form.avoid : '').toLowerCase().split(/[,;.\n/&]|\band\b|\bor\b/).map((text) => text.replace(/^\s*(?:no|any|all|fresh)\s+/, '').trim()).filter(Boolean).slice(0, MOST_AVOIDED)) {
    const group = GROUPS.find(([pattern]) => pattern.test(said))?.[1], pattern = ALSO.find(([one]) => one.test(said))?.[1] || asWritten(said);
    if (group) group.forEach((id) => { if (!kinds.has(id)) kinds.set(id, 'avoid'); });
    else if (pattern) avoid.push({ said, pattern });
  }
  if (kinds.size === 0 && avoid.length === 0) return NOTHING;
  return { diet, allergies, avoid, kinds: [...kinds].map(([id, why]) => ({ id, why })), any: true };
}

const plain = (name) => String(name || '').replace(/_/g, ' ');
/** True when a food always has something in it. */
const has = (name, id) => KINDS[id].has.test(plain(name)) && !KINDS[id].not?.test(plain(name));

/** Why a food can't be used: { id, say, why }, or null when its name says nothing against it. */
function notAllowed(name, needs) {
  if (!needs.any) return null;
  const kind = needs.kinds.find(({ id }) => has(name, id));
  if (kind) return { ...kind, say: KINDS[kind.id].say };
  const one = needs.avoid.find(({ pattern }) => pattern.test(plain(name)));
  return one ? { id: one.said, say: one.said, why: 'avoid' } : null;
}

/** What a food may have in it, depending on the brand: ['gluten']. Only its label can say. */
const unsure = (name, needs) => needs.kinds.filter(({ id }) => KINDS[id].can?.test(plain(name)) && !KINDS[id].not?.test(plain(name)) && !has(name, id)).map(({ id }) => id);

/** Why a product can't be used by its label: { id, say, why }, or null. Also null without a label: see unsure(). */
function labelProblem(label, needs) {
  if (!label || !needs.any) return null;
  const said = (label.contains || []).join(', '), parts = String(label.ingredients || '').split(/[,;:()[\]]/);
  const says = (id) => {
    const { label: own, labelNot } = KINDS[id], isIt = (text) => own.test(text) && !labelNot?.test(text) && !KINDS[id].not?.test(text);
    // What it says it contains is the pack's own list of allergens. Meat and honey aren't on that. For gluten the list has the
    // last word: glucose syrup from wheat has none left in it.
    if (ALLERGIES.includes(id) && said && (own.test(said) || id === 'gluten')) return own.test(said);
    return parts.some(isIt);
  };
  const kind = needs.kinds.find(({ id }) => says(id));
  if (kind) return { ...kind, say: KINDS[kind.id].say };
  const one = needs.avoid.find(({ pattern }) => parts.some((text) => pattern.test(text)));
  return one ? { id: one.said, say: one.said, why: 'avoid' } : null;
}

/** The allergies a label says there can be traces of. */
const tracesOn = (label, needs) => needs.allergies.filter((id) => (label?.mayContain || []).some((text) => KINDS[id].label.test(text)));

/** Whether a label says what's in the product at all. */
const saysWhatsIn = (label) => Boolean(label && (label.ingredients || label.contains?.length > 0 || label.mayContain?.length > 0));

/**
 * Whether someone can have a product.
 * @param {{ name: string, food?: string }} product - food: what the plan calls it
 * @param {object|null|undefined} label - As far as it's known
 * @returns {{ problem: { say: string, why: string }|null, traces: string[], open: string[] }} problem: what's in it that they
 *   can't have. traces: what they're allergic to and there can be a little of. open: what may be in it, and nothing says it isn't.
 */
function checkProduct({ name = '', food = '' }, label, needs) {
  if (!needs.any) return { problem: null, traces: [], open: [] };
  const problem = notAllowed(name, needs) || labelProblem(label, needs);
  return {
    problem: problem && { say: problem.say, why: problem.why },
    traces: tracesOn(label, needs).map((id) => KINDS[id].say),
    open: problem || saysWhatsIn(label) ? [] : unsure(`${name} ${food}`, needs).map((id) => KINDS[id].say),
  };
}

/** The needs in words for the AI. '' when there are none. */
function describeNeeds(needs) {
  if (!needs.any) return '';
  const only = (why) => needs.kinds.filter((kind) => kind.why === why).map(({ id }) => KINDS[id]);
  const allergies = only('allergy').map(({ say, tell }) => tell || say), avoided = [...only('avoid').map(({ say }) => say), ...needs.avoid.map(({ said }) => said)];
  return [
    needs.diet && `They're ${DIETS[needs.diet].say}.`,
    allergies.length > 0 && `They're allergic to ${allergies.join('; ')}. Nothing with that in it, not even a little in a sauce, a stock or a spice mix.`,
    avoided.length > 0 && `They don't eat ${avoided.join(', ')}.`,
  ].filter(Boolean).join(' ');
}

/** True for meat, poultry, fish and seafood themselves, not for what's made from them. */
const isFlesh = (name) => ['meat', 'fish', 'shellfish'].some((id) => has(name, id)) && !/\b(?:stock|broth|sauce|gravy|gelatine?|lard|tallow|dripping|suet|paste|powder|cubes?)\b/i.test(plain(name));

module.exports = { needsIn, notAllowed, unsure, labelProblem, tracesOn, checkProduct, describeNeeds, isFlesh, ALLERGIES };
