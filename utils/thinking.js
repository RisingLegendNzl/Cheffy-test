/**
 * utils/thinking.js
 * ==================
 * How hard a model thinks before it answers: Instant, Medium, High or Extra High. It's picked in Settings next to the model, and it also
 * decides how Cheffy cooks (utils/chef.js). web/src/helpers/aiModels.js has the same levels for the app.
 *
 * Thinking takes time and tokens. So a harder thought gets more of both, and the backup is only asked later: with the limits of an
 * instant answer the backup would nearly always win, and the choice would do nothing. All of it has to fit in the 300 seconds that
 * Vercel gives a plan.
 */

'use strict';

// effort: what OpenAI calls it
const LEVELS = { instant: { label: 'Instant', effort: 'none' }, medium: { label: 'Medium', effort: 'medium' }, high: { label: 'High', effort: 'high' }, xhigh: { label: 'Extra High', effort: 'xhigh' } };
const EFFORTS = ['none', 'low', 'medium', 'high', 'xhigh'], SAFE = ['low', 'medium', 'high']; // from little to much. SAFE: what every model that thinks takes

// efforts: what each model takes, from https://developers.openai.com/api/docs/guides/reasoning, December 2026. "max" isn't used. preset: the
// level it starts with. isFast: there's a fast lane for it, at twice the price
const MODELS = {
  'gpt-6-luna': { provider: 'openai', label: 'GPT-6 Luna', tier: 'Budget', preset: 'medium', efforts: ['none', 'low', 'medium', 'high', 'xhigh'], isFast: true },
  'gpt-6.2-sol': { provider: 'openai', label: 'GPT-6.2 Sol', tier: 'Mid-tier', preset: 'high', efforts: ['low', 'medium', 'high', 'xhigh'], isFast: true },
  'gpt-6.3-astra': { provider: 'openai', label: 'GPT-6.3 Astra', tier: 'Premium', preset: 'xhigh', efforts: ['low', 'medium', 'high', 'xhigh'], isFast: true },
  'gpt-5.1': { provider: 'openai', label: 'GPT-5.1', preset: 'medium', efforts: ['none', 'low', 'medium', 'high'] }, // only as a last resort
};

const isLevel = (level) => typeof level === 'string' && Object.hasOwn(LEVELS, level);
/** The level for a model: what was picked, or the one it starts with. */
const thinkingIn = (picked, model) => (isLevel(picked) ? picked : MODELS[model]?.preset || 'instant');

/** What a model can be asked for a level, the best match first: a step down when it can't do that much, and the least there is when it always thinks. */
function effortsFor(model, level) {
  const can = MODELS[model]?.efforts || SAFE, most = EFFORTS.indexOf(LEVELS[isLevel(level) ? level : 'instant'].effort);
  const lower = EFFORTS.slice(0, most + 1).reverse().filter((effort) => can.includes(effort) && (effort !== 'none' || most === 0));
  return [...new Set([...lower, ...(can.includes('low') ? ['low'] : [])])];
}

const SECOND = 1000;
// By task: how long a model gets, and when the backup is asked too, in seconds. room: tokens to think in, on top of the answer's
const TASKS = {
  menu: { instant: [45, 8, 0], medium: [60, 25, 6000], high: [90, 55, 16000], xhigh: [125, 95, 32000] },
  chefRecipe: { instant: [30, 6, 0], medium: [50, 22, 4000], high: [80, 50, 10000], xhigh: [100, 72, 24000] },
  chefDish: { instant: [45, 8, 0], medium: [60, 25, 5000], high: [85, 54, 12000], xhigh: [105, 75, 24000] }, // a sauce and a side take some more words
};
const waitsFor = (task, level) => { const [most, backup] = TASKS[task][level]; return { timeoutMs: most * SECOND, backupAfterMs: backup * SECOND }; };
const roomFor = (task, level) => TASKS[task]?.[level]?.[2] ?? { instant: 0, medium: 4000, high: 8000, xhigh: 16000 }[level] ?? 0;

/** Until when a plan may start something new, from its start: a search at the shop, reading a label, a recipe. end: when the recipes have to be done */
const PLAN = { instant: [90, 150, 200, 275], medium: [110, 155, 200, 278], high: [140, 170, 200, 282], xhigh: [160, 182, 200, 285] };
const limitsFor = (level) => { const [searchMs, labelMs, recipeMs, endMs] = PLAN[level].map((seconds) => seconds * SECOND); return { searchMs, labelMs, recipeMs, endMs }; };

module.exports = { LEVELS, MODELS, isLevel, thinkingIn, effortsFor, waitsFor, roomFor, limitsFor };
