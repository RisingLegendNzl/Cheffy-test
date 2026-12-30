'use strict';
// The setup form, and what it says about diets and allergies: nothing of that may get lost on the way

const { test } = require('node:test');
const assert = require('node:assert/strict');

const form = import('../web/src/helpers/setupForm.js'), needs = import('../web/src/helpers/needs.js');
const { needsIn, ALLERGIES } = require('../utils/food-needs');

test('every answer in the form goes to the account and comes back', async () => {
  const { STANDARD, formFrom, profileOf } = await form;
  const filled = Object.fromEntries(Object.entries(STANDARD).map(([name, value]) => [name, Array.isArray(value) ? ['milk', 'egg'] : typeof value === 'number' ? 5 : `my ${name}`]).concat([['country', 'NZ'], ['store', 'New World']])); // those have to go together
  const kept = JSON.parse(JSON.stringify(profileOf(filled, { calories: 2000, protein: 100, fat: 60, carbs: 200 })));
  assert.deepEqual(formFrom(kept), filled);
  assert.deepEqual(kept.nutritionalTargets, { calories: 2000, protein: 100, fat: 60, carbs: 200 });
});
test('a profile from before there were allergies opens with none, and isn\'t saved again for that', async () => {
  const { STANDARD, formFrom, profileOf } = await form;
  const { diet, allergies, avoid, focus, focusParts, ...before } = profileOf(STANDARD, {});
  const loaded = formFrom(before);
  assert.deepEqual([loaded.diet, loaded.allergies, loaded.avoid, loaded.focus, loaded.focusParts], ['', [], '', '', []]);
  assert.deepEqual(formFrom({ allergies: 'milk', focusParts: null }).allergies, []);
  assert.deepEqual(profileOf(loaded, {}), profileOf(STANDARD, {}));
});
test('opening a plan never changes what someone is allergic to', async () => {
  const { STANDARD, withPlanForm } = await form;
  const now = { ...STANDARD, diet: 'vegetarian', allergies: ['milk'], avoid: 'mushrooms', days: 7 };
  const opened = withPlanForm(now, { ...STANDARD, days: 3, store: 'Coles', diet: '', allergies: [], avoid: '' });
  assert.deepEqual([opened.diet, opened.allergies, opened.avoid, opened.days, opened.store], ['vegetarian', ['milk'], 'mushrooms', 3, 'Coles']);
  assert.deepEqual(withPlanForm(now, null), now);
});
test('the app and the server have the same allergies', async () => {
  const { ALLERGIES: shown, DIETS, needsOf } = await needs;
  assert.deepEqual(shown.map(({ id }) => id).sort(), [...ALLERGIES].sort());
  for (const { value } of DIETS.filter((diet) => diet.value)) assert.equal(needsIn(needsOf({ diet: value })).diet, value);
  assert.deepEqual(needsOf({ name: 'Cori', weight: '80', diet: 'vegan', allergies: ['egg'], avoid: ' olives ' }), { diet: 'vegan', allergies: ['egg'], avoid: 'olives' });
  assert.equal(needsOf({ diet: '', allergies: [], avoid: ' ' }), null);
});
test('an allergy written under meal inspiration is noticed, until it\'s set', async () => {
  const { needsSaid } = await needs;
  assert.deepEqual(needsSaid('Curries, but I am allergic to peanuts', {}), ['an allergy']);
  assert.deepEqual(needsSaid('gluten-free pasta and vegan burgers', {}), ['gluten free', 'vegan']);
  assert.deepEqual(needsSaid('gluten-free pasta and vegan burgers', { diet: 'vegan', allergies: ['gluten'] }), []);
  assert.deepEqual(needsSaid('I\'m coeliac', { allergies: ['milk'] }), ['gluten free']);
  assert.deepEqual(needsSaid('Steak with chips', {}), []);
  assert.deepEqual(needsSaid('allergic to nuts', { allergies: ['peanut'] }), []);
});
test('the plan says what was kept out, what it couldn\'t use, and what it was never checked for', async () => {
  const { needsRows, notCheckedFor, describeNeeds } = await needs;
  const about = { needs: { diet: 'vegetarian', allergies: ['gluten'], avoid: ['mushrooms'], notUsed: [{ food: 'prawns', say: 'shellfish', why: 'diet' }], unsure: [{ food: 'taco seasoning', say: 'gluten' }, { food: 'beef stock', say: 'meat' }] } };
  assert.equal(describeNeeds(about.needs), 'Vegetarian, no gluten or wheat, no mushrooms');
  const rows = needsRows(about), text = JSON.stringify(rows);
  assert.match(text, /Prawns \(shellfish\)/); assert.match(text, /Taco seasoning and beef stock[^"]*gluten or meat/); assert.match(text, /read the pack/i);
  assert.equal(needsRows({ needs: null }), null);
  assert.equal(needsRows(undefined), null);
  assert.deepEqual(notCheckedFor(about, { diet: 'vegetarian', allergies: ['gluten', 'milk'], avoid: 'mushrooms' }), ['milk']);
  assert.deepEqual(notCheckedFor(about, { diet: 'vegan', allergies: [], avoid: 'mushrooms, olives' }), ['a vegan diet', 'olives']);
  assert.deepEqual(notCheckedFor(undefined, { diet: '', allergies: ['egg'], avoid: '' }), ['egg']); // a plan from before
  assert.deepEqual(notCheckedFor({ needs: null }, { diet: '', allergies: [], avoid: '' }), []);
  assert.deepEqual(notCheckedFor({ needs: { diet: 'vegan', allergies: [], avoid: [] } }, { diet: 'vegetarian', allergies: ['milk'], avoid: '' }), []); // that had none of it either
});
test('whether they can have a product is kept with it, also when its label can\'t be read', async () => {
  const { withLabelRead } = await import('../web/src/helpers/nutrition.js');
  const plan = { mealPlan: [], results: { stock: { currentSelectionURL: 'a', allProducts: [{ url: 'a' }, { url: 'b' }], facts: { source: 'table' } } } }, checked = { checkedFor: 'x', problem: { say: 'gluten', why: 'allergy' }, traces: [], open: [] };
  const read = withLabelRead(plan, 'stock', 'b', { label: { nutrients: [] }, asked: true, facts: {}, checked }).results.stock.allProducts;
  assert.deepEqual(read, [{ url: 'a' }, { url: 'b', label: { nutrients: [] }, ...checked }]);
  const not = withLabelRead(plan, 'stock', 'b', { label: null, asked: false, facts: {}, checked: { ...checked, problem: null, open: ['gluten'] } }).results.stock.allProducts;
  assert.deepEqual([not[1].label, not[1].open], [undefined, ['gluten']]);
});
