// Nothing Cheffy shows may promise something for somebody's health (25 December 2026): utils/claims.js
const test = require('node:test');
const assert = require('node:assert/strict');
const { claimIn, withoutClaims } = require('../utils/claims');

const CLAIMS = ['Heart-Healthy Salmon Bowl', 'Libido Boosting Oysters', 'An aphrodisiac dinner for two', 'Immune-Boosting Smoothie', 'Anti-Inflammatory Turmeric Curry', 'Superfood Salad', 'It raises your testosterone', 'Good for your heart', 'Boosts circulation and blood flow', 'It lowers blood pressure', 'Gets you in the mood', 'A detox soup', 'Improves your sex drive', 'Packed with stamina-boosting beetroot'];
const FINE = ['Cured Salmon on Rye', 'Boost the flavour with lemon', 'Hearty Beef Stew', 'Passionfruit Yoghurt', 'Energy Balls', 'Beetroot and Feta Salad', 'Heart of palm salad', 'Hearts of cos with parmesan', 'A fresh, healthy bowl', 'Lower the heat and simmer', 'Good for four days in the fridge', 'Sexton\'s relish', 'Let it rest to lower the temperature'];

test('claims are found, and ordinary kitchen words aren\'t', () => {
  for (const text of CLAIMS) assert.ok(claimIn(text), text);
  for (const text of FINE) assert.equal(claimIn(text), null, text);
  assert.equal(claimIn(undefined), null);
});
test('a name goes without its claim', () => {
  assert.equal(withoutClaims('Heart-Healthy Salmon Bowl'), 'Salmon Bowl');
  assert.equal(withoutClaims('Libido Boosting Oysters with Lemon'), 'Oysters with Lemon');
  assert.equal(withoutClaims('Superfood Salad'), 'Salad');
  assert.equal(withoutClaims('Aphrodisiac Dinner'), 'Dinner');
  assert.equal(withoutClaims('Salmon Bowl'), 'Salmon Bowl');
});
test('a text goes without the sentences that make one', () => {
  assert.equal(withoutClaims('A bright bowl with lemon. It boosts your circulation and libido. Ready in ten minutes!', { isText: true }), 'A bright bowl with lemon. Ready in ten minutes!');
  assert.equal(withoutClaims('Good for your heart', { isText: true }), '');
});
