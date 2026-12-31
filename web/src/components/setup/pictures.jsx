// web/src/components/setup/pictures.jsx
// The barbell in plan setup, and the little scale on the front page.
import React from 'react';

const RED = '#c0342a';
// From the collar outwards: how tall and wide each plate is
const PLATES = [[74, 15], [62, 13], [50, 11], [38, 9]];

/** A barbell with 0 to 4 plates on each side. They slide on and off the bar one after the other. */
export const Barbell = ({ plates }) => {
  let out = 74; // how far from the middle the next plate goes
  return (
    <svg viewBox="0 0 320 84" className="ps-barbell" aria-hidden="true">
      <rect x="10" y="39.5" width="300" height="5" rx="2.5" className="ps-barbell-bar" />
      <path d="M118 42h84" className="ps-barbell-grip" strokeWidth="5" strokeDasharray="1.5 2.5" />
      {[1, -1].map((side) => <rect key={side} x={160 + side * 70 - 4} y="32" width="8" height="20" rx="2.5" className="ps-barbell-bar" />)}
      {PLATES.map(([tall, wide], i) => {
        const x = out;
        out += wide + 2;
        return [1, -1].map((side) => (
          <g key={`${i} ${side}`} className="ps-plate" style={{ '--off': `${side * 60}px`, opacity: i < plates ? 1 : 0, transform: i < plates ? 'none' : undefined, transitionDelay: `${(i < plates ? i : 3 - i) * 45}ms` }}>
            <rect x={side > 0 ? 160 + x : 160 - x - wide} y={42 - tall / 2} width={wide} height={tall} rx="3.5" fill={RED} />
            <rect x={side > 0 ? 160 + x + 2.5 : 160 - x - wide + 2.5} y={42 - tall / 2 + 5} width="2" height={tall - 10} rx="1" fill="#fff" opacity=".28" />
          </g>
        ));
      })}
    </svg>
  );
};

/** A dial whose needle leans left to lose weight and right to gain it. */
export const Needle = ({ lean }) => (
  <svg width="40" height="30" viewBox="0 0 40 30" aria-hidden="true">
    <path d="M3 25A17 17 0 0 1 37 25" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
    {[-60, -30, 0, 30, 60].map((deg) => <path key={deg} d="M20 12.5V15.500" transform={`rotate(${deg} 20 25)`} stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" opacity=".6" />)}
    <g transform={`rotate(${lean * 32} 20 25)`}><path d="M18 25L20 9.500L22 25Z" fill={RED} /></g>
    <circle cx="20" cy="25" r="3.2" fill="currentColor" />
  </svg>
);
