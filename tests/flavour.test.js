'use strict';
// Food that tastes of something, and not the same every time: which flavours a plan goes for, what each dish is seasoned with, and what
// the AIs hear about it.

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { openKitchen, makePlan, cook, LIST } = require('./stand-ins/kitchen');
const { STYLES, BREAKFASTS, pickStyles, pickBreakfasts, describeStyles, describeRecent, recentIn } = require('../utils/flavour-styles');
const { spoonful, measured, tastesIn, seasoned, orderOfTastes, isNamedAfter } = require('../utils/seasoning');
const { tidyWeek, matcherFor } = require('../utils/week-list');
const { needsIn, notAllowed } = require('../utils/food-needs');
const { weekPrompt, mealPlanPrompt, recipePrompt } = require('../utils/plan-prompts');
const { tableFacts } = require('../utils/nutrition-facts');
const { isForTaste, plateFor } = require('../utils/fit-portions');

const FORM = { store: 'Coles', costPriority: 'Best Value', mealVariety: 'Balanced Variety', eatingOccasions: '3', cuisine: '', gender: 'male', age: 30, height: 180, weight: 75, goal: 'maintain' };
const TARGETS = { calories: 2400, protein: 140, fat: 75, carbs: 290 };
/** Numbers that look random and are the same every time. */
const dice = (seed) => () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
const ids = (styles) => styles.map(({ id }) => id);

// ── Which flavours a plan goes for ──
test('a longer plan and a larger budget have more kinds of food, and a plan of one day has more than one', () => {
  const many = (more) => pickStyles({ days: 7, formData: FORM, random: dice(5), ...more }).length;
  assert.ok(many({ days: 1 }) >= 2);
  assert.ok(many({ days: 1 }) <= many({ days: 3 }) && many({ days: 3 }) <= many({}));
  assert.ok(many({ formData: { ...FORM, costPriority: 'Extreme Budget' } }) < many({ formData: { ...FORM, costPriority: 'Quality Focus' } }));
  assert.ok(many({ formData: { ...FORM, mealVariety: 'High Repetition' } }) < many({ formData: { ...FORM, mealVariety: 'Low Repetition' } }));
});
test('two plans in a row go for other flavours', () => {
  const plans = Array.from({ length: 12 }, (_, i) => ids(pickStyles({ days: 7, formData: FORM, random: dice(101 + 977 * i) })));
  assert.ok(new Set(plans.map((plan) => [...plan].sort().join())).size >= 9, JSON.stringify(plans));
  assert.ok(new Set(plans.flat()).size >= 10, 'most of them get their turn');
  for (let i = 0; i < 20; i += 1) {
    const last = ids(pickStyles({ days: 7, formData: FORM, random: dice(7 + i) })), next = ids(pickStyles({ days: 7, formData: FORM, random: dice(700 + i), recent: { dishes: [], styles: last } }));
    assert.deepEqual(next.filter((id) => last.includes(id)), [], `${last} then ${next}`);
  }
});
test('on a small budget they share their jars', () => {
  const jars = (costPriority) => { let sum = 0; for (let i = 0; i < 60; i += 1) { const styles = pickStyles({ days: 7, formData: { ...FORM, costPriority }, random: dice(31 + 13 * i) }); sum += new Set(styles.flatMap((style) => style.jars)).size / styles.length; } return sum / 60; };
  assert.ok(jars('Extreme Budget') < jars('Quality Focus'), `${jars('Extreme Budget')} and ${jars('Quality Focus')} a style`);
});
test('someone who asks for a kitchen gets that one, and nothing else is put next to it', () => {
  const of = (cuisine) => ids(pickStyles({ days: 7, formData: { ...FORM, cuisine }, random: dice(3) }));
  assert.deepEqual(of('Mexican street food — burrito bowls, carnitas tacos, enchiladas'), ['mexican']);
  assert.deepEqual(of('Japanese for 2 days, then Italian').sort(), ['italian', 'japanese']);
  assert.ok(of('Spicy Thai street food — pad krapao, tom yum, green curry').includes('thai'));
  assert.ok(of('Mediterranean — grilled halloumi, herb-crusted fish, fresh salads').includes('greek'));
  assert.ok(of('steak and mushrooms').length >= 3); // a food, not a kitchen
  assert.ok(!of('anything but Indian, I\'m sick of curry').includes('indian'));
});
test('nobody is given a flavour they can\'t have', () => {
  for (const needs of [{ allergies: ['fish'] }, { allergies: ['soy'] }, { diet: 'vegan' }, { diet: 'vegan', allergies: ['gluten', 'soy', 'sesame'] }, { avoid: 'garlic, coriander' }]) {
    const limits = needsIn(needs);
    for (let i = 0; i < 25; i += 1) {
      const styles = pickStyles({ days: 7, formData: { ...FORM, ...needs }, limits, random: dice(11 + i) }), said = describeStyles(styles, { days: 7, limits, formData: FORM });
      assert.ok(styles.length >= 2, JSON.stringify(needs));
      for (const { jars, more } of styles) for (const food of [...jars, ...more]) assert.equal(notAllowed(food, limits), null, `${food} for ${JSON.stringify(needs)}`);
      for (const { jars } of styles) assert.ok(jars.length >= 2, `${JSON.stringify(jars)} for ${JSON.stringify(needs)}`);
      assert.ok(said.length > 0);
    }
    for (const breakfast of pickBreakfasts({ days: 7, formData: { ...FORM, ...needs }, level: 'intermediate', limits, random: dice(9) })) assert.equal(notAllowed(breakfast, limits), null, breakfast);
  }
});
test('every seasoning it names is one that shops sell, with numbers or a label, and used by the spoon', async () => {
  const LABEL_ONLY = /gochujang|harissa|chipotle|five spice|dukkah|sumac|cajun|coconut milk/; // checked with the label of what's bought
  for (const { id, jars, more, pattern } of STYLES) {
    assert.ok(jars.length >= 3 && more.length >= 3 && pattern instanceof RegExp, id);
    for (const food of [...jars, ...more]) if (!LABEL_ONLY.test(food)) assert.equal((await tableFacts(food)).source, 'table', `${food} (${id})`);
    for (const food of jars) assert.ok(isForTaste(food) || /sesame oil/.test(food), `${food} (${id})`);
  }
  assert.equal(new Set(ids(STYLES)).size, STYLES.length);
});
test('breakfast isn\'t the same three things either', () => {
  const of = (level, seed) => pickBreakfasts({ days: 7, formData: FORM, level, random: dice(seed) });
  for (const level of Object.keys(BREAKFASTS)) { assert.ok(of(level, 1).length >= 3); assert.equal(new Set(of(level, 1)).size, of(level, 1).length); assert.ok(of(level, 1).every((one) => BREAKFASTS[level].includes(one))); }
  assert.notDeepEqual(of('simple', 1), of('simple', 4242));
  assert.equal(pickBreakfasts({ days: 1, formData: FORM, level: 'simple', random: dice(2) }).length, 1);
});

// ── What they had lately ──
test('dishes from the last plans aren\'t made again, and what the app sends is only taken as names', () => {
  const recent = recentIn({ dishes: ['Berry Overnight Oats', ' ', 7, null, 'x'.repeat(500), 'Lemon\nChicken "}]', ...Array.from({ length: 100 }, (_, i) => `Dish ${i}`)], styles: ['greek', 'nonsense', 4] });
  assert.ok(recent.dishes.length <= 40 && recent.dishes.every((dish) => typeof dish === 'string' && dish.length <= 60 && !/["\n{}[\]]/.test(dish)), recent.dishes.join('|'));
  assert.deepEqual(recent.styles, ['greek']);
  assert.match(describeRecent(recent), /Berry Overnight Oats/);
  assert.match(describeRecent(recent), /other dishes/i);
  for (const nothing of [undefined, null, {}, { dishes: 'x' }]) { assert.deepEqual(recentIn(nothing), { dishes: [], styles: [] }); assert.equal(describeRecent(recentIn(nothing)), ''); }
  assert.doesNotMatch(describeRecent(recentIn({ dishes: ['Libido Boosting Oysters'] })), /libido/i);
});

// ── What the AIs hear ──
const asked = (more = {}) => weekPrompt({ days: 7, formData: FORM, targets: TARGETS, random: dice(77), ...more });
test('the list is asked for with this plan\'s flavours, and without a dish to copy', () => {
  const { contents, systemInstruction } = asked(), question = contents[0].parts[0].text, rules = systemInstruction.parts[0].text;
  assert.match(question, /Flavours for this plan: /);
  assert.match(question, /Breakfasts this time: /);
  assert.notEqual(question, asked({ random: dice(4321) }).contents[0].parts[0].text);
  assert.match(question, /\d+ foods, and \d+ more that are only there for their taste/);
  for (const text of [rules, mealPlanPrompt({ day: 1, days: 1, formData: FORM, targets: TARGETS, perMeal: { main: TARGETS, snack: TARGETS }, foods: [] }).systemInstruction.parts[0].text]) assert.doesNotMatch(text, /Overnight Oats|Lemon Chicken/i);
  assert.match(rules, /"taste"/);
  assert.match(asked({ recent: { dishes: ['Berry Overnight Oats'], styles: [] } }).contents[0].parts[0].text, /Berry Overnight Oats/);
});
test('the ones that cook hear how food gets its taste', () => {
  const planner = mealPlanPrompt({ day: 1, days: 1, formData: FORM, targets: TARGETS, perMeal: { main: TARGETS, snack: TARGETS }, foods: [] }).systemInstruction.parts[0].text;
  assert.match(planner, /sour/i); assert.match(planner, /stock 1\d0 to \d00ml/i); assert.match(planner, /one kitchen/i);
  const chef = recipePrompt({ name: 'Rice', type: 'Lunch', level: 'intermediate', items: [{ key: 'jasmine rice', qty_value: 80, qty_unit: 'g' }] }).systemInstruction.parts[0].text;
  assert.match(chef, /spices.*hot oil/i); assert.match(chef, /sour.*last/i); assert.match(chef, /taste it/i);
});

// ── The menu says what each dish tastes of ──
const row = (key, role, amount, days = [1, 2], more) => ({ key, role, amount, days, pack: 500, price: 3, ...more });
const MENU = [[{ dish: 'Cinnamon Porridge', taste: ['ground cinnamon'] }, { dish: 'Tuna Pasta', taste: ['garlic', 'lemon', 'salt', 'olive oil'] }, { dish: 'Chicken Souvlaki', taste: ['Garlic', 'lemon', 'dried oregano'] }], ['Plain Toast', { name: 'Egg Rice', taste: 'soy sauce' }, { dish: 'Lentil Dal', taste: ['garlic', 'ground cumin', 'motor oil'] }]];
const FOODS = [row('rolled oats', 'carbs', 200), row('chicken thigh', 'protein', 300), row('garlic', 'flavour', 10, [1]), row('ground cinnamon', 'flavour', 2, [1]), row('dried oregano', 'flavour', 2, [1]), row('soy sauce', 'flavour', 15, [2]), row('lemon', 'flavour', 60, [1])];
const tidy = (more) => tidyWeek({ menu: MENU, foods: FOODS }, { days: 2, meals: 3, ...more });

test('each dish knows which foods on the list it gets its taste from', () => {
  const { menu } = tidy();
  assert.deepEqual(menu[0].map(({ name, taste }) => [name, taste]), [['Cinnamon Porridge', ['ground cinnamon']], ['Tuna Pasta', ['garlic', 'lemon']], ['Chicken Souvlaki', ['garlic', 'lemon', 'dried oregano']]]);
  assert.deepEqual(menu[1].map(({ name, taste }) => [name, taste]), [['Plain Toast', []], ['Egg Rice', ['soy sauce']], ['Lentil Dal', ['garlic', 'ground cumin']]]);
});
test('a seasoning a dish needs is on the list, also when the AI forgot to put it there', () => {
  const { foods } = tidy(), cumin = foods.find(({ key }) => key === 'ground cumin');
  assert.deepEqual([cumin.role, cumin.days, cumin.atHome], ['flavour', [2], false]);
  assert.ok(cumin.amount >= 1 && cumin.amount <= 5);
  assert.ok(!foods.some(({ key }) => /motor/.test(key))); // that's no seasoning
  assert.deepEqual(foods.find(({ key }) => key === 'garlic').days, [1, 2]);
  assert.ok(!tidy({ limits: needsIn({ avoid: 'cumin' }) }).foods.some(({ key }) => /cumin/.test(key)));
  assert.equal(tidy({ pantry: 'cumin' }).foods.find(({ key }) => key === 'ground cumin').atHome, true);
});
test('the seasonings that go in most dishes come first, after the foods', () => {
  const { foods } = tidy(), at = foods.findIndex(({ role }) => role === 'flavour');
  assert.ok(foods.slice(at).every(({ role }) => role === 'flavour'));
  assert.deepEqual(foods.slice(at, at + 2).map(({ key }) => key), ['garlic', 'lemon']); // three dishes and two
});
test('they come in the order that gives every lunch and dinner two of its own soonest, and it says how many that takes', () => {
  const dish = (...taste) => ({ name: 'A dish', taste }), chilli = dish('garlic', 'cumin', 'smoked paprika'), wrap = dish('garlic', 'lemon');
  const { order, enough } = orderOfTastes([[dish('cinnamon'), wrap, chilli], [dish(), wrap, dish('garlic', 'ginger', 'soy sauce')], [dish('cinnamon'), wrap, chilli]]);
  assert.deepEqual(order.slice(0, 5), ['garlic', 'lemon', 'cumin', 'cinnamon', 'ginger']); // the paprika is for dishes that have two by then, so it can wait
  assert.equal(enough, 5);
  assert.deepEqual(orderOfTastes([[dish(), dish('soy sauce'), dish()]]), { order: ['soy sauce'], enough: 1 });
  assert.deepEqual(orderOfTastes([]), { order: [], enough: 0 });
});

test('it knows which seasonings a dish is named after', () => {
  for (const [dish, food] of [['Lemon Oregano Chicken', 'lemon'], ['Lemon Oregano Chicken', 'dried oregano'], ['Chilli Lime Noodles', 'limes'], ['Chilli Lime Noodles', 'chilli flakes'], ['Thai Red Curry', 'red curry paste'], ['Curried Egg Hash', 'curry powder'], ['Honey Soy Tofu', 'soy sauce'], ['Smoky Bean Chilli', 'smoked paprika'], ['Minted Lamb', 'mint'], ['Creamy Miso Salmon', 'white miso paste'], ['Teriyaki Salmon', 'teriyaki sauce'], ['Garlic Prawns', 'garlic']]) assert.equal(isNamedAfter(dish, food), true, `${dish}: ${food}`);
  for (const [dish, food] of [['Red Lentil Soup', 'red curry paste'], ['Red Capsicum Soup', 'red wine vinegar'], ['Fresh Tomato Pasta', 'fresh basil'], ['Fish Tacos', 'fish sauce'], ['Tomato Soup', 'tomato paste'], ['Chicken Rice', 'chicken stock'], ['Green Bean Salad', 'green curry paste'], ['Rice Bowl', 'rice vinegar'], ['Dried Fruit Muesli', 'dried oregano']]) assert.equal(isNamedAfter(dish, food), false, `${dish}: ${food}`);
});

// ── In the meals ──
test('a spoonful is about what one person\'s dish takes', () => {
  for (const [food, least, most] of [['garlic', 3, 10], ['ground cumin', 1, 3], ['dried oregano', 1, 2], ['fresh coriander', 5, 15], ['soy sauce', 8, 20], ['chicken stock', 150, 300], ['red curry paste', 15, 30], ['lemon', 10, 30], ['curry powder', 3, 6], ['chicken stock cubes', 2, 6], ['mustard seeds', 1, 3], ['fresh thyme', 1, 4]]) assert.ok(spoonful(food) >= least && spoonful(food) <= most, `${food}: ${spoonful(food)}`);
  for (const { jars, more } of STYLES) for (const food of [...jars, ...more]) { const plate = plateFor(food, 600); if (plate && isForTaste(food)) assert.ok(spoonful(food) >= plate[0] && spoonful(food) <= plate[1], food); }
});
test('an amount of a seasoning that can\'t be meant becomes what a dish takes', () => {
  const amounts = (...rows) => measured(rows.map(([key, qty_value, qty_unit = 'g']) => ({ key, qty_value, qty_unit }))).map(({ qty_value }) => qty_value);
  assert.deepEqual(amounts(['garlic', 1], ['lemon', 1], ['ground cumin', 0.2]), [5, 20, 2]); // "1 lemon", said in grams
  assert.deepEqual(amounts(['garlic', 100], ['salt', 10], ['smoked paprika', 20], ['honey', 60]), [15, 3, 6, 24]);
  const fine = [['garlic', 10], ['lemon', 30], ['salt', 2], ['black pepper', 0.5], ['fresh basil', 3], ['chicken stock', 300, 'ml'], ['soy sauce', 5, 'ml'], ['chicken stock cubes', 1]];
  assert.deepEqual(amounts(...fine), fine.map(([, amount]) => amount));
  assert.deepEqual(amounts(['chicken thigh', 1], ['garlic', 2, 'clove'], ['garlic bread', 80], ['baking powder', 1], ['parmesan', 60]), [1, 2, 80, 1, 60]); // not a seasoning, not in grams, or not known
});
const meal = (type, name, ...keys) => ({ type, name, items: keys.map((key) => ({ key, normalizedKey: key, qty_value: 50, qty_unit: 'g' })) });
const SHOP = matcherFor([...FOODS, row('ground cumin', 'flavour', 5), row('smoked paprika', 'flavour', 5)].map((food) => ({ ...food, normalizedKey: food.key, unit: /sauce/.test(food.key) ? 'ml' : 'g' })));
test('a dish that lost its seasonings gets them back, and only its own', () => {
  const souvlaki = { name: 'Chicken Souvlaki', taste: ['garlic', 'lemon', 'dried oregano'] };
  const plain = seasoned(meal('Dinner', 'Chicken Souvlaki', 'chicken thigh', 'salt', 'olive oil'), souvlaki, { find: SHOP, level: 'intermediate' });
  assert.deepEqual(plain.items.slice(3).map(({ key, qty_unit, normalizedKey }) => [key, qty_unit, normalizedKey]), [['garlic', 'g', 'garlic'], ['lemon', 'g', 'lemon'], ['dried oregano', 'g', 'dried oregano']]);
  const fine = meal('Dinner', 'Chicken Souvlaki', 'chicken thigh', 'garlic', 'lemon', 'smoked paprika');
  assert.equal(seasoned(fine, souvlaki, { find: SHOP, level: 'intermediate' }), fine); // enough of its own already
  const other = meal('Dinner', 'Beef Stir Fry', 'beef strips', 'soy sauce');
  assert.equal(seasoned(other, souvlaki, { find: SHOP, level: 'intermediate' }), other); // it became another dish
  const gone = seasoned(meal('Dinner', 'Chicken Souvlaki', 'chicken thigh'), { ...souvlaki, taste: ['saffron'] }, { find: SHOP, level: 'intermediate' });
  assert.equal(gone.items.length, 1); // that one wasn't bought
  assert.equal(seasoned(meal('Lunch', 'Chicken Souvlaki', 'chicken thigh'), souvlaki, { find: SHOP, level: 'simple' }).items.length, 2); // a simple one needs less
});
test('salt, pepper and olive oil don\'t count as what a dish tastes of', () => {
  assert.deepEqual(tastesIn(meal('Dinner', 'A', 'salt', 'black pepper', 'olive oil', 'chicken thigh', 'garlic', 'parmesan', 'sesame oil').items).map(({ key }) => key), ['garlic', 'parmesan', 'sesame oil']);
});

// ── Whole plans ──
const JARS = [['garlic', 1.6], ['ground cumin', 1.6], ['dried oregano', 1.4], ['lemon', 1], ['smoked paprika', 1.7], ['soy sauce', 1.9], ['fresh ginger', 2.2], ['tomato paste', 1.6], ['dijon mustard', 2], ['chilli flakes', 1.6]];
const SHELF = JARS.filter(([key]) => key !== 'soy sauce').map(([key, price]) => [`Coles ${key.replace(/\b\w/g, (letter) => letter.toUpperCase())}`, '100g', price, [100, 4, 1, 15]]);
const TASTY = [...LIST.filter(({ role }) => role !== 'flavour'), ...JARS.map(([key, price]) => ({ key, role: 'flavour', amount: 30, days: [1, 2, 3, 4, 5, 6, 7], pack: 100, price }))];
const menuOf = (days) => Array.from({ length: days }, (_, d) => [{ dish: 'Morning Bowl', taste: [] }, { dish: 'Lunch Bowl', taste: ['garlic', 'lemon'] }, { dish: 'Dinner Plate', taste: [['garlic', 'ground cumin', 'smoked paprika'], ['garlic', 'soy sauce', 'fresh ginger']][d % 2] }]);

test('every budget and every length keeps enough seasonings, and every lunch and dinner tastes of something', async () => {
  for (const costPriority of ['Extreme Budget', 'Best Value', 'Quality Focus']) for (const days of [1, 3, 7]) {
    openKitchen({ extra: SHELF, list: TASTY, menu: menuOf(days), cook: (prompt) => { const { meals } = cook(prompt); return { meals: meals.map((one) => ({ ...one, items: one.items.filter(({ key }) => !JARS.some(([jar]) => jar === key)) })) }; } }); // the AI forgets all of them
    const plan = await makePlan({ costPriority, days: String(days) }, TARGETS), name = `${costPriority}, ${days} days`;
    for (const { dayNumber, meals } of plan.mealPlan) for (const { type, items } of meals.filter((one) => one.type !== 'Breakfast')) {
      const tastes = tastesIn(items).map(({ key }) => key);
      assert.ok(tastes.length >= (type === 'Dinner' ? 2 : 1), `${name}: ${type} on day ${dayNumber} only has ${tastes.join(', ') || 'salt and pepper'}`);
    }
  }
});
test('what a dish is made with is bought before a jar that no dish on the menu has', async () => {
  const stock = ['Massel Chicken Style Stock Powder', '168g', 5.5, [215, 8, 6, 30]], dish = (name, ...taste) => ({ dish: name, taste });
  openKitchen({ extra: [...SHELF, stock], list: [...TASTY, { key: 'chicken stock', role: 'flavour' }], menu: [[dish('Morning Bowl'), dish('Lunch Bowl', 'garlic', 'lemon'), dish('Dinner Plate', 'chicken stock', 'garlic')]] });
  const { results } = await makePlan({ costPriority: 'Best Value', days: '1' }, TARGETS);
  assert.ok(Object.values(results).some(({ originalIngredient }) => originalIngredient === 'chicken stock'), Object.values(results).map(({ originalIngredient }) => originalIngredient).join(', '));
});
test('nobody is told to use 1g of lemon, or 10g of salt', async () => {
  openKitchen({ extra: SHELF, list: TASTY, menu: menuOf(1), cook: (prompt) => { const { meals } = cook(prompt); return { meals: meals.map((one) => ({ ...one, items: one.items.map((item) => (item.key === 'salt' ? { ...item, qty_value: 10 } : JARS.some(([jar]) => jar === item.key) ? { ...item, qty_value: 1 } : item)) })) }; } });
  const { mealPlan: [{ meals }] } = await makePlan({ costPriority: 'Quality Focus', days: '1' }, TARGETS), items = meals.flatMap((one) => one.items), of = (food) => items.filter(({ key }) => key === food).map(({ qty }) => qty);
  assert.ok(of('lemon').length > 0 && of('lemon').every((qty) => qty >= 10), `lemon ${of('lemon')}`);
  assert.ok(of('garlic').length > 0 && of('garlic').every((qty) => qty >= 3), `garlic ${of('garlic')}`);
  assert.ok(of('salt').length > 0 && of('salt').every((qty) => qty <= 5), `salt ${of('salt')}`);
});
test('the plan remembers its flavours, for the next one to go for others', async () => {
  const { asked: prompts } = openKitchen(), { about } = await makePlan({ days: '3' }, TARGETS);
  assert.ok(about.styles.length >= 2 && about.styles.every((id) => ids(STYLES).includes(id)), JSON.stringify(about.styles));
  const [, named] = /Flavours for this plan: (.*)/.exec(prompts.find((prompt) => /"menu"/.test(prompt)));
  for (const id of about.styles) assert.ok(named.includes(STYLES.find((style) => style.id === id).name));
});
test('what they had lately reaches the AI that makes the list', async () => {
  const { asked: prompts } = openKitchen();
  await makePlan({ days: '1' }, TARGETS, { recent: { dishes: ['Orange Yoghurt Seed Bowl'], styles: ['greek'] } });
  assert.ok(prompts.find((prompt) => /"menu"/.test(prompt)).includes('Orange Yoghurt Seed Bowl'));
});
