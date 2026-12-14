


/* ============================================================================
   SELECTORS
============================================================================ */

// Normalizes a master program template to its current {phases:[{id, name,
// durationWeeks, days}]} shape — whether it was saved that way already, or
// (for a coach account whose programs collection was seeded/created before
// phases existed) still carries the older {weeks:[{id, label, days}]}
// shape. Reading through this instead of `program.phases` directly means an
// existing coach's programs keep working with no migration step; any save
// from the Program Templates editor writes the current shape, which
// upgrades the doc in place.
export function programPhases(program) {
  if (!program) return [];
  if (program.phases) return program.phases;
  return (program.weeks || []).map((w) => ({ id: w.id, name: w.label, durationWeeks: 1, days: w.days || [] }));
}

export function estimate1RM(weight, reps) {
  if (!weight || !reps) return 0;
  return Math.round(weight * (1 + reps / 30) * 10) / 10;
}

// Every set from the most recent logged session for this exercise, in order —
// used to show "12 x 22.5 kg" per set row, not just the single last value.
export function getPreviousSets(logs, exerciseId) {
  for (const log of logs || []) {
    const entry = log.entries.find((e) => e.exerciseId === exerciseId);
    if (entry && entry.sets.length) return entry.sets;
  }
  return [];
}

// True all-time best for this exercise, across every session ever logged —
// used to flag a set as a PR against your actual best, not just whatever
// you happened to do last session (which would let a set "PR" simply by
// beating a weaker previous session, even if it's below what you already
// hit weeks ago). bestScore/bestSet track the best e1RM (or rep count for
// bodyweight moves); maxWeight is tracked separately since the single
// highest-e1RM set isn't necessarily the single heaviest weight ever used.
export function getBestEverStats(logs, exerciseId) {
  let bestScore = 0;
  let bestSet = null;
  let maxWeight = 0;
  (logs || []).forEach((log) => {
    const entry = log.entries?.find((e) => e.exerciseId === exerciseId);
    if (!entry) return;
    entry.sets.forEach((s) => {
      if (!s.reps) return;
      const score = s.weight > 0 ? estimate1RM(s.weight, s.reps) : s.reps;
      if (score > bestScore) {
        bestScore = score;
        bestSet = s;
      }
      if (s.weight > maxWeight) maxWeight = s.weight;
    });
  });
  return { bestScore, bestSet, maxWeight };
}
