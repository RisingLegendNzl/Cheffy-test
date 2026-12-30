// web/src/prep/dishes.js
// The picture of a meal: the dish it is, made with its own ingredients. "Avocado Egg Sourdough" is two slices of
// sourdough with avocado, egg and tomato on them. Drawn on the spot from the plan, so it costs nothing and never waits.
import { ART, at, circ, darker, dice, lighter, line, mix, oval, path, rect } from './dishArt.js';
import { readMeal } from './dishKind.js';

const n = (v) => Math.round(v * 10) / 10;
const CX = 60, CY = 45, TAU = Math.PI * 2;

/* ── Putting food down ── */

const turnOf = (r, food) => { const most = food.turn ?? 180; return (r() * 2 - 1) * most; };
const put = (r, food, x, y, i = 0, scale = 1) => at(x, y, turnOf(r, food), scale, food.draw(r, i));
const isEgg = (f) => ['eggs', 'half-egg', 'curds', 'egg-white'].includes(f.key);
/** Made with the whites alone, so it stays white. */
const onlyWhites = (foods) => foods.some((f) => f.key === 'egg-white') && !foods.some((f) => isEgg(f) && f.key !== 'egg-white');
const pieceFoods = (foods) => foods.filter((f) => f.draw && !f.is);
const inCircle = (cx, cy, radius) => ({ x: cx - radius, y: cy - radius, w: radius * 2, h: radius * 2, holds: (x, y, room) => Math.hypot(x - cx, y - cy) <= radius - room });
const inOval = (cx, cy, rx, ry) => ({ x: cx - rx, y: cy - ry, w: rx * 2, h: ry * 2, holds: (x, y, room) => ((x - cx) / (rx - room)) ** 2 + ((y - cy) / (ry - room)) ** 2 <= 1 });
const inBox = (x0, y0, w, h) => ({ x: x0, y: y0, w, h, holds: (x, y, room) => x >= x0 + room && x <= x0 + w - room && y >= y0 + room && y <= y0 + h - room });

/** Who's next, so every food gets its turn and the heavier ones get more of them. */
function takeTurns(foods) {
  const share = foods.map((f) => 1 + Math.min(1.4, Math.sqrt(Math.max(f.grams, 10) / 110)) * (f.r < 4.5 ? 2 : 1)), had = foods.map(() => 0);
  return () => {
    let best = -1;
    foods.forEach((f, i) => { if (!(had[i] >= f.most) && (best < 0 || had[i] / share[i] < had[best] / share[best])) best = i; });
    if (best >= 0) had[best] += 1;
    return best;
  };
}

/** Foods mixed through each other. `gap` below 1 lets them overlap. */
function scatter(r, foods, zone, { gap = 0.86, max = 60, scale = 1, inset = 0.55, placed = [] } = {}) {
  if (!foods.length) return '';
  const next = takeTurns(foods);
  let out = '', missed = 0;
  for (let i = 0; i < max && missed < 9; i++) {
    const food = foods[next()];
    if (!food) break;
    const room = food.r * scale;
    let spot = null;
    for (let t = 0; t < 34 && !spot; t++) {
      const x = zone.x + r() * zone.w, y = zone.y + r() * zone.h;
      if (zone.holds(x, y, room * inset) && placed.every((p) => Math.hypot(p.x - x, p.y - y) >= (p.room + room) * gap)) spot = { x, y, room };
    }
    if (!spot) { missed += 1; continue; }
    placed.push(spot);
    out += put(r, food, spot.x, spot.y, i, scale);
  }
  return out;
}

/** One food heaped in its own part of a round dish, between two angles. */
function section(r, food, cx, cy, radius, from, to, scale = 1) {
  const zone = inCircle(cx, cy, radius), placed = [];
  const middle = (from + to) / 2, half = (to - from) / 2;
  const holds = (x, y, room) => {
    if (!zone.holds(x, y, room)) return false;
    const away = Math.hypot(x - cx, y - cy);
    let off = Math.abs(Math.atan2(y - cy, x - cx) - middle) % TAU;
    if (off > Math.PI) off = TAU - off;
    return half >= Math.PI || (off < half && Math.sin(Math.min(half - off, Math.PI / 2)) * away >= room * 0.62);
  };
  return scatter(r, [food], { ...zone, holds }, { gap: 0.68, max: 40, scale, placed });
}

/** Foods side by side round a bowl, leaving `open` of the circle for what's underneath. */
function sections(r, foods, cx, cy, radius, { open = 0.16, start = -Math.PI * 0.75, scale = 1 } = {}) {
  const share = foods.map((f) => Math.sqrt(Math.min(Math.max(f.grams, 45), 180))), all = share.reduce((a, b) => a + b, 0);
  let angle = start + open * Math.PI, out = '';
  foods.forEach((food, i) => {
    const wide = (share[i] / all) * TAU * (1 - open);
    out += section(r, food, cx, cy, radius, angle, angle + wide, scale);
    angle += wide;
  });
  return out;
}

/** Seeds, spices, herbs and nuts over the top. */
function sprinkle(r, foods, zone, scale = 1) {
  return foods.filter((f) => f.is === 'dust').map((food) => {
    const max = food.fine ? (food.faint ? 7 : 26) : food.big ? 7 : food.key === 'lemon' || food.key === 'lime' ? 1 : 6;
    return scatter(r, [food], zone, { gap: 1.05, max, scale, inset: 1 });
  }).join('');
}

/** Honey, sweet chilli and other sauces, poured back and forth. */
function drizzle(foods, cx, cy, wide, tall, turn = -18) {
  return foods.filter((f) => f.is === 'drizzle').slice(0, 2).map((food, k) => {
    const rows = 4, step = (tall * 2) / rows;
    let d = `M${n(-wide * 0.7)} ${n(-tall)}`;
    for (let i = 0; i < rows; i++) { const side = i % 2 ? -1 : 1, y = -tall + step * i, reach = wide * (i === 0 || i === rows - 1 ? 0.75 : 1); d += `C${n(side * reach * 0.4)} ${n(y - step * 0.3)} ${n(side * reach * 1.15)} ${n(y)} ${n(side * reach * 0.85)} ${n(y + step * 0.6)}`; }
    return at(cx, cy, turn + k * 70, 1, line(d, food.c[1], 2.7, 'stroke-opacity=".55"') + line(d, food.c[0], 1.9) + line(d, '#ffffff', 0.5, 'stroke-opacity=".5"'));
  }).join('');
}

/** The colour liquids and soft foods give together. */
function blend(foods, start = []) {
  const parts = [...start];
  for (const f of foods) if (f.tint) parts.push([f.tint[0], f.tint[1] * Math.max(f.grams, 4)]);
  return parts.length ? mix(parts) : null;
}

const swirl = (cx, cy, size, colour, width = 1.4, opacity = 0.7) => line(`M${n(cx - size)} ${n(cy + size * 0.1)}C${n(cx - size)} ${n(cy - size)} ${n(cx + size * 0.8)} ${n(cy - size * 0.9)} ${n(cx + size * 0.7)} ${n(cy)}C${n(cx + size * 0.65)} ${n(cy + size * 0.6)} ${n(cx - size * 0.45)} ${n(cy + size * 0.5)} ${n(cx - size * 0.35)} ${n(cy)}`, colour, width, `stroke-opacity="${opacity}"`);

/* ── Rice, noodles and pasta ── */

const clip = (id, shape, inner) => `<clipPath id="${id}">${shape}</clipPath><g clip-path="url(#${id})">${inner}</g>`;

function grains(r, food, zone, tint) {
  const colours = tint ? food.grain.map((c) => mix([[c, 1 - tint[1]], [tint[0], tint[1]]])) : food.grain, bed = tint ? mix([[food.bed, 1 - tint[1]], [darker(tint[0], 0.15), tint[1]]]) : food.bed;
  const lines = colours.map(() => ''), step = food.round ? 3 : 3.5;
  let k = 0;
  for (let y = zone.y; y < zone.y + zone.h; y += step) for (let x = zone.x; x < zone.x + zone.w; x += step) {
    const px = x + r() * step, py = y + r() * step;
    if (!zone.holds(px, py, 0.6)) continue;
    const a = r() * Math.PI, l = food.round ? 0.05 : 1.5;
    lines[k++ % colours.length] += `M${n(px - Math.cos(a) * l)} ${n(py - Math.sin(a) * l)}L${n(px + Math.cos(a) * l + 0.05)} ${n(py + Math.sin(a) * l)}`;
  }
  return { bed, inner: lines.map((d, i) => (d ? line(d, colours[i], food.round ? 2.2 : 1.7) : '')).join('') };
}

function strands(r, food, cx, cy, radius, tint) {
  const paint = (c) => (tint ? mix([[c, 1 - tint[1]], [tint[0], tint[1]]]) : c), bed = paint(food.bed);
  let inner = '';
  const count = Math.round(radius * 0.95);
  for (let i = 0; i < count; i++) {
    const a = r() * TAU, off = radius * 0.42 * r(), size = radius * (0.25 + r() * 0.5), from = r() * TAU, sweep = 1.3 + r() * 1.6;
    const x = cx + Math.cos(a) * off, y = cy + Math.sin(a) * off, x1 = x + Math.cos(from) * size, y1 = y + Math.sin(from) * size, x2 = x + Math.cos(from + sweep) * size, y2 = y + Math.sin(from + sweep) * size;
    const d = `M${n(x1)} ${n(y1)}A${n(size)} ${n(size)} 0 ${sweep > Math.PI ? 1 : 0} 1 ${n(x2)} ${n(y2)}`;
    inner += line(d, bed, 3.6) + line(d, paint(food.strands[i % food.strands.length]), 2.3);
  }
  return { bed, inner };
}

function tubes(r, food, zone, tint) {
  const paint = (c) => (tint ? mix([[c, 1 - tint[1]], [tint[0], tint[1]]]) : c), bed = paint(food.bed);
  const shape = { r: food.plump ? 4.6 : 4.4, grams: 100, draw: (rnd, i) => (food.plump
    ? oval(0, 0, 5.4, 3.9, bed) + oval(-0.2, -0.4, 4.8, 3.2, paint(food.tubes[i % food.tubes.length])) + line('M-2.4 -1.6V1M0 -1.9V1.3M2.4 -1.6V1', bed, 0.7)
    : line('M-4.6 0H4.6', darker(bed, 0.15), 4.6) + line('M-4.6 -.3H4.6', paint(food.tubes[i % food.tubes.length]), 3.4) + line('M-3.6 -1H1.6', '#ffffff', 0.7, 'stroke-opacity=".5"')) };
  return { bed, inner: scatter(r, [shape], zone, { gap: 0.66, max: 90, inset: 0.4 }) };
}

/** A bed of rice, noodles or pasta filling a circle. */
function bedOf(r, food, cx, cy, radius, id, tint) {
  const zone = inCircle(cx, cy, radius);
  const { bed, inner } = food.grain ? grains(r, food, zone, tint) : food.strands ? strands(r, food, cx, cy, radius, tint) : tubes(r, food, zone, tint);
  return clip(id, `<circle cx="${n(cx)}" cy="${n(cy)}" r="${n(radius)}"/>`, circ(cx, cy, radius, darker(bed, 0.12)) + inner);
}

/* ── Plates, bowls and glasses ── */

const PLATES = [['#ffffff', '#eceff0', '#2d4b72'], ['#fdf6e6', '#efe4ca', '#c0342a'], ['#e3eef3', '#cfdfe7', '#4c7ea3'], ['#f3f5ea', '#dfe5d0', '#5b8a63']];
const BOWLS = [['#35587f', '#4a719d', '#22405f'], ['#fbf5e6', '#ffffff', '#d8cba8'], ['#3f7d6b', '#569a86', '#2a5a4c'], ['#c05a3c', '#d97a5b', '#8f3c23']];
const shadow = (cx, cy, rx, ry) => oval(cx, cy, rx, ry, '#000000', 'opacity=".3"');

const plate = (style, cx = CX, cy = CY, radius = 43) => shadow(cx, cy + 2, radius, radius) + circ(cx, cy, radius, style[1]) + circ(cx, cy - 0.7, radius - 0.6, style[0])
  + `<circle cx="${cx}" cy="${cy - 0.7}" r="${radius - 3.6}" fill="none" stroke="${style[2]}" stroke-width="1"/>` + circ(cx, cy, radius * 0.74, style[1]) + circ(cx, cy + 0.8, radius * 0.73, lighter(style[1], 0.45));

const platter = (style, rx = 57, ry = 40, cx = CX, cy = CY) => shadow(cx, cy + 2, rx, ry) + oval(cx, cy, rx, ry, style[1]) + oval(cx, cy - 0.7, rx - 0.5, ry - 0.6, style[0])
  + `<ellipse cx="${cx}" cy="${cy - 0.7}" rx="${rx - 3.6}" ry="${ry - 3.4}" fill="none" stroke="${style[2]}" stroke-width="1"/>` + oval(cx, cy, rx * 0.8, ry * 0.77, style[1]) + oval(cx, cy + 0.8, rx * 0.79, ry * 0.76, lighter(style[1], 0.45));

const bowl = (style, cx = CX, cy = CY, radius = 43) => shadow(cx, cy + 2, radius, radius) + circ(cx, cy, radius, style[2]) + circ(cx, cy - 0.6, radius - 0.5, style[0])
  + `<circle cx="${cx}" cy="${cy - 0.6}" r="${radius - 1.6}" fill="none" stroke="${style[1]}" stroke-width="1.6"/>` + circ(cx, cy, radius - 4, style[2]);
const IN_BOWL = 38.4;

const pan = (cx = 54, cy = CY, radius = 40) => shadow(cx, cy + 2, radius, radius) + line(`M${cx + radius - 4} ${cy}H${cx + radius + 20}`, '#1b2228', 9) + line(`M${cx + radius} ${cy - 1}H${cx + radius + 18}`, '#46535d', 3)
  + circ(cx, cy, radius, '#1b2228') + circ(cx, cy - 0.5, radius - 1, '#46535d') + circ(cx, cy, radius - 3, '#20282f');

/** Plates seen from the side, for food that stands up. */
const stand = (style, rx = 50, cy = 78) => shadow(CX, cy + 4.4, rx * 0.9, 5) + oval(CX, cy + 1.6, rx, 8, style[1]) + oval(CX, cy, rx, 7.6, style[0]) + `<ellipse cx="${CX}" cy="${cy}" rx="${rx - 4}" ry="5.4" fill="none" stroke="${style[2]}" stroke-width=".9"/>`;

/** Food that stands up, made as big as fits and put in the middle. `top` is where it ends. */
function lifted(dish, food, top, wide) {
  const scale = Math.min(1.3, 58.5 / wide, 86 / (87 - top)), move = CY - ((top + 87) / 2) * scale;
  return [dish, food].map((part) => `<g transform="translate(${n(CX - CX * scale)} ${n(move)}) scale(${Math.round(scale * 1000) / 1000})">${part}</g>`);
}

/* ── Bread ── */

const SLICES = {
  slice: 'M-20 20V-5C-27 -11 -23 -22 -11 -21Q0 -24 11 -21C23 -22 27 -11 20 -5V20Q20 23 16.500 23H-16.500Q-20 23 -20 20Z',
  loaf: 'M-26 5C-29 -11 -16 -20 1 -20C18 -20 29 -11 26 5C25 17 14 20 0 20C-14 20 -25 17 -26 5Z',
  round: 'M-22 0A22 21 0 1 1 22 0A22 21 0 1 1 -22 0Z',
  puffed: 'M-22 0C-23 -5 -20 -8 -18.500 -12C-16 -16 -12 -17 -9 -19.500C-5 -21.500 0 -20.500 4 -21C9 -20.500 12 -17.500 15.500 -15C19 -12 20 -8 21.500 -4C22.500 1 21 5 19.500 9C17 13 14.500 16 11 18.500C6 20.500 2 20.500 -3 21C-8 20.500 -12 18 -15.500 15.500C-19 12 -20.500 7 -22 0Z',
  cracker: 'M-19 -17Q-19 -19 -17 -19H17Q19 -19 19 -17V17Q19 19 17 19H-17Q-19 19 -19 17Z',
  naan: 'M-24 8C-28 -4 -14 -22 4 -21C20 -21 27 -8 24 4C21 17 8 21 -5 20C-14 19.500 -22 17 -24 8Z',
};
SLICES.ring = SLICES.round;

/** One slice from above, with its crust. */
function slice(r, bread, scale = 1) {
  const d = SLICES[bread.shape] || SLICES.slice, [crumb, crust] = bread.c;
  const holes = Array.from({ length: 12 }, () => { const a = r() * TAU, far = 6 + r() * 11; return oval(Math.cos(a) * far, Math.sin(a) * far * 0.9, 0.7 + r() * 0.8, 0.5 + r() * 0.5, darker(crumb, 0.2)); }).join('');
  return path(d, darker(crust, 0.25), 'transform="translate(0 2.200)"') + path(d, crust) + path(d, crumb, 'transform="translate(0 -.200) scale(.89)"') + holes
    + (bread.shape === 'ring' ? circ(0, 0, 5.4, darker(crust, 0.15)) + circ(0, 0.8, 4.4, '#00000055') : '')
    + (bread.shape === 'cracker' ? [-9, 0, 9].map((x) => [-9, 0, 9].map((y) => circ(x, y, 0.9, darker(crumb, 0.35))).join('')).join('') : '');
}

/** A toast corner to go with eggs and soup. */
const corner = (bread) => path('M-13 9L0 -12L13 9Q0 11.500 -13 9Z', darker(bread.c[1], 0.2), 'transform="translate(0 1.600)"') + path('M-13 9L0 -12L13 9Q0 11.500 -13 9Z', bread.c[1], `stroke="${bread.c[1]}" stroke-width="1.600" stroke-linejoin="round"`) + path('M-10 7.200L0 -9L10 7.200Q0 9 -10 7.200Z', bread.c[0]);

const flatbread = (r, bread, scale = 1) => {
  const spots = Array.from({ length: 9 }, () => oval((r() - 0.5) * 34, (r() - 0.5) * 26, 1.6 + r() * 2, 1.2 + r() * 1.2, bread.c[1], 'opacity=".700"')).join('');
  return path(SLICES.naan, darker(bread.c[1], 0.2), 'transform="translate(0 1.800)"') + path(SLICES.naan, bread.c[0], `stroke="${bread.c[1]}" stroke-width="1.400"`) + spots;
};

/** What goes over the bread: avocado, cheese, beans in their sauce. */
function spreadOn(r, food, shape, edge = 0.8) {
  const [colour, dark] = food.mash || (food.sauce ? [food.sauce, darker(food.sauce, 0.3)] : food.c), d = SLICES[shape] || SLICES.slice;
  const base = path(d, dark, `transform="translate(0 .700) scale(${edge})"`) + path(d, colour, `transform="translate(0 -.300) scale(${edge - 0.02})"`);
  if (food.key === 'cottage-cheese' || food.key === 'cheddar') return base + scatter(r, [{ ...food, is: null }], inOval(0, 0, 17.5 * edge * 1.15, 17 * edge * 1.15), { gap: 0.62, max: 24, scale: 0.86 });
  if (food.mash) return base + Array.from({ length: 11 }, () => oval((r() - 0.5) * 28, (r() - 0.5) * 28, 1.4 + r() * 1.7, 1 + r(), r() < 0.5 ? '#d8e892' : '#a3c052')).join('');
  return base + swirl(-4, -5, 7, dark, 1.3, 0.55) + swirl(6, 7, 6, lighter(colour, 0.5), 1.3, 0.8);
}

/* ── The dishes. Each gives [the plate or bowl, the food on it] ── */

const breadOf = (foods, fallback = 'bread') => foods.find((f) => f.is === 'bread') || { ...ART[fallback], key: fallback, grams: 60, count: 0 };
const slicesOf = (bread) => bread.count || Math.max(1, Math.round(bread.grams / (['puffed', 'cracker'].includes(bread.shape) ? 12 : 45)));
const spreadFor = (foods) => {
  const creams = foods.filter((f) => (f.is === 'cream' && !f.faint) || f.key === 'avocado' || f.key === 'baked-beans' || (f.cheese && f.is !== 'dust' && f.key !== 'feta'));
  return creams.sort((a, b) => Number(b.is === 'cream' || b.key === 'baked-beans') - Number(a.is === 'cream' || a.key === 'baked-beans') || b.grams - a.grams);
};

function toast({ r, foods, look }) {
  const bread = breadOf(foods), count = Math.min(slicesOf(bread), 2), size = count > 1 ? 1.06 : 1.5;
  const spreads = spreadFor(foods), sauce = foods.filter((f) => f.curry || f.key === 'passata');
  let first = sauce.length ? null : spreads[0];
  if (sauce.length) { const colour = blend(foods.filter((f) => f.is === 'wet' || f.is === 'cream')); first = { key: 'sauce', c: [colour, darker(colour, 0.3)] }; }
  if (!first) first = foods.find((f) => f.key === 'butter');
  const second = spreads.find((f) => f !== first && f.is === 'cream');
  const eggs = foods.find((f) => f.key === 'eggs' || f.key === 'half-egg');
  let on = pieceFoods(foods).filter((f) => f !== eggs && (f !== first || f.key === 'baked-beans') && !(f.leafy && f.r > 7));
  if (!on.length && !eggs && first?.key === 'avocado') on = [first];
  let left = eggs ? Math.max(count > 1 ? Math.min(eggs.count, 2) : eggs.count, 1) : 0, food = '';
  for (let k = 0; k < count; k++) {
    let one = slice(r, bread) + (first ? spreadOn(r, first, bread.shape) : ''); const placed = [];
    if (left > 0) {
      const here = Math.min(Math.ceil(left / (count - k)), count > 1 ? 1 : 2);
      for (let e = 0; e < here; e++) { const x = here > 1 ? (e ? 8 : -8) : -2, y = here > 1 ? (e ? 6 : -5) : 2; placed.push({ x, y, room: 9 }); one += put(r, eggs, x, y, e, 1.12); }
      left -= here;
    }
    const zone = inOval(0, 0.5, 18.6, 17.6), scale = count > 1 ? 1 : 0.86;
    if (second) one += scatter(r, [{ ...second, turn: 40 }], zone, { max: 2, gap: 1.1, scale: 0.9, placed });
    one += scatter(r, on, zone, { gap: on.length > 1 ? 0.8 : 0.78, max: 22, scale, placed }) + sprinkle(r, foods, zone, scale) + drizzle(foods, 0, 0, 13, 12);
    const x = count > 1 ? (k ? 83 : 37) : CX, y = count > 1 ? (k ? 47 : 43) : CY;
    food += at(x, y, count > 1 ? (k ? 9 : -9) : -7, size, one);
  }
  return [platter(PLATES[look % 4]), food];
}

/** A slice of what's in a sandwich or burger, from the side. Gives its height and the drawing with its top at 0. */
function layer(r, food, w) {
  const [c, dark] = food.mash || food.c, x = -w / 2;
  const wave = (h, bumps, top = 0) => { let d = `M${n(x - 2)} ${top}H${n(-x + 2)}`; const step = (w + 4) / bumps; for (let i = 0; i < bumps; i++) d += `q${n(-step / 2)} ${n(h * (i % 2 ? 0.8 : 1.5))} ${n(-step)} 0`; return `${d}Z`; };
  switch (food.layer) {
    case 'leaf': return [4.4, path(wave(5.6, 9), dark, 'transform="translate(0 .900)"') + path(wave(5, 9), c)];
    case 'shreds': return [4.6, rect(x, 0.6, w, 4.4, dark, 2) + Array.from({ length: 13 }, (_, i) => line(`M${n(x + 2 + (i * (w - 6)) / 12)} ${n(1.4 + (i % 3))}q3 ${i % 2 ? 2 : -1.6} 5.500 .600`, i % 3 ? c : lighter(c), 1.7)).join('')];
    case 'rounds': { const q = w / 3.1; return [4.4, [0, 1, 2].map((i) => rect(x + 1 + i * (q + 0.6), i % 2 ? 0.7 : 0, q, 4.3, dark, 2.1) + rect(x + 2 + i * (q + 0.6), i % 2 ? 1.3 : 0.6, q - 2, 2.6, c, 1.3)).join('')]; }
    case 'folds': { let o = ''; for (let row = 0; row < 2; row++) for (let i = 0; i < 6; i++) o += rect(x - 1 + (i * w) / 6 + row * 3, row * 2.8, w / 6 + 2.4, 3.6, i % 2 ? c : lighter(c, 0.25), 1.8, `stroke="${dark}" stroke-width=".700"`); return [6.4, o]; }
    case 'slab': return [7.4, rect(x + 1, 0, w - 2, 7.4, dark, 3) + rect(x + 1.6, 0, w - 3.2, 5.6, c, 2.6) + line(`M${n(x + 9)} 1.600v2.600M${n(x + 21)} 1.600v2.600M${n(-x - 21)} 1.600v2.600M${n(-x - 9)} 1.600v2.600`, dark, 1.5)];
    case 'patty': return [9, rect(x, 0, w, 9, dark, 4.4) + rect(x + 1, 0.2, w - 2, 7, c, 3.4) + Array.from({ length: 12 }, (_, i) => circ(x + 5 + (i * (w - 10)) / 11, 2.4 + (i % 3) * 1.5, 0.9, i % 2 ? lighter(c, 0.2) : dark)).join('')];
    case 'cheese': return [3, path(`M${n(x - 1)} 0H${n(-x + 1)}V2.400L${n(w * 0.32)} 2.600L${n(w * 0.22)} 8L${n(w * 0.1)} 2.600H${n(-w * 0.16)}L${n(-w * 0.26)} 7L${n(-w * 0.37)} 2.600H${n(x - 1)}Z`, c, `stroke="${dark}" stroke-width=".800" stroke-linejoin="round"`)];
    case 'egg': return [6, rect(x + 3, 0, w - 6, 6, '#d9cfb4', 3) + rect(x + 3, 0, w - 6, 5, '#fffdf6', 2.5) + [-w * 0.25, w * 0.08, w * 0.32].map((at0) => rect(at0 - 5, 0.8, 10, 3.6, '#fbc02f', 1.8)).join('')];
    case 'mash': { let o = rect(x + 1, 1, w - 2, 6, dark, 3); const small = { ...food, r: 3 }; for (let i = 0; i < 11; i++) o += at(x + 4 + (i * (w - 8)) / 10, 3.4 + (i % 2 ? 0.8 : -0.5), turnOf(r, food), Math.min(0.72, 3.8 / food.r), small.draw(r, i)); return [7, o]; }
    default: return [2.8, path(wave(2.6, 7, 0), dark, 'transform="translate(0 .500)"') + path(wave(2.2, 7, 0), c)];
  }
}
const LAYER_ORDER = ['patty', 'slab', 'folds', 'mash', 'egg', 'cheese', 'rounds', 'shreds', 'leaf', 'cream'];

function stacked({ r, foods, look }, { bun }) {
  const bread = breadOf(foods, bun ? 'bun' : 'bread'), [crumb, crust] = bread.c, savoury = foods.some((f) => ['folds', 'slab', 'patty', 'egg'].includes(f.layer) || f.key === 'tuna');
  const beside = savoury ? foods.filter((f) => f.fruit && f.draw && f.key !== 'avocado' && !f.is) : [];
  const inside = foods.filter((f) => !beside.includes(f) && (f.layer || (f.is === 'cream' && !f.faint))).slice(0, 6);
  inside.sort((a, b) => LAYER_ORDER.indexOf(a.layer || 'cream') - LAYER_ORDER.indexOf(b.layer || 'cream'));
  if (inside.length === 1) inside.push(inside[0]);
  const cx = beside.length ? 46 : CX, w = beside.length ? 60 : bun ? 62 : 72;
  const drawn = inside.map((f) => layer(r, f, w - 3)), tall = drawn.reduce((sum, [h]) => sum + h, 0);
  const room = 72 - (bun ? 27 : 20), squeeze = Math.min(1.45, room / Math.max(tall, 1));
  const floor = 78, slab = (y, h, top) => rect(cx - w / 2, y, w, h, crust, top ? 5 : 3.4) + rect(cx - w / 2 + 2, y + (top ? 2.4 : 1), w - 4, h - (top ? 3.4 : 3), crumb, 2.4) + Array.from({ length: 9 }, (_, i) => oval(cx - w / 2 + 7 + (i * (w - 14)) / 8, y + h / 2 + (i % 2 ? 0.9 : -0.9), 1, 0.6, darker(crumb, 0.2))).join('');
  let y = floor - 9, food = bun ? path(`M${cx - w / 2} ${y}H${cx + w / 2}V${floor - 4}Q${cx + w / 2} ${floor} ${cx + w / 2 - 6} ${floor}H${cx - w / 2 + 6}Q${cx - w / 2} ${floor} ${cx - w / 2} ${floor - 4}Z`, crust) + rect(cx - w / 2, y, w, 3, crumb, 1.4) : slab(y, 9, false);
  const parts = [];
  drawn.forEach(([h, d]) => { y -= h * squeeze; parts.push(`<g transform="translate(${n(cx)} ${n(y)}) scale(1 ${n(squeeze)})">${d}</g>`); });
  food += parts.join('');
  if (bun) {
    const top = y - 17;
    food += path(`M${cx - w / 2} ${n(y + 0.6)}C${cx - w / 2 - 1} ${n(top)} ${cx + w / 2 + 1} ${n(top)} ${cx + w / 2} ${n(y + 0.6)}Z`, crust) + path(`M${cx - w / 2 + 4} ${n(y - 3)}C${cx - w / 2 + 6} ${n(top + 2.5)} ${cx + w / 2 - 14} ${n(top + 1)} ${cx + w / 2 - 8} ${n(y - 4)}C${cx + 12} ${n(y - 8)} ${cx - 14} ${n(y - 7)} ${cx - w / 2 + 4} ${n(y - 3)}Z`, lighter(crust, 0.28)) + rect(cx - w / 2, y - 1.6, w, 2.6, crumb, 1.2)
      + [[-18, -6], [-9, -10], [1, -8], [10, -11], [19, -6.5]].map(([x, up], i) => at(cx + x, y + up, i * 40, 1, oval(0, 0, 1.7, 1, '#fdf3d6'))).join('');
  } else food += slab(y - 10.5, 11, true);
  beside.slice(0, 2).forEach((f, i) => { for (let k = 0; k < 4; k++) food += at(90 + (k % 2) * 13 - i * 3, 74 - Math.floor(k / 2) * 9 - i * 8, (k % 2 ? 14 : -12), 1.15, f.draw(r, k)); });
  return lifted(stand(PLATES[look % 4], beside.length ? 56 : 50), food, y - (bun ? 15 : 12), beside.length ? 56 : 50);
}

/** A wrap cut in half, its filling showing. */
function wrap({ r, foods, look }) {
  const bread = breadOf(foods, 'tortilla'), [skin, toasted] = bread.c, fill = [...pieceFoods(foods), ...foods.filter((f) => f.is === 'cream' && !f.faint)], base = foods.find((f) => f.grain) || foods.find((f) => f.is === 'cream');
  const half = (id) => {
    const body = 'M-17 -20C-18 6 -16.500 28 -13 33Q0 38 13 33C16.500 28 18 6 17 -20Z';
    return path(body, darker(toasted, 0.25), 'transform="translate(1 1.600)"') + path(body, skin, `stroke="${toasted}" stroke-width="1.200"`) + path('M4 -10C10 2 11 20 7 35L13 33C16.500 28 18 6 17 -20Z', toasted, 'opacity=".320"')
      + line('M-13 -4L-3 3M-13 7L-2 15M-12 18L-3 24', toasted, 2.4, 'stroke-opacity=".600"')
      + oval(0, -20, 17.6, 12.4, toasted) + oval(0, -20.3, 16.8, 11.6, skin) + oval(0, -20, 14.4, 9.6, base ? darker((base.mash || base.c)[0], 0.12) : '#8a5a34')
      + clip(id, '<ellipse cx="0" cy="-20" rx="14.600" ry="9.800"/>', scatter(r, fill, inOval(0, -20, 15.5, 11), { gap: 0.72, max: 26, scale: 0.74, inset: 0.3 }) + sprinkle(r, foods, inOval(0, -20, 13, 8), 0.7) + drizzle(foods, 0, -20, 9, 5));
  };
  return [platter(PLATES[look % 4]), at(41, 50, -14, 1, half('a')) + at(80, 50, 13, 1, half('b'))];
}

/** Tacos and pita pockets: open at the top, with the filling coming out. */
function pockets({ r, foods, look }, { count, wide, fallback }) {
  const bread = breadOf(foods, fallback), [skin, toasted] = bread.c, fill = [...pieceFoods(foods), ...foods.filter((f) => f.is === 'cream' && !f.faint)];
  const greens = foods.filter((f) => f.leafy), step = count > 1 ? (106 - wide) / (count - 1) : 0;
  let food = '';
  for (let k = 0; k < count; k++) {
    const cx = count > 1 ? 7 + wide / 2 + step * k : CX, q = wide / 2, top = 78 - q * 1.02;
    const back = path(`M${n(cx - q)} ${n(top + 3)}A${n(q)} ${n(q * 0.4)} 0 0 1 ${n(cx + q)} ${n(top + 3)}V${n(top + 10)}H${n(cx - q)}Z`, darker(skin, 0.18), `stroke="${toasted}" stroke-width="1"`);
    const peek = scatter(r, greens, inBox(cx - q + 1, top - 9, wide - 2, 14), { gap: 0.55, max: 8, scale: 0.95 }) + scatter(r, fill.filter((f) => !greens.includes(f) || fill.length === 1), inBox(cx - q + 2, top - 9, wide - 4, 17), { gap: 0.72, max: 20, scale: 0.95 }) + drizzle(foods, cx, top - 3, q * 0.6, 3, 0);
    const front = path(`M${n(cx - q)} ${n(top + 4)}Q${n(cx)} ${n(top + 10)} ${n(cx + q)} ${n(top + 4)}C${n(cx + q)} ${n(top + q * 0.78)} ${n(cx + q * 0.6)} 79 ${n(cx)} 79C${n(cx - q * 0.6)} 79 ${n(cx - q)} ${n(top + q * 0.78)} ${n(cx - q)} ${n(top + 4)}Z`, skin, `stroke="${toasted}" stroke-width="1.300"`)
      + [[-0.45, 0.42], [0.1, 0.56], [0.5, 0.36], [-0.12, 0.78]].map(([x, y]) => oval(cx + q * x, top + q * y, 2.8, 1.8, toasted, 'opacity=".600"')).join('');
    food += back + peek + front;
  }
  return lifted(stand(PLATES[look % 4], 56), food, 78 - wide / 2 - 13, 56);
}

/** Tacos: folded at the bottom, the filling along the round edge. */
function tacos({ r, foods, look }) {
  const bread = breadOf(foods, 'taco-shell'), [skin, toasted] = bread.c, q = 23, fill = [...pieceFoods(foods), ...foods.filter((f) => f.is === 'cream' && !f.faint)], greens = fill.filter((f) => f.leafy || f.layer === 'shreds'), rest = fill.filter((f) => !greens.includes(f));
  const edge = (cx, from, to) => ({ x: cx - q - 6, y: 78 - q - 9, w: q * 2 + 12, h: q + 4, holds: (x, y) => { const far = Math.hypot(x - cx, y - 78); return far >= from && far <= to && y < 70; } });
  let food = '';
  for (const cx of [32, 88, 60]) {
    const dome = (radius, lift) => `M${cx - radius} ${78 - lift}A${radius} ${radius} 0 0 1 ${cx + radius} ${78 - lift}Z`;
    food += path(dome(q, 4), darker(skin, 0.22), `stroke="${toasted}" stroke-width="1"`)
      + scatter(r, greens, edge(cx, q - 3, q + 3), { gap: 0.5, max: 14, scale: 0.92 }) + scatter(r, rest, edge(cx, q - 3.5, q + 2.5), { gap: 0.68, max: 18, scale: 0.92 }) + sprinkle(r, foods, edge(cx, q - 1, q + 2), 0.9)
      + path(dome(q - 1, 0), skin, `stroke="${toasted}" stroke-width="1.300" stroke-linejoin="round"`) + [[-0.5, 0.3], [0.05, 0.62], [0.52, 0.34], [-0.1, 0.2]].map(([x, y]) => oval(cx + q * x, 78 - q * y, 2.4, 1.6, toasted, 'opacity=".550"')).join('');
  }
  return lifted(stand(PLATES[look % 4], 56), food + drizzle(foods, CX, 46, 26, 4, 0), 47, 56);
}

const GLASS = 'M38 9H82L76.500 78Q76 82.500 71.500 82.500H48.500Q44 82.500 43.500 78Z';
const glassBack = shadow(CX, 84, 27, 4) + path(GLASS, '#e6eff4', 'opacity=".300"');
const glassFront = path(GLASS, 'none', 'stroke="#e9f2f7" stroke-width="2.200" stroke-linejoin="round"') + line('M44.500 20L48.500 70', '#ffffff', 3.2, 'stroke-opacity=".450"') + line('M50.500 20L53 48', '#ffffff', 1.4, 'stroke-opacity=".350"') + line('M47 81.500H73', '#ffffff', 2.4, 'stroke-opacity=".500"');

const drinkColour = (foods) => blend(foods.filter((f) => f.grams > 0), []) || '#f3e3c0';

/** A drink in a glass, coloured by what's in it, with the ingredients beside it. */
function smoothie({ r, foods }) {
  const colour = drinkColour(foods), dark = darker(colour, 0.22), light = lighter(colour, 0.45);
  const shown = foods.filter((f) => f.draw && !f.fine && !f.faint && f.is !== 'base'), fruit = shown.filter((f) => f.fruit && !f.is);
  if (foods.some((f) => f.key === 'oats')) shown.push({ ...ART['oat-flakes'], key: 'oat-flakes', grams: 20 });
  if (foods.some((f) => f.key === 'cocoa' || f.key === 'choc-powder')) shown.push({ ...ART.chocolate, key: 'chocolate', grams: 20 });
  const rim = fruit.find((f) => f.r >= 5) || fruit[0], ribbon = foods.find((f) => ['peanut-butter', 'honey', 'jam', 'choc-spread', 'maple', 'cocoa'].includes(f.key));
  const straw = (d, c, w) => line(d, c, w);
  let food = straw('M68 24L79 -2', '#ffffff', 5) + line('M70.200 18.800l1.800 -4.200M73.900 10l1.800 -4.200M77.200 2.200l1 -2.400', '#d3402f', 5, 'stroke-linecap="butt"').replace('stroke-linecap="round" ', '');
  food += clip('g', path(GLASS, '#000'), rect(36, 17, 48, 68, colour) + rect(36, 60, 48, 26, dark, 0, 'opacity=".180"')
    + (ribbon ? line('M40 30C52 24 58 40 70 34S84 44 84 44M42 52C52 46 60 62 72 56', ribbon.c[0], 3.4, 'stroke-opacity=".620"') : line('M40 34C50 28 62 42 80 34M43 58C54 52 62 64 77 58', light, 2.6, 'stroke-opacity=".550"'))
    + Array.from({ length: 9 }, () => circ(46 + r() * 28, 26 + r() * 50, 0.7 + r() * 0.9, light, 'opacity=".700"')).join(''));
  food += oval(CX, 17, 21.4, 5.4, dark) + oval(CX, 16.4, 20.8, 4.8, light) + oval(CX - 2, 16, 14, 2.8, lighter(colour, 0.7), 'opacity=".700"');
  food += sprinkle(r, foods.filter((f) => f.fine || f.key === 'coconut' || f.key === 'granola'), inOval(CX, 16.2, 17, 3.6), 0.8);
  if (shown.some((f) => f.key === 'oat-flakes')) food += scatter(r, [shown.find((f) => f.key === 'oat-flakes')], inOval(CX - 4, 16, 14, 3.6), { max: 4, gap: 1, scale: 0.75 });
  food += glassFront;
  if (rim) food += at(40, 12, -20, 1.45, rim.draw(r, 0));
  const beside = shown.slice(0, 4);
  beside.forEach((f, i) => {
    const left = i % 2 === 0, x = left ? 21 : 99, y = 78 - Math.floor(i / 2) * 17, big = Math.min(1.5, 9 / f.r);
    [[0, 0], [left ? 12 : -12, 2], [left ? 4 : -4, -8.5]].slice(0, f.r > 5.4 ? 2 + (beside.length < 3 ? 1 : 0) : 3).forEach(([dx, dy], k) => { food += at(x + dx * (f.r > 5 ? 1 : 0.75), y + dy * (f.r > 5 ? 1 : 0.8), ((r() * 2 - 1) * Math.min(f.turn ?? 40, 40)), big, f.draw(r, k)); });
  });
  return [glassBack + glassFront, food];
}

/** Yoghurt, oats and fruit in layers in a glass. */
function layers({ r, foods }) {
  const oats = foods.find((f) => f.key === 'oats'), creams = foods.filter((f) => ['yogurt', 'cottage-cheese', 'cream'].includes(f.key)), puds = foods.filter((f) => f.key === 'chia' || (f.key === 'seeds' && f.grams >= 20));
  const base = creams[0] ? creams[0].c : oats ? ['#f1e2c0', '#d3b98a'] : ['#ded8d6', '#a7a0a4'];
  const mixIns = foods.filter((f) => f.draw && (!f.is || f.big || f.key === 'granola')), pieces = mixIns.length ? mixIns : foods.filter((f) => f.draw && f.is !== 'cream');
  const band = (y, h, c) => rect(36, y, 48, h, c[0]) + line(`M36 ${y}Q48 ${y + 3} 60 ${y}T84 ${y}`, c[1], 1.2, 'stroke-opacity=".700"');
  let inner = band(12, 74, base);
  if (oats && creams.length) inner += band(62, 24, ['#ecd9b0', '#c9a669']) + scatter(r, [{ ...ART['oat-flakes'], grams: 20 }], inBox(40, 62, 40, 22), { max: 16, gap: 0.9 });
  if (puds.length) inner += scatter(r, [{ ...ART.seeds, grams: 20 }], inBox(40, 40, 40, 44), { max: 40, gap: 0.9, scale: 1.2 });
  inner += scatter(r, pieces, inBox(37, oats && creams.length ? 40 : 46, 46, 18), { gap: 0.76, max: 16, scale: 0.98, inset: 0.3 });
  const honey = foods.find((f) => f.is === 'drizzle');
  if (honey) inner += line('M40 34C50 28 58 40 68 33S82 36 84 32', honey.c[0], 3, 'stroke-opacity=".850"');
  let food = clip('g', path(GLASS, '#000'), inner) + oval(CX, 13, 21.6, 5.6, base[1]) + oval(CX, 12.4, 21, 5, base[0]);
  food += scatter(r, pieces, inOval(CX, 11, 21, 7.5), { gap: 0.72, max: 14, scale: 1.02, inset: 0.25 }) + sprinkle(r, foods.filter((f) => !f.big), inOval(CX, 11, 16, 5), 0.9) + glassFront;
  return [glassBack + glassFront, food];
}

const HALF_MOON = 'M-37 1C-37 -20 -18 -30 3 -30C25 -30 37 -18 37 1C37 7 33 8.500 28 9.300Q0 13.500 -28 9.300C-33 8.500 -37 7 -37 1Z';

function omelette({ r, foods, look }) {
  const [egg, light, under0, brown, edge] = onlyWhites(foods) ? ['#fbf6e6', '#ffffff', '#fffdf6', '#d9b98a', '#c9b48a'] : ['#fbcf4d', '#fee79a', '#fde48c', '#d98f1e', '#c98518'];
  const fill = pieceFoods(foods).filter((f) => !isEgg(f)), bread = foods.find((f) => f.is === 'bread'), greens = fill.filter((f) => f.leafy);
  const all = [...fill, ...foods.filter((f) => f.key === 'cottage-cheese' || f.key === 'cream-cheese')], y = bread ? 52 : 50;
  let food = bread ? at(38, 17, -24, 0.95, corner(bread)) + at(58, 13, 8, 0.95, corner(bread)) : '';
  const under = path(HALF_MOON, edge, 'transform="translate(0 9.500) scale(.980)"') + path(HALF_MOON, under0, 'transform="translate(0 8.500) scale(.970)"');
  const along = all.length ? scatter(r, all, { x: -34, y: 0, w: 68, h: 17, holds: (x, py, room) => Math.abs(x) <= 34 - room * 0.5 && Math.abs(py - (13 - (x / 34) ** 2 * 6)) <= 4.6 }, { gap: 0.7, max: 26, scale: 0.98 }) : '';
  const top = path(HALF_MOON, edge, 'transform="translate(0 1.400)"') + path(HALF_MOON, egg) + path('M-32 0C-32 -17 -16 -26 2 -26C12 -26 20 -23 26 -17C14 -22 -4 -21 -14 -14C-22 -9 -27 -4 -32 0Z', light)
    + [[-16, -8, 6, 3], [7, -17, 7, 3], [21, -5, 6, 3], [-2, -2, 5, 2.2], [-25, 0, 3.4, 1.8], [30, 2, 2.6, 1.4]].map(([x, py, a, b]) => oval(x, py, a, b, brown, 'opacity=".620"')).join('') + line('M-34 7Q-31 9 -28 9.300Q0 13.500 28 9.300Q31 9 34 7', edge, 1.4);
  const onTop = scatter(r, all.filter((f) => f.r < 6 || f.cheese).slice(0, 3), inOval(0, -10, 24, 9), { gap: 1.7, max: 5, scale: 0.8 }) + sprinkle(r, foods, inOval(0, -8, 27, 11), 0.95) + drizzle(foods, 0, -8, 16, 6, 0);
  food += at(CX, y, -4, 1, under + along + top + onTop);
  if (greens.length && !bread) food += scatter(r, greens, inOval(60, 13, 26, 7), { gap: 0.6, max: 8 });
  return [plate(PLATES[look % 4], CX, CY, 44), food];
}

/** Eggs set in a pan with everything in them. */
function frittata({ r, foods }) {
  const [egg, light, brown, edge] = onlyWhites(foods) ? ['#fbf6e6', '#ffffff', '#dcc08f', '#c9b48a'] : ['#fbd25a', '#fde79c', '#e0a02c', '#c07f1a'];
  const fill = pieceFoods(foods).filter((f) => !isEgg(f)), zone = inCircle(54, CY, 34);
  return [pan(), circ(54, CY, 35.6, edge) + circ(54, CY - 0.4, 34.4, egg) + Array.from({ length: 10 }, () => { const a = r() * TAU, far = r() * 30; return oval(54 + Math.cos(a) * far, CY + Math.sin(a) * far, 3 + r() * 4, 2 + r() * 2, r() < 0.5 ? light : brown, 'opacity=".700"'); }).join('')
    + scatter(r, [...fill, ...foods.filter((f) => f.key === 'cottage-cheese')], zone, { gap: 0.98, max: 26 }) + sprinkle(r, foods, zone)];
}

function shakshuka({ r, foods }) {
  const colour = blend(foods.filter((f) => f.is === 'wet' || ['tomato', 'capsicum', 'red-capsicum'].includes(f.key))) || '#cf3b26', zone = inCircle(54, CY, 34), placed = [];
  const eggs = foods.find(isEgg), count = Math.min(Math.max(eggs?.count || 2, 1), 4);
  let on = '';
  for (let i = 0; i < count; i++) { const a = -0.6 + (i / count) * TAU, far = count > 1 ? 17 : 0, x = 54 + Math.cos(a) * far, y = CY + Math.sin(a) * far; placed.push({ x, y, room: 9.5 }); on += put(r, { ...ART.eggs }, x, y, i, 1.15); }
  const rest = pieceFoods(foods).filter((f) => f !== eggs);
  return [pan(), circ(54, CY, 35.6, darker(colour, 0.25)) + circ(54, CY, 34.4, colour) + swirl(48, 40, 16, lighter(colour, 0.25), 2.4, 0.5) + on + scatter(r, rest, zone, { gap: 0.92, max: 22, scale: 0.9, placed }) + sprinkle(r, foods, zone)];
}

function scramble({ r, foods, look }) {
  const bread = foods.find((f) => f.is === 'bread'), fill = pieceFoods(foods).filter((f) => !isEgg(f)), soft = { ...(foods.some((f) => f.key === 'tofu') && !foods.some(isEgg) ? ART.tofu : onlyWhites(foods) ? ART['egg-white'] : ART.curds), key: 'curds', grams: 180 };
  const cy = bread ? 54 : 47, zone = inOval(CX, cy, 34, bread ? 25 : 28);
  let food = bread ? Array.from({ length: Math.min(3, Math.max(2, slicesOf(bread))) }, (_, i) => at(34 + i * 24, 20 - (i === 1 ? 3 : 0), -22 + i * 20, 1.05, corner(bread))).join('') : '';
  food += scatter(r, [soft], zone, { gap: 0.6, max: 60, scale: 1.12 }) + scatter(r, fill, zone, { gap: 1.05, max: 18, scale: 0.95 }) + sprinkle(r, foods, zone);
  return [plate(PLATES[look % 4]), food];
}

function salad({ r, foods, look }) {
  const leaves = foods.filter((f) => f.leafy || ['cabbage', 'red-cabbage'].includes(f.key)), base = foods.find((f) => f.is === 'base' && (f.grain || f.strands || f.tubes)), rest = pieceFoods(foods).filter((f) => !leaves.includes(f)), zone = inCircle(CX, CY, IN_BOWL);
  let food = '';
  if (base) food += bedOf(r, base, CX, CY, IN_BOWL, 'b');
  else food += circ(CX, CY, IN_BOWL, leaves.length ? '#2f5b2a' : BOWLS[look % 4][2]);
  if (leaves.length) food += clip('l', `<circle cx="${CX}" cy="${CY}" r="${IN_BOWL + 2.6}"/>`, scatter(r, leaves, zone, { gap: base ? 1 : 0.58, max: base ? 12 : 70, scale: 1.12, inset: 0.35 }));
  food += scatter(r, rest, zone, { gap: leaves.length || base ? 0.93 : 0.66, max: 46 });
  food += foods.filter((f) => f.is === 'cream' && !f.faint).slice(0, 2).map((f, i) => (f.key === 'mayo' ? drizzle([{ ...f, is: 'drizzle' }], CX, CY, 22, 15) : put(r, { ...f, turn: 30 }, CX + (i ? -17 : 15), CY + (i ? -14 : 13), 0, 1.35))).join('');
  food += sprinkle(r, foods, zone) + drizzle(foods, CX, CY, 24, 18);
  return [bowl(BOWLS[look % 4]), food];
}

/** Toppings in rows across a bowl of oats, yoghurt or smoothie, the bowl showing beside them. */
function rows(r, foods, turn) {
  const lanesOf = (f) => (f.r < 4.6 ? 2 : 1) + (foods.length < 2 ? 1 : 0), wide = foods.map((f) => lanesOf(f) * f.r * (f.r < 4.6 ? 1.6 : 1.86)), all = wide.reduce((a, b) => a + b, 0), fit = Math.min(1, 50 / all);
  let at0 = (foods.length < 3 ? 30 : 33) - all * fit, out = '';
  foods.forEach((food, k) => {
    const lanes = lanesOf(food), step = food.r * 1.6 * Math.max(fit, 0.8);
    for (let lane = 0; lane < lanes; lane++) {
      const off = at0 + (wide[k] * fit * (lane + 0.5)) / lanes, reach = Math.sqrt(Math.max(0, 36 ** 2 - off ** 2)) - food.r * 0.8;
      for (let along = -reach + (lane * step) / 2; along <= reach; along += step) {
        const jog = (r() - 0.5) * 1.2, a = (turn * Math.PI) / 180;
        out += at(CX + Math.cos(a) * (off + jog) - Math.sin(a) * along, CY + Math.sin(a) * (off + jog) + Math.cos(a) * along, (food.turn ? 0 : turn) + (r() - 0.5) * 50, Math.max(fit, 0.82), food.draw(r, Math.round(along / step) + 40));
      }
    }
    at0 += wide[k] * fit;
  });
  return out;
}

function creamy({ r, foods, look }, kind) {
  const milk = foods.filter((f) => ['milk', 'yogurt', 'cocoa', 'choc-powder', 'cinnamon', 'coffee'].includes(f.key)), thick = foods.find((f) => f.key === 'cottage-cheese') && kind === 'yogurt' ? foods.find((f) => f.key === 'cottage-cheese') : null;
  const colour = kind === 'smoothieBowl' ? drinkColour(foods) : kind === 'oats' ? mix([['#f0dfb9', 3], [blend(milk) || '#f0dfb9', 1.4]]) : blend(foods.filter((f) => ['cocoa', 'choc-powder', 'coffee'].includes(f.key)), [['#fdfaf1', 900]]);
  const dark = darker(colour, 0.2), light = lighter(colour, 0.6), free = inOval(CX - 13, CY, 19, 27);
  let food = circ(CX, CY, IN_BOWL, dark) + circ(CX, CY + 0.6, IN_BOWL - 0.8, colour);
  if (thick) food += scatter(r, [{ ...thick, grams: 200 }], inCircle(CX, CY, IN_BOWL), { gap: 0.6, max: 90, scale: 0.95 });
  else if (kind === 'oats') {
    const flakes = { ...ART['oat-flakes'], grams: 100 };
    food += scatter(r, foods.some((f) => f.key === 'oats') ? [flakes] : [{ ...ART.granola, grams: 100 }], inCircle(CX, CY, IN_BOWL), { gap: 1.02, max: 80 });
  } else food += swirl(CX - 4, CY + 2, 25, dark, 2.4, 0.5) + swirl(CX - 4, CY, 25, light, 2.4, 0.9);
  const scoops = foods.filter((f) => f.is === 'cream' && f !== thick && !f.faint && !(kind === 'yogurt' && f.key === 'yogurt') && !(kind === 'smoothieBowl' && f.key === 'yogurt'));
  const tops = foods.filter((f) => f.draw && (!f.is || (f.big && f.key !== 'granola') || (f.key === 'granola' && (kind !== 'oats' || foods.some((o) => o.key === 'oats'))) || f.key === 'oat-flakes'));
  if (kind !== 'oats' && foods.some((f) => f.key === 'oats')) tops.push({ ...ART.granola, key: 'granola', grams: 30 });
  food += drizzle(foods, CX - 13, CY, 14, 21, -12);
  food += rows(r, tops.slice(0, 5), -20 + (look % 5) * 9);
  food += scoops.slice(0, 2).map((f, i) => put(r, { ...f, turn: 20 }, CX - 17 - i * 3, CY + (i ? -14 : 10), 0, 1.5)).join('');
  food += sprinkle(r, foods.filter((f) => !tops.includes(f)), tops.length ? free : inCircle(CX, CY, 32), 1.1);
  return [bowl(BOWLS[look % 4]), food];
}

const wetTint = (foods, most) => { const wet = foods.filter((f) => (f.is === 'wet' || f.glaze) && !['milk', 'stock'].includes(f.key) && f.tint); if (!wet.length) return null; return [wet.some((f) => f.key === 'passata' || f.key === 'red-curry') ? '#e8703a' : blend(wet), Math.min(most, wet.reduce((sum, f) => sum + (f.tint[1] * f.grams) / 900, 0.08))]; };

function grainBowl({ r, foods, look }) {
  const base = foods.find((f) => f.grain) || foods.find((f) => f.is === 'base' && (f.strands || f.tubes)) || { ...ART.rice, key: 'rice' };
  const sauce = foods.find((f) => f.key === 'passata' || f.key === 'red-curry'), tops = pieceFoods(foods);
  tops.push(...foods.filter((f) => f.is === 'cream' && !f.faint && f.key !== 'mayo'), ...foods.filter((f) => ['kimchi'].includes(f.key) && !tops.includes(f)));
  const egg = tops.find((f) => f.key === 'eggs'), shown = tops.filter((f) => f !== egg).slice(0, 7), pour = foods.filter((f) => f.is === 'drizzle' || f.key === 'mayo' || f.key === 'soy-sauce' || f.key === 'miso').map((f) => ({ ...f, is: 'drizzle' }));
  let food = bedOf(r, base, CX, CY, IN_BOWL, 'b', sauce ? ['#e8703a', 0.5] : null);
  food += sections(r, shown, CX, CY, IN_BOWL, { open: shown.length < 3 ? 0.4 : shown.length < 5 ? 0.24 : 0.14, start: -Math.PI * (0.6 + (look % 4) * 0.12), scale: 1.04 });
  if (egg) food += put(r, egg, CX, CY, 0, 1.5);
  return [bowl(BOWLS[look % 4]), food + drizzle(pour.slice(0, 1), CX, CY, 24, 17) + sprinkle(r, foods, inCircle(CX, CY, 30))];
}

function curry({ r, foods, look }) {
  const base = foods.find((f) => f.grain), bread = foods.find((f) => f.is === 'bread'), wet = foods.filter((f) => f.is === 'wet' || f.key === 'spice' || f.key === 'red-lentils' || f.key === 'tomato');
  const colour = wet.length ? blend(wet, [['#e0a23c', 60]]) : '#dba043', dark = darker(colour, 0.28), zone = inCircle(CX, CY, IN_BOWL), edge = base ? CX - 13 : 0;
  const sauceZone = { ...zone, x: base ? edge : zone.x, w: base ? CX + IN_BOWL - edge : zone.w, holds: (x, y, room) => zone.holds(x, y, room) && (!base || x - room > edge + Math.sin(y / 9) * 2.5 - 3) };
  let food = bread ? at(24, 21, -32, 0.98, bread.shape === 'naan' || bread.soft ? flatbread(r, bread) : slice(r, bread)) : '';
  let inner = circ(CX, CY, IN_BOWL, dark) + circ(CX, CY + 0.8, IN_BOWL - 0.8, colour) + swirl(CX + 14, CY + 4, 17, lighter(colour, 0.35), 2.2, 0.55);
  inner += scatter(r, pieceFoods(foods).map((f) => (f.key === 'red-lentils' ? { ...f, most: 9 } : f)), sauceZone, { gap: 0.9, max: 26 });
  const cream = foods.find((f) => f.creamy && f.is === 'wet'), spoon = foods.find((f) => f.key === 'yogurt');
  if (spoon) inner += put(r, { ...spoon, turn: 20 }, CX + (base ? 22 : 10), CY - 17, 0, 1.25);
  else if (cream) inner += line(`M${CX + 4} ${CY + 25}C${CX + 14} ${CY + 14} ${CX + 20} ${CY + 30} ${CX + 27} ${CY + 14}`, '#fffaf0', 2, 'stroke-opacity=".850"');
  if (base) {
    const d = `M${edge} ${CY - 44}C${edge + 9} ${CY - 26} ${edge - 5} ${CY - 12} ${edge + 4} ${CY + 2}S${edge - 4} ${CY + 24} ${edge + 5} ${CY + 44}H0V${CY - 44}Z`;
    const g = grains(r, base, { x: CX - IN_BOWL, y: CY - IN_BOWL, w: edge + 9 - (CX - IN_BOWL), h: IN_BOWL * 2, holds: () => true });
    inner += clip('s', `<path d="${d}"/>`, path(d, darker(g.bed, 0.12)) + g.inner) + line(d.slice(0, d.indexOf('H')), dark, 1.2, 'stroke-opacity=".400"');
  }
  food += clip('b', `<circle cx="${CX}" cy="${CY}" r="${IN_BOWL}"/>`, inner) + sprinkle(r, foods.filter((f) => !f.faint), sauceZone);
  // Bread leans on the rim, so the bowl goes in front of it
  if (!bread) return [bowl(BOWLS[look % 4]), food];
  const cut = food.indexOf('<clipPath id="b"');
  return [bowl(BOWLS[look % 4]), food.slice(0, cut) + bowl(BOWLS[look % 4], CX + 3, CY + 2, 42).replace(/<ellipse[^>]*opacity[^>]*>/, '') + at(3, 2, 0, 1, food.slice(cut))];
}

function soup({ r, foods, look }, { thick }) {
  const bread = foods.find((f) => f.is === 'bread'), base = foods.find((f) => f.is === 'base');
  const colour = blend(foods.filter((f) => f.tint && !['yogurt', 'chickpeas'].includes(f.key)), [['#e0b05c', 40]]), dark = darker(colour, 0.25), zone = inCircle(CX, CY, 35), pieces = pieceFoods(foods);
  let food = circ(CX, CY, IN_BOWL, dark) + circ(CX, CY + 0.8, IN_BOWL - 0.8, colour) + swirl(CX - 2, CY, 22, lighter(colour, 0.4), 2.4, 0.6);
  if (base && base.grain) food += clip('b', `<circle cx="${CX - 15}" cy="${CY - 6}" r="15"/>`, bedOf(r, base, CX - 15, CY - 6, 15, 'c'));
  else if (base && base.tubes) food += scatter(r, [{ r: 4.6, grams: 100, draw: () => line('M-3.600 0H3.600', '#c48a28', 4) + line('M-3.600 -.300H3.600', '#f8de90', 2.900) }], zone, { gap: 1.2, max: 14 });
  food += scatter(r, pieces, zone, { gap: thick ? 0.84 : 1.12, max: thick ? 36 : 22, scale: 0.96 });
  const spoon = foods.find((f) => f.key === 'yogurt'), cream = foods.find((f) => f.creamy && f.is === 'wet');
  if (spoon) food += put(r, { ...spoon, turn: 20 }, CX + 4, CY - 2, 0, 1.35);
  else if (cream) food += line(`M${CX - 20} ${CY + 14}C${CX - 8} ${CY + 2} ${CX - 2} ${CY + 24} ${CX + 10} ${CY + 12}S${CX + 20} ${CY + 14} ${CX + 24} ${CY + 6}`, '#fffaf0', 2.2, 'stroke-opacity=".900"');
  food += sprinkle(r, foods, zone);
  if (bread) food += at(96, 73, 18, 1.12, corner(bread)) + at(104, 58, 40, 1.02, corner(bread));
  return [bowl(BOWLS[look % 4]), food];
}

function noodleSoup({ r, foods, look }) {
  const base = foods.find((f) => f.strands) || { ...ART.noodles, key: 'noodles' }, wet = foods.filter((f) => f.is === 'wet' || f.key === 'spice');
  const colour = blend(wet, [['#e6b04c', 60]]), dark = darker(colour, 0.25), tops = [...pieceFoods(foods)].slice(0, 7), eggs = tops.find((f) => f.key === 'half-egg'), rest = tops.filter((f) => f !== eggs);
  let food = circ(CX, CY, IN_BOWL, dark) + circ(CX, CY + 0.8, IN_BOWL - 0.8, colour) + swirl(CX, CY, 32, lighter(colour, 0.35), 2, 0.5);
  food += clip('b', `<circle cx="${CX}" cy="${CY}" r="${IN_BOWL}"/>`, at(0, 0, 0, 1, bedOf(r, base, CX - 3, CY + 2, 27, 'c', [colour, 0.16])));
  food += sections(r, rest, CX, CY, 37, { open: rest.length < 3 ? 0.45 : 0.24, start: -Math.PI * (0.5 + (look % 4) * 0.12), scale: 1 });
  if (eggs) for (let i = 0; i < Math.min(eggs.count + 1, 3); i++) food += at(CX - 9 + i * 12, CY + 6 + (i % 2) * 4, -14 + i * 14, 1.1, eggs.draw(r, i));
  food += foods.filter((f) => f.key === 'yogurt').map((f) => put(r, { ...f, turn: 20 }, CX - 2, CY + 3, 0, 1.2)).join('');
  return [bowl(BOWLS[look % 4]), food + sprinkle(r, foods, inCircle(CX, CY, 31)) + drizzle(foods, CX, CY, 20, 14)];
}

/** Everything tossed together over noodles or rice. */
function tossed({ r, foods, look, name }) {
  const base = foods.find((f) => f.strands || f.grain) || foods.find((f) => f.tubes), tint = wetTint(foods, 0.34), zone = inCircle(CX, CY, IN_BOWL - 0.5), inPan = /skillet|\bpan\b/i.test(name);
  const cx = inPan ? 54 : CX, radius = inPan ? 36 : IN_BOWL, here = inCircle(cx, CY, radius - 0.5);
  let food = base ? bedOf(r, base, cx, CY, radius, 'b', tint) : circ(cx, CY, radius, tint ? darker(tint[0], 0.2) : '#6b4a2c');
  food += scatter(r, pieceFoods(foods), base ? (inPan ? here : zone) : here, { gap: base ? 0.9 : 0.68, max: base ? 30 : 50, scale: 1.04 });
  food += foods.filter((f) => f.is === 'cream' && !f.faint).slice(0, 1).map((f) => put(r, { ...f, turn: 20 }, cx + 13, CY - 14, 0, 1.3)).join('');
  return [inPan ? pan() : bowl(BOWLS[look % 4]), food + sprinkle(r, foods, here) + drizzle(foods.filter((f) => !f.glaze), cx, CY, 24, 17)];
}

/** Rice with things through it, and an egg on top if it's a fried one. */
function riceDish({ r, foods, look }) {
  const base = foods.find((f) => f.grain) || { ...ART.rice, key: 'rice' }, tint = wetTint(foods, 0.4) || (foods.some((f) => f.key === 'spice') ? ['#e2a02e', 0.3] : null), egg = foods.find((f) => f.key === 'eggs'), placed = [];
  let food = bedOf(r, base, CX, CY, IN_BOWL, 'b', tint), top = '';
  if (egg) for (let i = 0; i < Math.min(egg.count, 2); i++) { const x = CX + (egg.count > 1 ? (i ? 13 : -13) : 0), y = CY + (i ? 5 : -3); placed.push({ x, y, room: 11 }); top += put(r, egg, x, y, i, 1.4); }
  food += top + scatter(r, pieceFoods(foods).filter((f) => f !== egg), inCircle(CX, CY, IN_BOWL - 1), { gap: 1.06, max: 30, placed });
  food += foods.filter((f) => f.is === 'cream' && !f.faint).slice(0, 1).map((f) => put(r, { ...f, turn: 20 }, CX + 14, CY + 15, 0, 1.3)).join('');
  return [bowl(BOWLS[look % 4]), food + sprinkle(r, foods, inCircle(CX, CY, 32)) + drizzle(foods, CX, CY, 22, 16)];
}

function pasta({ r, foods, look }) {
  const base = foods.find((f) => f.pasta) || foods.find((f) => f.strands || f.grain) || { ...ART.pasta, key: 'pasta' }, red = foods.find((f) => f.key === 'passata'), cream = foods.find((f) => f.creamy && f.is === 'wet') || foods.find((f) => ['yogurt', 'cream-cheese', 'cottage-cheese'].includes(f.key)), pesto = foods.find((f) => f.key === 'pesto');
  const sauce = red ? (cream ? mix([['#cf3b26', 1], ['#fdf3df', 0.8]]) : '#cf3b26') : pesto ? '#8db04e' : null, loose = ['mince', 'turkey-mince', 'lentils', 'red-lentils'], meat = foods.filter((f) => loose.includes(f.key));
  let food = bedOf(r, base, CX, CY, 35.5, 'b', sauce ? [sauce, base.strands ? 0.06 : 0.16] : cream ? ['#fdf6e6', 0.45] : null);
  if (sauce) {
    const blob = `M${CX - 23} ${CY + 2}C${CX - 27} ${CY - 15} ${CX - 9} ${CY - 25} ${CX + 5} ${CY - 21}C${CX + 21} ${CY - 23} ${CX + 28} ${CY - 6} ${CX + 23} ${CY + 7}C${CX + 21} ${CY + 21} ${CX + 3} ${CY + 25} ${CX - 8} ${CY + 21}C${CX - 20} ${CY + 21} ${CX - 25} ${CY + 12} ${CX - 23} ${CY + 2}Z`;
    food += path(blob, darker(sauce, 0.28), 'transform="translate(0 1)"') + path(blob, sauce) + swirl(CX - 3, CY - 4, 13, lighter(sauce, 0.3), 1.8, 0.5);
  }
  if (meat.length) food += scatter(r, meat, inOval(CX, CY, 21, 18), { gap: 0.72, max: 22, scale: 0.9 });
  const rest = pieceFoods(foods).filter((f) => !loose.includes(f.key) && !f.pasta);
  food += scatter(r, rest, inCircle(CX, CY, 33), { gap: 0.98, max: meat.length ? 13 : 24 }) + sprinkle(r, foods, inOval(CX, CY, 25, 22), 1.05);
  return [plate(PLATES[look % 4], CX, CY, 44), food];
}

/** Baked in the oven dish it's served from. */
function bake({ r, foods, look }) {
  const style = BOWLS[look % 4], colour = blend(foods.filter((f) => f.tint && (f.is === 'wet' || f.key === 'potato' || f.key === 'sweet-potato' || f.pasta)), [['#e9bd6a', 120]]), cheese = foods.filter((f) => f.cheese), pieces = pieceFoods(foods).filter((f) => !f.cheese), base = foods.find((f) => f.tubes || f.grain);
  const dish = shadow(CX, CY + 3, 56, 36) + rect(2, 32, 14, 26, style[2], 7) + rect(104, 32, 14, 26, style[2], 7) + rect(7, 9, 106, 73, style[2], 15) + rect(7.6, 8, 104.8, 72, style[0], 14.5) + `<rect x="9" y="9.500" width="102" height="69" rx="13.500" fill="none" stroke="${style[1]}" stroke-width="1.600"/>` + rect(13, 13.5, 94, 61, style[2], 10);
  const zone = inBox(13.5, 14, 93, 60);
  let inner = rect(13, 13.5, 94, 61, darker(colour, 0.2)) + rect(13, 14.4, 94, 60, colour);
  if (base) inner += (base.grain ? grains(r, base, zone, [colour, 0.35]) : tubes(r, base, zone, [colour, 0.25])).inner;
  inner += scatter(r, pieces, zone, { gap: 0.82, max: 60, inset: 0.4 });
  if (cheese.length) {
    const melted = Array.from({ length: 15 }, (_, i) => [17 + (i % 5) * 21.5 + r() * 9 - 4, 21 + Math.floor(i / 5) * 23 + r() * 10 - 5, 8 + r() * 6, 5 + r() * 3.5]), c = mix([[cheese[0].c[0], 2], ['#fbd77a', 1]]);
    inner += melted.map(([x, y, a, b]) => oval(x, y + 0.9, a, b, darker(c, 0.18))).join('') + melted.map(([x, y, a, b]) => oval(x, y, a, b, c)).join('');
    inner += Array.from({ length: 34 }, () => { const [x, y, a, b] = melted[Math.floor(r() * 15)]; return oval(x + (r() - 0.5) * a * 1.5, y + (r() - 0.5) * b * 1.4, 0.7 + r() * 1.5, 0.5 + r() * 0.8, r() < 0.4 ? '#a85f1c' : '#d98a2c', 'opacity=".750"'); }).join('');
  }
  return [dish, clip('d', '<rect x="13" y="13.500" width="94" height="61" rx="10"/>', inner + (cheese.length ? scatter(r, pieces, zone, { gap: 1.25, max: 26, inset: 0.8 }) : '') + sprinkle(r, foods, zone))];
}

/* The large piece on a dinner plate */
const MAINS = {
  chicken: () => path('M-25 7C-28 -4 -14 -17 6 -16C22 -16 29 -6 25 3C21 12 8 12 -4 14C-14 16 -23 15 -25 7Z', '#7b451b', 'transform="translate(0 1.800)"') + path('M-25 7C-28 -4 -14 -17 6 -16C22 -16 29 -6 25 3C21 12 8 12 -4 14C-14 16 -23 15 -25 7Z', '#dc9244') + path('M-20 3C-20 -5 -9 -13 6 -13C17 -13 23 -8 21 -3C14 -8 -8 -6 -20 3Z', '#f4c581') + line('M-15 -4L-8 11M-6 -9L3 10M4 -12L13 7M14 -11L20 2', '#7b451b', 2.6),
  steak: () => path('M-26 2C-27 -12 -10 -17 6 -15C22 -15 30 -4 25 5C20 14 4 13 -8 14C-19 14 -26 11 -26 2Z', '#33170b', 'transform="translate(0 2)"') + path('M-26 2C-27 -12 -10 -17 6 -15C22 -15 30 -4 25 5C20 14 4 13 -8 14C-19 14 -26 11 -26 2Z', '#7a4024') + line('M-24 -2C-22 -12 -8 -15 6 -13C18 -13 25 -6 23 1', '#e9c9a4', 2) + line('M-15 -6L-9 10M-5 -10L2 10M6 -11L13 8M16 -9L20 2', '#38190c', 2.8),
  pork: () => path('M-25 5C-27 -9 -12 -17 5 -15C21 -15 29 -5 25 4C20 13 5 12 -7 14C-17 15 -24 13 -25 5Z', '#8a5323', 'transform="translate(0 1.800)"') + path('M-25 5C-27 -9 -12 -17 5 -15C21 -15 29 -5 25 4C20 13 5 12 -7 14C-17 15 -24 13 -25 5Z', '#e0a870') + line('M-23 1C-20 -10 -8 -14 5 -12.500C16 -13 24 -7 22 0', '#fdebd2', 2.6) + line('M-14 -3L-8 10M-3 -8L4 9M9 -8L15 5', '#9c6230', 2.4),
  salmon: () => path('M-27 4C-27 -8 -18 -13 -4 -13H18C26 -13 28 -4 25 4C23 11 14 13 4 13H-14C-22 13 -27 11 -27 4Z', '#8f4527', 'transform="translate(0 2)"') + path('M-27 4C-27 -8 -18 -13 -4 -13H18C26 -13 28 -4 25 4C23 11 14 13 4 13H-14C-22 13 -27 11 -27 4Z', '#ee8559') + line('M-17 -9Q-22 0 -16 10M-7 -11.500Q-12 0 -6 11.500M3 -11.500Q-2 0 4 11.500M13 -11.500Q8 0 14 10.500', '#fcd2bb', 1.7) + line('M-22 -4C-19 -10 -10 -11 -2 -11H14', '#f9b797', 1.8, 'stroke-opacity=".700"'),
  'white-fish': () => path('M-28 3C-24 -10 -10 -14 6 -13C18 -13 27 -6 28 0C24 9 10 13 -4 13C-16 13 -25 10 -28 3Z', '#a98548', 'transform="translate(0 1.800)"') + path('M-28 3C-24 -10 -10 -14 6 -13C18 -13 27 -6 28 0C24 9 10 13 -4 13C-16 13 -25 10 -28 3Z', '#fbeecf') + line('M-15 -7Q-19 1 -14 9M-5 -11Q-10 0 -4 11.500M6 -11.500Q1 0 7 11.500M16 -9Q12 0 16 8', '#dcc190', 1.6) + [[-9, -3], [2, 4], [11, -4], [-19, 3], [20, 2]].map(([x, y]) => oval(x, y, 2.6, 1.4, '#e0ad5c', 'opacity=".700"')).join(''),
};
MAINS.sausage = () => [-7, 6].map((y, i) => line(`M-20 ${y + 2}Q0 ${y - 5 + i * 9} 20 ${y + 1}`, '#5c2b12', 11) + line(`M-20 ${y + 1}Q0 ${y - 6 + i * 9} 20 ${y}`, '#b0643a', 9) + line(`M-18 ${y - 1}Q0 ${y - 8 + i * 9} 16 ${y - 1.5}`, '#e0a070', 1.8, 'stroke-opacity=".800"') + line(`M-10 ${y - 4 + i * 5}l3 6M1 ${y - 5 + i * 6}l3 6M12 ${y - 4 + i * 5}l3 6`, '#6d3416', 1.6)).join('');
const crumbed = (r) => MAINS.chicken().replace(/<path d="M-15 -4[^>]*>/, '').replace('#dc9244', '#d9962f') + Array.from({ length: 34 }, () => { const a = r() * TAU, far = Math.sqrt(r()); return circ(Math.cos(a) * far * 22, Math.sin(a) * far * 11.500 - 1, 0.9, r() < 0.5 ? '#f6cf82' : '#a9661a'); }).join('');

/** A dinner plate: the main piece in front, what goes with it behind. Without a main piece, one heap of each. */
function onPlate({ r, foods, look, name }) {
  const main = foods.find((f) => f.main), base = foods.find((f) => f.is === 'base'), breads = foods.filter((f) => f.is === 'bread'), isCrumbed = /schnitzel|crumbed|parmi|parma|katsu/i.test(name), mash = /\bmash/i.test(name);
  const sides = foods.filter((f) => f !== main && f !== base && ((f.draw && (!f.is || f.big || (f.is === 'cream' && !f.faint))) || (f.fruit && f.draw && !['lemon', 'lime'].includes(f.key)))).slice(0, main ? 5 : 6);
  let food = '';
  const heap = (f, x, y, radius) => (mash && ['potato', 'sweet-potato', 'pumpkin'].includes(f.key)
    ? circ(x, y + 1, radius, darker(f.c[0], 0.22)) + circ(x, y, radius - 0.4, lighter(f.c[0], 0.3)) + swirl(x - 1, y, radius * 0.62, darker(f.c[0], 0.12), 2, 0.8)
    : f.most <= 6 ? Array.from({ length: f.most }, (_, i) => { const a = (i / f.most) * TAU - 0.7, far = f.most > 1 ? radius * 0.52 : 0; return put(r, { ...f, turn: 25 }, x + Math.cos(a) * far, y + Math.sin(a) * far, i, Math.min(2, (radius * (f.most > 1 ? 0.62 : 0.9)) / f.r)); }).join('')
    : scatter(r, [f], inCircle(x, y, radius), { gap: 0.66, max: 26, scale: 1.02, inset: 0.6 }));
  if (main) {
    const spots = [...(base ? [base] : []), ...sides], k = spots.length;
    spots.forEach((f, i) => {
      const wide = k < 2 ? 0 : 1.75 + (k > 3 ? 0.5 : 0), a = -Math.PI / 2 - wide / 2 + (k < 2 ? 0 : (wide * i) / (k - 1)), radius = k < 2 ? 19 : k < 3 ? 17 : k < 4 ? 14 : 11.5, far = k < 2 ? 14 : 23;
      const x = CX + Math.cos(a) * far * 1.08, y = CY + 4 + Math.sin(a) * far;
      food += f === base ? bedOf(r, f, x, y, radius, `b${i}`) : heap(f, x, y, radius);
    });
    const big = MAINS[main.main] || MAINS.chicken;
    food += at(CX, CY + 17, -7, 1.02, isCrumbed && main.main === 'chicken' ? crumbed(r) : big(r));
    food += drizzle(foods.map((f) => (f.key === 'soy-sauce' ? { ...f, is: 'none' } : f)), CX, CY + 16, 16, 7, 0) + sprinkle(r, foods.filter((f) => !sides.includes(f)), inOval(CX, CY + 14, 21, 9));
  } else {
    const spots = [...(base ? [base] : []), ...breads.slice(0, 1), ...sides], k = spots.length || 1, far = k < 2 ? 0 : k < 3 ? 17 : k < 5 ? 20 : 23, radius = k < 2 ? 27 : k < 3 ? 17.5 : k < 4 ? 16 : k < 5 ? 14 : 11.6;
    spots.forEach((f, i) => {
      const a = (k === 2 ? Math.PI : -Math.PI / 2) + (i / k) * TAU, x = CX + Math.cos(a) * far, y = CY + Math.sin(a) * far;
      if (f === base && (f.grain || f.strands || f.tubes)) food += bedOf(r, f, x, y, radius, `b${i}`);
      else if (f === base) food += circ(x, y, radius, f.c[0]);
      else if (f.is === 'bread') food += at(x, y, -10, radius / 25, f.shape === 'chips' ? scatter(r, [f], inCircle(0, 0, 24), { gap: 0.6, max: 20 }) : f.soft || f.shape === 'naan' ? flatbread(r, f) : slice(r, f));
      else food += heap(f, x, y, radius);
    });
    food += drizzle(foods, CX, CY, 17, 12) + sprinkle(r, foods.filter((f) => !sides.includes(f)), inCircle(CX, CY, 28));
  }
  return [plate(PLATES[look % 4], CX, CY, 44), food];
}

/** Everything roasted on one tray. */
function traybake({ r, foods }) {
  const dish = shadow(CX, CY + 3, 57, 37) + rect(3, 8, 114, 75, '#8b98a2', 9) + rect(3.6, 7, 112.8, 74, '#c3cdd4', 8.6) + rect(7, 10.5, 106, 67, '#7d8a94', 6) + rect(7.6, 11.6, 104.8, 65.4, '#98a5ae', 5.6);
  const main = foods.find((f) => f.main), rest = pieceFoods(foods).filter((f) => f !== main), placed = [];
  let food = '';
  if (main) [[36, 32, -12], [82, 57, 10]].forEach(([x, y, turn]) => { placed.push({ x: x - 13, y, room: 12 }, { x: x + 13, y, room: 12 }, { x, y, room: 13 }); food += at(x, y, turn, 0.84, (MAINS[main.main] || MAINS.chicken)(r)); });
  return [dish, food + scatter(r, rest, inBox(8, 12, 104, 64), { gap: 0.86, max: 60, placed }) + sprinkle(r, foods, inBox(10, 14, 100, 60)) + drizzle(foods, CX, CY, 34, 20)];
}

function pizza({ r, foods }) {
  const bread = breadOf(foods, 'naan'), red = foods.find((f) => f.key === 'passata') || !foods.some((f) => ['pesto', 'cream', 'cream-cheese', 'hummus'].includes(f.key)), under = foods.find((f) => ['pesto', 'cream-cheese', 'hummus'].includes(f.key)), sauce = red ? '#cf3b26' : under ? under.c[0] : '#fdf3df', cheese = foods.filter((f) => f.cheese && f.is !== 'dust'), zone = inCircle(CX, CY, 34);
  const board = shadow(CX, CY + 2, 44, 44) + circ(CX, CY, 44, '#8a5b30') + circ(CX, CY - 0.7, 43.4, '#b9814a') + line(`M${CX - 38} ${CY - 12}H${CX + 38}M${CX - 41} ${CY + 6}H${CX + 41}M${CX - 34} ${CY + 24}H${CX + 34}`, '#a06c39', 1);
  let food = circ(CX, CY + 1, 41, darker(bread.c[1], 0.2)) + circ(CX, CY, 41, bread.c[1]) + circ(CX, CY, 39.6, bread.c[0]) + circ(CX, CY, 35, sauce);
  if (cheese.length) for (let i = 0; i < 15; i++) { const a = r() * TAU, far = Math.sqrt(r()) * 28, s = 6 + r() * 4, c = cheese[i % cheese.length]; food += oval(CX + Math.cos(a) * far, CY + Math.sin(a) * far, s, s * 0.72, mix([[c.c[0], 3], ['#fbe08c', 1]]), 'opacity=".920"'); }
  food += scatter(r, pieceFoods(foods).filter((f) => !cheese.includes(f)), zone, { gap: 0.98, max: 30 }) + sprinkle(r, foods, zone) + drizzle(foods, CX, CY, 22, 16);
  return [board, food + line(`M${CX - 41} ${CY}H${CX + 41}M${CX - 20.5} ${CY - 35.5}L${CX + 20.5} ${CY + 35.5}M${CX + 20.5} ${CY - 35.5}L${CX - 20.5} ${CY + 35.5}`, '#7a3d16', 0.9, 'stroke-opacity=".450"')];
}

function pancakes({ r, foods, look }) {
  const cakes = breadOf(foods, 'pancakes'), top = pieceFoods(foods).filter((f) => !isEgg(f)), savoury = foods.some((f) => f.main || ['peas', 'corn', 'zucchini', 'salmon'].includes(f.key)), syrup = foods.find((f) => f.is === 'drizzle') || foods.find((f) => f.key === 'jam'), scoop = foods.find((f) => f.is === 'cream' && !f.faint && f !== syrup);
  const [c, crust] = foods.some((f) => ['cocoa', 'choc-powder'].includes(f.key)) ? ['#a9744a', '#5f3a1c'] : cakes.c, count = 4;
  let food = '';
  for (let i = 0; i < count; i++) {
    const y = 72 - i * 10.5, x = CX + (i % 2 ? 1.6 : -1.4);
    food += rect(x - 37, y - 5, 74, 11.5, crust, 5.6) + rect(x - 36.6, y - 1.4, 73.2, 4, lighter(c, 0.45), 2);
    food += oval(x, y - 5, 37, 11, crust) + oval(x, y - 5.4, 35.4, 9.8, c);
    if (savoury) food += scatter(r, top, inBox(x - 34, y - 2, 68, 8), { gap: 1.5, max: 6, scale: 0.55 });
  }
  const y = 72 - (count - 1) * 10.5 - 5.4;
  if (syrup) food += path(`M${CX - 26} ${y}C${CX - 24} ${y - 8} ${CX + 24} ${y - 8} ${CX + 27} ${y}C${CX + 28} ${y + 5} ${CX + 24} ${y + 6} ${CX + 23} ${y + 14}Q${CX + 20.500} ${y + 19} ${CX + 18} ${y + 13}C${CX + 16} ${y + 8} ${CX + 4} ${y + 9} ${CX + 1} ${y + 11}V${y + 24}Q${CX - 1.500} ${y + 28} ${CX - 4} ${y + 24}V${y + 11}C${CX - 8} ${y + 8} ${CX - 15} ${y + 8} ${CX - 17} ${y + 11}Q${CX - 19} ${y + 17} ${CX - 22} ${y + 12}C${CX - 23} ${y + 6} ${CX - 27} ${y + 5} ${CX - 26} ${y}Z`, syrup.c[0], `stroke="${syrup.c[1]}" stroke-width=".800"`);
  if (scoop) food += at(CX - 9, y - 4, 0, 1.9, scoop.draw(r, 0));
  food += scatter(r, top.length ? top : [{ ...ART.butter, is: null, grams: 10 }], inOval(CX + (scoop ? 6 : 0), y - 4, 24, 9), { gap: 0.7, max: top.length ? 14 : 1, scale: 1.1, inset: 0.3 }) + sprinkle(r, foods, inOval(CX, y - 1, 26, 6));
  return [stand(PLATES[look % 4], 54, 78), food];
}

/** Rice paper rolls: the filling shows through. */
function rolls({ r, foods }) {
  const fill = pieceFoods(foods), base = foods.find((f) => f.strands || f.grain);
  const one = (id) => clip(id, '<rect x="-27" y="-10.500" width="54" height="21" rx="9.500"/>', rect(-27, -10.5, 54, 21, base ? base.c[0] : '#f3efe2') + scatter(r, fill, inBox(-25, -9, 50, 18), { gap: 0.74, max: 20, scale: 0.9, inset: 0.4 }) + rect(-27, -10.5, 54, 21, '#ffffff', 0, 'opacity=".220"')) + `<rect x="-27" y="-10.500" width="54" height="21" rx="9.500" fill="none" stroke="#ffffff" stroke-opacity=".900" stroke-width="1.500"/>` + line('M-20 -7H8', '#ffffff', 2, 'stroke-opacity=".700"');
  const dip = foods.find((f) => f.is === 'drizzle') || foods.find((f) => f.key === 'soy-sauce') || foods.find((f) => f.key === 'peanut-butter');
  return [platter(['#3f7d6b', '#2f6355', '#cfe5dc']), at(50, 25, -10, 1, one('p')) + at(56, 46, -10, 1, one('q')) + at(62, 67, -10, 1, one('s')) + (dip ? circ(98, 34, 12, '#d8cba8') + circ(98, 33.4, 11.4, '#fbf5e6') + circ(98, 34, 8.6, dip.c[0]) : '')];
}

function sushi({ r, foods, look }) {
  const fill = pieceFoods(foods).filter((f) => f.key !== 'nori'), rice = foods.find((f) => f.grain) || { ...ART.rice, key: 'rice' };
  const one = (id) => circ(0, 1.4, 14.4, '#0c1f19') + circ(0, 0, 14.4, '#1d4238') + (id === 'm0' ? `<g id="rice">${bedOf(r, rice, 0, 0, 12.6, id)}</g>` : '<use href="#rice"/>') + scatter(r, fill, inCircle(0, 0, 8), { gap: 0.66, max: 6, scale: 0.72, inset: 0.4 });
  return [platter(PLATES[look % 4]), [[28, 34], [60, 27], [92, 34], [43, 61], [77, 61]].map(([x, y], i) => at(x, y, 0, 1, one(`m${i}`))).join('') + sprinkle(r, foods, inOval(CX, CY, 40, 24))];
}

/** Balls, bars and muffins, with bits of what's in them. */
function baked({ r, foods, look }, shape) {
  const colour = blend(foods.filter((f) => f.tint && (!f.fruit || ['banana', 'dates'].includes(f.key)) && !['yogurt', 'milk', 'cottage-cheese'].includes(f.key)), [['#d9a866', 160]]), dark = darker(colour, 0.35), bits = foods.filter((f) => f.draw && !f.faint && !f.fine && !isEgg(f) && f.is !== 'cream'), flakes = foods.some((f) => f.key === 'oats') ? [{ ...ART['oat-flakes'], key: 'oat-flakes', grams: 40 }] : [];
  const all = [...bits, ...flakes], specks = foods.filter((f) => f.fine);
  if (shape === 'bites') {
    const ball = () => circ(0, 1.2, 13.6, dark) + circ(0, 0, 13, colour) + scatter(r, all, inCircle(0, 0, 12), { gap: 1.05, max: 9, scale: 0.55 }) + sprinkle(r, specks, inCircle(0, 0, 11), 0.8) + line('M-7.500 -4.500A9 9 0 0 1 -1 -9', '#ffffff', 2, 'stroke-opacity=".400"');
    return [platter(PLATES[look % 4]), [[36, 32], [66, 26], [91, 42], [49, 58], [77, 63]].map(([x, y]) => at(x, y, 0, 1.06, ball())).join('')];
  }
  if (shape === 'bars') {
    const bar = () => rect(-27, -9, 54, 21, dark, 4) + rect(-27, -10.5, 54, 19, colour, 4) + scatter(r, all, inBox(-26, -10, 52, 18), { gap: 0.98, max: 22, scale: 0.6 }) + sprinkle(r, specks, inBox(-24, -9, 48, 16), 0.9) + drizzle(foods, 0, -1, 20, 5, 0);
    return [platter(PLATES[look % 4]), at(50, 25, -9, 1, bar()) + at(63, 46, -9, 1, bar()) + at(56, 68, -9, 1, bar())];
  }
  const muffin = () => path('M-14 2L-10.500 24Q0 27 10.500 24L14 2Z', '#d9b98a') + line('M-8 4L-6 24M0 5V25M8 4L6 24', '#a9824f', 1.2) + path('M-17 4C-20 -7 -10 -17 0 -17C10 -17 20 -7 17 4Q0 9 -17 4Z', dark, 'transform="translate(0 1.200)"') + path('M-17 4C-20 -7 -10 -17 0 -17C10 -17 20 -7 17 4Q0 9 -17 4Z', colour) + scatter(r, all, inOval(0, -5, 15, 10), { gap: 0.98, max: 9, scale: 0.74 });
  return [stand(PLATES[look % 4], 55), at(27, 53, 0, 0.98, muffin()) + at(93, 53, 0, 0.98, muffin()) + at(60, 54, 0, 1.14, muffin())];
}

function skewers({ r, foods, look }) {
  const on = pieceFoods(foods).filter((f) => f.r >= 5 && !f.leafy), base = foods.find((f) => f.grain), rest = pieceFoods(foods).filter((f) => !on.includes(f));
  let food = base ? bedOf(r, base, CX, CY + 2, 27, 'b') : '';
  food += scatter(r, rest, inOval(CX, CY, 38, 24), { gap: 0.8, max: 20 });
  [-19, 0, 19].forEach((dy, row) => {
    let one = line('M-52 0H52', '#b98a4c', 2.2) + line('M-52 -.500H52', '#e8c78c', 0.9), x = -34;
    for (let i = 0; x < 36 && on.length; i++) { const f = on[(i + row) % on.length]; one += at(x, 0, 0, 1.12, f.draw(r, i)); x += f.r * 1.95; }
    food += at(CX, CY + dy, -8, 1, one);
  });
  return [platter(PLATES[look % 4]), food + drizzle(foods, CX, CY, 32, 20) + sprinkle(r, foods, inOval(CX, CY, 36, 24))];
}

const SHELLS = [['sweet-potato', '#8d3f3a', '#f39a48', '#fbbd7e'], ['potato', '#a8763a', '#f6e29e', '#fdf3cc'], ['capsicum', '#b3241d', '#e2402f', '#f58a72'], ['zucchini', '#3f7a26', '#dfe9a6', '#f3f6d2'], ['eggplant', '#3a1a46', '#d9c49a', '#efe2c0'], ['mushroom', '#7d5b3b', '#c9a67e', '#e6d1b4']];

/** Filled potatoes, capsicums and other vegetables. */
function stuffed({ r, foods, look, name }) {
  const lower = name.toLowerCase(), [key, skin, flesh, light] = SHELLS.find(([k]) => lower.includes(k.replace('-', ' '))) || SHELLS.find(([k]) => foods.some((f) => f.key.includes(k))) || SHELLS[1];
  const fill = pieceFoods(foods).filter((f) => !f.key.includes(key)), d = 'M-24 0C-24 -11 -12 -16 0 -16C12 -16 24 -11 24 0C24 11 12 16 0 16C-12 16 -24 11 -24 0Z', rice = foods.find((f) => f.grain), scoop = foods.find((f) => f.is === 'cream' && !f.faint);
  const one = (id) => path(d, darker(skin, 0.25), 'transform="translate(0 2)"') + path(d, skin) + path(d, flesh, 'transform="scale(.870)"') + path(d, light, 'transform="scale(.700)"')
    + (rice ? at(0, 0, 0, 1, bedOf(r, rice, 0, 0, 11, id)) : '') + scatter(r, fill, inOval(0, 0, 18.5, 11.5), { gap: 0.78, max: 20, scale: 0.92, inset: 0.45 }) + (scoop ? at(3, -2, 0, 1.05, scoop.draw(r, 0)) : '') + sprinkle(r, foods, inOval(0, 0, 15, 9)) + drizzle(foods, 0, 0, 13, 7);
  return [platter(PLATES[look % 4]), at(38, 34, -14, 1.14, one('t')) + at(82, 57, -14, 1.14, one('u'))];
}

function nachos({ r, foods, look }) {
  const chips = { ...ART.chips, key: 'chips', grams: 200 }, zone = inOval(CX, CY, 47, 31), cheese = foods.filter((f) => f.cheese), sauce = foods.find((f) => f.key === 'passata');
  let food = scatter(r, [chips], zone, { gap: 0.56, max: 90, scale: 1.25, inset: 0.4 });
  if (sauce) food += scatter(r, [{ ...ART.salsa, grams: 100 }], inOval(CX, CY, 32, 20), { gap: 1.1, max: 6, scale: 1.2 });
  food += scatter(r, [...pieceFoods(foods).filter((f) => !cheese.includes(f)), ...cheese], inOval(CX, CY, 36, 23), { gap: 0.84, max: 36 });
  food += foods.filter((f) => f.is === 'cream' && !f.faint).slice(0, 2).map((f, i) => put(r, { ...f, turn: 20 }, CX + (i ? -14 : 12), CY + (i ? 9 : -5), 0, 1.5)).join('');
  return [platter(PLATES[look % 4]), food + sprinkle(r, foods, inOval(CX, CY, 34, 21))];
}

const DISHES = {
  toast, wrap, tacos, smoothie, layers, omelette, frittata, shakshuka, scramble, salad, grainBowl, curry, noodleSoup, riceDish, pasta, bake, traybake, pizza, pancakes, rolls, sushi, skewers, stuffed, nachos,
  sandwich: (m) => stacked(m, { bun: false }), burger: (m) => stacked(m, { bun: true }),
  pocket: (m) => pockets(m, { count: 2, wide: 53, fallback: 'pita' }),
  oats: (m) => creamy(m, 'oats'), yogurt: (m) => creamy(m, 'yogurt'), smoothieBowl: (m) => creamy(m, 'smoothieBowl'),
  soup: (m) => soup(m, { thick: false }), stew: (m) => soup(m, { thick: true }), stirfry: tossed, noodles: tossed,
  bites: (m) => baked(m, 'bites'), bars: (m) => baked(m, 'bars'), muffins: (m) => baked(m, 'muffins'), plate: onPlate,
};

/** The ingredients again, laid out beside the dish, for the wide picture on a recipe. */
function aside(r, foods) {
  const shown = foods.filter((f) => f.draw && !f.fine && !f.faint).slice(0, 8), spots = [[-19, 24], [139, 22], [-20, 56], [140, 54], [-19, 84], [139, 84], [-47, 40], [167, 40]];
  return shown.map((f, i) => { const [x, y] = spots[i], big = 1.18, few = f.r > 6.4 ? 2 : 3; return Array.from({ length: few }, (_, k) => at(x + [0, f.r * 1.5, f.r * 0.7][k] * (x < 0 ? -1 : 1), y + [0, 2.5, -f.r * 1.5][k], turnOf(r, f) * 0.5, big, f.draw(r, k))).join(''); }).join('');
}

/** A drawing as the address of an image. `box` is the part of it that's shown. */
export const imageOf = (inner, box) => `data:image/svg+xml,${`<svg xmlns='http://www.w3.org/2000/svg' viewBox='${box}'>${inner}</svg>`.replace(/"/g, "'").replace(/ \/>/g, '/>').replace(/(\.\d*?[1-9])0+(?=\D)|\.0+(?=\D)/g, '$1').replace(/%/g, '%25').replace(/#/g, '%23').replace(/</g, '%3C').replace(/>/g, '%3E')}`;

const image = (inner, wide) => imageOf(inner, wide ? '-54 -3 228 98' : '0 -3 120 95');

const MOST = 120, made = new Map();
const signature = (meal, wide) => JSON.stringify([wide, meal?.name, meal?.description, (meal?.items || meal?.ingredients || []).map((i) => (typeof i === 'string' ? i : [i?.key || i?.name || i?.ingredient, i?.qty_value ?? i?.qty ?? i?.quantity, i?.unit || i?.qty_unit]))]);

/**
 * A meal's picture as two images on top of each other: { kind, dish, food }. Without the food it's the empty plate.
 * @param {object} meal - With its name and items, as in a plan
 * @param {{ wide?: boolean }} options - wide: with the ingredients beside the dish
 */
export function pictureOf(meal, { wide = false } = {}) {
  const key = signature(meal, wide);
  let picture = made.get(key);
  if (picture) return picture;
  try {
    const { kind, foods, name } = readMeal(meal), r = dice(name + foods.map((f) => f.key).join());
    const look = Math.floor(r() * 1000), [dish, food] = (DISHES[kind] || onPlate)({ r, foods, look, name });
    picture = { kind, dish: image(dish, wide), food: foods.length ? image(food + (wide && kind !== 'smoothie' ? aside(r, foods) : ''), wide) : null };
  } catch (error) {
    // A meal can always be read without its picture
    console.error(`No picture for "${meal?.name}":`, error);
    picture = { kind: 'plate', dish: image(plate(PLATES[0], CX, CY, 44), wide), food: null };
  }
  if (made.size >= MOST) made.delete(made.keys().next().value);
  made.set(key, picture);
  return picture;
}

// For the pictures of the steps: see stepArt.js
export { bedOf, blend, bowl, inBox, inCircle, inOval, onlyWhites, pan, pieceFoods, put, scatter, sections, shadow, slice, sprinkle, swirl };
