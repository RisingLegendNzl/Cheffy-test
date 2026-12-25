'use strict';
// What belongs together (utils/food-names.js), what kind of dish one is (utils/dish-kinds.js), and what food usually costs (utils/usual-prices.js)

const { test } = require('node:test');
const assert = require('node:assert/strict');
require('./stand-ins');
const { familyOf, atHomeIn } = require('../utils/food-names');
const { formOf, mainOf, isAlike, roleOf } = require('../utils/dish-kinds');
const { usualPack } = require('../utils/usual-prices');
const { DISHES } = require('../utils/house-dishes');

const dish = (type, name, ...foods) => ({ type, name, foods: foods.map((one) => ({ name: one, grams: 100, forTaste: false })) });

test('foods that are as good as the same are one family', () => {
  for (const names of [
    ['milk', 'full cream milk', 'low fat milk', 'skim milk'], ['tasty cheese', 'cheddar cheese', 'grated cheddar cheese', 'cheese', 'extra tasty cheese'], ['greek yoghurt', 'natural yoghurt', 'plain greek yoghurt', 'low fat greek yoghurt'],
    ['jasmine rice', 'basmati rice', 'long grain white rice', 'white rice'], ['penne pasta', 'macaroni', 'spiral pasta', 'pasta', 'elbow macaroni', 'rigatoni'], ['spaghetti', 'linguine', 'fettuccine'], ['wholemeal bread', 'white bread', 'wholegrain bread', 'sourdough bread', 'multigrain bread'],
    ['wholemeal wraps', 'flour tortillas', 'tortilla wraps'], ['beef mince', 'lean beef mince', 'extra lean beef mince'], ['potatoes', 'washed potatoes', 'baby potatoes'], ['lemon', 'lemon juice', 'lemons'], ['smoked paprika', 'paprika', 'sweet paprika'],
    ['chilli flakes', 'chilli powder', 'cayenne pepper'], ['dried mixed herbs', 'italian herbs'], ['rolled oats', 'quick oats'], ['diced beef', 'beef chuck steak', 'gravy beef', 'stewing beef'], ['frozen mixed berries', 'mixed berries'],
  ]) for (const name of names) { assert.ok(familyOf(name), name); assert.equal(familyOf(name), familyOf(names[0]), `${name} and ${names[0]}`); }
});
test('foods that make another dish aren\'t', () => {
  for (const [one, other] of [['milk', 'coconut milk'], ['milk', 'soy milk'], ['milk', 'lactose free milk'], ['tasty cheese', 'parmesan'], ['cheese', 'cottage cheese'], ['jasmine rice', 'brown rice'], ['jasmine rice', 'arborio rice'], ['jasmine rice', 'rice noodles'], ['wholemeal bread', 'gluten free bread'], ['wholemeal bread', 'pita bread'],
    ['potatoes', 'sweet potatoes'], ['brown onion', 'red onion'], ['brown onion', 'spring onions'], ['red lentils', 'canned lentils'], ['chilli flakes', 'sweet chilli sauce'], ['smoked paprika', 'red capsicum'], ['lemon', 'lemongrass'], ['penne pasta', 'spaghetti'], ['penne pasta', 'fresh lasagne sheets']])
    assert.ok(!familyOf(one) || familyOf(one) !== familyOf(other), `${one} and ${other}`);
});
test('on a small budget one kind of stock or mustard does for all', () => {
  assert.equal(familyOf('beef stock'), null);
  assert.equal(familyOf('beef stock', { isSmall: true }), familyOf('chicken stock', { isSmall: true }));
  assert.equal(familyOf('dijon mustard', { isSmall: true }), familyOf('wholegrain mustard', { isSmall: true }));
});
test('what a food is in a dish', () => {
  for (const [role, names] of Object.entries({
    protein: ['chicken thigh fillets', 'lean beef mince', 'free range eggs', 'firm tofu', 'canned chickpeas', 'red lentils', 'canned tuna in springwater', 'white fish fillets', 'beef sausages', 'canned baked beans'],
    carbs: ['jasmine rice', 'macaroni', 'wholemeal bread', 'potatoes', 'sweet potatoes', 'rolled oats', 'wholemeal wraps', 'wholegrain crackers', 'plain flour', 'muesli', 'breadcrumbs'], veg: ['carrots', 'frozen peas', 'canned diced tomatoes', 'green beans', 'baby spinach', 'brown onion', 'passata'],
    fruit: ['bananas', 'frozen mixed berries', 'sultanas', 'apples'], dairy: ['low fat milk', 'full cream milk', 'greek yoghurt', 'tasty cheese', 'soy milk', 'ricotta'], fat: ['olive oil', 'butter', 'peanut butter', 'almonds', 'avocado', 'light coconut milk', 'hummus', 'chia seeds'],
    flavour: ['garlic', 'soy sauce', 'beef stock', 'ground cumin', 'lemon', 'honey', 'tomato paste', 'salt', 'worcestershire sauce'],
  })) for (const name of names) assert.equal(roleOf(name), role, name);
});
test('what kind of dish it is, and what it\'s mainly about', () => {
  for (const [name, form] of [['Baked Mac and Cheese with Peas', 'pasta'], ['Spaghetti Bolognese', 'pasta'], ['Beef Shepherd\'s Pie', 'pie'], ['Slow-Cooked Beef Stew', 'stew'], ['Chicken Casserole with Dumplings', 'stew'], ['Red Lentil Dhal with Rice', 'curry'], ['Chicken Fried Rice', 'stir-fry'], ['Honey Soy Tofu Stir-Fry', 'stir-fry'],
    ['Pumpkin Soup with Toast', 'soup'], ['Chicken Salad Wraps', 'wrap'], ['Greek Chicken Salad', 'salad'], ['Tuna Melt Toastie', 'toast'], ['Roast Chicken with Potatoes', 'roast'], ['Beef Rissoles with Mash', 'patties'], ['Chilli con Carne with Rice', 'stew']]) assert.equal(formOf(dish('Dinner', name, 'rice')), form, name);
  for (const [name, form] of [['Peanut Butter Porridge', 'oats'], ['Berry Overnight Oats', 'oats'], ['Yoghurt with Banana', 'yoghurt'], ['Banana Smoothie', 'smoothie'], ['Cheese on Toast', 'toast'], ['Banana Pancakes', 'pancakes'], ['Spinach Omelette', 'eggs']]) assert.equal(formOf(dish('Snack', name, 'x')), form, name);
  assert.equal(mainOf(dish('Dinner', 'Chicken and Rice', 'jasmine rice', 'chicken thigh fillets')), 'chicken thigh fillets');
  assert.equal(mainOf(dish('Lunch', 'Mac and Cheese', 'macaroni', 'tasty cheese', 'full cream milk')), 'tasty cheese');
  assert.equal(mainOf(dish('Snack', 'Peanut Butter and Banana Toast', 'wholemeal bread', 'peanut butter', 'bananas')), 'bananas');
});
test('two dishes can be hardly different', () => {
  const mac = dish('Lunch', 'Mac and Cheese with Peas', 'macaroni', 'tasty cheese', 'full cream milk', 'frozen peas');
  assert.ok(isAlike(mac, dish('Dinner', 'Creamy Baked Macaroni Cheese', 'macaroni', 'cheddar cheese', 'full cream milk', 'butter')));
  assert.ok(!isAlike(mac, dish('Dinner', 'Tuna and Tomato Pasta', 'penne pasta', 'canned tuna in springwater', 'canned diced tomatoes')));
  assert.ok(!isAlike(dish('Dinner', 'Beef Stew', 'diced beef', 'potatoes', 'carrots'), dish('Dinner', 'Chicken Stew', 'chicken thigh fillets', 'potatoes', 'carrots')));
  assert.ok(!isAlike(dish('Breakfast', 'Peanut Butter and Banana Porridge', 'rolled oats', 'full cream milk', 'bananas', 'peanut butter'), dish('Snack', 'Peanut Butter and Banana Toast', 'wholemeal bread', 'peanut butter', 'bananas')));
});
test('everything in the house dishes has a usual price', () => {
  const names = new Set(Object.values(DISHES).flat().flatMap(([, , foods]) => Object.keys(foods)));
  for (const name of names) {
    const { price, size, pack_grams: grams } = usualPack(name);
    assert.ok(price >= 0.5 && price <= 16 && grams >= 5 && grams <= 3000 && /^\d+(?:g|ml)$/.test(size), `${name}: $${price} for ${size}`);
  }
  assert.ok(usualPack('dried thyme').price < 3 && usualPack('soy sauce').price < 4);
  assert.ok(usualPack('salmon fillets').price / usualPack('salmon fillets').pack_grams > 2 * usualPack('chicken thigh fillets').price / usualPack('chicken thigh fillets').pack_grams);
  assert.ok(usualPack('dragonfruit powder').price > 0); // also something nobody thought of
});
test('at home is still said shortly', () => { assert.ok(atHomeIn('milk, rice')('full cream milk')); assert.ok(!atHomeIn('milk')('coconut milk')); });
