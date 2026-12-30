// web/src/prep/Scene.jsx
// A step's picture, seen from above: the pan, the board or the bowl with what's in it, and the meal itself for the last one. While a timer
// runs the ring around it burns down.
import React, { useEffect, useMemo, useState } from 'react';
import { MealPicture } from './pieces';

// The drawings load next to the app, like the dishes do
let art = null, loading = null;
const loadArt = () => {
  loading = loading || import('./stepArt.js').then((module) => { art = module; }, () => { loading = null; });
  return loading;
};

const RINGS = {
  tray: { box: '-2 -8 128 116', shape: <rect x="3.5" y="4.5" width="117" height="91" rx="12" pathLength="1" /> },
  dish: { box: '0 -3 120 95', shape: <circle cx="60" cy="44.5" r="45" pathLength="1" transform="rotate(-90 60 44.5)" /> },
  round: { box: '-2 -8 128 116', shape: <circle cx="62" cy="50" r="49.5" pathLength="1" transform="rotate(-90 62 50)" /> },
};

/** left: the part of the timer that's still to go, 1 to 0. Null without one */
export const Scene = ({ step, meal, left = null, className = '' }) => {
  const [isReady, setReady] = useState(Boolean(art));
  useEffect(() => {
    if (isReady) return undefined;
    let live = true;
    loadArt().then(() => { if (live && art) setReady(true); });
    return () => { live = false; };
  }, [isReady]);
  const isDish = step.place === 'table', picture = useMemo(() => (isReady && !isDish ? art.pictureOfStep(step) : null), [isReady, isDish, step]);
  if (!isDish && isReady && !picture) return null;
  const { box, shape } = RINGS[isDish ? 'dish' : step.place === 'oven' ? 'tray' : 'round'];
  return (
    <span className={`ps-scene ${isDish ? 'is-dish' : ''} ${className}`} aria-hidden="true">
      {isDish ? <MealPicture meal={meal} /> : picture && <img src={picture} alt="" draggable={false} />}
      {left != null && (
        <svg viewBox={box} fill="none">
          <g className="ps-ring-track">{shape}</g>
          {left > 0 && <g className="ps-ring" strokeDasharray={`${Math.min(1, left).toFixed(4)} 1`}>{shape}</g>}
        </svg>
      )}
    </span>
  );
};
