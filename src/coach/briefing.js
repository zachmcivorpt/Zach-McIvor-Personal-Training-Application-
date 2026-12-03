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
export const BRIEFING_ATTENTION_SPOKEN = 3;

const firstName = (c) => (c?.name || "").trim().split(/\s+/)[0] || "Client";
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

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
  const script = [];
  script.push(`${greetingFor(now)}${coachName ? `, ${coachName}` : ""}. Here's your briefing for ${longDate(todayKey)}.`);
  script.push(`You have ${plural(active.length, "active client")}.`);

  if (sessions.length === 0) script.push("No training sessions are scheduled today.");
  else script.push(`Today, ${plural(sessions.length, "session is", "sessions are")} scheduled. ${sessionsDone === 0 ? "None done yet." : `${sessionsDone} done so far.`}`);

  if (active.length > 0) script.push(`${foodLogged.length} of ${active.length} ${active.length === 1 ? "client has" : "clients have"} logged food today.`);

  const recent = [];
  if (workouts.length) recent.push(plural(workouts.length, "workout") + " completed");
  if (prs) recent.push(plural(prs, "new personal best"));
  if (cardio.length) recent.push(plural(cardio.length, "cardio session"));
  if (weighIns.length) recent.push(plural(weighIns.length, "weigh-in"));
  if (recent.length === 0) script.push("The last 24 hours have been quiet: nothing logged.");
  else script.push(`In the last 24 hours: ${recent.length > 1 ? `${recent.slice(0, -1).join(", ")} and ${recent[recent.length - 1]}` : recent[0]}.`);
  if (prClients.length) {
    const names = [...new Set(prClients.map((w) => firstName(w.client)))];
    script.push(`Personal bests from ${names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}` : names[0]}.`);
  }

  if (messages.length === 0 && checkins.length === 0) script.push("Your inbox is clear.");
  else {
    const parts = [];
    if (messages.length) parts.push(`${plural(messages.length, "message")} waiting for a reply`);
    if (checkins.length) parts.push(`${plural(checkins.length, "check-in")} to review`);
    script.push(`You have ${parts.join(" and ")}.`);
  }

  if (weekSoFar > 0) script.push(`This week, ${weekDone} of ${weekSoFar} sessions due so far are done${missed.length ? `, with ${plural(missed.length, "missed session")}` : ""}.`);

  if (attention.length === 0) script.push("Nothing needs your attention right now.");
  else {
    const spoken = attention.slice(0, BRIEFING_ATTENTION_SPOKEN).map((a) => `${firstName(a.client)}, ${String(a.title || "").toLowerCase()}`);
    const more = attention.length - spoken.length;
    script.push(`Needs your attention: ${spoken.join("; ")}${more > 0 ? `; and ${more} more` : ""}.`);
  }
  script.push("That's everything.");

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
