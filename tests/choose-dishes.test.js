'use strict';
// Which dish goes where (utils/choose-dishes.js), with made-up dishes and prices

const { test } = require('node:test');
const assert = require('node:assert/strict');
require('./stand-ins');
const { chooseDishes, sized } = require('../utils/choose-dishes');
const { costOf } = require('../utils/price-steps');

const pack = (grams, price) => Array.from({ length: 8 }, (_, i) => ({ upTo: grams * (i + 1), cost: price * (i + 1), units: i + 1 }));
const per = (kcal, p, f, c) => ({ kcal: kcal / 100, p: p / 100, f: f / 100, c: c / 100 });
const FOODS = new Map(Object.entries({
  oats: { steps: pack(750, 1.7), per: per(380, 12, 8, 58), role: 'carbs' }, milk: { steps: pack(2000, 3.4), per: per(65, 3.4, 3.5, 5), role: 'dairy' }, banana: { steps: pack(120, 0.6), per: per(95, 1.4, 0.2, 20), role: 'fruit' },
  eggs: { steps: pack(600, 6), per: per(130, 12.5, 9, 1), role: 'protein' }, bread: { steps: pack(700, 3), per: per(240, 10, 3, 40), role: 'carbs' }, pb: { steps: pack(375, 3), per: per(620, 24, 51, 13), role: 'fat' },
  rice: { steps: pack(1000, 2.5), per: per(350, 7, 0.6, 78), role: 'carbs' }, chicken: { steps: pack(500, 6), per: per(120, 20, 4, 0), role: 'protein' }, salmon: { steps: pack(250, 11), per: per(210, 20, 14, 0), role: 'protein' },
  beans: { steps: pack(250, 1), per: per(105, 6.6, 0.6, 14), role: 'protein' }, veg: { steps: pack(1000, 2.8), per: per(45, 2, 0.3, 6), role: 'veg' }, oil: { steps: pack(500, 8), per: per(880, 0, 100, 0), role: 'fat' }, soy: { steps: pack(250, 2), per: per(60, 8, 0, 5), role: 'flavour' }, curry: { steps: pack(40, 2), per: per(300, 14, 14, 20), role: 'flavour' },
}));
const dish = (type, id, parts, more = {}) => ({ id, type, parts: Object.entries(parts).map(([key, grams]) => ({ key, grams, forTaste: /soy|curry/.test(key), ...(key === 'banana' && { each: 120 }), ...(key === 'bread' && { each: 38 }), ...(key === 'eggs' && { each: 50 }) })), ...more });
const DISHES = [
  dish('Breakfast', 'porridge', { oats: 80, milk: 250, banana: 120 }), dish('Breakfast', 'eggs on toast', { eggs: 100, bread: 76, oil: 5 }, { place: 1 }),
  dish('Lunch', 'chicken fried rice', { rice: 80, chicken: 120, veg: 150, soy: 15, oil: 8 }, { main: 'chicken', form: 'rice' }), dish('Lunch', 'bean curry', { beans: 180, rice: 80, veg: 150, curry: 5, oil: 8 }, { place: 1, main: 'beans', form: 'curry' }),
  dish('Dinner', 'salmon and rice', { salmon: 160, rice: 80, veg: 200, soy: 10, oil: 5 }, { main: 'salmon', form: 'plate' }), dish('Dinner', 'chicken curry', { chicken: 160, rice: 80, veg: 200, curry: 5, oil: 8 }, { place: 1, main: 'chicken', form: 'curry' }),
  dish('Dinner', 'beans on rice', { beans: 200, rice: 80, veg: 180, soy: 10, oil: 8 }, { place: 2, main: 'beans', form: 'plate' }),
  dish('Snack', 'toast with pb and banana', { bread: 76, pb: 25, banana: 120 }), dish('Snack', 'banana shake', { banana: 120, milk: 300, oats: 30 }, { place: 1 }),
];
const slotsFor = (days, types = ['Breakfast', 'Lunch', 'Dinner', 'Snack']) => Array.from({ length: days }, (_, d) => types.map((type) => ({ day: d + 1, type }))).flat();
const repeats = (most, kinds) => Object.fromEntries(['Breakfast', 'Lunch', 'Dinner', 'Snack'].map((type) => [type, { most, kinds }]));
const LOW = { aim: 0, to: 40, aDish: 4, below: 1, over: 1.6, off: 1.25 }, HIGH = { aim: 90, to: 110, aDish: 14, below: 0.1, over: 2.5, off: 2.5 };
const choose = (more = {}) => chooseDishes({ slots: slotsFor(3), dishes: DISHES, foods: FOODS, targets: { calories: 2200, protein: 110, fat: 65, carbs: 290 }, kcalFor: (type) => (type === 'Snack' ? 350 : 616), budget: LOW, often: 0, repeats: repeats(2, 2), ...more });
const names = ({ menu }) => menu.map(({ id }) => id);

test('every slot has a whole dish that\'s made for that meal', () => {
  const { menu, amounts, cost } = choose();
  assert.equal(menu.length, 12);
  menu.forEach((one, s) => { const { type } = slotsFor(3)[s]; assert.ok(one.type === type || (/Lunch|Dinner/.test(one.type) && /Lunch|Dinner/.test(type)), `${one.id} for ${type}`); });
  for (const { parts } of menu) for (const { key } of parts) assert.ok(amounts.get(key) > 0, key);
  assert.ok(cost > 10 && cost < 60, `${cost}`);
});
test('a small budget has cheaper dishes, and a large one the first choice', () => {
  assert.ok(!names(choose()).includes('salmon and rice'));
  const rich = choose({ budget: HIGH });
  assert.ok(names(rich).includes('salmon and rice'));
  assert.ok(rich.cost > choose().cost);
});
test('what they asked for is there, whatever it costs', () => {
  const asked = DISHES.map((one) => (one.id === 'salmon and rice' ? { ...one, meets: [0] } : one)), { menu, unmet } = choose({ dishes: asked, wishes: 1 });
  assert.ok(menu.some(({ id }) => id === 'salmon and rice'));
  assert.deepEqual(unmet, []);
  assert.deepEqual(choose({ wishes: 1 }).unmet, [0]); // nobody has it
});
test('no dish twice a day, and no more often than they like', () => {
  for (const often of [0, 1, 2]) {
    const { menu } = choose({ often, repeats: repeats(often === 2 ? 1 : 2, often === 2 ? 3 : 2), budget: HIGH }), ids = menu.map(({ id }) => id);
    for (let d = 0; d < 3; d += 1) assert.equal(new Set(ids.slice(d * 4, d * 4 + 4)).size, 4, ids.join(', '));
    const mains = ids.filter((_, s) => [1, 2].includes(s % 4));
    if (often === 2) assert.ok(new Set(mains).size >= 5, mains.join(', ')); // there are five for six places
  }
});
test('a dish can suit one of the main meals more than the other', () => {
  const at = (elsewhere) => choose({ dishes: DISHES.map((one) => (one.id === 'bean curry' ? { ...one, elsewhere } : one)) }).menu.flatMap(({ id }, s) => (id === 'bean curry' ? [slotsFor(3)[s].type] : []));
  assert.ok(at(3).length > 0 && at(3).every((type) => type === 'Lunch'), at(3).join()); // it's too simple for their dinner
  assert.ok(at(-3).length > 0 && at(-3).every((type) => type === 'Dinner'), at(-3).join());
});
test('two that are hardly different count as the same one', () => {
  const twin = { ...DISHES[2], id: 'fried rice with chicken', place: 0 }, dishes = [...DISHES.map((one) => (one.id === 'chicken fried rice' ? { ...one, kin: 'fried rice' } : one)), { ...twin, kin: 'fried rice' }];
  const { menu } = choose({ dishes, often: 2, repeats: repeats(1, 3), budget: HIGH });
  assert.ok(menu.filter(({ kin }) => kin === 'fried rice').length <= 2);
  for (let d = 0; d < 3; d += 1) assert.ok(menu.slice(d * 4, d * 4 + 4).filter(({ kin }) => kin === 'fried rice').length <= 1);
});
test('two pasta dishes on one day are dull, so another lunch may cost a few dollars more, but not a fortune', () => {
  // A day of 27 December 2026 had sardine spaghetti for lunch and spaghetti bolognese for dinner
  const foods = new Map([...FOODS, ['pasta', { steps: pack(500, 1), per: per(355, 12, 2, 71), role: 'carbs' }], ['mince', { steps: pack(500, 7), per: per(160, 21, 8, 0), role: 'protein' }], ['dear beans', { steps: pack(250, 12), per: per(105, 6.6, 0.6, 14), role: 'protein' }]]);
  const day = (stew) => names(choose({ foods, slots: slotsFor(1, ['Lunch', 'Dinner']), repeats: { Lunch: { most: 1, kinds: 1 }, Dinner: { most: 1, kinds: 1 } }, targets: { calories: 1232, protein: 60, fat: 30, carbs: 170 }, dishes: [
    dish('Lunch', 'bean pasta', { pasta: 90, beans: 150, veg: 100, oil: 8 }, { main: 'beans', form: 'pasta' }), dish('Lunch', 'bean stew', stew, { place: 1, main: 'beans', form: 'stew' }), dish('Dinner', 'beef pasta', { pasta: 90, mince: 120, veg: 150, oil: 8 }, { main: 'mince', form: 'pasta', meets: [0] }), // they asked for this one
  ], wishes: 1 })).sort();
  assert.deepEqual(day({ beans: 200, bread: 76, veg: 150, oil: 8 }), ['bean stew', 'beef pasta']);
  assert.deepEqual(day({ 'dear beans': 200, bread: 76, veg: 150, oil: 8 }), ['bean pasta', 'beef pasta']);
});
test('a dish isn\'t there more often than they\'d like just because the others are dearer', () => {
  const jar = ({ id }) => `jar for ${id}`, others = DISHES.filter(({ type }) => type !== 'Snack').map((one) => ({ ...one, parts: [...one.parts, { key: jar(one), grams: 4 }] }));
  const cheap = [dish('Lunch', 'lentils', { beans: 220, rice: 90, oil: 8 }, { main: 'beans', form: 'plate' }), dish('Breakfast', 'plain eggs', { eggs: 100, bread: 76, oil: 5 }), ...others];
  const foods = new Map([...FOODS, ...others.map((one) => [jar(one), { steps: pack(7, 6), per: per(100, 5, 5, 5), role: 'flavour' }])]);
  const { menu } = choose({ slots: slotsFor(3, ['Breakfast', 'Lunch', 'Dinner']), dishes: cheap, foods, budget: { ...LOW, to: 10, over: 5 } }), often = (name) => menu.filter(({ id }) => id === name).length;
  assert.deepEqual([often('lentils'), often('plain eggs')], [2, 2], menu.map(({ id }) => id).join(', '));
});
test('a food that only one dish needs isn\'t worth a pack when money\'s tight', () => {
  const dear = dish('Lunch', 'truffle rice', { rice: 80, veg: 150, truffle: 5 }, { main: 'truffle', form: 'plate' }), foods = new Map([...FOODS, ['truffle', { steps: pack(20, 18), per: per(100, 5, 5, 5), role: 'flavour' }]]);
  assert.ok(!names(choose({ dishes: [dear, ...DISHES], foods })).includes('truffle rice'));
});
test('the days can come to their targets', () => {
  const { menu, isOnTarget } = choose({ targets: { calories: 2200, protein: 115, fat: 66, carbs: 280 }, budget: HIGH });
  assert.ok(isOnTarget);
  assert.ok(menu.filter(({ main }) => main === 'chicken' || main === 'salmon').length >= 3); // that takes some
});
test('the cheapest there is costs no more than what\'s chosen', () => assert.ok(choose({ isCheapest: true }).cost <= choose().cost + 1e-9));
test('for a big appetite a dish that still fits on a plate goes before a mountain of vegetables', () => {
  const foods = new Map([...FOODS, ['potatoes', { steps: pack(2000, 4), per: per(70, 2, 0.1, 14), role: 'carbs' }], ['pasta', { steps: pack(500, 1.5), per: per(350, 12, 2, 70), role: 'carbs' }], ['mince', { steps: pack(500, 6), per: per(220, 19, 16, 0), role: 'protein' }]]);
  const mains = [dish('Lunch', 'potato and veg pan', { potatoes: 400, beans: 150, veg: 200, oil: 8 }, { main: 'beans', form: 'pan' }), dish('Dinner', 'potato curry', { potatoes: 400, beans: 150, veg: 200, curry: 5, oil: 8 }, { main: 'beans', form: 'curry' }), dish('Lunch', 'pasta with mince', { pasta: 100, mince: 120, veg: 150, oil: 8 }, { place: 1, main: 'mince', form: 'pasta' }), dish('Dinner', 'rice and mince', { rice: 90, mince: 120, veg: 150, soy: 10, oil: 5 }, { place: 1, main: 'mince', form: 'rice' })];
  const menuFor = (calories) => names(choose({ dishes: [...DISHES.filter(({ type }) => /Breakfast|Snack/.test(type)), ...mains], foods, slots: slotsFor(1), targets: { calories, protein: calories * 0.045, fat: calories * 0.03, carbs: calories * 0.135 }, kcalFor: (type) => calories * (type === 'Snack' ? 0.16 : 0.28), budget: HIGH }));
  assert.ok(!menuFor(3600).some((name) => /potato/.test(name)), menuFor(3600).join(', '));
  assert.ok(menuFor(1800).some((name) => /potato/.test(name)), menuFor(1800).join(', ')); // on a usual plate they're fine
});
test('the focus of a menu is in it on enough days', () => {
  const dishes = DISHES.map((one) => (one.id === 'eggs on toast' ? { ...one, focus: ['greens'] } : one)), days = ({ menu }) => menu.filter(({ id }) => id === 'eggs on toast').length;
  assert.ok(days(choose({ dishes, focus: { greens: 2 } })) >= 2);
});
test('something that\'s only worth its pack when two days have it is found too', () => {
  const foods = new Map([...FOODS, ['greens', { steps: pack(500, 15), per: per(23, 2.9, 0.4, 1.4), role: 'veg' }]]); // a day without it is as bad as $12
  const green = [dish('Lunch', 'green fried rice', { rice: 80, chicken: 120, greens: 100, soy: 15, oil: 8 }, { place: 3, main: 'chicken', form: 'rice' }), dish('Dinner', 'green curry', { beans: 180, rice: 80, greens: 100, curry: 5, oil: 8 }, { place: 3, main: 'beans', form: 'curry' })].map((one) => ({ ...one, focus: ['greens'] }));
  const { menu } = choose({ dishes: [...DISHES, ...green], foods, focus: { greens: 2 } });
  assert.ok(menu.filter(({ focus }) => focus).length >= 2, menu.map(({ id }) => id).join(', '));
});
test('days short of protein get dishes with more of it, and that counts for more the more their targets are worth', () => {
  const targets = { calories: 2200, protein: 150, fat: 65, carbs: 245 };
  const proteinOf = (off) => { const { menu, amounts } = choose({ targets, budget: { ...HIGH, off } }); assert.equal(menu.length, 12); return [...amounts].reduce((sum, [key, grams]) => sum + (grams * FOODS.get(key).per.p), 0) / 3; };
  assert.ok(proteinOf(2.5) > proteinOf(0) + 5, `${proteinOf(2.5).toFixed(0)}g a day, and ${proteinOf(0).toFixed(0)}g when targets don't count`);
});
test('no other start gets to a much better menu than the one that\'s chosen', () => {
  let seed = 7;
  const random = () => { seed = (seed * 48271) % 2147483647; return seed / 2147483647; }, some = (list) => list[Math.floor(random() * list.length)];
  const many = Array.from({ length: 5 }, (_, n) => DISHES.map((one) => ({ ...one, id: `${one.id} ${n}`, place: n, parts: one.parts.filter((_, i) => i === 0 || random() < 0.85).map((part) => ({ ...part, grams: part.each ? part.grams : part.grams * (0.7 + 0.6 * random()) })) }))).flat();
  for (const [days, budget] of [[3, LOW], [7, { aim: 70, to: 90, aDish: 9, below: 0.3, over: 4, off: 2.5 }]]) {
    const ask = { slots: slotsFor(days), dishes: many, budget, often: 1, repeats: repeats(2, days) }, { score } = choose(ask);
    const others = Array.from({ length: 10 }, () => choose({ ...ask, from: ask.slots.map(({ type }) => some(many.filter((one) => one.type === type)).id) }).score);
    assert.ok(score <= Math.min(...others) * 1.05, `${days} days: ${score.toFixed(2)}, and ${Math.min(...others).toFixed(2)} from another start`);
  }
});
test('a week with five meals a day is chosen in no time', () => {
  const many = Array.from({ length: 5 }, (_, n) => DISHES.map((one) => ({ ...one, id: `${one.id} ${n}`, parts: one.parts.map((part) => ({ ...part, grams: part.grams * (1 + n / 20) })) }))).flat(), began = Date.now();
  const { menu } = choose({ slots: slotsFor(7, ['Breakfast', 'Lunch', 'Dinner', 'Snack', 'Snack']), dishes: many, often: 2, repeats: repeats(1, 7) });
  assert.equal(menu.length, 35);
  assert.ok(Date.now() - began < 2500, `${Date.now() - began} ms`);
});
test('a meal is sized with whole eggs, slices and fruit', () => {
  const { amounts, kcal } = sized(DISHES[1].parts, FOODS, 616), of = Object.fromEntries(amounts);
  assert.ok(of.eggs % 50 === 0 && of.bread % 38 === 0, JSON.stringify(of));
  assert.ok(kcal > 480, `${kcal}`);
  assert.equal(costOf(pack(500, 2), 700), 4);
  assert.equal(costOf(pack(500, 2), 0), 0);
});
