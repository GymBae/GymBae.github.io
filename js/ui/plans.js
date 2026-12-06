/**
 * ui/plans.js — list of saved plans with start / edit / delete.
 */
import * as store from '../store.js';
import { h, plural } from '../utils.js';
import { screen, header, body, actionBar, button, iconButton, emptyState } from '../components/ui.js';
import { gifThumb } from '../components/gif.js';
import { confirmDialog } from '../components/modal.js';
import { toast } from '../components/toast.js';
import { navigate } from '../router.js';
import { startPlan } from './startWorkout.js';

export function render(root) {
  const plans = store.myPlans();

  const content = plans.length
    ? h('ul', { class: 'plan-list' }, plans.map((p) => h('li', { class: 'card plan-card' },
      h('button', { type: 'button', class: 'plan-card__main', onClick: () => navigate(`/plans/${p.id}`), 'aria-label': `Edit ${p.name}` },
        h('strong', { class: 'plan-card__name' }, p.name),
        h('span', { class: 'muted' }, p.exercises.length
          ? p.exercises.map((e) => e.name).slice(0, 4).join(' · ') + (p.exercises.length > 4 ? ' …' : '')
          : 'No exercises yet'),
        h('span', { class: 'plan-card__thumbs', 'aria-hidden': 'true' },
          p.exercises.slice(0, 6).map((e) => gifThumb(e.gif, { size: 'sm', enlarge: false })))),
      h('div', { class: 'plan-card__actions' },
        button({ label: 'Start', icon: 'play', variant: 'primary', size: 'sm', disabled: !p.exercises.length, onClick: () => startPlan(p) }),
        button({ label: 'Edit', icon: 'edit', variant: 'secondary', size: 'sm', onClick: () => navigate(`/plans/${p.id}`) }),
        iconButton('trash', `Delete ${p.name}`, async () => {
          const ok = await confirmDialog({
            title: `Delete “${p.name}”?`,
            message: `This removes the plan and its ${plural(p.exercises.length, 'exercise')}. Your workout history is kept.`,
            confirmLabel: 'Delete plan', danger: true,
          });
          if (!ok) return;
          store.deletePlan(p.id);
          toast('Plan deleted', { type: 'success' });
          navigate('/plans');
        }, { cls: 'icon-btn--danger' })))))
    : emptyState({
      icon: 'plans', title: 'No plans yet',
      text: 'Plans are your go-to workouts. Build one once, run it every week.',
    });

  root.append(screen('',
    header({ title: 'Plans', subtitle: plans.length ? plural(plans.length, 'plan') : null }),
    body(content),
    actionBar(button({ label: 'New plan', icon: 'plus', variant: 'primary', size: 'lg', block: true, onClick: () => navigate('/plans/new') }))));
}
