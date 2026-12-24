'use strict';
// The foods from Food Standards Australia New Zealand's list, and that nothing says it's Australian without being on it

require('./stand-ins');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { foods } = require('../data/fsanz-foods.json');
const { HOT_PATH_NUTRITION } = require('../api/nutrition-hotpath');
const { CANON } = require('../api/_canon');
const { tableFacts } = require('../utils/nutrition-facts');

const quiet = () => {}, KJ = 4.184;
const facts = async (name) => { const { source, kcal, protein, fat, carbs, fibre } = await tableFacts(name, quiet); return [source, Math.round(kcal * KJ), protein, fat, carbs, fibre]; };

test('rump steak has the numbers of raw rump, not of sirloin', async () => {
  for (const name of ['beef rump steak', 'rump steak', 'steak']) assert.deepEqual(await facts(name), ['table', 546, 20, 5.6, 0, 0], name);
});
test('every cut of steak has its own numbers, under each of its names, and so does each capsicum', async () => {
  for (const [names, kj] of [[['sirloin steak', 'sirloin', 'beef sirloin', 'porterhouse steak'], 599], [['scotch fillet steak', 'scotch fillet', 'rib eye steak', 'ribeye steak', 'ribeye'], 751], [['eye fillet steak', 'eye fillet', 'beef tenderloin'], 710], [['t-bone steak'], 988], [['green capsicum'], 69], [['red capsicum', 'capsicum'], 115]]) {
    for (const name of names) assert.equal((await facts(name))[1], kj, name);
  }
});
test('potatoes have the Australian numbers, and their fibre is not taken off the carbs a second time', async () => {
  for (const name of ['potatoes', 'washed potatoes']) assert.deepEqual(await facts(name), ['table', 242, 2, 0, 11.5, 1.1], name);
  assert.deepEqual(await facts('kumara'), ['table', 273, 1.4, 0.2, 13.2, 2.6]);
});
test('every food on the list is used the way FSANZ gives it', async () => {
  for (const [name, { keys, kj, protein, fat, carbs, fibre }] of Object.entries(foods)) {
    for (const key of keys) assert.deepEqual(await facts(key), ['table', kj, protein, fat, carbs, fibre], `${key}: ${name}`);
  }
  assert.ok(Object.keys(foods).length >= 500);
});
test('the energy is what FSANZ counts for the protein, fat, carbs and fibre', () => {
  for (const [name, { id, kj, protein, fat, carbs, fibre }] of Object.entries(foods)) {
    if (/alcohol|^(?:Wine|Mirin|Vinegar|Vanilla)/.test(name)) continue; // most of their energy is alcohol, or acid
    const tart = /^(?:Lemon|Lime|Juice, lemon)\b/.test(name); // half of their energy is acid
    const rest = 17 * protein + 37 * fat + 8 * fibre, least = rest + 16 * carbs, most = rest + 17 * carbs; // sugar is 16, and starch 17
    // Fruit and some vegetables also have acids and sugar alcohols, which count and aren't in here
    assert.ok(least <= kj + 8 && most >= kj * (tart ? 0.5 : carbs + fibre > 0.5 ? 0.74 : 0.98) - 5, `${name}: ${kj} kJ, and ${least.toFixed(0)} to ${most.toFixed(0)} from what's in it`);
    assert.match(id, /^F\d{6}$/, name);
  }
});
test('food that is sold without a label is on the list, under its everyday name', async () => {
  const { lookupIngredientNutrition } = require('../api/nutrition-search'), wrong = [];
  for (const [name, id] of Object.entries({
    pork: 'F006993', 'pork chops': 'F006993', 'pork loin steaks': 'F007043', 'pork steak': 'F007043', 'pork fillet': 'F006899', 'pork tenderloin': 'F006899', 'pork mince': 'F007057', 'pork belly': 'F006862', 'pork shoulder': 'F006929', 'pork scotch fillet': 'F007089', 'pork spare ribs': 'F007117', 'pork leg roast': 'F006953', 'pork stir fry strips': 'F007128',
    salt: 'F007878', 'sea salt': 'F007878', 'table salt': 'F007878', 'salt flakes': 'F007878', 'black pepper': 'F006618', 'ground black pepper': 'F006618', 'cracked black pepper': 'F006618', pepper: 'F006618', 'smoked paprika': 'F006316', paprika: 'F006316', 'ground cumin': 'F003327', 'chilli powder': 'F002893', 'chilli flakes': 'F002893', cinnamon: 'F002963', 'ground cinnamon': 'F002963', turmeric: 'F009335', 'curry powder': 'F003337', 'dried oregano': 'F006281', 'dried thyme': 'F009160', 'dried rosemary': 'F007715', 'ground ginger': 'F004210', 'ground coriander': 'F003190', nutmeg: 'F006118',
    'chicken breast': 'F002594', 'chicken breast fillets': 'F002594', 'chicken tenderloins': 'F002594', 'chicken mince': 'F002739', 'chicken drumsticks': 'F002650', 'turkey breast': 'F009307', 'beef mince': 'F000678', 'gravy beef': 'F000518', 'beef chuck steak': 'F000527', 'beef topside': 'F000966', 'corned beef': null, 'blade steak': 'F000828', 'beef stir fry strips': 'F000933',
    'lamb mince': 'F005049', 'lamb leg steak': 'F005099', 'lamb loin chops': 'F005044', 'lamb chops': 'F005044', 'leg of lamb': 'F005017', 'lamb shanks': 'F005143', 'lamb cutlets': 'F004923', 'lamb shoulder': 'F005077', 'veal schnitzel': 'F009435', 'venison mince': 'F009467',
    prawns: 'F007433', 'green prawns': 'F007433', 'white fish fillets': 'F001277', hoki: 'F001277', basa: 'F000402', snapper: 'F008359', flathead: 'F003973', barramundi: 'F000386', 'tuna steak': 'F009303', squid: 'F008828', calamari: 'F008828', scallops: 'F008166', 'canned tuna': 'F009300', 'smoked salmon': 'F007864',
    garlic: 'F004193', 'garlic cloves': 'F004193', 'fresh ginger': 'F004213', 'spring onions': 'F006250', 'red chilli': 'F002901', 'green chilli': 'F002896', 'bok choy': 'F001301', 'choy sum': 'F001990', silverbeet: 'F008267', kale: 'F004781', rocket: 'F007712', 'cos lettuce': 'F005191', pumpkin: 'F007555', 'butternut pumpkin': 'F007535', beetroot: 'F001015', parsnips: 'F006328', leek: 'F005164', 'brussels sprouts': 'F001914', 'red cabbage': 'F002006', 'snow peas': 'F008373', 'bean sprouts': 'F008806', 'roma tomatoes': 'F009193', 'cherry tomatoes': 'F009190', 'button mushrooms': 'F005946', 'garlic powder': null,
    lemon: 'F005174', limes: 'F005199', pineapple: 'F006702', peaches: 'F006573', nectarines: 'F006021', plums: 'F006832', mandarins: 'F005293', raspberries: 'F007619', rockmelon: 'F005519', 'gold kiwifruit': 'F004815', 'granny smith apples': 'F000095', 'red grapes': 'F004259', rhubarb: 'F007628', 'lemon juice': 'F004726', 'canned peaches': 'F006554',
    'fresh basil': 'F000396', 'fresh parsley': 'F006321', 'flat leaf parsley': 'F006321', 'fresh coriander': 'F003192', 'fresh mint': 'F005700', 'fresh thyme': 'F010466', 'fresh rosemary': 'F007716', chives: 'F002907', 'fresh oregano': 'F010452', 'fresh sage leaves': 'F010439', oregano: 'F006281', 'diced pork': 'F006883', 'diced lamb': 'F004931', 'yellow capsicum': 'F010259', 'baby potatoes': 'F007308', 'broad beans': 'F000419', 'dried basil': null, 'dried parsley': null,
    pistachios: 'F006113', 'pine nuts': 'F006112', hazelnuts: 'F006098', 'sesame seeds': 'F008214', pepitas: 'F008212', 'pumpkin seeds': 'F008212', 'chia seeds': 'F008209', olives: 'F006198', 'kalamata olives': 'F006198', 'peanut butter': 'F006579', 'sesame oil': 'F006187',
  })) {
    const found = await lookupIngredientNutrition(name, quiet), got = found.notes?.match(/\((F\d{6})\)$/)?.[1] ?? null;
    if (got !== id) wrong.push(`${name}: ${found.notes || found.status}, not ${id}`);
  }
  assert.deepEqual(wrong, []);
});
test('so are the sauces, pastes and stock that dishes get their taste from', async () => {
  const { lookupIngredientNutrition } = require('../api/nutrition-search'), wrong = [];
  for (const [name, id] of Object.entries({
    'coconut cream': 'F002982', 'coconut milk': 'F002991', 'light coconut milk': 'F002990', 'canned coconut milk': 'F002991', 'oyster sauce': 'F008026', 'hoisin sauce': 'F008008', 'fish sauce': 'F008004', 'worcestershire sauce': 'F008094', 'plum sauce': 'F008054', 'cranberry sauce': 'F008000',
    'barbecue sauce': 'F007987', 'bbq sauce': 'F007987', tabasco: 'F008077', 'tabasco sauce': 'F008077', 'tomato salsa': 'F008056', 'basil pesto': 'F008029', pesto: 'F008029', 'mango chutney': 'F002953', 'tomato relish': 'F002953', chutney: 'F002953', 'tamarind paste': 'F009081', 'shrimp paste': 'F006476', 'taco seasoning': 'F009072',
    'green curry paste': 'F006469', 'thai green curry paste': 'F006469', 'tikka masala paste': 'F006471', 'tikka masala curry paste': 'F006471', 'korma paste': 'F006471', 'madras curry paste': 'F006471', 'coconut yoghurt': 'F009798', 'chicken stock cubes': 'F008933', 'vegetable stock powder': 'F008933', 'stock cubes': 'F008933',
    // It has no numbers for these, and another food's aren't used for them
    'thai red curry paste': null, 'red curry paste': null, 'massaman curry paste': null, 'sweet chilli sauce': null, gochujang: null, harissa: null, sumac: null, 'za\'atar': null, 'chicken stock': null,
  })) {
    const found = await lookupIngredientNutrition(name, quiet), got = found.notes?.match(/\((F\d{6})\)$/)?.[1] ?? null;
    if (got !== id) wrong.push(`${name}: ${found.notes || found.status}, not ${id}`);
  }
  assert.deepEqual(wrong, []);
});
test('food that only has fresh sage or oregano in it is not the herb', async () => {
  const { lookupIngredientNutrition } = require('../api/nutrition-search');
  for (const name of ['fresh sage and onion stuffing', 'fresh sage pork sausages', 'fresh oregano and garlic sausages']) {
    assert.notEqual((await lookupIngredientNutrition(name, quiet)).status, 'found', name);
  }
  for (const name of ['fresh sage', 'fresh sage leaves', 'fresh sage, chopped', 'fresh sage, finely chopped', 'chopped fresh sage', 'finely chopped fresh sage', 'bunch of fresh sage', 'fresh sage sprigs', 'Fresh Sage']) {
    assert.match((await lookupIngredientNutrition(name, quiet)).notes, /F010439/, name);
  }
});
test('nothing says it is Australian without being on the list', () => {
  const listed = new Set(Object.values(foods).flatMap(({ keys }) => keys)), says = ({ source }) => /ausnut|afcd|fsanz/i.test(source);
  assert.deepEqual(Object.keys(HOT_PATH_NUTRITION).filter((key) => says(HOT_PATH_NUTRITION[key]) && !listed.has(key)), []);
  assert.deepEqual(Object.keys(CANON).filter((key) => says(CANON[key])), []);
});
