// web/src/prep/Apron.jsx
// The banner is the top of an apron. Opening the menu lets the rest of it down, with what's in its pockets.
import React, { useEffect, useRef } from 'react';

/**
 * The banner with `row` in it, and behind it the rest of the apron, which slides down with `children` on it. It's as long as what's on it,
 * and scrolls when the screen is shorter than that. Escape puts it back up.
 */
export const ApronCloth = ({ row, isDown, onUp, children }) => {
  const up = useRef(onUp);
  up.current = onUp;
  useEffect(() => {
    if (!isDown) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') up.current(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isDown]);
  return (
    <>
      <div className="ps-apron-cloth"><div className="ps-apron-row">{row}</div></div>
      <div className="ps-drop"><div className="ps-drop-in"><div className="ps-bib">{children}</div></div></div>
    </>
  );
};

/** A pocket sewn on the apron. `inside` is what sticks out of it, and `count` a number for how many need a look. */
export const Pocket = ({ name, about, inside, count = 0, isUrgent = false, className = '', ...rest }) => (
  <button type="button" className={`ps-pocket ${className}`} {...rest}>
    <span className="ps-pocket-in" aria-hidden="true">{inside}</span>
    <span className="ps-pocket-cloth"><b>{name}</b><span>{about}</span></span>
    {count > 0 && <span className={`ps-pocket-count ${isUrgent ? 'is-urgent' : ''}`} aria-hidden="true">{count}</span>}
  </button>
);
