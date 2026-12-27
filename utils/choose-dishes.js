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
const OTHER_MEAL = 0.12;                // a lunch for dinner, or the other way around. Unless the meals are more unlike than that: see otherMeal
const AGAIN = [0.06, 0.3, 1], TOO_OFTEN = 4; // the same dish once more, for who likes to repeat, now and then, or hardly ever. And past the most they'd have it.
const DAY_IN_DAY_OUT = 25, A_FEW = 4;   // and every day of a short plan, when they wouldn't have it that often. A week on a small budget can need that.
const ONE_KIND_LESS = 0.45;             // for every dish fewer than there should be, of the breakfasts, say
const ALIKE = 0.5, SAME_FORM = 1, NEXT_DAY = 0.08; // another with the same main food that day, another pasta or stew, and the same dish the day after
const GREENS = 0.5;                     // no vegetables, or no fruit
const FOCUS = 10;                       // a day without what the focus of the menu asks for: that's what they chose it for
const NOT_ASKED = 100, TWICE_A_DAY = 25; // what they asked for isn't there, and the same dish twice on a day
const HAS_TO = 15;                      // dollars for a day that's off its targets, when it's only about the money: then the targets are all there is. Otherwise see budget.off.
// How far a day's dishes can be off by themselves, before the portions are set: [too little, too much]
const ROOM = { p: [0.05, 0.3], f: [0.25, 0.2], c: [0.14, 0.15], kcal: [0.04, 0.06] };
const VEG = 250, FRUIT = 150;           // grams a day at least, on any budget
const A_PLATE = { Snack: 400 }, A_FULL_PLATE = 850, TOO_MUCH = 3, A_MOUNTAIN = [0.25, 12], SWELLS = 2.4; // grams once it's cooked: past that it's a mountain. Rice and pasta take up water, and oats have their milk.
const [LEAST, MOST] = [0.4, 2.4];       // times what the dish is written for
const ROUNDS = 40, BETTER = 1e-6;
const KICKS = 5, LEAST_KICKS = 45;      // for every day, how many times it starts again from elsewhere, and in all
const MOST_KICKED = 4;                  // and in how many places the menu's another one then
const PROMISING = 2;                    // how far off the best a start can be, for looking further from there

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
  const total = (of) => all.reduce((sum, { key, grams }) => sum + of(foods.get(key)) * grams, 0), isDry = ({ per, role }, key) => role === 'carbs' && per.kcal > 3 && !/oat|flour|crumb/.test(key);
  return {
    amounts: all.map(({ key, grams }) => [key, grams]), kcal: total(({ per }) => per.kcal), p: total(({ per }) => per.p), f: total(({ per }) => per.f), c: total(({ per }) => per.c),
    veg: total(({ role }) => (role === 'veg' ? 1 : 0)), fruit: total(({ role }) => (role === 'fruit' ? 1 : 0)),
    cooked: all.reduce((sum, { key, grams }) => sum + grams * (isDry(foods.get(key), key) ? SWELLS : 1), 0),
  };
}

/**
 * @param {object} ask
 * @param {{ day: number, type: string }[]} ask.slots - The meals of all days
 * @param {object[]} ask.dishes - [{ id, type: the meal it's written for, parts: see sized(), harm: what's against it, 0 for nothing, place: in what
 *   the AI wrote, form: 'pasta', main: the key of its main protein, kin: the same for two that are hardly different, meets: numbers of the wishes
 *   it meets, focus: names of the groups it has, elsewhere: what's against a lunch for dinner or the other way around, when that's not otherMeal }]
 * @param {Map<string, { steps: object[], per: object, role: string }>} ask.foods - steps: from priceSteps() in utils/price-steps.js. One of no
 *   cost for what's at home. per: the kcal, p, f and c of a gram
 * @param {{ calories, protein, fat, carbs }} ask.targets - A day's
 * @param {(type: string) => number} ask.kcalFor - What a meal comes to
 * @param {{ aim: number, to: number, aDish: number, below: number, over: number, off: number }} ask.budget - In dollars. below: what a dollar counts
 *   under the aim, and over: past the end of the range. off: how many dollars past it a day is worth that would be 10% further off a target than
 *   the portions can put right. 20% is worth four times that.
 * @param {number} [ask.often] - 0 for who likes to repeat, 1 for now and then, 2 for hardly ever
 * @param {{ [type: string]: { most: number, kinds: number } }} ask.repeats - How many times a dish can be there, and how many different ones there should be
 * @param {number} [ask.wishes] - How many they have
 * @param {{ [group: string]: number }} [ask.focus] - On how many days there has to be something of each
 * @param {[string, number][]} [ask.always] - Foods that are bought anyway, with the least of it
 * @param {number} [ask.otherMeal] - What's against a lunch for dinner, more when one of them has to be simpler
 * @param {boolean} [ask.isCheapest] - Only for what it costs: as little as possible, whatever anyone thinks of it. keepsWishes: but with
 *   everything they asked for, and what the focus is about
 * @param {string[]} [ask.from] - The ids of a menu to start from, when only little has changed since that was chosen
 * @returns {{ menu: object[], amounts: Map<string, number>, cost: number, unmet: number[], lacks: string[], isOnTarget: boolean, score: number }|null} menu: a dish for every slot.
 *   score: what's against it in all, in dollars. unmet: wishes. lacks: groups of the focus that aren't there on enough days
 */
function chooseDishes({ slots, dishes, foods, targets, kcalFor, budget, often = 1, repeats, wishes = 0, focus = {}, always = [], otherMeal = OTHER_MEAL, isCheapest = false, keepsWishes = false, from = null }) {
  const isMain = (type) => type === 'Lunch' || type === 'Dinner', fits = (dish, type) => dish.type === type || (isMain(dish.type) && isMain(type));
  const options = slots.map(({ type }) => dishes.flatMap((dish, i) => (fits(dish, type) ? [i] : [])));
  if (options.some((list) => list.length === 0)) return null;

  // Everything by its number, since this goes through many thousands of menus
  const keys = [...foods.keys()], at = new Map(keys.map((key, k) => [key, k])), steps = keys.map((key) => foods.get(key).steps), least = new Float64Array(keys.length);
  for (const [key, amount] of always) if (at.has(key)) least[at.get(key)] = amount;
  const days = [...new Set(slots.map(({ day }) => day))], dayOf = slots.map(({ day }) => days.indexOf(day)), types = Object.keys(repeats), typeOf = slots.map(({ type }) => types.indexOf(type)), isMainAt = slots.map(({ type }) => isMain(type));
  const numbered = (names) => { const known = new Map(); return names.map((name) => (name ? known.get(name) ?? known.set(name, known.size).get(name) : -1)); };
  const kinOf = numbered(dishes.map(({ kin, id }) => kin || id)), mainOf = numbered(dishes.map(({ main }) => main)), formOf = numbered(dishes.map(({ form }) => form)), mostOf = [];
  dishes.forEach(({ type }, i) => { mostOf[kinOf[i]] = mostOf[kinOf[i]] ?? repeats[type]?.most ?? 1; });
  const groups = Object.keys(focus), needed = groups.map((group) => focus[group]), groupsOf = dishes.map((dish) => (dish.focus || []).map((group) => groups.indexOf(group)).filter((g) => g >= 0)), meetsOf = dishes.map(({ meets = [] }) => meets.filter((wish) => wish < wishes));
  const likeOf = dishes.map(({ harm = 0, place = 0 }) => harm + PLACE * place), near = slots.map((_, s) => slots.flatMap((__, t) => (t !== s && Math.abs(dayOf[t] - dayOf[s]) <= 1 ? [t] : [])));
  const sizes = new Map(), sizeOf = (i, type) => {
    const name = `${type} ${i}`;
    if (!sizes.has(name)) { const { amounts, kcal, p, f, c, veg, fruit, cooked } = sized(dishes[i].parts, foods, kcalFor(type)), plate = A_PLATE[type] || A_FULL_PLATE; sizes.set(name, { at: amounts.map(([key]) => at.get(key)), grams: amounts.map(([, grams]) => grams), totals: [kcal, p, f, c], veg, fruit, tooMuch: TOO_MUCH * Math.max(0, cooked / plate - 1) + A_MOUNTAIN[1] * Math.max(0, cooked / plate - 1 - A_MOUNTAIN[0]) }); }
    return sizes.get(name);
  };
  const sizeAt = slots.map(({ type }, s) => { const list = []; for (const i of options[s]) list[i] = sizeOf(i, type); return list; });

  // ── What a menu comes to ──
  const goals = [targets.calories, targets.protein, targets.fat, targets.carbs], room = [ROOM.kcal, ROOM.p, ROOM.f, ROOM.c], isTaste = !isCheapest, isAsked = !isCheapest || keepsWishes;
  const priceOf = (cost) => (isCheapest ? cost : budget.below * Math.min(cost, budget.aim) + clamp(cost - budget.aim, 0, Math.max(0, budget.to - budget.aim)) + budget.over * Math.max(0, cost - Math.max(budget.to, budget.aim)));
  const offCosts = isCheapest ? HAS_TO : budget.off * budget.over, costAt = (k, amount) => costOf(steps[k], Math.max(amount > 1e-6 ? amount : 0, least[k])); // what's left after rounding isn't a pack
  let menu, sums, costs, bill, totals, offs, groupDays, daysWith, met, times, kinds, kindsIn, veg, fruit, score;
  /** How far a day is off its targets, past what the portions can put right. more: another meal in it */
  const offOf = (d, more) => {
    let all = 0;
    for (let n = 0; n < 4; n += 1) {
      if (!(goals[n] > 0)) continue;
      const share = (totals[4 * d + n] + (more ? more[n] : 0)) / goals[n] - 1, off = 10 * Math.max(0, -share - room[n][0], share - room[n][1]);
      all += off * off;
    }
    return all;
  };
  const short = (amount, aDay) => Math.max(0, 1 - amount / (aDay * days.length));

  /** What it makes of the score to put a dish in a slot that's empty, in dollars. */
  const weigh = (s, i) => {
    const one = sizeAt[s][i], d = dayOf[s], kin = kinOf[i], t = typeOf[s];
    let more = 0, harm = 0;
    for (let n = 0; n < one.at.length; n += 1) more += costAt(one.at[n], sums[one.at[n]] + one.grams[n]) - costs[one.at[n]];
    if (isAsked) {
      for (const g of groupsOf[i]) if (groupDays[g][d] === 0 && daysWith[g] < needed[g]) harm -= FOCUS;
      for (const wish of meetsOf[i]) if (met[wish] === 0) harm -= NOT_ASKED;
    }
    for (const other of near[s]) if (dayOf[other] === d && menu[other] >= 0 && kinOf[menu[other]] === kin) harm += TWICE_A_DAY;
    if (isTaste) {
      harm += likeOf[i] + one.tooMuch + (dishes[i].type === slots[s].type ? 0 : dishes[i].elsewhere ?? otherMeal);
      // The same dish, or one that's hardly another
      if (times[kin] > 0) harm += AGAIN[often] + (times[kin] >= mostOf[kin] ? TOO_OFTEN : 0) + (days.length <= A_FEW && times[kin] >= Math.max(mostOf[kin], days.length - 1) ? DAY_IN_DAY_OUT : 0);
      if (kindsIn[t][kin] === 0 && kinds[t] < repeats[types[t]].kinds) harm -= ONE_KIND_LESS;
      for (const other of near[s]) {
        const j = menu[other];
        if (j < 0) continue;
        if (dayOf[other] !== d) { if (kinOf[j] === kin && isMainAt[s]) harm += NEXT_DAY; }
        else if (kinOf[j] !== kin && isMainAt[other] === isMainAt[s]) harm += (mainOf[i] >= 0 && mainOf[i] === mainOf[j] ? ALIKE : 0) + (formOf[i] >= 0 && formOf[i] === formOf[j] ? SAME_FORM : 0);
      }
      harm += GREENS * (short(veg + one.veg, VEG) - short(veg, VEG) + short(fruit + one.fruit, FRUIT) - short(fruit, FRUIT));
    }
    return priceOf(bill + more) - priceOf(bill) + budget.aDish * harm + offCosts * (offOf(d, one.totals) - offs[d]);
  };
  /** Counts a dish in or out. */
  const count = (s, i, by) => {
    const one = sizeAt[s][i], d = dayOf[s], kin = kinOf[i], t = typeOf[s];
    for (let n = 0; n < one.at.length; n += 1) { const k = one.at[n]; sums[k] += by * one.grams[n]; const cost = costAt(k, sums[k]); bill += cost - costs[k]; costs[k] = cost; }
    for (let n = 0; n < 4; n += 1) totals[4 * d + n] += by * one.totals[n];
    offs[d] = offOf(d);
    for (const g of groupsOf[i]) { groupDays[g][d] += by; if (groupDays[g][d] === (by > 0 ? 1 : 0)) daysWith[g] += by; }
    for (const wish of meetsOf[i]) met[wish] += by;
    times[kin] += by; kindsIn[t][kin] += by;
    if (kindsIn[t][kin] === (by > 0 ? 1 : 0)) kinds[t] += by;
    veg += by * one.veg; fruit += by * one.fruit;
  };
  const put = (s, i) => { score += weigh(s, i); menu[s] = i; count(s, i, 1); };
  const take = (s) => { const i = menu[s]; menu[s] = -1; count(s, i, -1); score -= weigh(s, i); return i; };
  /** Starts over with a menu, so nothing that was rounded adds up. */
  const load = (dishAt) => {
    const kin = Math.max(...kinOf) + 1;
    menu = slots.map(() => -1); sums = new Float64Array(keys.length); costs = Float64Array.from(keys, (_, k) => costAt(k, 0)); bill = costs.reduce((sum, cost) => sum + cost, 0);
    totals = new Float64Array(4 * days.length); offs = Float64Array.from(days, (_, d) => offOf(d)); groupDays = groups.map(() => new Int32Array(days.length)); daysWith = groups.map(() => 0); met = new Int32Array(wishes);
    times = new Int32Array(kin); kinds = types.map(() => 0); kindsIn = types.map(() => new Int32Array(kin)); veg = 0; fruit = 0;
    score = priceOf(bill) + offCosts * offs.reduce((sum, off) => sum + off, 0) + budget.aDish * ((isAsked ? FOCUS * needed.reduce((sum, count) => sum + count, 0) + NOT_ASKED * wishes : 0) + (isTaste ? ONE_KIND_LESS * types.reduce((sum, type) => sum + (slots.some((slot) => slot.type === type) ? repeats[type].kinds : 0), 0) + 2 * GREENS : 0));
    dishAt.forEach((i, s) => put(s, i));
  };

  // ── Looking for the best one ──
  /** The best dish for a slot with the others as they are. False when that's the one that's there. */
  const settle = (s, skip) => {
    const now = take(s);
    let best = -1, least = Infinity;
    for (const i of options[s]) { if (skip?.(i)) continue; const by = weigh(s, i); if (by < least - (i === now ? 0 : BETTER)) { best = i; least = by; } }
    put(s, best < 0 ? now : best);
    return best >= 0 && best !== now;
  };
  /** Does something to a few slots, and puts them back when that's no better. */
  const attempt = (change) => {
    const before = score, had = [...menu];
    change();
    if (score < before - BETTER) return true;
    had.forEach((i, s) => { if (menu[s] !== i) { count(s, menu[s], -1); menu[s] = i; count(s, i, 1); } });
    score = before;
    return false;
  };
  /** enough: how low the score has to be by the best dish for every slot, to go on from there */
  const improve = (enough = Infinity) => {
    for (let round = 0; round < ROUNDS; round += 1) {
      let moved = false;
      for (let s = 0; s < slots.length; s += 1) moved = settle(s) || moved;
      if (moved) continue;
      // A dish for another one wherever it is, and two that change places
      for (const i of new Set(menu)) {
        const there = menu.flatMap((one, s) => (one === i ? [s] : []));
        if (there.length > 1) for (const j of options[there[0]]) if (j !== i && menu[there[0]] === i) moved = attempt(() => { there.forEach(take); there.forEach((s) => put(s, j)); }) || moved;
      }
      if (score <= enough) for (let s = 0; s < slots.length; s += 1) for (let t = s + 1; t < slots.length; t += 1) {
        const [one, other] = [menu[s], menu[t]];
        if (one !== other && dayOf[s] !== dayOf[t] && sizeAt[s][other] && sizeAt[t][one]) moved = attempt(() => { take(s); take(t); put(s, other); put(t, one); }) || moved;
      }
      // Without a food at all: a pack that's only half used is only saved when every dish with it goes
      if (!moved) for (const key of new Set(menu.flatMap((i) => dishes[i].parts.map((part) => part.key)))) {
        const has = (i) => dishes[i].parts.some((part) => part.key === key), there = menu.flatMap((i, s) => (has(i) ? [s] : []));
        if (there.length > 1 && there.length <= slots.length / 2 && costs[at.get(key)] > 0 && there.every((s) => options[s].some((i) => !has(i)))) moved = attempt(() => there.forEach((s) => settle(s, has))) || moved;
      }
      if (!moved) break;
    }
  };
  // From what the AI had in mind, or the menu there was. Then again and again with a few other dishes in it, to see where that goes.
  const turns = new Map(), asWritten = slots.map(({ type }, s) => {
    const own = options[s].filter((i) => dishes[i].type === type), list = own.length > 0 ? own : options[s], { kinds: many } = repeats[type], turn = turns.get(type) || 0;
    turns.set(type, turn + 1);
    return [...list].sort((a, b) => likeOf[a] - likeOf[b])[turn % Math.min(list.length, Math.max(1, many))];
  });
  load(slots.map((_, s) => options[s].find((i) => dishes[i].id === from?.[s]) ?? asWritten[s]));
  improve();
  let best = { menu: [...menu], score }, seed = 1; // the same question always gets the same answer
  const below = (count) => { seed = (seed * 48271) % 2147483647; return seed % count; };
  for (let kick = 0; kick < Math.max(LEAST_KICKS, KICKS * days.length); kick += 1) {
    load(best.menu);
    const others = new Set(Array.from({ length: 2 + below(MOST_KICKED - 1) }, () => below(slots.length)));
    for (const s of others) { take(s); put(s, options[s][below(options[s].length)]); }
    for (let s = 0; s < slots.length; s += 1) if (!others.has(s)) settle(s);
    improve(best.score + PROMISING * budget.aDish);
    if (score < best.score - BETTER) best = { menu: [...menu], score };
  }
  load(best.menu);
  return {
    menu: best.menu.map((i) => dishes[i]), amounts: new Map(keys.map((key, k) => [key, Math.max(sums[k], least[k])]).filter(([, amount]) => amount > 1e-6)), cost: Math.round(bill * 100) / 100,
    unmet: [...met].flatMap((many, wish) => (many === 0 ? [wish] : [])), lacks: groups.filter((_, g) => daysWith[g] < needed[g]), isOnTarget: offs.reduce((sum, off) => sum + off, 0) < 0.5, score: best.score,
  };
}

module.exports = { chooseDishes, sized, isMainMeal: (type) => /^(?:lunch|dinner)/i.test(type) };
