/**
 * ui/history.js — list of past workouts by date, and the detail view of one workout.
 */
import * as store from '../store.js';
import { h, fmtDate, fmtDateTime, fmtDuration, fmtVolume, fmtClock, fmtNum, plural } from '../utils.js';
import { screen, header, body, emptyState, button, iconButton, statTile, badge, actionBar } from '../components/ui.js';
import { icon } from '../components/icons.js';
import { gifThumb } from '../components/gif.js';
import { confirmDialog } from '../components/modal.js';
import { toast } from '../components/toast.js';
import { navigate } from '../router.js';

export function renderList(root) {
  const { history } = store.get();

  let content;
  if (!history.length) {
    content = emptyState({
      icon: 'history', title: 'No workouts yet',
      text: 'Finish your first workout and it will show up here with all its stats.',
      action: button({ label: 'Start a workout', icon: 'play', variant: 'primary', onClick: () => navigate('/start') }),
    });
  } else {
    // Group by month.
    const groups = new Map();
    for (const w of history) {
      const key = new Date(w.endedAt).toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(w);
    }
    content = [...groups.entries()].map(([month, list]) => h('section', { class: 'history-group' },
      h('h2', { class: 'history-group__title' }, month),
      h('ul', { class: 'list' }, list.map((w) => h('li', null,
        h('button', { type: 'button', class: 'history-item', onClick: () => navigate(`/history/${w.id}`) },
          h('span', { class: 'history-item__date' },
            h('span', { class: 'history-item__day' }, String(new Date(w.endedAt).getDate())),
            h('span', { class: 'history-item__wd' }, new Date(w.endedAt).toLocaleDateString(undefined, { weekday: 'short' }))),
          h('span', { class: 'list-item__main' },
            h('strong', null, w.planName),
            h('span', { class: 'muted' }, `${fmtDuration(w.durationMs)} · ${plural(w.exercises.length, 'exercise')} · ${fmtVolume(w.totalVolume)}`)),
          w.prs?.length ? badge(String(w.prs.length), 'gold', 'trophy') : null,
          icon('right')))))));
  }

  root.append(screen('',
    header({ title: 'History', subtitle: history.length ? plural(history.length, 'workout') : null }),
    body(content)));
}

export function renderDetail(root, { id }) {
  const w = store.get().history.find((x) => x.id === id);
  if (!w) {
    root.append(screen('', header({ title: 'Workout', back: '/history' }),
      body(emptyState({ icon: 'history', title: 'Workout not found', text: 'It may have been deleted.' }))));
    return;
  }

  async function remove() {
    const ok = await confirmDialog({
      title: 'Delete this workout?', message: `${w.planName} on ${fmtDate(w.endedAt)} will be removed from your history and stats.`,
      confirmLabel: 'Delete', danger: true,
    });
    if (!ok) return;
    store.deleteHistory(w.id);
    toast('Workout deleted', { type: 'success' });
    navigate('/history');
  }

  const prNames = new Set((w.prs || []).map((p) => p.name));

  root.append(screen('',
    header({
      title: w.planName, subtitle: fmtDateTime(w.endedAt), back: '/history',
      actions: [iconButton('trash', 'Delete workout', remove, { cls: 'icon-btn--danger' })],
    }),
    body(
      h('div', { class: 'stats-grid' },
        statTile('Total time', fmtDuration(w.durationMs), { ic: 'timer' }),
        statTile('Exercises', String(w.exercises.length), { ic: 'dumbbell' }),
        statTile('Volume', fmtVolume(w.totalVolume), { ic: 'fire', accent: true })),
      w.exercises.map((e) => h('article', { class: 'card history-ex' },
        h('div', { class: 'history-ex__head' },
          gifThumb(e.gif, { size: 'md', alt: `How to do ${e.name}` }),
          h('button', { type: 'button', class: 'history-ex__name', onClick: () => navigate(`/exercise/${encodeURIComponent(e.name)}`) },
            h('strong', null, e.name),
            h('span', { class: 'muted' }, 'View progress'),
            icon('right')),
          prNames.has(e.name) ? badge('PR', 'gold', 'trophy') : null),
        h('ul', { class: 'set-table' }, e.sets.map((s) => h('li', null,
          h('span', { class: 'set-table__label' }, s.label),
          h('span', null, `${s.reps} × ${fmtNum(s.weight)} kg`),
          h('span', { class: 'muted mono' }, s.durationMs ? fmtClock(s.durationMs) : '')))),
        h('p', { class: 'history-ex__stats muted' },
          `${fmtDuration(e.durationMs || 0)} total · ${fmtDuration(e.restMs || 0)} rest · ${fmtVolume(e.volume)} volume`))),
      w.skipped?.length ? h('p', { class: 'muted' }, `Skipped: ${w.skipped.join(', ')}`) : null),
    actionBar(button({ label: 'Back to history', icon: 'left', variant: 'secondary', block: true, onClick: () => navigate('/history') }))));
}
