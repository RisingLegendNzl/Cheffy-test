// web/src/prep/motion.jsx
// How things move, for the whole app. The curves are in motion.css. Whatever was tapped has happened already while it plays, a new tap
// carries on from where things are, and somebody who asked for less motion gets a fade or nothing at all.
import React, { useEffect, useLayoutEffect, useRef } from 'react';
import { between, wayTo } from '../helpers/motion';

export const calm = () => Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
const curve = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim() || 'ease-out';

const SCROLLS = '.ps-sheet-scroll, .ps-cook-track, .ps-cook-step, .ps-voice-scroll';
/**
 * Lets something go the way it came. React takes it off the screen at once, so the app is ready straight away; it's put back as a picture
 * of itself that can't be touched, and goes. ref: all of it. part: the piece that moves, when the rest only fades. to: where it goes, or a
 * function that says so. over: the z-index, for something that sat inside something else
 */
export function useLeave(ref, { part, to, ms = 280, over }) {
  const how = useRef();
  how.current = { part, to, ms, over };
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    return () => {
      const { part: name, to: goal, ms: duration, over: layer } = how.current, end = typeof goal === 'function' ? goal() : goal, piece = name ? el.querySelector(name) : el, now = getComputedStyle(piece);
      const start = { transform: now.transform, opacity: now.opacity }, back = getComputedStyle(el).backgroundColor;
      const spot = getComputedStyle(el).position === 'fixed' ? null : el.getBoundingClientRect();
      const scrolled = [...el.querySelectorAll(SCROLLS)].map((box) => [box, box.scrollTop, box.scrollLeft]);
      queueMicrotask(() => {
        if (el.isConnected) return; // it's still in use
        el.setAttribute('data-gone', '');
        el.setAttribute('inert', '');
        el.removeAttribute('data-scroll-lock');
        if (spot) Object.assign(el.style, { position: 'fixed', boxSizing: 'border-box', margin: 0, left: `${spot.left}px`, top: `${spot.top}px`, width: `${spot.width}px`, zIndex: layer });
        document.body.append(el);
        for (const [box, top, left] of scrolled) { box.scrollTop = top; box.scrollLeft = left; }
        const isCalm = calm(), timing = { duration: isCalm ? 140 : duration, easing: isCalm ? 'linear' : curve('--ps-glide'), fill: 'forwards' };
        const moving = piece.animate([start, isCalm ? { ...start, opacity: 0 } : { ...start, ...end }], timing);
        if (piece !== el) el.animate([{ backgroundColor: back }, { backgroundColor: 'rgba(9, 17, 27, 0)' }], timing);
        const away = () => el.remove();
        moving.onfinish = away;
        setTimeout(away, timing.duration + 400); // for a screen that was switched off half way
      });
    };
  }, [ref]);
}

const boxOf = (el) => ({ x: el.offsetLeft, y: el.offsetTop, w: el.offsetWidth, h: el.offsetHeight });
const isSame = (a, b) => a === b || Boolean(a && b && a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h);

/** What lies under the chosen one in a row of choices, and slides to the next one. It goes in the row itself, which has to be `position: relative`. */
export const Thumb = () => {
  const ref = useRef(null), last = useRef(null);
  const place = (isMoving) => {
    const el = ref.current, row = el?.parentElement, on = row?.querySelector(':scope > :is([aria-checked="true"], [aria-current])');
    const box = on?.offsetWidth ? boxOf(on) : null, before = last.current;
    if (isSame(box, before)) return;
    const seen = el.getBoundingClientRect(), around = row.getBoundingClientRect(); // where it is now, half way too
    last.current = box;
    el.getAnimations().forEach((one) => one.cancel());
    Object.assign(el.style, box ? { left: `${box.x}px`, top: `${box.y}px`, width: `${box.w}px`, height: `${box.h}px`, opacity: 1 } : { opacity: 0 });
    if (!isMoving || !box || !before || calm()) return;
    const x = seen.left - around.left - box.x, y = seen.top - around.top - box.y;
    el.animate([{ transform: `translate(${x}px, ${y}px) scale(${seen.width / box.w}, ${seen.height / box.h})` }, { transform: 'none' }], { duration: 300, easing: curve('--ps-glide') });
  };
  useLayoutEffect(() => { place(true); });
  useEffect(() => {
    const watcher = new ResizeObserver(() => place(false));
    watcher.observe(ref.current.parentElement);
    return () => watcher.disconnect();
  }, []);
  return <span ref={ref} className="ps-thumb" aria-hidden="true" />;
};

const longFor = (px) => Math.round(Math.min(360, 190 + Math.abs(px) * 0.4)); // ms: further takes a little longer
const grow = (el, from, to) => el.animate([from, to].map((px) => ({ height: `${px}px`, minHeight: '0px', overflow: 'hidden' })), { duration: longFor(to - from), easing: curve('--ps-glide') });

/** A <details> that opens and closes smoothly. */
export const Fold = ({ children, ...rest }) => {
  const ref = useRef(null), move = useRef(null);
  const onClick = (e) => {
    const el = ref.current, summary = e.target.closest('summary');
    if (summary?.parentElement !== el || calm()) return;
    e.preventDefault();
    const from = el.getBoundingClientRect().height, isClosing = el.open && !el.hasAttribute('data-folding');
    move.current?.cancel();
    el.toggleAttribute('data-folding', isClosing);
    el.open = true;
    const to = isClosing ? summary.offsetHeight : el.offsetHeight;
    const moving = grow(el, from, to);
    move.current = moving;
    moving.onfinish = () => {
      if (!isClosing) return;
      el.open = false;
      el.removeAttribute('data-folding');
    };
  };
  return <details ref={ref} onClick={onClick} {...rest}>{children}</details>;
};

/** Takes something smoothly from the height it had to the one it gets when `key` changes. */
export function useGrow(ref, key) {
  const last = useRef(0), move = useRef(null), was = useRef(key);
  useLayoutEffect(() => {
    const el = ref.current, isMoving = move.current?.playState === 'running';
    if (was.current !== key) {
      was.current = key;
      const from = isMoving ? el.getBoundingClientRect().height : last.current;
      move.current?.cancel();
      last.current = el.offsetHeight;
      if (from && from !== last.current && !calm()) move.current = grow(el, from, last.current);
    } else if (!isMoving) last.current = el.offsetHeight;
  });
}

/** The class that brings something in from the side it's on. at: its place in the row. Use it with a `key`, so that it's new. */
export function useTurn(at) {
  const was = useRef(at), turn = useRef('');
  if (was.current !== at) {
    const way = wayTo(was.current, at);
    turn.current = way && `ps-from-${way}`;
    was.current = at;
  }
  return turn.current;
}

/** A number that rolls to its new value, for next to a needle that turns. children: the text, such as "2,241" or "$140" */
export const Count = ({ children: text, ms = 500 }) => {
  const ref = useRef(null), last = useRef(text);
  useLayoutEffect(() => {
    const el = ref.current, from = last.current, show = (now) => { last.current = now; el.textContent = now; };
    const step = !calm() && between(from, text);
    if (!step) { show(text); return undefined; }
    let frame = 0, began = 0;
    const roll = (now) => {
      began = began || now;
      const share = Math.min(1, (now - began) / ms);
      show(step(1 - (1 - share) ** 3));
      if (share < 1) frame = requestAnimationFrame(roll);
    };
    show(from);
    frame = requestAnimationFrame(roll);
    return () => cancelAnimationFrame(frame);
  }, [text, ms]);
  return <span ref={ref}>{text}</span>;
};
