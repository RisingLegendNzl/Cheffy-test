/**
 * utils/flavour-styles.js
 * ========================
 * Which flavours a plan goes for. An AI that gets the same question gives about the same dishes every time, so each plan gets a few
 * kitchens to cook from, drawn at random: other ones than last time, and on a small budget ones that share their jars. What someone
 * asks for goes before that. The names of the dishes they had lately go along too, so those aren't made again.
 *
 * What makes a dish Greek or Thai is a handful of things: a fat, something sour, something salty or deep, aromatics and spices. The
 * same chicken and rice can be five dishes that way, for a few dollars in jars that last for weeks. That idea and most of the
 * table come from the Nutrition Coach skill (azanko/nutrition-coach-skill, MIT), for what shops here sell.
 */

'use strict';

const { needsIn, notAllowed } = require('./food-needs');
const { withoutClaims, withoutPrivate } = require('./claims');
const { wantedIn, notWantedIn } = require('./asked-for');

// jars: what it can't do without. more: what makes it better, the most useful first. pattern: when they ask for this kitchen.
// dishes: when they only name something from it
const STYLES = [
  { id: 'italian', name: 'Italian', jars: ['garlic', 'dried oregano', 'chilli flakes', 'tomato paste'], more: ['parmesan', 'lemon', 'balsamic vinegar', 'fresh basil', 'capers'], pattern: /\bitalian?\b|\bitaly\b|tuscan|sicilian|roman-style|mediterranean/i, dishes: /risotto|bolognese|lasagne|parmigiana|carbonara|gnocchi|puttanesca|minestrone|cacciatore/i },
  { id: 'greek', name: 'Greek', jars: ['garlic', 'lemon', 'dried oregano'], more: ['feta', 'greek yoghurt', 'kalamata olives', 'red wine vinegar', 'fresh dill'], pattern: /\bgreek\b(?! yogh?urt)|\bgreece\b|mediterranean/i, dishes: /souvlaki|gyros|moussaka|tzatziki|spanakopita/i },
  { id: 'lebanese', name: 'Lebanese', jars: ['garlic', 'lemon', 'ground cumin', 'ground coriander'], more: ['tahini', 'parsley', 'greek yoghurt', 'fresh mint', 'sumac'], pattern: /leban|middle[- ]eastern|levant|mediterranean/i, dishes: /shawarma|falafel|fattoush|tabb?ouleh|kofta|hummus/i },
  { id: 'turkish', name: 'Turkish', jars: ['garlic', 'lemon', 'ground cumin', 'sweet paprika'], more: ['greek yoghurt', 'tomato paste', 'chilli flakes', 'fresh mint', 'parsley'], pattern: /\bturkish\b/i, dishes: /\bkebabs?\b|pide\b|menemen|cilbir/i },
  { id: 'moroccan', name: 'Moroccan', jars: ['garlic', 'ground cumin', 'ground cinnamon', 'smoked paprika'], more: ['lemon', 'ground ginger', 'fresh coriander', 'dried apricots', 'harissa'], pattern: /morocc|north african|tunisian/i, dishes: /tagine|couscous royale|harira|shakshuka/i },
  { id: 'indian', name: 'Indian', jars: ['garlic', 'fresh ginger', 'ground cumin', 'ground turmeric', 'garam masala'], more: ['tomato paste', 'greek yoghurt', 'fresh coriander', 'light coconut milk', 'lemon'], pattern: /\bindian?\b|punjabi|goan|sri lankan|nepal/i, dishes: /masala|tandoori|biryani|\bdh?al\b|korma|butter chicken|tikka|vindaloo|\bsaag\b|rogan josh/i },
  { id: 'thai', name: 'Thai', jars: ['garlic', 'lime', 'fish sauce', 'chilli flakes'], more: ['red curry paste', 'light coconut milk', 'fresh coriander', 'fresh ginger', 'brown sugar'], pattern: /\bthai(?:land)?\b/i, dishes: /pad (?:thai|kra ?pao|see ew)|tom (?:yum|kha)|green curry|red curry|larb|satay/i },
  { id: 'vietnamese', name: 'Vietnamese', jars: ['garlic', 'lime', 'fish sauce', 'chilli flakes'], more: ['fresh mint', 'fresh coriander', 'rice vinegar', 'brown sugar', 'peanuts'], pattern: /vietnam/i, dishes: /\bph[oở]\b|banh mi|bun cha|rice paper roll/i },
  { id: 'chinese', name: 'Chinese', jars: ['garlic', 'fresh ginger', 'soy sauce', 'sesame oil'], more: ['spring onions', 'oyster sauce', 'rice vinegar', 'five spice', 'chilli flakes'], pattern: /\bchin(?:a|ese)\b|cantonese|sichuan|szechuan/i, dishes: /stir[- ]?fr(?:y|ied|ies)|fried rice|kung pao|chow mein|dumpling|mapo/i },
  { id: 'japanese', name: 'Japanese', jars: ['soy sauce', 'fresh ginger', 'rice vinegar', 'honey'], more: ['miso paste', 'sesame seeds', 'spring onions', 'sesame oil', 'nori'], pattern: /japan|\banime\b/i, dishes: /ramen|teriyaki|donburi|onigiri|sushi|katsu|bento|udon|soba|okonomiyaki/i },
  { id: 'korean', name: 'Korean', jars: ['garlic', 'soy sauce', 'gochujang', 'sesame oil'], more: ['spring onions', 'rice vinegar', 'sesame seeds', 'honey', 'kimchi'], pattern: /\bkorean?\b/i, dishes: /bibimbap|bulgogi|kimchi|tteok/i },
  { id: 'malaysian', name: 'Malaysian and Indonesian', jars: ['garlic', 'fresh ginger', 'soy sauce', 'lime'], more: ['peanut butter', 'light coconut milk', 'curry powder', 'chilli flakes', 'brown sugar'], pattern: /malaysia|indonesia|singapore|\bbali(?:nese)?\b|nyonya/i, dishes: /laksa|nasi goreng|rendang|gado gado|mee goreng/i },
  { id: 'mexican', name: 'Mexican', jars: ['garlic', 'lime', 'ground cumin', 'smoked paprika'], more: ['chilli flakes', 'fresh coriander', 'dried oregano', 'tomato paste', 'cocoa powder'], pattern: /mexic|tex[- ]?mex/i, dishes: /\btacos?\b|burrito|enchilada|fajita|quesadilla|chilli con carne|carnitas/i },
  { id: 'spanish', name: 'Spanish', jars: ['garlic', 'smoked paprika', 'red wine vinegar'], more: ['parsley', 'tomato paste', 'lemon', 'almonds', 'green olives'], pattern: /spain|spanish|mediterranean|basque|catalan/i, dishes: /paella|tapas|gazpacho|patatas bravas|romesco/i },
  { id: 'french', name: 'French bistro', jars: ['garlic', 'dijon mustard', 'dried thyme', 'chicken stock'], more: ['white wine vinegar', 'parsley', 'cooking cream', 'butter', 'lemon'], pattern: /\bfrench\b(?! toast)|\bfrance\b|proven[cç]al|bistro/i, dishes: /ratatouille|ni[cç]oise|bourguignon|cassoulet|coq au vin/i },
  { id: 'comfort', name: 'British and Australian comfort food', jars: ['garlic', 'worcestershire sauce', 'dried thyme', 'beef stock'], more: ['wholegrain mustard', 'tomato paste', 'parsley', 'butter', 'horseradish'], pattern: /comfort food|\bbritish\b|\benglish\b(?! muffin| spinach)|\birish\b|pub (?:food|classics)|\bcosy\b|\bcozy\b/i, dishes: /shepherd'?s pie|cottage pie|\bstews?\b|sunday roast|bangers|casserole/i },
  { id: 'southern', name: 'American South', jars: ['garlic', 'smoked paprika', 'dried thyme', 'cayenne pepper'], more: ['apple cider vinegar', 'honey', 'lemon', 'spring onions', 'dijon mustard'], pattern: /cajun|creole|\bsoul food\b|southern (?:us|american|style)|american south|\bbbq\b|barbecue/i, dishes: /jambalaya|gumbo|pulled pork|blackened|slaw/i },
  { id: 'cafe', name: 'Modern Australian cafe', jars: ['garlic', 'lemon', 'wholegrain mustard', 'honey'], more: ['fresh dill', 'capers', 'parmesan', 'chilli flakes', 'dukkah'], pattern: /modern australian|\bcafe\b|\bcafé\b|\bbrunch\b/i, dishes: /grain bowl|nourish bowl/i },
];

// What does the same job for someone who can't have it. The first that they can
const OR_ELSE = { 'fish sauce': ['soy sauce', 'tamari'], 'soy sauce': ['tamari'], 'oyster sauce': ['hoisin sauce'], 'worcestershire sauce': ['soy sauce', 'tamari', 'balsamic vinegar'], 'chicken stock': ['vegetable stock'], 'beef stock': ['vegetable stock'], honey: ['maple syrup'], 'greek yoghurt': ['light coconut milk'], butter: [], 'cooking cream': ['light coconut milk'], parmesan: ['pine nuts'], feta: ['green olives'], 'dijon mustard': ['white wine vinegar'], 'wholegrain mustard': ['white wine vinegar'] };

const BREAKFASTS = {
  simple: ['eggs on toast with something savoury and a sprinkle of herbs or spice', 'warm porridge with a spice, and fruit that\'s cooked with it', 'oats soaked overnight with citrus or cocoa', 'thick yoghurt with fruit and something toasted', 'toast with a savoury topping', 'a warm wrap with a savoury filling', 'a thick smoothie with something crunchy on top', 'muesli that\'s toasted in the pan with a spice', 'soft cheese on toast with fruit and a little honey', 'grated apple muesli with lemon and nuts', 'beans on toast with some heat', 'rice porridge with cinnamon and fruit'],
  intermediate: ['baked oats with fruit', 'vegetable fritters with a quick sauce', 'French toast with a warm compote', 'eggs in a spiced tomato sauce', 'an omelette with a proper filling', 'pancakes with a topping that\'s made for them', 'breakfast tacos with a fresh salsa', 'savoury porridge with an egg and something crunchy', 'a potato hash with herbs', 'mushrooms on toast with garlic and thyme', 'a warm bean and capsicum pan with herbs', 'chickpea flour pancakes with a spiced filling'],
  advanced: ['poached eggs on garlic yoghurt with spiced butter', 'hotcakes with a compote and a crunchy topping', 'home-made baked beans with toast that\'s fried in olive oil', 'corn fritters with a salsa and a herb sauce', 'slow-cooked tomatoes and eggs with flatbread from the pan', 'savoury rice porridge with three toppings', 'a tart of roasted vegetables and eggs', 'stuffed flatbreads with a pickle and a green sauce', 'spiced porridge with roasted fruit and a nut crumble', 'potato rosti with a mushroom ragout'],
};

// ── Choosing ──

const TIERS = { 'Extreme Budget': { styles: 3, sharing: 3, more: 2 }, 'Best Value': { styles: 4, sharing: 1.8, more: 3 }, 'Quality Focus': { styles: 5, sharing: 1.15, more: 5 } };
const tierOf = (formData) => TIERS[formData?.costPriority] || TIERS['Best Value'];
const variety = (formData) => ({ 'High Repetition': -1, 'Low Repetition': 1 }[formData?.mealVariety] || 0);
const MOST_ASKED = 4;
const FEW_DAYS = 4, SHARE = 2.6, FEW_MORE = 3; // a jar or a bunch is paid in full, so for a few days the kitchens have more in common on any budget

/** A kitchen with only what someone can have. Null when there's too little of it left. */
function fitted(style, limits) {
  const able = (foods) => [...new Set(foods.map((food) => (!notAllowed(food, limits) ? food : (OR_ELSE[food] || []).find((other) => !notAllowed(other, limits)))).filter(Boolean))];
  const jars = able(style.jars), more = able(style.more).filter((food) => !jars.includes(food));
  return jars.length >= Math.max(2, Math.ceil(style.jars.length * 0.6)) ? { ...style, jars, more } : null;
}

/** How many kitchens a plan cooks from */
function countFor(days, formData) {
  const all = Math.max(2, tierOf(formData).styles + variety(formData));
  return days <= 1 || (days < FEW_DAYS && variety(formData) < 0) ? 2 : days < FEW_DAYS ? Math.min(3, Math.max(2, all - 1)) : days <= 5 ? Math.max(2, all - 1) : all;
}

/** One of them, by weight */
function draw(options, weightOf, random) {
  const weights = options.map(weightOf), sum = weights.reduce((all, one) => all + one, 0);
  let at = random() * sum;
  return options.find((_, i) => { at -= weights[i]; return at < 0; }) || options.at(-1);
}

/**
 * The kitchens a plan cooks from.
 * @param {object} ask
 * @param {object} ask.formData - cuisine: what they feel like eating. When that names a kitchen, it's that one
 * @param {{ styles: string[] }} [ask.recent] - From recentIn(): what the last plan had is left out
 * @param {() => number} [ask.random]
 * @returns {{ id: string, name: string, jars: string[], more: string[] }[]}
 */
function pickStyles({ days, formData = {}, limits = needsIn(formData), recent = { styles: [] }, random = Math.random }) {
  const said = wantedIn(formData.cuisine), refused = notWantedIn(formData.cuisine);
  const able = STYLES.filter(({ pattern, dishes }) => !pattern.test(refused) && !dishes.test(refused)).map((style) => fitted(style, limits)).filter(Boolean), asked = able.filter(({ pattern }) => pattern.test(said));
  if (asked.length > 0) return asked.slice(0, MOST_ASKED).map((style) => ({ ...style, asked: true }));
  const count = Math.min(countFor(days, formData), able.length), sharing = Math.max(tierOf(formData).sharing, days <= FEW_DAYS ? SHARE : 0), chosen = able.filter(({ dishes }) => dishes.test(said)).slice(0, count);
  while (chosen.length < count) {
    const left = able.filter((style) => !chosen.includes(style)), fresh = left.filter(({ id }) => !recent.styles.includes(id)), have = new Set(chosen.flatMap(({ jars }) => jars));
    chosen.push(draw(fresh.length > 0 ? fresh : left, ({ jars }) => (chosen.length === 0 ? 1 : sharing ** -jars.filter((jar) => !have.has(jar)).length), random));
  }
  return chosen;
}

/** Some kinds of breakfast for this plan, for how involved they like it. */
function pickBreakfasts({ days, formData = {}, level = 'simple', limits = needsIn(formData), random = Math.random }) {
  const left = BREAKFASTS[level].filter((one) => !notAllowed(one, limits)), count = Math.min(left.length, days <= 1 ? 1 : days <= 3 ? 2 : 3 + variety(formData)), chosen = [];
  while (chosen.length < count) { const one = draw(left, () => 1, random); chosen.push(one); left.splice(left.indexOf(one), 1); }
  return chosen;
}

// ── For the AI ──

const listed = (words) => (words.length > 1 ? `${words.slice(0, -1).join(', ')} and ${words.at(-1)}` : words.join(''));

/** "Flavours for this plan: Greek (garlic, lemon and dried oregano, and maybe feta and greek yoghurt); ..." */
function describeStyles(styles, { days, formData = {} } = {}) {
  if (styles.length === 0) return '';
  const extras = Math.min(tierOf(formData).more, days <= FEW_DAYS ? FEW_MORE : Infinity), each = Math.max(1, Math.floor(1.4 * days / styles.length));
  const named = styles.map(({ name, jars, more }) => `${name} (${listed(jars)}${more.length > 0 ? `, and maybe ${listed(more.slice(0, extras))}` : ''})`).join('; ');
  return styles[0].asked
    ? `Flavours for this plan: ${named}. They ask for ${styles.length > 1 ? 'these kitchens' : 'this kitchen'}, so the lunches and dinners come from there, each a different dish that people there really cook.`
    : `Flavours for this plan: ${named}. Make ${each === 1 ? 'at least one lunch or dinner' : `about ${each} lunches or dinners`} with each, dishes that people there really cook, and let them share their jars. The rest is good home cooking. What they ask for goes before this.`;
}
const describeBreakfasts = (breakfasts) => (breakfasts.length > 0 ? `Breakfasts this time: ${breakfasts.join('; ')}. These are ideas: name the dish after what's really in it.` : '');

// ── What they had lately ──

const MOST_DISHES = 40, LONGEST = 60;
/** What the app sends about the last plans, with only what can be used: names of dishes, and kitchens Cheffy knows. */
function recentIn(sent) {
  const texts = (value) => (Array.isArray(value) ? value : []).filter((one) => typeof one === 'string');
  const dishes = texts(sent?.dishes).map((name) => withoutClaims(withoutPrivate(name.replace(/[\s"'`{}[\]<>\\]+/g, ' '))).slice(0, LONGEST).trim()).filter((name) => /[a-z]{3}/i.test(name));
  return { dishes: [...new Set(dishes)].slice(0, MOST_DISHES), styles: texts(sent?.styles).filter((id) => STYLES.some((style) => style.id === id)) };
}
const describeRecent = ({ dishes }) => (dishes.length > 0 ? `They had these lately, so make other dishes, with other flavours: ${dishes.join('; ')}.` : '');

module.exports = { STYLES, BREAKFASTS, pickStyles, pickBreakfasts, describeStyles, describeBreakfasts, recentIn, describeRecent };
