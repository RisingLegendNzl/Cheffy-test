// web/src/helpers/aiModels.js
// The AI models somebody can pick in Settings. They're the ones in utils/llm-provider.js on the server, but for the last resort there.

export const USUAL_MODEL = 'gpt-6-luna';

export const AI_MODELS = [
  { value: USUAL_MODEL, label: 'GPT-6 Luna', badge: 'Recommended', description: 'The quickest, and all a normal plan needs' },
  { value: 'gpt-6.1-terra', label: 'GPT-6.1 Terra', badge: null, description: 'Larger and slower, and about ten times the price for your OpenAI account' },
  { value: 'gpt-6.3-astra', label: 'GPT-6.3 Astra', badge: null, description: 'The largest and slowest, and about 80 times the price for your OpenAI account' },
];

/** A model that was picked before. OpenAI takes models away, and then it's the usual one again. */
export const knownModel = (saved) => (AI_MODELS.some(({ value }) => value === saved) ? saved : USUAL_MODEL);
