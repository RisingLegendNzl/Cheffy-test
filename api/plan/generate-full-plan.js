// --- Cheffy API: /api/plan/generate-full-plan.js ---
// Makes a meal plan and streams its progress to the app.
//
// 1. An AI writes one shopping list for all days, more than is needed, and names the dishes (utils/plan-prompts.js,
//    utils/ask-ai.js). Every food on it is looked for in its part of the shop (utils/find-product.js), and with what they cost
//    today, code keeps the ones that reach the calories and macros for what the budget is for (utils/plan-shop.js).
// 2. Each day gets its part of the shop, and an AI makes that day's meals from it, all days at once. Meanwhile the larger
//    budgets get better products where an AI says that's worth the money (utils/swaps.js), and the nutrition labels are read.
// 3. Code sets the portions of all days to their calories, protein, fat and carbs, and keeps the packs in mind
//    (utils/fit-week.js). It goes by the numbers on the labels, or Cheffy's own where there are none (utils/nutrition-facts.js).
// 4. An AI writes the recipes, with the final amounts.
// 5. The plan goes to the app. Then a copy is put away for an hour, for when the connection dropped (api/plan/status.js).

const crypto = require('crypto');
const { createClient } = require('@vercel/kv');

const { validateChefRecipeShape, PRIMARY_MODEL, FALLBACK_MODEL, SUPPORTED_MODELS } = require('../../utils/llm-provider.js');
const { askAI } = require('../../utils/ask-ai');
const { budgetFor, shopSizeFor } = require('../../utils/budget');
const { weekPrompt, swapPrompt, mealPlanPrompt, recipePrompt, mealsFor } = require('../../utils/plan-prompts');
const { tidyWeek, withStaples, matcherFor } = require('../../utils/week-list');
const { fillShop, foodsPerDay, stepsWith, stepFor, whyNot } = require('../../utils/plan-shop');
const { needsIn, notAllowed, checkProduct } = require('../../utils/food-needs');
const { notInIt, plainName, recipeProblems } = require('../../utils/dish-check');
const { waterIn, withoutWashedMeat } = require('../../utils/recipe-steps');
const { offersFor, chosenSwaps } = require('../../utils/swaps');
const { fitWeek, billFor, goesWith } = require('../../utils/fit-week');
const { notListed, askedButNot } = require('../../utils/asked-for');
const { tidyMeals } = require('../../utils/tidy-meals');
const { gramsOf } = require('../../utils/portion-day');
const { chooseFrom, NOT_FOUND_URL } = require('../../utils/find-product');
const { inTurns } = require('../../utils/in-turns');
const { openShop } = require('../../utils/shop');
const { productIdIn } = require('../../utils/shop-api');
const { weightsOf } = require('../../utils/nutrition-facts');
const { factsFor } = require('../../utils/product-facts');
const { eggWeight } = require('../../utils/pack-weight');
const { parseSize } = require('../../utils/product-checker');
const { termsFor } = require('../../utils/search-terms');

// ============================================================================
// SETTINGS
// ============================================================================

// Vercel stops a run after 300 seconds, plan or no plan. Nothing new starts late in a run, so it always gets to finish:
// a food not looked for by then isn't on the list, and a meal without a recipe says so.
const SECOND = 1000;
const SHOPPING_TIME = 45 * SECOND, LAST_SEARCH_AT = 120 * SECOND; // from when the list is there, and from the start
const LAST_LABEL_AT = 200 * SECOND;
const LAST_RECIPE_AT = 215 * SECOND;

const LIST_AI = { timeoutMs: 70 * SECOND, backupAfterMs: 25 * SECOND };
const SWAPS_AI = { timeoutMs: 30 * SECOND, backupAfterMs: 12 * SECOND };
const MEALS_AI = { timeoutMs: 75 * SECOND, backupAfterMs: 25 * SECOND };
const RECIPE_AI = { timeoutMs: 40 * SECOND, backupAfterMs: 12 * SECOND };

const RECIPES_AT_ONCE = 20;
const ENOUGH_FOODS = 0.6;     // of the ones asked for, for a list to be used
const MOST_MADE_UP = 0.25;    // of a day's items that aren't in the shop, for its meals to be used
const ROOM_FOR_BETTER = 1.5;  // dollars that have to be left before better products are looked at

const NO_RECIPE = {
    description: "Meal description could not be generated.",
    instructions: ["Cooking instructions could not be generated for this meal. Please rely on standard cooking methods for the ingredients listed."]
};

// --- Vercel KV Client ---
const kv = createClient({
    url: process.env.UPSTASH_REDIS_REST_URL,
    token: process.env.UPSTASH_REDIS_REST_TOKEN,
});

// Whether it answers shows when it's used, and nothing waits for it long. A check when this file loads gave false alarms.
const kvReady = Boolean(process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN);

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

    // Vercel keeps 256 entries of a run, and a week's plan has more lines than that. So what's said within a second goes out
    // as one.
    let lines = [], timer = null;
    const flush = () => {
        clearTimeout(timer);
        timer = null;
        if (lines.length > 0) console.log(lines.join('\n'));
        lines = [];
    };
    const print = (line) => {
        lines.push(line);
        timer = timer || setTimeout(flush, SECOND);
    };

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
             const time = new Date(logEntry.timestamp).toLocaleTimeString('en-AU', { hour12: false, timeZone: 'Australia/Brisbane' }) + logEntry.timestamp.slice(19, 23); // with the ms
             print(`${time} [${logEntry.level}] [${logEntry.tag}] ${logEntry.message}`);
             // Only log data blobs for non-debug or high-severity levels
             if (data && (level !== 'DEBUG' || ['ERROR', 'CRITICAL', 'WARN'].includes(level))) {
                 try {
                     // Truncate long strings within data for console logging
                     const truncatedData = JSON.stringify(data, (k, v) => typeof v === 'string' && v.length > 150 ? v.substring(0, 150) + '...' : v);
                     print(`  Data: ${truncatedData.length > 2000 ? truncatedData.substring(0, 2000) + '...' : truncatedData}`);
                 } catch { print("  Data: [Serialization Error]"); }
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

    // The last event is one of these two. The stream is closed after it, once the run's copy is put away.
    /**
     * Logs a critical error and sends it as an 'error' event.
     * @param {string} errorMessage - The final error message.
     * @param {string} [errorCode="SERVER_FAULT_PLAN"] - A machine-readable error code.
     */
    const sendError = (errorMessage, errorCode = "SERVER_FAULT_PLAN") => {
        log(errorMessage, 'CRITICAL', 'SYSTEM');
        writeSseEvent('error', {
            code: errorCode,
            message: errorMessage
        });
    };
    
    /**
     * Sends the plan as the 'plan:complete' event.
     * @param {object} data - The final plan data payload.
     */
    const sendFinalData = (data) => {
        log(`Generation complete, sending final payload.`, 'INFO', 'SYSTEM');
        writeSseEvent('plan:complete', data);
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
    return { log, flush, getLogs: () => logs, sendError, sendFinalData, sendEvent };
}
// --- End Logger ---


// ============================================================================
// STEPS
// ============================================================================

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

const failed = (message) => Object.assign(new Error(message), { code: "PLAN_INVALID" });

/** Asks for the dishes and the shopping list for all days together, and puts the answer in order. */
async function writeList({ days, formData, targets, size, limits, models, log }) {
    const meals = mealsFor(parseInt(formData.eatingOccasions, 10)).length, tidy = (answer) => tidyWeek(answer, { days, meals, pantry: formData.pantry, cuisine: formData.cuisine, limits });
    let short = null; // a list that's too short, better than none if that's all there is
    const answer = await askAI({
        models, payload: weekPrompt({ days, formData, targets }), task: 'mealPlan', label: 'Shopping list', log, ...LIST_AI,
        check: (reply) => {
            const { foods } = tidy(reply), asked = notListed(foods, formData.cuisine, limits), missing = ['protein', 'carbs', 'veg'].filter(role => !foods.some(food => food.role === role));
            if (foods.length === 0) throw new Error('no foods in the answer');
            if (foods.length < ENOUGH_FOODS * size.wished || missing.length > 0) { short = short || reply; throw new Error(`${foods.length} of ${size.wished} foods${missing.length > 0 ? `, and nothing for ${missing.join(' or ')}` : ''}`); }
            if (asked.length > 0) { short = reply; throw new Error(`they asked for ${asked.join(', ')}, and that's not on the list`); }
        },
    }).catch((error) => {
        if (short) return short;
        log(`The shopping list couldn't be written: ${error.message}`, 'CRITICAL', 'LLM');
        throw failed("The AI couldn't write the shopping list. Please try again in a minute.");
    });
    return withStaples(tidy(answer), { days, pantry: formData.pantry, limits });
}

/** A meal with only what's in the shop, each food once. Counts the items in all, and the ones the AI made up. */
function fromShop(meal, findFood, count) {
    const items = [];
    for (const item of meal.items) {
        const food = findFood(item.key), same = food && items.find(one => one.normalizedKey === food.normalizedKey && one.qty_unit === item.qty_unit && one.stateHint === item.stateHint);
        count.all += 1;
        if (!food) { count.madeUp += 1; count.names.push(item.key); }
        else if (same) same.qty_value += item.qty_value;
        else items.push({ ...item, normalizedKey: food.normalizedKey });
    }
    return { ...meal, items };
}

/** Puts a food they asked for in a meal, for when both models forgot it: in the last main meal it goes with. */
function putIn(meals, { key: normalizedKey, name, amount, unit }) {
    const main = meals.filter(({ type }) => !/snack/i.test(type)), isEgg = /\beggs?\b(?! (?:whites?|yolks?|noodles?))/i.test(name);
    const meal = main.filter(({ type }) => !/breakfast/i.test(type) && goesWith(name, type)).at(-1) || main.find(({ type }) => goesWith(name, type)) || meals.at(-1);
    meal.items.unshift({ key: name, normalizedKey, qty_value: isEgg ? Math.max(1, Math.round(amount / 50)) : Math.round(amount), qty_unit: isEgg ? 'egg' : unit });
}

/**
 * Asks for one day of meals and puts the answer in order.
 * @param {object[]} options.foods - The day's part of the shop, from foodsPerDay(). findFood: from matcherFor(), for all of the shop
 * @param {string[]} options.dishes - What the menu has for the day
 */
async function chooseMeals(day, { days, formData, targets, perMeal, foods, findFood, dishes, models, log }) {
    const wanted = mealsFor(parseInt(formData.eatingOccasions, 10)).length;
    const usable = (answer) => {
        const count = { all: 0, madeUp: 0, names: [] };
        const meals = tidyMeals(answer?.meals, gramsOf).slice(0, wanted).map(meal => fromShop(meal, findFood, count)).filter(({ items }) => items.length > 0);
        return { meals, ...count, forgotten: foods.filter(food => food.asked && !meals.some(({ items }) => items.some(item => item.normalizedKey === food.key))) };
    };
    let short = null; // a day with a meal missing, better than none if that's all there is
    const answer = await askAI({
        models,
        payload: mealPlanPrompt({ day, days, formData, targets, perMeal, foods: foods.map(({ name, ...food }) => ({ ...food, key: name })), dishes }),
        task: 'mealPlan',
        label: `Meals for day ${day}`,
        log,
        ...MEALS_AI,
        check: (reply) => {
            const { meals, all, madeUp, forgotten } = usable(reply);
            if (meals.length === 0) throw new Error('no meals in the answer');
            if (meals.length < wanted || madeUp > MOST_MADE_UP * all) { short = short || reply; throw new Error(`${meals.length} of ${wanted} meals, with ${madeUp} of ${all} foods that aren't in the shop`); }
            if (forgotten.length > 0) { short = reply; throw new Error(`they asked for ${forgotten.map(({ name }) => name).join(', ')}, and no meal has it`); }
        },
    }).catch((error) => {
        if (short) return short;
        log(`Day ${day} couldn't be planned: ${error.message}`, 'CRITICAL', 'LLM');
        throw failed(`The AI couldn't plan day ${day}. Please try again in a minute.`);
    });

    const { meals, names, forgotten } = usable(answer);
    forgotten.forEach(food => putIn(meals, food));
    if (names.length > 0) log(`Day ${day}: left out what isn't in the shop: ${names.join(', ')}`, 'WARN', 'LLM');
    meals.forEach(meal => meal.items.forEach(item => normalizeStateHintForItem(item, log)));
    return meals;
}

/** Better products for some of the foods, where the AI says that's worth it and there's money for it. */
async function findBetter(foods, { room, formData, models, log }) {
    const offers = offersFor(foods);
    if (room < ROOM_FOR_BETTER || offers.length === 0) return [];
    const answer = await askAI({
        models, payload: swapPrompt({ formData, room, foods: offers }), task: 'mealPlan', label: 'Better products', log, ...SWAPS_AI,
        check: (reply) => { if (!Array.isArray(reply?.swaps)) throw new Error('no swaps in the answer'); },
    }).catch((error) => { log(`The cheapest products stay: ${error.message}`, 'WARN', 'LLM'); return null; });
    return chosenSwaps(answer, offers, room);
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
                    normalizedKey: item.normalizedKey,
                    requested_total_g: amount,
                    requested_unit: measure, // 'g' or 'ml', shown next to the total in the app
                    dayRefs: new Set([dayNumber]),
                });
            }
        }
    }
    return [...foods.values()].map(food => ({ ...food, dayRefs: [...food.dayRefs] }));
}

/** The number a shop has for a product, which its label is asked for with. The searches of before only have it in the link. */
const idAt = (store, shop, product) => product && (product.product_id || (shop && productIdIn(store, product.url)));

/**
 * Puts a food from the shop on the list and reads its label.
 * @param {object} food - From fillShop() in utils/plan-shop.js
 * @param {() => boolean} options.isOver - True once there's no time left for labels
 * @param {object} options.limits - What they can't have, from needsIn() in utils/food-needs.js
 */
async function buyFood(food, { store, shop, log, sendEvent, isOver, limits }) {
    const { key, name, found, search, product, table, atHome, amount, unit, usual, days, error } = food;
    const about = { originalIngredient: name, normalizedKey: key, category: search?.category || termsFor(name).category, stateHint: table.state === 'dry' ? 'dry' : 'as_pack' };
    let result = { ...about, allProducts: [], currentSelectionURL: NOT_FOUND_URL, source: atHome ? 'home' : error ? 'error' : 'failed', ...(error && { error }) };
    if (found) result = chooseFrom(found, { ...search, requested_total_g: amount, requested_unit: unit, totalGramsRequired: amount }, { store, log, pick: product });
    if (result._matchTrace) sendEvent('ingredient:match_trace', { key: name, trace: result._matchTrace });

    const { facts, label, missed } = await factsFor(product, { food: name, id: idAt(store, shop, product), table, shop, day: days[0], isOver, log });
    if (label !== undefined) product.label = label; // null for a product without one
    const { traces } = checkProduct({}, label, limits);
    if (traces.length > 0) product.traces = traces; // of what they're allergic to: ['peanuts']
    sendEvent('ingredient:label', { key, source: facts.source });
    return {
        result, product, facts, missed,
        eggGrams: product && eggWeight(product, product.pack_grams || parseSize(product.size)?.value),
        ...(atHome && { atHome }),
        ...(!product && !atHome && usual && { estimate: usual }), // what it usually costs, for the app to say so
    };
}

/**
 * What the app shows and saves for a food. The searches and rules behind it are in the match trace.
 * @param {object} food - From listFoods, with the final amount
 * @param {object} table - Cheffy's own numbers for it, for products without a label
 */
function forApp({ result, product, missed, eggGrams, atHome, estimate }, food, table, store) {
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
        ...(eggGrams && { eggGrams }), // what one of the eggs weighs that the plan goes by
        ...(missed && { labelMissed: true }), // the app says so, and can still read it: see web/src/components/MissingLabels.jsx
        ...(atHome && { atHome }), // nothing to buy
        ...(estimate && { estimate }), // { price, size, pack_grams }: what it usually costs, when the shop didn't say
    };
}

function checkRecipe(answer) {
    validateChefRecipeShape(answer);
    if (!answer.instructions.every(step => typeof step === 'string')) throw new Error('steps that aren\'t text');
}

/** Gives a function that writes the recipe for a meal, and puts it on the meal. A meal without one still counts. */
function recipeWriter(total, { formData, limits, models, log, sendEvent, giveUpAt }) {
    const turn = inTurns(RECIPES_AT_ONCE);
    /** What a recipe adds that they can't have. One that does is never used, not even as the best there is. */
    const offLimits = ({ name, description, instructions }, meal) => {
        const text = [name, description, ...instructions].join(' ');
        return [...notInIt(text, meal.items, { isSteps: true }).filter(word => notAllowed(word, limits)), ...limits.avoid.filter(({ pattern }) => pattern.test(text)).map(({ said }) => said)];
    };
    let done = 0;
    return (meal) => turn(async () => {
        const missing = notInIt(meal.name, meal.items);
        let recipe = NO_RECIPE, best = null; // the one with the fewest problems, better than none if that's all there is
        if (Date.now() < giveUpAt) {
            recipe = await askAI({
                models, payload: recipePrompt(meal, missing, formData), task: 'chefRecipe', label: `Recipe for "${meal.name}"`, log, ...RECIPE_AI,
                check: (answer) => {
                    checkRecipe(answer);
                    const banned = limits.any ? offLimits(answer, meal) : [];
                    if (banned.length > 0) throw new Error(`it has ${banned.join(', ')}, which they can't have`);
                    const problems = recipeProblems(missing.length > 0 ? answer : { ...answer, name: meal.name }, meal);
                    if (problems.length === 0) return;
                    if (!best || problems.length < best.problems.length) best = { answer, problems };
                    throw new Error(problems.join('; '));
                },
            }).catch((error) => {
                if (best) { log(`The recipe for "${meal.name}" is used as it is: ${best.problems.join('; ')}`, 'WARN', 'LLM_CHEF'); return best.answer; }
                log(`No recipe for "${meal.name}": ${error.message}`, 'CRITICAL', 'LLM_CHEF');
                return NO_RECIPE;
            });
        } else log(`No time left for the recipe for "${meal.name}"`, 'WARN', 'LLM_CHEF');
        if (missing.length > 0) {
            const name = typeof recipe.name === 'string' ? recipe.name.trim() : '', next = name && notInIt(name, meal.items).length === 0 ? name : plainName(meal.items);
            log(`"${meal.name}" has no ${missing.join(' or ')}, so it's called "${next}"`, 'INFO', 'LLM_CHEF');
            meal.name = next;
        }
        meal.description = recipe.description;
        meal.instructions = withoutWashedMeat(recipe.instructions); // when both models said to, it still isn't
        const water = waterIn(recipe);
        if (water > 0) meal.water = water; // in ml. It's in the recipe, but nobody shops for it.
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
                    ...(item.unitGrams && { each: item.unitGrams }), // eggs from another carton weigh something else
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

    const { log, flush, sendError, sendFinalData, sendEvent } = createLogger(run_id, response);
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

    let shop = null, giveUpAt = startedAt + LAST_SEARCH_AT; // no new searches after this. Set again once there's a list.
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
        const limits = needsIn(formData); // what they can't have
        const budget = budgetFor(formData.costPriority, days), size = shopSizeFor(formData.costPriority, { variety: formData.mealVariety, days });
        log(`Planning ${days} days on the ${budget.tier} budget ($${budget.from} to $${budget.to}) with ${models.join(', then ')}. Run ${run_id}`, 'INFO', 'SYSTEM');

        // The shop's categories are looked up while the list is written
        const isLate = () => Date.now() > giveUpAt, isOver = () => Date.now() > startedAt + LAST_LABEL_AT;
        shop = openShop(store, { log, isOver });
        const ready = shop?.start().catch(() => {});

        // 1. One shop for all days
        const { menu, filled } = await phase('market', `Writing your shopping list for ${store}...`, async () => {
            const { menu: dishes, foods: listed } = await writeList({ days, formData, targets, size, limits, models, log });
            giveUpAt = Math.min(startedAt + LAST_SEARCH_AT, Date.now() + SHOPPING_TIME);
            return { menu: dishes, filled: await fillShop({ listed, days, size, targets, mealKcal: perMeal.main.calories, store, shop, ready, isLate, log, sendEvent, limits }) };
        });

        // 2 and 3. Meals from it, better products where there's money for them, and the portions
        const foods = new Map(filled.foods.map(food => [food.key, food])), facts = new Map(filled.foods.map(({ key, table }) => [key, table])), bought = new Map();
        const buy = async (food) => {
            const buying = buyFood(food, { store, shop, log, sendEvent, isOver, limits });
            bought.set(food.key, buying);
            facts.set(food.key, (await buying).facts);
        };
        const { dayPlans, better, cost } = await phase('meals', `Choosing meals for ${days === 1 ? '1 day' : `${days} days`}...`, async () => {
            const parts = foodsPerDay(filled.foods, { days, targets }), findFood = matcherFor(filled.foods.map(food => ({ ...food, normalizedKey: food.key, key: food.name })));
            const shopping = (async () => {
                const found = await findBetter(filled.foods, { room: size.top - filled.cost, formData, models, log });
                const answers = await Promise.all(found.map(({ key, product }) => limits.any && whyNot(product, foods.get(key), { limits, store, shop, isLate: isOver, log }))), swaps = found.filter((_, i) => !answers[i]);
                for (const { key, product } of swaps) { const food = foods.get(key); Object.assign(food, { product, steps: stepsWith(product, food) }); }
                await Promise.all(filled.foods.map(buy));
                return swaps;
            })();
            const chosenDays = await Promise.all(parts.map(async (part, i) => {
                const chosen = await chooseMeals(i + 1, { days, formData, targets, perMeal, foods: part, findFood, dishes: menu[i], models, log });
                // Shown on the loading screen while the rest of the plan is made
                sendEvent('day:planned', {
                    day: i + 1,
                    meals: chosen.map(({ type, name, items }) => ({ type, name, items: items.map(item => ({ key: item.normalizedKey, name: item.key })) }))
                });
                return { dayNumber: i + 1, chosen };
            }));
            const swaps = await shopping;

            const fit = async () => {
                for (const item of chosenDays.flatMap(({ chosen }) => chosen).flatMap(meal => meal.items)) {
                    const { eggGrams } = await bought.get(item.normalizedKey);
                    if (eggGrams && /\begg/i.test(item.qty_unit)) item.unitGrams = eggGrams;
                }
                const inShop = new Map(await Promise.all([...foods].map(async ([key, { name, role, unit, steps, amount }]) => [key, {
                    key: name, role, unit, steps, there: stepFor(steps, amount).upTo, eggGrams: (await bought.get(key)).eggGrams,
                }])));
                const plans = fitWeek({ days: chosenDays, facts, targets, perMeal, foods: inShop, log });
                return { plans, bill: billFor(plans, { facts, foods: inShop }) };
            };
            let { plans, bill } = await fit();
            // Better products are the first to go when the meals took more than was planned
            while (bill > budget.to && swaps.length > 0) {
                const { key, instead } = swaps.pop(), food = foods.get(key);
                log(`$${bill.toFixed(2)} is over the budget, so "${food.name}" goes back to "${instead.name}"`, 'INFO', 'BUDGET');
                Object.assign(food, { product: instead, steps: stepsWith(instead, food) });
                await buy(food);
                ({ plans, bill } = await fit());
            }
            log(`The packs come to about $${bill.toFixed(2)} on the ${budget.tier} budget of $${budget.from} to $${budget.to}`, 'INFO', 'BUDGET');
            await shop?.leave();
            return { dayPlans: plans, better: swaps, cost: bill };
        });

        // 4. Recipes
        const writeRecipe = recipeWriter(dayPlans.reduce((sum, { meals }) => sum + meals.length, 0), { formData, limits, models, log, sendEvent, giveUpAt: startedAt + LAST_RECIPE_AT });
        await phase('writer', 'Writing the recipes...', () => Promise.all(dayPlans.flatMap(({ meals }) => meals.map(writeRecipe))));

        // 5. The plan
        const finalFoods = listFoods(dayPlans, facts), used = new Set(finalFoods.map(({ normalizedKey }) => normalizedKey));
        const ingredients = await Promise.all(finalFoods.map(async (food) => forApp(await bought.get(food.normalizedKey), food, foods.get(food.normalizedKey).table, store)));
        const plan = await phase('finalize', 'Putting your plan together...', async () => ({
            message: `Successfully generated full ${days}-day plan.`,
            mealPlan: dayPlans.map(finishDay),
            results: Object.fromEntries(ingredients.map(item => [item.normalizedKey, item])),
            uniqueIngredients: ingredients.map(({ allProducts, facts: numbers, ...item }) => item), // the list itself. The products are in results.
            // What the app's budget summary can't work out from the plan itself: see web/src/helpers/budget.js
            budget: {
                ...budget, targets,
                needed: filled.needed && Math.min(filled.needed, cost), // the least the calories and macros take, in dollars. Null when these foods can't reach them.
                better: better.filter(({ key }) => used.has(key)).map(({ name, product, instead, extra, why }) => ({ food: name, product: product.name, instead: instead.name, extra, why })),
                leftOut: filled.leftOut, notThere: filled.notThere, asked: filled.asked, noNumbers: filled.noNumbers,
            },
            // What the plan kept to besides the numbers. notUsed: foods they asked for and can't have. unsure: foods without a product
            // that's sure to be fine.
            about: {
                needs: limits.any ? {
                    diet: limits.diet, allergies: limits.allergies, avoid: limits.avoid.map(({ said }) => said), without: limits.kinds.map(({ id }) => id),
                    notUsed: askedButNot(formData.cuisine, finalFoods.map(({ normalizedKey }) => ({ key: foods.get(normalizedKey).name })), limits), unsure: filled.unsure,
                } : null,
            },
            macroDebug: { days: dayPlans.map(day => day.debug), summary: summaryOf(dayPlans) }
        }));

        log('Plan Generation Telemetry:', 'INFO', 'SYSTEM', {
            plan_total_ms: Date.now() - startedAt,
            ...timings,
            total_items: ingredients.length,
            items_found: ingredients.filter(item => item.source === 'discovery').length,
            labels_missed: ingredients.filter(item => item.labelMissed).map(item => item.originalIngredient),
            labels_used: [...facts.values()].filter(({ source }) => source === 'label').length,
            ...(shop && { api_calls: shop.used, api_calls_left: shop.calls?.left ?? null, api_problem: shop.problem?.message ?? null, api_ms: shop.times })
        });
        sendFinalData(plan);
        await record.finish('complete', fitForStorage(plan, log));
    } catch (error) {
        log(`CRITICAL Orchestrator ERROR: ${error.message}`, 'CRITICAL', 'SYSTEM', { stack: error.stack?.substring(0, 500) });
        const code = error.code === "PLAN_INVALID" ? error.code : "SERVER_FAULT_PLAN";
        giveUpAt = 0; // there's nothing more to look for
        sendError(error.message, code);
        await Promise.all([record.finish('failed', { error: error.message, code }), shop?.leave()]);
    } finally {
        flush(); // Vercel may stop everything once the response has ended
        if (!response.writableEnded) {
            try { response.end(); } catch { /* the app is gone */ }
        }
    }
};

module.exports.getRunStatus = getRunStatus;
