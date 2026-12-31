// web/src/prep/scale.jsx
// The butcher's scale: a navy enamel body with a curved dial. Drawn on a 350-unit grid that grows and
// shrinks with the screen; the words sit on top in the same units (see --u in prep.css).
import React from 'react';
import { Cheffy } from './brand';
import { Count } from './motion';
import { Tape, Tub, useShapeId } from './pieces';

const TURN = 700; // ms the needle and the tubs take, the same as in prep.css

const NAVY = '#1f3552', RED = '#c0342a';
const SWEEP = 53, RADIUS = 300; // the dial's arc in degrees, and its radius
const CX = 175, DIAL_W = 318, DIAL_H = 112;

const f = (v) => Number(v.toFixed(1));
const at = (cy, r, deg) => {
  const a = (deg - 90) * Math.PI / 180;
  return `${f(CX + r * Math.cos(a))} ${f(cy + r * Math.sin(a))}`;
};
const within = (v) => Math.min(1, Math.max(0, Number.isFinite(v) ? v : 0));

/** The window with tick marks, a red band up to `share` (0 to 1) and a pointer at its end. */
export const Dial = ({ top, share, trembling = false }) => {
  const id = useShapeId();
  const cy = top + 14 + RADIUS, left = CX - DIAL_W / 2, right = CX + DIAL_W / 2, r = RADIUS + 14;
  const drop = r - Math.sqrt(r ** 2 - (DIAL_W / 2 - 14) ** 2);
  const shape = `M${left} ${f(top + drop + 15)}Q${left} ${f(top + drop + 2)} ${left + 13} ${f(top + drop - 1.5)}A${r} ${r} 0 0 1 ${right - 13} ${f(top + drop - 1.5)}Q${right} ${f(top + drop + 2)} ${right} ${f(top + drop + 15)}V${top + DIAL_H - 14}Q${right} ${top + DIAL_H} ${right - 14} ${top + DIAL_H}H${left + 14}Q${left} ${top + DIAL_H} ${left} ${top + DIAL_H - 14}Z`;
  let major = '', minor = '';
  for (let i = 0; i <= 40; i++) {
    const deg = -SWEEP / 2 + SWEEP * i / 40, big = i % 5 === 0;
    const tick = `M${at(cy, RADIUS + 2, deg)}L${at(cy, RADIUS - (big ? 11 : 6), deg)}`;
    if (big) major += tick; else minor += tick;
  }
  const arc = `M${at(cy, RADIUS - 16, -SWEEP / 2)}A${RADIUS - 16} ${RADIUS - 16} 0 0 1 ${at(cy, RADIUS - 16, SWEEP / 2)}`;
  const origin = { transformOrigin: `${CX}px ${cy}px` };
  const tip = cy - RADIUS;
  return (
    <g fill="none">
      <path d={shape} fill="#cfd8dc" stroke="#dfe7ea" strokeWidth="5" />
      <path d={shape} stroke="#8b9aa2" strokeWidth="1.2" />
      <path d={shape} style={{ fill: 'var(--ps-paper)' }} />
      <clipPath id={id}><path d={shape} /></clipPath>
      <g clipPath={`url(#${id})`}>
        <path d={shape} stroke="#5b4c25" strokeOpacity=".22" strokeWidth="7" />
        <path d={minor} stroke={NAVY} strokeOpacity=".6" strokeWidth="1.3" />
        <path d={major} stroke={NAVY} strokeWidth="2" />
        <path d={arc} stroke="#e6dcc0" strokeWidth="6" />
        <path d={arc} stroke={RED} strokeWidth="6" pathLength="100" className="ps-dial-band" style={{ strokeDasharray: `${f(share * 100)}px 200px` }} />
        <g className="ps-dial-hand" style={{ transform: `rotate(${f((share - 0.5) * SWEEP)}deg)`, ...origin }}>
          <path className={trembling ? 'ps-tremble' : undefined} style={origin} fill={RED} d={`M${CX - 5} ${tip + 21}L${CX} ${tip + 1}L${CX + 5} ${tip + 21}Q${CX} ${tip + 25} ${CX - 5} ${tip + 21}Z`} />
        </g>
      </g>
    </g>
  );
};

/** The enamel body on its feet, with the steel plate on top. `top` is where the plate sits. */
const Body = ({ top, height, children }) => {
  const id = useShapeId();
  const h = height - 12;
  return (
    <g transform={`translate(0 ${top})`}>
      <defs>
        <linearGradient id={`${id}n`} x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#2d4b72" /><stop offset=".5" stopColor="#1f3552" /><stop offset="1" stopColor="#182b44" /></linearGradient>
        <linearGradient id={`${id}p`} x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#fbfdfd" /><stop offset=".5" stopColor="#c5d0d5" /><stop offset="1" stopColor="#8d9ca4" /></linearGradient>
      </defs>
      <g transform="translate(0 12)">
        <rect x="34" y={h - 8} width="46" height="11" rx="4" fill="#111d2c" />
        <rect x="270" y={h - 8} width="46" height="11" rx="4" fill="#111d2c" />
        <rect width="350" height={h - 3} rx="20" fill={`url(#${id}n)`} />
        <rect x="5" y="5" width="340" height={h - 13} rx="15.5" fill="none" stroke="#f3e8cb" strokeOpacity=".55" strokeWidth="1.3" />
        <path d="M22 2H328" stroke="#fff" strokeOpacity=".35" strokeWidth="1.6" strokeLinecap="round" />
        {children}
      </g>
      <rect x="40" y="6" width="270" height="8" rx="2" fill="#6d7c85" />
      <rect width="350" height="9.5" rx="4.7" fill={`url(#${id}p)`} stroke="#7b8a92" />
    </g>
  );
};

const Pane = ({ x, y, w, h }) => (
  <g>
    <rect x={x - 2.5} y={y - 2.5} width={w + 5} height={h + 5} rx="11" fill="#d7e0e4" stroke="#8b9aa2" />
    <rect x={x} y={y} width={w} height={h} rx="9" style={{ fill: 'var(--ps-paper)' }} />
    <path d={`M${x + 9} ${y + 1.6}H${x + w - 9}`} stroke="#5b4c25" strokeOpacity=".25" strokeWidth="2.4" strokeLinecap="round" />
  </g>
);

const MACROS = [
  { key: 'protein', label: 'Protein', drawing: 'eggs', cx: 62, turn: -2.5 },
  { key: 'fat', label: 'Fat', drawing: 'oil', cx: 175, turn: 1.5 },
  { key: 'carbs', label: 'Carbs', drawing: 'pasta', cx: 288, turn: -1.5 },
];

/**
 * The day on the scale. Each tub holds the protein, fat or carbs left of the day's target and empties
 * as meals are ticked off; the needle shows the calories eaten. Both props hold calories, protein, fat
 * and carbs.
 */
export const DayScale = ({ eaten, target }) => {
  const left = (key) => Math.max(0, target[key] - eaten[key]);
  const say = `${left('calories').toLocaleString()} kcal left today. ${eaten.calories.toLocaleString()} eaten, target ${target.calories.toLocaleString()}. Left: ${MACROS.map((m) => `${m.label.toLowerCase()} ${left(m.key)}g`).join(', ')}.`;
  return (
    <section className="ps-scale" aria-label="Left today">
      <p className="ps-sr" role="status">{say}</p>
      <div className="ps-scale-face" style={{ '--h': 291 }} aria-hidden="true">
        <svg viewBox="0 0 350 291" className="ps-scale-art">
          <Body top={97} height={194}>
            {MACROS.map((m) => <Pane key={m.key} x={m.cx - 46} y={20} w={92} h={32} />)}
            <Dial top={62} share={within(eaten.calories / (target.calories || 1))} />
          </Body>
          {MACROS.map((m) => (
            <Tub key={m.key} x={m.cx - 52} y={0} w={104} h={104} scale={1.08} ticks drawing={m.drawing} level={target[m.key] ? left(m.key) / target[m.key] : 0} />
          ))}
        </svg>
        {MACROS.map((m) => (
          <React.Fragment key={m.key}>
            <span className="ps-at ps-at-center" style={{ '--x': m.cx - 52, '--y': 42, '--w': 104 }}><Tape turn={m.turn} className="ps-scale-tape">{m.label}</Tape></span>
            <span className="ps-at ps-at-center ps-pane" style={{ '--x': m.cx - 46, '--y': 129, '--w': 92 }}><b><Count ms={TURN}>{`${left(m.key)}g`}</Count></b> left</span>
          </React.Fragment>
        ))}
        <span className="ps-at ps-at-center ps-dial-big" style={{ '--x': 16, '--y': 214, '--w': 318 }}><b><Count ms={TURN}>{left('calories').toLocaleString()}</Count></b> kcal left</span>
        <span className="ps-at ps-dial-ends" style={{ '--x': 30, '--y': 259, '--w': 290 }}><span className="is-red"><Count ms={TURN}>{eaten.calories.toLocaleString()}</Count> eaten</span><span>Target {target.calories.toLocaleString()}</span></span>
      </div>
    </section>
  );
};

/**
 * Cheffy standing on the scale, with a ticket beside him (`children`) and one big figure in the dial.
 * `lifting` curls the dumbbells and `trembling` shakes the needle while something is under way.
 */
export const CheffyScale = ({ share = 0, big, unit, small, lifting = false, trembling = false, label, children }) => (
  <section className="ps-scale" aria-label={label}>
    <div className="ps-scale-face" style={{ '--h': 264 }}>
      <svg viewBox="0 0 350 264" className="ps-scale-art" aria-hidden="true">
        <Body top={110} height={154}><Dial top={16} share={within(share)} trembling={trembling} /></Body>
        <ellipse cx="62" cy="113" rx="32" ry="1.9" fill="#17221d" opacity=".28" />
        <svg x="-2" y="2" width="127" height="115.5" viewBox="-6 0 132 120" overflow="visible"><Cheffy bare lifting={lifting} /></svg>
      </svg>
      <div className="ps-at ps-say">{children}</div>
      <p className={`ps-at ps-at-center ps-dial-big is-cheffy ${/\d/.test(big) ? '' : 'is-words'}`} style={{ '--x': 16, '--y': 183, '--w': 318 }}><b><Count ms={TURN}>{big}</Count></b> {unit}</p>
      <p className="ps-at ps-at-center ps-dial-small" style={{ '--x': 24, '--y': 224, '--w': 302 }}>{small}</p>
    </div>
  </section>
);
