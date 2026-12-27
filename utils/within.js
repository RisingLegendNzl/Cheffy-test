/**
 * utils/within.js
 * ================
 * A time limit for an answer from somewhere else. Only the time in which the server could hear it counts: while it's busy computing, what
 * comes in has to wait, and an ordinary timer goes off before anybody has looked.
 */

'use strict';

const TICK = 40, MOST_A_TICK = 2 * TICK; // ms

/**
 * @param {number} ms
 * @param {Promise} promise
 * @param {string} [message] - Of the error when it takes longer
 * @returns {Promise} Its answer, or its error
 */
async function within(ms, promise, message = 'no answer in time') {
  let timer, heard = 0, last = Date.now();
  const tooLate = new Promise((_, reject) => {
    timer = setInterval(() => { const now = Date.now(); heard += Math.min(now - last, MOST_A_TICK); last = now; if (heard >= ms) reject(new Error(message)); }, Math.min(TICK, ms));
  });
  try { return await Promise.race([promise, tooLate]); } finally { clearInterval(timer); }
}

module.exports = { within };
