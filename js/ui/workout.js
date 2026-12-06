/**
 * ui/workout.js — the active workout screen. Dispatches to one of four views
 * based on the persisted phase:
 *   setup    → choose sets/reps/weight for each exercise
 *   pick     → choose the next exercise (done / skipped / remaining)
 *   exercise → run sets: stopwatch, mandatory rest countdown
 *   recap    → confirm or edit actual values, then save
 * Re-renders when the store changes in a way that matters for the view.
 */
import * as store from '../store.js';
import { getActive } from '../workoutState.js';
import { h } from '../utils.js';
import { navigate, transition } from '../router.js';
import { setupView } from './workoutSetup.js';
import { pickView } from './workoutPick.js';
import { exerciseView } from './workoutExercise.js';
import { recapView } from './workoutRecap.js';

const VIEWS = { setup: setupView, pick: pickView, exercise: exerciseView, recap: recapView };

/** [transitionKey, renderKey] — a new transitionKey animates; a new renderKey just re-renders. */
function keysFor(a) {
  const t = `${a.phase}:${a.cur?.exId ?? ''}`;
  const r = `${t}:${a.cur?.state ?? ''}:${a.cur?.setIndex ?? ''}:${a.exercises.map((e) => e.id + e.status).join(',')}`;
  return [t, r];
}

export function render(root) {
  const host = h('div', { class: 'workout-host' });
  root.append(host);

  let viewCleanup = null;
  let tKey = null;
  let rKey = null;
  let alive = true;

  function paint(a) {
    if (viewCleanup) { try { viewCleanup(); } catch (e) { console.error(e); } }
    viewCleanup = null;
    host.replaceChildren();
    const view = VIEWS[a.phase] || pickView;
    const res = view(host, a, { refresh: () => draw(true) });
    viewCleanup = typeof res === 'function' ? res : null;
  }

  function draw(force = false) {
    if (!alive) return;
    const a = getActive();
    if (!a) return;
    const [t, r] = keysFor(a);
    if (!force && r === rKey) return;
    const animate = tKey !== null && t !== tKey;
    tKey = t;
    rKey = r;
    if (animate) {
      transition(() => { paint(getActive() || a); window.scrollTo(0, 0); });
    } else {
      paint(a);
    }
  }

  if (!getActive()) {
    // Nothing to show (e.g. bookmarked #/workout) — go home.
    queueMicrotask(() => navigate('/', { replace: true }));
    return () => {};
  }

  draw(true);
  const unsub = store.subscribe(() => draw(false));

  return () => {
    alive = false;
    unsub();
    if (viewCleanup) viewCleanup();
  };
}
