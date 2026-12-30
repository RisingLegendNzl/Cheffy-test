'use strict';
// The chef behind every question about food (utils/chef.js), the notes next to a recipe, menus with courses, and what someone's kitchen has

const { answer, quiet } = require('./stand-ins');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { menuPrompt, recipePrompt, swapRecipePrompt, swapCoachPrompt } = require('../utils/plan-prompts');
const { asksForCourses, isCourses, coursesIn } = require('../utils/chef');
const { notesIn, activeIn } = require('../utils/chef-notes');
const { equipmentIn } = require('../utils/equipment');
const { wishesIn } = require('../utils/wishes');
const { tidyDish } = require('../utils/dishes');
const { needsIn } = require('../utils/food-needs');
const { recipeWriter } = require('../utils/recipe-writer');

const LEVELS = ['instant', 'medium', 'high', 'xhigh'], NUMBERS = { calories: 700, protein: 40, fat: 22, carbs: 75 };
const item = (key, qty_value, qty_unit = 'g') => ({ key, normalizedKey: key.replace(/ /g, '_'), qty_value, qty_unit, stateHint: 'as_pack' });
const STEAK = { type: 'Dinner', name: 'Seared Steak with Garlic Potatoes', level: 'intermediate', items: [item('scotch fillet steak', 200), item('potatoes', 250), item('garlic', 5), item('lemon', 15), item('olive oil', 10, 'ml')] };
const rules = ({ systemInstruction }) => systemInstruction.parts[0].text, asked = ({ contents }) => contents[0].parts[0].text;
const menu = (thinking, more = {}) => menuPrompt({ types: ['Lunch', 'Dinner'], days: 3, formData: { eatingOccasions: '3', costPriority: 'Quality Focus' }, perMeal: { main: NUMBERS, snack: NUMBERS }, thinking, ...more });

test('the same chef thinks of the dishes, writes the recipes and judges the swaps', () => {
  const all = [menu('high'), recipePrompt(STEAK, [], {}, 'high'), swapRecipePrompt({ ...STEAK, instructions: ['Cook.'] }, { from: 'lamb', to: 'steak' }, { thinking: 'high' }), swapCoachPrompt({ food: 'garlic', meals: [], ideas: [], more: 0, needs: null })].map(rules);
  for (const text of all) {
    assert.match(text, /You are Cheffy, an exceptional executive chef/);
    for (const part of [/Michelin/, /food scientist/, /recipe developer/, /flavour specialist/, /fine-dining menus/, /cooking teacher/]) assert.match(text, part);
    for (const topic of [/umami/, /bitter/, /Texture/, /Temperature/, /Aroma/, /140°C/, /caramelises/, /gelatine/, /Starch thickens/, /split/, /The sauce/, /The plate/, /The work/, /season/]) assert.match(text, topic);
    assert.match(text, /never say that it's tested/); assert.match(text, /No made-up food facts/);
  }
  assert.equal(new Set(all.map((text) => text.slice(0, text.indexOf('HOW FAR YOU GO') > 0 ? 3000 : 3000))).size, 1); // the same start, which OpenAI keeps ready
});
test('each level cooks in its own way, in the menu and in the recipe', () => {
  for (const ask of [menu, (level) => recipePrompt(STEAK, [], {}, level)]) {
    const texts = LEVELS.map((level) => rules(ask(level)));
    assert.equal(new Set(texts).size, 4);
    texts.forEach((text, i) => assert.equal((text.match(/HOW FAR YOU GO: (?:INSTANT|MEDIUM|HIGH|EXTRA HIGH)/g) || []).join(), `HOW FAR YOU GO: ${['INSTANT', 'MEDIUM', 'HIGH', 'EXTRA HIGH'][i]}`));
  }
  assert.match(rules(menu('xhigh')), /whole menu[\s\S]*No main flavour, sauce, garnish or technique comes back/);
  for (const odd of [undefined, 'max', 'constructor']) assert.match(rules(menu(odd)), /INSTANT/);
});
test('how involved a meal may be, and what they can\'t have, count for more than the chef\'s ideas', () => {
  assert.match(rules(menu('xhigh')), /WHAT COMES FIRST[\s\S]*1\. What they can't eat[\s\S]*4\. Your own ideas/);
  assert.match(rules(recipePrompt({ ...STEAK, level: 'simple' }, [], {}, 'xhigh')), /HOW INVOLVED IT IS: SIMPLE/);
  assert.match(rules(recipePrompt(STEAK, [], {}, 'xhigh')), /poultry, mince and sausages 75°C, whole cuts of pork 70°C, whole cuts of beef and lamb 63°C/);
});

// ── Next to the steps ──
const about = { items: STEAK.items, limits: needsIn({}), thinking: 'xhigh' };
test('the harder it thinks the more there is to say next to the steps, and nothing for an instant one', () => {
  const shape = (level) => /"water":160(.*)\}$/.exec(rules(recipePrompt(STEAK, [], {}, level)))[1];
  assert.equal(shape('instant'), '');
  assert.deepEqual(LEVELS.slice(1).map((level) => Object.keys(JSON.parse(`{${shape(level).slice(1)}}`).notes)), [['key', 'ahead'], ['key', 'ahead', 'plate'], ['key', 'ahead', 'plate', 'why', 'pro']]);
});
test('a note with something wrong in it is left out, and the rest stays', () => {
  const notes = { key: 'A wet steak steams and stays grey. Pat it dry, and wait until the oil shimmers.', ahead: 'Rinse the raw steak the night before.', plate: 'Finish with shaved parmesan.', why: 'Tested in our kitchen: lemon cuts through the fat.', pro: 'A restaurant bastes it. Good for your heart too.', other: 'Hello.' };
  assert.deepEqual(notesIn({ notes }, about), { key: notes.key });
  assert.equal(notesIn({ notes }, { ...about, thinking: 'instant' }), null);
  for (const odd of [undefined, null, 'x', [], { key: 7 }, { key: 'None' }, { key: '' }]) assert.equal(notesIn({ notes: odd }, about), null);
  const long = notesIn({ notes: { why: 'Lemon lifts the fat. '.repeat(40) } }, about).why;
  assert.ok(long.length <= 320 && /\.$/.test(long));
  assert.equal(notesIn({ notes: { key: 'Whisk in the butter off the heat.' } }, { ...about, items: [...STEAK.items, item('butter', 10)], limits: needsIn({ diet: 'vegan' }) }), null);
});
test('the minutes at work are only said when there\'s a real wait', () => {
  assert.equal(activeIn({ active: 20 }, 60), 20);
  for (const [active, minutes] of [[25, 30], [70, 60], [0, 30], ['x', 30], [undefined, 30], [10, null]]) assert.equal(activeIn({ active }, minutes), null);
});
test('a meal gets its notes, and a recipe isn\'t asked again for a bad one', async () => {
  const steps = ['Pat the steak dry. Boil the potatoes in 1L water for 15 minutes, then crisp them in half the olive oil with the garlic.', 'Sear the steak in the rest of the oil for 3 minutes a side, to 63°C inside, and rest it for 4 minutes.', 'Wash your hands, knife and board.', 'Whisk the lemon into the pan juices, spoon it over and taste it.', 'Serve.'];
  let count = 0;
  answer.ai = () => { count += 1; return { name: STEAK.name, description: 'Crusty steak with crisp garlicky potatoes.', instructions: steps, minutes: 45, active: 20, water: 1000, notes: { key: 'A wet steak stays grey, so pat it dry.', plate: 'Shave over parmesan.' } }; };
  const meal = { ...STEAK }, write = recipeWriter(1, { formData: {}, limits: needsIn({}), models: ['gpt-6.2-sol', 'gpt-6-luna'], thinking: 'high', log: quiet, sendEvent: quiet });
  await write(meal);
  assert.equal(count, 1);
  assert.deepEqual([meal.minutes, meal.active, meal.notes], [45, 20, { key: 'A wet steak stays grey, so pat it dry.' }]);
});

// ── A menu with courses ──
test('a menu with courses is a wish of its own, as one dinner', () => {
  for (const [text, count] of [['a 3-course dinner', 3], ['five course tasting menu', 5], ['tasting menu', 4], ['a dégustation', 4], ['12 course menu', 5], ['multi-course dinner on Saturday', 3]]) {
    const [wish] = wishesIn(text);
    assert.ok(wish && asksForCourses(wish.said), text);
    assert.equal(coursesIn(text), count, text);
    assert.equal(wish.isMet({ name: 'Three-Course Dinner: Prawns, Lamb and Berries', foods: [] }), true);
    assert.equal(wish.isMet({ name: 'Lamb Stew', foods: [] }), false);
  }
  for (const no of ['main course salads', 'of course steak', 'tacos']) assert.equal(asksForCourses(no), false, no);
  const question = asked(menu('xhigh', { wishes: ['3-course dinner'] }));
  assert.match(question, /3 small courses/); assert.match(question, /leaves you wanting the next[\s\S]*palate never tires[\s\S]*comes twice/);
  assert.doesNotMatch(asked(menu('xhigh', { wishes: ['steak'] })), /courses/);
});
test('it can have garlic in one course and berries in another, and its recipe goes course by course', () => {
  const raw = { meal: 'Dinner', name: 'Three-Course Dinner: Prawns, Lamb and Berries', foods: { 'raw prawns': 80, garlic: 5, 'lamb cutlets': 150, potatoes: 150, 'fresh mint': 5, strawberries: 100, 'greek yoghurt': 60, honey: 10, 'olive oil': 15 } };
  const dish = tidyDish(raw, { types: ['Lunch', 'Dinner'] });
  assert.equal(dish.why, undefined);
  assert.ok(isCourses(dish.name) && dish.foods.some(({ name }) => name === 'strawberries'));
  assert.match(tidyDish({ ...raw, name: 'Garlic Lamb and Berry Salad' }, { types: ['Dinner'] }).why, /strawberries with/);
  const text = rules(recipePrompt({ ...STEAK, name: raw.name, level: 'advanced' }, [], {}, 'xhigh'));
  assert.match(text, /IT'S A MENU WITH COURSES[\s\S]*First course/); assert.doesNotMatch(text, /HOW INVOLVED IT IS/);
});

// ── Their kitchen ──
test('what they say about their kitchen reaches every recipe, and the rest doesn\'t', () => {
  assert.equal(equipmentIn('steak, mac & cheese. I only have an air fryer, no oven'), 'I only have an air fryer. no oven');
  for (const nothing of ['', undefined, 'bbq chicken, oven baked fish', 'tacos']) assert.equal(equipmentIn(nothing), '', String(nothing));
  const question = asked(recipePrompt(STEAK, [], { cuisine: 'curries. I don\'t have an oven' }, 'high'));
  assert.match(question, /About their kitchen they said: "I don't have an oven"/); assert.doesNotMatch(question, /curries/);
  assert.doesNotMatch(asked(recipePrompt(STEAK, [], { cuisine: 'curries' })), /kitchen/);
});
