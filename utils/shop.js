/**
 * utils/shop.js
 * ==============
 * A visit to a supermarket through utils/shop-api.js, with a memory: a food that was found this week, or a label that
 * was read this season, doesn't take another call. Kept in Redis, all under cheffy:shop:
 *   categories   two weeks
 *   searches     until the shop's next specials, prices and deals included. The app shows which day they're from.
 *   labels       three months, or one if there was none
 *   calls        what's left of the month, and what went wrong last
 *
 * With few calls left they're for the labels, which can't be read anywhere else: see isSparing. What was found earlier this week is still
 * used, and prices come from the older search.
 *
 * When the API can't be used (no subscription, no calls left, no answer), the visit is over: `open` turns false, and
 * utils/find-product.js goes on with the searches Cheffy had before.
 *
 * In New Zealand there's only a search. No labels means no calls to keep for them, and there's no older search to go on with.
 */

'use strict';

const { createClient } = require('@vercel/kv');
const { hasApi, isSearchOnly, isLocal, mostAtOnce, accountOf, ACCOUNTS, knock, categoriesOf, searchShop, openCategory, labelOf, ShopError, APART_MS } = require('./shop-api');
const { countryOf } = require('./countries');
const { withUnitsRight } = require('./nutrition-label');
const { inTurns } = require('./in-turns');
const { within } = require('./within');

const kv = createClient({ url: process.env.UPSTASH_REDIS_REST_URL, token: process.env.UPSTASH_REDIS_REST_TOKEN });
const hasStorage = () => Boolean(process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN);

const MINUTE = 60 * 1000, DAY = 24 * 60 * MINUTE;
const KEEP = { categories: 14 * DAY, nothing: DAY, label: 90 * DAY, noLabel: 30 * DAY, calls: 400 * DAY };
/** How long a price is right: until the stores in that country have new specials, every week. */
function untilNewSpecials(now, store) {
  const WEEK = 7 * DAY, { newSpecials: change } = countryOf(store);
  return WEEK - ((((now - change) % WEEK) + WEEK) % WEEK);
}
const DOWN_AFTER = 4;            // failures in a row
const TRY_AGAIN_MS = 15 * MINUTE, OFFLINE_MS = 3 * 60 * MINUTE; // how long a shop that was down isn't asked again, and one in New Zealand whose website is offline: that costs a call each time
const WAITS_MS = [3000, 6000];   // before asking a shop that stopped answering whether it's back. Everybody who's waiting for their plan waits along.
const IS_OFFLINE = /\b(?:offline|maintenance|temporarily unavailable|not available right now)\b/i; // the shop's own website: that takes hours, not seconds
const STORAGE_MS = 1500, NO_STORAGE = 'no answer from storage';
const QUICK_MS = 5000;
const SPARING = 0.3;             // of the month's calls
const CALLS_AT_ONCE = 12;        // enough to go on at the pace the API allows while some take four seconds or more
const AFTER_SEARCHES = 10;       // added to the day for labels: what isn't found yet needs one too, so searches go first
const READS_AT_ONCE = 8;         // reads that start together come back together, and a week's worth takes longer than STORAGE_MS

const keyFor = (store, name) => `cheffy:shop:v1:${(name === 'calls' ? accountOf(store) : store).toLowerCase().replace(/[^a-z0-9]+/g, '-')}:${name}`;
const parsed = (value) => (typeof value === 'string' ? JSON.parse(value) : value);

/** What's left, by the time that's worth knowing: after the month is over there are calls again. */
function callsNow(record) {
  if (!record || record.left === undefined) return null;
  const { limit = null, left, resetAt = null } = record, over = resetAt ? Date.now() > resetAt : left === 0 && Date.now() - record.at > DAY;
  return { limit, left: over ? limit : left, resetAt: over ? null : resetAt };
}

/**
 * What there is to ask can be asked all at once. The calls and reads wait for each other: searches before labels, and those
 * for the first day of the plan before the others (day, 0 when it doesn't matter).
 *
 * @param {string} store
 * @param {{ log?: function, isOver?: () => boolean, waits?: number[], apart?: number, postcode?: string }} [options] - isOver: true once there's
 *   no time left for new calls. waits: how long back() waits before each try, in ms. apart: how long after a call the next one may start, in
 *   ms. postcode: for a store with other prices in every place
 * @returns {object|null} Null for a shop without such an API
 */
function openShop(store, { log = () => {}, isOver = () => false, waits = WAITS_MS, apart = APART_MS, postcode: said = '' } = {}) {
  if (!hasApi(store)) return null;
  const hasLabels = !isSearchOnly(store), postcode = isLocal(store) && /^\d{4}$/.test(String(said || '').trim()) ? String(said).trim() : '';
  let doubt = null, trial = null; // what was wrong with it last time, and then the first question, which goes ahead of the others
  let closed = null, failures = 0, used = 0, calls = null, storageFails = 0, returning = null;
  const times = [], writing = new Set(), asked = new Map(), readInTurn = inTurns(READS_AT_ONCE);
  const callInTurn = inTurns(Math.min(CALLS_AT_ONCE, mostAtOnce(store)), () => (closed ? 0 : apart)); // nobody lines up for a shop that's closed

  // ── Storage. When it doesn't work, the visit goes on without. ──
  const usable = () => hasStorage() && storageFails < 2, notThere = new Set(); // what isn't in storage doesn't come in by itself
  const recall = (name, day) => (notThere.has(name) ? null : readInTurn(async () => {
    if (!usable()) return null;
    try {
      const value = parsed(await within(STORAGE_MS, kv.get(keyFor(store, name)), NO_STORAGE));
      storageFails = 0;
      if (!value) notThere.add(name);
      return value;
    } catch (error) {
      storageFails += 1;
      log(`Storage: ${error.message}`, 'WARN', 'SHOP');
      return null;
    }
  }, day));
  function keep(name, value, ms) {
    if (!usable()) return;
    notThere.delete(name);
    const write = Promise.resolve(kv.set(keyFor(store, name), JSON.stringify(value), { px: ms }))
      .catch((error) => { storageFails += 1; log(`Storage: ${error.message}`, 'WARN', 'SHOP'); })
      .finally(() => writing.delete(write));
    writing.add(write);
  }

  // ── Calls ──
  function close(kind, message) {
    if (closed) return;
    closed = { kind, message, at: Date.now(), ...(accountOf(store) !== store && { store }) }; // the others in that account may be fine
    log(`${store}'s API can't be used: ${message}`, 'WARN', 'SHOP');
  }
  const count = (quota) => { if (quota) calls = { limit: quota.limit ?? calls?.limit ?? null, left: quota.left, resetAt: quota.resetAt ?? calls?.resetAt ?? null, at: Date.now() }; };
  /** One call, and once more if it went wrong right away. When there was no answer at all, that's it. */
  const ask = (job, day) => callInTurn(async () => {
    for (let again = false; ; again = true) {
      if (closed) throw new ShopError(closed.kind, closed.message);
      if (isOver()) throw new ShopError('failed', 'no time left');
      const began = Date.now();
      used += 1;
      try {
        const answer = await job();
        times.push(Date.now() - began);
        count(answer.quota);
        failures = 0;
        return answer;
      } catch (error) {
        times.push(Date.now() - began);
        count(error.quota);
        if (error.kind === 'refused' || error.kind === 'used-up') close(error.kind, error.message);
        else if (error.kind !== 'missing' && (++failures >= DOWN_AFTER || IS_OFFLINE.test(error.message))) close('down', error.message);
        if (closed || again || error.kind !== 'failed' || Date.now() - began > QUICK_MS) throw error;
      }
    }
  }, day);
  /** The same for a shop that was down last time: only one question goes out until there's an answer. */
  const askCarefully = (job, day) => {
    if (!doubt) return ask(job, day);
    if (!trial) { trial = ask(job, day); return trial; }
    return trial.catch(() => {}).then(() => ask(job, day));
  };
  /**
   * For a shop that stopped answering: waits a little and then asks for something small, to see if it's back. That takes one
   * call, and the visit goes on if there's an answer. Everyone who asks gets the same one, so it's only waited for once.
   * @returns {Promise<boolean>} True when the shop can be asked
   */
  async function back() {
    if (!closed) return true;
    if (closed.kind !== 'down' || IS_OFFLINE.test(closed.message)) return false;
    returning = returning || (async () => {
      for (const ms of waits) {
        if (isOver()) return false;
        await new Promise((resolve) => setTimeout(resolve, ms));
        if (isOver()) return false;
        const began = Date.now();
        used += 1;
        try {
          count((await knock(store)).quota);
          closed = null; failures = 0;
          log(`${store}'s API answers again`, 'INFO', 'SHOP');
          return true;
        } catch (error) {
          count(error.quota);
          if (error.kind === 'refused' || error.kind === 'used-up') { closed = { kind: error.kind, message: error.message, at: Date.now() }; return false; }
        } finally { times.push(Date.now() - began); }
      }
      return false;
    })();
    return await returning && !closed;
  }
  /** The same question twice in one plan gets the same answer. */
  function once(name, make) {
    if (!asked.has(name)) asked.set(name, make().catch((error) => { asked.delete(name); throw error; }));
    return asked.get(name);
  }

  const isSparing = () => { if (!hasLabels) return false; const now = callsNow(calls); return Boolean(now?.limit) && now.left < SPARING * now.limit; };
  /** isNeeded: the older search hasn't got it */
  const orSpare = (isNeeded) => { if (isSparing() && !isNeeded) throw new ShopError('spared', 'there are few calls left, and those are for the labels'); };

  // ── What there is to ask ──
  const dated = (products, at) => products.map((product) => ({ ...product, checked_at: at }));
  const wordsIn = (query) => query.toLowerCase().trim().replace(/\s+/g, '_');

  /** The shop's categories, or null. They're the first thing asked for, so they also show whether the API works. */
  const categories = ({ fresh = false, ahead = null } = {}) => once('categories', async () => {
    if (isSearchOnly(store)) return null;
    const saved = fresh ? null : await (ahead || recall('categories'));
    if (saved?.departments?.length) return saved.departments;
    try {
      const { departments } = await ask(() => categoriesOf(store));
      keep('categories', { at: Date.now(), departments }, KEEP.categories);
      return departments;
    } catch (error) {
      close('down', error.message);
      return null;
    }
  });

  const search = (query, department = null, day = 0, isNeeded = false) => {
    const name = `search2:${department?.id || 'all'}${postcode && `@${postcode}`}:${wordsIn(query)}`; // 2: from before that, there are no deals in it
    return once(name, async () => {
      const saved = await recall(name, day);
      if (saved) return dated(saved.products, saved.at);
      orSpare(isNeeded);
      const { products } = await askCarefully(() => searchShop(store, query, department?.id, { postcode }), day), at = Date.now();
      keep(name, { at, products }, Math.min(untilNewSpecials(at, store), products.length > 0 ? Infinity : KEEP.nothing));
      return dated(products, at);
    });
  };

  /** One page of what's in a category: { products, pages }. */
  const shelf = ({ id }, page = 1, day = 0, isNeeded = false) => {
    const name = `shelf2:${id}:${page}`;
    return once(name, async () => {
      const saved = await recall(name, day);
      if (saved) return { products: dated(saved.products, saved.at), pages: saved.pages };
      orSpare(isNeeded);
      const { products, pages } = await ask(() => openCategory(store, id, page), day), at = Date.now();
      keep(name, { at, products, pages }, Math.min(untilNewSpecials(at, store), products.length > 0 ? Infinity : KEEP.nothing));
      return { products: dated(products, at), pages };
    });
  };

  /** A product's label, or null when it has none. */
  const label = ({ id, size }, day = 0) => (!hasLabels ? Promise.resolve(null) : once(`label:${id}`, async () => {
    const saved = await recall(`label:${id}`, day + AFTER_SEARCHES);
    if (saved) return withUnitsRight(saved.label); // it may be from before that was looked at
    const found = await ask(() => labelOf(store, id, size), day + AFTER_SEARCHES).catch((error) => { if (error.kind === 'missing') return { label: null }; throw error; });
    keep(`label:${id}`, { at: Date.now(), label: found.label }, found.label ? KEEP.label : KEEP.noLabel);
    return found.label;
  }));

  /** For Settings: one call to see if a shop without categories answers. */
  const greet = async () => {
    const record = await recall('calls');
    if (record?.problem?.kind === 'down') doubt = { ...record.problem, at: 0 }; // the API answers for a store that's offline. The next plan will see
    await ask(() => knock(store)).catch((error) => close('down', error.message));
  };

  /** Before anything else: is there any point? */
  const start = () => once('start', async () => {
    const ahead = isSearchOnly(store) ? null : recall('categories'), record = await recall('calls'); // at the same time
    calls = record && callsNow(record) ? { ...callsNow(record), at: record.at } : null;
    const last = record?.problem?.kind === 'down' && (record.problem.store || store) === store ? record.problem : null;
    if (last && isSearchOnly(store)) doubt = last; // the others start with their categories
    if (last && Date.now() - last.at < (isSearchOnly(store) && IS_OFFLINE.test(last.message) ? OFFLINE_MS : TRY_AGAIN_MS)) close('down', last.message);
    else if (calls?.left === 0) close('used-up', "this month's calls are used up");
    return closed ? null : categories({ ahead });
  });

  /** After the last question. Waits until what was found is saved, though not for long. */
  async function leave() {
    if (used > 0 || closed) keep('calls', { ...calls, at: calls?.at || Date.now(), problem: closed || (trial ? null : doubt) }, KEEP.calls);
    await within(4000, Promise.allSettled([...writing])).catch(() => {});
  }

  return {
    store, hasLabels, start, categories, search, shelf, label, back, greet, leave,
    get open() { return !closed; },
    get isSparing() { return isSparing(); },
    get problem() { return closed; },
    get isOffline() { return closed?.kind === 'down' && IS_OFFLINE.test(closed.message); }, // its own website
    get used() { return used; },
    get times() { return times; }, // how long each call took
    get calls() { return callsNow(calls); },
  };
}

// ============================================================================
// FOR SETTINGS
// ============================================================================

const countIn = (nodes) => (nodes || []).reduce((sum, node) => sum + 1 + countIn(node.nodes), 0);

/**
 * How an account's connection is doing. state: 'ready', 'refused', 'used-up', 'down', or 'unknown' when it was never tried.
 * @param {string} account - 'Coles', 'Woolworths' or 'New Zealand', which has three stores
 */
async function connectionOf(account) {
  const store = ACCOUNTS[account];
  if (!store) return { store: account, state: 'none' };
  if (!hasStorage()) return { store: account, state: 'unknown' };
  const [calls, categories] = (await Promise.all(['calls', 'categories'].map((name) => kv.get(keyFor(store, name))))).map(parsed);
  const problem = calls?.problem || null, left = callsNow(calls);
  const stillUsedUp = problem?.kind === 'used-up' && left?.left === 0;
  const state = problem && (problem.kind !== 'used-up' || stillUsedUp) ? problem.kind : categories || (calls && isSearchOnly(store)) ? 'ready' : 'unknown';
  return {
    store: account, state,
    calls: left?.limit ? left : null,
    categories: categories ? { count: countIn(categories.departments), at: categories.at } : null,
    ...(state === problem?.kind && { problem: { message: problem.message, at: problem.at, ...(problem.store && { store: problem.store }), ...(IS_OFFLINE.test(problem.message) && { isOffline: true }) } }),
  };
}

/** Tries an account's connection, with one call: the shop's categories, which the next plan needs anyway. */
async function checkConnection(account, log) {
  const store = ACCOUNTS[account], shop = store && openShop(store, { log });
  if (!shop) return { store: account, state: 'none' };
  const departments = await (isSearchOnly(store) ? shop.greet() : shop.categories({ fresh: true }).catch(() => null));
  await shop.leave();
  const connection = await connectionOf(account).catch(() => ({ store: account }));
  // Without storage there's no record of it, so what was just found counts
  if (shop.problem) return { ...connection, state: shop.problem.kind, problem: shop.problem };
  if (isSearchOnly(store) && connection.problem?.isOffline) return { ...connection, calls: shop.calls?.limit ? shop.calls : null }; // the API works, and the store's own shop doesn't
  return { ...connection, state: 'ready', calls: shop.calls?.limit ? shop.calls : null, categories: isSearchOnly(store) ? null : connection.categories || { count: countIn(departments), at: Date.now() }, problem: undefined };
}

module.exports = { openShop, connectionOf, checkConnection, untilNewSpecials };
