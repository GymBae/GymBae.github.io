/**
 * stepper.js
 * Number input used for EVERY number in the app (sets, reps, weight, rest time):
 *   [ − ]  value  [ + ]
 * - Tap the value to type it directly (Enter/blur commits, Escape cancels).
 * - Press and hold − / + to repeat (accelerates after a while).
 * - Keyboard: the value is a focusable role="spinbutton":
 *   ↑/→ increase, ↓/← decrease, PageUp/PageDown ×10, Home/End min/max, Enter to type.
 * - Min / max are always enforced. Off-grid typed values snap to the step grid on the next press.
 */
import { h, fmtNum, prefersReducedMotion } from '../utils.js';
import { icon } from './icons.js';

export function createStepper(opts) {
  const {
    min = 0, max = 999, step = 1, decimals = 0, label = 'Value', unit = '',
    size = 'md', format, zeroLabel, onChange,
  } = opts;

  const round = (v) => { const f = 10 ** decimals; return Math.round(v * f) / f; };
  const clampV = (v) => Math.min(max, Math.max(min, v));
  let value = clampV(round(Number(opts.value ?? min)));
  let editing = false;
  let commitEdit = () => {};

  const display = h('span', { class: 'stepper__value' });
  const unitEl = unit ? h('span', { class: 'stepper__unit', 'aria-hidden': 'true' }, unit) : null;
  const center = h('div', {
    class: 'stepper__center', role: 'spinbutton', tabindex: '0',
    'aria-label': label, 'aria-valuemin': min, 'aria-valuemax': max,
    title: 'Tap to type a value',
  }, display, unitEl);
  const minus = h('button', { type: 'button', class: 'stepper__btn stepper__btn--minus', tabindex: '-1', 'aria-label': `Decrease ${label}` }, icon('minus'));
  const plus = h('button', { type: 'button', class: 'stepper__btn stepper__btn--plus', tabindex: '-1', 'aria-label': `Increase ${label}` }, icon('plus'));
  const el = h('div', { class: `stepper stepper--${size}` }, minus, center, plus);

  const text = (v) => (format ? format(v) : zeroLabel && v === 0 ? zeroLabel : fmtNum(v, decimals));

  function render(dir = 0) {
    display.textContent = text(value);
    center.setAttribute('aria-valuenow', String(value));
    center.setAttribute('aria-valuetext', `${text(value)}${unit ? ` ${unit}` : ''}`);
    minus.classList.toggle('is-limit', value <= min);
    plus.classList.toggle('is-limit', value >= max);
    minus.setAttribute('aria-disabled', String(value <= min));
    plus.setAttribute('aria-disabled', String(value >= max));
    if (dir && !prefersReducedMotion()) {
      display.classList.remove('bump-up', 'bump-down');
      void display.offsetWidth; // restart animation
      display.classList.add(dir > 0 ? 'bump-up' : 'bump-down');
    }
  }

  /** Set a value; returns true if it changed. */
  function set(v, { silent = false } = {}) {
    if (!Number.isFinite(v)) return false;
    const next = clampV(round(v));
    if (next === value) return false;
    const dir = Math.sign(next - value);
    value = next;
    render(dir);
    if (!silent && onChange) onChange(value);
    return true;
  }

  /** Move n steps, snapping to the step grid first (41 → 42.5 / 40 with step 2.5). */
  function stepBy(n) {
    const q = value / step;
    const base = n > 0 ? Math.floor(q + 1e-9) : Math.ceil(q - 1e-9);
    return set(round((base + n) * step));
  }

  /* ---- press & hold ---- */
  function holdable(btn, dir) {
    let delay = null;
    let repeat = null;
    let ticks = 0;
    const stop = () => {
      clearTimeout(delay); clearInterval(repeat);
      delay = repeat = null;
      btn.classList.remove('is-pressed');
    };
    btn.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      e.preventDefault(); // no focus steal, no text selection, no double-tap zoom
      if (editing) commitEdit();
      try { btn.setPointerCapture(e.pointerId); } catch { /* ignore */ }
      btn.classList.add('is-pressed');
      ticks = 0;
      stepBy(dir);
      delay = setTimeout(() => {
        repeat = setInterval(() => {
          ticks++;
          if (!stepBy(dir * (ticks > 20 ? 4 : 1))) stop();
        }, 80);
      }, 420);
    });
    ['pointerup', 'pointercancel', 'lostpointercapture'].forEach((t) => btn.addEventListener(t, stop));
    btn.addEventListener('contextmenu', (e) => e.preventDefault());
    // Keyboard / assistive tech activation produces a click with detail 0.
    btn.addEventListener('click', (e) => { if (e.detail === 0) stepBy(dir); });
  }
  holdable(minus, -1);
  holdable(plus, 1);

  /* ---- direct typing ---- */
  function startEdit(initial) {
    if (editing) return;
    editing = true;
    el.classList.add('is-editing');
    const input = h('input', {
      class: 'stepper__input', type: 'text', inputmode: decimals ? 'decimal' : 'numeric',
      'aria-label': label, autocomplete: 'off', enterkeyhint: 'done',
    });
    input.value = initial ?? String(value);
    display.replaceWith(input);
    input.focus();
    if (initial == null) input.select();

    const finish = (commit) => {
      if (!editing) return;
      editing = false;
      el.classList.remove('is-editing');
      if (commit) {
        const v = parseFloat(String(input.value).replace(',', '.'));
        if (Number.isFinite(v)) set(v);
      }
      input.replaceWith(display);
      render();
    };
    commitEdit = () => finish(true);
    input.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') { e.preventDefault(); finish(true); center.focus(); }
      else if (e.key === 'Escape') { e.preventDefault(); finish(false); center.focus(); }
    });
    input.addEventListener('blur', () => finish(true));
  }

  center.addEventListener('click', () => startEdit());
  center.addEventListener('keydown', (e) => {
    if (editing) return;
    switch (e.key) {
      case 'ArrowUp': case 'ArrowRight': stepBy(1); break;
      case 'ArrowDown': case 'ArrowLeft': stepBy(-1); break;
      case 'PageUp': stepBy(10); break;
      case 'PageDown': stepBy(-10); break;
      case 'Home': set(min); break;
      case 'End': set(max); break;
      case 'Enter': case ' ': startEdit(); break;
      default:
        if (/^[0-9]$/.test(e.key)) { startEdit(e.key); break; }
        return;
    }
    e.preventDefault();
  });

  render();

  return {
    el,
    get value() { return value; },
    set: (v) => set(v, { silent: true }),
  };
}
