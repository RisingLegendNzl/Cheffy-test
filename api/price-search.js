// --- Cheffy: api/price-search.js ---
// The searches from before the stores' new APIs, for when those can't be asked, and a few other questions that share this function.
//
// - What a search found is kept in storage until the store has new prices.
// - When storage doesn't answer a few times in a row, it isn't asked for a minute. Nobody waits for it when something is put in.
// - The store isn't asked faster than it can take: see NOT TOO FAST. That's per server, which is close enough, since it says so itself (429).
// - The server runs in Sydney (vercel.json). The stores' data and Cheffy's storage are there too: a search takes 0.1 seconds instead of 0.9.

const axios = require('axios');
const { createClient } = require('@vercel/kv');
const { openShop, connectionOf, checkConnection, untilNewSpecials } = require('../utils/shop');
const { isSearchOnly } = require('../utils/shop-api');
const { within } = require('../utils/within');

const kv = createClient({
    url: process.env.UPSTASH_REDIS_REST_URL,
    token: process.env.UPSTASH_REDIS_REST_TOKEN,
});

// --- CONFIGURATION ---
const RAPID_API_HOSTS = {
    Coles: 'coles-product-price-api.p.rapidapi.com',
    Woolworths: 'woolworths-products-api.p.rapidapi.com'
};
const RAPID_API_KEY = process.env.RAPIDAPI_KEY;
// Most searches take 1 to 6 seconds, and longer when several run at once. They used to be cut off at 6 and asked for
// again up to twice, which made the shop slower still.
const TIMEOUT_MS = 12000;
const MAX_RETRIES = 2;
const MOST_PRODUCTS = 20; // for one search: more is refused. The store calls it "size", and with any other name there are only 10.
const DELAY_MS = 800;
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));

// --- CACHE CONFIGURATION ---
// What a search found is kept until the shop has new prices. One that found nothing may only have been a hiccup.
const TTL_NOTHING_MS = 1000 * 60 * 60 * 3; // 3 hours
const CACHE_PREFIX_SEARCH = 'search2'; // 2: the ones before that were kept for 3 hours, without the day they're from

// --- [PERF V2] KV CIRCUIT BREAKER ---
// After CIRCUIT_BREAKER_THRESHOLD consecutive failures, skip KV for CIRCUIT_BREAKER_COOLDOWN_MS
const CIRCUIT_BREAKER_THRESHOLD = 3;
const CIRCUIT_BREAKER_COOLDOWN_MS = 60000; // 60 seconds
const KV_TIMEOUT_MS = 800; // Max wait for any single KV operation

let kvCircuitBreaker = {
    failures: 0,
    lastFailure: 0,
    isOpen: false, // true = KV is bypassed
};

function isKvAvailable() {
    if (!process.env.UPSTASH_REDIS_REST_URL || !process.env.UPSTASH_REDIS_REST_TOKEN) return false;
    if (!kvCircuitBreaker.isOpen) return true;
    // Check if cooldown has elapsed
    if (Date.now() - kvCircuitBreaker.lastFailure > CIRCUIT_BREAKER_COOLDOWN_MS) {
        kvCircuitBreaker.isOpen = false;
        kvCircuitBreaker.failures = 0;
        return true; // Allow a probe
    }
    return false; // Circuit is open, skip KV
}

function recordKvSuccess() {
    kvCircuitBreaker.failures = 0;
    kvCircuitBreaker.isOpen = false;
}

function recordKvFailure(log, operation) {
    kvCircuitBreaker.failures++;
    kvCircuitBreaker.lastFailure = Date.now();
    if (kvCircuitBreaker.failures >= CIRCUIT_BREAKER_THRESHOLD && !kvCircuitBreaker.isOpen) {
        kvCircuitBreaker.isOpen = true;
        log(`KV Circuit Breaker OPEN after ${kvCircuitBreaker.failures} consecutive failures. Bypassing KV for ${CIRCUIT_BREAKER_COOLDOWN_MS / 1000}s.`, 'WARN', 'CIRCUIT_BREAKER');
    }
}

/**
 * Wraps a KV operation with a timeout. Returns null on failure/timeout.
 */
async function kvGetSafe(key, log) {
    if (!isKvAvailable()) return null;
    try {
        const result = await within(KV_TIMEOUT_MS, kv.get(key), 'KV_TIMEOUT');
        recordKvSuccess();
        return result;
    } catch (error) {
        recordKvFailure(log, 'GET');
        // Log at DEBUG level after circuit breaker is open to avoid log spam
        const level = kvCircuitBreaker.isOpen ? 'DEBUG' : 'WARN';
        log(`KV GET failed for ${key}: ${error.message}`, level, 'KV_FAST_FAIL', { timeout_ms: KV_TIMEOUT_MS });
        return null;
    }
}

/**
 * Fire-and-forget KV SET. Never blocks the hot path.
 */
function kvSetAsync(key, value, options, log) {
    if (!isKvAvailable()) return;
    // Do NOT await — this runs in the background
    kv.set(key, value, options)
        .then(() => { recordKvSuccess(); })
        .catch(error => {
            recordKvFailure(log, 'SET');
        });
}

// --- NOT TOO FAST ---
// How many searches a second a store's API gets from this server, and how many can go together after a quiet time. When it turns one away for
// coming too fast, it gets half as many for a while, and that one comes again.
const A_SECOND = 15, TOGETHER = 10, AT_LEAST = 2;
const SLOWER_FOR_MS = 60000, REST_MS = 400, AGAIN_AFTER_MS = [600, 1200, 2400];

const paces = {}; // { [storeKey]: { tokens, at, rate, slowUntil, restUntil } }
const paceOf = (storeKey) => { paces[storeKey] = paces[storeKey] || { tokens: TOGETHER, at: Date.now(), rate: A_SECOND, slowUntil: 0, restUntil: 0 }; return paces[storeKey]; };

async function waitForTurn(storeKey) {
    for (;;) {
        const now = Date.now(), pace = paceOf(storeKey);
        if (now > pace.slowUntil) pace.rate = A_SECOND;
        pace.tokens = Math.min(TOGETHER, pace.tokens + (now - pace.at) * pace.rate / 1000);
        pace.at = now;
        if (now >= pace.restUntil && pace.tokens >= 1) { pace.tokens -= 1; return; }
        await delay(Math.max(5, pace.restUntil - now, (1 - pace.tokens) / pace.rate * 1000));
    }
}
function slowDown(storeKey) {
    const now = Date.now(), pace = paceOf(storeKey);
    if (now >= pace.restUntil) pace.rate = Math.max(AT_LEAST, pace.rate / 2); // a few that are turned away together count as one
    Object.assign(pace, { tokens: 0, restUntil: now + REST_MS, slowUntil: now + SLOWER_FOR_MS });
}

// --- HELPERS ---
const normalizeKey = (str) => (str || '').toString().toLowerCase().trim().replace(/\s+/g, '_');

/**
 * Internal logic for fetching price data from the API.
 */
async function _fetchPriceDataFromApi(store, query, page = 1, log = console.log) {
    if (!RAPID_API_KEY) {
        log('Configuration Error: RAPIDAPI_KEY is not set.', 'CRITICAL', 'CONFIG');
        return { error: { message: 'Server configuration error: API key missing.', status: 500 } };
    }
    if (!store || !query) {
        log('Missing required parameters: store and query.', 'WARN', 'INPUT', { store, query });
        return { error: { message: 'Missing required parameters: store and query.', status: 400 } };
    }
    const host = RAPID_API_HOSTS[store];
    if (!host) {
        log(`Invalid store specified: ${store}. Must be "Coles" or "Woolworths".`, 'WARN', 'INPUT');
        return { error: { message: 'Invalid store specified. Must be "Coles" or "Woolworths".', status: 400 } };
    }

    const endpointUrl = `https://${host}/${store.toLowerCase()}/product-search/`;
    const apiParams = { query, page: page.toString(), size: String(MOST_PRODUCTS) };

    for (let attempt = 0; attempt < MAX_RETRIES; attempt++) {
        const attemptStartTime = Date.now();
        log(`Attempt ${attempt + 1}/${MAX_RETRIES}: Requesting product data (Page ${page}).`, 'DEBUG', 'RAPID_REQUEST', { store, query, page, endpoint: endpointUrl });

        try {
            const rapidResp = await axios.get(endpointUrl, {
                params: apiParams,
                headers: { 'x-rapidapi-key': RAPID_API_KEY, 'x-rapidapi-host': host },
                timeout: TIMEOUT_MS
            });
            const attemptLatency = Date.now() - attemptStartTime;
            log(`Successfully fetched products for "${query}" (Page ${page}).`, 'SUCCESS', 'RAPID_RESPONSE', { count: rapidResp.data.results?.length || 0, status: rapidResp.status, currentPage: rapidResp.data.current_page, totalPages: rapidResp.data.total_pages, latency_ms: attemptLatency });
            return rapidResp.data;

        } catch (error) {
            const attemptLatency = Date.now() - attemptStartTime;
            const status = error.response?.status;
            const is429 = status === 429;
            const isRetryableNetworkError = ['ECONNABORTED', 'ETIMEDOUT', 'ECONNRESET', 'EAI_AGAIN'].includes(error.code) || error.message.includes('timeout') || status >= 500;

            log(`RapidAPI fetch failed (Attempt ${attempt + 1})`, 'WARN', 'RAPID_FAILURE', { store, query, page, status: status || 'Network/Timeout', message: error.message, is429, isRetryable: is429 || isRetryableNetworkError, latency_ms: attemptLatency });

            if (is429) throw Object.assign(new Error(error.response.data?.message || 'too many searches at once'), { statusCode: 429 });

            if (isRetryableNetworkError && attempt < MAX_RETRIES - 1) {
                const delayTime = DELAY_MS * Math.pow(2, attempt);
                log(`Trying again in ${delayTime}ms...`, 'WARN', 'RAPID_RETRY');
                await delay(delayTime);
                continue;
            }

            const finalErrorMessage = `Request failed after ${attempt + 1} attempts. Status: ${status || 'Network/Timeout'}.`;
            log(finalErrorMessage, 'CRITICAL', 'RAPID_FAILURE', { store, query, page, status: status || 504, details: error.message });
            return { error: { message: finalErrorMessage, status: status || 504, details: error.message }, results: [], total_pages: 0, current_page: 1 };
        }
    }
    const fallbackMsg = `Price search failed definitely after ${MAX_RETRIES} internal retries.`;
    log(fallbackMsg, 'CRITICAL', 'RAPID_FAILURE', { store, query, page });
    return { error: { message: fallbackMsg, status: 500 }, results: [], total_pages: 0, current_page: 1 };
}


/** One search at a store, no faster than it can take, and again when it's turned away for that. Never throws. */
async function fetchStoreSafe(store, query, page = 1, log = console.log) {
    const storeKey = store?.toLowerCase(), began = Date.now();
    const failed = (status, message, details) => ({ data: { error: { message, status, details }, results: [], total_pages: 0, current_page: 1 }, waitMs: 0 });
    if (!RAPID_API_HOSTS[store]) {
        log(`There's no search for the store "${store}".`, 'CRITICAL', 'BUCKET_ERROR');
        return failed(500, `Internal configuration error: Invalid store key ${storeKey}`);
    }
    for (let again = 0; ; again += 1) {
        await waitForTurn(storeKey);
        const waitMs = Date.now() - began;
        try {
            return { data: await _fetchPriceDataFromApi(store, query, page, log), waitMs: again > 0 ? waitMs : 0 };
        } catch (error) {
            if (error.statusCode !== 429) {
                log(`Unhandled error during fetchStoreSafe: ${error.message}`, 'CRITICAL', 'BUCKET_ERROR', { store, query, page });
                return failed(500, `Unexpected error during safe fetch: ${error.message}`);
            }
            const isUsedUp = /\bquota\b/i.test(error.message);
            if (isUsedUp || again >= AGAIN_AFTER_MS.length) {
                log(`${store}'s search turned "${query}" away: ${error.message}`, 'ERROR', 'BUCKET_RETRY_FAIL', { store, query, page });
                return failed(429, isUsedUp ? 'The searches for this month are used up.' : 'The store gets too many searches.', error.message);
            }
            slowDown(storeKey);
            log(`${store}'s search was asked too fast. "${query}" comes again in ${AGAIN_AFTER_MS[again]} ms, and it's ${paceOf(storeKey).rate} a second now.`, 'WARN', 'BUCKET_RETRY');
            await delay(AGAIN_AFTER_MS[again]);
        }
    }
}


/** What a search found, with when that was on each product: that's what the app says a price is from. */
const dated = (data, at) => (Array.isArray(data?.results) ? { ...data, results: data.results.map((product) => ({ ...product, checked_at: at })) } : data);

/**
 * One search at a store: what it found earlier this week, or else what the store says now.
 * @param {{ inTurn?: (job: () => Promise) => Promise }} [options] - inTurn: for when many searches are made at once. Only what the store has
 *   to be asked goes through it.
 * @returns {Promise<{ data: object, waitMs: number }>} data: { results, ... } or { error }
 */
async function fetchPriceData(store, query, page = 1, log = console.log, { inTurn = (job) => job() } = {}) {
    const startTime = Date.now();
    const cacheKey = `${CACHE_PREFIX_SEARCH}:${normalizeKey(store)}:${normalizeKey(query)}:${page}`;

    // Fast-fail: 800ms timeout + circuit breaker
    const saved = await kvGetSafe(cacheKey, log);
    if (saved?.data && saved.ts) {
        log(`"${query}" was looked up earlier`, 'INFO', 'CACHE_HIT', { latency_ms: Date.now() - startTime, age_ms: Date.now() - saved.ts });
        return { data: dated(saved.data, saved.ts), waitMs: 0 };
    }

    const { data, waitMs } = await inTurn(() => fetchStoreSafe(store, query, page, log));
    const now = Date.now();
    // Fire-and-forget: never blocks the hot path
    if (data && !data.error) kvSetAsync(cacheKey, { data, ts: now }, { px: data.results?.length > 0 ? untilNewSpecials(now) : TTL_NOTHING_MS }, log);
    log(`"${query}" took ${now - startTime} ms`, 'INFO', 'FETCH_COMPLETE', { success: !data?.error, bucket_wait_ms: waitMs });
    return { data: dated(data, now) || { error: { message: 'Fetch returned undefined after cache miss', status: 500 } }, waitMs };
}


/** One search at a store that only has the new API. What was looked up this week doesn't take a call. */
async function searchThere({ store, query, postcode, log }, res) {
    const shop = openShop(store, { log, postcode });
    await shop.start();
    try {
        return res.status(200).json({ store, results: await shop.search(String(query).slice(0, 80)) });
    } catch (error) {
        return res.status(502).json({ store, message: error.message, kind: error.kind });
    } finally {
        await shop.leave();
    }
}

// --- Vercel Handler ---
// GET  ?store=&query=&page=  searches a store. In New Zealand also &postcode=
// GET  ?connections=1        how the stores' new APIs are doing, for Settings (utils/shop.js)
// POST ?connect=Coles        tries one of them. 'New Zealand' is one for three stores
// POST ?swap=options         what can take an ingredient's place, and ?swap=make does it (utils/make-swap.js). They're here because
//                            Vercel's free plan has room for twelve functions, and there are twelve.
module.exports = async (req, res) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

    if (req.method === 'OPTIONS') {
        return res.status(200).send();
    }

    if (req.query?.swap) {
        res.setHeader('Cache-Control', 'no-store');
        if (req.method !== 'POST') return res.status(405).json({ message: 'Ask with POST.' });
        const swapLog = (message, level = 'INFO', tag = 'SWAP') => { console.log(`[${level}] [${tag}] ${message}`); };
        try {
            const { swapOptions, makeSwap } = require('../utils/make-swap'); // not at the top: it needs fetchPriceData from here
            return res.status(200).json(await (req.query.swap === 'make' ? makeSwap : swapOptions)(req.body || {}, { log: swapLog }));
        } catch (error) {
            if (error.isForUser) return res.status(error.status).json({ message: error.message });
            swapLog(`${error.message} ${error.stack?.slice(0, 400)}`, 'ERROR');
            return res.status(500).json({ message: "That didn't work, so nothing was changed. Please try again." });
        }
    }

    if (req.query?.connections || req.query?.connect) {
        res.setHeader('Cache-Control', 'no-store');
        const shopLog = (message, level = 'INFO', tag = 'SHOP') => { console.log(`[${level}] [${tag}] ${message}`); };
        try {
            if (req.query.connect && req.method === 'POST') return res.status(200).json(await checkConnection(req.query.connect, shopLog));
            return res.status(200).json({ stores: await Promise.all(['Coles', 'Woolworths', 'New Zealand'].map(connectionOf)) });
        } catch (error) {
            shopLog(`Connections: ${error.message}`, 'ERROR');
            return res.status(503).json({ message: "The store connections can't be checked right now." });
        }
    }

    try {
        const { store, query, page } = req.query;
        const log = (message, level = 'INFO', tag = 'HANDLER') => { console.log(`[${level}] [${tag}] ${message}`); };

        if (isSearchOnly(store) && query) return await searchThere({ store, query, postcode: req.query.postcode, log }, res);
        const { data: result, waitMs } = await fetchPriceData(store, query, page ? parseInt(page, 10) : 1, log);

        if (result && result.error) {
            log(`Price search handler returning error: ${result.error.message}`, 'WARN', 'HANDLER');
            return res.status(result.error.status || 500).json(result.error);
        } else if (result) {
            return res.status(200).json(result);
        } else {
            log('Price search handler received unexpected null/undefined result.', 'ERROR', 'HANDLER');
            return res.status(500).json({ message: "Internal server error: Price search failed unexpectedly." });
        }
    } catch (error) {
        console.error("Handler error:", error);
        return res.status(500).json({ message: "Internal server error in price search handler.", details: error.message });
    }
};

// Expose fetchPriceData for generate-full-plan.js and day.js
module.exports.fetchPriceData = fetchPriceData;