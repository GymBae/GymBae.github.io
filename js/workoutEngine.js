/**
 * workoutEngine.js
 * Runs app-wide (whatever screen is open):
 *  - ends the rest countdown when its timestamp is reached → sound + vibration
 *  - beeps for the last 3 seconds of rest
 *  - keeps the screen awake while a workout is running
 */
import * as store from './store.js';
import * as ws from './workoutState.js';
import { onTick, requestWakeLock, releaseWakeLock } from './timer.js';
import { alertRestDone, playCountdownBeep } from './audio.js';
import { announce } from './utils.js';

let lastBeepSecond = null;
let preciseTimer = null;

export function startEngine() {
  onTick(check);
  store.subscribe(() => { syncWakeLock(); schedulePrecise(); });
  syncWakeLock();
  schedulePrecise();
  check(Date.now());
}

function check(now) {
  const c = ws.getActive()?.cur;
  if (!c || c.state !== 'resting') { lastBeepSecond = null; return; }

  const settings = store.get().settings;
  const remaining = c.restEndsAt - now;

  if (remaining > 0) {
    const sec = Math.ceil(remaining / 1000);
    if (sec <= 3 && sec !== lastBeepSecond && document.visibilityState === 'visible') {
      lastBeepSecond = sec;
      if (settings.sound) playCountdownBeep();
    }
    return;
  }

  const result = ws.settleRest(now);
  lastBeepSecond = null;
  // Don't blast a sound if the user comes back long after rest ended.
  if (result && result.lateBy < 60_000) {
    alertRestDone(settings);
    announce(result.lastSet ? 'Rest over. Exercise complete.' : 'Rest over. Start your next set.');
  }
}

/** An extra timeout aimed exactly at the end of rest (ticks are only every 250 ms). */
function schedulePrecise() {
  clearTimeout(preciseTimer);
  const c = ws.getActive()?.cur;
  if (c?.state === 'resting') {
    preciseTimer = setTimeout(() => check(Date.now()), Math.max(0, c.restEndsAt - Date.now()) + 15);
  }
}

function syncWakeLock() {
  const a = ws.getActive();
  if (a && a.phase !== 'setup') requestWakeLock();
  else releaseWakeLock();
}
