// web/src/helpers/steps.js
// Reads a recipe's steps, so each can have a title, its times, the place in the kitchen where it happens and the foods that
// are in it. Nothing is made up: a title is the step's own verb and food ("Serve" for the last one), and every word of the step is still there to read.
import { nameOf } from './amounts.js';

/* ── Times ── */

const HALVES = { '½': 0.5, '¼': 0.25, '¾': 0.75 };
const NUMBER = String.raw`(?:\d+(?:\.\d+)?\s?[½¼¾]?|[½¼¾]|half an|an?|one|two|three|four|five|ten)`;
const UNIT = String.raw`(?:hours?|hrs?|minutes?|mins?|seconds?|secs?)\b`;
const TIME = new RegExp(String.raw`\b(${NUMBER})(?:\s*(?:–|-|to)\s*(${NUMBER}))?[\s-](${UNIT})(?:\s+(?:and\s+)?(${NUMBER})\s(minutes?|mins?)\b)?`, 'gi');
const WORDS = { 'half an': 0.5, a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, ten: 10 };
const sized = (text) => { const t = text.toLowerCase().trim(); return WORDS[t] ?? (parseFloat(t) || 0) + (HALVES[t.at(-1)] || 0); };
const lengthOf = (unit) => (/^h/i.test(unit) ? 3600 : /^m/i.test(unit) ? 60 : 1);
const LONGEST = 3 * 3600; // nobody stands by the phone for longer

/** "12 min", "1 hr 15 min", "30 sec" */
function inWords(seconds) {
  if (seconds < 60 || (seconds < 120 && seconds % 60)) return `${seconds} sec`;
  const hours = Math.floor(seconds / 3600), minutes = Math.round((seconds % 3600) / 60);
  return [hours && `${hours} hr`, minutes && `${minutes} min`].filter(Boolean).join(' ');
}

/** The times to wait for in a text: [{ text, at, label, seconds, upTo }]. "Every 10 minutes" and "5 minutes before" aren't. */
export function timesIn(text) {
  const found = [];
  for (const m of String(text).matchAll(TIME)) {
    const [whole, from, to, unit, more, moreUnit] = m, size = lengthOf(unit), start = sized(from) * size + (more ? sized(more) * lengthOf(moreUnit) : 0), end = to ? sized(to) * size : start;
    const before = text.slice(0, m.index), after = text.slice(m.index + whole.length);
    if (!start || start > LONGEST || /\b(every|each|few|first|the)\s+$/i.test(before) || /^\s+(ago|earlier|noodles?|rice|oats?|each time)\b/i.test(after) || (/^\s+before\b/i.test(after) && !/\bfor (?:another |about |a further )?$/i.test(before))) continue;
    const [low, unitName] = [sized(from), inWords(size).split(' ')[1]];
    found.push({ text: whole, at: m.index, seconds: Math.round(start), upTo: Math.round(end), label: to ? `${low}–${sized(to)} ${unitName}` : inWords(Math.round(start)) });
  }
  return found;
}

const AMOUNT = /\d+(?:\.\d+)?(?:\s*(?:–|-)\s*\d+(?:\.\d+)?)?\s?(?:g|kg|ml|l|°C|°F|cm|tbsp|tsp|cups?|hours?|hrs?|minutes?|mins?|seconds?|secs?)\b|\d+(?:\.\d+)?\s?°[CF]/gi;

/** A line in pieces, with what each is: a time to wait for, an amount, or just words. Together they're the whole line. */
export function marksIn(line) {
  const text = String(line), marks = timesIn(text).map(({ at, text: t }) => ({ at, text: t, is: 'time' }));
  for (const m of text.matchAll(AMOUNT)) if (!marks.some(({ at, text: t }) => m.index < at + t.length && at < m.index + m[0].length)) marks.push({ at: m.index, text: m[0], is: 'amount' });
  marks.sort((a, b) => a.at - b.at);
  const parts = [];
  let done = 0;
  for (const { at, text: t, is } of marks) {
    if (at > done) parts.push({ text: text.slice(done, at) });
    parts.push({ text: t, is });
    done = at + t.length;
  }
  if (done < text.length) parts.push({ text: text.slice(done) });
  return parts;
}

/* ── Sentences ── */

/** One line for each sentence. A dot in "0.5g" or "approx. 40g" isn't the end of one. */
function linesOf(text) {
  const lines = [''];
  for (const word of text.split(/\s+/)) {
    const last = lines[lines.length - 1];
    if (/[.!?]["”)]?$/.test(last) && !/\b(approx|e\.g|i\.e|min|sec|no|vs)\.$/i.test(last) && /^["“(]?[A-Z0-9]/.test(word)) lines.push(word);
    else lines[lines.length - 1] = last ? `${last} ${word}` : word;
  }
  return lines;
}
const capital = (text) => text.charAt(0).toUpperCase() + text.slice(1);

/* ── What's done, and where ── */

// The verbs a step is about: where they happen, and how much they say about it
const ACTIONS = [
  ['oven', 9, 'bake|roast|air-fry'], ['oven', 8, 'grill|broil'],
  ['hob', 9, 'stir-fry|pan-fry|deep-fry|simmer|fry|sear|sauté|saute|scramble|poach|blanch'], ['hob', 7, 'cook|boil|steam|brown|caramelise'], ['hob', 4, 'warm|melt|reduce|wilt'], ['hob', 1, 'heat'],
  ['toaster', 8, 'toast'], ['blender', 9, 'blend|blitz|puree'], ['fridge', 9, 'refrigerate|freeze'], ['fridge', 7, 'chill|marinate'],
  ['bowl', 5, 'mix|whisk|combine|mash|marinate'], ['bowl', 4, 'stir|toss|beat|fold|soak'],
  ['board', 5, 'shape|roll|assemble|stuff'], ['board', 4, 'chop|dice|slice|grate|mince|shred|cut'], ['board', 3, 'spread|crumble|peel|crush|trim|halve|quarter|tear|season|coat'], ['board', 1.5, 'drain|pat|crack'], ['board', 1, 'wash|rinse'],
  ['table', 3, 'serve|top|divide|arrange|spoon|scatter|drizzle|garnish|fluff|rest|plate'],
  ['there', 0.8, 'add|pour|place|put|return|sprinkle|lay|move|bring'], // wherever the step before was
];
const VERBS = new Map(ACTIONS.flatMap(([place, weight, words]) => words.split('|').map((word) => [word, { place, weight }])));
const ALL_VERBS = [...VERBS.keys()].sort((a, b) => b.length - a.length).join('|');
const WAITING = new RegExp(String.raw`\b(?:${[...VERBS].filter(([, { place }]) => place !== 'there').map(([verb]) => verb).sort((a, b) => b.length - a.length).join('|')}|leave|sit|stand|cool)\b`, 'gi'); // what a time can be for: "add the peas for 3 minutes" is still cooking
const HOW = 'finely|roughly|gently|lightly|thinly|coarsely|slowly|carefully|briefly|quickly|evenly|immediately|meanwhile,?|next,?|now|also|finally,?|just|generously';
const FIND = new RegExp(String.raw`(^|[.;:,!]\s+|\b(?:and|then|or|let it|let them)\s+|\bthen,\s+|\bin (?:an?|the) (?:[\w-]+ ){0,3}(?:bowl|pan|pot|saucepan|skillet|jug)\s+)((?:(?:${HOW})\s+)*)(${ALL_VERBS})(?=[\s,.;]|$)`, 'gi');
// "Eggs and toast" and "carrot and brown onion" have no verb in them
const FOLLOWS = /^\s+(?:the|a|an|your|each|both|half|any|some|it|them|everything|until|for|over|under|in|into|on|together|through|again|well|gently|undisturbed|uncovered|covered|occasionally|overnight|remaining|all|most|to|with|about)\b|^\s+\d/i;
const NOUNS_TOO = /^(?:toast|mince|slice|roast|grill|steam|mash|top|plate|spread|shred|blend|mix|roll|season|cut|brown|boil|rest|quarter|stir)$/i;

// Where something is said to be done, and what's only going on meanwhile or for later
const MEANWHILE = /\b(?:while|as) (?:the |it |they )?[\w\s-]{0,40}?\b(?:cooks?|cooking|simmers?|boils?|bakes?|roasts?|rests?|cools?|finish(?:es)?(?: cooking)?|sits?)\b,?/gi;
const ELSEWHERE = /\bwhile [^.,;]*/gi; // "let it rest while you finish the pasta"
const ASIDES = /(?:,?\s*(?:then|and)\s+)?\bwash(?:ing)? your hands\b[^.;]*|\bafter (?:handling|touching)\b[^.;]*|\btaste\b[^.]*|(?<=[;.]\s)if [^.;,]*(?:flat|flavou?r|taste|seem|stick|fancy|like)[^.;]*|\bif [^,.;]*,?|\bbefore serving\b/gi;
const POT = /\b(?:sauce ?pans?|pots?|stock ?pot|steamer)\b/i, PAN = /\b(?:pans?|skillet|wok|griddle)\b/i, HOB = /\b(?:sauce ?pans?|pots?|pans?|skillet|wok|griddle|stove|hob)\b/i;
const OVEN = /\b(?:oven|baking (?:tray|dish|sheet|paper)|ovenproof|roasting (?:tray|pan|tin)|air ?-?fryer)\b/i;
const OTHER_PAN = /\b(?:an?|another|clean|new|separate|second|large|small|medium|wide|non-?stick|dry|hot|empty)\s+(?:[\w-]+\s+){0,3}(?:sauce ?pan|pan|pot|skillet|wok)\b|\bwipe out the\b/i;
const EMPTIED = /\b(?:transfer|tip|remove|move|slide|set)\b[^.;]*\b(?:to|onto|on) (?:a|the) (?:plate|bowl|board)\b|\bset (?:it |them )?aside\b/i;

/* ── The foods in a step ── */

const LOOK = /^(?:fresh|raw|dry|dried|cooked|skinless|boneless|lean|extra|virgin|light|free|range|organic|low|reduced|fat|full|plain|natural|unsweetened|canned|tinned|frozen|baby|large|medium|small|wholemeal|whole|meal|wholegrain|white|ground|smoked|salted|unsalted|roasted|rolled|sliced|diced|chopped|grated|shredded|fillets?|breasts?|thighs?|legs?|mixed|greek|tasty|red|brown|green|black)$/;
const WRAPPED = /\b(?:quesadillas?|burritos?|toasties?|sandwich(?:es)?|parcels?)\b/i, WRAPS = /\b(?:bread|wraps?|tortillas?|pitas?|rolls?|buns?)\b/i;
const NOT_ALONE = /^(?:butter|powder|paste|flakes|sauce|juice|stock|milk|seeds?|oil|water|cheese|pepper|steak|mince)$/; // "sauce" could be any
const escaped = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const one = (word) => escaped(word.replace(/(?<=[^aeiou]o|sh|ch)es$|ies$|s$/, (end) => (end === 'ies' ? 'i' : ''))).replace(/i$/, '(?:y|ies)');
const word = (text) => (/(?:y\|ies\))$/.test(one(text)) ? one(text) : `${one(text)}(?:es|s)?`);

/** For each food of a meal, what finds it in a text: "lean beef mince" by "beef mince", "beef" or "mince". */
function findersFor(items) {
  const names = items.map((item) => nameOf(item).toLowerCase().replace(/\(.*?\)/g, ' ').replace(/[^\p{L}\s-]/gu, ' ').split(/\s+/).filter(Boolean));
  const plain = names.map((words) => { const core = words.filter((w) => !LOOK.test(w)); return core.length ? core : words; });
  const claimed = (w, i) => names.some((words, k) => k !== i && words.includes(w));
  return items.map((item, i) => {
    const ways = [names[i].map(word).join('[\\s-]+'), plain[i].map(word).join('[\\s-]+')], last = plain[i].at(-1), first = plain[i][0];
    if (last && !claimed(last, i) && (!NOT_ALONE.test(last) || (/^(?:mince|steak|cheese|oil|milk)$/.test(last)))) ways.push(word(last));
    if (first !== last && !claimed(first, i) && !/^(?:chilli|peanut|tomato|spring|sweet|bell)$/.test(first)) ways.push(word(first));
    return { item, pattern: new RegExp(`\\b(?:${[...new Set(ways)].join('|')})\\b`, 'i') };
  });
}

/** Whether a step uses only some of a food: "half the garlic", or "0.4g salt" of the 1g there is. */
function isPartly(text, { item, pattern }) {
  const food = pattern.source, all = Number(item.qty ?? item.qty_value);
  if (new RegExp(`\\b(?:half|third|quarter|some|most|remaining|rest|reserved|little|pinch)(?:\\s+(?!and\\b)[\\w-]+){0,4}?\\s+(?:salt and )?${food}`, 'i').test(text)) return true;
  const said = new RegExp(`(\\d+(?:\\.\\d+)?)\\s?(?:g|ml)(?:\\s+(?:of|the|dry|raw|[\\w-]+)){0,3}?\\s+${food}`, 'i').exec(text);
  return Boolean(said) && all > 0 && Number(said[1]) < 0.9 * all;
}

/* ── Titles ── */

const OBJECT_ENDS = /\s*(?:[.;:,(]|\d[\d\s–-]*(?:hours?|minutes?|seconds?)\b|\b(?:for|with|in|into|on|onto|until|over|under|to|from|at|by|through|together|occasionally|gently|well|undisturbed|uncovered|covered|while|as|so|about|then|off|if|using|across|along|directly|down|up|out|dry(?=\s+(?:with|using|and|then)\b|\s*[.,;]|\s*$)|evenly|finely|coarsely|roughly|thinly|once|often|constantly|before|after|between|around|lengthways|crossways|again|all|every)\b).*$/i;
const NOT_FOOD = /^(?:others?|other half|rest|heat|water|sides?|lid|ends?|stems?|segments?|peel|seeds|(?:low|medium|high)[\w\s-]*heat)$|\b(?:pan|pot|skillet|wok|saucepan|oven|grill|dish|tray)$/i;
const SMALL = String.raw`(?:[\w-]+\s+)?(?:salt|pepper|oil|water|sauce|stock|juice|paste|spices?|cumin|paprika|flakes|oregano|thyme|coriander)`; // what goes with something else
const LITTLE = new RegExp(`^${SMALL}$`, 'i'), AND_LITTLE = new RegExp(`\\s+and\\s+${SMALL}$`, 'i');
const AMOUNTS = /\b(?:about|around)?\s*\d+(?:\.\d+)?\s?(?:g|kg|ml|l|tbsp|tsp|cups?|x|cm)?\b/gi;
const EXTRAS = /\b(?:the|a|an|your|both|each|dry|remaining|listed|measured|reserved|rest of|half of|about|half|most of|most|all of|all|some|slices? of|its|one|two|three|cooked|little of|little|pinch of|piece of|cans? of|tins? of)\b/gi;
const PRONOUN = /^(?:it|them|everything|this|these|one|both|half of it|each side)?$/i;
const MOST = 34;

/** What a verb is done to: "the 170g dry wholemeal pasta in the boiling water" → "wholemeal pasta" */
function objectIn(rest) {
  // "The quesadilla and serve" ends at the next thing to do
  const next = new RegExp(String.raw`(?:^|\s+)(?:and|or)\s+(?:(?:${HOW})\s+)*(${ALL_VERBS}|set|leave|let|turn|bring|break|discard|keep|scrape|cover|use)\b`, 'i').exec(rest);
  const text = (next && (!NOUNS_TOO.test(next[1]) || FOLLOWS.test(rest.slice(next.index + next[0].length))) ? rest.slice(0, next.index) : rest).replace(/^\s+/, '').replace(OBJECT_ENDS, '');
  return text.replace(AMOUNTS, ' ').replace(EXTRAS, ' ').replace(/\s+/g, ' ').replace(/^(?:and|or|of)\s+|\s+(?:and|or|of)$/gi, '').replace(AND_LITTLE, '').trim();
}
const isThing = (object) => Boolean(object) && !PRONOUN.test(object) && !NOT_FOOD.test(object) && object.length <= 60;
const short = (verb, object) => {
  if (verb === 'Pat' && object.length < 24) return `Pat the ${object} dry`;
  const whole = `${verb} the ${object}`;
  if (whole.length <= MOST) return whole;
  const first = object.split(/\s+and\s+/)[0];
  return `${verb} the ${first}`.length <= MOST ? `${verb} the ${first}` : verb;
};

/** The things to do in a step, in order: [{ verb, place, weight, object, minutes, at }] */
function actionsIn(text) {
  const found = [];
  let thing = null; // what "it" and "them" are, and what's in the pan by the time it says "cook for 5 minutes"
  const marks = [];
  for (const m of text.matchAll(FIND)) {
    const verb = m[3].toLowerCase(), at = m.index + m[0].length, rest = text.slice(at);
    if (NOUNS_TOO.test(verb) && !FOLLOWS.test(rest) && !/^\s+[a-z]+(?:\s+[a-z]+)?\s+(?:until|for|in|on|over)\b/i.test(rest)) continue;
    if (verb === 'brown' && /^\s+(?:onions?|rice|sugar|bread|lentils?|basmati)\b/i.test(rest)) continue;
    marks.push({ at, verb, start: m.index, weight: VERBS.get(verb).weight });
  }
  marks.forEach(({ at, verb, weight }, i) => {
    const rest = text.slice(at), into = /^\s*in\s+(?=\S)/i.test(rest) && /^(?:stir|fold|mix|toss|whisk|pour|add)$/.test(verb) && !HOB.test(rest.slice(0, 40));
    let object = objectIn(rest.replace(into ? /^\s*in\s+/i : /^\s*together\s+/i, ' '));
    if (thing) object = object.replace(/^(?:it|them)(?= and \w)/i, thing); // "dice it and the onion"
    if (thing && /^(?:it|them|both)$/i.test(object)) object = thing;
    const upTo = marks.slice(i + 1).find((next) => next.weight >= 3)?.start ?? text.length;
    const sentence = /^[^.]*(?:\.\d[^.]*)*/.exec(text.slice(at, upTo))[0], minutes = timesIn(sentence).reduce((sum, { seconds }) => sum + seconds / 60, 0) + (/\bovernight\b/i.test(sentence) ? 480 : 0);
    found.push({ verb, into, ...VERBS.get(verb), object: isThing(object) ? object : null, before: object && !isThing(object) ? null : thing, minutes: weight >= 1 ? minutes : 0, at, sentence });
    if (isThing(object) && !(thing && LITTLE.test(object))) thing = object;
  });
  return found;
}

/** What a time in a step is for: "Simmer", "Rest". The last thing to do before it in its sentence. */
function waitedFor(text, at, place) {
  const told = text.slice(0, at), sentence = told.slice(Math.max(...['. ', '; ', '! '].map((end) => told.lastIndexOf(end) + 1)));
  const said = [...sentence.matchAll(WAITING)].filter(({ 0: verb, index }) => !NOUNS_TOO.test(verb) || FOLLOWS.test(sentence.slice(index + verb.length)) || !sentence.slice(index + verb.length).trim()).at(-1);
  return said ? capital(said[0].toLowerCase()) : place === 'hob' || place === 'oven' ? 'Cook' : 'Wait';
}
/** The times of a step to set a timer for: [{ what, label, seconds, upTo, text, at }] */
const timersIn = (body, place) => timesIn(body).map((time) => ({ ...time, what: waitedFor(body, time.at, place), ...(/^\s+(?:per|each|a|an?other|on each|on the (?:other|second)) side\b/i.test(body.slice(time.at + time.text.length)) && { label: `${time.label} a side` }) }));

const heatIn = (text) => {
  let heat = 0;
  for (const m of text.matchAll(/\b(low|medium)(?:\s*(?:-|to)\s*(low|high|medium))?\b(?:\s+heat)?|\bhigh heat\b|\bon high\b/gi)) heat = /^low/i.test(m[0]) || /low$/i.test(m[2] || '') ? 1 : /high/i.test(m[0]) ? 3 : 2;
  return heat;
};

/**
 * A meal's steps, ready to show: [{ text, part, title, lines, timers, place, vessel, heat, foods, needs }]
 * place: 'board', 'hob', 'oven', 'toaster', 'bowl', 'blender', 'fridge', 'table', or null when the step doesn't say
 * foods: the meal's items that are in the picture. A pan fills up from step to step.
 * needs: the ones that come in at this step, [{ item, isSplit }]. isSplit: not all of it goes in here
 */
export function readSteps(meal) {
  const steps = (meal?.instructions || []).map((step) => String(step ?? '').replace(/\s+/g, ' ').trim()).filter(Boolean);
  const items = (meal?.items?.length ? meal.items : meal?.ingredients || []).filter((item) => item && nameOf(item));
  const finders = findersFor(items), inIt = (text) => finders.filter(({ item, pattern }) => pattern.test(text) || (WRAPPED.test(text) && WRAPS.test(nameOf(item)))).map(({ item }) => item);
  let before = null, inside = [], lastMix = [];
  const said = steps.map((step) => { const told = step.replace(ELSEWHERE, ' '); return finders.map(({ pattern }) => pattern.test(told)); }), firstAt = items.map((_, k) => said.findIndex((one) => one[k]));

  return steps.map((step, i) => {
    const label = /^([A-Z][^.:;,]{2,38}):\s+(?=\S)/.exec(step), body = capital(label ? step.slice(label[0].length) : step), isPart = label && /^for\b/i.test(label[1]);
    const lines = linesOf(body), told = body.replace(MEANWHILE, ' ').replace(ASIDES, ' ').replace(/\s+/g, ' ').trim(), actions = actionsIn(told), isLast = i === steps.length - 1 && steps.length > 1;
    const worth = (a) => a.weight + Math.min(6, 1.6 * Math.log2(1 + a.minutes)) + (a.object ? 0.4 : 0);
    const cooks = actions.filter((a) => ['hob', 'oven', 'fridge'].includes(a.place) ? a.minutes >= 2 : a.place === 'blender');
    let main = actions.reduce((best, a) => (!best || worth(a) > worth(best) + 0.01 ? a : best), null);
    if (isLast && !cooks.length && (main || /\b(?:serve|taste|enjoy|eat)\b/i.test(step))) main = { at: 0, sentence: '', minutes: 0, verb: 'serve', place: 'table' };

    // Where it's done: stirring is in the pan when the step is about the pan
    let place = main?.place ?? null, vessel = null;
    const upToIt = main ? told.slice(0, main.at) : '', near = main ? `${upToIt} ${main.sentence}`.replace(/\b(?:take|remove) (?:the \w+|it) (?:off|from) the heat\b/gi, '') : '';
    if (place === 'toaster' && HOB.test(told)) place = 'hob';
    if ((place === 'bowl' || place === 'there') && !/\bbowl\b/i.test(told)) {
      const goesOn = before?.place === 'hob' && !isPart && (place === 'there' || /\b(?:in|into|through)\b/i.test(main.sentence.slice(0, 50)) || /\b(?:the (?:pan|pot|heat|mixture)|simmer|boil)\b/i.test(told) || main.minutes > 0);
      if (HOB.test(near) || goesOn) place = 'hob';
    }
    if (/\b(?:blender|food processor)\b/i.test(told) && !isLast) place = 'blender';
    if (place === 'there') place = /\bbowl\b/i.test(told) ? 'bowl' : 'board';
    if (place !== 'table' && place !== 'hob' && /\b(?:on|onto|in|into) (?:an? |the )?(?:[\w-]+ )?(?:baking tray|baking dish|ovenproof dish|oven tray|roasting tray)\b/i.test(told)) place = 'oven';
    if (place === 'hob') {
      vessel = before?.place === 'hob' && /\bthe (?:same )?(?:pan|pot)\b/i.test(near) && !OTHER_PAN.test(near) ? before.vessel : POT.test(near) ? 'pot' : PAN.test(near) ? 'pan' : before?.place === 'hob' && !/\bbring\b[^.]*\bwater\b/i.test(near) && !isPart ? before.vessel : /boil|simmer|steam|poach|blanch|water/i.test(near) ? 'pot' : 'pan';
      if (!before || before.place !== 'hob' || before.vessel !== vessel || OTHER_PAN.test(told) || isPart) inside = before?.vessel === vessel && !OTHER_PAN.test(told) && !isPart ? inside : [];
    }

    // What's in it. What's only washed for later isn't: "Wash the cucumber. Mix the mince with the cumin."
    const isWashing = (sentence) => /^\W*(?:meanwhile,?\s*)?(?:wash|rinse)\b/i.test(sentence) && !actionsIn(sentence).some(({ verb }) => !/^(?:wash|rinse|pat|drain)$/.test(verb));
    const inUse = place === 'board' || !main ? told : told.split(/(?<=[.;])\s+/).filter((sentence) => !isWashing(sentence)).join(' ');
    let foods = inIt(inUse);
    if (place === 'table') foods = items;
    else if (place === 'fridge') foods = items.filter((item) => foods.includes(item) || lastMix.includes(item));
    else if (place === 'hob' || place === 'oven') {
      if (place === 'oven' && before?.place !== 'oven') inside = [];
      const real = foods.some((item) => !/\b(?:oil|salt|pepper|spray|butter)\b/i.test(nameOf(item)));
      if (!real && !inside.length) foods = items.filter((item) => foods.includes(item) || lastMix.includes(item));
      inside = items.filter((item) => inside.includes(item) || foods.includes(item));
      foods = inside;
    }
    if (place === 'bowl' || place === 'board') lastMix = foods;
    if (place === 'hob' && EMPTIED.test(told)) inside = [];
    if (place === 'hob' && /\bdrain\b/i.test(told) && vessel === 'pot') inside = [];

    // The title
    const verb = main && capital(/^(?:put|place)$/.test(main.verb) ? 'add' : main.verb), about = isPart ? label[1].replace(/^for (?:the )?/i, '') : '', named = main && (main.object || (about && (!main.before || main.before.endsWith(about)) ? about : main.before)), until = main && /^\s*(until \w+)(?=[,.;]|\s+and\b)/i.exec(main.sentence)?.[1], many = main && (told.slice(0, main.at).match(/,/g) || []).length >= 2;
    let title = null;
    if (label && !isPart) title = label[1];
    else if (main?.verb === 'serve') title = 'Serve'; // the last thing to do, said or not
    else if (main && /\bovernight\b/i.test(main.sentence)) title = `${verb} overnight`;
    else if (main && !main.object && until && many) title = `${verb} ${until}`;
    else if (main) title = named ? short(main.into && main.object ? `${verb} in` : verb, named) : verb;

    let heat = place === 'hob' && main && !/\boff the heat\b/i.test(upToIt) ? heatIn(near) || (before?.place === 'hob' && before.vessel === vessel ? before.heat : 0) || 2 : 0;
    if (place === 'hob' && /^\W*(?:take|turn) (?:the \w+ )?off\b/i.test(told)) heat = 0;
    before = { place, vessel, heat };
    // What has to be at hand: the foods that come in here. Some of one can be for a later step, and then it's said there how much.
    const needs = items.flatMap((item, k) => (firstAt[k] === i ? [{ item, isSplit: steps.some((one, j) => j >= i && said[j][k] && isPartly(one, finders[k])) }] : []));
    // "While it cooks, heat the oil in a wide pan": the next step goes on in that one
    const later = main && lines.at(-1), other = later && !later.includes(main.sentence.slice(0, 24).trim()) && OTHER_PAN.exec(later);
    if (vessel === 'pot' && other && PAN.test(other[0]) && !POT.test(other[0])) { before = { place, vessel: 'pan', heat: heatIn(later) }; inside = inIt(later.replace(MEANWHILE, ' ')); foods = foods.filter((item) => !inside.includes(item)); }
    return { text: step, part: isPart ? label[1] : null, title, lines, timers: timersIn(body, place), place, vessel, heat, foods, needs };
  });
}
