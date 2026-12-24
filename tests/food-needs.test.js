'use strict';
// What someone can't or doesn't eat: by the name of a food, and by a product's label (utils/food-needs.js)

require('./stand-ins');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { needsIn, notAllowed, unsure, labelProblem, tracesOn, describeNeeds, isFlesh } = require('../utils/food-needs');

const needs = (form) => needsIn(form);
const allowed = (form, foods) => foods.filter((food) => !notAllowed(food, needs(form)));

test('nobody has needs until they say so, and nonsense from the app is ignored', () => {
  for (const form of [undefined, {}, { diet: '', allergies: [], avoid: '' }, { diet: 'carnivore', allergies: ['moon dust', 7], avoid: '  ' }, { allergies: 'milk' }]) {
    assert.equal(needs(form).any, false, JSON.stringify(form));
    assert.equal(notAllowed('peanut butter', needs(form)), null);
  }
});
test('each diet leaves out what it should, and keeps the plant versions', () => {
  const foods = ['chicken breast', 'chicken stock', 'bacon', 'salmon fillets', 'fish sauce', 'prawns', 'eggs', 'mayonnaise', 'greek yoghurt', 'butter', 'pesto', 'honey', 'firm tofu', 'canned kidney beans', 'soy milk', 'coconut cream', 'peanut butter', 'butter beans', 'vegan mince', 'oyster mushrooms', 'eggplant', 'vegetable stock', 'butternut pumpkin', 'honeydew melon', 'vegan mayonnaise', 'cream of tartar'];
  assert.deepEqual(foods.filter((food) => notAllowed(food, needs({ diet: 'vegetarian' }))), ['chicken breast', 'chicken stock', 'bacon', 'salmon fillets', 'fish sauce', 'prawns']);
  assert.deepEqual(foods.filter((food) => notAllowed(food, needs({ diet: 'pescatarian' }))), ['chicken breast', 'chicken stock', 'bacon']);
  assert.deepEqual(allowed({ diet: 'vegan' }, foods), ['firm tofu', 'canned kidney beans', 'soy milk', 'coconut cream', 'peanut butter', 'butter beans', 'vegan mince', 'oyster mushrooms', 'eggplant', 'vegetable stock', 'butternut pumpkin', 'honeydew melon', 'vegan mayonnaise', 'cream of tartar']);
});
test('an allergy finds the food where it hides', () => {
  const hidden = {
    gluten: ['soy sauce', 'couscous', 'penne pasta', 'wholemeal bread', 'panko breadcrumbs', 'rolled oats', 'hokkien noodles', 'flour tortillas', 'pearl barley', 'malt vinegar', 'weet-bix', 'plain flour', 'seitan', 'bulgur wheat'],
    milk: ['low fat milk', 'tasty cheese', 'greek yoghurt', 'butter', 'thickened cream', 'whey protein powder', 'basil pesto', 'milk chocolate', 'lactose free milk', 'haloumi', 'ghee'],
    egg: ['free range eggs', 'mayonnaise', 'aioli', 'egg noodles', 'egg whites'],
    peanut: ['peanut butter', 'satay sauce', 'roasted peanuts'],
    treenut: ['almonds', 'cashews', 'almond milk', 'almond butter', 'basil pesto', 'pine nuts', 'mixed nuts', 'hazelnut spread', 'dukkah'],
    soy: ['soy sauce', 'tamari', 'firm tofu', 'tempeh', 'edamame', 'miso paste', 'soy milk', 'teriyaki sauce', 'hoisin sauce'],
    sesame: ['sesame seeds', 'tahini', 'hummus', 'sesame oil', 'dukkah'],
    fish: ['salmon fillets', 'canned tuna in springwater', 'fish sauce', 'worcestershire sauce', 'anchovies', 'barramundi'],
    shellfish: ['prawns', 'oyster sauce', 'mussels', 'marinara mix', 'squid', 'shrimp paste', 'crab meat'],
    lupin: ['lupin flakes'],
  };
  for (const [id, foods] of Object.entries(hidden)) for (const food of foods) assert.equal(notAllowed(food, needs({ allergies: [id] }))?.id, id, `${id}: ${food}`);
});
test('an allergy leaves the foods alone that only sound like it', () => {
  const fine = {
    gluten: ['gluten free pasta', 'rice noodles', 'corn tortillas', 'buckwheat', 'tamari', 'rice flour', 'corn thins', 'jasmine rice', 'quinoa', 'potatoes', 'gluten free bread', 'glass noodles', 'chickpea flour', 'zucchini noodles', 'rice paper', 'cauliflower rice'],
    milk: ['coconut milk', 'almond milk', 'oat milk', 'peanut butter', 'butter beans', 'butter lettuce', 'dairy free yoghurt', 'coconut yoghurt', 'vegan cheese', 'cocoa butter', 'cream of tartar', 'butternut pumpkin'],
    egg: ['eggplant', 'egg free mayonnaise', 'vegan aioli'],
    peanut: ['peas', 'butternut pumpkin', 'almonds'],
    treenut: ['coconut milk', 'nutmeg', 'water chestnuts', 'peanut butter', 'butternut pumpkin', 'doughnuts', 'sunflower seeds'],
    soy: ['soba noodles', 'coconut aminos', 'soy free margarine'],
    shellfish: ['oyster mushrooms', 'oyster blade steak', 'vegetarian oyster sauce'],
    fish: ['chicken breast', 'vegan fish sauce'],
  };
  for (const [id, foods] of Object.entries(fine)) for (const food of foods) assert.equal(notAllowed(food, needs({ allergies: [id] })), null, `${id}: ${food}`);
});
test('foods to avoid are taken from their own words', () => {
  const form = { avoid: 'Mushrooms, coriander and seafood; pork' };
  assert.deepEqual(['button mushrooms', 'mushroom', 'fresh coriander', 'ground coriander', 'salmon', 'prawns', 'bacon', 'pork loin', 'ham'].map((food) => Boolean(notAllowed(food, needs(form)))), Array(9).fill(true));
  assert.deepEqual(allowed(form, ['chicken breast', 'parsley', 'rice', 'capsicum']), ['chicken breast', 'parsley', 'rice', 'capsicum']);
  assert.ok(notAllowed('pecans', needs({ avoid: 'nuts' })) && notAllowed('peanut butter', needs({ avoid: 'nuts' })));
  assert.equal(notAllowed('coconut milk', needs({ avoid: 'nuts' })), null);
  assert.ok(notAllowed('red chilli', needs({ avoid: 'chillies' })) && notAllowed('tomato paste', needs({ avoid: 'tomatoes' })));
  assert.equal(notAllowed('potatoes', needs({ avoid: 'sweet potato' })), null);
});
test('some foods depend on the brand, so their label has to be seen', () => {
  assert.deepEqual(unsure('beef sausages', needs({ allergies: ['gluten', 'milk'] })), ['gluten', 'milk']);
  assert.deepEqual(unsure('vegetable stock', needs({ allergies: ['gluten'] })), ['gluten']);
  assert.deepEqual(unsure('dark chocolate', needs({ allergies: ['milk', 'treenut'] })), ['milk', 'treenut']);
  assert.deepEqual(unsure('carrots', needs({ allergies: ['gluten', 'milk'] })), []);
  assert.deepEqual(unsure('thai green curry paste', needs({ diet: 'vegetarian' })), ['fish', 'shellfish']); // Fish sauce or shrimp paste
});
test('a label decides, whatever the product is called', () => {
  const label = (more) => ({ contains: [], mayContain: [], ingredients: '', nutrients: [], ...more });
  assert.equal(labelProblem(label({ contains: ['Gluten', 'Wheat', 'Milk'] }), needs({ allergies: ['milk'] }))?.id, 'milk');
  assert.equal(labelProblem(label({ contains: ['Soy'] }), needs({ allergies: ['milk'] })), null);
  assert.equal(labelProblem(label({ contains: ['Tree Nuts'] }), needs({ allergies: ['peanut'] })), null);
  assert.equal(labelProblem(label({ contains: ['Crustacea'] }), needs({ allergies: ['shellfish'] }))?.id, 'shellfish');
  assert.equal(labelProblem(label({ ingredients: 'Water, Wheat Flour, Salt' }), needs({ allergies: ['gluten'] }))?.id, 'gluten');
  assert.equal(labelProblem(label({ ingredients: 'Coconut Milk (60%), Water' }), needs({ allergies: ['milk'] })), null);
  assert.equal(labelProblem(label({ ingredients: 'Tomatoes, Anchovies, Salt' }), needs({ diet: 'vegetarian' }))?.id, 'fish');
  assert.equal(labelProblem(label({ ingredients: 'Sugar, Gelatine (Beef), Flavour' }), needs({ diet: 'vegetarian' }))?.id, 'meat');
  assert.equal(labelProblem(label({ ingredients: 'Oats, Honey' }), needs({ diet: 'vegan' }))?.id, 'honey');
  assert.equal(labelProblem(label({ contains: ['Soy'], ingredients: 'Chickpeas, Milk Solids, Soy Lecithin' }), needs({ allergies: ['milk'] }))?.id, 'milk'); // the shop's list can miss one
  assert.equal(labelProblem(label({ contains: ['Sulphites'], ingredients: 'Glucose Syrup (Wheat), Gelatine' }), needs({ allergies: ['gluten'] })), null); // there's none left in that
  assert.equal(labelProblem(label({ ingredients: 'Milk, Salt, Animal Rennet' }), needs({ diet: 'vegetarian' }))?.id, 'meat');
  assert.equal(labelProblem(label({ ingredients: 'Milk, Salt, Non-Animal Rennet' }), needs({ diet: 'vegetarian' })), null);
  assert.equal(labelProblem(null, needs({ allergies: ['milk'] })), null);
  assert.deepEqual(tracesOn(label({ mayContain: ['Peanuts', 'Milk', 'Sesame'] }), needs({ allergies: ['milk', 'sesame'] })), ['milk', 'sesame']);
});
test('the AI is told in plain words', () => {
  assert.equal(describeNeeds(needs({})), '');
  const text = describeNeeds(needs({ diet: 'vegetarian', allergies: ['peanut', 'gluten'], avoid: 'mushrooms' }));
  assert.match(text, /vegetarian/i);
  assert.match(text, /allerg[^.]*gluten[^.]*peanut|allerg[^.]*peanut[^.]*gluten/i);
  assert.match(text, /mushrooms/);
});
test('meat and fish are told apart from everything else', () => {
  assert.deepEqual(['beef mince', 'salmon', 'prawns', 'chicken thigh', 'eggs', 'lentils', 'beef stock', 'kidney beans', 'tasty cheese'].filter(isFlesh), ['beef mince', 'salmon', 'prawns', 'chicken thigh']);
});
