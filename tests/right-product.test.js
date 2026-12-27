'use strict';
// A product that only has a food in its name isn't that food. On 25 December 2026 the store's "dates" were a sticky date pudding.

require('./stand-ins');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { addSearchTerms } = require('../utils/search-terms');
const { runEnhancedChecklist } = require('../utils/product-checker');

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
