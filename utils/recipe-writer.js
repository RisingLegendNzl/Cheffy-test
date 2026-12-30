/**
 * utils/recipe-writer.js
 * =======================
 * Has an AI write the recipe for a meal, and checks it: every food in it is in the meal and the other way around, the water is
 * measured, no raw meat is washed, and there's nothing in it that someone can't have, and no promise about their health.
 *
 * All recipes of a plan are written at the same time, and a dish that's there twice only once. Another one is only asked for when something
 * is really wrong, since that's what everybody waits for: a step more than a simple dish should have is fine, and what's easily put right is put
 * right here. Salt and pepper that were forgotten, how much a splash of water is, a food in the description that isn't in the dish.
 */

'use strict';

const { validateChefRecipeShape } = require('./llm-provider.js');
const { askAI } = require('./ask-ai');
const { recipePrompt, swapRecipePrompt } = require('./plan-prompts');
const { notInIt, notUsed, plainName, trueDescription, recipeProblems, wordsLeftOf, saidIn } = require('./dish-check');
const { waterIn, withWaterMeasured, withoutWashedMeat, withoutNeedlessWashing } = require('./recipe-steps');
const { needsIn, notAllowed } = require('./food-needs');
const { levelProblems, minutesIn } = require('./complexity');
const { withoutClaims } = require('./claims');
const { isSlow, tooQuick } = require('./slow-cooking');
const { inTurns } = require('./in-turns');
const { waitsFor, limitsFor } = require('./thinking');
const { notesIn, activeIn } = require('./chef-notes');

const SECOND = 1000;
const taskFor = (level) => (level === 'intermediate' || level === 'advanced' ? 'chefDish' : 'chefRecipe'); // a sauce and a side take some more words
const aiFor = (level, thinking) => ({ task: taskFor(level), thinking, ...waitsFor(taskFor(level), thinking) });
const RECIPES_AT_ONCE = 40;
const FOR_THE_BACKUP = 25 * SECOND; // that it still has when the first model took too long

const NO_RECIPE = {
    description: "Meal description could not be generated.",
    instructions: ["Cooking instructions could not be generated for this meal. Please rely on standard cooking methods for the ingredients listed."]
};

function checkRecipe(answer) {
    validateChefRecipeShape(answer);
    if (!answer.instructions.every(step => typeof step === 'string')) throw new Error('steps that aren\'t text');
}

/** What a recipe adds that they can't have. One that does is never used, not even as the best there is. */
function offLimits({ name, description, instructions }, items, limits) {
    if (!limits.any) return [];
    const text = [name, description, ...instructions].join(' ');
    return [...notInIt(text, items, { isSteps: true }).filter(word => notAllowed(word, limits)), ...limits.avoid.filter(({ pattern }) => pattern.test(text)).map(({ said }) => said)];
}

/** The words of a recipe without promises about anybody's health, and without washing what needs none. */
const honest = ({ description, instructions }, items) => {
    const steps = withoutNeedlessWashing(withoutWashedMeat(instructions), items.map(({ key }) => key)).map(step => withoutClaims(step, { isText: true })).filter(Boolean); // when both models said to wash it, it still isn't
    return { description: withoutClaims(description, { isText: true }), instructions: steps.length > 0 ? steps : NO_RECIPE.instructions };
};

const PINCHES = /^(?:(?:black|white|sea|ground) )*(?:salt|pepper)$/, SERVES = /\b(?:serve|plate|top|divide|transfer|enjoy|wrap|pile|spoon)\b/i;
/** The steps with the salt and pepper they forgot, right before it's served. */
function withPinches(answer, items) {
    const forgotten = Array.isArray(answer?.instructions) ? notUsed(answer.instructions, items).filter(key => PINCHES.test(key)) : [];
    if (forgotten.length === 0) return answer;
    const steps = answer.instructions, last = steps.length - 1, season = `Season with the ${forgotten.join(' and ')}.`;
    return { ...answer, instructions: SERVES.test(steps[last]) ? [...steps.slice(0, last), `${season} ${steps[last]}`] : [...steps, season] };
}

/** What's put right here, since waiting for another recipe takes three seconds or more: everybody waits for the last one. */
function putRight(answer, items) {
    const recipe = { ...withPinches(answer, items), description: trueDescription(answer.description, items) };
    return { ...recipe, instructions: withWaterMeasured(recipe, items) };
}

/** What there is to know next to the steps: water in ml (it's in the recipe, but nobody shops for it), minutes in all and at work, and the chef's notes. */
function extrasOf(recipe, about) {
    const water = waterIn(recipe), minutes = minutesIn(recipe), active = activeIn(recipe, minutes), notes = notesIn(recipe, about);
    return { ...(water > 0 && { water }), ...(minutes && { minutes }), ...(active && { active }), ...(notes && { notes }) };
}

/** Two meals with the very same in them have the same recipe. */
const sameAs = ({ name, level, items }) => JSON.stringify([name, level, items.map(({ key, qty_value, qty_unit, aside }) => [key, qty_value, qty_unit, Boolean(aside)])]);

/** Gives a function that writes the recipe for a meal, and puts it on the meal. A meal without one still counts. startedAt: when the plan was */
function recipeWriter(total, { formData, limits, models, thinking = 'instant', log, sendEvent, startedAt = Date.now() }) {
    const { recipeMs, endMs } = limitsFor(thinking), giveUpAt = startedAt + recipeMs, endsAt = startedAt + endMs;
    const turn = inTurns(RECIPES_AT_ONCE), writing = new Map();
    let done = 0;
    return async (meal) => {
        const id = sameAs(meal);
        if (!writing.has(id)) writing.set(id, turn(() => writeOne(meal)));
        Object.assign(meal, await writing.get(id));
        done += 1;
        sendEvent('recipe:written', { done, total });
    };

    /** What goes on the meal: its name when that changes, the description, the steps, and the water and minutes it takes. */
    async function writeOne(meal) {
        const missing = notInIt(meal.name, meal.items), keys = meal.items.map(({ key }) => key);
        let recipe = NO_RECIPE, best = null, renamed = ''; // the one with the fewest problems, better than none if that's all there is
        if (Date.now() < giveUpAt) {
            const ai = aiFor(meal.level, thinking), left = endsAt - Date.now(), timeoutMs = Math.min(ai.timeoutMs, left - FOR_THE_BACKUP);
            recipe = await askAI({
                models, payload: recipePrompt(meal, missing, formData, thinking), label: `Recipe for "${meal.name}"`, log, ...ai, timeoutMs, backupAfterMs: Math.min(ai.backupAfterMs, 0.8 * timeoutMs), endsAt,
                check: (answer) => {
                    checkRecipe(answer);
                    Object.assign(answer, putRight(answer, meal.items));
                    const banned = offLimits(answer, meal.items, limits);
                    if (banned.length > 0) throw new Error(`it has ${banned.join(', ')}, which they can't have`);
                    const quick = tooQuick(meal.name, keys, minutesIn(answer)), wrong = [...recipeProblems(missing.length > 0 ? answer : { ...answer, name: meal.name }, meal), ...(quick ? [quick] : [])], off = levelProblems(answer, meal.level, { isSlow: isSlow(meal.name, keys) }), problems = [...wrong, ...off];
                    if (wrong.length === 0) { if (off.length > 0) log(`The recipe for "${meal.name}" isn't quite as asked: ${off.join('; ')}`, 'INFO', 'LLM_CHEF'); return; }
                    if (!best || wrong.length < best.bad) best = { answer, problems, bad: wrong.length };
                    if (globalThis.rejected) globalThis.rejected.push({ name: meal.name, wrong, water: answer.water, description: answer.description, instructions: answer.instructions, items: keys }); // only on the test branch
                    throw new Error(problems.join('; '));
                },
            }).catch((error) => {
                if (best) { log(`The recipe for "${meal.name}" is used as it is: ${best.problems.join('; ')}`, 'WARN', 'LLM_CHEF'); return best.answer; }
                log(`No recipe for "${meal.name}": ${error.message}`, 'CRITICAL', 'LLM_CHEF');
                return NO_RECIPE;
            });
        } else log(`No time left for the recipe for "${meal.name}"`, 'WARN', 'LLM_CHEF');
        if (missing.length > 0) {
            const name = typeof recipe.name === 'string' ? withoutClaims(recipe.name) : '', next = name && notInIt(name, meal.items).length === 0 ? name : plainName(meal.items);
            log(`"${meal.name}" has no ${missing.join(' or ')}, so it's called "${next}"`, 'INFO', 'LLM_CHEF');
            renamed = next;
        }
        return { ...(renamed && { name: renamed }), ...honest(recipe, meal.items), ...extrasOf(recipe, { items: meal.items, limits, thinking }) };
    }
}

const TRIES = 2; // with the first model and its backup each time. The second one knows what was wrong, so it doesn't have to think it over
const REWRITE_MS = 200 * SECOND; // the shop may have been asked for a minute before, and Vercel stops after 300 seconds
const LONGEST_NAME = 60;

/**
 * Has the recipe for a meal written again after one of its foods was replaced. Only a recipe without a single problem will do:
 * there's a good one already.
 * @param {object} meal - The way the app has it, with its new items, the steps it had, and its level when it has one
 * @param {{ from: string, to: string, how: string, needs: object|null }} swap
 * @returns {Promise<{ name: string, description: string, instructions: string[], water?: number, minutes?: number, active?: number, notes?: object }|null>} Null when it
 *   didn't work out
 */
async function rewriteRecipe(meal, { from, to, how, needs, models, thinking = 'instant', log }) {
    const items = meal.items.map(({ key, qty, unit, stateHint }) => ({ key, qty_value: qty, qty_unit: unit, stateHint })), limits = needsIn(needs), old = wordsLeftOf(from, items);
    const missing = [...notInIt(meal.name, items), ...saidIn(meal.name, old)];
    const endsAt = Date.now() + REWRITE_MS;
    let problems = [];
    for (let tries = 0; tries < TRIES; tries += 1) {
        const recipe = await askAI({
            models, payload: swapRecipePrompt(meal, { from, to, how }, { missing, problems, needs, thinking }), label: `Recipe for "${meal.name}" with ${to}`, log, ...aiFor(meal.level, tries === 0 ? thinking : 'instant'), endsAt,
            check: (answer) => {
                checkRecipe(answer);
                Object.assign(answer, putRight(answer, items));
                const named = missing.length > 0 ? { ...answer, name: typeof answer.name === 'string' && answer.name.trim().length <= LONGEST_NAME ? answer.name.trim() : '' } : { ...answer, name: meal.name };
                const text = [named.name, answer.description, ...answer.instructions].join(' '), left = saidIn(text, old), banned = offLimits(named, items, limits);
                const wrong = [
                    ...(banned.length > 0 ? [`it has ${banned.join(', ')}, which they can't have`] : []), ...(left.length > 0 ? [`it still has ${left.join(' and ')}`] : []),
                    ...(missing.length > 0 && !named.name ? ['there\'s no new name'] : []), ...recipeProblems({ ...named, name: named.name || ' ' }, { ...meal, items }),
                ];
                if (wrong.length > 0) { problems = wrong; throw new Error(wrong.join('; ')); }
            },
        }).catch((error) => { log(`No recipe for "${meal.name}" with ${to}: ${error.message}`, 'WARN', 'LLM_CHEF'); return null; });
        if (recipe) {
            const extras = extrasOf(recipe, { items, limits, thinking });
            if (extras.notes) extras.notes = Object.fromEntries(Object.entries(extras.notes).filter(([, text]) => saidIn(text, old).length === 0)); // none about what's gone
            return { name: (missing.length > 0 && withoutClaims(recipe.name)) || meal.name, ...honest(recipe, items), ...extras };
        }
    }
    return null;
}

module.exports = { recipeWriter, rewriteRecipe };
