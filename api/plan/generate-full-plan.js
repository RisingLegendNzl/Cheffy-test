// --- Cheffy API: /api/plan/generate-full-plan.js ---
// Makes a meal plan and streams its progress to the app.
//
// 1. An AI writes whole dishes to choose from (utils/write-menu.js). What's in them is looked up at the shop while it's still writing
//    (utils/basket.js), and with what that costs today, code chooses the menu that's worth the most for the budget (utils/plan-menu.js).
// 2. The nutrition labels are read. Meanwhile the larger budgets get better products where an AI says that's worth the money
//    (utils/swaps.js).
// 3. Code sets the portions of all days to their calories, protein, fat and carbs, and keeps the packs in mind
//    (utils/make-meals.js, utils/fit-week.js). It goes by the numbers on the labels, or Cheffy's own where there are none
//    (utils/nutrition-facts.js).
// 4. An AI writes the recipes, all at once, with the final amounts.
// 5. The plan goes to the app. Then a copy is put away for an hour, for when the connection dropped (api/plan/status.js).
//
// There are only two moments that somebody waits for an AI: for the dishes and for the recipes. The rest is code and the shop.

const crypto = require('crypto');
const { createClient } = require('@vercel/kv');

const { modelsFor } = require('../../utils/llm-provider.js');
const { thinkingIn, limitsFor } = require('../../utils/thinking');
const { askAI } = require('../../utils/ask-ai');
const { budgetFor, menuSizeFor } = require('../../utils/budget');
const { ideasFor, swapPrompt, mealsFor } = require('../../utils/plan-prompts');
const { levelsIn } = require('../../utils/complexity');
const { recentIn } = require('../../utils/flavour-styles');
const { planMenu } = require('../../utils/plan-menu');
const { mealsFrom } = require('../../utils/make-meals');
const { whyNot } = require('../../utils/basket');
const { priceSteps, stepFor } = require('../../utils/price-steps');
const { plateFor } = require('../../utils/fit-portions');
const { needsIn } = require('../../utils/food-needs');
const { focusIn } = require('../../utils/focus');
const { recipeWriter } = require('../../utils/recipe-writer');
const { offersFor, chosenSwaps } = require('../../utils/swaps');
const { fitWeek, billFor } = require('../../utils/fit-week');
const { askedButNot } = require('../../utils/asked-for');
const { buyFood, forApp } = require('../../utils/buy-food');
const { openShop } = require('../../utils/shop');
const { weightsOf, itemForApp } = require('../../utils/nutrition-facts');

// ============================================================================
// SETTINGS
// ============================================================================

// Vercel stops a run after 300 seconds, plan or no plan. Nothing new starts late in a run, so it always gets to finish:
// a food not looked for by then isn't on the menu, and a meal without a recipe says so. How late goes by how hard the AI
// thinks: limitsFor() in utils/thinking.js.
const SECOND = 1000;

const SWAPS_AI = { task: 'mealPlan', timeoutMs: 15 * SECOND, backupAfterMs: 5 * SECOND };
const ROOM_FOR_BETTER = 1.5;  // dollars that have to be left before better products are looked at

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

const LIGHTER = 0.25; // of a dinner, which breakfast and lunch get

/** What one main meal and one snack should come to. Three meals share the day equally, and snacks are smaller. isLight: so is dinner */
function targetsPerMeal(targets, occasions, { isLight = false } = {}) {
    const [main, snack] = occasions >= 5 ? [0.25, 0.125] : occasions === 4 ? [0.28, 0.16] : [1 / 3, 0];
    const part = (share) => Object.fromEntries(['calories', 'protein', 'fat', 'carbs'].map(kind => [kind, targets[kind] * share]));
    return isLight ? { main: part(main * (1 + LIGHTER / 2)), snack: part(snack), dinner: part(main * (1 - LIGHTER)) } : { main: part(main), snack: part(snack) };
}

const failed = (message) => Object.assign(new Error(message), { code: "PLAN_INVALID" });

/** Better products for some of the foods, where the AI says that's worth it and there's money for it. offers: from offersFor() */
async function findBetter(offers, { room, formData, models, log }) {
    if (offers.length === 0) return [];
    const answer = await askAI({
        models, payload: swapPrompt({ formData, room, foods: offers }), label: 'Better products', log, ...SWAPS_AI,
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

/** Rounded numbers, and items the way the app reads them. */
function finishDay({ dayNumber, meals, totals, validation }) {
    const round = (value) => Math.round(value || 0);
    return {
        dayNumber,
        meals: meals.map(({ dish, ...meal }) => ({ // which dish it was is only for this run
            ...meal,
            items: meal.items.map(itemForApp),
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

// ============================================================================
// HANDLER
// ============================================================================

const serve = async (request, response) => {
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
    // Nothing may happen for a minute while the AI thinks, and a silent line gets cut on the way. The app reads over these.
    const awake = setInterval(() => { if (!response.writableEnded && !response.destroyed) { try { response.write(': still cooking\n\n'); } catch { /* the app is gone */ } } }, 15 * SECOND);
    awake.unref?.();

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

    let shop = null, giveUpAt = Infinity; // no new searches after this
    try {
        const { formData, nutritionalTargets, preferredModel, thinking: picked } = request.body || {};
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
        const models = modelsFor(preferredModel), thinking = thinkingIn(picked, models[0]), { searchMs, labelMs } = limitsFor(thinking);
        giveUpAt = startedAt + searchMs;
        const limits = needsIn(formData); // what they can't have
        const focus = focusIn(formData); // what the menu is about, if anything
        const levels = levelsIn(formData); // how involved each meal is
        const ideas = ideasFor({ days, formData, recent: recentIn(request.body.recent) }); // what makes this plan another one than the last
        const perMeal = targetsPerMeal(targets, parseInt(formData.eatingOccasions, 10) || 3, focus);
        const occasions = mealsFor(parseInt(formData.eatingOccasions, 10)), budget = budgetFor(formData.costPriority, days), { top } = menuSizeFor(formData.costPriority, { variety: formData.mealVariety, days, meals: occasions });
        log(`Planning ${days} days on the ${budget.tier} budget ($${budget.from} to $${budget.to}) with ${models.join(', then ')}, thinking ${thinking}. Run ${run_id}`, 'INFO', 'SYSTEM');
        log(`Breakfast ${levels.Breakfast}, lunch ${levels.Lunch}, dinner ${levels.Dinner}. Flavours: ${ideas.styles.map(({ name }) => name).join(', ')}`, 'INFO', 'FLAVOUR');

        const isOver = () => Date.now() > startedAt + labelMs;
        shop = openShop(store, { log, isOver, postcode: formData.postcode });
        const ready = shop?.start().catch(() => {}); // its categories

        // 1. A dish for every meal, and the foods for those
        const filled = await phase('market', `Thinking of dishes, and checking prices at ${store}...`, () => planMenu({
            days, formData, targets, perMeal, limits, focus, levels, ideas, models, thinking, store, shop, ready, isLate: () => Date.now() > giveUpAt, log, sendEvent,
        }).catch((error) => { throw /^no dishes/.test(error.message) ? failed("Cheffy couldn't put a menu together. Please try again in a minute.") : error; }));
        const kcalFor = (type) => (type === 'Snack' ? perMeal.snack : (type === 'Dinner' && perMeal.dinner) || perMeal.main).calories;
        const chosenDays = mealsFrom({ menu: filled.menu, foods: filled.foods, levels, kcalFor, log });
        // Shown on the loading screen while the rest of the plan is made
        for (const { dayNumber, chosen } of chosenDays) sendEvent('day:planned', { day: dayNumber, meals: chosen.map(({ type, name, items }) => ({ type, name, items: items.map(item => ({ key: item.normalizedKey, name: item.key })) })) });

        // 2 and 3. The labels, better products where there's money for them, and the portions
        const foods = new Map(filled.foods.map(food => [food.key, food])), facts = new Map(filled.foods.map(({ key, table }) => [key, table])), bought = new Map();
        const stepsWith = (product, { name, most }) => priceSteps([product], name, 2 * most);
        const buy = async (food) => {
            // What a pinch of paprika comes to doesn't matter, so its label isn't worth a call. It is when there could be something in it they can't have.
            const isPinch = food.role === 'flavour' && plateFor(food.name, perMeal.main.calories) === null && !limits.any;
            const buying = buyFood(food, { store, shop: isPinch ? null : shop, log, sendEvent, isOver, limits });
            bought.set(food.key, buying);
            facts.set(food.key, (await buying).facts);
        };
        const { dayPlans, better, cost } = await phase('meals', `Setting the portions for ${days === 1 ? '1 day' : `${days} days`}...`, async () => {
            const room = top - filled.cost, offers = room < ROOM_FOR_BETTER ? [] : offersFor(filled.foods), hasOffer = new Set(offers.map(({ key }) => key));
            const others = Promise.all(filled.foods.filter(({ key }) => !hasOffer.has(key)).map(buy)); // these are sure
            const found = await findBetter(offers, { room, formData, models, log });
            const answers = await Promise.all(found.map(({ key, product }) => limits.any && whyNot(product, foods.get(key), { limits, store, shop, isLate: isOver, log }))), swaps = found.filter((_, i) => !answers[i]);
            for (const { key, product } of swaps) { const food = foods.get(key); Object.assign(food, { product, steps: stepsWith(product, food) }); }
            await Promise.all([others, ...filled.foods.filter(({ key }) => hasOffer.has(key)).map(buy)]);

            const fit = async () => {
                for (const item of chosenDays.flatMap(({ chosen }) => chosen).flatMap(meal => meal.items)) {
                    const { eggGrams } = await bought.get(item.normalizedKey);
                    if (eggGrams && item.qty_unit === 'egg') item.unitGrams = eggGrams;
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
            return { dayPlans: plans, better: swaps, cost: bill };
        });
        const left = shop?.leave(); // what was found is saved while the recipes are written

        // 4. Recipes
        const meals = dayPlans.flatMap((day) => day.meals), writeRecipe = recipeWriter(meals.length, { formData, limits, models, thinking, log, sendEvent, startedAt });
        await phase('writer', 'Writing the recipes...', () => Promise.all([...meals.map(writeRecipe), left]));

        // 5. The plan
        const finalFoods = listFoods(dayPlans, facts), used = new Set(finalFoods.map(({ normalizedKey }) => normalizedKey));
        const ingredients = await Promise.all(finalFoods.map(async (food) => forApp(await bought.get(food.normalizedKey), food, foods.get(food.normalizedKey).table, store)));
        const inMeals = ({ instead }) => finalFoods.some(({ normalizedKey }) => foods.get(normalizedKey).name === instead);
        const plan = await phase('finalize', 'Putting your plan together...', async () => ({
            message: `Successfully generated full ${days}-day plan.`,
            mealPlan: dayPlans.map(finishDay),
            results: Object.fromEntries(ingredients.map(item => [item.normalizedKey, item])),
            uniqueIngredients: ingredients.map(({ allProducts, facts: numbers, ...item }) => item), // the list itself. The products are in results.
            // What the app's budget summary can't work out from the plan itself: see web/src/helpers/budget.js
            budget: {
                ...budget, targets,
                needed: filled.needed && Math.round(100 * Math.min(filled.needed, cost)) / 100, // the least the calories and macros take, in dollars. Null when these foods can't reach them.
                better: better.filter(({ key }) => used.has(key)).map(({ name, product, instead, extra, why }) => ({ food: name, product: product.name, instead: instead.name, extra, why })),
                asked: filled.wished, noNumbers: filled.noNumbers, standIns: filled.standIns.filter(inMeals), notThere: filled.notThere,
                ...(ingredients.some(({ noAnswer }) => noAnswer) && { shopProblem: shop?.problem?.kind || 'down' }), // why some prices are only the usual ones
            },
            // What the plan kept to besides the numbers. notUsed: foods they asked for and can't have. unsure: foods without a product
            // that's sure to be fine.
            about: {
                needs: limits.any ? {
                    diet: limits.diet, allergies: limits.allergies, avoid: limits.avoid.map(({ said }) => said), without: limits.kinds.map(({ id }) => id),
                    notUsed: askedButNot(formData.cuisine, finalFoods.map(({ normalizedKey }) => ({ key: foods.get(normalizedKey).name })), limits), unsure: filled.unsure,
                } : null,
                focus: focus.any ? { id: focus.id, parts: focus.parts } : null, // see web/src/helpers/focus.js
                styles: ideas.styles.map(({ id }) => id), // the next plan goes for other ones: see web/src/helpers/recentDishes.js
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
        clearInterval(awake);
        flush(); // Vercel may stop everything once the response has ended
        if (!response.writableEnded) {
            try { response.end(); } catch { /* the app is gone */ }
        }
    }
};

module.exports = (request, response) => (request.method === 'GET' && process.env.VERCEL_ENV === 'preview' ? require('../../utils/try-plan')(serve, request, response) : serve(request, response)); // only on the test branch
module.exports.getRunStatus = getRunStatus;
