/**
 * The tests run without installing anything and without the internet. Load this first: the three packages Cheffy's server
 * uses are replaced by the ones here.
 *   answer.axios   (url, config) => { data, headers }: what a shop's API says. Throw for no answer.
 *   answer.ai      (prompt) => object: what the AI writes
 *   answer.stored  a Map: what's in storage
 */

'use strict';

const Module = require('module');

const answer = { axios: async () => { throw new Error('nobody home'); }, ai: () => ({}), stored: new Map() };
const kv = {
  get: async (key) => answer.stored.get(key) ?? null,
  set: async (key, value) => { answer.stored.set(key, value); return 'OK'; },
  del: async (key) => { answer.stored.delete(key); },
};
const PACKAGES = {
  '@vercel/kv': { createClient: () => kv, kv },
  axios: Object.assign((config) => answer.axios(config.url, config), { get: (url, config) => answer.axios(url, config), post: (url, body, config) => answer.axios(url, { ...config, body }) }),
  'node-fetch': async (url, { body } = {}) => {
    if (!body) throw new Error('no internet in tests');
    const text = JSON.stringify({ choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(answer.ai(JSON.parse(body).messages.map(({ content }) => content).join('\n'))) } }] });
    return { ok: true, status: 200, text: async () => text };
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
