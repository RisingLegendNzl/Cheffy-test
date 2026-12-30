// web/src/hooks/useCooking.js
// Where somebody is in a recipe, its timers as they run, and a screen that stays on: see helpers/cooking.js
import { useEffect, useState, useSyncExternalStore } from 'react';
import { getCooking, leftOf, listenToCooking } from '../helpers/cooking.js';

export const useCooking = () => useSyncExternalStore(listenToCooking, getCooking);

const TICK_MS = 250;
/** All timers, each with left: the seconds it still has. isOver: it went off. isPaused */
export function useTimers() {
  const { timers } = useCooking(), [, again] = useState(0), isRunning = timers.some((timer) => timer.left == null && leftOf(timer) > 0);
  useEffect(() => {
    if (!isRunning) return undefined;
    const tick = setInterval(() => again((count) => count + 1), TICK_MS);
    return () => clearInterval(tick);
  }, [isRunning]);
  const now = Date.now();
  return timers.map((timer) => { const left = leftOf(timer, now); return { ...timer, left, isPaused: timer.left != null, isOver: timer.left == null && left === 0, since: timer.left == null ? now - timer.endsAt : 0 }; });
}

/** Keeps the screen on, where the browser can. It lets go when the page is hidden, so it's asked for again. */
export function useAwake() {
  useEffect(() => {
    let lock = null, isOver = false;
    const ask = async () => {
      if (document.visibilityState !== 'visible' || !navigator.wakeLock) return;
      try { const next = await navigator.wakeLock.request('screen'); if (isOver) next.release(); else lock = next; } catch { /* low battery, or not allowed */ }
    };
    ask();
    document.addEventListener('visibilitychange', ask);
    return () => { isOver = true; document.removeEventListener('visibilitychange', ask); lock?.release().catch(() => {}); };
  }, []);
}
