'use strict';
// The foods of the dishes on a menu, looked up while it's still being written (utils/basket.js)

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { answer } = require('./stand-ins');
const { openKitchen } = require('./stand-ins/kitchen');
const { openShop } = require('../utils/shop');
const { openBasket } = require('../utils/basket');
const { tidyDish } = require('../utils/dishes');
const { needsIn } = require('../utils/food-needs');
const { atHomeIn } = require('../utils/food-names');

const dish = (meal, name, foods, more) => ({ ...tidyDish({ meal, name, foods }, { types: ['Breakfast', 'Lunch', 'Dinner', 'Snack'] }), ...more });
const PORRIDGE = () => dish('Breakfast', 'Banana Porridge', { 'rolled oats': 80, 'low fat milk': 250, bananas: 1, honey: 10 });
const PASTA = () => dish('Dinner', 'Tuna and Tomato Pasta', { 'penne pasta': 100, 'canned tuna in springwater': 100, 'canned diced tomatoes': 200, garlic: 5, 'dried oregano': 1, 'olive oil': 10 });

/** A basket at the pretend shop. searches: what was looked up there, one word for each */
function setUp({ kitchen = {}, limits = needsIn(), pantry = '', isSmall = false, isLate = () => false } = {}) {
  openKitchen(kitchen);
  const usual = answer.axios, searches = [], events = [];
  answer.axios = async (url, config) => { if (config.params?.query) searches.push(String(config.params.query).toLowerCase()); return usual(url, config); };
  const shop = openShop('Coles', {}), ready = shop.start();
  return { searches, events, basket: openBasket({ store: 'Coles', shop, ready, isLate, log: () => {}, sendEvent: (name, data) => events.push({ name, ...data }), limits, isAtHome: atHomeIn(pantry), isSmall }) };
}
const namesIn = ({ parts }, foods) => parts.map(({ key }) => foods.get(key).name);

test('a food is looked up as soon as a dish has it, and only once. Seasonings can wait', async () => {
  const { basket, searches } = setUp();
  await basket.add(PORRIDGE()); await basket.add(PORRIDGE()); await basket.add(PASTA());
  await basket.priced();
  const count = (word) => searches.filter((query) => query.includes(word)).length;
  assert.deepEqual([count('oats'), count('milk'), count('banana'), count('penne'), count('tuna')], [1, 1, 1, 1, 1]);
  assert.deepEqual([count('honey'), count('garlic'), count('oregano'), count('olive')], [0, 0, 0, 0]);
  const { dishes, foods } = await basket.menu();
  assert.equal(dishes.length, 3);
  for (const { key } of dishes.flatMap(({ parts }) => parts)) assert.ok(foods.get(key).steps.length > 0 && foods.get(key).per.kcal >= 0, key); // also a seasoning has a price: what it usually costs
  assert.deepEqual(namesIn(dishes[0], foods), ['rolled oats', 'low fat milk', 'bananas', 'honey']);
  assert.equal(dishes[0].parts[2].each, 120);
  assert.equal(foods.get('rolled_oats').steps[0].product.name, 'Coles Rolled Oats');
});
test('what\'s as good as the same is bought as one, unless the dish says which', async () => {
  const { basket, searches } = setUp({ kitchen: { extra: [['Coles Macaroni', '500g', 0.95, [355, 12, 2, 71]]] } });
  await basket.add(dish('Lunch', 'Tomato Pasta', { macaroni: 90, 'canned diced tomatoes': 200, 'cheddar cheese': 30, garlic: 5 }));
  await basket.add(dish('Dinner', 'Tuna Pasta Salad', { 'penne pasta': 90, 'canned tuna in springwater': 100, 'tasty cheese': 30, lemon: 20 }));
  await basket.add(dish('Dinner', 'Penne with Broccoli', { 'penne pasta': 100, broccoli: 150, 'grated tasty cheese': 30, garlic: 5, 'lemon juice': 15 }));
  await basket.priced();
  const { dishes, foods } = await basket.menu(), [first, second, third] = dishes.map((one) => namesIn(one, foods));
  assert.ok(first.includes('macaroni') && second.includes('macaroni') && third.includes('penne pasta'));
  assert.ok([first, second, third].every((names) => names.includes('cheddar cheese')));
  assert.ok(second.includes('lemon') && third.includes('lemon'));
  assert.equal(searches.filter((query) => /cheese|cheddar|tasty/.test(query)).length, 1);
});
test('what\'s at home costs nothing and isn\'t looked up', async () => {
  const { basket, searches } = setUp({ pantry: 'oats, milk and olive oil' });
  await basket.add(PORRIDGE()); await basket.add(PASTA()); await basket.priced();
  const { foods } = await basket.menu(), { steps, atHome } = foods.get('rolled_oats');
  assert.deepEqual([atHome, steps[0].cost], [true, 0]);
  assert.equal(foods.get('olive_oil').atHome, true);
  assert.ok(!searches.some((query) => /oats|milk/.test(query)));
});
test('a dish gets by without a side the shop hasn\'t got, and doesn\'t without what it\'s about', async () => {
  const { basket } = setUp();
  await basket.add(dish('Dinner', 'Chicken and Rice with Peas', { 'chicken thigh fillets': 170, 'jasmine rice': 80, broccoli: 100, edamame: 60, garlic: 5, 'soy sauce': 15 }));
  await basket.add(dish('Dinner', 'Kangaroo Steak with Potatoes', { 'kangaroo steak': 180, potatoes: 300, broccoli: 100, garlic: 5 }));
  await basket.priced();
  const { dishes, foods, notThere } = await basket.menu();
  assert.deepEqual(dishes.map(({ name }) => name), ['Chicken and Rice with Peas']);
  assert.ok(!namesIn(dishes[0], foods).includes('edamame'));
  assert.deepEqual(dishes[0].without, ['edamame']);
  assert.deepEqual(notThere.sort(), ['edamame', 'kangaroo steak']);
});
test('a dish they asked for does without a side that\'s only in its name', async () => {
  const { basket } = setUp(), roast = () => dish('Dinner', 'Baked Salmon with Rice and Mango', { 'salmon fillets': 160, 'jasmine rice': 80, mango: 100, garlic: 5, lemon: 20 });
  await basket.add({ ...roast(), asked: true }); await basket.add({ ...roast(), id: 'the same, not asked for' });
  await basket.add(dish('Dinner', 'Kangaroo Steak with Potatoes', { 'kangaroo steak': 180, potatoes: 300, garlic: 5 }, { asked: true })); // and what it's made of has to be there
  await basket.priced();
  const { dishes, lost } = await basket.menu();
  assert.deepEqual(dishes.map(({ asked, without }) => [asked, without]), [[true, ['mango']]]);
  assert.deepEqual(lost.map(({ food }) => food).sort(), ['kangaroo steak', 'mango']);
});
test('a dish nobody asked for doesn\'t get another food for the one it\'s named after', async () => {
  const { basket } = setUp(), cakes = (more) => dish('Snack', 'Rice Cakes with Peanut Butter', { 'rice cakes': 30, 'peanut butter': 25, bananas: 1 }, more);
  await basket.add(dish('Snack', 'Peanut Butter Toast', { 'wholemeal bread': 2, 'peanut butter': 25 }));
  await basket.add(cakes()); await basket.add(dish('Dinner', 'Chicken with Greens', { 'chicken breast': 150, potatoes: 300, broccolini: 100, garlic: 5, lemon: 10 })); await basket.add(dish('Dinner', 'Chicken with Broccoli', { 'chicken breast': 150, broccoli: 100, garlic: 5 }));
  await basket.priced();
  const { dishes, lost, foods } = await basket.menu();
  assert.deepEqual(lost.map(({ food }) => food), ['rice cakes']);
  assert.ok(namesIn(dishes.find(({ name }) => name === 'Chicken with Greens'), foods).includes('broccoli'), 'a side can be another one');
});
test('the closest food takes the place of one the shop hasn\'t got: from the basket, or looked up for what they asked for', async () => {
  const { basket } = setUp({ kitchen: { extra: [['Coles Rainbow Trout Fillets', '400g', 18, [190, 20, 12, 0]]] } });
  const usual = answer.axios;
  answer.axios = async (url, config) => { const reply = await usual(url, config); if (reply.data?.products) reply.data.products = reply.data.products.filter(({ name }) => !/Salmon|Jasmine/.test(name)); return reply; };
  await basket.add(dish('Dinner', 'Roast Salmon with Potatoes', { 'salmon fillets': 170, potatoes: 300, lemon: 20, garlic: 5 }, { asked: true }));
  await basket.priced();
  const { dishes, foods, standIns } = await basket.menu();
  assert.equal(dishes.length, 1);
  assert.ok(standIns.some(({ food }) => food === 'salmon fillets'), JSON.stringify(standIns));
  assert.ok(namesIn(dishes[0], foods).some((name) => /trout/.test(name)), namesIn(dishes[0], foods).join(', '));
});
test('dry lentils that aren\'t there become canned ones, as much as the dry ones would have made', async () => {
  const { basket } = setUp({ kitchen: { extra: [['Coles Lentils', '420g', 0.95, [82, 6.8, 0.5, 11]], ['Coles Brown Onions', '1kg', 2.2, [32, 1.5, 0, 5.5]]] } }), usual = answer.axios;
  answer.axios = async (url, config) => { const reply = await usual(url, config); if (reply.data?.products) reply.data.products = reply.data.products.filter(({ name }) => !/Lentil/.test(name) || /^Coles Lentils$/.test(name)); return reply; };
  await basket.add(dish('Lunch', 'Lentil Mujadara with Crispy Onion', { 'brown lentils': 100, 'jasmine rice': 80, 'brown onion': 100, 'ground cumin': 3, 'olive oil': 10 }));
  await basket.priced();
  const { dishes: [mujadara], foods, standIns } = await basket.menu();
  assert.ok(mujadara, 'it\'s still the same dish');
  const [lentils] = mujadara.parts.filter(({ key }) => /lentil/.test(foods.get(key).name));
  assert.equal(foods.get(lentils.key).name, 'canned lentils');
  assert.ok(lentils.grams >= 220 && lentils.grams <= 260, `${lentils.grams}g for 100g of dry ones`);
  assert.deepEqual(standIns.map(({ food, instead }) => [food, instead]), [['brown lentils', 'canned lentils']]);
});
test('when the shop doesn\'t answer, every food has its usual price', async () => {
  const { basket } = setUp();
  answer.axios = async () => { throw Object.assign(new Error('timeout'), { code: 'ECONNABORTED' }); };
  await basket.add(PORRIDGE()); await basket.add(PASTA()); await basket.priced();
  const { dishes, foods, isShut, notThere } = await basket.menu();
  assert.equal(isShut, true);
  assert.equal(dishes.length, 2);
  assert.deepEqual(notThere, []);
  for (const { key } of dishes.flatMap(({ parts }) => parts)) assert.ok(foods.get(key).steps[0].cost > 0 && foods.get(key).usual, key);
});
test('two names for the very same product are one food', async () => {
  const { basket } = setUp();
  await basket.add(dish('Dinner', 'Lentil Stew', { 'canned chickpeas': 150, 'canned diced tomatoes': 200, garlic: 5 }));
  await basket.add(dish('Lunch', 'Garbanzo Salad', { 'canned garbanzo beans': 150, broccoli: 100, lemon: 15 }));
  await basket.priced();
  const { dishes, foods } = await basket.menu();
  assert.ok(dishes.length >= 1);
  assert.equal([...foods.values()].filter(({ steps }) => steps[0]?.product?.name === 'Coles Chickpeas').length, 1);
});
test('seasonings are looked up once it\'s known which are needed', async () => {
  const { basket, searches } = setUp();
  await basket.add(PASTA()); await basket.priced();
  await basket.find(['garlic', 'dried_oregano']);
  assert.ok(searches.some((query) => query.includes('garlic')) && searches.some((query) => query.includes('oregano')));
  const { foods } = await basket.menu();
  assert.equal(foods.get('garlic').steps[0].product.name, 'Coles Garlic');
});
test('a house dish is only offered when everything for it is there anyway', async () => {
  const { basket } = setUp();
  await basket.add(PORRIDGE()); await basket.priced();
  assert.equal((await basket.newIn(PORRIDGE())).length, 0);
  assert.deepEqual((await basket.newIn(PASTA())).sort(), ['canned diced tomatoes', 'canned tuna in springwater', 'penne pasta']); // the seasonings don't count
  assert.equal((await basket.newIn(dish('Breakfast', 'Cinnamon Porridge', { 'quick oats': 80, 'full cream milk': 250, 'ground cinnamon': 1 }))).length, 0);
});
test('a food nobody has the nutrition of isn\'t counted on', async () => {
  const { basket } = setUp({ kitchen: { extra: [['Coles Moonberry Bites', '200g', 4, [0, 0, 0, 0]]], labels: async () => ({ data: {}, headers: {} }) } });
  await basket.add(dish('Snack', 'Yoghurt with Moonberry Bites', { 'greek yoghurt': 170, 'moonberry bites': 40, bananas: 1 }));
  await basket.add(dish('Snack', 'Yoghurt with Banana', { 'greek yoghurt': 170, bananas: 1, honey: 10 }));
  await basket.priced();
  const { dishes, noNumbers } = await basket.menu();
  assert.deepEqual(noNumbers, ['moonberry bites']);
  assert.ok(dishes.every(({ parts }) => !parts.some(({ key }) => /moonberry/.test(key))));
});
