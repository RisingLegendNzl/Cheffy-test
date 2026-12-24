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
