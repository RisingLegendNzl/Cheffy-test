'use strict';
// Which foods go in the shop for the whole plan, and how much of each

require('./stand-ins');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { priceSteps, chooseFoods } = require('../utils/week-shop');
const { makesIt } = require('../utils/mend-menu');

const product = (price, size, more) => ({ name: `${size} at ${price}`, url: `${size}-${price}`, price, size, _matchScore: 0.9, ...more });
const costs = (steps) => steps.map(({ upTo, cost }) => [Math.round(upTo), cost]);

// ── What an amount costs ──

test('an amount costs the fewest dollars that whole packs of it take', () => {
  assert.deepEqual(costs(priceSteps([product(2, '500g'), product(3.5, '1.2kg')], 'oats', 1500)), [[505, 2], [1212, 3.5], [1505, 6], [2412, 7]]);
});
test('a deal counts from the number of packs it takes', () => {
  assert.deepEqual(costs(priceSteps([product(3, '500g', { deal: { buy: 2, for: 4 } })], 'pasta', 900)), [[505, 3], [1005, 4]]);
});
test('a piece can be up to a quarter short', () => {
  assert.deepEqual(costs(priceSteps([product(0.6, 'each', { pack_grams: 120 })], 'bananas', 240)), [[150, 0.6], [270, 1.2]]);
});
test('something that only looks like the food is not counted, however cheap it is', () => {
  assert.deepEqual(costs(priceSteps([product(5, '1kg'), product(1, '1kg', { _matchScore: 0.6 })], 'chicken', 800)), [[1010, 5]]);
});
test('a food without any price has no steps', () => assert.deepEqual(priceSteps([product(null, '1kg')], 'chicken', 800), []));

// ── Which foods ──

const DAY = { kcal: 2400, p: 130, f: 75, c: 290 };
const goalFor = (days) => Object.fromEntries(Object.entries(DAY).map(([kind, value]) => [kind, value * days]));
// kcal, protein, fat and carbs per 100 g, how much the list asks for, and what a pack costs
const FOODS = {
  oats: ['carbs', [383, 13, 6, 68], 600, 1.7, '750g'], rice: ['carbs', [355, 7, 1, 80], 700, 1.8, '1kg'], pasta: ['carbs', [364, 13, 2, 75], 500, 0.9, '500g'],
  bread: ['carbs', [245, 9, 3, 44], 600, 3.5, '700g'], potato: ['carbs', [79, 2, 0, 18], 900, 5, '2kg'],
  eggs: ['protein', [139, 13, 10, 1], 600, 6.7, '700g'], chicken: ['protein', [125, 20, 5, 0], 900, 17.4, '1.2kg'], tuna: ['protein', [109, 26, 1, 0], 400, 3.3, '425g'],
  beans: ['protein', [104, 7, 0, 18], 700, 0.95, '400g'], salmon: ['protein', [200, 20, 13, 0], 500, 22, '500g'],
  carrot: ['veg', [44, 1, 0, 10], 500, 1, '1kg'], peas: ['veg', [83, 5, 0, 14], 400, 3.5, '500g'], spinach: ['veg', [29, 3, 0, 4], 400, 1.25, '250g'], tomato: ['veg', [21, 1, 0, 4], 400, 4, '400g'],
  banana: ['fruit', [98, 1, 0, 23], 700, 3.5, '750g'], apple: ['fruit', [58, 0, 0, 14], 500, 7.9, '2kg'],
  milk: ['dairy', [66, 3.4, 3.6, 5], 2000, 3.1, '2L'], yoghurt: ['dairy', [97, 9, 5, 4], 700, 6.5, '1kg'],
  oil: ['fat', [900, 0, 100, 0], 80, 4, '750ml'], peanutbutter: ['fat', [633, 26, 50, 20], 250, 3, '500g'], almonds: ['fat', [620, 21, 50, 22], 200, 9, '400g'],
  soysauce: ['flavour', [53, 8, 0, 5], 60, 1.9, '500ml'],
};
const PORTION = 110; // grams of a food that a dish is about
const listOf = (names, change = {}) => names.map((key) => {
  const [role, [kcal, p, f, c], want, price, size] = FOODS[key], most = role === 'flavour' ? want : want * 2.5;
  return { key, role, per: { kcal: kcal / 100, p: p / 100, f: f / 100, c: c / 100 }, want, least: want / 6, portion: PORTION, most, steps: priceSteps([product(price, size)], key, most), ...change[key] };
});
const ALL = Object.keys(FOODS);
const choose = (more, foods = listOf(ALL)) => chooseFoods({ foods, goal: goalFor(7), aim: 0, mostFoods: 30, fewestFoods: 12, loyalty: 1, ...more });
const totalOf = (foods, list = listOf(ALL)) => Object.fromEntries(Object.keys(DAY).map((kind) => [kind, foods.reduce((sum, { key, amount }) => sum + amount * list.find((food) => food.key === key).per[kind], 0)]));
const names = ({ foods }) => foods.map(({ key }) => key);

test('the shop reaches the calories and macros of the whole plan', () => {
  const shop = choose(), total = totalOf(shop.foods), goal = goalFor(7);
  assert.equal(shop.met, true);
  for (const [kind, least, most] of [['kcal', 0.97, 1.03], ['p', 0.96, 1.16], ['f', 0.9, 1.1], ['c', 0.92, 1.08]]) assert.ok(total[kind] >= least * goal[kind] && total[kind] <= most * goal[kind], `${kind}: ${total[kind]} of ${goal[kind]}`);
});
test('it says what the packs cost, and which to buy', () => {
  const shop = choose();
  assert.ok(Math.abs(shop.cost - shop.foods.reduce((sum, { cost }) => sum + cost, 0)) < 0.001);
  for (const { key, amount, product: { size, price }, units, cost } of shop.foods) {
    assert.equal(cost, Math.round(units * price * 100) / 100, key);
    assert.ok(amount <= units * parseFloat(size) * (/[kL]/.test(size) ? 1000 : 1) * 1.02, `${key}: ${amount} from ${units} × ${size}`);
  }
});
test('the dear foods go first when it costs too much, and then it stops', () => {
  const all = choose({ aim: Infinity }), some = choose({ aim: 60 });
  assert.ok(names(all).includes('salmon') && !names(some).includes('salmon'));
  assert.ok(all.cost > 60 && some.cost <= 60 && some.met);
  assert.ok(some.dropped.includes('salmon'));
  assert.ok(names(some).length > names(choose({ aim: 0 })).length);
});
test('a food that matters most stays longer when quality goes before price', () => {
  const salmonFirst = listOf(['salmon', ...ALL.filter((key) => key !== 'salmon')]);
  assert.ok(!names(choose({ aim: 85, loyalty: 0.5 }, salmonFirst)).includes('salmon'));
  assert.ok(names(choose({ aim: 85, loyalty: 4 }, salmonFirst)).includes('salmon'));
});
test('some of every kind of food stays, however little there is to spend', () => {
  const cheapest = names(choose({ aim: 0, fewestFoods: 12 }));
  const count = (role) => cheapest.filter((key) => FOODS[key][0] === role).length;
  assert.ok(cheapest.length >= 12);
  assert.ok(count('protein') >= 2 && count('carbs') >= 2 && count('veg') >= 2 && count('fruit') >= 1 && count('fat') >= 1, cheapest.join(', '));
});
test('some of what gives the food its taste stays too, and salt always does', () => {
  const extra = { paprika: 2, herbs: 1.5, stock: 1.6, chillisauce: 2.5, salt: 1 }, zero = { kcal: 0, p: 0, f: 0, c: 0 };
  const list = [...listOf(ALL), ...Object.entries(extra).map(([key, price]) => ({ key, role: 'flavour', per: zero, want: 20, least: 20, most: 20, steps: priceSteps([product(price, '100g')], key, 20), ...(key === 'salt' && { staple: true }) }))];
  const flavoursOf = (more) => names(choose({ aim: 0, mostFoods: 16, fewestFoods: 14, ...more }, list)).filter((key) => key === 'soysauce' || extra[key]);
  assert.deepEqual(flavoursOf({ fewestFlavours: 3, mostFlavours: 5 }), ['soysauce', 'paprika', 'herbs', 'salt']); // the first ones: they're in most dishes
  assert.equal(flavoursOf({ fewestFlavours: 5, mostFlavours: 5 }).length, 6);
  assert.deepEqual(flavoursOf({ aim: Infinity, fewestFlavours: 1, mostFlavours: 2 }), ['soysauce', 'paprika', 'salt']); // no more than there's a use for
});
test('seasonings don\'t take the place of foods, and foods not theirs', () => {
  const zero = { kcal: 0, p: 0, f: 0, c: 0 }, jars = Array.from({ length: 12 }, (_, i) => ({ key: `jar${i}`, role: 'flavour', per: zero, want: 5, least: 5, most: 5, steps: priceSteps([product(1.5, '30g')], 'jar', 5) }));
  const count = (more) => { const shop = names(choose({ aim: Infinity, mostFoods: 15, fewestFlavours: 4, ...more }, [...listOf(ALL.filter((key) => key !== 'soysauce')), ...jars])); return [shop.filter((key) => FOODS[key]).length, shop.filter((key) => /jar/.test(key)).length]; };
  assert.deepEqual(count({ mostFlavours: 9 }), [15, 9]);
  assert.deepEqual(count({ mostFlavours: 4 }), [15, 4]);
});
test('what they asked for never has so few packs that there isn\'t enough of it', () => {
  const tin = { want: 240, least: 220, steps: priceSteps([product(1.5, '110g')], 'sardines', 600) }, list = (asked) => [{ key: 'sardines', role: 'protein', per: { kcal: 1.8, p: 0.19, f: 0.1, c: 0 }, most: 600, ...tin, asked }, ...listOf(ALL)];
  const packsOf = (asked) => choose({ aim: 0 }, list(asked)).foods.find(({ key }) => key === 'sardines')?.units || 0;
  assert.ok(packsOf(true) >= 2, `${packsOf(true)} tins`);
  assert.ok(packsOf(false) < 2, 'the test needs a shop that would do with less');
});
test('the first seasonings on the list stay, also when the last ones have more calories', () => {
  const jars = [['garlic', 0.2], ['cumin', 0.3], ['paprika', 0.2], ['honey', 3], ['tahini', 6]].map(([key, kcal]) => ({ key, role: 'flavour', per: { kcal, p: 0, f: 0, c: kcal / 4 }, want: 60, least: 60, most: 60, steps: priceSteps([product(1.6, '100g')], key, 60) }));
  const shop = names(choose({ aim: 0, goal: { kcal: 26000, p: 1200, f: 700, c: 4200 }, mostFlavours: 3, fewestFlavours: 2 }, [...listOf(['oats', 'rice', 'tuna', 'beans', 'carrot', 'peas', 'spinach', 'banana', 'peanutbutter', 'milk', 'eggs', 'bread']), ...jars]));
  assert.deepEqual(shop.filter((key) => jars.some((jar) => jar.key === key)), ['garlic', 'cumin']);
});
test('a seasoning that no dish has goes first, also when it\'s cheaper than the ones that are used', () => {
  const jars = [['garlic', 1.6], ['chicken stock', 5.5], ['oregano', 1.2], ['chilli', 1]].map(([key, price], i) => ({ key, role: 'flavour', idle: i > 1, per: { kcal: 0, p: 0, f: 0, c: 0 }, want: 5, least: 5, most: 5, steps: priceSteps([product(price, '30g')], key, 5) }));
  for (const mostFlavours of [2, 4]) {
    const shop = names(choose({ aim: 0, mostFlavours, fewestFlavours: 2 }, [...listOf(ALL.filter((key) => key !== 'soysauce')), ...jars]));
    assert.deepEqual(shop.filter((key) => jars.some((jar) => jar.key === key)), ['garlic', 'chicken stock']);
  }
});
test('a seasoning that\'s at home is free, so there\'s no limit to those', () => {
  const jars = ['garlic', 'cumin', 'paprika', 'oregano'].map((key, i) => ({ key, role: 'flavour', per: { kcal: 0, p: 0, f: 0, c: 0 }, want: 5, least: 5, most: 5, steps: i > 0 ? [{ upTo: Infinity, cost: 0, product: null, units: 0 }] : priceSteps([product(2, '30g')], key, 5) }));
  const shop = names(choose({ mostFlavours: 1 }, [...listOf(ALL.filter((key) => key !== 'soysauce')), ...jars]));
  assert.deepEqual(jars.map(({ key }) => shop.includes(key)), [true, true, true, true]);
});
test('which seasonings stay goes by the dishes they\'re in, also when the price is all that counts for the foods', () => {
  const jars = [['garlic', 2.2], ['cumin', 2], ['oregano', 1.2], ['chilli', 1]].map(([key, price]) => ({ key, role: 'flavour', per: { kcal: 0, p: 0, f: 0, c: 0 }, want: 5, least: 5, most: 5, steps: priceSteps([product(price, '30g')], key, 5) }));
  const shop = names(choose({ aim: 0, loyalty: 0, mostFlavours: 4, fewestFlavours: 2 }, [...listOf(ALL.filter((key) => key !== 'soysauce')), ...jars]));
  assert.deepEqual(shop.filter((key) => jars.some((jar) => jar.key === key)), ['garlic', 'cumin']);
});
test('there is a reasonable amount of vegetables and fruit, also when that costs more', () => {
  const grams = ({ foods }, role) => foods.reduce((sum, { key, amount }) => sum + (FOODS[key][0] === role ? amount : 0), 0);
  const bare = choose({ aim: 0 }), healthy = choose({ aim: 0, goal: { ...goalFor(7), veg: 1750, fruit: 1050 } });
  assert.ok(grams(bare, 'veg') < 1700 || grams(bare, 'fruit') < 1000, 'the test needs a shop that would go without');
  assert.ok(grams(healthy, 'veg') >= 1700 && grams(healthy, 'fruit') >= 1000, `${grams(healthy, 'veg')}g and ${grams(healthy, 'fruit')}g`);
  assert.equal(healthy.met, true);
});
test('there are no more foods than the plan has room for', () => {
  const shop = choose({ aim: Infinity, mostFoods: 15 });
  assert.equal(shop.foods.filter(({ key }) => FOODS[key][0] !== 'flavour').length, 15);
  assert.equal(shop.met, true);
});
test('what does not keep is used up once it is bought', () => {
  const usedOf = (fresh) => { const { foods } = choose({ aim: Infinity }, listOf(ALL, { chicken: { want: 400, fresh } })), { amount } = foods.find(({ key }) => key === 'chicken'); return amount / 1200; };
  assert.ok(usedOf(true) > 0.8, `${usedOf(true)} of the pack`);
  assert.ok(usedOf(false) < 0.65, `${usedOf(false)} of the pack`);
});
test('no more packs of it are bought for that', () => {
  const packs = (fresh) => choose({ aim: Infinity }, listOf(ALL, { chicken: { want: 400, fresh }, yoghurt: { fresh }, banana: { fresh } })).foods.filter(({ key }) => ['chicken', 'yoghurt', 'banana'].includes(key)).map(({ units }) => units);
  assert.deepEqual(packs(true), packs(false));
});
test('what is at home costs nothing', () => {
  const home = [{ upTo: Infinity, cost: 0 }], shop = choose({ aim: 0 }, listOf(ALL, { rice: { steps: home }, oil: { steps: home } }));
  assert.ok(names(shop).includes('rice') && names(shop).includes('oil'));
  assert.equal(shop.foods.find(({ key }) => key === 'rice').cost, 0);
});
test('it says so when the foods cannot reach the targets', () => {
  const shop = choose({}, listOf(['carrot', 'spinach', 'tomato', 'apple', 'tuna']));
  assert.equal(shop.met, false);
  assert.ok(shop.foods.length > 0);
});
test('a week with 45 foods is worked out in a moment', () => {
  const many = [...listOf(ALL), ...listOf(ALL).map((food) => ({ ...food, key: `${food.key} 2` }))], began = Date.now();
  choose({ aim: 0, mostFoods: 36, fewestFoods: 18 }, many);
  assert.ok(Date.now() - began < 3000, `${Date.now() - began} ms`);
});

// ── Dishes stay whole ──
const isWhole = (shop, dish) => dish.needs.every(({ key }) => names(shop).includes(key));
const dish = (...needs) => ({ needs: needs.map((key, at) => ({ key, makesIt: makesIt(FOODS[key][0], at) })), weight: 1 });

test('one dear dish goes, rather than something out of three others', () => {
  const dishes = [dish('salmon', 'potato'), dish('chicken', 'rice', 'tomato'), dish('eggs', 'potato', 'spinach'), dish('tuna', 'pasta', 'tomato'), dish('beans', 'rice', 'yoghurt'), dish('chicken', 'potato', 'yoghurt')];
  const whole = choose({ aim: 75, dishes }), plain = choose({ aim: 75 });
  assert.ok(whole.cost <= 75 + 1e-9 || whole.cost <= plain.cost + 1e-9, `$${whole.cost}, and $${plain.cost} without looking at the dishes`);
  const kept = dishes.filter((one) => isWhole(whole, one)).length, before = dishes.filter((one) => isWhole(plain, one)).length;
  assert.ok(kept >= 4 && kept >= before, `${kept} dishes whole, and ${before} without looking at them`);
  assert.ok(!isWhole(whole, dishes[0]), 'the salmon');
  assert.equal(whole.met, true);
});
test('what only a dish that\'s gone needs goes along with it', () => {
  const others = [dish('chicken', 'rice', 'tomato'), dish('eggs', 'potato', 'carrot'), dish('tuna', 'pasta', 'spinach')];
  const [gone, needed] = [[dish('salmon', 'peas')], [dish('beans', 'peas')]].map((last) => names(choose({ aim: 55, dishes: [...others, ...last], fewestFoods: 8 })));
  assert.ok(!gone.includes('salmon') && !gone.includes('peas'), gone.join(', '));
  assert.ok(needed.includes('peas'), needed.join(', ')); // they stay for a dish that's still there
});
test('with too many foods, the ones that no dish needs go first', () => {
  const isThere = (dishes) => names(choose({ aim: 1000, mostFoods: 16, dishes })).includes('almonds'); // the last on the list
  assert.deepEqual([isThere([dish('almonds', 'milk')]), isThere([])], [true, false]);
});
test('when money is short there are fewer different breakfasts, not worse ones', () => {
  // One breakfast can come back on the other days, so the bread of another one goes before the rice of a dinner
  const breakfast = (...needs) => ({ ...dish(...needs), kind: 'breakfast', weight: 0.7 }), dishes = [breakfast('oats', 'milk', 'banana'), breakfast('bread', 'peanutbutter', 'apple'), breakfast('yoghurt', 'almonds', 'banana'), dish('tuna', 'pasta', 'tomato'), dish('beans', 'rice', 'spinach')];
  const shop = choose({ aim: 42, dishes, fewestFoods: 6 });
  assert.ok(isWhole(shop, dishes[0]), names(shop).join(', '));
  for (const { needs } of dishes.slice(3)) for (const { key, makesIt: isIt } of needs) assert.ok(!isIt || names(shop).includes(key), key);
  assert.ok(!names(shop).includes('bread'));
});
test('there is a proper portion for every dish that is about a food', () => {
  const amountOf = (dishes) => choose({ aim: 60, dishes }).foods.find(({ key }) => key === 'rice')?.amount || 0;
  assert.ok(amountOf([]) < 200, `${amountOf([])}g without dishes`);
  const dishes = [dish('rice', 'beans'), dish('tuna', 'rice'), dish('eggs', 'rice'), dish('rice', 'peas')];
  assert.ok(amountOf(dishes) >= 0.7 * 4 * PORTION, `${amountOf(dishes)}g for four dishes`);
});
test('and that doesn\'t depend on how well the AI added up', () => {
  const foods = listOf(ALL).map((food) => (food.key === 'rice' ? { ...food, want: 90 } : food)), dishes = [dish('rice', 'beans'), dish('tuna', 'rice'), dish('eggs', 'rice'), dish('rice', 'peas')];
  assert.ok(choose({ aim: 60, dishes }, foods).foods.find(({ key }) => key === 'rice').amount >= 0.7 * 4 * PORTION);
});
// Two seasonings at the end of the list: the second costs less, but it's in one dish
FOODS.honey = ['flavour', [330, 0, 0, 82], 60, 5, '400g']; FOODS.paprika = ['flavour', [313, 14, 13, 19], 10, 1.7, '35g']; FOODS.capers = ['flavour', [23, 2, 1, 2], 20, 3.4, '100g'];
test('a seasoning is worth what it does: for how many dishes, and whether they have another one', () => {
  const taste = (...tastes) => ({ ...dish('rice'), tastes, fewest: 2 }), foods = listOf([...ALL, 'honey', 'capers', 'paprika']);
  const jars = (dishes) => names(choose({ aim: 45, fewestFlavours: 2, dishes }, foods)).filter((key) => FOODS[key][0] === 'flavour');
  assert.deepEqual(jars([]), ['soysauce', 'honey']); // by their place on the list
  assert.deepEqual(jars([taste('soysauce', 'paprika'), taste('soysauce', 'paprika'), taste('soysauce', 'paprika', 'honey'), taste('soysauce', 'capers', 'honey')]), ['soysauce', 'paprika']);
});
test('and one that a dish is named after is worth more', () => {
  const foods = listOf([...ALL, 'honey', 'capers', 'paprika']), kept = (more) => names(choose({ aim: 45, fewestFlavours: 1, dishes: [{ ...dish('rice'), tastes: ['soysauce', 'paprika', 'capers'], fewest: 1, ...more }] }, foods));
  assert.deepEqual([{}, { named: ['capers'] }].map((more) => kept(more).includes('capers')), [false, true]);
});
test('so is a vegetable: the mushrooms of a mushroom pasta matter more than the spinach that comes with it', () => {
  const pasta = (isNamed) => ({ ...dish('pasta', 'tomato'), needs: [{ key: 'pasta', makesIt: true }, { key: 'tomato', makesIt: false, ...(isNamed && { isNamed }) }] }), others = [dish('tuna', 'rice'), dish('beans', 'potato')];
  const has = (isNamed) => names(choose({ aim: 0, limit: 60, aDish: 9, fewestFoods: 6, dishes: [pasta(isNamed), ...others] })).includes('tomato');
  assert.deepEqual([has(false), has(true)], [false, true]);
});
test('the dish they asked for keeps what belongs in it, before the others', () => {
  const dishes = [dish('eggs', 'bread', 'tomato'), dish('tuna', 'pasta', 'peas'), dish('beans', 'rice', 'spinach')], has = (isAsked) => { const shop = choose({ aim: 45, fewestFoods: 6, dishes: [{ ...dishes[0], isAsked }, ...dishes.slice(1)] }); return isWhole(shop, dishes[0]); };
  assert.deepEqual([has(false), has(true)], [false, true]);
});
test('and below what the budget starts at, variety is worth more', () => {
  const dishes = [dish('tuna', 'pasta'), dish('beans', 'rice'), dish('yoghurt', 'potato', 'peas'), dish('eggs', 'bread', 'tomato'), dish('beans', 'potato')];
  const [cheap, rich] = [0, 90].map((from) => choose({ aim: 0, dishes, limit: 90, aDish: 3, from, fewestFoods: 6 }));
  assert.ok(rich.cost > cheap.cost && rich.cost < 60, `$${cheap.cost} and $${rich.cost}`);
  assert.ok(dishes.filter((one) => isWhole(rich, one)).length > dishes.filter((one) => isWhole(cheap, one)).length);
});
test('nothing is spoiled for a dollar when the shop is cheap enough already', () => {
  const dishes = [dish('salmon', 'potato'), dish('chicken', 'rice', 'tomato'), dish('eggs', 'potato', 'spinach'), dish('tuna', 'pasta', 'tomato'), dish('beans', 'rice', 'yoghurt'), dish('chicken', 'potato', 'yoghurt')];
  const strict = choose({ aim: 45, dishes }), easy = choose({ aim: 45, dishes, limit: 100, aDish: 6 });
  const whole = (shop) => dishes.filter((one) => isWhole(shop, one)).length;
  assert.ok(whole(easy) > whole(strict) && easy.cost <= 100, `${whole(easy)} dishes for $${easy.cost}, and ${whole(strict)} for $${strict.cost}`);
  assert.ok(!isWhole(easy, dishes[0]), 'the salmon costs too much for one dish');
});
test('a plan without dishes to look at is as it was', () => {
  for (const aim of [0, 80, 110]) assert.deepEqual(choose({ aim, dishes: [] }), choose({ aim }));
});
