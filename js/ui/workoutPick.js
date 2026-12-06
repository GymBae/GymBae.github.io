/**
 * ui/workoutPick.js — choose the next exercise. Done ones are marked, skipped ones
 * can be picked again, and exercises can be added on the fly.
 */
import * as ws from '../workoutState.js';
import { h, plural, fmtClock, fmtDuration, fmtVolume } from '../utils.js';
import { header, body, actionBar, button, iconButton, badge, sectionTitle } from '../components/ui.js';
import { icon } from '../components/icons.js';
import { gifThumb } from '../components/gif.js';
import { openModal, confirmDialog, alertDialog } from '../components/modal.js';
import { exerciseDialog } from '../components/exerciseDialog.js';
import { setEditor } from '../components/setEditor.js';
import { navigate } from '../router.js';
import { onTick } from '../timer.js';
import { describeSets } from '../stats.js';
import { setsSummary, lastLine } from './workoutSetup.js';

/** Modal with the set editor, for exercises that haven't been started yet. */
export async function adjustSets(exId, refresh) {
  const ex = ws.findEx(ws.getActive(), exId);
  await openModal({
    title: `Sets · ${ex.name}`,
    className: 'modal--form',
    body: setEditor(exId),
    actions: [{ label: 'Done', variant: 'primary', value: true }],
  });
  refresh?.();
}

export function pickView(host, a, { refresh }) {
  const total = a.exercises.length;
  const done = a.exercises.filter((e) => e.status === 'done').length;
  const allDone = total > 0 && done === total;
  const justDone = ws.findEx(a, a.lastCompleted);

  const elapsed = h('span', { class: 'mono' }, '0:00');
  const tick = () => { elapsed.textContent = fmtClock(Date.now() - (a.startedAt || Date.now())); };
  tick();
  const stopTick = onTick(tick);

  const remaining = a.exercises.filter((e) => e.status !== 'done');
  const completed = a.exercises.filter((e) => e.status === 'done');

  function item(ex) {
    const isDone = ex.status === 'done';
    const statusBadge = isDone ? badge('Done', 'success', 'check')
      : ex.status === 'skipped' ? badge('Skipped', 'warning', 'skip')
        : null;
    const meta = isDone
      ? `${describeSets(ex.result.sets)} · ${fmtVolume(ex.result.volume)}`
      : setsSummary(ex);

    const main = h('button', {
      type: 'button', class: 'ex-pick__main',
      'aria-label': isDone ? `${ex.name}, done. View results.` : `Start ${ex.name}`,
      onClick: () => (isDone ? showResult(ex) : ws.startExercise(ex.id)),
    },
    gifThumb(ex.gif, { size: 'md', enlarge: false, alt: ex.name }),
    h('span', { class: 'ex-pick__text' },
      h('strong', null, ex.name),
      h('span', { class: 'muted' }, meta),
      !isDone ? h('span', { class: 'ex-pick__last' }, lastLine(ex.name)) : null),
    statusBadge || h('span', { class: 'ex-pick__go' }, icon('play')));

    return h('li', { class: `ex-pick${isDone ? ' is-done' : ''}${ex.id === a.lastCompleted ? ' is-fresh' : ''}` },
      main,
      !isDone ? iconButton('edit', `Adjust sets for ${ex.name}`, () => adjustSets(ex.id, refresh), { cls: 'ex-pick__adjust' }) : null);
  }

  function showResult(ex) {
    const r = ex.result;
    alertDialog({
      title: ex.name,
      message: h('div', { class: 'result-mini' },
        h('ul', { class: 'set-table' }, r.sets.map((s) => h('li', null,
          h('span', { class: 'set-table__label' }, s.label),
          h('span', null, `${s.reps} × ${s.weight} kg`),
          h('span', { class: 'muted mono' }, fmtClock(s.durationMs))))),
        h('p', { class: 'muted' }, `${fmtDuration(r.durationMs)} total · ${fmtVolume(r.volume)} volume`)),
    });
  }

  async function add() {
    const ex = await exerciseDialog(null);
    if (!ex) return;
    const id = ws.addExercise(ex);
    await adjustSets(id, refresh);
  }

  async function finish() {
    const cur = ws.getActive();
    const doneCount = cur.exercises.filter((e) => e.status === 'done').length;
    if (!doneCount) {
      const ok = await confirmDialog({
        title: 'Nothing completed yet', message: 'You haven’t finished any exercise. Discard this workout?',
        confirmLabel: 'Discard workout', cancelLabel: 'Keep going', danger: true,
      });
      if (ok) { ws.discardWorkout(); navigate('/'); }
      return;
    }
    const left = cur.exercises.filter((e) => e.status !== 'done');
    if (left.length) {
      const ok = await confirmDialog({
        title: 'Finish workout?',
        message: `${plural(left.length, 'exercise')} not done (${left.map((e) => e.name).join(', ')}). They’ll be recorded as skipped.`,
        confirmLabel: 'Finish workout', cancelLabel: 'Keep going',
      });
      if (!ok) return;
    }
    const id = ws.finishWorkout();
    if (id) navigate(`/summary/${id}`);
  }

  async function discard() {
    const ok = await confirmDialog({
      title: 'Discard workout?', message: 'Everything recorded in this workout will be lost.',
      confirmLabel: 'Discard', cancelLabel: 'Keep it', danger: true,
    });
    if (ok) { ws.discardWorkout(); navigate('/'); }
  }

  const pct = total ? Math.round((done / total) * 100) : 0;

  host.append(h('section', { class: 'screen' },
    header({
      title: a.name,
      subtitle: null,
      back: '/',
      actions: [iconButton('trash', 'Discard workout', discard, { cls: 'icon-btn--danger' })],
    }),
    body(
      h('div', { class: 'workout-progress card' },
        h('div', { class: 'workout-progress__row' },
          h('span', null, h('strong', null, `${done} of ${total}`), ' exercises done'),
          h('span', { class: 'workout-progress__time' }, icon('timer'), elapsed)),
        h('div', { class: 'progress', role: 'progressbar', 'aria-valuemin': 0, 'aria-valuemax': total, 'aria-valuenow': done, 'aria-label': 'Workout progress' },
          h('span', { class: 'progress__bar', style: { transform: `scaleX(${pct / 100})` } }))),
      justDone && !allDone ? h('p', { class: 'callout' }, icon('sparkle'),
        `${justDone.name} saved! Pick whichever machine is free next.`) : null,
      allDone ? h('p', { class: 'callout callout--success' }, icon('trophy'), 'Every exercise done — finish the workout to see your summary.') : null,
      remaining.length ? sectionTitle(done ? 'Remaining' : 'Choose your first exercise') : null,
      remaining.length ? h('ul', { class: 'ex-pick-list' }, remaining.map(item)) : null,
      button({ label: 'Add exercise', icon: 'plus', variant: 'secondary', block: true, onClick: add, cls: 'btn--dashed' }),
      completed.length ? sectionTitle('Completed') : null,
      completed.length ? h('ul', { class: 'ex-pick-list' }, completed.map(item)) : null),
    actionBar(button({
      label: 'Finish workout', icon: 'flag', variant: allDone ? 'primary' : 'secondary', block: true,
      size: allDone ? 'lg' : null, onClick: finish,
    }))));

  return stopTick;
}
