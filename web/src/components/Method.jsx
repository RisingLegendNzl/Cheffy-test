// web/src/components/Method.jsx
// How a recipe is made, as a bench seen from above: timber where you chop, the black hob where you fry, the oven, and the table at the
// end. The steps lie next to each other on it. Every time in the text starts its own timer, and Start cooking goes to the full screen
// (CookMode.jsx). What's said and where comes from helpers/steps.js.

import React, { useMemo } from 'react';
import { Button } from '../prep/Button';
import { Icon, Tape } from '../prep/pieces';
import { Scene } from '../prep/Scene';
import { useCooking, useTimers } from '../hooks/useCooking';
import { clock, finish, idOf, openCooking, startTimer, stepIn } from '../helpers/cooking';
import { marksIn, readSteps } from '../helpers/steps';
import { readyBell } from '../helpers/bell';

/** What a timer is called away from its step: "Simmer the rice", or "Rest, step 4" when it's for something else in there. */
export const timerFor = (id, step, n, k) => {
  const { what, seconds, upTo, label } = step.timers[k];
  return { meal: id, step: n, at: k, what, label, seconds, upTo, name: step.title?.startsWith(what) ? step.title : `${what}, step ${n + 1}` };
};

/** The timer of a step that says the most for its ring: the one that goes off first. */
export const ringOf = (timers, id, n) => {
  const [first] = timers.filter((one) => one.meal === id && one.step === n).sort((a, b) => a.left - b.left);
  return first ? first.left / first.total : null;
};

/** The lines of a step, with the amounts in bold and the times as buttons. */
const Lines = ({ step, n, id, timers }) => {
  let k = -1;
  return step.lines.map((line, i) => (
    <p key={i}>
      {marksIn(line).map(({ text, is }, j) => {
        if (is === 'time') k += 1;
        const own = is === 'time' && step.timers[k] ? k : -1, running = own >= 0 && timers.find((one) => one.meal === id && one.step === n && one.at === own);
        if (running) return <button key={j} type="button" className={`ps-top-time ${running.isOver ? 'is-over' : 'is-on'}`} aria-label={`${running.name}: ${clock(running.left)} left. Open it`} onClick={() => openCooking(id, n)}>{running.isOver ? 'time\'s up' : clock(running.left)}</button>;
        if (own >= 0) return <button key={j} type="button" className="ps-top-time" aria-label={`Start a timer for ${text}: ${step.timers[own].what.toLowerCase()}`} onClick={() => { readyBell(); startTimer(timerFor(id, step, n, own)); }}>{text}</button>;
        return is ? <b key={j}>{text}</b> : <React.Fragment key={j}>{text}</React.Fragment>;
      })}
    </p>
  ));
};

const Method = ({ meal, isFinished = false }) => {
  useCooking();
  const timers = useTimers(), id = idOf(meal), steps = useMemo(() => readSteps(meal), [meal]), at = stepIn(id);
  if (steps.length === 0) return null;
  const isUnderWay = at > 0 && at < steps.length;

  return (
    <section aria-label="Method" className="ps-method">
      <div className="ps-method-go">
        <Tape as="h3" size={18} turn={-1.4}>Method</Tape>
        <Button className="is-wide" onClick={() => { readyBell(); openCooking(id); }}>
          <Icon name="play" size={20} strokeWidth={2.6} />{isUnderWay ? `Carry on at step ${at + 1}` : 'Start cooking'}
        </Button>
        {isUnderWay && <button type="button" className="ps-link-btn" onClick={() => { finish(id); openCooking(id, 0); }}>Start again</button>}
        {isFinished && <p className="ps-note is-good ps-in" role="status">All done. Enjoy your meal!</p>}
      </div>
      <ol className="ps-worktop">
        {steps.map((step, n) => (
          <li key={n} className={`ps-top is-${step.place || 'bench'} ${n > 0 && steps[n - 1].place === step.place ? 'is-same' : ''} ${isUnderWay && n < at ? 'is-done' : ''}`} aria-current={isUnderWay && n === at ? 'step' : undefined}>
            <button type="button" className="ps-top-open" aria-label={`Cook from step ${n + 1}: ${step.title || ''}`} onClick={() => { readyBell(); openCooking(id, n); }}>
              <Scene step={step} meal={meal} left={ringOf(timers, id, n)} />
            </button>
            <Tape size={19} turn={n % 2 ? 2 : -2.4}>{n + 1}{isUnderWay && n < at && <Icon name="check" size={15} strokeWidth={3.6} />}</Tape>
            <h4>{step.part && <small>{step.part}</small>}{step.title || `Step ${n + 1}`}</h4>
            <Lines step={step} n={n} id={id} timers={timers} />
          </li>
        ))}
      </ol>
    </section>
  );
};

export default Method;
