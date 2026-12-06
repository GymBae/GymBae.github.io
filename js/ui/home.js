/**
 * ui/home.js — Home screen: active workout banner, quick stats, last workout, recent PRs.
 */
import * as store from '../store.js';
import { h, fmtClock, fmtCountdown, fmtDate, fmtDuration, fmtVolume, fmtKg, plural } from '../utils.js';
import { screen, body, actionBar, button, card, statTile, sectionTitle, badge } from '../components/ui.js';
import { icon } from '../components/icons.js';
import { navigate } from '../router.js';
import { onTick } from '../timer.js';
import { weekCount, totals } from '../stats.js';
import { applyTheme } from '../theme.js';
import { startPlan } from './startWorkout.js';

function greeting() {
  const hr = new Date().getHours();
  if (hr < 5) return 'Late-night session';
  if (hr < 12) return 'Good morning';
  if (hr < 18) return 'Good afternoon';
  return 'Good evening';
}

export function render(root) {
  const d = store.get();
  const a = d.workouts.active;
  const cleanups = [];

  const hero = h('div', { class: 'hero' },
    h('img', { src: 'icons/GymBae.png', alt: 'LiftLog', class: 'hero__logo' }),
    h('p', { class: 'hero__eyebrow' }, greeting()),
    h('h1', { class: 'hero__title screen-title', tabindex: '-1' }, a ? 'Your workout is waiting' : 'Ready to lift?'),
    h('p', { class: 'hero__text' }, a
      ? 'Pick up right where you left off.'
      : d.history.length ? 'Consistency beats intensity. Let’s go.' : 'Start a plan or build one on the spot.'));

  const parts = [hero];

  /* Active workout banner with a live clock */
  if (a) {
    const status = h('span', { class: 'mono' });
    const update = () => {
      const c = a.cur;
      if (c?.state === 'resting') status.textContent = `Resting · ${fmtCountdown(c.restEndsAt - Date.now())}`;
      else if (c?.state === 'working') status.textContent = `Set in progress · ${fmtClock(Date.now() - c.setStartedAt)}`;
      else if (a.startedAt) status.textContent = `Elapsed · ${fmtClock(Date.now() - a.startedAt)}`;
      else status.textContent = 'Setting up';
    };
    update();
    cleanups.push(onTick(update));
    parts.push(h('button', { type: 'button', class: 'card card--active', onClick: () => navigate('/workout') },
      h('span', { class: 'pulse-dot', 'aria-hidden': 'true' }),
      h('span', { class: 'card--active__text' },
        h('strong', null, a.name),
        status),
      icon('right')));
  }

  /* First-run style picker */
  if (!d.settings.onboarded) {
    const pick = (style) => {
      store.updateSettings({ style, onboarded: true });
      applyTheme(store.get().settings, { animate: true });
      navigate('/');
    };
    parts.push(card({ class: 'card--onboard' },
      h('h2', { class: 'card__title' }, 'Pick your vibe'),
      h('p', { class: 'muted' }, 'You can change style and light/dark mode any time in Settings.'),
      h('div', { class: 'onboard-choices' },
        button({ label: 'Girl', icon: 'heart', variant: 'secondary', onClick: () => pick('girl'), cls: 'onboard-choice onboard-choice--girl' }),
        button({ label: 'Bro', icon: 'bolt', variant: 'secondary', onClick: () => pick('bro'), cls: 'onboard-choice onboard-choice--bro' }))));
  }

  /* Stats */
  const t = totals();
  parts.push(h('div', { class: 'stats-grid' },
    statTile('This week', String(weekCount()), { ic: 'fire', accent: true }),
    statTile('Workouts', String(t.workouts), { ic: 'flag' }),
    statTile('Total lifted', fmtVolume(t.volume), { ic: 'dumbbell' })));

  /* Last workout */
  const last = d.history[0];
  if (last) {
    parts.push(sectionTitle('Last workout'));
    parts.push(h('button', { type: 'button', class: 'card card--link', onClick: () => navigate(`/history/${last.id}`) },
      h('div', { class: 'card__row' },
        h('div', null,
          h('strong', { class: 'card__title' }, last.planName),
          h('p', { class: 'muted' }, `${fmtDate(last.endedAt)} · ${fmtDuration(last.durationMs)} · ${plural(last.exercises.length, 'exercise')}`)),
        icon('right')),
      h('p', { class: 'card__big' }, fmtVolume(last.totalVolume), h('span', { class: 'muted' }, ' volume'))));
  }

  /* Recent PRs */
  const prs = d.history.slice(0, 8).flatMap((w) => (w.prs || []).map((p) => ({ ...p, date: w.endedAt }))).slice(0, 4);
  if (prs.length) {
    parts.push(sectionTitle('Recent records'));
    parts.push(h('ul', { class: 'list' }, prs.map((p) => h('li', null,
      h('button', { type: 'button', class: 'list-item', onClick: () => navigate(`/exercise/${encodeURIComponent(p.name)}`) },
        icon('trophy', 'list-item__icon list-item__icon--gold'),
        h('span', { class: 'list-item__main' },
          h('strong', null, p.name),
          h('span', { class: 'muted' }, p.type === 'weight' ? `Heaviest: ${fmtKg(p.value)}` : `Volume: ${fmtVolume(p.value)}`)),
        badge(fmtDate(p.date, { weekday: false }), 'neutral'))))));
  }

  /* Quick start from plans */
  if (!a && d.plans.length) {
    parts.push(sectionTitle('Quick start'));
    parts.push(h('div', { class: 'quick-plans' }, d.plans.slice(0, 4).map((p) =>
      h('button', { type: 'button', class: 'quick-plan', onClick: () => startPlan(p) },
        h('strong', null, p.name),
        h('span', { class: 'muted' }, plural(p.exercises.length, 'exercise')),
        icon('play')))));
  }

  root.append(screen('screen--home',
    body(...parts),
    actionBar(button({
      label: a ? 'Resume workout' : 'Start workout', icon: 'play', variant: 'primary', size: 'lg', block: true,
      onClick: () => navigate(a ? '/workout' : '/start'),
    }))));

  return () => cleanups.forEach((fn) => fn());
}
