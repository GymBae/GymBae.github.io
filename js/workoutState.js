/**
 * workoutState.js
 * All mutations of the in-progress workout (data.workouts.active).
 * Because it lives in the store, a refresh or accidental close never loses it.
 *
 * Active workout shape:
 * {
 *   id, planId, name, adHoc, createdAt, startedAt,
 *   phase: 'setup' | 'pick' | 'exercise' | 'recap',
 *   cur: null | { exId, setIndex, state: 'ready'|'working'|'resting'|'complete',
 *                 setStartedAt, restStartedAt, restEndsAt },
 *   exercises: [ { id, name, notes, gif, status: 'pending'|'active'|'done'|'skipped',
 *                  statusBefore, sets: [ { id, label, reps, weight } ],
 *                  run: { setDurations[], restDurations[], startedAt, endedAt } | null,
 *                  result: null | { sets[], durationMs, restMs, completedAt } } ]
 * }
 */
import * as store from './store.js';
import { uid, sum } from './utils.js';
import { lastPerformance, computePRs } from './stats.js';

export const getActive = () => store.get().workouts.active;
export const findEx = (a, id) => a?.exercises.find((e) => e.id === id) || null;

function mutate(fn) {
  store.update((d) => { if (d.workouts.active) fn(d.workouts.active, d); });
}

/** Next numeric label ("Warm-up", "1", "2" → "3"). */
function nextLabel(rows) {
  const numeric = rows.filter((r) => /^\d+$/.test(String(r.label).trim())).length;
  return String(numeric + 1);
}

/** Planned rows for an exercise, pre-filled from the last time it was done. */
export function buildRows(count, name, defaultWeight = 0) {
  const last = lastPerformance(name);
  const rows = [];
  for (let i = 0; i < count; i++) {
    const src = last?.sets?.[i];
    const prev = rows[rows.length - 1];
    rows.push({
      id: uid(),
      label: src?.label ? String(src.label) : nextLabel(rows),
      reps: src ? Number(src.reps) || 0 : prev?.reps ?? 12,
      // A default weight set in the plan wins; otherwise reuse last time's weight.
      weight: defaultWeight > 0 ? defaultWeight : src ? Number(src.weight) || 0 : prev?.weight ?? 0,
    });
  }
  return rows;
}

function makeSessionExercise(ex) {
  const count = ex.sets > 0 ? ex.sets : (lastPerformance(ex.name)?.sets.length || 3);
  return {
    id: uid(),
    name: ex.name,
    notes: ex.notes || '',
    gif: ex.gif || null,
    sets: buildRows(count, ex.name, Number(ex.weight) || 0),
    status: 'pending',
    statusBefore: 'pending',
    run: null,
    result: null,
  };
}

/* ------------------------------------------------------------------ setup */

/** Start a new workout from a plan, or an empty ad-hoc one when plan is null. */
export function createActive(plan) {
  const a = {
    id: uid(),
    planId: plan?.id ?? null,
    name: plan?.name ?? 'Quick workout',
    adHoc: !plan,
    createdAt: Date.now(),
    startedAt: null,
    phase: 'setup',
    cur: null,
    exercises: (plan?.exercises ?? []).map(makeSessionExercise),
  };
  store.update((d) => { d.workouts.active = a; });
  return a;
}

export function addExercise(ex) {
  const se = makeSessionExercise(ex);
  mutate((a) => { a.exercises.push(se); });
  return se.id;
}

export function removeExercise(exId) {
  mutate((a) => {
    a.exercises = a.exercises.filter((e) => e.id !== exId || e.status === 'done' || e.status === 'active');
  });
}

export function renameWorkout(name) {
  mutate((a) => { a.name = name.trim().slice(0, 60) || 'Quick workout'; });
}

export function setCount(exId, n) {
  mutate((a) => {
    const ex = findEx(a, exId);
    if (!ex) return;
    while (ex.sets.length < n) {
      const prev = ex.sets[ex.sets.length - 1];
      ex.sets.push({ id: uid(), label: nextLabel(ex.sets), reps: prev?.reps ?? 12, weight: prev?.weight ?? 0 });
    }
    if (ex.sets.length > n) ex.sets.length = n;
  });
}

export function updateRow(exId, rowId, patch) {
  mutate((a) => {
    const row = findEx(a, exId)?.sets.find((r) => r.id === rowId);
    if (row) Object.assign(row, patch);
  });
}

/** Copy the first working (non warm-up) set's reps & weight to every later working set. */
export function fillDown(exId) {
  mutate((a) => {
    const ex = findEx(a, exId);
    if (!ex) return;
    const isWarm = (r) => /warm/i.test(r.label);
    const src = ex.sets.find((r) => !isWarm(r));
    if (!src) return;
    ex.sets.forEach((r) => { if (!isWarm(r)) { r.reps = src.reps; r.weight = src.weight; } });
  });
}

/** Leave setup and go to the exercise picker. The workout clock starts here. */
export function begin() {
  mutate((a) => {
    a.phase = 'pick';
    a.startedAt = a.startedAt ?? Date.now();
  });
}

/* ------------------------------------------------------------------ running */

export function startExercise(exId) {
  mutate((a) => {
    const ex = findEx(a, exId);
    if (!ex || ex.status === 'done') return;
    ex.statusBefore = ex.status === 'skipped' ? 'skipped' : 'pending';
    ex.status = 'active';
    ex.run = { setDurations: [], restDurations: [], startedAt: null, endedAt: null };
    a.cur = { exId, setIndex: 0, state: 'ready', setStartedAt: null, restStartedAt: null, restEndsAt: null };
    a.phase = 'exercise';
  });
}

/** Back to the list before the first set was started. */
export function leaveExercise(skip = false) {
  mutate((a) => {
    const ex = findEx(a, a.cur?.exId);
    if (!ex || ex.run?.setDurations.length) return;
    ex.status = skip ? 'skipped' : ex.statusBefore || 'pending';
    ex.run = null;
    a.cur = null;
    a.phase = 'pick';
  });
}

export function startSet() {
  const t = Date.now();
  mutate((a) => {
    const c = a.cur;
    if (!c || c.state !== 'ready') return;
    c.state = 'working';
    c.setStartedAt = t;
    const ex = findEx(a, c.exId);
    if (ex.run.startedAt === null) ex.run.startedAt = t;
  });
}

/**
 * Stop the set stopwatch and start the (mandatory) rest countdown.
 * After the LAST set of an exercise the longer between-exercises rest is used.
 */
export function finishSet(setRestSeconds, exerciseRestSeconds = setRestSeconds) {
  const t = Date.now();
  mutate((a) => {
    const c = a.cur;
    if (!c || c.state !== 'working') return;
    const ex = findEx(a, c.exId);
    ex.run.setDurations[c.setIndex] = t - c.setStartedAt;
    const lastSet = c.setIndex >= ex.sets.length - 1;
    const restSeconds = lastSet ? exerciseRestSeconds : setRestSeconds;
    c.state = 'resting';
    c.setStartedAt = null;
    c.restStartedAt = t;
    c.restEndsAt = t + restSeconds * 1000;
  });
}

/** Rest can only ever be extended, never skipped. */
export function addRest(seconds) {
  mutate((a) => {
    if (a.cur?.state === 'resting') a.cur.restEndsAt += seconds * 1000;
  });
}

/**
 * Called by the engine on every tick: if the rest countdown reached zero,
 * record it and unlock the next set (or the end of the exercise).
 * @returns {null | { lastSet: boolean, lateBy: number }}
 */
export function settleRest(now = Date.now()) {
  const a = getActive();
  const c = a?.cur;
  if (!c || c.state !== 'resting' || now < c.restEndsAt) return null;
  let result = null;
  mutate((act) => {
    const cur = act.cur;
    const ex = findEx(act, cur.exId);
    ex.run.restDurations[cur.setIndex] = cur.restEndsAt - cur.restStartedAt;
    const lastSet = cur.setIndex >= ex.sets.length - 1;
    result = { lastSet, lateBy: now - cur.restEndsAt };
    if (lastSet) {
      cur.state = 'complete';
      ex.run.endedAt = cur.restEndsAt;
    } else {
      cur.setIndex += 1;
      cur.state = 'ready';
    }
    cur.restStartedAt = null;
    cur.restEndsAt = null;
  });
  return result;
}

export function goToRecap() {
  mutate((a) => { if (a.cur?.state === 'complete') a.phase = 'recap'; });
}

/** Save the actual values from the recap and return to the exercise list. */
export function saveRecap(rows) {
  mutate((a) => {
    const ex = findEx(a, a.cur?.exId);
    if (!ex) return;
    const run = ex.run;
    const sets = rows.map((r, i) => ({
      label: r.label,
      reps: Number(r.reps) || 0,
      weight: Number(r.weight) || 0,
      durationMs: run.setDurations[i] || 0,
      restMs: run.restDurations[i] || 0,
    }));
    ex.result = {
      sets,
      durationMs: Math.max(0, (run.endedAt || Date.now()) - (run.startedAt || Date.now())),
      restMs: sum(run.restDurations),
      completedAt: Date.now(),
    };
    ex.status = 'done';
    a.cur = null;
    a.phase = 'pick';
    a.lastCompleted = ex.id;
  });
}

/* ------------------------------------------------------------------ finishing */

/** Move the workout into history. Returns the history id, or null if nothing was done. */
export function finishWorkout() {
  const d = store.get();
  const a = d.workouts.active;
  if (!a) return null;
  const done = a.exercises.filter((e) => e.status === 'done' && e.result);
  if (!done.length) return null;

  const endedAt = Date.now();
  const startedAt = a.startedAt ?? a.createdAt;
  const exercises = done.map((e) => ({
    name: e.name,
    notes: e.notes,
    gif: e.gif,
    sets: e.result.sets,
    durationMs: e.result.durationMs,
    restMs: e.result.restMs,
  }));
  const entry = {
    id: uid(),
    planId: a.planId,
    planName: a.name,
    adHoc: a.adHoc,
    profile: store.get().settings.profile,
    startedAt,
    endedAt,
    durationMs: endedAt - startedAt,
    exercises,
    skipped: a.exercises.filter((e) => e.status !== 'done').map((e) => e.name),
    prs: computePRs(exercises, d.history),
    savedAsPlan: false,
    planTemplate: a.adHoc
      ? a.exercises.map((e) => ({ name: e.name, sets: e.sets.length, notes: e.notes, gif: e.gif }))
      : null,
  };
  store.update((data) => {
    data.history.unshift(entry);
    data.workouts.active = null;
  });
  return entry.id;
}

export function discardWorkout() {
  store.update((d) => { d.workouts.active = null; });
}
