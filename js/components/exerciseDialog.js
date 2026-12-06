/**
 * exerciseDialog.js
 * Add / edit an exercise: name (with the exercise library), default sets,
 * notes and an optional GIF (upload → IndexedDB, URL, or repo path in /gifs).
 * Resolves the exercise object, or null when cancelled.
 */
import { h, uid, debounce } from '../utils.js';
import { icon } from './icons.js';
import { createStepper } from './stepper.js';
import { openModal, confirmDialog } from './modal.js';
import { gifThumb } from './gif.js';
import { toast } from './toast.js';
import { segmented } from './ui.js';
import { exerciseLibrary, normName } from '../stats.js';
import { putGif, normalizeRepoPath, idbSupported } from '../gifstore.js';

const MAX_GIF_BYTES = 5 * 1024 * 1024;

export async function exerciseDialog(initial = null) {
  const library = exerciseLibrary();
  const draft = {
    id: initial?.id ?? uid(),
    name: initial?.name ?? '',
    sets: initial?.sets ?? 3,
    weight: initial?.weight ?? 0,
    notes: initial?.notes ?? '',
    gif: initial?.gif ? { ...initial.gif } : null,
  };

  /* ---- name + library ---- */
  const nameInput = h('input', {
    id: 'ex-name', class: 'input', type: 'text', value: draft.name, maxlength: 60,
    list: 'exercise-library', autocomplete: 'off', placeholder: 'e.g. Bench Press',
    'aria-describedby': 'ex-name-error', required: true,
  });
  const datalist = h('datalist', { id: 'exercise-library' }, library.map((e) => h('option', { value: e.name })));
  const nameError = h('p', { class: 'field-error', id: 'ex-name-error', role: 'alert', hidden: true });
  const chips = h('div', { class: 'chips', role: 'list' });

  function applyLibrary(item) {
    nameInput.value = item.name;
    if (item.sets) setsStepper.set(item.sets);
    draft.sets = item.sets || draft.sets;
    if (item.weight) { weightStepper.set(item.weight); draft.weight = item.weight; }
    if (item.notes) { notesInput.value = item.notes; }
    if (item.gif) gifPicker.set(item.gif);
    renderChips();
    nameError.hidden = true;
  }

  function renderChips() {
    const q = normName(nameInput.value);
    const matches = library
      .filter((e) => normName(e.name) !== q && (!q || normName(e.name).includes(q)))
      .slice(0, 10);
    chips.replaceChildren(...matches.map((e) => h('button', {
      type: 'button', class: 'chip', role: 'listitem', onClick: () => applyLibrary(e),
      'aria-label': `Use ${e.name} from library`,
    }, e.gif ? icon('image') : icon('book'), e.name)));
    chips.hidden = !matches.length;
  }
  nameInput.addEventListener('input', renderChips);
  // Picking from the browser's datalist autocomplete also fills the other fields.
  nameInput.addEventListener('change', () => {
    const hit = library.find((e) => normName(e.name) === normName(nameInput.value));
    if (hit && !initial) applyLibrary(hit);
  });
  renderChips();

  /* ---- sets + notes ---- */
  const setsStepper = createStepper({
    value: draft.sets, min: 0, max: 20, label: 'Default number of sets', zeroLabel: '—',
    onChange: (v) => { draft.sets = v; },
  });
  const weightStepper = createStepper({
    value: draft.weight, min: 0, max: 500, step: 2.5, decimals: 2, unit: 'kg', label: 'Default weight in kilograms', zeroLabel: '—',
    onChange: (v) => { draft.weight = v; },
  });
  const notesInput = h('textarea', {
    id: 'ex-notes', class: 'input textarea', rows: 2, maxlength: 300, value: draft.notes,
    placeholder: 'Form cues, seat height, grip…',
  });

  /* ---- GIF ---- */
  const gifPicker = createGifPicker(draft.gif, (g) => { draft.gif = g; });

  const body = h('div', { class: 'form' },
    h('div', { class: 'field' },
      h('label', { class: 'field__label', for: 'ex-name' }, 'Exercise name'),
      nameInput, datalist, nameError,
      library.length ? h('p', { class: 'field__hint' }, icon('book'), ' From your library — tap to reuse:') : null,
      chips),
    h('div', { class: 'field' },
      h('span', { class: 'field__label', id: 'ex-sets-label' }, 'Default sets (optional)'),
      h('div', { class: 'field__inline' }, setsStepper.el),
      h('p', { class: 'field__hint' }, '“—” means you decide when you start the workout.')),
    h('div', { class: 'field' },
      h('span', { class: 'field__label' }, 'Default weight (optional)'),
      h('div', { class: 'field__inline' }, weightStepper.el),
      h('p', { class: 'field__hint' }, 'Used to pre-fill every set when you start the workout. You can still change each set.')),
    h('div', { class: 'field' },
      h('label', { class: 'field__label', for: 'ex-notes' }, 'Notes (optional)'),
      notesInput),
    gifPicker.el);

  return openModal({
    title: initial ? 'Edit exercise' : 'Add exercise',
    className: 'modal--form',
    body,
    actions: [
      { label: 'Cancel', value: null },
      {
        label: initial ? 'Save exercise' : 'Add exercise', variant: 'primary',
        onClick: () => {
          const name = nameInput.value.trim();
          if (!name) {
            nameError.textContent = 'Give the exercise a name.';
            nameError.hidden = false;
            nameInput.setAttribute('aria-invalid', 'true');
            nameInput.focus();
            return false;
          }
          return { ...draft, name, notes: notesInput.value.trim() };
        },
      },
    ],
  });
}

/**
 * GIF source picker with preview, Replace and Remove.
 * @returns {{ el: HTMLElement, set: (gif) => void }}
 */
function createGifPicker(initialGif, onChange) {
  let gif = initialGif;
  let mode = gif?.type ?? 'none';

  const preview = h('div', { class: 'gif-preview', 'aria-live': 'polite' });
  const panel = h('div', { class: 'gif-panel' });
  const error = h('p', { class: 'field-error', role: 'alert', hidden: true });

  const fileInput = h('input', { type: 'file', accept: 'image/gif,image/webp,image/png,image/jpeg', class: 'visually-hidden', tabindex: '-1', 'aria-hidden': 'true' });
  const urlInput = h('input', { id: 'gif-url', class: 'input', type: 'url', inputmode: 'url', placeholder: 'https://example.com/squat.gif', value: gif?.type === 'url' ? gif.value : '' });
  const pathInput = h('input', { id: 'gif-path', class: 'input', type: 'text', placeholder: 'gifs/squat.gif', autocapitalize: 'off', spellcheck: 'false', value: gif?.type === 'path' ? gif.value : '' });

  const showError = (msg) => { error.textContent = msg || ''; error.hidden = !msg; };

  function setGif(next) {
    gif = next;
    onChange(gif);
    renderPreview();
  }

  function renderPreview() {
    if (!gif) {
      preview.replaceChildren(h('div', { class: 'gif-preview__empty' }, icon('image'), h('span', null, 'No GIF yet')));
      return;
    }
    const sourceLabel = gif.type === 'upload' ? (gif.name || 'Uploaded GIF') : gif.value;
    preview.replaceChildren(
      gifThumb(gif, { size: 'lg', alt: 'GIF preview' }),
      h('div', { class: 'gif-preview__meta' },
        h('span', { class: 'gif-preview__src' }, sourceLabel),
        h('div', { class: 'gif-preview__actions' },
          h('button', { type: 'button', class: 'btn btn--secondary btn--sm', onClick: replace }, icon('reset'), h('span', { class: 'btn__label' }, 'Replace')),
          h('button', { type: 'button', class: 'btn btn--ghost btn--sm btn--danger-text', onClick: remove }, icon('trash'), h('span', { class: 'btn__label' }, 'Remove')))));
  }

  function replace() {
    if (mode === 'upload' || gif?.type === 'upload') { selectMode('upload'); fileInput.click(); }
    else if (mode === 'url') urlInput.focus();
    else if (mode === 'path') pathInput.focus();
    else { selectMode('upload'); fileInput.click(); }
  }

  function remove() {
    urlInput.value = '';
    pathInput.value = '';
    showError('');
    setGif(null);
    selectMode('none');
  }

  function renderPanel() {
    showError('');
    if (mode === 'upload') {
      panel.replaceChildren(
        h('button', { type: 'button', class: 'btn btn--secondary btn--block', onClick: () => fileInput.click() }, icon('upload'), h('span', { class: 'btn__label' }, 'Choose a GIF from this device')),
        h('p', { class: 'field__hint' }, idbSupported()
          ? 'Saved on this device only (included in backups). Files over 5 MB may slow the app down.'
          : 'This browser can’t store uploads. Use a URL or a repo path instead.'));
    } else if (mode === 'url') {
      panel.replaceChildren(
        h('label', { class: 'field__label', for: 'gif-url' }, 'GIF URL'), urlInput,
        h('p', { class: 'field__hint' }, 'Paste a direct link to a .gif image.'));
    } else if (mode === 'path') {
      panel.replaceChildren(
        h('label', { class: 'field__label', for: 'gif-path' }, 'Path in your repo'), pathInput,
        h('p', { class: 'field__hint' }, 'Put the file in the repo’s gifs folder, then type e.g. gifs/squat.gif'));
    } else {
      panel.replaceChildren();
    }
  }

  const seg = segmented({
    legend: 'Demo GIF (optional)',
    name: 'gif-source',
    value: mode,
    options: [
      { value: 'none', label: 'None' },
      { value: 'upload', label: 'Upload' },
      { value: 'url', label: 'URL' },
      { value: 'path', label: 'Repo' },
    ],
    onChange: (v) => {
      mode = v;
      if (v === 'none') remove();
      else renderPanel();
    },
  });

  function selectMode(v) {
    mode = v;
    const input = seg.querySelector(`input[value="${v}"]`);
    if (input) input.checked = true;
    renderPanel();
  }

  fileInput.addEventListener('change', async () => {
    const file = fileInput.files?.[0];
    fileInput.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) { showError('That file isn’t an image. Choose a .gif file.'); return; }
    if (file.size > MAX_GIF_BYTES) {
      const ok = await confirmDialog({
        title: 'Large file',
        message: `This GIF is ${(file.size / 1024 / 1024).toFixed(1)} MB. Big files fill up your phone's storage and can make the app slower. Use it anyway?`,
        confirmLabel: 'Use it anyway',
      });
      if (!ok) return;
    }
    try {
      const id = `gif_${uid()}`;
      await putGif(id, file);
      showError('');
      setGif({ type: 'upload', value: id, name: file.name });
    } catch (err) {
      const quota = err?.name === 'QuotaExceededError';
      showError(quota ? 'Not enough storage space for this GIF.' : 'The GIF could not be saved on this device.');
      toast('Could not save the GIF.', { type: 'error' });
    }
  });

  urlInput.addEventListener('input', debounce(() => {
    const v = urlInput.value.trim();
    if (!v) { if (gif?.type === 'url') setGif(null); showError(''); return; }
    if (!/^https?:\/\/\S+$/i.test(v)) { showError('Enter a full link starting with https://'); return; }
    showError('');
    setGif({ type: 'url', value: v });
  }, 450));

  pathInput.addEventListener('input', debounce(() => {
    const v = normalizeRepoPath(pathInput.value);
    if (!v) { if (gif?.type === 'path') setGif(null); showError(''); return; }
    if (v.includes('..') || /^[a-z]+:/i.test(v)) { showError('Use a path inside the repo, like gifs/squat.gif'); return; }
    showError('');
    setGif({ type: 'path', value: v });
  }, 450));

  renderPanel();
  renderPreview();

  return {
    el: h('div', { class: 'gif-picker' }, seg, panel, fileInput, error, preview),
    set(next) {
      if (!next) { remove(); return; }
      if (next.type === 'url') urlInput.value = next.value;
      if (next.type === 'path') pathInput.value = next.value;
      selectMode(next.type);
      setGif({ ...next });
    },
  };
}
