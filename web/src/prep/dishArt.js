// web/src/prep/dishArt.js
// Single foods as they look on a plate: one slice, one floret, one prawn. dishes.js puts them together into meals.
// Everything is drawn around 0,0 in the units of a meal picture, which is 120 wide.

const n = (v) => Math.round(v * 10) / 10;

export const circ = (x, y, r, fill, extra = '') => `<circle cx="${n(x)}" cy="${n(y)}" r="${n(r)}" fill="${fill}" ${extra}/>`;
export const oval = (x, y, rx, ry, fill, extra = '') => `<ellipse cx="${n(x)}" cy="${n(y)}" rx="${n(rx)}" ry="${n(ry)}" fill="${fill}" ${extra}/>`;
export const rect = (x, y, w, h, fill, rx = 0, extra = '') => `<rect x="${n(x)}" y="${n(y)}" width="${n(w)}" height="${n(h)}" rx="${n(rx)}" fill="${fill}" ${extra}/>`;
export const path = (d, fill, extra = '') => `<path d="${d}" fill="${fill}" ${extra}/>`;
export const line = (d, stroke, width, extra = '') => `<path d="${d}" fill="none" stroke="${stroke}" stroke-width="${n(width)}" stroke-linecap="round" stroke-linejoin="round" ${extra}/>`;
export const at = (x, y, turn, scale, inner) => `<g transform="translate(${n(x)} ${n(y)})${turn ? ` rotate(${Math.round(turn)})` : ''}${scale !== 1 ? ` scale(${Math.round(scale * 100) / 100})` : ''}">${inner}</g>`;

/** Random numbers that are the same every time for the same text, so a meal always looks the same. */
export function dice(seed) {
  let h = 2166136261;
  for (const letter of String(seed)) h = Math.imul(h ^ letter.charCodeAt(0), 16777619);
  return () => {
    h = (h + 0x6d2b79f5) | 0;
    let t = Math.imul(h ^ (h >>> 15), 1 | h);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

/** Colours stirred together: [[colour, how much of it], …] */
export function mix(parts) {
  const total = parts.reduce((sum, [, share]) => sum + share, 0) || 1;
  const sum = [0, 0, 0];
  for (const [colour, share] of parts) rgb(colour).forEach((v, i) => { sum[i] += v * share; });
  return `#${sum.map((v) => Math.round(v / total).toString(16).padStart(2, '0')).join('')}`;
}
export const darker = (colour, by = 0.25) => mix([[colour, 1 - by], ['#2a1408', by]]);
export const lighter = (colour, by = 0.35) => mix([[colour, 1 - by], ['#ffffff', by]]);

const pick = (list, i) => list[i % list.length];
const ring = (count, fn) => Array.from({ length: count }, (_, k) => fn((k / count) * Math.PI * 2, k)).join('');
const glint = (d, w = 1, o = 0.6) => line(d, '#ffffff', w, `stroke-opacity="${o}"`);

/* ── Shapes many foods share ── */
const cube = (q, top, side, skin) => (r, i) => rect(-q, -q * 0.7, 2 * q, 1.7 * q, side, q * 0.36)
  + rect(-q * 0.94, -q * 0.92, 1.88 * q, 1.42 * q, pick(top, i), q * 0.32)
  + (skin && i % 2 === 0 ? line(`M${n(-q * 0.7)} ${n(-q * 0.82)}H${n(q * 0.7)}`, skin, q * 0.3) : '')
  + glint(`M${n(-q * 0.5)} ${n(-q * 0.45)}H0`, q * 0.2, 0.5);

const coin = (q, rim, flesh, inside, width = 0.18) => (r, i) => circ(0, q * 0.13, q, '#17221d', 'opacity=".22"') + circ(0, 0, q, rim)
  + circ(0, 0, q * (1 - width), flesh) + (inside ? inside(q, r, i) : '');

const pips = (count, colour, far, a, b) => (q) => ring(count, (t) => at(Math.cos(t) * q * far, Math.sin(t) * q * far, (t * 180) / Math.PI, 1, oval(0, 0, q * a, q * b, colour)));

const ball = (q, colours, dark, extra) => (r, i) => circ(0, 0, q, dark) + circ(-q * 0.08, -q * 0.1, q * 0.87, pick(colours, i))
  + glint(`M${n(-q * 0.48)} ${n(-q * 0.2)}A${n(q * 0.52)} ${n(q * 0.52)} 0 0 1 ${n(-q * 0.05)} ${n(-q * 0.52)}`, q * 0.22) + (extra ? extra(q, r, i) : '');

const bean = (a, b, colours, dark) => (r, i) => oval(0, 0, a, b, dark) + oval(-a * 0.05, -b * 0.14, a * 0.88, b * 0.78, pick(colours, i)) + glint(`M${n(-a * 0.45)} ${n(-b * 0.38)}H${n(a * 0.1)}`, b * 0.24, 0.5);

const rod = (l, w, colours, dark, tip) => (r, i) => line(`M${n(-l / 2)} 0Q0 ${n(l * 0.12)} ${n(l / 2)} 0`, dark, w)
  + line(`M${n(-l / 2)} ${n(-w * 0.08)}Q0 ${n(l * 0.12 - w * 0.08)} ${n(l / 2)} ${n(-w * 0.08)}`, pick(colours, i), w * 0.74) + (tip || '');

const leaf = (l, w, colours, vein) => (r, i) => path(`M0 ${n(l)}C${n(w)} ${n(l * 0.35)} ${n(w)} ${n(-l * 0.55)} 0 ${n(-l)}C${n(-w)} ${n(-l * 0.55)} ${n(-w)} ${n(l * 0.35)} 0 ${n(l)}Z`, pick(colours, i), 'stroke="#1f4a22" stroke-opacity=".5" stroke-width=".7"')
  + line(`M0 ${n(l * 1.12)}V${n(-l * 0.6)}M0 ${n(l * 0.25)}L${n(w * 0.45)} ${n(-l * 0.12)}M0 ${n(l * 0.25)}L${n(-w * 0.45)} ${n(-l * 0.12)}`, vein, 0.8);

const frill = (q, colours, dark, vein) => (r, i) => {
  const k = 9, points = Array.from({ length: k * 2 }, (_, j) => [q * (1 + 0.17 * (j % 2)) * Math.cos((j * Math.PI) / k), q * 0.94 * (1 + 0.17 * (j % 2)) * Math.sin((j * Math.PI) / k)]);
  let d = `M${n(points[0][0])} ${n(points[0][1])}`;
  for (let j = 0; j < k * 2; j += 2) { const a = points[j + 1], b = points[(j + 2) % (k * 2)]; d += `Q${n(a[0] * 1.12)} ${n(a[1] * 1.12)} ${n(b[0])} ${n(b[1])}`; }
  return path(`${d}Z`, pick(colours, i), `stroke="${dark}" stroke-width="1"`) + line(`M0 ${n(q * 0.8)}V${n(-q * 0.5)}M0 ${n(q * 0.2)}L${n(q * 0.45)} ${n(-q * 0.2)}M0 ${n(q * 0.2)}L${n(-q * 0.45)} ${n(-q * 0.2)}`, vein, 0.9);
};

const wedge = (q, skin, flesh) => () => path(`M${n(-q)} ${n(-q * 0.35)}A${n(q)} ${n(q * 1.05)} 0 0 0 ${n(q)} ${n(-q * 0.35)}Q0 ${n(-q * 0.12)} ${n(-q)} ${n(-q * 0.35)}Z`, skin)
  + path(`M${n(-q * 0.9)} ${n(-q * 0.36)}A${n(q * 0.93)} ${n(q * 0.9)} 0 0 0 ${n(q * 0.9)} ${n(-q * 0.36)}Q0 ${n(-q * 0.12)} ${n(-q * 0.9)} ${n(-q * 0.36)}Z`, flesh);

const wheel = (q, rim, pith, flesh) => () => circ(0, q * 0.12, q, '#17221d', 'opacity=".2"') + circ(0, 0, q, rim) + circ(0, 0, q * 0.85, pith)
  + path(Array.from({ length: 8 }, (_, k) => { const a = (k * Math.PI) / 4; return `M${n(q * 0.12 * Math.cos(a + 0.39))} ${n(q * 0.12 * Math.sin(a + 0.39))}L${n(q * 0.72 * Math.cos(a + 0.08))} ${n(q * 0.72 * Math.sin(a + 0.08))}A${n(q * 0.72)} ${n(q * 0.72)} 0 0 1 ${n(q * 0.72 * Math.cos(a + 0.7))} ${n(q * 0.72 * Math.sin(a + 0.7))}Z`; }).join(''), flesh);

const floret = (q, stem, c1, c2, c3) => (r) => line(`M0 ${n(q * 0.2)}L${n((r() - 0.5) * q * 0.4)} ${n(q * 1.05)}`, stem, q * 0.5)
  + ring(6, (t) => oval(q * 0.55 * Math.cos(t), q * 0.46 * Math.sin(t) - q * 0.15, q * 0.42, q * 0.4, c1))
  + ring(6, (t) => oval(q * 0.5 * Math.cos(t) - q * 0.05, q * 0.42 * Math.sin(t) - q * 0.23, q * 0.3, q * 0.28, c2)) + oval(-q * 0.05, -q * 0.22, q * 0.36, q * 0.32, c2)
  + ring(5, (t) => circ(q * 0.45 * Math.cos(t + 0.4) - q * 0.12, q * 0.38 * Math.sin(t + 0.4) - q * 0.32, q * 0.1, c3));

/** A few short strands lying together: grated cheese, slaw, bean sprouts. */
const shreds = (l, w, colours, dark, count = 5, bow = 0.25) => (r, i) => {
  const d = Array.from({ length: count }, () => { const a = r() * Math.PI, x = (r() - 0.5) * l * 0.7, y = (r() - 0.5) * l * 0.55, dx = (Math.cos(a) * l) / 2, dy = (Math.sin(a) * l) / 2, b = (r() - 0.5) * 2 * bow * l; return `M${n(x - dx)} ${n(y - dy)}Q${n(x - dy * bow + b)} ${n(y + dx * bow + b)} ${n(x + dx)} ${n(y + dy)}`; });
  return line(d.join(''), dark, w * 1.45) + d.map((one, k) => line(one, pick(colours, i + k), w)).join('');
};

/** A small heap of grains: mince, lentils, quinoa. */
const crumbs = (count, far, a, b, colours, dark) => (r, i) => {
  const spots = Array.from({ length: count }, (_, k) => { const t = k * 2.4 + r(), d = far * Math.sqrt((k + 0.4) / count); return [Math.cos(t) * d, Math.sin(t) * d * 0.9, r() * 180]; });
  return spots.map(([x, y]) => circ(x, y + a * 0.25, a * 1.12, dark)).join('') + spots.map(([x, y, t], k) => at(x, y, t, 1, oval(0, 0, a, b, pick(colours, i + k)))).join('');
};

/** A spoonful of something thick. */
const dollop = (q, colour, shade, light = '#ffffff') => () => path(`M${n(-q)} ${n(q * 0.1)}C${n(-q)} ${n(-q * 0.9)} ${n(-q * 0.2)} ${n(-q * 0.95)} ${n(q * 0.15)} ${n(-q * 0.8)}C${n(q * 0.8)} ${n(-q * 0.7)} ${n(q * 1.1)} ${n(-q * 0.1)} ${n(q * 0.85)} ${n(q * 0.4)}C${n(q * 0.5)} ${n(q)} ${n(-q * 0.95)} ${n(q)} ${n(-q)} ${n(q * 0.1)}Z`, colour, `stroke="${shade}" stroke-width="1"`)
  + line(`M${n(-q * 0.55)} ${n(q * 0.1)}C${n(-q * 0.5)} ${n(-q * 0.5)} ${n(q * 0.4)} ${n(-q * 0.6)} ${n(q * 0.45)} 0C${n(q * 0.45)} ${n(q * 0.4)} ${n(-q * 0.1)} ${n(q * 0.35)} ${n(-q * 0.1)} ${n(q * 0.05)}`, shade, q * 0.17) + line(`M${n(-q * 0.62)} ${n(-q * 0.1)}C${n(-q * 0.5)} ${n(-q * 0.55)} ${n(-q * 0.1)} ${n(-q * 0.66)} ${n(q * 0.15)} ${n(-q * 0.6)}`, light, q * 0.14, 'stroke-opacity=".75"');

/* ── One-off foods ── */
const chunk = (top, side, mark) => (r, i) => rect(-6, -4.2, 12, 9.6, side, 3.4) + rect(-5.7, -5, 11.4, 8.4, pick(top, i), 3.2) + line('M-2.8 -3.4L-3.6 1.8M0.6 -3.6L-0.2 2M4 -3.2L3.2 1.8', mark, 1.3);

const flake = (top, side, fat) => (r, i) => rect(-6.4, -3.6, 12.8, 8.8, side, 2.4) + rect(-6.2, -4.7, 12.4, 7.6, pick(top, i), 2.4) + line('M-3.4 -3.8q-1.8 2.8 0 5.6M0.2 -3.8q-1.8 2.8 0 5.6M3.8 -3.8q-1.8 2.8 0 5.6', fat, 1);

const meatSlice = (crust, edge, middle) => (r, i) => rect(-7.4, -3.9, 14.8, 7.8, crust, 2.8) + rect(-7.2, -2.7, 14.4, 5.4, edge, 1.8) + rect(-7, -1.4, 14, 2.9, middle, 1.2) + glint('M-4.5 -2q2.4 1 4.6 0', 0.8, 0.45);

const fried = (r, i) => path('M-8.4 1C-9.4 -5 -4 -8.6 .6 -7.6C5.6 -8.8 9.6 -4 8.4 .6C9.4 5.4 4 8.4 -.4 7.2C-4.8 8.6 -8.6 5.4 -8.4 1Z', '#d9cfb4', 'transform="translate(0 .9)"') + path('M-8.4 1C-9.4 -5 -4 -8.6 .6 -7.6C5.6 -8.8 9.6 -4 8.4 .6C9.4 5.4 4 8.4 -.4 7.2C-4.8 8.6 -8.6 5.4 -8.4 1Z', '#fffdf6')
  + circ(0.6, 0, 3.9, '#e59a14') + circ(0.4, -0.3, 3.3, '#fbc02f') + glint('M-1.4 -1.4A2.4 2.4 0 0 1 .4 -2.3', 0.9, 0.8);

const halfEgg = () => oval(0, 0.8, 5.4, 6.5, '#c9bfa2') + oval(0, 0, 5.3, 6.4, '#fffdf6') + circ(0, 0.8, 3.2, '#e59a14') + circ(-0.2, 0.5, 2.6, '#fbc02f') + glint('M-3.4 -1.6A4.6 4.6 0 0 1 -1 -4.8', 0.8, 0.9);

const curd = (colours, edge, mark) => (r, i) => path('M-6 1.4C-7.4 -2.4 -3.4 -4.8 -1.2 -3.6C.6 -6.2 5.2 -4.8 5 -1.8C7.6 0 5.8 4.2 2.6 3.6C.6 5.8 -5 5 -6 1.4Z', edge, 'transform="translate(0 1)"') + path('M-6 1.4C-7.4 -2.4 -3.4 -4.8 -1.2 -3.6C.6 -6.2 5.2 -4.8 5 -1.8C7.6 0 5.8 4.2 2.6 3.6C.6 5.8 -5 5 -6 1.4Z', pick(colours, i)) + line('M-3 .6q1.6 -2 3.4 -.4M1 1.6q1.6 -1.2 2.8 -.2', mark, 0.9);

const prawn = () => { const arc = 'M-2.2 -5.6A5.8 5.8 0 1 1 -4.2 3.8'; return line(arc, '#d9603c', 5) + line(arc, '#f79a76', 3.7) + line('M2.6 -2.6L5.2 -5.4M3.6 .4L7 .6M2 3L3.8 5.8M-1 -3.6L-.6 -7', '#fdd8c6', 1) + path('M-3.6 3.6L-7.6 1.6L-6.4 5.4L-8 7.6L-3.8 5.8Z', '#e4572e'); };

const avocadoSlices = (r) => [-4.4, 0, 4.4].map((x, k) => at(x, k === 1 ? -0.5 : 0.5, 8 - k * 8, 1, path('M-1.6 -6.6C3.6 -6 4 5.4 -1.2 6.8C.8 3.6 .6 -3 -1.6 -6.6Z', '#4d7a2c') + path('M-2.2 -6.4C2.4 -5.4 2.8 4.8 -1.8 6.5C-.2 3.4 -.2 -3 -2.2 -6.4Z', '#cfe08a') + line('M-1.2 -4.4C.6 -1.6 .6 2 -.9 4.6', '#eef4bd', 1.2))).join('');

const mushroom = () => path('M-6 .8C-6.8 -6.8 6.8 -6.8 6 .8C4.6 2.4 2.8 1.4 2.2 1.4L2.6 5.8Q0 7 -2.6 5.8L-2.2 1.4C-2.8 1.4 -4.6 2.4 -6 .8Z', '#fbf1e1', 'stroke="#8c6a48" stroke-width="1.4"') + line('M-3.6 -.6Q0 -2.4 3.6 -.6M0 .4V4.4', '#d2b795', 1);

const onionRings = (rim, flesh, mark) => () => circ(0, 0, 6, rim) + circ(0, 0, 5.1, flesh) + `<circle r="3.6" fill="none" stroke="${mark}" stroke-width=".9"/><circle r="1.9" fill="none" stroke="${mark}" stroke-width=".9"/>`;

const cap = (red, dark) => (r, i) => line('M-6.6 1.4Q0 -5 6.6 1.4', dark, 4.6) + line('M-6.6 1.1Q0 -5.2 6.6 1.1', red, 3.3) + glint('M-3.4 -1.9Q-1 -3.2 1.4 -2.8', 0.8, 0.55);
const CAPSICUM = [['#e2402f', '#a81d14'], ['#fbc531', '#c98f0c'], ['#58a548', '#2f6f2a']];

const strawberry = (r, i) => path('M0 6.6C-5 3.6 -6.4 -1.4 -4.6 -3.8C-2.4 -5.8 2.4 -5.8 4.6 -3.8C6.4 -1.4 5 3.6 0 6.6Z', '#b3241d') + path('M0 5.6C-4 3 -5.4 -1.2 -3.8 -3.2C-2 -4.8 2 -4.8 3.8 -3.2C5.4 -1.2 4 3 0 5.6Z', '#ef4b3f') + path('M0 3.4C-1.8 1.8 -2.2 -1 0 -2.8C2.2 -1 1.8 1.8 0 3.4Z', '#fbb9a8') + path('M-3.6 -4L-1.2 -7L0 -5L1.2 -7L3.6 -4Q0 -2.8 -3.6 -4Z', '#4e9a3b');

const raspberry = (r, i) => ring(7, (t) => circ(3 * Math.cos(t), 3 * Math.sin(t), 2.1, '#a3193d')) + ring(7, (t) => circ(2.8 * Math.cos(t) - 0.2, 2.8 * Math.sin(t) - 0.3, 1.6, '#e0416b')) + circ(0, 0, 2.2, '#ea5c81') + ring(4, (t) => circ(1.5 * Math.cos(t + 0.4), 1.5 * Math.sin(t + 0.4), 0.5, '#f6a3b8'));

const crown = (q) => path(Array.from({ length: 10 }, (_, k) => { const a = (k * Math.PI) / 5, d = k % 2 ? 0.16 : 0.42; return `${k ? 'L' : 'M'}${n(Math.cos(a) * q * d)} ${n(Math.sin(a) * q * d)}`; }).join('') + 'Z', '#22305f');

const banana = (r, i) => circ(0, 0.8, 5.6, '#17221d', 'opacity=".2"') + circ(0, 0, 5.6, '#e2b63a') + circ(0, 0, 4.7, '#fdf0c4') + ring(3, (t) => circ(1.5 * Math.cos(t + 0.5), 1.5 * Math.sin(t + 0.5), 0.6, '#b98f3c'));

const nut = (a, b, colour, dark, mark) => () => path(`M${n(-a)} 0C${n(-a * 0.6)} ${n(-b * 1.3)} ${n(a * 0.5)} ${n(-b * 1.2)} ${n(a)} 0C${n(a * 0.5)} ${n(b * 1.2)} ${n(-a * 0.6)} ${n(b * 1.3)} ${n(-a)} 0Z`, dark) + path(`M${n(-a * 0.86)} ${n(-b * 0.08)}C${n(-a * 0.5)} ${n(-b * 1.05)} ${n(a * 0.4)} ${n(-b)} ${n(a * 0.84)} ${n(-b * 0.08)}C${n(a * 0.4)} ${n(b * 0.8)} ${n(-a * 0.5)} ${n(b * 0.9)} ${n(-a * 0.86)} ${n(-b * 0.08)}Z`, colour) + line(`M${n(-a * 0.5)} ${n(-b * 0.3)}H${n(a * 0.5)}M${n(-a * 0.4)} ${n(b * 0.25)}H${n(a * 0.35)}`, mark, 0.6);

const walnut = (r, i) => ring(6, (t, k) => circ(2.7 * Math.cos(t), 2.3 * Math.sin(t), 1.9, '#7c4f24')) + ring(6, (t) => circ(2.5 * Math.cos(t) - 0.2, 2.1 * Math.sin(t) - 0.4, 1.4, '#c89558')) + line('M0 -3.4V3.2M-2.8 -.4Q0 .8 2.8 -.6', '#7c4f24', 0.8);

const cashew = () => line('M-3 1.8A3.6 3.6 0 0 1 3 1.8', '#b98a4c', 3.6) + line('M-3 1.5A3.6 3.6 0 0 1 3 1.5', '#f7e2b8', 2.6);

const asparagus = () => line('M-9 0H5', '#3d7426', 3.4) + line('M-9 -.2H5', '#7cb04a', 2.4) + path('M4 -2.4C7 -2.8 9.6 -1.2 10.4 0C9.6 1.2 7 2.8 4 2.4Z', '#4d8a35') + line('M-5 -.9l1.6 .9M0 .9l1.6 -.9', '#3d7426', 0.8);

const celery = () => line('M-5.4 2A6 6 0 0 1 5.4 2', '#6f9a3a', 4.4) + line('M-5.4 2A6 6 0 0 1 5.4 2', '#cfe6a0', 3) + line('M-4 .4L-3 1.6M0 -1.8V-.4M4 .4L3 1.6', '#93b95a', 0.8);

const springOnion = (r, i) => (i % 3 === 0 ? line('M-4 0H4', '#2f7a35', 2.6) + line('M-3.6 -.3H3.6', '#69b957', 1.4) : circ(0, 0, 2.9, '#4f9a43') + circ(0, 0, 2.1, '#dff2c8') + circ(0, 0, 0.9, '#8cc56b'));

const bacon = () => { const wave = (y) => `M-9 ${y}q2.2 -2.6 4.5 0t4.5 0t4.5 0t4.5 0`; return line(wave(0), '#6d2015', 6.4) + line(wave(-0.1), '#b8432f', 5) + line(wave(-1.6), '#f8dcc6', 1.4) + line(wave(1.3), '#f3b9a1', 0.9); };

const fold = (colour, edge, shade) => (r, i) => path('M-8 2.6C-8.6 -3.4 -4 -6 0 -4.6C4 -6.2 8.8 -3 8 2.4C5.4 5.2 2.4 2.6 0 4.6C-2.4 2.8 -5.6 5.4 -8 2.6Z', colour, `stroke="${edge}" stroke-width="1.2"`) + line('M-4.6 -1.6Q-2.6 1.4 -3.2 3M.4 -3Q1 .6 0 3.2M5 -1.8Q3.2 1.2 4 2.8', shade, 1);

const salami = () => circ(0, 0.7, 6, '#17221d', 'opacity=".22"') + circ(0, 0, 6, '#8f2418') + circ(0, 0, 5.1, '#c4472f') + ring(6, (t, k) => circ((k % 2 ? 3.3 : 1.7) * Math.cos(t), (k % 2 ? 3.3 : 1.7) * Math.sin(t), 0.75, '#f4c4ac'));
const sausage = () => coin(5.4, '#7d3f1f', '#d49468', (q) => ring(5, (t) => circ(q * 0.42 * Math.cos(t), q * 0.42 * Math.sin(t), 0.6, '#f0c5a2')))();

const cherryTomato = (r, i) => (i % 3 === 2
  ? circ(0, 0, 5.4, '#a81d14') + circ(-0.4, -0.5, 4.7, '#e8412f') + glint('M-2.8 -1.2A3 3 0 0 1 -.4 -3.2', 1.2)
  : circ(0, 0.7, 5.5, '#17221d', 'opacity=".22"') + circ(0, 0, 5.5, '#c02a1c') + circ(0, 0, 4.6, '#ee5a45') + ring(3, (t) => at(Math.cos(t) * 2.3, Math.sin(t) * 2.3, (t * 180) / Math.PI, 1, oval(0, 0, 1.6, 1.3, '#c9301f') + circ(0, 0, 0.55, '#fbd48a'))));

const cornKernels = (r, i) => [[-2.4, -1.4], [1.7, -1.9], [-0.4, 1.7], [3.4, 1.4]].map(([x, y], k) => rect(x - 1.9, y - 1.7, 3.8, 3.7, '#c98f12', 1.3) + rect(x - 1.75, y - 1.75, 3.4, 3, pick(['#fbd44c', '#f6c832', '#ffe27d'], k + i), 1.2)).join('');

const threePeas = (colours, dark, q = 2.7) => (r, i) => [[-2.6, 0.9], [2.4, 1.3], [0, -2.3]].map(([x, y], k) => at(x, y, 0, 1, ball(q, colours, dark)(r, i + k))).join('');

const chickpea = (q, r, i) => line(`M${n(q * 0.1)} ${n(-q * 0.1)}Q${n(q * 0.45)} ${n(q * 0.2)} ${n(q * 0.2)} ${n(q * 0.6)}`, '#c79c58', 0.8);

const chocolate = () => rect(-3.6, -2.8, 7.2, 6, '#3a1f10', 1.2) + rect(-3.6, -3.4, 7.2, 5.2, '#6b3f22', 1.2) + line('M0 -3V1.4M-3 -.8H3', '#4b2a15', 0.8);

const herb = (r, i) => ring(3, (t, k) => at(2.4 * Math.sin(t), -2.4 * Math.cos(t), (t * 180) / Math.PI, 1, leaf(2.9, 2.5, ['#4d9a45', '#3f8038'], '#bfe0a4')(r, i + k)));
const rocketLeaf = (r, i) => path('M0 8C-.6 5 -3.6 5.6 -3 3C-5 2.4 -4.6 -.4 -2.6 -.8C-4.4 -3.6 -2 -7.6 0 -8C2 -7.6 4.4 -3.6 2.6 -.8C4.6 -.4 5 2.4 3 3C3.6 5.6 .6 5 0 8Z', pick(['#5fa147', '#4b8d3c'], i), 'stroke="#2f6a2c" stroke-width=".7"') + line('M0 8.6V-5', '#cfe8b0', 0.9);

const lemonWedge = (skin, flesh) => () => path('M-6.6 -1.6A6.6 7 0 0 0 6.6 -1.6Z', skin) + path('M-5.5 -1.6A5.5 5.7 0 0 0 5.5 -1.6Z', '#fffce6') + path('M-4.7 -1.4A4.7 4.7 0 0 0 -.4 3.2L-.4 -1.4ZM4.7 -1.4A4.7 4.7 0 0 1 .4 3.2L.4 -1.4Z', flesh);

const cauliStem = ['#d5e0a6', '#d6cdb0', '#f8f4e6', '#ffffff'], broccoliStem = ['#a9cb78', '#35702c', '#569a43', '#8cc56b'];

/* ── The list ──
   r      room a piece takes, or 0 when it isn't put down in pieces
   c      its colour, and a darker one for edges
   tint   how strongly it colours a drink, a sauce or a soup
   is     what it does in a meal: base, cream (spread or spooned), wet, dust (sprinkled), drizzle, bread, none. Otherwise a piece
   layer  how it looks from the side, in a sandwich
   turn   how far a piece may be turned */
const F = {
  // Meat, fish, egg and other protein
  chicken: { r: 6.6, c: ['#f0c88c', '#a9692f'], draw: chunk(['#f5d5a2', '#eec389'], '#b9712f', '#8d4f22'), layer: 'slab', main: 'chicken' },
  turkey: { r: 8, c: ['#f4dcc0', '#c79a6c'], draw: fold('#f4dcc0', '#c79a6c', '#d9b48b'), layer: 'folds' },
  ham: { r: 8, c: ['#f2a5a0', '#c0625f'], draw: fold('#f2a5a0', '#c0625f', '#d97f7b'), layer: 'folds' },
  salami: { r: 6, c: ['#c4472f', '#8f2418'], draw: salami, layer: 'folds' },
  sausage: { r: 5.6, c: ['#c07a4c', '#7d3f1f'], draw: sausage, layer: 'slab', main: 'sausage' },
  bacon: { r: 7.4, c: ['#b8432f', '#6d2015'], draw: bacon, turn: 35, layer: 'folds' },
  mince: { r: 6, c: ['#8f4e31', '#5a2917'], draw: crumbs(9, 5.6, 2, 1.6, ['#ab6643', '#8f4e31', '#7c3f26'], '#5a2917'), layer: 'patty' },
  'turkey-mince': { r: 6, c: ['#d8a184', '#9d6348'], draw: crumbs(9, 5.6, 2, 1.6, ['#e6b69c', '#d8a184', '#f0cab4'], '#a86d50'), layer: 'patty' },
  meatballs: { r: 6.4, c: ['#8f4e31', '#5a2917'], draw: ball(6.2, ['#9c5836', '#8a4a2c'], '#532413'), layer: 'patty' },
  steak: { r: 7.2, c: ['#9c4a34', '#4f2816'], draw: meatSlice('#4f2816', '#c9725f', '#d9625c'), layer: 'slab', main: 'steak' },
  lamb: { r: 7.2, c: ['#a4583c', '#552b18'], draw: meatSlice('#552b18', '#c98468', '#d77f74'), layer: 'slab', main: 'steak' },
  pork: { r: 7.2, c: ['#e8b48c', '#a9682f'], draw: meatSlice('#a9682f', '#f2cfae', '#efc4a9'), layer: 'slab', main: 'pork' },
  salmon: { r: 7, c: ['#f08c62', '#b9532f'], draw: flake(['#f39a72', '#ee8559'], '#cf633b', '#fcd2bb'), layer: 'slab', main: 'salmon' },
  'white-fish': { r: 7, c: ['#fbf0d8', '#c9a468'], draw: flake(['#fdf6e6', '#f7ead0'], '#cdb487', '#e3d0a8'), layer: 'slab', main: 'white-fish' },
  tuna: { r: 5.4, c: ['#e9bda6', '#b07f68'], draw: (r, i) => at(0, 0, 0, 0.78, flake(['#efc9b6', '#e6b69f'], '#b98268', '#fbe6dc')(r, i)), layer: 'mash' },
  prawns: { r: 7, c: ['#f79a76', '#d9603c'], draw: prawn, layer: 'mash' },
  tofu: { r: 6.4, c: ['#fbf4e0', '#d0a95a'], draw: cube(5.6, ['#fdf7e6', '#f8ecd0'], '#d6ba80', '#e3b45f'), layer: 'slab' },
  halloumi: { r: 6.4, c: ['#fbeec4', '#c98f3c'], draw: chunk(['#fdf1cc', '#f8e6b4'], '#d9ac55', '#b5762a'), layer: 'slab' },
  tempeh: { r: 6.2, c: ['#cda46c', '#7e5529'], draw: cube(5.6, ['#d3ad78', '#c99f66'], '#94693a'), layer: 'slab' },
  falafel: { r: 6.2, c: ['#a9773c', '#5f3d17'], draw: ball(6, ['#b07f42', '#9c6c34'], '#5f3d17'), layer: 'patty' },
  eggs: { r: 8.6, c: ['#fbc02f', '#d99a1c'], draw: fried, layer: 'egg', tint: ['#f6cf6a', 0.6] },
  'half-egg': { r: 6.4, c: ['#fbc02f', '#d99a1c'], draw: halfEgg, turn: 40, layer: 'egg' },
  curds: { r: 6, c: ['#fcd55c', '#d99a1c'], draw: curd(['#fcd55c', '#f9c93f', '#fde07e'], '#d99a1c', '#e6ab28'), layer: 'mash' },
  'egg-white': { r: 6, c: ['#fffdf6', '#cfc6ad'], draw: curd(['#fffdf6', '#fbf7ea', '#ffffff'], '#cbc1a6', '#ddd5be'), layer: 'mash' },

  // Beans and peas
  chickpeas: { r: 3.8, c: ['#ecd098', '#b98d48'], draw: ball(3.7, ['#ecd098', '#e4c385'], '#b98d48', chickpea), layer: 'mash', tint: ['#e0c088', 0.5] },
  'black-beans': { r: 3.9, c: ['#4d4558', '#17131c'], draw: bean(4.2, 2.9, ['#4d4558', '#3b3445', '#5a5167'], '#17131c'), layer: 'mash', tint: ['#4a3540', 0.8] },
  'kidney-beans': { r: 4, c: ['#a33a2e', '#5d1711'], draw: bean(4.4, 3, ['#a33a2e', '#8f2d24', '#b54c3d'], '#5d1711'), layer: 'mash', tint: ['#9c4030', 0.7] },
  'baked-beans': { r: 3.8, c: ['#e0803c', '#a3461a'], draw: bean(4.1, 2.9, ['#eb9a50', '#e2883f', '#f0ac68'], '#b1501f'), layer: 'mash', tint: ['#d9642c', 1.4], sauce: '#d2571f' },
  'white-beans': { r: 3.9, c: ['#f6ecd2', '#c5b184'], draw: bean(4.2, 3, ['#fbf3dd', '#f3e6c5'], '#c5b184'), layer: 'mash' },
  lentils: { r: 5.4, c: ['#8a5a2c', '#4f3013'], draw: crumbs(10, 5.4, 1.7, 1.4, ['#a87542', '#8a5a2c', '#c08f58'], '#5d3b1c'), layer: 'mash', tint: ['#a87542', 1.2] },
  'red-lentils': { r: 5.4, c: ['#eea04c', '#b5661c'], draw: crumbs(10, 5.4, 1.7, 1.4, ['#f3ad5c', '#eb9840', '#f8c07c'], '#c4752a'), layer: 'mash', tint: ['#eba14c', 1.6] },
  edamame: { r: 4, c: ['#93c957', '#4b8a2c'], draw: bean(4.4, 3.2, ['#93c957', '#7eb944', '#a8d873'], '#4b8a2c'), layer: 'mash' },
  peas: { r: 4.6, c: ['#7cc05a', '#3d7f2c'], draw: threePeas(['#86c962', '#74b950', '#98d676'], '#3d7f2c'), layer: 'mash', tint: ['#8cbf5a', 1.2] },
  corn: { r: 4.8, c: ['#fbd44c', '#c98f12'], draw: cornKernels, layer: 'mash', tint: ['#f6d263', 0.8] },
  'green-beans': { r: 5.6, c: ['#63ad4a', '#2f6f26'], draw: rod(15, 3.2, ['#63ad4a', '#529a3c', '#7cc062'], '#2f6f26'), layer: 'mash' },
  'snow-peas': { r: 5.8, c: ['#83c35a', '#3f7f2e'], draw: () => path('M-8 0C-4 -4.6 4 -4.6 8 0C4 4 -4 4 -8 0Z', '#3f7f2e') + path('M-7 -.2C-3.6 -3.6 3.6 -3.6 7 -.2C3.6 2.8 -3.6 2.8 -7 -.2Z', '#8fce66') + line('M-3.6 -.3h.1M0 -.4h.1M3.6 -.3h.1', '#69ad48', 2.6), layer: 'mash' },

  // Vegetables
  broccoli: { r: 6.6, c: ['#569a43', '#2b5826'], draw: floret(7.4, ...broccoliStem), turn: 40, layer: 'mash', tint: ['#7aa850', 1] },
  cauliflower: { r: 6.6, c: ['#f8f4e6', '#c9c0a0'], draw: floret(7.4, ...cauliStem), turn: 40, layer: 'mash', tint: ['#f3ecd6', 0.8] },
  spinach: { r: 5.6, c: ['#529a47', '#1f4a22'], draw: leaf(7, 5.2, ['#4a9142', '#5ba750', '#3a7a34'], '#a9d38c'), layer: 'leaf', tint: ['#5fa534', 11], leafy: true },
  kale: { r: 6.6, c: ['#3f7a4a', '#1d4527'], draw: frill(6, ['#4c8c52', '#3f7a4a'], '#1d4527', '#a9d3a0'), layer: 'leaf', tint: ['#5c9a48', 11], leafy: true },
  rocket: { r: 6, c: ['#5fa147', '#2f6a2c'], draw: rocketLeaf, layer: 'leaf', leafy: true, tint: ['#6fae3f', 2] },
  lettuce: { r: 8, c: ['#8cc251', '#5d9434'], draw: frill(8, ['#a5d468', '#8cc251', '#bfe38a'], '#5d9434', '#e6f5c8'), layer: 'leaf', leafy: true },
  herbs: { r: 4.6, c: ['#4d9a45', '#1f4a22'], draw: herb, layer: 'leaf', is: 'dust' },
  cabbage: { r: 6.6, c: ['#cbe094', '#8fb04f'], draw: shreds(11, 1.8, ['#e3f0bd', '#cbe094', '#f3f9dc', '#b5d076'], '#7d9c44'), layer: 'shreds' },
  'red-cabbage': { r: 6.6, c: ['#a4568f', '#5c2350'], draw: shreds(11, 1.8, ['#b769a3', '#9a4a86', '#e2bcd8'], '#5c2350'), layer: 'shreds' },
  'bok-choy': { r: 7, c: ['#6fae58', '#2f6a2c'], draw: (r, i) => path('M-2.6 8C-3.4 3 -2.4 1 -2 0H2C2.4 1 3.4 3 2.6 8Q0 9.4 -2.6 8Z', '#eff6dc', 'stroke="#a9c48c" stroke-width=".8"') + path('M0 2C-6.6 1 -6.6 -6.6 0 -8C6.6 -6.6 6.6 1 0 2Z', '#5b9f4b', 'stroke="#2f6a2c" stroke-width=".8"') + line('M0 6V-5M0 -1L3 -3.4M0 -1L-3 -3.4', '#e3f2cd', 0.9), layer: 'leaf' },
  sprouts: { r: 6.4, c: ['#faf4dd', '#c9bd8d'], draw: shreds(12, 1.3, ['#fdfaea', '#f6efd3'], '#c4b88a', 5, 0.35), layer: 'shreds' },
  carrot: { r: 5.4, c: ['#f58f2b', '#b9540a'], draw: coin(5.2, '#d9690f', '#f89a3a', (q) => circ(0, 0, q * 0.4, '#fbb868') + ring(5, (t) => circ(q * 0.2 * Math.cos(t), q * 0.2 * Math.sin(t), 0.4, '#e98324'))), layer: 'shreds', tint: ['#f39a45', 1.4] },
  beetroot: { r: 5.8, c: ['#a62a5c', '#5e0f33'], draw: coin(5.6, '#6d133c', '#b2356a', (q) => `<circle r="${n(q * 0.5)}" fill="none" stroke="#d9729c" stroke-width=".9"/>`), layer: 'rounds', tint: ['#b03068', 5] },
  radish: { r: 4.4, c: ['#fdf3f5', '#d3365f'], draw: coin(4.3, '#d3365f', '#fff6f8'), layer: 'rounds' },
  tomato: { r: 5.7, c: ['#e2402f', '#a81d14'], draw: cherryTomato, layer: 'rounds', tint: ['#d9452e', 2] },
  cucumber: { r: 5.8, c: ['#cfe8ad', '#2f6f2e'], draw: coin(5.8, '#2f6f2e', '#dff1c4', (q) => circ(0, 0, q * 0.48, '#f0f9df') + pips(7, '#b9d58f', 0.36, 0.11, 0.055)(q)), layer: 'rounds' },
  gherkin: { r: 4.8, c: ['#a9bb55', '#5f7424'], draw: coin(4.7, '#5f7424', '#c3cf77', pips(6, '#8f9f45', 0.4, 0.12, 0.06)), layer: 'rounds' },
  zucchini: { r: 5.8, c: ['#e8efb0', '#57801f'], draw: coin(5.8, '#5f8f26', '#f5f2c0', pips(8, '#d0c77c', 0.44, 0.12, 0.06)), layer: 'rounds', tint: ['#c9d68a', 0.6] },
  eggplant: { r: 6.4, c: ['#d9c49a', '#4a2458'], draw: coin(6.4, '#4a2458', '#e8d6ae', pips(9, '#a98a55', 0.48, 0.1, 0.055)), layer: 'rounds' },
  capsicum: { r: 5.6, c: ['#e2402f', '#a81d14'], draw: (r, i) => cap(...CAPSICUM[i % 3])(r, i), layer: 'shreds', tint: ['#d9552e', 1] },
  'red-capsicum': { r: 5.6, c: ['#e2402f', '#a81d14'], draw: cap(...CAPSICUM[0]), layer: 'shreds', tint: ['#d9552e', 1] },
  'yellow-capsicum': { r: 5.6, c: ['#fbc531', '#c98f0c'], draw: cap(...CAPSICUM[1]), layer: 'shreds' },
  'green-capsicum': { r: 5.6, c: ['#58a548', '#2f6f2a'], draw: cap(...CAPSICUM[2]), layer: 'shreds' },
  chilli: { r: 3.4, c: ['#e2402f', '#a81d14'], draw: coin(2.9, '#c02a1c', '#f58a72', (q) => circ(0, 0, 0.9, '#fbe3b0')), is: 'dust' },
  mushroom: { r: 6.2, c: ['#d9bf9e', '#7d5b3b'], draw: mushroom, layer: 'mash', tint: ['#c0a283', 1.6] },
  onion: { r: 5.6, c: ['#fcfcf3', '#b4b88c'], draw: onionRings('#c3c896', '#fcfcf3', '#cdd3a2'), layer: 'shreds', faint: true },
  'red-onion': { r: 5.6, c: ['#e6a9cb', '#8f2c64'], draw: onionRings('#8f2c64', '#fbe9f2', '#c9649c'), layer: 'shreds' },
  'spring-onion': { r: 3.6, c: ['#69b957', '#2f7a35'], draw: springOnion, layer: 'shreds', is: 'dust' },
  leek: { r: 4.6, c: ['#cfe3a0', '#7fa24a'], draw: onionRings('#8fb457', '#eef6d2', '#b5cf80'), layer: 'shreds', tint: ['#d6e3a6', 1] },
  celery: { r: 5.6, c: ['#cfe6a0', '#6f9a3a'], draw: celery, layer: 'mash' },
  asparagus: { r: 6.8, c: ['#7cb04a', '#3d7426'], draw: asparagus, turn: 30, layer: 'mash' },
  potato: { r: 6.2, c: ['#f6e29e', '#b98a3e'], draw: cube(5.6, ['#fbecb4', '#f6dd92'], '#d3a84f', '#b8812f'), layer: 'mash', tint: ['#f0dfa8', 1] },
  'sweet-potato': { r: 6.2, c: ['#f39a48', '#a34e14'], draw: cube(5.6, ['#f39a48', '#ee8c37', '#f7a95e'], '#c05f1a', '#7e3b46'), layer: 'mash', tint: ['#ef9a4a', 2] },
  pumpkin: { r: 6.2, c: ['#fbb03f', '#a95c0a'], draw: cube(5.6, ['#fbb03f', '#f7a22c'], '#cc7411', '#3f6f35'), layer: 'mash', tint: ['#f2a03a', 3] },
  olives: { r: 3.7, c: ['#5b4a68', '#241a2e'], draw: (r, i) => circ(0, 0, 3.6, '#241a2e') + circ(-0.3, -0.3, 3, '#5b4a68') + circ(0, 0, 1.3, '#1b1322') + glint('M-2 -.8A2 2 0 0 1 -.4 -2.2', 0.7), layer: 'mash' },
  nori: { r: 6, c: ['#2f5d50', '#122b24'], draw: () => rect(-6, -3.4, 12, 6.8, '#122b24', 0.8) + rect(-5.6, -3.4, 11.2, 6, '#2f5d50', 0.6) + line('M-4 -1.6H3M-2 .6H4', '#4c8272', 0.7), layer: 'leaf', tint: ['#c0b070', 0.2] },
  garlic: { r: 3, c: ['#f6ecdd', '#c4ad8c'], draw: bean(2.6, 1.9, ['#fbf3e4'], '#cbb48f'), is: 'dust', faint: true },
  kimchi: { r: 6.6, c: ['#e8663a', '#a82f12'], draw: shreds(10, 2.4, ['#f08a55', '#e8663a', '#f8c79c'], '#a82f12'), layer: 'shreds' },

  // Fruit
  banana: { r: 5.8, c: ['#fbeebb', '#c99a2c'], draw: banana, layer: 'rounds', tint: ['#f7e3a0', 1.6], fruit: true },
  strawberries: { r: 5.8, c: ['#ef4b3f', '#b3241d'], draw: strawberry, turn: 50, layer: 'rounds', tint: ['#ea5a70', 4], fruit: true },
  raspberries: { r: 4.9, c: ['#e0416b', '#a3193d'], draw: raspberry, layer: 'mash', tint: ['#d8406a', 5], fruit: true },
  blueberries: { r: 4, c: ['#5167b0', '#26356b'], draw: ball(3.9, ['#5167b0', '#435a9f', '#6076bd'], '#26356b', crown), layer: 'mash', tint: ['#6a4f9c', 6], fruit: true },
  blackberries: { r: 4.6, c: ['#5b3a72', '#26142f'], draw: () => ring(7, (t) => circ(2.8 * Math.cos(t), 2.8 * Math.sin(t), 2, '#26142f')) + ring(7, (t) => circ(2.6 * Math.cos(t) - 0.2, 2.6 * Math.sin(t) - 0.3, 1.4, '#65437e')) + circ(0, 0, 1.9, '#70508a'), layer: 'mash', tint: ['#7c3f80', 6], fruit: true },
  cherries: { r: 4.6, c: ['#b3202c', '#6a0d16'], draw: ball(4.4, ['#c42a36', '#a81a28'], '#6a0d16'), layer: 'mash', tint: ['#b8304a', 5], fruit: true },
  apple: { r: 6.6, c: ['#fdf6da', '#c92c28'], draw: wedge(7.6, '#c92c28', '#fdf6da'), layer: 'rounds', tint: ['#eddf9e', 1], fruit: true },
  pear: { r: 6.6, c: ['#fcf8df', '#9cb52c'], draw: wedge(7.6, '#9cb52c', '#fcf8df'), layer: 'rounds', tint: ['#e8e6a8', 1], fruit: true },
  peach: { r: 6.4, c: ['#fdb35c', '#d9582c'], draw: wedge(7.4, '#d9582c', '#fdb85f'), layer: 'rounds', tint: ['#fbb465', 2], fruit: true },
  orange: { r: 6.4, c: ['#fba63a', '#c9660a'], draw: wheel(6.4, '#ee8312', '#fff3da', '#fba63a'), tint: ['#fbab3c', 2], fruit: true },
  lemon: { r: 5.4, c: ['#fce566', '#c9a40c'], draw: lemonWedge('#f0c816', '#fce566'), is: 'dust', tint: ['#fbe98a', 0.6], fruit: true },
  lime: { r: 5.4, c: ['#b9dc6a', '#4f8a22'], draw: lemonWedge('#5f9c2c', '#bfe072'), is: 'dust', tint: ['#cfe58a', 0.6], fruit: true },
  kiwi: { r: 6.2, c: ['#8ecb3d', '#86602f'], draw: coin(6.2, '#86602f', '#8ecb3d', (q) => circ(0, 0, q * 0.3, '#f3f9df') + pips(10, '#1d2a12', 0.46, 0.1, 0.055)(q), 0.13), layer: 'rounds', tint: ['#a3cc56', 2], fruit: true },
  mango: { r: 5.8, c: ['#ffc341', '#c97806'], draw: cube(5.2, ['#ffc341', '#fdb528', '#ffd069'], '#dd8a10'), layer: 'mash', tint: ['#fdb93a', 4], fruit: true },
  pineapple: { r: 6, c: ['#fde05a', '#c9930c'], draw: (r, i) => path('M-6 3.4L-3 -4.6H3L6 3.4Q0 6 -6 3.4Z', '#c9930c') + path('M-5 2.6L-2.6 -4H2.6L5 2.6Q0 4.8 -5 2.6Z', pick(['#fde05a', '#fad23c'], i)) + line('M-1.4 -2.4L-2.4 2.2M1.4 -2.4L2.4 2.2', '#e8b325', 0.8), layer: 'rounds', tint: ['#fbdc5c', 2], fruit: true },
  watermelon: { r: 6.4, c: ['#f0504a', '#2f8a3f'], draw: () => path('M-7 -2.6A7 8 0 0 0 7 -2.6Z', '#2f8a3f') + path('M-6.1 -2.6A6.1 6.9 0 0 0 6.1 -2.6Z', '#fbf3dc') + path('M-5.3 -2.6A5.3 5.9 0 0 0 5.3 -2.6Z', '#f0504a') + line('M-2.4 -.8v.6M0 .8v.6M2.4 -.8v.6', '#2a1a14', 1), layer: 'rounds', tint: ['#f0605a', 2], fruit: true },
  grapes: { r: 4.6, c: ['#8d4aa3', '#4a1f5c'], draw: ball(4.4, ['#8d4aa3', '#7c3b93', '#9d5fb2'], '#4a1f5c'), layer: 'mash', tint: ['#8a4a98', 2], fruit: true },
  sultanas: { r: 3.2, c: ['#8a5530', '#4a2814'], draw: bean(3, 2.1, ['#8a5530', '#754323'], '#4a2814'), is: 'dust', tint: ['#a87848', 0.6], fruit: true },
  dates: { r: 4.4, c: ['#7a4420', '#3d1d0a'], draw: bean(4.8, 2.9, ['#8a5028', '#7a4420'], '#3d1d0a'), tint: ['#a8713c', 1.4], fruit: true },
  avocado: { r: 7.2, c: ['#cfe08a', '#4d7a2c'], draw: avocadoSlices, turn: 40, layer: 'rounds', tint: ['#b5d271', 2], mash: ['#bcd46a', '#8fae44'] },

  // Dairy and things that are spread
  cheddar: { r: 5.4, c: ['#fbb63f', '#cf7f12'], draw: shreds(8, 1.7, ['#fdc76c', '#f9b044', '#f5a22f'], '#cb7a14', 5, 0.1), layer: 'cheese', cheese: true },
  mozzarella: { r: 6, c: ['#fffdf3', '#d2ccb8'], draw: ball(5.6, ['#fffef8', '#fbf9ef'], '#d2ccb8'), layer: 'cheese', cheese: true },
  parmesan: { r: 3.6, c: ['#f7e9b8', '#d9bd6c'], draw: shreds(6, 1.3, ['#fff7da', '#f7e9b8'], '#d4b45e', 3, 0.1), is: 'dust', layer: 'cheese', cheese: true },
  feta: { r: 4.8, c: ['#ffffff', '#c9cdc3'], draw: cube(4.2, ['#ffffff', '#fbfbf6'], '#d0d4ca'), layer: 'mash', cheese: true },
  'cottage-cheese': { r: 6.4, c: ['#fffef9', '#d3cdb9'], draw: (r, i) => ring(6, (t, k) => circ(3.4 * Math.cos(t), 2.8 * Math.sin(t) + 0.6, 2.2 + (k % 2) * 0.4, '#d3cdb9')) + ring(6, (t, k) => circ(3.3 * Math.cos(t), 2.7 * Math.sin(t), 2 + (k % 2) * 0.4, '#fffef9')) + circ(0, -0.6, 2.6, '#ffffff', 'stroke="#ddd7c4" stroke-width=".6"'), is: 'cream', tint: ['#fbf7ea', 1.2] },
  yogurt: { r: 6.4, c: ['#fdfaf1', '#cfcab8'], draw: dollop(6, '#fdfaf1', '#cfcab8'), is: 'cream', tint: ['#fdf8ee', 1.2] },
  'cream-cheese': { r: 6, c: ['#fdf8e8', '#d8cba6'], draw: dollop(5.6, '#fdf8e8', '#d8cba6'), is: 'cream' },
  hummus: { r: 6.4, c: ['#ecd3a0', '#b8935a'], draw: dollop(6, '#ecd3a0', '#c09c62', '#fbeccb'), is: 'cream' },
  'peanut-butter': { r: 5.6, c: ['#cf9650', '#8f5a24'], draw: dollop(5.2, '#cf9650', '#9c662c', '#f0cb94'), is: 'cream', tint: ['#cf9a56', 2.4] },
  'choc-spread': { r: 5, c: ['#6b4126', '#3a1f10'], draw: dollop(4.8, '#754829', '#3f2413', '#b98a63'), is: 'cream', tint: ['#7a4c2c', 5] },
  jam: { r: 5.2, c: ['#b8233a', '#6d0f1e'], draw: dollop(4.8, '#c22c44', '#7d1426', '#f08a9a'), is: 'cream', tint: ['#c0304c', 3] },
  mayo: { r: 5, c: ['#fcf3d2', '#d6c48c'], draw: dollop(4.8, '#fcf3d2', '#d9c890'), is: 'cream', creamy: true },
  pesto: { r: 5.2, c: ['#6f9c3a', '#3a5c18'], draw: dollop(4.8, '#7aa742', '#4a7020', '#b9d68a'), is: 'cream', tint: ['#8db04e', 3] },
  salsa: { r: 5.6, c: ['#d6402a', '#8f2013'], draw: dollop(5.2, '#d6402a', '#96230f', '#f39a7d'), is: 'cream', tint: ['#cf3e26', 4] },
  butter: { r: 4.8, c: ['#fbe58c', '#d6ad3c'], draw: cube(4, ['#fdeb9f', '#fbe58c'], '#ddb547'), is: 'cream', faint: true },

  // Nuts, seeds and sprinkles
  almonds: { r: 4.4, c: ['#b5763c', '#6f3f16'], draw: nut(4.6, 2.5, '#bd7f45', '#6f3f16', '#8f5626'), is: 'dust', tint: ['#dcbb8c', 1], big: true },
  walnuts: { r: 4.6, c: ['#c89558', '#7c4f24'], draw: walnut, is: 'dust', big: true },
  cashews: { r: 4.4, c: ['#f7e2b8', '#b98a4c'], draw: cashew, is: 'dust', big: true },
  peanuts: { r: 3.4, c: ['#e2b06a', '#96622a'], draw: bean(3.2, 2.2, ['#e8bd7c', '#d9a55c'], '#96622a'), is: 'dust', big: true },
  pistachios: { r: 3.4, c: ['#a9c46a', '#6f7f35'], draw: bean(3.2, 2.1, ['#b9d07c', '#a0bd60'], '#6b4f3a'), is: 'dust', big: true },
  seeds: { r: 2.4, c: ['#4b4752', '#2a2730'], draw: (r, i) => at(0, 0, r() * 180, 1, oval(0, 0, 1.2, 0.8, pick(['#3a3540', '#6b6675', '#2a2730'], i))), is: 'dust', fine: true },
  'pumpkin-seeds': { r: 3.2, c: ['#8fae5a', '#566f2a'], draw: nut(3, 1.7, '#9dbb68', '#566f2a', '#7c9a48'), is: 'dust' },
  sesame: { r: 2.2, c: ['#fbf0d2', '#c9b27c'], draw: (r) => at(0, 0, r() * 180, 1, oval(0, 0, 1.4, 0.85, '#fdf5dd', 'stroke="#c9b27c" stroke-width=".5"')), is: 'dust', fine: true },
  coconut: { r: 3.6, c: ['#ffffff', '#cfc8b8'], draw: shreds(6, 1.5, ['#ffffff', '#fbf7ec'], '#c9c1ae', 2, 0.2), is: 'dust' },
  chocolate: { r: 4, c: ['#6b3f22', '#3a1f10'], draw: chocolate, is: 'dust', tint: ['#7a4c2c', 5], big: true },
  granola: { r: 4.6, c: ['#d9a55c', '#94602a'], draw: crumbs(6, 4.2, 1.9, 1.4, ['#e6bd7e', '#d29c52', '#f0d2a0'], '#94602a'), is: 'dust', big: true },
  'oat-flakes': { r: 3.4, c: ['#ecd3a6', '#c99c5f'], draw: (r, i) => at(0, 0, r() * 180, 1, oval(0, 0, 2.6, 1.9, '#c99c5f') + oval(-0.2, -0.3, 2.3, 1.5, pick(['#f7e8ca', '#ecd3a6'], i))), is: 'dust' },
  cinnamon: { r: 2, c: ['#a8622a', '#6d3a12'], draw: () => circ(0, 0, 0.75, '#a8622a'), is: 'dust', fine: true, tint: ['#b57a44', 3] },
  spice: { r: 2, c: ['#c9691d', '#8f430c'], draw: () => circ(0, 0, 0.7, '#b9581a'), is: 'dust', fine: true, faint: true, tint: ['#d98a30', 14] },
  cocoa: { r: 2, c: ['#6b4126', '#3a1f10'], draw: () => circ(0, 0, 0.8, '#5a3219'), is: 'dust', fine: true, tint: ['#6e4327', 22] },
  coffee: { r: 2, c: ['#6b4126', '#3a1f10'], draw: () => circ(0, 0, 0.8, '#3f2413'), is: 'dust', fine: true, tint: ['#8a5e3c', 12] },
  breadcrumbs: { r: 2.2, c: ['#e0b26e', '#b27b38'], draw: (r, i) => circ(0, 0, 1.1, pick(['#ecc88e', '#c98f46'], i)), is: 'dust', fine: true, faint: true },

  // Sauces and drinks
  honey: { r: 0, c: ['#eba31f', '#b9720a'], is: 'drizzle', tint: ['#efb648', 0.6] },
  maple: { r: 0, c: ['#b9651c', '#74390a'], is: 'drizzle', tint: ['#d59a56', 0.6] },
  'chilli-sauce': { r: 0, c: ['#e0452a', '#9c2410'], is: 'drizzle', tint: ['#e0552f', 3] },
  'white-sauce': { r: 0, c: ['#fdf8ea', '#cfc4a4'], is: 'drizzle' },
  tahini: { r: 0, c: ['#ead2a2', '#b8935a'], is: 'drizzle', tint: ['#ecd8ae', 1] },
  'soy-sauce': { r: 0, c: ['#5d3019', '#33180d'], is: 'wet', tint: ['#6b3a1e', 4], glaze: true },
  teriyaki: { r: 0, c: ['#7a3d16', '#421d08'], is: 'drizzle', tint: ['#7a4320', 4], glaze: true },
  gravy: { r: 0, c: ['#8a5228', '#4f2c12'], is: 'drizzle', tint: ['#8a5228', 4], glaze: true },
  passata: { r: 0, c: ['#cf3b26', '#8f2013'], is: 'wet', tint: ['#cf3b26', 4] },
  'red-curry': { r: 0, c: ['#d9622b', '#8f3208'], is: 'wet', tint: ['#dc5a26', 9], curry: true },
  'green-curry': { r: 0, c: ['#8fae4a', '#546c1e'], is: 'wet', tint: ['#7da23c', 9], curry: true },
  'yellow-curry': { r: 0, c: ['#e8a92c', '#a86c08'], is: 'wet', tint: ['#e6a024', 9], curry: true },
  miso: { r: 0, c: ['#d9ab66', '#96682a'], is: 'wet', tint: ['#cf9e58', 6] },
  milk: { r: 0, c: ['#fdfcf6', '#d5d2c4'], is: 'wet', tint: ['#fdfbf3', 1] },
  'coconut-milk': { r: 0, c: ['#fdfcf6', '#d5d2c4'], is: 'wet', tint: ['#fdf6e6', 1.2], creamy: true },
  cream: { r: 0, c: ['#fdf7e6', '#d8cda8'], is: 'wet', tint: ['#fdf5e0', 1.6], creamy: true },
  stock: { r: 0, c: ['#e6c46c', '#a8812c'], is: 'wet', tint: ['#e3bf66', 1], broth: true },
  juice: { r: 0, c: ['#fbb040', '#c9760a'], is: 'wet', tint: ['#fcb441', 2] },

  // What a meal is built on
  rice: { r: 0, c: ['#fbf9f0', '#d3cbb4'], is: 'base', grain: ['#ffffff', '#f8f4ea', '#ece6d6'], bed: '#e2dbc7' },
  'brown-rice': { r: 0, c: ['#dcbf90', '#a37c48'], is: 'base', grain: ['#ebd4ac', '#dcbf90', '#cba771'], bed: '#b38c56' },
  quinoa: { r: 0, c: ['#e9d8a8', '#b3945a'], is: 'base', grain: ['#fdf7e2', '#f0e0b4', '#d8bf84', '#b86a48'], bed: '#c9ac70', round: true },
  couscous: { r: 0, c: ['#f3d68c', '#c39a42'], is: 'base', grain: ['#fbe7b0', '#f3d68c', '#e6c169'], bed: '#d3a950', round: true },
  noodles: { r: 0, c: ['#f7e2a6', '#c08f3a'], is: 'base', strands: ['#f7e2a6', '#efd187', '#fbecc0'], bed: '#c99c49' },
  'rice-noodles': { r: 0, c: ['#faf5e6', '#c9bfa0'], is: 'base', strands: ['#fdfaf0', '#f3ecd8', '#fffdf6'], bed: '#cfc5a6' },
  soba: { r: 0, c: ['#b99a78', '#745638'], is: 'base', strands: ['#c4a684', '#b08f6c', '#d0b594'], bed: '#80623f' },
  spaghetti: { r: 0, c: ['#f8de90', '#c48a28'], is: 'base', strands: ['#f8de90', '#f3cf6a', '#fbe8ac'], bed: '#c48a28', pasta: true },
  pasta: { r: 0, c: ['#f3cf6a', '#a8701a'], is: 'base', tubes: ['#f8de90', '#f3cf6a', '#e9bb49'], bed: '#b97f20', pasta: true },
  gnocchi: { r: 5, c: ['#fbeec2', '#cfa95a'], is: 'base', pasta: true, tubes: ['#fdf3d0', '#f8e6b0'], bed: '#cfa95a', plump: true },
  oats: { r: 0, c: ['#ecd3a6', '#c99c5f'], is: 'base', tint: ['#ead6ae', 1.2] },
  chia: { r: 0, c: ['#8f8996', '#4b4752'], is: 'base', tint: ['#c9c3c2', 2] },

  // Bread, by its crumb and its crust
  bread: { r: 0, c: ['#f6e3ba', '#b06d30'], is: 'bread', shape: 'slice' },
  wholemeal: { r: 0, c: ['#ddb67e', '#8a5226'], is: 'bread', shape: 'slice' },
  rye: { r: 0, c: ['#a9794a', '#5b3417'], is: 'bread', shape: 'slice' },
  sourdough: { r: 0, c: ['#f3dcaf', '#93521f'], is: 'bread', shape: 'loaf' },
  bagel: { r: 0, c: ['#f6e3ba', '#b9752f'], is: 'bread', shape: 'ring' },
  bun: { r: 0, c: ['#f7e0ae', '#cf8a3f'], is: 'bread', shape: 'round' },
  crumpet: { r: 0, c: ['#f3d59a', '#b9752f'], is: 'bread', shape: 'round' },
  'rice-cake': { r: 0, c: ['#f3ead2', '#cdbb90'], is: 'bread', shape: 'puffed' },
  chips: { r: 6, c: ['#f6c95c', '#c98a1e'], draw: (r, i) => path('M-6.4 4.6L0 -6L6.4 4.6Q0 6.4 -6.4 4.6Z', pick(['#f8d06a', '#f3c04c'], i), 'stroke="#c98a1e" stroke-width="1" stroke-linejoin="round"') + line('M-1.6 1.4h.1M1.8 2.6h.1M.4 -1.6h.1', '#d9a035', 1), is: 'bread', shape: 'chips' },
  crackers: { r: 0, c: ['#eccb8c', '#b9843c'], is: 'bread', shape: 'cracker' },
  tortilla: { r: 0, c: ['#f4e0b8', '#c79c5c'], is: 'bread', shape: 'flat', soft: true },
  'taco-shell': { r: 0, c: ['#f6cd6c', '#c68a28'], is: 'bread', shape: 'flat', soft: true },
  'wholemeal-tortilla': { r: 0, c: ['#dcb98a', '#a0743c'], is: 'bread', shape: 'flat', soft: true },
  pita: { r: 0, c: ['#f3dcae', '#c0914c'], is: 'bread', shape: 'flat', pocket: true },
  naan: { r: 0, c: ['#f6e0b4', '#c08a44'], is: 'bread', shape: 'naan' },
  pancakes: { r: 0, c: ['#eeb45f', '#a9642a'], is: 'bread', shape: 'round' },

  // There, but never seen
  oil: { is: 'none' }, flour: { is: 'none' }, 'protein-powder': { is: 'none', tint: ['#f1e2c4', 2] }, 'choc-powder': { is: 'none', tint: ['#8a5a38', 6] }, water: { is: 'none' }, salt: { is: 'none' },
};

export const ART = F;
export { ball, bean, chunk, coin, crumbs, cube, flake, leaf, shreds, wedge };
