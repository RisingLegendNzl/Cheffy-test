'use strict';
// Asking an AI: which models, how fast, and what happens when one is slow or gone (utils/ask-ai.js, utils/llm-provider.js)

const { test, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { answer, quiet } = require('./stand-ins');
const { askAI, forgetWhatWorks } = require('../utils/ask-ai');
const { modelsFor, buildLLMRequest, SUPPORTED_MODELS } = require('../utils/llm-provider');

const payload = { contents: [{ parts: [{ text: 'Hello' }] }], systemInstruction: { parts: [{ text: 'Be nice' }] }, generationConfig: { temperature: 0.4, responseMimeType: 'application/json' } };
const ask = (more = {}) => askAI({ models: ['gpt-6-luna', 'gpt-6.2-sol'], payload, task: 'menu', label: 'Test', log: quiet, check: () => {}, timeoutMs: 2000, backupAfterMs: 1000, ...more });
const refused = (status, message) => ({ ok: false, status, text: async () => JSON.stringify({ error: { message } }) });
beforeEach(() => { answer.openai = null; forgetWhatWorks(); });

test('Cheffy uses models that OpenAI keeps, also when an older one was picked in Settings', () => {
  assert.deepEqual(modelsFor(undefined), ['gpt-6.2-sol', 'gpt-6-luna', 'gpt-5.1']); // Sol cooks, and Luna helps out when it's slow
  for (const old of ['gpt-6.1-terra', 'gpt-5.1', 'gpt-4.1', 'gpt-4.1-mini', 'o4-mini', 'gemini-2.0-flash', 'nonsense', 'constructor']) assert.equal(modelsFor(old)[0], 'gpt-6.2-sol', old);
  assert.deepEqual(modelsFor('gpt-6-luna'), ['gpt-6-luna', 'gpt-6.2-sol', 'gpt-5.1']);
  assert.deepEqual(modelsFor('gpt-6.3-astra'), ['gpt-6.3-astra', 'gpt-6-luna', 'gpt-6.2-sol', 'gpt-5.1']);
  assert.ok(!Object.keys(SUPPORTED_MODELS).some((model) => /^(?:gpt-4|o\d|gemini)|terra/.test(model))); // gone on 14 January 2027, or already
});
test('an instant question asks for an answer without a pause to think, on the fast lane', () => {
  const body = JSON.parse(buildLLMRequest('gpt-6-luna', payload, { agentType: 'menu', isFast: true, isStream: true }).body);
  assert.equal(body.reasoning_effort, 'none');
  assert.equal(body.service_tier, 'fast');
  assert.equal(body.stream, true);
  assert.deepEqual(body.response_format, { type: 'json_object' });
  for (const model of ['gpt-6.2-sol', 'gpt-6.3-astra']) assert.equal(JSON.parse(buildLLMRequest(model, payload, { agentType: 'menu' }).body).reasoning_effort, 'low', model); // those can't do without
  assert.equal(JSON.parse(buildLLMRequest('gpt-6.3-astra', payload, { agentType: 'menu', isFast: true }).body).service_tier, 'fast');
});
test('an answer is read while it comes in', async () => {
  answer.openai = () => answer.stream('{"dishes":["a","b"]}', 4);
  const seen = [];
  assert.deepEqual(await ask({ onText: (text) => seen.push(text) }), { dishes: ['a', 'b'] });
  assert.ok(seen.length >= 4 && seen[0].length < seen.at(-1).length);
  assert.equal(seen.at(-1), '{"dishes":["a","b"]}');
});
test('a model that is gone is skipped right away, and not asked again', async () => {
  const asked = [];
  answer.openai = ({ model }) => { asked.push(model); return model === 'gpt-6-luna' ? refused(404, 'The model `gpt-6-luna` does not exist or you do not have access to it.') : answer.stream('{"fine":true}'); };
  assert.deepEqual(await ask(), { fine: true });
  assert.deepEqual(await ask(), { fine: true });
  assert.deepEqual(asked, ['gpt-6-luna', 'gpt-6.2-sol', 'gpt-6.2-sol']);
});
test('an account without the fast lane gets the ordinary one', async () => {
  const tiers = [];
  answer.openai = ({ service_tier: tier }) => { tiers.push(tier); return tier ? refused(400, "Invalid service_tier argument") : answer.stream('{"fine":true}'); };
  assert.deepEqual(await ask(), { fine: true });
  assert.deepEqual(await ask(), { fine: true });
  assert.deepEqual(tiers, ['fast', undefined, undefined]);
});
test('a setting that a model doesn\'t take is left out, and that\'s only found out once', async () => {
  const efforts = [], tiers = [];
  answer.openai = ({ reasoning_effort: effort, service_tier: tier }) => {
    efforts.push(effort); tiers.push(tier);
    if (effort === 'none') return refused(400, "Unsupported value: 'reasoning_effort' does not support 'none' with this model. Supported values are: 'low', 'medium', and 'high'.");
    return tier ? refused(400, 'Invalid service_tier argument') : answer.stream('{"fine":true}');
  };
  assert.deepEqual(await ask({ models: ['gpt-6-luna'] }), { fine: true });
  assert.deepEqual(await ask({ models: ['gpt-6-luna'] }), { fine: true });
  assert.deepEqual(efforts, ['none', 'low', 'low', 'low']); // as little thinking as it can do with
  assert.deepEqual(tiers, ['fast', 'fast', undefined, undefined]);
});
test('and when it doesn\'t take that setting at all it goes without', async () => {
  const efforts = [];
  answer.openai = (body) => { efforts.push(body.reasoning_effort); return 'reasoning_effort' in body ? refused(400, "Unrecognized request argument supplied: reasoning_effort") : answer.stream('{"fine":true}'); };
  assert.deepEqual(await ask({ models: ['gpt-6-luna'] }), { fine: true });
  assert.deepEqual(efforts, ['none', 'low', undefined]);
});
test('a question that\'s wrong in itself isn\'t asked over and over', async () => {
  let asked = 0;
  answer.openai = () => { asked += 1; return refused(400, "Invalid 'messages': the string is too long"); };
  await assert.rejects(ask({ models: ['gpt-6-luna'] }), /too long/);
  assert.equal(asked, 1);
});
test('a slow model gets company, and the first good answer counts', async () => {
  answer.openai = ({ model }) => (model === 'gpt-6-luna' ? new Promise((resolve) => { setTimeout(() => resolve(answer.stream('{"from":"slow"}')), 400); }) : answer.stream('{"from":"backup"}'));
  assert.deepEqual(await ask({ backupAfterMs: 30 }), { from: 'backup' });
});
test('a model that\'s writing gets the time to finish', async () => {
  const slowly = async function* pour(text) { for (const part of text) { yield Buffer.from(`data: ${JSON.stringify({ choices: [{ delta: { content: part } }] })}\n\n`); await new Promise((resolve) => { setTimeout(resolve, 12); }); } yield Buffer.from(`data: ${JSON.stringify({ choices: [{ delta: {}, finish_reason: 'stop' }] })}\n\n`); };
  const asked = [];
  answer.openai = ({ model }) => { asked.push(model); return { ok: true, status: 200, body: slowly('{"a":1}') }; };
  assert.deepEqual(await ask({ backupAfterMs: 50 }), { a: 1 }); // it takes some 85 ms
  assert.deepEqual(asked, ['gpt-6-luna']);
});
test('an answer that was cut off or fails the check goes to the next model', async () => {
  answer.openai = ({ model }) => (model === 'gpt-6-luna' ? answer.stream('{"dishes":[', 1, 'length') : answer.stream('{"dishes":[1]}'));
  assert.deepEqual(await ask(), { dishes: [1] });
  answer.openai = ({ model }) => answer.stream(`{"by":"${model}"}`);
  assert.deepEqual(await ask({ check: ({ by }) => { if (by === 'gpt-6-luna') throw new Error('not good'); } }), { by: 'gpt-6.2-sol' });
});
test('a busy model is asked once more', async () => {
  let times = 0;
  answer.openai = () => { times += 1; return times === 1 ? refused(503, 'overloaded') : answer.stream('{"fine":true}'); };
  assert.deepEqual(await ask({ timeoutMs: 5000, backupAfterMs: 4000 }), { fine: true });
  assert.equal(times, 2);
});
