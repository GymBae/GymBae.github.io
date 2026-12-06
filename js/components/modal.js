/**
 * modal.js
 * Dialogs built on the native <dialog> element (focus trap, Esc, top layer for free).
 * Every helper returns a Promise with the chosen value.
 */
import { h, prefersReducedMotion } from '../utils.js';
import { icon } from './icons.js';

let counter = 0;

/**
 * @param {object} o
 * @param {string} [o.title]
 * @param {Node|Node[]} [o.body]
 * @param {Array<{label, variant?, value?, icon?, onClick?}>} [o.actions]
 *        onClick may return false (stay open), a value, or a Promise of either.
 * @param {boolean} [o.dismissible=true] Esc / backdrop / × close with null.
 * @param {string} [o.className]
 * @param {(ctx: {close: Function, dialog: HTMLDialogElement}) => void} [o.onOpen]
 */
export function openModal({ title, body, actions = [], dismissible = true, className = '', onOpen } = {}) {
  return new Promise((resolve) => {
    const titleId = `modal-title-${++counter}`;
    const dlg = h('dialog', {
      class: `modal ${className}`.trim(),
      'aria-labelledby': title ? titleId : null,
      'aria-label': title ? null : 'Dialog',
    });

    let closed = false;
    function close(value = null) {
      if (closed) return;
      closed = true;
      let finished = false;
      const done = () => {
        if (finished) return;
        finished = true;
        try { dlg.close(); } catch { /* ignore */ }
        dlg.remove();
        resolve(value);
      };
      if (prefersReducedMotion()) { done(); return; }
      dlg.classList.add('is-closing');
      dlg.addEventListener('animationend', done, { once: true });
      setTimeout(done, 280);
    }

    const footer = actions.length ? h('div', { class: 'modal__actions' }) : null;
    actions.forEach((a) => {
      const btn = h('button', {
        type: 'button',
        class: `btn btn--${a.variant || 'secondary'}`,
        'data-autofocus': a.autofocus ? '' : null,
        onClick: async () => {
          if (!a.onClick) { close(a.value ?? null); return; }
          btn.disabled = true;
          try {
            const r = await a.onClick();
            if (r === false) return;
            close(r === undefined ? (a.value ?? true) : r);
          } finally {
            btn.disabled = false;
          }
        },
      }, a.icon ? icon(a.icon) : null, h('span', { class: 'btn__label' }, a.label));
      footer.append(btn);
    });

    const closeBtn = dismissible
      ? h('button', { type: 'button', class: 'icon-btn icon-btn--ghost modal__close', 'aria-label': 'Close', onClick: () => close(null) }, icon('x'))
      : null;

    dlg.append(h('div', { class: 'modal__panel' },
      title || closeBtn ? h('div', { class: 'modal__head' },
        title ? h('h2', { class: 'modal__title', id: titleId }, title) : h('span'),
        closeBtn) : null,
      h('div', { class: 'modal__body' }, body || null),
      footer));

    dlg.addEventListener('cancel', (e) => { e.preventDefault(); if (dismissible) close(null); });
    dlg.addEventListener('click', (e) => { if (e.target === dlg && dismissible) close(null); });

    document.body.append(dlg);
    if (typeof dlg.showModal === 'function') dlg.showModal();
    else dlg.setAttribute('open', '');

    // Focus: explicit autofocus → first text field → primary button.
    const target = dlg.querySelector('[data-autofocus]')
      || dlg.querySelector('.modal__body input:not([type=radio]):not([type=checkbox]):not([type=file]), .modal__body textarea')
      || dlg.querySelector('.btn--primary, .btn--danger');
    target?.focus();

    onOpen?.({ close, dialog: dlg });
  });
}

export async function confirmDialog({ title, message, confirmLabel = 'Confirm', cancelLabel = 'Cancel', danger = false }) {
  const r = await openModal({
    title,
    body: typeof message === 'string' ? h('p', { class: 'modal__text' }, message) : message,
    actions: [
      { label: cancelLabel, value: false },
      { label: confirmLabel, variant: danger ? 'danger' : 'primary', value: true, autofocus: !danger },
    ],
  });
  return r === true;
}

export function alertDialog({ title, message, okLabel = 'OK' }) {
  return openModal({
    title,
    body: typeof message === 'string' ? h('p', { class: 'modal__text' }, message) : message,
    actions: [{ label: okLabel, variant: 'primary', value: true }],
  });
}

/** Single text input. Resolves the trimmed string, or null when cancelled. */
export function promptDialog({ title, label, value = '', placeholder = '', confirmLabel = 'Save', maxLength = 60, validate }) {
  const id = `prompt-${++counter}`;
  const input = h('input', { id, class: 'input', type: 'text', value, placeholder, maxlength: maxLength, autocomplete: 'off' });
  const error = h('p', { class: 'field-error', role: 'alert', hidden: true });
  const check = () => {
    const v = input.value.trim();
    const msg = !v ? 'Please enter a name.' : validate ? validate(v) : null;
    error.hidden = !msg;
    error.textContent = msg || '';
    input.setAttribute('aria-invalid', String(!!msg));
    return msg ? false : v;
  };
  let confirmBtnClick = null;
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); confirmBtnClick?.(); } });
  return openModal({
    title,
    body: h('div', { class: 'field' }, h('label', { class: 'field__label', for: id }, label), input, error),
    actions: [
      { label: 'Cancel', value: null },
      { label: confirmLabel, variant: 'primary', onClick: () => check() },
    ],
    onOpen: ({ dialog }) => {
      const btn = dialog.querySelector('.btn--primary');
      confirmBtnClick = () => btn.click();
      input.select();
    },
  });
}

/** Full-screen GIF viewer (tap anywhere / Esc to close). */
export function lightbox(src, alt) {
  const img = h('img', { src, alt, class: 'lightbox__img' });
  return openModal({
    className: 'modal--lightbox',
    title: alt,
    body: img,
    onOpen: ({ close }) => img.addEventListener('click', () => close(null)),
  });
}
