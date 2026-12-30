'use strict';
// Swapping an ingredient: what the server offers (utils/make-swap.js), and what it does to the plan in the app
// (web/src/helpers/swap.js). Everything has to follow: the recipe, the amounts, the totals, the list and what it costs.

const { answer, callApi } = require('./stand-ins');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { openKitchen, makePlan, COOKBOOK } = require('./stand-ins/kitchen');

const swap = import('../web/src/helpers/swap.js'), packs = import('../web/src/helpers/packs.js'), nutrition = import('../web/src/helpers/nutrition.js');
const serve = require('../api/price-search');

const EXTRA = [
  ['Coles Firm Tofu', '450g', 3.5, [125, 14, 7, 1.5], { contains: 'Soy' }], ['Coles Quinoa', '500g', 4.5, [368, 14, 6, 57]], ['Coles Brown Rice', '1kg', 2.8, [355, 7.5, 2.8, 73]],
  ['Coles Turkey Breast Steaks', '500g', 12, [105, 24, 1, 0]], ['Coles Pork Loin Steaks', '500g', 9, [120, 22, 3.5, 0]],
];
const FORM = { store: 'Coles', pantry: '' };
// Every day has chicken breast with rice at lunch, and chickpeas at dinner
const MENU = [...COOKBOOK.filter(({ name }) => /Garlic Soy Chicken|Cumin Chickpeas/.test(name)), ...COOKBOOK.filter(({ meal }) => !/Lunch|Dinner/.test(meal))];
/** A plan the way the app has it, and a way to ask about it. */
async function planned(form = {}, kitchen = {}) {
  openKitchen({ dishes: MENU, ...kitchen, extra: (kitchen.extra || []).filter((row) => !EXTRA.includes(row)) }); // the foods to swap to aren't in the plan yet
  const { mealPlan, results, uniqueIngredients, budget, about } = await makePlan({ days: '3', mealVariety: 'High Repetition', cuisine: 'chicken with rice, chickpeas, porridge', ...form });
  return { open: openKitchen({ extra: EXTRA, dishes: MENU, ...kitchen }), plan: { mealPlan, results, uniqueIngredients, budget, about } };
}
const ask = async (step, body) => callApi(serve, { method: 'POST', query: { swap: step }, body: JSON.parse(JSON.stringify(body)) });
const keyOf = (plan, pattern) => Object.entries(plan.results).find(([, { originalIngredient }]) => pattern.test(originalIngredient))?.[0];
const mealsWith = (plan, key) => plan.mealPlan.flatMap(({ meals }) => meals).filter(({ items }) => items.some(({ food }) => food === key));
const offered = async (plan, pattern, more = {}, places) => {
  const { swapQuestion, placesOf } = await swap, key = keyOf(plan, pattern), at = places || placesOf(plan.mealPlan, key);
  const question = swapQuestion(plan, key, at, { ...FORM, ...more });
  return { key, at, question, ...(await ask('options', question)) };
};

// ── What's offered ──
test('substitutes come with what changes, how to cook them, how much of them, and a price', async () => {
  const { plan } = await planned(), { status, body, at } = await offered(plan, /chicken breast/);
  assert.equal(status, 200);
  assert.equal(body.does, 'The main part'); // the AI had a look at these very dishes
  const byName = Object.fromEntries(body.options.map((option) => [option.name, option]));
  const thigh = byName['chicken thigh'], tofu = byName['firm tofu'];
  assert.equal(thigh.fit, 'close');
  assert.equal(thigh.from, 'store');
  assert.match(thigh.result.productName, /Chicken Thigh/);
  assert.ok(tofu.changes && tofu.result.price === 3.5);
  assert.deepEqual(Object.keys(thigh.items), at.map(({ id }) => id));
  for (const [id, item] of Object.entries(thigh.items)) {
    const old = at.find((place) => place.id === id).meal.items.find(({ food }) => food === 'chicken_breast');
    assert.ok(Math.abs(item.amount * 19 / (old.amount * 22) - 1) < 0.35, `${item.amount}g for ${old.amount}g`); // about as much protein
  }
  assert.ok(!body.options.some(({ name }) => /chicken breast/.test(name)));
});
test('what\'s at home comes first, then what\'s on the list already, and neither is looked for at the store', async () => {
  const { open, plan } = await planned();
  assert.ok(keyOf(plan, /chickpea/), 'the plan has chickpeas');
  open.asked.length = 0;
  const { body } = await offered(plan, /chicken breast/, { pantry: 'firm tofu' }), froms = body.options.map(({ from }) => from);
  const tofu = body.options.find(({ name }) => name === 'firm tofu'), chickpeas = body.options.find(({ name }) => /chickpeas/.test(name));
  assert.equal(tofu.from, 'home');
  assert.equal(tofu.result.atHome, true);
  assert.deepEqual([chickpeas.from, chickpeas.key, chickpeas.result], ['list', keyOf(plan, /chickpea/), null]);
  const different = body.options.filter(({ fit }) => fit === body.options.find(({ name }) => name === 'firm tofu').fit).map(({ from }) => from);
  assert.deepEqual(different, [...different].sort((a, b) => ['home', 'list', 'store'].indexOf(a) - ['home', 'list', 'store'].indexOf(b)), froms.join());
});
test('a food they came for is looked for first, and is at the top', async () => {
  const { plan } = await planned();
  const { body } = await offered(plan, /jasmine rice/, { wish: 'quinoa' });
  assert.equal(body.options[0].name, 'quinoa'); // not a close match, so it would be further down
  const { body: usual } = await offered(plan, /jasmine rice/, { wish: 'motor oil' });
  assert.notEqual(usual.options[0]?.name, 'motor oil'); // only what the table has
});
test('a question that\'s far longer than a plan is cut short before an AI sees it', async () => {
  const { open, plan } = await planned(), { question } = await offered(plan, /chicken breast/), long = 'x'.repeat(50000);
  open.asked.length = 0;
  const huge = { ...question, meals: question.meals.map((meal) => ({ ...meal, name: `${meal.name} ${long}`, instructions: Array(500).fill(long), items: [...meal.items, ...Array(500).fill({ key: long, food: 'y', amount: 1 }), null, { key: 7 }] })) };
  assert.equal((await ask('options', huge)).status, 200);
  assert.ok(open.asked.length > 0 && open.asked.every((prompt) => prompt.length < 60000), open.asked.map((prompt) => prompt.length).join());
  assert.equal((await ask('make', { ...question, to: { name: long } })).status, 400);
  assert.equal((await ask('options', { ...question, food: { ...question.food, name: long } })).status, 400);
});
test('nobody is offered what they can\'t have, not by the table and not by the AI', async () => {
  const { plan } = await planned();
  const { body } = await offered(plan, /chicken breast/, { needs: { diet: 'vegan', allergies: ['soy'], avoid: '' } });
  assert.ok(body.options.length > 0);
  assert.ok(body.options.every(({ name }) => !/chicken|turkey|pork|fish|tofu/.test(name)), body.options.map(({ name }) => name).join());
  const { plan: other } = await planned({}, { coach: () => ({ does: 'Heat', ideas: [], more: [{ name: 'satay sauce', fit: 'close', changes: 'Nutty', how: '', instead: 100 }, { name: 'chilli flakes', fit: 'close', changes: 'Hotter', how: '', instead: 20 }] }) });
  const pepper = await offered(other, /^salt$/, { needs: { diet: '', allergies: ['peanut'], avoid: '' }, pantry: 'chilli flakes, satay sauce' });
  assert.deepEqual(pepper.body.options.map(({ name }) => name), ['chilli flakes']);
});
test('an idea the AI says ruins the dish isn\'t offered, and without the AI there\'s still the table', async () => {
  const { plan } = await planned({}, { coach: (usual, prompt) => ({ ...usual, ideas: usual.ideas.map((idea) => (new RegExp(`^${idea.idea}\\. chicken thigh$`, 'm').test(prompt) ? { ...idea, fit: 'no' } : idea)) }) });
  assert.ok(!(await offered(plan, /chicken breast/)).body.options.some(({ name }) => name === 'chicken thigh'));
  const { plan: again } = await planned({}, { coach: () => { throw new Error('busy'); } });
  const { body } = await offered(again, /chicken breast/), thigh = body.options.find(({ name }) => name === 'chicken thigh');
  assert.equal(body.does, 'The main protein');
  assert.deepEqual([thigh.fit, thigh.changes], ['close', 'Juicy, with a bit more fat']);
});
test('something else on the list is only offered when the AI says it suits these dishes', async () => {
  const names = async (coach) => { const { plan } = await planned({}, { coach }); return (await offered(plan, /rolled oats/)).body.options.map(({ name }) => name); };
  const onTheList = (name) => /jasmine rice|bread|pasta/.test(name); // and not for a porridge
  assert.ok((await names((usual) => usual)).some(onTheList), 'the AI is fine with it');
  const unjudged = [await names(() => { throw new Error('busy'); }), await names((usual) => ({ ...usual, ideas: usual.ideas.slice(0, 1) }))];
  for (const offers of unjudged) {
    assert.ok(offers.length > 0, 'the table\'s own ideas stay');
    assert.ok(!offers.some(onTheList), offers.join(', '));
  }
});
test('a food the store doesn\'t have isn\'t offered, and the few calls that are left aren\'t spent on prices', async () => {
  const { plan } = await planned(), { body } = await offered(plan, /chicken breast/);
  assert.ok(!body.options.some(({ name }) => /white fish/.test(name)), 'there\'s none on these shelves');
  answer.stored.set('cheffy:shop:v1:coles:calls', JSON.stringify({ limit: 1000, left: 20, resetAt: Date.now() + 1e9, at: Date.now() }));
  for (const key of [...answer.stored.keys()]) if (/search|shelf/.test(key)) answer.stored.delete(key);
  const calls = [], usual = answer.axios;
  answer.axios = async (...given) => { calls.push(given[0]); return usual(...given); };
  const saving = await offered(plan, /chicken breast/);
  assert.equal(calls.filter((url) => /search|products/.test(url)).length, 0);
  assert.ok(saving.body.options.some(({ from, result }) => from === 'store' && result === null));
});

// ── The swap itself ──
const swapped = async (plan, pattern, name, more = {}, places) => {
  const { swapMade, withSwap } = await swap, { key, at, question, body } = await offered(plan, pattern, more, places), option = body.options.find((one) => one.name === name);
  assert.ok(option, `${name} in ${body.options.map((one) => one.name).join()}`);
  const { status, body: made } = await ask('make', swapMade(question, option));
  return { key, at, option, status, made, next: status === 200 ? withSwap(plan, { key, option, made, at }) : null };
};
/** Everything that has to agree in a plan. */
async function adds(plan) {
  const { addUp } = await nutrition, amounts = {};
  for (const { dayNumber, meals, totals } of plan.mealPlan) {
    for (const meal of meals) {
      const kcal = Math.round(addUp(meal.items, plan.results).parts.reduce((sum, part) => sum + part.kcal, 0));
      assert.ok(Math.abs(kcal - meal.subtotal_kcal) <= 1, `${meal.name}: ${kcal} and ${meal.subtotal_kcal}`);
      for (const { food, amount, bought } of meal.items) { amounts[food] = amounts[food] || { grams: 0, days: new Set() }; amounts[food].grams += bought ?? amount; amounts[food].days.add(dayNumber); }
    }
    assert.ok(Math.abs(totals.calories - meals.reduce((sum, meal) => sum + meal.subtotal_kcal, 0)) <= 3);
  }
  assert.deepEqual(Object.keys(plan.results).sort(), Object.keys(amounts).sort(), 'the list has exactly what the meals use');
  assert.deepEqual(plan.uniqueIngredients.map(({ normalizedKey }) => normalizedKey).sort(), Object.keys(amounts).sort());
  for (const [key, { grams, days }] of Object.entries(amounts)) {
    assert.ok(Math.abs(plan.results[key].totalGramsRequired - grams) < 1, `${key}: ${plan.results[key].totalGramsRequired} and ${grams}`);
    assert.deepEqual([...plan.results[key].dayRefs].sort(), [...days].sort(), key);
    const listed = plan.uniqueIngredients.find(({ normalizedKey }) => normalizedKey === key);
    assert.equal(listed.totalGramsRequired, plan.results[key].totalGramsRequired);
    assert.ok(!('allProducts' in listed));
  }
}
test('a swap goes through the recipe, the amounts, the totals, the list and the bill', async () => {
  const { plan } = await planned(), before = JSON.stringify(plan), { priceList } = await packs;
  await adds(plan);
  const { key, next, made } = await swapped(plan, /chicken breast/, 'firm tofu');
  await adds(next);
  assert.equal(JSON.stringify(plan), before, 'the plan it came from is left alone');
  assert.equal(mealsWith(next, key).length, 0);
  assert.ok(!next.results[key]);
  const tofu = keyOf(next, /tofu/);
  assert.equal(mealsWith(next, tofu).length, mealsWith(plan, key).length);
  assert.equal(next.results[tofu].allProducts.find(({ url }) => url === next.results[tofu].currentSelectionURL).label.used, true, 'by its label');
  for (const meal of mealsWith(next, tofu)) assert.match(meal.instructions.join(' '), /firm tofu/);
  for (const meal of mealsWith(next, tofu)) assert.doesNotMatch(`${meal.name} ${meal.description} ${meal.instructions.join(' ')}`, /chicken/i);
  assert.equal(made.meals.length, mealsWith(plan, key).length);
  const [was, is] = [plan, next].map(({ results }) => priceList(results));
  assert.ok(Math.abs(was.total - was.lines[key].cost + is.lines[tofu].cost - is.total) < 0.01);
  assert.deepEqual(next.about.swaps.map(({ from, to }) => [from, to]), [['chicken breast', 'firm tofu']]);
});
test('one meal can be swapped and the rest stays', async () => {
  const { placesOf } = await swap, { plan } = await planned({ days: '7' }), key = keyOf(plan, /chicken breast/), all = placesOf(plan.mealPlan, key);
  assert.ok(all.length > 1);
  const { next } = await swapped(plan, /chicken breast/, 'chicken thigh', {}, all.slice(0, 1));
  await adds(next);
  assert.equal(mealsWith(next, key).length, all.length - 1);
  assert.ok(next.results[key].totalGramsRequired < plan.results[key].totalGramsRequired);
  const others = ({ mealPlan }) => mealPlan.filter((_, d) => d !== all[0].day);
  assert.deepEqual(others(next), others(plan)); // the other days weren't touched
});
test('a swap with something that\'s on the list uses more of it, and the packs follow', async () => {
  const { plan } = await planned({ days: '3' }), { key, next, made } = await swapped(plan, /chicken breast/, 'canned chickpeas'), chickpeas = keyOf(plan, /chickpea/);
  assert.equal(made.result, null);
  assert.equal(made.key, chickpeas);
  await adds(next);
  assert.ok(next.results[chickpeas].totalGramsRequired > plan.results[chickpeas].totalGramsRequired);
  assert.ok(!next.results[key]);
});
test('a recipe that can\'t be written well means nothing changes', async () => {
  const { plan } = await planned({}, { recipe: (usual, prompt) => (/ again, now with /.test(prompt) ? { ...usual, instructions: ['Fry the chicken breast in 1 cup water.', ...usual.instructions] } : usual) });
  const { status, made } = await swapped(plan, /chicken breast/, 'firm tofu');
  assert.equal(status, 422);
  assert.match(made.message, /recipe/i);
});
test('a second try is told what was wrong with the first', async () => {
  let tries = 0;
  const { open, plan } = await planned({ days: '1' }, { recipe: (usual, prompt) => (/ again, now with /.test(prompt) && !/last try/.test(prompt) ? (tries += 1, { ...usual, instructions: ['Slice the chicken breast.', ...usual.instructions] }) : usual) });
  const { status } = await swapped(plan, /chicken breast/, 'firm tofu');
  assert.equal(status, 200);
  assert.ok(tries > 0);
  assert.ok(open.asked.some((prompt) => /last try couldn't be used: .*chicken/.test(prompt)));
});
test('a product with something they can\'t have in it is passed over, and without one that\'s fine nothing changes', async () => {
  const needs = { diet: '', allergies: ['gluten'], avoid: '' };
  const shelves = (...rows) => ({ extra: [...EXTRA.filter(([name]) => !/Quinoa/.test(name)), ...rows] });
  const { plan } = await planned({}, shelves(['Coles Quinoa', '500g', 3, [368, 14, 6, 57], { contains: 'Gluten' }], ['Organic Quinoa', '500g', 5, [368, 14, 6, 57], { ingredients: 'Quinoa' }]));
  const { made, next } = await swapped(plan, /jasmine rice/, 'quinoa', { needs });
  assert.equal(made.result.productName, 'Organic Quinoa');
  assert.ok(!made.result.allProducts.some(({ name }) => name === 'Coles Quinoa'));
  await adds(next);
  const { plan: other } = await planned({}, shelves(['Coles Quinoa', '500g', 3, [368, 14, 6, 57], { contains: 'Gluten' }]));
  const { status, made: refused } = await swapped(other, /jasmine rice/, 'quinoa', { needs });
  assert.equal(status, 422);
  assert.match(refused.message, /gluten/);
});
test('the server never makes a swap with what they can\'t have, whatever the app asks for', async () => {
  const { swapQuestion, placesOf, swapMade } = await swap, { plan } = await planned(), key = keyOf(plan, /jasmine rice/);
  const question = swapQuestion(plan, key, placesOf(plan.mealPlan, key), { ...FORM, needs: { diet: 'vegan', allergies: [], avoid: '' } });
  const { status, body } = await ask('make', swapMade(question, { name: 'chicken thigh', by: 'kcal', ratio: 1 }));
  assert.equal(status, 422);
  assert.match(body.message, /meat/);
  assert.equal((await ask('make', {})).status, 400);
  assert.equal((await ask('options', { food: { name: 'rice' } })).status, 400);
});
test('a swap can be put back exactly', async () => {
  const { putBack, canPutBack } = await swap, { plan } = await planned({ days: '3' }), { next } = await swapped(plan, /chicken breast/, 'firm tofu'), [made] = next.about.swaps;
  assert.equal(canPutBack(next.about, made.id), true);
  const back = putBack(next, made.id);
  await adds(back);
  assert.deepEqual(back.mealPlan, plan.mealPlan);
  assert.deepEqual(back.results, plan.results);
  assert.deepEqual(back.uniqueIngredients.map(({ normalizedKey }) => normalizedKey).sort(), plan.uniqueIngredients.map(({ normalizedKey }) => normalizedKey).sort());
  assert.deepEqual(back.about.swaps, []);
});
test('of two swaps in the same meal, the last one goes back first', async () => {
  const { putBack, canPutBack } = await swap, { plan } = await planned({ days: '1' });
  const { next: one } = await swapped(plan, /chicken breast/, 'firm tofu'), { next: two } = await swapped(one, /jasmine rice/, 'quinoa');
  await adds(two);
  const [first, second] = two.about.swaps;
  assert.deepEqual([canPutBack(two.about, first.id), canPutBack(two.about, second.id)], [false, true]);
  const back = putBack(two, second.id);
  await adds(back);
  assert.deepEqual(back.mealPlan, one.mealPlan);
  assert.equal(canPutBack(back.about, first.id), true);
  assert.deepEqual(putBack(back, first.id).mealPlan, plan.mealPlan);
});
test('before anyone taps, the app can say what a swap does to the numbers and the bill', async () => {
  const { differenceOf } = await swap, { plan } = await planned(), { key, at, body } = await offered(plan, /chicken breast/), tofu = body.options.find(({ name }) => name === 'firm tofu');
  const { kcal, protein, cost } = differenceOf(plan, { key, option: tofu, at });
  assert.ok(kcal !== 0 && protein <= 1, `${kcal} kcal, ${protein}g`);
  assert.ok(cost < 0, `${cost}`); // tofu is cheaper here
  const unknown = differenceOf(plan, { key, option: { ...tofu, result: null, from: 'store' }, at });
  assert.equal(unknown, null);
});

test('fibre is in the difference too, by the label or else by Cheffy\'s own table', async () => {
  const { differenceOf, differenceSaid } = await swap, { plan } = await planned(), { key, at, body } = await offered(plan, /jasmine rice/), brown = body.options.find(({ name }) => name === 'brown rice');
  const difference = differenceOf(plan, { key, option: brown, at });
  assert.ok(difference.fibre >= 1 && difference.fibre <= 4, JSON.stringify(difference));
  assert.match(differenceSaid({ ...difference, fibre: 3 }, 1), /3g more fibre/);
  assert.doesNotMatch(differenceSaid({ ...difference, fibre: 1 }, 1), /fibre/);
});
test('what a swap does is said per meal, and what it costs for the whole shop', async () => {
  const { differenceSaid } = await swap, none = { kcal: 0, protein: 0, fat: 0, carbs: 0, cost: 0 };
  assert.equal(differenceSaid({ ...none, kcal: 56, cost: 9 }, 1), '56 kcal more, $9 more to pay');
  assert.equal(differenceSaid({ ...none, kcal: 8, protein: -15, cost: 1.5 }, 4), '8 kcal more and 15g less protein a meal, $1.50 more to pay');
  assert.equal(differenceSaid({ kcal: -120, protein: -4, fat: -16, carbs: 9, cost: -2.1 }, 1), '120 kcal less, 16g less fat and 9g more carbs, $2.10 less to pay'); // the two that change most
  assert.equal(differenceSaid({ ...none, protein: 1, kcal: 3, cost: -9 }, 2), 'About the same numbers, $9 less to pay');
  assert.equal(differenceSaid({ ...none, cost: 0.02 }, 1), 'About the same numbers and price');
  assert.equal(differenceSaid(null, 1), 'Its price and numbers are looked up when you pick it');
});
test('the recipe after a swap is written with the model and level that were picked, and its old notes are gone', async () => {
  const { plan } = await planned(), { key, at, question, body } = await offered(plan, /chicken breast/, { preferredModel: 'gpt-6.3-astra', thinking: 'high' }), { swapMade, withSwap } = await swap;
  const option = body.options.find(({ name }) => name === 'firm tofu'), usual = answer.ai, sent = [];
  answer.ai = (prompt, request) => { if (/"instructions"/.test(prompt)) sent.push([request.model, request.reasoning_effort]); return usual(prompt, request); };
  const made = await ask('make', swapMade(question, option));
  answer.ai = usual;
  assert.equal(made.status, 200);
  assert.deepEqual([...new Set(sent.map(String))], ['gpt-6.3-astra,high']);
  const [{ day, index }] = at, before = { ...plan, mealPlan: plan.mealPlan.map((one, d) => (d === day ? { ...one, meals: one.meals.map((meal, m) => (m === index ? { ...meal, active: 5, notes: { key: 'About the chicken.' } } : meal)) } : one)) };
  const after = withSwap(before, { key, option, made: made.body, at }).mealPlan[day].meals[index];
  assert.deepEqual([after.notes, after.active], [undefined, undefined]);
});
