/**
 * ui.js
 * Reusable building blocks for screens: buttons, headers, action bars,
 * cards, empty states, segmented controls and switches.
 */
import { h } from '../utils.js';
import { icon } from './icons.js';
import { navigate } from '../router.js';

export function button({ label, icon: ic, variant = 'secondary', size, block, onClick, disabled, ariaLabel, cls = '', attrs = {} }) {
  const classes = ['btn', `btn--${variant}`, size && `btn--${size}`, block && 'btn--block', cls].filter(Boolean).join(' ');
  return h('button', { type: 'button', class: classes, onClick, disabled, 'aria-label': ariaLabel, ...attrs },
    ic ? icon(ic) : null,
    label ? h('span', { class: 'btn__label' }, label) : null);
}

export function iconButton(ic, label, onClick, { variant = 'ghost', cls = '', disabled = false } = {}) {
  return h('button', { type: 'button', class: `icon-btn icon-btn--${variant} ${cls}`.trim(), 'aria-label': label, title: label, onClick, disabled }, icon(ic));
}

/** Screen header. `back` can be a path string or a function. */
export function header({ title, subtitle, back, actions = [], titleEl }) {
  const backBtn = back
    ? iconButton('left', 'Back', () => (typeof back === 'function' ? back() : navigate(back)))
    : null;
  return h('header', { class: 'screen-header' },
    backBtn,
    h('div', { class: 'screen-header__titles' },
      titleEl || h('h1', { class: 'screen-title', tabindex: '-1' }, title),
      subtitle ? h('p', { class: 'screen-subtitle' }, subtitle) : null),
    actions.length ? h('div', { class: 'screen-header__actions' }, actions) : null);
}

export const screen = (cls, ...children) => h('section', { class: `screen ${cls || ''}`.trim() }, ...children);
export const body = (...children) => h('div', { class: 'screen-body' }, ...children);

/** Sticky bottom bar for primary actions (thumb-friendly). */
export function actionBar(...children) {
  return h('div', { class: 'action-bar' }, h('div', { class: 'action-bar__inner' }, ...children));
}

export function card(props, ...children) {
  const { class: cls = '', ...rest } = props || {};
  return h('div', { class: `card ${cls}`.trim(), ...rest }, ...children);
}

export function emptyState({ icon: ic = 'sparkle', title, text, action }) {
  return h('div', { class: 'empty-state' },
    h('div', { class: 'empty-state__icon' }, icon(ic)),
    h('h2', { class: 'empty-state__title' }, title),
    text ? h('p', { class: 'empty-state__text' }, text) : null,
    action || null);
}

export function badge(text, variant = 'neutral', ic) {
  return h('span', { class: `badge badge--${variant}` }, ic ? icon(ic) : null, text);
}

export function sectionTitle(text, extra) {
  return h('div', { class: 'section-title' }, h('h2', null, text), extra || null);
}

export function statTile(label, value, { ic, accent = false } = {}) {
  return h('div', { class: `stat${accent ? ' stat--accent' : ''}` },
    ic ? icon(ic, 'stat__icon') : null,
    h('span', { class: 'stat__value' }, value),
    h('span', { class: 'stat__label' }, label));
}

let segCounter = 0;
/** Accessible segmented control built from radio inputs. */
export function segmented({ legend, options, value, onChange, name }) {
  const groupName = name || `seg-${++segCounter}`;
  return h('fieldset', { class: 'segmented' },
    h('legend', { class: 'segmented__legend' }, legend),
    h('div', { class: 'segmented__options' },
      options.map((o) => h('label', { class: 'segmented__option' },
        h('input', {
          type: 'radio', name: groupName, value: o.value, checked: o.value === value,
          onChange: (e) => { if (e.target.checked) onChange(o.value); },
        }),
        h('span', { class: 'segmented__face' }, o.icon ? icon(o.icon) : null, o.label)))));
}

let toggleCounter = 0;
/** On/off switch row. */
export function toggle({ label, description, checked, onChange, ic }) {
  const id = `tg-${++toggleCounter}`;
  return h('div', { class: 'switch-row' },
    ic ? icon(ic, 'switch-row__icon') : null,
    h('label', { class: 'switch-row__text', for: id },
      h('span', { class: 'switch-row__label' }, label),
      description ? h('span', { class: 'switch-row__desc' }, description) : null),
    h('input', { id, type: 'checkbox', role: 'switch', class: 'switch', checked, onChange: (e) => onChange(e.target.checked) }));
}

/** Labelled form field wrapper. */
export function field(label, control, { hint, error, forId } = {}) {
  return h('div', { class: 'field' },
    h('label', { class: 'field__label', for: forId }, label),
    control,
    hint ? h('p', { class: 'field__hint' }, hint) : null,
    error || null);
}
