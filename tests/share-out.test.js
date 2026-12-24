'use strict';
// Which foods from the shop are for which day

require('./stand-ins');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { shareOut } = require('../utils/share-out');

const DAY = { kcal: 2400, p: 130, f: 75, c: 290 };
// For a week: kcal, protein, fat and carbs per 100 g, how much there is, on which days the list has it, and what fits in a day
const food = (key, role, [kcal, p, f, c], amount, days, [least, most]) => ({ key, role, per: { kcal: kcal / 100, p: p / 100, f: f / 100, c: c / 100 }, amount, there: amount * 1.1, days, least, most });
const WEEK = [
  food('oats', 'carbs', [383, 13, 6, 68], 560, [1, 2, 3, 4, 5, 6, 7], [25, 130]), food('rice', 'carbs', [355, 7, 1, 80], 750, [1, 2, 4, 6], [25, 220]),
  food('pasta', 'carbs', [364, 13, 2, 75], 450, [3, 5, 7], [25, 220]), food('bread', 'carbs', [245, 9, 3, 44], 700, [1, 2, 3, 4, 5, 6, 7], [30, 200]),
  food('eggs', 'protein', [139, 13, 10, 1], 620, [1, 3, 5, 6], [50, 250]), food('chicken', 'protein', [125, 20, 5, 0], 1150, [1, 2, 4, 6], [75, 340]),
  food('tuna', 'protein', [109, 26, 1, 0], 420, [3, 7], [75, 300]), food('beans', 'protein', [104, 7, 0, 18], 480, [2, 5, 7], [40, 280]),
  food('peas', 'veg', [83, 5, 0, 14], 500, [1, 4, 7], [60, 400]), food('carrots', 'veg', [44, 1, 0, 10], 700, [2, 3, 5, 6], [20, 300]), food('spinach', 'veg', [29, 3, 0, 4], 280, [3, 5], [15, 150]),
  food('bananas', 'fruit', [98, 1, 0, 23], 1100, [1, 2, 4, 5, 6, 7], [40, 300]), food('milk', 'dairy', [66, 3.4, 3.6, 5], 2700, [1, 2, 3, 4, 5, 6, 7], [60, 600]),
  food('peanut butter', 'fat', [633, 26, 50, 20], 230, [1, 3, 5, 7], [8, 60]), food('oil', 'fat', [900, 0, 100, 0], 130, [1, 2, 3, 4, 5, 6, 7], [3, 30]),
  food('soy sauce', 'flavour', [53, 8, 0, 5], 60, [1, 2, 4], [60, 60]),
];
const at = (key) => WEEK.find((one) => one.key === key);
const macros = (day) => Object.fromEntries(Object.keys(DAY).map((kind) => [kind, day.reduce((sum, { key, amount }) => sum + amount * at(key).per[kind], 0)]));
const near = (value, wanted, part, what) => assert.ok(Math.abs(value / wanted - 1) <= part, `${what}: ${value} of ${wanted}`);

test("every day gets foods that come to that day's calories and macros", () => {
  const days = shareOut({ foods: WEEK, goal: DAY, days: 7 });
  assert.equal(days.length, 7);
  days.forEach((day, i) => { const sum = macros(day); near(sum.kcal, DAY.kcal, 0.03, `day ${i + 1} kcal`); near(sum.p, DAY.p, 0.1, `day ${i + 1} protein`); near(sum.f, DAY.f, 0.12, `day ${i + 1} fat`); near(sum.c, DAY.c, 0.1, `day ${i + 1} carbs`); });
});
test('the days together take no more than there is', () => {
  const days = shareOut({ foods: WEEK, goal: DAY, days: 7 });
  for (const { key, there, role } of WEEK) if (role !== 'flavour') assert.ok(days.flat().filter((one) => one.key === key).reduce((sum, { amount }) => sum + amount, 0) <= there + 1, key);
});
test('a food is for the days the list has it on, and never for less than makes sense', () => {
  const days = shareOut({ foods: WEEK, goal: DAY, days: 7 });
  const on = (key) => days.flatMap((day, i) => (day.some((one) => one.key === key) ? [i + 1] : []));
  assert.deepEqual(on('tuna'), [3, 7]);
  assert.ok(on('chicken').filter((day) => [1, 2, 4, 6].includes(day)).length >= 3);
  for (const { key, amount } of days.flat()) assert.ok(amount >= at(key).least * 0.99, `${key}: ${amount}`);
});
test('a food that was meant for more days than there is enough for goes to fewer', () => {
  const few = WEEK.map((one) => (one.key === 'tuna' ? { ...one, amount: 95, there: 95, days: [1, 2, 3, 4, 5, 6, 7] } : one));
  assert.equal(shareOut({ foods: few, goal: DAY, days: 7 }).flat().filter(({ key }) => key === 'tuna').length, 1);
});
test('it goes to the days with a dish that needs it first', () => {
  const few = WEEK.map((one) => (one.key === 'tuna' ? { ...one, amount: 190, there: 190, days: [1, 2, 3, 5, 7], needed: [5, 2] } : one));
  assert.deepEqual(shareOut({ foods: few, goal: DAY, days: 7 }).flatMap((day, i) => (day.some(({ key }) => key === 'tuna') ? [i + 1] : [])), [2, 5]);
});
test('the days of a food that was left out go to others, so no day is without protein or vegetables', () => {
  const days = shareOut({ foods: WEEK.filter(({ key }) => key !== 'tuna' && key !== 'spinach'), goal: DAY, days: 7 });
  days.forEach((day, i) => { for (const role of ['protein', 'carbs', 'veg']) assert.ok(day.some(({ key }) => at(key).role === role), `day ${i + 1} has no ${role}`); });
});
test('two tins that are just under a portion each are for two days', () => {
  const tin = { ...food('canned sardines', 'protein', [177, 19, 1, 10], 220, [2, 6], [110, 400]), there: 221, least: 114 };
  const days = shareOut({ foods: [...WEEK, tin], goal: DAY, days: 7 }).map((day) => day.some(({ key }) => key === 'canned sardines'));
  assert.deepEqual(days, [false, true, false, false, false, true, false]);
});
test('flavourings go along with the days they are for', () => {
  const days = shareOut({ foods: WEEK, goal: DAY, days: 7 });
  assert.deepEqual(days.map((day) => day.some(({ key }) => key === 'soy sauce')), [true, true, false, true, false, false, false]);
});
test('one day gets all of it', () => {
  const [day] = shareOut({ foods: WEEK.map((one) => ({ ...one, amount: one.amount / 7, there: one.there, days: [1] })), goal: DAY, days: 1 });
  near(macros(day).kcal, DAY.kcal, 0.03, 'kcal');
});
