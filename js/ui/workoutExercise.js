/**
 * ui/workoutExercise.js — running an exercise.
 *   ready    → "Start set" starts the stopwatch
 *   working  → "Done" stops it and starts the rest countdown
 *   resting  → ring countdown; only "+30s" / "+1 min". Next buttons are LOCKED.
 *   complete → rest after the last set is over → "Next exercise" opens the recap
 * All times are computed from timestamps stored in the workout state.
 */
import * as store from '../store.js';
import * as ws from '../workoutState.js';
import { h, fmtClock, fmtCountdown, fmtDate, fmtNum, plural } from '../utils.js';
import { header, body, actionBar, button, iconButton } from '../components/ui.js';
import { icon } from '../components/icons.js';
import { gifThumb } from '../components/gif.js';
import { navigate } from '../router.js';
import { onTick } from '../timer.js';
import { unlockAudio } from '../audio.js';
import { lastPerformance, describeSets } from '../stats.js';
import { adjustSets } from './workoutPick.js';

const R = 88;
const CIRC = 2 * Math.PI * R;
let previousState = null; // to animate the unlock when rest ends

export function exerciseView(host, a, { refresh }) {
  const c = a.cur;
  const ex = ws.findEx(a, c.exId);
  if (!ex) { ws.leaveExercise(false); return; }

  const totalSets = ex.sets.length;
  const doneSets = ex.run?.setDurations.length || 0;
  const idx = Math.min(c.setIndex, totalSets - 1);
  const row = ex.sets[idx];
  const isLastSet = c.setIndex >= totalSets - 1;
  const exDone = a.exercises.filter((e) => e.status === 'done').length;
  const canLeave = c.state === 'ready' && doneSets === 0;
  const justUnlocked = previousState === 'resting' && (c.state === 'ready' || c.state === 'complete');
  previousState = c.state;

  const last = lastPerformance(ex.name);

  /* ---- progress ---- */
  const setLabel = c.state === 'complete'
    ? `All ${totalSets} sets done`
    : `Set ${idx + 1} of ${totalSets}${row.label !== String(idx + 1) ? ` · ${row.label}` : ''}`;
  const dots = h('div', { class: 'set-dots', 'aria-hidden': 'true' },
    ex.sets.map((_, i) => h('span', {
      class: `set-dot${i < doneSets ? ' is-done' : ''}${i === idx && c.state !== 'complete' ? ' is-current' : ''}`,
    })));

  /* ---- timer panel ---- */
  const timerText = h('span', { class: 'timer-face__time mono' });
  const timerCaption = h('p', { class: 'timer-caption' });
  let ringBar = null;
  let ringWrap = null;
  let timerPanel;

  if (c.state === 'resting') {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 200 200');
    svg.setAttribute('class', 'ring');
    svg.setAttribute('aria-hidden', 'true');
    svg.innerHTML = `<circle class="ring__track" cx="100" cy="100" r="${R}"/><circle class="ring__bar" cx="100" cy="100" r="${R}" stroke-dasharray="${CIRC}" stroke-dashoffset="0" transform="rotate(-90 100 100)"/>`;
    ringBar = svg.querySelector('.ring__bar');
    ringWrap = h('div', { class: 'rest-ring', role: 'timer', 'aria-live': 'off', 'aria-label': 'Rest time remaining' },
      svg,
      h('div', { class: 'rest-ring__center' },
        h('span', { class: 'rest-ring__label' }, isLastSet ? 'Exercise rest' : 'Rest'),
        timerText,
        h('span', { class: 'rest-ring__next' }, isLastSet ? 'then: recap' : `next: ${ex.sets[c.setIndex + 1]?.label ?? ''}`)));
    timerPanel = h('div', { class: 'timer-panel timer-panel--rest' },
      ringWrap,
      h('div', { class: 'add-time' },
        button({ label: '+30s', icon: 'plus', variant: 'secondary', onClick: () => { ws.addRest(30); update(Date.now()); } }),
        button({ label: '+1 min', icon: 'plus', variant: 'secondary', onClick: () => { ws.addRest(60); update(Date.now()); } })),
      timerCaption);
    timerCaption.id = 'rest-hint';
    timerCaption.append(icon('lock'), ' Rest is part of the workout — the next step unlocks at 0:00.');
  } else if (c.state === 'complete') {
    timerPanel = h('div', { class: 'timer-panel timer-panel--complete' },
      h('div', { class: 'done-badge pop-in' }, icon('check')),
      h('p', { class: 'timer-caption' }, 'All sets and rest done. Let’s review it.'));
  } else {
    timerPanel = h('div', { class: `timer-panel${c.state === 'working' ? ' is-working' : ''}` },
      h('div', { class: 'timer-face', role: 'timer', 'aria-label': c.state === 'working' ? 'Set duration' : 'Set timer' },
        c.state === 'working' ? h('span', { class: 'timer-face__dot', 'aria-hidden': 'true' }) : null,
        timerText),
      timerCaption);
    timerCaption.textContent = c.state === 'working' ? 'Set in progress — tap Done when you finish your reps.' : 'Tap Start set when you’re ready.';
  }

  /* ---- live updates ---- */
  function update(now) {
    const cur = ws.getActive()?.cur;
    if (!cur) return;
    if (cur.state === 'working') {
      timerText.textContent = fmtClock(now - cur.setStartedAt);
    } else if (cur.state === 'resting' && ringBar) {
      const total = cur.restEndsAt - cur.restStartedAt;
      const left = Math.max(0, cur.restEndsAt - now);
      timerText.textContent = fmtCountdown(left);
      ringBar.style.strokeDashoffset = String(CIRC * (1 - left / total));
      ringWrap.classList.toggle('is-ending', left <= 10_000);
      ringWrap.setAttribute('aria-valuetext', `${fmtCountdown(left)} remaining`);
    } else if (cur.state === 'ready') {
      timerText.textContent = '0:00';
    }
  }
  update(Date.now());
  const stopTick = onTick(update);

  /* ---- completed sets so far ---- */
  const doneList = doneSets
    ? h('ul', { class: 'set-table' }, ex.sets.slice(0, doneSets).map((r, i) => h('li', null,
      h('span', { class: 'set-table__label' }, icon('check'), r.label),
      h('span', null, `${r.reps} × ${fmtNum(r.weight)} kg`),
      h('span', { class: 'muted mono' }, fmtClock(ex.run.setDurations[i])))))
    : null;

  /* ---- actions ---- */
  let actions;
  if (c.state === 'ready') {
    actions = [
      canLeave ? button({ label: 'Skip for now', icon: 'skip', variant: 'secondary', onClick: () => ws.leaveExercise(true) }) : null,
      button({
        label: doneSets ? 'Start next set' : 'Start set', icon: 'play', variant: 'primary', size: 'lg',
        cls: `btn--grow${justUnlocked ? ' unlock-pop' : ''}`,
        onClick: () => { unlockAudio(); ws.startSet(); },
      }),
    ];
  } else if (c.state === 'working') {
    actions = [button({ label: 'Done', icon: 'check', variant: 'success', size: 'lg', block: true, onClick: () => { unlockAudio(); const st = store.get().settings; ws.finishSet(st.restSeconds, st.exerciseRestSeconds); } })];
  } else if (c.state === 'resting') {
    actions = [button({
      label: isLastSet ? 'Next exercise' : 'Start next set', icon: 'lock', variant: 'primary', size: 'lg', block: true,
      disabled: true, cls: 'is-locked', attrs: { 'aria-describedby': 'rest-hint' },
    })];
  } else {
    actions = [button({ label: 'Next exercise', icon: 'right', variant: 'primary', size: 'lg', block: true, cls: justUnlocked ? 'unlock-pop' : '', onClick: () => ws.goToRecap() })];
  }

  host.append(h('section', { class: 'screen screen--exercise' },
    header({
      title: ex.name,
      subtitle: `Exercise ${Math.min(exDone + 1, a.exercises.length)} of ${a.exercises.length}`,
      back: canLeave ? () => ws.leaveExercise(false) : null,
      actions: [iconButton('home', 'Go to home (workout keeps running)', () => navigate('/'))],
    }),
    body(
      h('div', { class: 'set-progress' },
        h('span', { class: 'set-progress__label' }, setLabel),
        dots),
      ex.gif ? h('div', { class: 'exercise-media' }, gifThumb(ex.gif, { size: 'xl', alt: `How to do ${ex.name}` })) : null,
      c.state !== 'complete' ? h('div', { class: 'target card' },
        h('span', { class: 'target__label' }, c.state === 'resting' ? 'Up next' : 'Target'),
        (() => {
          const r = c.state === 'resting' ? ex.sets[c.setIndex + 1] : row;
          return r
            ? h('span', { class: 'target__value' }, h('strong', null, String(r.reps)), ' reps × ', h('strong', null, fmtNum(r.weight)), ' kg')
            : h('span', { class: 'target__value' }, 'Recap');
        })(),
        canLeave ? h('button', { type: 'button', class: 'link-btn', onClick: () => adjustSets(ex.id, refresh) }, icon('edit'), 'Adjust sets') : null) : null,
      timerPanel,
      h('p', { class: 'last-perf' }, icon('history'), last
        ? `Last time (${fmtDate(last.date, { weekday: false })}): ${describeSets(last.sets)}`
        : 'First time doing this one — no previous record.'),
      ex.notes ? h('p', { class: 'note' }, ex.notes) : null,
      doneList ? h('div', null, h('h2', { class: 'mini-title' }, `${plural(doneSets, 'set')} done`), doneList) : null),
    actionBar(...actions)));

  return stopTick;
}
