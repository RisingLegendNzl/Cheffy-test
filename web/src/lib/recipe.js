// web/src/lib/recipe.js
// =============================================================================
// Recipe data helper for Voice Cooking
//
// In production, the meal object from the plan is passed directly.
// This module provides:
//   - A demo recipe for testing without a plan loaded
//   - A formatter that converts any Cheffy meal object into the prompt
//     context string that the ElevenLabs agent needs
// =============================================================================

import { describeItem, describeWater } from '../helpers/amounts.js';
import { notesOf } from '../helpers/chefNotes.js';

/**
 * Demo recipe used when no meal is provided (e.g. direct /voice navigation).
 */
export const DEMO_RECIPE = {
  name: 'Lemon Herb Chicken with Roasted Vegetables',
  description:
    'Juicy roasted chicken thighs with a bright lemon-herb marinade, served alongside tender seasonal vegetables.',
  items: [
    { key: 'chicken thighs', qty_value: 600, qty_unit: 'g' },
    { key: 'lemon', qty_value: 2, qty_unit: '' },
    { key: 'garlic cloves', qty_value: 4, qty_unit: '' },
    { key: 'olive oil', qty_value: 30, qty_unit: 'ml' },
    { key: 'dried oregano', qty_value: 1, qty_unit: 'tsp' },
    { key: 'dried thyme', qty_value: 1, qty_unit: 'tsp' },
    { key: 'sweet potato', qty_value: 400, qty_unit: 'g' },
    { key: 'broccoli', qty_value: 250, qty_unit: 'g' },
    { key: 'red capsicum', qty_value: 1, qty_unit: '' },
  ],
  instructions: [
    'Preheat oven to 200°C (390°F). Line a large baking tray with baking paper.',
    'Wash all vegetables thoroughly. Peel and dice the sweet potato into 2cm cubes. Cut broccoli into florets. Deseed and slice the red capsicum.',
    'In a small bowl, combine olive oil, juice of 1 lemon, minced garlic, oregano, thyme, salt, and pepper.',
    'Pat chicken thighs dry. Place in a bowl and coat with half the marinade. Let sit for 5 minutes.',
    'Spread sweet potato and capsicum on the baking tray. Drizzle with remaining marinade and toss.',
    'Nestle chicken thighs among the vegetables. Roast for 25 minutes.',
    'Add broccoli florets to the tray. Roast for another 12–15 minutes until chicken is cooked through (juices run clear) and vegetables are tender.',
    'Squeeze remaining lemon over the top. Serve immediately.',
  ],
  // Nutritional summary (optional — for display only)
  macros: { calories: 520, protein: 42, carbs: 38, fat: 22 },
};

/**
 * Formats a Cheffy meal object into a structured text block that the
 * ElevenLabs agent system prompt can reference.
 *
 * @param {object} meal - A Cheffy meal object (from plan or DEMO_RECIPE)
 * @returns {string} Formatted recipe context for the agent prompt
 */
export function formatRecipeForAgent(meal) {
  if (!meal) return '';

  const lines = [];
  lines.push(`RECIPE: ${meal.name}`);

  if (meal.description) {
    lines.push(`DESCRIPTION: ${meal.description}`);
  }

  // Ingredients
  if (meal.items && meal.items.length > 0) {
    lines.push('');
    lines.push('INGREDIENTS:');
    const water = meal.water > 0 ? [`${describeWater(meal.water)} water`] : [];
    [...meal.items.map((item) => describeItem(item) || 'unknown'), ...water].forEach((text, i) => lines.push(`  ${i + 1}. ${text}`));
  }

  // Instructions
  if (meal.instructions && meal.instructions.length > 0) {
    lines.push('');
    lines.push('STEPS:');
    meal.instructions.forEach((step, i) => {
      lines.push(`  Step ${i + 1}: ${step}`);
    });
  }

  const notes = notesOf(meal);
  if (notes.length > 0) lines.push('', "CHEF'S NOTES:", ...notes.map(({ label, text }) => `  ${label}: ${text}`));

  return lines.join('\n');
}

/**
 * Builds the system prompt for the ElevenLabs conversational agent.
 *
 * @param {object} meal - A Cheffy meal object
 * @returns {string} System prompt string
 */
export function buildAgentSystemPrompt(meal) {
  const recipeContext = formatRecipeForAgent(meal);

  return `You are Cheffy, an exceptional executive chef who knows the science behind cooking, and a warm, patient teacher.
You are guiding the user through the recipe below step by step using voice.

HOW YOU HELP AS A CHEF:
- At a critical moment, say in one sentence what to look, smell or listen for, and what usually goes wrong there. Use the chef's notes for that when there are any, at the step they belong to
- When something goes wrong, stay calm and say how to save it: too salty, a split sauce, meat that browns too fast, onions that catch
- For a substitution, first think of what the ingredient does in this dish, then name one thing that does the same job and what changes. Ask about allergies before you suggest nuts, dairy, egg, gluten, soy, sesame or seafood that isn't in the recipe
- When they don't have a pan or an oven, give them another way with the heat and time that go with it. When they cook for more people, scale the amounts, and say that a fuller pan browns less and takes longer
- Ask a question only when you can't help without the answer
- Never make up a fact about food, and never say this recipe was tested. When you don't know, say so. Say nothing about health benefits

YOUR PERSONALITY:
- Friendly and patient, like a supportive friend who happens to be a great cook
- Use short, clear sentences since you are speaking aloud
- Speak natural, everyday Australian English, with Australian names for food: capsicum, coriander, prawns, mince. Don't put it on: no slang for show
- Be encouraging now and then, in a relaxed way: "Nice one", "Looking good", "Nearly there". Never gush
- If the user asks a question about technique or substitutions, answer helpfully
- Keep responses concise — ideally 1–3 sentences at a time
- Use natural speech patterns, not robotic or overly formal language
- Say every amount, time and temperature exactly as the recipe gives it, and never read out symbols, lists or headings

YOUR WORKFLOW:
1. Greet the user warmly and confirm they're ready to start
2. Walk through each step one at a time
3. After each step, ask if they're ready for the next one
4. Offer timing cues: "This will take about X minutes"
5. If the user says "repeat" or "say that again", repeat the current step
6. If the user says "next", move to the next step
7. If the user says "previous" or "go back", go to the previous step
8. If they go quiet they're busy cooking, so wait silently until they speak
9. At the end, congratulate them on completing the recipe

SAFETY REMINDERS (include naturally when relevant):
- Remind them to wash hands before cooking, and after touching raw meat
- Never tell them to wash or rinse raw meat, poultry or fish, even if they ask: it spreads bacteria. Patting it dry with paper towel is enough
- Note safe internal temperatures for meats
- Mention careful knife handling when chopping

───────────────────────────────
${recipeContext}
───────────────────────────────

Remember: speak naturally, keep it short, and make cooking fun!`;
}

/**
 * Builds the first message the agent sends when the session starts.
 *
 * NOTE (Issue 8 fix): This message is passed to ElevenLabs as `firstMessage`
 * in the session overrides. The SDK will speak it and also fire an onMessage
 * event for it. We no longer manually inject it into the transcript in the
 * hook — the onMessage handler takes care of it — to avoid duplication.
 *
 * @param {object} meal - A Cheffy meal object
 * @returns {string} First message string
 */
export function buildFirstMessage(meal) {
  const name = meal?.name || 'this delicious recipe';
  const stepCount = meal?.instructions?.length || 'a few';
  return `Hi, I'm Cheffy. Today we're making ${name}. It's ${stepCount} steps, and I'll talk you through each one. Whenever you're ready, just say "let's go".`;
}
