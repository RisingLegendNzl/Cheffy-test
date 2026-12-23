// web/src/components/wizard/stepIcons.jsx
// Small pictures for the goal choices: a barbell with more plates the more you train, and a scale whose
// needle leans left to lose weight and right to gain it.
import React from 'react';

export const Barbell = ({ plates }) => (
  <svg width="46" height="26" viewBox="0 0 46 26" aria-hidden="true">
    <rect x="1" y="11.5" width="44" height="3" rx="1.5" fill="currentColor" />
    {Array.from({ length: plates }, (_, i) => {
      const h = 24 - i * 3.6, out = 15.4 - i * 3.9;
      return (
        <g key={i} fill="#c0342a">
          <rect x={out - 3.1} y={13 - h / 2} width="3.1" height={h} rx="1.4" />
          <rect x={46 - out} y={13 - h / 2} width="3.1" height={h} rx="1.4" />
        </g>
      );
    })}
  </svg>
);

export const Needle = ({ lean }) => (
  <svg width="40" height="30" viewBox="0 0 40 30" aria-hidden="true">
    <path d="M3 25A17 17 0 0 1 37 25" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
    {[-60, -30, 0, 30, 60].map((deg) => <path key={deg} d="M20 12.5V15.500" transform={`rotate(${deg} 20 25)`} stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" opacity=".6" />)}
    <g transform={`rotate(${lean * 32} 20 25)`}><path d="M18 25L20 9.500L22 25Z" fill="#c0342a" /></g>
    <circle cx="20" cy="25" r="3.2" fill="currentColor" />
  </svg>
);
