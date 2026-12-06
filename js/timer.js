/**
 * timer.js
 * - A shared "ticker" that calls subscribers ~4×/second. Timers never count
 *   ticks: every value is computed from timestamps (Date.now()), so they stay
 *   correct after the screen locks or the tab is in the background.
 * - Screen Wake Lock helpers that keep the screen on during a workout and
 *   re-acquire the lock when the page becomes visible again.
 */

const subscribers = new Set();
let intervalId = null;

function fire() {
  const now = Date.now();
  subscribers.forEach((fn) => {
    try { fn(now); } catch (e) { console.error(e); }
  });
}

/** Subscribe to ticks. Returns an unsubscribe function. */
export function onTick(fn) {
  subscribers.add(fn);
  if (!intervalId) intervalId = setInterval(fire, 250);
  return () => {
    subscribers.delete(fn);
    if (!subscribers.size && intervalId) {
      clearInterval(intervalId);
      intervalId = null;
    }
  };
}

/* ------------------------------------------------------------------ wake lock */

let sentinel = null;
let wanted = false;
let requesting = false;

export const wakeLockSupported = () => 'wakeLock' in navigator;

async function acquire() {
  if (!wakeLockSupported() || document.visibilityState !== 'visible' || sentinel || requesting) return;
  requesting = true;
  try {
    sentinel = await navigator.wakeLock.request('screen');
    sentinel.addEventListener('release', () => { sentinel = null; });
  } catch (err) {
    // Can fail on low battery / power-save mode. Not critical.
    console.warn('Wake lock unavailable:', err?.message || err);
  } finally {
    requesting = false;
  }
}

/** Keep the screen on (idempotent). */
export function requestWakeLock() {
  wanted = true;
  acquire();
}

export async function releaseWakeLock() {
  wanted = false;
  const s = sentinel;
  sentinel = null;
  try { await s?.release(); } catch { /* already released */ }
}

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') {
    fire(); // update timers immediately when coming back
    if (wanted) acquire(); // the browser drops the lock when the page is hidden
  }
});
