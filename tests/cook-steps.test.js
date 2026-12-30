'use strict';
// What a recipe's steps say (web/src/helpers/steps.js): their times, their titles, where in the kitchen they happen and
// which foods are in them. The steps here are from real plans.

const { test } = require('node:test');
const assert = require('node:assert/strict');
const steps = import('../web/src/helpers/steps.js');

const meal = (items, instructions, more = {}) => ({ name: 'Dinner', items: items.map((key) => ({ key, qty: 100, unit: 'g' })), instructions, ...more });

const KOFTA = meal(['lean beef mince', 'white rice', 'cucumber', 'tomatoes', 'greek yoghurt', 'olive oil', 'garlic', 'lemon juice', 'ground cumin', 'ground coriander', 'salt', 'black pepper'], [
  'For the rice: Wash the rice. Put 165g dry white rice and 330ml water in a small saucepan with 0.4g of the salt; bring to a boil, cover, then turn the heat low and simmer for 12 minutes, until the water is absorbed and the grains are tender. Take off the heat and leave covered for 5 minutes.',
  'For the kofta: While the rice cooks, wash the cucumber and tomatoes. Finely grate the garlic; divide it into two portions. In a bowl, mix the beef mince with the cumin, coriander, black pepper, 0.4g salt and half the garlic. Shape into two oval kofta, then wash your hands, knife and board after handling the raw beef.',
  'Heat the olive oil in a frying pan over medium-high heat. Add the kofta with space between them and sear for 2–3 minutes per side, turning until well browned. Lower the heat to medium and cook, turning occasionally, for about 5 minutes more, until the centres reach 71°C.',
  'For the salad: Dice the cucumber and tomatoes. Toss them together with 0.2g salt and half the lemon juice; leave to sit while the kofta finish cooking.',
  'For the yoghurt sauce: Stir the Greek yoghurt with the remaining garlic, remaining lemon juice and remaining 0.2g salt until smooth. Taste the salad and sauce; if either tastes flat, add a little more lemon juice from the measured amount, balancing the amount used between them.',
  'Rest the kofta for 3 minutes. Fluff the rice with a fork, then serve with the kofta, salad and yoghurt sauce.',
], { name: 'Lebanese Spiced Beef Kofta With Rice' });

const CHILLI = meal(['canned kidney beans', 'rice', 'canned diced tomatoes', 'red capsicum', 'brown onion', 'garlic', 'ground cumin', 'smoked paprika', 'chilli flakes', 'olive oil', 'salt', 'black pepper'], [
  'Wash the capsicum. Dice it and the onion, and mince the garlic. Drain the kidney beans and rinse them; set aside. Rinse the rice until the water runs mostly clear.',
  'Put 55g dry rice in a small saucepan with 120ml water and a pinch of the salt. Bring to a boil over high heat, cover and simmer on low for 12–15 minutes, until the water is absorbed and the rice is tender. Take off the heat and leave covered.',
  'While the rice cooks, heat the olive oil in a frying pan over medium-high heat. Add the onion and capsicum with some of the salt and black pepper; cook for 5–7 minutes, stirring occasionally, until softened and browned at the edges.',
  'Add the garlic, ground cumin, smoked paprika and chilli flakes. Stir for about 30 seconds, until fragrant, then add the diced tomatoes and kidney beans. Stir in the remaining salt and black pepper.',
  'Simmer the chilli over medium-low heat for 8–10 minutes, stirring now and then, until thick and hot throughout. If it sticks, loosen the browned bits with 15ml water and stir them into the sauce.',
  'Taste the chilli and rice; if the flavour seems flat, add a little more salt from the measured amount if any remains. Serve the chilli over the rice.',
], { name: 'Smoky Bean Chilli with Rice' });

test('every time in a step gets a label and a length in seconds', async () => {
  const { timesIn } = await steps;
  const read = (text) => timesIn(text).map(({ label, seconds }) => [label, seconds]);
  assert.deepEqual(read(KOFTA.instructions[0]), [['12 min', 720], ['5 min', 300]]);
  assert.deepEqual(read('Add the garlic and cook for about 30 seconds, until fragrant.'), [['30 sec', 30]]);
  assert.deepEqual(read('Boil until tender, about 12-15 minutes.'), [['12–15 min', 720]]);
  assert.deepEqual(read('Sear for 2 to 3 minutes per side.'), [['2–3 min', 120]]);
  assert.deepEqual(read('Roast for 1 hour and 15 minutes.'), [['1 hr 15 min', 4500]]);
  assert.deepEqual(read('Roast for 1½ hours, or 1.5 hours in a small oven.'), [['1 hr 30 min', 5400], ['1 hr 30 min', 5400]]);
  assert.deepEqual(read('Simmer for 1–2 hours.'), [['1–2 hr', 3600]]);
  assert.deepEqual(read('Chill for half an hour, then rest one minute.'), [['30 min', 1800], ['1 min', 60]]);
});

test('a time that says how often or when, or gives no number, is not something to time', async () => {
  const { timesIn } = await steps;
  const read = (text) => timesIn(text).map(({ label }) => label);
  assert.deepEqual(read('Cover and cook for 50 to 60 minutes, stirring every 10 minutes, until tender.'), ['50–60 min']);
  assert.deepEqual(read('About 5 minutes before the stew is done, warm the wraps for 30 to 60 seconds each side.'), ['30–60 sec']);
  assert.deepEqual(read('Let it brown for 2–3 minutes before breaking it up.'), ['2–3 min']);
  assert.deepEqual(read('Cover and refrigerate overnight, then leave it for a few minutes.'), []);
  assert.deepEqual(read('Heat the oven to 220°C and use 60ml of the 2 minute noodles.'), []);
  assert.deepEqual(read('Cooking instructions could not be generated for this meal.'), []);
});

test('the words of a step are all still there, with the times and the amounts marked', async () => {
  const { marksIn } = await steps;
  const line = 'Put 165g dry white rice and 1.5L water in a pan at 180°C and simmer for 12–15 minutes.';
  const marks = marksIn(line);
  assert.equal(marks.map(({ text }) => text).join(''), line);
  assert.deepEqual(marks.filter(({ is }) => is === 'time').map(({ text }) => text), ['12–15 minutes']);
  assert.deepEqual(marks.filter(({ is }) => is === 'amount').map(({ text }) => text), ['165g', '1.5L', '180°C']);
  // How often to stir is worth seeing, but it isn't a time to wait
  assert.deepEqual(marksIn('Stir every 10 minutes.').map(({ is }) => is).filter(Boolean), ['amount']);
});

test('a step is read a sentence at a time, and the part it is for comes off the front', async () => {
  const { readSteps } = await steps;
  const [rice, , sear] = readSteps(KOFTA);
  assert.equal(rice.part, 'For the rice');
  assert.deepEqual(rice.lines.map((line) => line.slice(0, 14)), ['Wash the rice.', 'Put 165g dry w', 'Take off the h']);
  assert.equal(sear.part, null);
  // Nothing is lost
  assert.equal(`${rice.part}: ${rice.lines.join(' ')}`, KOFTA.instructions[0]);
  assert.equal(sear.lines.join(' '), KOFTA.instructions[2]);
  // Not after a decimal, and a small first letter is put right
  const [grate] = readSteps(meal(['tasty cheese'], ['grate 0.5 cup of the tasty cheese (approx. 40g) into a bowl! Set aside.']));
  assert.deepEqual(grate.lines, ['Grate 0.5 cup of the tasty cheese (approx. 40g) into a bowl!', 'Set aside.']);
});

test("a step's title is the main thing to do in it, in the recipe's own words", async () => {
  const { readSteps } = await steps;
  assert.deepEqual(readSteps(KOFTA).map(({ title }) => title), ['Simmer the rice', 'Mix the beef mince', 'Sear the kofta', 'Dice the cucumber and tomatoes', 'Stir the Greek yoghurt', 'Serve']);
  assert.deepEqual(readSteps(CHILLI).map(({ title }) => title), ['Dice the capsicum and onion', 'Simmer the rice', 'Cook the onion and capsicum', 'Stir the garlic', 'Simmer the chilli', 'Serve']);
  const titleOf = (items, text, last = false) => readSteps(meal(items, last ? ['Wash it.', text] : [text, 'Serve it.'])).at(last ? -1 : 0).title;
  assert.equal(titleOf(['banana'], 'Wash the banana, then slice it.'), 'Slice the banana');
  assert.equal(titleOf(['carrots'], 'Wash the carrots and grate them finely.'), 'Grate the carrots');
  assert.equal(titleOf(['salmon fillets'], 'Roast the salmon for 10–14 minutes, until opaque and flaky and its centre reaches 63°C. Let it rest while you finish the pasta.'), 'Roast the salmon');
  assert.equal(titleOf(['wholemeal pasta', 'olive oil'], 'Cook the 170g dry wholemeal pasta in the boiling water until tender but still slightly firm, about 9–12 minutes, then drain, reserving 60ml pasta water. While it cooks, heat the olive oil in a wide pan over medium-high heat.'), 'Cook the wholemeal pasta');
  assert.equal(titleOf(['wholemeal bread'], 'Toast the wholemeal bread until golden and crisp.'), 'Toast the wholemeal bread');
  assert.equal(titleOf(['wholemeal bread', 'free range eggs'], 'Toast 1 slice of wholemeal bread until golden. Wash the egg, then crack 1 free range egg into a small bowl and beat with 1g salt and 1g black pepper.'), 'Toast the wholemeal bread');
  assert.equal(titleOf(['bananas', 'low fat milk', 'rolled oats', 'cocoa powder'], 'Add the banana, 135ml low fat milk, 14g dry rolled oats and 7g cocoa powder to a blender. Blend until smooth, about 30 seconds.'), 'Blend until smooth');
  assert.equal(titleOf(['bananas', 'rolled oats'], 'Cover and refrigerate overnight, then top with the remaining banana before serving.', true), 'Refrigerate overnight');
  assert.equal(titleOf(['bananas'], 'Wash the banana, then peel and slice it.'), 'Slice the banana');
  assert.equal(titleOf(['eggs'], 'Lower the pan to medium, add the eggs and stir for 2–3 minutes until softly set.'), 'Stir the eggs');
  assert.equal(titleOf(['rice'], 'Put 75g dry rice in a saucepan with 150ml water, bring to a boil, cover and simmer over low heat for 12–15 minutes.'), 'Simmer the rice');
  assert.equal(titleOf(['cheddar cheese'], 'Grate or finely chop the 50g cheddar cheese.'), 'Chop the cheddar cheese');
  assert.equal(titleOf(['worcestershire sauce', 'beef stock'], 'Pour in the 14ml worcestershire sauce and scrape the bottom of the pan.'), 'Pour in the worcestershire sauce');
  // What's brown is the onion, and nobody toasts here
  assert.equal(titleOf(['carrot', 'brown onion'], 'Dice the carrot and brown onion.'), 'Dice the carrot and brown onion');
  assert.equal(titleOf(['eggs', 'bread'], 'Peel the eggs and toast.'), 'Peel the eggs and toast');
});

test('a title is never long, and a step nobody can sum up has none', async () => {
  const { readSteps } = await steps;
  const [mix] = readSteps(meal(['rolled oats', 'greek yoghurt', 'low fat milk', 'honey'], ['In a bowl, stir together 130g dry rolled oats, 145g Greek yoghurt, 240ml low-fat milk and 14g honey until evenly combined.', 'Serve.']));
  assert.equal(mix.title, 'Stir the rolled oats');
  const [none] = readSteps(meal(['rice'], ['Cooking instructions could not be generated for this meal. Please rely on standard cooking methods for the ingredients listed.']));
  assert.equal(none.title, null);
  assert.equal(none.place, null);
  assert.deepEqual(readSteps({ name: 'Old meal' }), []);
  assert.deepEqual(readSteps({ instructions: ['', null, '  '] }), []);
});

test('where in the kitchen each step happens', async () => {
  const { readSteps } = await steps;
  const places = (one) => readSteps(one).map(({ place, vessel }) => (vessel ? `${place} ${vessel}` : place));
  assert.deepEqual(places(KOFTA), ['hob pot', 'bowl', 'hob pan', 'board', 'bowl', 'table']);
  assert.deepEqual(places(CHILLI), ['board', 'hob pot', 'hob pan', 'hob pan', 'hob pan', 'table']);
  const ROAST = meal(['salmon fillets', 'wholemeal pasta', 'baby spinach', 'garlic', 'salt', 'black pepper'], [
    'Heat the oven to 220°C. Wash the spinach and lemon, then finely chop the garlic.',
    'For the salmon: Pat the salmon dry with paper towel, season it with part of the salt and pepper, and place it on a baking tray. Wash your hands, knife and board after handling the raw salmon.',
    'Roast the salmon for 10–14 minutes, until opaque and flaky and its centre reaches 63°C. Let it rest while you finish the pasta.',
    'For the pasta: Bring 1.5L water to a boil, add the remaining salt and the dry wholemeal pasta, and cook until tender but still pleasantly firm, about 9–12 minutes. Drain, reserving 60ml pasta water.',
    'Serve the pasta with the rested salmon.',
  ]);
  assert.deepEqual(places(ROAST), ['board', 'oven', 'oven', 'hob pot', 'table']);
  // A sauce stirred together while something cooks is in a bowl. One stirred into the pan is in the pan.
  const THAI = meal(['beef mince', 'rice', 'green beans', 'fish sauce', 'lime juice', 'chilli flakes'], [
    'Put 50g dry rice in a small saucepan with 120ml water. Bring to a boil, cover and cook on low for 12–15 minutes.',
    'While the rice cooks, stir together the fish sauce, lime juice, chilli flakes and black pepper. It should taste salty, tangy and gently hot.',
    'Crumble the beef mince into a hot pan in a single layer. Brown over medium-high heat for 4–5 minutes, turning once; wash your hands, knife and board after handling the raw beef.',
    'Stir in the fish sauce mixture until everything is glossy.',
    'Serve over the rice.',
  ]);
  assert.deepEqual(places(THAI), ['hob pot', 'bowl', 'hob pan', 'hob pan', 'table']);
  assert.deepEqual(places(meal(['bananas', 'milk'], ['Add the banana and milk to a blender. Blend until smooth.', 'Cover and chill for 1 hour.', 'Toast the bread.', 'Pour into a glass and serve.'])), ['blender', 'fridge', 'toaster', 'table']);
});

test('the pan fills up from step to step, and starts again when it is another one', async () => {
  const { readSteps } = await steps;
  const [, , onion, tomatoes, simmer] = readSteps(CHILLI);
  assert.deepEqual(onion.foods.map(({ key }) => key), ['red capsicum', 'brown onion', 'olive oil', 'salt', 'black pepper']);
  assert.ok(tomatoes.foods.length > onion.foods.length && tomatoes.foods.some(({ key }) => key === 'canned kidney beans'));
  assert.deepEqual(simmer.foods, tomatoes.foods);
  const [rice, mix, sear, salad, sauce, serve] = readSteps(KOFTA);
  assert.deepEqual(rice.foods.map(({ key }) => key), ['white rice', 'salt']);
  assert.ok(mix.foods.some(({ key }) => key === 'lean beef mince') && !mix.foods.some(({ key }) => key === 'white rice'), 'what cooks meanwhile is somewhere else');
  assert.ok(sear.foods.some(({ key }) => key === 'lean beef mince'), 'the kofta are the mince from the step before');
  assert.ok(!sear.foods.some(({ key }) => key === 'white rice'));
  assert.deepEqual(salad.foods.map(({ key }) => key), ['cucumber', 'tomatoes', 'lemon juice', 'salt']);
  assert.deepEqual(sauce.foods.map(({ key }) => key), ['greek yoghurt', 'garlic', 'lemon juice', 'salt']);
  assert.equal(serve.foods.length, KOFTA.items.length);
});

test('how high the heat is: what it is turned to for the cooking, not on the way there', async () => {
  const { readSteps } = await steps;
  assert.deepEqual(readSteps(KOFTA).map(({ heat }) => heat), [1, 0, 3, 0, 0, 0]);
  assert.deepEqual(readSteps(CHILLI).map(({ heat }) => heat), [0, 1, 3, 3, 1, 0]);
  const [off] = readSteps(meal(['basil'], ['Take the pan off the heat and stir in the basil.', 'Serve.']));
  assert.equal(off.heat, 0);
});

// ── While cooking ──
test('a time to wait for says what for, in the words of the step', async () => {
  const { readSteps } = await steps, timers = (at) => readSteps(KOFTA)[at].timers.map(({ what, label, seconds, upTo }) => [what, label, seconds, upTo]);
  assert.deepEqual(timers(0), [['Simmer', '12 min', 720, 720], ['Leave', '5 min', 300, 300]]);
  assert.deepEqual(timers(2), [['Sear', '2–3 min a side', 120, 180], ['Cook', '5 min', 300, 300]]);
  assert.deepEqual(timers(3), []);
  assert.deepEqual(timers(5), [['Rest', '3 min', 180, 180]]);
});
test('the foods that come in at a step are there once, and it says when there is more of one to come', async () => {
  const { readSteps } = await steps, needs = readSteps(KOFTA).map(({ needs: all }) => all.map(({ item, isSplit }) => `${item.key}${isSplit ? ' (split)' : ''}`));
  assert.deepEqual(needs[0], ['white rice', 'salt (split)']);
  assert.ok(needs[1].includes('lean beef mince') && needs[1].includes('garlic (split)') && needs[1].includes('ground cumin'), needs[1].join());
  assert.deepEqual(needs[2], ['olive oil']);
  assert.deepEqual(needs[5], []); // all of it is there by then
  assert.equal(new Set(needs.flat().map((name) => name.replace(' (split)', ''))).size, needs.flat().length);
});
test("the chef's notes come up at the step they're about", async () => {
  const { stepOfNote } = await import('../web/src/helpers/chefNotes.js'), { readSteps } = await steps, all = readSteps(KOFTA);
  assert.equal(stepOfNote({ id: 'plate', text: 'Sauce first.' }, all), 5);
  assert.equal(stepOfNote({ id: 'key', text: 'Sear the kofta without moving them. If they stick, the frying pan was not hot enough.' }, all), 2);
  assert.equal(stepOfNote({ id: 'key', text: 'Taste as you go.' }, all), -1); // could be any
  assert.equal(stepOfNote({ id: 'why', text: 'Sear the kofta in a frying pan.' }, all), -1); // that's to read, not to do
});
test('a food that is only going on meanwhile does not come in there, and what stands next to "remaining" is not split', async () => {
  const { readSteps } = await steps, all = readSteps(meal(['salmon fillets', 'wholemeal pasta', 'salt', 'black pepper'], [
    'Season the salmon with some of the salt and pepper.', 'Roast the salmon for 10 minutes. Let it rest while you finish the pasta.', 'Bring 1L water to a boil, add the remaining salt and the dry wholemeal pasta, and cook for 9 minutes.', 'Serve.',
  ])).map(({ needs }) => needs.map(({ item, isSplit }) => `${item.key}${isSplit ? ' (split)' : ''}`));
  assert.deepEqual(all, [['salmon fillets', 'salt (split)', 'black pepper (split)'], [], ['wholemeal pasta'], []]);
});
