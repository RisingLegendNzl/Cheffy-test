/**
 * utils/recipe-writer.js
 * =======================
 * Has an AI write the recipe for a meal, and checks it: every food in it is in the meal and the other way around, the water is
 * measured, no raw meat is washed, and there's nothing in it that someone can't have, and no promise about their health.
 */

'use strict';

const { validateChefRecipeShape } = require('./llm-provider.js');
const { askAI } = require('./ask-ai');
const { recipePrompt, swapRecipePrompt } = require('./plan-prompts');
const { notInIt, plainName, recipeProblems, wordsLeftOf, saidIn } = require('./dish-check');
const { waterIn, withoutWashedMeat } = require('./recipe-steps');
const { needsIn, notAllowed } = require('./food-needs');
const { withoutClaims } = require('./claims');
const { inTurns } = require('./in-turns');

const SECOND = 1000;
const RECIPE_AI = { timeoutMs: 40 * SECOND, backupAfterMs: 12 * SECOND };
const RECIPES_AT_ONCE = 20;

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

/** The words of a recipe without promises about anybody's health. */
const honest = ({ description, instructions }) => {
    const steps = withoutWashedMeat(instructions).map(step => withoutClaims(step, { isText: true })).filter(Boolean); // when both models said to wash it, it still isn't
    return { description: withoutClaims(description, { isText: true }), instructions: steps.length > 0 ? steps : NO_RECIPE.instructions };
};

/** Gives a function that writes the recipe for a meal, and puts it on the meal. A meal without one still counts. */
function recipeWriter(total, { formData, limits, models, log, sendEvent, giveUpAt }) {
    const turn = inTurns(RECIPES_AT_ONCE);
    let done = 0;
    return (meal) => turn(async () => {
        const missing = notInIt(meal.name, meal.items);
        let recipe = NO_RECIPE, best = null; // the one with the fewest problems, better than none if that's all there is
        if (Date.now() < giveUpAt) {
            recipe = await askAI({
                models, payload: recipePrompt(meal, missing, formData), task: 'chefRecipe', label: `Recipe for "${meal.name}"`, log, ...RECIPE_AI,
                check: (answer) => {
                    checkRecipe(answer);
                    const banned = offLimits(answer, meal.items, limits);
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
            const name = typeof recipe.name === 'string' ? withoutClaims(recipe.name) : '', next = name && notInIt(name, meal.items).length === 0 ? name : plainName(meal.items);
            log(`"${meal.name}" has no ${missing.join(' or ')}, so it's called "${next}"`, 'INFO', 'LLM_CHEF');
            meal.name = next;
        }
        Object.assign(meal, honest(recipe));
        const water = waterIn(recipe);
        if (water > 0) meal.water = water; // in ml. It's in the recipe, but nobody shops for it.
        done += 1;
        sendEvent('recipe:written', { done, total });
    });
}

const TRIES = 2; // with the first model and its backup each time
const LONGEST_NAME = 60;

/**
 * Has the recipe for a meal written again after one of its foods was replaced. Only a recipe without a single problem will do:
 * there's a good one already.
 * @param {object} meal - The way the app has it, with its new items and the steps it had
 * @param {{ from: string, to: string, how: string, needs: object|null }} swap
 * @returns {Promise<{ name: string, description: string, instructions: string[], water?: number }|null>} Null when it didn't work out
 */
async function rewriteRecipe(meal, { from, to, how, needs, models, log }) {
    const items = meal.items.map(({ key, qty, unit, stateHint }) => ({ key, qty_value: qty, qty_unit: unit, stateHint })), limits = needsIn(needs), old = wordsLeftOf(from, items);
    const missing = [...notInIt(meal.name, items), ...saidIn(meal.name, old)];
    let problems = [];
    for (let tries = 0; tries < TRIES; tries += 1) {
        const recipe = await askAI({
            models, payload: swapRecipePrompt(meal, { from, to, how }, { missing, problems, needs }), task: 'chefRecipe', label: `Recipe for "${meal.name}" with ${to}`, log, ...RECIPE_AI,
            check: (answer) => {
                checkRecipe(answer);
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
            const water = waterIn(recipe);
            return { name: (missing.length > 0 && withoutClaims(recipe.name)) || meal.name, ...honest(recipe), ...(water > 0 && { water }) };
        }
    }
    return null;
}

module.exports = { recipeWriter, rewriteRecipe };
