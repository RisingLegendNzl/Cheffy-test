'use strict';
// What's kept about saved plans on a device: the findings of the review of 25 December 2026

const { test, beforeEach } = require('node:test');
const assert = require('node:assert/strict');

const storage = () => {
  const kept = new Map();
  return { getItem: (key) => kept.get(key) ?? null, setItem: (key, value) => kept.set(key, String(value)), removeItem: (key) => kept.delete(key) };
};
beforeEach(() => { globalThis.localStorage = storage(); globalThis.sessionStorage = storage(); });

const cache = import('../web/src/services/localPlanCache.js');
const kept = import('../web/src/services/keptPlans.js');
const names = import('../web/src/helpers/planNames.js');
const plan = { mealPlan: [{ meals: [] }], results: { rice: { userQuantity: 1 } } };

test('clearing the device says when a saved plan has changes that are only here', async () => {
  const { cachePlan, keepChanges, markEdited, isEditedHere, clearQuestion } = await cache;
  cachePlan(plan, { planId: 'a', planName: 'Alpha' });
  assert.equal(isEditedHere(), false);
  assert.match(clearQuestion({ isSaved: true }), /stay in your account/);

  markEdited();
  keepChanges(plan);
  assert.equal(isEditedHere(), true);
  assert.match(clearQuestion({ isSaved: true, isEdited: true }), /changed.*only on this device/);
  assert.match(clearQuestion({ isSaved: false, isEdited: true }), /gone for good/);

  cachePlan(plan, { planId: 'b', planName: 'Beta' }); // saved with its changes, or another one opened
  assert.equal(isEditedHere(), false);
});

test('without a plan on the device nothing is marked as changed', async () => {
  const { markEdited, isEditedHere, getCachedMeta } = await cache;
  markEdited();
  assert.equal(isEditedHere(), false);
  assert.equal(getCachedMeta(), null);
});

test('a name that failed goes back to the last one the account has', async () => {
  const renames = (await names).pendingNames();
  renames.start('p', 'Bulk', 'Beta');
  renames.start('p', 'Cut', 'Bulk');
  assert.equal(renames.failed('p', 'Bulk'), null); // Cut is still on its way
  assert.equal(renames.nameOf('p'), 'Cut');
  assert.equal(renames.failed('p', 'Cut'), 'Beta');
  assert.equal(renames.nameOf('p'), undefined);
});

test('a name that was saved in between is the one to go back to', async () => {
  const renames = (await names).pendingNames();
  renames.start('p', 'Bulk', 'Beta');
  renames.start('p', 'Cut', 'Bulk');
  renames.saved('p', 'Bulk');
  assert.equal(renames.failed('p', 'Cut'), 'Bulk');
  renames.start('p', 'Dry', 'Bulk');
  renames.saved('p', 'Dry');
  renames.start('p', 'Wet', 'Dry');
  assert.equal(renames.failed('p', 'Wet'), 'Dry');
});

test('a delete is remembered until the account has done it, for its own user only', async () => {
  const { setDeleting, doneDeleting, unfinishedDeletes } = await kept;
  setDeleting('u1', 'a');
  setDeleting('u1', 'a');
  setDeleting('u2', 'b');
  assert.deepEqual(unfinishedDeletes('u1'), ['a']);
  assert.deepEqual(unfinishedDeletes('u2'), ['b']);
  doneDeleting('u1', 'a');
  assert.deepEqual(unfinishedDeletes('u1'), []);
  localStorage.setItem('cheffy:cache:deleting', '{broken');
  assert.deepEqual(unfinishedDeletes('u2'), []);
});

test('a message with a button goes when the account changes, others finish by themselves', async () => {
  const { withoutActions } = await import('../web/src/helpers/messages.js');
  const said = { id: 1, message: 'Signed out successfully', action: null };
  assert.deepEqual(withoutActions([said, { id: 2, message: '"Gamma" is back', action: { label: 'Try again' } }]), [said]);
});

// ── Changes to a saved plan go to the account (25 December 2026) ──
test('a changed plan knows when, and that the account doesn\'t have it yet', async () => {
  const { cachePlan, markEdited, markSent, isEditedHere, getCachedMeta } = await cache;
  cachePlan(plan, { planId: 'a', planName: 'Alpha', changedAt: '2026-12-20T10:00:00.000Z' });
  assert.deepEqual([getCachedMeta().changedAt, isEditedHere()], ['2026-12-20T10:00:00.000Z', false]);
  markEdited();
  const { changedAt } = getCachedMeta();
  assert.ok(changedAt > '2026-12-20T10:00:00.000Z' && isEditedHere());
  markSent('a', '2026-12-20T10:00:00.000Z'); // an older change got there, not this one
  assert.equal(isEditedHere(), true);
  markSent('b', changedAt);
  assert.equal(isEditedHere(), true);
  markSent('a', changedAt);
  assert.deepEqual([isEditedHere(), getCachedMeta().changedAt], [false, changedAt]);
});
test('a change made on top of the newest version is always newer, also when this device\'s clock is behind', async () => {
  const { cachePlan, markEdited, getCachedMeta } = await cache, { versionToUse } = await import('../web/src/helpers/planChanges.js');
  const ahead = new Date(Date.now() + 5 * 60000).toISOString(); // the other device's clock
  cachePlan(plan, { planId: 'a', planName: 'Alpha', changedAt: ahead });
  markEdited();
  const first = getCachedMeta().changedAt;
  assert.equal(versionToUse({ here: first, account: ahead }), 'here');
  markEdited();
  assert.equal(versionToUse({ here: getCachedMeta().changedAt, account: first }), 'here');
});
test('of two devices, the last change counts', async () => {
  const { versionToUse } = await import('../web/src/helpers/planChanges.js');
  const early = '2026-12-25T10:00:00.000Z', late = '2026-12-25T11:00:00.000Z';
  assert.equal(versionToUse({ here: null, account: null }), 'same');
  assert.equal(versionToUse({ here: early, account: early }), 'same');
  assert.equal(versionToUse({ here: early, account: late }), 'account');
  assert.equal(versionToUse({ here: null, account: early }), 'account');
  assert.equal(versionToUse({ here: late, account: early }), 'here');
  assert.equal(versionToUse({ here: late, account: null }), 'here');
});
test('changes that couldn\'t be sent are remembered for their own user, and stay when somebody signs out', async () => {
  const { setUnsent, doneSending, unsentPlans } = await kept;
  setUnsent('u1', 'a'); setUnsent('u1', 'a'); setUnsent('u2', 'b');
  assert.deepEqual([unsentPlans('u1'), unsentPlans('u2')], [['a'], ['b']]);
  doneSending('u1', 'a');
  assert.deepEqual([unsentPlans('u1'), unsentPlans('u2')], [[], ['b']]);
  localStorage.setItem('cheffy:cache:unsent', 'nonsense');
  assert.deepEqual(unsentPlans('u2'), []);
});
test('what goes to the account is only what can change, and it always fits', async () => {
  const { changesOf } = await import('../web/src/helpers/planChanges.js');
  const long = 'x'.repeat(400000), before = { name: 'Lunch', instructions: [long] };
  const about = { needs: null, swaps: [1, 2, 3].map((id) => ({ id: String(id), from: 'a', to: 'b', food: { originalIngredient: 'a' }, meals: [{ id: `0.${id}`, before }] })) };
  const sent = changesOf({ planId: 'p', name: 'Alpha', formData: { age: 3 }, mealPlan: [{ meals: [] }], results: { rice: { label: undefined } }, uniqueIngredients: [], budget: undefined, about, changedAt: 'now' });
  assert.deepEqual(Object.keys(sent).sort(), ['about', 'budget', 'changedAt', 'mealPlan', 'results', 'uniqueIngredients']);
  assert.equal(sent.budget, null);
  assert.deepEqual(sent.results, { rice: {} }); // Firestore turns down a plan with undefined in it
  assert.ok(JSON.stringify(sent).length < 1000000);
  assert.deepEqual(sent.about.swaps.map(({ meals }) => Boolean(meals[0].before)), [false, true, true]); // the oldest can't be put back anymore
  assert.ok(about.swaps[0].meals[0].before, 'what\'s on screen is left alone');
});
