/**
 * The tests run without installing anything and without the internet. Load this first: the three packages Cheffy's server
 * uses are replaced by the ones here.
 *   answer.axios   (url, config) => { data, headers }: what a shop's API says. Throw for no answer.
 *   answer.ai      (prompt) => object: what the AI writes
 *   answer.openai  (request) => response: the same, but as what comes over the line. answer.stream() makes one
 *   answer.stored  a Map: what's in storage. answer.keptFor: for how many ms, for what doesn't stay
 */

'use strict';

const Module = require('module');

const answer = { axios: async () => { throw new Error('nobody home'); }, ai: () => ({}), openai: null, stored: new Map(), keptFor: new Map(), stream };
/** An answer the way OpenAI sends it, in so many pieces. */
function stream(text, pieces = 1, finish = 'stop') {
  const size = Math.max(1, Math.ceil(text.length / pieces)), parts = Array.from({ length: Math.ceil(text.length / size) }, (_, i) => text.slice(i * size, (i + 1) * size));
  const events = [...parts.map((content) => ({ choices: [{ delta: { content } }] })), { choices: [{ delta: {}, finish_reason: finish }] }, { choices: [], usage: { completion_tokens: text.length } }];
  const sent = `${events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join('')}data: [DONE]\n\n`;
  // Cut anywhere, also in the middle of a line
  return { ok: true, status: 200, body: (async function* pour() { for (let i = 0; i < sent.length; i += 37) yield Buffer.from(sent.slice(i, i + 37)); }()), text: async () => sent };
}
const kv = {
  get: async (key) => answer.stored.get(key) ?? null,
  set: async (key, value, { px } = {}) => { answer.stored.set(key, value); answer.keptFor.set(key, px); return 'OK'; },
  del: async (key) => { answer.stored.delete(key); },
};
const PACKAGES = {
  '@vercel/kv': { createClient: () => kv, kv },
  axios: Object.assign((config) => answer.axios(config.url, config), { get: (url, config) => answer.axios(url, config), post: (url, body, config) => answer.axios(url, { ...config, body }) }),
  'node-fetch': async (url, { body } = {}) => {
    if (!body) throw new Error('no internet in tests');
    const request = JSON.parse(body);
    if (answer.openai) return answer.openai(request);
    return stream(JSON.stringify(answer.ai(request.messages.map(({ content }) => content).join('\n'), request)), 3);
  },
};

const load = Module._load;
Module._load = function (name, ...rest) { return Object.hasOwn(PACKAGES, name) ? PACKAGES[name] : load.call(this, name, ...rest); };
process.env.RAPIDAPI_KEY = 'test';
process.env.SHOP_CALLS_PER_SECOND = '1000';
process.env.UPSTASH_REDIS_REST_URL = 'http://storage.test';
process.env.UPSTASH_REDIS_REST_TOKEN = 'test';

const quiet = () => {};
console.log = quiet; // the lookups say a lot

/** Asks one of the functions in api/ something. @returns {Promise<{ status: number, body: object, headers: object }>} */
async function callApi(serve, { method = 'GET', query = {}, body } = {}) {
  const got = { status: 200, body: undefined, headers: {} };
  const response = { setHeader(name, value) { got.headers[name.toLowerCase()] = value; }, status(code) { got.status = code; return this; }, json(value) { got.body = JSON.parse(JSON.stringify(value)); return this; }, send() { return this; }, end() { return this; } };
  await serve({ method, query, body }, response);
  return got;
}

module.exports = { answer, quiet, callApi };
