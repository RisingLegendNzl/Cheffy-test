// --- Cheffy API: /api/plan/generate-full-plan.js ---
// Makes a meal plan and streams its progress to the app.
//
// 1. An AI chooses the meals, all days at once (utils/plan-prompts.js, utils/ask-ai.js).
// 2. Each food is looked for in its part of the shop (utils/find-product.js), and the product's nutrition label is read
//    (utils/shop.js).
// 3. As soon as a day's foods are in, code sets its portions to the day's calories, protein, fat and carbs
//    (utils/portion-day.js), with the numbers on the labels, or Cheffy's own where there are none (utils/nutrition-facts.js).
// 4. An AI writes that day's recipes, with the final amounts.
// 5. The plan goes to the app. A copy is kept for an hour, for when the connection dropped (api/plan/status.js).

const crypto = require('crypto');
const { createClient } = require('@vercel/kv');

const { normalizeKey } = require('../../scripts/normalize.js');
const { validateChefRecipeShape, PRIMARY_MODEL, FALLBACK_MODEL, SUPPORTED_MODELS } = require('../../utils/llm-provider.js');
const { askAI } = require('../../utils/ask-ai');
const { mealPlanPrompt, recipePrompt, mealsFor } = require('../../utils/plan-prompts');
const { tidyMeals } = require('../../utils/tidy-meals');
const { portionDay, gramsOf } = require('../../utils/portion-day');
const { addSearchTerms } = require('../../utils/search-terms');
const { findProduct, NOT_FOUND_URL } = require('../../utils/find-product');
const { openShop } = require('../../utils/shop');
const { tableFacts, readFacts, labelForApp, weightsOf } = require('../../utils/nutrition-facts');

// ============================================================================
// SETTINGS
// ============================================================================

// Vercel stops a run after 300 seconds, plan or no plan. Nothing new starts late in a run, so it always gets to finish:
// a food not looked for by then shows as not found, and a meal without a recipe says so. The recipes wait for the
// shopping, so that stops first. It gets some time in any case, however long the meals took.
const SECOND = 1000;
const LAST_SEARCH_AT = 130 * SECOND, SHOPPING_TIME = 60 * SECOND, LATEST_SEARCH_AT = 180 * SECOND;
const LABELS_AFTER = 15 * SECOND; // labels can still be read this long after the last search
const LAST_RECIPE_AT = 215 * SECOND;

const MEALS_AI = { timeoutMs: 90 * SECOND, backupAfterMs: 25 * SECOND };
const RECIPE_AI = { timeoutMs: 40 * SECOND, backupAfterMs: 12 * SECOND };

const RECIPES_AT_ONCE = 10;
const FOODS_AT_ONCE = 8;
const SEARCHES_AT_ONCE = 5; // without the new APIs. Those shops answer one search in about a second, but ten at once took over five each.

const NO_RECIPE = {
    description: "Meal description could not be generated.",
    instructions: ["Cooking instructions could not be generated for this meal. Please rely on standard cooking methods for the ingredients listed."]
};

// --- Vercel KV Client ---
const kv = createClient({
    url: process.env.UPSTASH_REDIS_REST_URL,
    token: process.env.UPSTASH_REDIS_REST_TOKEN,
});

let kvReady = !!(process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN);
(async () => {
    if (kvReady) {
        try {
            const timeout = new Promise((_, reject) => setTimeout(() => reject(new Error('KV Ping Timeout')), 3000));
            await Promise.race([kv.ping(), timeout]);
        } catch (e) {
            console.warn(`KV Connection check failed: ${e.message}`);
            kvReady = false;
        }
    }
})();


// ============================================================================
// THE COPY KEPT FOR AN HOUR
// ============================================================================

const RUN_TTL_MS = 1000 * 60 * 60;
const MAX_KV_PAYLOAD_BYTES = 900 * 1024; // storage takes about 1 MB

async function setRunStatus(runId, record, log) {
    if (!kvReady) return;
    let timer;
    try {
        await Promise.race([
            kv.set(`cheffy:run:${runId}`, JSON.stringify({ ...record, updatedAt: new Date().toISOString() }), { px: RUN_TTL_MS }),
            new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('no answer from storage')), 8 * SECOND); }),
        ]);
    } catch (e) {
        log(`Run status SET Error: ${e.message}`, 'ERROR', 'RUN_STATUS');
    } finally {
        clearTimeout(timer);
    }
}

async function getRunStatus(runId, log) {
    if (!kvReady) return null;
    try {
        const raw = await kv.get(`cheffy:run:${runId}`);
        return typeof raw === 'string' ? JSON.parse(raw) : raw || null;
    } catch (e) {
        if (log) log(`Run status GET Error: ${e.message}`, 'ERROR', 'RUN_STATUS');
        return null;
    }
}

/**
 * Keeps the run's status up to date without holding it up: saves wait for each other, not the plan for them. The
 * last save, with the plan in it, is the only one that's waited for, and nothing can overwrite it.
 */
function keepRunRecord(runId, log) {
    const startedAt = new Date().toISOString();
    let saves = Promise.resolve(), finished = false, detached = false, phase = 'start';
    const running = (name = phase) => {
        phase = name;
        saves = saves.then(() => (finished ? null : setRunStatus(runId, { status: detached ? 'running_detached' : 'running', startedAt, lastPhase: phase }, log)));
    };
    return {
        running,
        /** The app is gone, but the plan is still being made. */
        detach() { detached = true; if (!finished) running(); },
        async finish(status, payload) {
            finished = true;
            await saves;
            await setRunStatus(runId, { status, payload, startedAt }, log);
        },
    };
}

/** The plan as it's kept: without the debug numbers and most recipe steps if it's too large to store. */
function fitForStorage(data, log) {
    const bytes = Buffer.byteLength(JSON.stringify(data), 'utf-8');
    if (bytes <= MAX_KV_PAYLOAD_BYTES) return data;
    log(`Payload too large for KV (${(bytes / 1024).toFixed(0)} KB). Storing trimmed version.`, 'WARN', 'RUN_STATUS');
    return {
        ...data,
        macroDebug: { _trimmed: true, reason: 'payload_size_limit' },
        mealPlan: data.mealPlan.map(day => ({
            ...day,
            meals: day.meals.map(meal => ({ ...meal, instructions: [meal.instructions?.[0] || 'See full plan for instructions.'] }))
        }))
    };
}

// --- Logger (SSE Aware for Batched Plan) ---
function createLogger(run_id, responseStream = null) {
    const logs = [];
    
    /**
     * Writes a Server-Sent Event (SSE) to the response stream.
     * CHANGE 2: Make `writeSseEvent` resilient to disconnection
     * @param {string} eventType - The event type (e.g., 'message', 'finalData').
     * @param {object} data - The JSON-serializable data payload.
     */
    const writeSseEvent = (eventType, data) => {
        // Skip writes if the client has disconnected or stream is ended.
        // CRITICAL: Do NOT call responseStream.end() here — that would
        // terminate the serverless function and prevent the pipeline from
        // completing.
        if (!responseStream || responseStream.writableEnded) {
            return;
        }
        try {
            const payload = (typeof data === 'string') ? { message: data } : data;
            const dataString = JSON.stringify(payload);
            responseStream.write(`event: ${eventType}\n`);
            responseStream.write(`data: ${dataString}\n\n`);
        } catch (e) {
            // Client likely disconnected.  Log it but do NOT end the stream.
            // The pipeline will continue and persist the result to KV.
            console.warn(`[SSE Logger] Write failed for event '${eventType}' (client likely gone): ${e.message}`);
        }
    };

    /**
     * Creates a log entry, sends it via SSE, and logs it to the console.
     * @param {string} message - The log message.
     * @param {string} [level='INFO'] - Log level (e.g., 'INFO', 'WARN', 'ERROR').
     * @param {string} [tag='SYSTEM'] - A tag for categorizing the log (e.g., 'LLM', 'MARKET_RUN').
     * @param {object} [data=null] - Optional serializable data.
     */
    const log = (message, level = 'INFO', tag = 'SYSTEM', data = null) => {
        let logEntry;
        try {
            logEntry = {
                timestamp: new Date().toISOString(),
                run_id: run_id,
                level: level.toUpperCase(),
                tag: tag.toUpperCase(),
                message,
                data: data ? JSON.parse(JSON.stringify(data, (key, value) => // Basic serialization
                    (typeof value === 'string' && value.length > 300) ? value.substring(0, 300) + '...' : value
                )) : null
            };
            logs.push(logEntry);
            
            // Send log message over SSE
            writeSseEvent('log_message', logEntry);

            // Also log to console for server visibility
             const time = new Date(logEntry.timestamp).toLocaleTimeString('en-AU', { hour12: false, timeZone: 'Australia/Brisbane' });
             console.log(`${time} [${logEntry.level}] [${logEntry.tag}] ${logEntry.message}`);
             // Only log data blobs for non-debug or high-severity levels
             if (data && (level !== 'DEBUG' || ['ERROR', 'CRITICAL', 'WARN'].includes(level))) {
                 try {
                     // Truncate long strings within data for console logging
                     const truncatedData = JSON.stringify(data, (k, v) => typeof v === 'string' && v.length > 150 ? v.substring(0, 150) + '...' : v, 2);
                     console.log("  Data:", truncatedData.length > 500 ? truncatedData.substring(0, 500) + '...' : truncatedData);
                 } catch { console.log("  Data: [Serialization Error]"); }
             }
            return logEntry;
        } catch (error) {
             // Fallback if logging itself fails
             const fallbackEntry = { timestamp: new Date().toISOString(), run_id: run_id, level: 'ERROR', tag: 'LOGGING', message: `Log serialization failed: ${message}`, data: { error: error.message }}
             logs.push(fallbackEntry);
             console.error(JSON.stringify(fallbackEntry));
             // Try to send this critical error over SSE
             writeSseEvent('log_message', fallbackEntry);
             return fallbackEntry;
        }
    };

    /**
     * Logs a critical error, sends an 'error' event, and closes the stream.
     * CHANGE 7: Update `logErrorAndClose` similarly
     * @param {string} errorMessage - The final error message.
     * @param {string} [errorCode="SERVER_FAULT_PLAN"] - A machine-readable error code.
     */
    const logErrorAndClose = (errorMessage, errorCode = "SERVER_FAULT_PLAN") => {
        log(errorMessage, 'CRITICAL', 'SYSTEM');
        writeSseEvent('error', {
            code: errorCode,
            message: errorMessage
        });
        if (responseStream && !responseStream.writableEnded) {
            try { responseStream.end(); } catch (e) {
                console.warn("[SSE Logger] Error closing stream after error event:", e.message);
            }
        }
    };
    
    /**
     * Sends the final 'plan:complete' event and closes the stream.
     * CHANGE 6: Update `sendFinalDataAndClose` to handle disconnected client
     * @param {object} data - The final plan data payload.
     */
    const sendFinalDataAndClose = (data) => {
        log(`Generation complete, sending final payload and closing stream.`, 'INFO', 'SYSTEM');
        // Attempt to send the final event — will no-op if client is gone
        // (thanks to the updated writeSseEvent from Change 2).
        writeSseEvent('plan:complete', data);
        // Now close the stream.  This is safe even if the client is gone.
        if (responseStream && !responseStream.writableEnded) {
            try { responseStream.end(); } catch (e) {
                console.warn("[SSE Logger] Error closing stream after final data:", e.message);
            }
        }
    };
    
    /**
     * Sends a generic SSE event.
     * @param {string} eventType - The event name.
     * @param {object} data - The JSON-serializable data payload.
     */
    const sendEvent = (eventType, data) => {
        writeSseEvent(eventType, data);
    };

    // [FIX] Explicitly define getLogs as a function returning the logs array
    return { log, getLogs: () => logs, logErrorAndClose, sendFinalDataAndClose, sendEvent };
}
// --- End Logger ---


// ============================================================================
// STEPS
// ============================================================================

/** Runs jobs in the order they come in, at most `limit()` at a time. Each gives a promise for its answer. */
function inTurns(limit) {
    const waiting = [];
    let busy = 0;
    const next = () => {
        while (waiting.length > 0 && busy < limit()) {
            const { job, resolve, reject } = waiting.shift();
            busy += 1;
            Promise.resolve().then(job).then(resolve, reject).finally(() => { busy -= 1; next(); });
        }
    };
    return (job) => new Promise((resolve, reject) => { waiting.push({ job, resolve, reject }); next(); });
}

// Fills in how an amount is weighed when the AI left it out or made something up
function normalizeStateHintForItem(item, log) {
  const key = (item.key || '').toLowerCase();
  let hint = (item.stateHint || '').toLowerCase().trim();

  // If hint is invalid, drop it to force defaulting
  const validHints = ['dry', 'raw', 'cooked', 'as_pack'];
  if (!validHints.includes(hint)) {
    if (hint) {
      log(`Invalid stateHint '${hint}' for '${item.key}'. Clearing hint to force default/fallback.`, 'WARN', 'STATE_HINT');
    }
    hint = '';
  }

  // If the hint is still empty, apply defaults based on key:
  if (!hint) {
    // Grain / pasta default: DRY
    const isGrain =
      key.includes('oat') ||
      key.includes('rice') ||
      key.includes('pasta') ||
      key.includes('noodle') ||
      key.includes('quinoa') ||
      key.includes('couscous') ||
      key.includes('barley') ||
      key.includes('bulgur') ||
      key.includes('polenta') ||
      key.includes('buckwheat') ||
      key.includes('millet');

    if (isGrain) {
      hint = 'dry';
    }

    // Meat / fish default: RAW
    const isMeatOrFish =
      key.includes('chicken') ||
      key.includes('beef') ||
      key.includes('pork') ||
      key.includes('lamb') ||
      key.includes('fish') ||
      key.includes('salmon') ||
      key.includes('tuna') ||
      key.includes('mince');

    if (!hint && isMeatOrFish) {
      hint = 'raw';
    }

    // Dairy / bread / packaged default: AS_PACK
    const isPackaged =
      key.includes('milk') ||
      key.includes('yogurt') ||
      key.includes('yoghurt') ||
      key.includes('bread') ||
      key.includes('cheese') ||
      key.includes('wrap') ||
      key.includes('tortilla');

    if (!hint && isPackaged) {
      hint = 'as_pack';
    }

    // Final fallback: leave empty, transforms will still handle it
    if (!hint && log) {
      log(`No stateHint for '${item.key}', leaving undefined (will use transforms fallback).`, 'WARN', 'STATE_HINT');
    }
  }

  // Mutate item in place so downstream code uses normalized stateHint
  item.stateHint = hint;

  return item;
}

/** What one main meal and one snack should come to. Three meals share the day equally, and snacks are smaller. */
function targetsPerMeal(targets, occasions) {
    const [main, snack] = occasions >= 5 ? [0.25, 0.125] : occasions === 4 ? [0.28, 0.16] : [1 / 3, 0];
    const part = (share) => Object.fromEntries(['calories', 'protein', 'fat', 'carbs'].map(kind => [kind, targets[kind] * share]));
    return { main: part(main), snack: part(snack) };
}

/** Asks for one day of meals and puts the answer in order. */
async function chooseMeals(day, { days, formData, targets, perMeal, models, log }) {
    const wanted = mealsFor(parseInt(formData.eatingOccasions, 10)).length;
    const usable = (answer) => tidyMeals(answer?.meals, gramsOf).slice(0, wanted);
    let short = null; // a day with a meal missing, better than none if that's all there is
    const answer = await askAI({
        models,
        payload: mealPlanPrompt({ day, days, formData, targets, perMeal }),
        task: 'mealPlan',
        label: `Meals for day ${day}`,
        log,
        ...MEALS_AI,
        check: (reply) => {
            const count = usable(reply).length;
            if (count === 0) throw new Error('no meals in the answer');
            if (count < wanted) { short = short || reply; throw new Error(`${count} of ${wanted} meals`); }
        },
    }).catch((error) => {
        if (short) return short;
        log(`Day ${day} couldn't be planned: ${error.message}`, 'CRITICAL', 'LLM');
        throw Object.assign(new Error(`The AI couldn't plan day ${day}. Please try again in a minute.`), { code: "PLAN_INVALID" });
    });

    const meals = usable(answer);
    meals.forEach(meal => meal.items.forEach(item => {
        normalizeStateHintForItem(item, log);
        item.normalizedKey = normalizeKey(item.key);
    }));
    return meals;
}

/** Every food in the plan once, with how much of it to buy. */
function listFoods(dayPlans, facts) {
    const foods = new Map();
    for (const { dayNumber, meals } of dayPlans) {
        for (const item of meals.flatMap(meal => meal.items)) {
            const { eaten, bought, measure } = weightsOf(item);
            const amount = facts.get(item.normalizedKey)?.state === 'cooked' ? eaten : bought;
            const food = foods.get(item.normalizedKey);
            if (food) {
                food.requested_total_g += amount;
                food.dayRefs.add(dayNumber);
            } else {
                foods.set(item.normalizedKey, {
                    originalIngredient: item.key,
                    normalizedKey: item.normalizedKey,
                    requested_total_g: amount,
                    requested_unit: measure, // 'g' or 'ml', shown next to the total in the app
                    stateHint: item.stateHint,
                    dayRefs: new Set([dayNumber]),
                });
            }
        }
    }
    return [...foods.values()].map(food => ({ ...food, dayRefs: [...food.dayRefs] }));
}

/** Finds one food, prices it and reads its label. The app hears about each step. */
async function shopForFood(food, { store, shop, before, table, log, sendEvent, giveUpAt }) {
    const key = food.normalizedKey;
    sendEvent('ingredient:searching', { key });
    let result;
    try {
        result = await findProduct(food, { store, log, shop, before, giveUpAt });
    } catch (error) {
        log(`Looking for "${food.originalIngredient}" failed: ${error.message}`, 'CRITICAL', 'MARKET_RUN', { stack: error.stack?.substring(0, 300) });
        result = { ...food, source: 'error', error: error.message, allProducts: [], currentSelectionURL: NOT_FOUND_URL };
    }
    const product = result.allProducts.find(p => p.url === result.currentSelectionURL);
    sendEvent('ingredient:priced', {
        key,
        found: Boolean(product),
        price: product?.price ?? null,
        size: product?.size ?? null,
        pack_grams: product?.pack_grams ?? null,
        needed: food.totalGramsRequired
    });
    if (result._matchTrace) sendEvent('ingredient:match_trace', { key: food.originalIngredient, trace: result._matchTrace });

    let facts = table;
    if (product?.product_id && Date.now() < giveUpAt + LABELS_AFTER) {
        try {
            const label = await shop.label({ id: product.product_id, size: product.size }), read = readFacts(label, table, product.name);
            product.label = labelForApp(label, table, product.name); // null for a product without one
            facts = read.facts || table;
            log(`[${food.originalIngredient}] ${read.facts ? 'Nutrition from the label' : `Nutrition from Cheffy's table (label: ${read.why})`}`, 'INFO', 'NUTRITION');
        } catch (error) {
            if (shop.open) log(`[${food.originalIngredient}] The label couldn't be read: ${error.message}`, 'WARN', 'NUTRITION');
        }
    }
    sendEvent('ingredient:label', { key, source: facts.source });
    return { result, product, facts };
}

/**
 * What the app shows and saves for a food. The searches and rules behind it are in the match trace.
 * @param {object} food - From listFoods, with the final amount
 * @param {object} table - Cheffy's own numbers for it, for products without a label
 */
function forApp({ result, product }, food, table, store) {
    const { originalIngredient, normalizedKey, stateHint, category, allProducts, currentSelectionURL, source, error } = result;
    return {
        originalIngredient, normalizedKey, dayRefs: food.dayRefs, stateHint, category,
        requested_unit: food.requested_unit, requested_total_g: food.requested_total_g, totalGramsRequired: food.requested_total_g,
        source, ...(error ? { error } : {}),
        allProducts, currentSelectionURL,
        price: product?.price || 0,
        url: product?.url || NOT_FOUND_URL,
        store,
        packSize: product?.size || 'N/A',
        unitPrice: product?.unit_price_per_100 || 0,
        productName: product?.name || originalIngredient,
        facts: table,
    };
}

function checkRecipe(answer) {
    validateChefRecipeShape(answer);
    if (!answer.instructions.every(step => typeof step === 'string')) throw new Error('steps that aren\'t text');
}

/** Gives a function that writes the recipe for a meal, and puts it on the meal. A meal without one still counts. */
function recipeWriter(total, { models, log, sendEvent, giveUpAt }) {
    const turn = inTurns(() => RECIPES_AT_ONCE);
    let done = 0;
    return (meal) => turn(async () => {
        let recipe = NO_RECIPE;
        if (Date.now() < giveUpAt) {
            recipe = await askAI({
                models, payload: recipePrompt(meal), task: 'chefRecipe', label: `Recipe for "${meal.name}"`, log, ...RECIPE_AI, check: checkRecipe,
            }).catch((error) => { log(`No recipe for "${meal.name}": ${error.message}`, 'CRITICAL', 'LLM_CHEF'); return NO_RECIPE; });
        } else log(`No time left for the recipe for "${meal.name}"`, 'WARN', 'LLM_CHEF');
        meal.description = recipe.description;
        meal.instructions = recipe.instructions;
        done += 1;
        sendEvent('recipe:written', { done, total });
    });
}

/** Rounded numbers, and items the way the app reads them. */
function finishDay({ dayNumber, meals, totals, validation }) {
    const round = (value) => Math.round(value || 0), weight = (value) => Math.round(value * 10) / 10;
    return {
        dayNumber,
        meals: meals.map(meal => ({
            ...meal,
            // food, amount, measure and bought are for adding up the nutrition: see web/src/helpers/nutrition.js
            items: meal.items.map((item) => {
                const { eaten, bought, measure } = weightsOf(item);
                return {
                    key: item.key, qty: item.qty_value, unit: item.qty_unit, stateHint: item.stateHint,
                    food: item.normalizedKey, amount: weight(eaten), measure, ...(bought !== eaten && { bought: weight(bought) }),
                };
            }),
            subtotal_kcal: round(meal.subtotal_kcal),
            subtotal_protein: round(meal.subtotal_protein),
            subtotal_fat: round(meal.subtotal_fat),
            subtotal_carbs: round(meal.subtotal_carbs),
        })),
        totals: Object.fromEntries(Object.entries(totals).map(([kind, value]) => [kind, round(value)])),
        validation,
    };
}

function summaryOf(dayPlans) {
    const total = (kind) => Math.round(dayPlans.reduce((sum, day) => sum + day.totals[kind], 0)), days = dayPlans.length;
    return {
        totalDays: days,
        totalCalories: total('calories'),
        totalProtein: total('protein'),
        totalFat: total('fat'),
        totalCarbs: total('carbs'),
        avgCaloriesPerDay: Math.round(total('calories') / days),
        avgProteinPerDay: Math.round(total('protein') / days),
    };
}

/** The model chosen in the app's settings, or the usual one, and another to back it up. */
function modelsFor(preferred, log) {
    if (!preferred || typeof preferred !== 'string') return [PRIMARY_MODEL, FALLBACK_MODEL];
    if (!Object.keys(SUPPORTED_MODELS).includes(preferred)) {
        log(`Ignoring unknown preferredModel: "${preferred}". Using default: ${PRIMARY_MODEL}`, 'WARN', 'MODEL_SELECT');
        return [PRIMARY_MODEL, FALLBACK_MODEL];
    }
    return [preferred, preferred === PRIMARY_MODEL ? FALLBACK_MODEL : PRIMARY_MODEL];
}

// ============================================================================
// HANDLER
// ============================================================================

module.exports = async (request, response) => {
    const startedAt = Date.now();
    const run_id = crypto.randomUUID();

    response.setHeader('Access-Control-Allow-Origin', '*');
    response.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
    response.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    if (request.method === 'OPTIONS') {
        response.status(200).end();
        return;
    }
    if (request.method !== 'POST') {
        response.setHeader('Allow', 'POST, OPTIONS');
        response.status(405).json({ message: `Method ${request.method} Not Allowed.`, code: "METHOD_NOT_ALLOWED" });
        return;
    }

    response.setHeader('Content-Type', 'text/event-stream');
    response.setHeader('Cache-Control', 'no-cache');
    response.setHeader('Connection', 'keep-alive');
    // The app finds a dropped plan again by its run ID, so it's sent twice: here, in case the stream is held back
    // at first, and as the first event
    response.setHeader('X-Cheffy-Run-Id', run_id);
    response.setHeader('Access-Control-Expose-Headers', 'X-Cheffy-Run-Id');

    const { log, logErrorAndClose, sendFinalDataAndClose, sendEvent } = createLogger(run_id, response);
    const record = keepRunRecord(run_id, log);
    record.running('start');
    sendEvent('plan:start', { run_id });

    // Closing the app doesn't stop the plan. It's picked up from the copy later.
    response.on('close', () => {
        if (response.writableEnded) return;
        console.log(`[SSE] Client disconnected for run ${run_id}. Pipeline will continue.`);
        record.detach();
    });

    const timings = {};
    const phase = async (name, description, work) => {
        const began = Date.now();
        sendEvent('phase:start', { name, description });
        record.running(name);
        const result = await work();
        timings[`${name}_ms`] = Date.now() - began;
        sendEvent('phase:end', { name, duration_ms: timings[`${name}_ms`] });
        return result;
    };

    try {
        const { formData, nutritionalTargets, preferredModel } = request.body || {};
        if (!formData || typeof formData !== 'object' || Object.keys(formData).length < 5) {
            throw new Error("Missing or invalid 'formData' in request body.");
        }
        const targets = Object.fromEntries(['calories', 'protein', 'fat', 'carbs'].map(kind => [kind, Number(nutritionalTargets?.[kind]) || 0]));
        if (!(targets.calories > 0)) {
            throw new Error("Missing or invalid 'nutritionalTargets' in request body.");
        }
        const { store } = formData;
        if (!store) throw new Error("'store' missing in formData.");

        const days = Math.min(7, Math.max(1, parseInt(formData.days, 10) || 7));
        const models = modelsFor(preferredModel, log);
        const perMeal = targetsPerMeal(targets, parseInt(formData.eatingOccasions, 10) || 3);
        log(`Planning ${days} days with ${models.join(', then ')}.`, 'INFO', 'SYSTEM');
        const shop = openShop(store, { log });
        const ready = shop?.start().catch(() => {}); // its categories are looked up while the meals are chosen

        // 1. Meals. The portions are only a first try, so that the shopping knows about how much is needed.
        const facts = new Map(), tables = new Map();
        const portions = (dayNumber, chosen, logs) => portionDay(dayNumber, chosen, { facts, targets, perMeal, log: logs });
        const chosenDays = await phase('meals', `Choosing meals for ${days === 1 ? '1 day' : `${days} days`}...`, () => Promise.all(
            Array.from({ length: days }, async (_, i) => {
                const chosen = await chooseMeals(i + 1, { days, formData, targets, perMeal, models, log });
                for (const { key, normalizedKey } of chosen.flatMap(meal => meal.items)) {
                    if (tables.has(normalizedKey)) continue;
                    tables.set(normalizedKey, await tableFacts(key));
                    facts.set(normalizedKey, tables.get(normalizedKey));
                }
                // Shown on the loading screen while the rest of the plan is made
                sendEvent('day:planned', {
                    day: i + 1,
                    meals: chosen.map(({ type, name, items }) => ({ type, name, items: items.map(item => ({ key: item.normalizedKey, name: item.key })) }))
                });
                return { dayNumber: i + 1, chosen, meals: portions(i + 1, chosen, () => {}).meals };
            })
        ));

        // 2 to 4. Shopping. A day gets its portions and recipes once all its foods are in.
        const foods = listFoods(chosenDays, facts);
        sendEvent('shopping:list', { items: foods.map(({ normalizedKey, originalIngredient }) => ({ key: normalizedKey, name: originalIngredient })) });
        const writeRecipe = recipeWriter(chosenDays.reduce((sum, { meals }) => sum + meals.length, 0), { models, log, sendEvent, giveUpAt: startedAt + LAST_RECIPE_AT });
        const recipes = [], bought = new Map();
        const dayPlans = await phase('market', `Finding ${foods.length} foods at ${store}...`, async () => {
            await ready;
            const giveUpAt = Math.min(startedAt + LATEST_SEARCH_AT, Math.max(startedAt + LAST_SEARCH_AT, Date.now() + SHOPPING_TIME));
            const turn = inTurns(() => (shop?.open ? FOODS_AT_ONCE : SEARCHES_AT_ONCE)), before = { failures: 0 };
            for (const food of addSearchTerms(foods, store)) {
                bought.set(food.normalizedKey, turn(async () => {
                    const found = await shopForFood(food, { store, shop, before, table: tables.get(food.normalizedKey), log, sendEvent, giveUpAt });
                    facts.set(food.normalizedKey, found.facts);
                    return found;
                }));
            }
            const plans = await Promise.all(chosenDays.map(async ({ dayNumber, chosen }) => {
                await Promise.all(chosen.flatMap(meal => meal.items).map(item => bought.get(item.normalizedKey)));
                const day = portions(dayNumber, chosen, log);
                recipes.push(...day.meals.map(writeRecipe));
                return day;
            }));
            await shop?.leave();
            return plans;
        });
        await phase('writer', 'Writing the last recipes...', () => Promise.all(recipes));

        // 5. The plan
        const finalFoods = listFoods(dayPlans, facts);
        const ingredients = await Promise.all(finalFoods.map(async (food) => forApp(await bought.get(food.normalizedKey), food, tables.get(food.normalizedKey), store)));
        const plan = await phase('finalize', 'Putting your plan together...', async () => ({
            message: `Successfully generated full ${days}-day plan.`,
            mealPlan: dayPlans.map(finishDay),
            results: Object.fromEntries(ingredients.map(item => [item.normalizedKey, item])),
            uniqueIngredients: ingredients.map(({ allProducts, facts: numbers, ...item }) => item), // the list itself. The products are in results.
            macroDebug: { days: dayPlans.map(day => day.debug), summary: summaryOf(dayPlans) }
        }));

        log('Plan Generation Telemetry:', 'INFO', 'SYSTEM', {
            plan_total_ms: Date.now() - startedAt,
            ...timings,
            total_items: foods.length,
            items_found: ingredients.filter(item => item.source === 'discovery').length,
            labels_used: [...facts.values()].filter(({ source }) => source === 'label').length,
            ...(shop && { api_calls: shop.used, api_calls_left: shop.calls?.left ?? null, api_problem: shop.problem?.message ?? null })
        });
        await record.finish('complete', fitForStorage(plan, log));
        sendFinalDataAndClose(plan);
    } catch (error) {
        log(`CRITICAL Orchestrator ERROR: ${error.message}`, 'CRITICAL', 'SYSTEM', { stack: error.stack?.substring(0, 500) });
        const code = error.code === "PLAN_INVALID" ? error.code : "SERVER_FAULT_PLAN";
        await record.finish('failed', { error: error.message, code });
        logErrorAndClose(error.message, code);
    } finally {
        if (!response.writableEnded) {
            try { response.end(); } catch { /* the app is gone */ }
        }
    }
};

module.exports.getRunStatus = getRunStatus;
