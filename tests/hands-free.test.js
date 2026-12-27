'use strict';
// Hands-free cooking: the signed URL from ElevenLabs (api/signed-url.js), the voices and what the agent is told

const { test, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const { callApi } = require('./stand-ins');
const signedUrl = require('../api/signed-url.js');

const real = { fetch: global.fetch, error: console.error, key: process.env.ELEVENLABS_API_KEY, agent: process.env.NEXT_PUBLIC_ELEVENLABS_AGENT_ID };
let logged, asked;
const answers = (status, body) => { global.fetch = async (url, options) => { asked.push([url, options.headers]); return { ok: status === 200, status, text: async () => JSON.stringify(body), json: async () => body }; }; };
beforeEach(() => { logged = []; asked = []; console.error = (...said) => logged.push(said.join(' ')); process.env.ELEVENLABS_API_KEY = 'sk_secret'; process.env.NEXT_PUBLIC_ELEVENLABS_AGENT_ID = 'agent_1'; });
afterEach(() => {
  global.fetch = real.fetch; console.error = real.error;
  for (const [name, value] of [['ELEVENLABS_API_KEY', real.key], ['NEXT_PUBLIC_ELEVENLABS_AGENT_ID', real.agent]]) if (value === undefined) delete process.env[name]; else process.env[name] = value;
});

test('the page gets the signed URL and never the key', async () => {
  answers(200, { signed_url: 'wss://example.test/x' });
  const answer = await callApi(signedUrl, { method: 'GET', query: {} });
  assert.equal(answer.status, 200);
  assert.deepEqual(answer.body, { signedUrl: 'wss://example.test/x' });
  assert.match(asked[0][0], /agent_id=agent_1$/);
  assert.equal(asked[0][1]['xi-api-key'], 'sk_secret');
});
test("what ElevenLabs says goes in the log, not to whoever asks", async () => {
  answers(404, { detail: { message: 'Document with id agent_1 not found.' } });
  const answer = await callApi(signedUrl, { method: 'GET', query: {} });
  assert.equal(answer.status, 404);
  assert.deepEqual(answer.body, { error: 'Failed to get signed URL from ElevenLabs' });
  assert.ok(logged.some((line) => line.includes('404') && line.includes('agent_1 not found')));
});
test("without a choice it's the voice that's set in ElevenLabs", async () => {
  const { COOKING_VOICES, DEFAULT_VOICE_ID } = await import('../web/src/lib/voiceConfig.js');
  assert.equal(DEFAULT_VOICE_ID, '');
  assert.equal(new Set(COOKING_VOICES.map(({ voice_id: id }) => id)).size, COOKING_VOICES.length);
});
test('the agent hears every amount and is asked to speak Australian English', async () => {
  const { buildAgentSystemPrompt, buildFirstMessage } = await import('../web/src/lib/recipe.js');
  const meal = { name: 'Rice', items: [{ key: 'rice', qty: 165, unit: 'g' }], instructions: ['Simmer 165g rice for 12 minutes.', 'Serve.'] };
  const prompt = buildAgentSystemPrompt(meal);
  assert.match(prompt, /Australian English/);
  assert.match(prompt, /Simmer 165g rice for 12 minutes\./);
  assert.equal(buildFirstMessage(meal), `Hi, I'm Cheffy. Today we're making Rice. It's 2 steps, and I'll talk you through each one. Whenever you're ready, just say "let's go".`);
});
