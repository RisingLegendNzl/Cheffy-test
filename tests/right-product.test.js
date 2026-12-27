'use strict';
// A product that only has a food in its name isn't that food. On 25 December 2026 the store's "dates" were a sticky date pudding.

require('./stand-ins');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { addSearchTerms } = require('../utils/search-terms');
const { runEnhancedChecklist, chooseProduct } = require('../utils/product-checker');
const { matchesIn, STRONG } = require('../utils/find-product');

/** Whether a product can be bought for a food. */
const passes = (food, product_name, product_size = '200g') => {
  const [search] = addSearchTerms([{ originalIngredient: food, normalizedKey: food, requested_total_g: 100, requested_unit: 'g', stateHint: 'as_pack', dayRefs: [1] }], 'Coles');
  return runEnhancedChecklist({ product_name, product_size, product_category: 'Pantry', product_brand: '' }, search, () => {}).pass;
};

test('a pudding or a dessert is never the food it\'s made with', () => {
  assert.equal(passes('dates', 'Aunt Betty\'s Pudding Sticky Date 2 Pack', '190g'), false);
  for (const [food, product] of [['golden syrup', 'Golden Syrup Puddings 2 Pack'], ['honey', 'Honey Dessert Cup'], ['maple syrup', 'Maple Syrup Pudding'], ['ricotta', 'Ricotta Dessert']]) assert.equal(passes(food, product), false, product);
  assert.equal(passes('black pudding', 'Black Pudding'), true); // when that's what it is
});
test('dried fruit is the fruit, not a snack or a cereal with it', () => {
  for (const [food, product] of [['dates', 'Date & Cashew Bars'], ['dates', 'Medjool Date Protein Balls'], ['sultanas', 'Sultana Bran Cereal'], ['raisins', 'Raisin Toast'], ['dried apricots', 'Dried Apricot Muesli Slice'], ['dried cranberries', 'Dried Cranberry & Almond Mix']]) assert.equal(passes(food, product), false, product);
  for (const [food, product] of [['dates', 'Coles Pitted Dates'], ['dates', 'Fresh Medjool Dates'], ['medjool dates', 'Medjool Dates'], ['sultanas', 'Sunbeam Australian Sultanas'], ['raisins', 'Sunbeam Raisins'], ['dried apricots', 'Angas Park Dried Apricots'], ['dried cranberries', 'Ocean Spray Craisins Dried Cranberries']]) assert.equal(passes(food, product), true, product);
});
// On 27 December 2026 a dish with 380g of dry lentils got one can of cooked ones, and frozen spinach came as a bag of salad leaves
test('dry lentils, beans and chickpeas aren\'t the ones in a can, whether the name says so or not', () => {
  for (const [food, product, size] of [['brown lentils', 'Edgell Brown Lentils', '400g'], ['brown lentils', 'Woolworths Lentils', '420g'], ['green lentils', 'Macro Organic Lentils', '425g'], ['dried chickpeas', 'Annalisa Chick Peas', '400g'], ['dried black beans', 'Black Beans No Added Salt', '420g'], ['brown lentils', 'Lentils In Springwater', '750g'], ['brown lentils', 'Edgell Lentils', '125g']]) assert.equal(passes(food, product, size), false, `${food}: ${product} ${size}`);
  for (const [food, product, size] of [['brown lentils', 'McKenzie\'s Whole Green Lentils', '500g'], ['brown lentils', 'Woolworths Lentils', '375g'], ['red lentils', 'McKenzie\'s Red Split Lentils', '375g'], ['red lentils', 'Macro Organic Red Lentils', '400g'], ['dried chickpeas', 'McKenzie\'s Chick Peas', '375g'], ['dried chickpeas', 'Chickpeas', '1kg']]) assert.equal(passes(food, product, size), true, `${food}: ${product} ${size}`);
  for (const [food, product, size] of [['canned lentils', 'Woolworths Lentils', '420g'], ['canned chickpeas', 'Edgell Chick Peas', '400g'], ['canned black beans', 'Black Beans No Added Salt', '420g']]) assert.equal(passes(food, product, size), true, `${food}: ${product} ${size}`);
});
test('red and split lentils cook to a puree, so they\'re no brown or green ones, and the other way around', () => {
  for (const [food, product] of [['brown lentils', 'Woolworths Dried Red Split Lentils'], ['green lentils', 'McKenzie\'s Red Split Lentils'], ['dried brown lentils', 'Macro Organic Red Lentils'], ['red lentils', 'McKenzie\'s Whole Green Lentils'], ['red lentils', 'Brown Lentils']]) assert.equal(passes(food, product, '375g'), false, `${food}: ${product}`);
  for (const [food, product] of [['brown lentils', 'McKenzie\'s Whole Green Lentils'], ['red lentils', 'McKenzie\'s Split Lentils'], ['dried lentils', 'McKenzie\'s Red Split Lentils'], ['dried lentils', 'Whole Green Lentils']]) assert.equal(passes(food, product, '375g'), true, `${food}: ${product}`);
});
test('frozen vegetables come from the freezer, not from the salad leaves', () => {
  for (const [food, product, size] of [['frozen spinach', 'Woolworths Baby Leaf Spinach', '280g'], ['frozen spinach', 'English Spinach', 'bunch'], ['frozen broccoli', 'Broccoli', 'each'], ['frozen spinach', 'Fresh Baby Spinach', '120g']]) assert.equal(passes(food, product, size), false, `${food}: ${product} ${size}`);
  for (const [food, product, size] of [['frozen spinach', 'Woolworths Chopped Spinach', '250g'], ['frozen spinach', 'Birds Eye Spinach Leaf Portions', '500g'], ['frozen spinach', 'Frozen Baby Spinach', '500g'], ['frozen broccoli', 'Birds Eye Broccoli Florets', '500g'], ['baby spinach', 'Woolworths Baby Leaf Spinach', '280g']]) assert.equal(passes(food, product, size), true, `${food}: ${product} ${size}`);
});
test('frozen spinach is found under the name Woolworths has for it', () => {
  // "frozen spinach" brings up pyjamas from a film there. The real thing is "Bell Farms Frozen Chopped Spinach Portions".
  const [search] = addSearchTerms([{ originalIngredient: 'frozen spinach', normalizedKey: 'frozen_spinach', requested_total_g: 100, requested_unit: 'g', stateHint: 'as_pack', dayRefs: [1] }], 'Woolworths');
  assert.ok([search.tightQuery, search.normalQuery, search.wideQuery].includes('chopped spinach'), JSON.stringify([search.tightQuery, search.normalQuery, search.wideQuery]));
  assert.equal(passes('frozen spinach', 'Bell Farms Frozen Chopped Spinach Portions', '250g'), true);
  for (const other of ['Frozen Girls Flannelette Pyjamas Size 6', 'Borg\'s Triangles Spinach & Ricotta', 'Big Chop Derwent River Rectangle Board']) assert.equal(passes('frozen spinach', other, 'each'), false, other);
});
// The real plan of 27 December 2026 got a loaf of Helga's for its pumpkin seeds, pearl couscous that has to boil for ten minutes in a recipe that soaks it for five, low carb
// bread, a jar of dried coriander for the fresh one and tinned green beans that had to be cooked until bright green
/** The product that's picked from what the shop came up with: [name, size, price] */
const picked = (food, needed, products) => {
  const [search] = addSearchTerms([{ originalIngredient: food, normalizedKey: food, requested_total_g: needed, requested_unit: 'g', stateHint: 'as_pack', dayRefs: [1] }], 'Woolworths');
  const found = matchesIn(products.map(([product_name, product_size, current_price], i) => ({ product_name, product_size, current_price, product_brand: 'Woolworths', url: `https://shop/${i}` })), search, null);
  return found.length > 0 ? chooseProduct(found, needed, food).name : null;
};
test('couscous is the fine kind, however the shop writes it, and pearl couscous is what it says', () => {
  const found = [['Blu Gourmet Pearl Couscous', '400g', 6.5], ['Second House Pearl Couscous Moghrabiyeh', '907g', 6], ['Macro Baby Sweet Potato & Couscous', undefined, 1.6], ['Woolworths Cous Cous', '500g', 2], ['Woolworths Harissa Chickpea Tagine Couscous & Vegetables', '350g', 8.4]];
  assert.equal(picked('couscous', 650, found), 'Woolworths Cous Cous');
  assert.equal(picked('wholemeal couscous', 300, [...found, ['Macro Wholemeal Cous Cous', '500g', 3.2]]), 'Macro Wholemeal Cous Cous');
  assert.ok(/Pearl/.test(picked('pearl couscous', 300, found)));
  for (const other of ['Blu Gourmet Pearl Couscous', 'Israeli Couscous', 'Giant Couscous', 'Macro Baby Sweet Potato & Couscous', 'Woolworths Harissa Chickpea Tagine Couscous & Vegetables', 'Tabouli & Couscous Salad']) assert.equal(passes('couscous', other), false, other);
});
test('pumpkin seeds are seeds, not a loaf or a pumpkin', () => {
  const found = [['Helga\'s Pumpkin Seed & Grain', '720g', 5.2], ['Castania Pumpkin Seeds', '250g', 7.8], ['Munchme Pumpkin Seed', '120g', 6], ['Woolworths Butternut Pumpkin Cut', 'each', 2.61], ['Woolworths Pumpkin Seed & Purple Wheat Panini Rolls', '3 pack', 4.2]];
  assert.equal(picked('pumpkin seeds', 43, found), 'Munchme Pumpkin Seed');
  for (const other of ['Helga\'s Pumpkin Seed & Grain', 'Woolworths Butternut Pumpkin Cut', 'Woolworths Pumpkin Seed & Purple Wheat Panini Rolls', 'Abbott\'s Bakery Farmhouse Pumpkin Seeds']) assert.equal(passes('pumpkin seeds', other, '700g'), false, other);
  for (const right of ['Macro Natural Pepitas', 'Woolworths Pepitas Pumpkin Kernels', 'Coles Pumpkin Seeds', 'Sunbeam Pepitas']) assert.equal(passes('pumpkin seeds', right, '200g'), true, right);
  for (const [food, other] of [['sunflower seeds', 'Burgen Sunflower & Grain Seeds'], ['chia seeds', 'Helga\'s Chia & Grains'], ['linseed', 'Vogel\'s Linseed & Soy']]) assert.equal(passes(food, other, '700g'), false, other);
});
test('low carb or gluten free bread, pasta and wraps are only for who asks for them: they\'re another food by their numbers', () => {
  const breads = [['Alpine Breads Lower Carb Bread Wholemeal', '600g', 7.5], ['Tip Top Gluten Free The One Smooth Wholegrain Sliced Bread', '550g', 7.5], ['Woolworths Country Loaf Wholegrain', '850g', 4.2], ['Alpine Breads Spelt & Sprouted Grains Bread', '640G', 7.1]];
  assert.equal(picked('wholegrain bread', 570, breads), 'Woolworths Country Loaf Wholegrain');
  assert.equal(picked('gluten free bread', 400, breads), 'Tip Top Gluten Free The One Smooth Wholegrain Sliced Bread');
  for (const [food, other] of [['wholemeal bread', 'Herman Brot Lower Carb Bread'], ['wholemeal wraps', 'Mission Low Carb Wholemeal Wraps'], ['spaghetti', 'Slendier Low Carb Spaghetti'], ['penne pasta', 'San Remo Gluten Free Penne Pasta'], ['wholemeal bread', 'Keto Wholemeal Bread']]) assert.equal(passes(food, other, '400g'), false, other);
  assert.equal(passes('low carb bread', 'Alpine Breads Lower Carb Bread Wholemeal', '600g'), true);
  // What has no wheat in it anyway may say so
  for (const [food, right] of [['rice noodles', 'Chang\'s Gluten Free Rice Noodles'], ['corn tortillas', 'Mission Corn Tortillas Gluten Free'], ['red lentil pasta', 'San Remo Pulse Pasta Red Lentil Gluten Free']]) assert.equal(passes(food, right, '250g'), true, right);
});
test('fresh herbs come in a bunch, and dried ones in a jar', () => {
  assert.equal(picked('fresh coriander', 10, [['Woolworths Coriander Leaves Leaves', '5g', 2], ['Woolworths Fresh Herb Coriander Bunch', 'each', 3.3]]), 'Woolworths Fresh Herb Coriander Bunch');
  assert.equal(picked('dried oregano', 4, [['Woolworths Oregano Leaves', '10g', 2], ['Gourmet Garden Oregano Lightly Dried', '5g', 4.2], ['Woolworths Oregano Fresh Herb Punnet', '10g', 3.3], ['Woolworths Diced Italian Tomatoes Basil & Oregano', '400g', 1.3]]), 'Woolworths Oregano Leaves');
  for (const [food, other, size] of [['fresh coriander', 'MasterFoods Coriander Leaves', '5g'], ['fresh parsley', 'Hoyts Parsley Flakes', '10g'], ['fresh basil', 'Gourmet Garden Basil Lightly Dried', '8g'], ['fresh mint', 'Woolworths Mint Flakes', '7g'], ['dried oregano', 'Woolworths Oregano Fresh Herb Punnet', '10g'], ['dried thyme', 'Fresh Thyme Bunch', 'each']]) assert.equal(passes(food, other, size), false, `${food}: ${other}`);
  for (const [food, right, size] of [['fresh coriander', 'Coriander Bunch', 'each'], ['fresh basil', 'Woolworths Fresh Basil Punnet', '10g'], ['fresh parsley', 'Continental Parsley', 'bunch'], ['fresh mint', 'Coles Mint', '1 each'], ['dried oregano', 'MasterFoods Oregano Leaves', '5g'], ['dried parsley', 'Hoyts Parsley Flakes', '10g']]) assert.equal(passes(food, right, size), true, `${food}: ${right}`);
});
test('fresh green beans, corn or beetroot aren\'t the ones in a tin', () => {
  assert.equal(picked('green beans', 300, [['Woolworths Sliced Green Beans', '410g', 1.8], ['Woolworths Essentials Frozen Cut Green Beans', '1kg', 2.8], ['Woolworths Spaghetti & Meatballs With Green Beans & Kale', '350g', 8.4]]), 'Woolworths Essentials Frozen Cut Green Beans');
  for (const [food, other, size] of [['green beans', 'Edgell Sliced Green Beans', '410g'], ['beetroot', 'Golden Circle Beetroot Slices', '425g'], ['carrots', 'Edgell Baby Carrots', '410g'], ['asparagus', 'Edgell Asparagus Spears', '340g']]) assert.equal(passes(food, other, size), false, `${food}: ${other}`);
  for (const [food, right, size] of [['green beans', 'Woolworths Round Green Beans Prepacked', '375g'], ['green beans', 'Fresh Green Beans', '500g'], ['canned beetroot', 'Golden Circle Beetroot Slices', '425g'], ['beetroot', 'Love Beets Cooked Beetroot', '250g'], ['carrots', 'Baby Carrots Fresh', '400g']]) assert.equal(passes(food, right, size), true, `${food}: ${right}`);
});
test('the plain thing goes before a meal or a mix with it', () => {
  assert.equal(picked('canned chickpeas', 640, [['Woolworths Lebanese Style Grains & Chickpeas', '250g', 0.5], ['Woolworths Chickpeas', '420g', 0.95]]), 'Woolworths Chickpeas');
  for (const [food, other] of [['canned chickpeas', 'Woolworths Lebanese Style Grains & Chickpeas'], ['canned chickpeas', 'Woolworths Harissa Chickpea Tagine Couscous & Vegetables'], ['black pepper', 'Woolworths COOK Pork Fillet Smoked Garlic & Black Pepper']]) assert.equal(passes(food, other, '300g'), false, other);
});
test('tinned sardines are found by the name on the tin, and packed in oil they\'re still sardines', () => {
  const [search] = addSearchTerms([{ originalIngredient: 'canned sardines', normalizedKey: 'canned_sardines', requested_total_g: 100, requested_unit: 'g', stateHint: 'as_pack', dayRefs: [1] }], 'Woolworths');
  assert.equal(search.tightQuery, 'Woolworths sardines');
  assert.equal(picked('canned sardines', 100, [['Cat Food Sardines In Jelly', '85g', 0.9], ['Brunswick Sardines In Tomato Sauce', '106g', 1.2], ['Fresh Sardine Fillets', '200g', 9], ['Coles Sardines In Olive Oil', '110g', 1.5]]), 'Coles Sardines In Olive Oil');
  const score = (name) => { const { pass, score: own } = runEnhancedChecklist({ product_name: name, product_size: '110g', product_brand: '' }, search, () => {}); return pass ? own : 0; };
  for (const right of ['Coles Sardines In Olive Oil', 'Woolworths Smoked Brisling Sardines In Oil', 'King Oscar Sardines In Spring Water', 'Santa Maria Sardines In Extra Virgin Olive Oil']) assert.ok(score(right) >= STRONG, `${right}: ${score(right)}`);
});

// What the older searches came up with on 27 December 2026, in two plans
test('cinnamon sugar isn\'t cinnamon, sardines in tomato sauce aren\'t fish sauce, and a nutcracker isn\'t a cracker', () => {
  for (const [food, wrong, size] of [
    ['ground cinnamon', 'Coles Cinnamon Sugar', '73g'], ['cinnamon', 'Coles Cinnamon Sugar', '73g'], ['fish sauce', 'Smiling Fish Sardines In Tomato Sauce', '155g'], ['fish sauce', 'Fish Fresh Whole Barramundi Barramundi', 'per 600g'],
    ['wholegrain crackers', 'Coles Nut Cracker', '1 each'], ['wholegrain crackers', 'Coles Peanut Crackers', '400g'], ['strawberries', 'Coles Strawberry Dream', 'approx. 100g'], ['strawberries', 'Coles Sugared Giant Strawberries', 'approx. 100g'],
    ['garlic', 'Beijing Sliced Garlic Tofu Pieces', '200g'], ['garlic', 'Coles Kitchen Garlic Ciabatta', '400g'], ['brown rice', 'Olina\'s Bakehouse Gluten Free Seeded Brown Rice Crispbread Original', '100g'], ['brown lentils', 'The Spice Tailor Classic Lentil Tarka Daal', '300g'],
    ['onions', 'Coles Spring Onions', '1 Bunch'], ['brown onion', 'Coles Brown Onion Shallots Loose', 'each'], ['parmesan', 'Coles Mini Parmesan & Onion Pane Di Casa', '1 each'],
    ['sweet paprika', 'MasterFoods Smoked Paprika', '35g'], ['sweet paprika', 'Hoyt\'s Paprika Hot', '50g'], ['low fat milk', 'Coles Milk Bottles', '200g'], ['low fat milk', 'Coles Lactose Free Lite Milk', '1L'],
  ]) assert.equal(passes(food, wrong, size), false, `${food}: ${wrong}`);
  for (const [food, right, size] of [
    ['ground cinnamon', 'Woolworths Cinnamon Ground', '32g'], ['ground cinnamon', 'Hoyts Cinnamon Ground', '25g'], ['fish sauce', 'Squid Brand Fish Sauce', '725mL'], ['fish sauce', 'Coles Asia Fish Sauce', '200mL'], ['wholegrain crackers', 'Arnott\'s Vita-Weat 9 Grains Crackers', '250g'],
    ['strawberries', 'Coles Premium Strawberries', '350g'], ['garlic', 'Coles Australian Garlic Loose', 'each'], ['brown rice', 'Coles Brown Rice', '1kg'], ['brown lentils', 'McKenzie\'s Whole Green Lentils', '375g'], ['onions', 'Coles Onions Red Local', 'approx. 200g'], ['spring onions', 'Coles Spring Onions', '1 Bunch'],
    ['brown onion', 'Coles Loose Brown Onions', 'each'], ['shallots', 'Coles Brown Onion Shallots Loose', 'each'], ['sweet paprika', 'Woolworths Paprika Ground', '30g'], ['sweet paprika', 'Hoyt\'s Paprika Sweet', '100g'], ['paprika', 'MasterFoods Paprika', '115g'], ['smoked paprika', 'Woolworths Paprika Smoked', '30g'],
    ['rice vermicelli', 'Mr Chen\'s Vermicelli Rice Noodles', '300g'], ['rice noodles', 'Mr Chen\'s Vermicelli Rice Noodles', '300g'], ['rice vinegar', 'Amoy White Rice Wine Vinegar', '250mL'], ['low fat milk', 'Coles Lite Milk Bottle', '1L'], ['low fat milk', 'Coles Lite Reduced Fat Milk', '2L'],
    ['flat leaf parsley', 'Coles Fresh Herbs Parsley Continental', '1 bunch'], ['flat leaf parsley', 'Woolworths Fresh Parsley Bunch', 'each'], ['fresh ginger', 'Ginger Fresh', 'per 80g'], ['wholemeal pasta', 'Macro Organic Wholemeal Spaghetti', '500g'],
  ]) assert.equal(passes(food, right, size), true, `${food}: ${right}`);
});
test('a search for the words the shop has it under', () => {
  const searchesFor = (food, store = 'Woolworths') => { const [{ looseQuery, tightQuery, normalQuery, wideQuery }] = addSearchTerms([{ originalIngredient: food, normalizedKey: food, requested_total_g: 100, requested_unit: 'g', dayRefs: [1] }], store); return [looseQuery, tightQuery, normalQuery, wideQuery].filter(Boolean); };
  for (const [food, query] of [['sweet paprika', 'Woolworths paprika'], ['wholemeal pasta', 'wholemeal spaghetti'], ['rice vermicelli', 'vermicelli noodles'], ['rice vinegar', 'rice wine vinegar'], ['fresh ginger', 'fresh ginger'], ['low fat milk', 'Woolworths lite milk']]) assert.ok(searchesFor(food).slice(0, 2).includes(query), `${food}: ${searchesFor(food).join(' / ')}`);
  assert.equal(searchesFor('low fat milk', 'Coles')[0], 'Coles lite milk');
});
