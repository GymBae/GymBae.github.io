/**
 * ui/workoutRecap.js — end-of-exercise recap.
 * Shows the same rows as planned, asks "Did you complete the exercise like this?",
 * lets the user correct reps/weight with steppers, shows stats, then saves.
 */
import * as ws from '../workoutState.js';
import { h, fmtClock, fmtDuration, fmtVolume, fmtNum, sum } from '../utils.js';
import { header, body, actionBar, button, statTile } from '../components/ui.js';
import { icon } from '../components/icons.js';
import { createStepper } from '../components/stepper.js';
import { celebrate } from '../components/confetti.js';
import { toast } from '../components/toast.js';
import { setsVolume } from '../stats.js';

export function recapView(host, a) {
  const ex = ws.findEx(a, a.cur.exId);
  const run = ex.run;
  const rows = ex.sets.map((r) => ({ ...r }));
  let editing = false;

  const totalMs = Math.max(0, (run.endedAt || Date.now()) - (run.startedAt || Date.now()));
  const restMs = sum(run.restDurations);

  const volumeEl = h('span', { class: 'stat__value' }, fmtVolume(setsVolume(rows)));
  const updateVolume = () => { volumeEl.textContent = fmtVolume(setsVolume(rows)); };

  const rowsHost = h('div', { class: 'recap-rows' });
  const bar = h('div', { class: 'action-bar__inner' });

  function renderRows() {
    if (!editing) {
      rowsHost.replaceChildren(h('ul', { class: 'set-table set-table--recap' }, rows.map((r, i) => h('li', null,
        h('span', { class: 'set-table__label' }, r.label),
        h('span', null, h('strong', null, String(r.reps)), ' × ', h('strong', null, fmtNum(r.weight)), ' kg'),
        h('span', { class: 'muted mono', title: 'Set duration' }, icon('timer'), fmtClock(run.setDurations[i] || 0))))));
      return;
    }
    rowsHost.replaceChildren(h('div', { class: 'set-rows' }, rows.map((r, i) => {
      const label = h('input', {
        class: 'set-row__label input input--sm', type: 'text', value: r.label, maxlength: 16,
        list: 'set-label-suggestions', 'aria-label': `Name of set ${i + 1}`,
        onChange: (e) => { r.label = e.target.value.trim() || String(i + 1); e.target.value = r.label; },
      });
      const reps = createStepper({ value: r.reps, min: 0, max: 100, size: 'sm', label: `Reps done in set ${i + 1}`, onChange: (v) => { r.reps = v; updateVolume(); } });
      const weight = createStepper({ value: r.weight, min: 0, max: 500, step: 2.5, decimals: 2, unit: 'kg', size: 'sm', label: `Weight in kilograms for set ${i + 1}`, onChange: (v) => { r.weight = v; updateVolume(); } });
      return h('div', { class: 'set-row row-enter' },
        h('div', { class: 'set-row__head' },
          h('span', { class: 'set-row__num', 'aria-hidden': 'true' }, String(i + 1)),
          label,
          h('span', { class: 'muted mono set-row__time' }, fmtClock(run.setDurations[i] || 0))),
        h('div', { class: 'set-row__fields' },
          h('div', { class: 'set-row__field' }, h('span', { class: 'set-row__cap' }, 'Reps done'), reps.el),
          h('div', { class: 'set-row__field' }, h('span', { class: 'set-row__cap' }, 'Weight (kg)'), weight.el)));
    })));
  }

  function save() {
    ws.saveRecap(rows);
    toast(`${ex.name} saved`, { type: 'success' });
  }

  function renderBar() {
    bar.replaceChildren(...(editing
      ? [button({ label: 'Save', icon: 'save', variant: 'primary', size: 'lg', block: true, onClick: save })]
      : [
        button({ label: 'Edit', icon: 'edit', variant: 'secondary', size: 'lg', onClick: () => { editing = true; question.hidden = true; editHint.hidden = false; renderRows(); renderBar(); } }),
        button({ label: 'Yes, save', icon: 'check', variant: 'primary', size: 'lg', cls: 'btn--grow', onClick: save }),
      ]));
  }

  const question = h('p', { class: 'recap-question' }, 'Did you complete the exercise like this?');
  const editHint = h('p', { class: 'recap-question', hidden: true }, 'Adjust what you actually did, then save.');

  renderRows();
  renderBar();

  host.append(h('section', { class: 'screen screen--recap' },
    header({ title: 'Exercise complete!', subtitle: ex.name }),
    body(
      h('div', { class: 'recap-hero' }, h('div', { class: 'done-badge pop-in' }, icon('check'))),
      h('div', { class: 'stats-grid stats-grid--4' },
        statTile('Total time', fmtDuration(totalMs), { ic: 'timer' }),
        statTile('Rest time', fmtDuration(restMs), { ic: 'history' }),
        statTile('Avg. per set', fmtClock(sum(run.setDurations) / Math.max(1, run.setDurations.length)), { ic: 'play' }),
        h('div', { class: 'stat stat--accent' }, icon('dumbbell', 'stat__icon'), volumeEl, h('span', { class: 'stat__label' }, 'Volume'))),
      question,
      editHint,
      rowsHost),
    h('div', { class: 'action-bar' }, bar)));

  celebrate();
}
