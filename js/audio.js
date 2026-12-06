/**
 * audio.js
 * Sounds are synthesized with the Web Audio API (no audio files needed),
 * plus vibration helpers. Browsers only allow audio after a user gesture,
 * so unlockAudio() is called on the first tap and again when a set starts.
 */

let ctx = null;

function getCtx() {
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  if (!ctx) {
    try { ctx = new AC(); } catch { return null; }
  }
  return ctx;
}

export const audioSupported = () => !!(window.AudioContext || window.webkitAudioContext);

/** Create/resume the AudioContext. Call from inside a user gesture. */
export function unlockAudio() {
  const c = getCtx();
  if (c && c.state === 'suspended') c.resume().catch(() => {});
}

/** One enveloped oscillator note. */
function note(c, freq, start, duration, { type = 'sine', gain = 0.3 } = {}) {
  const osc = c.createOscillator();
  const amp = c.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, start);
  amp.gain.setValueAtTime(0.0001, start);
  amp.gain.exponentialRampToValueAtTime(gain, start + 0.015);
  amp.gain.exponentialRampToValueAtTime(0.0001, start + duration);
  osc.connect(amp).connect(c.destination);
  osc.start(start);
  osc.stop(start + duration + 0.05);
}

function withCtx(fn) {
  const c = getCtx();
  if (!c) return;
  if (c.state === 'suspended') c.resume().catch(() => {});
  fn(c, c.currentTime + 0.03);
}

/** "Rest is over" chime: a bright rising arpeggio, played twice. */
export function playRestDone() {
  withCtx((c, t) => {
    [0, 0.75].forEach((offset) => {
      note(c, 659.25, t + offset, 0.25, { type: 'triangle', gain: 0.35 });
      note(c, 880.0, t + offset + 0.14, 0.25, { type: 'triangle', gain: 0.35 });
      note(c, 1318.5, t + offset + 0.28, 0.45, { type: 'triangle', gain: 0.4 });
    });
  });
}

/** Short tick used for the last 3 seconds of rest. */
export function playCountdownBeep() {
  withCtx((c, t) => note(c, 523.25, t, 0.12, { type: 'sine', gain: 0.18 }));
}

export function playTestSound() {
  playRestDone();
}

export function vibrate(pattern) {
  try { if (navigator.vibrate) navigator.vibrate(pattern); } catch { /* unsupported */ }
}

export const vibrationSupported = () => typeof navigator.vibrate === 'function';

/** Sound + vibration according to the user's settings. */
export function alertRestDone(settings) {
  if (settings.sound) playRestDone();
  if (settings.vibration) vibrate([250, 120, 250, 120, 450]);
}
