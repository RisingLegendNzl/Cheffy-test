/**
 * utils/write-menu.js
 * ====================
 * Has an AI write the dishes a menu is chosen from, a few more than there's room for. The questions go out together, and each dish is used
 * as soon as it's there: its foods are looked up at the store while the next one is being written.
 *
 * What the AI writes is checked by code (utils/dishes.js). When it's too little, another model is asked, and when that doesn't help
 * either there are the house dishes (utils/house-dishes.js). So a plan never fails because of this.
 */

'use strict';

const { askAI } = require('./ask-ai');
const { menuParts, menuPrompt } = require('./plan-prompts');
const { dishesSoFar, tidyDish } = require('./dishes');
const { waitsFor } = require('./thinking');

const SECOND = 1000;
const FOR_THE_BACKUP = 25 * SECOND; // that it still has when the first model took too long
const ENOUGH = 0.6; // of the dishes that were asked for
const MOST_MARKED = 2; // dishes it says they asked for, when Cheffy can't find that in their words

/**
 * @param {object} ask
 * @param {object} ask.repeats - From menuSizeFor() in utils/budget.js, and spend: from adviceFor()
 * @param {{ said: string, isEarly: boolean, isMet: function }[]} ask.wishes - From wishesIn() in utils/wishes.js
 * @param {string} [ask.thinking] - How hard the first model thinks, from utils/thinking.js
 * @param {(dish: object) => void} [ask.onDish] - Hears of every dish that can be used, as soon as it's there
 * @returns {Promise<object[]>} The dishes, like tidyDish() in utils/dishes.js has them, with place: where each was among those of its meal
 */
async function writeMenu({ days, formData, limits, perMeal, ideas, repeats, spend = { advice: formData.costPriority, isTight: false }, wishes, models, thinking = 'instant', log, onDish }) {
  const dishes = new Map(), placeOf = {}, waits = waitsFor('menu', thinking), endsAt = Date.now() + waits.timeoutMs + FOR_THE_BACKUP, isSmall = spend.isTight || spend.advice === 'Extreme Budget';
  const add = (raw, types) => {
    const dish = tidyDish(raw, { types, limits, isSmall });
    if (dish.why) return dish;
    if (!dishes.has(dish.id)) {
      placeOf[dish.type] = (placeOf[dish.type] ?? -1) + 1;
      dishes.set(dish.id, { ...dish, place: placeOf[dish.type] });
      onDish?.(dishes.get(dish.id));
    }
    return dishes.get(dish.id);
  };
  const isFirst = (types) => types.includes('Breakfast') || types.includes('Snack'), questions = menuParts(repeats);
  await Promise.all(questions.map(async (types) => {
    const isEarly = isFirst(types), isMain = !isEarly, alike = questions.filter((other) => isFirst(other) === isEarly);
    const own = wishes.filter((wish) => wish.isEarly === isEarly).filter((_, i) => i % alike.length === alike.indexOf(types)); // each in one question
    const label = `Ideas for ${types.map((type) => type.toLowerCase()).join(' and ')}`;
    let leader = null, turnedDown = [];
    await askAI({
      models, thinking, label, log, task: 'menu', ...waits, endsAt,
      payload: menuPrompt({ types, days, thinking, formData, perMeal, spend, ideas, wishes: own.map(({ said }) => said), isElsewhere: own.length === 0 && wishes.length > 0 }),
      onText: (text, model) => { leader = leader || model; if (model === leader) dishesSoFar(text).forEach((raw) => add(raw, types)); }, // one at a time: every food takes a call to the store
      check: (reply) => {
        const read = (Array.isArray(reply?.dishes) ? reply.dishes : []).map((raw) => ({ raw, dish: add(raw, types) })), good = read.filter(({ dish }) => !dish.why).map(({ dish }) => dish);
        turnedDown = read.filter(({ dish }) => dish.why).map(({ raw, dish }) => `"${raw?.name}": ${dish.why}`);
        if (turnedDown.length > 0) log(`${label}: not used are ${turnedDown.join('; ')}`, 'INFO', 'MENU');
        const few = types.filter((type) => good.filter((dish) => dish.type === type).length < ENOUGH * repeats[type].ask), missed = own.filter(({ isMet }) => !good.some(isMet));
        if (few.length > 0) throw new Error(`too few for ${few.join(' and ').toLowerCase()}`);
        if (missed.length > 0 && isMain) throw new Error(`they asked for ${missed.map(({ said }) => said).join(', ')}, and there's no dish for that`);
      },
    }).catch((error) => log(`${label}: going on with what there is. ${error.message}`, 'WARN', 'LLM'));
  }));
  // What it marks as asked for counts when it's a dish Cheffy doesn't know the name of. One that marks everything has marked nothing.
  const marked = [...dishes.values()].filter((dish) => dish.asked && !wishes.some(({ isMet }) => isMet(dish)));
  if (marked.length > MOST_MARKED || !String(formData.cuisine || '').trim()) marked.forEach((dish) => { dish.asked = false; });
  return [...dishes.values()];
}

module.exports = { writeMenu };
