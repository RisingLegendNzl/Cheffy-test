/**
 * utils/plan-prompts.js
 * ======================
 * What the AI is asked while a plan is made: the meals for one day, and the recipe for one meal.
 * Both are in Gemini's shape. utils/llm-provider.js translates it for OpenAI's models.
 */

'use strict';

const { isCounted } = require('./fit-portions');

const MEALS = {
  3: ['Breakfast', 'Lunch', 'Dinner'],
  4: ['Breakfast', 'Lunch', 'Dinner', 'Snack'],
  5: ['Breakfast', 'Lunch', 'Dinner', 'Snack', 'Snack'],
};

// The choices in the setup form, spelled out
const BUDGET = {
  'Extreme Budget': 'as cheap as possible. Build on staples such as oats, rice, eggs, frozen vegetables, canned fish and beans',
  'Best Value': 'good value. Ordinary supermarket foods',
  'Quality Focus': 'quality first. Fresh fish, better cuts and fresh herbs are welcome',
};
const VARIETY = {
  'High Repetition': 'easy to prep. Use few different foods, and use them in more than one meal',
  'Balanced Variety': 'a normal mix of foods',
  'Low Repetition': 'as varied as it can be. No main food twice in the day, and nothing too obvious',
};
const DIET = {
  None: 'no restrictions',
  Vegetarian: 'vegetarian. No meat, poultry, fish or seafood, and nothing made from them',
};

const MEAL_PLANNER = `You are an expert dietitian who loves to cook. You choose one day of meals. An app then fine-tunes the portions, prices the foods at the store and writes the recipes.

THE MEALS
- Return exactly the meals asked for, in the order asked, with that word as "type".
- "name" is what a cafe menu would call the dish, in 2 to 6 words: "Lemon Chicken with Herb Rice", "Berry Overnight Oats". Never just "Breakfast" or "Snack", and never the same name twice.
- Each meal is a dish people really make at home, not a pile of foods that adds up.

THE FOODS
- 3 to 7 items in a main meal, 2 to 4 in a snack.
- "key" is one food, in the words on its supermarket label: "chicken breast", "low fat milk", "canned chickpeas", "wholemeal bread". Never two foods in one item.
- Leave out water, ice, salt and pepper.

THE AMOUNTS
- "qty_value" and "qty_unit": foods in "g", liquids in "ml", eggs in "egg", sliced bread in "slice". Weigh everything else in "g", fruit, wraps and rolls too.
- "stateHint" says how that amount is weighed: "dry" for rice, pasta, oats and other grains before cooking, "raw" for meat, fish, eggs, fruit and vegetables, "as_pack" for dairy, bread, canned and other packaged foods, and "cooked" only for something bought cooked.
- Use portions one person would eat. They're adjusted a little afterwards, so what matters most is foods that can reach the targets: enough starchy foods, fruit or grains for the carbs, and no more meat, fish, dairy or protein powder than the protein needs.

Answer with one line of JSON and nothing else:
{"meals":[{"type":"Breakfast","name":"...","items":[{"key":"rolled oats","qty_value":60,"qty_unit":"g","stateHint":"dry"}]}]}`;

const CHEF = `You are an expert chef who writes short, clear recipes for home cooks.

- "description": one appetising sentence about the dish.
- "instructions": 4 to 7 steps in cooking order, each one or two short sentences.
- Use only the ingredients listed, in the amounts listed. Salt, pepper and water can be added freely.
- Meat, poultry, fish or eggs: say how to tell they're cooked through, with the safe internal temperature for meat and poultry. Leave this out when there are none.
- Fresh fruit or vegetables: say to wash them.

Answer with one line of JSON and nothing else:
{"description":"...","instructions":["...","..."]}`;

const payload = (system, question, temperature) => ({
  contents: [{ parts: [{ text: question }] }],
  systemInstruction: { parts: [{ text: system }] },
  generationConfig: { temperature, topK: 32, topP: 0.9, responseMimeType: 'application/json' },
});

const said = (choices, choice) => choices[choice] || choice;
const amounts = ({ calories, protein, fat, carbs }) => `${Math.round(calories)} kcal, ${Math.round(protein)}g protein, ${Math.round(fat)}g fat, ${Math.round(carbs)}g carbs`;

/** The meals a day has: "Breakfast", "Lunch", "Dinner" and up to two of "Snack". */
const mealsFor = (occasions) => MEALS[occasions] || MEALS[3];

/**
 * @param {object} ask
 * @param {number} ask.day
 * @param {number} ask.days
 * @param {object} ask.formData
 * @param {object} ask.targets - The day's { calories, protein, fat, carbs }
 * @param {{ main: object, snack: object }} ask.perMeal - The same for one main meal and one snack
 */
function mealPlanPrompt({ day, days, formData, targets, perMeal }) {
  const { age, gender, weight, height, goal, dietary, store, costPriority, mealVariety, cuisine } = formData;
  const meals = mealsFor(parseInt(formData.eatingOccasions, 10));
  const lines = [
    `Meals: ${meals.join(', ')}.`,
    `The day: ${amounts(targets)}.`,
    `Each main meal: about ${amounts(perMeal.main)}.`,
    meals.includes('Snack') && `Each snack: about ${amounts(perMeal.snack)}.`,
    `Diet: ${said(DIET, dietary || 'None')}.`,
    cuisine?.trim() && `They feel like eating: ${cuisine.trim()}`,
    `Budget: ${said(BUDGET, costPriority || 'Best Value')}.`,
    `Variety: ${said(VARIETY, mealVariety || 'Balanced Variety')}.`,
    `For: ${gender}, ${age} years, ${height}cm, ${weight}kg, goal ${String(goal).replace(/_/g, ' ')}. Shops at ${store}.`,
    days > 1 && `This is day ${day} of ${days}. The other days are chosen separately, so don't always go for the first dish that comes to mind.`,
  ];
  return payload(MEAL_PLANNER, lines.filter(Boolean).join('\n'), 0.6);
}

/** "130g chicken thigh", "3 slices of wholemeal bread", "2 eggs" */
function describeItem({ key, qty_value: amount, qty_unit: unit }) {
  if (!isCounted(unit)) return `${amount}${unit} ${key}`;
  const one = unit.replace(/s$/, ''), many = (word) => (amount === 1 || /s$/i.test(word) ? word : `${word}s`);
  return key.toLowerCase().includes(one) ? `${amount} ${many(key)}` : `${amount} ${many(one)} of ${key}`;
}

function recipePrompt(meal) {
  return payload(CHEF, `Write the recipe for "${meal.name}" (${meal.type}, 1 serving).\nIngredients:\n${meal.items.map((item) => `- ${describeItem(item)}`).join('\n')}`, 0.4);
}

module.exports = { mealPlanPrompt, recipePrompt, mealsFor, describeItem };
