'use strict';
// What the AI is asked

require('./stand-ins');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { menuPrompt, menuParts, swapPrompt, seasonOn } = require('../utils/plan-prompts');
const { CHOICES, menuSizeFor, adviceFor } = require('../utils/budget');
const { buildLLMRequest } = require('../utils/llm-provider');
const { needsIn, notAllowed } = require('../utils/food-needs');

const textOf = ({ contents, systemInstruction }) => ({ asked: contents[0].parts[0].text, rules: systemInstruction.parts[0].text });
const form = { store: 'Coles', eatingOccasions: '4', costPriority: 'Extreme Budget', mealVariety: 'Low Repetition', cuisine: 'Japanese for 2 days, then Italian', age: 24, gender: 'male', height: 186, weight: 71, goal: 'bulk_lean' };
const perMeal = { main: { calories: 840, protein: 42, fat: 22, carbs: 118 }, snack: { calories: 480, protein: 24, fat: 13, carbs: 67 } };
const ask = (types, more = {}, about = {}) => textOf(menuPrompt({ types, days: 5, formData: { ...form, ...more }, perMeal, now: new Date('2026-12-24T03:00:00Z'), ...about }));
const mains = (...more) => ask(['Lunch', 'Dinner'], ...more), early = (...more) => ask(['Breakfast', 'Snack'], ...more);

test('the dishes are asked for with everything that decides what they are', () => {
  const { repeats } = menuSizeFor(form.costPriority, { variety: form.mealVariety, days: 5, meals: ['Breakfast', 'Lunch', 'Dinner', 'Snack'] });
  for (const part of [`Write ${repeats.Lunch.ask} lunches and ${repeats.Dinner.ask} dinners`, '840 kcal', '42g protein', 'Japanese for 2 days, then Italian', 'Coles', 'summer', 'the 5 days']) assert.ok(mains().asked.includes(part), `${part} in:\n${mains().asked}`);
  for (const part of [`Write ${repeats.Breakfast.ask} breakfasts and ${repeats.Snack.ask} snacks`, 'One snack: about 480 kcal']) assert.ok(early().asked.includes(part), `${part} in:\n${early().asked}`);
});
test('a dish starts with what people love, comes complete, and is never made from what\'s left', () => {
  const { rules } = mains();
  for (const rule of [/really make and love/, /Never the other way around/, /everything that goes in it/, /olive oil/, /Leave out water, salt and pepper/]) assert.match(rules, rule);
  assert.match(early().rules, /Never two kinds of fruit in a wrap/); assert.match(early().rules, /no cheese[^.]*porridge/i);
  assert.match(mains().rules, /Oats are for breakfast/); assert.doesNotMatch(mains().rules, /SNACKS/);
  assert.match(mains().rules, /vitamin C[^.]*iron|iron[^.]*vitamin C/i); // foods that help each other
});
test('what they ask for is said as a list, and only where it belongs', () => {
  const asked = mains({ cuisine: 'mac & cheese, stews' }, { wishes: ['mac & cheese', 'stews'] }).asked;
  assert.match(asked, /They ask for: mac & cheese; stews\. Every one of those is a dish here, whatever the budget is/);
  assert.ok(!/mac & cheese/.test(early({ cuisine: 'mac & cheese, stews' }, { isElsewhere: true }).asked));
  assert.ok(!/They ask for/.test(mains({ cuisine: '' }).asked));
});
test('who wants a slow-cooked dinner gets dishes that are really cooked slowly', () => {
  const slow = (more) => mains({ cuisine: 'I want a slow cooked dinner', ...more }, { wishes: ['slow cooked dinner'] }).asked;
  assert.match(slow(), /hour and a half or more[^\n]*diced beef[^\n]*Never with mince/);
  assert.match(slow({ diet: 'vegan' }), /hour and a half or more[^\n]*lentils/); assert.doesNotMatch(slow({ diet: 'vegan' }), /diced beef|lamb/);
  assert.doesNotMatch(mains({ cuisine: 'tacos' }, { wishes: ['tacos'] }).asked, /hour and a half/);
});
test('each budget shops in its own way, for its own share of the money', () => {
  const texts = CHOICES.map((costPriority) => mains({ costPriority }).asked);
  assert.equal(new Set(texts).size, 3);
  assert.match(texts[0], /lowest total.*\$57 to \$71/s); // $80 for 7 days is $57 for 5
  assert.match(texts[1], /balance.*\$71 to \$100/s);
  assert.match(texts[2], /best food.*\$100 to \$129/s);
});
test('on a small budget there are only so many jars, and none for a few grams', () => {
  const { asked } = mains();
  assert.match(asked, /no more than \d+ different seasonings/i);
  assert.doesNotMatch(mains({ costPriority: 'Quality Focus' }).asked, /no more than \d+ different seasonings/i);
  // For a few days every jar and every bunch is on one bill, also on a larger budget. The real plan of 27 December 2026 had $30 of them.
  const few = mains({ costPriority: 'Quality Focus' }, { days: 3 }).asked;
  assert.match(few, /only a few days.* no more than \d+ different seasonings and fresh herbs/i);
  assert.ok(Number(/no more than (\d+) different/i.exec(few)[1]) > Number(/no more than (\d+) different/i.exec(mains({}, { days: 3 }).asked)[1]));
});
test('when there\'s little money for this much food, the AI hears so and gets a plainer list, for the same dollars', () => {
  const costPriority = 'Quality Focus', about = { days: 3, spend: adviceFor(costPriority, { days: 3, calories: 3600 }) }, { asked } = mains({ costPriority, focus: 'mix' }, about), usual = mains({ costPriority, focus: 'mix' }, { days: 3 }).asked;
  assert.match(asked, /\$60 to \$77/);
  assert.match(asked, /little money for this much food/i);
  assert.match(asked, /balance of cost, quality/i);
  assert.match(asked, /Nearly everything comes from that list/);
  assert.match(asked, /oily fish[^;]*\(canned sardines/i); // not salmon fillets
  assert.match(usual, /best food.*salmon fillets|salmon fillets[\s\S]*best food/);
  assert.doesNotMatch(usual, /little money for this much food/i);
  const jars = (text) => Number(/no more than (\d+) different/i.exec(text)[1]);
  assert.ok(jars(asked) < jars(usual));
});
test('both questions have the same cheap foods to share, but for what they can\'t have', () => {
  const basics = (text) => /with these other meals too: (.*?)\./.exec(text)[1], needs = { diet: 'vegan' }, limits = needsIn(needs);
  assert.equal(basics(mains().asked), basics(early().asked));
  assert.deepEqual(basics(mains(needs).asked).split(', ').filter((food) => notAllowed(food, limits)), []);
  assert.match(mains(needs).asked, /vegan/);
});
test('what is at home is only mentioned when there is something', () => {
  assert.ok(!/at home:/i.test(mains().asked));
  assert.match(mains({ pantry: ' olive oil, rice ' }).asked, /already at home: olive oil, rice\b/i);
});
test('a long plan is asked for in more questions, a short one in two', () => {
  const parts = (days, mealVariety, count = 4) => menuParts(menuSizeFor('Best Value', { variety: mealVariety, days, meals: ['Breakfast', 'Lunch', 'Dinner', 'Snack', 'Snack'].slice(0, count) }).repeats);
  assert.deepEqual(parts(3, 'High Repetition'), [['Breakfast', 'Snack'], ['Lunch', 'Dinner']]);
  assert.deepEqual(parts(7, 'Low Repetition', 5), [['Breakfast'], ['Snack'], ['Lunch'], ['Dinner']]);
  assert.deepEqual(parts(3, 'High Repetition', 3), [['Breakfast'], ['Lunch', 'Dinner']]);
});
test('big meals get there with filling foods they can have, and still fit on a plate', () => {
  const big = { main: { calories: 950, protein: 45, fat: 27, carbs: 134 }, snack: { calories: 540, protein: 25, fat: 15, carbs: 76 } }, ask = (more, perMeal = big) => menuPrompt({ types: ['Lunch', 'Dinner'], days: 3, formData: { ...form, ...more }, perMeal }).contents[0].parts[0].text;
  assert.match(ask({}), /big meals.*pasta.*cheese.*one plate/i);
  const careful = ask({ diet: 'vegan', allergies: ['gluten', 'treenut'] }).split('\n').find((line) => /big meals/i.test(line));
  assert.doesNotMatch(careful, /cheese|pasta|bread|oats|nuts/); assert.match(careful, /rice/);
  assert.doesNotMatch(ask({}, { main: { calories: 600, protein: 40, fat: 20, carbs: 65 }, snack: { calories: 250, protein: 10, fat: 8, carbs: 30 } }), /big meals/i);
});
test('the season is that of the shop', () => {
  assert.deepEqual(['2026-12-24', '2026-04-10', '2026-07-10', '2026-10-10'].map((day) => seasonOn(new Date(day))), ['December, summer', 'April, autumn', 'July, winter', 'October, spring']);
});

test('the longest answer there can be isn\'t cut off', () => {
  // Every dish for one meal of a week that hardly repeats, about four characters a token
  const dish = { meal: 'Dinner', name: 'Slow-Braised Lamb Shoulder with Harissa Carrots', foods: Object.fromEntries(['lamb shoulder', 'baby carrots', 'pearl couscous', 'greek yoghurt', 'baby spinach', 'red onion', 'garlic', 'harissa paste', 'ground cumin', 'fresh coriander', 'lemon', 'chicken stock', 'olive oil'].map((name) => [name, 100])), asked: true };
  for (const variety of ['High Repetition', 'Low Repetition']) {
    const { repeats } = menuSizeFor('Extreme Budget', { variety, days: 7, meals: ['Breakfast', 'Lunch', 'Dinner', 'Snack', 'Snack'] });
    for (const types of menuParts(repeats)) {
      const answer = JSON.stringify({ dishes: Array(types.reduce((sum, type) => sum + repeats[type].ask, 0)).fill(dish) }), { max_completion_tokens: most } = JSON.parse(buildLLMRequest('gpt-6-luna', menuPrompt({ types, days: 7, formData: form, perMeal }), { agentType: 'menu' }).body);
      assert.ok(most >= 2 * answer.length / 4, `${most} tokens for an answer of ${Math.round(answer.length / 4)}`);
    }
  }
});

test('better products are offered with what they add to the bill', () => {
  const { asked, rules } = textOf(swapPrompt({ formData: { ...form, costPriority: 'Quality Focus' }, room: 12.4, foods: [
    { name: 'greek yoghurt', needed: '900g', now: { name: 'Coles Greek Yoghurt', size: '1kg', price: 5 }, cost: 5, options: [{ product: { name: 'Jalna Greek Yoghurt', size: '1kg', price: 7.5 }, extra: 2.5 }] },
  ] }));
  assert.match(asked, /\$12/);
  assert.match(asked, /1\. greek yoghurt, 900g\. Now: Coles Greek Yoghurt 1kg, \$5\.00/);
  assert.match(asked, /1\. Jalna Greek Yoghurt 1kg: \$2\.50 more/);
  assert.match(rules, /never.*name|brand/i);
});
