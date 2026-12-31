'use strict';
// Numbers that roll to their new value, and the way things turn (web/src/helpers/motion.js)

const { test } = require('node:test');
const assert = require('node:assert/strict');

const motion = import('../web/src/helpers/motion.js');

test('a number rolls from the old to the new, written the same way', async () => {
  const { between } = await motion, step = between('2,241', '1,980');
  assert.equal(step(0), '2,241');
  assert.equal(step(1), '1,980');
  assert.equal(step(0.5), '2,111');
  assert.deepEqual([between('$140', '$77')(0.5), between('120g', '0g')(0.5), between('7', '3')(0.25)], ['$109', '60g', '6']);
});
test('it ends on exactly what it has to say', async () => {
  const { between } = await motion;
  assert.equal(between('12', '71.5')(1), '71.5');
  assert.equal(between('999', '1,000')(1), '1,000');
});
test('what isn\'t a number, or is another kind of number, is just there', async () => {
  const { between } = await motion;
  for (const [from, to] of [['?', '2,241'], ['2,241', '?'], ['Any', 'Like'], ['$140', '140'], ['7', '7'], [undefined, '7']]) assert.equal(between(from, to), null, `${from} to ${to}`);
});
test('a choice further on comes from the right, and one before it from the left', async () => {
  const { wayTo } = await motion;
  assert.deepEqual([wayTo(0, 1), wayTo(4, 2), wayTo(3, 3), wayTo(-1, 2)], ['next', 'back', '', '']);
});
test('a flick puts a message away, and so does a long slow pull, but not a nudge or a pull down', async () => {
  const { isFlung } = await motion;
  assert.deepEqual([isFlung(-14, 60), isFlung(-40, 900), isFlung(-8, 40), isFlung(-15, 600), isFlung(30, 60)], [true, true, false, false, false]);
});
test('paper only gives a little when it\'s pulled down', async () => {
  const { give } = await motion;
  assert.equal(give(-50), -50);
  assert.ok(give(20) > 0 && give(20) < 20 && give(400) < 24 && give(400) > give(200));
});
