/**
 * theme.js
 * Applies Style (girl/bro) and Mode (light/dark/auto) as data attributes on <html>.
 * All colors come from CSS variables in css/themes.css keyed on those attributes.
 * (An inline script in index.html does the same thing before first paint.)
 */
import { prefersReducedMotion } from './utils.js';

const darkQuery = window.matchMedia('(prefers-color-scheme: dark)');
let animTimer = null;

export const resolveMode = (mode) => (mode === 'auto' ? (darkQuery.matches ? 'dark' : 'light') : mode);

export function applyTheme({ style, mode }, { animate = false } = {}) {
  const root = document.documentElement;
  if (animate && !prefersReducedMotion()) {
    // Temporarily enable color transitions on everything for a smooth switch.
    root.classList.add('theme-anim');
    clearTimeout(animTimer);
    animTimer = setTimeout(() => root.classList.remove('theme-anim'), 450);
  }
  root.dataset.style = style === 'bro' ? 'bro' : 'girl';
  root.dataset.mode = resolveMode(mode);

  // Keep the browser UI color (address bar / status bar) in sync.
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) {
    const color = getComputedStyle(root).getPropertyValue('--meta-color').trim();
    if (color) meta.setAttribute('content', color);
  }
}

/** Re-apply when the OS switches light/dark and the user picked "Auto". */
export function watchSystemTheme(getSettings) {
  darkQuery.addEventListener('change', () => {
    const s = getSettings();
    if (s.mode === 'auto') applyTheme(s, { animate: true });
  });
}
