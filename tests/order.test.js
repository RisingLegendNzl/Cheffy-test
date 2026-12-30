'use strict';
// The order docket in plan setup (web/src/helpers/order.js), and the messages that are kept (web/src/helpers/notices.js)

const { test } = require('node:test');
const assert = require('node:assert/strict');

const order = import('../web/src/helpers/order.js'), form = import('../web/src/helpers/setupForm.js'), notices = import('../web/src/helpers/notices.js'), checks = import('../web/src/helpers/setupChecks.js');
const lineOf = (lines, station) => lines.find((line) => line.station === station);

test('the docket has a line for every station, in the order they\'re filled in', async () => {
  const { orderLines, STATIONS } = await order, { STANDARD } = await form;
  assert.deepEqual(STATIONS.map(({ id }) => id), ['you', 'goal', 'diet', 'meals', 'shop', 'taste']);
  assert.deepEqual(orderLines(STANDARD).map(({ station }) => station), STATIONS.map(({ id }) => id));
  for (const { amount, says } of orderLines(STANDARD)) assert.ok(amount && says);
});
test('a line has the quantity first, and then what it is', async () => {
  const { orderLines } = await order, { STANDARD } = await form;
  const lines = orderLines({ ...STANDARD, weight: '71', height: '181', age: '29', goal: 'cut_moderate', activityLevel: 'moderate', days: 7, eatingOccasions: '4', country: 'NZ', store: 'New World', postcode: '3204', costPriority: 'Best Value', pantry: 'rice, olive oil' });
  assert.deepEqual([lineOf(lines, 'you').amount, lineOf(lines, 'you').says], ['71', 'kg, 181 cm, 29 years old']);
  assert.match(lineOf(lines, 'goal').amount, /^\d,\d{3}$/);
  assert.equal(lineOf(lines, 'goal').says, 'kcal a day, for a moderate cut');
  assert.match(lineOf(lines, 'goal').more, /^Moderately active\. \d+\sg protein, \d+\sg fat, \d+\sg carbs$/);
  assert.deepEqual([lineOf(lines, 'meals').amount, lineOf(lines, 'meals').says], ['7', 'days, 4 meals a day']);
  assert.deepEqual([lineOf(lines, 'shop').amount, lineOf(lines, 'shop').says, lineOf(lines, 'shop').more], ['$140', 'at most, at New World near 3204', 'Mid budget, from $100. At home: rice, olive oil']);
});
test('it follows the units, and one of something is one', async () => {
  const { orderLines } = await order, { STANDARD } = await form;
  const lines = orderLines({ ...STANDARD, weight: '71', height: '181', age: '1', days: 1, measurementUnits: 'imperial' });
  assert.deepEqual([lineOf(lines, 'you').amount, lineOf(lines, 'you').says], ['157', 'lb, 5 ft 11 in, 1 year old']);
  assert.match(lineOf(lines, 'meals').says, /^day, 3 meals/);
  assert.equal(lineOf(lines, 'shop').amount, '$20');
});
test('what somebody can\'t have is on it, all of it', async () => {
  const { orderLines } = await order, { STANDARD } = await form, diet = (more) => { const { amount, says } = lineOf(orderLines({ ...STANDARD, ...more }), 'diet'); return `${amount} ${says}`; };
  assert.equal(diet({}), 'All foods are fine');
  assert.equal(diet({ allergies: ['milk', 'peanut'], avoid: 'mushrooms' }), 'No milk, peanuts or mushrooms');
  assert.equal(diet({ diet: 'vegan', allergies: ['gluten'] }), 'No animal products, or gluten or wheat');
  assert.equal(diet({ diet: 'vegetarian' }), 'No meat or fish');
  const all = diet({ allergies: ['gluten', 'milk', 'egg', 'peanut', 'treenut', 'soy', 'sesame', 'fish', 'shellfish', 'lupin'] });
  for (const word of ['gluten', 'milk', 'egg', 'peanuts', 'tree nuts', 'soy', 'sesame', 'fish', 'shellfish', 'lupin']) assert.ok(all.includes(word), word);
});
test('what they feel like eating is on it in short, and the focus only for adults', async () => {
  const { orderLines } = await order, { STANDARD } = await form, taste = (more) => lineOf(orderLines({ ...STANDARD, ...more }), 'taste');
  assert.deepEqual([taste({}).amount, taste({}).says], ['Any', 'flavour']);
  assert.deepEqual([taste({ cuisine: 'Mexican street food — burrito bowls, carnitas tacos' }).amount, taste({ cuisine: 'Mexican street food — burrito bowls, carnitas tacos' }).says], ['Like', 'Mexican street food']);
  assert.ok(taste({ cuisine: 'x'.repeat(400) }).says.length <= 81);
  assert.equal(taste({ focus: 'minerals', age: '30' }).more, 'Menu focus: zinc and magnesium');
  assert.equal(taste({ focus: 'minerals', age: '16' }).more, undefined);
});
test('without a weight there\'s no guess at the calories', async () => {
  const { orderLines, headline } = await order, { STANDARD } = await form, empty = { ...STANDARD, weight: '' };
  assert.deepEqual([lineOf(orderLines(empty), 'goal').amount, lineOf(orderLines(empty), 'you').amount], ['?', '?']);
  assert.deepEqual(headline(empty).map(({ value }) => value), ['?', '7', '$140']);
  assert.deepEqual(headline(STANDARD).map(({ label }) => label), ['kcal a day', 'days', 'at most']);
});
test('the first station with something missing is where it goes, with what\'s wrong', async () => {
  const { firstProblem } = await order, { STANDARD } = await form, fine = { ...STANDARD, name: 'Sam' };
  assert.equal(firstProblem(fine), null);
  assert.deepEqual(firstProblem({ ...fine, name: '' }).station, 'you');
  assert.ok(firstProblem({ ...fine, weight: '5' }).errors.weight);
  assert.equal(firstProblem({ ...fine, country: 'NZ', store: 'New World', postcode: '32' }).station, 'shop');
});
test('every station has its checks', async () => {
  const { STATIONS } = await order, { CHECKS } = await checks;
  for (const { id } of STATIONS) assert.equal(typeof CHECKS[id], 'function', id);
});

// ── Messages ──
test('messages are kept, the newest first, and only so many', async () => {
  const { withNotice, MOST_KEPT } = await notices;
  let list = [];
  for (let i = 0; i < MOST_KEPT + 5; i += 1) list = withNotice(list, { id: i, message: `Message ${i}`, type: 'info', at: i * 1000 });
  assert.equal(list.length, MOST_KEPT);
  assert.equal(list[0].message, `Message ${MOST_KEPT + 4}`);
});
test('the same message twice in a row is one', async () => {
  const { withNotice } = await notices, one = { message: 'Failed to save profile', type: 'error' };
  const list = withNotice(withNotice([], { ...one, id: 1, at: 1000 }), { ...one, id: 2, at: 5000 });
  assert.deepEqual(list.map(({ id, at }) => [id, at]), [[2, 5000]]);
  assert.equal(withNotice(list, { ...one, id: 3, at: 5000 + 10 * 60 * 1000 }).length, 2);
});
test('what hasn\'t been read counts, and a dot is only for what matters', async () => {
  const { unread, needsLook } = await notices;
  const list = [{ id: 3, type: 'warning', at: 300 }, { id: 2, type: 'success', at: 200 }, { id: 1, type: 'error', at: 100 }];
  assert.deepEqual([unread(list, 0), unread(list, 150), unread(list, 300)], [3, 2, 0]);
  assert.deepEqual([needsLook(list, 0), needsLook(list, 250), needsLook(list, 300), needsLook([list[1]], 0)], [true, true, false, false]);
});
test('how long ago, the way anyone would say it', async () => {
  const { agoText } = await notices, now = 10 * 60 * 60 * 1000, ago = (minutes) => agoText(now - minutes * 60 * 1000, now);
  assert.deepEqual([ago(0), ago(1), ago(5), ago(60), ago(150)], ['Just now', '1 minute ago', '5 minutes ago', '1 hour ago', '2 hours ago']);
});
