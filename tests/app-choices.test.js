'use strict';
// What the app says and offers around a plan: the AI models to pick from, and the loading screen while a menu is made

require('./stand-ins');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { SUPPORTED_MODELS, PRIMARY_MODEL, modelsFor } = require('../utils/llm-provider');

const models = import('../web/src/helpers/aiModels.js'), progress = import('../web/src/helpers/prepProgress.js');

// ── The AI model ──
test('there are three models, and the app and the server say the same about each', async () => {
  const { AI_MODELS, USUAL_MODEL, REASONING } = await models, server = require('../utils/thinking');
  assert.equal(USUAL_MODEL, PRIMARY_MODEL);
  assert.deepEqual(AI_MODELS.map(({ tier, name, preset }) => [tier, name, preset]), [['Budget', 'Luna', 'medium'], ['Mid-tier', 'Sol', 'high'], ['Premium', 'Astra', 'xhigh']]);
  assert.equal(AI_MODELS.find(({ value }) => value === USUAL_MODEL).name, 'Sol');
  for (const { value, label, tier, preset, description } of AI_MODELS) {
    assert.equal(modelsFor(value)[0], value);
    assert.deepEqual([label, tier, preset], [SUPPORTED_MODELS[value].label, SUPPORTED_MODELS[value].tier, SUPPORTED_MODELS[value].preset]);
    assert.ok(description);
  }
  assert.deepEqual(REASONING.map(({ value, label }) => [value, label]), Object.entries(server.LEVELS).map(([value, { label }]) => [value, label]));
  assert.ok(REASONING.every(({ description }) => description));
});
test('who never chose starts with Sol, and so does who had a model that is gone', async () => {
  const { savedAi, levelOf, USUAL_MODEL } = await models;
  for (const nothing of [{}, { now: null, before: null }, { now: 'not json' }, { now: '7' }, { now: '{}' }, { now: '{"model":"gpt-6.1-terra"}' }]) assert.deepEqual(savedAi(nothing), { model: USUAL_MODEL, levels: {} }, JSON.stringify(nothing));
  // Luna was put there for everyone, chosen or not. Astra can only have been chosen.
  for (const before of ['gpt-6-luna', 'gpt-6.1-terra', 'gpt-5.1', 'gpt-4.1', '']) assert.equal(savedAi({ before }).model, USUAL_MODEL, before);
  assert.equal(savedAi({ before: 'gpt-6.3-astra' }).model, 'gpt-6.3-astra');
  assert.equal(levelOf(savedAi({})), 'high');
});
test('a model comes with its own level, until another one is picked for it, and that stays', async () => {
  const { savedAi, withModel, withLevel, levelOf } = await models, [LUNA, SOL, ASTRA] = ['gpt-6-luna', 'gpt-6.2-sol', 'gpt-6.3-astra'];
  let ai = savedAi({});
  assert.deepEqual([LUNA, SOL, ASTRA].map((model) => levelOf(withModel(ai, model))), ['medium', 'high', 'xhigh']);
  ai = withLevel(ai, 'instant');
  assert.equal(levelOf(ai), 'instant');
  assert.equal(levelOf(withModel(ai, ASTRA)), 'xhigh'); // that was for Sol
  assert.equal(levelOf(withModel(withModel(ai, ASTRA), SOL)), 'instant');
  assert.deepEqual(savedAi({ now: JSON.stringify(ai) }), ai); // after a reload
  assert.deepEqual(withLevel(ai, 'high').levels, {}); // back to its own
  assert.equal(withLevel(ai, 'max'), ai); assert.equal(withModel(ai, 'gpt-6.1-terra'), ai);
  assert.deepEqual(savedAi({ now: JSON.stringify({ model: LUNA, levels: { [LUNA]: 'max', [SOL]: 'medium', other: 'high' } }) }), { model: LUNA, levels: { [SOL]: 'medium' } });
});
test('on another device the choice comes from the account, also from before there were levels', async () => {
  const { aiFromAccount, accountAi } = await models, ai = { model: 'gpt-6-luna', levels: { 'gpt-6-luna': 'high' } };
  assert.deepEqual(aiFromAccount(accountAi(ai)), ai);
  assert.equal(aiFromAccount({ selectedModel: 'gpt-6-luna' }).model, 'gpt-6.2-sol'); // from before
  assert.equal(aiFromAccount({ selectedModel: 'gpt-6-luna', aiLevels: {} }).model, 'gpt-6-luna'); // chosen
  assert.equal(aiFromAccount({ selectedModel: 'gpt-6.3-astra' }).model, 'gpt-6.3-astra');
});
test('the loading screen says it can take a while when the AI thinks hard', async () => {
  const { EMPTY_PREP, marketDial } = await progress;
  assert.equal(marketDial(EMPTY_PREP, 'Coles').small, 'Thinking of dishes for you');
  assert.match(marketDial(EMPTY_PREP, 'Coles', 'high').small, /minute/); assert.match(marketDial(EMPTY_PREP, 'Coles', 'xhigh').small, /two minutes/);
});
test('a recipe says how long somebody is busy, and has its notes in order', async () => {
  const { effortText } = await import('../web/src/helpers/complexity.js'), { notesOf } = await import('../web/src/helpers/chefNotes.js');
  assert.equal(effortText({ minutes: 60, active: 20, level: 'advanced' }), 'About 1 hr, 20 min of it hands-on, advanced');
  assert.equal(effortText({ minutes: 35, level: 'intermediate' }), 'About 35 min, intermediate');
  assert.deepEqual(notesOf({ notes: { why: 'Because.', key: 'Watch it.', other: 'x', plate: 7 } }).map(({ label, text }) => [label, text]), [['Get this right', 'Watch it.'], ['Why it works', 'Because.']]);
  for (const nothing of [{}, { notes: null }, null]) assert.deepEqual(notesOf(nothing), []);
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
