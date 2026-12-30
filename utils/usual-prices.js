/**
 * utils/usual-prices.js
 * ======================
 * What food usually costs in an Australian supermarket: the shop's own brand, in the pack it comes in. It's for weighing up dishes before a
 * jar of spice has been looked up, and for when the shop doesn't answer. A plan has the shop's own prices, and says so where it hasn't.
 */

'use strict';

const { termsFor } = require('./search-terms');
const { unitOf } = require('./food-names');
const { countryOf } = require('./countries');

// [which food, dollars, how much is in the pack in grams or ml]. The first that fits
const PRICES = [
  // Seasonings
  ['garlic (?:powder|granules)|onion powder', 1.8, 50], ['garlic', 1.3, 60], ['ground ginger', 1.7, 25], ['ginger', 1.4, 70], ['chilli flakes|dried chill?i', 1.7, 25], ['chill?i powder|cayenne', 1.7, 30], ['curry powder|garam masala|cajun|(?:taco|moroccan|italian|chicken) seasoning', 1.9, 35],
  ['dried \\w+(?: \\w+)?|mixed herbs|italian herbs|oregano|bay lea(?:f|ves)', 1.6, 12], ['cinnamon|cumin|paprika|turmeric|ground coriander|nutmeg|cardamom|allspice|cloves|all ?spice|fennel seeds?|mustard seeds?|sumac|za\'?atar', 1.8, 32],
  ['(?:fresh |flat leaf )*(?:parsley|coriander|basil|mint|dill|chives|thyme|rosemary|sage)', 3, 25], ['spring onions?', 2.2, 100], ['lemongrass', 2.5, 60], ['lemons?|lemon juice', 1, 90], ['limes?|lime juice', 1, 60],
  ['(?:beef|chicken|vegetable|fish)? ?(?:stock|broth)', 2, 1000], ['soy sauce|tamari', 2, 250], ['fish sauce|oyster sauce|hoisin(?: sauce)?', 2.6, 200], ['worcestershire(?: sauce)?', 2, 250], ['tomato paste', 1.2, 140], ['tomato sauce|bbq sauce|barbecue sauce|ketchup', 2, 500], ['(?:\\w+ )?mustard', 2.2, 200], ['curry paste|\\w+ paste|miso|harissa|gochujang', 3.8, 200],
  ['sesame oil', 3.8, 150], ['balsamic vinegar', 3, 250], ['(?:\\w+ )*vinegar', 1.8, 500], ['honey', 4.5, 400], ['maple syrup', 4.5, 250], ['(?:brown |caster |raw |white )?sugar', 2, 1000], ['vanilla(?: extract| essence)?', 2.5, 50], ['cocoa(?: powder)?|cacao(?: powder)?', 3.5, 200], ['capers|olives', 2.8, 200], ['mayonnaise|aioli', 3, 400],
  ['corn ?flour|baking powder|bicarb soda', 1.7, 300], ['salt', 1.5, 500], ['(?:black |white |ground )*pepper', 2.7, 50],
  // The rest
  ['olive oil', 8, 500], ['(?:canola|vegetable|sunflower|coconut) oil', 4.5, 750], ['(?:unsalted )?butter|margarine', 4.5, 250], ['peanut butter', 3.5, 375], ['(?:almond|cashew) butter|tahini', 6, 250], ['hummus', 2.8, 200], ['pesto', 3, 190], ['almonds|cashews|mixed nuts|pistachios', 7, 300], ['walnuts|pecans|hazelnuts|macadamias', 6, 200], ['peanuts', 3.5, 375],
  ['(?:sunflower|pumpkin|sesame|chia) seeds|pepitas|linseeds?', 3.2, 200], ['shredded coconut|desiccated coconut', 2, 250], ['(?:light )?coconut (?:milk|cream)', 1.6, 400], ['(?:soy|oat|almond|rice) milk', 2, 1000], ['(?:\\w+ )*milk', 3.4, 2000], ['(?:\\w+ )*yogh?urt', 5.5, 1000], ['parmesan|pecorino', 5, 125], ['mozzarella', 5.5, 250], ['ricotta|cottage cheese|cream cheese', 3.5, 250],
  ['fett?a|hall?oumi', 5, 200], ['cheddar|(?:\\w+ )*cheese(?: slices)?', 6, 500], ['sour cream|(?:thickened |cooking )*cream', 2.6, 300], ['eggs?', 5.8, 600],
  ['(?:brown|arborio|sushi) rice', 3, 1000], ['rice cakes?|corn thins?', 1.8, 150], ['rice', 2.2, 1000], ['(?:rice|egg|hokkien|udon|soba|ramen) noodles', 2, 300], ['quinoa|freekeh', 4.5, 400], ['couscous|polenta|bulgur|barley', 2.2, 500], ['gnocchi', 2.5, 500], ['(?:\\w+ )?pasta|penne|spaghetti|macaroni|fusilli|rigatoni|spirals|linguine|fettuccine|risoni|lasagne(?: sheets)?', 1.1, 500],
  ['oats', 1.7, 750], ['muesli|granola', 4.5, 750], ['corn ?flakes|wheat biscuits|weet ?bix', 3.5, 500], ['(?:plain |self raising |wholemeal )*flour', 1.6, 1000], ['bread ?crumbs|panko', 2, 250], ['(?:pita|turkish|flat|naan|sourdough)(?: ?bread)?', 3.5, 400], ['bread|toast', 2.9, 650], ['wraps?|tortillas?', 2.4, 360], ['rolls?|buns?|bagels?|muffins?|crumpets?', 3, 400], ['crackers?|crisp ?breads?', 2, 200],
  ['canned (?:\\w+ )*(?:beans|chickpeas|lentils)|baked beans|(?:kidney|black|cannellini|butter) beans', 1, 400], ['lentils?|split peas?|chickpeas', 3, 500], ['canned (?:\\w+ )*tomatoes', 1.1, 400], ['passata|pasta sauce', 2, 700], ['canned (?:tuna|salmon|sardines)(?: in \\w+)?', 1.6, 95], ['canned (?:corn|beetroot)(?: kernels)?', 1.2, 400],
  ['firm tofu|tofu|tempeh', 3.8, 450], ['chicken breast(?: fillets?)?', 7.5, 550], ['chicken thighs?(?: fillets?)?', 8, 600], ['chicken(?: \\w+)*', 7, 700], ['(?:\\w+ )*beef mince|mince', 7.5, 500], ['(?:diced|chuck|gravy|stewing|casserole)(?: \\w+)*', 11, 500], ['(?:\\w+ )*steaks?', 13, 400], ['lamb(?: \\w+)*', 14, 500], ['pork(?: \\w+)*', 8.5, 500], ['(?:\\w+ )*sausages?', 6, 500], ['ham|bacon|salami|prosciutto', 5, 200],
  ['salmon(?: fillets?)?|trout', 13.5, 400], ['prawns', 14, 400], ['(?:white |basa |barramundi |hoki )*fish(?: fillets?)?|basa|barramundi', 9, 500],
  ['frozen (?:mixed )?(?:berries|mango|raspberries|blueberries)', 5.5, 500], ['frozen (?:\\w+ )*(?:peas|vegetables|corn|beans|broccoli|cauliflower)|peas', 2.5, 750], ['frozen spinach', 1.3, 250], ['bananas?', 3.5, 900], ['apples?|pears?', 4, 1000], ['oranges?|mandarins?', 4, 1000], ['sultanas|raisins|dates|dried \\w+|currants', 3.5, 375], ['(?:straw|blue|rasp)berries', 4, 200],
  ['sweet potato(?:es)?|kumara', 4, 1000], ['(?:washed |baby )*potato(?:es)?', 4, 2000], ['carrots?', 1.2, 1000], ['(?:brown |red )?onions?', 2.5, 1000], ['pumpkins?', 3.5, 1000], ['cabbages?', 4, 900], ['broccoli|cauliflowers?', 3, 400], ['capsicums?', 2, 230], ['tomato(?:es)?', 3.5, 500], ['zucchinis?|eggplants?', 2.2, 300], ['mushrooms?', 4, 300], ['celery', 3, 450],
  ['(?:baby |salad |mixed )*(?:spinach|rocket|leaves|lettuce|kale)|\\w+ lettuce', 3, 150], ['cucumbers?', 1.8, 300], ['avocados?', 2, 150], ['green beans', 3.5, 400], ['leeks?|bok choy', 2.5, 300], ['beetroots?', 3, 400], ['corn(?: cobs?)?', 2, 200],
].map(([text, price, grams]) => [new RegExp(`^(?:(?:free|range|organic|fresh|frozen|raw|lean|extra|dried|canned|tinned|low|reduced|light|full|fat|cream|salt|large|small|baby|red|green|brown|white|wholemeal|wholegrain|greek|natural|plain|smooth|crunchy|rolled|jasmine|basmati) )*(?:${text})$`, 'i'), price, grams]);
// For anything else, by the part of the shop it's in
const BY_PART = { meat: [9, 500], seafood: [11, 400], deli: [5, 200], dairy: [4.5, 400], grain: [2.5, 500], bakery: [3.2, 450], snack: [3, 200], veg: [3, 400], frozen: [4, 500], fruit: [4, 600], nut: [5.5, 250], spice: [1.9, 30] }, ANYTHING = [3, 300];

/**
 * What a food usually costs.
 * @param {string} food
 * @param {string} [store] - In another country it costs more: see utils/countries.js
 * @returns {{ price: number, size: string, pack_grams: number }} size: '500g' or '1000ml'
 */
function usualPack(food, store) {
  const name = String(food || '').toLowerCase().replace(/_/g, ' ').replace(/\s+/g, ' ').trim(), known = PRICES.find(([pattern]) => pattern.test(name));
  const [price, grams] = known ? known.slice(1) : BY_PART[termsFor(name).kind] || ANYTHING;
  return { price: Math.round(price * countryOf(store).costs * 100) / 100, size: `${grams}${unitOf(name)}`, pack_grams: grams };
}

module.exports = { usualPack };
