// web/src/prep/stepArt.js
// The picture beside a step of a recipe: the pan, pot, board, bowl or tray it's done in, seen from above, with the foods that
// are in it by then. Made from the same drawings as the meals, so it costs nothing and never waits.
import { ART, at, ball, chunk, circ, crumbs, darker, dice, lighter, line, mix, oval, path, rect } from './dishArt.js';
import { bedOf, blend, bowl, imageOf, inBox, inCircle, inOval, pan, pieceFoods, put, scatter, sections, shadow, slice, sprinkle, swirl } from './dishes.js';
import { foodsOf } from './dishKind.js';

const CX = 62, CY = 50, R = 40, TAU = Math.PI * 2;

// On the board and in the bowl, meat is still raw
const RAW = {
  chicken: { draw: chunk(['#fbdccd', '#f7cfbd'], '#dd9f89', '#f0bba8') }, steak: { draw: chunk(['#c8433c', '#b83831'], '#7d211c', '#eab4a8') }, lamb: { draw: chunk(['#cf5a4e', '#bf4b41'], '#862a22', '#f0c4b8') },
  pork: { draw: chunk(['#f4bdac', '#eead9b'], '#c97f6c', '#fbe5dc') }, mince: { draw: crumbs(9, 5.6, 2, 1.6, ['#d9655d', '#c74c46', '#e78e84'], '#962e2a') }, 'turkey-mince': { draw: crumbs(9, 5.6, 2, 1.6, ['#f4c5b8', '#ebae9e', '#fadcd2'], '#c78672') },
};
const wholeEgg = (r, i) => oval(0.4, 1.4, 6.4, 8.2, '#17221d', 'opacity=".22"') + oval(0, 0, 6.3, 8.1, ['#e9b98d', '#f3d2b0', '#dfa978'][i % 3]) + line('M-3 -3.4A5.4 6.6 0 0 1 -.6 -6', '#ffffff', 1.2, 'stroke-opacity=".7"');
const BUBBLE = (x, y, q) => circ(x, y, q, '#ffffff', 'fill-opacity=".34"') + line(`M${x - q * 0.7} ${y - q * 0.2}A${q * 0.75} ${q * 0.75} 0 0 1 ${x} ${y - q * 0.72}`, '#ffffff', q * 0.28, 'stroke-opacity=".9"');

/** The foods as they look in this step. */
function foodsIn({ foods, place, vessel, text }) {
  const told = String(text).toLowerCase(), cooked = place === 'hob' || place === 'oven', shaped = /\b(kofta|meat ?balls?|patt(y|ies)|rissoles?|burgers?|koftas)\b/.test(told);
  return foodsOf({ items: foods }).map((food) => {
    if (['eggs', 'half-egg', 'curds'].includes(food.key)) {
      if (vessel === 'pot') return { ...food, draw: wholeEgg, r: 8, most: food.count || 3, is: null, tint: null };
      const key = cooked ? (/\bscrambl|\bbeaten\b|\bbeat\b|\bfold|\bstir/.test(told) ? 'curds' : 'eggs') : place === 'bowl' ? 'beaten' : 'half-egg';
      return key === 'beaten' ? { ...food, draw: null, is: 'wet', tint: ['#f8cb52', 6] } : { ...ART[key], key, grams: food.grams, count: food.count, most: { eggs: food.count || 2, 'half-egg': (food.count || 2) * 2 }[key] };
    }
    if (cooked && shaped && ['mince', 'turkey-mince', 'lamb'].includes(food.key)) return { ...ART.meatballs, key: 'meatballs', r: 9, grams: food.grams, draw: ball(8.8, ['#9c5836', '#8a4a2c'], '#532413', (q) => line(`M${-q * 0.5} ${q * 0.1}L${q * 0.3} ${-q * 0.45}M${-q * 0.2} ${q * 0.5}L${q * 0.6} ${-q * 0.05}`, '#5f2e18', q * 0.14)) };
    return !cooked && RAW[food.key] ? { ...food, ...RAW[food.key] } : food;
  });
}

/** What's in a round pan, pot or bowl: the water or the sauce, the rice or pasta, the pieces, the spices. */
function filled(r, foods, radius, { water = false, spread = 1 } = {}) {
  const zone = inCircle(CX, CY, radius), wet = foods.filter((f) => f.is === 'wet' && f.grams >= 12 && !f.glaze), oats = foods.find((f) => f.key === 'oats'), base = foods.find((f) => f.grain || f.strands || f.tubes), pieces = pieceFoods(foods).filter((f) => f !== base);
  // With nothing else in it, a sauce of yoghurt or hummus is what fills it
  const sauce = wet.length || oats || base || pieces.some((f) => !f.fine && !f.is) ? null : foods.filter((f) => f.is === 'cream').sort((a, b) => b.grams - a.grams)[0];
  const colour = sauce ? sauce.c[0] : wet.length ? blend(wet) : water ? '#a9d3df' : null;
  let out = '';
  if (colour) out += circ(CX, CY, radius, darker(colour, 0.22)) + circ(CX, CY + 0.7, radius - 0.7, colour) + swirl(CX - 2, CY, radius * 0.62, lighter(colour, 0.45), 2.2, 0.5);
  if (oats && colour) out += circ(CX, CY, radius - 0.7, mix([['#f0dfb9', 3], [colour, 1]])) + scatter(r, [{ ...ART['oat-flakes'], grams: 100 }], zone, { gap: 0.9, max: 70, scale: 1.15 });
  else if (oats) out += scatter(r, [{ ...ART['oat-flakes'], grams: 100 }], zone, { gap: 0.72, max: 130, scale: 1.3 });
  else if (base) out += bedOf(r, base, CX, CY, radius * (water ? 0.86 : 1), 'b', wet.length ? [colour, 0.4] : null);
  if (water) out += Array.from({ length: 13 }, () => { const a = r() * TAU, far = radius * (0.2 + 0.74 * Math.sqrt(r())); return BUBBLE(Math.round(CX + Math.cos(a) * far), Math.round(CY + Math.sin(a) * far), 1.4 + r() * 2.4); }).join('');
  out += scatter(r, pieces, zone, { gap: (base || colour ? 0.98 : 0.8) * spread, max: 46, scale: 1.1 });
  out += foods.filter((f) => f.is === 'cream' && !f.faint && f !== sauce).slice(0, 2).map((f, i) => put(r, { ...f, turn: 20 }, CX + (i ? -15 : 13), CY + (i ? 12 : -11), 0, 1.7)).join('');
  return out + sprinkle(r, foods, zone);
}

/** The ring under a pan, brighter as it's turned up. */
const ring = (heat) => (heat ? `<radialGradient id="h"><stop offset=".74" stop-color="#ff6a2b" stop-opacity="0"/><stop offset=".79" stop-color="#ff9a55" stop-opacity="${[0, 0.5, 0.8, 1][heat]}"/><stop offset="1" stop-color="#ff4d1c" stop-opacity="0"/></radialGradient>${circ(CX, CY, R + 13 + heat * 1.5, 'url(#h)')}`
  + `<circle cx="${CX}" cy="${CY}" r="${R + 3}" fill="none" stroke="#ffc48a" stroke-width="${0.8 + heat * 0.5}" stroke-opacity="${[0, 0.55, 0.8, 1][heat]}"/>` : '');

const turned = (deg, inner) => `<g transform="rotate(${deg} ${CX} ${CY})">${inner}</g>`;
const pot = () => shadow(CX, CY + 2, R + 1, R + 1) + turned(32, line(`M${CX + R - 2} ${CY}H${CX + R + 24}`, '#161d22', 9) + line(`M${CX + R + 4} ${CY - 1}H${CX + R + 21}`, '#46535d', 2.6) + rect(CX + R - 3, CY - 5, 9, 10, '#9fb0b9', 2.4))
  + circ(CX, CY, R + 1, '#7f9099') + circ(CX, CY - 0.6, R + 0.4, '#eef3f5') + circ(CX, CY, R - 2.6, '#6b7c86') + circ(CX, CY + 1.4, R - 4, '#3e4c55');

const spoon = (deg = -38) => turned(deg, line(`M${CX + 20} ${CY}H${CX + 62}`, '#8a5a28', 5.4) + line(`M${CX + 20} ${CY - 0.5}H${CX + 62}`, '#c98f4e', 3.8) + oval(CX + 15, CY, 11, 7.4, '#8a5a28') + oval(CX + 14.6, CY - 0.6, 10.2, 6.6, '#cf9857') + oval(CX + 14, CY - 0.4, 6.6, 3.8, '#b27a3c'));
const knife = () => at(CX + 47, CY + 4, 12, 1, path('M-5.6 -46C1.6 -42 5.4 -30 5.6 -12V10H-5.6Z', '#17221d', 'opacity=".25" transform="translate(1.6 2)"') + path('M-5.6 -46C1.6 -42 5.4 -30 5.6 -12V10H-5.6Z', '#e6edf0') + path('M-5.6 -46C-1.6 -36 -1 -20 -1 10H-5.6Z', '#b9c7ce') + rect(-6.2, 9, 12.4, 5, '#8b9aa2', 1.4) + rect(-6, 13, 11.6, 36, '#26180f', 4.6) + rect(-3.6, 15, 3, 31, '#5a3a22', 1.5) + [21, 31, 41].map((y) => circ(1.4, y, 1.3, '#d7e0e4')).join(''));

/** Chopped things in heaps on the board, with the knife beside them. */
function heaps(r, foods) {
  const shown = foods.filter((f) => f.draw && !f.fine && !(f.faint && f.is === 'cream')).sort((a, b) => Number(Boolean(a.is)) - Number(Boolean(b.is))).slice(0, 4);
  const spots = { 1: [[-8, 0, 32, 30]], 2: [[-20, -13, 25, 22], [2, 17, 25, 21]], 3: [[-23, -16, 22, 20], [11, -10, 19, 19], [-9, 20, 25, 18]], 4: [[-24, -18, 20, 18], [9, -20, 18, 17], [-23, 17, 20, 18], [10, 18, 18, 17]] }[shown.length] || [];
  return shown.map((food, i) => { const [x, y, rx, ry] = spots[i]; return scatter(r, [{ ...food, is: null, grams: 100 }], inOval(CX + x, CY + y, rx, ry), { gap: food.leafy ? 0.62 : 0.7, max: 26, scale: shown.length === 1 ? 1.5 : 1.2, inset: 0.5 }); }).join('');
}

const SCENES = {
  hob: ({ r, foods, vessel, heat, water }) => ring(heat) + (vessel === 'pot' ? pot() + filled(r, foods, R - 4.6, { water }) : turned(32, pan(CX, CY, R)) + filled(r, foods, R - 3.6)),
  board: ({ r, foods }) => heaps(r, foods) + knife(),
  bowl: ({ r, foods }) => {
    const inside = inCircle(CX, CY, R - 2.4), pieces = pieceFoods(foods), loose = pieces.length && !foods.some((f) => f.is === 'wet' || f.is === 'cream' || f.key === 'oats' || f.grain) && pieces.length > 1;
    return bowl(['#3a5f88', '#5580ad', '#22405f'], CX, CY, R + 3) + (loose ? sections(r, pieces.slice(0, 6), CX, CY, R - 1, { open: 0.05, scale: 1.12 }) + sprinkle(r, foods, inside) : filled(r, foods, R - 0.8)) + spoon();
  },
  oven: ({ r, foods }) => shadow(CX, CY + 3, 54, 42) + rect(CX - 53, CY - 40, 106, 80, '#1b2328', 9) + rect(CX - 52, CY - 40, 104, 78, '#55646d', 8.4) + rect(CX - 48.5, CY - 36.5, 97, 71, '#28333a', 6) + turned(-2, rect(CX - 45, CY - 33, 90, 64, '#d9c9a3', 1.6) + rect(CX - 45, CY - 33.6, 90, 64, '#f6ecd3', 1.6))
    + scatter(r, pieceFoods(foods), inBox(CX - 43, CY - 32, 86, 61), { gap: 1.02, max: 30, scale: 1.5 }) + sprinkle(r, foods, inBox(CX - 40, CY - 30, 80, 57)),
  toaster: ({ r, foods }) => { const bread = foods.find((f) => f.is === 'bread') || { ...ART.bread, key: 'bread' }, brown = { ...bread, c: [mix([[bread.c[0], 2], ['#c98a3e', 1]]), darker(bread.c[1], 0.15)] }; return at(CX - 14, CY + 10, -14, 1.45, slice(r, brown)) + at(CX + 16, CY - 8, 11, 1.45, slice(r, brown)); },
  blender: ({ r, foods }) => {
    const colour = blend(foods.filter((f) => f.tint)) || '#f3e3c0', dark = darker(colour, 0.2);
    return shadow(CX, CY + 2, R + 3, R + 3) + turned(-34, line(`M${CX + R} ${CY - 8}H${CX + R + 14}V${CY + 8}H${CX + R}`, '#22405f', 7)) + circ(CX, CY, R + 3, '#8fa9b8') + circ(CX, CY - 0.7, R + 2.2, '#e3eef3') + circ(CX, CY, R - 2, dark) + circ(CX, CY + 0.8, R - 3, colour)
      + swirl(CX, CY, 27, lighter(colour, 0.5), 3, 0.8) + swirl(CX + 1, CY + 1, 15, dark, 2.4, 0.5) + scatter(r, pieceFoods(foods).filter((f) => f.fruit || f.leafy), inCircle(CX, CY, R - 4), { gap: 1.5, max: 9, scale: 1.15 });
  },
};
SCENES.fridge = (one) => SCENES.bowl(one).replace(spoon(), '');

const MOST = 80, made = new Map();

/**
 * A step's picture as an image, or null for one that has none (the table shows the meal itself).
 * @param {object} step - From readSteps in helpers/steps.js
 */
export function pictureOfStep(step) {
  const scene = SCENES[step?.place];
  if (!scene) return null;
  const key = JSON.stringify([step.place, step.vessel, step.heat, step.text, step.foods.map((f) => [f.key || f.name, f.qty])]);
  if (made.has(key)) return made.get(key);
  let picture = null;
  try {
    const foods = foodsIn(step), water = step.vessel === 'pot' && /\b(?:water|boil)/i.test(step.text) && !foods.some((f) => f.is === 'wet' && f.grams >= 60);
    picture = imageOf(scene({ r: dice(step.text), foods, vessel: step.vessel, heat: step.heat, water }), '-2 -8 128 116');
  } catch (error) {
    console.error('No picture for a step:', error); // it can always be read without
  }
  if (made.size >= MOST) made.delete(made.keys().next().value);
  made.set(key, picture);
  return picture;
}
