'use strict';
// How hard a model thinks: the levels in Settings, what each model takes, and the time and room that go with it (utils/thinking.js)

const { answer, quiet } = require('./stand-ins');
const { test, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { askAI, forgetWhatWorks } = require('../utils/ask-ai');
const { buildLLMRequest, modelsFor, SUPPORTED_MODELS } = require('../utils/llm-provider');
const { LEVELS, effortsFor, thinkingIn, waitsFor, roomFor, limitsFor } = require('../utils/thinking');

const LUNA = 'gpt-6-luna', SOL = 'gpt-6.2-sol', ASTRA = 'gpt-6.3-astra';
const payload = { contents: [{ parts: [{ text: 'Hello' }] }], systemInstruction: { parts: [{ text: 'Be nice' }] }, generationConfig: { responseMimeType: 'application/json' } };
const bodyFor = (model, thinking, agentType = 'menu') => JSON.parse(buildLLMRequest(model, payload, { agentType, thinking }).body);
const refused = (message) => ({ ok: false, status: 400, text: async () => JSON.stringify({ error: { message } }) });
beforeEach(() => { answer.openai = null; forgetWhatWorks(); });

test('each model starts at its own level', () => {
  assert.deepEqual([LUNA, SOL, ASTRA].map((model) => thinkingIn(undefined, model)), ['medium', 'high', 'xhigh']);
  for (const odd of ['max', 'HIGH', '', null, 7, {}, 'constructor']) assert.equal(thinkingIn(odd, SOL), 'high', String(odd));
  for (const level of Object.keys(LEVELS)) assert.equal(thinkingIn(level, LUNA), level); // one that's picked stays
});
test('every level reaches OpenAI as something that model takes', () => {
  const sent = (model) => ['instant', 'medium', 'high', 'xhigh'].map((level) => bodyFor(model, level).reasoning_effort);
  assert.deepEqual(sent(LUNA), ['none', 'medium', 'high', 'xhigh']);
  assert.deepEqual(sent(SOL), ['low', 'medium', 'high', 'xhigh']); // these two always think a little
  assert.deepEqual(sent(ASTRA), ['low', 'medium', 'high', 'xhigh']);
  assert.deepEqual(sent('gpt-5.1'), ['none', 'medium', 'high', 'high']); // that one has no xhigh
  for (const [model, { efforts }] of Object.entries(SUPPORTED_MODELS)) for (const level of Object.keys(LEVELS)) assert.ok(efforts.includes(effortsFor(model, level)[0]), `${model} ${level}`);
  assert.deepEqual(sent('gpt-9-new'), ['low', 'medium', 'high', 'high']); // nobody knows yet what it takes
});
test('thinking gets room of its own, so the answer isn\'t cut off', () => {
  for (const task of ['menu', 'chefRecipe', 'chefDish']) {
    const most = Object.keys(LEVELS).map((level) => bodyFor(SOL, level, task).max_completion_tokens);
    assert.ok(most.every((tokens, i) => i === 0 || tokens > most[i - 1]), `${task}: ${most}`);
    assert.ok(roomFor(task, 'high') >= 8000 && roomFor(task, 'xhigh') >= 20000);
  }
});
test('a level the account can\'t have goes a step down, and the others stay', async () => {
  const efforts = [];
  answer.openai = ({ reasoning_effort: effort }) => { efforts.push(effort); return effort === 'xhigh' ? refused("Unsupported value: 'reasoning_effort' does not support 'xhigh' with this model.") : answer.stream('{"fine":true}'); };
  const ask = (thinking) => askAI({ models: [SOL], thinking, payload, task: 'menu', label: 'Test', log: quiet, check: () => {}, timeoutMs: 2000, backupAfterMs: 1000 });
  assert.deepEqual(await ask('xhigh'), { fine: true });
  assert.deepEqual(await ask('xhigh'), { fine: true });
  assert.deepEqual(await ask('medium'), { fine: true });
  assert.deepEqual(efforts, ['xhigh', 'high', 'high', 'medium']);
});
test('the picked model thinks as hard as was asked, and its backup answers at once', async () => {
  const asked = [];
  answer.openai = ({ model, reasoning_effort: effort }) => { asked.push([model, effort]); return answer.stream(model === ASTRA ? '{"dishes":[' : '{"fine":true}', 1, model === ASTRA ? 'length' : 'stop'); };
  await askAI({ models: modelsFor(ASTRA), thinking: 'xhigh', payload, task: 'menu', label: 'Test', log: quiet, check: () => {}, timeoutMs: 2000, backupAfterMs: 1000 });
  assert.deepEqual(asked, [[ASTRA, 'xhigh'], [LUNA, 'none']]);
});
test('nobody is asked anymore once the time is up', async () => {
  let asked = 0;
  answer.openai = () => { asked += 1; return answer.stream('no'); };
  await assert.rejects(askAI({ models: modelsFor(SOL), payload, task: 'menu', label: 'Test', log: quiet, check: () => {}, timeoutMs: 2000, backupAfterMs: 1000, endsAt: Date.now() - 1 }), /not JSON/);
  assert.equal(asked, 1);
});
test('a harder thought gets more time, and a whole plan still fits in the 300 seconds Vercel gives', () => {
  for (const task of ['menu', 'chefRecipe', 'chefDish']) {
    const times = Object.keys(LEVELS).map((level) => waitsFor(task, level));
    times.forEach(({ timeoutMs, backupAfterMs }, i) => { assert.ok(backupAfterMs < timeoutMs); if (i > 0) assert.ok(timeoutMs > times[i - 1].timeoutMs && backupAfterMs > times[i - 1].backupAfterMs); });
  }
  for (const level of Object.keys(LEVELS)) {
    const { searchMs, labelMs, recipeMs, endMs } = limitsFor(level), { timeoutMs } = waitsFor('menu', level);
    assert.ok(timeoutMs < searchMs || level === 'instant', level); // the shop can still be asked after the menu
    assert.ok(searchMs < labelMs && labelMs < recipeMs && recipeMs < endMs && endMs <= 285000, level);
  }
});

// ── From the app to OpenAI ──
const { openKitchen, makePlan, COOKBOOK } = require('./stand-ins/kitchen');
/** Every question that goes out, as [what it's for, model, effort, how far the chef goes]. */
function listen() {
  const { ai } = answer, sent = [];
  answer.ai = (prompt, request) => {
    const task = /"instructions"/.test(prompt) ? 'recipe' : /"ideas"/.test(prompt) ? 'coach' : /"dishes"/.test(prompt) ? 'menu' : 'products';
    sent.push([task, request.model, request.reasoning_effort, /HOW FAR YOU GO: (EXTRA HIGH|[A-Z]+)/.exec(prompt)?.[1]].join(' '));
    return ai(prompt, request);
  };
  return sent;
}
const kinds = (sent, task) => [...new Set(sent.filter((one) => one.startsWith(task)))];
test('a plan is made with the model and the level that were picked, for the menu and every recipe', async () => {
  for (const [picked, model, effort, mode] of [
    [{}, SOL, 'high', 'HIGH'], [{ preferredModel: LUNA }, LUNA, 'medium', 'MEDIUM'], [{ preferredModel: ASTRA }, ASTRA, 'xhigh', 'EXTRA HIGH'], // each model's own
    [{ preferredModel: SOL, thinking: 'instant' }, SOL, 'low', 'INSTANT'], [{ preferredModel: LUNA, thinking: 'xhigh' }, LUNA, 'xhigh', 'EXTRA HIGH'], [{ preferredModel: 'gpt-6.1-terra', thinking: 'max' }, SOL, 'high', 'HIGH'],
  ]) {
    openKitchen();
    const sent = listen(), { mealPlan } = await makePlan({}, {}, picked);
    assert.ok(mealPlan[0].meals.length === 3);
    assert.deepEqual([kinds(sent, 'menu'), kinds(sent, 'recipe')], [[`menu ${model} ${effort} ${mode}`], [`recipe ${model} ${effort} ${mode}`]], JSON.stringify(picked));
  }
});
test('choosing better products is a small question, so nobody waits for deep thought there', async () => {
  openKitchen();
  const sent = listen();
  await makePlan({ costPriority: 'Quality Focus', days: '3' }, {}, { preferredModel: ASTRA, thinking: 'xhigh' });
  for (const one of kinds(sent, 'products')) assert.match(one, / low /);
});
test('a dinner with courses gets on the menu and is written as one', async () => {
  const COURSES = { meal: 'Dinner', name: 'Three-Course Dinner: Tomato, Chicken and Banana', foods: { 'canned diced tomatoes': 150, garlic: 5, 'chicken breast': 150, potatoes: 200, bananas: 1, 'greek yoghurt': 60, honey: 10, 'olive oil': 10 } }, prompts = [];
  openKitchen({ dishes: [COURSES, ...COOKBOOK], recipe: (usual, prompt) => { prompts.push(prompt); return usual; } });
  const { mealPlan } = await makePlan({ cuisine: 'a 3-course dinner' }), dinner = mealPlan[0].meals.find(({ type }) => type === 'Dinner');
  assert.equal(dinner.name, COURSES.name);
  assert.ok(['banana', 'garlic', 'chicken'].every((food) => dinner.items.some(({ key }) => key.includes(food))));
  assert.match(prompts.find((prompt) => prompt.includes(`recipe for "${COURSES.name}"`)), /IT'S A MENU WITH COURSES/);
});
