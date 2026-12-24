'use strict';
// The portions of all days together: each day on its targets, and no pack for the last few grams

require('./stand-ins');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { fitWeek, billFor } = require('../utils/fit-week');
const { priceSteps } = require('../utils/week-shop');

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

test('a dish with chicken doesn\'t get tuna as well, nor pasta next to its rice, when something else does it', () => {
  for (const chicken of [40, 70, 100]) for (const rice of [30, 60, 90]) {
    const [plan] = fitMore([small(chicken, rice)], withMore({ chicken: 2 * chicken + 10, rice: 2 * rice + 10, yoghurt: 1000 }));
    for (const keys of mains(plan)) assert.ok(!(keys.includes('chicken') && keys.includes('tuna')) && !(keys.includes('rice') && keys.includes('pasta')), `${chicken}g and ${rice}g: ${keys.join(', ')}`);
    near(plan.totals.calories, targets.calories, 0.03, 'kcal');
  }
});
test('but the targets go first when nothing else can reach them', () => {
  const bare = small(40, 90), foods = withMore({ chicken: 85 }); bare.chosen[0].items = [item('oats', 90), item('banana', 120)];
  const [plan] = fitMore([bare], new Map([...foods].filter(([key]) => ['oats', 'rice', 'chicken', 'banana', 'broccoli', 'olive oil', 'tuna'].includes(key)))), keys = mains(plan);
  assert.ok(keys.some((one) => one.includes('tuna')), JSON.stringify(keys));
});
test('a few grams of protein are no reason for that, a quarter of it is', () => {
  const tunaFor = (protein) => {
    const goal = { calories: 2000, protein, fat: 50, carbs: 220 }, meal = Object.fromEntries(Object.entries(goal).map(([kind, value]) => [kind, value / 3])), one = small(150, 90);
    one.chosen[0].items = [item('oats', 90), item('banana', 120)];
    const foods = new Map([...withMore({})].filter(([key]) => ['oats', 'rice', 'chicken', 'banana', 'broccoli', 'olive oil', 'tuna'].includes(key)));
    const [plan] = fitWeek({ days: [one], facts: TINS, targets: goal, perMeal: { main: meal, snack: part(0) }, foods, log: () => {} });
    return { hasTuna: mains(plan).flat().includes('tuna'), part: plan.totals.protein / protein };
  };
  const [near, far] = [tunaFor(160), tunaFor(190)];
  assert.ok(!near.hasTuna && near.part > 0.9 && near.part < 0.95, JSON.stringify(near));
  assert.ok(far.hasTuna && far.part > 0.93, JSON.stringify(far));
});
