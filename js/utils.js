/**
 * utils.js
 * Small DOM and formatting helpers shared by every module.
 */

/**
 * Create a DOM element.
 *   h('button', { class: 'btn', onClick: fn }, 'Label')
 * - `class`, `style` (object), `dataset` (object) and `value` are handled specially.
 * - Keys starting with "on" become event listeners.
 * - `html` sets innerHTML (only ever used with static, trusted markup such as icons).
 * - null / undefined / false values are skipped; `true` sets an empty attribute.
 */
export function h(tag, props = null, ...children) {
  const el = document.createElement(tag);
  if (props) {
    for (const [key, val] of Object.entries(props)) {
      if (val === null || val === undefined || val === false) continue;
      if (key === 'class') el.className = val;
      else if (key === 'style' && typeof val === 'object') Object.assign(el.style, val);
      else if (key === 'dataset') Object.assign(el.dataset, val);
      else if (key === 'html') el.innerHTML = val;
      else if (key === 'value') el.value = val;
      else if (key.startsWith('on') && typeof val === 'function') {
        el.addEventListener(key.slice(2).toLowerCase(), val);
      } else if (val === true) el.setAttribute(key, '');
      else el.setAttribute(key, String(val));
    }
  }
  append(el, children);
  return el;
}

/** Append strings, numbers, nodes or (nested) arrays of them. */
export function append(parent, children) {
  for (const child of children) {
    if (child === null || child === undefined || child === false) continue;
    if (Array.isArray(child)) append(parent, child);
    else if (child instanceof Node) parent.append(child);
    else parent.append(document.createTextNode(String(child)));
  }
  return parent;
}

/** Short unique id. */
export function uid() {
  if (globalThis.crypto?.randomUUID) return crypto.randomUUID().replace(/-/g, '').slice(0, 16);
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
}

export const clamp = (v, min, max) => Math.min(max, Math.max(min, v));
export const sum = (arr) => arr.reduce((t, n) => t + (Number(n) || 0), 0);
export const plural = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`;

/** Number without trailing zeros, in the user's locale (e.g. 42.5 / 42,5). */
export function fmtNum(n, maxDecimals = 2) {
  const v = Number(n) || 0;
  return v.toLocaleString(undefined, { maximumFractionDigits: maxDecimals, useGrouping: false });
}

/** Weight is always kilograms in this app. */
export const fmtKg = (n) => `${fmtNum(n)} kg`;

/** Volume (reps × kg), rounded, with thousands separators. */
export const fmtVolume = (n) => `${Math.round(Number(n) || 0).toLocaleString()} kg`;

/** m:ss or h:mm:ss (floors to whole seconds — for stopwatches). */
export function fmtClock(ms) {
  const total = Math.max(0, Math.floor((Number(ms) || 0) / 1000));
  const hh = Math.floor(total / 3600);
  const mm = Math.floor((total % 3600) / 60);
  const ss = String(total % 60).padStart(2, '0');
  return hh ? `${hh}:${String(mm).padStart(2, '0')}:${ss}` : `${mm}:${ss}`;
}

/** Same as fmtClock but rounds *up* — right for countdowns (shows 0:01 until it hits 0). */
export const fmtCountdown = (ms) => fmtClock(Math.ceil(Math.max(0, ms) / 1000) * 1000);

/** Human duration: "45 s", "3 min 20 s", "52 min", "1 h 05 min". */
export function fmtDuration(ms) {
  const total = Math.round(Math.max(0, Number(ms) || 0) / 1000);
  const hh = Math.floor(total / 3600);
  const mm = Math.floor((total % 3600) / 60);
  const ss = total % 60;
  if (hh) return `${hh} h ${String(mm).padStart(2, '0')} min`;
  if (mm) return mm < 10 && ss ? `${mm} min ${ss} s` : `${mm} min`;
  return `${ss} s`;
}

export function fmtDate(ts, { weekday = true } = {}) {
  const d = new Date(ts);
  const sameYear = d.getFullYear() === new Date().getFullYear();
  return d.toLocaleDateString(undefined, {
    weekday: weekday ? 'short' : undefined,
    day: 'numeric',
    month: 'short',
    year: sameYear ? undefined : 'numeric',
  });
}

export const fmtTime = (ts) =>
  new Date(ts).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });

export const fmtDateTime = (ts) => `${fmtDate(ts)} · ${fmtTime(ts)}`;

/** ISO-ish date for file names: 2026-12-05 */
export function isoDate(ts = Date.now()) {
  const d = new Date(ts);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Monday 00:00 of the current week. */
export function startOfWeek(ts = Date.now()) {
  const d = new Date(ts);
  const day = (d.getDay() + 6) % 7; // Monday = 0
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - day);
  return d.getTime();
}

export const prefersReducedMotion = () =>
  window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

export function debounce(fn, wait = 300) {
  let t = null;
  return (...args) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...args), wait);
  };
}

/** Announce a message to screen readers via the assertive live region. */
export function announce(text) {
  const region = document.getElementById('sr-announcer');
  if (!region) return;
  region.textContent = '';
  // A tiny delay makes repeated identical messages get announced again.
  setTimeout(() => { region.textContent = text; }, 50);
}

/** Trigger a browser download for a Blob or string. */
export function downloadFile(filename, content, type = 'application/json') {
  const blob = content instanceof Blob ? content : new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const a = h('a', { href: url, download: filename, style: { display: 'none' } });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

/** Remove an element after its exit animation (or immediately with reduced motion). */
export function animateOut(el, cls = 'row-exit', fallbackMs = 350) {
  if (!el || el.dataset.leaving) return;
  if (prefersReducedMotion()) { el.remove(); return; }
  el.dataset.leaving = '1';
  el.classList.add(cls);
  const done = () => el.remove();
  el.addEventListener('animationend', done, { once: true });
  setTimeout(done, fallbackMs);
}
