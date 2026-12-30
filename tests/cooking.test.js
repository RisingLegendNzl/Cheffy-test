'use strict';
// Where somebody is in a recipe, and the timers that run (web/src/helpers/cooking.js)

const { test, beforeEach } = require('node:test');
const assert = require('node:assert/strict');

const kept = new Map();
global.localStorage = { getItem: (key) => kept.get(key) ?? null, setItem: (key, value) => kept.set(key, value), removeItem: (key) => kept.delete(key) };
const cooking = import('../web/src/helpers/cooking.js');
const MEAL = { name: 'Kofta', instructions: ['Cook.', 'Serve.'] }, MIN = 60000, T0 = 1_000_000;
beforeEach(async () => { kept.clear(); (await cooking).reload(T0); });

test('a recipe is known by its name and its steps, so another recipe starts at the beginning', async () => {
  const { idOf, goTo, stepIn } = await cooking, id = idOf(MEAL);
  goTo(id, 1, T0);
  assert.equal(stepIn(id), 1);
  assert.equal(stepIn(idOf({ ...MEAL, instructions: ['Cook it with tofu.', 'Serve.'] })), null); // after a swap
  assert.equal(idOf({ ...MEAL, subtotal_kcal: 5 }), id);
});
test('a timer runs down, waits and goes on, and can get more time', async () => {
  const { startTimer, leftOf, pauseTimer, resumeTimer, moreTime, getCooking } = await cooking, one = () => getCooking().timers[0];
  startTimer({ meal: 'a', step: 0, name: 'Simmer the rice', what: 'Simmer', seconds: 720, upTo: 720 }, T0);
  assert.equal(leftOf(one(), T0 + 2 * MIN), 600);
  pauseTimer(one().id, T0 + 2 * MIN);
  assert.equal(leftOf(one(), T0 + 9 * MIN), 600);
  resumeTimer(one().id, T0 + 9 * MIN);
  assert.equal(leftOf(one(), T0 + 10 * MIN), 540);
  moreTime(one().id, 60, T0 + 10 * MIN);
  assert.equal(leftOf(one(), T0 + 10 * MIN), 600);
  assert.equal(leftOf(one(), T0 + 60 * MIN), 0);
  moreTime(one().id, 120, T0 + 60 * MIN); // it had already gone off
  assert.equal(leftOf(one(), T0 + 60 * MIN), 120);
});
test('the same time of the same step is one timer, and two times are two', async () => {
  const { startTimer, getCooking, stopTimer } = await cooking, about = { meal: 'a', step: 0, name: 'Rice', what: 'Simmer', seconds: 720, upTo: 720 };
  startTimer({ ...about, at: 0 }, T0); startTimer({ ...about, at: 0 }, T0 + 5000); startTimer({ ...about, at: 1, seconds: 300 }, T0);
  assert.equal(getCooking().timers.length, 2);
  stopTimer(getCooking().timers[0].id);
  assert.equal(getCooking().timers.length, 1);
});
test('all of it is still there after a reload, and gone the next day', async () => {
  const { goTo, tick, startTimer, reload, getCooking, stepIn, isTicked } = await cooking;
  goTo('a', 3, T0); tick('a', '3.0', T0); startTimer({ meal: 'a', step: 3, at: 0, name: 'Roast', what: 'Roast', seconds: 3600, upTo: 3600 }, T0);
  reload(T0 + 30 * MIN);
  assert.deepEqual([stepIn('a'), isTicked('a', '3.0'), getCooking().timers.length], [3, true, 1]);
  reload(T0 + 26 * 60 * MIN);
  assert.deepEqual([stepIn('a'), getCooking().timers.length], [null, 0]);
  kept.set('cheffy:cache:cooking', '{"meals":7,"timers":[null,{"id":1}]}'); reload(T0); // not ours
  assert.deepEqual([stepIn('a'), getCooking().timers.length], [null, 0]);
});
test('finishing a recipe clears its place and its timers, and leaves the other one', async () => {
  const { goTo, startTimer, finish, getCooking, stepIn } = await cooking, timer = { step: 0, at: 0, name: 'x', what: 'x', seconds: 60, upTo: 60 };
  goTo('a', 1, T0); goTo('b', 1, T0); startTimer({ ...timer, meal: 'a' }, T0); startTimer({ ...timer, meal: 'b' }, T0);
  finish('a');
  assert.deepEqual([stepIn('a'), stepIn('b'), getCooking().timers.map(({ meal }) => meal)], [null, 1, ['b']]);
});
test('a clock is easy to read from across the kitchen', async () => {
  const { clock } = await cooking;
  assert.deepEqual([720, 65, 9, 0, 3725].map(clock), ['12:00', '1:05', '0:09', '0:00', '1:02:05']);
});
