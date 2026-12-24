'use strict';
// The menu after shopping: a dish that lost what it's made of makes room for one that can be made (utils/mend-menu.js)

require('./stand-ins');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { mendMenu } = require('../utils/mend-menu');
const { tidyWeek } = require('../utils/week-list');
const { needsIn } = require('../utils/food-needs');
const { openKitchen, makePlan, cook, LIST } = require('./stand-ins/kitchen');

const without = (...gone) => (name) => (gone.includes(name) ? null : name);

// ── What the AI says a dish is made of ──

const food = (key, role, amount = 300, days = [1, 2]) => ({ key, role, amount, days });
test('what a dish is made of goes by the names on the list, and so do the spare dishes', () => {
  const foods = [food('rolled oats', 'carbs'), food('low fat milk', 'dairy'), food('salmon fillets', 'protein'), food('potatoes', 'carbs'), food('canned chickpeas', 'protein'), food('jasmine rice', 'carbs'), food('garlic', 'flavour', 20), food('curry powder', 'flavour', 5), food('olive oil', 'fat', 50)];
  const { menu, spares } = tidyWeek({
    menu: [[{ dish: 'Porridge', made_of: ['oats', 'low fat milk'], taste: [] }, { dish: 'Salmon with Potatoes', made_of: ['salmon', 'potatoes', 'garlic', 'olive oil', 'moon cheese'], taste: ['garlic'] }, 'Dal']],
    spares: [{ dish: 'Chickpea Curry with Rice', made_of: ['chickpeas', 'rice'], taste: ['curry powder', 'saffron'] }, { dish: 'Rump Steak', made_of: ['rump steak'], taste: [] }, { dish: 'Heart-Healthy Rice', made_of: ['rice'] }], foods,
  }, { days: 1, meals: 3 });
  assert.deepEqual(menu[0].map(({ needs }) => needs), [['rolled oats', 'low fat milk'], ['salmon fillets', 'potatoes'], []]);
  assert.deepEqual(spares.map(({ name, needs, taste }) => [name, needs, taste]), [['Chickpea Curry with Rice', ['canned chickpeas', 'jasmine rice', 'curry powder'], ['curry powder']], ['Rice', ['jasmine rice'], []]]);
});
test('a dish that is named after its paste or its sauce can\'t be made without that', () => {
  const foods = [food('chicken thigh', 'protein'), food('jasmine rice', 'carbs'), food('red curry paste', 'flavour', 50), food('curry powder', 'flavour', 10), food('basil pesto', 'flavour', 60), food('soy sauce', 'flavour', 30), food('lemon', 'flavour', 60), food('ground cumin', 'flavour', 5)];
  const { menu } = tidyWeek({ menu: [[
    { dish: 'Thai Red Chicken Curry', made_of: ['chicken thigh', 'jasmine rice'], taste: ['red curry paste', 'lemon'] }, { dish: 'Curried Chicken Rice', made_of: ['chicken thigh'], taste: ['curry powder'] }, { dish: 'Pesto Chicken', made_of: ['chicken thigh'], taste: ['basil pesto', 'lemon'] },
    { dish: 'Lemon Cumin Chicken', made_of: ['chicken thigh'], taste: ['lemon', 'ground cumin'] }, { dish: 'Spiced Chicken Rice', made_of: ['chicken thigh', 'jasmine rice'], taste: ['curry powder', 'soy sauce'] },
  ]], foods }, { days: 1, meals: 5 });
  assert.deepEqual(menu[0].map(({ needs }) => needs.filter((name) => !/chicken|rice/.test(name))), [['red curry paste'], ['curry powder'], ['basil pesto'], [], []]);
  const listed = foods.map((one) => ({ ...one, days: [1] })), [curry, , , lemon] = menu[0];
  assert.deepEqual(namesOf(mendMenu({ menu: [[OATS, curry]], spares: [lemon], listed, nameFor: without('red curry paste') }).menu), [['Porridge', 'Lemon Cumin Chicken']]);
});
test('a dish that\'s made of something they can\'t have goes, not only the food', () => {
  const foods = [food('rice noodles', 'carbs'), food('peanut butter', 'fat'), food('firm tofu', 'protein'), food('jasmine rice', 'carbs')], limits = needsIn({ allergies: ['peanut'] });
  const { menu, spares, foods: allowed } = tidyWeek({ foods, menu: [['Rice Porridge', { dish: 'Satay Noodles', made_of: ['rice noodles', 'peanut butter'] }, { dish: 'Crisp Tofu Rice', made_of: ['firm tofu', 'jasmine rice'] }]], spares: [{ dish: 'Peanut Rice', made_of: ['jasmine rice', 'peanut butter'] }, { dish: 'Tofu Noodles', made_of: ['firm tofu', 'rice noodles'] }] }, { days: 1, meals: 3, limits });
  assert.ok(!allowed.some(({ key }) => /peanut/.test(key)));
  assert.deepEqual(spares.map(({ name }) => name), ['Tofu Noodles']);
  const names = allowed.map(({ key }) => key), { menu: mended } = mendMenu({ menu, spares, listed: allowed, nameFor: (name) => (names.includes(name) ? name : null) });
  assert.deepEqual(namesOf(mended), [['Rice Porridge', 'Tofu Noodles', 'Crisp Tofu Rice']]);
});
test('an answer without that is fine too', () => {
  const { menu, spares } = tidyWeek({ menu: [['Porridge', { dish: 'Dal', taste: ['garlic'] }]], foods: [food('red lentils', 'protein'), food('garlic', 'flavour', 5)] }, { days: 1, meals: 3 });
  assert.deepEqual([menu[0].map(({ needs }) => needs), spares], [[[], []], []]);
});

// ── After shopping ──

const listed = [food('rolled oats', 'carbs', 300, [1, 2, 3]), food('salmon fillets', 'protein', 150, [1]), food('chicken thighs', 'protein', 500, [2, 3]), food('jasmine rice', 'carbs', 300, [1, 2]), food('potatoes', 'carbs', 600, [3]), food('broccoli', 'veg', 300, [1, 3]), food('canned chickpeas', 'protein', 400, [2]), food('coriander', 'flavour', 20, [1])];
const dish = (name, needs, taste = []) => ({ name, needs, taste });
const [OATS, SALMON, ROAST, RICE, CURRY] = [dish('Porridge', ['rolled oats']), dish('Teriyaki Salmon', ['salmon fillets', 'jasmine rice', 'broccoli'], ['coriander']), dish('Roast Chicken', ['chicken thighs', 'potatoes', 'broccoli']), dish('Chicken Rice', ['chicken thighs', 'jasmine rice']), dish('Chickpea Curry', ['canned chickpeas', 'jasmine rice'])];
const MENU = [[OATS, CURRY, SALMON], [OATS, CURRY, RICE], [OATS, RICE, ROAST]];
const namesOf = (menu) => menu.map((day) => day.map(({ name }) => name));

test('a menu that can be made stays as it is', () => {
  const { menu, days } = mendMenu({ menu: MENU, spares: [CURRY], listed, nameFor: without() });
  assert.deepEqual(menu, MENU);
  assert.deepEqual(days.get('broccoli'), [1, 3]);
});
test('a dish that lost its main food makes room for a spare, and only that one', () => {
  const spare = dish('Paprika Chicken with Potatoes', ['chicken thighs', 'potatoes'], []);
  const { menu, days, needed } = mendMenu({ menu: MENU, spares: [dish('Tuna Pasta', ['tuna', 'pasta']), spare], listed, nameFor: without('salmon fillets', 'tuna', 'pasta') });
  assert.deepEqual(namesOf(menu), [['Porridge', 'Chickpea Curry', 'Paprika Chicken with Potatoes'], ...namesOf(MENU).slice(1)]);
  assert.deepEqual([needed.get('potatoes'), needed.get('jasmine rice'), needed.get('broccoli')], [[1, 3], [1, 2, 2, 3], []]); // for a proper portion each time. Broccoli isn't what a dish is about.
  // The foods go along: potatoes and chicken on day 1 as well, and no broccoli for the salmon that isn't there
  assert.deepEqual([days.get('potatoes'), days.get('chicken thighs'), days.get('broccoli'), days.get('coriander')], [[1, 3], [1, 2, 3], [3], []]);
});
test('it stays the same dish without its vegetable, and with something else in its place', () => {
  assert.deepEqual(namesOf(mendMenu({ menu: MENU, listed, nameFor: without('broccoli') }).menu), namesOf(MENU));
  const { menu, days } = mendMenu({ menu: MENU, listed, nameFor: (name) => (name === 'salmon fillets' ? 'ocean trout' : name) });
  assert.deepEqual([namesOf(menu), days.get('ocean trout')], [namesOf(MENU), [1]]);
});
test('without a spare a dish of another day comes back, as often as they like that', () => {
  const ask = { menu: MENU, listed, nameFor: without('salmon fillets') };
  const { menu, changes } = mendMenu({ ...ask, most: [3, 2] });
  assert.deepEqual([menu[0][2], changes], [ROAST, [{ day: 1, from: 'Teriyaki Salmon', to: 'Roast Chicken' }]]); // the rice is there twice already
  assert.deepEqual(mendMenu({ ...ask, most: [1, 1] }).menu[0][2], { name: '', needs: [], taste: [] }); // then the AI thinks of one
});
test('a dish that only lost its rice can be made with something else, so nothing comes back for it', () => {
  const ask = { menu: [[OATS, CURRY, ROAST], [OATS, ROAST, CURRY]], listed, nameFor: without('potatoes') };
  assert.deepEqual(mendMenu(ask).menu[0][2], { ...ROAST, needs: ['chicken thighs', 'broccoli'] });
  assert.equal(mendMenu({ ...ask, spares: [RICE] }).menu[0][2].name, 'Chicken Rice'); // but a dish that's whole is better
});
test('a breakfast only makes room for another breakfast, and a snack for a snack', () => {
  const nuts = dish('Almonds and Apple', ['almonds']), menu = [[OATS, CURRY, RICE, nuts], [dish('Salmon Toast', ['salmon fillets']), RICE, CURRY, dish('Salmon Bites', ['salmon fillets'])]];
  const mended = mendMenu({ menu, spares: [ROAST], listed: [...listed, food('almonds', 'fat')], nameFor: without('salmon fillets') });
  assert.deepEqual(namesOf(mended.menu)[1], ['Porridge', 'Chicken Rice', 'Chickpea Curry', 'Almonds and Apple']);
});
test('the same breakfast once more is better than none, unless they never want one twice', () => {
  const toast = dish('Toast', ['bread']), gone = dish('Salmon Toast', ['salmon fillets']), menu = [[OATS], [toast], [OATS], [toast], [OATS], [toast], [gone]], ask = { menu, listed: [...listed, food('bread', 'carbs')], nameFor: without('salmon fillets') };
  assert.equal(mendMenu({ ...ask, most: [3, 2] }).menu[6][0].name, 'Porridge');
  assert.equal(mendMenu({ ...ask, most: [1, 1] }).menu[6][0].name, '');
});
test('a spare is for the meal it was thought of for: a breakfast only for a breakfast', () => {
  const eggs = { ...dish('Eggs on Toast', ['eggs']), meal: 'Breakfast' }, ask = { menu: [[dish('Salmon Toast', ['salmon fillets']), CURRY, dish('Teriyaki Salmon', ['salmon fillets'])]], spares: [eggs, { ...ROAST, meal: 'Dinner' }], listed: [...listed, food('eggs', 'protein')], nameFor: without('salmon fillets') };
  assert.deepEqual(namesOf(mendMenu(ask).menu), [['Eggs on Toast', 'Chickpea Curry', 'Roast Chicken']]);
  const { spares } = tidyWeek({ menu: [['Porridge']], foods: [food('eggs', 'protein')], spares: [{ meal: 'breakfast', dish: 'Eggs', made_of: ['eggs'] }, { meal: 'Lunch or dinner', dish: 'Omelette', made_of: ['eggs'] }, { meal: 7, dish: 'Frittata', made_of: ['eggs'] }] }, { days: 1, meals: 3 });
  assert.deepEqual(spares.map(({ meal }) => meal), ['Breakfast', 'Lunch', undefined]);
});
test('what takes a dish\'s place is one there\'s enough for, and rather one with what they asked for', () => {
  const [chicken, beans, trout] = [dish('Paprika Chicken', ['chicken thighs']), dish('Bean Stew', ['beans']), dish('Trout Rice', ['trout'])], foods = [...listed, food('beans', 'protein'), { ...food('trout', 'protein'), asked: true }];
  const ask = { menu: [[OATS, RICE, ROAST], [OATS, CURRY, SALMON]], spares: [chicken, beans], listed: foods, nameFor: without('salmon fillets') }, instead = (more) => mendMenu({ ...ask, ...more }).menu[1][2].name;
  assert.equal(instead({}), 'Paprika Chicken');
  assert.equal(instead({ portionsOf: (name) => (name === 'chicken thighs' ? 2 : 5) }), 'Bean Stew'); // the chicken is for the two dishes that have it
  assert.equal(instead({ spares: [chicken, beans, trout], portionsOf: () => 5 }), 'Trout Rice');
});
test('two dishes with the same main food aren\'t on one day if that can be helped', () => {
  const ask = { menu: [[OATS, RICE, SALMON]], listed, nameFor: without('salmon fillets'), spares: [dish('Paprika Chicken', ['chicken thighs']), CURRY] };
  assert.equal(mendMenu(ask).menu[0][2].name, 'Chickpea Curry');
});

// ── In the plan ──

const says = (one, made_of, taste) => ({ dish: one, made_of, taste });
const PORRIDGE = says('Honey Porridge', ['rolled oats', 'low fat milk'], ['honey']);
const WEEK = [
  [PORRIDGE, says('Lemony Tuna Penne', ['canned tuna in springwater', 'penne pasta'], ['lemon', 'garlic']), says('Teriyaki Salmon with Broccoli', ['salmon fillets', 'jasmine rice', 'broccoli'], ['soy sauce', 'honey', 'garlic'])],
  [PORRIDGE, says('Cumin Chickpea Rice', ['canned chickpeas', 'jasmine rice'], ['ground cumin', 'lemon']), says('Smoky Chicken with Potatoes', ['chicken breast', 'potatoes'], ['smoked paprika', 'garlic'])],
  [PORRIDGE, says('Tuna and Oregano Salad', ['canned tuna in springwater', 'canned chickpeas'], ['dried oregano', 'lemon']), says('Garlic Beef Penne', ['lean beef mince', 'penne pasta', 'canned diced tomatoes'], ['garlic', 'dried oregano'])],
];
const SPARE = { meal: 'Dinner', ...says('Garlic Chicken Rice', ['chicken breast', 'jasmine rice'], ['garlic', 'soy sauce']) };
const dayAsked = (asked, day) => asked.find((prompt) => new RegExp(`This is day ${day} of`).test(prompt));

test('a plan that can\'t pay for a dish has another one instead, whole, and all of its foods are there that day', async () => {
  const { asked } = openKitchen({ menu: WEEK, spares: [SPARE], cook });
  const plan = await makePlan({ costPriority: 'Best Value', days: '3' }), bought = plan.uniqueIngredients.map(({ originalIngredient }) => originalIngredient);
  assert.ok(!bought.includes('salmon fillets'), bought.join(', '));
  assert.match(dayAsked(asked, 1), /- Dinner \(intermediate\): Garlic Chicken Rice, made of chicken breast \+ jasmine rice, with garlic/);
  assert.ok(!asked.some((prompt) => /This is day/.test(prompt) && /Teriyaki/.test(prompt)));
  // What a day's dishes are made of is on that day's list
  for (const day of [1, 2, 3]) {
    const prompt = dayAsked(asked, day), foods = [...prompt.matchAll(/^- (.+): \d/gm)].map(([, name]) => name), needed = [...prompt.matchAll(/, made of (.+?)(?:, with .*)?$/gm)].flatMap(([, names]) => names.split(' + '));
    assert.ok(needed.length >= 4, prompt); for (const name of needed) assert.ok(foods.includes(name), `day ${day} has no ${name}: ${foods.join(', ')}`);
  }
  assert.ok(plan.logs.some(({ message }) => /"Teriyaki Salmon with Broccoli" can't be made from this shop, so it's "Garlic Chicken Rice"/.test(message)));
});
test('a dish they asked for is made, whatever it costs', async () => {
  const { asked } = openKitchen({ menu: WEEK, spares: [SPARE], cook });
  await makePlan({ costPriority: 'Extreme Budget', days: '3', cuisine: 'salmon' });
  // With all that belongs in it, not only the salmon
  assert.match(dayAsked(asked, 1), /- Dinner \(intermediate\): Teriyaki Salmon with Broccoli, made of salmon fillets \+ jasmine rice \+ broccoli, with soy sauce, /);
});
test('and it isn\'t forced on the other days', async () => {
  const paste = ['red curry paste', 'flavour', 50, [3]], CURRIES = [['Coles Red Curry Paste', '220g', 3.5, [118, 3, 6, 10]]];
  const menu = [WEEK[0], WEEK[1], [PORRIDGE, WEEK[2][1], says('Red Chicken Curry', ['chicken breast', 'jasmine rice'], ['red curry paste', 'garlic'])]];
  const { asked } = openKitchen({ menu, extra: CURRIES, list: [...LIST, { key: paste[0], role: paste[1], amount: paste[2], days: paste[3], pack: 220, price: 3.5 }], cook });
  const plan = await makePlan({ days: '3', cuisine: 'red curry, and salmon' }), forced = (day) => (/They asked for (.*?), so each/.exec(dayAsked(asked, day))?.[1] || '').split(', ').filter(Boolean);
  for (const day of [1, 2, 3]) { const dishes = dayAsked(asked, day).split('The dishes they chose.')[1]; for (const name of forced(day)) assert.ok(dishes.includes(name), `day ${day} has no dish for ${name}: ${dishes}`); }
  assert.ok(forced(1).includes('salmon fillets') && forced(3).includes('red curry paste') && forced(2).length === 0, JSON.stringify([1, 2, 3].map(forced)));
  assert.match(dayAsked(asked, 3), /- Dinner \(intermediate\): Red Chicken Curry, made of chicken breast \+ jasmine rice \+ red curry paste/);
  assert.ok(plan.budget.asked.includes('red curry paste') && plan.budget.asked.includes('salmon fillets'));
});
test('an answer without spares or what dishes are made of still gives a plan', async () => {
  const { asked } = openKitchen({ menu: WEEK.map((day) => day.map(({ dish: name }) => name)), cook });
  await makePlan({ days: '3' });
  assert.match(dayAsked(asked, 1), /- Dinner \(intermediate\): Teriyaki Salmon with Broccoli$/m);
});
