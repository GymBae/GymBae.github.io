/**
 * sync.js
 * Saves each person's plans into the GitHub repo so they survive across devices
 * and browser clears. There is no server: the browser talks to the GitHub REST API
 * ("contents" endpoint) with a personal access token that is stored ONLY on this
 * device (localStorage key "gymbae:sync"), never in the repo and never in backups.
 *
 *   data/plans-ness.json      plans created by Ness
 *   data/plans-oussama.json   plans created by Oussama
 *
 * - Every time a plan is saved/deleted a commit is pushed (debounced).
 * - On launch: if there are unsent changes they are pushed, otherwise the latest
 *   plans are pulled from GitHub (with a token: fresh from the API; without one:
 *   the published file next to the app, read-only).
 * - Offline or failing pushes stay "pending" and are retried automatically.
 * - Uploaded (IndexedDB) GIFs are device-only and are not written to GitHub;
 *   use the "Repo" or "URL" GIF option for GIFs that should follow the plan.
 */
import * as store from './store.js';

const CFG_KEY = 'gymbae:sync';
const DIRTY_KEY = 'gymbae:sync-dirty';
const API = 'https://api.github.com';

/* ------------------------------------------------------------------ config (per device) */

export function getConfig() {
  try {
    const c = JSON.parse(localStorage.getItem(CFG_KEY) || 'null');
    if (c && c.owner && c.repo && c.token) return { branch: 'main', ...c };
  } catch { /* ignore */ }
  return null;
}

export function saveConfig(cfg) {
  localStorage.setItem(CFG_KEY, JSON.stringify({
    owner: cfg.owner.trim(), repo: cfg.repo.trim(), branch: (cfg.branch || 'main').trim(), token: cfg.token.trim(),
  }));
  notify();
}

export function clearConfig() {
  try { localStorage.removeItem(CFG_KEY); } catch { /* ignore */ }
  setStatus({ state: 'idle', message: '' });
}

/** Best guess of owner/repo when the app is served from https://owner.github.io/repo/ */
export function guessRepo() {
  const m = location.hostname.match(/^([^.]+)\.github\.io$/i);
  const first = location.pathname.split('/')[1] || '';
  return { owner: m ? m[1] : '', repo: m && first && !first.includes('.') ? first : '' };
}

/* ------------------------------------------------------------------ status (for the Settings screen) */

let status = { state: 'idle', message: '', at: null };
const listeners = new Set();
function notify() { listeners.forEach((fn) => { try { fn(status); } catch { /* ignore */ } }); }
function setStatus(next) { status = { at: Date.now(), ...next }; notify(); }
export const getStatus = () => status;
export function onStatus(fn) { listeners.add(fn); return () => listeners.delete(fn); }

/* ------------------------------------------------------------------ dirty flags (unsent changes) */

function readDirty() {
  try { return JSON.parse(localStorage.getItem(DIRTY_KEY) || '{}') || {}; } catch { return {}; }
}
function setDirty(profile, value) {
  const d = readDirty();
  if (value) d[profile] = true; else delete d[profile];
  try { localStorage.setItem(DIRTY_KEY, JSON.stringify(d)); } catch { /* ignore */ }
}
export const isDirty = (profile) => !!readDirty()[profile];

/* ------------------------------------------------------------------ GitHub API helpers */

const pathFor = (profile) => `data/plans-${profile}.json`;

function toBase64(text) {
  const bytes = new TextEncoder().encode(text);
  let bin = '';
  bytes.forEach((b) => { bin += String.fromCharCode(b); });
  return btoa(bin);
}
function fromBase64(b64) {
  const bin = atob(String(b64).replace(/\s/g, ''));
  return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
}

function api(cfg, method, path, body) {
  const url = `${API}/repos/${encodeURIComponent(cfg.owner)}/${encodeURIComponent(cfg.repo)}/contents/${path}${method === 'GET' ? `?ref=${encodeURIComponent(cfg.branch)}` : ''}`;
  return fetch(url, {
    method,
    cache: 'no-store',
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${cfg.token}`,
      'X-GitHub-Api-Version': '2022-11-28',
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
}

/** Human-friendly explanation of an API failure. */
function explain(res) {
  if (res.status === 401) return 'GitHub rejected the token (wrong or expired). Create a new one in GitHub settings.';
  if (res.status === 403) return 'GitHub refused the request. The token needs “Contents: Read and write” on this repository (or you hit a rate limit).';
  if (res.status === 404) return 'Repository or branch not found. Check the owner, repository and branch names, and that the token can access the repository.';
  return `GitHub returned an error (${res.status}).`;
}

/** The JSON stored in GitHub for one person. */
function buildPayload(profile) {
  const plans = store.get().plans
    .filter((p) => p.owner === profile)
    .map((p) => ({
      ...p,
      // Uploaded GIFs live only on the device that uploaded them.
      exercises: p.exercises.map((e) => ({ ...e, gif: e.gif?.type === 'upload' ? null : e.gif })),
    }));
  return { app: 'GymBae', schemaVersion: store.SCHEMA_VERSION, profile, updatedAt: new Date().toISOString(), plans };
}

/* ------------------------------------------------------------------ push */

let pushing = Promise.resolve();
let timer = null;

/** Queue a push for this person (debounced so a burst of edits is one commit). */
export function schedulePush(profile) {
  setDirty(profile, true);
  if (!getConfig()) {
    setStatus({ state: 'local', message: 'Saved on this device only. Connect GitHub in Settings to back up your plans.' });
    return;
  }
  setStatus({ state: 'pending', message: 'Waiting to save to GitHub…' });
  clearTimeout(timer);
  timer = setTimeout(() => { pushNow(profile); }, 1500);
}

/** Push immediately. Resolves { ok, message }. */
export function pushNow(profile) {
  pushing = pushing.then(() => doPush(profile)).catch((e) => ({ ok: false, message: String(e) }));
  return pushing;
}

async function doPush(profile) {
  const cfg = getConfig();
  if (!cfg) return { ok: false, message: 'GitHub is not connected.' };
  setStatus({ state: 'syncing', message: 'Saving to GitHub…' });
  const path = pathFor(profile);
  try {
    for (let attempt = 0; attempt < 3; attempt++) {
      let sha;
      const get = await api(cfg, 'GET', path);
      if (get.status === 200) sha = (await get.json()).sha;
      else if (get.status !== 404) return fail(explain(get));

      const put = await api(cfg, 'PUT', path, {
        message: `GymBae: update ${store.PROFILE_LABEL[profile]}'s plans`,
        content: toBase64(JSON.stringify(buildPayload(profile), null, 2)),
        branch: cfg.branch,
        ...(sha ? { sha } : {}),
      });
      if (put.ok) {
        setDirty(profile, false);
        setStatus({ state: 'ok', message: 'Saved to GitHub.' });
        return { ok: true, message: 'Saved to GitHub.' };
      }
      // Someone else committed in between (409) or sha was stale (422): fetch the new sha and retry.
      if (put.status !== 409 && put.status !== 422) return fail(explain(put));
    }
    return fail('Could not save because the file kept changing. Try again.');
  } catch {
    // Network error (offline). Keep the change pending; it is retried when back online.
    setStatus({ state: 'pending', message: 'Offline — will save to GitHub when you are back online.' });
    return { ok: false, message: 'offline' };
  }
}

function fail(message) {
  setStatus({ state: 'error', message });
  return { ok: false, message };
}

/* ------------------------------------------------------------------ pull */

/** Download the person's plans. Returns { plans } | { missing: true } | { error }. */
async function fetchRemote(profile) {
  const cfg = getConfig();
  try {
    if (cfg) {
      const res = await api(cfg, 'GET', pathFor(profile));
      if (res.status === 404) return { missing: true };
      if (!res.ok) return { error: explain(res) };
      const json = await res.json();
      return { plans: JSON.parse(fromBase64(json.content)).plans };
    }
    // No token: read the file published with the site (read-only).
    const res = await fetch(`${pathFor(profile)}?t=${Date.now()}`, { cache: 'no-store' });
    if (res.status === 404) return { missing: true };
    if (!res.ok) return { error: `Could not read ${pathFor(profile)} (${res.status}).` };
    return { plans: (await res.json()).plans };
  } catch {
    return { error: 'offline' };
  }
}

/**
 * Bring this person's plans up to date.
 *  - unsent local changes → push them first
 *  - otherwise GitHub is the source of truth → replace local copies
 * @returns {Promise<boolean>} true when local plans changed
 */
export async function syncProfile(profile) {
  if (!profile) return false;
  if (isDirty(profile) && getConfig()) { await pushNow(profile); return false; }

  const remote = await fetchRemote(profile);
  if (remote.error) {
    if (remote.error !== 'offline' && getConfig()) setStatus({ state: 'error', message: remote.error });
    return false;
  }
  const local = store.get().plans.filter((p) => p.owner === profile);

  if (remote.missing) {
    // Nothing in GitHub yet: publish what this device has (if anything).
    if (local.length && getConfig()) await pushNow(profile);
    else if (getConfig()) setStatus({ state: 'ok', message: 'Connected. Plans will be saved here when you create them.' });
    return false;
  }

  const incoming = store.sanitizePlans(remote.plans, profile).map((p) => ({
    ...p,
    // keep GIFs this device uploaded (they are not stored in GitHub)
    exercises: p.exercises.map((e) => {
      if (e.gif) return e;
      const old = local.find((x) => x.id === p.id)?.exercises.find((x) => x.id === e.id);
      return old?.gif?.type === 'upload' ? { ...e, gif: old.gif } : e;
    }),
  }));

  const same = JSON.stringify(incoming) === JSON.stringify(local);
  if (!same) {
    store.update((d) => { d.plans = d.plans.filter((p) => p.owner !== profile).concat(incoming); });
  }
  if (getConfig()) setStatus({ state: 'ok', message: 'Up to date with GitHub.' });
  return !same;
}

/** Retry unsent changes whenever the connection comes back. */
export function startAutoRetry() {
  window.addEventListener('online', () => {
    const profile = store.get().settings.profile;
    if (profile && isDirty(profile) && getConfig()) pushNow(profile);
  });
}

/** Called once at startup: hook plan changes to GitHub. */
export function initSync() {
  store.onPlansChanged((owner) => schedulePush(owner));
  startAutoRetry();
}

/** Verify a token + repo by reading the repo. Resolves { ok, message }. */
export async function testConnection(cfg) {
  try {
    const res = await fetch(`${API}/repos/${encodeURIComponent(cfg.owner)}/${encodeURIComponent(cfg.repo)}`, {
      headers: { Accept: 'application/vnd.github+json', Authorization: `Bearer ${cfg.token}`, 'X-GitHub-Api-Version': '2022-11-28' },
      cache: 'no-store',
    });
    if (!res.ok) return { ok: false, message: explain(res) };
    const info = await res.json();
    if (info.permissions && info.permissions.push === false) {
      return { ok: false, message: 'The token can read this repository but not write to it. Give it “Contents: Read and write”.' };
    }
    return { ok: true, message: 'Connected.' };
  } catch {
    return { ok: false, message: 'Could not reach GitHub. Check your internet connection.' };
  }
}
