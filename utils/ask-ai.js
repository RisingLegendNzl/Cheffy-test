/**
 * utils/ask-ai.js
 * ================
 * Asks an AI model for JSON, with a second model as backup.
 *
 * A slow answer used to be cut off and asked for again from the start, twice, before the backup got its turn: three
 * minutes of waiting for one step. Now the backup starts while the first model is still thinking, and whichever answers
 * first is used.
 */

'use strict';

const fetch = require('node-fetch');
const { buildLLMRequest, parseLLMResponse } = require('./llm-provider.js');

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** One question to one model. Asks again once if the model was busy, never because it was slow. */
async function askModel(model, payload, { task, timeoutMs, signal, log, label }) {
  const request = buildLLMRequest(model, payload, { agentType: task });
  const stop = new AbortController();
  const cancel = () => stop.abort();
  signal?.addEventListener('abort', cancel);
  const timer = setTimeout(cancel, timeoutMs);
  const started = Date.now();
  try {
    for (let attempt = 1; ; attempt++) {
      let busy;
      try {
        const response = await fetch(request.url, { method: 'POST', headers: request.headers, body: request.body, signal: stop.signal });
        const text = await response.text();
        if (response.ok) {
          const { text: answer, finishReason } = parseLLMResponse(model, JSON.parse(text));
          if (finishReason !== 'STOP') throw Object.assign(new Error(`stopped early (${finishReason})`), { final: true });
          log(`${label}: ${model} answered in ${((Date.now() - started) / 1000).toFixed(1)} s`, 'SUCCESS', 'LLM');
          try { return JSON.parse(answer); } catch { throw Object.assign(new Error(`not JSON: "${answer.trim().slice(0, 120)}"`), { final: true }); }
        }
        busy = `status ${response.status}`;
        if (response.status !== 429 && response.status < 500) throw Object.assign(new Error(`${busy}: ${text.slice(0, 300)}`), { final: true });
      } catch (error) {
        if (stop.signal.aborted) throw new Error(signal?.aborted ? 'no longer needed' : `no answer in ${timeoutMs / 1000} s`);
        if (error.final || attempt > 1) throw error;
        busy = error.message;
      }
      if (attempt > 1) throw new Error(busy);
      log(`${label}: ${model} is busy (${busy}). Asking again.`, 'WARN', 'LLM');
      await wait(800 + Math.random() * 400);
    }
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', cancel);
  }
}

/**
 * @param {object} question
 * @param {string[]} question.models - The first is asked right away, the next once it fails or hasn't answered in backupAfterMs
 * @param {object} question.payload - In Gemini's shape, see utils/llm-provider.js
 * @param {string} question.task - 'weekPlan', 'mealPlan', 'chefRecipe' or 'chefDish': sets how long it may think and write
 * @param {(answer: object) => void} question.check - Throws if the answer can't be used
 * @param {number} question.timeoutMs - The most any one model gets
 * @param {number} question.backupAfterMs
 * @returns {Promise<object>} The first usable answer
 */
function askAI({ models, payload, task, check, timeoutMs, backupAfterMs, log, label }) {
  const queue = [...new Set(models.filter(Boolean))];
  return new Promise((resolve, reject) => {
    const asked = [], problems = []; let waiting = 0, done = false, timer = null;
    const askNext = () => {
      clearTimeout(timer);
      const model = queue.shift(), stop = new AbortController();
      asked.push(stop); waiting += 1;
      if (queue.length > 0) {
        timer = setTimeout(() => { log(`${label}: ${model} is taking a while. Asking ${queue[0]} too.`, 'WARN', 'LLM_FALLBACK'); askNext(); }, backupAfterMs);
      }
      log(`${label}: asking ${model}`, 'INFO', 'LLM');
      askModel(model, payload, { task, timeoutMs, signal: stop.signal, log, label })
        .then((answer) => { check(answer); return answer; })
        .then((answer) => {
          if (done) return;
          done = true; clearTimeout(timer);
          asked.filter((other) => other !== stop).forEach((other) => other.abort());
          resolve(answer);
        })
        .catch((error) => {
          waiting -= 1;
          if (done) return;
          problems.push(`${model}: ${error.message}`);
          log(`${label}: ${model} failed: ${error.message}`, 'WARN', 'LLM_FALLBACK');
          if (queue.length > 0) askNext();
          else if (waiting === 0) { done = true; reject(new Error(problems.join('; '))); }
        });
    };
    if (queue.length > 0) askNext(); else reject(new Error('No AI model is set'));
  });
}

module.exports = { askAI };
