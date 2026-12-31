// web/src/components/CookMode.jsx
// Cooking a recipe with the phone on the bench: one step fills the screen, in the colour of the place where it happens, and the next one is
// a swipe or a tap away. The words are large enough to read from where you stand, the screen stays on, and the ring around the pan is
// the timer. See helpers/cooking.js for where you are in it.

import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { createPortal } from 'react-dom';
import { Icon, Snap, Ticket, Tub } from '../prep/pieces';
import { Scene } from '../prep/Scene';
import { useScrollLock } from '../prep/Sheet';
import { useLeave } from '../prep/motion';
import { shortName } from '../prep/food';
import { useAwake, useCooking, useTimers } from '../hooks/useCooking';
import { clock, closeCooking, finish, goTo, idOf, isTicked, moreTime, pauseTimer, resumeTimer, startTimer, stepIn, stopTimer, tick } from '../helpers/cooking';
import { nameOf, tagOf } from '../helpers/amounts';
import { notesOf, stepOfNote } from '../helpers/chefNotes';
import { marksIn, readSteps } from '../helpers/steps';
import { readyBell } from '../helpers/bell';
import { ringOf, timerFor } from './Method';

const COOK_Z = 10020; // over the recipe and the swaps
const prefersStill = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const MINUTE = 60;

/** A timer that runs, with what can be done about it. */
const Clock = ({ timer }) => {
  const { id, left, isOver, isPaused, what, seconds, upTo } = timer, extra = upTo > seconds ? upTo - seconds : MINUTE;
  const more = extra % MINUTE ? `+${extra} sec` : `+${extra / MINUTE} min`;
  return (
    <div className={`ps-clock ${isOver ? 'is-over' : ''}`} role={isOver ? 'alert' : undefined}>
      <p><b>{isOver ? 'Time\'s up' : clock(left)}</b><span>{isOver ? (upTo > seconds ? 'Have a look. It may need the rest' : `${what}: have a look`) : isPaused ? `${what}, paused` : what}</span></p>
      <button type="button" className="ps-clock-more" onClick={() => moreTime(id, extra)}>{more}</button>
      {!isOver && <Snap icon={isPaused ? 'play' : 'pause'} label={isPaused ? 'Go on' : 'Pause'} onClick={() => (isPaused ? resumeTimer(id) : pauseTimer(id))} />}
      <Snap icon={isOver ? 'check' : 'close'} label="Stop the timer" onClick={() => stopTimer(id)} />
    </div>
  );
};

/** What has to be at hand for a step: the tubs from the shelf that come in here. */
const Needs = ({ needs }) => (needs.length > 0 ? (
  <ul className={`ps-needs ${needs.length < 3 ? 'is-few' : ''}`} aria-label="What goes in">
    {needs.map(({ item, isSplit }, i) => {
      const name = nameOf(item), amount = tagOf(item);
      return (
        <li key={i}>
          <Tub name={name} w={58} h={52} />
          {amount && <Ticket size={13} className="is-tight">{amount}</Ticket>}
          <span>{shortName(name, 16)}{isSplit ? ', in parts' : ''}</span>
        </li>
      );
    })}
  </ul>
) : null);

const SMALLEST = 190, LARGEST = 380, AROUND = 34, A_ROW = 62; // pixels: a picture over the words, the space around the two, and a row of timers
/**
 * The picture gets the room that the words leave. When that's too little it goes beside the title, small, so the words are on the screen.
 * That's looked at when the screen changes size, and not when a timer starts: then nothing should move.
 * @param {number} rows - The rows of timers there can be with this step: its own, and those of the steps before
 */
function useFit(rows) {
  const ref = useRef(null);
  useLayoutEffect(() => {
    const el = ref.current, screen = el.closest('.ps-cook');
    let width = 0, height = 0;
    const fit = () => {
      if (screen.clientWidth === width && Math.abs(screen.clientHeight - height) < 60) return; // the browser's own bar comes and goes
      ({ clientWidth: width, clientHeight: height } = screen);
      el.removeAttribute('data-tight');
      const bars = screen.querySelector('.ps-cook-top').offsetHeight + screen.querySelector('.ps-cook-go').offsetHeight + 26 + rows * A_ROW;
      const room = (height - bars - el.querySelector('.ps-cook-words').offsetHeight - AROUND) * 128 / 116;
      el.toggleAttribute('data-tight', room < SMALLEST);
      el.style.setProperty('--room', `${Math.round(Math.min(LARGEST, 0.86 * width, Math.max(SMALLEST, room)))}px`);
    };
    fit();
    const watch = new ResizeObserver(fit);
    watch.observe(screen);
    return () => watch.disconnect();
  }, [rows]);
  return ref;
}

const Step = ({ step, n, id, meal, note, isHere, left, rows }) => {
  const fit = useFit(rows);
  return (
    <section ref={fit} className={`ps-cook-step is-${step.place || 'bench'} ${isHere ? 'is-here' : ''}`} aria-label={`Step ${n + 1}`} {...(!isHere && { inert: '' })}>
      <div className="ps-cook-in">
        <Scene step={step} meal={meal} left={left} />
        <div className="ps-cook-words">
          <h2>{step.part && <small>{step.part}</small>}{step.title || `Step ${n + 1}`}</h2>
          <Needs needs={step.needs} />
          <ul className="ps-cook-lines">
            {step.lines.map((line, i) => {
              const key = `${n}.${i}`, isDone = isTicked(id, key);
              return (
                <li key={key}>
                  <button type="button" role="checkbox" aria-checked={isDone} onClick={() => tick(id, key)}>
                    <span className="ps-cook-tick">{isDone && <Icon name="check" size={16} strokeWidth={4} />}</span>
                    <span>{marksIn(line).map(({ text, is }, j) => (is ? <b key={j}>{text}</b> : <React.Fragment key={j}>{text}</React.Fragment>))}</span>
                  </button>
                </li>
              );
            })}
          </ul>
          {note && <p className="ps-cook-note"><b>{note.label}.</b> {note.text}</p>}
        </div>
      </div>
    </section>
  );
};

const CookMode = ({ meal, onFinish }) => {
  useCooking();
  useScrollLock();
  useAwake();
  const id = idOf(meal), steps = useMemo(() => readSteps(meal), [meal]), notes = useMemo(() => notesOf(meal).map((note) => ({ ...note, at: stepOfNote(note, steps) })), [meal, steps]);
  const timers = useTimers(), root = useRef(null), track = useRef(null), last = steps.length - 1, at = Math.min(last, stepIn(id) ?? 0), atRef = useRef(at);
  atRef.current = at;

  useLeave(root, { to: { transform: 'translateY(100%)' }, ms: 340 });

  const show = useCallback((n, isNow = false) => {
    const el = track.current, to = Math.max(0, Math.min(last, n));
    goTo(id, to);
    el?.scrollTo({ left: to * el.clientWidth, behavior: isNow || prefersStill() ? 'instant' : 'smooth' });
  }, [id, last]);

  // Where they were, also after the phone is turned
  useLayoutEffect(() => {
    const el = track.current, stay = () => el.scrollTo({ left: atRef.current * el.clientWidth, behavior: 'instant' });
    stay();
    const watch = new ResizeObserver(stay);
    watch.observe(el);
    return () => watch.disconnect();
  }, []);

  // A swipe says where they are once it lies still, so a tap on Next isn't undone halfway
  const still = useRef(null);
  const onScroll = () => {
    clearTimeout(still.current);
    still.current = setTimeout(() => { const el = track.current; if (el?.clientWidth) goTo(id, Math.max(0, Math.min(last, Math.round(el.scrollLeft / el.clientWidth)))); }, 90);
  };
  useEffect(() => () => clearTimeout(still.current), []);

  useEffect(() => {
    const opener = document.activeElement;
    root.current?.focus({ preventScroll: true });
    const onKey = (e) => {
      if (e.key === 'Escape') closeCooking();
      else if (e.key === 'ArrowRight') show(atRef.current + 1);
      else if (e.key === 'ArrowLeft') show(atRef.current - 1);
    };
    window.addEventListener('keydown', onKey);
    return () => { window.removeEventListener('keydown', onKey); opener?.focus?.({ preventScroll: true }); };
  }, [show]);

  const here = steps[at], others = timers.filter((one) => one.meal !== id || one.step !== at), next = steps[at + 1];
  const start = (k) => { readyBell(); startTimer(timerFor(id, here, at, k)); };

  return createPortal(
    <div ref={root} className={`ps-cook is-${here.place || 'bench'}`} style={{ zIndex: COOK_Z }} role="dialog" aria-modal="true" aria-label={`Cooking ${meal.name}`} tabIndex={-1}>
      <header className="ps-cook-head">
        <div className="ps-cook-top">
          <Snap icon="close" label="Back to the recipe" onClick={closeCooking} />
          <div className="ps-cook-far" role="progressbar" aria-valuemin={1} aria-valuemax={steps.length} aria-valuenow={at + 1} aria-label="Steps">
            {steps.map((step, n) => <i key={n} className={n < at ? 'is-past' : n === at ? 'is-now' : ''} />)}
          </div>
          <p aria-live="polite">{at + 1} of {steps.length}</p>
        </div>
        {others.length > 0 && (
          <div className="ps-cook-others">
            {others.map((one) => (
              <button key={one.id} type="button" className={one.isOver ? 'is-over' : ''} onClick={() => (one.meal === id ? show(one.step) : stopTimer(one.id))} aria-label={`${one.name}: ${one.isOver ? 'time\'s up' : `${clock(one.left)} left`}. ${one.meal === id ? 'Go there' : 'Stop it'}`}>
                <span>{one.name}</span><b>{one.isOver ? 'Time\'s up' : clock(one.left)}</b>
              </button>
            ))}
          </div>
        )}
      </header>
      <div ref={track} className="ps-cook-track" onScroll={onScroll}>
        {steps.map((step, n) => <Step key={n} step={step} n={n} id={id} meal={meal} isHere={n === at} note={notes.find((note) => note.at === n)} left={ringOf(timers, id, n)} rows={(step.timers.length > 0 ? 1 : 0) + (steps.slice(0, n).some((one) => one.timers.length > 0) ? 1 : 0)} />)}
      </div>
      <footer className="ps-cook-foot">
        {here.timers.length > 0 && (
          <div className="ps-cook-timers">
            {here.timers.map(({ what, label }, k) => {
              const running = timers.find((one) => one.meal === id && one.step === at && one.at === k);
              return running ? <Clock key={k} timer={running} /> : <button key={k} type="button" className="ps-cook-start" onClick={() => start(k)}><Icon name="clock" size={21} strokeWidth={2.4} /><span>{what} <b>{label}</b></span></button>;
            })}
          </div>
        )}
        <div className="ps-cook-go">
          <button type="button" className="ps-cook-back" aria-label="Step back" disabled={at === 0} onClick={() => show(at - 1)}><Icon name="back" size={26} strokeWidth={2.6} /></button>
          <button type="button" className="ps-cook-next" onClick={() => { if (next) show(at + 1); else { finish(id); onFinish?.(); } }}>
            {next ? <><small>Next</small><span>{next.title || `Step ${at + 2}`}</span></> : <span>Finish cooking</span>}
          </button>
        </div>
      </footer>
    </div>,
    document.body,
  );
};

export default CookMode;
