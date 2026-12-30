// web/src/components/TimerDock.jsx
// The timers that run while nobody's on the cooking screen, at the bottom of whatever is open, and the bell when one goes off.

import React, { useEffect, useMemo, useRef } from 'react';
import { createPortal } from 'react-dom';
import { Icon, Snap } from '../prep/pieces';
import { useCooking, useTimers } from '../hooks/useCooking';
import { clock, idOf, openCooking, stopTimer } from '../helpers/cooking';
import { ringBell } from '../helpers/bell';

const DOCK_Z = 10015; // over a recipe and a swap, under the cooking screen
const AGAIN_MS = 3000, LONGEST_MS = 60000; // it rings for a minute, or until it's stopped

/** onOpenMeal: opens a meal's recipe */
const TimerDock = ({ mealPlan, onOpenMeal }) => {
  const timers = useTimers(), { open } = useCooking(), rang = useRef(0), isRinging = timers.some(({ isOver, since }) => isOver && since < LONGEST_MS);
  const meals = useMemo(() => new Map((mealPlan || []).flatMap((day) => day?.meals || []).map((meal) => [idOf(meal), meal])), [mealPlan]);

  useEffect(() => {
    if (!isRinging) return undefined;
    const ring = () => { rang.current = Date.now(); ringBell(); };
    if (Date.now() - rang.current > 500) ring();
    const again = setInterval(ring, AGAIN_MS), stop = setTimeout(() => clearInterval(again), LONGEST_MS);
    return () => { clearInterval(again); clearTimeout(stop); };
  }, [isRinging]);

  const isShown = timers.length > 0 && !open;
  useEffect(() => {
    if (!isShown) return undefined;
    document.documentElement.style.setProperty('--ps-dock', `${timers.length * 58 + 6}px`); // what's at the bottom moves up for it
    return () => document.documentElement.style.removeProperty('--ps-dock');
  }, [isShown, timers.length]);
  if (!isShown) return null;

  return createPortal(
    <div className="ps-dock ps-noprint" style={{ zIndex: DOCK_Z }} role="region" aria-label="Timers">
      {timers.map((one) => {
        const meal = meals.get(one.meal), say = `${one.name}: ${one.isOver ? 'time\'s up' : `${clock(one.left)} left`}`;
        const inside = <><Icon name="clock" size={20} strokeWidth={2.4} /><span>{one.name}</span><b>{one.isOver ? 'Time\'s up' : clock(one.left)}</b></>;
        return (
          <div key={one.id} className={`ps-dock-one ${one.isOver ? 'is-over' : ''}`} role={one.isOver ? 'alert' : undefined}>
            {meal ? <button type="button" aria-label={`${say}. Open the step`} onClick={() => { onOpenMeal(meal); openCooking(one.meal, one.step); }}>{inside}</button> : <p>{inside}</p>}
            <Snap icon={one.isOver ? 'check' : 'close'} size={18} label={`Stop ${one.name}`} onClick={() => stopTimer(one.id)} />
          </div>
        );
      })}
    </div>,
    document.body,
  );
};

export default TimerDock;
