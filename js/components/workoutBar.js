/**
 * workoutBar.js
 * Floating "workout in progress" bar. Shown on every screen except the workout
 * itself whenever a workout is running; tapping it returns to the workout.
 * Shows a live status (rest countdown, set stopwatch or elapsed time).
 */
import * as store from '../store.js';
import { h, fmtClock, fmtCountdown } from '../utils.js';
import { icon } from './icons.js';
import { onTick } from '../timer.js';
import { navigate } from '../router.js';

let bar = null;
let nameEl = null;
let statusEl = null;
let route = '/';

function statusText(a) {
  const c = a.cur;
  const now = Date.now();
  if (c?.state === 'resting') return `Resting · ${fmtCountdown(c.restEndsAt - now)}`;
  if (c?.state === 'working') return `Set in progress · ${fmtClock(now - c.setStartedAt)}`;
  if (c?.state === 'ready') return 'Rest over · start your next set';
  if (c?.state === 'complete') return 'Exercise done · open recap';
  if (a.startedAt) return `Elapsed · ${fmtClock(now - a.startedAt)}`;
  return 'Setting up';
}

function refresh() {
  const a = store.get().workouts.active;
  const show = !!a && !route.startsWith('/workout');
  document.body.classList.toggle('has-bar', show);
  if (!bar) return;
  bar.hidden = !show;
  if (!show) return;
  nameEl.textContent = a.name;
  statusEl.textContent = statusText(a);
  bar.classList.toggle('is-resting', a.cur?.state === 'resting');
}

/** Create the bar once and keep it in sync. */
export function initWorkoutBar() {
  nameEl = h('strong', { class: 'workout-bar__name' });
  statusEl = h('span', { class: 'workout-bar__status mono' });
  bar = h('button', {
    type: 'button', class: 'workout-bar', hidden: true,
    'aria-label': 'Workout in progress. Return to workout.',
    onClick: () => navigate('/workout'),
  },
  h('span', { class: 'pulse-dot', 'aria-hidden': 'true' }),
  h('span', { class: 'workout-bar__text' }, nameEl, statusEl),
  h('span', { class: 'workout-bar__go' }, 'Return', icon('right')));
  document.body.prepend(bar);
  store.subscribe(refresh);
  onTick(refresh);
  refresh();
}

/** Called by the router on every navigation. */
export function setBarRoute(path) {
  route = path;
  refresh();
}
