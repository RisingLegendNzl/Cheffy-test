'use strict';
// What the last plans had, so the next one is different (web/src/helpers/recentDishes.js). It's only on the device, and goes along with
// the question for a new plan. utils/flavour-styles.js reads it there.

const { test, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { recentIn } = require('../utils/flavour-styles');

const storage = () => { const kept = new Map(); return { getItem: (key) => kept.get(key) ?? null, setItem: (key, value) => kept.set(key, String(value)), removeItem: (key) => kept.delete(key) }; };
beforeEach(() => { globalThis.localStorage = storage(); globalThis.sessionStorage = storage(); });
const recents = import('../web/src/helpers/recentDishes.js'), cache = import('../web/src/services/localPlanCache.js');
const planOf = (names, styles) => ({ mealPlan: names.map((day) => ({ meals: day.map((name) => ({ name, items: [] })) })), about: styles && { styles } });

test('the dishes and flavours of a plan are remembered, the newest first and each once', async () => {
  const { withPlan } = await recents;
  const first = withPlan(null, planOf([['Porridge', 'Tuna Wrap'], ['Porridge', 'Dal']], ['greek', 'indian']));
  assert.deepEqual(first, { dishes: ['Porridge', 'Tuna Wrap', 'Dal'], styles: ['greek', 'indian'] });
  const second = withPlan(first, planOf([['Omelette', 'Tuna Wrap']], ['thai', 'greek']));
  assert.deepEqual(second, { dishes: ['Omelette', 'Tuna Wrap', 'Porridge', 'Dal'], styles: ['thai', 'greek', 'indian'] });
  assert.deepEqual(recentIn(second).dishes, second.dishes);
});
test('it keeps no more than the last few plans, and gets by with a plan from before or none at all', async () => {
  const { withPlan } = await recents;
  let kept = null;
  for (let i = 0; i < 20; i += 1) kept = withPlan(kept, planOf([[`Dish ${i}a`, `Dish ${i}b`, `Dish ${i}c`]], [`one${i}`, `two${i}`]));
  assert.ok(kept.dishes.length <= 40 && kept.dishes[0] === 'Dish 19a' && kept.styles.length <= 8 && kept.styles[0] === 'one19');
  assert.deepEqual(withPlan(kept, { mealPlan: [], about: null }), kept);
  assert.deepEqual(withPlan(null, planOf([['Dal', '', null]])), { dishes: ['Dal'], styles: [] });
  assert.deepEqual(withPlan(null, { mealPlan: [], about: { styles: ['greek'] } }), { dishes: [], styles: [] }); // that plan is gone, so it isn't someone's last one
  for (const odd of [undefined, 'x', { dishes: 7 }, { styles: [3] }]) assert.deepEqual(withPlan(odd, {}), { dishes: [], styles: [] });
});
test('it stays on the device until that\'s cleared or someone signs out', async () => {
  const { keepRecent, keptRecent, clearAll } = await cache, one = { dishes: ['Dal'], styles: ['indian'] };
  assert.equal(keptRecent(), null);
  keepRecent(one);
  assert.deepEqual(keptRecent(), one);
  clearAll();
  assert.equal(keptRecent(), null);
});
