/**
 * app.js — entry point.
 * Loads data, applies the theme, registers routes, starts the workout engine,
 * offers to resume an unfinished workout and registers the service worker.
 */
import * as store from './store.js';
import { route, startRouter, navigate, getPath } from './router.js';
import { applyTheme, watchSystemTheme } from './theme.js';
import { unlockAudio } from './audio.js';
import { startEngine } from './workoutEngine.js';
import { gcGifs } from './gifstore.js';
import { discardWorkout } from './workoutState.js';
import { h, fmtTime, downloadFile } from './utils.js';
import { toast } from './components/toast.js';
import { initWorkoutBar, setBarRoute } from './components/workoutBar.js';
import { initSync, syncProfile } from './sync.js';
import { openModal, confirmDialog } from './components/modal.js';

import * as home from './ui/home.js';
import * as plans from './ui/plans.js';
import * as planEditor from './ui/planEditor.js';
import * as startWorkout from './ui/startWorkout.js';
import * as workout from './ui/workout.js';
import * as summary from './ui/summary.js';
import * as historyScreen from './ui/history.js';
import * as exerciseProgress from './ui/exerciseProgress.js';
import * as settings from './ui/settings.js';

/* ---- data + theme ---- */
store.load();
applyTheme(store.get().settings);
watchSystemTheme(() => store.get().settings);
store.onError((msg) => toast(msg, { type: 'error', duration: 7000 }));

/* ---- routes ---- */
route('/', home.render);
route('/plans', plans.render);
route('/plans/:id', planEditor.render);
route('/start', startWorkout.render);
route('/workout', workout.render);
route('/summary/:id', summary.render);
route('/history', historyScreen.renderList);
route('/history/:id', historyScreen.renderDetail);
route('/exercise/:name', exerciseProgress.render);
route('/settings', settings.render);

/* ---- navigation chrome ---- */
const nav = document.querySelector('.bottom-nav');
const NAV_SECTION = { '': 'home', start: 'home', plans: 'plans', history: 'history', exercise: 'history', summary: 'history', settings: 'settings', workout: 'home' };

function onNavigate(path) {
  const section = path.split('/')[1] || '';
  const active = NAV_SECTION[section] || 'home';
  nav.querySelectorAll('[data-nav]').forEach((a) => {
    if (a.dataset.nav === active) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  });
  // Full-screen workout: hide the bottom nav so the action buttons sit at the bottom.
  document.body.classList.toggle('no-nav', section === 'workout');
  setBarRoute(path);
}

initWorkoutBar();
startRouter(document.getElementById('app'), { onNavigate });
startEngine();

/* Browsers only allow audio after a user gesture. */
const unlock = () => unlockAudio();
window.addEventListener('pointerdown', unlock, { once: true, capture: true });
window.addEventListener('keydown', unlock, { once: true, capture: true });

/* ---- startup checks ---- */
/** Re-draw the current screen if it shows plans (after a pull from GitHub changed them). */
function refreshPlanScreens() {
  const p = getPath();
  if (p === '/' || p === '/plans' || p === '/start') navigate(p);
}

/** First launch only: ask who is using the app and pick that person's default theme. */
async function chooseProfile() {
  const who = await openModal({
    title: 'Who’s training?',
    dismissible: false,
    className: 'modal--profile',
    body: h('p', { class: 'modal__text' }, 'Pick your name. Your plans and theme are kept separate from the other person’s.'),
    actions: [
      { label: 'Ness', icon: 'heart', variant: 'primary', value: 'ness', autofocus: true },
      { label: 'Oussama', icon: 'bolt', variant: 'primary', value: 'oussama' },
    ],
  });
  store.setProfile(who);
  // Ness → Girl · Dark, Oussama → Bro · Dark (both can change it later in Settings)
  store.updateSettings({ style: who === 'ness' ? 'girl' : 'bro', mode: 'dark', onboarded: true });
  applyTheme(store.get().settings, { animate: true });
  navigate('/');
}

(async function startupChecks() {
  initSync();
  if (!store.get().settings.profile) await chooseProfile();
  // Fetch the latest plans from GitHub in the background.
  syncProfile(store.get().settings.profile).then((changed) => { if (changed) refreshPlanScreens(); });
  const issue = store.getLoadIssue();
  if (issue?.type === 'corrupt') {
    await openModal({
      title: 'Your saved data couldn’t be read',
      body: h('p', { class: 'modal__text' }, 'The data on this device was damaged, so GymBae started fresh with the sample plans. You can download the damaged data (for example to repair it) or restore a backup from Settings → Import data.'),
      actions: [
        { label: 'Download damaged data', onClick: () => { downloadFile('gymbae-damaged-data.txt', issue.raw, 'text/plain'); return false; } },
        { label: 'OK', variant: 'primary', value: true },
      ],
    });
  } else if (issue?.type === 'unavailable') {
    toast('Storage is blocked in this browser (private mode?). Changes won’t be saved after you close the app.', { type: 'error', duration: 9000 });
  }

  const active = store.get().workouts.active;
  if (active && getPath() !== '/workout') {
    const choice = await openModal({
      title: 'Resume your workout?',
      body: h('p', { class: 'modal__text' }, `“${active.name}” from ${fmtTime(active.createdAt)} isn’t finished yet.`),
      actions: [
        { label: 'Discard', variant: 'ghost', value: 'discard' },
        { label: 'Later', value: 'later' },
        { label: 'Resume', variant: 'primary', value: 'resume', autofocus: true },
      ],
    });
    if (choice === 'resume') navigate('/workout');
    else if (choice === 'discard') {
      const ok = await confirmDialog({ title: 'Discard workout?', message: 'Everything recorded in it will be lost.', confirmLabel: 'Discard', danger: true });
      if (ok) { discardWorkout(); navigate('/'); }
    }
  }

  // Clean up uploaded GIFs that nothing references any more.
  gcGifs(store.collectGifIds()).catch(() => {});
})();

/* ---- offline support ---- */
if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  const register = () => navigator.serviceWorker.register('./sw.js').catch((err) => console.warn('Service worker registration failed:', err));
  if (document.readyState === 'complete') register();
  else window.addEventListener('load', register);
}
