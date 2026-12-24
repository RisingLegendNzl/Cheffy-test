'use strict';
// The drawing that goes with an ingredient in a recipe (web/src/prep/food.js)

const { test } = require('node:test');
const assert = require('node:assert/strict');
const food = import('../web/src/prep/food.js');

test('salt is white, and what only has salt in its name is not', async () => {
  const { foodFor: drawing } = await food;
  for (const salt of ['salt', 'sea salt', 'table salt', 'pink himalayan salt', 'cooking salt', 'salt flakes']) assert.equal(drawing(salt), 'flour', salt);
  for (const [name, picture] of [['black pepper', 'spices'], ['ground cumin', 'spices'], ['garlic salt', 'spices'], ['salt reduced soy sauce', 'soy-sauce'], ['salted cashews', 'cashews'], ['chicken stock', 'stock'], ['red curry paste', 'curry-paste'], ['coconut milk', 'milk']]) assert.equal(drawing(name), picture, name);
});
