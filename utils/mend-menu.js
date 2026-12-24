/**
 * utils/mend-menu.js
 * ===================
 * The menu once the shopping is done. What costs too much is left out, and some foods aren't there at all. A teriyaki salmon
 * without salmon isn't a dish anymore, so it makes room for a spare dish that can be made, or for one of another day.
 */

'use strict';

const MAKES_IT = new Set(['protein', 'carbs', 'flavour']);
/**
 * A dish isn't the same one without what it's about, which is the first food it needs, nor without its protein or its starch. And a
 * seasoning is only among what it needs when it's named after it: a red curry needs its paste.
 */
const makesIt = (role, at) => at === 0 || MAKES_IT.has(role);

const REPEATS = [3, 2]; // how many times a breakfast, and a lunch or a dinner, can be in a plan. A breakfast that may come back at all can do so once more when there's nothing else.
// What counts against a dish that could take another one's place
const AGAIN = 1;        // it's in the plan already, for every time that it is
const SAME_FOOD = 1.5;  // another meal that day has the same main food
const NEXT_DAY = 0.5;   // it's there the day before or after
const OTHER_MEAL = 0.2; // it's a lunch that becomes a dinner, or the other way round
const USED_UP = 1;      // its main food is for the dishes that have it already
const ASKED = -0.8;     // and in favour of one: they asked for its main food, and there's more of that
const NOTHING = { name: '', needs: [], taste: [] };

const MEALS = ['Breakfast', 'Lunch', 'Dinner', 'Snack']; // in the order a day's dishes are in. A second snack comes after those.
const kindAt = (at) => (at === 0 ? 'breakfast' : at <= 2 ? 'main' : 'snack');
const once = (names) => [...new Set(names.filter(Boolean))];

/**
 * @param {object} ask
 * @param {{ name: string, needs: string[], taste: string[] }[][]} ask.menu - Each day's dishes, from tidyWeek() in utils/week-list.js.
 *   needs: the foods on the list that a dish can't do without, what it's about first. Without any it's never spoiled.
 * @param {object[]} [ask.spares] - More dishes, the same way. meal: which one it was thought of for, one of MEALS. A lunch can also be a dinner.
 * @param {{ key: string, role: string, days: number[], asked?: boolean }[]} ask.listed - The list
 * @param {(name: string) => string|null} ask.nameFor - What a food on the list is in the shop: itself, what's there instead, or nothing
 * @param {number[]} [ask.most] - See REPEATS
 * @param {(name: string) => number} [ask.portionsOf] - For how many dishes there's enough of a food in the shop
 * @returns {{ menu: object[][], days: Map<string, number[]>, needed: Map<string, number[]>, changes: { day: number, from: string, to: string }[] }}
 *   menu: with the names of what's in the shop. A dish without a name is for the AI to think of. days: when each food is used now.
 *   needed: the days with a dish that's about it, twice when there are two.
 */
function mendMenu({ menu, spares = [], listed, nameFor, most: [breakfasts, mains] = REPEATS, portionsOf = () => Infinity }) {
  const roles = new Map(listed.map(({ key, role }) => [key, role])), asked = new Set(listed.filter((food) => food.asked).map(({ key }) => nameFor(key)));
  const look = (dish) => {
    const parts = dish.needs.map((need, at) => ({ name: nameFor(need), makesIt: makesIt(roles.get(need), at) }));
    return { made: { ...dish, needs: once(parts.map(({ name }) => name)), taste: once(dish.taste.map(nameFor)) }, isGone: parts.length > 0 && !parts[0].name, isWhole: parts.every((part) => part.name || !part.makesIt) || parts.some(({ name }) => asked.has(name)) }; // a dish they asked for stays, however it has to be made
  };
  const looked = menu.map((dishes) => dishes.map(look)), next = looked.map((dishes) => dishes.map(({ made, isWhole }) => (isWhole ? made : null)));

  const pool = new Map(); // by name: the dishes that can be made, and how many times each is in the plan
  next.forEach((dishes) => dishes.forEach((dish, at) => {
    if (dish?.needs.length > 0) pool.set(dish.name, { dish, kind: kindAt(at), at, uses: (pool.get(dish.name)?.uses || 0) + 1 });
  }));
  for (const { made: { meal, ...dish }, isWhole } of spares.map(look)) if (isWhole && !pool.has(dish.name)) pool.set(dish.name, { dish, kind: meal ? kindAt(MEALS.indexOf(meal)) : 'main', at: meal ? MEALS.indexOf(meal) : null, uses: 0 });

  const against = ({ dish, at: meant, uses }, d, at) => {
    const isOn = (day) => next[day]?.some((one) => one?.name === dish.name), others = next[d].filter(Boolean), [main] = dish.needs;
    const left = portionsOf(main) - next.flat().filter((one) => one?.needs.includes(main)).length;
    return uses * AGAIN + (others.some(({ needs }) => needs[0] === main) ? SAME_FOOD : 0) + (isOn(d - 1) || isOn(d + 1) ? NEXT_DAY : 0) + (meant !== null && meant !== at ? OTHER_MEAL : 0) + (left < 1 ? USED_UP : asked.has(main) ? ASKED : 0);
  };
  const changes = [];
  const often = (kind) => (kind === 'main' ? mains : breakfasts > 1 ? Infinity : 1);
  next.forEach((dishes, d) => dishes.forEach((dish, at) => {
    if (dish) return;
    const kind = kindAt(at), { made, isGone } = looked[d][at];
    // With its main food still there it can be made another way, so only a new dish is better than that
    const fine = [...pool.values()].filter((one) => one.kind === kind && one.uses < (isGone ? often(kind) : 1) && !next[d].some((other) => other?.name === one.dish.name));
    const [best] = fine.sort((a, b) => against(a, d, at) - against(b, d, at));
    if (best) best.uses += 1;
    next[d][at] = best ? best.dish : isGone ? NOTHING : made;
    if (best || isGone) changes.push({ day: d + 1, from: made.name, to: next[d][at].name });
  }));

  // Every food is used on the days the list says, except where the dish it was for is gone, and also where a dish needs it now
  const days = new Map(), partsOf = (dishes) => new Set(dishes.flatMap(({ needs, taste }) => [...needs, ...taste]));
  for (const { key, days: on } of listed) { const name = nameFor(key); if (name) days.set(name, new Set([...(days.get(name) || []), ...on])); }
  next.forEach((dishes, d) => {
    const now = partsOf(dishes), gone = partsOf(looked[d].filter(({ made }, at) => dishes[at].name !== made.name).map(({ made }) => made));
    for (const name of gone) if (!now.has(name)) days.get(name)?.delete(d + 1);
    for (const name of now) days.get(name)?.add(d + 1);
  });
  const role = new Map(listed.map((food) => [nameFor(food.key), food.role])), needed = new Map([...days.keys()].map((name) => [name, []]));
  next.forEach((dishes, d) => dishes.forEach(({ needs }) => needs.forEach((name, at) => { if (makesIt(role.get(name), at)) needed.get(name)?.push(d + 1); })));
  return { menu: next, days: new Map([...days].map(([name, on]) => [name, [...on].sort((a, b) => a - b)])), needed, changes };
}

module.exports = { mendMenu, makesIt, kindAt, MEALS };
