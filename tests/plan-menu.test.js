'use strict';
// From what the AI thinks of to a menu that can be bought (utils/plan-menu.js, utils/write-menu.js)

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { answer } = require('./stand-ins');
const { openKitchen, makePlan, COOKBOOK } = require('./stand-ins/kitchen');
const { openShop } = require('../utils/shop');
const { planMenu } = require('../utils/plan-menu');
const { writeMenu } = require('../utils/write-menu');
const { ideasFor, mealsFor } = require('../utils/plan-prompts');
const { menuSizeFor } = require('../utils/budget');
const { needsIn, notAllowed } = require('../utils/food-needs');
const { focusIn } = require('../utils/focus');
const { levelsIn } = require('../utils/complexity');
const { forgetWhatWorks } = require('../utils/ask-ai');

const FORM = { store: 'Coles', days: '3', eatingOccasions: '4', costPriority: 'Best Value', mealVariety: 'Balanced Variety', cuisine: '', gender: 'female', age: '30', height: '170', weight: '65', goal: 'maintain' };
const EATS = { calories: 2400, protein: 130, fat: 80, carbs: 280 };
const part = (share) => Object.fromEntries(Object.entries(EATS).map(([kind, value]) => [kind, value * share]));

async function plan(more = {}, kitchen = {}, shopBy = (usual) => usual) {
  const formData = { ...FORM, ...more }, days = Number(formData.days), limits = needsIn(formData), said = [], events = [];
  const opened = openKitchen(kitchen);
  answer.axios = shopBy(answer.axios);
  const shop = openShop('Coles', {}), ready = shop.start();
  const result = await planMenu({
    days, formData, targets: EATS, perMeal: { main: part(0.28), snack: part(0.16) }, limits, focus: focusIn(formData), levels: levelsIn(formData), ideas: ideasFor({ days, formData, random: () => 0.4 }), models: ['gpt-6-luna', 'gpt-6.1-terra'],
    store: 'Coles', shop, ready, isLate: () => false, log: (text) => said.push(text), sendEvent: (event, data) => events.push({ event, ...data }), random: () => 0.5,
  });
  return { ...result, said, events, asked: opened.asked, dishes: result.menu.flat(), names: result.menu.flat().map(({ name }) => name), foodNames: result.foods.map(({ name }) => name) };
}

test('there\'s a whole dish for every meal, made from what\'s on the list, for the shop\'s prices', async () => {
  const { menu, foods, dishes, cost, needed, names, asked } = await plan(), known = new Map(foods.map((food) => [food.key, food]));
  assert.deepEqual(menu.map((day) => day.map(({ type }) => type)), Array(3).fill(['Breakfast', 'Lunch', 'Dinner', 'Snack']));
  for (const { name, parts } of dishes) { assert.ok(parts.length >= 2, name); for (const { key } of parts) assert.ok(known.has(key), `${name}: ${key}`); }
  for (const { name, amount, there, steps, product, atHome } of foods) assert.ok(amount > 0 && there >= amount * 0.98 && steps.length > 0 && (product || atHome), `${name}: ${amount} of ${there}`);
  assert.ok(Math.abs(foods.reduce((sum, food) => sum + food.cost, 0) - cost) < 0.01);
  assert.ok(needed > 5 && needed <= cost, `$${needed} of $${cost}`);
  const isOwn = (name) => COOKBOOK.some((dish) => dish.name === name);
  assert.ok(menu.flat().filter(({ type }) => /Lunch|Dinner/.test(type)).every(({ name }) => isOwn(name)) && names.filter(isOwn).length >= 8, names.join(', ')); // the AI's own dishes go first
  assert.equal(asked.length, 2); // two questions, and nothing more
  for (const day of menu) assert.equal(new Set(day.map(({ name }) => name)).size, day.length);
});
test('a dish is there as soon as it\'s written, not when the answer is complete', async () => {
  const formData = { ...FORM }, there = [], { repeats } = menuSizeFor(FORM.costPriority, { variety: FORM.mealVariety, days: 3, meals: mealsFor(4) });
  openKitchen();
  let isDone = false;
  const usual = answer.ai, text = (request) => JSON.stringify(usual(request.messages.map(({ content }) => content).join('\n'), request));
  answer.openai = (request) => { const said = text(request); return { ok: true, status: 200, body: (async function* pour() { for (let i = 0; i < said.length; i += 400) { yield Buffer.from(`data: ${JSON.stringify({ choices: [{ delta: { content: said.slice(i, i + 400) } }] })}\n\n`); await new Promise((resolve) => { setTimeout(resolve, 5); }); } isDone = true; yield Buffer.from(`data: ${JSON.stringify({ choices: [{ delta: {}, finish_reason: 'stop' }] })}\n\n`); }()) }; };
  try {
    const dishes = await writeMenu({ days: 3, formData, limits: needsIn(formData), perMeal: { main: part(0.28), snack: part(0.16) }, ideas: ideasFor({ days: 3, formData }), repeats, wishes: [], models: ['gpt-6-luna'], log: () => {}, onDish: ({ name }) => there.push({ name, isDone }) });
    assert.ok(there.filter((one) => !one.isDone).length >= 3, JSON.stringify(there));
    assert.equal(there.length, dishes.length); // each only once
    assert.deepEqual(dishes.filter(({ type }) => type === 'Lunch').map(({ place }) => place), dishes.filter(({ type }) => type === 'Lunch').map((_, i) => i));
  } finally { answer.openai = null; }
});
test('while the AI thinks, the shop is asked for what nearly every menu takes', async () => {
  /** What was looked up before the AI said anything. */
  async function early(more) {
    openKitchen();
    const usual = answer.ai, shopSays = answer.axios, before = [];
    let isThinking = true;
    const thought = new Promise((resolve) => { setTimeout(() => { isThinking = false; resolve(); }, 250); });
    answer.openai = async (request) => { const said = JSON.stringify(usual(request.messages.map(({ content }) => content).join('\n'), request)); await thought; return answer.stream(said); };
    const formData = { ...FORM, ...more }, limits = needsIn(formData), shop = openShop('Coles', {}), ready = shop.start();
    answer.axios = async (url, config) => { if (isThinking && config.params?.query) before.push(String(config.params.query).toLowerCase()); return shopSays(url, config); };
    try {
      await planMenu({
        days: 3, formData, targets: EATS, perMeal: { main: part(0.28), snack: part(0.16) }, limits, focus: focusIn(formData), levels: levelsIn(formData), ideas: ideasFor({ days: 3, formData, random: () => 0.4 }), models: ['gpt-6-luna'],
        store: 'Coles', shop, ready, isLate: () => false, log: () => {}, sendEvent: () => {}, random: () => 0.5,
      });
    } finally { answer.openai = null; }
    return before.join(', ');
  }
  const usual = await early({ pantry: 'olive oil, rice' });
  for (const word of ['egg', 'bread', 'oats', 'onion', 'garlic', 'pepper', 'tomatoes']) assert.ok(usual.includes(word), `${word}: ${usual}`);
  assert.ok(!/olive|rice/.test(usual), usual); // that's at home
  const vegan = await early({ diet: 'vegan' });
  assert.ok(/oats/.test(vegan) && !/egg|chicken|beef|cheese/.test(vegan), vegan);
  assert.match(await early({ focus: 'own', focusParts: ['omega3'], costPriority: 'Extreme Budget' }), /sardines/);
});
test('the shop is asked for everything in one go, and only for a jar or two after the choice', async () => {
  const goes = []; // the foods asked for after the shop had nothing to do for a while. Time in which the server is computing doesn't count.
  let going = 0, idleSince = 0, ticks = 0;
  const clock = setInterval(() => { ticks += 1; }, 5);
  const slowly = (shopSays) => async (url, config) => {
    if (!config.params?.query) return shopSays(url, config);
    if (goes.length === 0 || (going === 0 && ticks - idleSince > 4)) goes.push([]);
    goes.at(-1).push(config.params.query); going += 1;
    await new Promise((resolve) => { setTimeout(resolve, 12); });
    going -= 1; idleSince = ticks;
    return shopSays(url, config);
  };
  const { names } = await plan({ costPriority: 'Extreme Budget', days: '3', eatingOccasions: '3', mealVariety: 'High Repetition', cuisine: 'plenty of spices' }, {}, slowly);
  clearInterval(clock);
  assert.equal(names.length, 9);
  assert.ok(goes.length <= 3 && goes.slice(1).flat().length <= 4, JSON.stringify(goes)); // a third time when a jar isn't there
});
test('what they asked for is on the menu, on a small budget too', async () => {
  const { names, foodNames, asked, wished } = await plan({ cuisine: 'salmon', costPriority: 'Extreme Budget' });
  assert.ok(names.some((name) => /Salmon/.test(name)) && foodNames.includes('salmon fillets'), names.join(', '));
  assert.ok(!(await plan({ costPriority: 'Extreme Budget' })).foodNames.includes('salmon fillets'));
  assert.deepEqual(wished, ['salmon']);
  assert.ok(asked.some((prompt) => /They ask for: salmon\./.test(prompt)));
});
test('what they asked for and can\'t have today is named, also when the rest of it is there', async () => {
  const mussels = { meal: 'Dinner', name: 'Garlic Mussels with Toast', foods: { mussels: 250, 'wholemeal bread': 2, broccoli: 100, garlic: 10, lemon: 10, 'olive oil': 10 } };
  const { names, notThere, wished } = await plan({ cuisine: 'mussels, and fried rice' }, { dishes: [mussels, ...COOKBOOK] });
  assert.ok(names.some((name) => /Fried Rice/.test(name)), names.join(', '));
  assert.ok(notThere.includes('mussels'), notThere.join(', '));
  assert.deepEqual(wished, ['fried rice']);
});
test('a dish they name that no AI wrote comes from the house', async () => {
  const extra = [['Coles Macaroni', '500g', 1, [355, 12, 2, 71]], ['Coles Butter', '250g', 4, [730, 1, 81, 1]], ['Coles Plain Flour', '1kg', 1.4, [350, 11, 1, 71]], ['Coles Dijon Mustard', '200g', 2, [150, 7, 10, 5]], ['Coles Frozen Peas', '1kg', 2.6, [74, 5, 0.6, 9]]];
  const { names, wished } = await plan({ cuisine: 'mac & cheese' }, { extra });
  assert.ok(names.includes('Mac and Cheese with Peas'), names.join(', '));
  assert.deepEqual(wished, ['mac & cheese']);
});
test('without any AI there\'s still a menu', async () => {
  forgetWhatWorks();
  openKitchen();
  const lost = () => ({ ok: false, status: 500, text: async () => 'down' });
  answer.openai = lost;
  try {
    const { menu, names, said } = await plan({}, {});
    assert.equal(menu.flat().length, 12);
    assert.ok(names.every(Boolean) && said.some((text) => /going on with what there is/.test(text)));
  } finally { answer.openai = null; forgetWhatWorks(); }
});
test('every plan has olive oil, salt and pepper on the list, unless they\'re at home', async () => {
  for (const costPriority of ['Extreme Budget', 'Best Value', 'Quality Focus']) {
    const { foods } = await plan({ costPriority });
    for (const name of ['olive oil', 'salt', 'black pepper']) assert.ok(foods.find((food) => food.name === name)?.cost > 0, `${costPriority}: ${name}`);
    assert.ok(foods.find(({ name }) => name === 'olive oil').amount >= 36);
  }
  const { foods } = await plan({ pantry: 'olive oil, salt and pepper' });
  for (const name of ['olive oil', 'salt', 'black pepper']) { const food = foods.find((one) => one.name === name); assert.deepEqual([food.atHome, food.cost], [true, 0], name); }
});
test('a jar the shop hasn\'t got isn\'t in the dish', async () => {
  const dishes = COOKBOOK.map((dish) => (dish.name === 'Egg Fried Rice' ? { ...dish, foods: { ...dish.foods, 'szechuan peppercorns': 1 } } : dish)).sort((a, b) => /Egg Fried/.test(b.name) - /Egg Fried/.test(a.name));
  const { dishes: chosen, foodNames } = await plan({ days: '3', cuisine: 'fried rice' }, { dishes }), rice = chosen.find(({ name }) => name === 'Egg Fried Rice');
  assert.ok(rice && !rice.parts.some(({ key }) => /szechuan/.test(key)));
  assert.ok(!foodNames.some((name) => /szechuan/.test(name)));
});
test('a dearer tier has other dishes, and each stays near its own range', async () => {
  const costs = [];
  for (const costPriority of ['Extreme Budget', 'Best Value', 'Quality Focus']) { const { cost } = await plan({ days: '7', costPriority }), { to } = menuSizeFor(costPriority, { variety: FORM.mealVariety, days: 7, meals: mealsFor(4) }); costs.push(cost); assert.ok(cost <= 1.03 * to, `${costPriority}: $${cost} of $${to}`); }
  assert.ok(costs[0] < costs[1] && costs[1] < costs[2], costs.join(', '));
});
test('what they can\'t have is in no dish and in no product', async () => {
  const limits = needsIn({ diet: 'vegetarian', allergies: ['nuts'] });
  const { dishes, foodNames, foods } = await plan({ days: '7', diet: 'vegetarian', allergies: ['nuts'] });
  assert.deepEqual([...foodNames, ...foods.flatMap(({ products = [] }) => products.map(({ name }) => name))].filter((name) => notAllowed(name, limits)), []);
  assert.equal(dishes.length, 28);
});
test('who can\'t have milk or eggs still gets a menu when no label can be read, of foods that never have any', async () => {
  const labels = async () => { throw new Error('timeout of 15000ms exceeded'); };
  for (const [allergies, costPriority] of [[['milk'], 'Quality Focus'], [['milk', 'egg'], 'Best Value'], [['milk', 'gluten'], 'Extreme Budget']]) {
    const { menu, foods } = await plan({ allergies, costPriority, days: '2' }, { labels, extra: [['Coles Almonds Natural', '400g', 8, [610, 20, 53, 5]], ['Coles Navel Oranges', 'each', 0.9, [42, 1, 0.1, 8]]] });
    assert.ok(menu.length === 2 && menu.every((day) => day.length === 4 && day.every(({ parts }) => parts.length > 1)), `${allergies}`);
    for (const { name } of foods) assert.equal(notAllowed(name, needsIn({ allergies })), null, name);
  }
});
test('the focus of a menu is in it, also when the AI forgot it', async () => {
  const { foodNames, menu, foods } = await plan({ focus: 'dense', days: '3' }, { dishes: COOKBOOK.filter(({ foods: own }) => !Object.keys(own).some((name) => /spinach|berries/.test(name))), extra: [['Coles Navel Oranges', '1kg', 3.5, [42, 1, 0.1, 8]]] });
  assert.ok(foodNames.some((name) => /spinach|celery|beetroot|lettuce/.test(name)), foodNames.join(', '));
  const colour = foods.filter(({ name }) => /berries|orange/.test(name)).map(({ key }) => key);
  assert.ok(menu.some((day) => day.some(({ parts }) => parts.some(({ key }) => colour.includes(key)))), foodNames.join(', '));
});
test('what the focus asks for doesn\'t have to be the dear one: with salmon over the budget, the house has a dish with sardines', async () => {
  // On 27 December 2026 the AI only had salmon for the oily fish, and three days for a budget of $77 came to $120
  const fish = { extra: [['Coles Sardines In Olive Oil', '110g', 1.5, [220, 20, 15, 0]], ['Coles Spaghetti', '500g', 0.9, [355, 12, 2, 71]], ['Coles Navel Oranges', '1kg', 3.5, [42, 1, 0.1, 8]]] }, isFish = (name) => /salmon|sardines/.test(name);
  const tight = await plan({ focus: 'mix', days: '3' }, fish), rich = await plan({ focus: 'mix', days: '7', costPriority: 'Quality Focus' }, fish);
  assert.deepEqual(tight.foodNames.filter(isFish), ['canned sardines'], tight.said.filter((text) => /house offers|The menu/.test(text)).join('\n'));
  assert.ok(rich.foodNames.includes('salmon fillets'), rich.foodNames.join(', ')); // there's room for it
  // And a menu that fits the budget without any fish isn't what they chose the focus for
  const fits = await plan({ focus: 'circulation', days: '3', costPriority: 'Quality Focus' }, fish), { to } = menuSizeFor('Quality Focus', { variety: FORM.mealVariety, days: 3, meals: mealsFor(4) });
  assert.ok(fits.foodNames.some(isFish) && fits.cost <= 1.1 * to, `$${fits.cost}: ${fits.foodNames.join(', ')}`);
});
test('what they had lately isn\'t back so soon', async () => {
  const formData = { ...FORM }, limits = needsIn(formData), first = await plan(), recent = [...new Set(first.names)].slice(0, 6);
  const againWith = async (dishes) => {
    openKitchen(); const shop = openShop('Coles', {});
    const { menu } = await planMenu({ days: 3, formData, targets: EATS, perMeal: { main: part(0.28), snack: part(0.16) }, limits, focus: focusIn(formData), levels: levelsIn(formData), ideas: { ...ideasFor({ days: 3, formData, random: () => 0.4 }), recent: { dishes, styles: [] } }, models: ['gpt-6-luna'], store: 'Coles', shop, ready: shop.start(), isLate: () => false, log: () => {}, sendEvent: () => {}, random: () => 0.5 });
    return menu.flat().filter(({ name }) => recent.includes(name)).length;
  };
  const again = await againWith(recent), usual = await againWith([]);
  assert.ok(again <= usual - 3, `${again} instead of ${usual}`);
});
test('the loading screen hears about every food and what it costs', async () => {
  const { events, foods } = await plan(), last = events.filter(({ event }) => event === 'shopping:chosen').at(-1);
  assert.ok(events.filter(({ event }) => event === 'ingredient:searching').length >= 15);
  assert.deepEqual(last.items.map(({ key }) => key).sort(), foods.map(({ key }) => key).sort());
  for (const { key } of last.items) assert.ok(events.some((one) => one.event === 'ingredient:searching' && one.key === key), key);
});
const NOTHING_BUT = (...dishes) => ({ dishes: dishes.map(([meal, name, foods]) => ({ meal, name, foods })) });
const EGGS = ['Breakfast', 'Scrambled Eggs on Toast', { 'free range eggs': 3, 'wholemeal bread': 2, 'olive oil': 5 }], OATS = ['Breakfast', 'Banana and Honey Porridge', { 'rolled oats': 80, 'low fat milk': 250, bananas: 1, honey: 10 }];
const SPICED = ['Breakfast', 'Banana and Peanut Butter Porridge', { 'rolled oats': 80, 'low fat milk': 250, bananas: 1, 'peanut butter': 20, honey: 10, 'ground cumin': 1 }];

test('when money is tight a dish can do without a jar that nothing else needs, but not without what it\'s named after', async () => {
  const has = ({ dishes }, name, key) => dishes.find((dish) => dish.name === name)?.parts.some((part) => part.key === key), form = { costPriority: 'Extreme Budget', mealVariety: 'High Repetition' };
  const rest = COOKBOOK.filter(({ meal, foods }) => meal !== 'Breakfast' && !foods.honey).map(({ meal, name, foods }) => [meal, name, foods]);
  const thrifty = await plan({ ...form, cuisine: 'porridge' }, NOTHING_BUT(SPICED, ...rest));
  assert.notEqual(has(thrifty, 'Banana and Peanut Butter Porridge', 'honey'), true);
  assert.ok(!thrifty.foodNames.includes('honey'));
  const named = await plan({ ...form, cuisine: 'porridge' }, NOTHING_BUT(OATS, ...rest));
  assert.notEqual(has(named, 'Banana and Honey Porridge', 'honey'), false);
  const rich = await plan({ costPriority: 'Quality Focus', cuisine: 'porridge' }, NOTHING_BUT(SPICED, ...rest));
  assert.notEqual(has(rich, 'Banana and Peanut Butter Porridge', 'honey'), false);
});
test('a spiced dish keeps something that makes it spiced, however tight money is', async () => {
  const eggs = { meal: 'Breakfast', name: 'Eggs in Spiced Tomato Sauce with Toast', foods: { 'free range eggs': 2, 'canned diced tomatoes': 200, 'wholemeal bread': 2, 'ground cumin': 1, garlic: 5, 'olive oil': 5 } };
  openKitchen({ dishes: [eggs, ...COOKBOOK.filter(({ meal, foods }) => meal !== 'Breakfast' && !foods['ground cumin'] && !foods['smoked paprika'])] }); // nothing else has any use for the cumin
  const { mealPlan } = await makePlan({ days: '3', costPriority: 'Extreme Budget', mealVariety: 'High Repetition', avoid: 'oats, milk, cheese, tofu, beans, mushrooms, bananas' });
  const own = mealPlan.flatMap(({ meals }) => meals).filter(({ name }) => name === eggs.name);
  assert.ok(own.length > 0);
  for (const { items } of own) assert.ok(items.some(({ key }) => key === 'ground cumin'), items.map(({ key }) => key).join(', '));
});
test('when money is tight olive oil does for a little butter in a main dish', async () => {
  const extra = [['Coles Butter', '250g', 4.5, [730, 1, 81, 1]], ['Coles Macaroni', '500g', 1, [355, 12, 2, 71]], ['Coles Plain Flour', '1kg', 1.4, [350, 11, 1, 71]]], mac = ['Lunch', 'Creamy Mac and Cheese with Broccoli', { macaroni: 100, 'tasty cheese': 60, 'low fat milk': 200, broccoli: 100, butter: 10, 'plain flour': 10, garlic: 5, 'smoked paprika': 1 }];
  const rest = COOKBOOK.map(({ meal, name, foods }) => [meal, name, foods]), fats = ({ dishes }) => dishes.find(({ name }) => /Mac/.test(name)).parts.map(({ key }) => key).filter((key) => /butter$|oil/.test(key) && !/peanut/.test(key));
  assert.deepEqual(fats(await plan({ costPriority: 'Extreme Budget', cuisine: 'mac and cheese' }, { ...NOTHING_BUT(mac, ...rest), extra })), ['olive_oil']);
  assert.deepEqual(fats(await plan({ costPriority: 'Quality Focus', days: '7', cuisine: 'mac and cheese' }, { ...NOTHING_BUT(mac, ...rest), extra })), ['butter']);
});
test('for a few days of big meals it\'s tight on High too: the dishes come from cheap foods, and get by without a jar or two', async () => {
  const { asked, dishes, foodNames } = await plan({ costPriority: 'Quality Focus', focus: 'mix', days: '3' });
  assert.ok(asked.every((text) => /little money for this much food/i.test(text)));
  assert.ok(dishes.some(({ id }) => /leaner/.test(id)) || foodNames.length < 30, foodNames.join(', '));
  assert.ok(!foodNames.some((name) => /salmon fillets/.test(name)), foodNames.join(', ')); // sardines do for the oily fish
  const week = await plan({ costPriority: 'Quality Focus', focus: 'mix', days: '7' });
  assert.ok(week.asked.every((text) => !/little money/i.test(text)));
});
