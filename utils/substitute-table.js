/**
 * utils/substitute-table.js
 * ==========================
 * What can take the place of what. A substitute has to do the same job in the dish: the acid is replaced by another acid, and
 * what makes it creamy by something creamy. That idea, the roles and many of the pairs come from the Nutrition Coach skill
 * (azanko/nutrition-coach-skill, MIT), worked out here for the foods in Cheffy's own table and what shops here sell. Its numbers
 * aren't used.
 *
 * utils/substitutes.js picks from this, and has the rules for diets, amounts and prices.
 */

'use strict';

/**
 * What a food does in a dish, and how much of the other one does the same:
 *   protein, kcal, fat   as much as gives the same protein, energy or fat
 *   weight               the same weight
 *   use                  by the last number in FOODS: 10 g of garlic does what 3 g of garlic powder does
 */
const ROLES = {
  protein: { does: 'The main protein', by: 'protein' },
  smoky: { does: 'Salty, smoky meat for flavour', by: 'weight' },
  base: { does: 'The starchy part that fills you up', by: 'kcal' },
  veg: { does: 'Vegetables for bulk, colour and bite', by: 'weight' },
  leaf: { does: 'The leafy greens', by: 'weight' },
  fruit: { does: 'Fruit, for sweetness and freshness', by: 'weight' },
  milk: { does: 'The milk that makes it soft and smooth', by: 'weight' },
  creamy: { does: 'What makes it creamy', by: 'use' },
  cheese: { does: 'Cheese, for salt and richness', by: 'use' },
  fat: { does: 'The fat it\'s cooked in', by: 'fat' },
  rich: { does: 'Something rich and nutty', by: 'fat' },
  crunch: { does: 'The crunch', by: 'weight' },
  sour: { does: 'The acid that makes it fresh', by: 'use' },
  salty: { does: 'Salt and savoury depth', by: 'use' },
  sweet: { does: 'The sweetness', by: 'use' },
  aroma: { does: 'The savoury base of the flavour', by: 'use' },
  herb: { does: 'Fresh, green flavour', by: 'use' },
  spice: { does: 'Warmth and spice', by: 'use' },
  tomato: { does: 'The tomato sauce', by: 'use' },
  thick: { does: 'What thickens it or gives it a crust', by: 'use' },
};

// food | role | what does the same job, the closest first > what does the job too, but changes the dish
const SWAPS = `
chicken breast | protein | chicken thigh, turkey breast, pork loin steak > firm tofu, canned chickpeas, white fish fillets
chicken thigh | protein | chicken breast, turkey breast, pork strips > firm tofu, canned chickpeas, diced lamb
chicken | protein | chicken thigh, chicken breast, turkey breast > firm tofu, canned chickpeas
chicken mince | protein | turkey mince, pork mince, beef mince > firm tofu, canned lentils
turkey breast | protein | chicken breast, chicken thigh, pork loin steak > firm tofu, canned chickpeas
turkey mince | protein | chicken mince, beef mince, pork mince > canned lentils, firm tofu
beef mince | protein | lamb mince, turkey mince, pork mince, kangaroo mince > canned lentils, firm tofu, canned kidney beans
rump steak | protein | porterhouse steak, lamb leg steak, kangaroo steak > chicken breast, salmon fillets, firm tofu
sirloin steak | protein | rump steak, lamb leg steak, kangaroo steak > chicken breast, salmon fillets, firm tofu
porterhouse steak | protein | rump steak, lamb leg steak, kangaroo steak > chicken breast, salmon fillets, firm tofu
scotch fillet | protein | porterhouse steak, rump steak, lamb leg steak > chicken thigh, salmon fillets, firm tofu
eye fillet | protein | porterhouse steak, rump steak, lamb leg steak > chicken breast, salmon fillets, firm tofu
beef steak | protein | lamb leg steak, kangaroo steak, pork loin steak > chicken breast, salmon fillets, portobello mushrooms
beef | protein | lamb leg steak, kangaroo steak, pork loin steak > chicken breast, firm tofu
beef strips | protein | lamb leg steak, pork strips, chicken breast > firm tofu, prawns, tempeh
diced beef | protein | diced lamb, chicken thigh > canned kidney beans, canned lentils, mushrooms
lamb leg steak | protein | rump steak, kangaroo steak, pork loin steak > chicken thigh, halloumi, firm tofu
lamb | protein | rump steak, kangaroo steak, pork loin steak > chicken thigh, canned chickpeas, firm tofu
diced lamb | protein | diced beef, chicken thigh > canned chickpeas, canned lentils
lamb mince | protein | beef mince, kangaroo mince, turkey mince > canned lentils, firm tofu
pork loin steak | protein | chicken breast, turkey breast, lamb leg steak > firm tofu, white fish fillets
pork | protein | chicken thigh, turkey breast, lamb leg steak > firm tofu, canned chickpeas
pork fillet | protein | chicken breast, turkey breast, lamb leg steak > firm tofu, white fish fillets
pork strips | protein | chicken thigh, beef strips, chicken breast > firm tofu, prawns
pork mince | protein | chicken mince, turkey mince, beef mince > canned lentils, firm tofu
kangaroo steak | protein | rump steak, lamb leg steak > chicken breast, firm tofu
kangaroo mince | protein | beef mince, turkey mince, lamb mince > canned lentils, firm tofu
sausages | protein | beef mince, pork mince, chicken mince > canned kidney beans, halloumi
bacon | smoky | ham, prosciutto, chorizo > smoked salmon, smoked tofu, halloumi
ham | smoky | prosciutto, bacon, smoked salmon > smoked tofu, feta
prosciutto | smoky | ham, bacon > smoked salmon, feta
chorizo | smoky | bacon, ham > smoked tofu, halloumi
salami | smoky | ham, chorizo, prosciutto > smoked tofu, feta
smoked salmon | smoky | canned salmon, ham > smoked tofu, feta
salmon fillets | protein | rainbow trout, white fish fillets, canned salmon > prawns, chicken breast, firm tofu
trout | protein | salmon fillets, white fish fillets > prawns, chicken breast, firm tofu
white fish fillets | protein | barramundi, basa fillets, hoki fillets, salmon fillets > prawns, chicken breast, firm tofu
barramundi | protein | white fish fillets, basa fillets, snapper, salmon fillets > prawns, chicken breast, firm tofu
snapper | protein | barramundi, white fish fillets, salmon fillets > prawns, chicken breast, firm tofu
fish | protein | white fish fillets, barramundi, salmon fillets > prawns, chicken breast, firm tofu
tuna | protein | canned salmon, canned sardines, chicken breast > canned chickpeas, canned cannellini beans, eggs
tuna steak | protein | salmon fillets, white fish fillets > rump steak, chicken breast, firm tofu
canned salmon | protein | canned tuna in springwater, canned sardines, smoked salmon > canned chickpeas, canned cannellini beans
sardines | protein | canned tuna in springwater, canned salmon > canned chickpeas, canned cannellini beans
prawns | protein | scallops, white fish fillets, squid > chicken breast, firm tofu
squid | protein | prawns, white fish fillets > chicken breast, firm tofu
mussels | protein | prawns, squid > white fish fillets, canned cannellini beans
seafood | protein | prawns, white fish fillets > chicken breast, firm tofu
eggs | protein | firm tofu > halloumi, cottage cheese, canned chickpeas
tofu | protein | tempeh, chicken breast > halloumi, eggs, canned chickpeas
silken tofu | creamy | greek yoghurt, ricotta > avocado, cottage cheese
tempeh | protein | firm tofu, canned chickpeas > chicken breast, halloumi
chickpeas | protein | canned cannellini beans, canned butter beans, canned lentils > firm tofu, chicken breast
kidney beans | protein | canned black beans, canned chickpeas, canned lentils > beef mince, firm tofu
black beans | protein | canned kidney beans, canned chickpeas, canned lentils > beef mince, firm tofu
cannellini beans | protein | canned butter beans, canned chickpeas > firm tofu, chicken breast
butter beans | protein | canned cannellini beans, canned chickpeas > potatoes, firm tofu
bean mix | protein | canned chickpeas, canned kidney beans, canned lentils > firm tofu, beef mince
baked beans | protein | canned cannellini beans, canned kidney beans > eggs, canned lentils
lentils | protein | canned chickpeas, canned kidney beans > beef mince, firm tofu
red lentils | protein | brown lentils, canned lentils > canned chickpeas, chicken mince
edamame | protein | frozen peas, canned chickpeas, firm tofu > green beans
halloumi | protein | feta, firm tofu > chicken breast, eggs
protein powder | protein | greek yoghurt, cottage cheese > peanut butter, eggs

white rice | base | basmati rice, jasmine rice, brown rice > quinoa, couscous, potatoes, cauliflower rice
jasmine rice | base | basmati rice, brown rice, white rice > quinoa, couscous, potatoes, cauliflower rice
basmati rice | base | jasmine rice, brown rice, white rice > quinoa, couscous, potatoes, cauliflower rice
brown rice | base | quinoa, basmati rice, pearl barley > couscous, sweet potato, cauliflower rice
rice | base | basmati rice, jasmine rice, brown rice > quinoa, couscous, potatoes, cauliflower rice
cauliflower rice | veg | white rice, quinoa > cabbage, couscous
quinoa | base | couscous, brown rice, buckwheat > pearl barley, canned lentils
couscous | base | quinoa, brown rice, white rice > cauliflower rice, canned chickpeas
bulgur | base | couscous, quinoa, brown rice > pearl barley, cauliflower rice
barley | base | brown rice, quinoa > canned lentils, rolled oats
polenta | base | potatoes, white rice > quinoa, pumpkin
pasta | base | wholemeal pasta, gluten free pasta, pulse pasta > rice noodles, potatoes, zucchini
wholemeal pasta | base | pulse pasta, penne pasta, soba noodles > brown rice, zucchini
gluten free pasta | base | pulse pasta, rice noodles > white rice, potatoes
gnocchi | base | penne pasta, potatoes, gluten free pasta > sweet potato, canned butter beans
noodles | base | egg noodles, rice noodles, soba noodles > spaghetti, zucchini, white rice
hokkien noodles | base | egg noodles, rice noodles, soba noodles > spaghetti, zucchini, white rice
egg noodles | base | soba noodles, rice noodles, spaghetti > white rice, zucchini
rice noodles | base | soba noodles, egg noodles > white rice, zucchini
soba noodles | base | egg noodles, rice noodles, wholemeal pasta > brown rice, zucchini
udon noodles | base | egg noodles, rice noodles, soba noodles > spaghetti, white rice
potatoes | base | sweet potato, pumpkin > white rice, cauliflower, canned butter beans
sweet potato | base | pumpkin, potatoes, carrots > brown rice, cauliflower
bread | base | wholemeal bread, multigrain bread, sourdough bread, rye bread, gluten free bread > pita bread, corn tortillas, corn thins
wholemeal bread | base | multigrain bread, rye bread, sourdough bread, gluten free bread > pita bread, corn tortillas, corn thins
bread rolls | base | wholemeal bread, pita bread, sourdough bread, gluten free bread > corn tortillas, cos lettuce
wraps | base | pita bread, corn tortillas, wholemeal bread, gluten free wraps > cos lettuce, white rice
corn tortillas | base | wholemeal wraps, pita bread > cos lettuce, white rice, corn thins
pita bread | base | wholemeal wraps, wholemeal bread, corn tortillas > cos lettuce, potatoes
oats | base | quick oats, weet-bix, quinoa > chia seeds, bananas
quick oats | base | rolled oats, weet-bix > quinoa, chia seeds
weet-bix | base | rolled oats, quick oats > wholemeal bread, quinoa
muesli | base | rolled oats, weet-bix > almonds, quinoa
granola | base | rolled oats, almonds > weet-bix, mixed nuts
rice cakes | base | corn thins, wholemeal bread > potatoes, rye bread
corn thins | base | rice cakes, wholemeal bread > rye bread, cucumber

milk | milk | full cream milk, low fat milk, lactose free milk, soy milk, oat milk, almond milk > coconut milk
soy milk | milk | low fat milk, oat milk, almond milk > light coconut milk
oat milk | milk | soy milk, low fat milk, almond milk > light coconut milk
almond milk | milk | soy milk, oat milk, low fat milk > light coconut milk
greek yoghurt | creamy | natural yoghurt, skyr, cottage cheese, coconut yoghurt, soy yoghurt > silken tofu, light sour cream
natural yoghurt | creamy | greek yoghurt, skyr, coconut yoghurt, soy yoghurt > silken tofu, cottage cheese
yoghurt | creamy | greek yoghurt, natural yoghurt, skyr, coconut yoghurt, soy yoghurt > silken tofu, cottage cheese
coconut yoghurt | creamy | soy yoghurt, greek yoghurt > silken tofu, avocado
sour cream | creamy | greek yoghurt, light sour cream, natural yoghurt > coconut yoghurt, silken tofu, avocado
cream | creamy | light cooking cream, evaporated milk, greek yoghurt > coconut milk, silken tofu, ricotta
cooking cream | creamy | light cooking cream, evaporated milk, greek yoghurt > coconut milk, silken tofu, ricotta
coconut milk | creamy | light coconut milk, evaporated milk, light cooking cream > cashew butter, greek yoghurt
coconut cream | creamy | coconut milk, light cooking cream, evaporated milk > cashew butter, greek yoghurt
mayonnaise | creamy | light mayonnaise, greek yoghurt > avocado, hummus
aioli | creamy | light mayonnaise, greek yoghurt > hummus, avocado
hummus | creamy | avocado, tahini > greek yoghurt, cottage cheese
butter | fat | margarine, olive oil, dairy free margarine > avocado, coconut oil
margarine | fat | butter, olive oil > avocado
ghee | fat | butter, canola oil, olive oil > coconut oil
tasty cheese | cheese | light tasty cheese, mozzarella, parmesan > feta, vegan cheese, hummus
cheese | cheese | tasty cheese, mozzarella, parmesan > feta, vegan cheese, hummus
cheddar cheese | cheese | tasty cheese, light tasty cheese, mozzarella > feta, vegan cheese, parmesan
parmesan | cheese | pecorino, tasty cheese > feta, nutritional yeast
mozzarella | cheese | bocconcini, tasty cheese > feta, ricotta, vegan cheese
bocconcini | cheese | mozzarella, feta > ricotta, avocado
feta | cheese | goat cheese, halloumi, ricotta > firm tofu, olives
goat cheese | cheese | feta, ricotta > cream cheese, avocado
ricotta | creamy | cottage cheese, greek yoghurt, cream cheese > silken tofu, avocado
cottage cheese | creamy | ricotta, greek yoghurt, skyr > silken tofu, hummus
cream cheese | creamy | light cream cheese, ricotta, cottage cheese > hummus, avocado

olive oil | fat | canola oil, avocado oil, sunflower oil > butter, sesame oil
canola oil | fat | olive oil, sunflower oil, avocado oil > butter
vegetable oil | fat | olive oil, canola oil, sunflower oil > butter
sunflower oil | fat | olive oil, canola oil > butter
avocado oil | fat | olive oil, canola oil > butter
coconut oil | fat | olive oil, canola oil > butter
sesame oil | fat | peanut oil, olive oil > tahini
peanut oil | fat | canola oil, sunflower oil, olive oil > sesame oil
peanut butter | rich | almond butter, cashew butter, sunflower seed butter, tahini > hummus, ricotta
almond butter | rich | peanut butter, cashew butter, sunflower seed butter > tahini, ricotta
cashew butter | rich | almond butter, peanut butter, sunflower seed butter > tahini, ricotta
tahini | rich | almond butter, peanut butter, cashew butter > greek yoghurt, sunflower seed butter
avocado | rich | hummus, olive oil > ricotta, eggs
almonds | crunch | walnuts, cashews, hazelnuts > pumpkin seeds, sunflower seeds, rolled oats
cashews | crunch | almonds, macadamias, peanuts > sunflower seeds, pumpkin seeds
walnuts | crunch | pecans, almonds, hazelnuts > pumpkin seeds, sunflower seeds
pecans | crunch | walnuts, almonds > pumpkin seeds, sunflower seeds
hazelnuts | crunch | almonds, walnuts > pumpkin seeds, sunflower seeds
pistachios | crunch | almonds, cashews > pumpkin seeds, sunflower seeds
macadamias | crunch | cashews, almonds > sunflower seeds, pumpkin seeds
pine nuts | crunch | almonds, cashews > sunflower seeds, pumpkin seeds
peanuts | crunch | cashews, almonds > sunflower seeds, pumpkin seeds
mixed nuts | crunch | almonds, walnuts, cashews > pumpkin seeds, sunflower seeds
pumpkin seeds | crunch | sunflower seeds, almonds > sesame seeds, cashews
sunflower seeds | crunch | pumpkin seeds, almonds > sesame seeds, walnuts
sesame seeds | crunch | sunflower seeds, pumpkin seeds > almonds
chia seeds | crunch | flaxseed, rolled oats > sesame seeds
flaxseed | crunch | chia seeds, rolled oats > sesame seeds
hemp seeds | crunch | chia seeds, pumpkin seeds > sesame seeds

baby spinach | leaf | silverbeet, kale, frozen spinach, rocket > cos lettuce, broccoli
spinach | leaf | silverbeet, kale, rocket > cos lettuce, broccoli
frozen spinach | leaf | baby spinach, silverbeet, kale > broccoli, frozen peas
silverbeet | leaf | baby spinach, kale, cabbage > broccoli
kale | leaf | silverbeet, baby spinach, cabbage > broccoli
rocket | leaf | baby spinach, mixed salad leaves > cos lettuce, basil
salad leaves | leaf | baby spinach, rocket, cos lettuce > cabbage, cucumber
lettuce | leaf | mixed salad leaves, baby spinach, cabbage > cucumber
cabbage | veg | wombok, kale, brussels sprouts > cos lettuce, broccoli
red cabbage | veg | cabbage, wombok > carrots, beetroot
bok choy | leaf | wombok, baby spinach, silverbeet > broccolini, cabbage
wombok | leaf | cabbage, bok choy > cos lettuce, baby spinach
broccoli | veg | broccolini, cauliflower, green beans > brussels sprouts, zucchini
broccolini | veg | broccoli, asparagus, green beans > zucchini
cauliflower | veg | broccoli, cabbage > potatoes, zucchini
brussels sprouts | veg | broccoli, cabbage > green beans, cauliflower
green beans | veg | broccolini, snow peas, asparagus > zucchini, frozen peas
snow peas | veg | sugar snap peas, green beans > frozen peas, capsicum
sugar snap peas | veg | snow peas, green beans > frozen peas, capsicum
asparagus | veg | green beans, broccolini > zucchini, snow peas
zucchini | veg | eggplant, green beans, capsicum > cucumber, mushrooms
eggplant | veg | zucchini, mushrooms > pumpkin, capsicum
mushrooms | veg | eggplant, zucchini > canned lentils, firm tofu
capsicum | veg | zucchini, carrots, cherry tomatoes > snow peas, corn kernels
carrots | veg | pumpkin, sweet potato, parsnip > capsicum, beetroot
parsnip | veg | carrots, sweet potato > potatoes
celery | veg | fennel, cucumber > carrots, capsicum
fennel | veg | celery, onion > cabbage
cucumber | veg | celery, zucchini > capsicum, cos lettuce
beetroot | veg | carrots, sweet potato > pumpkin, red cabbage
pumpkin | veg | sweet potato, carrots > potatoes, cauliflower
corn | veg | frozen peas, carrots > capsicum, edamame
peas | veg | edamame, green beans, corn kernels > broccoli, baby spinach
mixed vegetables | veg | frozen peas, broccoli, carrots > green beans, corn kernels
stir fry vegetables | veg | broccoli, capsicum, snow peas > cabbage, frozen mixed vegetables
coleslaw mix | veg | cabbage, carrots > cos lettuce, broccoli
bean sprouts | veg | cabbage, snow peas > capsicum, carrots
tomatoes | veg | cherry tomatoes, canned diced tomatoes, capsicum > cucumber, zucchini
cherry tomatoes | veg | tomatoes, capsicum > cucumber, sun dried tomatoes
sun dried tomatoes | veg | cherry tomatoes, tomatoes > capsicum, olives
olives | salty | capers, feta > sun dried tomatoes
capers | salty | olives, gherkins > lemon

banana | fruit | mango, pears, frozen mixed berries > dates, avocado
apples | fruit | pears, grapes, nectarines > oranges, frozen mixed berries
pears | fruit | apples, peaches > bananas, grapes
oranges | fruit | mandarins, grapefruit, kiwifruit > pineapple, strawberries
mandarins | fruit | oranges, grapes > kiwifruit, pineapple
kiwifruit | fruit | strawberries, oranges, pineapple > mango, grapes
strawberries | fruit | raspberries, blueberries, kiwifruit > frozen mixed berries, oranges
blueberries | fruit | frozen mixed berries, strawberries, raspberries > grapes, apples
raspberries | fruit | strawberries, blueberries, frozen mixed berries > plums, oranges
mixed berries | fruit | frozen blueberries, strawberries, raspberries > apples, plums
berries | fruit | strawberries, blueberries, frozen mixed berries > apples, kiwifruit
mango | fruit | peaches, nectarines, pineapple > bananas, papaya
peaches | fruit | nectarines, apricots, mango > plums, pears
nectarines | fruit | peaches, plums, apricots > mango, apples
plums | fruit | nectarines, apricots > grapes, strawberries
grapes | fruit | blueberries, apples > sultanas, plums
pineapple | fruit | mango, oranges > kiwifruit, peaches
watermelon | fruit | rockmelon, strawberries > cucumber, oranges
rockmelon | fruit | watermelon, mango > papaya, peaches
dates | sweet | sultanas, dried apricots > honey, bananas
sultanas | sweet | dates, dried cranberries, dried apricots > grapes, apples

lemon | sour | lime, white wine vinegar > oranges, apple cider vinegar
lime | sour | lemon, white wine vinegar > rice vinegar
lemon juice | sour | lime juice, white wine vinegar > apple cider vinegar
lime juice | sour | lemon juice, white wine vinegar > rice vinegar
vinegar | sour | apple cider vinegar, white wine vinegar, red wine vinegar > lemon juice
white wine vinegar | sour | apple cider vinegar, red wine vinegar, lemon juice > rice vinegar
red wine vinegar | sour | white wine vinegar, balsamic vinegar, apple cider vinegar > lemon juice
apple cider vinegar | sour | white wine vinegar, lemon juice > rice vinegar
rice vinegar | sour | apple cider vinegar, white wine vinegar > lime juice
balsamic vinegar | sour | red wine vinegar, apple cider vinegar > lemon juice
soy sauce | salty | tamari, salt reduced soy sauce, coconut aminos > fish sauce, miso paste, worcestershire sauce
tamari | salty | soy sauce, coconut aminos > fish sauce, miso paste
fish sauce | salty | soy sauce, tamari > miso paste, worcestershire sauce
oyster sauce | salty | hoisin sauce, soy sauce, tamari > miso paste, teriyaki sauce
hoisin sauce | salty | oyster sauce, teriyaki sauce > soy sauce, peanut butter
teriyaki sauce | salty | hoisin sauce, soy sauce, tamari > honey
worcestershire sauce | salty | soy sauce, tamari > balsamic vinegar, fish sauce
miso paste | salty | soy sauce, tamari > vegetable stock, fish sauce
gochujang | spice | sriracha, miso paste > chilli flakes, tomato paste
chicken stock | salty | vegetable stock, beef stock > miso paste, soy sauce
beef stock | salty | vegetable stock, chicken stock > miso paste, soy sauce
vegetable stock | salty | chicken stock, miso paste > soy sauce, canned diced tomatoes
stock | salty | vegetable stock, chicken stock > miso paste, soy sauce
honey | sweet | maple syrup, golden syrup, brown sugar > dates, bananas
maple syrup | sweet | honey, golden syrup, brown sugar > dates, bananas
sugar | sweet | honey, maple syrup, brown sugar > dates, bananas
brown sugar | sweet | honey, maple syrup, sugar > dates, bananas
golden syrup | sweet | honey, maple syrup > brown sugar
mirin | sweet | honey, rice vinegar > sugar, apple cider vinegar
mustard | sour | dijon mustard, wholegrain mustard > horseradish, white wine vinegar
dijon mustard | sour | wholegrain mustard, horseradish > white wine vinegar
wholegrain mustard | sour | dijon mustard > horseradish, white wine vinegar

onion | aroma | leek, shallots, spring onions > celery, garlic
red onion | aroma | brown onion, shallots, spring onions > leek, radishes
leek | aroma | onion, spring onions, shallots > celery, cabbage
spring onions | aroma | chives, shallots, red onion > leek
shallots | aroma | onion, red onion, spring onions > garlic, leek
garlic | aroma | garlic powder, shallots > onion, ginger
garlic powder | aroma | garlic > shallots
ginger | aroma | ground ginger, garlic > lemon
ground ginger | spice | ginger > ground coriander, turmeric
canned diced tomatoes | tomato | passata, tomatoes, cherry tomatoes > tomato paste, capsicum
passata | tomato | canned diced tomatoes, tomatoes > tomato paste
pasta sauce | tomato | passata, canned diced tomatoes > tomato paste
tomato paste | tomato | passata, canned diced tomatoes > sun dried tomatoes, tomato sauce
salsa | tomato | canned diced tomatoes, cherry tomatoes > passata
pesto | herb | basil, parsley > sun dried tomatoes, olives

basil | herb | oregano, parsley, mint > coriander, baby spinach
parsley | herb | coriander, chives, basil > rocket, mint
coriander | herb | parsley, mint, basil > spring onions
mint | herb | basil, parsley > coriander, dill
dill | herb | parsley, chives > fennel, mint
chives | herb | spring onions, parsley > dill
rosemary | herb | thyme, oregano > basil
thyme | herb | oregano, rosemary > parsley
oregano | herb | thyme, basil > parsley
dried basil | herb | dried oregano, dried thyme > basil
dried oregano | herb | dried basil, dried thyme > oregano
dried thyme | herb | dried oregano, rosemary > thyme
mixed herbs | herb | dried oregano, dried thyme > parsley, basil
italian herbs | herb | dried oregano, dried basil, dried thyme > parsley
cumin | spice | ground coriander, curry powder > smoked paprika, garam masala
ground coriander | spice | ground cumin, garam masala > curry powder
curry powder | spice | garam masala, ground cumin > turmeric, smoked paprika
garam masala | spice | curry powder, ground cumin > cinnamon, ground coriander
paprika | spice | smoked paprika, chilli powder > ground cumin
smoked paprika | spice | paprika, ground cumin > chilli powder
chilli powder | spice | cayenne pepper, chilli flakes, paprika > red chilli, sriracha
cayenne pepper | spice | chilli powder, chilli flakes > red chilli, sriracha
chilli flakes | spice | chilli powder, red chilli, cayenne pepper > sriracha, paprika
chilli | spice | chilli flakes, chilli powder, sriracha > black pepper, paprika
sriracha | spice | chilli flakes, red chilli > chilli powder, tomato sauce
black pepper | spice | cayenne pepper, chilli flakes > paprika
cinnamon | spice | nutmeg, ground ginger > garam masala
nutmeg | spice | cinnamon > ground ginger
turmeric | spice | curry powder, ground cumin > paprika
curry paste | spice | curry powder, garam masala > chilli flakes, ground cumin
taco seasoning | spice | ground cumin, smoked paprika, chilli powder > curry powder
za'atar | spice | dried thyme, dried oregano > ground cumin, sesame seeds
sumac | sour | lemon juice, lemon > white wine vinegar
five spice | spice | cinnamon, ground ginger > garam masala
lemongrass | aroma | lemon, ginger > lime
cocoa powder | sweet | dark chocolate > cinnamon
dark chocolate | sweet | cocoa powder, dates > almonds
chocolate | sweet | cocoa powder, dates > almonds
plain flour | thick | cornflour, chickpea flour, almond meal > rolled oats
flour | thick | cornflour, chickpea flour, almond meal > rolled oats
almond meal | thick | plain flour, chickpea flour > rolled oats
cornflour | thick | plain flour, chickpea flour > rolled oats
breadcrumbs | thick | cornflakes, rolled oats, almond meal > corn thins, parmesan
`;
// In these an egg isn't the protein: it holds the rest together
const BINDER = { dish: /\b(?:pancakes?|pikelets?|waffles?|fritters?|hot ?cakes?|meat ?balls?|patt(?:y|ies)|burgers?|rissoles?|muffins?|(?:banana|zucchini) bread|loaf|slice|cookies?|falafels?|crumbed|schnitzels?|croquettes?)\b/i, food: /\beggs?\b/i, does: 'What holds it together', by: 'use', near: ['chia seeds', 'flaxseed'], far: ['greek yoghurt', 'bananas'] };
// An egg is 50 g. Stirred into three times its weight in water, 12 g of ground seeds do the same.
const BINDER_USE = { eggs: 50, 'chia seeds': 12, flaxseed: 12, 'greek yoghurt': 60, bananas: 60 };

// food | what you get with it | how to cook with it, when that's different | how much does the job, for the roles that go by use
const FOODS = `
chicken breast | Lean and mild | Take it off the heat as soon as it's cooked through, or it dries out
chicken thigh | Juicy, with a bit more fat | It takes a few minutes longer than breast
chicken mince | Light and mild | Brown it well for more flavour
turkey breast | Lean and mild, like chicken | It dries out fast, so don't cook it longer than it needs
turkey mince | Lighter and milder than beef | Season it a little more
beef mince | Rich and meaty | Brown it well first, that's where the flavour is
rump steak | Meaty, with a firm bite | Sear it hot and quickly, then let it rest
porterhouse steak | Tender, with a rim of fat | Sear it hot and quickly, then let it rest
beef strips | Meaty and quick | Fry them in small batches on high heat
diced beef | Rich and tender once it's stewed | Simmer it for about two hours
lamb leg steak | Tender, with a stronger taste | Sear it hot and let it rest
diced lamb | Rich, with a stronger taste | Simmer it until it's tender, at least an hour and a half
lamb mince | Richer, with a stronger taste | Pour off some of the fat after browning
pork loin steak | Mild and a little sweet | Cook it through, but not longer than that
pork strips | Mild, tender and quick | Fry them on high heat for a few minutes
pork mince | Mild and a little fatty | Brown it well
kangaroo steak | Very lean, with a deep, gamey taste | Cook it quickly, it gets tough when it's overdone
kangaroo mince | Very lean, with a deeper taste | Use a little oil and don't overcook it
bacon | Smoky and salty | Fry it until crisp, and use less salt | 1
ham | Salty and mild, and leaner than bacon | It only has to warm through | 1
prosciutto | Salty and thin | It crisps in a minute, or add it at the end | 1
chorizo | Smoky and spicy, with more fat | Fry it first, and cook the rest in its fat | 1
smoked salmon | Salty, smoky and soft | Add it at the end, it isn't cooked again | 1
smoked tofu | Smoky and firm, without meat | Fry it until the edges are brown | 1
salmon fillets | Rich, with a soft flake | It's done when it flakes and is still moist
rainbow trout | Like salmon, a little lighter | The fillets are thin, so they cook faster
white fish fillets | Mild and light, it flakes easily | Turn it once and gently, it cooks in minutes
barramundi | Mild and firm | Start it skin side down
basa fillets | Very mild and soft | Pat it dry, or it steams instead of frying
hoki fillets | Mild and flaky | Turn it once and gently
snapper | Sweet and firm | Start it skin side down
canned tuna in springwater | Dry and savoury, ready to eat | Drain it and stir it in at the end
canned salmon | Soft and richer than tuna, ready to eat | Flake it in at the end
canned sardines | Strong and oily, ready to eat | Add something sour, and only warm them
prawns | Sweet and juicy | Add them last, they're done when they turn pink
scallops | Sweet and soft | Sear them for a minute or two on each side
squid | Mild and a little chewy | Fry it for a minute or two, no longer
eggs | Soft and rich | Cook them until the white is set
firm tofu | Soft and very mild, it takes on the sauce | Press it dry and fry it golden before the sauce goes in | 60
tempeh | Firm and nutty | Slice it thin and fry it until brown
canned chickpeas | Nutty and firm | Rinse them, and add them with the sauce
canned kidney beans | Soft and earthy | Rinse them, and add them with the sauce
canned black beans | Soft and earthy | Rinse them, and add them with the sauce
canned cannellini beans | Mild and creamy | Rinse them, and add them at the end
canned butter beans | Large, mild and creamy | Rinse them, and add them at the end
canned lentils | Earthy and soft | Rinse them, and add them with the sauce
brown lentils | Earthy, and they keep their shape | Simmer them for about 25 minutes
halloumi | Salty and chewy, it doesn't melt | Fry slices until golden, and leave out the salt | 1
portobello mushrooms | Meaty and juicy, with far less protein | Fry them whole, a few minutes on each side

basmati rice | Light, with long loose grains | It takes 10 to 12 minutes
jasmine rice | Soft and fragrant | It takes 10 to 12 minutes
white rice | Plain and soft | It takes about 12 minutes
brown rice | Nutty and chewy, with more fibre | It takes about 30 minutes and more water
cauliflower rice | Light and fresh, with far fewer calories | Fry it for 3 to 5 minutes, without water
quinoa | Light and nutty, with more protein | Rinse it first, it takes about 15 minutes
couscous | Light and fluffy | Pour boiling water over it and leave it for 5 minutes
pearl barley | Chewy and nutty | It takes about 40 minutes
buckwheat | Earthy and soft | It takes about 15 minutes
penne pasta | Plain and firm | Boil it until just tender
spaghetti | Plain and firm | Boil it until just tender
wholemeal pasta | Nutty and firm, with more fibre | It can take a minute longer
gluten free pasta | Much the same, a little softer | Stir it well, and don't overcook it
pulse pasta | Firm and earthy, with more protein and fibre | Don't overcook it, it goes soft fast
rice noodles | Soft and slippery, with little taste | They only need a few minutes in hot water
egg noodles | Springy and savoury | They take about 4 minutes
soba noodles | Nutty and firm | Boil them for 4 to 5 minutes and rinse them cold
potatoes | Mild and fluffy | Cut them small to have them done in 15 to 20 minutes
sweet potato | Sweeter and softer | It browns fast, so keep an eye on it
pumpkin | Sweet and soft, with fewer calories | It's done in 15 to 20 minutes
wholemeal bread | Soft, with a taste of grain |
multigrain bread | Soft, with seeds and grains |
sourdough bread | Chewy and a little sour | It toasts well
rye bread | Dense and dark |
gluten free bread | Lighter and a little drier | It's best toasted
wholemeal wraps | Thin and soft | Warm them for a few seconds
gluten free wraps | Thin and soft, they tear more easily | Warm them before you fold them
pita bread | Soft and a little chewy | Warm it, or toast it until crisp
corn tortillas | Corn flavour, a little firmer | Warm them before you fold them
cos lettuce | Crisp and fresh, with hardly any calories | Use the large leaves
rolled oats | Soft and nutty | Simmer them for about 5 minutes, or soak them overnight | 20
quick oats | Softer, and done faster | They're done in a minute or two
weet-bix | Soft once there's milk on it | It doesn't have to be cooked
corn thins | Light and crisp | Top them just before you eat | 15
rice cakes | Light and crisp | Top them just before you eat

full cream milk | Creamier |
low fat milk | Lighter |
lactose free milk | The same, a little sweeter |
soy milk | Creamy, with about as much protein as milk | Don't let it boil hard, it can split
oat milk | Mild and a little sweet, with less protein |
almond milk | Thin and nutty, with hardly any protein |
coconut milk | Rich, and it tastes of coconut | Stir it in at the end and simmer gently | 100
light coconut milk | Lighter, and it tastes of coconut | Simmer it gently | 110
greek yoghurt | Thick and tangy, with more protein | Take the pan off the heat first, or it splits | 100
natural yoghurt | Thinner and tangier | Take the pan off the heat first, or it splits | 100
skyr | Thick and tangy, with a lot of protein | Take the pan off the heat first, or it splits | 100
coconut yoghurt | Creamy, and it tastes of coconut | Take the pan off the heat first | 100
soy yoghurt | Mild and smooth, without dairy | Take the pan off the heat first | 100
light sour cream | Rich and a little sour | Stir it in off the heat | 100
silken tofu | Smooth and very mild | Blend it first | 100
light cooking cream | Mild and creamy, with less fat | It can simmer without splitting | 100
evaporated milk | Creamy and a little sweet, with less fat | Stir it in at the end | 100
cashew butter | Rich, nutty and a little sweet | Loosen it with warm water first | 40
light mayonnaise | The same taste, with less fat | | 20
avocado | Buttery and mild | Mash it with something sour, and don't cook it | 40
hummus | Nutty and savoury | | 30
ricotta | Mild, soft and a little grainy | | 100
cottage cheese | Mild and grainy, with a lot of protein | Blend it if you want it smooth | 100
cream cheese | Rich and smooth | Soften it first | 80
light cream cheese | Smooth, with less fat | Soften it first | 80
margarine | Mild, and it browns like butter |
dairy free margarine | Mild, without dairy |
butter | Rich, and it browns quickly | Keep the heat at medium
tasty cheese | Savoury, and it melts well | | 30
light tasty cheese | The same taste with less fat | It melts a little slower | 30
mozzarella | Mild and stretchy | | 35
bocconcini | Mild, soft and milky | Tear it over at the end | 40
parmesan | Salty and strong, so you need less | Grate it over at the end | 15
pecorino | Sharp and salty | Grate it over at the end | 13
feta | Salty and crumbly | Crumble it over at the end, and use less salt | 30
goat cheese | Tangy and creamy | Crumble it over at the end | 30
vegan cheese | Milder, and it melts less | | 30
nutritional yeast | Savoury and a little nutty, without dairy | Stir it in at the end | 8

olive oil | Fruity |
canola oil | Neutral |
avocado oil | Neutral, and fine on high heat |
sunflower oil | Neutral |
coconut oil | It tastes a little of coconut |
peanut oil | Mild and nutty, and fine on high heat |
sesame oil | Strong and nutty | Add it at the end, it burns easily
peanut butter | Nutty and rich | Loosen it with warm water | 20
almond butter | Milder and a little sweeter |
sunflower seed butter | Nutty taste without nuts |
tahini | Nutty and a little bitter | Loosen it with warm water | 20
almonds | Firm and mild | | 20
cashews | Soft and a little sweet |
walnuts | Soft, with a slight bitterness |
pecans | Buttery and sweet |
hazelnuts | Sweet and nutty | Toast them first
macadamias | Buttery and rich |
peanuts | Savoury and crunchy |
mixed nuts | A bit of everything |
pumpkin seeds | Nutty and crunchy, without nuts | Toast them in a dry pan
sunflower seeds | Light and crunchy, without nuts | Toast them in a dry pan
sesame seeds | Tiny and nutty | Toast them in a dry pan | 3
chia seeds | Small, and they thicken what they're in | Stir them in and leave them for 10 minutes
flaxseed | Nutty, and it thickens what it's in | Use it ground

baby spinach | Soft and mild | Stir it in for the last minute | 15
frozen spinach | Soft, and it only works cooked | Squeeze the water out
silverbeet | A little earthier than spinach | Cook the stalks a few minutes longer than the leaves
kale | Firmer and a little bitter | Take out the stalks and cook it a few minutes longer
rocket | Peppery and fresh | Add it at the end or eat it raw | 10
mixed salad leaves | Light and fresh | Don't cook them
cabbage | Crisp, and sweet once it's cooked | Slice it thin | 100
red cabbage | Crisp and colourful | Slice it thin
wombok | Soft and mild | It cooks in 2 minutes
bok choy | Juicy and mild | The stalks take a minute longer than the leaves
brussels sprouts | Nutty and firm | Halve them and roast or fry them until brown
broccoli | Firm and a little earthy | It takes 4 to 5 minutes
broccolini | Tender and a little sweet | It takes 3 to 4 minutes
cauliflower | Mild and firm | It takes a few minutes longer than broccoli
green beans | Crisp and fresh | They take 4 to 5 minutes
snow peas | Crisp and sweet | They only need a minute or two
sugar snap peas | Crisp and sweet | They only need a minute or two
asparagus | Tender and a little grassy | It takes 3 to 4 minutes
zucchini | Soft and mild, with a lot of water | Don't crowd the pan, or it goes soggy
eggplant | Soft and meaty | It soaks up oil, so brush it instead of pouring
mushrooms | Savoury and juicy | Fry them until their water is gone
capsicum | Sweet and crisp | | 150
carrots | Sweet and firm | Cut them small, they take longer
parsnip | Sweet and nutty | Cut it small
fennel | Crisp, with a taste of aniseed | Slice it thin | 15
celery | Crisp and salty | | 80
cucumber | Cool and crisp | Add it raw
beetroot | Earthy and sweet | It takes long to cook, so grate it or buy it cooked
corn kernels | Sweet and juicy |
frozen peas | Sweet and soft | They only need 2 minutes
edamame | Firm and nutty, with more protein | They take about 4 minutes
frozen mixed vegetables | Soft and mild | They only need a few minutes
cherry tomatoes | Sweet and juicy | They burst in a few minutes | 130
tomatoes | Fresh and juicy | Cook them a little longer, they have more water | 130
sun dried tomatoes | Strong, sweet and salty, so you need less | Chop them small | 40
radishes | Crisp and peppery | Add them raw | 30
olives | Salty and rich | Use less salt | 30
capers | Salty and sour, so you need less | Rinse them first | 10
gherkins | Sour and crisp | | 30

mango | Sweet and juicy |
bananas | Sweet and creamy | | 60
pears | Sweet and soft |
apples | Crisp and fresh | | 90
grapes | Sweet and juicy | | 90
nectarines | Sweet, with some acid |
peaches | Sweet and soft |
plums | Sweet and a little sour |
apricots | Sweet and a little sour |
oranges | Sweet, sour and juicy | | 60
mandarins | Sweet and juicy |
grapefruit | Sour and a little bitter |
kiwifruit | Fresh and a little sour |
pineapple | Sweet and sour |
strawberries | Sweet and fresh |
raspberries | Sweet and sour, and they break easily |
blueberries | Sweet and firm |
frozen mixed berries | Sweet and sour, and they give off juice | Let them thaw first
frozen blueberries | Sweet, and they colour the dish | Let them thaw first
papaya | Soft and mild |
rockmelon | Sweet and juicy |
watermelon | Light and very juicy |
dates | Very sweet, like caramel | Chop them small | 30
sultanas | Sweet and chewy | | 30
dried apricots | Sweet and a little sour | Chop them small | 30
dried cranberries | Sweet and sour | | 30

lime | Sharper, with a different scent | | 30
lemon | Sharp and fresh | | 30
lemon juice | Sharp and fresh | Add it at the end | 15
lime juice | Sharper, with a different scent | Add it at the end | 15
white wine vinegar | Sharp, without the fruit | Start with half and taste | 10
red wine vinegar | Sharp and a little fruity | Start with half and taste | 10
apple cider vinegar | Sharp and a little fruity | Start with half and taste | 10
rice vinegar | Milder and a little sweet | | 13
balsamic vinegar | Sweet and dark | It colours the dish | 12
soy sauce | Salty and savoury | Use less salt | 15
salt reduced soy sauce | The same with less salt | | 15
tamari | Like soy sauce, usually without wheat | Use less salt | 15
coconut aminos | Milder and sweeter, without soy | | 20
fish sauce | Very salty and strong, so you need less | Add it a little at a time | 8
oyster sauce | Thick, sweet and savoury | | 18
hoisin sauce | Thick, sweeter and spiced | | 18
teriyaki sauce | Sweet and salty | It burns fast, so add it late | 25
worcestershire sauce | Sour, salty and a little sweet | | 12
miso paste | Salty and savoury | Stir it in off the heat | 12
chicken stock | Savoury and light | | 250
beef stock | Darker and meatier | | 250
vegetable stock | Lighter and a little sweeter | | 250
honey | Sweet and floral | | 15
maple syrup | A little less sweet, with a taste of caramel | | 17
golden syrup | Sweet, with a taste of caramel | | 15
brown sugar | Sweet, with a taste of caramel | It has to dissolve | 12
sugar | Plain sweet | It has to dissolve | 12
dijon mustard | Sharp and smooth | | 5
wholegrain mustard | Milder, with seeds in it | | 7
horseradish | Hot and sharp | Start with half and taste | 4

leek | Milder and sweeter | Wash the sand out, and cook it slowly | 80
onion | Sweet once it's soft | Cook it slowly for 5 to 10 minutes | 80
brown onion | Sweet once it's soft | Cook it slowly for 5 to 10 minutes | 80
red onion | Milder, and good raw | | 80
shallots | Milder and a little sweet | They cook faster than onion | 60
spring onions | Fresh and mild | Add them at the end | 60
garlic | Strong and savoury | Fry it for no more than a minute | 10
garlic powder | Milder, without the bite | Mix it in with the spices | 2
ginger | Fresh and hot | Grate it | 10
ground ginger | Warmer and less fresh | Mix it in with the spices | 2
passata | Smooth and plain | | 100
canned diced tomatoes | Chunky and juicy | Simmer it 10 minutes longer | 110
tomato paste | Strong and thick, so you need less | Stir it into some water | 25
tomato sauce | Sweeter, with vinegar in it | Use less sugar and salt | 40

basil | Sweet and fresh | Add it at the end | 5
dried basil | Milder than fresh | Add it early | 1.5
parsley | Fresh and mild | Add it at the end | 6
coriander | Fresh, with a strong taste of its own | Add it at the end | 5
mint | Cool and fresh | Add it at the end | 4
dill | Fresh, with a hint of aniseed | Add it at the end | 4
chives | Fresh, with a mild taste of onion | Add them at the end | 4
rosemary | Strong and piney | Chop it small and add it early | 2
thyme | Earthy and mild | Add it early | 2
dried thyme | Earthy | Add it early | 0.7
oregano | Warm and a little bitter | Add it early | 2
dried oregano | Warm and strong | Add it early | 1
ground cumin | Warm and earthy | Fry it for half a minute first | 2
ground coriander | Milder, with a taste of citrus | Fry it for half a minute first | 2.5
curry powder | Warm and full, with more in it | Fry it for half a minute first | 4
garam masala | Warm and sweet | Add it near the end | 3
paprika | Mild and sweet | It burns fast | 2.5
smoked paprika | Mild and smoky | It burns fast | 2
chilli powder | Hot | Start with half and taste | 1.5
cayenne pepper | Very hot, so you need less | Start with half and taste | 0.5
chilli flakes | Hot, with some crunch | Start with half and taste | 1
red chilli | Hot and fresh | Take the seeds out to make it milder | 8
sriracha | Hot, sweet and garlicky | | 8
black pepper | Sharp, without the burn of chilli | | 1
cinnamon | Warm and sweet | | 1
nutmeg | Warm and strong, so you need less | | 0.4
turmeric | Earthy, and it colours the dish yellow | | 1.5
dark chocolate | Rich and sweet | Melt it in at the end | 20
cocoa powder | Bitter, without the fat or sugar | | 8
cornflour | Thickens clear and smooth, so you need less | Mix it with cold water first | 10
plain flour | Thickens or gives a crust | Cook it for a minute first | 20
chickpea flour | Nutty and a little earthy | | 20
almond meal | Nutty and soft, with fewer carbs | It browns fast | 30
cornflakes | Very crisp | Crush them first | 30
`;

// The same for foods that are only ever replaced
const USES = {
  yoghurt: 100, 'sour cream': 100, cream: 100, 'cooking cream': 100, 'coconut cream': 90, mayonnaise: 20, aioli: 20, cheese: 30, 'cheddar cheese': 30, vinegar: 10, mustard: 5, sumac: 2, stock: 250, mirin: 15,
  gochujang: 12, chilli: 8, cumin: 2, 'curry paste': 25, 'taco seasoning': 6, 'za\'atar': 3, 'five spice': 1, 'pasta sauce': 110, salsa: 100, pesto: 20, 'mixed herbs': 1, 'italian herbs': 1, lemongrass: 10, flour: 20, breadcrumbs: 30, chocolate: 20,
};

const lines = (text) => text.split('\n').map((line) => line.trim()).filter(Boolean).map((line) => line.split('|').map((part) => part.trim()));
const names = (text) => String(text || '').split(',').map((name) => name.trim()).filter(Boolean);

/** By food: { role, near: [names], far: [names] } */
const substitutes = new Map(lines(SWAPS).map(([food, role, list]) => { const [near, far] = list.split('>'); return [food, { role, near: names(near), far: names(far) }]; }));
/** By food: { like: what you get with it, how: how to cook with it, use: how much does the job } */
const described = new Map(lines(FOODS).map(([food, like, how, use]) => [food, { like, how: how || '', ...(use && { use: Number(use) }) }]));

/** How much of a food does its job, next to the others that do the same. */
const useOf = (food) => described.get(food)?.use ?? USES[food];

module.exports = { ROLES, BINDER, BINDER_USE, substitutes, described, useOf };
