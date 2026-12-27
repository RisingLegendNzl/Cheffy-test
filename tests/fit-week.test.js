'use strict';
// The portions of all days together: each day on its targets, and no pack for the last few grams

require('./stand-ins');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { fitWeek, billFor } = require('../utils/fit-week');
const { priceSteps } = require('../utils/price-steps');

const PER = { oats: [383, 13, 6, 68], rice: [355, 7, 1, 80], chicken: [125, 20, 5, 0], yoghurt: [97, 9, 5, 4], banana: [98, 1, 0, 23], 'peanut butter': [633, 26, 50, 20], 'olive oil': [900, 0, 100, 0], broccoli: [35, 3, 0, 4] };
const ROLE = { oats: 'carbs', rice: 'carbs', chicken: 'protein', yoghurt: 'dairy', banana: 'fruit', 'peanut butter': 'fat', 'olive oil': 'fat', broccoli: 'veg' };
const facts = new Map(Object.entries(PER).map(([key, [kcal, protein, fat, carbs]]) => [key, { source: 'table', per: 'g', state: 'as_sold', density: 1, kcal, protein, fat, carbs }]));
const PRICES = { oats: [1.7, '750g'], rice: [2, '1kg'], chicken: [9, '500g'], yoghurt: [6, '1kg'], banana: [0.6, 'each', { pack_grams: 120 }], 'peanut butter': [3, '500g'], 'olive oil': [8, '500ml'], broccoli: [2, '500g'] };
const shop = (more = {}) => new Map(Object.entries({ ...PRICES, ...more }).map(([key, [price, size, rest]]) => [key, { key, role: ROLE[key], unit: 'g', steps: priceSteps([{ name: key, url: key, price, size, ...rest }], key, 5000) }]));

const targets = { calories: 1800, protein: 110, fat: 45, carbs: 235 }, part = (share) => Object.fromEntries(Object.entries(targets).map(([kind, value]) => [kind, value * share]));
const perMeal = { main: part(1 / 3), snack: part(0) };
const item = (key, qty_value) => ({ key, normalizedKey: key, qty_value, qty_unit: 'g', stateHint: 'as_pack' });
const day = (dayNumber, { yoghurt = 200, oil = 12, butter = 20 } = {}) => ({ dayNumber, chosen: [
  { type: 'Breakfast', name: 'Oats', items: [item('oats', 90), item('yoghurt', yoghurt), item('banana', 120), ...(butter ? [item('peanut butter', butter)] : [])] },
  { type: 'Lunch', name: 'Rice bowl', items: [item('rice', 100), item('chicken', 150), ...(oil ? [item('olive oil', oil)] : [])] },
  { type: 'Dinner', name: 'Chicken', items: [item('chicken', 130), item('rice', 90), item('broccoli', 150)] },
] });
const fit = (days, foods = shop()) => fitWeek({ days, facts, targets, perMeal, foods, log: () => {} });
const used = (plans, key) => plans.flatMap(({ meals }) => meals).flatMap(({ items }) => items).filter((one) => one.key === key).reduce((sum, one) => sum + one.qty_value, 0);
const near = (value, wanted, room, what) => assert.ok(Math.abs(value / wanted - 1) <= room, `${what}: ${value} of ${wanted}`);
const onTarget = (plans) => plans.forEach(({ dayNumber, totals }) => { near(totals.calories, targets.calories, 0.03, `day ${dayNumber} kcal`); near(totals.protein, targets.protein, 0.08, `day ${dayNumber} protein`); near(totals.fat, targets.fat, 0.12, `day ${dayNumber} fat`); near(totals.carbs, targets.carbs, 0.09, `day ${dayNumber} carbs`); });

test('every day lands on its targets', () => onTarget(fit([day(1), day(2), day(3)])));

test('there is no second pack for the last few grams of it', () => {
  const days = [1, 2, 3, 4].map((n) => day(n, { yoghurt: 270 })), dear = { yoghurt: [6, '1kg'] };
  const free = used(fit(days, shop({ yoghurt: [0.01, '1kg'] })), 'yoghurt'), plans = fit(days, shop(dear));
  assert.ok(free > 1010 && free < 1500, `the test needs a little more than one pack: ${free}`);
  assert.ok(used(plans, 'yoghurt') <= 1010, `${used(plans, 'yoghurt')}`);
  onTarget(plans);
});
test('but there is when the days need it', () => {
  const plans = fit([1, 2, 3, 4].map((n) => day(n)), shop({ chicken: [9, '700g'] }));
  assert.ok(used(plans, 'chicken') > 707, `${used(plans, 'chicken')}`);
  onTarget(plans);
});
test('what was bought is used before anything more is', () => {
  const few = shop(); few.get('banana').there = 150; // one banana for three days, and the meals ask for four
  const days = [1, 2, 3].map((n) => { const one = day(n); one.chosen[0].items[2].qty_value = 160; one.chosen[0].items[0].qty_value = 60; return one; });
  const plans = fit(days, few);
  assert.ok(used(fit(days), 'banana') > 200, `the test needs meals that would take more: ${used(fit(days), 'banana')}`);
  assert.ok(used(plans, 'banana') <= 150, `${used(plans, 'banana')}`);
  onTarget(plans);
});
test('of what\'s counted nearly all of it is used, and not a piece less in every meal', () => {
  const numbers = (kcal, protein, fat, carbs) => ({ source: 'table', per: 'g', state: 'as_sold', density: 1, kcal, protein, fat, carbs }), MORE = new Map([...facts, ['bread', numbers(240, 10, 3, 40)], ['beans', numbers(90, 5, 0.5, 13)]]);
  const big = { calories: 3400, protein: 160, fat: 95, carbs: 470 }, share = (of) => Object.fromEntries(Object.entries(big).map(([kind, value]) => [kind, value * of])), slices = (count) => ({ key: 'bread', normalizedKey: 'bread', qty_value: count, qty_unit: 'slice', unitGrams: 38, stateHint: 'as_pack' });
  const days = [1, 2, 3].map((n) => ({ dayNumber: n, chosen: [{ type: 'Breakfast', name: 'Beans on Toast', dish: 'a', items: [item('beans', 350), slices(5), item('olive oil', 5)] }, { type: 'Lunch', name: 'Chicken with Toast', dish: 'b', items: [item('chicken', 150), slices(3), item('rice', 80), item('olive oil', 10)] }, { type: 'Dinner', name: 'Chicken Rice', dish: 'c', items: [item('chicken', 150), item('rice', 160), item('olive oil', 15)] }, { type: 'Snack', name: 'Toast', dish: 'd', items: [slices(3), item('peanut butter', 40), item('banana', 120)] }] }));
  const plenty = (key, amount) => [key, { key, role: ROLE[key] || 'carbs', unit: 'g', there: amount, steps: [{ upTo: amount, cost: 3 }, { upTo: 2 * amount, cost: 6 }] }], foods = new Map([...['beans', 'chicken', 'rice', 'banana'].map((key) => plenty(key, 5000)), plenty('olive oil', 500), plenty('peanut butter', 375), plenty('bread', 656)]);
  const counted = fitWeek({ days, facts: MORE, targets: big, perMeal: { main: share(0.28), snack: share(0.16) }, foods, log: () => {} }).map(({ meals }) => meals.flatMap(({ items }) => items).filter(({ key }) => key === 'bread').map(({ qty_value }) => qty_value));
  assert.ok(counted.flat().reduce((all, one) => all + one, 0) >= 15, JSON.stringify(counted)); // of the 17 slices in a loaf
  assert.equal(new Set(counted.map(String)).size, 1, JSON.stringify(counted)); // the same dish is still the same every day
});
test('a day that needs more than there is gets it where that costs least', () => {
  const tight = shop({ chicken: [9, '250g'], yoghurt: [1, '1kg'] }); tight.get('chicken').there = 505; tight.get('yoghurt').there = 1010; // enough chicken for two days
  const plans = fit([1, 2, 3].map((n) => day(n)), tight);
  onTarget(plans);
  const cost = billFor(plans, { facts, foods: tight }), free = billFor(fit([1, 2, 3].map((n) => day(n)), shop({ chicken: [9, '250g'], yoghurt: [1, '1kg'] })), { facts, foods: tight });
  assert.ok(cost <= free, `$${cost} instead of $${free}`);
});
test('a day with too little fat gets some, from what is in the shop and where it goes with the meal', () => {
  const plans = fit([day(1), day(2, { oil: 0, butter: 0 })]), added = plans[1].meals.flatMap(({ type, items }) => items.filter(({ key }) => ROLE[key] === 'fat').map(({ key }) => [type, key]));
  assert.ok(added.length > 0);
  for (const [type, key] of added) assert.ok(key === 'olive oil' ? type !== 'Breakfast' : type === 'Breakfast', `${key} at ${type}`);
  onTarget(plans);
});
test('nothing is added to a day that is fine', () => {
  const [plan] = fit([day(1)]);
  assert.deepEqual(plan.meals.map(({ items }) => items.length), [4, 3, 3]);
});
test('the meals that were given stay as they are', () => {
  const given = day(1, { oil: 0, butter: 0 }), before = JSON.stringify(given);
  fit([given]);
  assert.equal(JSON.stringify(given), before);
});

// ── Foods that belong together ──
const TINS = new Map([...facts, ['tuna', { source: 'table', per: 'g', state: 'as_sold', density: 1, kcal: 109, protein: 26, fat: 1, carbs: 0 }], ['pasta', { source: 'table', per: 'g', state: 'dry', density: 1, kcal: 364, protein: 13, fat: 2, carbs: 75 }]]);
const withMore = (there) => { const foods = shop(); for (const [key, role, amount] of [['tuna', 'protein', 600], ['pasta', 'carbs', 1000]]) foods.set(key, { key, role, unit: 'g', there: amount, steps: priceSteps([{ name: key, url: key, price: 1, size: '1kg' }], key, 5000) }); for (const [key, amount] of Object.entries(there)) foods.get(key).there = amount; return foods; };
const fitMore = (days, foods) => fitWeek({ days, facts: TINS, targets, perMeal, foods, log: () => {} });
const small = (chicken, rice) => { const one = day(1); one.chosen[1].items = [item('rice', rice), item('chicken', chicken), item('olive oil', 12)]; one.chosen[2].items = [item('chicken', chicken), item('rice', rice), item('broccoli', 150)]; return one; };
const mains = (plan) => plan.meals.filter(({ type }) => type !== 'Breakfast').map(({ items }) => items.map(({ key }) => key));

test('a dish with chicken doesn\'t get tuna as well, nor pasta next to its rice', () => {
  for (const chicken of [40, 70, 100]) for (const rice of [30, 60, 90]) {
    const [plan] = fitMore([small(chicken, rice)], withMore({ chicken: 2 * chicken + 10, rice: 2 * rice + 10, yoghurt: 1000 }));
    for (const keys of mains(plan)) assert.ok(!(keys.includes('chicken') && keys.includes('tuna')) && !(keys.includes('rice') && keys.includes('pasta')), `${chicken}g and ${rice}g: ${keys.join(', ')}`);
    near(plan.totals.calories, targets.calories, 0.03, 'kcal');
  }
});
test('when a day can\'t get there any other way its dishes get other proportions, and never another kind of meat', () => {
  const bare = small(75, 90); bare.chosen[0].items = [item('oats', 90), item('banana', 120)];
  const [plan] = fitMore([bare], new Map([...withMore({})].filter(([key]) => ['oats', 'rice', 'chicken', 'banana', 'broccoli', 'olive oil', 'tuna'].includes(key))));
  near(plan.totals.protein, targets.protein, 0.09, 'protein');
  for (const keys of mains(plan)) assert.ok(!keys.includes('tuna'), keys.join(', '));
  assert.ok(used([plan], 'chicken') > 1.75 * 150, `${used([plan], 'chicken')}g of chicken instead of 150g`);
});

test('a handful of leaves that hardly makes a difference isn\'t added', () => {
  const LEAVES = new Map([...facts, ['spinach', { source: 'table', per: 'g', state: 'as_sold', density: 1, kcal: 23, protein: 2.9, fat: 0.4, carbs: 1.4 }]]);
  const foods = new Map([...shop(), ['spinach', { key: 'spinach', role: 'veg', unit: 'g', there: 1000, steps: [{ upTo: 1000, cost: 0.1 }] }]].filter(([key]) => !['yoghurt', 'peanut butter'].includes(key)));
  for (let chicken = 60; chicken <= 130; chicken += 5) {
    const one = small(chicken, 90); one.chosen[0].items = [item('oats', 90), item('banana', 120)];
    const [plan] = fitWeek({ days: [one], facts: LEAVES, targets, perMeal, foods, log: () => {} });
    for (const { items } of plan.meals) assert.ok(!items.some(({ key }) => key === 'spinach'), `${chicken}g of chicken: ${items.map(({ key, qty_value }) => `${qty_value}g ${key}`).join(', ')}`);
  }
});

test('beans and cheese give as much protein as they can, before the carbs are exact', () => {
  const PANTRY = new Map([...facts, ['beans', { source: 'table', per: 'g', state: 'as_sold', density: 1, kcal: 113, protein: 6.5, fat: 1.5, carbs: 16 }], ['cheddar', { source: 'table', per: 'g', state: 'as_sold', density: 1, kcal: 405, protein: 25, fat: 34, carbs: 0.5 }]]);
  const foods = new Map([['beans', 'protein'], ['cheddar', 'dairy'], ['rice', 'carbs'], ['broccoli', 'veg'], ['olive oil', 'fat']].map(([key, role]) => [key, { key, role, unit: 'g', there: 5000, steps: [{ upTo: 5000, cost: 1 }] }]));
  const beans = { dayNumber: 1, chosen: [
    { type: 'Breakfast', name: 'Beans and rice', items: [item('beans', 200), item('rice', 50), item('cheddar', 30)] },
    { type: 'Lunch', name: 'Bean bowl', items: [item('beans', 150), item('rice', 80), item('broccoli', 150), item('cheddar', 25), item('olive oil', 5)] },
    { type: 'Dinner', name: 'Bean bake', items: [item('beans', 200), item('rice', 70), item('cheddar', 40), item('broccoli', 150)] },
  ] };
  const [{ totals }] = fitWeek({ days: [beans], facts: PANTRY, targets, perMeal, foods, log: () => {} });
  assert.ok(totals.protein > 0.86 * targets.protein, `${totals.protein.toFixed(0)}g of ${targets.protein}g protein`);
  near(totals.calories, targets.calories, 0.03, 'kcal'); near(totals.fat, targets.fat, 0.12, 'fat'); near(totals.carbs, targets.carbs, 0.09, 'carbs');
});

// ── One recipe for one dish ──
const dished = ({ dayNumber, chosen }) => ({ dayNumber, chosen: chosen.map((meal) => ({ ...meal, dish: meal.name })) }), amounts = (plan, name) => plan.meals.find((meal) => meal.name === name).items.map(({ key, qty_value }) => `${key} ${qty_value}`);
/** Not further off than a day may be for a dish that's the same every time. */
const closeEnough = (plans) => plans.forEach(({ dayNumber, totals }) => Object.entries({ calories: 0.03, protein: 0.09, fat: 0.17, carbs: 0.13 }).forEach(([kind, room]) => near(totals[kind], targets[kind], room, `day ${dayNumber} ${kind}`)));
test('a dish on two days has the same amounts on both, and the days are still close to their targets', () => {
  const one = day(1), other = day(2);
  other.chosen[2] = { type: 'Dinner', name: 'Chicken salad', items: [item('chicken', 180), item('rice', 60), item('broccoli', 200), item('olive oil', 10)] };
  const plans = fit([dished(one), dished(other)]);
  for (const name of ['Oats', 'Rice bowl']) assert.deepEqual(amounts(plans[0], name), amounts(plans[1], name));
  closeEnough(plans);
});
test('when a day needs other amounts one dish takes care of that, and the other stays the same', () => {
  const dinners = { rice: [item('rice', 150), item('broccoli', 100)], chicken: [item('chicken', 60), item('rice', 60), item('broccoli', 100)], nuts: [item('chicken', 120), item('rice', 60), item('peanut butter', 45), item('broccoli', 100)] };
  for (const [first, second] of [['rice', 'nuts'], ['nuts', 'rice'], ['rice', 'chicken'], ['chicken', 'nuts']]) {
    const plans = fit([first, second].map((name, d) => { const one = day(d + 1); one.chosen[2] = { type: 'Dinner', name: `${name} dinner`, items: dinners[name] }; return dished(one); }));
    assert.ok(['Oats', 'Rice bowl'].some((name) => amounts(plans[0], name).join() === amounts(plans[1], name).join()), `${first} and ${second}: ${amounts(plans[0], 'Rice bowl')} and ${amounts(plans[1], 'Rice bowl')}`);
    closeEnough(plans);
  }
});
test('what\'s added to a meal is said to be next to it when it isn\'t part of the dish', () => {
  const thin = { dayNumber: 1, chosen: [{ type: 'Breakfast', name: 'Eggs on Toast', items: [item('eggs', 100), item('bread', 40)] }, { type: 'Lunch', name: 'Rice bowl', items: [item('rice', 40), item('chicken', 150), item('olive oil', 10)] }, { type: 'Dinner', name: 'Chicken', items: [item('chicken', 130), item('rice', 40), item('broccoli', 150)] }] };
  const more = new Map([...facts, ['eggs', { source: 'table', per: 'g', state: 'as_sold', density: 1, kcal: 127, protein: 12.7, fat: 8.4, carbs: 1 }], ['bread', { source: 'table', per: 'g', state: 'as_sold', density: 1, kcal: 240, protein: 10, fat: 3, carbs: 40 }]]);
  const foods = new Map([...shop(), ['eggs', { key: 'eggs', role: 'protein', unit: 'g', there: 600, steps: [{ upTo: 600, cost: 5 }] }], ['bread', { key: 'bread', role: 'carbs', unit: 'g', there: 650, steps: [{ upTo: 650, cost: 3 }] }]].filter(([key]) => !['oats', 'peanut butter'].includes(key)));
  const [plan] = fitWeek({ days: [thin], facts: more, targets, perMeal, foods, log: () => {} }), [breakfast] = plan.meals;
  for (const one of breakfast.items.slice(2)) assert.ok(/banana|yoghurt/.test(one.key) ? one.aside : !one.aside, one.key);
  assert.ok(breakfast.items.length > 2, 'the test needs a day that\'s short of something');
});
