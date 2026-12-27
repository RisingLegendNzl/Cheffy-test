'use strict';
// The recipes of a plan (utils/recipe-writer.js): quickly, once for every dish, and asked again only when something's really wrong

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { answer } = require('./stand-ins');
const { recipeWriter } = require('../utils/recipe-writer');
const { recipePrompt } = require('../utils/plan-prompts');
const { needsIn } = require('../utils/food-needs');

const item = (key, qty_value, qty_unit = 'g', more) => ({ key, normalizedKey: key.replace(/ /g, '_'), qty_value, qty_unit, stateHint: 'as_pack', ...more });
const TOAST = (more = {}) => ({ type: 'Breakfast', name: 'Eggs on Toast', dish: 'eggs', level: 'simple', items: [item('free range eggs', 2, 'egg'), item('wholemeal bread', 2, 'slice'), item('olive oil', 5, 'ml'), item('salt', 1), item('black pepper', 1)], ...more });
const GOOD = { name: 'Eggs on Toast', description: 'Soft eggs on crisp toast.', instructions: ['Toast the 2 slices of wholemeal bread.', 'Heat the olive oil in a pan and fry the 2 eggs until the whites are set, about 3 minutes.', 'Season with the salt and black pepper, and serve on the toast.'], minutes: 10, water: 0 };

async function write(meals, recipe) {
  const asked = [], said = [];
  answer.ai = (prompt, { model }) => { asked.push({ prompt, model }); return recipe(asked.length, prompt); };
  const events = [], writeRecipe = recipeWriter(meals.length, { formData: {}, limits: needsIn({}), models: ['gpt-6-luna', 'gpt-6.1-terra'], log: (text) => said.push(text), sendEvent: (name, data) => events.push(data), giveUpAt: Date.now() + 60000 });
  await Promise.all(meals.map(writeRecipe));
  return { asked, said, events, meals };
}

test('a dish that\'s there on two days is written once, and both meals have the recipe', async () => {
  const { asked, meals, events } = await write([TOAST(), TOAST(), TOAST({ items: [...TOAST().items.slice(1), item('free range eggs', 3, 'egg')] })], () => GOOD);
  assert.equal(asked.length, 2); // the third has other amounts
  assert.deepEqual(meals[0].instructions, meals[1].instructions);
  assert.deepEqual([meals[1].description, meals[1].minutes], [GOOD.description, 10]);
  assert.deepEqual(events.at(-1), { done: 3, total: 3 });
});
test('a step too many is no reason to wait for another recipe, a food that isn\'t there is', async () => {
  const long = { ...GOOD, instructions: [...GOOD.instructions, 'Slice it.', 'Stack it.', 'Turn the plate.', 'Look at it.', 'Eat it.'] };
  const first = await write([TOAST()], () => long);
  assert.equal(first.asked.length, 1);
  assert.equal(first.meals[0].instructions.length, 8);
  const second = await write([TOAST()], (count) => (count === 1 ? { ...GOOD, instructions: [...GOOD.instructions, 'Top it with grated parmesan.'] } : GOOD));
  assert.deepEqual(second.asked.map(({ model }) => model), ['gpt-6-luna', 'gpt-6.1-terra']);
  assert.ok(!/parmesan/.test(second.meals[0].instructions.join(' ')));
});
test('salt and pepper that the steps forgot are put in, without asking again', async () => {
  const { asked, meals } = await write([TOAST()], () => ({ ...GOOD, instructions: [...GOOD.instructions.slice(0, 2), 'Serve the eggs on the toast.'] }));
  assert.equal(asked.length, 1);
  assert.match(meals[0].instructions.join(' '), /salt and black pepper/);
  assert.match(meals[0].instructions.at(-1), /Serve the eggs on the toast\.$/); // before it's served
});
test('a splash of water, or a word too many in the description, is put right without asking again', async () => {
  const first = await write([TOAST()], () => ({ ...GOOD, instructions: [GOOD.instructions[0], 'Heat the olive oil in a pan and fry the 2 eggs, with a splash of water and the lid on, for 3 minutes.', GOOD.instructions[2]] }));
  assert.equal(first.asked.length, 1);
  assert.match(first.meals[0].instructions[1], /a splash of water \(30ml\) and the lid on/);
  assert.equal(first.meals[0].water, 30);
  const second = await write([TOAST()], () => ({ ...GOOD, description: 'Soft eggs on crisp toast. Finished with melted cheddar cheese.' })), third = await write([TOAST()], () => ({ ...GOOD, description: 'Soft eggs and avocado on crisp toast.' }));
  assert.deepEqual([second.asked.length, second.meals[0].description], [1, 'Soft eggs on crisp toast.']);
  assert.deepEqual([third.asked.length, third.meals[0].description], [1, 'Made with free range eggs and wholemeal bread.']);
});
test('nobody\'s told to wash their hands after toast', async () => {
  const { asked, meals } = await write([TOAST({ name: 'Garlic Toast', items: [item('wholemeal bread', 2, 'slice'), item('garlic', 5), item('olive oil', 5, 'ml')] })], () => ({ ...GOOD, description: 'Crisp and garlicky.', instructions: ['Grate the garlic and stir it into the olive oil. Wash your hands, knife and board after handling the raw garlic.', 'Toast the wholemeal bread for 3 minutes, and brush it with the oil.'] }));
  assert.equal(asked.length, 1);
  assert.equal(meals[0].instructions[0], 'Grate the garlic and stir it into the olive oil.');
});
test('what\'s next to the dish is said to be that', () => {
  const [{ parts: [{ text }] }] = recipePrompt(TOAST({ items: [...TOAST().items, item('bananas', 1, 'banana', { aside: true })] })).contents;
  assert.match(text, /1 banana, on the side/);
  assert.doesNotMatch(text, /wholemeal bread, on the side/);
});
test('oats need something to cook in', async () => {
  const porridge = TOAST({ name: 'Porridge', items: [item('rolled oats', 80, 'g', { stateHint: 'dry' }), item('low fat milk', 240, 'ml'), item('honey', 10)] });
  const { meals } = await write([porridge], () => ({ name: 'Porridge', description: 'Creamy.', instructions: ['Simmer the oats in the milk for 5 minutes.', 'Drizzle with the honey.'], minutes: 8, water: 0 }));
  assert.equal(meals[0].instructions.length, 2);
});
const STEW = (name, meat, more = {}) => ({ type: 'Dinner', name, dish: name, level: 'intermediate', items: [item(meat, 180), item('potatoes', 250), item('beef stock', 300, 'ml'), item('garlic', 5), item('salt', 1), item('black pepper', 1)], ...more });
const stewed = (minutes, meat) => ({ name: 'x', description: 'Tender meat in a rich gravy.', instructions: [`Season the ${meat} with the salt and black pepper, brown it in a pot and add the garlic.`, 'Pour in the beef stock and loosen what sticks to the pot.', `Cover and simmer very gently for ${minutes} minutes, until it falls apart and the centre is at least 71°C.`, 'Add the washed potatoes for the last 30 minutes, and serve.'], minutes: minutes + 25, water: 0 });
test('a slow-cooked dish is written as one, whatever its level says about the time', async () => {
  const slowly = /COOKED SLOWLY[\s\S]*1\.5 to 2\.5 hours/, prompt = (meal) => recipePrompt(meal).systemInstruction.parts[0].text;
  for (const [name, meat] of [['Slow-Braised Lebanese Beef with Potatoes', 'diced beef'], ['Beef Stew with Potatoes', 'diced beef'], ['Lamb Tagine', 'lamb shoulder']]) assert.match(prompt(STEW(name, meat)), slowly, name);
  for (const [name, meat] of [['Chicken and Potato Stew', 'chicken thigh fillets'], ['Garlic Beef with Potatoes', 'beef mince']]) assert.doesNotMatch(prompt(STEW(name, meat)), slowly, name);
  const { asked, said, meals } = await write([STEW('Slow-Braised Beef with Potatoes', 'diced beef')], () => stewed(120, 'diced beef'));
  assert.equal(asked.length, 1);
  assert.equal(meals[0].minutes, 145);
  assert.ok(!said.some((text) => /isn't quite as asked/.test(text)), said.join('; ')); // 65 minutes is the most for this level otherwise
});
test('a braise that\'s done in a quarter of an hour is asked for again', async () => {
  const { asked, meals } = await write([STEW('Slow-Braised Beef with Potatoes', 'diced beef')], (count) => stewed(count === 1 ? 15 : 110, 'diced beef'));
  assert.equal(asked.length, 2);
  assert.equal(meals[0].minutes, 135);
});
