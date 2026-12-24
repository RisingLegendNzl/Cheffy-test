// Which foods in a meal and a day help each other (25 December 2026): web/src/helpers/pairing.js. The meals here are made of foods
// with Cheffy's own numbers, the way the server puts them in a plan.
const test = require('node:test');
const assert = require('node:assert/strict');
require('./stand-ins');
const { tableFacts } = require('../utils/nutrition-facts');
const pairing = import('../web/src/helpers/pairing.js');

const results = {};
/** meal('Lunch', { 'canned chickpeas': 150 }) */
async function meal(type, foods, name = `${type} bowl`) {
  const items = [];
  for (const [food, amount] of Object.entries(foods)) {
    const key = food.replace(/ /g, '_'), facts = await tableFacts(food);
    results[key] = results[key] || { originalIngredient: food, normalizedKey: key, facts, allProducts: [], currentSelectionURL: '' };
    items.push({ key: food, food: key, amount, measure: facts.liquid || /\boil\b/.test(food) ? 'ml' : 'g' });
  }
  return { type, name, items };
}
const pairs = async (foods) => (await pairing).pairsIn(await meal('Lunch', foods), results);
const texts = async (foods) => (await pairs(foods)).map(({ text }) => text);
const day = async (...meals) => ({ dayNumber: 1, meals: await Promise.all(meals.map(([type, foods]) => meal(type, foods))) });
const together = async (one, about = {}) => (await pairing).dayTogether(one, results, { gender: 'male', ...about });

// ── In a meal ──
test('vitamin C goes with iron from plants', async () => {
  const [pair, ...more] = await pairs({ 'canned chickpeas': 150, 'red capsicum': 80, cucumber: 100 });
  assert.deepEqual(more, []);
  assert.equal(pair.id, 'iron');
  assert.deepEqual([pair.helpers, pair.helped], [['red_capsicum'], ['canned_chickpeas']]);
  assert.equal(pair.text, 'The vitamin C in the red capsicum helps your body take in more of the iron in the chickpeas.');
});
test('so do meat and fish, and the two together', async () => {
  assert.deepEqual(await texts({ 'canned kidney beans': 120, 'lean beef mince': 120, 'jasmine rice': 60 }), ['The beef mince helps your body take in more of the iron in the kidney beans.']);
  assert.deepEqual(await texts({ 'canned kidney beans': 120, 'lean beef mince': 120, 'red capsicum': 60 }), ['The vitamin C in the red capsicum and the beef mince both help your body take in more of the iron in the kidney beans.']);
});
test('a food can be good for both: then it helps the others', async () => {
  assert.deepEqual(await texts({ 'wholemeal bread': 100, broccoli: 150 }), ['The vitamin C in the broccoli helps your body take in more of the iron in the wholemeal bread.']);
  assert.deepEqual(await texts({ broccoli: 200, 'jasmine rice': 60 }), []); // nothing it helps
  assert.deepEqual(await texts({ broccoli: 200, 'sirloin steak': 150 }), ['The sirloin steak helps your body take in more of the iron in the broccoli.']);
  for (const lunch of [{ 'wholemeal bread': 100, broccoli: 150 }, { kale: 150, 'jasmine rice': 60 }]) {
    const { ideas } = await together(await day(['Lunch', lunch], ['Dinner', { 'chicken breast': 150, 'brown rice': 80 }]));
    assert.ok(!ideas.some(({ id }) => id === 'iron'), JSON.stringify(ideas)); // there's vitamin C already
  }
});
test('nothing is said when there\'s too little of either, or the iron is from meat', async () => {
  assert.deepEqual(await texts({ 'canned chickpeas': 40, 'red capsicum': 80 }), []);
  assert.deepEqual(await texts({ 'canned chickpeas': 150, 'red capsicum': 10, cucumber: 100 }), []);
  assert.deepEqual(await texts({ 'sirloin steak': 200, oranges: 150 }), []);
  assert.deepEqual(await texts({ 'canned chickpeas': 150, bacon: 15 }), []);
});
test('orange and dark green vegetables go with some fat', async () => {
  assert.deepEqual(await texts({ carrots: 100, 'olive oil': 10, 'chicken breast': 150 }), ['The fat in the olive oil helps your body take in the vitamin A in the carrots.']);
  assert.deepEqual(await texts({ carrots: 100, 'chicken breast': 150 }), []); // about a gram of fat
  assert.deepEqual(await texts({ 'sweet potato': 200, avocado: 60, 'tasty cheese': 25 }), ['The fat in the avocado and the tasty cheese helps your body take in the vitamin A in the sweet potato.']);
});
test('beans and grains have all the amino acids together, which only matters without animal foods', async () => {
  assert.deepEqual(await texts({ 'canned black beans': 130, 'brown rice': 70 }), ['Together, the black beans and the brown rice have all the amino acids your body can\'t make itself.']);
  assert.deepEqual(await texts({ 'canned black beans': 130, 'brown rice': 70, 'free range eggs': 100 }), []);
  assert.deepEqual(await texts({ 'firm tofu': 200, 'brown rice': 70 }), []); // soy has them all
});
test('a label\'s own iron and vitamin C count, and an older plan says nothing', async () => {
  const { pairsIn } = await pairing, cereal = await meal('Breakfast', { 'corn flakes': 45, strawberries: 100 });
  assert.deepEqual(pairsIn(cereal, results), []); // nothing known about the iron in the cereal
  const row = (id, unit, per100) => ({ id, name: id, unit, per100, perServing: null });
  const fortified = { ...results, corn_flakes: { ...results.corn_flakes, currentSelectionURL: 'x', allProducts: [{ url: 'x', label: { used: true, per: 'g', state: 'as_sold', nutrients: [row('energy', 'kJ', 1580), row('protein', 'g', 7), row('fat', 'g', 1), row('carbs', 'g', 82), row('iron-fe', 'mg', 8)] } }] } };
  assert.equal(pairsIn(cereal, fortified)[0].text, 'The vitamin C in the strawberries helps your body take in more of the iron in the corn flakes.');
  const { micros, ...older } = results.strawberries.facts;
  assert.deepEqual(pairsIn(cereal, { ...fortified, strawberries: { ...results.strawberries, facts: older } }), []);
  assert.deepEqual(pairsIn({ name: 'Old', items: [{ key: 'rice' }] }, results), []);
});

// ── In a day ──
const GOOD_DAY = [
  ['Breakfast', { 'rolled oats': 70, 'low fat milk': 300, strawberries: 120, almonds: 20 }],
  ['Lunch', { 'canned chickpeas': 160, 'baby spinach': 60, 'red capsicum': 80, feta: 40, 'wholemeal bread': 80, 'olive oil': 10 }],
  ['Dinner', { 'salmon fillets': 150, 'brown rice': 70, broccoli: 150, carrots: 100, 'olive oil': 8 }],
];
test('a day says what goes well together, how it\'s spread, and where things come from', async () => {
  const about = await together(await day(...GOOD_DAY));
  assert.deepEqual(about.pairs.map(({ slot, id }) => `${slot} ${id}`), ['Breakfast iron', 'Lunch iron', 'Lunch vitaminA', 'Dinner iron', 'Dinner vitaminA']);
  assert.equal(about.pairs[1].place, 1);
  assert.deepEqual(about.meals.map(({ slot }) => slot), ['Breakfast', 'Lunch', 'Dinner']);
  assert.ok(about.meals.every(({ protein, fibre }) => protein >= 20 && fibre >= 8), JSON.stringify(about.meals));
  assert.deepEqual([about.isEven, about.fibre.aim, about.fibre.isEnough], [true, 30, true]);
  assert.ok(Math.abs(about.protein - about.meals.reduce((sum, { protein }) => sum + protein, 0)) <= 1 && Number.isInteger(about.protein)); // added up before it's rounded
  const from = Object.fromEntries(about.sources.map(({ id, text }) => [id, text]));
  assert.equal(from.omega3, 'salmon fillets at dinner');
  assert.match(from.calcium, /^low fat milk at breakfast, feta and wholemeal bread at lunch, salmon fillets and broccoli at dinner$/);
  assert.deepEqual(about.sources.map(({ id }) => id), ['iron', 'zinc', 'magnesium', 'calcium', 'vitaminC', 'vitaminA', 'omega3']);
  assert.deepEqual(about.ideas, []);
});
test('iron without vitamin C: fruit from a snack that day can go with it', async () => {
  const lunch = ['Lunch', { 'dried brown lentils': 60, 'jasmine rice': 50, 'brown onion': 80, 'olive oil': 8 }], rest = [['Breakfast', { 'free range eggs': 100, 'wholemeal bread': 120, avocado: 60 }], ['Dinner', { 'chicken breast': 180, 'brown rice': 90, 'frozen peas': 100, 'olive oil': 8 }]];
  const { ideas } = await together(await day(...rest, lunch, ['Snack', { 'kiwi fruit': 160 }]));
  assert.equal(ideas[0].text, 'Have the kiwi fruit from your snack with lunch. Its vitamin C helps your body take in more of the iron in the brown lentils.');
  const without = await together(await day(...rest, lunch));
  assert.equal(without.ideas[0].text, 'Lunch has iron from the brown lentils, but little vitamin C to go with it. A squeeze of lemon or some capsicum would help your body take in more of it.');
  assert.equal((await together(await day(...rest, lunch), { avoid: 'capsicum, citrus' })).ideas[0].text, 'Lunch has iron from the brown lentils, but little vitamin C to go with it. Some tomatoes or broccoli would help your body take in more of it.');
  assert.ok(without.tea);
  const porridge = await together(await day(['Breakfast', { 'rolled oats': 80, 'low fat milk': 300 }], ['Dinner', { 'chicken breast': 180, 'brown rice': 90, 'olive oil': 8 }]));
  assert.equal(porridge.ideas[0].text, 'Breakfast has iron from the rolled oats, but little vitamin C to go with it. Kiwi fruit or strawberries would help your body take in more of it.');
});
test('a food in the same meal can be swapped for one with vitamin C, when the server has that swap', async () => {
  const { WITH_VITAMIN_C } = await pairing, { substitutesFor } = require('../utils/substitutes'), dinner = ['Dinner', { 'chicken breast': 180, 'brown rice': 90, 'olive oil': 8 }];
  const about = await together(await day(['Breakfast', { 'rolled oats': 80, 'low fat milk': 300, 'frozen mixed berries': 140 }], dinner));
  assert.deepEqual(about.ideas[0], { id: 'iron', text: 'Breakfast has iron from the rolled oats, but little vitamin C to go with it. Strawberries instead of the mixed berries would help your body take in more of it.', swap: { key: 'frozen_mixed_berries', index: 0, wish: 'strawberries' } });
  const lunch = ['Lunch', { 'dried brown lentils': 60, 'jasmine rice': 60, cucumber: 80 }];
  assert.match((await together(await day(lunch, dinner))).ideas[0].text, /Capsicum instead of the cucumber would/);
  assert.match((await together(await day(lunch, dinner), { avoid: 'capsicum' })).ideas[0].text, /A squeeze of lemon or some tomatoes would/);
  assert.match((await together(await day(['Lunch', { 'dried brown lentils': 60, 'frozen mixed vegetables': 30 }], dinner))).ideas[0].text, /A squeeze of lemon/); // too little to make up for it
  for (const [, to, has, names, avoid] of WITH_VITAMIN_C) {
    assert.ok(avoid.test(to), to);
    assert.ok(has <= (await tableFacts(to)).micros.vitaminC, to);
    for (const name of names) assert.ok(substitutesFor(name, {}).options.some((option) => option.name === to), `${name} to ${to}`);
  }
});
test('a day lists a food for vitamin C only when it has a fair bit', async () => {
  const { sources } = await together(await day(['Lunch', { 'chicken breast': 150, 'baby spinach': 45 }], ['Dinner', { 'chicken breast': 150, broccoli: 100 }]));
  assert.equal(sources.find(({ id }) => id === 'vitaminC').text, 'broccoli at dinner');
});
test('it isn\'t said when a food may well have vitamin C', async () => {
  const { ideas } = await together(await day(['Lunch', { 'dried brown lentils': 60, dragonfruit: 150 }], ['Dinner', { 'chicken breast': 180, 'baby potatoes': 300, broccoli: 200 }]));
  assert.ok(!ideas.some(({ id }) => id === 'iron'), JSON.stringify(ideas));
});
test('little fibre: the white rice, pasta or bread can be swapped', async () => {
  const { ideas, fibre } = await together(await day(['Breakfast', { 'free range eggs': 150, 'white bread': 80 }], ['Lunch', { 'chicken breast': 150, 'jasmine rice': 90, cucumber: 80 }], ['Dinner', { 'lean beef mince': 150, spaghetti: 90, 'canned tomatoes': 150 }]));
  assert.equal(fibre.isEnough, false);
  const idea = ideas.find(({ id }) => id === 'fibre');
  assert.deepEqual(idea.swap, { key: 'jasmine_rice', index: 1, wish: 'brown rice' }); // the most of it
  assert.match(idea.text, /^The day comes to about \d+g of fibre, and 30g is suggested\. Brown rice at lunch instead of jasmine rice would add some\.$/);
});
test('no idea has a food they leave out', async () => {
  const dinner = ['Dinner', { 'chicken breast': 180, 'jasmine rice': 90, cucumber: 80 }], breakfast = ['Breakfast', { 'rolled oats': 80, 'low fat milk': 300, 'frozen mixed berries': 140 }];
  const ideas = async (avoid) => (await together(await day(breakfast, dinner), { avoid })).ideas.map(({ text }) => text).join(' ');
  assert.match(await ideas(''), /Strawberries instead.*Brown rice/);
  assert.doesNotMatch(await ideas('strawberry, brown rice'), /strawberr|brown rice/i);
  assert.doesNotMatch(await ideas('Berries and kiwi'), /strawberr|kiwi/i);
});
test('the server has the swaps for more fibre', async () => {
  const { WITH_FIBRE } = await pairing, { substitutesFor } = require('../utils/substitutes');
  for (const [, , to, names] of WITH_FIBRE) for (const name of names) assert.ok(substitutesFor(name, {}).options.some((option) => option.name === to), `${name} to ${to}`);
});
test('protein that\'s mostly in one meal can be spread', async () => {
  const meals = [['Breakfast', { 'corn flakes': 60, 'almond milk': 200, bananas: 120 }], ['Lunch', { 'chicken breast': 200, 'brown rice': 80, broccoli: 150 }], ['Dinner', { 'sirloin steak': 250, 'sweet potato': 300, 'olive oil': 10 }]];
  const about = await together(await day(...meals, ['Snack', { 'greek yoghurt': 200 }]));
  assert.equal(about.isEven, false);
  assert.match(about.ideas.find(({ id }) => id === 'protein').text, /^Breakfast has \d+g of protein and dinner \d+g\. Having the greek yoghurt from your snack with breakfast would spread it more evenly\.$/);
  assert.match((await together(await day(...meals))).ideas.find(({ id }) => id === 'protein').text, /^Breakfast has \d+g of protein and dinner \d+g\. A little more at breakfast and less at dinner would spread it more evenly\.$/);
});
test('at most two ideas, and an older plan has no day card', async () => {
  const poor = await together(await day(['Breakfast', { 'corn flakes': 60, 'almond milk': 200 }], ['Lunch', { 'dried brown lentils': 70, 'jasmine rice': 60 }], ['Dinner', { 'sirloin steak': 300, 'jasmine rice': 90 }]));
  assert.equal(poor.ideas.length, 2);
  const { dayTogether } = await pairing;
  assert.equal(dayTogether({ meals: [{ type: 'Lunch', name: 'Old', items: [{ key: 'rice', food: 'rice', amount: 80 }] }] }, { rice: { facts: { source: 'table', per: 'g', state: 'dry', kcal: 350, protein: 7, fat: 1, carbs: 78 }, allProducts: [] } }, {}), null);
  assert.equal(dayTogether(undefined, {}, {}), null);
});

// ── After a swap ──
test('a swap says which pairs it makes and breaks', async () => {
  const { pairChanges } = await pairing, plan = { mealPlan: [await day(['Lunch', { 'canned chickpeas': 150, zucchini: 80, cucumber: 80 }], ['Dinner', { 'canned kidney beans': 120, 'red capsicum': 80 }])], results };
  await meal('Lunch', { 'red capsicum': 1, 'green beans': 1, 'chicken breast': 1 });
  const at = (m) => [{ id: `0.${m}`, day: 0, index: m, meal: plan.mealPlan[0].meals[m] }];
  const item = (food, amount = 80) => ({ key: food, food: food.replace(/ /g, '_'), amount, measure: 'g' });
  const change = (m, key, food) => pairChanges(plan, { key, at: at(m), option: { name: food, key: food.replace(/ /g, '_'), from: 'list', items: { [`0.${m}`]: item(food) } } });
  assert.deepEqual(change(0, 'zucchini', 'red capsicum'), { made: ['The vitamin C in the red capsicum helps your body take in more of the iron in the chickpeas.'], lost: [] });
  assert.deepEqual(change(1, 'red_capsicum', 'green beans'), { made: [], lost: ['That leaves the iron in the kidney beans without much vitamin C to go with it.'] });
  assert.deepEqual(change(1, 'canned_kidney_beans', 'chicken breast'), { made: [], lost: [] }); // the iron isn't from plants anymore
});
