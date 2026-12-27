'use strict';
// The three budgets: their ranges, what's on top of the low end, and that the app and the server have the same

require('./stand-ins');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { budgetFor, menuSizeFor, adviceFor, CHOICES, WEEK } = require('../utils/budget');

const web = import('../web/src/helpers/budget.js');

test('each choice in the setup form is one tier with its own range', () => {
  const ranges = CHOICES.map((choice) => { const { tier, from, to } = budgetFor(choice); return [choice, tier, from, to]; });
  assert.deepEqual(ranges, [['Extreme Budget', 'Low', 80, 100], ['Best Value', 'Mid', 100, 140], ['Quality Focus', 'High', 140, 180]]);
});

test('the headroom is 15% of the low end', () => {
  assert.deepEqual(CHOICES.map((choice) => { const { from, headroom } = budgetFor(choice); return from + headroom; }), [92, 115, 161]);
});

test('a shorter plan has its share of the week', () => {
  const { from, to, headroom, days } = budgetFor('Extreme Budget', 3);
  assert.deepEqual([from, to, headroom, days], [34, 43, 5.1, 3]);
});

test('a choice that is not known counts as the middle one, which the form starts with', () => {
  assert.equal(budgetFor(undefined).tier, 'Mid');
  assert.equal(budgetFor('Something else').tier, 'Mid');
});

const MEALS = ['Breakfast', 'Lunch', 'Dinner', 'Snack'], sizes = (more) => CHOICES.map((choice) => menuSizeFor(choice, { variety: 'Balanced Variety', days: 7, meals: MEALS, ...more }));

test('how many different dishes there are goes by the variety and the days, and there are more to choose from', () => {
  for (const choice of CHOICES) for (const days of [1, 3, 7]) {
    const [often, normal, hardly] = ['High Repetition', 'Balanced Variety', 'Low Repetition'].map((variety) => menuSizeFor(choice, { variety, days, meals: MEALS }).repeats);
    for (const type of MEALS) {
      assert.ok(often[type].kinds <= normal[type].kinds && normal[type].kinds <= hardly[type].kinds, `${choice}, ${days} days, ${type}`);
      for (const { kinds, most, ask } of [often[type], normal[type], hardly[type]]) assert.ok(kinds >= 1 && kinds <= days && kinds * most >= days && ask > kinds, `${type}: ${kinds} kinds, ${most} times, ${ask} written`);
    }
  }
  const { repeats } = menuSizeFor('Best Value', { variety: 'Low Repetition', days: 7, meals: MEALS });
  assert.deepEqual(MEALS.map((type) => repeats[type].kinds), [7, 7, 7, 7]); // no dish twice
  assert.deepEqual(menuSizeFor('Extreme Budget', { variety: 'High Repetition', days: 3, meals: MEALS }).repeats, { Breakfast: { kinds: 2, most: 3, ask: 3 }, Lunch: { kinds: 2, most: 2, ask: 3 }, Dinner: { kinds: 2, most: 2, ask: 4 }, Snack: { kinds: 2, most: 3, ask: 3 } });
});
test('two snacks a day take more of them', () => {
  const { Snack } = menuSizeFor('Best Value', { variety: 'Low Repetition', days: 7, meals: [...MEALS, 'Snack'] }).repeats;
  assert.ok(Snack.kinds * Snack.most >= 14);
});
test('how far the money goes depends on how much somebody eats, and on how many days the packs are for', () => {
  const [low, mid, high] = CHOICES, ask = (choice, days, calories) => { const { advice, isTight } = adviceFor(choice, { days, calories }); return [advice, isTight]; };
  assert.deepEqual([ask(high, 7, 2100), ask(mid, 7, 2100), ask(low, 7, 2100)[0]], [[high, false], [mid, false], low]);
  assert.deepEqual(ask(high, 7, 3600), [mid, false]); // $180 for 25,000 kcal
  assert.deepEqual(ask(high, 3, 3600), [mid, true]); // the real plan of 27 December 2026: $60 to $77, and the least there is comes to about $70
  assert.deepEqual([ask(mid, 3, 2100), ask(high, 1, 2100)], [[low, true], [mid, true]]); // never more than one step down: it's still what they chose
  assert.deepEqual(ask(high, 7, undefined), [high, false]);
});
test('low goes for the cheapest menu, and the others stay inside their range', () => {
  const [low, mid, high] = sizes();
  assert.equal(low.aim, 0);
  assert.equal(low.top, 0); // nothing is swapped for something better
  for (const [{ aim, top }, choice] of [[mid, 'Best Value'], [high, 'Quality Focus']]) { const { from, to } = budgetFor(choice); assert.ok(from <= aim && aim < top && top < to, choice); }
  assert.ok(low.aDish < mid.aDish && mid.aDish < high.aDish); // what a better dish is worth
  assert.ok(low.below > mid.below && mid.below > high.below); // and how much a dollar counts
  assert.ok(low.off > 0 && low.off < mid.off && low.off < high.off); // with more to spend a day can come closer to its targets
});
test('a shorter plan spends its share', () => {
  const { aim, top } = menuSizeFor('Best Value', { variety: 'Balanced Variety', days: 3, meals: MEALS }), { from, to } = budgetFor('Best Value', 3);
  assert.ok(from <= aim && aim < top && top < to);
});

test('the app has the same tiers as the server', async () => {
  const app = await web;
  assert.deepEqual(app.CHOICES, CHOICES);
  for (const choice of [...CHOICES, undefined]) for (let days = 1; days <= WEEK; days += 1) assert.deepEqual(app.budgetFor(choice, days), budgetFor(choice, days));
});
