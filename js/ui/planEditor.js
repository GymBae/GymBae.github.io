/**
 * ui/planEditor.js — create / edit a plan: name, exercises (add, edit, remove,
 * reorder with up/down buttons or drag by the handle), delete plan.
 * Works on a draft copy; asks before leaving with unsaved changes.
 */
import * as store from '../store.js';
import { h, uid, plural } from '../utils.js';
import { screen, header, body, actionBar, button, iconButton, emptyState } from '../components/ui.js';
import { icon } from '../components/icons.js';
import { gifThumb } from '../components/gif.js';
import { confirmDialog } from '../components/modal.js';
import { exerciseDialog } from '../components/exerciseDialog.js';
import { toast } from '../components/toast.js';
import { navigate, setLeaveGuard } from '../router.js';

export function render(root, { id }) {
  const existing = id === 'new' ? null : store.get().plans.find((p) => p.id === id);
  if (id !== 'new' && !existing) {
    root.append(screen('', header({ title: 'Plan not found', back: '/plans' }),
      body(emptyState({ icon: 'plans', title: 'This plan doesn’t exist', text: 'It may have been deleted.' }))));
    return;
  }

  const draft = existing ? structuredClone(existing) : { id: uid(), name: '', exercises: [] };
  let dirty = false;
  const markDirty = () => { dirty = true; };

  setLeaveGuard(async () => !dirty || confirmDialog({
    title: 'Discard changes?', message: 'You have unsaved changes to this plan.',
    confirmLabel: 'Discard', cancelLabel: 'Keep editing', danger: true,
  }));

  /* ---- name ---- */
  const nameInput = h('input', {
    id: 'plan-name', class: 'input input--lg', type: 'text', value: draft.name, maxlength: 60,
    placeholder: 'e.g. Upper Body A', autocomplete: 'off', 'aria-describedby': 'plan-name-error',
    onInput: (e) => { draft.name = e.target.value; markDirty(); nameError.hidden = true; nameInput.removeAttribute('aria-invalid'); },
  });
  const nameError = h('p', { class: 'field-error', id: 'plan-name-error', role: 'alert', hidden: true });

  /* ---- exercise list ---- */
  const listEl = h('ol', { class: 'ex-edit-list', 'aria-label': 'Exercises' });
  const countEl = h('span', { class: 'muted' });

  function move(from, to) {
    if (to < 0 || to >= draft.exercises.length || from === to) return;
    const [item] = draft.exercises.splice(from, 1);
    draft.exercises.splice(to, 0, item);
    markDirty();
    renderList();
    // Keep keyboard focus on the moved item's same button.
    listEl.children[to]?.querySelector(to > from ? '.js-down' : '.js-up')?.focus();
  }

  async function editExercise(i) {
    const res = await exerciseDialog(draft.exercises[i]);
    if (!res) return;
    draft.exercises[i] = res;
    markDirty();
    renderList();
  }

  async function addExercise() {
    const res = await exerciseDialog(null);
    if (!res) return;
    draft.exercises.push(res);
    markDirty();
    renderList();
    listEl.lastElementChild?.classList.add('row-enter');
  }

  async function removeExercise(i) {
    const ex = draft.exercises[i];
    const ok = await confirmDialog({ title: `Remove “${ex.name}”?`, message: 'It will be removed from this plan.', confirmLabel: 'Remove', danger: true });
    if (!ok) return;
    draft.exercises.splice(i, 1);
    markDirty();
    renderList();
  }

  function renderList() {
    countEl.textContent = plural(draft.exercises.length, 'exercise');
    if (!draft.exercises.length) {
      listEl.replaceChildren(h('li', { class: 'ex-edit-empty' },
        emptyState({ icon: 'dumbbell', title: 'No exercises yet', text: 'Add the exercises for this plan. Names you’ve used before show up in the library.' })));
      return;
    }
    listEl.replaceChildren(...draft.exercises.map((ex, i) => {
      const grip = h('span', { class: 'ex-edit__grip', 'aria-hidden': 'true', title: 'Drag to reorder' }, icon('grip'));
      const li = h('li', { class: 'ex-edit' },
        grip,
        gifThumb(ex.gif, { size: 'md', alt: `How to do ${ex.name}` }),
        h('button', { type: 'button', class: 'ex-edit__main', onClick: () => editExercise(i), 'aria-label': `Edit ${ex.name}` },
          h('strong', null, ex.name),
          h('span', { class: 'muted' }, [ex.sets ? plural(ex.sets, 'set') : 'Sets: decide later', ex.notes].filter(Boolean).join(' · '))),
        h('div', { class: 'ex-edit__order' },
          iconButton('up', `Move ${ex.name} up`, () => move(i, i - 1), { cls: 'js-up', disabled: i === 0 }),
          iconButton('down', `Move ${ex.name} down`, () => move(i, i + 1), { cls: 'js-down', disabled: i === draft.exercises.length - 1 })),
        iconButton('trash', `Remove ${ex.name}`, () => removeExercise(i), { cls: 'icon-btn--danger' }));
      enableDrag(grip, li, i);
      return li;
    }));
  }

  /** Pointer-based drag (works with touch, unlike HTML5 drag-and-drop). */
  function enableDrag(handle, li, startIndex) {
    handle.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      const items = [...listEl.children];
      const rects = items.map((el) => el.getBoundingClientRect());
      const stepPx = items.length > 1 ? rects[1].top - rects[0].top : rects[0].height;
      const startY = e.clientY;
      let target = startIndex;
      li.classList.add('is-dragging');
      handle.setPointerCapture(e.pointerId);

      const onMove = (ev) => {
        const dy = ev.clientY - startY;
        li.style.transform = `translateY(${dy}px)`;
        const center = rects[startIndex].top + rects[startIndex].height / 2 + dy;
        target = items.reduce((n, _el, i) => (i !== startIndex && rects[i].top + rects[i].height / 2 < center ? n + 1 : n), 0);
        items.forEach((el, i) => {
          if (i === startIndex) return;
          let shift = 0;
          if (startIndex < target && i > startIndex && i <= target) shift = -stepPx;
          if (startIndex > target && i >= target && i < startIndex) shift = stepPx;
          el.style.transform = shift ? `translateY(${shift}px)` : '';
        });
      };
      const onUp = () => {
        handle.removeEventListener('pointermove', onMove);
        handle.removeEventListener('pointerup', onUp);
        handle.removeEventListener('pointercancel', onUp);
        items.forEach((el) => { el.style.transform = ''; });
        li.classList.remove('is-dragging');
        move(startIndex, target);
      };
      handle.addEventListener('pointermove', onMove);
      handle.addEventListener('pointerup', onUp);
      handle.addEventListener('pointercancel', onUp);
    });
  }

  async function save() {
    const name = draft.name.trim();
    if (!name) {
      nameError.textContent = 'Give your plan a name.';
      nameError.hidden = false;
      nameInput.setAttribute('aria-invalid', 'true');
      nameInput.focus();
      return;
    }
    const clash = store.get().plans.find((p) => p.id !== draft.id && p.name.trim().toLowerCase() === name.toLowerCase());
    if (clash) {
      const ok = await confirmDialog({ title: 'Name already used', message: `You already have a plan called “${clash.name}”. Save anyway?`, confirmLabel: 'Save anyway' });
      if (!ok) return;
    }
    if (!draft.exercises.length) {
      const ok = await confirmDialog({ title: 'No exercises', message: 'This plan has no exercises yet. Save it anyway?', confirmLabel: 'Save' });
      if (!ok) return;
    }
    store.savePlan({ ...draft, name });
    dirty = false;
    toast(existing ? 'Plan saved' : 'Plan created', { type: 'success' });
    navigate('/plans');
  }

  async function deletePlan() {
    const ok = await confirmDialog({
      title: `Delete “${existing.name}”?`, message: 'This can’t be undone. Your workout history is kept.',
      confirmLabel: 'Delete plan', danger: true,
    });
    if (!ok) return;
    store.deletePlan(existing.id);
    dirty = false;
    toast('Plan deleted', { type: 'success' });
    navigate('/plans');
  }

  renderList();

  root.append(screen('',
    header({ title: existing ? 'Edit plan' : 'New plan', back: '/plans' }),
    body(
      h('div', { class: 'field' },
        h('label', { class: 'field__label', for: 'plan-name' }, 'Plan name'),
        nameInput, nameError),
      h('div', { class: 'section-title' }, h('h2', null, 'Exercises'), countEl),
      listEl,
      button({ label: 'Add exercise', icon: 'plus', variant: 'secondary', block: true, onClick: addExercise, cls: 'btn--dashed' }),
      existing ? button({ label: 'Delete plan', icon: 'trash', variant: 'ghost', onClick: deletePlan, cls: 'btn--danger-text' }) : null),
    actionBar(
      button({ label: 'Cancel', variant: 'secondary', onClick: () => navigate('/plans') }),
      button({ label: 'Save plan', icon: 'save', variant: 'primary', onClick: save, cls: 'btn--grow' }))));

  if (!existing) setTimeout(() => nameInput.focus(), 50);
}
