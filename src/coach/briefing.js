// Coach Overview → Briefing (#332, owner: "a Jarvis type situation … a
// rundown of all clientele recent activity and what I have today").
//
// One pure function (no hooks, no JSX) that turns the data the console
// already has loaded into the briefing: what's on today, the last 24 hours,
// the inbox, this week so far and what needs the coach. Every figure comes
// from the clients' own logs through the same helpers the Overview already
// uses (trainingSummary, hasFoodLogged, the same "awaiting reply" gate), so
// the briefing never disagrees with the page under it. `todayKey` / `now`
// are given, never read from the device clock (#210). `script` is the
// spoken version — one sentence per line, read aloud by CoachBriefing.
import { hasFoodLogged } from "../lib/nutritionLog";
import { trainingSummary } from "./commandCentre";

export const BRIEFING_WINDOW_HOURS = 24;
export const BRIEFING_ATTENTION_SPOKEN = 6;

const firstName = (c) => (c?.name || "").trim().split(/\s+/)[0] || "Client";
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

// "Kate", "Kate and John", "Kate, John and Geoff".
export function joinNames(names) {
  if (names.length <= 1) return names[0] || "";
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

// First names, unless two clients share one — then their full names.
export function spokenNames(clients) {
  const counts = {};
  (clients || []).forEach((c) => {
    const f = firstName(c).toLowerCase();
    counts[f] = (counts[f] || 0) + 1;
  });
  return (c) => (counts[firstName(c).toLowerCase()] > 1 ? (c.name || "").trim() : firstName(c));
}

// One spoken line per Needs attention item, from the figures the Overview
// put on it (#332) — never a figure the alert doesn't carry.
export function attentionSentence(a, nameOf) {
  const n = nameOf(a.client);
  switch (a.kind) {
    case "nutrition":
      return a.days != null
        ? a.neverLogged
          ? `${n} hasn't logged any food since joining ${a.days} days ago. Worth a check-in.`
          : `${n} hasn't logged nutrition in ${a.days} days. Worth a check-in.`
        : `${n} has stopped logging nutrition. Worth a check-in.`;
    case "quiet":
      return a.days != null ? `${n} hasn't trained in ${a.days} days and has gone quiet. Worth a check-in.` : `${n} has gone quiet. Worth a check-in.`;
    case "missed":
      return `${n} missed ${a.label || "a session"}${a.daysAgo === 1 ? " yesterday" : a.daysAgo ? ` ${a.daysAgo} days ago` : ""}. Worth a follow-up.`;
    case "phase":
      return `${n}'s program phase ${/ended/i.test(a.title || "") ? "has ended" : "is ending soon"}. Set up their next one.`;
    case "mealPlan":
      return `${n}'s meal guide ${/ended/i.test(a.title || "") ? "has ended" : "is ending soon"}. Build their next one.`;
    case "insight":
      return a.delta != null && a.days != null ? `${n}'s bodyweight is ${a.delta > 0 ? "up" : "down"} ${Math.abs(a.delta)} kilos over ${a.days} days.` : `${n}'s bodyweight has changed. Worth a look.`;
    case "apex":
      return `APEX flagged ${n}: ${String(a.title || "worth a look").toLowerCase()}.`;
    default:
      return a.title ? `${n}: ${String(a.title).toLowerCase()}.` : null;
  }
}

function greetingFor(now) {
  const h = new Date(now).getHours();
  if (h < 12) return "Good morning";
  if (h < 18) return "Good afternoon";
  return "Good evening";
}

function longDate(todayKey) {
  const [y, m, d] = todayKey.split("-").map(Number);
  return new Date(y, m - 1, d, 12).toLocaleDateString("en-AU", { weekday: "long", day: "numeric", month: "long" });
}

function prCount(log) {
  return (log.entries || []).reduce((a, e) => a + (e.sets || []).filter((s) => s.isPR).length, 0);
}

// Same gate as the Overview tile, the roster pill and the nav dot: the last
// message is the client's and the coach hasn't opened the thread since.
export function awaitingReply(client, thread) {
  const last = (thread || [])[(thread || []).length - 1];
  return !!(last && last.from === "client" && last.date > (client.coachMessagesSeenAt || 0));
}

export function buildBriefing({ clients, db, todayKey, now, exercisesById, attention = [], coachName = "" }) {
  const active = clients || [];
  const since = now - BRIEFING_WINDOW_HOURS * 3600000;

  // ---- Today ---------------------------------------------------------------
  const sessions = [];
  let weekDone = 0;
  let weekSoFar = 0;
  const missed = [];
  active.forEach((c) => {
    const t = trainingSummary(
      c,
      {
        workoutLogs: db.workoutLogs?.[c.id],
        scheduledWorkouts: db.scheduledWorkouts?.[c.id],
        phases: db.clientPhases?.[c.id],
        exercisesById,
      },
      todayKey
    );
    if (t.today) sessions.push({ client: c, label: t.today.workout.label || "Session", done: t.today.done });
    // "x of y done" over what's been due so far this week (#270).
    weekSoFar += t.week.soFar;
    weekDone += Math.min(t.week.done, t.week.soFar);
    t.missed.forEach((w) => missed.push({ client: c, label: w?.label || "Session", date: w?.date }));
  });
  sessions.sort((a, b) => Number(a.done) - Number(b.done) || (a.client.name || "").localeCompare(b.client.name || ""));
  const sessionsDone = sessions.filter((s) => s.done).length;

  const foodLogged = [];
  const foodNotLogged = [];
  active.forEach((c) => {
    const day = (db.nutritionLogs?.[c.id] || []).find((n) => n.date === todayKey);
    (hasFoodLogged(day) ? foodLogged : foodNotLogged).push(c);
  });

  // ---- Inbox ---------------------------------------------------------------
  const messages = [];
  const checkins = [];
  active.forEach((c) => {
    const thread = db.messages?.[c.id] || [];
    if (awaitingReply(c, thread)) {
      const last = thread[thread.length - 1];
      messages.push({ client: c, text: last.text || (last.attachment ? "Sent an attachment" : ""), date: last.date });
    }
    ((db.formResponses || {})[c.id] || [])
      .filter((r) => r.read === false)
      .forEach((r) => {
        const form = (db.forms || []).find((f) => f.id === r.formId);
        checkins.push({ client: c, name: form?.name || "Check-in", date: r.date });
      });
  });
  messages.sort((a, b) => b.date - a.date);
  checkins.sort((a, b) => b.date - a.date);

  // ---- Last 24 hours -------------------------------------------------------
  const workouts = [];
  const cardio = [];
  const weighIns = [];
  active.forEach((c) => {
    (db.workoutLogs?.[c.id] || [])
      .filter((l) => l && l.date >= since && l.date <= now)
      .forEach((l) => {
        if (l.cardio) cardio.push({ client: c, label: l.cardio.activityLabel || "Cardio", minutes: l.cardio.durationMin || null, date: l.date });
        else workouts.push({ client: c, label: l.dayLabel || "Workout", prs: prCount(l), date: l.date, log: l });
      });
    const list = db.weighIns?.[c.id] || [];
    list.forEach((w, i) => {
      if (!(w && w.date >= since && w.date <= now)) return;
      const prev = i > 0 ? list[i - 1] : null;
      const change = prev && Number.isFinite(prev.weight) && Number.isFinite(w.weight) ? Math.round((w.weight - prev.weight) * 10) / 10 : null;
      weighIns.push({ client: c, weight: w.weight, change, date: w.date });
    });
  });
  workouts.sort((a, b) => b.date - a.date);
  cardio.sort((a, b) => b.date - a.date);
  weighIns.sort((a, b) => b.date - a.date);
  const prs = workouts.reduce((a, w) => a + w.prs, 0);
  const prClients = workouts.filter((w) => w.prs > 0);

  // ---- Spoken script -------------------------------------------------------
  // Owner (#332): no headcounts — name the people and what each one needs,
  // in the order the coach acts on it: today's sessions, who's waiting on
  // the coach, who's worth a check-in, then the wins.
  const nameOf = spokenNames(active);
  const script = [];
  script.push(`${greetingFor(now)}${coachName ? `, ${coachName}` : ""}. Here's your day.`);

  const done = sessions.filter((x) => x.done);
  const due = sessions.filter((x) => !x.done);
  if (done.length === 1) script.push(`${nameOf(done[0].client)} has completed ${done[0].label}.`);
  else if (done.length > 1) script.push(`${joinNames(done.map((x) => nameOf(x.client)))} have completed their sessions.`);
  if (due.length === 1) script.push(`${nameOf(due[0].client)} is yet to complete ${due[0].label}.`);
  else if (due.length > 1) script.push(`${joinNames(due.map((x) => nameOf(x.client)))} are yet to complete their sessions.`);
  if (sessions.length === 0) script.push("No sessions are scheduled today.");

  const waiting = [...new Set(messages.map((m) => nameOf(m.client)))];
  if (waiting.length === 1) script.push(`${waiting[0]} messaged you and is waiting on a reply.`);
  else if (waiting.length > 1) script.push(`${joinNames(waiting)} are waiting on a reply.`);
  const checkinNames = [...new Set(checkins.map((c) => nameOf(c.client)))];
  if (checkinNames.length === 1) script.push(`${checkinNames[0]} sent in a check-in to review.`);
  else if (checkinNames.length > 1) script.push(`Check-ins from ${joinNames(checkinNames)} are ready to review.`);

  const attentionLines = attention.map((a) => attentionSentence(a, nameOf)).filter(Boolean);
  attentionLines.slice(0, BRIEFING_ATTENTION_SPOKEN).forEach((line) => script.push(line));
  if (attentionLines.length > BRIEFING_ATTENTION_SPOKEN) script.push(`${attentionLines.length - BRIEFING_ATTENTION_SPOKEN} more on screen.`);

  workouts.filter((w) => w.prs > 0).forEach((w) => script.push(`${nameOf(w.client)} set ${plural(w.prs, "new personal best")} in ${w.label}.`));
  weighIns.forEach((w) => {
    if (w.change) script.push(`${nameOf(w.client)} weighed in at ${w.weight} kilos, ${w.change > 0 ? "up" : "down"} ${Math.abs(w.change)}.`);
    else script.push(`${nameOf(w.client)} weighed in at ${w.weight} kilos.`);
  });

  script.push(script.length === 1 || (sessions.length === 0 && script.length === 2) ? "All quiet. Nothing needs you right now." : "That's everything.");

  return {
    dateLabel: longDate(todayKey),
    clientCount: active.length,
    today: { sessions, sessionsDone, foodLogged, foodNotLogged },
    inbox: { messages, checkins },
    last24: { workouts, cardio, weighIns, prs },
    week: { done: weekDone, soFar: weekSoFar, missed },
    attention,
    script,
  };
}
