'use strict';
// What the app says and offers around a plan: the AI models to pick from, and the loading screen while a menu is made

require('./stand-ins');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { SUPPORTED_MODELS, PRIMARY_MODEL, modelsFor } = require('../utils/llm-provider');

const models = import('../web/src/helpers/aiModels.js'), progress = import('../web/src/helpers/prepProgress.js');

// ── The AI model ──
test('every model the app offers is one the server knows, and the usual one is the same on both', async () => {
  const { AI_MODELS, USUAL_MODEL } = await models;
  assert.equal(USUAL_MODEL, PRIMARY_MODEL);
  assert.ok(AI_MODELS.length >= 2 && AI_MODELS.some(({ value }) => value === USUAL_MODEL));
  for (const { value, label, description } of AI_MODELS) {
    assert.equal(modelsFor(value)[0], value);
    assert.equal(label, SUPPORTED_MODELS[value].label);
    assert.ok(description);
  }
});
test('a model that OpenAI took away, or will soon, makes room for the usual one', async () => {
  const { knownModel, USUAL_MODEL } = await models;
  for (const old of ['gpt-5.1', 'gpt-4.1', 'gpt-4.1-mini', 'o4-mini', 'gemini-2.0-flash', '', null, undefined]) assert.equal(knownModel(old), USUAL_MODEL, String(old));
  for (const now of ['gpt-6.1-terra', 'gpt-6.3-astra']) assert.equal(knownModel(now), now);
});

// ── While a plan is made ──
const after = async (...events) => { const { EMPTY_PREP, applyPrepEvent } = await progress; return events.reduce((prep, [type, data]) => applyPrepEvent(prep, type, data), EMPTY_PREP); };
const OATS = ['ingredient:searching', { key: 'oats', name: 'rolled oats' }], FOUND = ['ingredient:priced', { key: 'oats', found: true, price: 1.7, size: '750g', needed: 900 }], MANGO = ['ingredient:searching', { key: 'mango', name: 'mango' }], GONE = ['ingredient:priced', { key: 'mango', found: false }];
const CHOSEN = ['shopping:chosen', { items: [{ key: 'oats', name: 'rolled oats', cost: 1.7, found: true }, { key: 'rice', name: 'rice', cost: 0, found: false, atHome: true }] }];

test('foods come in one by one while the dishes are being written, and only those of the menu stay', async () => {
  const looking = await after(OATS, MANGO, FOUND, GONE);
  assert.deepEqual(Object.values(looking.items).map(({ status }) => status), ['found', 'missing']);
  assert.equal(looking.isChosen, false);
  const chosen = await after(OATS, MANGO, FOUND, GONE, CHOSEN);
  assert.deepEqual([Object.keys(chosen.items), chosen.isChosen], [['oats', 'rice'], true]);
});
test('it says what is going on while the shop is asked, and names no price before there is a menu', async () => {
  const { marketDial } = await progress, say = async (...events) => marketDial(await after(...events), 'Coles');
  assert.match((await say()).small, /dishes/i);
  const looking = await say(OATS, MANGO, FOUND);
  assert.deepEqual([looking.big, looking.unit], ['1 of 2', 'found']);
  assert.match(looking.small, /Coles/); assert.doesNotMatch(looking.small, /\$/); // those are of dishes that may not make it
  assert.match((await say(OATS, FOUND)).small, /budget/i);
  assert.match((await say(OATS, FOUND, CHOSEN)).small, /\$1\.70/);
});
