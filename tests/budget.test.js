'use strict';
// The three budgets: their ranges, what's on top of the low end, and that the app and the server have the same

require('./stand-ins');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { budgetFor, shopSizeFor, CHOICES, WEEK } = require('../utils/budget');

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

const sizes = (more) => CHOICES.map((choice) => shopSizeFor(choice, { variety: 'Balanced Variety', days: 7, ...more }));

test('a dearer tier has more different foods, and so has a plan that hardly repeats', () => {
  const [low, mid, high] = sizes().map(({ mostFoods }) => mostFoods);
  assert.ok(low < mid && mid < high);
  for (const choice of CHOICES) {
    const [often, normal, hardly] = ['High Repetition', 'Balanced Variety', 'Low Repetition'].map((variety) => shopSizeFor(choice, { variety, days: 7 }));
    assert.ok(often.mostFoods < normal.mostFoods && normal.mostFoods < hardly.mostFoods, choice);
    assert.ok(often.perDay > normal.perDay && normal.perDay > hardly.perDay, choice);
    assert.deepEqual([often.repeats, normal.repeats, hardly.repeats], [[7, 4], [3, 2], [1, 1]]); // the same breakfast, and the same lunch or dinner
  }
});
test('more foods are asked for than are bought, and a short plan needs fewer', () => {
  for (const { wished, mostFoods, fewestFoods } of sizes()) assert.ok(wished > mostFoods && mostFoods > fewestFoods);
  const [week] = sizes(), [day] = sizes({ days: 1 });
  assert.ok(day.mostFoods < week.mostFoods && day.fewestFoods + day.fewestFlavours >= 8);
});
test('low goes for the cheapest shop, and the others stay inside their range', () => {
  const [low, mid, high] = sizes();
  assert.equal(low.aim, 0);
  assert.equal(low.top, 0); // nothing is swapped for something better
  for (const [{ aim, top }, choice] of [[mid, 'Best Value'], [high, 'Quality Focus']]) { const { from, to } = budgetFor(choice); assert.ok(from <= aim && aim < top && top < to, choice); }
  assert.ok(low.loyalty < mid.loyalty && mid.loyalty < high.loyalty); // to what matters most, next to its price
});
test('variety goes before low passes its low end, or another tier its top', () => {
  const [low, mid, high] = sizes();
  assert.deepEqual([low.limit, mid.limit, high.limit], [80, mid.top, high.top]);
  assert.deepEqual([low.forDishes, mid.forDishes, high.forDishes], [90, mid.top, high.top]); // what it may cost when dishes would be spoiled otherwise
  assert.ok(low.aDish < mid.aDish && mid.aDish < high.aDish);
  for (const { leanFoods, fewestFoods, leanFlavours, fewestFlavours } of [low, mid, high]) assert.ok(leanFoods < fewestFoods && leanFlavours >= 4 && leanFlavours < fewestFlavours);
});
test('a shorter plan spends its share', () => {
  const { aim, top } = shopSizeFor('Best Value', { variety: 'Balanced Variety', days: 3 }), { from, to } = budgetFor('Best Value', 3);
  assert.ok(from <= aim && aim < top && top < to);
});

test('the app has the same tiers as the server', async () => {
  const app = await web;
  assert.deepEqual(app.CHOICES, CHOICES);
  for (const choice of [...CHOICES, undefined]) for (let days = 1; days <= WEEK; days += 1) assert.deepEqual(app.budgetFor(choice, days), budgetFor(choice, days));
});
