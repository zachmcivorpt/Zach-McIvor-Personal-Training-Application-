// Cloud Functions — requires Firebase's paid Blaze plan, which this project
// is actually on (see .github/workflows/deploy-functions.yml, which
// auto-deploys this whole file to Firebase on every push to main that
// touches functions/**). Push notifications and the client-activation data
// migration used to live here as Firestore triggers (onNewMessage,
// onNewGroupMessage, onMealPlanChanged, onClientPhaseChanged, onNewCheckIn,
// onClientActivated) but were migrated to api/notify.js,
// api/client-activated.js, and api-lib/ — Vercel serverless functions
// (already hosting this app, free tier included) called directly from the
// client right after the write that used to trigger the Cloud Function
// equivalent. Those six triggers stayed in this file, un-deleted, for
// months after that migration while this file kept being redeployed for
// unrelated changes (AI features, WHOOP, etc.) — so every message, group
// message, meal plan update, phase update, and check-in sent TWO push
// notifications (one from here, one from /api/notify.js), and every client
// activation ran its id-migration logic twice. See PUSH_NOTIFICATIONS_SETUP.txt
// for the full picture of which path is actually live — this file no
// longer has any Firestore triggers at all; everything below is either an
// onCall function or an onSchedule job with no /api equivalent.
//
// Everything else in this app runs entirely client-side against
// Firestore; Cloud Functions / its Vercel equivalent is the deliberate,
// minimal exception, for whichever pieces genuinely need a privileged
// Admin SDK call the browser can never be trusted to make itself.

const { onSchedule } = require("firebase-functions/v2/scheduler");
const { onCall, onRequest, HttpsError } = require("firebase-functions/v2/https");
const { initializeApp } = require("firebase-admin/app");
const { getFirestore } = require("firebase-admin/firestore");
const { getMessaging } = require("firebase-admin/messaging");
const { getAuth } = require("firebase-admin/auth");
const { getStorage } = require("firebase-admin/storage");
const { buildSuggestions } = require("./nutritionContents");
const { optimizeLoginVideo, storagePathFromUrl } = require("./videoOptimize");
const { sendWelcomeEmail, smtpConfigured } = require("./soloWelcomeEmail");
const { mealPlanReminder } = require("./mealPlanEnd");
const os = require("os");
const path = require("path");
const fs = require("fs/promises");
const crypto = require("crypto");

initializeApp();
const db = getFirestore();
const messaging = getMessaging();
const adminAuth = getAuth();
const storageBucket = getStorage().bucket();

// Sends to every device token stored on a user's profile doc, then prunes
// any token Firebase reports as dead (uninstalled app, revoked
// permission, expired registration) so the array doesn't grow forever.
// `prefKey`, when given, is checked against that user's own
// notificationPrefs — false explicitly opts out of that one notification
// type; anything else (including the field never having been set at all,
// for a coach account that predates this setting) defaults to on.
async function notifyUser(uid, { title, body }, prefKey) {
  const userRef = db.collection("users").doc(uid);
  const snap = await userRef.get();
  if (prefKey && snap.data()?.notificationPrefs?.[prefKey] === false) return;
  const tokens = snap.data()?.fcmTokens || [];
  if (tokens.length === 0) return;

  const res = await messaging.sendEachForMulticast({
    tokens,
    notification: { title, body },
    webpush: { fcmOptions: { link: "/" } },
  });

  const deadTokens = [];
  res.responses.forEach((r, i) => {
    if (!r.success) deadTokens.push(tokens[i]);
  });
  if (deadTokens.length > 0) {
    await userRef.update({
      fcmTokens: tokens.filter((t) => !deadTokens.includes(t)),
    });
  }
}

// Every per-client collection keyed by a `clientId` field (see
// AppContext.jsx's per-client Firestore listeners for the same list).
const { isArchiveExpired, deleteNowRefusal } = require("./clientArchive");
const CLIENT_ID_COLLECTIONS = [
  "workoutLogs", "messages", "workoutComments", "progressPhotos", "savedMeals",
  "habits", "clientPhases", "formSchedules", "formResponses", "weighIns",
  "scheduledWorkouts", "bodyStatsSchedules", "nutritionLogs", "bodyMetrics",
  "notifications", "clientNotes", "videoFeedback",
];

// Same "already done it" window the client app itself uses (CheckInsScreen's
// isCheckInDue) — a check-in stays satisfied for 7 days after it's filled
// out, so this only reminds someone who's genuinely about to miss one.
const CHECK_IN_PERIOD_MS = 7 * 24 * 60 * 60 * 1000;
const WEEKDAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

// Runs once a day at 9am Sydney time (this coach's own timezone — the
// functions themselves are deployed to australia-southeast2). Firestore's
// "dayOfWeek" on a form schedule (0=Sun..6=Sat, matching JS's own
// Date#getDay()) is a fixed weekday each week; "24 hours before" that day
// means firing on the day before it, so this checks whichever schedules
// are due tomorrow.
// Cloud Scheduler doesn't support every Cloud Functions region (notably not
// australia-southeast2, unlike the other two functions here) — left at the
// default us-central1 since this is a once-a-day background job with no
// latency requirement, so the region genuinely doesn't matter for it.
exports.checkInReminders = onSchedule(
  { schedule: "0 9 * * *", timeZone: "Australia/Sydney" },
  async () => {
    const todayName = new Intl.DateTimeFormat("en-AU", { timeZone: "Australia/Sydney", weekday: "short" }).format(new Date());
    const tomorrowDow = (WEEKDAY_NAMES.indexOf(todayName) + 1) % 7;

    // Filtering "active" in JS rather than a second .where(...) avoids
    // needing a composite index for a query that only runs once a day.
    const schedulesSnap = await db.collection("formSchedules").where("dayOfWeek", "==", tomorrowDow).get();
    const dueTomorrow = schedulesSnap.docs.map((d) => d.data()).filter((s) => s.active);
    if (dueTomorrow.length === 0) return;

    const formNames = new Map();
    for (const schedule of dueTomorrow) {
      const responsesSnap = await db.collection("formResponses").where("scheduleId", "==", schedule.id).get();
      let lastDate = 0;
      responsesSnap.forEach((d) => {
        const t = d.data().date;
        if (t > lastDate) lastDate = t;
      });
      if (lastDate && Date.now() - lastDate < CHECK_IN_PERIOD_MS) continue; // already done recently — skip

      if (!formNames.has(schedule.formId)) {
        const formSnap = await db.collection("forms").doc(schedule.formId).get();
        formNames.set(schedule.formId, formSnap.exists ? formSnap.data().name : null);
      }
      const formName = formNames.get(schedule.formId) || "check-in";

      await notifyUser(schedule.clientId, {
        title: "Check-in due tomorrow",
        body: `Your "${formName}" is due tomorrow — fill it out when you get a chance.`,
      });
    }
  }
);

// ---------------------------------------------------------------------
// Train Solo: the Sunday performance review (#236, was the Monday check-in
// reminder). Every Sunday 6pm Sydney, each Solo customer with a registered
// device (soloUsers/{uid}.fcmTokens — saved by src/lib/push.js /
// nativeBridge.js) gets ONE push: their week's real sessions and PRs and
// that the review is ready. The review (/solo/week) is worked out in the app
// from their logs. Opting out
// (Profile → Sunday review) sets notificationPrefs.weeklyCheckIn = false.
// Solo tokens never live on Coaching's users/ docs, so this can't reach a
// Coaching client.
exports.soloWeeklyCheckInReminder = onSchedule(
  { schedule: "0 18 * * 0", timeZone: "Australia/Sydney" },
  async () => {
    const { weekStats, reviewPushText } = require("./soloWeeklyReview");
    const usersSnap = await db.collection("soloUsers").get();
    for (const userDoc of usersSnap.docs) {
      const data = userDoc.data() || {};
      const tokens = data.fcmTokens || [];
      if (tokens.length === 0 || data.notificationPrefs?.weeklyCheckIn === false) continue;
      try {
        const logsSnap = await db.collection("soloWorkoutLogs").where("soloUserId", "==", userDoc.id).get();
        const stats = weekStats(logsSnap.docs.map((d) => d.data()), data.tz, Date.now());
        const firstName = String(data.name || "").trim().split(/\s+/)[0] || "";
        const res = await messaging.sendEachForMulticast({
          tokens,
          notification: reviewPushText({ ...stats, firstName }),
          // Opens the weekly review (#141/#236).
          webpush: { fcmOptions: { link: "/solo/week" } },
        });
        const deadTokens = tokens.filter((_, i) => !res.responses[i].success);
        if (deadTokens.length > 0) {
          await userDoc.ref.update({ fcmTokens: tokens.filter((t) => !deadTokens.includes(t)) });
        }
      } catch (err) {
        // One bad account shouldn't stop everyone else's reminder.
        console.error("soloWeeklyCheckInReminder failed for", userDoc.id, err);
      }
    }
  }
);

// Train Solo comeback (#244, functions/soloComeback.js): daily at 5pm
// Sydney, one push per quiet gap (4–30 days) offering a short session.
exports.soloComebackNudge = onSchedule({ schedule: "0 17 * * *", timeZone: "Australia/Sydney" }, async () => {
  const { sendComebackPushes } = require("./soloComeback");
  await sendComebackPushes(db, messaging);
});

// Train Solo training reminder (#245, functions/soloTrainingReminder.js):
// hourly; one push at the member's own training time on training days,
// only if they haven't trained yet.
exports.soloTrainingReminder = onSchedule({ schedule: "0 * * * *", timeZone: "UTC" }, async () => {
  const { sendTrainingReminders } = require("./soloTrainingReminder");
  await sendTrainingReminders(db, messaging);
});

// Coached clients' weekly review (#240): Sunday 6pm Sydney, one push to
// each active client that their review is ready, with the week's real
// sessions and PRs. The review itself is worked out in the app from their
// logs (src/lib/weeklyReview.js) and opens by itself on their next open.
// Switch: notificationPrefs.weeklyReview.
exports.clientWeeklyReview = onSchedule(
  { schedule: "0 18 * * 0", timeZone: "Australia/Sydney" },
  async () => {
    const { weekStats, reviewPushText } = require("./soloWeeklyReview");
    const usersSnap = await db.collection("users").where("role", "==", "client").get();
    for (const userDoc of usersSnap.docs) {
      const user = userDoc.data() || {};
      if (user.status !== "active" || user.accessPaused) continue;
      if (!(user.fcmTokens || []).length) continue;
      try {
        const logsSnap = await db.collection("workoutLogs").where("clientId", "==", userDoc.id).get();
        const stats = weekStats(logsSnap.docs.map((d) => d.data()), user.tz, Date.now());
        const firstName = String(user.name || "").trim().split(/\s+/)[0] || "";
        await notifyUser(userDoc.id, reviewPushText({ ...stats, firstName }), "weeklyReview");
      } catch (err) {
        console.error("clientWeeklyReview failed for", userDoc.id, err);
      }
    }
  }
);

// ---------------------------------------------------------------------
// Inactivity-triggered "Reignition Workout" WOD — a client who's gone 5
// days without logging a workout gets a ready-to-go full-body session
// auto-dropped onto today's calendar (no message or push since #311, owner), pulled only from
// exercises already in their own assigned program (never invented), so
// getting back in doesn't require them (or their coach) to do anything
// first. Same split this app already uses everywhere else: a
// deterministic rule decides WHETHER this fires and WHAT exercises go in
// it (real data only); the LLM, when configured, is only ever asked to
// phrase a one-line blurb for it — see callClaude below.
// ---------------------------------------------------------------------
const INACTIVITY_DAYS = 5; // #311 (owner): after 5 days with no training
// Once nudged, leave it alone for a while rather than re-generating (and
// re-notifying about) a new WOD every single day a client stays away —
// one nudge, then let the existing one sit on their calendar.
const INACTIVITY_COOLDOWN_MS = 5 * 24 * 60 * 60 * 1000;
// Two main lifts per session, so a client with e.g. a Push/Pull/Legs
// split gets a genuine taste of each day rather than a generic mix —
// capped overall so the reset day stays short and approachable rather
// than growing with however many sessions are in the program.
const EXERCISES_PER_SESSION = 2;
const MAX_WOD_EXERCISES = 6;

// Mirrors getCurrentPhase() in src/lib/AppContext.jsx exactly (duplicated
// rather than imported — functions/ is a separate CommonJS package with
// no build step pulling in the web app's ES modules, same reasoning as
// CONTEXT_CATEGORIES above): the phase whose date range contains today,
// else the most recently finished one, else the next upcoming one.
function pickCurrentPhase(phases, todayKey) {
  if (!phases || phases.length === 0) return null;
  const sorted = [...phases].sort((a, b) => a.startDate.localeCompare(b.startDate));
  const active = sorted.find((p) => p.startDate <= todayKey && (!p.endDate || p.endDate >= todayKey));
  if (active) return active;
  const past = sorted.filter((p) => p.endDate && p.endDate < todayKey);
  if (past.length) return past[past.length - 1];
  const upcoming = sorted.find((p) => p.startDate > todayKey);
  if (upcoming) return upcoming;
  return sorted[sorted.length - 1] || null;
}

// Used to prefer an actual main/compound lift over an accessory within
// the same session (e.g. Bench Press over Cable Fly on the same Push day)
// when picking that session's top EXERCISES_PER_SESSION exercises.
const COMPOUND_KEYWORDS = [
  "squat", "deadlift", "bench press", "overhead press", "shoulder press",
  "row", "pull up", "pull-up", "chin up", "chin-up", "press",
];
function isCompoundName(name) {
  const n = (name || "").toLowerCase();
  return COMPOUND_KEYWORDS.some((k) => n.includes(k));
}

// callClaude() and CLAUDE_MODEL are defined further down this file (the
// APEX AI Insights / Coach Notes section) — both are available here by the
// time this actually runs: function declarations hoist, and this code only
// executes when the scheduler fires, well after the whole module has
// finished loading.

// Builds a full-body "greatest hits" session from the client's own
// currently assigned sessions — the top EXERCISES_PER_SESSION main lifts
// from EACH session in their program (e.g. a Push/Pull/Legs split gets a
// taste of all three), in program order, capped overall at
// MAX_WOD_EXERCISES so the reset day stays short regardless of how many
// sessions the program has. Reads only phase.weeks[0].days — the single
// template week every other screen in the app already treats as "the"
// program (see ClientProgramTab in src/client/ClientApp.jsx), not every
// week's repeated copy of it. Returns null if their program has nothing
// usable at all (never fabricates an exercise they weren't assigned).
async function buildInactivityWod(clientId, todayKey) {
  const phasesSnap = await db.collection("clientPhases").where("clientId", "==", clientId).get();
  const phase = pickCurrentPhase(phasesSnap.docs.map((d) => d.data()), todayKey);
  if (!phase) return null;

  const days = phase.weeks?.[0]?.days || [];
  if (days.length === 0) return null;

  const exercisesSnap = await db.collection("exercises").get();
  const exercisesById = new Map(exercisesSnap.docs.map((d) => [d.id, d.data()]));

  // Pulls each session's own top picks in turn (round-robin by session,
  // not by raw ranking across the whole program) so a 6-exercise cap
  // still represents a Push day AND a Pull day AND a Leg day, say,
  // instead of accidentally filling up on one session's lifts alone.
  const used = new Set();
  const picked = [];
  for (const day of days) {
    // Only a session's genuine working exercises count as its "lifts" —
    // warm-up/cool-down entries exist to prepare/recover, not to reset
    // from.
    const ranked = (day.exercises || [])
      .filter((ex) => ex.exerciseId && (ex.section || "main") === "main")
      .map((ex) => ({ exerciseId: ex.exerciseId, targetSets: ex.targetSets || 1, exercise: exercisesById.get(ex.exerciseId) }))
      .filter((c) => c.exercise)
      // A name match against known compound-lift keywords first, then
      // the exercise with the most prescribed sets as the tiebreak — a
      // main lift is consistently programmed with more working sets
      // than an accessory in the same session, so this reliably lands
      // on that session's actual main lift(s) rather than whichever
      // exercises happened to be listed first.
      .sort((a, b) => {
        const compoundDiff = (isCompoundName(b.exercise.name) ? 1 : 0) - (isCompoundName(a.exercise.name) ? 1 : 0);
        return compoundDiff !== 0 ? compoundDiff : b.targetSets - a.targetSets;
      });

    let takenFromThisSession = 0;
    for (const candidate of ranked) {
      if (takenFromThisSession >= EXERCISES_PER_SESSION) break;
      if (used.has(candidate.exerciseId)) continue; // already pulled via an earlier session sharing this exact lift
      used.add(candidate.exerciseId);
      picked.push(candidate.exerciseId);
      takenFromThisSession++;
    }
  }
  if (picked.length === 0) return null;
  picked.length = Math.min(picked.length, MAX_WOD_EXERCISES);

  return picked.map((exerciseId) => ({
    exerciseId,
    section: "main",
    targetSets: 3,
    targetType: "reps",
    targetReps: "10",
    targetRIR: 3,
    restSeconds: 60,
    notes: "",
  }));
}

// ---------------------------------------------------------------------
// Meal guide reminders for the coach. Every day at 9am Sydney, each active
// client's meal guide (mealPlans/{clientId}) that ends in 2 days, ends
// today, or ended yesterday sends the coach one push (functions/
// mealPlanEnd.js). Once a guide's last day has passed the client app
// stops showing it (src/lib/mealPlanEnd.js), so this is the coach's cue to
// build the next one. Same coach lookup as api-lib/notify.js's getCoachId.
exports.mealPlanEndingReminders = onSchedule(
  { schedule: "0 9 * * *", timeZone: "Australia/Sydney" },
  async () => {
    const todayKey = new Intl.DateTimeFormat("en-CA", { timeZone: "Australia/Sydney" }).format(new Date());
    const coachesSnap = await db.collection("users").where("role", "==", "coach").get();
    if (coachesSnap.empty) return;
    const coachId = coachesSnap.docs.slice().sort((a, b) => (b.data().lastLoginAt || 0) - (a.data().lastLoginAt || 0))[0].id;

    const plansSnap = await db.collection("mealPlans").get();
    for (const planDoc of plansSnap.docs) {
      const plan = planDoc.data();
      const clientId = plan.clientId || planDoc.id;
      const clientSnap = await db.collection("users").doc(clientId).get();
      const client = clientSnap.data();
      if (!client || client.role !== "client" || client.status !== "active" || client.accessPaused) continue;
      const reminder = mealPlanReminder(plan, client.name, todayKey);
      if (reminder) await notifyUser(coachId, reminder);
    }
  }
);

exports.inactivityWod = onSchedule(
  { schedule: "0 8 * * *", timeZone: "Australia/Sydney" },
  async () => {
    const todayKey = new Intl.DateTimeFormat("en-CA", { timeZone: "Australia/Sydney" }).format(new Date());
    const usersSnap = await db.collection("users").where("role", "==", "client").get();

    for (const userDoc of usersSnap.docs) {
      const user = userDoc.data();
      const uid = userDoc.id;
      if (user.status !== "active" || user.accessPaused) continue;
      if (user.lastInactivityNudgeAt && Date.now() - user.lastInactivityNudgeAt < INACTIVITY_COOLDOWN_MS) continue;

      const logsSnap = await db.collection("workoutLogs").where("clientId", "==", uid).get();
      let lastDate = 0;
      logsSnap.forEach((d) => {
        const t = d.data().date;
        if (t > lastDate) lastDate = t;
      });
      // Never logged a single workout at all — not "inactive," just brand
      // new, with nothing to measure a gap against yet.
      if (lastDate === 0) continue;
      const daysSince = Math.floor((Date.now() - lastDate) / (24 * 60 * 60 * 1000));
      if (daysSince < INACTIVITY_DAYS) continue;

      // A real session (coach-scheduled or an earlier broadcast) already
      // sits on today — never overwrite it with an auto-generated one.
      const scheduledId = `${uid}__${todayKey}`;
      const existing = await db.collection("scheduledWorkouts").doc(scheduledId).get();
      if (existing.exists) continue;

      let exercises;
      try {
        exercises = await buildInactivityWod(uid, todayKey);
      } catch (err) {
        console.error(`inactivityWod: couldn't build a session for ${uid}:`, err.message);
        continue;
      }
      if (!exercises) continue; // nothing in their program to build from

      let label = "Reignition Workout";
      try {
        label = (
          await callClaude(
            process.env.ANTHROPIC_API_KEY,
            `You name a single workout session for a personal-training app. Given how many days a client has been away from training, reply with ONLY a short (2-5 word) motivating session title — no quotes, no markdown, no explanation. Example: "Reignition Workout".`,
            `${daysSince} days since their last logged session.`,
            20
          )
        ).replace(/^"|"$/g, "") || label;
      } catch {
        // ANTHROPIC_API_KEY not configured, or the call failed — the
        // deterministic label above is a perfectly good fallback, so this
        // never blocks the WOD itself from going out.
      }

      await db.collection("scheduledWorkouts").doc(scheduledId).set({
        id: scheduledId,
        clientId: uid,
        date: todayKey,
        label,
        muscleGroups: [],
        exercises,
        broadcast: true,
        autoGenerated: true,
      });
      await userDoc.ref.update({ lastInactivityNudgeAt: Date.now() });

      // #311 (owner): no chat message and no push any more — the workout
      // just appears on their calendar.
    }
  }
);

// removeClient (AppContext.jsx) can only ever delete a client's Firestore
// docs — the client-side Firebase Auth SDK has no way to delete a DIFFERENT
// user's account, only your own. Every client removed before this function
// existed left a real Auth account behind with no matching users/{uid} doc:
// invisible in the app, but still permanently holding their email, so
// re-inviting them at the same address later fails at the password-setting
// step with "email already in use" — the account looks live because it
// technically still is. This deletes the Auth account in the same breath as
// the Firestore cleanup, for every removal from now on.
//
// #315 (owner): a live client was deleted through this call from the coach's
// iPhone (16:11:56, 2026-11-20) with three taps. It now ONLY clears an
// orphaned login — one with no users/{uid} doc at all. It refuses for any
// client whose profile still exists (an older saved copy of the app could
// still call it on Remove client). Real deletes go through
// deleteArchivedClient below.
exports.deleteClientAuthAccount = onCall(async (request) => {
  const callerUid = request.auth?.uid;
  if (!callerUid) throw new HttpsError("unauthenticated", "Sign in required.");
  const callerSnap = await db.collection("users").doc(callerUid).get();
  if (callerSnap.data()?.role !== "coach") {
    throw new HttpsError("permission-denied", "Only the coach can do this.");
  }
  const uid = request.data?.uid;
  if (!uid || typeof uid !== "string") throw new HttpsError("invalid-argument", "Missing uid.");
  if (uid === callerUid) throw new HttpsError("permission-denied", "Not your own account.");
  const profile = await db.collection("users").doc(uid).get();
  if (profile.exists) {
    console.warn(`deleteClientAuthAccount REFUSED for ${uid}: profile still exists (caller ${callerUid})`);
    throw new HttpsError("failed-precondition", "This client still exists. Archive them from Remove client instead.");
  }
  try {
    await adminAuth.deleteUser(uid);
  } catch (err) {
    // Already gone (e.g. this ran once before, or the client never actually
    // activated) — not an error worth surfacing to the coach.
    if (err.code !== "auth/user-not-found") throw new HttpsError("internal", err.message);
  }
  console.info(`deleteClientAuthAccount: orphaned login ${uid} cleared by ${callerUid}`);
  return { deleted: true };
});

// #315: Clients → Archived → "Delete now". The ONLY way to delete a client
// before the 30-day purge. Refuses unless the client is already archived and
// the coach typed their full name (deleteNowRefusal). Every call is logged
// with who, which device and the outcome.
exports.deleteArchivedClient = onCall(async (request) => {
  const callerUid = request.auth?.uid;
  if (!callerUid) throw new HttpsError("unauthenticated", "Sign in required.");
  const callerSnap = await db.collection("users").doc(callerUid).get();
  if (callerSnap.data()?.role !== "coach") {
    throw new HttpsError("permission-denied", "Only the coach can do this.");
  }
  const uid = request.data?.uid;
  if (!uid || typeof uid !== "string" || uid === callerUid) throw new HttpsError("invalid-argument", "Missing uid.");
  const snap = await db.collection("users").doc(uid).get();
  const refusal = deleteNowRefusal(snap.exists ? snap.data() : null, request.data?.confirmName);
  const device = String(request.data?.device || "").slice(0, 40);
  if (refusal) {
    console.warn(`deleteArchivedClient REFUSED (${refusal}) for ${uid} by ${callerUid} on ${device}`);
    throw new HttpsError("failed-precondition", "Not deleted: the client must be archived and DELETE typed.");
  }
  console.info(`deleteArchivedClient: deleting ${uid} (${snap.data().name}) by ${callerUid} on ${device}`);
  await purgeClientData(uid);
  try {
    await adminAuth.deleteUser(uid);
  } catch (err) {
    if (err.code !== "auth/user-not-found") throw new HttpsError("internal", err.message);
  }
  return { deleted: true };
});

// Deletes everything a coached client owns (Firestore + their chat files).
// Used by deleteMyAccount and, after 30 days archived, purgeArchivedClients
// (#313). The caller removes the Auth account.
async function purgeClientData(uid) {
    for (const name of CLIENT_ID_COLLECTIONS) {
      const snap = await db.collection(name).where("clientId", "==", uid).get();
      if (snap.empty) continue;
      const batch = db.batch();
      snap.docs.forEach((d) => batch.delete(d.ref));
      await batch.commit();
    }
    // habitLog/{uid} and mealPlans/{uid}: doc id IS the uid, not a
    // `clientId` field, so these two need a direct delete rather than the
    // where("clientId", ...) query used above.
    await db.collection("habitLog").doc(uid).delete().catch(() => {});
    await db.collection("mealPlans").doc(uid).delete().catch(() => {});
    await db.collection("users").doc(uid).delete();
    // Firestore's `messages` docs are gone via CLIENT_ID_COLLECTIONS above,
    // but any image/video/PDF actually attached to one of them lives in
    // Storage, not Firestore (see src/lib/storage.js — uploaded to
    // messageImages/{clientId}/..., messageVideos/{clientId}/...,
    // messageDocs/{clientId}/..., all keyed by this client's own uid).
    // Deleting only the Firestore docs left those files permanently
    // orphaned under a folder still named by the now-deleted account,
    // even though the account-deletion warning tells the client their
    // messages are fully removed. Best-effort, same as the rest of this
    // flow — a Storage cleanup failure shouldn't block the account
    // itself from being deleted.
    // #354: voice notes (messageAudio) and the coach's video feedback
    // (coachVideoFeedback) are this client's files too — they were missed
    // and stayed behind after a delete.
    await Promise.all(
      ["messageImages", "messageVideos", "messageDocs", "messageAudio", "coachVideoFeedback"].map((prefix) =>
        storageBucket.deleteFiles({ prefix: `${prefix}/${uid}/` }).catch(() => {})
      )
    );
}

// App Store Guideline 5.1.1(v): any app that supports account creation must
// also offer account deletion within the app, self-service — not "email us
// to ask." Firestore's own rules only ever let a client's users/{uid} doc be
// deleted by the coach (see FIRESTORE_RULES.txt), so this can't be a plain
// client-side deleteDoc() call; it runs here with Admin SDK privileges
// instead, same as the two functions above. Deliberately takes NO uid
// parameter from the caller — it only ever acts on request.auth.uid, the
// signed-in caller's own account, so there is no way to point this at
// someone else's.
exports.deleteMyAccount = onCall(async (request) => {
  const uid = request.auth?.uid;
  if (!uid) throw new HttpsError("unauthenticated", "Sign in required.");

  const selfSnap = await db.collection("users").doc(uid).get();
  const role = selfSnap.data()?.role;

  if (role === "client") {
    await purgeClientData(uid);
  } else if (role === "coach") {
    // Deletes the coach's own account/profile, not the clients, programs,
    // and library they manage — that data isn't personal to the coach in
    // the sense Apple's guideline means, and wiping it out as a side effect
    // of one person deleting their own login would be actively harmful to
    // the coach's actual clients. Instead this re-opens coach signup, the
    // same recovery path used any time the sole coach account is lost, so
    // the platform doesn't end up permanently stuck with no way to sign up
    // a coach again.
    await db.collection("users").doc(uid).delete();
    await db.collection("settings").doc("appMeta").set({ hasCoach: false }, { merge: true });
  }
  // No matching users/{uid} doc at all (role is undefined) — nothing to
  // clean up in Firestore, but still remove the dangling Auth account below.

  try {
    await adminAuth.deleteUser(uid);
  } catch (err) {
    if (err.code !== "auth/user-not-found") throw new HttpsError("internal", err.message);
  }
  return { deleted: true };
});

// #313: clients archived by Remove client are deleted for good after 30
// days (data, then their login). Until then Clients → Archived restores them.
exports.purgeArchivedClients = onSchedule(
  { schedule: "30 3 * * *", timeZone: "Australia/Sydney" },
  async () => {
    const snap = await db.collection("users").where("role", "==", "client").get();
    for (const d of snap.docs) {
      if (!isArchiveExpired(d.data())) continue;
      console.info(`purgeArchivedClients: deleting ${d.id} (${d.data().name}), archived ${new Date(d.data().archivedAt).toISOString()}`);
      try {
        await purgeClientData(d.id);
        await adminAuth.deleteUser(d.id).catch((err) => {
          if (err.code !== "auth/user-not-found") throw err;
        });
      } catch (err) {
        console.error(`purgeArchivedClients: ${d.id} failed:`, err.message);
      }
    }
  }
);

// The self-healing counterpart for every account already stuck in that
// orphaned state from before deleteClientAuthAccount existed (or from any
// other way a users/{uid} doc could end up deleted out from under a live
// Auth account). Runs pre-auth, from the Activate Account screen itself, so
// it needs its own proof the caller is legitimate rather than relying on
// request.auth — the same proof activateAccount() already checks
// client-side: a valid, matching invites/{email} doc and its one-time code.
// Only ever deletes an ORPHANED account (no users/{uid} doc): a genuinely
// live client account with real data is never touched, even if someone
// somehow got hold of a matching invite for its email.
exports.cleanupOrphanedInvite = onCall(async (request) => {
  const email = (request.data?.email || "").trim().toLowerCase();
  const code = (request.data?.code || "").trim();
  if (!email || !code) throw new HttpsError("invalid-argument", "Missing email or code.");

  const inviteSnap = await db.collection("invites").doc(email).get();
  if (!inviteSnap.exists || inviteSnap.data().code !== code) {
    throw new HttpsError("permission-denied", "That invite doesn't match.");
  }

  let existing;
  try {
    existing = await adminAuth.getUserByEmail(email);
  } catch (err) {
    if (err.code === "auth/user-not-found") return { cleaned: false, reason: "not-found" };
    throw new HttpsError("internal", err.message);
  }

  const userDoc = await db.collection("users").doc(existing.uid).get();
  if (userDoc.exists) return { cleaned: false, reason: "active" };

  await adminAuth.deleteUser(existing.uid);
  return { cleaned: true };
});

// Self-service "I lost/forgot my invite code" for a client still on the
// Activate screen — there's no Auth account yet at this point (that's only
// created once activateAccount succeeds), so none of Firebase Auth's own
// account-recovery flows apply; this is the pre-auth equivalent. Callable
// with no sign-in, same trust level as cleanupOrphanedInvite above, so it
// needs its own light checks rather than relying on Firestore rules (which
// keep invites/{id} create/update coach-only — see FIRESTORE_RULES.txt):
// the submitted name must match what the coach actually typed when they
// created the invite (not just the email, which is often guessable/public),
// and repeat requests are rate-limited so this can't be hammered to race a
// legitimate client's own activation attempt.
const INVITE_CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // no ambiguous chars — matches src/lib/id.js's inviteCode()
const REGENERATE_COOLDOWN_MS = 60 * 1000;

exports.regenerateInviteCode = onCall(async (request) => {
  const email = (request.data?.email || "").trim().toLowerCase();
  const name = (request.data?.name || "").trim().toLowerCase();
  if (!email || !name) throw new HttpsError("invalid-argument", "Enter both your email and the name your coach has on file for you.");

  const inviteRef = db.collection("invites").doc(email);
  const inviteSnap = await inviteRef.get();
  // Deliberately the same message whether the invite doesn't exist at all or
  // the name just didn't match — telling them which one would let this be
  // used to probe whether a given email has a pending invite.
  const mismatch = new HttpsError("not-found", "No pending invite matches that email and name — check with your coach.");
  if (!inviteSnap.exists) throw mismatch;
  const invite = inviteSnap.data();
  if ((invite.name || "").trim().toLowerCase() !== name) throw mismatch;

  if (invite.lastRegeneratedAt && Date.now() - invite.lastRegeneratedAt < REGENERATE_COOLDOWN_MS) {
    throw new HttpsError("resource-exhausted", "Please wait a moment before requesting another code.");
  }

  let code = "";
  for (let i = 0; i < 6; i++) code += INVITE_CODE_CHARS[Math.floor(Math.random() * INVITE_CODE_CHARS.length)];
  await inviteRef.update({ code, lastRegeneratedAt: Date.now() });
  return { code };
});

// ---------------------------------------------------------------------
// APEX AI Insights / Coach Notes — the two Cloud Functions that let the
// rule-based engine in src/lib/apexInsights.js hand off to a real LLM
// call instead of its local keyword heuristics, without ever putting an
// API key in client-side code. This preserves the split described at the
// top of apexInsights.js: WHETHER an insight fires, and what real data
// backs it, always stays a deterministic rule running client-side against
// the coach's own Firestore data; only the natural-language PHRASING is
// delegated here, and only ever from data the rule already verified.
//
// Requires ANTHROPIC_API_KEY to be set as a runtime env var (see
// .env.zach-mcivor-pt-app in this directory — NOT committed to git) before
// either of these do anything real. Until it's a genuine key, both throw
// and the client-side callers in AppContext.jsx catch the error and fall
// back to their existing local heuristics — nothing in the app breaks,
// APEX just stays on keyword-matching until a real key is in place.
// ---------------------------------------------------------------------
const CLAUDE_MODEL = "claude-haiku-4-5-20251001";

// Must match CLIENT_CONTEXT_CATEGORIES in src/lib/apexInsights.js — kept
// as a literal here rather than imported since functions/ is a separate
// CommonJS package with no build step pulling in the web app's ES modules.
const CONTEXT_CATEGORIES = ["Training", "Lifestyle", "Nutrition", "Coaching Considerations", "Personal Preferences"];

async function callClaude(apiKey, system, userText, maxTokens) {
  if (!apiKey || apiKey === "not-configured-yet") throw new Error("ANTHROPIC_API_KEY isn't set yet");
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-api-key": apiKey,
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify({
      model: CLAUDE_MODEL,
      max_tokens: maxTokens,
      system,
      messages: [{ role: "user", content: userText }],
    }),
  });
  if (!res.ok) throw new Error(`Claude API returned ${res.status}: ${await res.text()}`);
  const data = await res.json();
  return (data.content || []).map((c) => c.text || "").join("").trim();
}

async function requireCoach(uid) {
  if (!uid) throw new HttpsError("unauthenticated", "Sign in required.");
  const snap = await db.collection("users").doc(uid).get();
  if (snap.data()?.role !== "coach") throw new HttpsError("permission-denied", "Only the coach can do this.");
}

// ---------------------------------------------------------------------
// Shrinks a just-uploaded login background video (Settings -> Design
// Settings) into a web-ready MP4 + first-frame poster — see
// videoOptimize.js. Called by the coach console right after the upload;
// it returns the new URLs and the console saves them to
// settings/appDesign. Both outputs are stored with a one-year cache so
// phones keep them instead of re-downloading on every login screen. The
// original upload is left in place, untouched.
exports.optimizeLoginBackground = onCall({ memory: "2GiB", timeoutSeconds: 300 }, async (request) => {
  await requireCoach(request.auth?.uid);
  const sourcePath = storagePathFromUrl(request.data?.url);
  if (!sourcePath || !/^design\/login-bg_[^/]+$/.test(sourcePath)) {
    throw new HttpsError("invalid-argument", "That isn't a login background upload.");
  }
  const bucket = storageBucket;
  const workDir = await fs.mkdtemp(path.join(os.tmpdir(), "loginbg-"));
  const input = path.join(workDir, "input");
  const outVideo = path.join(workDir, "out.mp4");
  const outPoster = path.join(workDir, "out.jpg");
  try {
    const [metadata] = await bucket.file(sourcePath).getMetadata();
    if (!String(metadata.contentType || "").startsWith("video/")) {
      throw new HttpsError("invalid-argument", "That upload isn't a video.");
    }
    await bucket.file(sourcePath).download({ destination: input });
    await optimizeLoginVideo(input, outVideo, outPoster);

    const stamp = Date.now();
    async function save(localPath, destPath, contentType) {
      const token = crypto.randomUUID();
      await bucket.upload(localPath, {
        destination: destPath,
        metadata: {
          contentType,
          cacheControl: "public, max-age=31536000, immutable",
          metadata: { firebaseStorageDownloadTokens: token },
        },
      });
      return `https://firebasestorage.googleapis.com/v0/b/${bucket.name}/o/${encodeURIComponent(destPath)}?alt=media&token=${token}`;
    }
    const videoUrl = await save(outVideo, `design/login-bg-optimized_${stamp}.mp4`, "video/mp4");
    const posterUrl = await save(outPoster, `design/login-bg-poster_${stamp}.jpg`, "image/jpeg");
    const [before, after] = await Promise.all([fs.stat(input), fs.stat(outVideo)]);
    return { videoUrl, posterUrl, bytesBefore: before.size, bytesAfter: after.size };
  } catch (err) {
    if (err instanceof HttpsError) throw err;
    console.error("optimizeLoginBackground failed:", err);
    throw new HttpsError("internal", "Couldn't optimize that video.");
  } finally {
    await fs.rm(workDir, { recursive: true, force: true }).catch(() => {});
  }
});

// Replaces the client-side detectNoteContext() keyword heuristic with
// real language understanding — returns the exact same shape
// ({ items: [{category, suggestion}] }) so the coach's approve/reject UI
// in SummaryPanel needs no changes either way. The model is explicitly
// told to invent nothing beyond what the note says and to return an
// empty array rather than reach for something to flag.
exports.analyzeNoteContext = onCall(async (request) => {
  await requireCoach(request.auth?.uid);
  const text = (request.data?.text || "").trim();
  if (!text) return { items: [] };

  const system = `You help a personal trainer extract useful, ALREADY-STATED client context from a private note they just wrote about a client. You are not a medical professional and must never diagnose or speculate beyond what the note literally says.

Rules:
- Only report something the note actually says or clearly implies — never invent details, dates, or severity that aren't there.
- Each item must fit exactly one of these categories: ${CONTEXT_CATEGORIES.join(", ")}.
- Phrase "suggestion" as a short, hedged, reusable note for the client's profile (e.g. "Morning training consistency may currently be affected by disrupted sleep."), never as a command or a diagnosis.
- If the note has nothing clearly useful for future coaching context, return an empty array.
- Respond with ONLY a JSON array, no prose, no markdown fences. Example: [{"category":"Lifestyle","suggestion":"..."}]`;

  let raw;
  try {
    raw = await callClaude(process.env.ANTHROPIC_API_KEY, system, text, 400);
  } catch (err) {
    throw new HttpsError("internal", err.message);
  }

  let items;
  try {
    const jsonMatch = raw.match(/\[[\s\S]*\]/);
    items = JSON.parse(jsonMatch ? jsonMatch[0] : raw);
  } catch {
    throw new HttpsError("internal", "Couldn't parse the model's response.");
  }
  if (!Array.isArray(items)) throw new HttpsError("internal", "Unexpected response shape.");

  return {
    items: items.filter((i) => i && typeof i.suggestion === "string" && CONTEXT_CATEGORIES.includes(i.category)).slice(0, 5),
  };
});

// Turns a fired insight rule's already-computed, real-data reasons into
// one natural sentence of coaching consideration. Never asked to decide
// WHETHER to flag anything (that's a deterministic rule in
// apexInsights.js already run before this is ever called) and given
// nothing beyond the reasons array it's handed, so it cannot introduce a
// fact, number, or cause the rule didn't already verify against real data.
exports.phraseApexSuggestion = onCall(async (request) => {
  await requireCoach(request.auth?.uid);
  const title = (request.data?.title || "").trim();
  const reasons = Array.isArray(request.data?.reasons) ? request.data.reasons.filter((r) => typeof r === "string") : [];
  if (!title || reasons.length === 0) throw new HttpsError("invalid-argument", "Missing title or reasons.");

  const system = `You write one short, neutral coaching-consideration sentence for a personal trainer's dashboard, based ONLY on the flagged pattern and reasons given to you.

Rules:
- Use only the facts in the reasons provided — never add a fact, number, or cause that isn't there.
- Never diagnose, and never state a conclusion as certain. Use hedged language: "Consider reviewing...", "May be worth...", "Possible contributing factor...".
- Never instruct a specific change to a program, sets/reps, calories, or macros — only suggest reviewing or checking in.
- Respond with exactly one plain-text sentence. No markdown, no quotes around it, no preamble.`;

  const userText = `Flagged pattern: ${title}\nReasons:\n${reasons.map((r) => `- ${r}`).join("\n")}`;

  let suggestion;
  try {
    suggestion = await callClaude(process.env.ANTHROPIC_API_KEY, system, userText, 120);
  } catch (err) {
    throw new HttpsError("internal", err.message);
  }
  return { suggestion: suggestion.replace(/^"|"$/g, "") };
});

// ---------------------------------------------------------------------
// AI Nutrition Help — the Nutrition tab's "what should I eat" assistant.
// Unlike the two functions above, this one is client-callable (any
// signed-in user acting on their own nutrition data, not coach-only).
// The client already holds everything needed to answer (today's targets
// and progress, computed from their own Firestore data) and sends it as
// `context` — this function never re-reads Firestore itself, it only
// turns real numbers the client already verified into a natural-language
// answer and, where a concrete food fits, a short list of structured
// suggestions the UI can turn into "Add to food log" buttons. The model
// is never allowed to invent a precise macro target or pretend
// restaurant nutrition is exact — see the system prompt below.
// ---------------------------------------------------------------------
exports.nutritionAiHelp = onCall(async (request) => {
  if (!request.auth?.uid) throw new HttpsError("unauthenticated", "Sign in required.");

  const message = (request.data?.message || "").trim();
  const context = request.data?.context || {};
  const history = Array.isArray(request.data?.history) ? request.data.history.slice(-6) : [];
  if (!message) throw new HttpsError("invalid-argument", "Missing message.");

  const system = `You are the "AI Nutrition Help" assistant built into the APEX Coaching Platform's Nutrition tab. You help a client decide what to eat RIGHT NOW by fitting their choice into their own remaining calories/macros for today — you are not a generic chatbot and you are not a medical professional.

You will be given the client's real, current nutrition state as JSON (targets, what they've consumed today, what's remaining, what they've already logged, and any stored dietary preferences/allergies/goal context). Treat every number in it as ground truth — never substitute a generic target, and never assume a number that isn't given.

Rules:
- Prioritize fitting the client's REMAINING calories first, then make sensible macro choices given what's left and their goal/preference — never require an exact macro match.
- Restaurant/menu nutrition is approximate. Always hedge with words like "roughly", "approximately", "about", "good fit", "reasonably close" — never state a suspiciously precise number like "447 kcal"; round to a sensible approximate figure instead (e.g. "~450 kcal").
- If the client's profile lists an allergy or intolerance, never suggest an item that plausibly conflicts with it, and name the allergy if you steer them away from something because of it (e.g. "Your profile lists a peanut allergy, so I'd avoid this option.").
- Never make a medical or diagnostic claim. Never tell the client to skip a meal or go hungry just to hit an exact number — food is still the point.
- Keep the conversational reply short (2-5 sentences), warm but direct, no filler disclaimers beyond what's naturally relevant.
- When you have a concrete food/menu suggestion with real-enough numbers to act on, include it in "suggestions" (0-3 items) so the app can offer an "Add to food log" button — each with an approximate calories/protein/carbs/fat. Leave "suggestions" empty for general advice that isn't a specific loggable food.
- When a suggestion is a multi-item combo (e.g. "Big Mac Meal" = burger + medium fries + Coke, common for a "Macro Match at [restaurant]" request), you may include a "contents" array breaking it into its individual items, each {"name": "...", "calories": number, "protein": number, "carbs": number, "fat": number}. The contents' own calories/protein/carbs/fat MUST sum to exactly the parent suggestion's own totals — do the addition yourself before responding. Omit "contents" entirely for a single, non-combo item.
- Respond with ONLY a JSON object, no markdown fences, no prose outside the JSON: {"reply": "...", "suggestions": [{"name": "...", "calories": number, "protein": number, "carbs": number, "fat": number, "contents": [{"name": "...", "calories": number, "protein": number, "carbs": number, "fat": number}]}]}`;

  const historyText = history.length
    ? `Conversation so far:\n${history.map((h) => `${h.role === "user" ? "Client" : "You"}: ${h.text}`).join("\n")}\n\n`
    : "";
  const userText = `${historyText}Client's current nutrition state (JSON):\n${JSON.stringify(context)}\n\nClient's new message: "${message}"`;

  let raw;
  try {
    raw = await callClaude(process.env.ANTHROPIC_API_KEY, system, userText, 500);
  } catch (err) {
    throw new HttpsError("internal", err.message);
  }

  let parsed;
  try {
    const jsonMatch = raw.match(/\{[\s\S]*\}/);
    parsed = JSON.parse(jsonMatch ? jsonMatch[0] : raw);
  } catch {
    throw new HttpsError("internal", "Couldn't parse the model's response.");
  }
  if (!parsed || typeof parsed.reply !== "string") throw new HttpsError("internal", "Unexpected response shape.");

  // buildSuggestions (nutritionContents.js) maps each suggestion AND, when
  // the model included an optional multi-item "contents" breakdown (e.g.
  // "Big Mac Meal" = burger + fries + Coke), validates that it genuinely
  // sums to the parent suggestion's own totals before letting it through
  // — the model is asked to do that addition itself in the system prompt
  // above, but an LLM's arithmetic isn't guaranteed, and a mismatched
  // breakdown shown next to a confident parent total would be actively
  // misleading. Pulled into its own dependency-free module so this exact
  // logic is covered by an automated test (nutritionContents.test.js)
  // rather than only trusted by reading it.
  const suggestions = buildSuggestions(parsed.suggestions);

  return { reply: parsed.reply, suggestions };
});

// ---------------------------------------------------------------------
// WHOOP integration — a client connects their own WHOOP account (OAuth)
// so their recovery/sleep/strain show up automatically instead of being
// typed in by hand. The access/refresh tokens are the one piece of this
// that must never reach the browser (a leaked refresh token is a standing
// way into someone's real WHOOP account), so the whole OAuth code
// exchange and every WHOOP API call happen here. whoopTokens/{uid} holds
// them and has no client-readable rule at all (see FIRESTORE_RULES.txt) —
// this file's Admin SDK access is the only thing that ever reads it.
//
// Requires WHOOP_CLIENT_ID and WHOOP_CLIENT_SECRET as runtime env vars
// (see .env.zach-mcivor-pt-app in this directory — NOT committed to git,
// same as ANTHROPIC_API_KEY above). Until they're real values,
// whoopConnect throws and the client-side Connect button in Profile shows
// that as an error toast rather than silently doing nothing.
// ---------------------------------------------------------------------
const WHOOP_TOKEN_URL = "https://api.prod.whoop.com/oauth/oauth2/token";
const WHOOP_API_BASE = "https://api.prod.whoop.com/developer/v2";

function whoopConfigured() {
  return (
    process.env.WHOOP_CLIENT_ID &&
    process.env.WHOOP_CLIENT_ID !== "not-configured-yet" &&
    process.env.WHOOP_CLIENT_SECRET &&
    process.env.WHOOP_CLIENT_SECRET !== "not-configured-yet"
  );
}

async function whoopTokenRequest(params) {
  const res = await fetch(WHOOP_TOKEN_URL, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(params),
  });
  if (!res.ok) throw new Error(`WHOOP token request failed (${res.status}): ${await res.text()}`);
  return res.json();
}

async function whoopApiGet(accessToken, path) {
  const res = await fetch(`${WHOOP_API_BASE}${path}`, {
    headers: { authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) throw new Error(`WHOOP API ${path} failed (${res.status}): ${await res.text()}`);
  return res.json();
}

// Refreshes an access token whenever it's expired or about to be (a 60s
// buffer so a sync mid-call never gets cut off), persisting the new pair
// back onto whoopTokens/{uid} so the next call doesn't have to refresh
// again. Returns the token data to actually use for this call.
async function ensureFreshWhoopToken(uid, tokenData) {
  if (tokenData.expiresAt > Date.now() + 60000) return tokenData;
  const refreshed = await whoopTokenRequest({
    grant_type: "refresh_token",
    refresh_token: tokenData.refreshToken,
    client_id: process.env.WHOOP_CLIENT_ID,
    client_secret: process.env.WHOOP_CLIENT_SECRET,
    scope: "offline",
  });
  const next = {
    accessToken: refreshed.access_token,
    refreshToken: refreshed.refresh_token || tokenData.refreshToken,
    expiresAt: Date.now() + refreshed.expires_in * 1000,
  };
  await db.collection("whoopTokens").doc(uid).update(next);
  return { ...tokenData, ...next };
}

// Most-recent-first by whichever date field a WHOOP collection response
// uses — fetched with a small limit rather than trusting the API's
// default ordering, since that's undocumented and worth not relying on.
function mostRecent(records, dateField) {
  return [...(records || [])].sort((a, b) => new Date(b[dateField]) - new Date(a[dateField]))[0] || null;
}

// Pulls the latest recovery, sleep, and cycle (strain) entries and merges
// them into one bodyMetrics doc — the exact same per-day collection the
// client's manual Steps/Sleep/Resting Heart Rate logging already uses, so
// the Progress screen needs no separate storage for WHOOP-sourced numbers.
async function syncWhoopData(uid, tokenData) {
  const fresh = await ensureFreshWhoopToken(uid, tokenData);

  const [recovery, sleep, cycle] = await Promise.all([
    whoopApiGet(fresh.accessToken, "/recovery?limit=5").catch(() => null),
    whoopApiGet(fresh.accessToken, "/activity/sleep?limit=5").catch(() => null),
    whoopApiGet(fresh.accessToken, "/cycle?limit=5").catch(() => null),
  ]);

  const recoveryRecord = mostRecent(recovery?.records, "created_at");
  const sleepRecord = mostRecent(sleep?.records, "end");
  const cycleRecord = mostRecent(cycle?.records, "start");
  if (!recoveryRecord && !sleepRecord && !cycleRecord) return;

  // WHOOP timestamps a sleep/cycle by when it STARTED, which for an
  // overnight sleep is the previous evening — bucket by that date, not
  // today's, so a recovery score computed from last night's sleep lands
  // on the day it's actually "for". Same idea as scheduledDate on
  // workoutLogs, applied here to wearable data instead of a late-finished
  // workout.
  const anchor = recoveryRecord?.created_at || sleepRecord?.end || cycleRecord?.start;
  const dateKey = new Date(anchor).toISOString().slice(0, 10);

  const patch = { id: `${uid}_${dateKey}`, clientId: uid, date: dateKey };
  if (recoveryRecord?.score) {
    patch.whoopRecoveryScore = recoveryRecord.score.recovery_score;
    patch.whoopHrvMilli = recoveryRecord.score.hrv_rmssd_milli;
    // Shares the same field the client can also type in by hand — WHOOP's
    // own reading is strictly more accurate once connected, so it's fine
    // for a sync to keep this current rather than needing a second field.
    if (recoveryRecord.score.resting_heart_rate != null) patch.restingHeartRate = recoveryRecord.score.resting_heart_rate;
  }
  if (sleepRecord?.score) {
    patch.whoopSleepPerformance = sleepRecord.score.sleep_performance_percentage;
  }
  if (cycleRecord?.score) {
    patch.whoopStrain = cycleRecord.score.strain;
  }
  await db.collection("bodyMetrics").doc(patch.id).set(patch, { merge: true });
}

// Finishes the OAuth redirect — the client already sent the user to
// WHOOP and got a `code` back (see connectWhoop in AppContext.jsx); this
// exchanges it for tokens (needs client_secret, so it can only happen
// here) and does an immediate first sync so Progress has something to
// show right away instead of waiting for the next scheduled run.
exports.whoopConnect = onCall(async (request) => {
  const uid = request.auth?.uid;
  if (!uid) throw new HttpsError("unauthenticated", "Sign in required.");
  if (!whoopConfigured()) throw new HttpsError("failed-precondition", "WHOOP isn't set up on this server yet — ask your coach.");

  const code = (request.data?.code || "").trim();
  const redirectUri = (request.data?.redirectUri || "").trim();
  if (!code || !redirectUri) throw new HttpsError("invalid-argument", "Missing code or redirectUri.");

  let tokenRes;
  try {
    tokenRes = await whoopTokenRequest({
      grant_type: "authorization_code",
      code,
      redirect_uri: redirectUri,
      client_id: process.env.WHOOP_CLIENT_ID,
      client_secret: process.env.WHOOP_CLIENT_SECRET,
    });
  } catch (err) {
    throw new HttpsError("internal", "Couldn't connect to WHOOP — " + err.message);
  }

  const tokenData = {
    accessToken: tokenRes.access_token,
    refreshToken: tokenRes.refresh_token,
    expiresAt: Date.now() + tokenRes.expires_in * 1000,
    connectedAt: Date.now(),
  };
  await db.collection("whoopTokens").doc(uid).set(tokenData);
  await db.collection("users").doc(uid).update({ whoopConnected: true });

  try {
    await syncWhoopData(uid, tokenData);
  } catch (err) {
    // The connection itself succeeded — a sync hiccup (e.g. no WHOOP data
    // recorded yet) shouldn't fail the whole connect flow. The scheduled
    // sync below will pick it up once there's something to fetch.
    console.error(`Initial WHOOP sync failed for ${uid}:`, err.message);
  }

  return { connected: true };
});

exports.whoopDisconnect = onCall(async (request) => {
  const uid = request.auth?.uid;
  if (!uid) throw new HttpsError("unauthenticated", "Sign in required.");
  await db.collection("whoopTokens").doc(uid).delete();
  await db.collection("users").doc(uid).update({ whoopConnected: false });
  return { connected: false };
});

// Every 4 hours, refreshes WHOOP's latest recovery/sleep/strain for every
// connected client — keeps Progress current without a client needing to
// open the app right after waking up for their recovery score to appear.
exports.whoopSync = onSchedule({ schedule: "0 */4 * * *", timeZone: "UTC" }, async () => {
  if (!whoopConfigured()) return;
  const snap = await db.collection("whoopTokens").get();
  for (const tokenDoc of snap.docs) {
    try {
      await syncWhoopData(tokenDoc.id, tokenDoc.data());
    } catch (err) {
      console.error(`WHOOP sync failed for ${tokenDoc.id}:`, err.message);
    }
  }
});

// ---------------------------------------------------------------------
// Train Solo — Stripe checkout for real program purchases. Replaces the
// Phase 2 client-side placeholder (purchaseProgramPlaceholder, no real
// payment) now that Solo programs are actually for sale. Two functions:
// createSoloCheckoutSession (the customer starts a purchase) and
// soloStripeWebhook (Stripe tells us the payment actually went through —
// the ONLY place a real soloPurchases doc now gets created; the client's
// own former create permission for that collection is removed in
// firestore.rules, so a browser can never grant itself a purchase it
// didn't pay for, however the UI is driven).
//
// STRIPE_SECRET_KEY / STRIPE_WEBHOOK_SECRET come from the same
// functions/.env.<project> + deploy-functions.yml mechanism already
// wired up for ANTHROPIC_API_KEY/WHOOP_* above — see
// functions/.env.example. Until both are real values, checkout throws a
// clear error instead of silently doing nothing or taking an unverifiable
// payment.
// ---------------------------------------------------------------------
let stripeClient = null;
function stripeConfigured() {
  return !!(process.env.STRIPE_SECRET_KEY && process.env.STRIPE_SECRET_KEY !== "not-configured-yet");
}
function getStripeClient() {
  if (!stripeClient) {
    const Stripe = require("stripe");
    stripeClient = new Stripe(process.env.STRIPE_SECRET_KEY);
  }
  return stripeClient;
}

// `returnOrigin` is the customer's own window.location.origin, sent by the
// client rather than hardcoded here — Train Solo currently only exists on
// Vercel Preview deployments (a fresh URL per deploy, not yet merged to
// a production domain), so there's no single fixed app URL this function
// could hardcode and still work. Validated against an allowlist of actual
// known app hosts (not an open redirect to anywhere the caller names)
// before being used to build the Checkout redirect URLs. *.vercel.app
// covers every Preview/Production deployment of this Vercel project today;
// add the real custom domain here too once one exists.
const ALLOWED_RETURN_ORIGIN_SUFFIXES = [".vercel.app"];
function isAllowedReturnOrigin(origin) {
  if (typeof origin !== "string") return false;
  try {
    const { protocol, hostname } = new URL(origin);
    if (hostname === "localhost" || hostname === "127.0.0.1") return true;
    if (protocol !== "https:") return false;
    return ALLOWED_RETURN_ORIGIN_SUFFIXES.some((suf) => hostname.endsWith(suf));
  } catch {
    return false;
  }
}

// Train Solo welcome email (see soloWelcomeEmail.js for why it exists and
// how it's configured). Called by the app right after a Train Solo profile
// is created. Sends at most once per account: soloWelcomeEmails/{uid} is
// claimed with create(), which fails if it already exists, so a retry,
// double call or second device never sends a duplicate. Admin-only
// collection — firestore.rules has no client access to it. The address is
// the account's own verified sign-in email, never anything the caller
// passes in.
exports.sendSoloWelcomeEmail = onCall(async (request) => {
  const uid = request.auth?.uid;
  if (!uid) throw new HttpsError("unauthenticated", "Sign in required.");
  if (!smtpConfigured()) return { sent: false, reason: "not-configured" };

  const profile = await db.collection("soloUsers").doc(uid).get();
  if (!profile.exists) return { sent: false, reason: "no-profile" };
  const user = await getAuth().getUser(uid);
  if (!user.email) return { sent: false, reason: "no-email" };

  const marker = db.collection("soloWelcomeEmails").doc(uid);
  try {
    await marker.create({ uid, email: user.email, claimedAt: Date.now() });
  } catch (err) {
    if (err.code === 6 /* ALREADY_EXISTS */) return { sent: false, reason: "already-sent" };
    throw err;
  }
  try {
    await sendWelcomeEmail({ to: user.email, name: profile.data().name });
    await marker.update({ sentAt: Date.now() });
    return { sent: true };
  } catch (err) {
    // Release the claim so a later call can try again.
    await marker.delete().catch(() => {});
    console.error("sendSoloWelcomeEmail failed", uid, err.message);
    throw new HttpsError("internal", "Couldn't send the welcome email.");
  }
});

exports.createSoloCheckoutSession = onCall(async (request) => {
  const uid = request.auth?.uid;
  if (!uid) throw new HttpsError("unauthenticated", "Sign in required.");
  if (!stripeConfigured()) throw new HttpsError("failed-precondition", "Payments aren't configured yet.");

  const { programId, returnOrigin } = request.data || {};
  if (!programId || typeof programId !== "string") throw new HttpsError("invalid-argument", "programId is required.");
  if (!isAllowedReturnOrigin(returnOrigin)) throw new HttpsError("invalid-argument", "Invalid returnOrigin.");

  // Single programs stay on sale after subscriptions launch (owner decision
  // 2026-11-07, #186) for Free and Plus members. All Access already
  // includes every program, so it's never sold to them.
  if (solo.hasAllAccessNow(await soloEntitlementOf(uid))) return { includedWithAllAccess: true };

  const programSnap = await db.collection("soloPrograms").doc(programId).get();
  if (!programSnap.exists || programSnap.data().status !== "published") {
    throw new HttpsError("not-found", "That program isn't available.");
  }
  const program = programSnap.data();

  // Already owns it (and it's a real, non-refunded purchase) — no second
  // charge, just tell the client so it can route straight to My Training
  // the same way an already-owned program already does.
  const purchaseId = `${uid}_${programId}`;
  const existing = await db.collection("soloPurchases").doc(purchaseId).get();
  if (existing.exists && !existing.data().refunded) {
    return { alreadyOwned: true };
  }

  const stripe = getStripeClient();
  // One payable checkout per program (#158): an earlier one already paid →
  // owned (its webhook is on the way); still open → expired first.
  const slot = `program_${programId}`;
  if ((await solo.priorCheckout(db, stripe, uid, slot).catch(() => ({}))).alreadyPaid) return { alreadyOwned: true };
  let session;
  try {
    session = await stripe.checkout.sessions.create({
      mode: "payment",
      payment_method_types: ["card"],
      line_items: [
        {
          price_data: {
            currency: "aud",
            product_data: { name: program.name },
            unit_amount: program.priceCents,
          },
          quantity: 1,
        },
      ],
      // Read back by the webhook below — the ONLY thing that ties a
      // completed Stripe payment to which customer bought which program,
      // since the webhook has no other session of its own to trust.
      metadata: { soloUserId: uid, programId },
      // Back to this program's own page (#186), which confirms the payment
      // with the server straight away (confirmSoloProgramPurchase).
      success_url: `${returnOrigin}/solo/program/${encodeURIComponent(programId)}?checkout=success&session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${returnOrigin}/solo/program/${encodeURIComponent(programId)}?checkout=cancelled`,
    });
  } catch (err) {
    // Without this, any Stripe-side rejection (a bad key, an account
    // restriction, an unsupported setting) surfaced as an opaque 500 to
    // the client with no way to tell what actually went wrong short of
    // reading Cloud Functions' own server logs. Stripe's own message is
    // safe to relay — it never includes the secret key itself.
    console.error("Stripe checkout session creation failed:", err.message);
    throw new HttpsError("internal", `Stripe error: ${err.message}`);
  }
  await solo.rememberCheckout(db, uid, slot, session.id).catch((err) => console.error("rememberCheckout failed", uid, err.message));

  return { url: session.url };
});

// Straight back from a program's Stripe checkout (#186): the app asks the
// server to confirm it, so the program unlocks at once instead of waiting
// for Stripe's webhook. Ownership still comes only from Stripe: the session
// is fetched from Stripe here, must belong to the caller and be PAID.
exports.confirmSoloProgramPurchase = onCall(async (request) => {
  const uid = request.auth?.uid;
  if (!uid) throw new HttpsError("unauthenticated", "Sign in required.");
  if (!stripeConfigured()) throw new HttpsError("failed-precondition", "Payments aren't configured yet.");
  const sessionId = request.data?.checkoutSessionId;
  if (typeof sessionId !== "string" || !/^cs_[A-Za-z0-9_]+$/.test(sessionId)) throw new HttpsError("invalid-argument", "Invalid checkout.");
  let session;
  try {
    session = await getStripeClient().checkout.sessions.retrieve(sessionId);
  } catch {
    throw new HttpsError("not-found", "That checkout wasn't found.");
  }
  if (session?.metadata?.soloUserId !== uid) throw new HttpsError("permission-denied", "That checkout belongs to another account.");
  const programId = session.metadata?.programId || null;
  const r = await solo.recordProgramPurchase(db, session);
  if (r.skipped === "not paid") return { owned: false, pending: true, programId };
  if (r.skipped) throw new HttpsError("failed-precondition", "That isn't a program checkout.");
  return { owned: true, programId };
});

// Stripe calls this directly (not the client) once a payment genuinely
// completes — this is the only code path in the whole app allowed to
// create a soloPurchases doc now (see firestore.rules' soloPurchases
// create rule, now `if false`). Runs with the Admin SDK, so it bypasses
// Firestore rules entirely; everything it writes is trusted because the
// signature check below already proved the request really came from
// Stripe, not a browser pretending to be the webhook.
const SUBSCRIPTION_EVENTS = new Set([
  "customer.subscription.created",
  "customer.subscription.updated",
  "customer.subscription.deleted",
  "customer.subscription.paused",
  "customer.subscription.resumed",
  "invoice.paid",
  "invoice.payment_failed",
]);

exports.soloStripeWebhook = onRequest(async (req, res) => {
  if (!stripeConfigured() || !process.env.STRIPE_WEBHOOK_SECRET || process.env.STRIPE_WEBHOOK_SECRET === "not-configured-yet") {
    res.status(503).send("Payments aren't configured yet.");
    return;
  }
  const stripe = getStripeClient();
  const signature = req.headers["stripe-signature"];
  let event;
  try {
    // req.rawBody: the Functions Framework preserves the raw request body
    // specifically for this — Stripe's signature is computed over the
    // exact bytes it sent, so verifying against anything JSON-parsed
    // (even if byte-identical once stringified) would fail.
    event = stripe.webhooks.constructEvent(req.rawBody, signature, process.env.STRIPE_WEBHOOK_SECRET);
  } catch (err) {
    console.error("Stripe webhook signature verification failed:", err.message);
    res.status(400).send(`Webhook signature verification failed: ${err.message}`);
    return;
  }

  try {
    if (SUBSCRIPTION_EVENTS.has(event.type)) {
      // Train Solo Plus / All Access (functions/soloSubscriptions.js): re-read
      // the customer's subscriptions from Stripe and rewrite their
      // entitlement — a failed payment (past_due) or a cancellation that's
      // run out reads as Free straight away.
      const obj = event.data.object;
      const customerId = typeof obj.customer === "string" ? obj.customer : obj.customer?.id;
      const uid = obj.metadata?.soloUserId || obj.subscription_details?.metadata?.soloUserId || obj.client_reference_id || null;
      await solo.syncStripeCustomer(db, stripe, customerId, uid);
    } else if (event.type === "checkout.session.completed") {
      const session = event.data.object;
      const soloUserId = session.metadata?.soloUserId;
      const programId = session.metadata?.programId;
      if (session.mode === "subscription") {
        await solo.syncStripeCustomer(db, stripe, session.customer, session.client_reference_id || soloUserId || null);
      } else if (soloUserId && programId) {
        // Paid single program (#186): recorded once, never reset by a
        // repeated or late delivery (recordProgramPurchase).
        const r = await solo.recordProgramPurchase(db, session);
        if (r.skipped) console.warn("program checkout not recorded:", session.id, r.skipped);
      } else {
        console.error("checkout.session.completed missing soloUserId/programId metadata:", session.id);
      }
    } else if (event.type === "checkout.session.async_payment_succeeded") {
      // A delayed payment method that has now cleared (#186).
      await solo.recordProgramPurchase(db, event.data.object);
    } else if (event.type === "charge.refunded") {
      const charge = event.data.object;
      const paymentIntentId = typeof charge.payment_intent === "string" ? charge.payment_intent : null;
      // Partial refunds send this event too; only a full refund takes the
      // program away (#214).
      if (paymentIntentId && solo.chargeFullyRefunded(charge)) {
        const snap = await db.collection("soloPurchases").where("stripePaymentIntentId", "==", paymentIntentId).limit(1).get();
        if (!snap.empty) {
          await snap.docs[0].ref.update({ refunded: true, refundedAt: Date.now() });
        }
      }
    }
  } catch (err) {
    // 500 so Stripe delivers it again (#158). Every handler above re-reads
    // or merges (syncStripeCustomer re-reads the customer's subscriptions;
    // the purchase write is keyed and merged), so a retry can't double
    // anything — while acking a failed one left a payment, renewal, failed
    // payment or cancel never reaching the member's entitlement. Stripe
    // stops retrying by itself after a few days.
    console.error("Error handling Stripe webhook event:", event.type, err.message);
    res.status(500).send("Processing failed");
    return;
  }

  res.json({ received: true });
});

// ---------------------------------------------------------------------
// Train Solo subscriptions: Free / Plus / All Access (ROADMAP.txt step 2,
// logic in soloSubscriptions.js). Website purchases go through Stripe
// (below); iPhone purchases through Apple + RevenueCat (1.0.4's native
// bridge) and soloRevenueCatWebhook.
// ---------------------------------------------------------------------
const solo = require("./soloSubscriptions");

async function soloEntitlementOf(uid) {
  const snap = await db.collection("soloEntitlements").doc(uid).get();
  return snap.exists ? snap.data() : {};
}

// Website subscription checkout. Returns { url } for a new Stripe Checkout,
// or { changed: true } after moving an existing Stripe subscription to the
// new plan (charged/credited pro rata), or { already: "stripe"|"apple" } /
// { manageInApple: true } when there's nothing to buy here.
exports.createSoloSubscriptionCheckout = onCall(async (request) => {
  const uid = request.auth?.uid;
  if (!uid) throw new HttpsError("unauthenticated", "Sign in required.");
  if (!stripeConfigured()) throw new HttpsError("failed-precondition", "Payments aren't configured yet.");
  const { plan, returnOrigin } = request.data || {};
  if (!solo.PLANS[plan]) throw new HttpsError("invalid-argument", "Unknown plan.");
  if (!isAllowedReturnOrigin(returnOrigin)) throw new HttpsError("invalid-argument", "Invalid returnOrigin.");
  const profile = await db.collection("soloUsers").doc(uid).get();
  if (!profile.exists) throw new HttpsError("failed-precondition", "Finish setting up your account first.");

  const entitlement = await soloEntitlementOf(uid);
  const decision = solo.checkoutDecision(entitlement, plan);
  if (decision.action === "already") return { already: decision.store };
  if (decision.action === "apple") return { manageInApple: true };

  const stripe = getStripeClient();
  try {
    const priceId = await solo.ensurePrice(stripe, plan);
    if (decision.action === "change") {
      const sub = await stripe.subscriptions.retrieve(decision.subscriptionId);
      await stripe.subscriptions.update(sub.id, {
        items: [{ id: sub.items.data[0].id, price: priceId }],
        proration_behavior: "always_invoice",
        cancel_at_period_end: false,
        metadata: { ...sub.metadata, soloUserId: uid, plan },
      });
      await solo.syncStripeCustomer(db, stripe, typeof sub.customer === "string" ? sub.customer : sub.customer.id, uid);
      return { changed: true };
    }
    // One payable subscription checkout per account (#158).
    if ((await solo.priorCheckout(db, stripe, uid, "subscription").catch(() => ({}))).alreadyPaid) return { already: "stripe" };
    const user = await getAuth().getUser(uid);
    const session = await stripe.checkout.sessions.create({
      mode: "subscription",
      line_items: [{ price: priceId, quantity: 1 }],
      client_reference_id: uid,
      ...(entitlement.stripeCustomerId ? { customer: entitlement.stripeCustomerId } : { customer_email: user.email || undefined }),
      subscription_data: {
        metadata: { soloUserId: uid, plan },
        ...(decision.trialDays > 0 ? { trial_period_days: decision.trialDays } : {}),
      },
      metadata: { soloUserId: uid, plan },
      allow_promotion_codes: true,
      // session_id: the app unlocks from this checkout at once (#181).
      success_url: `${returnOrigin}/solo/home?subscribed=${encodeURIComponent(plan)}&session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${returnOrigin}/solo/home?subscribe=cancelled`,
    });
    await solo.rememberCheckout(db, uid, "subscription", session.id).catch((err) => console.error("rememberCheckout failed", uid, err.message));
    return { url: session.url };
  } catch (err) {
    console.error("createSoloSubscriptionCheckout failed:", err.message);
    throw new HttpsError("internal", `Stripe error: ${err.message}`);
  }
});

// Stripe's hosted page to update the card, see invoices or cancel (website
// subscribers only; Apple subscribers manage theirs in iPhone Settings).
exports.createSoloBillingPortal = onCall(async (request) => {
  const uid = request.auth?.uid;
  if (!uid) throw new HttpsError("unauthenticated", "Sign in required.");
  if (!stripeConfigured()) throw new HttpsError("failed-precondition", "Payments aren't configured yet.");
  const { returnOrigin } = request.data || {};
  if (!isAllowedReturnOrigin(returnOrigin)) throw new HttpsError("invalid-argument", "Invalid returnOrigin.");
  const { stripeCustomerId } = await soloEntitlementOf(uid);
  if (!stripeCustomerId) throw new HttpsError("failed-precondition", "No website subscription on this account.");
  try {
    const session = await getStripeClient().billingPortal.sessions.create({ customer: stripeCustomerId, return_url: `${returnOrigin}/solo/home?soloTab=profile&billing=returned` });
    return { url: session.url };
  } catch (err) {
    console.error("createSoloBillingPortal failed:", err.message);
    throw new HttpsError("internal", `Stripe error: ${err.message}`);
  }
});

// Re-reads the customer's subscriptions from both stores now — called by the
// app right after an in-app purchase or restore (the webhook can lag), and
// from Profile's "Restore purchases".
exports.syncSoloEntitlement = onCall(async (request) => {
  const uid = request.auth?.uid;
  if (!uid) throw new HttpsError("unauthenticated", "Sign in required.");
  try {
    await solo.syncApple(db, uid);
    let { stripeCustomerId } = await soloEntitlementOf(uid);
    // Straight back from a website checkout (#181): the checkout names the
    // customer before Stripe's webhook has stored it on the entitlement.
    const checkoutSessionId = request.data?.checkoutSessionId;
    if (checkoutSessionId && stripeConfigured()) {
      const fromCheckout = await solo.customerFromCheckout(getStripeClient(), checkoutSessionId, uid);
      if (fromCheckout) stripeCustomerId = fromCheckout;
    }
    if (stripeCustomerId && stripeConfigured()) await solo.syncStripeCustomer(db, getStripeClient(), stripeCustomerId, uid);
  } catch (err) {
    console.error("syncSoloEntitlement failed:", uid, err.message);
    throw new HttpsError("internal", "Couldn't check your subscription — try again.");
  }
  return { tier: (await soloEntitlementOf(uid)).tier || "free" };
});

// Account deletion: a website subscription is cancelled now (so a deleted
// account is never charged again) and the entitlement removed. An Apple
// subscription can only be cancelled by the customer in iPhone Settings —
// the app tells them so before they delete.
exports.cancelSoloSubscriptionsForDeletion = onCall(async (request) => {
  const uid = request.auth?.uid;
  if (!uid) throw new HttpsError("unauthenticated", "Sign in required.");
  const { stripeCustomerId } = await soloEntitlementOf(uid);
  if (stripeCustomerId && stripeConfigured()) {
    const stripe = getStripeClient();
    const subs = await stripe.subscriptions.list({ customer: stripeCustomerId, status: "all", limit: 20 });
    for (const sub of subs.data) {
      if (sub.metadata?.soloUserId === uid && !["canceled", "incomplete_expired"].includes(sub.status)) {
        await stripe.subscriptions.cancel(sub.id);
      }
    }
  }
  await db.collection("soloEntitlements").doc(uid).delete();
  await db.collection("soloCheckoutSessions").doc(uid).delete().catch(() => {});
  return { ok: true };
});

// RevenueCat → us, for every Apple subscription event (purchase, renewal,
// cancellation, billing issue, expiry, refund, transfer). RevenueCat sends
// the Authorization header value set in its dashboard; anything else is
// rejected. The event only says WHO changed — their current entitlements
// are then read from RevenueCat's API (syncApple), so a replayed, reordered
// or forged-looking event can never grant more than RevenueCat itself says.
exports.soloRevenueCatWebhook = onRequest(async (req, res) => {
  const expected = process.env.REVENUECAT_WEBHOOK_AUTH;
  if (!solo.revenueCatConfigured() || !expected || expected === "not-configured-yet") {
    res.status(503).send("Not configured.");
    return;
  }
  if (req.method !== "POST" || req.headers.authorization !== expected) {
    res.status(401).send("Unauthorized");
    return;
  }
  const ev = req.body?.event || {};
  const ids = new Set([ev.app_user_id, ev.original_app_user_id, ...(ev.transferred_from || []), ...(ev.transferred_to || [])]);
  for (const id of ids) {
    if (typeof id !== "string" || !id || id.startsWith("$RCAnonymousID")) continue;
    try {
      await solo.syncApple(db, id);
    } catch (err) {
      // 500 so RevenueCat retries later.
      console.error("RevenueCat sync failed:", id, err.message);
      res.status(500).send("Sync failed");
      return;
    }
  }
  res.json({ received: true });
});

// Free: 3 saved sessions, checked on the server too (#159,
// functions/soloSessionLimit.js) — the app's own limit can be skipped with a
// direct write, and rules can't count documents.
const { onDocumentCreated } = require("firebase-functions/v2/firestore");
const { enforceFreeSessionLimit } = require("./soloSessionLimit");
exports.soloFreeSessionLimit = onDocumentCreated("soloCustomSessions/{id}", async (event) => {
  if (!event.data) return;
  try {
    await enforceFreeSessionLimit(db, event.data);
  } catch (err) {
    console.error("soloFreeSessionLimit failed", event.params?.id, err.message);
  }
});

// Train Solo training partners (#234, functions/soloPartners.js): the Team
// week activity docs and "your move" pushes. Best-effort, never retried.
const { onDocumentWritten, onDocumentDeleted } = require("firebase-functions/v2/firestore");
const soloPartners = require("./soloPartners");
exports.soloPartnerLogWritten = onDocumentWritten("soloWorkoutLogs/{id}", async (event) => {
  try {
    await soloPartners.onSoloLogWritten(db, messaging, {
      before: event.data?.before?.exists ? event.data.before.data() : null,
      after: event.data?.after?.exists ? event.data.after.data() : null,
      logId: event.params.id,
    });
  } catch (err) {
    console.error("soloPartnerLogWritten failed", event.params?.id, err.message);
  }
});
exports.soloPartnerPairCreated = onDocumentCreated("soloPartners/{id}", async (event) => {
  if (!event.data) return;
  try {
    await soloPartners.onPairCreated(db, messaging, event.data);
  } catch (err) {
    console.error("soloPartnerPairCreated failed", event.params?.id, err.message);
  }
});
exports.soloPartnerUserDeleted = onDocumentDeleted("soloUsers/{uid}", async (event) => {
  try {
    await soloPartners.onSoloUserDeleted(db, event.params.uid);
  } catch (err) {
    console.error("soloPartnerUserDeleted failed", event.params?.uid, err.message);
  }
});

// Coach push notifications for coached clients' activity (#215,
// functions/coachActivityNotify.js). Each has its own switch in the coach
// console; best-effort, never retried.
const { notifyCoachOfActivity } = require("./coachActivityNotify");
const coachActivityTrigger = (path, kind) =>
  onDocumentCreated(path, async (event) => {
    if (!event.data) return;
    try {
      await notifyCoachOfActivity(db, notifyUser, kind, event.data.data());
    } catch (err) {
      console.error(`coach ${kind} notification failed`, event.params?.id, err.message);
    }
  });
exports.notifyCoachWorkoutLogged = coachActivityTrigger("workoutLogs/{id}", "workout");
exports.notifyCoachProgressPhoto = coachActivityTrigger("progressPhotos/{id}", "photo");
exports.notifyCoachWeighIn = coachActivityTrigger("weighIns/{id}", "weighIn");

// Coach console → Train Solo → Subscriptions: add or remove a test account
// (by its Train Solo email) that sees the tiers before launch.
exports.setSoloTestAccount = onCall(async (request) => {
  await requireCoach(request.auth?.uid);
  const email = String(request.data?.email || "").trim().toLowerCase();
  const add = request.data?.add !== false;
  if (!email) throw new HttpsError("invalid-argument", "Enter the account's email.");
  let user;
  try {
    user = await adminAuth.getUserByEmail(email);
  } catch {
    throw new HttpsError("not-found", "No account with that email.");
  }
  const profile = await db.collection("soloUsers").doc(user.uid).get();
  if (!profile.exists) throw new HttpsError("not-found", "That email isn't a Train Solo account.");
  const { FieldValue } = require("firebase-admin/firestore");
  const op = add ? FieldValue.arrayUnion : FieldValue.arrayRemove;
  await db.collection("settings").doc("soloMonetisation").set({ testUids: op(user.uid), testEmails: op(email) }, { merge: true });
  return { ok: true, uid: user.uid };
});
