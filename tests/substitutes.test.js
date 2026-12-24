'use strict';
// What can take a food's place, how much of it, and that nobody is offered what they can't have (utils/substitutes.js)

require('./stand-ins');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { ROLES, substitutes, described, useOf } = require('../utils/substitute-table');
const { rowFor, substitutesFor, amountFor, itemWith } = require('../utils/substitutes');
const { needsIn, notAllowed, ALLERGIES } = require('../utils/food-needs');
const { tableFacts } = require('../utils/nutrition-facts');

const named = (options) => options.map(({ name }) => name);

// ── The table ──
test('every substitute in the table is described, has a role and isn\'t the food itself', () => {
  for (const [food, { role, near, far }] of substitutes) {
    assert.ok(ROLES[role], `${food}: ${role}`);
    assert.ok(near.length > 0, food);
    for (const name of [...near, ...far]) {
      assert.ok(described.get(name)?.like, `${name}, for ${food}`);
      assert.notEqual(name, food);
      if (ROLES[role].by === 'use') assert.ok(useOf(name) > 0 && useOf(food) > 0, `how much ${name} for ${food}`);
    }
    assert.equal(new Set([...near, ...far]).size, near.length + far.length, food);
  }
});
test('nothing in it makes a promise about health', () => {
  for (const [food, { like, how }] of described) assert.doesNotMatch(`${like} ${how}`, /health|boost|immun|libido|testoster|cure|prevent|detox|super ?food/i, food);
});
test('Cheffy has numbers for the substitutes, or the label has to have them', async () => {
  // These aren't in its table: they're only offered with a product whose label can be read
  const byLabel = new Set(['gluten free pasta', 'pulse pasta', 'gluten free bread', 'gluten free wraps', 'coconut yoghurt', 'soy yoghurt', 'dairy free margarine', 'vegan cheese', 'nutritional yeast', 'sunflower seed butter', 'radishes']);
  for (const [food, { role, near, far }] of substitutes) {
    if (['herb', 'spice', 'salty', 'sour', 'aroma'].includes(role)) continue;
    for (const name of [...near, ...far]) if (!byLabel.has(name)) assert.equal((await tableFacts(name)).source, 'table', `${name}, for ${food}`);
  }
});

// ── Finding a food in it ──
test('a food is found by what the plan calls it', () => {
  const same = {
    'lean beef mince': 'beef mince', 'free range eggs': 'eggs', 'canned tuna in springwater': 'tuna', 'tuna steaks': 'tuna steak', 'basa fillets': 'white fish fillets', 'wholemeal spaghetti': 'wholemeal pasta', 'gluten free penne': 'gluten free pasta',
    'chicken stock': 'chicken stock', 'canned butter beans': 'butter beans', 'butter lettuce': 'lettuce', 'smooth peanut butter': 'peanut butter', 'burger buns': 'bread rolls', 'flour tortillas': 'wraps', 'wholemeal wraps': 'wraps', 'corn tortillas': 'corn tortillas',
    'butternut pumpkin': 'pumpkin', 'low fat milk': 'milk', 'frozen mixed berries': 'mixed berries', 'milk chocolate': 'chocolate', 'sweet potatoes': 'sweet potato', 'thai green curry paste': 'curry paste', 'beef rump steak': 'rump steak', 'low fat greek yoghurt': 'greek yoghurt',
    'chicken breast fillets': 'chicken breast', 'canned chickpeas': 'chickpeas', 'red kidney beans': 'kidney beans', 'frozen mixed vegetables': 'mixed vegetables', 'extra virgin olive oil': 'olive oil', 'dried oregano': 'dried oregano', 'thickened cream': 'cream', 'hokkien noodles': 'hokkien noodles',
    potatoes: 'potatoes', 'spinach': 'spinach', 'baby spinach': 'baby spinach', 'jasmine rice': 'jasmine rice', 'long grain rice': 'rice', 'kidney_bean': 'kidney beans', 'atlantic salmon fillets': 'salmon fillets', 'raw prawns': 'prawns',
  };
  assert.deepEqual(Object.fromEntries(Object.keys(same).map((name) => [name, rowFor(name)?.food])), same);
});
test('what\'s made from a food isn\'t that food', () => {
  for (const name of ['rice paper', 'orange juice', 'salt', 'ice cream', 'coconut water', 'onion powder', 'tomato soup', 'chicken noodle soup', 'fish oil capsules', 'water', '']) assert.equal(rowFor(name), null, name);
});
test('an egg that holds a dish together is replaced by something that does that too', () => {
  const pancakes = substitutesFor('eggs', { dishes: ['Banana Oat Pancakes'] }), omelette = substitutesFor('eggs', { dishes: ['Spinach Omelette'] });
  assert.equal(pancakes.does, 'What holds it together');
  assert.deepEqual(named(pancakes.options).slice(0, 2), ['chia seeds', 'flaxseed']);
  assert.equal(omelette.does, ROLES.protein.does);
  assert.equal(omelette.options[0].name, 'firm tofu');
});
test('the closest come first, and what changes the dish says so', () => {
  const { does, options } = substitutesFor('chicken breast');
  assert.equal(does, 'The main protein');
  assert.deepEqual(options.slice(0, 2).map(({ name, fit }) => [name, fit]), [['chicken thigh', 'close'], ['turkey breast', 'close']]);
  assert.ok(options.some(({ name, fit, like, how }) => name === 'firm tofu' && fit === 'different' && like && how));
  assert.equal(substitutesFor('rice paper'), null);
});

// ── What they can't have ──
test('nobody is offered what they can\'t have, for any food in the table', () => {
  const forms = [...ALLERGIES.map((id) => ({ allergies: [id] })), ...['vegetarian', 'vegan', 'pescatarian'].map((diet) => ({ diet })), { avoid: 'mushrooms, coriander' }];
  for (const form of forms) {
    const limits = needsIn(form);
    for (const food of substitutes.keys()) for (const { name } of substitutesFor(food, { limits }).options) assert.equal(notAllowed(name, limits), null, `${name} for ${food}, ${JSON.stringify(form)}`);
  }
});
test('the foods people most often have to replace have something left', () => {
  const left = (food, form) => named(substitutesFor(food, { limits: needsIn(form) }).options);
  assert.deepEqual(left('soy sauce', { allergies: ['gluten'] }).slice(0, 2), ['tamari', 'coconut aminos']);
  assert.ok(left('low fat milk', { allergies: ['milk'] }).includes('soy milk'));
  assert.ok(left('chicken breast', { diet: 'vegan' }).includes('firm tofu'));
  assert.ok(left('parmesan', { diet: 'vegan' }).includes('nutritional yeast'));
  assert.ok(left('almonds', { allergies: ['treenut', 'peanut'] }).includes('pumpkin seeds'));
  assert.ok(left('penne pasta', { allergies: ['gluten'] }).includes('gluten free pasta'));
  assert.ok(left('greek yoghurt', { diet: 'vegan' }).includes('soy yoghurt'));
  assert.ok(left('prawns', { allergies: ['shellfish'] }).includes('white fish fillets'));
});

// ── How much ──
const facts = (kcal, protein, fat, carbs, more) => ({ source: 'table', per: 'g', state: 'as_sold', density: 1, kcal, protein, fat, carbs, ...more });
test('the new food does as much as the old one did', () => {
  const chicken = { amount: 150, protein: 33.8, fat: 1.2, kcal: 148 };
  assert.equal(amountFor({ by: 'protein', name: 'chicken thigh' }, chicken, facts(140, 19, 7, 0)), 180); // 178g has as much protein
  assert.equal(amountFor({ by: 'protein', name: 'canned chickpeas' }, chicken, facts(115, 6, 2, 16)), 200); // that would be 560g: nobody eats that
  const rice = { amount: 80, protein: 5.6, fat: 0.5, kcal: 285 };
  assert.equal(amountFor({ by: 'kcal', name: 'quinoa' }, rice, facts(368, 14, 6, 57)), 75);
  assert.equal(amountFor({ by: 'kcal', name: 'potatoes' }, rice, facts(75, 2, 0.1, 16)), 350);
  assert.equal(amountFor({ by: 'fat', name: 'olive oil' }, { amount: 12, protein: 0.1, fat: 9.7, kcal: 88 }, facts(828, 0, 92, 0)), 11);
  assert.equal(amountFor({ by: 'weight', name: 'broccolini' }, { amount: 120, protein: 3, fat: 0, kcal: 35 }, facts(35, 3, 0, 3)), 120);
  assert.equal(amountFor({ by: 'use', name: 'garlic powder', ratio: 0.2 }, { amount: 8, protein: 0, fat: 0, kcal: 0 }, facts(330, 17, 1, 60)), 1.5);
  assert.equal(amountFor({ by: 'use', name: 'nutmeg', ratio: 0.4 }, { amount: 1, protein: 0, fat: 0, kcal: 0 }, facts(500, 6, 36, 28)), 0.5);
});
test('an item is written the way a plan has it', () => {
  assert.deepEqual(itemWith({ key: 'brown rice', food: 'brown_rice' }, 75, facts(355, 7, 3, 73, { state: 'dry' })), { key: 'brown rice', qty: 75, unit: 'g', stateHint: 'dry', food: 'brown_rice', amount: 75, measure: 'g' });
  assert.deepEqual(itemWith({ key: 'free range eggs', food: 'egg' }, 130, facts(127, 12.7, 8.4, 1), { eggGrams: 59 }), { key: 'free range eggs', qty: 2, unit: 'egg', stateHint: 'raw', food: 'egg', amount: 118, measure: 'g', each: 59 });
  assert.deepEqual(itemWith({ key: 'soy milk', food: 'soy_milk' }, 250, facts(45, 3, 2, 3)), { key: 'soy milk', qty: 250, unit: 'ml', stateHint: 'as_pack', food: 'soy_milk', amount: 250, measure: 'ml' });
  assert.equal(itemWith({ key: 'chicken thigh', food: 'chicken_thigh' }, 180, facts(140, 19, 7, 0)).stateHint, 'raw');
});
