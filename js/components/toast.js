/**
 * toast.js
 * Small non-blocking messages, announced politely to screen readers.
 */
import { h } from '../utils.js';
import { icon } from './icons.js';

const ICONS = { info: 'info', success: 'check', error: 'alert' };

export function toast(message, { type = 'info', duration = 3200 } = {}) {
  const region = document.getElementById('toasts');
  if (!region) return;
  // Don't stack identical messages.
  for (const t of region.children) if (t.dataset.msg === message) return;

  const el = h('div', { class: `toast toast--${type}`, dataset: { msg: message } },
    icon(ICONS[type] || 'info'),
    h('span', null, message));
  region.append(el);
  setTimeout(() => {
    el.classList.add('is-leaving');
    setTimeout(() => el.remove(), 260);
  }, duration);
}
