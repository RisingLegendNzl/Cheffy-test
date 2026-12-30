// web/src/prep/Apron.jsx
// The banner is the top of an apron. Opening the menu lets the rest of it down, with what's in its pockets.
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';

/**
 * The cloth, with `row` always in sight and `children` below it once it's down. It's as long as what's on it, and scrolls when the
 * screen is shorter than that. Escape puts it back up.
 */
export const ApronCloth = ({ row, isDown, onUp, children }) => {
  const inner = useRef(null), up = useRef(onUp), [length, setLength] = useState(0);
  up.current = onUp;
  useLayoutEffect(() => {
    if (!inner.current) return undefined;
    const measure = () => setLength(inner.current?.offsetHeight || 0);
    measure();
    const watcher = new ResizeObserver(measure);
    watcher.observe(inner.current);
    return () => watcher.disconnect();
  }, []);
  useEffect(() => {
    if (!isDown) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') up.current(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isDown]);
  return (
    <div className="ps-apron-cloth" style={{ '--ps-down': `${length}px` }}>
      <div className="ps-apron-row">{row}</div>
      <div className="ps-bib"><div ref={inner} className="ps-bib-in">{children}</div></div>
    </div>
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
