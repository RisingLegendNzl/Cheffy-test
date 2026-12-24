'use strict';
// What someone asked for is in the plan, whatever the budget. And a food without numbers gets them from its label, or not at all.

require('./stand-ins');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { markAsked, notListed } = require('../utils/asked-for');
const { tidyWeek } = require('../utils/week-list');
const { weekPrompt, mealPlanPrompt } = require('../utils/plan-prompts');
const { openKitchen, makePlan, LIST, SHELVES } = require('./stand-ins/kitchen');

const list = (...keys) => keys.map((key) => ({ key }));
const askedOf = (text, ...keys) => markAsked(list(...keys), text).filter(({ asked }) => asked).map(({ key }) => key);

// ── What a text asks for ──
test('a food in the text is asked for, whatever the shop calls it', () => {
  assert.deepEqual(askedOf('Steak with peppercorn sauce', 'rolled oats', 'canned tuna', 'sirloin steak'), ['sirloin steak']);
  assert.deepEqual(askedOf('I want steak!', 'canned tuna', 'beef rump'), ['beef rump']);
  assert.deepEqual(askedOf('Clean high-protein — grilled salmon, chicken stir-fry, fresh bowls', 'white rice', 'salmon fillets', 'chicken thigh', 'chicken breast'), ['salmon fillets', 'chicken thigh']);
  assert.deepEqual(askedOf('spicy comfort food with herbs', 'white rice', 'fresh parsley', 'chilli flakes'), []);
  assert.deepEqual(askedOf('', 'sirloin steak'), []);
  assert.deepEqual(notListed(list('white rice'), 'something for a dinner with a glass of wine'), []);
});
test('what they do not want is not asked for', () => {
  for (const text of ['No steak please', "I don't like steak", 'Italian, without steak or mushrooms', "allergic to steak", 'anything but steak']) assert.deepEqual(askedOf(text, 'sirloin steak', 'mushrooms'), [], text);
  assert.deepEqual(askedOf('No mushrooms, but steak would be great', 'mushrooms', 'sirloin steak'), ['sirloin steak']);
});
test('of two foods with "or" between them, one is enough', () => {
  assert.deepEqual(notListed(list('chicken breast', 'white rice'), 'chicken or beef with rice'), []);
  assert.deepEqual(notListed(list('tofu'), 'chicken or beef with rice'), ['beef or chicken', 'rice'].map((text) => (text === 'beef or chicken' ? notListed(list('tofu'), 'chicken or beef')[0] : text)));
});
test('the AI can mark foods too, but not all of them', () => {
  const foods = Array.from({ length: 20 }, (_, i) => ({ key: `food ${i}`, asked: true }));
  assert.equal(markAsked(foods, 'shepherd pie').filter(({ asked }) => asked).length, 10);
  assert.equal(markAsked(foods, '').filter(({ asked }) => asked).length, 0); // nobody asked
});
test('they are first on the list', () => {
  const { foods } = tidyWeek({ foods: [{ key: 'rolled oats', role: 'carbs', amount: 300 }, { key: 'sirloin steak', role: 'protein', amount: 200 }, { key: 'mushrooms', role: 'veg', amount: 200, asked: true }] }, { days: 1, meals: 3, cuisine: 'steak' });
  assert.deepEqual(foods.map(({ key, asked }) => [key, asked]), [['sirloin steak', true], ['mushrooms', true], ['rolled oats', undefined]]);
});
test('the AI is told', () => {
  const form = { store: 'Coles', eatingOccasions: '3', costPriority: 'Best Value', mealVariety: 'Balanced Variety', cuisine: 'steak', goal: 'cut' }, targets = { calories: 2000, protein: 120, fat: 60, carbs: 240 };
  const week = weekPrompt({ days: 1, formData: form, targets });
  assert.match(week.contents[0].parts[0].text, /They ask for: steak/); assert.match(week.systemInstruction.parts[0].text, /"asked": true/);
  const day = mealPlanPrompt({ day: 1, days: 1, formData: form, targets, perMeal: { main: targets, snack: targets }, foods: [{ key: 'sirloin steak', role: 'protein', amount: 180, unit: 'g', asked: true }, { key: 'white rice', role: 'carbs', amount: 180, unit: 'g' }] });
  assert.match(day.contents[0].parts[0].text, /They asked for sirloin steak, so each of those has to be in a meal/);
});

// ── A whole plan ──
const withShelf = async (rows, work) => {
  rows.forEach((row, i) => SHELVES.push({ id: 300 + i, label: {}, ...row }));
  try { await work(); } finally { SHELVES.splice(-rows.length); }
};
const STEAK = { name: 'Coles Beef Sirloin Steak', size: '300g', price: 15 }, STEAK_ROW = { key: 'sirloin steak', role: 'protein', amount: 200, days: [1], pack: 300, price: 15 };
const ONE_DAY = { days: '1', costPriority: 'Quality Focus' }, EATS = { calories: 2220, protein: 120, fat: 62, carbs: 296 };
const itemsOf = ({ mealPlan }) => mealPlan.flatMap(({ meals }) => meals).flatMap(({ items }) => items);
const steakIn = (plan) => itemsOf(plan).filter(({ food }) => /steak/.test(food)).reduce((sum, { amount }) => sum + amount, 0);

test('steak goes when nobody asked for it, and stays when they did', () => withShelf([STEAK], async () => {
  openKitchen({ list: [...LIST, STEAK_ROW] });
  const without = await makePlan(ONE_DAY, EATS);
  assert.ok(without.budget.leftOut.length > 0 && steakIn(without) === 0, 'the test needs a budget that leaves steak out');
  for (const costPriority of ['Extreme Budget', 'Best Value', 'Quality Focus']) {
    openKitchen({ list: [...LIST, STEAK_ROW] });
    const plan = await makePlan({ ...ONE_DAY, costPriority, cuisine: 'Steak with peppercorn sauce' }, EATS);
    assert.ok(steakIn(plan) >= 100, `${costPriority}: ${steakIn(plan)}g of steak`);
    assert.deepEqual(plan.budget.asked, ['sirloin steak']);
    assert.ok(!plan.budget.leftOut.includes('sirloin steak'));
    assert.ok(plan.results[itemsOf(plan).find(({ food }) => /steak/.test(food)).food].price > 0);
    assert.ok(Math.abs(plan.mealPlan[0].totals.calories / EATS.calories - 1) < 0.05, `${plan.mealPlan[0].totals.calories} kcal`);
  }
}));
test('in a week it is there too, on a proper plate', () => withShelf([STEAK], async () => {
  openKitchen({ list: [...LIST, { ...STEAK_ROW, amount: 180, days: [4] }] });
  const plan = await makePlan({ days: '7', costPriority: 'Extreme Budget', cuisine: 'steak' }, EATS);
  const plates = itemsOf(plan).filter(({ food }) => /steak/.test(food)).map(({ amount }) => amount);
  assert.ok(plates.length >= 1 && Math.max(...plates) >= 60, plates.join());
}));
test('when the meals forget it, it is put in', () => withShelf([STEAK], async () => {
  const kitchen = openKitchen({ list: [...LIST, STEAK_ROW] }), usual = kitchen.cook;
  let asked = 0;
  kitchen.cook = (prompt) => { asked += 1; const { meals } = usual(prompt); return { meals: meals.map((meal) => ({ ...meal, items: meal.items.filter(({ key }) => !/steak/.test(key)) })) }; };
  const plan = await makePlan({ ...ONE_DAY, cuisine: 'steak' }, EATS);
  assert.equal(asked, 2); // the other model got to try first
  assert.ok(steakIn(plan) >= 60, `${steakIn(plan)}g`);
  assert.ok(plan.mealPlan[0].meals.find(({ type }) => type === 'Dinner').items.some(({ food }) => /steak/.test(food)));
}));
test('a list without it is asked for again', () => withShelf([STEAK], async () => {
  const kitchen = openKitchen();
  let lists = 0;
  Object.defineProperty(kitchen, 'list', { get: () => { lists += 1; return lists === 1 ? LIST : [...LIST, STEAK_ROW]; } });
  const plan = await makePlan({ ...ONE_DAY, cuisine: 'steak' }, EATS);
  assert.equal(lists, 2);
  assert.ok(steakIn(plan) > 0);
}));

// ── No made-up numbers ──
const numbers = (kcal, protein, fat, carbs) => ({ nutrition: { serving_size: '100g', servings_per_package: 1, panels: [{ basis: 'Per 100g', nutrients: [['Energy', Math.round(kcal * 4.184), 'kJ'], ['Protein', protein, 'g'], ['Fat Total', fat, 'g'], ['Carbohydrate', carbs, 'g']].map(([name, amount, unit]) => ({ name, amount, unit })) }] } });
const NOODLES = { key: 'hokkien noodles', role: 'carbs', amount: 900, days: [1, 2, 3], pack: 440, price: 2 };
test('a food that is not in the table is planned with its label', () => withShelf([{ name: 'Hokkien Noodles', size: '440g', price: 1.5, label: numbers(155, 5, 1.5, 29) }], async () => {
  openKitchen({ list: [NOODLES, ...LIST] });
  const plan = await makePlan({ days: '3', cuisine: 'hokkien noodles' }, EATS), noodles = Object.values(plan.results).find(({ originalIngredient }) => originalIngredient === 'hokkien noodles');
  assert.equal(noodles.facts.source, 'missing'); // the table still has nothing for it
  assert.equal(noodles.allProducts.find(({ url }) => url === noodles.currentSelectionURL).label.used, true);
  plan.mealPlan.forEach(({ totals }) => assert.ok(Math.abs(totals.calories / EATS.calories - 1) < 0.05, `${totals.calories} kcal`));
}));
test('without a label either it is left out, and the plan says so', () => withShelf([{ name: 'Hokkien Noodles', size: '440g', price: 1.5 }], async () => {
  openKitchen({ list: [NOODLES, ...LIST] });
  const plan = await makePlan({ days: '3' }, EATS);
  assert.deepEqual(plan.budget.noNumbers, ['hokkien noodles']);
  assert.ok(!itemsOf(plan).some(({ key }) => /hokkien/.test(key)));
}));
test('nothing in a plan is estimated', async () => {
  openKitchen();
  const { results } = await makePlan({ days: '7' });
  for (const { facts, originalIngredient } of Object.values(results)) assert.ok(['table', 'missing'].includes(facts.source), originalIngredient);
  assert.equal(results.black_pepper.facts.protein, 10.4);
});
