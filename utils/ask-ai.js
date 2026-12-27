/**
 * utils/ask-ai.js
 * ================
 * Asks an AI model for JSON, with other models as backup.
 *
 * When a model has nothing to say for a while the next one is asked too, and whichever has a good answer first is used. What a model
 * writes is read while it comes in, so work can start on the first part of an answer (onText), and one that's writing gets more time.
 */

'use strict';

const { StringDecoder } = require('string_decoder');
const fetch = require('node-fetch');
const { buildLLMRequest, parseLLMResponse, detectProvider, finishedAs } = require('./llm-provider.js');

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// What an account can't have is found out once, for as long as this server runs
const gone = new Set();     // models it doesn't have
const refused = new Map();  // settings a model doesn't take, by its name. A plan doesn't have to fail for one of those.
const forgetWhatWorks = () => { gone.clear(); refused.clear(); };
const SETTINGS = ['service_tier', 'reasoning_effort', 'stream_options', 'temperature', 'top_p'];
const IS_GONE = /does not exist|do(?:es)? not have access|not (?:have )?access|deprecated|shut ?down|decommissioned|not found|must be verified/i;

const WHILE_WRITING = 2; // times as long again, for a model that has begun
const final = (message) => Object.assign(new Error(message), { final: true });

/** Everything a model writes, as it comes in. onText hears all there is so far, each time there's more. */
async function readAnswer(response, { onText, began }) {
  const decoder = new StringDecoder('utf8');
  let text = '', rest = '', finish = null, tokens = null, firstAt = null;
  for await (const chunk of response.body) {
    const lines = (rest + (typeof chunk === 'string' ? chunk : decoder.write(Buffer.from(chunk)))).split('\n');
    rest = lines.pop();
    let isMore = false;
    for (const line of lines) {
      const data = line.startsWith('data:') ? line.slice(5).trim() : '';
      if (!data || data === '[DONE]') continue;
      const { error, choices: [choice] = [], usage } = JSON.parse(data);
      if (error) throw new Error(error.message || 'an error halfway');
      if (choice?.delta?.content) { text += choice.delta.content; isMore = true; }
      finish = choice?.finish_reason || finish;
      tokens = usage?.completion_tokens ?? tokens;
    }
    if (isMore) { firstAt = firstAt ?? Date.now() - began; onText?.(text); }
  }
  return { text, finishReason: finishedAs(finish), tokens, firstAt };
}

/** One question to one model. Asks again once if the model was busy, never because it was slow. */
async function askModel(model, payload, { task, timeoutMs, signal, log, label, onText }) {
  const stop = new AbortController(), cancel = () => stop.abort();
  signal?.addEventListener('abort', cancel);
  const timer = setTimeout(cancel, timeoutMs), began = Date.now(), isStream = detectProvider(model) === 'openai';
  try {
    for (let busyTimes = 0; ;) {
      const not = refused.get(model) || [], request = buildLLMRequest(model, payload, { agentType: task, isFast: true, isStream, not });
      let busy;
      try {
        const response = await fetch(request.url, { method: 'POST', headers: request.headers, body: request.body, signal: stop.signal });
        if (response.ok) {
          const { text, finishReason, tokens, firstAt } = isStream ? await readAnswer(response, { onText, began }) : parseLLMResponse(model, JSON.parse(await response.text()));
          if (finishReason !== 'STOP') throw final(`stopped early (${finishReason})`);
          const seconds = (ms) => (ms / 1000).toFixed(1);
          log(`${label}: ${model} answered in ${seconds(Date.now() - began)} s${firstAt ? `, from ${seconds(firstAt)} s on` : ''}${tokens ? `, ${tokens} tokens` : ''}`, 'SUCCESS', 'LLM');
          try { return JSON.parse(text); } catch { throw final(`not JSON: "${text.trim().slice(0, 120)}"`); }
        }
        const { status } = response, said = (await response.text()).slice(0, 400);
        const setting = status === 400 && SETTINGS.find((name) => said.includes(name) && request.body.includes(`"${name}":`));
        if (setting) { refused.set(model, [...not, setting]); log(`${label}: ${model} doesn't take this ${setting}`, 'WARN', 'LLM'); continue; }
        if ([400, 403, 404].includes(status) && IS_GONE.test(said)) gone.add(model);
        busy = `status ${status}`;
        if (status !== 429 && status < 500) throw final(`${busy}: ${said}`);
      } catch (error) {
        if (stop.signal.aborted) throw new Error(signal?.aborted ? 'no longer needed' : `no answer in ${timeoutMs / 1000} s`);
        if (error.final || busyTimes > 0) throw error;
        busy = error.message;
      }
      if (busyTimes > 0) throw new Error(busy);
      busyTimes += 1;
      log(`${label}: ${model} is busy (${busy}). Asking again.`, 'WARN', 'LLM');
      await wait(600 + Math.random() * 400);
    }
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', cancel);
  }
}

/**
 * @param {object} question
 * @param {string[]} question.models - The first is asked right away, the next once it fails or hasn't said anything in backupAfterMs
 * @param {object} question.payload - In Gemini's shape, see utils/llm-provider.js
 * @param {string} question.task - What it's for: sets how much it may write
 * @param {(answer: object) => void} question.check - Throws if the answer can't be used
 * @param {number} question.timeoutMs - The most any one model gets
 * @param {number} question.backupAfterMs
 * @param {(text: string, model: string) => void} [question.onText] - Hears what's there so far of an answer that isn't finished. It can
 *   come from any of the models, and it can still turn out to be no good
 * @returns {Promise<object>} The first usable answer
 */
function askAI({ models, payload, task, check, timeoutMs, backupAfterMs, log, label, onText }) {
  const all = [...new Set(models.filter(Boolean))], known = all.filter((model) => !gone.has(model)), queue = known.length > 0 ? known : all;
  return new Promise((resolve, reject) => {
    const asked = [], problems = [], isWriting = new Set(); let waiting = 0, done = false, timer = null;
    const askNext = () => {
      clearTimeout(timer);
      const model = queue.shift(), stop = new AbortController();
      asked.push(stop); waiting += 1;
      const wait = (ms, isLast) => {
        timer = setTimeout(() => {
          if (isWriting.has(model) && !isLast) { wait(WHILE_WRITING * backupAfterMs, true); return; }
          log(`${label}: ${model} is taking a while. Asking ${queue[0]} too.`, 'WARN', 'LLM_FALLBACK'); askNext();
        }, ms);
      };
      if (queue.length > 0) wait(backupAfterMs);
      log(`${label}: asking ${model}`, 'INFO', 'LLM');
      askModel(model, payload, { task, timeoutMs, signal: stop.signal, log, label, onText: (text) => { isWriting.add(model); if (!done) onText?.(text, model); } })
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

module.exports = { askAI, forgetWhatWorks };
