/**
 * ui/exerciseProgress.js — progress of one exercise over time:
 * personal bests plus SVG charts of max weight and volume.
 */
import { h, fmtDate, fmtKg, fmtVolume, fmtDuration, plural } from '../utils.js';
import { screen, header, body, emptyState, statTile, sectionTitle } from '../components/ui.js';
import { icon } from '../components/icons.js';
import { lineChart } from '../components/chart.js';
import { navigate } from '../router.js';
import { progressFor, personalBests, describeSets } from '../stats.js';

export function render(root, { name }) {
  const points = progressFor(name);
  const pb = personalBests(name);

  if (!points.length) {
    root.append(screen('', header({ title: name, back: () => history.back() }),
      body(emptyState({ icon: 'dumbbell', title: 'No data yet', text: 'Complete this exercise in a workout to start tracking progress.' }))));
    return;
  }

  const recent = [...points].reverse().slice(0, 10);

  root.append(screen('',
    header({ title: name, subtitle: `${plural(pb.sessions, 'session')} logged`, back: () => history.back() }),
    body(
      h('div', { class: 'stats-grid' },
        statTile('Heaviest', `${fmtKg(pb.maxWeight)}`, { ic: 'trophy', accent: true }),
        statTile('Best volume', fmtVolume(pb.bestVolume), { ic: 'fire' }),
        statTile('Most reps', String(pb.bestReps), { ic: 'flag' })),
      pb.maxWeightDate ? h('p', { class: 'muted' }, icon('trophy'), ` Personal best: ${fmtKg(pb.maxWeight)} × ${pb.maxWeightReps} on ${fmtDate(pb.maxWeightDate)}`) : null,
      sectionTitle('Max weight (kg)'),
      h('div', { class: 'card chart-card' }, lineChart(points.map((p) => ({ x: p.date, y: p.maxWeight })), { label: 'Max weight', unit: 'kg', id: 'w', variant: 'primary' })),
      sectionTitle('Volume (reps × kg)'),
      h('div', { class: 'card chart-card' }, lineChart(points.map((p) => ({ x: p.date, y: p.volume })), { label: 'Volume', unit: 'kg', id: 'v', variant: 'accent' })),
      sectionTitle('Recent sessions'),
      h('ul', { class: 'list' }, recent.map((p) => h('li', null,
        h('button', { type: 'button', class: 'list-item', onClick: () => navigate(`/history/${p.workoutId}`) },
          h('span', { class: 'list-item__main' },
            h('strong', null, fmtDate(p.date)),
            h('span', { class: 'muted' }, `${describeSets(p.sets)}${p.durationMs ? ` · ${fmtDuration(p.durationMs)}` : ''}`)),
          h('span', { class: 'list-item__end' }, fmtKg(p.maxWeight)))))))));
}
