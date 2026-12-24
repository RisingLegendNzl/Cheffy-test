'use strict';
// What the AI is asked

require('./stand-ins');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { weekPrompt, mealPlanPrompt, swapPrompt, seasonOn } = require('../utils/plan-prompts');
const { CHOICES, shopSizeFor } = require('../utils/budget');
const { buildLLMRequest } = require('../utils/llm-provider');

const textOf = ({ contents, systemInstruction }) => ({ asked: contents[0].parts[0].text, rules: systemInstruction.parts[0].text });
const form = { store: 'Coles', eatingOccasions: '4', costPriority: 'Extreme Budget', mealVariety: 'Low Repetition', cuisine: 'Japanese for 2 days, then Italian', age: 24, gender: 'male', height: 186, weight: 71, goal: 'bulk_lean' };
const targets = { calories: 3000, protein: 150, fat: 80, carbs: 420 }, perMeal = { main: { calories: 840, protein: 42, fat: 22, carbs: 118 }, snack: { calories: 480, protein: 24, fat: 13, carbs: 67 } };
const week = (more = {}) => textOf(weekPrompt({ days: 5, formData: { ...form, ...more }, targets, now: new Date('2026-12-24T03:00:00Z') })).asked;

test('the list for the whole plan is asked for with everything that decides what is on it', () => {
  const asked = week();
  const { wished } = shopSizeFor(form.costPriority, { variety: form.mealVariety, days: 5 });
  for (const part of ['5 days', 'Breakfast, Lunch, Dinner, Snack', '3000 kcal', '150g protein', '15000 kcal', 'Japanese for 2 days, then Italian', `${wished} foods`, 'Coles', 'summer']) assert.ok(asked.includes(part), `${part} in:\n${asked}`);
});
test('each budget shops in its own way, for its own share of the money', () => {
  const texts = CHOICES.map((costPriority) => week({ costPriority }));
  assert.equal(new Set(texts).size, 3);
  assert.match(texts[0], /lowest total.*\$57\b/s);  // $80 for 7 days is $57 for 5
  assert.match(texts[1], /balance.*\$8\d\b/s);
  assert.match(texts[2], /best food.*\$1[12]\d\b/s);
});
test('what is at home is only mentioned when there is something', () => {
  assert.ok(!/at home/.test(week()));
  assert.match(week({ pantry: ' olive oil, rice ' }), /already at home: olive oil, rice\b/i);
});
test('the season is that of the shop', () => {
  assert.deepEqual(['2026-12-24', '2026-04-10', '2026-07-10', '2026-10-10'].map((day) => seasonOn(new Date(day))), ['December, summer', 'April, autumn', 'July, winter', 'October, spring']);
});

const foods = [{ key: 'rolled oats', role: 'carbs', amount: 91, unit: 'g' }, { key: 'low fat milk', role: 'dairy', amount: 512.4, unit: 'ml' }, { key: 'free range eggs', role: 'protein', amount: 152, unit: 'g' }, { key: 'soy sauce', role: 'flavour', amount: 80, unit: 'ml' }];
const day = (more) => textOf(mealPlanPrompt({ day: 2, days: 5, formData: form, targets, perMeal, foods, dishes: [{ name: 'Oat Bowl', taste: [] }, { name: 'Egg Rice', taste: ['soy sauce'] }], ...more }));

test('a day is planned with its own foods and amounts', () => {
  const { asked, rules } = day();
  for (const part of ['- rolled oats: 90g', '- low fat milk: 510ml', '- free range eggs: 3 eggs', 'day 2 of 5']) assert.ok(asked.includes(part), `${part} in:\n${asked}`);
  assert.match(asked, /flavour.*soy sauce/i);
  assert.ok(!asked.includes('soy sauce: 80'));
  assert.match(rules, /only the foods/i);
});
test('it gets the dishes the menu has for it, meal by meal', () => assert.match(day().asked, /- Breakfast \(simple\): Oat Bowl\n- Lunch \(simple\): Egg Rice, with soy sauce/));
test('it hears what each dish is made of, and thinks of one itself where the shop left nothing for it', () => {
  const { asked, rules } = day({ dishes: [{ name: 'Oat Bowl', needs: ['rolled oats', 'low fat milk'], taste: ['honey', 'cinnamon'] }, { name: '', needs: [], taste: [] }] });
  assert.match(asked, /- Breakfast \(simple\): Oat Bowl, made of rolled oats \+ low fat milk, with honey, cinnamon\n- Lunch \(simple\): your choice[^\n]*people really cook/);
  assert.match(rules, /made of/i);
});
test('the menu says what each dish is made of, and has a few to spare', () => {
  const { asked, rules } = textOf(weekPrompt({ days: 5, formData: form, targets }));
  assert.match(rules, /"made_of"/); assert.match(rules, /"spares"/); assert.match(rules, /"foods":\[.*"spares":\[/s);
  assert.match(asked, /Spares: 3 /);
  for (const [days, spares] of [[1, 1], [3, 2], [7, 4]]) assert.equal(shopSizeFor('Best Value', { variety: 'Balanced Variety', days }).spares, spares);
});
test('the longest list there can be isn\'t cut off, with the thinking for it', () => {
  // A week with five meals a day, about four characters a token
  const dish = { dish: 'Lemon Oregano Chicken with Roast Potatoes', made_of: ['chicken thigh fillets', 'potatoes', 'broccoli', 'greek yoghurt'], taste: ['garlic', 'lemon', 'dried oregano', 'smoked paprika', 'fresh parsley'] }, { wished, mostFlavours, spares } = shopSizeFor('Quality Focus', { variety: 'Low Repetition', days: 7, levels: { Breakfast: 'advanced', Lunch: 'advanced', Dinner: 'advanced' } });
  const answer = JSON.stringify({ menu: Array(7).fill(Array(5).fill(dish)), foods: Array(wished + mostFlavours).fill({ key: 'chicken thigh fillets', role: 'protein', amount: 900, days: [1, 2, 4, 6], pack: 1200, price: 17 }), spares: Array(spares).fill({ meal: 'Dinner', ...dish }) });
  const { body } = buildLLMRequest('gpt-5.1', weekPrompt({ days: 7, formData: form, targets }), { agentType: 'weekPlan' }), { max_completion_tokens: most, reasoning_effort: thinking } = JSON.parse(body);
  assert.ok(most >= 2 * answer.length / 4, `${most} tokens for an answer of ${Math.round(answer.length / 4)}`);
  assert.equal(thinking, 'low');
});
test('it hears which foods go well together, by the amounts of the day', () => {
  const good = [{ key: 'canned chickpeas', role: 'protein', amount: 160, unit: 'g', good: ['plant iron'] }, { key: 'red capsicum', role: 'veg', amount: 90, unit: 'g', good: ['vitamin C', 'vitamin A'] }, ...foods];
  const { asked, rules } = day({ foods: good });
  assert.match(asked, /- canned chickpeas: 160g \(plant iron\)\n- red capsicum: 90g \(vitamin C, vitamin A\)\n- rolled oats: 90g\n/);
  assert.match(rules, /"plant iron".*"vitamin C"/s);
  assert.match(rules, /the dish comes first/i); // never at the cost of the food
  assert.match(textOf(weekPrompt({ days: 5, formData: form, targets })).rules, /iron from plants.*vitamin C/s);
});
test('without a menu it goes by the foods alone', () => assert.ok(!/dishes/i.test(day({ dishes: [] }).asked)));

test('better products are offered with what they add to the bill', () => {
  const { asked, rules } = textOf(swapPrompt({ formData: { ...form, costPriority: 'Quality Focus' }, room: 12.4, foods: [
    { name: 'greek yoghurt', needed: '900g', now: { name: 'Coles Greek Yoghurt', size: '1kg', price: 5 }, cost: 5, options: [{ product: { name: 'Jalna Greek Yoghurt', size: '1kg', price: 7.5 }, extra: 2.5 }] },
  ] }));
  assert.match(asked, /\$12/);
  assert.match(asked, /1\. greek yoghurt, 900g\. Now: Coles Greek Yoghurt 1kg, \$5\.00/);
  assert.match(asked, /1\. Jalna Greek Yoghurt 1kg: \$2\.50 more/);
  assert.match(rules, /never.*name|brand/i);
});
