/**
 * ui/workoutSetup.js — preview of the chosen plan's exercises (with GIF thumbnails)
 * and the set editor for each one. Ad-hoc workouts can add exercises here.
 */
import * as ws from '../workoutState.js';
import { h, plural, fmtDate, fmtNum } from '../utils.js';
import { header, body, actionBar, button, iconButton, emptyState } from '../components/ui.js';
import { icon } from '../components/icons.js';
import { gifThumb } from '../components/gif.js';
import { setEditor } from '../components/setEditor.js';
import { confirmDialog } from '../components/modal.js';
import { exerciseDialog } from '../components/exerciseDialog.js';
import { navigate } from '../router.js';
import { lastPerformance, describeSets } from '../stats.js';

/** Short summary line for a collapsed exercise card. */
export function setsSummary(ex) {
  const first = ex.sets.find((r) => !/warm/i.test(r.label)) || ex.sets[0];
  if (!first) return 'No sets';
  return `${plural(ex.sets.length, 'set')} · ${first.reps} × ${fmtNum(first.weight)} kg`;
}

export function lastLine(name) {
  const last = lastPerformance(name);
  return last ? `Last time (${fmtDate(last.date, { weekday: false })}): ${describeSets(last.sets)}` : 'First time — no previous record.';
}

export function setupView(host, a) {
  const expanded = new Set(a.exercises.length ? [a.exercises[0].id] : []);

  const titleEl = a.adHoc
    ? h('div', { class: 'title-input-wrap' },
      h('label', { class: 'visually-hidden', for: 'workout-name' }, 'Workout name'),
      h('input', {
        id: 'workout-name', class: 'title-input screen-title', type: 'text', value: a.name, maxlength: 60,
        onChange: (e) => ws.renameWorkout(e.target.value),
      }))
    : null;

  const list = h('div', { class: 'setup-list' });

  function exerciseCard(ex) {
    const isOpen = expanded.has(ex.id);
    const summary = h('span', { class: 'muted' }, setsSummary(ex));
    const bodyId = `setup-${ex.id}`;
    const panel = h('div', { class: 'setup-card__body', id: bodyId, hidden: !isOpen },
      h('p', { class: 'last-perf' }, icon('history'), lastLine(ex.name)),
      ex.notes ? h('p', { class: 'note' }, ex.notes) : null);
    if (isOpen) panel.append(setEditor(ex.id, { onChange: () => { summary.textContent = setsSummary(ws.findEx(ws.getActive(), ex.id)); } }));

    const toggleBtn = h('button', {
      type: 'button', class: 'setup-card__toggle', 'aria-expanded': String(isOpen), 'aria-controls': bodyId,
      onClick: () => {
        if (expanded.has(ex.id)) expanded.delete(ex.id); else expanded.add(ex.id);
        card.replaceWith(exerciseCard(ws.findEx(ws.getActive(), ex.id)));
      },
    },
    h('span', { class: 'setup-card__name' }, h('strong', null, ex.name), summary),
    icon(isOpen ? 'up' : 'down'));

    const card = h('article', { class: `card setup-card${isOpen ? ' is-open' : ''}` },
      h('div', { class: 'setup-card__head' },
        gifThumb(ex.gif, { size: 'md', alt: `How to do ${ex.name}` }),
        toggleBtn,
        iconButton('x', `Remove ${ex.name} from this workout`, async () => {
          const ok = await confirmDialog({ title: `Remove ${ex.name}?`, message: 'It will be removed from this workout only — your plan stays the same.', confirmLabel: 'Remove', danger: true });
          if (ok) ws.removeExercise(ex.id);
        }, { cls: 'icon-btn--sm' })),
      panel);
    return card;
  }

  function renderList() {
    const cur = ws.getActive();
    list.replaceChildren(...(cur.exercises.length
      ? cur.exercises.map(exerciseCard)
      : [emptyState({ icon: 'dumbbell', title: 'No exercises yet', text: 'Add exercises from your library or type new ones.' })]));
  }
  renderList();

  async function add() {
    const ex = await exerciseDialog(null);
    if (!ex) return;
    const id = ws.addExercise(ex);
    expanded.add(id);
    // The store change re-renders the view; scroll the new card into view afterwards.
    setTimeout(() => host.querySelector('.setup-card:last-of-type')?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 60);
  }

  async function cancel() {
    const ok = await confirmDialog({ title: 'Cancel this workout?', message: 'Your set-up will be discarded.', confirmLabel: 'Discard workout', cancelLabel: 'Keep it', danger: true });
    if (!ok) return;
    ws.discardWorkout();
    navigate('/');
  }

  host.append(h('section', { class: 'screen' },
    header({
      title: a.name, titleEl,
      subtitle: a.adHoc ? 'Quick workout · add exercises as you go' : `${plural(a.exercises.length, 'exercise')} · set your sets, reps & kg`,
      back: '/',
    }),
    body(
      list,
      button({ label: 'Add exercise', icon: 'plus', variant: 'secondary', block: true, onClick: add, cls: 'btn--dashed' })),
    actionBar(
      button({ label: 'Cancel', variant: 'secondary', onClick: cancel }),
      button({
        label: 'Begin workout', icon: 'play', variant: 'primary', cls: 'btn--grow', disabled: !a.exercises.length,
        onClick: () => ws.begin(),
      }))));
}
