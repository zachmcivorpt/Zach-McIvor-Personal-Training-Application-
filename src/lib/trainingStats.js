// Real, computed training stats — everything here is derived from the
// client's own logged workouts (and weigh-ins), never illustrative/demo
// data. Replaces the old mock wearable-style metrics.

import { localDateKey } from "./dateKey";

const DAY_MS = 86400000;

// Shared by any "current vs previous period" tile (Performance Timeline
// cards, etc.) so every trend arrow in the app agrees on what counts as up,
// down, or not enough data to say.
export function trendDirection(current, previous) {
  if (current == null || previous == null) return null;
  if (current > previous) return "up";
  if (current < previous) return "down";
  return null;
}

export function epley1RM(weight, reps) {
  if (!weight || !reps) return 0;
  return Math.round(weight * (1 + reps / 30) * 10) / 10;
}

function isoWeekKey(ts) {
  const d = new Date(ts);
  d.setHours(0, 0, 0, 0);
  const day = (d.getDay() + 6) % 7; // 0 = Monday
  d.setDate(d.getDate() - day);
  return localDateKey(d);
}

function fmtDate(ts) {
  return new Date(ts).toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

// Total volume (kg lifted) per week, most recent `weeks` weeks that have data.
export function computeWeeklyVolume(logs, weeks = 8) {
  const buckets = {};
  logs.forEach((log) => {
    const key = isoWeekKey(log.date);
    const vol = log.entries.reduce((a, e) => a + e.sets.reduce((b, s) => b + (s.weight || 0) * (s.reps || 0), 0), 0);
    buckets[key] = (buckets[key] || 0) + vol;
  });
  const keys = Object.keys(buckets).sort().slice(-weeks);
  return keys.map((k) => ({ week: fmtDate(k), volume: Math.round(buckets[k]) }));
}

// Cumulative workout count per week — a real "training consistency over time" line.
export function computeWorkoutsSeries(logs, weeks = 12) {
  const buckets = {};
  logs.forEach((l) => {
    const k = isoWeekKey(l.date);
    buckets[k] = (buckets[k] || 0) + 1;
  });
  const keys = Object.keys(buckets).sort();
  const recent = keys.slice(-weeks);
  let cum = keys.slice(0, keys.length - recent.length).reduce((a, k) => a + buckets[k], 0);
  return recent.map((k) => {
    cum += buckets[k];
    return { date: fmtDate(k), value: cum };
  });
}

// e1RM progression for one exercise — one point per session it was logged,
// using the best set of that session.
export function computeE1RMHistory(logs, exerciseId) {
  const sorted = [...logs].sort((a, b) => a.date - b.date);
  const points = [];
  sorted.forEach((log) => {
    const entry = log.entries.find((e) => e.exerciseId === exerciseId);
    if (!entry || !entry.sets.length) return;
    let best = 0;
    entry.sets.forEach((s) => {
      const e1 = epley1RM(s.weight, s.reps);
      if (e1 > best) best = e1;
    });
    if (best > 0) points.push({ date: fmtDate(log.date), value: best });
  });
  return points;
}

// Exact-name matching only — deliberately not a loose .includes() check.
// A substring match ("bench press") used to also catch "Incline Bench
// Press", "Close-Grip Bench Press", etc., silently overwriting the flat
// barbell lift's personal best with an unrelated variant's numbers. Each
// key lift now only updates from the specific exercise name(s) listed.
const KEY_LIFTS = [
  { label: "Bench Press", names: ["bench press", "barbell bench press"] },
  { label: "Barbell Back Squat", names: ["barbell back squat", "back squat", "squat"] },
  { label: "Deadlift", names: ["deadlift", "conventional deadlift", "barbell deadlift"] },
  {
    label: "Pull-ups",
    names: [
      "pull-up",
      "pull up",
      "pullup",
      "pull-ups",
      "pull ups",
      "pullups",
      "weighted pull-up",
      "weighted pull up",
      "weighted pull-ups",
      "weighted pull ups",
      "banded pull-up",
      "banded pull up",
      "assisted pull-up",
      "assisted pull up",
    ],
  },
  { label: "Overhead Press", names: ["overhead press", "barbell overhead press", "military press"] },
  {
    label: "Dumbbell Shoulder Press",
    names: ["dumbbell shoulder press", "seated dumbbell shoulder press", "standing dumbbell shoulder press", "db shoulder press"],
  },
  { label: "Hip Thrust", names: ["hip thrust", "barbell hip thrust", "banded hip thrust", "hip thrusts"] },
].map((lift) => ({ ...lift, match: (n) => lift.names.includes(n) }));

// The three big compound lifts always show on the Strength Personal Bests
// card, even with nothing logged yet — a coach/client both expect to see
// these tracked from day one, updating in place the moment a set is
// logged, rather than the card looking empty until then.
const ALWAYS_SHOW_LIFTS = new Set(["Barbell Back Squat", "Deadlift", "Bench Press"]);

// Best-ever set for a curated list of "main lift" exercises — only lifts
// the client has actually logged show up, plus the always-shown ones.
// `alwaysShow` lets a caller (Train Solo) list extra lifts to show from day
// one; everyone else gets the default three.
export function computePersonalBests(logs, exercisesById, { alwaysShow = ALWAYS_SHOW_LIFTS } = {}) {
  const best = {};
  logs.forEach((log) => {
    log.entries.forEach((entry) => {
      const ex = exercisesById[entry.exerciseId];
      if (!ex) return;
      const nameLower = ex.name.toLowerCase();
      const lift = KEY_LIFTS.find((k) => k.match(nameLower));
      if (!lift) return;
      entry.sets.forEach((s) => {
        if (!s.reps) return;
        const score = s.weight > 0 ? epley1RM(s.weight, s.reps) : s.reps;
        const cur = best[lift.label];
        if (!cur || score > cur.score) best[lift.label] = { weight: s.weight, reps: s.reps, score };
      });
    });
  });
  return KEY_LIFTS.map((k) => {
    const b = best[k.label];
    if (!b) return alwaysShow.has(k.label) ? { name: k.label, value: null } : null;
    return { name: k.label, value: b.weight > 0 ? `${b.weight} kg × ${b.reps}` : `${b.reps} Repetitions` };
  }).filter(Boolean);
}

// `endOffset` shifts the whole window back in time (0 = ending now) so the
// same function can score both a current window and the equal-length one
// right before it, for trend comparisons.
export function computePRsInLastNDays(logs, days = 30, endOffset = 0) {
  const end = Date.now() - endOffset * DAY_MS;
  const start = end - days * DAY_MS;
  let count = 0;
  logs.forEach((l) => {
    if (l.date < start || l.date >= end) return;
    l.entries.forEach((e) => e.sets.forEach((s) => s.isPR && count++));
  });
  return count;
}

// Like computeWeeklySessionCompletion/computeMonthlyConsistency but for a
// rolling N-day window ending `endOffset` days ago (0 = ending today)
// rather than the current calendar week/month — lets a "Last N Days" card
// (e.g. Performance Timeline) show a completion rate that actually matches
// its own window, and lets the prior window get scored the same way for a
// trend arrow.
export function computeRollingSessionCompletion(scheduledWorkouts, logs, days, endOffset = 0) {
  const end = Date.now() - endOffset * DAY_MS;
  const start = end - days * DAY_MS;
  const inWindow = (scheduledWorkouts || []).filter((w) => {
    const ts = new Date(w.date + "T00:00:00").getTime();
    return ts >= start && ts < end;
  });
  if (inWindow.length === 0) return { completed: 0, expected: 0, pct: null };
  const loggedDates = new Set((logs || []).map((l) => localDateKey(l.date)));
  const completed = inWindow.filter((w) => loggedDates.has(w.date)).length;
  return { completed, expected: inWindow.length, pct: Math.round((completed / inWindow.length) * 100) };
}

// A single 30(ish)-day snapshot: session frequency, PRs, strength trend
// (average e1RM % change across whichever key lifts were actually logged
// both in this window and the equal-length window right before it),
// bodyweight change, and rolling session-completion consistency. Any figure
// without enough data to be meaningful comes back null rather than a
// misleading zero. `scheduledWorkouts` is optional — omit it and
// consistencyPct/consistencyPrevPct just come back null, same as any other
// under-supplied metric here.
export function computePerformanceTimeline(logs, weighIns, exercisesById, days = 30, scheduledWorkouts = []) {
  const cutoff = Date.now() - days * DAY_MS;
  // "before" is bounded to the SAME-length window immediately preceding
  // this one (day 60-31 ago, for a 30-day timeline), not the client's
  // all-time best before the cutoff. Comparing against an all-time PR set
  // months or years ago meant an advancing lifter could show as flat or
  // even negative simply for not re-breaking an old record within this one
  // window — the period-over-period comparison actually reflects recent
  // trend, matching what "Last 30 Days" on the card implies.
  const priorWindowStart = cutoff - days * DAY_MS;
  const sessionsCount = logs.filter((l) => l.date >= cutoff).length;
  const sessionsPerWeek = Math.round((sessionsCount / (days / 7)) * 10) / 10;
  const prCount = computePRsInLastNDays(logs, days);
  const prCountPrev = computePRsInLastNDays(logs, days, days);

  const exList = Object.values(exercisesById || {});
  const liftDeltas = [];
  KEY_LIFTS.forEach((lift) => {
    const ex = exList.find((e) => lift.match(e.name.toLowerCase()));
    if (!ex) return;
    let before = 0;
    let within = 0;
    logs.forEach((log) => {
      const entry = log.entries.find((e) => e.exerciseId === ex.id);
      if (!entry) return;
      entry.sets.forEach((s) => {
        const e1 = epley1RM(s.weight, s.reps);
        if (e1 <= 0) return;
        if (log.date >= priorWindowStart && log.date < cutoff) {
          if (e1 > before) before = e1;
        } else if (log.date >= cutoff && e1 > within) {
          within = e1;
        }
      });
    });
    if (before > 0 && within > 0) liftDeltas.push(((within - before) / before) * 100);
  });
  const strengthChangePct = liftDeltas.length
    ? Math.round((liftDeltas.reduce((a, b) => a + b, 0) / liftDeltas.length) * 10) / 10
    : null;

  const sortedWeighIns = [...(weighIns || [])].sort((a, b) => a.date - b.date);
  const beforeWindow = sortedWeighIns.filter((w) => w.date < cutoff);
  const withinOrAfter = sortedWeighIns.filter((w) => w.date >= cutoff);
  const bodyweightChange =
    beforeWindow.length && withinOrAfter.length
      ? Math.round((withinOrAfter[withinOrAfter.length - 1].weight - beforeWindow[beforeWindow.length - 1].weight) * 10) / 10
      : null;

  const consistency = computeRollingSessionCompletion(scheduledWorkouts, logs, days);
  const consistencyPrev = computeRollingSessionCompletion(scheduledWorkouts, logs, days, days);

  return {
    days,
    sessionsCount,
    sessionsPerWeek,
    prCount,
    prCountPrev,
    strengthChangePct,
    bodyweightChange,
    consistencyPct: consistency.pct,
    consistencyCompleted: consistency.completed,
    consistencyExpected: consistency.expected,
    consistencyPrevPct: consistencyPrev.pct,
  };
}

// The weigh-in logged closest to a given timestamp — within 3 days either
// way, so a progress photo from long before any weigh-in existed doesn't
// get paired with a wildly unrelated number. Used to caption a progress
// photo with "what did they weigh around this time."
export function closestWeighIn(weighIns, ts, maxDays = 3) {
  if (!weighIns || weighIns.length === 0) return null;
  let best = null;
  let bestDiff = Infinity;
  weighIns.forEach((w) => {
    const diff = Math.abs(w.date - ts);
    if (diff < bestDiff) {
      bestDiff = diff;
      best = w;
    }
  });
  if (bestDiff > maxDays * 86400000) return null;
  return best;
}

// Kg lifted so far this calendar month — sits on the Performance Timeline
// alongside Strength/Bodyweight/PRs so training volume gets equal billing
// without needing to dig into the full Weekly Training Volume chart.
// `monthOffset` steps back whole calendar months (0 = this month, 1 = last
// month, ...) so the previous month can be scored the same way for a trend
// arrow next to "this month"'s figure.
export function computeMonthlyVolume(logs, monthOffset = 0) {
  const now = new Date();
  const target = new Date(now.getFullYear(), now.getMonth() - monthOffset, 1);
  const total = (logs || [])
    .filter((l) => {
      const d = new Date(l.date);
      return d.getFullYear() === target.getFullYear() && d.getMonth() === target.getMonth();
    })
    .reduce(
      (a, log) => a + (log.entries || []).reduce((b, e) => b + (e.sets || []).reduce((c, s) => c + (s.weight || 0) * (s.reps || 0), 0), 0),
      0
    );
  return Math.round(total);
}

// Consecutive weeks (most recent first) with at least one logged workout.
// A week that's still in progress (this week) doesn't break the streak if
// it simply has no logs yet.
export function computeWeeklyStreak(logs) {
  if (!logs.length) return 0;
  const weeksWithLogs = new Set(logs.map((l) => isoWeekKey(l.date)));
  let cursor = Date.now();
  let key = isoWeekKey(cursor);
  if (!weeksWithLogs.has(key)) {
    cursor -= 7 * DAY_MS;
    key = isoWeekKey(cursor);
  }
  let streak = 0;
  while (weeksWithLogs.has(key)) {
    streak++;
    cursor -= 7 * DAY_MS;
    key = isoWeekKey(cursor);
  }
  return streak;
}


// Round-number lift milestones (kg) — the highest one actually crossed
// shows up as a badge, not every threshold passed along the way.
const LIFT_WEIGHT_MILESTONES = [60, 100, 140, 180, 220];
// Same idea for cumulative weight lost since the client's first weigh-in.
const WEIGHT_LOSS_MILESTONES = [5, 10, 15, 20, 25, 30];

// Milestone badges — only ones actually earned show up. `weighIns` and
// `exercisesById` are optional so existing callers passing just `logs`
// keep working; without them, only the workout-count/PR/streak badges
// (which need no other data) are computed.
export function computeAchievements(logs, weighIns, exercisesById) {
  const badges = [];
  const total = logs.length;
  const milestone = [100, 50, 25, 10, 5, 1].find((m) => total >= m);
  if (milestone) badges.push({ id: `w${milestone}`, icon: "🏆", label: `${milestone}+ workouts completed` });

  const anyPR = logs.some((l) => (l.entries || []).some((e) => (e.sets || []).some((s) => s.isPR)));
  if (anyPR) badges.push({ id: "first-pr", icon: "🎯", label: "First PR logged" });

  const prsThisWeek = computePRsInLastNDays(logs, 7);
  if (prsThisWeek > 0) badges.push({ id: "pr-week", icon: "💪", label: "New PR this week" });

  const streak = computeWeeklyStreak(logs);
  if (streak >= 2) badges.push({ id: `streak${streak}`, icon: "🔥", label: `${streak}-week training streak` });

  if (exercisesById) {
    const exList = Object.values(exercisesById);
    KEY_LIFTS.forEach((lift) => {
      const ex = exList.find((e) => lift.match(e.name.toLowerCase()));
      if (!ex) return;
      let heaviest = 0;
      logs.forEach((log) => {
        const entry = (log.entries || []).find((e) => e.exerciseId === ex.id);
        (entry?.sets || []).forEach((s) => {
          if (s.weight > heaviest) heaviest = s.weight;
        });
      });
      const hit = [...LIFT_WEIGHT_MILESTONES].reverse().find((m) => heaviest >= m);
      if (hit) badges.push({ id: `lift-${lift.label}-${hit}`, icon: "🏋️", label: `${hit}kg ${lift.label}` });
    });
  }

  if (weighIns && weighIns.length >= 2) {
    const sorted = [...weighIns].sort((a, b) => a.date - b.date);
    const lost = sorted[0].weight - sorted[sorted.length - 1].weight;
    const hit = [...WEIGHT_LOSS_MILESTONES].reverse().find((m) => lost >= m);
    if (hit) badges.push({ id: `weightloss-${hit}`, icon: "📉", label: `${hit}kg lost` });
  }

  return badges;
}
