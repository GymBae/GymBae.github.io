/**
 * router.js
 * Tiny hash router (#/path). Hash routing needs no server rewrites, so the app
 * works from any GitHub Pages sub-path (https://user.github.io/repo/).
 * Screen changes are animated with the View Transitions API when available,
 * with a CSS fallback otherwise.
 */
import { prefersReducedMotion } from './utils.js';

const routes = [];
let outlet = null;
let cleanup = null;
let leaveGuard = null;
let currentPath = null;
let ignoreNextHash = false;
let afterNavigate = () => {};

/** Register a route. Pattern segments like ":id" become params. */
export function route(pattern, handler) {
  const keys = [];
  const source = pattern.replace(/\/:([^/]+)/g, (_, key) => { keys.push(key); return '/([^/]+)'; });
  routes.push({ re: new RegExp(`^${source}/?$`), keys, handler });
}

export const getPath = () => location.hash.replace(/^#/, '') || '/';

/** Go to a path. Navigating to the current path re-renders it. */
export function navigate(path, { replace = false } = {}) {
  const target = `#${path}`;
  if (getPath() === path) { render(); return; }
  if (replace) location.replace(target);
  else location.hash = target;
}

/**
 * Ask before leaving the current screen (e.g. unsaved changes).
 * fn(nextPath) returns boolean or Promise<boolean>. Cleared on every route change.
 */
export function setLeaveGuard(fn) { leaveGuard = fn; }

/** Animate a DOM swap: View Transitions API → CSS fallback → instant (reduced motion). */
export function transition(swap) {
  if (prefersReducedMotion()) { swap(); return; }
  if (typeof document.startViewTransition === 'function') {
    try { document.startViewTransition(swap); return; } catch { /* fall through */ }
  }
  swap();
  if (outlet) {
    outlet.classList.remove('screen-enter');
    void outlet.offsetWidth; // restart the animation
    outlet.classList.add('screen-enter');
  }
}

export function startRouter(el, { onNavigate } = {}) {
  outlet = el;
  if (onNavigate) afterNavigate = onNavigate;
  window.addEventListener('hashchange', onHashChange);
  render();
}

async function onHashChange() {
  if (ignoreNextHash) { ignoreNextHash = false; return; }
  const next = getPath();
  if (leaveGuard && next !== currentPath) {
    const ok = await leaveGuard(next);
    if (!ok) {
      ignoreNextHash = true;
      location.hash = `#${currentPath}`;
      return;
    }
  }
  render();
}

function match(path) {
  for (const r of routes) {
    const m = path.match(r.re);
    if (!m) continue;
    const params = {};
    r.keys.forEach((k, i) => {
      try { params[k] = decodeURIComponent(m[i + 1]); } catch { params[k] = m[i + 1]; }
    });
    return { handler: r.handler, params };
  }
  return null;
}

function render() {
  const path = getPath();
  const m = match(path);
  if (!m) { location.replace('#/'); return; }

  const isFirst = currentPath === null;
  const changed = path !== currentPath;
  currentPath = path;

  const swap = () => {
    if (cleanup) { try { cleanup(); } catch (e) { console.error(e); } }
    cleanup = null;
    leaveGuard = null;
    outlet.replaceChildren();
    const result = m.handler(outlet, m.params);
    cleanup = typeof result === 'function' ? result : null;
    afterNavigate(path);
    if (changed) {
      window.scrollTo(0, 0);
      if (!isFirst) {
        // Move focus to the new screen's heading for keyboard / screen-reader users.
        const title = outlet.querySelector('.screen-title');
        title?.focus({ preventScroll: true });
      }
    }
  };

  if (isFirst || !changed) swap();
  else transition(swap);
}
