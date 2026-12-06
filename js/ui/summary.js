/**
 * ui/summary.js — end-of-workout summary: total time, exercises done, volume, new PRs.
 * Ad-hoc workouts can be saved as a plan from here.
 */
import * as store from '../store.js';
import { h, uid, fmtDuration, fmtVolume, fmtKg, plural, fmtDateTime } from '../utils.js';
import { screen, header, body, actionBar, button, statTile, sectionTitle, emptyState } from '../components/ui.js';
import { icon } from '../components/icons.js';
import { promptDialog } from '../components/modal.js';
import { toast } from '../components/toast.js';
import { celebrate } from '../components/confetti.js';
import { navigate } from '../router.js';
import { describeSets } from '../stats.js';

export function render(root, { id }) {
  const entry = store.get().history.find((w) => w.id === id);
  if (!entry) {
    root.append(screen('', header({ title: 'Summary', back: '/' }),
      body(emptyState({ icon: 'history', title: 'Workout not found', text: 'It may have been deleted.' }))));
    return;
  }

  const saveBtnHost = h('div');
  function renderSaveBtn() {
    if (!entry.adHoc || !entry.planTemplate?.length) { saveBtnHost.replaceChildren(); return; }
    saveBtnHost.replaceChildren(entry.savedAsPlan
      ? h('p', { class: 'callout callout--success' }, icon('check'), 'Saved as a plan.')
      : button({
        label: 'Save as plan', icon: 'save', variant: 'secondary', block: true,
        onClick: async () => {
          const name = await promptDialog({
            title: 'Save as plan', label: 'Plan name',
            value: entry.planName === 'Quick workout' ? '' : entry.planName, placeholder: 'e.g. Upper Body B',
            confirmLabel: 'Save plan',
          });
          if (!name) return;
          store.savePlan({
            id: uid(), name,
            exercises: entry.planTemplate.map((e) => ({ id: uid(), name: e.name, sets: e.sets || 0, notes: e.notes || '', gif: e.gif || null })),
          });
          store.update((d) => { const w = d.history.find((x) => x.id === entry.id); if (w) w.savedAsPlan = true; });
          entry.savedAsPlan = true;
          toast(`Plan “${name}” saved`, { type: 'success' });
          renderSaveBtn();
        },
      }));
  }
  renderSaveBtn();

  const prs = entry.prs || [];

  root.append(screen('screen--summary',
    header({ title: 'Workout complete', subtitle: `${entry.planName} · ${fmtDateTime(entry.endedAt)}` }),
    body(
      h('div', { class: 'summary-hero' },
        h('div', { class: 'done-badge done-badge--xl pop-in' }, icon('trophy')),
        h('p', { class: 'summary-hero__text' }, prs.length ? `${plural(prs.length, 'new record')}! Strong work.` : 'Great session. See you next time!')),
      h('div', { class: 'stats-grid' },
        statTile('Total time', fmtDuration(entry.durationMs), { ic: 'timer' }),
        statTile('Exercises', String(entry.exercises.length), { ic: 'dumbbell' }),
        statTile('Volume', fmtVolume(entry.totalVolume), { ic: 'fire', accent: true })),
      prs.length ? sectionTitle('New personal records') : null,
      prs.length ? h('ul', { class: 'list' }, prs.map((p) => h('li', { class: 'list-item list-item--pr' },
        icon('trophy', 'list-item__icon list-item__icon--gold'),
        h('span', { class: 'list-item__main' },
          h('strong', null, p.name),
          h('span', { class: 'muted' }, p.type === 'weight'
            ? `Heaviest weight: ${fmtKg(p.value)} (was ${fmtKg(p.previous)})`
            : `Best volume: ${fmtVolume(p.value)} (was ${fmtVolume(p.previous)})`))))) : null,
      sectionTitle('Exercises'),
      h('ul', { class: 'list' }, entry.exercises.map((e) => h('li', null,
        h('button', { type: 'button', class: 'list-item', onClick: () => navigate(`/exercise/${encodeURIComponent(e.name)}`) },
          h('span', { class: 'list-item__main' },
            h('strong', null, e.name),
            h('span', { class: 'muted' }, `${describeSets(e.sets)} · ${fmtDuration(e.durationMs)}`)),
          h('span', { class: 'list-item__end' }, fmtVolume(e.volume)))))),
      entry.skipped?.length ? h('p', { class: 'muted' }, `Skipped: ${entry.skipped.join(', ')}`) : null,
      saveBtnHost),
    actionBar(button({ label: 'Done', icon: 'check', variant: 'primary', size: 'lg', block: true, onClick: () => navigate('/') }))));

  setTimeout(() => celebrate({ count: 40 }), 200);
}
