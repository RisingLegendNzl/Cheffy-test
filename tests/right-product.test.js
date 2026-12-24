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
