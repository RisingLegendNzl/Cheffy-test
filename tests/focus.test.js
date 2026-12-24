// A menu with a focus (25 December 2026): "Libido-focused menu" in the setup form, utils/focus.js on the server and
// web/src/helpers/focus.js in the app. It's about foods, it comes after everything somebody needs, and it promises nothing.
require('./stand-ins');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { openKitchen, makePlan, LIST } = require('./stand-ins/kitchen');
const { focusIn, describeFocus, withFocus, GROUPS, PARTS } = require('../utils/focus');
const { needsIn } = require('../utils/food-needs');
const { claimIn } = require('../utils/claims');
const { mealPlanPrompt, weekPrompt } = require('../utils/plan-prompts');
const helper = import('../web/src/helpers/focus.js');

const form = (more = {}) => ({ age: '30', costPriority: 'Best Value', focus: 'mix', ...more });
const asked = (more = {}, days = 7) => { const formData = form(more); return describeFocus(focusIn(formData), { limits: needsIn(formData), formData, days }); };

// ── What's chosen ──
test('it\'s off until somebody chooses it, and for anyone under 18', () => {
  assert.equal(focusIn(form({ focus: '' })).any, false);
  assert.equal(focusIn({}).any, false);
  assert.equal(focusIn(form({ focus: 'something else' })).any, false);
  for (const age of ['17', '13', '', undefined, 'abc']) assert.equal(focusIn(form({ age })).any, false, String(age));
  assert.equal(focusIn(form({ age: '18' })).any, true);
  assert.equal(asked({ focus: '' }), '');
});
test('a balanced mix, one thing, or up to three of their own', () => {
  assert.deepEqual(focusIn(form()).parts, ['circulation', 'minerals', 'dense']);
  assert.deepEqual(focusIn(form({ focus: 'minerals' })).parts, ['minerals']);
  assert.deepEqual(focusIn(form({ focus: 'own', focusParts: ['fruit', 'light', 'nonsense', 'omega3', 'dense'] })).parts, ['fruit', 'light', 'omega3']);
  assert.equal(focusIn(form({ focus: 'own', focusParts: [] })).any, false);
  assert.equal(focusIn(form({ focus: 'own', focusParts: 'fruit' })).any, false);
});

// ── What the AI is asked ──
test('the AI hears which foods, and never what it\'s for', () => {
  const text = asked();
  assert.match(text, /heart and circulation, zinc and magnesium, and nutrient-dense foods/);
  assert.match(text, /oily fish/); assert.match(text, /salmon fillets/); assert.match(text, /pumpkin seeds/); assert.match(text, /beetroot|spinach/);
  assert.match(text, /after what they can't eat/i); assert.match(text, /no alcohol/i);
  const formData = { ...form(), store: 'Coles', eatingOccasions: '3', mealVariety: 'Balanced Variety', goal: 'maintain', gender: 'female', height: 165, weight: 60 }, targets = { calories: 2000, protein: 100, fat: 65, carbs: 240 };
  const week = JSON.stringify(weekPrompt({ days: 7, formData, targets })), day = JSON.stringify(mealPlanPrompt({ day: 1, days: 7, formData, targets, perMeal: { main: targets, snack: targets }, foods: [{ key: 'salmon fillets', role: 'protein', amount: 150, unit: 'g' }] }));
  assert.ok(week.includes('oily fish') && day.includes('heart and circulation'));
  for (const prompt of [week, day]) assert.doesNotMatch(prompt, /libido|aphrodis|sexual|testost/i);
  assert.ok(!JSON.stringify(weekPrompt({ days: 7, formData: { ...formData, focus: '' }, targets })).includes('oily fish'));
});
test('what somebody types about it goes no further, the rest does', () => {
  const formData = { ...form({ focus: '' }), store: 'Coles', cuisine: 'Libido-boosting dinners with salmon, aphrodisiac desserts, heart-healthy bowls' }, targets = { calories: 2000, protein: 100, fat: 65, carbs: 240 };
  for (const prompt of [weekPrompt({ days: 7, formData, targets }), mealPlanPrompt({ day: 1, days: 7, formData, targets, perMeal: { main: targets, snack: targets }, foods: [] })]) {
    const { text } = prompt.contents[0].parts[0];
    assert.match(text, /dinners with salmon, desserts, heart-healthy bowls/); assert.doesNotMatch(text, /libido|aphrodis/i);
  }
  assert.doesNotMatch(weekPrompt({ days: 7, formData: { ...formData, cuisine: 'libido boosting' }, targets }).contents[0].parts[0].text, /They ask for/);
});
test('foods they can\'t have aren\'t named, and others take their place', () => {
  const vegan = asked({ diet: 'vegan', allergies: ['treenut'] });
  assert.doesNotMatch(vegan, /salmon|sardine|beef|chicken|prawn|mussel|oily fish|cashew|almond|walnut|egg/);
  assert.match(vegan, /chia seeds|linseed/); assert.match(vegan, /pumpkin seeds/);
  assert.doesNotMatch(asked({ allergies: ['fish', 'shellfish'] }), /salmon|sardine|mussel|prawn/);
  assert.doesNotMatch(asked({ avoid: 'beetroot' }), /beetroot/);
});
test('a small budget gets the cheap ones', () => {
  const cheap = asked({ costPriority: 'Extreme Budget' });
  assert.match(cheap, /canned sardines/); assert.doesNotMatch(cheap, /salmon fillets|mussels|walnuts/);
});

// ── What has to be on the list ──
const listed = (...keys) => keys.map((key, i) => ({ key, role: 'protein', amount: 300, days: [1 + (i % 3)], usual: null, atHome: false }));
const added = (foods, more = {}, days = 7) => { const formData = form(more); return withFocus({ menu: [], foods }, { focus: focusIn(formData), limits: needsIn(formData), formData, days, isAtHome: () => false }).foods; };
test('what the focus is about stays on the list, and is put on it when the AI forgot', () => {
  const foods = added(listed('chicken breast', 'salmon fillets', 'jasmine rice'), { focus: 'circulation' });
  const salmon = foods.find(({ key }) => key === 'salmon fillets'), greens = foods.find(({ key }) => /spinach|beetroot|rocket/.test(key));
  assert.ok(salmon.asked && salmon.focus && greens.asked && greens.focus);
  assert.ok(!foods.find(({ key }) => key === 'chicken breast').asked);
  assert.ok(salmon.days.length >= 2 && greens.days.length >= 4, JSON.stringify([salmon.days, greens.days])); // over the week
  assert.ok(salmon.amount >= 240 && greens.amount >= 200);
  assert.equal(new Set(foods.map(({ key }) => key)).size, foods.length);
});
test('a food they asked for themselves stays theirs', () => {
  const [salmon] = added([{ ...listed('salmon fillets')[0], asked: true }], { focus: 'omega3' });
  assert.ok(salmon.asked && !salmon.focus);
});
test('nothing they can\'t have is added, and a day or two has no more than fits in it', () => {
  const vegan = added(listed('firm tofu'), { diet: 'vegan', allergies: ['treenut', 'sesame'] }), limits = needsIn({ diet: 'vegan', allergies: ['treenut', 'sesame'] }), { notAllowed } = require('../utils/food-needs');
  assert.ok(vegan.length > 3 && vegan.every(({ key }) => !notAllowed(key, limits)), vegan.map(({ key }) => key).join());
  for (const food of added(listed('chicken breast'), {}, 1)) assert.deepEqual(food.days, [1]);
  assert.deepEqual(added(listed('chicken breast'), { focus: '' }), listed('chicken breast'));
});
test('every food it can add has numbers in Cheffy\'s table, and is in its own group', async () => {
  const { tableFacts } = require('../utils/nutrition-facts');
  for (const [id, { pattern, cheap, good }] of Object.entries(GROUPS)) for (const food of new Set([...cheap, ...good])) {
    assert.ok(pattern.test(food), `${food} in ${id}`);
    assert.equal((await tableFacts(food)).source, 'table', food);
  }
});

// ── In a plan ──
const SHELVES = [['Coles Sardines In Springwater', '110g', 1.5, [177, 19, 10.5, 0], { contains: 'Fish' }], ['Coles Pumpkin Seeds', '200g', 4, [538, 30, 45, 2]], ['Coles Beetroot Bunch', '1kg', 4, [40, 1.6, 0.1, 8]], ['Coles Strawberries', '250g', 3.5, [32, 0.7, 0.2, 6]], ['Coles Lean Beef Mince', '500g', 8, [150, 21, 7, 0]]];
const eaten = ({ mealPlan }) => mealPlan.map(({ meals }) => meals.flatMap(({ items }) => items.map(({ key }) => key)));
test('a plan with a focus has its foods in the meals, on a small budget too', async () => {
  for (const costPriority of ['Best Value', 'Extreme Budget']) {
    const kitchen = openKitchen({ extra: SHELVES }), plan = await makePlan({ days: '7', costPriority, focus: 'circulation', age: '30' }), days = eaten(plan);
    assert.ok(days.filter((foods) => foods.some((food) => GROUPS.oilyFish.pattern.test(food))).length >= 2, `${costPriority}: ${days.map((foods) => foods.join()).join(' | ')}`);
    assert.ok(days.filter((foods) => foods.some((food) => GROUPS.greens.pattern.test(food))).length >= 3);
    assert.deepEqual(plan.about.focus, { id: 'circulation', parts: ['circulation'] });
    assert.ok(!plan.budget.asked.some((food) => /sardine|spinach|beetroot/.test(food)), plan.budget.asked.join()); // they didn't ask for those by name
    for (const prompt of kitchen.asked) assert.doesNotMatch(prompt, /libido/i);
  }
});
test('without a focus, or under 18, the plan is what it was', async () => {
  const usual = openKitchen({ extra: SHELVES }), plain = await makePlan({ days: '3', age: '30' });
  const young = openKitchen({ extra: SHELVES }), teen = await makePlan({ days: '3', age: '16', focus: 'mix' });
  assert.equal(plain.about.focus, null); assert.equal(teen.about.focus, null);
  assert.ok(![...usual.asked, ...young.asked].some((prompt) => /oily fish/.test(prompt)));
});
test('a lighter dinner really is smaller, and the day still adds up', async () => {
  openKitchen({ extra: SHELVES });
  const targets = { calories: 2100, protein: 120, fat: 65, carbs: 250 }, plan = await makePlan({ days: '3', age: '30', focus: 'own', focusParts: ['light'] }, targets);
  for (const { meals, totals } of plan.mealPlan) {
    const kcal = Object.fromEntries(meals.map(({ type, subtotal_kcal }) => [type, subtotal_kcal]));
    assert.ok(kcal.Dinner < 0.85 * kcal.Lunch, JSON.stringify(kcal));
    assert.ok(Math.abs(totals.calories / targets.calories - 1) < 0.06, String(totals.calories));
  }
});
test('a name or a recipe with a promise in it doesn\'t get through', async () => {
  const claims = (prompt) => ({ meals: require('./stand-ins/kitchen').cook(prompt).meals.map((meal, i) => ({ ...meal, name: i === 0 ? 'Heart-Healthy Bowl' : meal.name })) });
  openKitchen({ extra: SHELVES, cook: claims, recipe: (usual) => ({ ...usual, description: 'A quick bowl. Great for your libido and testosterone.' }) });
  const { mealPlan } = await makePlan({ days: '1', age: '30', focus: 'mix' });
  for (const { name, description, instructions } of mealPlan.flatMap(({ meals }) => meals)) assert.equal(claimIn([name, description, ...instructions].join(' ')), null, `${name}: ${description}`);
  assert.ok(mealPlan[0].meals.every(({ name, description }) => name && description === 'A quick bowl.'));
});

// ── In the app ──
test('the app has the same choices and food groups as the server', async () => {
  const { FOCUS_OPTIONS, FOCUS_PARTS, FOOD_GROUPS } = await helper;
  assert.deepEqual(FOCUS_PARTS.map(({ id }) => id).sort(), Object.keys(PARTS).sort());
  for (const { value } of FOCUS_OPTIONS) if (value && value !== 'own') assert.ok(focusIn(form({ focus: value })).any, value);
  assert.deepEqual(Object.fromEntries(Object.entries(FOOD_GROUPS).map(([id, { pattern }]) => [id, pattern.source])), Object.fromEntries(Object.entries(GROUPS).map(([id, { pattern }]) => [id, pattern.source])));
  for (const { id, groups } of FOCUS_PARTS) for (const group of PARTS[id].groups) assert.ok(groups.includes(group), `${id} ${group}`);
});
test('the app offers it to adults only, and says what it is and what it isn\'t', async () => {
  const { isAdult, focusHint, focusName, flipPart, FOCUS_OPTIONS } = await helper;
  assert.deepEqual([isAdult({ age: '17' }), isAdult({ age: '18' }), isAdult({ age: '' })], [false, true, false]);
  assert.equal(focusName({ focus: 'mix', focusParts: [] }), 'heart and circulation, zinc and magnesium, and nutrient-dense foods');
  assert.equal(focusName({ focus: 'own', focusParts: ['light'] }), 'lighter dinners');
  assert.equal(focusName({ focus: '' }), '');
  for (const { value } of FOCUS_OPTIONS.filter(({ value: one }) => one)) assert.match(focusHint(value, ['light', 'fruit']).join(' '), /no promise/i);
  assert.deepEqual(focusHint('own', ['light', 'omega3']).slice(0, 1), ['Smaller dinners that aren\'t rich or fried, with more at breakfast and lunch. Salmon, sardines or trout about twice a week. Your diet, allergies and targets still come first.']);
  assert.equal(focusHint('').length, 1);
  assert.deepEqual(flipPart([], 'light'), ['light']);
  assert.deepEqual(flipPart(['light', 'fruit'], 'light'), ['fruit']);
  assert.deepEqual(flipPart(['light', 'fruit', 'dense'], 'omega3'), ['light', 'fruit', 'dense']); // three is the most
});
test('the form points to it when somebody types it as an idea', async () => {
  const { focusSaid } = await helper;
  assert.equal(focusSaid('libido boosting meals', { age: '30', focus: '' }), true);
  for (const [text, formData] of [['libido boosting meals', { age: '30', focus: 'mix' }], ['libido boosting meals', { age: '16', focus: '' }], ['Mediterranean', { age: '30', focus: '' }], ['', { age: '30' }], [undefined, {}]]) assert.equal(focusSaid(text, formData), false);
});
test('a plan says what it has for the focus, from the meals as they are now', async () => {
  const { focusRows } = await helper;
  const day = (dayNumber, ...foods) => ({ dayNumber, meals: [{ name: 'Lunch', items: foods.map(([food, amount]) => ({ key: food, food: food.replace(/ /g, '_'), amount })) }] });
  const mealPlan = [day(1, ['salmon fillets', 150], ['baby spinach', 60]), day(2, ['canned chickpeas', 120], ['walnuts', 20]), day(3, ['canned sardines', 100], ['rocket', 40], ['salmon fillets', 3])], results = {};
  const rows = focusRows({ focus: { id: 'circulation', parts: ['circulation'] } }, mealPlan, results);
  assert.deepEqual(rows.find(({ id }) => id === 'oilyFish'), { id: 'oilyFish', label: 'Oily fish', value: '2 of 3 days', note: 'Salmon fillets and sardines' });
  assert.equal(rows.find(({ id }) => id === 'greens').value, '2 of 3 days');
  assert.ok(rows.every(({ label, note }) => !claimIn(`${label} ${note}`)));
  assert.equal(focusRows({ focus: null }, mealPlan, results), null);
  assert.equal(focusRows(null, mealPlan, results), null);
});
