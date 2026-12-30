/**
 * utils/plan-prompts.js
 * ======================
 * What the AI is asked while a plan is made: the dishes to choose from, which foods are worth a better product, and the recipe for one
 * dish. All in Gemini's shape. utils/llm-provider.js translates it for OpenAI's models.
 *
 * Who cooks, how it thinks about food and how far it goes is in utils/chef.js, and starts every question about dishes. What's here is the
 * job at hand: what the app needs back, and the rules that it checks. Where those two pull apart, the job comes first (FIRST).
 *
 * The dishes are asked for in two questions at once, breakfasts with snacks and lunches with dinners, since that's twice as quick.
 */

'use strict';

const { describeItem } = require('./amounts');
const { budgetFor, menuSizeFor } = require('./budget');
const { needsIn, notAllowed, describeNeeds } = require('./food-needs');
const { LEVELS, levelsIn, levelOf } = require('./complexity');
const { pickStyles, pickBreakfasts, describeStyles, describeBreakfasts, describeRecent } = require('./flavour-styles');
const { focusIn, describeFocus } = require('./focus');
const { withoutPrivate } = require('./claims');
const { asksForIt, isSlow, slowDishLine, SLOW_RECIPE } = require('./slow-cooking');
const { chefBrain, chefMind, asksForCourses, isCourses, coursesLine, COURSES_RECIPE } = require('./chef');
const { askForNotes } = require('./chef-notes');
const { equipmentIn } = require('./equipment');
const { countryOf } = require('./countries');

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
const said = (choices, choice, usual) => choices[choice] || choices[usual];

// Cheap foods that go in many dishes. Both questions have them, so the breakfasts and the dinners share what's bought.
const BASICS = {
  'Extreme Budget': ['rolled oats', 'full cream milk', 'free range eggs', 'wholemeal bread', 'peanut butter', 'bananas', 'apples', 'potatoes', 'carrots', 'brown onion', 'frozen peas', 'frozen spinach', 'canned diced tomatoes', 'tasty cheese', 'jasmine rice', 'pasta', 'canned beans or lentils', 'chicken thigh fillets', 'beef mince'],
  'Best Value': ['rolled oats', 'low fat milk', 'free range eggs', 'wholemeal bread', 'greek yoghurt', 'bananas', 'potatoes', 'carrots', 'brown onion', 'frozen vegetables', 'canned diced tomatoes', 'tasty cheese', 'rice', 'pasta', 'canned beans', 'chicken', 'beef mince'],
  'Quality Focus': ['free range eggs', 'milk', 'wholegrain bread', 'greek yoghurt', 'seasonal fruit', 'potatoes', 'onions', 'rice', 'pasta'],
};

const COOK = `THE JOB: DISHES FOR ONE PERSON'S MEAL PLAN
You think up the dishes. An app then looks up what every food costs at their supermarket today, picks the dishes that fit the budget and the targets best, sets the exact portions and has the recipes written.

WHAT COMES FIRST when two things pull apart
1. What they can't eat, and what's safe.
2. What they ask for.
3. How involved each meal may be, the budget, and what the shop has. Your best work fits inside that: a small budget or ten minutes asks for a better idea, not for a poorer dish.
4. Your own ideas.

A DISH
- It has a root in something that people really make and love. Find that first, then make it yours, and then write down what goes in it. Never the other way around: foods that are cheap, healthy or left over don't make a dish. If it would puzzle people on a table or in a cafe, leave it out.
- "name": what a good cafe or restaurant would call it, in 2 to 7 words: how it's cooked or seasoned, the main food, and what comes with it. Only foods that are in it. No "healthy", "power" or "protein".
- "foods": everything that goes in it for one person and one meal, the main thing first and its seasonings last, with how much of each: grams, or ml for liquids. Rice, pasta, oats and lentils dry, meat and fish raw, canned beans drained. Whole eggs, slices of bread, wraps and pieces of fruit by how many: "free range eggs":2, "wholemeal bread":2, "bananas":1.
- The sauce, the crunch and the finish are foods too. What isn't in "foods" can't be used by whoever writes the recipe, so put in what the dish needs to be complete: pasta with its sauce, a salad with its dressing, meat with its side, a pie with its topping, porridge with three times as much milk as oats.
- Name a food the way its supermarket label does: "chicken thigh fillets", "low fat milk", "canned chickpeas", "ground cumin". The same food has the same name in every dish.
- "olive oil" is what it's fried, roasted or dressed in. Leave out water, salt and pepper, they go without saying. Nobody has anything else at home, unless they say so.

SEASONING, IN AMOUNTS FOR ONE PERSON
- A savoury dish has something deep, something sour (lemon, lime, vinegar, yoghurt, tomatoes) and something fresh, creamy or crunchy. A sweet one has a spice, citrus, cocoa or honey.
- All the seasonings in a dish come from one kitchen, or from two that share a border: never soy sauce with oregano, or curry powder with parmesan.
- Garlic 5 (a clove), fresh ginger 5, a ground spice 1 to 3, a dried herb 1, fresh herbs 5 to 15, soy or fish sauce 10 to 15, lemon, lime or vinegar 10 to 25, curry paste 25, tomato paste 15, stock 150 to 400.
- Seasonings last for weeks, so a few of them can turn the same basics into very different dishes.
`;

const EARLY = `
BREAKFASTS
- What people here really eat in the morning: porridge, overnight oats, yoghurt with muesli, eggs or beans on toast, an omelette, pancakes, a breakfast wrap.
- Sweet or savoury, never both. There's no cheese, garlic, onion or oil in porridge, a smoothie, or anything else with fruit in it.

SNACKS
- One simple idea with 2 to 4 foods that's ready in 10 minutes or made ahead: fruit with nut butter, yoghurt with fruit and nuts, toast with a topping, a smoothie, cheese with an apple and crackers, vegetable sticks with a dip, boiled eggs on toast, a toasted sandwich. What anybody would be happy to have at four in the afternoon.
- Fruit goes on bread or in a wrap only with something that holds it, such as peanut butter or ricotta. Never two kinds of fruit in a wrap, and never fruit with a hard cheese in one.
- It isn't what's left over from the other meals.`;

const MAINS = `
LUNCHES AND DINNERS
- Each is a proper meal with protein, something starchy such as potatoes, rice, pasta, noodles or bread, plenty of vegetables, and a sauce, gravy or dressing. Oats are for breakfast.
- Mix the kinds of dishes: something from the oven, a stir-fry, a curry or a stew, a soup, pasta or noodles, a salad that's a meal, something in a wrap or on toast. No main food cooked the same way twice.
- Fresh food that's bought for one dish only is mostly wasted, so use it in two or three, each time in another way.
- Where it suits the dish, put foods together that help each other: tomatoes, capsicum, lemon or broccoli with beans, lentils or spinach, since vitamin C helps the body take up iron from plants. The dish comes first.`;

const ANSWER = `
Answer with one line of JSON and nothing else. "asked": true only for a dish they ask for by name, or that's made of a food they ask for; leave it out for all others:
{"dishes":[{"meal":"Breakfast","name":"...","foods":{"rolled oats":80,"low fat milk":250,"...":1},"asked":true}]}`;

// Different seasonings on a small budget, as [a few days, a week]: for the breakfasts and snacks, and for the lunches and dinners
const FEW_JARS = { early: [2, 3], mains: [6, 9] }, LONG = 5;
const FEW_DAYS_JARS = { early: 3, mains: 9 }; // and on a larger one, for a plan that isn't long

const A_BIG_MEAL = 800, FILLING = ['pasta', 'rice', 'bread', 'oats', 'cheese', 'nuts', 'peanut butter', 'olive oil']; // kcal

const levelLine = (type, level) => { const { menu, foods, tastes } = LEVELS[level], isEarly = type === 'Breakfast'; return `${type} is ${level}: ${menu}. ${foods.join(' to ')} foods and ${isEarly ? Math.floor(tastes[0] / 2) : tastes[0]} to ${tastes[1]} seasonings.`; };

const SWAPPER = `You are an expert dietitian and a careful shopper. Someone's shopping is worked out with the cheapest product for every food. There's some money left, and you decide which foods are worth a better one.

- Only choose a product that's clearly better for them or better to eat: more protein, more fibre, less sugar, salt or additives, a better cut, more of the food itself in it, fresher, free range, or a taste they'd notice.
- Never pay for a brand name or a nicer pack. Where a better one adds little, keep the cheap one: rice, pasta, oats, flour, sugar, canned beans, frozen vegetables.
- Put the swap that's worth the most first. An app makes them in that order until the money is spent, so there can be a few too many.
- "food" and "option" are the numbers in the list. "why" says what they get for the money, in at most 8 plain words: "More protein per 100g", "Free range, with more flavour".

Answer with one line of JSON and nothing else. No swaps at all is fine too:
{"swaps":[{"food":3,"option":2,"why":"..."}]}`;

/**
 * The rules for a recipe: the chef, how involved it is, and what the app checks. Without a level it's written like an intermediate one, with
 * nothing said about the time.
 * slowly: it's a braise or a stew that takes hours. courses: it's a menu by itself. thinking: from utils/thinking.js
 */
function chefFor(level, { slowly = false, courses = false, thinking = 'instant' } = {}) {
  const notes = askForNotes(thinking);
  return `${chefBrain(thinking, 'recipe')}

THE JOB: ONE RECIPE
The dish, its ingredients and their amounts are decided, and bought. You make the most of exactly those, for a home cook who wants to make it again. How involved it may be, below, is what they picked themselves: be as good as you can within it, never longer.
${LEVELS[level] && !courses ? `
HOW INVOLVED IT IS: ${level.toUpperCase()}
${LEVELS[level].recipe}
` : ''}${courses ? `
${COURSES_RECIPE}
` : ''}${slowly ? `
${SLOW_RECIPE}
` : ''}
AT THE STOVE
- Season while cooking, not only at the end: each part of the dish gets its own salt, spice or sauce.
- Let things brown. A hot pan, meat patted dry, and room between the pieces. Loosen what sticks to the pan with a little of the stock, vinegar, lemon juice or measured water, and keep it as sauce.
- Ground spices and pastes go in the hot oil for about 30 seconds, until they smell, before anything wet. Dried herbs go in early, and fresh ones at the very end. Garlic burns, so it goes in after the onion.
- Something sour, such as lemon, lime or vinegar, goes in last, off the heat. Then finish with what's fresh, creamy or crunchy.
- End by having them taste it, and say which ingredient from the list to add a little more of if it's flat.
- Use ordinary home equipment: a stove, an oven, pans. When they've said what they have or don't have, use that, with the heat and times that go with it.
- Only do what suits the dish: a bowl of muesli has nothing to brown.

THE RULES
- "name": the name you're given. When you're told it doesn't fit, a short new one that names only foods on the ingredient list.
- "description": one appetising sentence that says how the dish tastes and what makes it worth making. Mention only foods on the ingredient list.
- "instructions": the steps in cooking order, each one to three short sentences that say what to do, how hot, how long, and what it should look like.
- "minutes": how long it takes in all, from the first cut to the table. Leave out hours that nobody stands by for, such as soaking overnight.
${notes.rules}- Use every ingredient on the list in the steps, by its name, and nothing that isn't on it, not even as an option or a garnish. That goes for oil, salt, pepper, herbs, spices and sauces too. Use the amounts listed.
- Only water can be added. Every time you use water, say how much in ml or L: "Simmer the rice in 160ml water", "Boil the pasta in 1L water". Rice, pasta and other grains always get their own amount of water, never "according to the packet". Stock on the list counts as part of it.
- "water": all the water the steps use together, in ml. 0 when there is none.
- The amounts of rice, pasta and other grains are dry, unless the list says cooked. Say so in the step: "80g dry rice".
- Meat, poultry, fish or eggs: say how to tell they're cooked through, with the safe internal temperature for meat and poultry. Leave this out when there are none.
- Fresh fruit, vegetables and herbs: say to wash them, but not what's peeled anyway, such as bananas, oranges, onions and garlic.
- Never tell anyone to wash or rinse raw meat, poultry, fish or eggs: that spreads bacteria. Say to pat meat dry with paper towel if it needs it, and once, right after it's cut or seasoned raw, to wash hands, knife and board. That's for raw meat, poultry and fish only, not for garlic, beans or anything else.

Answer with one line of JSON and nothing else:
{"name":"...","description":"...","instructions":["...","..."],"minutes":25,"water":160${notes.shape}}`;
}

const SWAP_COACH = `${chefMind}

THE JOB: ANOTHER INGREDIENT
Someone wants one ingredient out of the dishes they've planned, and asks what can take its place. You judge a list of ideas for exactly these dishes.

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
/** "December, summer": in Australia and New Zealand, where the shops are. */
const seasonOn = (date) => { const month = date.getUTCMonth(); return `${MONTHS[month]}, ${['summer', 'autumn', 'winter', 'spring'][Math.floor(((month + 1) % 12) / 3)]}`; };

/** What makes this plan another one than the last: the kitchens it cooks from, and its kinds of breakfast. recent: from recentIn() */
function ideasFor({ days, formData, recent = { dishes: [], styles: [] }, random = Math.random }) {
  const limits = needsIn(formData);
  return { styles: pickStyles({ days, formData, limits, recent, random }), breakfasts: pickBreakfasts({ days, formData, limits, random, level: levelsIn(formData).Breakfast }), recent };
}

const EARLY_MEALS = ['Breakfast', 'Snack'], MOST_IN_ONE = 10; // dishes in one answer: more take too long to write
const NAMES = { Breakfast: ['breakfast', 'breakfasts'], Lunch: ['lunch', 'lunches'], Dinner: ['dinner', 'dinners'], Snack: ['snack', 'snacks'] };
const countOf = (type, count) => `${count} ${NAMES[type][count === 1 ? 0 : 1]}`;

/** The questions a menu is asked in, as the kinds of meal in each: [['Breakfast', 'Snack'], ['Lunch', 'Dinner']], or each by itself for a long plan. */
function menuParts(repeats) {
  const types = Object.keys(repeats), sum = (list) => list.reduce((all, type) => all + repeats[type].ask, 0);
  return [types.filter((type) => EARLY_MEALS.includes(type)), types.filter((type) => !EARLY_MEALS.includes(type))].flatMap((part) => (sum(part) > MOST_IN_ONE ? part.map((type) => [type]) : [part])).filter((part) => part.length > 0);
}

/**
 * Asks for some of the dishes to choose from.
 * @param {object} ask
 * @param {string[]} ask.types - The kinds of meal, from menuParts()
 * @param {number} ask.days
 * @param {object} ask.formData
 * @param {{ main: object, snack: object, dinner?: object }} ask.perMeal - What one main meal and one snack come to, and a lighter dinner
 * @param {object} [ask.ideas] - From ideasFor(): what makes this plan another one than the last
 * @param {{ advice: string, isTight: boolean }} [ask.spend] - From adviceFor() in utils/budget.js: how to shop for the money there is
 * @param {string[]} [ask.wishes] - What they ask for that belongs in these meals, in their words
 * @param {string} [ask.thinking] - How far the chef goes: a level from utils/thinking.js
 * @param {boolean} [ask.isElsewhere] - What they ask for is all for the other meals
 */
function menuPrompt({ types, days, formData, perMeal, spend = null, ideas = ideasFor({ days, formData }), wishes = [], isElsewhere = false, thinking = 'instant', now = new Date() }) {
  const { store, costPriority, mealVariety, pantry } = formData, cuisine = withoutPrivate(formData.cuisine), levels = levelsIn(formData), limits = needsIn(formData), isEarly = types.some((type) => EARLY_MEALS.includes(type)), advice = spend?.advice || costPriority, isTight = Boolean(spend?.isTight), isSmall = isTight || advice === 'Extreme Budget';
  const { repeats } = menuSizeFor(costPriority, { variety: mealVariety, days, meals: mealsFor(parseInt(formData.eatingOccasions, 10)) }), { from, to } = budgetFor(costPriority, days), main = types.filter((type) => type !== 'Snack');
  const basics = said(BASICS, advice, 'Best Value').filter((food) => !notAllowed(food, limits)), sizeOf = (type) => (type === 'Snack' ? perMeal.snack : (type === 'Dinner' && perMeal.dinner) || perMeal.main), size = (type) => amounts(sizeOf(type));
  return payload(`${chefBrain(thinking, 'menu')}\n\n${COOK}${isEarly ? EARLY : MAINS}\n${ANSWER}`, [
    `Write ${types.map((type) => countOf(type, repeats[type].ask)).join(' and ')} to choose from, your best ideas first. Each is another dish.`,
    ...types.map((type) => `One ${NAMES[type][0]}: about ${size(type)}.`),
    'The app sets the exact portions, so the balance matters more than the numbers.',
    main.some((type) => sizeOf(type).calories >= A_BIG_MEAL) && `Those are big meals. They get there with foods that have a lot in them, such as ${FILLING.filter((food) => !notAllowed(food, limits)).join(', ')}, so each still fits on one plate: no more than 400g of potatoes, or 300g of vegetables.`,
    describeNeeds(limits),
    wishes.length > 0 && `They ask for: ${wishes.join('; ')}. Every one of those is a dish here, whatever the budget is, made the way people know and love it.`,
    wishes.some(asksForIt) && slowDishLine(!notAllowed('diced beef', limits)),
    ...wishes.filter(asksForCourses).slice(0, 1).map(coursesLine),
    cuisine && !isElsewhere && `What they said they feel like eating: "${cuisine}". The rest suits that too.`,
    ...main.map((type) => levelLine(type, levelOf(levels, type))),
    isSmall && main.some((type) => levels[type] === 'advanced') && 'On this budget an advanced dish is about technique, time and spices, and not about dearer foods.',
    types.includes('Snack') && 'Snacks are always simple.',
    isEarly ? types.includes('Breakfast') && describeBreakfasts(ideas.breakfasts) : describeStyles(ideas.styles, { days, formData }),
    describeRecent(ideas.recent),
    describeFocus(focusIn(formData), { limits, formData: { ...formData, costPriority: isSmall ? 'Extreme Budget' : advice }, days }),
    pantry?.trim() && `Already at home: ${pantry.trim()}. It costs nothing, so use what fits.`,
    `Budget: ${said(SHOPPING, advice, 'Best Value')}. All food for ${days === 1 ? 'the day' : `the ${days} days`} comes to $${from} to $${to}, and only whole packs are sold. ${isTight ? 'That\'s little money for this much food: each dish is built on what gives a lot for its price, and gets its taste from how it\'s cooked. ' : ''}So the dishes share what they're made of, with these other meals too: ${basics.join(', ')}. ${isSmall ? 'Nearly everything comes from that list, with one or two other foods in a dish at most.' : 'Add what makes each dish good.'}`,
    isSmall && `Every jar costs about $2 as well. So all of these dishes together take no more than ${FEW_JARS[isEarly ? 'early' : 'mains'][days >= LONG ? 1 : 0]} different seasonings, and nothing's bought for a few grams of it: ${isEarly ? 'a ripe banana sweetens a porridge as well as honey does' : 'olive oil does what butter does'}.`,
    !isSmall && days < LONG && `It's only a few days, and every jar and every bunch of herbs is paid in full, at $2 to $4 each. So all of these dishes together take no more than ${FEW_DAYS_JARS[isEarly ? 'early' : 'mains']} different seasonings and fresh herbs: one that's in a dish is in another one too, and nothing's bought for a few grams of it.`,
    `For: ${aboutThem(formData)}. Shops at ${store}, in ${seasonOn(now)} in ${countryOf(store).name}.`,
  ].filter(Boolean).join('\n'), 0.7);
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

const aboutDish = ({ name, items }, thinking) => ({ slowly: isSlow(name, items.map(({ key }) => key)), courses: isCourses(name), thinking });

/**
 * missing: foods in the meal's name that aren't in it, from notInIt() in utils/dish-check.js. formData: for what they can't eat and what they
 * said about their kitchen. thinking: a level from utils/thinking.js
 */
function recipePrompt(meal, missing = [], formData = {}, thinking = 'instant') {
  const needs = describeNeeds(needsIn(formData)), kept = needs ? `\n${needs} So don't mention any of that, not even as an option.` : '';
  const rename = missing.length > 0 ? `\nThat name doesn't fit: there's no ${missing.join(' or ')} in it. Give it a new one.` : '', kitchen = equipmentIn(formData.cuisine), theirs = kitchen ? `\nAbout their kitchen they said: "${kitchen}".` : '';
  return payload(chefFor(meal.level, aboutDish(meal, thinking)), `Write the recipe for "${meal.name}" (${meal.type}, 1 serving).${rename}${kept}${theirs}\nIngredients:\n${meal.items.map((item) => `- ${describeItem(item)}${item.aside ? ', on the side' : ''}`).join('\n')}`, 0.4);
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
function swapRecipePrompt(meal, { from, to, how }, { missing = [], problems = [], needs, thinking = 'instant' } = {}) {
  const cannot = describeNeeds(needsIn(needs));
  return payload(chefFor(meal.level, aboutDish(meal, thinking)), [
    `Write the recipe for "${meal.name}" (${meal.type}, 1 serving) again, now with ${to} instead of ${from}.`,
    `Keep the dish and its steps as far as they still fit. Change what's different with ${to}: the cutting, the times, the order, and how to tell it's done.${how ? ` ${how}.` : ''} Don't mention ${from}, or that it was replaced.`,
    missing.length > 0 && `That name doesn't fit: there's no ${missing.join(' or ')} in it. Give it a new one that's close to it.`,
    cannot && `${cannot} So don't mention any of that, not even as an option.`,
    problems.length > 0 && `Your last try couldn't be used: ${problems.join('; ')}.`,
    `The steps it had:\n${(meal.instructions || []).map((step, i) => `${i + 1}. ${step}`).join('\n')}`,
    `Ingredients:\n${meal.items.map((item) => `- ${told(item)}`).join('\n')}`,
  ].filter(Boolean).join('\n'), 0.3);
}

module.exports = { swapCoachPrompt, swapRecipePrompt, ideasFor, menuParts, menuPrompt, swapPrompt, recipePrompt, mealsFor, seasonOn };
