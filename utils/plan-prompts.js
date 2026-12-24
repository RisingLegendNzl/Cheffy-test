/**
 * utils/plan-prompts.js
 * ======================
 * What the AI is asked while a plan is made: the shopping list for all days, which foods are worth a better product, the
 * meals for one day, and the recipe for one meal. All in Gemini's shape. utils/llm-provider.js translates it for OpenAI's
 * models.
 */

'use strict';

const { describeItem } = require('./amounts');
const { budgetFor, shopSizeFor } = require('./budget');
const { needsIn, describeNeeds } = require('./food-needs');
const { focusIn, describeFocus } = require('./focus');
const { withoutPrivate } = require('./claims');

const MEALS = {
  3: ['Breakfast', 'Lunch', 'Dinner'],
  4: ['Breakfast', 'Lunch', 'Dinner', 'Snack'],
  5: ['Breakfast', 'Lunch', 'Dinner', 'Snack', 'Snack'],
};

// How each budget in the setup form shops (utils/budget.js)
const SHOPPING = {
  'Extreme Budget': 'the lowest total at the checkout that still reaches every target. Home brands, budget ranges and big packs with a low price per kilo. Protein from the cheapest sources: eggs, lentils, canned beans, canned tuna, chicken thighs, tofu, milk and budget Greek yoghurt. Frozen vegetables, and whatever fruit and vegetables are cheap this season. No premium, specialty or convenience foods, and nothing dearer for its taste, looks or brand',
  'Best Value': 'a sensible balance of cost, quality and nutrition. Cheap staples where a better one adds little, such as oats, rice, pasta, canned beans and frozen vegetables. Better proteins, dairy and fresh produce where they clearly add to the meals or the nutrition. Neither the cheapest nor the dearest as a rule',
  'Quality Focus': 'the best food and nutrition for the money. Quality, variety and enjoying the meals come first, the price second. Fresh fish and seafood, good cuts of meat, good dairy and eggs, whole and lightly processed foods, and plenty of fresh fruit, vegetables and herbs. Plain staples where a better one makes no difference, and nothing that is only dearer for its brand',
};
const VARIETY = {
  'High Repetition': 'easy to prep. Few different foods, and dishes that come back on other days',
  'Balanced Variety': 'a normal mix. A dish can come back once or twice',
  'Low Repetition': 'as varied as these foods allow. No dish twice, and no main food twice in a day',
};
const said = (choices, choice, usual) => choices[choice] || choices[usual];

const SHOPPER = `You are an expert dietitian who loves to cook and knows what groceries cost. You plan what one person eats for a number of days, and write one shopping list for all of it. An app then looks up what each food costs at the store today, leaves out what doesn't fit the budget, from the end of your list first, and works out the exact amounts. Each day's recipes are written from what's left.

THE MENU
- "menu" has one list per day, with a dish for each meal asked for, in that order. A dish is named the way a cafe menu would, in 2 to 6 words: "Lemon Chicken with Herb Rice", "Berry Overnight Oats".
- What they ask for comes first. A dish or a food they name is on the menu, with the foods for it on the list, whatever the budget is. The rest of the plan is cheaper then.
- Think of the list first and make the dishes from it. A food that's bought for one dish is mostly wasted, so use every food in at least three meals, in different ways.
- Look at each day as a whole: protein in every main meal, fibre in every meal, and vegetables and fruit in different colours over the day. Give a dish with iron from plants, such as lentils, beans, tofu, oats or spinach, something with vitamin C: capsicum, tomatoes, broccoli, lemon, kiwi fruit or berries. Give orange and dark green vegetables a little fat. Do that in dishes people love, or not at all.

WHAT THEY CAN'T EAT
- When they say so, that comes before everything else: before what they ask for, the variety and the budget. Nothing on the menu or the list has it in it, also not a little of it in a sauce, a stock or a spice mix.
- Where a food usually has it, name the kind without: "gluten free penne", "tamari", "dairy free margarine", "gluten free vegetable stock". When there's no good one, choose another dish.

THE LIST
- "key": one food, in the words on its supermarket label: "chicken breast", "low fat milk", "canned chickpeas", "wholemeal bread". Never two foods in one line, never one food in two lines.
- "role": what it's there for: "protein", "carbs", "veg", "fruit", "dairy", "fat" or "flavour". "flavour" is for what's only there for its taste, such as soy sauce, garlic, stock, dried herbs and curry powder.
- "amount": how many grams (ml for liquids) all the days together use, the way it's bought: rice, pasta and oats dry, meat and fish raw.
- "days": the numbers of the days it's used on.
- "pack" and "price": the usual pack at that store in grams or ml, and about what it costs in Australian dollars.
- "asked": true for a food they ask for, or that a dish they name can't be made without: the steak and the mushrooms for "steak with mushroom sauce". Those always stay on the list. Leave it out for all others. A style of cooking, such as "Mediterranean", doesn't make its foods asked for.
- The order matters. First what the calories, protein, carbs and fat rest on, together with a few vegetables and fruits. Last what's nice to have.
- The foods have to reach the targets without anything else: enough starchy foods for the carbs, no more meat, fish and dairy than the protein needs, and enough nuts, nut butter, avocado, cheese or eggs next to the olive oil for the fat. Plenty of fibre, and vegetables and fruit in different colours.
- A recipe can only use what's on the list, so put on it what the dishes are seasoned with too: their sauces, herbs and spices. Choose ones that go in several dishes. Nothing is at home, unless they say so.
- Leave out water and ice. Olive oil, salt and black pepper are added to the list for you, and olive oil is what the dishes are cooked in. Only put another oil on the list for its taste, such as sesame oil.

Answer with one line of JSON and nothing else:
{"menu":[["Berry Overnight Oats","..."]],"foods":[{"key":"rolled oats","role":"carbs","amount":700,"days":[1,2,4,6],"pack":750,"price":1.7}]}`;

const SWAPPER = `You are an expert dietitian and a careful shopper. Someone's shopping is worked out with the cheapest product for every food. There's some money left, and you decide which foods are worth a better one.

- Only choose a product that's clearly better for them or better to eat: more protein, more fibre, less sugar, salt or additives, a better cut, more of the food itself in it, fresher, free range, or a taste they'd notice.
- Never pay for a brand name or a nicer pack. Where a better one adds little, keep the cheap one: rice, pasta, oats, flour, sugar, canned beans, frozen vegetables.
- Put the swap that's worth the most first. An app makes them in that order until the money is spent, so there can be a few too many.
- "food" and "option" are the numbers in the list. "why" says what they get for the money, in at most 8 plain words: "More protein per 100g", "Free range, with more flavour".

Answer with one line of JSON and nothing else. No swaps at all is fine too:
{"swaps":[{"food":3,"option":2,"why":"..."}]}`;

const MEAL_PLANNER = `You are an expert dietitian who loves to cook. The shopping is done, and you make one day of meals from it. An app then fine-tunes the portions and writes the recipes.

THE MEALS
- Return exactly the meals asked for, in the order asked, with that word as "type".
- "name" is what a cafe menu would call the dish, in 2 to 6 words: "Lemon Chicken with Herb Rice", "Berry Overnight Oats". Never just "Breakfast" or "Snack", and never the same name twice.
- Each meal is a dish people really make at home, not a pile of foods that adds up.

THE FOODS
- Use only the foods on the list for the day. There's nothing else in the kitchen. "key" is the food's name exactly as it's on the list.
- 3 to 7 items in a main meal, 2 to 4 in a snack, not counting what's for flavour. A food can be in more than one meal, but only once in each.
- The recipe can only use the meal's own items, so give each meal everything it's cooked and seasoned with: olive oil for what's fried, roasted or dressed, salt and pepper for a savoury dish, and the sauces, herbs and spices that suit it. Weigh those too: about 1g of salt, pepper or a spice, 10 to 20ml of a sauce.
- Leave out water and ice.
- "name": names only foods that are among the meal's own items. A dish they chose can have a food in its name that isn't on the list, because it was left out of the shop. Give that dish another name.

THE AMOUNTS
- The amounts on the list are for the whole day, and come to the day's targets. Share them out over the meals so that about all of each food is used.
- "qty_value" and "qty_unit": foods in "g", liquids in "ml", eggs in "egg", sliced bread in "slice". Weigh everything else in "g", fruit, wraps and rolls too.
- "stateHint" says how that amount is weighed: "dry" for rice, pasta, oats and other grains before cooking, "raw" for meat, fish, eggs, fruit and vegetables, "as_pack" for dairy, bread, canned and other packaged foods, and "cooked" only for something bought cooked.
- Each portion is what one person would eat in one meal.

THE DAY AS A WHOLE
- Spread the protein over the main meals, about as much in each, and have fibre in every meal: vegetables, fruit, beans or whole grains.
- Some foods on the list say what's good in them. Put one with "plant iron" in the same meal as one with "vitamin C", and one with "vitamin A" in the same meal as a food with some fat, as far as the list goes.
- The dish comes first. Never put foods together that don't taste good together.

Answer with one line of JSON and nothing else:
{"meals":[{"type":"Breakfast","name":"...","items":[{"key":"rolled oats","qty_value":60,"qty_unit":"g","stateHint":"dry"}]}]}`;

const CHEF = `You are an expert chef who writes short, clear recipes for home cooks.

- "name": the name you're given. When you're told it doesn't fit, a short new one that names only foods on the ingredient list.
- "description": one appetising sentence about the dish. Mention only foods on the ingredient list.
- "instructions": 4 to 7 steps in cooking order, each one or two short sentences.
- Use every ingredient on the list in the steps, by its name, and nothing that isn't on it, not even as an option or a garnish. That goes for oil, salt, pepper, herbs, spices and sauces too. Use the amounts listed.
- Only water can be added. Every time you use water, say how much in ml or L: "Simmer the rice in 160ml water", "Boil the pasta in 1L water". Rice, pasta and other grains always get their own amount of water, never "according to the packet".
- "water": all the water the steps use together, in ml. 0 when there is none.
- The amounts of rice, pasta and other grains are dry, unless the list says cooked. Say so in the step: "80g dry rice".
- Meat, poultry, fish or eggs: say how to tell they're cooked through, with the safe internal temperature for meat and poultry. Leave this out when there are none.
- Fresh fruit or vegetables: say to wash them.
- Never tell anyone to wash or rinse raw meat, poultry, fish or eggs: that spreads bacteria. Say to pat meat dry with paper towel if it needs it, and to wash hands, knife and board after touching it raw.

Answer with one line of JSON and nothing else:
{"name":"...","description":"...","instructions":["...","..."],"water":160}`;

const SWAP_COACH = `You are an expert chef. Someone wants one ingredient out of the dishes they've planned, and asks what can take its place. You judge a list of ideas for exactly these dishes.

- First think of what the ingredient does there: is it the main protein, does it hold the dish together, make it creamy, or give it salt, sourness, sweetness, crunch or bulk? "does": that, in at most 8 plain words.
- "fit": "close" when they'd hardly notice, "different" when it's good but another dish, and "no" when it ruins the dish: it falls apart, stays raw, splits the sauce or clashes with the rest. Be strict.
- "changes": what changes in the taste and the texture, in at most 10 plain words: "Softer and milder, and it takes on the sauce".
- "how": what to do differently while cooking, in at most 12 plain words, or "" when it's the same: "Press it dry and fry it golden first".
- "more": only when you're asked for more ideas. Each is one food with the name it has in an ordinary supermarket here, never two together. "instead": how many grams of it do what 100g of the old one does.
- Say nothing about health or nutrition. That isn't the question.

Answer with one line of JSON and nothing else:
{"does":"...","ideas":[{"idea":1,"fit":"close","changes":"...","how":"..."}],"more":[{"name":"...","fit":"different","changes":"...","how":"...","instead":100}]}`;

const payload = (system, question, temperature) => ({
  contents: [{ parts: [{ text: question }] }],
  systemInstruction: { parts: [{ text: system }] },
  generationConfig: { temperature, topK: 32, topP: 0.9, responseMimeType: 'application/json' },
});

const amounts = ({ calories, protein, fat, carbs }) => `${Math.round(calories)} kcal, ${Math.round(protein)}g protein, ${Math.round(fat)}g fat, ${Math.round(carbs)}g carbs`;
const dollars = (value) => `$${value.toFixed(2)}`;
const aboutThem = ({ age, gender, weight, height, goal }) => `${gender}, ${age} years, ${height}cm, ${weight}kg, goal ${String(goal).replace(/_/g, ' ')}`;

/** The meals a day has: "Breakfast", "Lunch", "Dinner" and up to two of "Snack". */
const mealsFor = (occasions) => MEALS[occasions] || MEALS[3];

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
/** "December, summer": in Australia, where the shops are. */
const seasonOn = (date) => { const month = date.getUTCMonth(); return `${MONTHS[month]}, ${['summer', 'autumn', 'winter', 'spring'][Math.floor(((month + 1) % 12) / 3)]}`; };

/**
 * Asks for the dishes and the shopping list for all days together.
 * @param {{ days: number, formData: object, targets: object, now?: Date }} ask - targets: a day's { calories, protein, fat, carbs }
 */
function weekPrompt({ days, formData, targets, now = new Date() }) {
  const { store, costPriority, mealVariety, pantry } = formData, cuisine = withoutPrivate(formData.cuisine), { from } = budgetFor(costPriority, days);
  const { wished, flavours, aim } = shopSizeFor(costPriority, { variety: mealVariety, days });
  const all = Object.fromEntries(Object.entries(targets).map(([kind, value]) => [kind, value * days]));
  return payload(SHOPPER, [
    `${days === 1 ? '1 day' : `${days} days`}, with these meals: ${mealsFor(parseInt(formData.eatingOccasions, 10)).join(', ')}.`,
    `Each day: ${amounts(targets)}.${days > 1 ? ` All ${days} days: ${amounts(all)}.` : ''}`,
    describeNeeds(needsIn(formData)),
    cuisine && `They ask for: ${cuisine}`,
    describeFocus(focusIn(formData), { limits: needsIn(formData), formData, days }),
    pantry?.trim() && `Already at home: ${pantry.trim()}. It costs nothing, so use what fits. Put that on the list too, with "home":true.`,
    `Budget: ${said(SHOPPING, costPriority, 'Best Value')}. The whole shop should come to about $${Math.round(aim || from)}.`,
    `Variety: ${said(VARIETY, mealVariety, 'Balanced Variety')}.`,
    `The list: ${wished} foods, at most ${flavours} of them for flavour.`,
    `For: ${aboutThem(formData)}. Shops at ${store}, in ${seasonOn(now)} in Australia.`,
  ].filter(Boolean).join('\n'), 0.6);
}

/**
 * Asks which foods are worth a better product.
 * @param {{ formData: object, room: number, foods: object[] }} ask - room: dollars there are for it. foods: [{ name, needed, now: the
 *   product, cost, options: [{ product, extra: what it adds to the bill }] }]
 */
function swapPrompt({ formData, room, foods }) {
  const named = ({ name, size }) => `${name}${name.includes(size) ? '' : ` ${size}`}`;
  return payload(SWAPPER, [
    `They want ${said(SHOPPING, formData.costPriority, 'Best Value')}.`,
    `For: ${aboutThem(formData)}.`,
    `Money left: about $${Math.round(room)}.`,
    ...foods.flatMap(({ name, needed, now, cost, options }, i) => [
      `${i + 1}. ${name}, ${needed}. Now: ${named(now)}, ${dollars(cost)}. Options:`,
      ...options.map(({ product, extra }, j) => `   ${j + 1}. ${named(product)}: ${dollars(Math.abs(extra))} ${extra < 0 ? 'less' : 'more'}`),
    ]),
  ].join('\n'), 0.3);
}

const EGG = 50; // grams, as in utils/transforms.js
const round = (amount) => (amount < 20 ? Math.max(1, Math.round(amount)) : amount < 200 ? Math.round(amount / 5) * 5 : Math.round(amount / 10) * 10);
/** "rolled oats: 90g", "free range eggs: 3 eggs", "canned chickpeas: 160g (plant iron)" */
function onTheList({ key, amount, unit, good }) {
  const eggs = /\beggs?\b(?! (?:whites?|yolks?|noodles?))/i.test(key) && Math.max(1, Math.round(amount / EGG));
  return `- ${key}: ${eggs ? `${eggs} ${eggs === 1 ? 'egg' : 'eggs'}` : `${round(amount)}${unit}`}${good?.length > 0 ? ` (${good.join(', ')})` : ''}`;
}

/**
 * Asks for one day of meals.
 * @param {object} ask
 * @param {number} ask.day
 * @param {number} ask.days
 * @param {object} ask.formData
 * @param {object} ask.targets - The day's { calories, protein, fat, carbs }
 * @param {{ main: object, snack: object, dinner?: object }} ask.perMeal - The same for one main meal and one snack, and for a lighter dinner
 * @param {object[]} ask.foods - The day's part of the shop: [{ key, role, amount, unit, asked, good }]. good: see goodFor() in utils/nutrients.js
 * @param {string[]} [ask.dishes] - What the menu has for the day
 */
function mealPlanPrompt({ day, days, formData, targets, perMeal, foods, dishes = [] }) {
  const { mealVariety } = formData, cuisine = withoutPrivate(formData.cuisine), meals = mealsFor(parseInt(formData.eatingOccasions, 10));
  const flavours = foods.filter(({ role }) => role === 'flavour'), main = foods.filter((food) => !flavours.includes(food)), asked = foods.filter((food) => food.asked);
  return payload(MEAL_PLANNER, [
    `Meals: ${meals.join(', ')}.`,
    `The day: ${amounts(targets)}.`,
    `Each main meal: about ${amounts(perMeal.main)}.${perMeal.dinner ? ` Dinner is lighter: about ${amounts(perMeal.dinner)}.` : ''}`,
    meals.includes('Snack') && `Each snack: about ${amounts(perMeal.snack)}.`,
    `The foods for the day:\n${main.map(onTheList).join('\n')}`,
    flavours.length > 0 && `For flavour, as much as a dish needs: ${flavours.map(({ key }) => key).join(', ')}.`,
    asked.length > 0 && `They asked for ${asked.map(({ key }) => key).join(', ')}, so each of those has to be in a meal today, in a proper portion.`,
    describeNeeds(needsIn(formData)),
    describeFocus(focusIn(formData), { limits: needsIn(formData), formData, days, isDay: true }),
    dishes.length > 0 && `The dishes they chose: ${dishes.map((dish, i) => `${meals[i]}: ${dish}`).join('; ')}. Keep to these as far as the foods allow, and change what they don't.`,
    cuisine && `They feel like eating: ${cuisine}`,
    `Variety: ${said(VARIETY, mealVariety, 'Balanced Variety')}.`,
    `For: ${aboutThem(formData)}.`,
    days > 1 && `This is day ${day} of ${days}.`,
  ].filter(Boolean).join('\n'), 0.6);
}

/** missing: foods in the meal's name that aren't in it, from notInIt() in utils/dish-check.js. formData: for what they can't eat */
function recipePrompt(meal, missing = [], formData = {}) {
  const needs = describeNeeds(needsIn(formData)), kept = needs ? `\n${needs} So don't mention any of that, not even as an option.` : '';
  const rename = missing.length > 0 ? `\nThat name doesn't fit: there's no ${missing.join(' or ')} in it. Give it a new one.` : '';
  return payload(CHEF, `Write the recipe for "${meal.name}" (${meal.type}, 1 serving).${rename}${kept}\nIngredients:\n${meal.items.map((item) => `- ${describeItem(item)}`).join('\n')}`, 0.4);
}

/** An item of a plan the app has, the way describeItem() reads it. */
const told = ({ key, qty, unit, stateHint }) => describeItem({ key, qty_value: qty, qty_unit: unit, stateHint });

/**
 * Asks how well foods can take another one's place.
 * @param {object} ask
 * @param {string} ask.food - The one that has to go
 * @param {object[]} ask.meals - The dishes it's in, with their items the way the app has them
 * @param {string[]} ask.ideas
 * @param {number} ask.more - How many other ideas are welcome
 * @param {object} ask.needs - What they can't eat: { diet, allergies, avoid }
 */
function swapCoachPrompt({ food, meals, ideas, more, needs }) {
  return payload(SWAP_COACH, [
    `The ingredient: ${food}.`,
    `The dishes:\n${meals.map(({ name, type, items, instructions }, i) => `${i + 1}. "${name}" (${type}): ${items.map(told).join(', ')}.${i === 0 && instructions?.length ? ` Steps: ${instructions.join(' ')}` : ''}`).join('\n')}`,
    describeNeeds(needsIn(needs)),
    ideas.length > 0 && `The ideas:\n${ideas.map((name, i) => `${i + 1}. ${name}`).join('\n')}`,
    more > 0 ? `Give up to ${more} more ideas${ideas.length > 0 ? ' that aren\'t in the list' : ''}, only ones that work well.` : 'No more ideas are needed.',
  ].filter(Boolean).join('\n'), 0.3);
}

/**
 * Asks for a recipe again after one of its foods was replaced.
 * @param {object} meal - With its new items, the way the app has them, and the steps it had
 * @param {{ from: string, to: string, how?: string }} swap - how: what's known about cooking with the new one
 * @param {string[]} [missing] - What the name says that isn't in it anymore
 * @param {string[]} [problems] - What was wrong with the last try
 */
function swapRecipePrompt(meal, { from, to, how }, { missing = [], problems = [], needs } = {}) {
  const cannot = describeNeeds(needsIn(needs));
  return payload(CHEF, [
    `Write the recipe for "${meal.name}" (${meal.type}, 1 serving) again, now with ${to} instead of ${from}.`,
    `Keep the dish and its steps as far as they still fit. Change what's different with ${to}: the cutting, the times, the order, and how to tell it's done.${how ? ` ${how}.` : ''} Don't mention ${from}, or that it was replaced.`,
    missing.length > 0 && `That name doesn't fit: there's no ${missing.join(' or ')} in it. Give it a new one that's close to it.`,
    cannot && `${cannot} So don't mention any of that, not even as an option.`,
    problems.length > 0 && `Your last try couldn't be used: ${problems.join('; ')}.`,
    `The steps it had:\n${(meal.instructions || []).map((step, i) => `${i + 1}. ${step}`).join('\n')}`,
    `Ingredients:\n${meal.items.map((item) => `- ${told(item)}`).join('\n')}`,
  ].filter(Boolean).join('\n'), 0.3);
}

module.exports = { swapCoachPrompt, swapRecipePrompt, weekPrompt, swapPrompt, mealPlanPrompt, recipePrompt, mealsFor, seasonOn };
