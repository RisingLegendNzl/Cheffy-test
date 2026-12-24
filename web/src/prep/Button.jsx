// web/src/prep/Button.jsx
// A button that always answers: pressed when it's touched (prep.css), busy while its work runs, and done when it lands.
import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';

export const Spinner = ({ size = 18 }) => (
  <svg className="ps-spin" width={size} height={size} viewBox="0 0 16 16" fill="none" aria-hidden="true">
    <circle cx="8" cy="8" r="6" stroke="currentColor" strokeOpacity="0.3" strokeWidth="2.2" />
    <path d="M14 8a6 6 0 0 0-6-6" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
  </svg>
);

const DoneCheck = ({ size = 18 }) => (
  <svg className="ps-done" width={size} height={size} viewBox="0 0 16 16" fill="none" aria-hidden="true">
    <path d="m3.5 8.4 3 3 6-6.6" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

/**
 * @param {boolean} busy - Its work is running. Another press does nothing, and it isn't faded: that's for a button that can't be used
 * @param {boolean} done - Shows a check for a moment: see useAction
 */
export const Button = ({ busy = false, done = false, busyLabel, doneLabel, className = '', disabled, children, type = 'button', ...rest }) => {
  const ref = useRef(null), width = useRef(0), held = busy || done;

  // As wide as it was, so the buttons next to it stay where they are
  useLayoutEffect(() => {
    const button = ref.current;
    if (held) button.style.minWidth = width.current ? `${width.current}px` : '';
    else {
      button.style.minWidth = '';
      width.current = button.offsetWidth;
    }
  });

  return (
    <button ref={ref} type={type} className={`ps-btn ${className}`} disabled={disabled || busy} aria-busy={busy || undefined} {...rest}>
      {busy ? <><Spinner />{busyLabel ?? children}</> : done ? <><DoneCheck />{doneLabel ?? children}</> : children}
    </button>
  );
};

const DONE_MS = 1200;

/**
 * Runs the work of one button. A second press while it runs is dropped.
 * @param {Function} work - Done isn't shown when it gives back false
 * @returns {{ run: Function, busy: boolean, done: boolean }}
 */
export function useAction(work) {
  const [state, setState] = useState('rest'); // 'rest', 'busy' or 'done'
  const isRunning = useRef(false), isHere = useRef(true), timer = useRef(null), latest = useRef(work);
  latest.current = work;
  useEffect(() => {
    isHere.current = true;
    return () => { isHere.current = false; clearTimeout(timer.current); };
  }, []);

  const run = useCallback(async (...given) => {
    if (isRunning.current) return undefined;
    isRunning.current = true;
    clearTimeout(timer.current);
    setState('busy');
    let result = false;
    try {
      result = await latest.current(...given);
      return result;
    } finally {
      isRunning.current = false;
      if (isHere.current) {
        setState(result === false ? 'rest' : 'done');
        if (result !== false) timer.current = setTimeout(() => setState('rest'), DONE_MS);
      }
    }
  }, []);

  return { run, busy: state === 'busy', done: state === 'done' };
}
