/**
 * ui/startWorkout.js — "Start Workout": choose a saved plan or create one on the spot.
 * Also exports startPlan() / startAdHoc() used from other screens.
 */
import * as store from '../store.js';
import * as ws from '../workoutState.js';
import { h, plural } from '../utils.js';
import { screen, header, body, actionBar, button, emptyState, sectionTitle } from '../components/ui.js';
import { icon } from '../components/icons.js';
import { gifThumb } from '../components/gif.js';
import { openModal } from '../components/modal.js';
import { navigate } from '../router.js';

/** If a workout is already running, ask what to do. Returns true when it's OK to start a new one. */
async function handleExistingWorkout() {
  const a = ws.getActive();
  if (!a) return true;
  const choice = await openModal({
    title: 'A workout is in progress',
    body: h('p', { class: 'modal__text' }, `“${a.name}” isn’t finished yet. Resume it, or discard it and start a new one?`),
    actions: [
      { label: 'Discard & start new', variant: 'danger', value: 'discard' },
      { label: 'Resume', variant: 'primary', value: 'resume', autofocus: true },
    ],
  });
  if (choice === 'resume') { navigate('/workout'); return false; }
  if (choice === 'discard') { ws.discardWorkout(); return true; }
  return false;
}

export async function startPlan(plan) {
  if (!(await handleExistingWorkout())) return;
  ws.createActive(plan);
  navigate('/workout');
}

export async function startAdHoc() {
  if (!(await handleExistingWorkout())) return;
  ws.createActive(null);
  navigate('/workout');
}

export function render(root) {
  const plans = store.myPlans();

  const list = plans.length
    ? h('ul', { class: 'plan-pick-list' }, plans.map((p) => h('li', null,
      h('button', { type: 'button', class: 'plan-pick', disabled: !p.exercises.length, onClick: () => startPlan(p) },
        h('span', { class: 'plan-pick__head' },
          h('strong', { class: 'plan-pick__name' }, p.name),
          h('span', { class: 'muted' }, p.exercises.length ? plural(p.exercises.length, 'exercise') : 'No exercises yet')),
        h('span', { class: 'plan-pick__thumbs', 'aria-hidden': 'true' },
          p.exercises.slice(0, 5).map((e) => gifThumb(e.gif, { size: 'sm', enlarge: false }))),
        h('span', { class: 'plan-pick__go' }, icon('play'))))))
    : emptyState({
      icon: 'plans', title: 'No plans yet',
      text: 'Create a plan to reuse it every week — or just start a quick workout below.',
      action: button({ label: 'Create a plan', icon: 'plus', variant: 'secondary', onClick: () => navigate('/plans/new') }),
    });

  root.append(screen('',
    header({ title: 'Start workout', subtitle: 'Choose a plan', back: '/' }),
    body(
      plans.length ? sectionTitle('Your plans') : null,
      list,
      h('button', { type: 'button', class: 'card card--dashed adhoc-card', onClick: startAdHoc },
        icon('sparkle'),
        h('span', null,
          h('strong', null, 'Create one on the spot'),
          h('span', { class: 'muted' }, 'Add exercises as you go. Save it as a plan at the end if you like.')))),
    actionBar(button({ label: 'Quick workout', icon: 'plus', variant: 'primary', size: 'lg', block: true, onClick: startAdHoc }))));
}
