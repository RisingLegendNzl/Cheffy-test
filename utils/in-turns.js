/**
 * utils/in-turns.js
 * ==================
 * Lets only so many jobs run at the same time: calls to a shop, or recipes being written.
 */

'use strict';

/**
 * @param {number} limit - How many may run at once
 * @param {number|(() => number)} [apart] - How long to wait after one has started before the next does, in ms
 * @returns {(job: () => Promise, day?: number) => Promise} Runs a job as soon as there's room, and gives its answer. The
 *   jobs for the first day of the plan go first, and for one day it's first come, first served.
 */
function inTurns(limit, apart = 0) {
  const waiting = [];
  let busy = 0, clear = 0, timer = null; // clear: when the next may start
  const next = () => {
    while (waiting.length > 0 && busy < limit && !timer) {
      const early = clear - Date.now();
      if (early > 0) { timer = setTimeout(() => { timer = null; next(); }, early); return; }
      const { job, resolve, reject } = waiting.shift();
      busy += 1;
      clear = Date.now() + (typeof apart === 'function' ? apart() : apart);
      Promise.resolve().then(job).then(resolve, reject).finally(() => { busy -= 1; next(); });
    }
  };
  return (job, day = 0) => new Promise((resolve, reject) => {
    const later = waiting.findIndex((other) => other.day > day);
    waiting.splice(later < 0 ? waiting.length : later, 0, { job, day, resolve, reject });
    next();
  });
}

module.exports = { inTurns };
