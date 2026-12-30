// web/src/helpers/aiModels.js
// The AI models somebody can pick in Settings, and how hard each one thinks. utils/thinking.js on the server has the same ones, and knows
// what each model can do. What's picked is { model, levels }. levels: only the ones that differ from what a model starts with.

export const USUAL_MODEL = 'gpt-6.2-sol';

export const AI_MODELS = [
  { value: 'gpt-6-luna', name: 'Luna', label: 'GPT-6 Luna', tier: 'Budget', preset: 'medium', description: 'The cheapest and the quickest' },
  { value: USUAL_MODEL, name: 'Sol', label: 'GPT-6.2 Sol', tier: 'Mid-tier', preset: 'high', description: 'The best balance. About 20 times Luna\'s price per word' },
  { value: 'gpt-6.3-astra', name: 'Astra', label: 'GPT-6.3 Astra', tier: 'Premium', preset: 'xhigh', description: 'The most capable and the slowest. About 80 times Luna\'s price per word' },
];

export const REASONING = [
  { value: 'instant', label: 'Instant', description: 'Quick recipe ideas and straightforward meals. Optimised for speed and simple culinary requests.' },
  { value: 'medium', label: 'Medium', description: 'Good home cooking with a chef\'s eye. A balance of speed and care.' },
  { value: 'high', label: 'High', description: 'Everyday cooking elevated to restaurant quality. Optimised for thoughtful recipes, sophisticated flavour combinations, professional techniques and practical execution.' },
  { value: 'xhigh', label: 'Extra High', description: 'Complex tasting menus, ambitious dishes, original recipes and multi-course menus. Optimised for deep culinary reasoning, original recipe development, complex flavour architecture and fine-dining execution.' },
];

export const modelOf = (value) => AI_MODELS.find((model) => model.value === value);
const isLevel = (level) => REASONING.some(({ value }) => value === level);

/** A choice with only what there is. A model that's gone, such as GPT-6.1 Terra, makes room for the usual one. */
const tidy = ({ model, levels }) => ({
  model: modelOf(model) ? model : USUAL_MODEL,
  levels: Object.fromEntries(AI_MODELS.filter(({ value, preset }) => isLevel(levels?.[value]) && levels[value] !== preset).map(({ value }) => [value, levels[value]])),
});
/** Before there were levels everybody had Luna, chosen or not. So only Astra is sure to be a choice. */
const fromBefore = (model) => tidy({ model: model === 'gpt-6.3-astra' ? model : USUAL_MODEL });

/** What was picked on this device. now: the text it's kept as. before: the model from before there were levels */
export function savedAi({ now, before } = {}) {
  let kept = null;
  try { kept = JSON.parse(now || 'null'); } catch { /* not ours */ }
  return kept && typeof kept === 'object' ? tidy(kept) : fromBefore(before);
}
/** The same for the account. */
export const accountAi = ({ model, levels }) => ({ selectedModel: model, aiLevels: levels });
export const aiFromAccount = ({ selectedModel, aiLevels }) => (aiLevels ? tidy({ model: selectedModel, levels: aiLevels }) : fromBefore(selectedModel));

/** How hard the picked model thinks: what was chosen for it, or what it starts with. */
export const levelOf = ({ model, levels }) => levels[model] || modelOf(model).preset;
export const withModel = (ai, model) => (modelOf(model) ? { ...ai, model } : ai);
export const withLevel = (ai, level) => (isLevel(level) ? tidy({ ...ai, levels: { ...ai.levels, [ai.model]: level } }) : ai);
