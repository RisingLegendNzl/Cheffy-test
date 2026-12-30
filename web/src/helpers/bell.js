// web/src/helpers/bell.js
// The kitchen timer's bell. A phone only lets a page make a sound after a tap, so it's got ready when a timer is started.

let sound = null;

export function readyBell() {
  try {
    sound = sound || new (window.AudioContext || window.webkitAudioContext)();
    if (sound.state !== 'running') sound.resume();
  } catch { /* it's still on the screen */ }
}

/** One stroke: a hard, high tone that dies away, with the tone above it. */
function strike(at) {
  for (const [pitch, loud, long] of [[1318, 0.5, 0.9], [2637, 0.2, 0.5], [3951, 0.08, 0.25]]) {
    const tone = sound.createOscillator(), volume = sound.createGain();
    tone.frequency.value = pitch;
    volume.gain.setValueAtTime(0.0001, at);
    volume.gain.exponentialRampToValueAtTime(loud, at + 0.008);
    volume.gain.exponentialRampToValueAtTime(0.0001, at + long);
    tone.connect(volume).connect(sound.destination);
    tone.start(at);
    tone.stop(at + long);
  }
}

/** Three strokes, and a buzz where the phone can do that. */
export function ringBell() {
  try { navigator.vibrate?.([250, 120, 250, 120, 250]); } catch { /* not here */ }
  try {
    readyBell();
    if (sound) [0, 0.28, 0.56].forEach((later) => strike(sound.currentTime + 0.03 + later));
  } catch { /* it's still on the screen */ }
}
