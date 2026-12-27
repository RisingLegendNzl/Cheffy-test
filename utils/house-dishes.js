/**
 * utils/house-dishes.js
 * ======================
 * Dishes Cheffy always knows: everyday breakfasts, snacks and mains that people here really make, from cheap foods every supermarket has.
 * An AI thinks up the menu (utils/plan-prompts.js). One of these takes a dish's place when what the AI wrote is too dear, can't be
 * bought or isn't enough, so there's always something good to fall back on, and nobody has to make a snack out of what's left over.
 *
 * Amounts are for one person, as it's bought. The portions are set later. There's something in here for every diet and allergy Cheffy
 * knows, also for two together.
 */

'use strict';

const { tidyDish } = require('./dishes');
const { needsIn, notAllowed } = require('./food-needs');

// [name, how involved it is, what goes in it]. As in utils/dishes.js: 2 eggs, 2 slices of bread, 1 banana
const DISHES = {
  Breakfast: [
    ['Peanut Butter and Banana Porridge', 'simple', { 'rolled oats': 80, 'full cream milk': 250, bananas: 1, 'peanut butter': 20, honey: 5, 'ground cinnamon': 1 }],
    ['Apple and Cinnamon Porridge', 'simple', { 'rolled oats': 80, 'full cream milk': 250, apples: 1, sultanas: 20, 'ground cinnamon': 2 }],
    ['Orange and Cinnamon Porridge', 'simple', { 'rolled oats': 80, 'full cream milk': 250, oranges: 1, honey: 10, 'ground cinnamon': 1 }],
    ['Berry Overnight Oats', 'simple', { 'rolled oats': 70, 'greek yoghurt': 120, 'full cream milk': 130, 'frozen mixed berries': 100, honey: 10 }],
    ['Yoghurt with Muesli and Banana', 'simple', { 'greek yoghurt': 200, muesli: 60, bananas: 1, honey: 10 }],
    ['Scrambled Eggs on Toast with Spinach', 'simple', { 'free range eggs': 3, 'wholemeal bread': 2, 'baby spinach': 50, 'full cream milk': 20, 'olive oil': 5 }],
    ['Boiled Eggs and Toast with an Orange', 'simple', { 'free range eggs': 2, 'wholemeal bread': 2, butter: 8, oranges: 1 }],
    ['Cheese and Tomato Omelette with Toast', 'intermediate', { 'free range eggs': 3, 'tasty cheese': 30, tomatoes: 100, 'wholemeal bread': 2, 'dried oregano': 1, 'olive oil': 5 }],
    ['Baked Beans on Cheesy Toast', 'simple', { 'canned baked beans': 200, 'wholemeal bread': 2, 'tasty cheese': 30, 'smoked paprika': 1 }],
    ['Egg and Cheese Breakfast Wrap', 'simple', { 'wholemeal wraps': 2, 'free range eggs': 2, 'tasty cheese': 30, 'baby spinach': 40, 'smoked paprika': 1, 'olive oil': 5 }],
    ['Banana Oat Pancakes with Honey', 'intermediate', { 'rolled oats': 80, 'free range eggs': 2, bananas: 1, 'full cream milk': 80, honey: 15, 'ground cinnamon': 1, 'olive oil': 5 }],
    ['Garlic Mushrooms on Toast with Fried Eggs', 'intermediate', { mushrooms: 150, 'wholemeal bread': 2, 'free range eggs': 2, garlic: 5, 'dried thyme': 1, 'olive oil': 10 }],
    ['Eggs in Spiced Tomato Sauce with Toast', 'advanced', { 'canned diced tomatoes': 200, 'free range eggs': 2, 'red capsicum': 80, 'brown onion': 50, garlic: 5, 'ground cumin': 2, 'smoked paprika': 2, 'wholemeal bread': 2, 'olive oil': 10 }],
    ['Potato Hash with Fried Eggs', 'intermediate', { potatoes: 250, 'free range eggs': 2, 'red capsicum': 80, 'brown onion': 50, 'smoked paprika': 2, 'olive oil': 10 }],
    ['Spiced Tofu Scramble on Toast', 'intermediate', { 'firm tofu': 180, 'wholemeal bread': 2, tomatoes: 100, 'baby spinach': 40, 'ground turmeric': 1, 'smoked paprika': 1, garlic: 5, 'olive oil': 8 }],
    ['Peanut Butter Banana Porridge with Soy Milk', 'simple', { 'rolled oats': 80, 'soy milk': 250, bananas: 1, 'peanut butter': 20, 'ground cinnamon': 1 }],
    ['Cinnamon Apple Porridge with Oat Milk', 'simple', { 'rolled oats': 80, 'oat milk': 250, apples: 1, sultanas: 20, 'maple syrup': 10, 'ground cinnamon': 2 }],
    ['Cinnamon Rice Porridge with Banana', 'simple', { 'jasmine rice': 75, 'rice milk': 300, bananas: 1, 'maple syrup': 10, 'ground cinnamon': 2 }],
    ['Chia and Banana Overnight Oats', 'simple', { 'rolled oats': 60, 'chia seeds': 15, 'full cream milk': 200, bananas: 1, honey: 10, 'ground cinnamon': 1 }],
    ['Potato, Tomato and Bean Breakfast Pan', 'intermediate', { potatoes: 250, 'canned kidney beans': 100, 'canned diced tomatoes': 120, 'brown onion': 50, garlic: 5, 'smoked paprika': 2, 'olive oil': 10 }],
  ],
  Snack: [
    ['Apple with Peanut Butter', 'simple', { apples: 1, 'peanut butter': 25 }],
    ['Peanut Butter and Banana Toast', 'simple', { 'wholemeal bread': 2, 'peanut butter': 25, bananas: 1 }],
    ['Yoghurt with Banana and Honey', 'simple', { 'greek yoghurt': 170, bananas: 1, honey: 10 }],
    ['Yoghurt with Berries and Almonds', 'simple', { 'greek yoghurt': 170, 'frozen mixed berries': 80, almonds: 15 }],
    ['Banana, Oat and Peanut Butter Smoothie', 'simple', { bananas: 1, 'full cream milk': 300, 'rolled oats': 30, 'peanut butter': 15 }],
    ['Cheese and Tomato on Toast', 'simple', { 'wholemeal bread': 2, 'tasty cheese': 40, tomatoes: 80, 'dried oregano': 1 }],
    ['Ham and Cheese Toastie', 'simple', { 'wholemeal bread': 2, 'sliced ham': 40, 'tasty cheese': 30 }],
    ['Boiled Eggs on Toast', 'simple', { 'free range eggs': 2, 'wholemeal bread': 1, tomatoes: 60 }],
    ['Cheddar, Apple and Crackers', 'simple', { 'tasty cheese': 35, apples: 1, 'wholegrain crackers': 25 }],
    ['Hummus with Carrot Sticks and Pita', 'simple', { hummus: 60, carrots: 100, 'wholemeal pita bread': 1 }],
    ['Peanut Butter and Honey Oat Balls', 'simple', { 'rolled oats': 40, 'peanut butter': 25, honey: 15 }],
    ['Peanut Butter Toast with an Orange', 'simple', { 'wholemeal bread': 2, 'peanut butter': 25, oranges: 1 }],
    ['Orange with a Handful of Almonds', 'simple', { oranges: 1, almonds: 25 }],
    ['Tuna and Tomato on Crackers', 'simple', { 'canned tuna in springwater': 90, 'wholegrain crackers': 30, tomatoes: 60, lemon: 10 }],
    ['Crunchy Paprika Chickpeas', 'simple', { 'canned chickpeas': 150, 'olive oil': 8, 'smoked paprika': 2 }],
    ['Banana and Peanut Butter Soy Smoothie', 'simple', { bananas: 1, 'soy milk': 300, 'peanut butter': 20, 'rolled oats': 30 }],
    ['Rice Cakes with Peanut Butter and Banana', 'simple', { 'rice cakes': 30, 'peanut butter': 25, bananas: 1 }],
    ['Smoky Bean Dip with Carrot Sticks', 'simple', { 'canned kidney beans': 130, carrots: 120, lemon: 10, garlic: 3, 'smoked paprika': 1, 'olive oil': 10 }],
    ['Cocoa and Banana Smoothie', 'simple', { bananas: 1, 'full cream milk': 300, 'rolled oats': 30, 'cocoa powder': 10 }],
    ['Fruit Salad with Sunflower Seeds', 'simple', { bananas: 1, apples: 1, 'sunflower seeds': 20, lemon: 10 }],
  ],
  Main: [
    ['Mac and Cheese with Peas', 'intermediate', { macaroni: 100, 'tasty cheese': 60, 'full cream milk': 180, 'frozen peas': 80, 'plain flour': 10, butter: 10, 'dijon mustard': 5, garlic: 5, 'smoked paprika': 1 }],
    ['Spaghetti Bolognese', 'intermediate', { spaghetti: 100, 'lean beef mince': 130, 'canned diced tomatoes': 200, 'brown onion': 70, carrots: 60, garlic: 5, 'tomato paste': 15, 'dried oregano': 1, 'olive oil': 8 }],
    ['Beef Shepherd\'s Pie', 'advanced', { 'lean beef mince': 150, potatoes: 300, carrots: 70, 'frozen peas': 60, 'brown onion': 70, 'beef stock': 100, garlic: 5, 'tomato paste': 15, 'worcestershire sauce': 8, 'full cream milk': 30, 'dried thyme': 1, 'olive oil': 8 }],
    ['Lentil Cottage Pie', 'advanced', { 'red lentils': 75, potatoes: 300, carrots: 80, 'brown onion': 70, 'canned diced tomatoes': 120, 'vegetable stock': 200, garlic: 5, 'tomato paste': 15, 'dried thyme': 1, 'smoked paprika': 1, 'olive oil': 12 }],
    ['Slow-Cooked Beef and Potato Stew', 'advanced', { 'diced beef': 180, potatoes: 250, carrots: 100, 'brown onion': 80, 'beef stock': 300, garlic: 5, 'tomato paste': 20, 'plain flour': 8, 'dried thyme': 1, 'worcestershire sauce': 5, 'olive oil': 8 }],
    ['Chicken and Vegetable Stew with Toast', 'intermediate', { 'chicken thigh fillets': 170, potatoes: 200, carrots: 100, 'brown onion': 70, 'chicken stock': 300, garlic: 5, 'dried thyme': 1, 'wholegrain mustard': 8, 'wholemeal bread': 1, 'olive oil': 8 }],
    ['Chicken Fried Rice', 'intermediate', { 'jasmine rice': 90, 'chicken thigh fillets': 130, 'free range eggs': 1, 'frozen mixed vegetables': 130, 'soy sauce': 15, garlic: 5, 'fresh ginger': 5, 'spring onions': 15, 'olive oil': 8 }],
    ['Vegetable Fried Rice with Egg', 'simple', { 'jasmine rice': 90, 'free range eggs': 3, 'frozen mixed vegetables': 160, 'soy sauce': 15, garlic: 5, 'fresh ginger': 5, 'olive oil': 10 }],
    ['Red Lentil Dhal with Rice', 'intermediate', { 'red lentils': 80, 'jasmine rice': 80, 'canned diced tomatoes': 150, 'brown onion': 70, 'light coconut milk': 80, 'frozen spinach': 60, garlic: 5, 'fresh ginger': 5, 'curry powder': 5, 'olive oil': 8 }],
    ['Chickpea and Spinach Curry with Rice', 'intermediate', { 'canned chickpeas': 180, 'jasmine rice': 80, 'canned diced tomatoes': 150, 'frozen spinach': 80, 'brown onion': 70, 'light coconut milk': 80, garlic: 5, 'fresh ginger': 5, 'curry powder': 5, 'olive oil': 8 }],
    ['Chilli con Carne with Rice', 'intermediate', { 'lean beef mince': 120, 'canned kidney beans': 100, 'jasmine rice': 80, 'canned diced tomatoes': 180, 'brown onion': 70, garlic: 5, 'ground cumin': 2, 'smoked paprika': 2, 'chilli flakes': 1, 'olive oil': 8 }],
    ['Smoky Bean Chilli with Rice', 'intermediate', { 'canned kidney beans': 180, 'jasmine rice': 85, 'canned diced tomatoes': 200, 'red capsicum': 70, 'brown onion': 70, garlic: 5, 'ground cumin': 2, 'smoked paprika': 2, 'chilli flakes': 1, 'olive oil': 10 }],
    ['Loaded Baked Potato with Beans and Cheese', 'simple', { potatoes: 400, 'canned kidney beans': 130, 'tasty cheese': 35, tomatoes: 80, 'ground cumin': 1, 'smoked paprika': 2, 'olive oil': 8 }],
    ['Tuna and Tomato Pasta', 'simple', { 'penne pasta': 100, 'canned tuna in springwater': 100, 'canned diced tomatoes': 200, 'brown onion': 50, garlic: 5, 'dried oregano': 1, 'chilli flakes': 1, 'olive oil': 12 }],
    ['Spaghetti with Broccoli, Garlic and Parmesan', 'simple', { spaghetti: 110, broccoli: 130, parmesan: 20, garlic: 8, lemon: 15, 'chilli flakes': 1, 'olive oil': 15 }],
    ['Roast Chicken Thighs with Potatoes and Carrots', 'intermediate', { 'chicken thigh fillets': 200, potatoes: 300, carrots: 120, garlic: 5, lemon: 20, 'dried thyme': 1, 'olive oil': 12 }],
    ['Honey Soy Chicken with Rice and Broccoli', 'simple', { 'chicken thigh fillets': 170, 'jasmine rice': 85, broccoli: 120, 'soy sauce': 15, honey: 10, garlic: 5, 'fresh ginger': 5, 'olive oil': 8 }],
    ['Soy and Ginger Tofu Stir-Fry with Rice', 'simple', { 'firm tofu': 180, 'jasmine rice': 85, broccoli: 100, carrots: 60, 'soy sauce': 15, 'fresh ginger': 5, garlic: 5, 'olive oil': 10 }],
    ['Chicken Salad Wraps', 'simple', { 'wholemeal wraps': 2, 'chicken breast': 130, 'cos lettuce': 40, tomatoes: 80, 'tasty cheese': 25, 'greek yoghurt': 30, lemon: 10, 'smoked paprika': 2, 'olive oil': 8 }],
    ['Bean and Cheese Quesadillas', 'simple', { 'wholemeal wraps': 2, 'canned kidney beans': 120, 'tasty cheese': 50, 'red capsicum': 60, 'ground cumin': 2, 'smoked paprika': 1, 'olive oil': 5 }],
    ['Pumpkin Soup with Cheese Toast', 'intermediate', { pumpkin: 350, potatoes: 100, 'brown onion': 70, 'vegetable stock': 300, 'wholemeal bread': 2, 'tasty cheese': 35, garlic: 5, 'ground nutmeg': 1, 'olive oil': 10 }],
    ['Minestrone with Toast', 'intermediate', { 'canned cannellini beans': 120, 'penne pasta': 50, 'canned diced tomatoes': 200, carrots: 60, celery: 50, 'brown onion': 60, 'vegetable stock': 300, 'wholemeal bread': 2, garlic: 5, 'dried oregano': 1, 'olive oil': 12 }],
    ['Sausages with Mash and Peas', 'simple', { 'beef sausages': 150, potatoes: 300, 'frozen peas': 100, 'brown onion': 60, 'full cream milk': 30, 'worcestershire sauce': 8, 'olive oil': 5 }],
    ['Beef Rissoles with Mash and Vegetables', 'intermediate', { 'lean beef mince': 150, potatoes: 300, carrots: 80, 'frozen peas': 80, 'brown onion': 40, 'rolled oats': 15, garlic: 5, 'worcestershire sauce': 8, 'full cream milk': 30, 'dried thyme': 1, 'olive oil': 8 }],
    ['Potato and Spinach Frittata', 'simple', { 'free range eggs': 3, potatoes: 220, 'baby spinach': 50, 'brown onion': 50, 'tasty cheese': 25, garlic: 5, 'dried oregano': 1, 'olive oil': 10 }],
    ['Baked Fish with Potatoes and Peas', 'simple', { 'white fish fillets': 170, potatoes: 300, 'frozen peas': 100, lemon: 20, garlic: 5, 'smoked paprika': 1, 'olive oil': 12 }],
    ['Baked Salmon with Potatoes and Peas', 'simple', { 'salmon fillets': 150, potatoes: 300, 'frozen peas': 100, lemon: 20, garlic: 5, 'dried thyme': 1, 'olive oil': 8 }],
    ['Sardine and Tomato Spaghetti', 'simple', { spaghetti: 100, 'canned sardines': 100, 'canned diced tomatoes': 200, 'baby spinach': 50, garlic: 5, lemon: 15, 'chilli flakes': 1, 'olive oil': 8 }],
    ['Tuna and Potato Patties with Salad', 'intermediate', { 'canned tuna in springwater': 130, potatoes: 220, 'free range eggs': 1, breadcrumbs: 20, 'cos lettuce': 50, tomatoes: 80, 'dijon mustard': 5, lemon: 15, 'spring onions': 10, 'olive oil': 12 }],
    ['Chicken Cacciatore with Potatoes', 'advanced', { 'chicken thigh fillets': 180, 'canned diced tomatoes': 200, potatoes: 280, 'red capsicum': 80, 'brown onion': 70, garlic: 5, 'tomato paste': 10, 'dried oregano': 1, 'dried rosemary': 1, 'red wine vinegar': 8, 'olive oil': 10 }],
    ['Lentil and Potato Coconut Curry', 'intermediate', { 'red lentils': 80, potatoes: 250, 'light coconut milk': 120, 'canned diced tomatoes': 120, 'frozen spinach': 80, 'brown onion': 60, garlic: 5, 'fresh ginger': 5, 'curry powder': 5, 'olive oil': 8 }],
  ],
};

const OTHER_MILK = /^(?:soy|oat|rice|almond) milk$/; // a carton more to buy, for who can't have the usual one

/**
 * The house dishes for a meal that somebody can have.
 * @param {string} type - 'Breakfast', 'Lunch', 'Dinner' or 'Snack'
 * @param {{ limits?: object, isSmall?: boolean }} [about] - As for tidyDish()
 * @returns {object[]} Like the ones from tidyDish() in utils/dishes.js, with isHouse and the level each is
 */
function houseDishes(type, { limits = needsIn(), isSmall = false } = {}) {
  const own = (DISHES[type] || DISHES.Main).filter(([, , foods]) => notAllowed('full cream milk', limits) || !Object.keys(foods).some((food) => OTHER_MILK.test(food)));
  return own.map(([name, level, foods]) => ({ ...tidyDish({ meal: type, name, foods }, { types: [type], limits, isSmall }), level, isHouse: true })).filter(({ why }) => !why);
}

module.exports = { houseDishes, DISHES };
