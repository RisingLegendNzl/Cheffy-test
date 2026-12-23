/**
 * utils/product-list.js
 * ======================
 * Cheffy's own copy of what a shop sells, shelf by shelf, with prices. A plan's foods are looked up in it (see
 * utils/find-in-list.js) instead of searching the shop for each one. That takes no time, and needs no search words.
 *
 * It works for shops with an API that can list a whole shelf. For now that's Woolworths, through OmkarCloud's API. Its
 * free plan has 1,000 calls a month and the list takes about 200, so it's checked again once a week, after the shop
 * changed its prices. When that takes more calls than there are, fresh food goes first and the rest takes turns.
 *
 * An update can stop at any moment and carry on later: each page is saved as it comes in. Kept in Redis:
 *   …:index          the shelves, when each page was checked, and how many calls are left
 *   …:<shelf>:<page>  up to 36 products
 *   …:lock           there while an update runs, so that two never do the same work
 */

'use strict';

const crypto = require('crypto');
const { createClient } = require('@vercel/kv');
const woolworths = require('./woolworths-catalog');
const { readName } = require('./product-checker');

const kv = createClient({ url: process.env.UPSTASH_REDIS_REST_URL, token: process.env.UPSTASH_REDIS_REST_TOKEN });
const hasStorage = () => Boolean(process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN);

// To add a shop, give it a module like Woolworths' and list it here
const SHOPS = { Woolworths: woolworths };

const HOUR = 60 * 60 * 1000, DAY = 24 * HOUR, WEEK = 7 * DAY;
const TOO_OLD_MS = 21 * DAY;   // prices this old aren't used
const TREE_MS = 14 * DAY;      // how long until the shelves themselves are looked up again
const RUN_MS = 230 * 1000;     // one update. Vercel allows 300 seconds, and the last calls need time to finish.
const SPARE_CALLS = 20;        // never spends the very last ones
const AT_ONCE = 4;
const TRIES = 3;               // for each page in one update
const DOWN_AFTER = 8;          // failures in a row

const prefix = (store) => `cheffy:list:${store.toLowerCase()}:v1`;
const indexKey = (store) => `${prefix(store)}:index`;
const lockKey = (store) => `${prefix(store)}:lock`;
const pageKey = (store, shelf, page) => `${prefix(store)}:${shelf}:${page}`;

const hasList = (store) => Object.hasOwn(SHOPS, store) && SHOPS[store].hasKey() && hasStorage();
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const parsed = (value) => (typeof value === 'string' ? JSON.parse(value) : value);

// ============================================================================
// WHICH SHELVES
// ============================================================================

/**
 * The shelves to keep, by the shop's rules (see SHELVES in utils/woolworths-catalog.js).
 * @returns {{ id: string, path: string[], most: number, first: boolean }[]} path: ['Pantry', 'Oil & Vinegar']
 */
function chooseShelves(departments, rules) {
  const real = (nodes) => (nodes || []).filter((node) => node?.id && node.name && !node.is_special && !/specials/i.test(node.name));
  const chosen = new Map();
  for (const department of real(departments)) {
    const rule = rules.find((one) => one.department.test(department.name));
    if (!rule) continue;
    for (const aisle of real(department.children)) {
      if ((rule.aisles && !rule.aisles.test(aisle.name)) || rule.skipAisles?.test(aisle.name)) continue;
      const shelves = real(aisle.children), kept = shelves.filter(({ name }) => !rule.skip?.test(name) && (!rule.only || rule.only.test(name)));
      // Fresh food is kept in full, so an aisle is read as a whole: each shelf would end in a half-empty page. Elsewhere
      // there isn't room for everything, and going by shelf gives each its share.
      const whole = shelves.length === 0 ? !rule.only || rule.only.test(aisle.name) : rule.first && kept.length === shelves.length;
      for (const shelf of whole ? [aisle] : kept) {
        const path = [...new Set([department.name, aisle.name, shelf.name])], name = path.at(-1).toLowerCase();
        // Some shelves are in two aisles: "Mince" is by itself and in "Meat"
        if ([...chosen.values()].some((other) => other.path[0] === path[0] && other.path.at(-1).toLowerCase() === name)) continue;
        chosen.set(shelf.id, { id: shelf.id, path, most: whole ? Math.min(12, rule.pages * Math.max(1, shelves.length)) : rule.pages, first: Boolean(rule.first) });
      }
    }
  }
  return [...chosen.values()];
}

/**
 * How many pages of each shelf to keep so that they all fit. The largest shelves give way first, from the end of the list,
 * and fresh food last.
 */
function sharePages(shelves, room) {
  const want = shelves.map(({ pages, most }) => Math.min(pages || 1, most));
  let total = want.reduce((sum, pages) => sum + pages, 0);
  for (const fresh of [false, true]) {
    while (total > room) {
      let largest = -1;
      shelves.forEach(({ first }, i) => { if (Boolean(first) === fresh && want[i] > 1 && (largest < 0 || want[i] >= want[largest])) largest = i; });
      if (largest < 0) break;
      want[largest] -= 1; total -= 1;
    }
  }
  return want;
}

// A fifth of the month's calls, so that everything can be checked about once a week
const roomFor = (index) => Math.min(600, Math.max(100, Math.floor((index.quota?.limit || 1000) / 5)));

/** Each shelf with how many pages of it to keep. */
const wanted = (index) => { const want = sharePages(index.shelves, roomFor(index)); return index.shelves.map((shelf, i) => ({ shelf, want: want[i] })); };

/** Every page to keep: { shelf, page, at }. at: when it was last checked, or 0. */
const pagesOf = (index) => wanted(index).flatMap(({ shelf, want }) => Array.from({ length: want }, (_, i) => ({ shelf, page: i + 1, at: shelf.at?.[i] || 0 })));

// ============================================================================
// WHEN TO CHECK WHAT
// ============================================================================

const lastPriceChange = (shop, now = Date.now()) => shop.PRICE_CHANGE + Math.floor((now - shop.PRICE_CHANGE) / WEEK) * WEEK;

/**
 * What an update would do now: pages that are missing, then those from before the shop last changed its prices.
 * Fresh food goes first, then what was checked longest ago.
 */
function jobsFor(index, shop) {
  const pages = pagesOf(index), changed = lastPriceChange(shop);
  // The first page of each shelf says how many there are
  const missing = pages.filter(({ at }) => !at).sort((a, b) => a.page - b.page || b.shelf.first - a.shelf.first);
  const old = callsForThisWeek(index, shop) > 0 ? pages.filter(({ at }) => at && at < changed).sort((a, b) => b.shelf.first - a.shelf.first || a.at - b.at) : [];
  return [...missing, ...old];
}

/** How many calls are left for checking prices again this week. The month's calls are spread over its weeks. */
function callsForThisWeek(index, shop) {
  const since = lastPriceChange(shop);
  if (index.week?.since !== since) {
    const { remaining = 1000, resetAt } = index.quota || {};
    const weeks = Math.max(1, Math.ceil(((resetAt || Date.now() + 30 * DAY) - since) / WEEK));
    index.week = { since, calls: Math.max(0, Math.floor((remaining - SPARE_CALLS) / weeks)), used: 0 };
  }
  return index.week.calls - index.week.used;
}

/** After the month is over there are calls again, though only the next answer says how many. */
function startNewMonth(index) {
  const { quota } = index;
  if (!quota) return;
  const over = quota.resetAt ? Date.now() > quota.resetAt : quota.remaining <= SPARE_CALLS && Date.now() - quota.at > DAY;
  if (over) index.quota = { ...quota, remaining: quota.limit || SPARE_CALLS + 1, resetAt: null, at: Date.now() };
}

// ============================================================================
// UPDATING
// ============================================================================

const newIndex = () => ({ startedAt: Date.now(), treeAt: 0, shelves: [], quota: null, week: null, problem: null });

/**
 * Fills the list in, or checks prices again.
 * @param {string} store
 * @param {{ maxMs?: number, log?: function }} options - maxMs: starts nothing new after this long
 * @returns {Promise<object>} See listStatus()
 */
async function updateList(store, { maxMs = RUN_MS, log = console.log } = {}) {
  if (!hasList(store)) return listStatus(store);
  const token = crypto.randomUUID();
  if (!(await kv.set(lockKey(store), token, { nx: true, px: maxMs + 50 * 1000 }))) return listStatus(store); // one is running already
  try {
    await fillShelves(store, Date.now() + maxMs, log);
  } catch (error) {
    log(`Updating the product list failed: ${error.message}`, 'CRITICAL', 'PRODUCT_LIST');
  } finally {
    cache.delete(store);
    if (String(await kv.get(lockKey(store)).catch(() => '')) === token) await kv.del(lockKey(store)).catch(() => {});
  }
  return listStatus(store);
}

/** The daily job: every shop's list, one after the other, in the time there is for one update. */
async function updateAllLists(log) {
  const stores = Object.keys(SHOPS).filter(hasList), lists = [];
  for (const store of stores) lists.push(await updateList(store, { maxMs: RUN_MS / stores.length, log }).catch((error) => ({ store, error: error.message })));
  return lists;
}

async function fillShelves(store, stopAt, log) {
  const shop = SHOPS[store], index = parsed(await kv.get(indexKey(store))) || newIndex();
  index.problem = null;
  startNewMonth(index);

  // Saves the index now and then, one save at a time
  let saving = Promise.resolve(), savedAt = 0;
  const save = (now = false) => {
    if (!now && Date.now() - savedAt < 2000) return saving;
    savedAt = Date.now();
    saving = saving.then(() => kv.set(indexKey(store), JSON.stringify(index))).catch((error) => log(`Saving the list's index failed: ${error.message}`, 'WARN', 'PRODUCT_LIST'));
    return saving;
  };

  // Every call goes through here: it's counted, and the answer says how many are left
  let failures = 0;
  const stopFor = (kind, detail) => { index.problem = { kind, detail, at: Date.now() }; };
  const ask = async (job) => {
    if (index.quota) index.quota.remaining = Math.max(0, index.quota.remaining - 1);
    const count = (quota) => { if (quota) index.quota = { ...quota, limit: quota.limit || index.quota?.limit || null, resetAt: quota.resetAt || index.quota?.resetAt || null, at: Date.now() }; };
    try {
      const answer = await job();
      count(answer.quota);
      if (answer.products?.length !== 0) failures = 0;
      return answer;
    } catch (error) {
      count(error.quota);
      if (error.kind === 'refused' || error.kind === 'used-up') stopFor(error.kind, error.message);
      else if (error.kind !== 'missing' && ++failures >= DOWN_AFTER) stopFor('down', error.message);
      throw error;
    }
  };
  const callsLeft = () => !index.quota || index.quota.remaining > SPARE_CALLS;
  const goOn = () => !index.problem && Date.now() < stopAt && callsLeft();

  // The shelves themselves. If they can't be looked up again, the ones from last time still do.
  if (Date.now() - index.treeAt > TREE_MS) {
    for (let tries = 1, done = false; tries <= TRIES && !done && goOn(); tries++) {
      try {
        const known = new Map(index.shelves.map((shelf) => [shelf.id, shelf]));
        const shelves = chooseShelves((await ask(shop.shopTree)).departments, shop.SHELVES);
        if (shelves.length === 0) throw new Error('none of the shelves look familiar');
        index.shelves = shelves.map((shelf) => ({ ...known.get(shelf.id), ...shelf }));
        index.treeAt = Date.now();
        log(`${shelves.length} shelves to keep`, 'INFO', 'PRODUCT_LIST');
        done = true;
      } catch (error) {
        log(`Looking up the shelves failed: ${error.message}`, 'WARN', 'PRODUCT_LIST');
        if (tries === TRIES && index.shelves.length === 0 && !index.problem) stopFor('down', error.message);
      }
    }
    await save(true);
  }

  const tries = new Map(), busy = new Set(), empty = [];
  const name = ({ shelf, page }) => `${shelf.id}:${page}`;
  const next = () => jobsFor(index, shop).find((job) => !busy.has(name(job)) && (tries.get(name(job)) || 0) < TRIES);
  const checked = (shelf, page, products) => {
    shelf.at = Object.assign([], shelf.at, { [page - 1]: Date.now() }).map((value) => value || 0);
    shelf.count = Object.assign([], shelf.count, { [page - 1]: products }).map((value) => value || 0);
  };
  let workers = AT_ONCE;
  const work = async (number) => {
    while (goOn() && number < workers) {
      const job = next();
      if (!job) {
        if (busy.size === 0) return;
        await wait(100); // a first page that's still coming in can bring more
        continue;
      }
      const { shelf, page, at } = job, id = name(job);
      busy.add(id);
      tries.set(id, (tries.get(id) || 0) + 1);
      if (at) index.week.used += 1;
      try {
        const { products, pages } = await ask(() => shop.shelfPage(shelf.id, page));
        if (products.length === 0) {
          // Nothing on the shelf, or nothing from the shop at all: that shows when it happens again and again
          if (++failures >= DOWN_AFTER) stopFor('down', 'only empty shelves');
          empty.push(job);
          tries.set(id, TRIES);
          continue;
        }
        const saved = products.map((p) => [p.id, p.name, p.brand, p.size, p.price, p.grams, p.barcode, p.sold ? 1 : 0]);
        await kv.set(pageKey(store, shelf.id, page), JSON.stringify({ at: Date.now(), items: saved }), { px: 45 * DAY });
        shelf.pages = pages;
        checked(shelf, page, products.length);
      } catch (error) {
        log(`${shelf.path.join(' > ')}, page ${page}: ${error.message}`, 'WARN', 'PRODUCT_LIST');
        if (!error.kind) stopFor('storage', error.message); // or every call would be for nothing
        if (error.kind === 'missing') { shelf.pages = Math.max(1, page - 1); if (page === 1) checked(shelf, page, 0); }
        if (error.kind === 'busy') { workers = Math.max(1, workers - 1); tries.set(id, tries.get(id) - 1); await wait(2000); }
      } finally {
        busy.delete(id);
        save();
      }
    }
  };
  await Promise.all(Array.from({ length: AT_ONCE }, (_, number) => work(number)));

  if (index.problem?.kind !== 'down') for (const { shelf, page } of empty) checked(shelf, page, 0);
  if (!callsLeft() && !index.problem) stopFor('used-up', `${index.quota.remaining} calls left`);
  await save(true);
  const list = await readList(store).catch(() => null);
  if (list) { index.products = list.products.length; await save(true); }
}

// ============================================================================
// READING
// ============================================================================

const cache = new Map(); // kept while the server stays awake
const CACHE_MS = 5 * 60 * 1000;
const READ_MS = 6000;    // a plan doesn't wait longer for it

/**
 * Everything on the list, once each.
 * @returns {Promise<{ store: string, products: object[] }|null>} Null without a list. products: { name, brand, price, size,
 *   grams, barcode, sold, url, path, checkedAt, words }. words: the name as utils/product-checker.js reads it.
 */
async function loadList(store, log = console.log) {
  if (!hasList(store)) return null;
  const known = cache.get(store);
  if (known && Date.now() - known.at < CACHE_MS) return known.list;
  let timer;
  try {
    const list = await Promise.race([readList(store), new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('no answer from storage')), READ_MS); })]);
    cache.set(store, { at: Date.now(), list });
    return list;
  } catch (error) {
    log(`The product list couldn't be read: ${error.message}`, 'WARN', 'PRODUCT_LIST');
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function readList(store) {
  const index = parsed(await kv.get(indexKey(store)));
  if (!index?.shelves?.length) return null;
  const pages = pagesOf(index).filter(({ at }) => at && Date.now() - at < TOO_OLD_MS);
  const batches = [];
  for (let i = 0; i < pages.length; i += 40) batches.push(pages.slice(i, i + 40));
  const saved = (await Promise.all(batches.map((batch) => kv.mget(...batch.map(({ shelf, page }) => pageKey(store, shelf.id, page)))))).flat();

  // Some products are on more than one shelf
  const byId = new Map();
  pages.forEach(({ shelf }, i) => {
    const { at = 0, items = [] } = parsed(saved[i]) || {};
    for (const [id, name, brand, size, price, grams, barcode, sold] of items) {
      if (byId.get(id)?.checkedAt >= at) continue;
      byId.set(id, { name, brand, price, size, grams, barcode, sold: Boolean(sold), url: SHOPS[store].productUrl(id), path: shelf.path, checkedAt: at, words: readName(name) });
    }
  });
  return byId.size > 0 ? { store, products: [...byId.values()] } : null;
}

const PROBLEMS = {
  refused: () => "RapidAPI didn't accept the key. Check that it's right, and that its account is subscribed to this API.",
  'used-up': () => "This month's calls are used up. The list carries on when there are new ones.",
  storage: () => "Cheffy's storage didn't answer, so the list couldn't be saved.",
  down: (store) => `The API got nothing from ${store}. The shop's website may be down. Cheffy tries again every day.`,
};

/** How the list is doing, for Settings. state: 'off' without a key, then 'empty', 'building' or 'ready'. */
async function listStatus(store) {
  if (!hasList(store)) return { store, state: 'off' };
  const [saved, lock] = await Promise.all([kv.get(indexKey(store)), kv.get(lockKey(store))]);
  const index = parsed(saved) || newIndex();
  startNewMonth(index);
  const pages = pagesOf(index), done = pages.filter(({ at }) => at), times = done.map(({ at }) => at);
  return {
    store,
    state: done.length === 0 ? 'empty' : done.length < pages.length * 0.9 ? 'building' : 'ready',
    running: Boolean(lock),
    pages: { done: done.length, total: pages.length },
    // Counted once each after an update. While the first one runs, what's on two shelves counts twice.
    products: index.products || wanted(index).reduce((sum, { shelf, want }) => sum + (shelf.count || []).slice(0, want).reduce((a, b) => a + b, 0), 0),
    toDo: jobsFor(index, SHOPS[store]).length,
    checked: times.length > 0 ? { from: Math.min(...times), to: Math.max(...times) } : null,
    calls: index.quota ? { left: index.quota.remaining, limit: index.quota.limit, resetAt: index.quota.resetAt } : null,
    problem: index.problem ? { kind: index.problem.kind, message: PROBLEMS[index.problem.kind](store), detail: index.problem.detail, at: index.problem.at } : null,
  };
}

module.exports = { updateList, updateAllLists, listStatus, loadList, chooseShelves, sharePages };
