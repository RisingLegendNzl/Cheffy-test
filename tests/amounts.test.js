'use strict';
// How an amount is written: dry or cooked, and "1 egg" instead of "1egg eggs"

require('./stand-ins');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const server = require('../utils/amounts');
const { recipePrompt } = require('../utils/plan-prompts');

const web = import('../web/src/helpers/amounts.js');
const item = (key, qty_value, qty_unit = 'g', stateHint = 'as_pack') => ({ key, qty_value, qty_unit, stateHint });

for (const where of ['server', 'app']) {
  const helpers = async () => (where === 'app' ? web : server);
  test(`${where}: rice, pasta and grains say whether they are dry or cooked`, async () => {
    const { weighedAs } = await helpers();
    for (const [key, hint, wanted] of [
      ['jasmine rice', 'dry', 'dry'], ['white rice', 'as_pack', 'dry'], ['uncooked brown rice', 'raw', 'dry'], ['penne pasta', undefined, 'dry'], ['spaghetti', 'dry', 'dry'], ['wholemeal pasta spirals', 'dry', 'dry'],
      ['rolled oats', 'dry', 'dry'], ['quinoa', 'dry', 'dry'], ['couscous', 'as_pack', 'dry'], ['red lentils', 'dry', 'dry'], ['soba noodles', 'dry', 'dry'], ['rice noodles', 'dry', 'dry'],
      ['cooked jasmine rice', 'as_pack', 'cooked'], ['basmati_rice', 'cooked', 'cooked'], ['microwave brown rice', 'as_pack', 'cooked'], ['penne', 'cooked', 'cooked'],
      ['hokkien noodles', 'dry', ''], ['udon noodles', 'as_pack', ''], ['canned lentils', 'as_pack', ''], ['rice cakes', 'as_pack', ''], ['pasta sauce', 'as_pack', ''], ['oat milk', 'as_pack', ''], ['rice vinegar', 'as_pack', ''], ['rice bran oil', 'as_pack', ''],
      ['cauliflower rice', 'raw', ''], ['coated peanuts', 'as_pack', ''], ['', 'dry', ''],
    ]) assert.equal(weighedAs({ key, stateHint: hint }), wanted, `${key} (${hint})`);
  });
  test(`${where}: meat and fish say whether they are raw or cooked`, async () => {
    const { weighedAs } = await helpers();
    for (const [key, hint, wanted] of [
      ['beef rump steak', 'raw', 'raw'], ['chicken breast', 'raw', 'raw'], ['beef mince', 'as_pack', 'raw'], ['salmon fillets', undefined, 'raw'], ['lamb leg steak', 'raw', 'raw'], ['prawns', 'raw', 'raw'], ['tuna steak', 'raw', 'raw'], ['kingfish fillets', 'raw', 'raw'], ['tarakihi', 'raw', 'raw'], ['tilapia fillets', 'raw', 'raw'], ['octopus', 'raw', 'raw'], ['quail', 'raw', 'raw'],
      ['chicken breast', 'cooked', 'cooked'], ['cooked prawns', 'as_pack', 'cooked'],
      ['raw prawns', 'raw', ''], ['canned tuna', 'as_pack', ''], ['tuna in springwater', 'as_pack', ''], ['smoked salmon', 'as_pack', ''], ['roast chicken', 'as_pack', ''], ['ham', 'as_pack', ''], ['chicken stock', 'as_pack', ''], ['fish sauce', 'as_pack', ''], ['beefsteak tomato', 'raw', ''], ['steak sauce', 'as_pack', ''], ['turkey deli slices', 'as_pack', ''], ['oyster mushrooms', 'raw', ''], ['chicken eggs', 'raw', ''],
    ]) assert.equal(weighedAs({ key, stateHint: hint }), wanted, `${key} (${hint})`);
  });
  test(`${where}: an amount reads the way you would say it`, async () => {
    const { describeItem } = await helpers();
    for (const [given, wanted] of [
      [item('free range eggs', 1, 'egg'), '1 free range egg'], [item('free range eggs', 2, 'egg'), '2 free range eggs'], [item('eggs', 1, 'egg'), '1 egg'], [item('egg', 3, 'egg'), '3 eggs'], [item('eggs', 2, 'eggs'), '2 eggs'],
      [item('egg whites', 1, 'egg'), '1 egg white'], [item('egg white', 2, 'egg'), '2 egg whites'], [item('Eggs free range', 1, 'egg'), '1 Egg free range'],
      [item('wholemeal bread', 2, 'slice'), '2 slices of wholemeal bread'], [item('wholemeal bread', 1, 'slices'), '1 slice of wholemeal bread'],
      [item('jasmine rice', 80, 'g', 'dry'), '80g jasmine rice (dry weight)'], [item('cooked jasmine rice', 200), '200g cooked jasmine rice (cooked weight)'],
      [item('low fat milk', 250, 'ml'), '250ml low fat milk'], [item('chicken thigh', 150, 'g', 'raw'), '150g chicken thigh (raw weight)'],
    ]) assert.equal(describeItem(given), wanted);
  });
}
test('the app reads an amount by either of its names, and shows it short', async () => {
  const { amountOf, describeItem, nameOf, tagOf } = await web, saved = (key, qty, unit, stateHint) => ({ key, qty, unit, stateHint });
  assert.equal(describeItem(saved('free range eggs', 1, 'egg', 'raw')), '1 free range egg');
  assert.deepEqual([saved('free range eggs', 2, 'egg'), saved('jasmine rice', 80, 'g', 'dry'), saved('bread', 1, 'slice'), saved('olive oil', 10, 'ml'), saved('lemon', 2, ''), { key: 'salt' }].map(amountOf), ['2 eggs', '80g dry', '1 slice', '10ml', '2', '']);
  assert.deepEqual([saved('free range eggs', 1, 'egg'), saved('bread', 2, 'slice'), saved('jasmine rice', 80, 'g', 'dry')].map(tagOf), ['1', '2 slices', '80g dry']);
  assert.deepEqual([nameOf(saved('free range eggs', 1, 'egg')), nameOf(saved('free range eggs', 2, 'egg'))], ['free range egg', 'free range eggs']);
});
test('the app writes water in ml or litres', async () => {
  const { describeWater } = await web;
  assert.deepEqual([180, 1000, 1500, 0, undefined].map(describeWater), ['180ml', '1L', '1.5L', '', '']);
});
test('the copied plan has them the same way', async () => {
  const { formatMealPlanAsText } = await import('../web/src/utils/mealPlanExporter.js');
  const text = formatMealPlanAsText([{ dayNumber: 1, meals: [{ name: 'Egg Rice', type: 'Lunch', water: 160, instructions: ['Cook.'], items: [{ key: 'free range eggs', qty: 1, unit: 'egg' }, { key: 'jasmine rice', qty: 80, unit: 'g', stateHint: 'dry' }] }] }], {});
  for (const line of ['• 1 free range egg\n', '• 80g jasmine rice (dry weight)\n', '• 160ml water\n']) assert.ok(text.includes(line), `${line} in:\n${text}`);
});
test('the copied plan says how its numbers are counted, once', async () => {
  const { formatMealPlanAsText } = await import('../web/src/utils/mealPlanExporter.js');
  const meal = { name: 'Steak', type: 'Dinner', items: [{ key: 'beef rump steak', qty: 120, unit: 'g', stateHint: 'raw' }] };
  const text = formatMealPlanAsText([{ dayNumber: 1, meals: [meal, meal] }], {});
  assert.ok(text.includes('• 120g beef rump steak (raw weight)\n'), text);
  for (const said of [/Carbs don't include fibre/, /protein 17, fat 37, carbs 17, fibre 8/, /Meat and fish are weighed raw/, /"\+" means/, /Food Standards Australia New Zealand/]) assert.equal(text.match(new RegExp(said, 'g'))?.length, 1, `${said} in:\n${text}`);
});
test('Cheffy reads them out the same way', async () => {
  const { formatRecipeForAgent } = await import('../web/src/lib/recipe.js');
  const text = formatRecipeForAgent({ name: 'Egg Rice', water: 160, items: [{ key: 'free range eggs', qty: 1, unit: 'egg' }, { key: 'jasmine rice', qty: 80, unit: 'g', stateHint: 'dry' }] });
  for (const line of ['1. 1 free range egg', '2. 80g jasmine rice (dry weight)', '3. 160ml water']) assert.ok(text.includes(line), `${line} in:\n${text}`);
});
test('the recipe is written with them too', () => {
  const asked = recipePrompt({ name: 'Egg Rice', type: 'Lunch', items: [item('free range eggs', 1, 'egg', 'raw'), item('jasmine rice', 80, 'g', 'dry')] }).contents[0].parts[0].text;
  assert.match(asked, /- 1 free range egg\n- 80g jasmine rice \(dry weight\)/);
});
