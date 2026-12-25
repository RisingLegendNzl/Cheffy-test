/**
 * utils/choose-dishes.js
 * =======================
 * Which dish goes where in a plan. There are more dishes than there's room for, each one whole: what the AI wrote for this menu, and the
 * house dishes. With what every food costs today, this finds the menu that's worth the most for the money, the way a good cook would:
 *
 *   What they asked for is always in it, whatever it costs.
 *   What counts is the bill for whole packs. A dish that uses up what's bought for another one hardly costs anything.
 *   When it gets dear, a cheaper dish takes a dear one's place, or one comes back on another day. No dish ever loses a part of itself.
 *   Each day can come to its calories, protein, fat and carbs, with enough vegetables and fruit.
 *   No dish twice on a day, and as few repeats as they like.
 *
 * All of that is weighed in dollars: a dish they'd like less costs something too.
 */

'use strict';

const { costOf } = require('./price-steps');

// What takes away from a menu, as a part of what a dish is worth (aDish in utils/budget.js)
const PLACE = 0.015;                    // for every place further down in what the AI wrote: its first idea is usually the best
const OTHER_MEAL = 0.12;                // a lunch for dinner, or the other way around
const AGAIN = [0.06, 0.3, 1], TOO_OFTEN = 1.5; // the same dish once more, for who likes to repeat, now and then, or hardly ever
const ONE_KIND_LESS = 0.45;             // for every dish fewer than there should be, of the breakfasts, say
const TWICE_A_DAY = 2.5, ALIKE = 0.28, NEXT_DAY = 0.08; // the same dish, another with the same main food or of the same kind, and the day after
const GREENS = 0.5;                     // no vegetables, or no fruit
const FOCUS = 3;                        // a day without what the focus of the menu asks for: that's what they chose it for
const NOT_ASKED = 100;                  // what they asked for isn't there
const OFF = 4;                          // dollars for a day that's 10% further off a target than the portions can put right, and four times that for 20%
// How far a day's dishes can be off by themselves, before the portions are set: [too little, too much]
const ROOM = { p: [0.08, 0.3], f: [0.25, 0.2], c: [0.14, 0.15], kcal: [0.04, 0.06] };
const VEG = 250, FRUIT = 150;           // grams a day at least, on any budget
const [LEAST, MOST] = [0.4, 2.4];       // times what the dish is written for
const HAS_TO = 8;                       // times that when it's only about the money: then the targets are all there is
const ROUNDS = 40, BETTER = 1e-6;

const clamp = (value, low, high) => Math.min(high, Math.max(low, value));

/**
 * A dish at the size of a meal: what goes in it, and what that comes to. Eggs, slices and bananas stay whole.
 * @param {{ key: string, grams: number, forTaste?: boolean, each?: number }[]} parts
 * @param {Map<string, object>} foods
 * @param {number} kcal - What the meal should come to
 */
function sized(parts, foods, kcal) {
  const energy = (list) => list.reduce((sum, { key, grams }) => sum + foods.get(key).per.kcal * grams, 0), size = clamp(kcal / (energy(parts) || 1), LEAST, MOST);
  const counted = parts.filter(({ each }) => each).map((part) => ({ ...part, grams: Math.max(1, Math.round(part.grams * size / part.each)) * part.each }));
  const tastes = parts.filter(({ each, forTaste }) => forTaste && !each).map((part) => ({ ...part, grams: part.grams * clamp(size, 0.7, 1.6) })), rest = parts.filter(({ each, forTaste }) => !each && !forTaste);
  const left = clamp((kcal - energy(counted) - energy(tastes)) / (energy(rest) || 1), LEAST, MOST), all = [...counted, ...tastes, ...rest.map((part) => ({ ...part, grams: part.grams * left }))];
  const total = (of) => all.reduce((sum, { key, grams }) => sum + of(foods.get(key)) * grams, 0);
  return {
    amounts: all.map(({ key, grams }) => [key, grams]), kcal: total(({ per }) => per.kcal), p: total(({ per }) => per.p), f: total(({ per }) => per.f), c: total(({ per }) => per.c),
    veg: total(({ role }) => (role === 'veg' ? 1 : 0)), fruit: total(({ role }) => (role === 'fruit' ? 1 : 0)),
  };
}

/**
 * @param {object} ask
 * @param {{ day: number, type: string }[]} ask.slots - The meals of all days
 * @param {object[]} ask.dishes - [{ id, type: the meal it's written for, parts: see sized(), harm: what's against it, 0 for nothing, place: in what
 *   the AI wrote, form: 'pasta', main: the key of its main protein, kin: the same for two that are hardly different, meets: numbers of the wishes
 *   it meets, focus: names of the groups it has }]
 * @param {Map<string, { steps: object[], per: object, role: string }>} ask.foods - steps: from priceSteps() in utils/price-steps.js. One of no
 *   cost for what's at home. per: the kcal, p, f and c of a gram
 * @param {{ calories, protein, fat, carbs }} ask.targets - A day's
 * @param {(type: string) => number} ask.kcalFor - What a meal comes to
 * @param {{ aim: number, to: number, aDish: number, below: number, over: number }} ask.budget - In dollars. below: what a dollar counts under the
 *   aim, and over: past the end of the range
 * @param {number} [ask.often] - 0 for who likes to repeat, 1 for now and then, 2 for hardly ever
 * @param {{ [type: string]: { most: number, kinds: number } }} ask.repeats - How many times a dish can be there, and how many different ones there should be
 * @param {number} [ask.wishes] - How many they have
 * @param {{ [group: string]: number }} [ask.focus] - On how many days there has to be something of each
 * @param {[string, number][]} [ask.always] - Foods that are bought anyway, with the least of it
 * @param {boolean} [ask.isCheapest] - Only for what it costs: as little as possible, whatever anyone thinks of it. keepsWishes: but with
 *   everything they asked for, and what the focus is about
 * @param {string[]} [ask.from] - The ids of a menu to start from, when only little has changed since that was chosen
 * @returns {{ menu: object[], amounts: Map<string, number>, cost: number, unmet: number[], isOnTarget: boolean }|null} menu: a dish for every slot. unmet: wishes
 */
function chooseDishes({ slots, dishes, foods, targets, kcalFor, budget, often = 1, repeats, wishes = 0, focus = {}, always = [], isCheapest = false, keepsWishes = false, from = null }) {
  const keys = [...foods.keys()], at = new Map(keys.map((key, i) => [key, i])), steps = keys.map((key) => foods.get(key).steps), days = [...new Set(slots.map(({ day }) => day))];
  const isMain = (type) => type === 'Lunch' || type === 'Dinner', fits = (dish, type) => dish.type === type || (isMain(dish.type) && isMain(type));
  const options = slots.map(({ type }) => dishes.flatMap((dish, i) => (fits(dish, type) ? [i] : [])));
  if (options.some((list) => list.length === 0)) return null;

  const sizes = new Map();
  const sizeOf = (i, type) => {
    const name = `${type} ${i}`;
    if (!sizes.has(name)) { const { amounts, ...rest } = sized(dishes[i].parts, foods, kcalFor(type)); sizes.set(name, { ...rest, at: Int32Array.from(amounts, ([key]) => at.get(key)), grams: Float64Array.from(amounts, ([, grams]) => grams) }); }
    return sizes.get(name);
  };
  const perSlot = slots.map(({ type }, s) => new Map(options[s].map((i) => [i, sizeOf(i, type)])));
  const dayOf = slots.map(({ day }) => days.indexOf(day)), kinOf = dishes.map(({ kin, id }) => kin || id), groups = Object.entries(focus), goal = { kcal: targets.calories, p: targets.protein, f: targets.fat, c: targets.carbs };
  const like = dishes.map(({ harm = 0, place = 0 }) => harm + PLACE * place), least = new Float64Array(keys.length), sums = new Float64Array(keys.length);
  for (const [key, amount] of always) if (at.has(key)) least[at.get(key)] = amount;

  /** The amounts of a menu, in sums, and what they cost. */
  const billOf = (menu) => {
    sums.fill(0);
    menu.forEach((i, s) => { const { at: which, grams } = perSlot[s].get(i); for (let k = 0; k < which.length; k += 1) sums[which[k]] += grams[k]; });
    let cost = 0;
    for (let k = 0; k < sums.length; k += 1) cost += costOf(steps[k], Math.max(sums[k], least[k]));
    return cost;
  };
  const priceOf = (cost) => budget.below * Math.min(cost, budget.aim) + clamp(cost - budget.aim, 0, Math.max(0, budget.to - budget.aim)) + budget.over * Math.max(0, cost - Math.max(budget.to, budget.aim));

  /** How far the days are off their targets, past what the portions can put right. */
  const offOf = (menu) => days.reduce((all, _, d) => {
    const total = { kcal: 0, p: 0, f: 0, c: 0 };
    menu.forEach((i, s) => { if (dayOf[s] === d) { const one = perSlot[s].get(i); for (const kind in total) total[kind] += one[kind]; } });
    for (const kind in total) {
      if (!(goal[kind] > 0)) continue;
      const share = total[kind] / goal[kind] - 1, [low, high] = ROOM[kind], off = Math.max(0, -share - low, share - high) * 10;
      all += off * off;
    }
    return all;
  }, 0);

  /** What they asked for and don't get. */
  const askedFor = (menu) => {
    let harm = 0;
    for (const [group, needed] of groups) harm += FOCUS * Math.max(0, needed - new Set(menu.flatMap((i, s) => (dishes[i].focus?.includes(group) ? [dayOf[s]] : []))).size);
    for (let wish = 0; wish < wishes; wish += 1) if (!menu.some((i) => dishes[i].meets?.includes(wish))) harm += NOT_ASKED;
    return harm;
  };
  const harmOf = (menu) => {
    let harm = askedFor(menu);
    if (isCheapest) return keepsWishes ? harm : 0;
    menu.forEach((i, s) => { harm += like[i] + (dishes[i].type === slots[s].type ? 0 : OTHER_MEAL); });
    // The same dish, or one that's hardly another
    const times = new Map(), byType = new Map();
    menu.forEach((i, s) => { const kin = kinOf[i], { type } = slots[s]; times.set(kin, (times.get(kin) || 0) + 1); byType.set(type, (byType.get(type) || new Set()).add(kin)); });
    menu.forEach((i, s) => {
      const kin = kinOf[i], first = menu.findIndex((other) => kinOf[other] === kin);
      if (first === s) { const count = times.get(kin), { most } = repeats[slots[s].type]; harm += AGAIN[often] * (count - 1) + TOO_OFTEN * Math.max(0, count - most); }
    });
    for (const [type, kinds] of byType) harm += ONE_KIND_LESS * Math.max(0, repeats[type].kinds - kinds.size);
    for (let s = 0; s < menu.length; s += 1) for (let t = s + 1; t < menu.length; t += 1) {
      const gap = dayOf[t] - dayOf[s];
      if (gap > 1) continue;
      const one = dishes[menu[s]], other = dishes[menu[t]], isSame = kinOf[menu[s]] === kinOf[menu[t]];
      if (gap === 1) { if (isSame && isMain(slots[s].type)) harm += NEXT_DAY; continue; }
      if (isSame) harm += TWICE_A_DAY;
      else if (isMain(slots[s].type) === isMain(slots[t].type)) harm += ALIKE * ((one.main && one.main === other.main ? 1 : 0) + (one.form && one.form === other.form ? 1 : 0));
    }
    let veg = 0, fruit = 0;
    menu.forEach((i, s) => { const one = perSlot[s].get(i); veg += one.veg; fruit += one.fruit; });
    harm += GREENS * (Math.max(0, 1 - veg / (VEG * days.length)) + Math.max(0, 1 - fruit / (FRUIT * days.length)));
    return harm;
  };
  const scoreOf = (menu) => priceOf(billOf(menu)) + budget.aDish * harmOf(menu) + OFF * (isCheapest ? HAS_TO : 1) * offOf(menu);

  // ── Looking for the best menu ──
  /** The best dish for a slot with the others as they are. */
  const bestFor = (menu, s, now, skip) => {
    let best = null;
    for (const i of options[s]) {
      if (i === menu[s] || skip?.(i)) continue;
      const next = menu.with(s, i), score = scoreOf(next);
      if (score < (best?.score ?? now) - BETTER) best = { menu: next, score };
    }
    return best;
  };
  const improve = (start) => {
    let state = { menu: start, score: scoreOf(start) };
    const take = (next) => { if (next && next.score < state.score - BETTER) { state = next; return true; } return false; };
    for (let round = 0; round < ROUNDS; round += 1) {
      let moved = false;
      for (let s = 0; s < slots.length; s += 1) moved = take(bestFor(state.menu, s, state.score)) || moved;
      // A dish for another one wherever it is, and two that change places
      for (const i of new Set(state.menu)) for (const j of new Set(options[state.menu.indexOf(i)])) {
        if (i === j || !state.menu.includes(i)) continue;
        const next = state.menu.map((one, s) => (one === i && perSlot[s].has(j) ? j : one));
        moved = take({ menu: next, score: scoreOf(next) }) || moved;
      }
      for (let s = 0; s < slots.length; s += 1) for (let t = s + 1; t < slots.length; t += 1) {
        const [one, other] = [state.menu[s], state.menu[t]];
        if (one === other || dayOf[s] === dayOf[t] || !perSlot[s].has(other) || !perSlot[t].has(one)) continue;
        const next = state.menu.with(s, other).with(t, one);
        moved = take({ menu: next, score: scoreOf(next) }) || moved;
      }
      // Without a food at all: a pack that's only half used is only saved when every dish with it goes
      if (!moved) for (const key of new Set(state.menu.flatMap((i) => dishes[i].parts.map((part) => part.key)))) {
        const has = (i) => dishes[i].parts.some((part) => part.key === key), left = state.menu.flatMap((i, s) => (has(i) ? [s] : []));
        if (left.length > slots.length / 2) continue;
        let next = { menu: state.menu, score: Infinity };
        for (const s of left) next = bestFor(next.menu, s, Infinity, has) || next;
        moved = (next.menu !== state.menu && take(next)) || moved;
      }
      if (!moved) break;
    }
    return state;
  };
  // From what the AI had in mind, and from each slot's best by itself
  const turns = new Map(), asWritten = slots.map(({ type }, s) => {
    const own = options[s].filter((i) => dishes[i].type === type), list = own.length > 0 ? own : options[s], { kinds } = repeats[type], turn = turns.get(type) || 0;
    turns.set(type, turn + 1);
    return [...list].sort((a, b) => like[a] - like[b])[turn % Math.min(list.length, Math.max(1, kinds))];
  });
  const before = from?.map((id, s) => options[s].find((i) => dishes[i].id === id) ?? asWritten[s]), greedy = [...asWritten];
  if (!before) for (let s = 0; s < slots.length; s += 1) greedy.splice(0, greedy.length, ...(bestFor(greedy, s, Infinity)?.menu || greedy));
  const [best] = (before ? [before] : [asWritten, greedy]).map(improve).sort((a, b) => a.score - b.score), cost = billOf(best.menu);
  return {
    menu: best.menu.map((i) => dishes[i]), amounts: new Map(keys.map((key, k) => [key, Math.max(sums[k], least[k])]).filter(([, amount]) => amount > 0)), cost: Math.round(cost * 100) / 100,
    unmet: Array.from({ length: wishes }, (_, i) => i).filter((wish) => !best.menu.some((i) => dishes[i].meets?.includes(wish))), isOnTarget: offOf(best.menu) < 0.5,
  };
}

module.exports = { chooseDishes, sized, isMainMeal: (type) => /^(?:lunch|dinner)/i.test(type) };
