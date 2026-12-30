/**
 * utils/llm-provider.js
 * ======================
 * The AI models Cheffy can use, and how to put a question to them. Questions are written in Gemini's shape, and translated here for
 * OpenAI's models. utils/ask-ai.js does the asking, and utils/thinking.js knows the models and how hard each can think.
 *
 * OpenAI takes models away: gpt-4.1 goes on 14 January 2027 and gpt-5.1 on 1 April 2027. What's in MODELS was current in December
 * 2026: https://developers.openai.com/api/docs/deprecations. CHEFFY_PRIMARY_MODEL and CHEFFY_FALLBACK_MODEL can put others in
 * their place without a change here.
 */

'use strict';

const { MODELS, effortsFor, roomFor } = require('./thinking');

const OPENAI_API_KEY = process.env.OPENAI_API_KEY || '', GEMINI_API_KEY = process.env.GEMINI_API_KEY || '';
const OPENAI_URL = 'https://api.openai.com/v1/chat/completions';
const geminiUrl = (model) => `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;

const PRIMARY_MODEL = process.env.CHEFFY_PRIMARY_MODEL || 'gpt-6.2-sol';
const FALLBACK_MODEL = process.env.CHEFFY_FALLBACK_MODEL || 'gpt-6-luna'; // the quickest, for when another one is slow or fails
const LAST_MODEL = 'gpt-5.1'; // for an account that doesn't have the others

// The most a model may write. Thinking counts towards it, so that gets room on top: roomFor() in utils/thinking.js.
const MOST_TOKENS = { menu: 8192, mealPlan: 8192, groceryQuery: 4096, chefRecipe: 3072, chefDish: 6144, default: 4096 };

/** @returns {'openai'|'gemini'} */
const detectProvider = (model) => (/^gemini/i.test(String(model || '')) ? 'gemini' : 'openai');
const doesThink = (model) => Boolean(MODELS[model]) || /^(?:o\d|gpt-(?:[5-9]|\d\d))/i.test(String(model || ''));

/**
 * A question ready to be sent.
 * @param {string} model
 * @param {{ contents: object[], systemInstruction: object, generationConfig: object }} payload - In Gemini's shape
 * @param {{ agentType?: string, thinking?: string, maxTokens?: number, isFast?: boolean, isStream?: boolean, not?: string[] }} [options] - agentType: a key of
 *   MOST_TOKENS. thinking: a level from utils/thinking.js. isFast: on the fast lane, where the model has one. isStream: the answer comes
 *   in pieces. not: settings the model has refused, and "reasoning_effort:xhigh" for one way to think. Then it's asked for a step less,
 *   and only when it takes none of them it's left to the model.
 * @returns {{ url: string, headers: object, body: string }}
 */
function buildLLMRequest(model, payload, { agentType = 'default', thinking = 'instant', maxTokens, isFast = false, isStream = false, not = [] } = {}) {
  if (detectProvider(model) === 'gemini') return { url: geminiUrl(model), headers: { 'Content-Type': 'application/json', 'x-goog-api-key': GEMINI_API_KEY }, body: JSON.stringify(payload) };
  const system = payload.systemInstruction?.parts?.[0]?.text || '', question = (payload.contents || []).flatMap(({ parts }) => (parts || []).map(({ text }) => text).filter(Boolean)).join('\n'), config = payload.generationConfig || {};
  const effort = effortsFor(model, thinking).find((one) => !not.includes(`reasoning_effort:${one}`));
  const body = {
    model,
    messages: [...(system ? [{ role: 'system', content: system }] : []), ...(question ? [{ role: 'user', content: question }] : [])],
    max_completion_tokens: maxTokens || (MOST_TOKENS[agentType] || MOST_TOKENS.default) + roomFor(agentType, thinking),
    // Models that think don't take a temperature
    ...(doesThink(model) ? { reasoning_effort: effort } : { temperature: config.temperature ?? 0.3, top_p: config.topP ?? 0.9 }),
    ...(config.responseMimeType === 'application/json' && { response_format: { type: 'json_object' } }),
    ...(isFast && MODELS[model]?.isFast && { service_tier: 'fast' }),
    ...(isStream && { stream: true, stream_options: { include_usage: true } }),
  };
  for (const name of not) delete body[name];
  return { url: OPENAI_URL, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${OPENAI_API_KEY}` }, body: JSON.stringify(body) }; // what's undefined isn't sent
}

const FINISHED = { stop: 'STOP', length: 'MAX_TOKENS', content_filter: 'SAFETY' };
/**
 * What a model wrote, when all of it came at once.
 * @returns {{ text: string, finishReason: string, provider: string, raw: object }}
 */
function parseLLMResponse(model, raw) {
  const provider = detectProvider(model);
  if (provider === 'gemini') {
    const [one] = raw.candidates || [], text = one?.content?.parts?.[0]?.text;
    if (!text) throw new Error(`Model ${model} response missing content or text part.`);
    return { text, finishReason: one.finishReason || 'ERROR', provider, raw };
  }
  if (raw.error) throw new Error(`OpenAI API error: ${raw.error.message || JSON.stringify(raw.error)}`);
  const [choice] = raw.choices || [], text = choice?.message?.content;
  if (!choice) throw new Error(`Model ${model} response missing choices array.`);
  if (!text || typeof text !== 'string') throw new Error(`Model ${model} response missing message.content.`);
  return { text, finishReason: FINISHED[choice.finish_reason] || choice.finish_reason || 'ERROR', provider, raw };
}

/** @throws {Error} When an AI's recipe isn't one */
function validateChefRecipeShape(recipe) {
  if (!recipe || typeof recipe.description !== 'string' || !Array.isArray(recipe.instructions) || recipe.instructions.length === 0) throw new Error("Invalid Chef JSON structure: 'description' (string) or 'instructions' (non-empty array) missing.");
}

/**
 * The models for a question, the first one first: the one picked in Settings or the usual one, then the ones that back it up, the quickest
 * first. One that isn't there anymore, such as GPT-6.1 Terra, makes room for the usual one.
 */
function modelsFor(preferred) {
  const first = Object.hasOwn(MODELS, String(preferred)) && preferred !== LAST_MODEL ? preferred : PRIMARY_MODEL;
  return [...new Set([first, FALLBACK_MODEL, PRIMARY_MODEL, LAST_MODEL])];
}

module.exports = { buildLLMRequest, parseLLMResponse, detectProvider, validateChefRecipeShape, modelsFor, finishedAs: (reason) => FINISHED[reason] || reason || 'ERROR', PRIMARY_MODEL, FALLBACK_MODEL, SUPPORTED_MODELS: MODELS };
