/**
 * A pretend Coles and a pretend AI for whole plans. The AI writes the dishes to choose from, better products for some of what's bought,
 * and the recipes.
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

// What the pretend AI thinks of, its best ideas first: name, and what goes in it
const COOKBOOK = Object.entries({
  Breakfast: [
    ['Banana and Peanut Butter Porridge', { 'rolled oats': 80, 'low fat milk': 250, bananas: 1, 'peanut butter': 20, honey: 5 }], ['Scrambled Eggs on Toast with Spinach', { 'free range eggs': 3, 'wholemeal bread': 2, 'baby spinach': 50, 'olive oil': 5 }],
    ['Berry Overnight Oats', { 'rolled oats': 70, 'greek yoghurt': 120, 'low fat milk': 130, 'frozen mixed berries': 100, honey: 10 }], ['Apple and Almond Porridge', { 'rolled oats': 80, 'low fat milk': 250, apples: 1, almonds: 15, honey: 10 }],
    ['Cheese Omelette with Toast', { 'free range eggs': 3, 'tasty cheese': 30, 'wholemeal bread': 2, 'baby spinach': 30, 'olive oil': 5 }], ['Yoghurt with Banana, Oats and Almonds', { 'greek yoghurt': 200, bananas: 1, 'rolled oats': 40, almonds: 15, honey: 10 }],
    ['Eggs in Tomato Sauce with Toast', { 'free range eggs': 2, 'canned diced tomatoes': 200, 'wholemeal bread': 2, garlic: 5, 'smoked paprika': 2, 'olive oil': 5 }],
  ],
  Lunch: [
    ['Garlic Soy Chicken with Rice and Broccoli', { 'chicken breast': 150, 'jasmine rice': 85, broccoli: 120, 'soy sauce': 15, garlic: 5, lemon: 10, 'olive oil': 8 }], ['Tuna and Tomato Pasta', { 'penne pasta': 100, 'canned tuna in springwater': 120, 'canned diced tomatoes': 200, garlic: 5, 'dried oregano': 1, lemon: 10, 'olive oil': 10 }],
    ['Smoky Chickpea Stew with Toast', { 'canned chickpeas': 200, 'canned diced tomatoes': 200, carrots: 80, 'baby spinach': 50, 'wholemeal bread': 2, garlic: 5, 'smoked paprika': 2, 'ground cumin': 2, 'olive oil': 10 }], ['Egg Fried Rice', { 'jasmine rice': 90, 'free range eggs': 2, 'frozen mixed vegetables': 150, 'soy sauce': 15, garlic: 5, lemon: 5, 'olive oil': 8 }],
    ['Baked Potato with Tuna and Cheese', { potatoes: 400, 'canned tuna in springwater': 100, 'tasty cheese': 35, broccoli: 100, garlic: 5, 'smoked paprika': 2, lemon: 10, 'olive oil': 8 }], ['Lemon Chicken Pasta with Spinach', { 'penne pasta': 100, 'chicken breast': 130, 'baby spinach': 60, lemon: 20, garlic: 5, 'dried oregano': 1, 'olive oil': 10 }],
    ['Salmon Rice Bowl with Carrots', { 'salmon fillets': 130, 'jasmine rice': 85, carrots: 100, 'soy sauce': 15, lemon: 10, garlic: 5, 'olive oil': 5 }],
  ],
  Dinner: [
    ['Beef Bolognese with Penne', { 'lean beef mince': 140, 'penne pasta': 100, 'canned diced tomatoes': 200, carrots: 80, garlic: 5, 'dried oregano': 1, 'smoked paprika': 1, 'olive oil': 8 }], ['Roast Chicken Thighs with Potatoes and Carrots', { 'chicken thigh fillets': 200, potatoes: 300, carrots: 120, garlic: 5, lemon: 20, 'dried oregano': 1, 'olive oil': 10 }],
    ['Baked Salmon with Potatoes and Broccoli', { 'salmon fillets': 160, potatoes: 300, broccoli: 120, garlic: 5, lemon: 20, 'smoked paprika': 1, 'olive oil': 10 }], ['Cumin Chickpeas with Rice and Spinach', { 'canned chickpeas': 200, 'jasmine rice': 85, 'canned diced tomatoes': 150, 'baby spinach': 60, garlic: 5, 'ground cumin': 2, lemon: 10, 'olive oil': 10 }],
    ['Chicken and Vegetable Fried Rice', { 'chicken thigh fillets': 150, 'jasmine rice': 90, 'frozen mixed vegetables': 150, 'soy sauce': 15, garlic: 5, lemon: 5, 'olive oil': 8 }], ['Beef and Potato Hash with Eggs', { 'lean beef mince': 120, potatoes: 300, carrots: 80, 'free range eggs': 1, garlic: 5, 'smoked paprika': 2, 'ground cumin': 1, 'olive oil': 10 }],
    ['Chicken Stew with Carrots and Toast', { 'chicken breast': 170, 'canned diced tomatoes': 200, carrots: 120, potatoes: 150, 'wholemeal bread': 1, garlic: 5, 'dried oregano': 1, 'smoked paprika': 1, 'olive oil': 10 }],
  ],
  Snack: [
    ['Apple with Peanut Butter', { apples: 1, 'peanut butter': 25 }], ['Yoghurt with Berries and Honey', { 'greek yoghurt': 170, 'frozen mixed berries': 80, honey: 10 }], ['Cheese on Toast', { 'wholemeal bread': 2, 'tasty cheese': 40 }], ['Peanut Butter and Banana Toast', { 'wholemeal bread': 2, 'peanut butter': 25, bananas: 1 }],
    ['Banana and Oat Smoothie', { bananas: 1, 'low fat milk': 300, 'rolled oats': 30, 'peanut butter': 15 }], ['Boiled Eggs on Toast', { 'free range eggs': 2, 'wholemeal bread': 1 }], ['Yoghurt with Apple and Almonds', { 'greek yoghurt': 170, apples: 1, almonds: 15 }],
  ],
}).flatMap(([meal, dishes]) => dishes.map(([name, foods]) => ({ meal, name, foods })));

/** The kinds of meal a question about the menu is for: { Breakfast: 3, Snack: 3 } */
const askedFor = (prompt) => Object.fromEntries([...(/^Write (.*?) to choose from/m.exec(prompt)?.[1] || '').matchAll(/(\d+) (breakfast|lunch|dinner|snack)/g)].map(([, count, meal]) => [meal[0].toUpperCase() + meal.slice(1), Number(count)]));

/**
 * Sets up the shop and the AI. more: { dishes, menu, swaps, rename, recipe, coach, labels } to have another answer for one of them, and extra:
 * more products, written like the ones in SHELVES. dishes: what the AI thinks of, instead of COOKBOOK. menu: (usual, prompt, asked) => dishes
 */
function openKitchen({ extra = [], ...more } = {}) {
  const added = onShelf(extra, 1001), shelves = () => [...SHELVES, ...added]; // a test can put more on SHELVES itself
  const kitchen = { asked: [], dishes: COOKBOOK, menu: (usual) => usual, swaps: [], rename: () => 'Renamed Bowl', recipe: (usual) => usual, coach: (usual) => usual, labels: async ({ product }) => ({ data: shelves().find(({ id }) => id === Number(product)).label, headers: {} }), ...more };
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
    if (/"dishes"/.test(prompt)) {
      const wanted = askedFor(prompt), counts = {};
      const usual = kitchen.dishes.filter(({ meal }) => { counts[meal] = (counts[meal] || 0) + 1; return counts[meal] <= (wanted[meal] || 0); });
      return { dishes: kitchen.menu(usual, prompt, wanted) };
    }
    if (/"swaps"/.test(prompt)) return { swaps: typeof kitchen.swaps === 'function' ? kitchen.swaps(prompt) : kitchen.swaps };
    return {};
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

module.exports = { openKitchen, makePlan, COOKBOOK, SHELVES };
