/**
 * A pretend Coles and a pretend AI for whole plans. The AI writes a list for the plan, better products for some of it, and
 * meals out of whatever a day's prompt says there is.
 */

'use strict';

const { answer } = require('./index');

const row = (name, amount, unit = 'g') => ({ name, amount, unit });
const label = ([kcal, protein, fat, carbs], { contains, mayContain, ingredients } = {}) => ({
  nutrition: { serving_size: '100g', servings_per_package: 1, panels: [
    { basis: 'Per 100g', nutrients: [row('Energy', Math.round(kcal * 4.184), 'kJ'), row('Protein', protein), row('Fat Total', fat), row('Carbohydrate', carbs)] }] },
  ...(ingredients && { ingredients }),
  ...((contains || mayContain) && { allergens: [contains && `Contains ${contains}`, mayContain && `May Contain ${mayContain}`].filter(Boolean).join('\n') }),
});
const onShelf = (rows, first = 1) => rows.map(([name, size, price, numbers, says], i) => ({ id: first + i, name, size, price, label: label(numbers, says) }));

// name, size, price, and kcal, protein, fat and carbs per 100g on its label. Last: what else that says.
const WHEAT = { contains: 'Gluten, Wheat', mayContain: 'Sesame, Soy' };
const SHELVES = onShelf([
  ['Coles Rolled Oats', '750g', 1.7, [380, 12, 8, 58]], ['Uncle Rolled Oats', '1kg', 5, [382, 13, 8, 58]],
  ['Coles Jasmine Rice', '1kg', 2.5, [356, 7, 0.6, 79]], ['Premium Jasmine Rice', '1kg', 5.5, [356, 7, 0.6, 79]],
  ['Coles Penne Pasta', '500g', 0.9, [355, 12, 2, 71], WHEAT], ['Coles Wholemeal Bread', '700g', 3.5, [240, 10, 3, 40], WHEAT], ['Bakehouse Wholemeal Bread', '750g', 5.2, [240, 11, 3, 39], WHEAT],
  ['Coles Potatoes Washed', '2kg', 5, [75, 2, 0.1, 16]],
  ['Free Range Eggs 12 Pack', '800g', 8, [127, 12.7, 8.4, 1]], ['Coles Chicken Breast Fillets', '600g', 9, [110, 22, 2.5, 0]], ['Free Range Chicken Breast Fillets', '600g', 14, [108, 23, 2, 0]],
  ['Coles Chicken Thigh Fillets', '1.2kg', 17, [140, 19, 7, 0]], ['Coles Tuna In Springwater', '425g', 3.3, [108, 25, 0.8, 0]], ['Coles Chickpeas', '420g', 0.95, [115, 6, 2, 16]],
  ['Coles Atlantic Salmon Fillets', '460g', 21, [210, 20, 14, 0]], ['Coles Beef Mince Lean', '500g', 10, [160, 21, 8, 0]],
  ['Coles Greek Style Yoghurt', '1kg', 6.5, [110, 8, 6, 5]], ['Farm Greek Style Yoghurt', '1kg', 8.5, [100, 10, 5, 4]], ['Coles Light Milk', '3L', 6.4, [44, 3.5, 1.3, 5]],
  ['Coles Bananas', '750g', 3.5, [90, 1.5, 0.2, 20]], ['Coles Apples Royal Gala', '1kg', 4.5, [52, 0.3, 0.1, 12]], ['Coles Frozen Mixed Berries', '500g', 7, [45, 1, 0.3, 8]],
  ['Coles Frozen Mixed Vegetables', '1kg', 2.8, [55, 3, 0.4, 8]], ['Coles Carrots', '1kg', 1, [33, 0.8, 0.1, 6]], ['Coles Broccoli', '500g', 3.2, [31, 3.5, 0.4, 1]], ['Coles Baby Spinach', '280g', 4.5, [22, 2.6, 0.4, 0.6]], ['Coles Diced Tomatoes', '400g', 1.1, [22, 1, 0.1, 4]],
  ['Coles Peanut Butter', '500g', 3, [620, 25, 52, 12]], ['Coles Olive Oil', '500ml', 8.5, [823, 0, 91, 0]], ['Coles Canola Oil', '750ml', 4, [823, 0, 91, 0]], ['Coles Almonds', '400g', 8, [610, 20, 53, 5]],
  ['Coles Tasty Cheese Block', '500g', 7, [410, 25, 34, 1]], ['Coles Soy Sauce', '500ml', 1.9, [60, 8, 0, 6]], ['Coles Honey', '400g', 5, [330, 0.3, 0, 82]],
  ['Coles Table Salt', '500g', 1, [0, 0, 0, 0]], ['Coles Ground Black Pepper', '50g', 2.5, [251, 10, 3, 39]],
  ['Coles Garlic', '100g', 1.6, [125, 6, 0.3, 20]], ['Coles Lemons', '500g', 3, [28, 0.8, 0.2, 2]], ['Coles Ground Cumin', '35g', 1.6, [420, 18, 22, 34]], ['Coles Dried Oregano', '10g', 1.4, [260, 9, 4, 26]], ['Coles Smoked Paprika', '35g', 1.7, [313, 14, 13, 19]],
]);

// The most important first: food, role, amount for a week, days
const EVERY_DAY = [1, 2, 3, 4, 5, 6, 7];
const LIST = [
  ['rolled oats', 'carbs', 560, EVERY_DAY], ['jasmine rice', 'carbs', 800, EVERY_DAY], ['free range eggs', 'protein', 700, [1, 3, 5, 7]], ['chicken breast', 'protein', 900, [1, 2, 4, 6]],
  ['wholemeal bread', 'carbs', 700, EVERY_DAY], ['frozen mixed vegetables', 'veg', 1000, [1, 2, 4, 5, 7]], ['bananas', 'fruit', 900, EVERY_DAY], ['low fat milk', 'dairy', 2500, EVERY_DAY],
  ['peanut butter', 'fat', 220, [1, 2, 4, 6]], ['olive oil', 'fat', 110, EVERY_DAY], ['greek yoghurt', 'dairy', 900, [2, 3, 5, 6, 7]], ['canned tuna in springwater', 'protein', 425, [3, 5, 7]],
  ['penne pasta', 'carbs', 500, [3, 5, 6]], ['carrots', 'veg', 700, [1, 3, 5, 6]], ['apples', 'fruit', 700, [2, 4, 6, 7]], ['canned chickpeas', 'protein', 450, [2, 4, 6]],
  ['canned diced tomatoes', 'veg', 800, [3, 5, 6]], ['salmon fillets', 'protein', 460, [3, 7]], ['broccoli', 'veg', 500, [2, 4, 7]], ['almonds', 'fat', 150, [3, 5, 7]],
  ['lean beef mince', 'protein', 500, [5, 6]], ['potatoes', 'carbs', 1000, [2, 4, 7]], ['tasty cheese', 'dairy', 200, [1, 4, 6]], ['baby spinach', 'veg', 280, [1, 3, 6]],
  ['frozen mixed berries', 'fruit', 500, [1, 3, 5]], ['soy sauce', 'flavour', 60, [1, 2, 4]], ['honey', 'flavour', 80, [2, 5, 7]],
  ['garlic', 'flavour', 50, EVERY_DAY], ['lemon', 'flavour', 100, [1, 3, 5]], ['ground cumin', 'flavour', 8, [2, 4, 6]], ['dried oregano', 'flavour', 4, [3, 5, 7]], ['smoked paprika', 'flavour', 6, [1, 4, 6]],
].map(([key, role, amount, days]) => ({ key, role, amount, days, pack: 500, price: 4 }));

const FOR_BREAKFAST = /oats|milk|yoghurt|banana|apple|berries|peanut|almond|honey/;
const HINTS = [[/oats|rice|pasta/, 'dry'], [/chicken|salmon|mince|eggs|banana|apple|carrot|broccoli|spinach|potato/, 'raw']];
const itemOf = ({ key, amount, unit }, share) => ({ key, qty_value: unit === 'egg' ? Math.max(1, Math.round(amount * share)) : Math.round(amount * share), qty_unit: unit, stateHint: HINTS.find(([pattern]) => pattern.test(key))?.[1] || 'as_pack' });

/** Meals for a day out of what's on the prompt's list: breakfast things at breakfast and as a snack, the rest over lunch and dinner. */
function cook(prompt) {
  const foods = [...prompt.matchAll(/^- (.+): (\d+) ?(g|ml|egg)s?(?: \(.+\))?$/gm)].map(([, key, amount, unit]) => ({ key, amount: Number(amount), unit }));
  const flavours = (/For flavour, as much as a dish needs: (.*)\./.exec(prompt)?.[1] || '').split(', ').filter((key) => key && key !== 'honey').map((key) => ({ key, qty_value: /sauce|stock/.test(key) ? 10 : 1, qty_unit: 'g', stateHint: 'as_pack' }));
  const types = /Meals: (.*)\./.exec(prompt)[1].split(', '), early = foods.filter(({ key }) => FOR_BREAKFAST.test(key)), late = foods.filter((food) => !early.includes(food));
  const snacks = types.filter((type) => type === 'Snack').length;
  let snack = 0;
  return { meals: types.map((type) => {
    if (type === 'Breakfast') return { type, name: 'Morning Bowl', items: (snacks ? early.filter((_, i) => i % 2 === 0) : early).map((food) => itemOf(food, 1)) };
    if (type === 'Snack') { snack += 1; return { type, name: `Snack Plate ${snack}`, items: early.filter((_, i) => i % 2 === 1).map((food) => itemOf(food, 1 / snacks)) }; }
    return { type, name: type === 'Lunch' ? 'Lunch Bowl' : 'Dinner Plate', items: [...late.map((food) => itemOf(food, 0.5)), ...flavours.map((item) => ({ ...item }))] };
  }) };
}

/**
 * Sets up the shop and the AI. more: { list, menu, spares, swaps, cook, rename, recipe, coach, labels } to have another answer for one of them,
 * and extra: more products, written like the ones in SHELVES.
 */
function openKitchen({ extra = [], ...more } = {}) {
  const added = onShelf(extra, 1001), shelves = () => [...SHELVES, ...added]; // a test can put more on SHELVES itself
  const kitchen = { asked: [], list: LIST, swaps: [], cook, rename: () => 'Renamed Bowl', recipe: (usual) => usual, coach: (usual) => usual, labels: async ({ product }) => ({ data: shelves().find(({ id }) => id === Number(product)).label, headers: {} }), ...more };
  answer.stored.clear();
  answer.ai = (prompt) => {
    kitchen.asked.push(prompt);
    if (/"instructions"/.test(prompt)) {
      const [, name] = /recipe for "(.*?)" \(/.exec(prompt), foods = [...prompt.split('Ingredients:\n')[1].matchAll(/^- (.+)$/gm)].map(([, food]) => food).join(', ');
      const usual = { name: /That name doesn't fit/.test(prompt) ? kitchen.rename(name) : name, description: 'Nice', instructions: [`Cook ${foods} in 400ml water.`, 'Simmer it for 10 minutes.', 'Serve it.', 'Eat it.'], minutes: 25, water: 400 };
      return kitchen.recipe(usual, prompt);
    }
    if (/"ideas"/.test(prompt)) { // what can take a food's place
      const ideas = [...(prompt.split('The ideas:\n')[1] || '').matchAll(/^(\d+)\. (.+)$/gm)].map(([, idea, name]) => ({ idea: Number(idea), name }));
      return kitchen.coach({ does: 'The main part', ideas: ideas.map(({ idea, name }) => ({ idea, fit: 'close', changes: `Like ${name}`, how: '' })), more: [] }, prompt);
    }
    if (/"menu"/.test(prompt)) return { menu: kitchen.menu || EVERY_DAY.map((day) => ['Morning Bowl', `Lunch ${day}`, `Dinner ${day}`]), foods: kitchen.list, spares: kitchen.spares || [] };
    if (/"swaps"/.test(prompt)) return { swaps: typeof kitchen.swaps === 'function' ? kitchen.swaps(prompt) : kitchen.swaps };
    return kitchen.cook(prompt);
  };
  answer.axios = async (url, { params }) => {
    if (url.endsWith('/categories')) return { data: { categories: [{ id: 9, name: 'Pantry', children: [] }] }, headers: {} };
    if (url.endsWith('/products/details')) return kitchen.labels(params);
    const words = String(params.query || '').toLowerCase().split(' ').filter((word) => word.length > 3).map((word) => word.replace(/(?:e?s)$/, ''));
    const products = shelves().filter(({ name }) => words.some((word) => name.toLowerCase().includes(word)));
    return { data: { products: products.map(({ id, name, size, price }) => ({ id, name, size, pricing: { price }, categories: [{ department: { name: 'Pantry' } }] })), total_pages: 1 }, headers: {} };
  };
  return kitchen;
}

/** Runs the whole server for a plan. more: what else the app sends, such as the dishes they had lately */
async function makePlan(formData = {}, nutritionalTargets = {}, more = {}) {
  const serve = require('../../api/plan/generate-full-plan.js');
  let sent = '';
  const response = { setHeader() {}, on() {}, write(text) { sent += text; return true; }, end() { this.writableEnded = true; }, status() { return this; }, json() { return this; }, writableEnded: false };
  await serve({ method: 'POST', body: {
    formData: { store: 'Coles', days: '1', eatingOccasions: '3', costPriority: 'Best Value', mealVariety: 'Balanced Variety', dietary: 'None', cuisine: '', ...formData },
    nutritionalTargets: { calories: 2000, protein: 130, fat: 55, carbs: 230, ...nutritionalTargets }, ...more,
  } }, response);
  const events = sent.split('\n\n').filter(Boolean).map((event) => { const [, name, data] = /^event: (.*)\ndata: (.*)$/s.exec(event) || []; return { name, data: data && JSON.parse(data) }; });
  const done = events.find(({ name }) => name === 'plan:complete');
  if (!done) throw new Error(`no plan: ${JSON.stringify(events.filter(({ name }) => /error/i.test(name)))}`);
  return { ...done.data, events, logs: events.filter(({ name }) => name === 'log_message').map(({ data }) => data) };
}

module.exports = { openKitchen, makePlan, cook, LIST, SHELVES };
