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
