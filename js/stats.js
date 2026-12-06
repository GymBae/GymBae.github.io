/**
 * stats.js
 * Read-only queries over the data: exercise library, last performance,
 * personal bests, progress series and PR detection.
 */
import { get } from './store.js';
import { fmtNum, startOfWeek, sum } from './utils.js';

/** Case/space-insensitive key so "bench press" and "Bench  Press" match. */
export const normName = (s) => String(s ?? '').trim().toLowerCase().replace(/\s+/g, ' ');

export const setsVolume = (sets = []) =>
  sum(sets.map((s) => (Number(s.reps) || 0) * (Number(s.weight) || 0)));

/** Heaviest weight lifted for at least one rep. */
export const maxWeight = (sets = []) =>
  sets.reduce((m, s) => (Number(s.reps) > 0 && Number(s.weight) > m ? Number(s.weight) : m), 0);

/**
 * Reusable exercises built from everything the user has already created
 * (plans win over history because they carry the latest notes/GIF).
 */
export function exerciseLibrary() {
  const d = get();
  const map = new Map();
  for (const w of [...d.history].reverse()) {
    for (const e of w.exercises) {
      const k = normName(e.name);
      if (k) map.set(k, { name: e.name, sets: e.sets?.length || 0, notes: e.notes || '', gif: e.gif || null });
    }
  }
  for (const p of d.plans) {
    for (const e of p.exercises) {
      const k = normName(e.name);
      if (k) map.set(k, { name: e.name, sets: e.sets || 0, notes: e.notes || '', gif: e.gif || null });
    }
  }
  return [...map.values()].sort((a, b) => a.name.localeCompare(b.name));
}

/** Most recent logged performance of an exercise, or null. */
export function lastPerformance(name) {
  const k = normName(name);
  for (const w of get().history) {
    const e = w.exercises.find((x) => normName(x.name) === k);
    if (e) {
      return {
        date: w.endedAt,
        workoutId: w.id,
        sets: e.sets,
        volume: e.volume ?? setsVolume(e.sets),
        maxWeight: maxWeight(e.sets),
      };
    }
  }
  return null;
}

/** Chronological series for charts: one point per workout containing the exercise. */
export function progressFor(name) {
  const k = normName(name);
  const points = [];
  for (const w of [...get().history].reverse()) {
    const e = w.exercises.find((x) => normName(x.name) === k);
    if (!e) continue;
    const mw = maxWeight(e.sets);
    const best = e.sets.filter((s) => Number(s.weight) === mw).reduce((m, s) => Math.max(m, Number(s.reps) || 0), 0);
    points.push({
      date: w.endedAt,
      workoutId: w.id,
      maxWeight: mw,
      repsAtMax: best,
      volume: e.volume ?? setsVolume(e.sets),
      sets: e.sets,
      durationMs: e.durationMs || 0,
    });
  }
  return points;
}

/** Personal bests for an exercise over a given history list. */
export function personalBests(name, history = get().history) {
  const k = normName(name);
  const pb = { sessions: 0, maxWeight: 0, maxWeightReps: 0, maxWeightDate: null, bestVolume: 0, bestVolumeDate: null, bestReps: 0 };
  for (const w of history) {
    const e = w.exercises.find((x) => normName(x.name) === k);
    if (!e) continue;
    pb.sessions++;
    for (const s of e.sets) {
      const wgt = Number(s.weight) || 0;
      const reps = Number(s.reps) || 0;
      if (reps > 0 && (wgt > pb.maxWeight || (wgt === pb.maxWeight && reps > pb.maxWeightReps))) {
        pb.maxWeight = wgt; pb.maxWeightReps = reps; pb.maxWeightDate = w.endedAt;
      }
      if (reps > pb.bestReps) pb.bestReps = reps;
    }
    const vol = e.volume ?? setsVolume(e.sets);
    if (vol > pb.bestVolume) { pb.bestVolume = vol; pb.bestVolumeDate = w.endedAt; }
  }
  return pb;
}

/**
 * New personal records in a just-finished workout, compared with earlier history.
 * A first-ever session of an exercise is not counted as a PR (nothing to beat yet).
 */
export function computePRs(exercises, priorHistory) {
  const prs = [];
  for (const e of exercises) {
    const prev = personalBests(e.name, priorHistory);
    if (!prev.sessions) continue;
    const mw = maxWeight(e.sets);
    const vol = e.volume ?? setsVolume(e.sets);
    if (mw > prev.maxWeight) prs.push({ name: e.name, type: 'weight', value: mw, previous: prev.maxWeight });
    if (vol > prev.bestVolume) prs.push({ name: e.name, type: 'volume', value: vol, previous: prev.bestVolume });
  }
  return prs;
}

/** "3 × 10 @ 40 kg" when all sets match, otherwise "12×20, 10×40, 8×42.5 kg". */
export function describeSets(sets = []) {
  if (!sets.length) return '';
  const first = sets[0];
  const same = sets.every((s) => s.reps === first.reps && s.weight === first.weight);
  if (same) return `${sets.length} × ${first.reps} @ ${fmtNum(first.weight)} kg`;
  return `${sets.map((s) => `${s.reps}×${fmtNum(s.weight)}`).join(', ')} kg`;
}

export function weekCount() {
  const start = startOfWeek();
  return get().history.filter((w) => w.endedAt >= start).length;
}

export function totals() {
  const h = get().history;
  return { workouts: h.length, volume: sum(h.map((w) => w.totalVolume || 0)) };
}
