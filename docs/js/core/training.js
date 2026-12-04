// Exercises, personal records, progression and the weekly summary.
import { weekOf } from './dates.js';

export const PRESET_EXERCISES = [
  { group: 'Upper', names: ['Bench press', 'Row', 'Overhead press', 'Pull-up'] },
  { group: 'Lower', names: ['Squat', 'Deadlift', 'Leg press', 'Leg curl', 'Calf raise'] },
];

export const REP_TARGET = 8; // top of the 6-8 rep range
export const WEIGHT_STEP_KG = 2.5;

const byTime = (a, b) =>
  a.day.localeCompare(b.day) ||
  String(a.created_at ?? '').localeCompare(String(b.created_at ?? '')) ||
  (a.order ?? 0) - (b.order ?? 0);

/** A set beats a record when it is heavier, or just as heavy with more reps. */
export function beats(set, record) {
  const w = Number(set.weight_kg);
  const best = Number(record.weight_kg);
  return w > best || (w === best && set.reps > record.reps);
}

/**
 * Walk every set in time order.
 * sets:    the same sets, each with pr = true when it beat the record standing at that moment.
 * records: exercise -> best set so far.
 */
export function withRecords(allSets) {
  const records = new Map();
  const sets = [...allSets].sort(byTime).map((set) => {
    const record = records.get(set.exercise);
    const pr = record !== undefined && beats(set, record);
    if (record === undefined || pr) records.set(set.exercise, set);
    return { ...set, pr };
  });
  return { sets, records };
}

/**
 * Next session's weight: if every set of the most recent session of this exercise reached
 * 8 reps, that session's top weight + 2.5 kg. `before` ignores that day and later ones.
 */
export function suggestion(allSets, exercise, { before = null } = {}) {
  const mine = allSets.filter((s) => s.exercise === exercise && (!before || s.day < before));
  if (!mine.length) return null;
  const day = mine.reduce((latest, s) => (s.day > latest ? s.day : latest), mine[0].day);
  const session = mine.filter((s) => s.day === day);
  if (!session.every((s) => s.reps >= REP_TARGET)) return null;
  return { day, weight: Math.max(...session.map((s) => Number(s.weight_kg))) + WEIGHT_STEP_KG };
}

/** What to put in the weight box: this day's last set, else the suggestion, else last time's top weight. */
export function startingWeight(allSets, exercise, day) {
  const today = allSets.filter((s) => s.exercise === exercise && s.day === day).sort(byTime);
  if (today.length) return Number(today[today.length - 1].weight_kg);
  const next = suggestion(allSets, exercise, { before: day });
  if (next) return next.weight;
  const earlier = allSets.filter((s) => s.exercise === exercise && s.day < day);
  if (!earlier.length) return null;
  const last = earlier.reduce((l, s) => (s.day > l ? s.day : l), earlier[0].day);
  return Math.max(...earlier.filter((s) => s.day === last).map((s) => Number(s.weight_kg)));
}

/** Monday-Sunday around `day`: sessions (days trained), total sets, records beaten. */
export function weekSummary(setsWithRecords, day) {
  const { from, to } = weekOf(day);
  const week = setsWithRecords.filter((s) => s.day >= from && s.day <= to);
  return {
    from,
    to,
    sessions: new Set(week.map((s) => s.day)).size,
    sets: week.length,
    prs: week.filter((s) => s.pr).length,
  };
}

/** One day's sets grouped by exercise, in the order the exercises were first done. */
export function groupByExercise(sets) {
  const groups = new Map();
  for (const s of [...sets].sort(byTime)) {
    if (!groups.has(s.exercise)) groups.set(s.exercise, []);
    groups.get(s.exercise).push(s);
  }
  return [...groups].map(([exercise, list]) => ({ exercise, sets: list }));
}
