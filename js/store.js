/**
 * store.js
 * The single source of truth. Everything the app knows lives in ONE JSON object:
 *
 *   {
 *     schemaVersion: 1,
 *     settings: { restSeconds, sound, vibration, style, mode, onboarded },
 *     plans:    [ { id, name, createdAt, updatedAt, exercises: [ { id, name, sets, notes, gif } ] } ],
 *     workouts: { active: <in-progress workout or null> },
 *     history:  [ <finished workouts, newest first> ]
 *   }
 *
 * `gif` is either null or { type: 'upload' | 'url' | 'path', value, name? }.
 * For 'upload' the value is an id pointing at a Blob stored in IndexedDB (see gifstore.js).
 *
 * The object is persisted to localStorage as JSON. Subscribers are notified after every update.
 */
import { uid, clamp } from './utils.js';

export const STORAGE_KEY = 'liftlog:data';
export const THEME_KEY = 'liftlog:theme'; // tiny mirror read by the inline script in index.html
export const SCHEMA_VERSION = 1;

let data = null;
let loadIssue = null;
const listeners = new Set();
const errorListeners = new Set();

/* ------------------------------------------------------------------ defaults */

export function defaultSettings() {
  return {
    restSeconds: 120,
    sound: true,
    vibration: true,
    style: 'girl', // 'girl' | 'bro'
    mode: 'auto',  // 'light' | 'dark' | 'auto'
    onboarded: false,
  };
}

/** Two sample plans loaded on first launch (they can be deleted like any other plan). */
export function samplePlans() {
  const now = Date.now();
  const ex = (name, sets, notes = '') => ({ id: uid(), name, sets, notes, gif: null });
  return [
    {
      id: uid(), name: 'Push Day', createdAt: now, updatedAt: now,
      exercises: [
        ex('Bench Press', 4, 'Shoulder blades pinched, feet planted.'),
        ex('Overhead Press', 3, 'Squeeze glutes, don’t arch the lower back.'),
        ex('Incline Dumbbell Press', 3),
        ex('Lateral Raises', 3, 'Light weight, slow on the way down.'),
        ex('Triceps Pushdown', 3),
      ],
    },
    {
      id: uid(), name: 'Leg Day', createdAt: now, updatedAt: now,
      exercises: [
        ex('Back Squat', 4, 'Brace before every rep. Depth over weight.'),
        ex('Romanian Deadlift', 3, 'Hinge at the hips, soft knees.'),
        ex('Leg Press', 3),
        ex('Walking Lunges', 3),
        ex('Standing Calf Raises', 4, 'Pause at the top.'),
      ],
    },
  ];
}

function createInitialData() {
  return {
    schemaVersion: SCHEMA_VERSION,
    settings: defaultSettings(),
    plans: samplePlans(),
    workouts: { active: null },
    history: [],
  };
}

/* ------------------------------------------------------------------ migration */

/**
 * Upgrade any older (or partial) data object to the current schema.
 * Add one `if (version < N)` block per future schema change.
 */
export function migrate(input) {
  const d = isObj(input) ? input : {};
  let version = Number.isInteger(d.schemaVersion) ? d.schemaVersion : 0;

  if (version < 1) {
    // v0 → v1: first versioned format. Nothing to transform; normalize() fills in defaults.
    version = 1;
  }
  // Example for later:
  // if (version < 2) { d.history.forEach((w) => { w.notes ??= ''; }); version = 2; }

  d.schemaVersion = version;
  return normalize(d);
}

/** Make sure every field exists and has a sane type. Drops anything unusable. */
function normalize(d) {
  const s = { ...defaultSettings(), ...(isObj(d.settings) ? d.settings : {}) };
  const settings = {
    restSeconds: clampInt(s.restSeconds, 15, 900, 120),
    sound: s.sound !== false,
    vibration: s.vibration !== false,
    style: s.style === 'bro' ? 'bro' : 'girl',
    mode: ['light', 'dark', 'auto'].includes(s.mode) ? s.mode : 'auto',
    onboarded: !!s.onboarded,
  };

  const plans = (Array.isArray(d.plans) ? d.plans : [])
    .filter((p) => isObj(p) && typeof p.name === 'string')
    .map((p) => ({
      id: typeof p.id === 'string' && p.id ? p.id : uid(),
      name: p.name.trim().slice(0, 60) || 'Untitled plan',
      createdAt: num(p.createdAt, Date.now()),
      updatedAt: num(p.updatedAt, Date.now()),
      exercises: (Array.isArray(p.exercises) ? p.exercises : [])
        .filter((e) => isObj(e) && typeof e.name === 'string' && e.name.trim())
        .map(normalizeExercise),
    }));

  const history = (Array.isArray(d.history) ? d.history : [])
    .filter((w) => isObj(w) && Array.isArray(w.exercises))
    .map((w) => ({
      ...w,
      id: typeof w.id === 'string' && w.id ? w.id : uid(),
      startedAt: num(w.startedAt, Date.now()),
      endedAt: num(w.endedAt, num(w.startedAt, Date.now())),
      exercises: w.exercises.filter((e) => isObj(e) && typeof e.name === 'string' && Array.isArray(e.sets)),
      prs: Array.isArray(w.prs) ? w.prs : [],
    }))
    .sort((a, b) => b.endedAt - a.endedAt);

  const active = isObj(d.workouts) && isObj(d.workouts.active) && Array.isArray(d.workouts.active.exercises)
    ? d.workouts.active
    : null;

  return { schemaVersion: SCHEMA_VERSION, settings, plans, workouts: { active }, history };
}

function normalizeExercise(e) {
  return {
    id: typeof e.id === 'string' && e.id ? e.id : uid(),
    name: e.name.trim().slice(0, 60),
    sets: clampInt(e.sets, 0, 20, 0),
    notes: typeof e.notes === 'string' ? e.notes.slice(0, 300) : '',
    gif: normalizeGif(e.gif),
  };
}

export function normalizeGif(g) {
  if (!isObj(g) || !['upload', 'url', 'path'].includes(g.type)) return null;
  if (typeof g.value !== 'string' || !g.value) return null;
  return { type: g.type, value: g.value, ...(g.name ? { name: String(g.name) } : {}) };
}

/* ------------------------------------------------------------------ load / save */

export function load() {
  let raw = null;
  try {
    raw = localStorage.getItem(STORAGE_KEY);
  } catch (err) {
    // Storage blocked (some private modes). The app still works for this session.
    loadIssue = { type: 'unavailable', error: err };
    data = createInitialData();
    return data;
  }

  if (raw === null) {
    data = createInitialData();
    persist();
    return data;
  }

  try {
    data = migrate(JSON.parse(raw));
    persist();
  } catch (err) {
    // Corrupt JSON: keep a copy of the damaged text so nothing is silently lost.
    loadIssue = { type: 'corrupt', raw };
    try { localStorage.setItem(`${STORAGE_KEY}:corrupt-backup`, raw); } catch { /* ignore */ }
    data = createInitialData();
    persist();
  }
  return data;
}

export const get = () => data;
export const getLoadIssue = () => loadIssue;

function persist() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    localStorage.setItem(THEME_KEY, JSON.stringify({ style: data.settings.style, mode: data.settings.mode }));
    return true;
  } catch (err) {
    emitError(friendlyStorageError(err));
    return false;
  }
}

function friendlyStorageError(err) {
  const quota = err && (err.name === 'QuotaExceededError' || err.code === 22 || err.code === 1014);
  if (quota) {
    return 'Storage is full, so your latest change could not be saved. Export a backup, then delete old history or large GIFs.';
  }
  return 'Your data could not be saved on this device. Check that site storage is allowed in your browser.';
}

function emitError(message) {
  if (!errorListeners.size) console.error(message);
  errorListeners.forEach((fn) => fn(message));
}

/** Mutate the data in place, persist it and notify subscribers. */
export function update(mutator) {
  mutator(data);
  const ok = persist();
  listeners.forEach((fn) => { try { fn(data); } catch (e) { console.error(e); } });
  return ok;
}

export function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function onError(fn) {
  errorListeners.add(fn);
  return () => errorListeners.delete(fn);
}

export function replaceAll(next) {
  data = next;
  return update(() => {});
}

export function resetAll() {
  data = createInitialData();
  return update(() => {});
}

/* ------------------------------------------------------------------ convenience mutations */

export function updateSettings(patch) {
  update((d) => { Object.assign(d.settings, patch); });
}

export function savePlan(plan) {
  update((d) => {
    const clean = { ...plan, name: plan.name.trim(), updatedAt: Date.now() };
    const i = d.plans.findIndex((p) => p.id === plan.id);
    if (i >= 0) d.plans[i] = clean;
    else d.plans.push({ ...clean, createdAt: Date.now() });
  });
}

export function deletePlan(id) {
  update((d) => { d.plans = d.plans.filter((p) => p.id !== id); });
}

export function deleteHistory(id) {
  update((d) => { d.history = d.history.filter((w) => w.id !== id); });
}

/* ------------------------------------------------------------------ import / export helpers */

/** All IndexedDB GIF ids referenced anywhere in the data. */
export function collectGifIds(d = data) {
  const ids = new Set();
  const add = (gif) => { if (gif && gif.type === 'upload' && gif.value) ids.add(gif.value); };
  d.plans.forEach((p) => p.exercises.forEach((e) => add(e.gif)));
  d.history.forEach((w) => {
    w.exercises.forEach((e) => add(e.gif));
    (w.planTemplate || []).forEach((e) => add(e.gif));
  });
  d.workouts.active?.exercises.forEach((e) => add(e.gif));
  return ids;
}

/** Build the object written to the backup file. */
export function buildExport(media = {}) {
  return { app: 'LiftLog', exportedAt: new Date().toISOString(), ...structuredClone(data), media };
}

/**
 * Validate a parsed backup file.
 * @returns {{ ok: true, data: object, media: object } | { ok: false, error: string }}
 */
export function validateImport(obj) {
  if (!isObj(obj)) return { ok: false, error: 'This file is not a LiftLog backup.' };
  if (!('plans' in obj) && !('history' in obj) && !('settings' in obj)) {
    return { ok: false, error: 'This JSON file does not contain LiftLog data (no plans, history or settings found).' };
  }
  if ('plans' in obj && !Array.isArray(obj.plans)) return { ok: false, error: '"plans" must be a list.' };
  if ('history' in obj && !Array.isArray(obj.history)) return { ok: false, error: '"history" must be a list.' };
  if (Number.isInteger(obj.schemaVersion) && obj.schemaVersion > SCHEMA_VERSION) {
    return { ok: false, error: 'This backup was made with a newer version of LiftLog. Update the app first.' };
  }
  try {
    const { media, app, exportedAt, ...rest } = structuredClone(obj);
    const media2 = isObj(media) ? media : {};
    return { ok: true, data: migrate(rest), media: media2 };
  } catch {
    return { ok: false, error: 'The backup could not be read.' };
  }
}

/* ------------------------------------------------------------------ tiny type helpers */

function isObj(v) { return v !== null && typeof v === 'object' && !Array.isArray(v); }
function num(v, fallback) { return Number.isFinite(Number(v)) && v !== null && v !== '' ? Number(v) : fallback; }
function clampInt(v, min, max, fallback) {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? clamp(n, min, max) : fallback;
}
