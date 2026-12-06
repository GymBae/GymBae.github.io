/**
 * setEditor.js
 * Planned-sets editor for one exercise of the active workout:
 * a "Sets" stepper, then one row per set (name, reps stepper, weight stepper in kg).
 * Rows animate in/out when the number of sets changes. Edits go straight to the store.
 */
import { h, animateOut } from '../utils.js';
import { createStepper } from './stepper.js';
import { icon } from './icons.js';
import * as ws from '../workoutState.js';

export function setEditor(exId, { onChange } = {}) {
  const getEx = () => ws.findEx(ws.getActive(), exId);
  const ex = getEx();
  const changed = () => onChange?.();

  const rowsEl = h('div', { class: 'set-rows', role: 'list', 'aria-label': `Sets for ${ex.name}` });

  const countStepper = createStepper({
    value: ex.sets.length, min: 1, max: 20, label: `Number of sets for ${ex.name}`,
    onChange: (n) => { ws.setCount(exId, n); syncRows(); changed(); },
  });

  function rowEl(row, i) {
    const labelInput = h('input', {
      class: 'set-row__label input input--sm', type: 'text', value: row.label, maxlength: 16,
      list: 'set-label-suggestions', 'aria-label': `Name of set ${i + 1}`, autocomplete: 'off',
      onChange: (e) => {
        const v = e.target.value.trim() || String(i + 1);
        e.target.value = v;
        ws.updateRow(exId, row.id, { label: v });
        changed();
      },
    });
    const reps = createStepper({
      value: row.reps, min: 0, max: 100, size: 'sm', label: `Reps for set ${i + 1}`,
      onChange: (v) => { ws.updateRow(exId, row.id, { reps: v }); changed(); },
    });
    const weight = createStepper({
      value: row.weight, min: 0, max: 500, step: 2.5, decimals: 2, unit: 'kg', size: 'sm',
      label: `Weight in kilograms for set ${i + 1}`,
      onChange: (v) => { ws.updateRow(exId, row.id, { weight: v }); changed(); },
    });
    return h('div', { class: 'set-row', role: 'listitem', dataset: { id: row.id } },
      h('div', { class: 'set-row__head' },
        h('span', { class: 'set-row__num', 'aria-hidden': 'true' }, String(i + 1)),
        labelInput),
      h('div', { class: 'set-row__fields' },
        h('div', { class: 'set-row__field' }, h('span', { class: 'set-row__cap' }, 'Reps'), reps.el),
        h('div', { class: 'set-row__field' }, h('span', { class: 'set-row__cap' }, 'Weight (kg)'), weight.el)));
  }

  /** Add rows that are new, animate out rows that were removed. */
  function syncRows() {
    const current = getEx();
    const ids = new Set(current.sets.map((r) => r.id));
    [...rowsEl.children].forEach((c) => { if (!ids.has(c.dataset.id)) animateOut(c); });
    current.sets.forEach((r, i) => {
      if (!rowsEl.querySelector(`[data-id="${r.id}"]`)) {
        const el = rowEl(r, i);
        el.classList.add('row-enter');
        rowsEl.append(el);
      }
    });
  }

  function rebuild() {
    rowsEl.replaceChildren(...getEx().sets.map(rowEl));
  }

  rebuild();

  const fillBtn = h('button', {
    type: 'button', class: 'btn btn--ghost btn--sm',
    onClick: () => { ws.fillDown(exId); rebuild(); changed(); },
  }, icon('down'), h('span', { class: 'btn__label' }, 'Copy first set to all'));

  return h('div', { class: 'set-editor' },
    h('div', { class: 'set-editor__count' },
      h('span', { class: 'set-editor__count-label' }, 'Sets'),
      countStepper.el),
    rowsEl,
    h('div', { class: 'set-editor__tools' }, fillBtn));
}
