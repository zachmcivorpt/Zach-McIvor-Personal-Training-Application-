import React, { createContext, useContext, useEffect, useMemo, useState } from "react";
import {
  onAuthStateChanged,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signOut,
  EmailAuthProvider,
  reauthenticateWithCredential,
  verifyBeforeUpdateEmail,
} from "firebase/auth";
import {
  collection,
  doc,
  setDoc,
  updateDoc,
  deleteDoc,
  getDoc,
  getDocs,
  getDocFromCache,
  query,
  where,
  documentId,
  onSnapshot,
  writeBatch,
  deleteField,
  arrayRemove,
} from "firebase/firestore";
import { httpsCallable } from "firebase/functions";
import { auth, db as firestore, functions } from "./firebase";
import { nameConfirmed, bulkConfirmed, deleteConfirmed, deviceLabel } from "./clientRemoval";
import { sendResetEmail } from "./passwordReset";
import { inviteCode } from "./id";
import { SEED_EXERCISES, SEED_PROGRAMS } from "./seed";
import { muscleCorrections, canonicalMuscleFields } from "./exerciseMuscles";
import { COACH_SETUP_CODE } from "./config";
import { localDateKey } from "./dateKey";
import { detectNoteContext } from "./apexInsights";
import { removedMemberIds } from "./groupMembership";
import { workoutLogDocId } from "./workoutLogId";
import { pickBestFoodForBarcode } from "./barcodeLookup";
// From foodUnits.js specifically, not foodDatabase.js — that file's full
// FOOD_DATABASE array is deliberately dynamically imported elsewhere in
// this file (see importBuiltInFoods) to keep it out of the main bundle; a
// static import from foodDatabase.js itself would defeat that.
import { sanitizeFoodUnits } from "./foodUnits";
import { savedOrQueued, SAVED, localFirst } from "./offlineWrite";
import { optionalImport } from "./optionalImport";

// Collections whose live listener has had at least one answer from the
// server this session (not just the phone's cache). setNutritionForDate
// uses it to know that a day missing from the phone's copy really doesn't
// exist yet, so it can save straight away instead of asking the server.
const serverSyncedKeys = new Set();
// One save at a time per nutrition day, so two quick logs (a food then a
// water tap, a scan right after a quick-add) each build on the other.
const nutritionDayQueue = new Map();

// Firestore rejects any field whose value is `undefined` (setDoc/updateDoc
// throw synchronously with "Unsupported field value: undefined"), and old
// exercise rows saved before a field like restSeconds existed can still
// carry one. A JSON round-trip drops every undefined recursively, so a
// workout with a couple of legacy rows in it can't silently fail to save.
function stripUndefined(obj) {
  return JSON.parse(JSON.stringify(obj));
}

const DEFAULT_HABIT_PRESETS = [
  { id: "hp_steps", label: "12,000 steps" },
  { id: "hp_mobility", label: "Do your Mobility" },
  { id: "hp_nutrition", label: "Log your Nutrition" },
  { id: "hp_sleep", label: "Sleep 7+ Hours" },
];

const DEFAULT_WELCOME_MESSAGE = {
  text: [
    "Hi {name},",
    "",
    "Welcome to the app! Have a look around and familiarise yourself with everything — your training, progress tracking and other resources are all in there.",
    "",
    "I've also attached your Nutritional Tracking Guide as a PDF. Have a read through when you get a chance, and we'll go through anything you're unsure about.",
    "",
    "Looking forward to getting started!",
    "",
    "Zach McIvor",
    "Zach McIvor Personal Training",
  ].join("\n"),
  attachmentName: "",
  attachmentUrl: "",
  autoSend: false,
};

// Firebase Auth error codes -> the same plain-language messages the app
// showed when this was a localStorage-only login system.
function friendlyAuthError(err) {
  const code = err?.code || "";
  if (code.includes("invalid-credential") || code.includes("wrong-password") || code.includes("user-not-found")) {
    return "Incorrect email or password.";
  }
  if (code.includes("email-already-in-use")) return "That email is already registered.";
  if (code.includes("weak-password")) return "Choose a password with at least 6 characters.";
  if (code.includes("invalid-email")) return "That doesn't look like a valid email.";
  if (code.includes("network-request-failed")) return "Network error — check your connection and try again.";
  return err?.message || "Something went wrong. Please try again.";
}

// A fresh, never-written Firestore document id for a given collection —
// lets create-actions return the new record synchronously (matching how
// this app's ~40 call sites already use them) while the actual write
// happens in the background.
let uploadsLoaded = null;

function newDocId(name) {
  return doc(collection(firestore, name)).id;
}

// A client's own save failing used to be visible only to that client, as
// a toast — the coach had no way to know it happened short of the client
// screenshotting it and sending it over. Writes a lightweight record a
// coach can see on their Dashboard instead. Always fire-and-forget and
// silently swallowed on its own failure: logging that logging failed
// isn't worth cascading into another error, and must never block or
// surface on top of the real error the client already saw.
function logClientError(clientId, action, message) {
  try {
    const id = newDocId("errorLogs");
    setDoc(doc(firestore, "errorLogs", id), { id, clientId, action, message, createdAt: Date.now() }).catch(() => {});
  } catch {
    // ignore
  }
}

// Fires the push-notification side effect for an action that just wrote
// to Firestore — calls the Vercel serverless function at /api/notify
// (see api/notify.js), which re-reads the real doc with the Admin SDK and
// sends the notification. This is the no-Blaze-required replacement for
// functions/index.js's Firestore-triggered Cloud Functions
// (onNewMessage/onNewGroupMessage/onMealPlanChanged/onClientPhaseChanged/
// onNewCheckIn) — same effect, just called directly after the write that
// used to trigger them, instead of Firestore triggering them itself.
// Always best-effort: a failed or slow notify call never blocks or
// surfaces an error for the action that triggered it, same as every other
// fire-and-forget Firestore write in this file.
async function pushNotify(kind, payload) {
  try {
    const idToken = await auth.currentUser?.getIdToken();
    if (!idToken) return;
    await fetch("/api/notify", {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${idToken}` },
      body: JSON.stringify({ kind, ...payload }),
    });
  } catch (err) {
    console.error(`pushNotify(${kind}) failed:`, err);
  }
}

// Counterpart to pushNotify above, for the one-time re-key a freshly
// activated client's pre-activation data needs — see api/client-activated.js
// and the matching functions/index.js onClientActivated this replaces.
async function pushClientActivated(uid, oldId) {
  try {
    const idToken = await auth.currentUser?.getIdToken();
    if (!idToken) return;
    await fetch("/api/client-activated", {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${idToken}` },
      body: JSON.stringify({ uid, oldId }),
    });
  } catch (err) {
    console.error("pushClientActivated failed:", err);
  }
}

// One-time seed of the shared exercise/program library into a brand new
// Firebase project, so a freshly created coach account isn't empty —
// mirrors what loadDb() used to default to under localStorage.
async function seedCoachData() {
  try {
    const exBatch = writeBatch(firestore);
    // Seeded with each exercise's movement muscles (#149).
    SEED_EXERCISES.forEach((ex) => exBatch.set(doc(firestore, "exercises", ex.id), { ...ex, ...canonicalMuscleFields(ex) }));
    await exBatch.commit();
    const progBatch = writeBatch(firestore);
    SEED_PROGRAMS.forEach((p) => progBatch.set(doc(firestore, "programs", p.id), p));
    await progBatch.commit();
  } catch (err) {
    console.error("seedCoachData failed:", err);
  }
}

// Every collection that tags its rows with a plain `clientId` field (as
// opposed to using the id as the doc's own key, or an array like
// challenges' participantIds) — used by migrateClientId below.
const CLIENT_ID_COLLECTIONS = [
  "workoutLogs",
  "messages",
  "workoutComments",
  "progressPhotos",
  "savedMeals",
  "habits",
  "clientPhases",
  "formSchedules",
  "formResponses",
  "clientNotes",
  "clientContext",
  "weighIns",
  "scheduledWorkouts",
  "bodyStatsSchedules",
  "notifications",
  "nutritionLogs",
  "bodyMetrics",
  "mealPlans",
  "videoFeedback",
];

// A not-yet-activated client's doc id is their email — the only id that
// can exist before Firebase Auth mints their real uid (see
// activateAccount's comment below). If a coach uses "View as Client" to
// log something for them before then, and then renames that pending
// invite's email, the id changes again and that history needs to follow —
// a plain field update works here since this always runs under the
// coach's own already-fully-privileged session. (Activation itself —
// email id -> real uid — is migrated separately, server-side with the
// Admin SDK, by functions/index.js's onClientActivated: this client-side
// helper can't be reused there because that migration has to run in the
// brand new client's own session, which most of these collections don't
// grant write access to at all.) Best-effort: never blocks the rename.
async function migrateClientId(oldId, newId) {
  if (!oldId || !newId || oldId === newId) return;
  try {
    for (const name of CLIENT_ID_COLLECTIONS) {
      const snap = await getDocs(query(collection(firestore, name), where("clientId", "==", oldId)));
      if (!snap.docs.length) continue;
      const batch = writeBatch(firestore);
      snap.docs.forEach((d) => batch.update(d.ref, { clientId: newId }));
      await batch.commit();
    }
    // habitLog is one doc PER CLIENT, keyed by doc id rather than a
    // clientId field, so it needs an actual copy instead of a field update.
    const habitLogSnap = await getDoc(doc(firestore, "habitLog", oldId));
    if (habitLogSnap.exists()) {
      await setDoc(doc(firestore, "habitLog", newId), habitLogSnap.data(), { merge: true });
      await deleteDoc(doc(firestore, "habitLog", oldId));
    }
  } catch (err) {
    console.error(`migrateClientId ${oldId} -> ${newId} failed:`, err);
  }
}

const AppCtx = createContext(null);

// See the profile effect in AppProvider. The role is also read on its own
// by src/App.jsx at startup to start loading the right screen's code early.
export const PROFILE_CACHE_KEY = "apexProfileCache";
function readCachedProfile() {
  try {
    return JSON.parse(localStorage.getItem(PROFILE_CACHE_KEY) || "null");
  } catch {
    return null;
  }
}
// "View as Client" survives the page being reloaded (#230): iOS can rebuild
// the web view when the coach leaves the app, which used to drop them back
// on the client's overview. Kept on the phone with the coach's uid, cleared
// when they leave View as Client or sign out.
export const VIEW_AS_KEY = "apexViewAsClient";
function readViewAs() {
  try {
    const v = JSON.parse(localStorage.getItem(VIEW_AS_KEY) || "null");
    return v && v.coachUid && v.clientId ? v : null;
  } catch {
    return null;
  }
}
function writeViewAs(v) {
  try {
    if (v) localStorage.setItem(VIEW_AS_KEY, JSON.stringify(v));
    else localStorage.removeItem(VIEW_AS_KEY);
  } catch {
    // Storage unavailable: View as Client just won't survive a reload.
  }
}
// Where the coach goes back to after View as Client (#247): the client page
// (and its tab) they started from, so leaving is instant instead of a fresh
// Overview. Kept on the phone (the console is a separate screen), read by
// CoachShell when it opens, then cleared.
export const VIEW_AS_RETURN_KEY = "apexViewAsReturn";
export function peekViewAsReturn(coachUid) {
  try {
    const v = JSON.parse(localStorage.getItem(VIEW_AS_RETURN_KEY) || "null");
    return v && v.coachUid === coachUid ? v : null;
  } catch {
    return null;
  }
}
export function clearViewAsReturn() {
  try {
    localStorage.removeItem(VIEW_AS_RETURN_KEY);
  } catch {}
}
function writeCachedProfile(profile) {
  try {
    if (profile) localStorage.setItem(PROFILE_CACHE_KEY, JSON.stringify(profile));
    else localStorage.removeItem(PROFILE_CACHE_KEY);
  } catch {
    // Storage full or unavailable: the app just waits for the live read.
  }
}

export function AppProvider({ children }) {
  const [authUser, setAuthUser] = useState(undefined); // undefined = still checking, null = signed out
  const [profile, setProfile] = useState(null); // users/{uid} doc for whoever is signed in
  // #356: why the profile isn't coming — "missing" (server: no doc) or
  // "error" (the read failed). null while it's simply loading.
  const [profileProblem, setProfileProblem] = useState(null);
  const [raw, setRaw] = useState({}); // aggregated Firestore snapshots, keyed by our own names

  useEffect(() => onAuthStateChanged(auth, (u) => setAuthUser(u)), []);

  // The signed-in user's own profile doc — this is also how we learn their role.
  // The last copy is also kept on the phone (PROFILE_CACHE_KEY) and used the
  // moment Firebase confirms the same account is still signed in, so a cold
  // open goes straight to the app instead of waiting on this read first;
  // the live snapshot then replaces it.
  useEffect(() => {
    if (!authUser) {
      setProfile(null);
      // Only a confirmed sign-out clears it, not the initial "still checking".
      if (authUser === null) writeCachedProfile(null);
      return;
    }
    const cached = readCachedProfile();
    if (cached?.id === authUser.uid) setProfile(cached);
    setProfileProblem(null);
    return onSnapshot(
      doc(firestore, "users", authUser.uid),
      (snap) => {
        // "Not in the on-phone cache" (e.g. opened offline) isn't "deleted" —
        // keep the saved copy until the server actually answers.
        if (!snap.exists() && snap.metadata?.fromCache && cached?.id === authUser.uid) return;
        const next = snap.exists() ? { id: snap.id, ...snap.data() } : null;
        // #356: the server says there's no profile for this login — the
        // loading screen says so (after its wait) instead of waiting forever.
        setProfileProblem(next || snap.metadata?.fromCache ? null : "missing");
        setProfile(next);
        writeCachedProfile(next);
      },
      (err) => {
        // #356: a refused / failed read ends the listener for good. Without
        // this the app sat on its loading screen forever (no profile ever
        // came), which the iPhone app never recovers (it's a loading screen).
        console.error("profile listener failed:", err);
        setProfileProblem("error");
      }
    );
  }, [authUser]);

  const role = profile?.role;

  // Every exercise's Primary / Secondary Muscles follow its movement
  // (#149, src/lib/exerciseMuscles.js) — shared by the coach console and
  // Train Solo. When the coach console opens, any exercise whose stored
  // muscles differ is corrected (only those are written, so it's a no-op
  // once done). One the coach set by hand in the editor (musclesSource
  // "manual") is left alone.
  const musclesCheckedRef = React.useRef(false);
  useEffect(() => {
    if (role !== "coach" || musclesCheckedRef.current) return;
    const list = raw.exercises;
    if (!Array.isArray(list) || list.length === 0) return;
    musclesCheckedRef.current = true;
    const fixes = muscleCorrections(list.filter((ex) => ex.musclesSource !== "manual"));
    if (!fixes.length) return;
    (async () => {
      for (let i = 0; i < fixes.length; i += 400) {
        const batch = writeBatch(firestore);
        fixes.slice(i, i + 400).forEach(({ id, fields }) => batch.update(doc(firestore, "exercises", id), fields));
        await batch.commit();
      }
    })().catch((err) => {
      console.error("exercise muscles correction failed:", err);
      musclesCheckedRef.current = false;
    });
  }, [role, raw.exercises]);

  // Keeps settings/coachProfile (public, readable by clients) in sync with
  // the coach's real users/{uid} doc whenever their name or avatar changes.
  useEffect(() => {
    if (role !== "coach" || !profile) return;
    setDoc(doc(firestore, "settings", "coachProfile"), { name: profile.name || "", avatarUrl: profile.avatarUrl || null }, { merge: true }).catch(
      (err) => console.error("coachProfile mirror failed:", err)
    );
  }, [role, profile]);

  // The "Last active" a coach sees on a client's profile needs to reflect
  // actual app USE, not just the last time Firebase Auth confirmed a real
  // sign-in (lastLoginAt, written once by login()/activateAccount()) — a
  // session persists for weeks without ever re-authenticating, so a client
  // who opens the app every single day could still show a stale date from
  // whenever they first signed in weeks ago. lastActiveAt instead gets
  // written the moment a client's session is confirmed on every cold open,
  // again whenever the app is brought back to the foreground (closed and
  // reopened, or switched back to from another app), and periodically while
  // a single session stays open for a while — throttled to at most once
  // every couple of minutes, never a write per render or per
  // visibility-event flicker. Gated on role === "client" specifically (not
  // just "signed in") so a coach browsing via "View as Client" — where the
  // authenticated user is still the coach, profile.role stays "coach" — can
  // never overwrite the real client's own last-active timestamp.
  useEffect(() => {
    if (role !== "client" || !authUser) return;
    const uid = authUser.uid;
    const MIN_INTERVAL_MS = 2 * 60 * 1000;
    let lastWriteAt = 0;
    function markActive() {
      const now = Date.now();
      if (now - lastWriteAt < MIN_INTERVAL_MS) return;
      lastWriteAt = now;
      updateDoc(doc(firestore, "users", uid), { lastActiveAt: now }).catch(() => {});
    }
    markActive();
    function onVisible() {
      if (document.visibilityState === "visible") markActive();
    }
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", onVisible);
    const interval = setInterval(() => {
      if (document.visibilityState === "visible") markActive();
    }, MIN_INTERVAL_MS);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", onVisible);
      clearInterval(interval);
    };
  }, [role, authUser]);

  const [dbReady, setDbReady] = useState(false);
  // A coach's `dbReady` above only flips once EVERY watched collection has
  // reported in — for a coach with any real history that means the roster
  // sits on "Loading your clients…" until the biggest collection (workout
  // logs, messages, notifications, all unfiltered across every client ever)
  // finishes, even though the roster itself only needs `users`. This is a
  // narrower flag scoped to just that, so the client list can render the
  // moment its own data is in instead of waiting on everything else.
  const [usersReady, setUsersReady] = useState(false);

  useEffect(() => {
    const unsubs = [];
    let cancelled = false;
    setDbReady(false);
    setUsersReady(false);
    // Tracks every collection/doc this run of the effect subscribed to, so
    // the rest of the app can tell "still loading" apart from "genuinely
    // empty" — without this, a page refresh that catches a listener before
    // its first snapshot arrives (or an ID-token refresh that makes one
    // error out for a moment) rendered exactly like a real empty result:
    // "No clients yet" on the coach's roster, "Nothing scheduled" on a
    // client's calendar — even though the data was never actually lost.
    const pendingKeys = new Set();
    serverSyncedKeys.clear();
    function markReceived(key) {
      if (key === "users") setUsersReady(true);
      if (pendingKeys.delete(key) && pendingKeys.size === 0) setDbReady(true);
    }

    // A snapshot listener that errors (most commonly a token refresh
    // racing the very first permission check right after sign-in) used to
    // just log and give up for good, silently freezing that collection at
    // whatever it last had — which for a fresh reload is nothing. Retrying
    // with backoff instead of leaving it dead means a transient error
    // recovers on its own instead of needing a second manual reload.
    function subscribeWithRetry(subscribe) {
      let delay = 1000;
      let unsub = null;
      function attempt() {
        unsub = subscribe(
          () => {
            delay = 1000;
          },
          () => {
            if (cancelled) return;
            setTimeout(() => {
              if (cancelled) return;
              unsub?.();
              attempt();
            }, delay);
            delay = Math.min(delay * 2, 16000);
          }
        );
      }
      attempt();
      unsubs.push(() => unsub?.());
    }

    // trackServerSync: also note when the server (not just the phone's
    // cache) has answered — a metadata-only snapshot for that is used for
    // the note alone, never re-rendering the app with identical data.
    function watch(name, key, constraints, { trackServerSync = false } = {}) {
      pendingKeys.add(key);
      const colRef = collection(firestore, name);
      const q = constraints?.length ? query(colRef, ...constraints) : colRef;
      let haveData = false;
      subscribeWithRetry((onOk, onErr) =>
        onSnapshot(
          q,
          ...(trackServerSync ? [{ includeMetadataChanges: true }] : []),
          (snap) => {
            onOk();
            if (trackServerSync && !snap.metadata?.fromCache) serverSyncedKeys.add(key);
            if (trackServerSync && haveData && typeof snap.docChanges === "function" && snap.docChanges().length === 0) return;
            haveData = true;
            setRaw((r) => ({ ...r, [key]: snap.docs.map((d) => ({ id: d.id, ...d.data() })) }));
            markReceived(key);
          },
          (err) => {
            console.error(`listener ${name} failed, retrying:`, err);
            markReceived(key);
            onErr();
          }
        )
      );
    }
    function watchDoc(collectionName, docId, key, fallback) {
      pendingKeys.add(key);
      subscribeWithRetry((onOk, onErr) =>
        onSnapshot(
          doc(firestore, collectionName, docId),
          (snap) => {
            onOk();
            setRaw((r) => ({ ...r, [key]: snap.exists() ? snap.data() : fallback }));
            markReceived(key);
          },
          (err) => {
            console.error(`listener ${collectionName}/${docId} failed, retrying:`, err);
            markReceived(key);
            onErr();
          }
        )
      );
    }

    // Readable before sign-in — lets the Login screen know whether to show
    // "create the coach account" or a normal sign-in form, and lets
    // activateAccount() send the auto-welcome message the moment a brand
    // new client account is created (before its role/profile has loaded).
    watchDoc("settings", "appMeta", "appMeta", { hasCoach: false });
    watchDoc("settings", "welcomeMessage", "welcomeMessage", DEFAULT_WELCOME_MESSAGE);
    // A real client's `users` listener only ever returns their own doc (see
    // the role==="client" branch below), so they have no way to look up the
    // coach's name/avatar for things like the client-app chat bubble. This
    // small public mirror doc is the workaround.
    watchDoc("settings", "coachProfile", "coachProfile", { name: "", avatarUrl: null });
    // Coach-customizable branding (login background photo + app logo) —
    // public/pre-auth for the same reason as the two docs above: the login
    // screen itself needs the background image before anyone signs in.
    watchDoc("settings", "appDesign", "appDesign", { loginBackgroundUrl: null, loginBackgroundType: null, appLogoUrl: null });
    // Train Solo's own, separate accent-colour setting — see
    // firestore.rules' settings/soloBranding comment for why this is its
    // own doc rather than a field on appDesign above.
    watchDoc("settings", "soloBranding", "soloBranding", { accent: "blue" });
    // Train Solo subscriptions launch switch (src/solo/soloAccess.js).
    watchDoc("settings", "soloMonetisation", "soloMonetisation", { live: false, testUids: [], testEmails: [] });

    if (!authUser || !role) return () => unsubs.forEach((u) => u());

    // Shared library data — every signed-in user (coach or client) can read it.
    watch("exercises", "exercises");
    watch("programs", "programs");
    // Train Solo's own program catalogue — public read (see
    // firestore.rules), kept in `raw` for the coach console's Train Solo
    // section. Never merged with/into `programs` above; that collection
    // stays exclusively Coaching's.
    watch("soloProgramCategories", "soloProgramCategories");
    watch("soloPrograms", "soloPrograms");
    watch("masterWorkouts", "masterWorkouts");
    watch("masterMeals", "masterMeals");
    watch("customFoods", "customFoods");
    watch("habitPresets", "habitPresets");
    watch("forms", "forms");

    if (role === "coach") {
      // The full phases/days/exercises for every Solo program — coach-only
      // read (see firestore.rules' soloProgramContent block), kept separate
      // from the public soloPrograms doc so a customer can never read a
      // program's full content without a matching purchase. Only the coach
      // console uses it; a client's listener was refused and retried
      // forever (AppContext.coachOnlyListeners.test.jsx).
      watch("soloProgramContent", "soloProgramContent");
      watch("users", "users");
      watch("invites", "invites");
      watch("workoutLogs", "workoutLogs");
      watch("messages", "messages");
      watch("workoutComments", "workoutComments");
      watch("progressPhotos", "progressPhotos");
      watch("savedMeals", "savedMeals");
      watch("habits", "habits");
      watch("clientPhases", "clientPhases");
      watch("formSchedules", "formSchedules");
      watch("formResponses", "formResponses");
      // Published coach video feedback (#219) — drafts never reach here.
      watch("videoFeedback", "videoFeedback");
      watch("clientNotes", "clientNotes");
      watch("clientContext", "clientContext");
      watch("habitLog", "habitLog");
      watch("weighIns", "weighIns");
      watch("scheduledWorkouts", "scheduledWorkouts");
      watch("bodyStatsSchedules", "bodyStatsSchedules");
      watch("notifications", "notifications");
      watch("challenges", "challenges");
      watch("errorLogs", "errorLogs");
      // The coach watches every group/message unfiltered (same as
      // challenges above) — a client's own watch further down is scoped to
      // just the groups they're a member of.
      watch("groups", "groups");
      watch("groupMessages", "groupMessages");
      watch("nutritionLogs", "nutritionLogs", undefined, { trackServerSync: true });
      watch("bodyMetrics", "bodyMetrics");
      watch("mealPlans", "mealPlans");
      watch("liveSessions", "liveSessions");
    } else if (role === "client") {
      const uid = authUser.uid;
      watch("workoutLogs", "workoutLogs", [where("clientId", "==", uid)]);
      watch("messages", "messages", [where("clientId", "==", uid)]);
      watch("workoutComments", "workoutComments", [where("clientId", "==", uid)]);
      watch("progressPhotos", "progressPhotos", [where("clientId", "==", uid)]);
      watch("savedMeals", "savedMeals", [where("clientId", "==", uid)]);
      watch("habits", "habits", [where("clientId", "==", uid)]);
      watch("clientPhases", "clientPhases", [where("clientId", "==", uid)]);
      watch("formSchedules", "formSchedules", [where("clientId", "==", uid)]);
      watch("formResponses", "formResponses", [where("clientId", "==", uid)]);
      watch("videoFeedback", "videoFeedback", [where("clientId", "==", uid)]);
      watch("weighIns", "weighIns", [where("clientId", "==", uid)]);
      watch("scheduledWorkouts", "scheduledWorkouts", [where("clientId", "==", uid)]);
      watch("bodyStatsSchedules", "bodyStatsSchedules", [where("clientId", "==", uid)]);
      watch("nutritionLogs", "nutritionLogs", [where("clientId", "==", uid)], { trackServerSync: true });
      watch("bodyMetrics", "bodyMetrics", [where("clientId", "==", uid)]);
      watch("mealPlans", "mealPlans", [where("clientId", "==", uid)]);
      // liveSessions/{clientId} — unlike its neighbors above, this rule
      // checks the DOCUMENT PATH's id (doc id IS the client's uid), not a
      // `clientId` field on the document. A where("clientId", "==", uid)
      // filter can't satisfy a path-based rule — Firestore has no way to
      // prove a field matches the path wildcard for every possible result
      // of a collection query — so this client-side listener was denied
      // on every load, repeatedly, with a console error, never actually
      // resolving. Filtering by documentId() instead constrains the query
      // to exactly this client's own doc path, which does satisfy the rule.
      watch("liveSessions", "liveSessions", [where(documentId(), "==", uid)]);
      watch("challenges", "challenges", [where("participantIds", "array-contains", uid)]);
      // Same array-contains-membership shape as challenges above — only
      // the groups this client is actually in, and (since memberIds is
      // stamped onto every groupMessage at send time, not looked up live)
      // only the messages belonging to those groups.
      watch("groups", "groups", [where("memberIds", "array-contains", uid)]);
      watch("groupMessages", "groupMessages", [where("memberIds", "array-contains", uid)]);
      // clientNotes/clientContext intentionally NOT synced here — they're
      // the coach's private notes (and APEX's approved context derived from
      // them) about the client, never shown in the client app.
      pendingKeys.add("habitLog");
      subscribeWithRetry((onOk, onErr) =>
        onSnapshot(
          doc(firestore, "habitLog", uid),
          (snap) => {
            onOk();
            setRaw((r) => ({ ...r, habitLog: snap.exists() ? [{ id: uid, ...snap.data() }] : [{ id: uid }] }));
            markReceived("habitLog");
          },
          (err) => {
            console.error("listener habitLog failed, retrying:", err);
            markReceived("habitLog");
            onErr();
          }
        )
      );
    }

    return () => unsubs.forEach((u) => u());
  }, [authUser, role]);

  // Assembles every Firestore listener's output into the exact same shape
  // the rest of this app already expects (db.users, db.workoutLogs, ...) —
  // so components built against the old localStorage blob barely change.
  const db = useMemo(() => {
    // Editing a not-yet-activated client's Personal Details (or anything
    // else) before they've signed up writes to users/{email} as a "draft"
    // doc — see updateUser's comment. That draft doc has no name/email/etc,
    // just whatever fields were saved. It used to get concatenated in ahead
    // of the invite-derived synthetic row with the SAME id, so .find()
    // picked the nameless draft over the real invite data and any UI
    // reading client.name (e.g. SendLoginSheet) crashed outright. Now any
    // draft doc that matches a pending invite gets folded into that
    // invite's row instead of standing alone, so identity fields always
    // come from the invite while draft fields (age, height, etc.) still
    // show up.
    const draftsById = new Map((raw.users || []).map((u) => [u.id, u]));
    const usersFromAuth =
      role === "client"
        ? profile
          ? [profile]
          : []
        : (raw.users || []).filter((u) => !(raw.invites || []).some((inv) => inv.id === u.id));
    const usersFromInvites = (raw.invites || []).map((inv) => {
      const draft = draftsById.get(inv.id) || {};
      return {
        ...draft,
        id: inv.id,
        role: "client",
        name: inv.name,
        email: inv.email,
        username: inv.email,
        password: inv.code,
        status: "invited",
        loginSent: !!inv.loginSent,
        createdAt: inv.createdAt,
        assignedProgramId: draft.assignedProgramId ?? null,
        currentSessionIndex: 0,
        fitnessLevel: draft.fitnessLevel || "Beginner",
        streak: 0,
        _source: "invite",
      };
    });
    // Every consumer of `users` app-wide (roster search, messages list,
    // duplicate-username check, dashboards, ...) assumes name/username/email
    // are real strings and calls things like .toLowerCase() on them with no
    // guard. A single malformed/legacy record missing one of these used to
    // throw inside whatever list was rendering it — which doesn't just skip
    // that one row, it crashes the ENTIRE list (React aborts the whole
    // render), making every client look like they'd vanished at once even
    // though nothing was actually deleted. Normalizing right here, once, at
    // the single source every screen reads from, means no downstream screen
    // can ever be taken down by one bad record again.
    const allUsers = [...usersFromAuth, ...usersFromInvites].map((u) => ({
      ...u,
      name: u.name || "Unnamed client",
      username: u.username || u.email || u.id,
      email: u.email || "",
    }));
    // #313: Remove client archives (archivedAt) for 30 days instead of
    // deleting. Archived clients are kept out of every coach list and shown
    // only in Clients → Archived, where they can be restored.
    const users = role === "coach" ? allUsers.filter((u) => !u.archivedAt) : allUsers;
    const archivedClients = role === "coach" ? allUsers.filter((u) => u.archivedAt && u.role === "client") : [];

    function bucket(list, sortFn) {
      const out = {};
      for (const item of list || []) {
        const k = item.clientId;
        (out[k] = out[k] || []).push(item);
      }
      if (sortFn) Object.values(out).forEach((arr) => arr.sort(sortFn));
      return out;
    }

    // Same idea as bucket() above, but keyed by any field — groupMessages
    // buckets by groupId, not clientId, so the clientId-only helper above
    // doesn't fit it.
    function bucketBy(list, key, sortFn) {
      const out = {};
      for (const item of list || []) {
        const k = item[key];
        (out[k] = out[k] || []).push(item);
      }
      if (sortFn) Object.values(out).forEach((arr) => arr.sort(sortFn));
      return out;
    }

    return {
      users,
      archivedClients,
      exercises: raw.exercises?.length ? raw.exercises : SEED_EXERCISES,
      programs: raw.programs?.length ? raw.programs : SEED_PROGRAMS,
      soloProgramCategories: raw.soloProgramCategories || [],
      soloPrograms: raw.soloPrograms || [],
      soloProgramContent: raw.soloProgramContent || [],
      workoutLogs: bucket(raw.workoutLogs, (a, b) => b.date - a.date),
      nutritionLogs: bucket(raw.nutritionLogs, (a, b) => a.date.localeCompare(b.date)),
      messages: bucket(raw.messages, (a, b) => a.date - b.date),
      workoutComments: bucket(raw.workoutComments, (a, b) => a.date - b.date),
      progressPhotos: bucket(raw.progressPhotos, (a, b) => b.date - a.date),
      savedMeals: bucket(raw.savedMeals, (a, b) => b.createdAt - a.createdAt),
      habits: bucket(raw.habits, (a, b) => a.createdAt - b.createdAt),
      habitLog: Object.fromEntries((raw.habitLog || []).map(({ id, ...rest }) => [id, rest])),
      clientPhases: bucket(raw.clientPhases, (a, b) => (a.startDate || "").localeCompare(b.startDate || "")),
      masterWorkouts: raw.masterWorkouts || [],
      masterMeals: raw.masterMeals || [],
      customFoods: raw.customFoods || [],
      habitPresets: raw.habitPresets?.length ? raw.habitPresets : DEFAULT_HABIT_PRESETS,
      forms: raw.forms || [],
      formSchedules: bucket(raw.formSchedules),
      formResponses: bucket(raw.formResponses, (a, b) => b.date - a.date),
      // Newest first (#219).
      videoFeedback: bucket(raw.videoFeedback, (a, b) => (b.publishedAt || 0) - (a.publishedAt || 0)),
      welcomeMessage: raw.welcomeMessage || DEFAULT_WELCOME_MESSAGE,
      clientTags: Object.fromEntries(users.filter((u) => u.role === "client").map((u) => [u.id, u.clientTags || []])),
      clientNotes: bucket(raw.clientNotes, (a, b) => b.date - a.date),
      clientContext: bucket(raw.clientContext, (a, b) => b.createdAt - a.createdAt),
      weighIns: bucket(raw.weighIns, (a, b) => a.date - b.date),
      scheduledWorkouts: bucket(raw.scheduledWorkouts, (a, b) => a.date.localeCompare(b.date)),
      bodyStatsSchedules: bucket(raw.bodyStatsSchedules, (a, b) => a.date.localeCompare(b.date)),
      notifications: (raw.notifications || []).slice().sort((a, b) => b.createdAt - a.createdAt),
      challenges: (raw.challenges || []).slice().sort((a, b) => b.createdAt - a.createdAt),
      // Capped to the most recent 100 for display — the collection itself
      // keeps growing, but a coach only ever needs to see what's recent.
      errorLogs: (raw.errorLogs || []).slice().sort((a, b) => b.createdAt - a.createdAt).slice(0, 100),
      // groupMessages buckets by groupId rather than clientId, since a
      // group message belongs to the group, not to any one client.
      groups: (raw.groups || []).slice().sort((a, b) => b.createdAt - a.createdAt),
      groupMessages: bucketBy(raw.groupMessages, "groupId", (a, b) => a.date - b.date),
      coachProfile: raw.coachProfile || { name: "", avatarUrl: null },
      appDesign: raw.appDesign || { loginBackgroundUrl: null, loginBackgroundType: null, appLogoUrl: null },
      soloBranding: raw.soloBranding || { accent: "blue" },
      soloMonetisation: raw.soloMonetisation || { live: false, testUids: [], testEmails: [] },
      bodyMetrics: bucket(raw.bodyMetrics, (a, b) => a.date.localeCompare(b.date)),
      // One doc per client (doc id === clientId), so bucket() always
      // produces at most a single-item array — same helper, just read as
      // (db.mealPlans[clientId] || [])[0] wherever it's used.
      mealPlans: bucket(raw.mealPlans, (a, b) => b.updatedAt - a.updatedAt),
      // Doc id IS the clientId (same reasoning as habitLog above) — a
      // client has a liveSessions entry only while actually mid-workout,
      // so this is read as db.liveSessions[clientId] (undefined = not
      // currently training) rather than through bucket()'s array shape.
      liveSessions: Object.fromEntries((raw.liveSessions || []).map((s) => [s.clientId, s])),
    };
  }, [raw, role, profile]);

  // "View as Client" — lets a coach browse/act inside the client app exactly
  // as one of their clients would (e.g. logging an in-person session for
  // them), without a second Firebase sign-in. The real auth session stays
  // the coach's the whole time — role/db above are still driven by
  // `profile`, so every client's data stays loaded — this only swaps which
  // user doc the rest of the app treats as "you".
  const [savedViewAs] = useState(readViewAs);
  const [viewAsClientId, setViewAsClientId] = useState(() => savedViewAs?.clientId || null);
  // Set alongside viewAsClientId when a coach jumps into "View as Client"
  // from a specific calendar date (e.g. tapping an undone "Push Day" on
  // their own calendar to log it for the client) — ClientApp reads this
  // once on entry to open straight into that date's workout instead of
  // landing on Home and making the coach find it again themselves.
  const [pendingCoachDate, setPendingCoachDate] = useState(null);
  // A restored View as Client (#230) only counts for the coach who started it.
  const viewAsOwnerOk = !savedViewAs || viewAsClientId !== savedViewAs.clientId || !profile || profile.id === savedViewAs.coachUid;
  const viewAsClient = viewAsClientId && profile?.role === "coach" && viewAsOwnerOk ? (db.users || []).find((u) => u.id === viewAsClientId) || null : null;
  // Restored but the client's doc hasn't arrived yet: keep the loading screen
  // up rather than routing the coach to their console for a frame.
  const viewAsPending = !!viewAsClientId && profile?.role === "coach" && viewAsOwnerOk && !viewAsClient && !usersReady;
  const currentUser = viewAsClient || profile;
  const session = authUser ? { userId: authUser.uid } : null;
  const hasCoach = !!raw.appMeta?.hasCoach;
  const authReady = authUser !== undefined;
  // True for the whole window where we can't yet say for certain whether
  // someone is signed in — either Firebase Auth itself hasn't resolved
  // yet (authReady false), or it has confirmed a session but that
  // session's own users/{uid} doc hasn't loaded yet (authUser set,
  // profile still null). Routing must NOT treat either window as
  // "signed out" — that's exactly what caused a flash of the login
  // screen on every cold app launch (most visible as an installed PWA
  // icon tap), even though the session was never actually lost.
  const sessionLoading = !authReady || (!!authUser && !profile) || viewAsPending;
  // A saved View as Client that can't apply (another account, not a coach,
  // or that client no longer exists) is dropped.
  useEffect(() => {
    if (!viewAsClientId || !profile) return;
    if (profile.role !== "coach" || !viewAsOwnerOk || (usersReady && !viewAsClient)) {
      setViewAsClientId(null);
      writeViewAs(null);
    }
  }, [viewAsClientId, profile, viewAsOwnerOk, usersReady, viewAsClient]);

  const actions = useMemo(() => {
    const a = {
      async login(email, password) {
        try {
          const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
          updateDoc(doc(firestore, "users", cred.user.uid), { lastLoginAt: Date.now() }).catch(() => {});
          return cred.user;
        } catch (err) {
          throw new Error(friendlyAuthError(err));
        }
      },

      async logout() {
        setViewAsClientId(null);
        writeViewAs(null);
        await signOut(auth);
      },

      async createCoachAccount({ name, email, username, password, setupCode }) {
        if (setupCode !== COACH_SETUP_CODE) {
          throw new Error("That setup code isn't right.");
        }
        if (hasCoach) {
          throw new Error("A coach account already exists.");
        }
        let cred;
        try {
          cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
        } catch (err) {
          throw new Error(friendlyAuthError(err));
        }
        const uid = cred.user.uid;
        const coach = {
          role: "coach",
          name: name.trim(),
          email: email.trim(),
          username: username.trim(),
          status: "active",
          createdAt: Date.now(),
          lastLoginAt: Date.now(),
        };
        await setDoc(doc(firestore, "users", uid), coach);
        await setDoc(doc(firestore, "settings", "appMeta"), { hasCoach: true });
        seedCoachData();
        return { id: uid, ...coach };
      },

      // For a client whose real Firebase Auth login still works (so a fresh
      // invite can't be created for their email — "already in use") but
      // whose users/{uid} profile doc is gone — e.g. it was deleted. Their
      // own uid is knowable the moment they successfully sign in (see
      // LoginScreen's profileMissing fallback, which shows it to them
      // directly for exactly this reason), so recreating the doc under
      // that same id reconnects their existing login to a fresh profile —
      // no new account, no more "email already registered" conflict.
      async restoreClientProfile(uid, { name, email }) {
        const trimmedUid = (uid || "").trim();
        if (!trimmedUid) throw new Error("Enter their account ID.");
        const trimmedName = (name || "").trim();
        const trimmedEmail = (email || "").trim().toLowerCase();
        if (!trimmedName) throw new Error("Name can't be empty.");
        if (!trimmedEmail) throw new Error("Email can't be empty.");
        if (db.users.some((u) => u.id === trimmedUid)) {
          throw new Error("A profile already exists for that account.");
        }
        try {
          await setDoc(doc(firestore, "users", trimmedUid), {
            role: "client",
            name: trimmedName,
            email: trimmedEmail,
            username: trimmedEmail,
            status: "active",
            createdAt: Date.now(),
            lastLoginAt: Date.now(),
            currentSessionIndex: 0,
            fitnessLevel: "Beginner",
            streak: 0,
          });
        } catch (err) {
          throw new Error("Couldn't restore that profile — " + (err.message || "please try again."));
        }
      },

      async createInvite({ name, email }) {
        const base = email.trim().toLowerCase();
        const atIndex = base.indexOf("@");
        const local = atIndex === -1 ? base : base.slice(0, atIndex);
        const domain = atIndex === -1 ? "" : base.slice(atIndex);
        let username = base;
        let n = 1;
        // A legacy/malformed user record with no username field shouldn't
        // crash the whole add-client flow — treat it as "doesn't collide"
        // rather than throwing.
        while (db.users.some((u) => u.username && u.username.toLowerCase() === username)) {
          // The +n has to land before the @ (local+n@domain), not after the
          // whole address — appending it at the end used to produce
          // "name@domain.com+3", which isn't a valid email at all and would
          // fail at Firebase Auth signup the moment the client tried to
          // activate it.
          username = `${local}+${n}${domain}`;
          n++;
        }
        const code = inviteCode();
        const invite = { name: name.trim(), email: username, code, createdAt: Date.now() };
        try {
          await setDoc(doc(firestore, "invites", username), invite);
        } catch (err) {
          throw new Error("Couldn't create that client — " + (err.message || "please try again."));
        }
        return { id: username, username, code };
      },

      async activateAccount({ username, code, newPassword }) {
        const email = username.trim().toLowerCase();
        // A direct get() by a known doc id (rather than a list query) so
        // Firestore rules can let this run pre-auth without exposing the
        // full invites collection to anyone unauthenticated.
        const inviteRef = doc(firestore, "invites", email);
        const inviteSnap = await getDoc(inviteRef);
        if (!inviteSnap.exists() || inviteSnap.data().code !== code.trim()) {
          throw new Error("That username or invite code doesn't match an active invite.");
        }
        const invite = inviteSnap.data();
        let cred;
        try {
          cred = await createUserWithEmailAndPassword(auth, email, newPassword);
        } catch (err) {
          // A client whose users/{uid} doc got removed some other way (e.g.
          // a client deleted before deleteClientAuthAccount existed, or any
          // other path that only ever touched Firestore) still has a real,
          // permanently-taken Firebase Auth account under this same email —
          // invisible in the app, but very much still blocking a fresh
          // signup at this exact step. Rather than send the coach hunting
          // through the Firebase console for an account they can't even see
          // referenced anywhere, ask the server to check: if that account
          // truly has no matching users/{uid} doc (a genuine orphan, not
          // someone's real active login), it clears it and this retries
          // once, transparently, from the client's own activation attempt.
          if (err?.code === "auth/email-already-in-use") {
            try {
              const cleanup = httpsCallable(functions, "cleanupOrphanedInvite");
              const result = await cleanup({ email, code: code.trim() });
              if (result.data?.cleaned) {
                cred = await createUserWithEmailAndPassword(auth, email, newPassword);
              } else {
                throw err;
              }
            } catch {
              throw new Error(friendlyAuthError(err));
            }
          } else {
            throw new Error(friendlyAuthError(err));
          }
        }
        const uid = cred.user.uid;
        // Before activation, the client was shown to the coach as a
        // synthetic row keyed by their email (there's no real Firebase Auth
        // user yet to own a users/{uid} doc), so anything the coach filled
        // in for them meanwhile — personal details, tags, nutrition
        // targets/profile, an assigned program — was saved to users/{email}
        // as the only doc that could exist at that point. Fold it into the
        // real doc now the client is authenticated. This is best-effort:
        // activation must succeed even if this read is denied or the draft
        // never existed.
        let draft = {};
        const draftRef = doc(firestore, "users", email);
        try {
          const draftSnap = await getDoc(draftRef);
          if (draftSnap.exists()) draft = draftSnap.data();
        } catch (err) {
          console.error(err);
        }
        const client = {
          ...draft,
          role: "client",
          name: invite.name,
          email,
          username: email,
          status: "active",
          createdAt: invite.createdAt,
          lastLoginAt: Date.now(),
          assignedProgramId: draft.assignedProgramId ?? null,
          currentSessionIndex: 0,
          fitnessLevel: draft.fitnessLevel || "Beginner",
          streak: 0,
          clientTags: draft.clientTags || [],
        };
        await setDoc(doc(firestore, "users", uid), client);
        deleteDoc(draftRef).catch(() => {});
        await deleteDoc(inviteRef);
        // Anything a coach already logged for this client pre-activation
        // (e.g. an in-person session via "View as Client") gets carried
        // over to this new uid server-side — can't be done from here
        // directly: this code is running as the client's own brand new
        // session, which most of these collections don't grant it write
        // access to at all. Fired, not awaited — this client's activation
        // itself must not hang on it, and it's a one-time best-effort
        // migration either way (see api/client-activated.js).
        // Also sends the coach's auto-send welcome message, once ever, from
        // the server (api/client-activated.js, #162) — written from here as
        // from:"coach" it was always refused by firestore.rules.
        pushClientActivated(uid, email);
        return { id: uid, ...client };
      },

      resendInvite(clientId) {
        const code = inviteCode();
        updateDoc(doc(firestore, "invites", clientId), { code }).catch(console.error);
        return code;
      },

      // Self-service version of resendInvite above, for a client stuck on
      // the Activate screen with a lost/expired code and no way to sign in
      // yet to ask the coach themselves — see functions/index.js for the
      // actual lookup/rate-limit logic (needs the Admin SDK since there's no
      // Auth session at this point for Firestore rules to check against).
      async regenerateInviteCode(email, name) {
        try {
          const result = await httpsCallable(functions, "regenerateInviteCode")({ email, name });
          return result.data.code;
        } catch (err) {
          throw new Error(err.message || "Couldn't generate a new code — please try again.");
        }
      },

      // There's no real delivery confirmation for the login details (they
      // go out via the coach's own email app or a manual copy/paste, not
      // something this app sends itself) — this just records that the
      // coach actually used the Email/Copy action in Send Login Details,
      // so the Clients table can show "Sent" instead of "Not sent yet".
      markLoginDetailsSent(clientId) {
        updateDoc(doc(firestore, "invites", clientId), { loginSent: true, loginSentAt: Date.now() }).catch(console.error);
      },

      // For a client who's already activated their own account (so there's
      // no invite code to resend) — Firebase's own "forgot password" email,
      // triggered by the coach on the client's behalf when they've lost
      // their login details.
      async sendPasswordReset(email) {
        try {
          // After the client sets a new password on Firebase's reset page,
          // this is the "Continue" link back into the app it shows them —
          // without it they'd be left on a bare Firebase page with nowhere
          // to go next.
          // #316: falls back to a plain reset email if Firebase refuses the link back.
          await sendResetEmail(auth, email, "/login");
        } catch (err) {
          throw new Error("Couldn't send that reset email — " + (err.message || "please try again."));
        }
      },

      // Changing the coach's own login email needs Firebase's own
      // re-authentication (typing the current password again) since the
      // session may be old, then a verification link sent to the NEW
      // address — the credential doesn't actually switch over until that
      // link is clicked, so the old email still signs in until then. The
      // Firestore copy (email/username, used for display) updates right
      // away regardless, which is why the UI has to say this plainly
      // rather than implying the change is already complete.
      async updateCoachEmail({ currentPassword, newEmail }) {
        const user = auth.currentUser;
        if (!user) throw new Error("Not signed in.");
        const trimmed = newEmail.trim();
        try {
          const credential = EmailAuthProvider.credential(user.email, currentPassword);
          await reauthenticateWithCredential(user, credential);
          await verifyBeforeUpdateEmail(user, trimmed);
        } catch (err) {
          throw new Error(friendlyAuthError(err));
        }
        try {
          await setDoc(doc(firestore, "users", user.uid), { email: trimmed, username: trimmed }, { merge: true });
        } catch (err) {
          console.error(err);
        }
      },

      // Self-service account deletion, required by App Store Guideline
      // 5.1.1(v)/Play's Data Safety policy for any app with account
      // creation — works for the signed-in coach or client, whoever calls
      // it. The actual delete runs server-side (deleteMyAccount Cloud
      // Function): Firestore's own rules never let a client delete their
      // own users/{uid} doc, and this account's OWN Firebase Auth entry
      // can only ever be removed by itself or an Admin SDK call, never by
      // a different signed-in session's client SDK. Re-authenticating here
      // first is just a safety check against a mis-tap on something this
      // destructive — Firebase doesn't otherwise require a fresh session
      // for a call that runs under Admin SDK privileges like this one does.
      async deleteMyAccount(password) {
        const user = auth.currentUser;
        if (!user) throw new Error("Not signed in.");
        try {
          const credential = EmailAuthProvider.credential(user.email, password);
          await reauthenticateWithCredential(user, credential);
        } catch (err) {
          throw new Error(friendlyAuthError(err));
        }
        try {
          await httpsCallable(functions, "deleteMyAccount")();
        } catch (err) {
          throw new Error(err.message || "Couldn't delete your account — please try again.");
        }
        await signOut(auth).catch(() => {});
      },

      // #313 (owner): Remove client never deletes an activated client
      // straight away (a client's whole history was lost that way, with no
      // backup). It archives them: access stops at once (accessPaused, which
      // the client app and every server job already honour), they leave the
      // coach's lists, and Clients → Archived can restore them. The server
      // (purgeArchivedClients) deletes them for good after 30 days; "Delete
      // now" there runs the old immediate delete. A pending invite has no
      // history, so it's still removed outright.
      // #315: refuses unless `confirmation` is the client's full name as the
      // coach typed it (or REMOVE for a bulk remove, `{ bulk: true }`). No
      // caller can archive anyone on a tap alone. `via` names the button.
      removeClient(clientId, confirmation, { via = "unknown", bulk = false } = {}) {
        const target = db.users.find((u) => u.id === clientId);
        if (!target) return;
        const ok = bulk ? bulkConfirmed(confirmation) : nameConfirmed(confirmation, target.name);
        if (!ok) {
          console.error("removeClient refused: not confirmed by typing", clientId);
          return;
        }
        if (target._source !== "invite") {
          return updateDoc(doc(firestore, "users", clientId), {
            archivedAt: Date.now(),
            accessPaused: true,
            archivedPrevAccessPaused: !!target.accessPaused,
            archivedBy: auth.currentUser?.uid || null,
            archivedVia: via,
            archivedDevice: deviceLabel(),
          }).catch(console.error);
        }
        return a.deleteClientNow(clientId, target.name);
      },

      restoreClient(clientId) {
        const target = (db.archivedClients || []).find((u) => u.id === clientId);
        if (!target) return;
        return updateDoc(doc(firestore, "users", clientId), {
          archivedAt: deleteField(),
          archivedPrevAccessPaused: deleteField(),
          archivedBy: deleteField(),
          archivedVia: deleteField(),
          archivedDevice: deleteField(),
          accessPaused: !!target.archivedPrevAccessPaused,
        }).catch(console.error);
      },

      // #315: deleting for good also needs the client's typed full name. A
      // pending invite (no history) is removed here. An activated client is
      // deleted ONLY by the server (deleteArchivedClient), which refuses
      // unless they're already archived and the name matches — the app no
      // longer deletes a client's records itself.
      // #344: an archived client is confirmed with DELETE (or their name);
      // a refusal throws so the screen says why instead of looking done.
      deleteClientNow(clientId, confirmation) {
        const target = [...db.users, ...(db.archivedClients || [])].find((u) => u.id === clientId);
        if (!target) return Promise.reject(new Error("Couldn't find that client — nothing was deleted."));
        const ok = target.archivedAt ? deleteConfirmed(confirmation, target.name) : nameConfirmed(confirmation, target.name);
        if (!ok) {
          console.error("deleteClientNow refused: not confirmed by typing", clientId);
          return Promise.reject(new Error("Type DELETE to confirm — nothing was deleted."));
        }
        if (target._source === "invite") {
          // The invite id IS the draft doc's id (see createInvite/updateUser's
          // comments) — filling in Personal Details before activation writes
          // to users/{clientId} as a draft. Leaving it behind after removing
          // the invite orphans it forever and blocks a clean re-invite. The
          // draft goes first: firestore.rules (#315) lets it go while its
          // invite still exists.
          return deleteDoc(doc(firestore, "users", clientId))
            .catch(() => {})
            .then(() => deleteDoc(doc(firestore, "invites", clientId)))
            .catch(console.error);
        }
        if (!target.archivedAt) {
          console.error("deleteClientNow refused: archive the client first", clientId);
          return Promise.reject(new Error("Archive the client first — nothing was deleted."));
        }
        return httpsCallable(functions, "deleteArchivedClient")({ uid: clientId, confirmName: confirmation, device: deviceLabel() });
      },

      // Coach-side edit of a client's own name/email. Trickier than a plain
      // field update because of how each stage stores identity: a client who
      // hasn't activated yet is a synthetic row keyed by their invite's own
      // email-derived doc id (see createInvite/activateAccount's comments) —
      // there's no in-place rename of a Firestore doc's own id, so changing
      // their email means recreating the invite (and any pre-activation
      // draft doc) under the new id and deleting the old one. An already
      // -activated client's doc id is their real Firebase Auth uid, totally
      // independent of email, so that case is just a plain field update —
      // though note it only changes what's SHOWN in the app; their actual
      // login credential is unaffected (Firebase Auth only lets a user
      // change their own email, signed into their own account — not
      // something the coach can do on their behalf from here).
      async updateClientProfile(clientId, { name, email }) {
        const client = db.users.find((u) => u.id === clientId);
        if (!client) throw new Error("Client not found.");
        const trimmedName = (name ?? client.name ?? "").trim();
        const trimmedEmail = (email ?? client.email ?? "").trim().toLowerCase();
        if (!trimmedName) throw new Error("Name can't be empty.");
        if (!trimmedEmail) throw new Error("Email can't be empty.");

        if (client._source === "invite") {
          const emailChanged = trimmedEmail !== clientId;
          if (emailChanged && db.users.some((u) => u.id !== clientId && (u.username || "").toLowerCase() === trimmedEmail)) {
            throw new Error("Another client is already using that email.");
          }
          try {
            if (emailChanged) {
              const inviteSnap = await getDoc(doc(firestore, "invites", clientId));
              if (!inviteSnap.exists()) throw new Error("Couldn't find that invite.");
              const invite = inviteSnap.data();
              await setDoc(doc(firestore, "invites", trimmedEmail), { ...invite, name: trimmedName, email: trimmedEmail });
              const draftSnap = await getDoc(doc(firestore, "users", clientId));
              if (draftSnap.exists()) {
                await setDoc(doc(firestore, "users", trimmedEmail), draftSnap.data(), { merge: true });
                await deleteDoc(doc(firestore, "users", clientId));
              }
              await deleteDoc(doc(firestore, "invites", clientId));
              // Carries over anything already logged against their old
              // email-keyed id (see migrateClientId's comment) to the new one.
              migrateClientId(clientId, trimmedEmail);
            } else {
              await updateDoc(doc(firestore, "invites", clientId), { name: trimmedName });
            }
          } catch (err) {
            throw new Error("Couldn't save — " + (err.message || "please try again."));
          }
        } else {
          try {
            await updateDoc(doc(firestore, "users", clientId), { name: trimmedName, email: trimmedEmail, username: trimmedEmail });
          } catch (err) {
            throw new Error("Couldn't save — " + (err.message || "please try again."));
          }
        }
      },

      // A softer alternative to removeClient: the client's account, program,
      // history and messages all stay intact, but their own app is locked
      // down to a "contact your coach" screen — for chasing up a missed
      // payment without wiping anything out. Doesn't touch `status`, which
      // means "has this invite been activated" and is relied on elsewhere
      // (messaging lists, challenge rosters, dashboard counts) to still mean
      // exactly that.
      setClientAccessPaused(clientId, paused) {
        updateDoc(doc(firestore, "users", clientId), { accessPaused: !!paused }).catch(console.error);
      },

      assignProgram(clientId, programId) {
        setDoc(doc(firestore, "users", clientId), { assignedProgramId: programId, currentSessionIndex: 0 }, { merge: true }).catch(console.error);
      },

      async createProgram(data) {
        const id = newDocId("programs");
        const program = { id, phases: [], ...data };
        try {
          await setDoc(doc(firestore, "programs", id), stripUndefined(program));
        } catch (err) {
          throw new Error("Couldn't create that program — " + (err.message || "please try again."));
        }
        return program;
      },

      updateProgram(id, data) {
        const promise = updateDoc(doc(firestore, "programs", id), stripUndefined(data));
        promise.catch(console.error);
        return promise;
      },

      deleteProgram(id) {
        deleteDoc(doc(firestore, "programs", id)).catch(console.error);
        db.users
          .filter((u) => u.assignedProgramId === id && u._source !== "invite")
          .forEach((u) => updateDoc(doc(firestore, "users", u.id), { assignedProgramId: null }).catch(console.error));
      },

      // --- Train Solo program categories ---------------------------------
      // `order` is the only thing that decides display order in the
      // customer catalogue (Phase 2) — new ones go to the end.
      async createSoloCategory(name) {
        const id = newDocId("soloProgramCategories");
        const order = db.soloProgramCategories.length;
        const category = { id, name: name.trim(), order, archived: false };
        try {
          await setDoc(doc(firestore, "soloProgramCategories", id), stripUndefined(category));
        } catch (err) {
          throw new Error("Couldn't create that category — " + (err.message || "please try again."));
        }
        return category;
      },
      updateSoloCategory(id, data) {
        const promise = updateDoc(doc(firestore, "soloProgramCategories", id), stripUndefined(data));
        promise.catch(console.error);
        return promise;
      },
      // Archiving never deletes the category doc or touches any program's
      // categoryIds — a program keeps its assignment, it just stops
      // resolving to anything visible (customer catalogue) or selectable
      // (Program Builder) while archived=true. Un-archiving brings it
      // straight back with every program still attached.
      setSoloCategoryArchived(id, archived) {
        const promise = updateDoc(doc(firestore, "soloProgramCategories", id), { archived: !!archived });
        promise.catch(console.error);
        return promise;
      },
      // Persists a full new ordering (array of category ids, already
      // reordered by the caller) as a single batch — every category must
      // get a distinct `order` written together so two coaches/tabs
      // reordering at once can't interleave into a half-applied sequence.
      reorderSoloCategories(orderedIds) {
        const batch = writeBatch(firestore);
        orderedIds.forEach((id, index) => batch.update(doc(firestore, "soloProgramCategories", id), { order: index }));
        return batch.commit().catch(console.error);
      },

      // --- Train Solo programs --------------------------------------------
      // Deliberately its own collection (never Coaching's `programs`) — see
      // firestore.rules' soloPrograms block. `status` starts "draft": a
      // program is never visible to a Train Solo customer until the coach
      // explicitly publishes it.
      //
      // The full phases/days/exercises array is deliberately never written
      // to soloPrograms itself — that doc is public-read for the catalogue,
      // so storing full content there would let anyone read a program for
      // free regardless of purchase. It's written to the separately-gated
      // soloProgramContent/{id} doc instead (coach-read, or a customer with
      // a matching soloPurchases doc — see firestore.rules), and
      // computeWeekOnePreview() derives the small public-safe slice
      // (total week count + the existing two-exercise Day 1 preview) that
      // actually belongs on the public doc.
      async createSoloProgram(data) {
        const id = newDocId("soloPrograms");
        const { phases = [], ...publicData } = data;
        const program = {
          id,
          categoryIds: [],
          artworkUrl: null,
          status: "draft",
          ...publicData,
          weekOnePreview: computeWeekOnePreview(phases),
        };
        try {
          await setDoc(doc(firestore, "soloPrograms", id), stripUndefined(program));
          await setDoc(doc(firestore, "soloProgramContent", id), stripUndefined({ id, phases }));
        } catch (err) {
          throw new Error("Couldn't create that program — " + (err.message || "please try again."));
        }
        return { ...program, phases };
      },
      async updateSoloProgram(id, data) {
        const { phases, ...publicData } = data;
        const writes = [];
        if (phases !== undefined) {
          writes.push(setDoc(doc(firestore, "soloProgramContent", id), stripUndefined({ id, phases })));
          writes.push(updateDoc(doc(firestore, "soloPrograms", id), { weekOnePreview: computeWeekOnePreview(phases) }));
        }
        if (Object.keys(publicData).length > 0) {
          writes.push(updateDoc(doc(firestore, "soloPrograms", id), stripUndefined(publicData)));
        }
        const promise = Promise.all(writes);
        promise.catch(console.error);
        return promise;
      },
      deleteSoloProgram(id) {
        return Promise.all([
          deleteDoc(doc(firestore, "soloPrograms", id)),
          deleteDoc(doc(firestore, "soloProgramContent", id)).catch(() => {}),
        ]).catch(console.error);
      },

      // Train Solo's one coach-configurable branding setting — see
      // firestore.rules' settings/soloBranding comment.
      // The Train Solo subscriptions launch switch — turning it on applies
      // Free / Plus / All Access to every customer and stops single-program
      // sales (functions createSoloCheckoutSession refuses them).
      setSoloMonetisationLive(live) {
        const promise = setDoc(doc(firestore, "settings", "soloMonetisation"), { live: !!live, liveChangedAt: Date.now() }, { merge: true });
        promise.catch(console.error);
        return promise;
      },
      // Test accounts see the tiers before launch (by their Train Solo email —
      // the server looks the account up; a coach can't read Train Solo accounts).
      async setSoloTestAccount(email, add) {
        const result = await httpsCallable(functions, "setSoloTestAccount")({ email, add });
        return result.data;
      },

      updateSoloBranding(data) {
        const promise = setDoc(doc(firestore, "settings", "soloBranding"), stripUndefined(data), { merge: true });
        promise.catch(console.error);
        return promise;
      },

      // Per-client training timeline — each phase is that client's own copy of
      // a plan (optionally started from a program template) with its own date
      // range, independent of every other client's phases.
      addClientPhase(clientId, data) {
        const id = newDocId("clientPhases");
        const phase = {
          id,
          clientId,
          name: "New Phase",
          level: "Intermediate",
          description: "",
          startDate: localDateKey(),
          endDate: "",
          weeks: [],
          createdAt: Date.now(),
          ...data,
        };
        setDoc(doc(firestore, "clientPhases", id), stripUndefined(phase))
          .then(() => pushNotify("clientPhase", { clientId }))
          .catch(console.error);
        return phase;
      },

      // Returns the write's promise (in addition to logging any failure)
      // so a caller that carries user-entered data — like the workout
      // editor — can detect a failed save and keep it on screen instead of
      // showing "Saved" and quietly losing it. The notify call is a
      // separate chain off the same promise, not a replacement for it, so
      // what a caller awaits is completely unchanged.
      updateClientPhase(clientId, phaseId, patch) {
        const promise = updateDoc(doc(firestore, "clientPhases", phaseId), stripUndefined(patch));
        promise.then(() => pushNotify("clientPhase", { clientId })).catch(console.error);
        return promise;
      },

      // Deleting a phase also has to clear whatever it already put on the
      // client's calendar — scheduledWorkouts are standalone date-keyed
      // snapshots (not a live reference to the phase they came from), so
      // without this the phase disappears from Program but every day
      // already scheduled from it keeps showing up on Training/Calendar
      // forever. Anything scheduled within the phase's own date range is
      // assumed to have come from it, same assumption the phase-duplicate
      // flow already makes when re-scheduling a copy.
      deleteClientPhase(clientId, phaseId) {
        const phase = (db.clientPhases[clientId] || []).find((p) => p.id === phaseId);
        deleteDoc(doc(firestore, "clientPhases", phaseId)).catch(console.error);
        if (phase) {
          const start = phase.startDate;
          const end = phase.endDate || "9999-12-31";
          const toDelete = (db.scheduledWorkouts[clientId] || []).filter((w) => w.date >= start && w.date <= end);
          if (toDelete.length) {
            const batch = writeBatch(firestore);
            toDelete.forEach((w) => batch.delete(doc(firestore, "scheduledWorkouts", w.id)));
            batch.commit().catch(console.error);
          }
        }
      },

      duplicateClientPhase(clientId, phaseId, overrides) {
        const phases = db.clientPhases[clientId] || [];
        const src = phases.find((p) => p.id === phaseId);
        if (!src) return null;
        const id = newDocId("clientPhases");
        const cloned = { ...JSON.parse(JSON.stringify(src)), id, clientId, createdAt: Date.now(), ...overrides };
        setDoc(doc(firestore, "clientPhases", id), stripUndefined(cloned))
          .then(() => pushNotify("clientPhase", { clientId }))
          .catch(console.error);

        // Re-create the same schedule shape on the new phase's date range —
        // every session actually scheduled during the OLD phase gets a twin
        // shifted by however many days the new start date is offset from
        // the old one, so it lands on the same weekday pattern without the
        // coach re-scheduling everything by hand. If the old phase was
        // never actually scheduled onto the calendar, there's nothing to
        // replicate and this is a no-op.
        const oldStart = new Date(src.startDate + "T00:00:00Z").getTime();
        const newStart = new Date(cloned.startDate + "T00:00:00Z").getTime();
        const oldEnd = src.endDate ? new Date(src.endDate + "T00:00:00Z").getTime() : Infinity;
        const dayMs = 86400000;
        const oldScheduled = (db.scheduledWorkouts[clientId] || []).filter((w) => {
          const t = new Date(w.date + "T00:00:00Z").getTime();
          return t >= oldStart && t <= oldEnd;
        });
        if (oldScheduled.length > 0) {
          const batch = writeBatch(firestore);
          oldScheduled.forEach((w) => {
            const offsetDays = Math.round((new Date(w.date + "T00:00:00Z").getTime() - oldStart) / dayMs);
            // newStart is a UTC-midnight-anchored epoch (from the
            // "T00:00:00Z" trick above) — extract the date with
            // toISOString(), not localDateKey(), or the viewer's own
            // timezone offset would shift which calendar day this lands on.
            const newDate = new Date(newStart + offsetDays * dayMs).toISOString().slice(0, 10);
            const entryId = `${clientId}__${newDate}`;
            batch.set(doc(firestore, "scheduledWorkouts", entryId), {
              id: entryId,
              clientId,
              date: newDate,
              label: w.label,
              muscleGroups: w.muscleGroups || [],
              exercises: w.exercises,
              instructions: w.instructions || "",
            });
          });
          batch.commit().catch(console.error);
        }

        return cloned;
      },

      async createExercise(data) {
        const id = newDocId("exercises");
        const exercise = { id, instructions: [], formCues: [], secondaryMuscles: [], videoUrl: "", ...data };
        // No muscles given: fill them from the movement (#149).
        if (!(exercise.primaryMuscles || []).length) Object.assign(exercise, canonicalMuscleFields(exercise));
        try {
          await setDoc(doc(firestore, "exercises", id), exercise);
        } catch (err) {
          throw new Error("Couldn't add that exercise — " + (err.message || "please try again."));
        }
        return exercise;
      },

      updateExercise(id, data) {
        updateDoc(doc(firestore, "exercises", id), data).catch(console.error);
      },

      // Bulk-imports library exercises (e.g. from the seed list) keeping
      // each one's fixed id, unlike createExercise which always mints a
      // fresh random id. Starter program templates reference exercises by
      // that fixed id, so importing them any other way silently breaks
      // every exercise lookup in an imported program.
      async importSeedExercises(list) {
        try {
          const batch = writeBatch(firestore);
          list.forEach((ex) => batch.set(doc(firestore, "exercises", ex.id), ex));
          await batch.commit();
        } catch (err) {
          throw new Error("Couldn't import exercises — " + (err.message || "please try again."));
        }
      },

      deleteExercise(id) {
        deleteDoc(doc(firestore, "exercises", id)).catch(console.error);
      },

      // Bulk-fills every exercise missing a video with a YouTube SEARCH
      // link for its name, not one specific hand-picked video — there's no
      // reliable way to know a real, correct, still-live video id for
      // hundreds of exercises at once, and a wrong/dead direct link would
      // be worse than none. A search link always resolves to something
      // real and relevant, and the coach can still swap any of them for a
      // specific video later via the normal per-exercise edit.
      async bulkFillExerciseVideos() {
        const missing = (db.exercises || []).filter((e) => !e.videoUrl);
        if (missing.length === 0) return 0;
        try {
          for (let i = 0; i < missing.length; i += 400) {
            const chunk = missing.slice(i, i + 400);
            const batch = writeBatch(firestore);
            chunk.forEach((ex) => {
              const q = encodeURIComponent(`${ex.name} exercise proper form tutorial`);
              batch.update(doc(firestore, "exercises", ex.id), { videoUrl: `https://www.youtube.com/results?search_query=${q}` });
            });
            await batch.commit();
          }
        } catch (err) {
          throw new Error("Couldn't fill videos — " + (err.message || "please try again."));
        }
        return missing.length;
      },

      // Applies a batch of real, specific, hand-verified videos (matched by
      // exercise name) in one write instead of editing each exercise by
      // hand one at a time — used when curating actual videos to replace
      // the generic search links from bulkFillExerciseVideos.
      async bulkImportExerciseVideos(pairs) {
        const matched = [];
        const unmatched = [];
        (pairs || []).forEach(({ name, url }) => {
          const target = (name || "").trim().toLowerCase();
          const ex = db.exercises.find((e) => (e.name || "").trim().toLowerCase() === target);
          if (ex && url) matched.push({ id: ex.id, url: url.trim() });
          else unmatched.push(name);
        });
        if (matched.length > 0) {
          try {
            for (let i = 0; i < matched.length; i += 400) {
              const chunk = matched.slice(i, i + 400);
              const batch = writeBatch(firestore);
              chunk.forEach(({ id, url }) => batch.update(doc(firestore, "exercises", id), { videoUrl: url }));
              await batch.commit();
            }
          } catch (err) {
            throw new Error("Couldn't import videos — " + (err.message || "please try again."));
          }
        }
        return { matchedCount: matched.length, unmatched };
      },

      // Finds exercises that are exact duplicates of each other by name
      // (trimmed, case-insensitive — the library picked up plenty of these
      // from pasting/importing the same list more than once) and removes
      // all but one of each group. Before deleting, any master workout or
      // program day that references a duplicate's id gets repointed at the
      // kept copy first — otherwise a workout that happened to use the
      // "wrong" twin would silently lose that exercise the next time it's
      // opened. The kept copy is whichever twin has the most filled-in
      // data (a real video beats a search-link placeholder, which beats
      // nothing; instructions/form cues/secondary muscles all count).
      async dedupeExercises() {
        const groups = new Map();
        (db.exercises || []).forEach((ex) => {
          const key = (ex.name || "").trim().toLowerCase();
          if (!key) return;
          if (!groups.has(key)) groups.set(key, []);
          groups.get(key).push(ex);
        });

        const score = (ex) => {
          let s = 0;
          if (ex.videoUrl && !ex.videoUrl.includes("/results?search_query")) s += 4;
          else if (ex.videoUrl) s += 1;
          if (ex.instructions?.length) s += 2;
          if (ex.formCues?.length) s += 1;
          if (ex.secondaryMuscles?.length) s += 1;
          if (ex.muscleGroup) s += 1;
          return s;
        };

        const idRemap = new Map(); // duplicate id -> id of the copy we keep
        const toDelete = [];
        let groupCount = 0;
        for (const group of groups.values()) {
          if (group.length < 2) continue;
          groupCount++;
          const sorted = [...group].sort((a, b) => score(b) - score(a) || a.id.localeCompare(b.id));
          const [keeper, ...dupes] = sorted;
          dupes.forEach((d) => {
            idRemap.set(d.id, keeper.id);
            toDelete.push(d.id);
          });
        }

        if (toDelete.length === 0) return { removedCount: 0, groupCount: 0 };

        const remapList = (list) =>
          (list || []).map((e) => (e?.exerciseId && idRemap.has(e.exerciseId) ? { ...e, exerciseId: idRemap.get(e.exerciseId) } : e));

        const docUpdates = [];
        for (const workout of db.masterWorkouts || []) {
          const original = workout.exercises || [];
          const remapped = remapList(original);
          if (remapped.some((e, i) => e !== original[i])) {
            docUpdates.push({ ref: doc(firestore, "masterWorkouts", workout.id), data: { exercises: remapped } });
          }
        }
        for (const program of db.programs || []) {
          let changed = false;
          const nextPhases = programPhases(program).map((phase) => {
            const nextDays = (phase.days || []).map((day) => {
              const original = day.exercises || [];
              const remapped = remapList(original);
              if (remapped.some((e, i) => e !== original[i])) {
                changed = true;
                return { ...day, exercises: remapped };
              }
              return day;
            });
            return { ...phase, days: nextDays };
          });
          if (changed) {
            docUpdates.push({ ref: doc(firestore, "programs", program.id), data: { phases: nextPhases } });
          }
        }

        try {
          for (let i = 0; i < docUpdates.length; i += 400) {
            const batch = writeBatch(firestore);
            docUpdates.slice(i, i + 400).forEach(({ ref, data }) => batch.update(ref, data));
            await batch.commit();
          }
          for (let i = 0; i < toDelete.length; i += 400) {
            const batch = writeBatch(firestore);
            toDelete.slice(i, i + 400).forEach((id) => batch.delete(doc(firestore, "exercises", id)));
            await batch.commit();
          }
        } catch (err) {
          throw new Error("Couldn't remove duplicates — " + (err.message || "please try again."));
        }

        return { removedCount: toDelete.length, groupCount };
      },

      async logWorkout(clientId, entry) {
        // A scheduled-day finish gets a deterministic id so the same
        // client finishing the same scheduled workout twice (e.g. from
        // two devices at once) overwrites the one real log instead of
        // creating a duplicate — see workoutLogId.js. Unscheduled logs
        // (ad-hoc cardio etc.) keep a fresh random id since those
        // legitimately repeat multiple times a day.
        const id = workoutLogDocId(clientId, entry, () => newDocId("workoutLogs"));
        try {
          // Local-first (#126): shown and kept on the phone at once, sent to
          // the server in the background; "queued" = the phone has no signal.
          return await localFirst(setDoc(doc(firestore, "workoutLogs", id), { id, clientId, date: Date.now(), ...entry }), {
            label: "workout",
            onLateError: (err) => logClientError(clientId, "Log workout (sent later)", err.message || "unknown error"),
          });
        } catch (err) {
          logClientError(clientId, "Log workout", err.message || "unknown error");
          throw new Error("Couldn't save your workout — " + (err.message || "check your connection and try again."));
        }
      },

      // A lightweight, ephemeral doc (one per client, doc id === clientId —
      // same pattern as mealPlans/habitLog) mirroring a workout session
      // WHILE it's in progress, so a coach who opens that client's detail
      // page while they're training remotely sees sets land live — the
      // existing onSnapshot listener on this collection (see watch() calls
      // above) is already real-time, so writing here is the only new thing
      // needed. Deliberately separate from workoutLogs itself: a bunch of
      // existing logic elsewhere (missed-session checks, "day completed"
      // badges, etc.) treats a workoutLogs doc's mere existence as "this
      // day is done," which an in-progress session is not.
      updateLiveSession(clientId, patch) {
        setDoc(doc(firestore, "liveSessions", clientId), { clientId, updatedAt: Date.now(), ...patch }, { merge: true }).catch(console.error);
      },

      // Called the moment a session actually finishes or is abandoned, so
      // a coach never sees a stale "training now" banner for a workout
      // that ended minutes or hours ago.
      clearLiveSession(clientId) {
        deleteDoc(doc(firestore, "liveSessions", clientId)).catch(() => {});
      },

      // A client's own note on an exercise, saved as soon as they finish
      // typing it (not just bundled into the log when the whole workout is
      // finished) so it survives a refresh or an abandoned session.
      saveExerciseNote(clientId, exerciseId, note) {
        updateDoc(doc(firestore, "users", clientId), { [`draftExerciseNotes.${exerciseId}`]: note }).catch(console.error);
      },

      // Once a workout finishes, its exercises' draft notes have been baked
      // into that log — clear them so they don't resurface as a stale,
      // unrelated note the next time the client does that same exercise on
      // a different day.
      clearExerciseNotes(clientId, exerciseIds) {
        if (!exerciseIds.length) return;
        const updates = Object.fromEntries(exerciseIds.map((id) => [`draftExerciseNotes.${id}`, deleteField()]));
        updateDoc(doc(firestore, "users", clientId), updates).catch(console.error);
      },

      // Same idea as saveExerciseNote/clearExerciseNotes above, but for one
      // note covering the whole session (e.g. "felt flat today, cut it
      // short") rather than a specific exercise.
      saveSessionNote(clientId, note) {
        updateDoc(doc(firestore, "users", clientId), { draftSessionNote: note }).catch(console.error);
      },
      clearSessionNote(clientId) {
        updateDoc(doc(firestore, "users", clientId), { draftSessionNote: deleteField() }).catch(console.error);
      },

      // Nutrition logged per calendar day — doc id is deterministic
      // (clientId__date) so each day's log is separate, mirroring the
      // scheduledWorkouts date-keyed pattern.
      //
      // Local-first (2026-11-03, REGRESSION_TESTS.md #126). This used to be
      // a server transaction: every food, water tap or edit waited for a
      // round trip to the server before it appeared, which felt slow on
      // mobile data. Now the change is applied to the phone's own copy of
      // the day (the listener's cache, pending saves included) and saved
      // with setDoc, which shows on screen at once and reaches the server
      // in the background — online or not.
      //
      // What the transaction protected is kept:
      // - two quick saves on this phone never overwrite each other: saves
      //   to the same day run one after another (nutritionDayQueue), each
      //   building on the last;
      // - the full saved day is passed to the updater (every micronutrient
      //   field, not just macros), so running totals stay correct;
      // - a day missing from the phone is only treated as empty once the
      //   server has answered the listener; before that it's read from the
      //   server once.
      // A failure that only arrives later is logged and shown (localFirst).
      async setNutritionForDate(clientId, date, updater) {
        const id = `${clientId}__${date}`;
        const ref = doc(firestore, "nutritionLogs", id);
        const strip = (data) => (({ id: _id, clientId: _cid, date: _d, ...rest }) => rest)(data);
        const offline = typeof navigator !== "undefined" && navigator.onLine === false;
        async function currentDay() {
          // The phone's copy, pending local saves included. Kept current by
          // the nutritionLogs listener, so it's the same data on screen.
          try {
            const hit = await getDocFromCache(ref);
            if (hit.exists()) return strip(hit.data());
          } catch {}
          // Not on the phone: it doesn't exist yet if the server has
          // already answered the listener (or there's no signal to ask).
          if (offline || serverSyncedKeys.has("nutritionLogs")) return null;
          // Only right after opening, before the listener's first server
          // answer: ask the server for this one day so nothing is replaced.
          try {
            const snap = await getDoc(ref);
            return snap.exists() ? strip(snap.data()) : null;
          } catch {
            return null;
          }
        }
        const run = async () => {
          const next = updater(await currentDay());
          // Shown on screen at once by the listener and kept on the phone;
          // the server gets it in the background (offlineWrite.js).
          return localFirst(setDoc(ref, { id, clientId, date, ...next }), {
            label: "nutrition",
            onLateError: (err) => logClientError(clientId, "Log nutrition/water (sent later)", err.message || "unknown error"),
          });
        };
        const previous = nutritionDayQueue.get(id) || Promise.resolve();
        const mine = previous.catch(() => {}).then(run);
        nutritionDayQueue.set(id, mine);
        mine.finally(() => {
          if (nutritionDayQueue.get(id) === mine) nutritionDayQueue.delete(id);
        }).catch(() => {});
        try {
          return await mine;
        } catch (err) {
          logClientError(clientId, "Log nutrition/water", err.message || "unknown error");
          throw new Error("Couldn't save — " + (err.message || "check your connection and try again."));
        }
      },

      // Emoji reaction on a message (#130): one per side (role is "coach"
      // or "client"); null removes it. Shows at once (local-first).
      reactToMessage(messageId, role, emoji) {
        return localFirst(updateDoc(doc(firestore, "messages", messageId), { [`reactions.${role}`]: emoji || deleteField() }), { label: "message" });
      },

      // `extra` carries optional links, e.g. a coach's reply to a client's
      // form-check video: { replyTo: { messageId, exerciseId, exerciseName } }.
      // #354: the upload manager passes a fixed `id` and `date` in `extra`
      // (`up_<jobId>`), so a message re-sent after a crash or reload
      // rewrites the same document — never a second copy of a video.
      sendMessage(clientId, from, text, attachment, extra) {
        const trimmed = (text || "").trim();
        if (!trimmed && !attachment) return;
        const { id: fixedId, date: fixedDate, ...rest } = extra || {};
        const id = fixedId || newDocId("messages");
        const msg = { id, clientId, from, text: trimmed, date: fixedDate || Date.now(), ...(attachment ? { attachment } : {}), ...rest };
        setDoc(doc(firestore, "messages", id), msg)
          .then(() => pushNotify("message", { id }))
          .catch(console.error);
      },

      // Per-workout comment thread — Trainerize's "Comments" tab on a
      // completed session. `from` is "coach" or "client"; auto-generated
      // entries (PRs, exercise swaps) are derived from the log itself at
      // render time rather than stored here.
      addWorkoutComment(clientId, workoutLogId, from, authorName, text) {
        const trimmed = (text || "").trim();
        if (!trimmed) return;
        const id = newDocId("workoutComments");
        setDoc(doc(firestore, "workoutComments", id), { id, clientId, workoutLogId, from, authorName, text: trimmed, date: Date.now() }).catch(
          console.error
        );
      },
      deleteWorkoutComment(commentId) {
        deleteDoc(doc(firestore, "workoutComments", commentId)).catch(console.error);
      },

      // `dateKey` (YYYY-MM-DD) backdates the photo — same reasoning as
      // logWeight below: a past date is stamped at midday local time so it
      // can never drift onto the neighbouring day in any timezone view.
      // Awaited and rejecting on failure (not the old fire-and-forget +
      // console.error-only pattern) — same reasoning as logWorkout above:
      // a client adding/removing a progress photo saw the upload sheet
      // close and got no error at all if the write actually failed,
      // identical to success from their side.
      // #325: `pose` ("front" | "side" | "back") from the client's Add Front /
      // Side / Back guide; left off when there's none.
      async addProgressPhoto(clientId, dataUrl, caption = "", dateKey, pose) {
        const id = newDocId("progressPhotos");
        let date = Date.now();
        if (dateKey && dateKey !== localDateKey()) {
          const [y, m, d] = dateKey.split("-").map(Number);
          date = new Date(y, m - 1, d, 12, 0, 0).getTime();
        }
        try {
          await setDoc(doc(firestore, "progressPhotos", id), { id, clientId, url: dataUrl, date, caption, ...(pose === "front" || pose === "side" || pose === "back" ? { pose } : {}) });
        } catch (err) {
          logClientError(clientId, "Add progress photo", err.message || "unknown error");
          throw new Error("Couldn't save that photo — " + (err.message || "check your connection and try again."));
        }
      },

      // #324: the coach tags a progress photo Front / Side / Back (null clears).
      async setProgressPhotoPose(photoId, pose) {
        const value = pose === "front" || pose === "side" || pose === "back" ? pose : deleteField();
        try {
          await updateDoc(doc(firestore, "progressPhotos", photoId), { pose: value });
        } catch (err) {
          throw new Error("Couldn't save that tag — " + (err.message || "check your connection and try again."));
        }
      },

      async deleteProgressPhoto(clientId, photoId) {
        try {
          await deleteDoc(doc(firestore, "progressPhotos", photoId));
        } catch (err) {
          logClientError(clientId, "Delete progress photo", err.message || "unknown error");
          throw new Error("Couldn't remove that photo — " + (err.message || "check your connection and try again."));
        }
      },

      // `dateKey` (YYYY-MM-DD) backdates the weigh-in — e.g. importing a
      // client's history from another platform. Today (or none) keeps the
      // real current time; a past date is stamped at midday local time so
      // it can never drift onto the neighbouring day in any timezone view.
      // `by: "coach"` (coach console only) marks a weigh-in the coach typed
      // in, so it never sends the coach a "logged a weigh-in" push (#215).
      async logWeight(clientId, weight, dateKey, { by } = {}) {
        const id = newDocId("weighIns");
        let date = Date.now();
        if (dateKey && dateKey !== localDateKey()) {
          const [y, m, d] = dateKey.split("-").map(Number);
          date = new Date(y, m - 1, d, 12, 0, 0).getTime();
        }
        try {
          await setDoc(doc(firestore, "weighIns", id), { id, clientId, weight, date, ...(by === "coach" ? { loggedBy: "coach" } : {}) });
        } catch (err) {
          logClientError(clientId, "Log weigh-in", err.message || "unknown error");
          throw new Error("Couldn't save your weigh-in — " + (err.message || "check your connection and try again."));
        }
      },

      // One doc per client per calendar day (steps, sleep, body fat %, lean
      // mass, resting heart rate) — merge-upserted so logging a second
      // field for the same day fills it in alongside whatever's already
      // there instead of overwriting it.
      logBodyMetric(clientId, dateKey, field, value) {
        const id = `${clientId}_${dateKey}`;
        setDoc(doc(firestore, "bodyMetrics", id), { id, clientId, date: dateKey, [field]: value }, { merge: true }).catch(console.error);
      },

      // Clears one field from a day's body-metrics doc (steps/sleep/etc. are
      // one merged doc per day, so "deleting an entry" means removing just
      // that field) — lets a client fix a mis-typed log without it lingering
      // as a stray 0/blank value.
      deleteBodyMetric(clientId, dateKey, field) {
        const id = `${clientId}_${dateKey}`;
        updateDoc(doc(firestore, "bodyMetrics", id), { [field]: deleteField() }).catch(console.error);
      },

      async deleteWeighIn(clientId, weighInId) {
        try {
          await deleteDoc(doc(firestore, "weighIns", weighInId));
        } catch (err) {
          logClientError(clientId, "Remove weigh-in", err.message || "unknown error");
          throw new Error("Couldn't remove that weigh-in — " + (err.message || "check your connection and try again."));
        }
      },

      // Workouts scheduled onto specific calendar dates for a client — the
      // doc id is deterministic (clientId__date) so re-scheduling a date
      // cleanly replaces whatever was there before instead of duplicating.
      async scheduleWorkout(clientId, { date, label, muscleGroups, exercises, instructions, wod }) {
        const id = `${clientId}__${date}`;
        const entry = { id, clientId, date, label, muscleGroups: muscleGroups || [], exercises, instructions: instructions || "", ...(wod ? { wod: true } : {}) };
        try {
          await setDoc(doc(firestore, "scheduledWorkouts", id), entry);
        } catch (err) {
          throw new Error("Couldn't schedule that workout — " + (err.message || "please try again."));
        }
        return entry;
      },

      async scheduleWorkoutRecurring(clientId, { startDate, weeks, label, muscleGroups, exercises, instructions }) {
        const dates = [];
        const d = new Date(startDate);
        for (let i = 0; i < weeks; i++) {
          dates.push(localDateKey(d));
          d.setDate(d.getDate() + 7);
        }
        const batch = writeBatch(firestore);
        dates.forEach((date) => {
          const id = `${clientId}__${date}`;
          batch.set(doc(firestore, "scheduledWorkouts", id), { id, clientId, date, label, muscleGroups: muscleGroups || [], exercises, instructions: instructions || "" });
        });
        try {
          await batch.commit();
        } catch (err) {
          throw new Error("Couldn't schedule that workout — " + (err.message || "please try again."));
        }
        return dates;
      },

      // Same as scheduleWorkout, but for an arbitrary hand-picked set of
      // dates (e.g. every Mon/Wed/Fri circled on a calendar) rather than a
      // fixed weekly cadence.
      async scheduleWorkoutDates(clientId, { dates, label, muscleGroups, exercises, instructions }) {
        const batch = writeBatch(firestore);
        dates.forEach((date) => {
          const id = `${clientId}__${date}`;
          batch.set(doc(firestore, "scheduledWorkouts", id), { id, clientId, date, label, muscleGroups: muscleGroups || [], exercises, instructions: instructions || "" });
        });
        try {
          await batch.commit();
        } catch (err) {
          throw new Error("Couldn't schedule that workout — " + (err.message || "please try again."));
        }
        return dates;
      },

      // Saves a coach-built "workout of the day" (or an edit to any
      // scheduled workout) onto a client's calendar, under the same
      // deterministic clientId__date id every scheduled day uses — so it
      // shows on the Training tab and both calendars, drags/moves, and
      // logs into history + PBs exactly like a program workout. When an
      // edit changes the date (or the entry had a non-deterministic id
      // from a calendar drag), the old doc is removed only after the new
      // one is written, so the workout moves rather than duplicates.
      async saveScheduledWorkout(clientId, { previousId, date, label, muscleGroups, exercises, instructions, wod }) {
        const id = `${clientId}__${date}`;
        const entry = { id, clientId, date, label, muscleGroups: muscleGroups || [], exercises: exercises || [], instructions: instructions || "", ...(wod ? { wod: true } : {}) };
        try {
          // One batch, not two separate awaited calls — a connection drop
          // between the create and the delete used to leave the new doc
          // committed with the old one never removed, duplicating the
          // workout on both dates with no rollback and no retry logic
          // anywhere to detect or merge it.
          const batch = writeBatch(firestore);
          batch.set(doc(firestore, "scheduledWorkouts", id), entry);
          if (previousId && previousId !== id) batch.delete(doc(firestore, "scheduledWorkouts", previousId));
          // Local-first (#126): one batch, applied on the phone at once.
          await localFirst(batch.commit(), { label: "workout" });
        } catch (err) {
          throw new Error("Couldn't save that workout — " + (err.message || "please try again."));
        }
        return entry;
      },

      unscheduleWorkout(clientId, date) {
        deleteDoc(doc(firestore, "scheduledWorkouts", `${clientId}__${date}`)).catch(console.error);
      },

      // A single WOD/"today's workout" pushed onto every given client's
      // calendar at once, on the same date — same doc shape and deterministic
      // id (clientId__date) as scheduleWorkout, so it shows up in each
      // client's Training tab/calendar exactly like any other scheduled
      // day, just written for the whole roster in one pass. Chunked at 400
      // writes per batch (Firestore's cap is 500) the same way every other
      // bulk write in this app is.
      async broadcastWorkout(clientIds, { date, label, muscleGroups, exercises }) {
        const entries = clientIds.map((clientId) => {
          const id = `${clientId}__${date}`;
          return { id, clientId, date, label, muscleGroups: muscleGroups || [], exercises, broadcast: true };
        });
        try {
          for (let i = 0; i < entries.length; i += 400) {
            const batch = writeBatch(firestore);
            entries.slice(i, i + 400).forEach((entry) => batch.set(doc(firestore, "scheduledWorkouts", entry.id), entry));
            await batch.commit();
          }
        } catch (err) {
          throw new Error("Couldn't broadcast that workout — " + (err.message || "please try again."));
        }
        return entries;
      },

      // Deletes one specific scheduled workout by its own doc id — used by
      // swipe-to-delete on the calendar, where a day can now hold more than
      // one scheduled workout (dragged/moved ones use a fresh id instead of
      // the deterministic `${clientId}__${date}` one).
      deleteScheduledWorkoutById(workoutId) {
        deleteDoc(doc(firestore, "scheduledWorkouts", workoutId)).catch(console.error);
      },

      // Moves one specific scheduled workout to a new date WITHOUT touching
      // whatever else is already scheduled on that destination date — both
      // must coexist. Drag-and-drop on the calendar must never silently
      // remove/overwrite another day's workout; only explicit swipe-delete
      // (deleteScheduledWorkoutById) removes anything.
      async moveScheduledWorkout(clientId, workoutId, toDate) {
        const entry = (db.scheduledWorkouts[clientId] || []).find((w) => w.id === workoutId);
        if (!entry) return;
        const newId = newDocId("scheduledWorkouts");
        try {
          // One batch — see saveScheduledWorkout's comment above for why
          // a create-then-separately-awaited-delete can duplicate the
          // workout on both the old and new date if the second call
          // fails after the first already committed.
          const batch = writeBatch(firestore);
          batch.set(doc(firestore, "scheduledWorkouts", newId), {
            id: newId,
            clientId,
            date: toDate,
            label: entry.label,
            muscleGroups: entry.muscleGroups || [],
            exercises: entry.exercises,
            instructions: entry.instructions || "",
            ...(entry.wod ? { wod: true } : {}),
          });
          batch.delete(doc(firestore, "scheduledWorkouts", workoutId));
          await localFirst(batch.commit(), { label: "workout" });
        } catch (err) {
          throw new Error("Couldn't move that workout — " + (err.message || "please try again."));
        }
      },

      // Removes a completed session (a workoutLogs entry) entirely — used
      // by the coach's calendar bulk-delete for cleaning up test/duplicate
      // entries, including client-logged cardio sessions.
      // Returns the delete itself (already logged on failure), so a caller
      // like the client's swipe-to-delete can react to a failed delete.
      deleteWorkoutLog(logId) {
        const done = deleteDoc(doc(firestore, "workoutLogs", logId));
        done.catch(console.error);
        return done;
      },

      // Coach corrections to an already-completed session — editing the
      // logged sets/reps or which exercises were done, from the "..." menu
      // on a workout log (Trainerize's Edit Stats / Edit This Workout).
      // `extra` lets the same save also fix the session's name (dayLabel)
      // when it was logged under the wrong workout.
      // { localFirst: true } (the client app) returns at once instead of
      // waiting for the server (#126); the coach console still waits.
      async updateWorkoutLogEntries(logId, entries, extra, { localFirst: fast = false } = {}) {
        try {
          const write = updateDoc(doc(firestore, "workoutLogs", logId), { entries, ...(extra || {}) });
          if (fast) return await localFirst(write, { label: "workout" });
          return await savedOrQueued(write);
        } catch (err) {
          throw new Error("Couldn't save your changes — " + (err.message || "check your connection and try again."));
        }
      },

      // Moves a completed log onto a different calendar date, keeping the
      // original time-of-day so ordering within that day is unaffected.
      moveWorkoutLog(logId, currentDateMs, newDateKey) {
        const original = new Date(currentDateMs);
        const next = new Date(newDateKey);
        next.setHours(original.getHours(), original.getMinutes(), original.getSeconds(), original.getMilliseconds());
        updateDoc(doc(firestore, "workoutLogs", logId), { date: next.getTime() }).catch(console.error);
      },

      // Undoes a completion: deletes the log and re-creates a scheduled
      // (not-yet-done) workout for that same day from what was logged, so
      // the client sees it as still to-do rather than losing the day's plan.
      async revertWorkoutLogToScheduled(log) {
        const dateKey = localDateKey(log.date);
        const exercises = (log.entries || []).map((e) => ({
          exerciseId: e.exerciseId,
          targetSets: (e.sets || []).length || 1,
          targetReps: e.sets?.[0]?.reps ?? 8,
        }));
        const id = `${log.clientId}__${dateKey}`;
        try {
          // One batch — same reasoning as moveScheduledWorkout/
          // saveScheduledWorkout above: without it, a connection drop
          // between the two separate awaited calls could leave the
          // workout recreated as "scheduled" AND still sitting in
          // workoutLogs as "completed."
          const batch = writeBatch(firestore);
          batch.set(doc(firestore, "scheduledWorkouts", id), {
            id,
            clientId: log.clientId,
            date: dateKey,
            label: log.dayLabel || "Workout",
            muscleGroups: [],
            exercises,
          });
          batch.delete(doc(firestore, "workoutLogs", log.id));
          await batch.commit();
        } catch (err) {
          throw new Error("Couldn't revert that workout — " + (err.message || "please try again."));
        }
      },

      // Reminders for the client to log a bodyweight/measurements check-in
      // on a given date — completion is derived from whether a weighIn
      // exists for that date, not tracked separately here.
      async scheduleBodyStatsCheckin(clientId, { startDate, weeks = 1 }) {
        const dates = [];
        const d = new Date(startDate);
        for (let i = 0; i < weeks; i++) {
          dates.push(localDateKey(d));
          d.setDate(d.getDate() + 7);
        }
        const batch = writeBatch(firestore);
        dates.forEach((date) => {
          const id = `${clientId}__${date}`;
          batch.set(doc(firestore, "bodyStatsSchedules", id), { id, clientId, date });
        });
        try {
          await batch.commit();
        } catch (err) {
          throw new Error("Couldn't schedule that check-in — " + (err.message || "please try again."));
        }
        return dates;
      },

      unscheduleBodyStatsCheckin(clientId, date) {
        deleteDoc(doc(firestore, "bodyStatsSchedules", `${clientId}__${date}`)).catch(console.error);
      },

      async updateUser(id, data) {
        try {
          // A client who's been invited but hasn't activated yet has no
          // real users/{id} doc — they're shown from the invites
          // collection instead — so updateDoc would fail outright with
          // "No document to update." setDoc+merge creates it if missing
          // and behaves exactly like updateDoc when it already exists.
          await setDoc(doc(firestore, "users", id), stripUndefined(data), { merge: true });
        } catch (err) {
          throw new Error("Couldn't save — " + (err.message || "please try again."));
        }
      },

      // Coach-facing notifications — events that can't be derived live from
      // existing state (unlike unread messages / due check-ins / today's
      // workout, which the client app already computes on the fly).
      async notifyCoach(clientId, clientName, type, message) {
        const id = newDocId("notifications");
        const notification = { id, clientId, clientName, type, message, createdAt: Date.now(), read: false };
        try {
          await setDoc(doc(firestore, "notifications", id), notification);
        } catch (err) {
          console.error("Couldn't send notification to coach:", err);
        }
      },
      markNotificationRead(id) {
        updateDoc(doc(firestore, "notifications", id), { read: true }).catch(console.error);
      },
      markAllNotificationsRead() {
        (db.notifications || []).filter((n) => !n.read).forEach((n) => updateDoc(doc(firestore, "notifications", n.id), { read: true }).catch(console.error));
      },

      // Challenges — leaderboard/threshold competitions computed live from
      // existing workout/weigh-in/check-in data, not tracked separately.
      async createChallenge(data) {
        const id = newDocId("challenges");
        const challenge = { id, name: "", description: "", type: "leaderboard", metric: "workouts", participantIds: [], createdAt: Date.now(), ...data };
        try {
          await setDoc(doc(firestore, "challenges", id), challenge);
        } catch (err) {
          throw new Error("Couldn't create that challenge — " + (err.message || "please try again."));
        }
        return challenge;
      },
      async updateChallenge(id, data) {
        try {
          await updateDoc(doc(firestore, "challenges", id), data);
        } catch (err) {
          throw new Error("Couldn't save that challenge — " + (err.message || "please try again."));
        }
      },
      deleteChallenge(id) {
        deleteDoc(doc(firestore, "challenges", id)).catch(console.error);
      },

      // Groups — coach-managed groups of clients for group messaging. The
      // coach-side-only Groups tab (see src/coach/CoachGroups.jsx).
      async createGroup(data) {
        const id = newDocId("groups");
        const group = { id, name: "", description: "", memberIds: [], createdAt: Date.now(), ...data };
        try {
          await setDoc(doc(firestore, "groups", id), group);
        } catch (err) {
          throw new Error("Couldn't create that group — " + (err.message || "please try again."));
        }
        return group;
      },
      async updateGroup(id, data) {
        try {
          // A removed member's uid was stamped onto every PAST
          // groupMessages doc's memberIds at send time (see
          // sendGroupMessage below) — that snapshot was never revisited
          // on membership change, so the Firestore rule's `request.auth
          // .uid in resource.data.memberIds` check kept matching old
          // messages forever even after removal, letting a removed
          // member keep reading the group's entire chat history. Strip
          // their uid from every existing message for this group at the
          // same time their membership actually changes, so removal
          // revokes access to history too, not just future messages.
          if (data.memberIds) {
            const current = (db.groups || []).find((g) => g.id === id);
            const removedIds = removedMemberIds(current?.memberIds, data.memberIds);
            if (removedIds.length > 0) {
              const msgs = db.groupMessages[id] || [];
              for (let i = 0; i < msgs.length; i += 400) {
                const batch = writeBatch(firestore);
                msgs.slice(i, i + 400).forEach((m) => {
                  batch.update(doc(firestore, "groupMessages", m.id), { memberIds: arrayRemove(...removedIds) });
                });
                await batch.commit();
              }
            }
          }
          await updateDoc(doc(firestore, "groups", id), data);
        } catch (err) {
          throw new Error("Couldn't save that group — " + (err.message || "please try again."));
        }
      },
      // Firestore doesn't cascade-delete — batch-remove the group's own
      // message history (already held locally via db.groupMessages, no
      // extra read needed) alongside the group doc itself, chunked the
      // same way the bulk food/meal imports are, so a group with a long
      // history doesn't exceed a single batch's 500-write limit.
      async deleteGroup(id) {
        try {
          const msgs = db.groupMessages[id] || [];
          for (let i = 0; i < msgs.length; i += 400) {
            const batch = writeBatch(firestore);
            msgs.slice(i, i + 400).forEach((m) => batch.delete(doc(firestore, "groupMessages", m.id)));
            await batch.commit();
          }
          await deleteDoc(doc(firestore, "groups", id));
        } catch (err) {
          throw new Error("Couldn't delete that group — " + (err.message || "please try again."));
        }
      },
      // fromClientId/fromName are only passed when a CLIENT is sending —
      // the coach's own composer omits them, same shape as the existing
      // 1:1 sendMessage's "coach"/"client" `from`. memberIds is stamped
      // from the group's CURRENT roster at send time, which does double
      // duty: it's what makes this message match a member's own
      // array-contains watch (see the client-side `groupMessages` watch
      // above), AND — since a client can't read another client's `users`
      // doc, so can't look up a fellow member's name the way the coach's
      // own view does via clientsById — it's the only way another
      // member's display name ever reaches a client's screen at all.
      sendGroupMessage(groupId, text, fromClientId, fromName) {
        const trimmed = (text || "").trim();
        if (!trimmed) return;
        const group = (db.groups || []).find((g) => g.id === groupId);
        const id = newDocId("groupMessages");
        const msg = {
          id,
          groupId,
          from: fromClientId ? "client" : "coach",
          text: trimmed,
          date: Date.now(),
          memberIds: group?.memberIds || [],
          ...(fromClientId ? { fromClientId, fromName: fromName || "" } : {}),
        };
        setDoc(doc(firestore, "groupMessages", id), msg)
          .then(() => pushNotify("groupMessage", { id }))
          .catch(console.error);
      },

      createSavedMeal(clientId, meal) {
        const id = newDocId("savedMeals");
        const savedMeal = { id, clientId, createdAt: Date.now(), ...meal };
        setDoc(doc(firestore, "savedMeals", id), savedMeal).catch(console.error);
        return savedMeal;
      },

      // Editing a saved meal in place (name, ingredients, totals) — before
      // this the only way to change one was to delete and rebuild it.
      updateSavedMeal(clientId, mealId, meal) {
        const { id: _id, clientId: _cid, createdAt: _c, ...fields } = meal || {};
        updateDoc(doc(firestore, "savedMeals", mealId), { ...stripUndefined(fields), updatedAt: Date.now() }).catch(console.error);
      },

      deleteSavedMeal(clientId, mealId) {
        deleteDoc(doc(firestore, "savedMeals", mealId)).catch(console.error);
      },

      addHabit(clientId, label, durationWeeks) {
        const id = newDocId("habits");
        const weeks = Number(durationWeeks) || null;
        const habit = {
          id,
          clientId,
          label: label.trim(),
          createdAt: Date.now(),
          durationWeeks: weeks,
          endsAt: weeks ? Date.now() + weeks * 7 * 86400000 : null,
        };
        setDoc(doc(firestore, "habits", id), habit).catch(console.error);
        return habit;
      },

      removeHabit(clientId, habitId) {
        deleteDoc(doc(firestore, "habits", habitId)).catch(console.error);
      },

      // Returns the write promise (rather than swallowing errors internally,
      // like most other fire-and-forget actions here) so the habit checklist
      // can optimistically flip the checkbox on tap and revert it — with a
      // toast — if the save actually failed instead of just silently doing
      // nothing, which is what made a real permission/network failure here
      // look identical to the button not working at all.
      toggleHabitToday(clientId, habitId) {
        const dateKey = localDateKey();
        const current = (db.habitLog[clientId] || {})[dateKey] || [];
        const next = current.includes(habitId) ? current.filter((id) => id !== habitId) : [...current, habitId];
        return setDoc(doc(firestore, "habitLog", clientId), { [dateKey]: next }, { merge: true }).catch((err) => {
          logClientError(clientId, "Toggle habit", err.message || "unknown error");
          throw err;
        });
      },

      // Master workout templates — reusable building blocks, independent of
      // any single program, that can be dropped into a phase.
      // Both awaited and rejecting on failure (not the earlier fire-and-forget
      // + console.error-only pattern) so a caller building a workout in the
      // editor — the exercises the coach just dragged in — can tell a failed
      // save from a real one instead of showing "Saved" regardless.
      async createMasterWorkout(data) {
        const id = newDocId("masterWorkouts");
        const workout = { id, label: "New Workout", muscleGroups: [], exercises: [], instructions: "", createdAt: Date.now(), ...data };
        await setDoc(doc(firestore, "masterWorkouts", id), stripUndefined(workout));
        return workout;
      },
      async updateMasterWorkout(id, data) {
        await updateDoc(doc(firestore, "masterWorkouts", id), stripUndefined(data));
      },
      deleteMasterWorkout(id) {
        deleteDoc(doc(firestore, "masterWorkouts", id)).catch(console.error);
      },

      // Master meal templates — coach-authored, reusable across clients.
      createMasterMeal(data) {
        const id = newDocId("masterMeals");
        const meal = { id, name: "New Meal", ingredients: [], cals: 0, protein: 0, carbs: 0, fat: 0, createdAt: Date.now(), ...data };
        setDoc(doc(firestore, "masterMeals", id), meal).catch(console.error);
        return meal;
      },
      updateMasterMeal(id, data) {
        updateDoc(doc(firestore, "masterMeals", id), data).catch(console.error);
      },
      deleteMasterMeal(id) {
        deleteDoc(doc(firestore, "masterMeals", id)).catch(console.error);
      },

      // One-time bulk import of the 200-meal Australian fitness-meal set
      // (src/lib/fitnessMealsAU.js) into the Meal Library, same idempotent
      // pattern as importBuiltInFoods — only writes meals not already
      // imported (matched by their stable au_meal_NNN id), so re-running
      // it never reverts a photo or macro edit already made to one.
      // Same "paste Name | URL, match by name" bulk pattern as
      // bulkImportExerciseVideos — lets a big batch of sourced meal
      // photos be applied in one paste instead of one at a time through
      // the per-meal camera button.
      async bulkImportMealPhotos(pairs) {
        const matched = [];
        const unmatched = [];
        (pairs || []).forEach(({ name, url }) => {
          const target = (name || "").trim().toLowerCase();
          const meal = (db.masterMeals || []).find((m) => (m.name || "").trim().toLowerCase() === target);
          if (meal && url) matched.push({ id: meal.id, url: url.trim() });
          else unmatched.push(name);
        });
        if (matched.length > 0) {
          try {
            for (let i = 0; i < matched.length; i += 400) {
              const chunk = matched.slice(i, i + 400);
              const batch = writeBatch(firestore);
              chunk.forEach(({ id, url }) => batch.update(doc(firestore, "masterMeals", id), { photoUrl: url }));
              await batch.commit();
            }
          } catch (err) {
            throw new Error("Couldn't import photos — " + (err.message || "please try again."));
          }
        }
        return { matchedCount: matched.length, unmatched };
      },

      // Wipes every meal's photo in one go — an escape hatch for when a
      // batch of sourced photos turns out to be a bad fit and a coach
      // would rather start over than remove them one by one.
      async clearAllMealPhotos() {
        const withPhoto = (db.masterMeals || []).filter((m) => m.photoUrl);
        if (withPhoto.length === 0) return { clearedCount: 0 };
        try {
          for (let i = 0; i < withPhoto.length; i += 400) {
            const batch = writeBatch(firestore);
            withPhoto.slice(i, i + 400).forEach((m) => batch.update(doc(firestore, "masterMeals", m.id), { photoUrl: deleteField() }));
            await batch.commit();
          }
        } catch (err) {
          throw new Error("Couldn't clear meal photos — " + (err.message || "please try again."));
        }
        return { clearedCount: withPhoto.length };
      },

      // Always (re)writes all 200 meals to match the current generated
      // list — not just insert-if-missing — so that if the meal list is
      // ever regenerated (new names/macros), re-running this brings the
      // library back in sync instead of leaving stale names stuck forever.
      // A coach's own photoUrl on a given meal id is always preserved.
      async importFitnessMealsAU() {
        // Dynamically imported rather than loaded at module scope — this
        // 536KB data file is only ever needed for this one explicit
        // coach-triggered import action, never on a normal app open, so
        // statically importing it here would mean every single person who
        // opens APEX (client or coach, every single time) downloads and
        // parses it before anything can render, for a feature the
        // overwhelming majority of opens never touch.
        // Plus the 100-meal "Insta" batch (instaMealsAU.js: high-protein
        // breakfasts/lunches/dinners with stock photos). A meal's own
        // photoUrl only applies when the coach hasn't set one.
        const [{ FITNESS_MEALS_AU }, { INSTA_MEALS_AU }] = await Promise.all([import("./fitnessMealsAU"), import("./instaMealsAU")]);
        const ALL_MEALS = [...FITNESS_MEALS_AU, ...INSTA_MEALS_AU];
        const existingById = new Map((db.masterMeals || []).map((m) => [m.id, m]));
        const newCount = ALL_MEALS.filter((m) => !existingById.has(m.id)).length;
        try {
          for (let i = 0; i < ALL_MEALS.length; i += 400) {
            const batch = writeBatch(firestore);
            ALL_MEALS.slice(i, i + 400).forEach((meal) => {
              const existing = existingById.get(meal.id);
              batch.set(doc(firestore, "masterMeals", meal.id), existing?.photoUrl ? { ...meal, photoUrl: existing.photoUrl } : meal);
            });
            await batch.commit();
          }
        } catch (err) {
          throw new Error("Couldn't import the meal list — " + (err.message || "please try again."));
        }
        return { importedCount: newCount };
      },

      // A client's assigned meal plan — one doc per client (doc id ===
      // clientId), built from master meals referenced by id so an edit to
      // a master meal's macros is reflected everywhere it's assigned
      // without having to touch every client's plan. `days` is the whole
      // day-tabbed structure from the builder; saving always replaces it
      // wholesale rather than patching individual slots. `weeks` +
      // `startDate` let the client app show "Week X of Y" — both are
      // optional so older plans saved before this field existed still load
      // fine as an undated, single-block plan.
      setMealPlan(clientId, { days, weeks, startDate }) {
        setDoc(doc(firestore, "mealPlans", clientId), { clientId, days, weeks: weeks || null, startDate: startDate || null, updatedAt: Date.now() })
          .then(() => pushNotify("mealPlan", { clientId }))
          .catch(console.error);
      },

      // Lets a client swap one assigned meal for an alternative themselves
      // (Firestore rules only let them update() their own plan doc, and
      // only its content — never reassign it to another clientId).
      swapMealPlanMeal(clientId, dayId, slot, index, newMealId) {
        const plan = (db.mealPlans[clientId] || [])[0];
        if (!plan) return;
        const days = plan.days.map((d) => {
          if (d.id !== dayId) return d;
          const nextSlot = [...(d.meals[slot] || [])];
          nextSlot[index] = newMealId;
          return { ...d, meals: { ...d.meals, [slot]: nextSlot }, autoSlots: { ...(d.autoSlots || {}), [slot]: false } };
        });
        updateDoc(doc(firestore, "mealPlans", clientId), { days }).catch(console.error);
      },

      // Custom foods — coach-added, merged with the static FOOD_DATABASE
      // wherever the client searches for food to log.
      createFood(data) {
        const id = newDocId("customFoods");
        // The one gate every food-creation path shares (coach-added,
        // client Quick Add, barcode import/correction) — strips any
        // imperial/kg unit, invalid custom-unit weight, or non-positive
        // per/defaultQty before it can ever reach the shared food
        // library, rather than relying on each caller to validate its
        // own input correctly.
        const food = { id, name: "", cals: 0, protein: 0, carbs: 0, fat: 0, ...sanitizeFoodUnits(data) };
        setDoc(doc(firestore, "customFoods", id), food).catch(console.error);
        return food;
      },
      // A live (not locally-cached) check for an existing customFoods entry
      // for a given barcode — used immediately before creating one, so two
      // clients scanning the SAME product within the same network round-trip
      // (neither has the other's write synced down to their own local cache
      // yet) converge on the one that actually landed first instead of each
      // creating their own near-duplicate. A deterministic doc id would be
      // the more airtight fix, but customFoods' own rule only lets a COACH
      // update an existing doc (see firestore.rules) — the second client's
      // write would hit that as a permission-denied error instead of a
      // harmless duplicate, which is worse. This narrows the race window
      // to the gap between this read and the create, rather than closing
      // it completely, without touching that access model.
      async findCustomFoodByBarcode(barcode) {
        if (!barcode) return null;
        try {
          const snap = await getDocs(query(collection(firestore, "customFoods"), where("barcode", "==", barcode)));
          if (snap.empty) return null;
          // More than one doc can share a barcode — a client's own
          // correction (see buildCorrectedFood in barcodeLookup.js) is
          // always a fresh create, never an update (clients can't update
          // an existing customFoods doc; see firestore.rules), so the
          // original scanned entry and a correction for it coexist as
          // separate docs. Always resolve to the best one, never just
          // whichever the query happened to return first.
          return pickBestFoodForBarcode(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
        } catch {
          return null;
        }
      },
      updateFood(id, data) {
        updateDoc(doc(firestore, "customFoods", id), sanitizeFoodUnits(data)).catch(console.error);
      },
      deleteFood(id) {
        deleteDoc(doc(firestore, "customFoods", id)).catch(console.error);
      },

      // Turns the static built-in food list into real, editable Firestore
      // docs (same collection as custom foods, same ids as FOOD_DATABASE)
      // so a coach can add a photo or correct macros on a food that used
      // to be locked. Only writes the ones not already imported, so
      // running it again after editing an imported food never reverts
      // that edit — it just picks up any built-ins added since last time.
      async importBuiltInFoods() {
        // Same reasoning as importFitnessMealsAU() above — a 208KB data
        // file loaded only for this one explicit coach action, dynamically
        // imported so it's never part of what every app open has to fetch
        // and parse first.
        const { FOOD_DATABASE } = await import("./foodDatabase");
        const existingIds = new Set((db.customFoods || []).map((f) => f.id));
        const toImport = FOOD_DATABASE.filter((f) => !existingIds.has(f.id));
        if (toImport.length === 0) return { importedCount: 0 };
        try {
          for (let i = 0; i < toImport.length; i += 400) {
            const batch = writeBatch(firestore);
            toImport.slice(i, i + 400).forEach((food) => batch.set(doc(firestore, "customFoods", food.id), food));
            await batch.commit();
          }
        } catch (err) {
          throw new Error("Couldn't import the built-in foods — " + (err.message || "please try again."));
        }
        return { importedCount: toImport.length };
      },

      // Habit presets — the master suggestion list offered when adding a
      // client's daily habits (replaces a hardcoded constant).
      createHabitPreset(label) {
        const id = newDocId("habitPresets");
        const preset = { id, label: label.trim() };
        setDoc(doc(firestore, "habitPresets", id), preset).catch(console.error);
        return preset;
      },
      deleteHabitPreset(id) {
        deleteDoc(doc(firestore, "habitPresets", id)).catch(console.error);
      },

      // Check-in form templates — a custom question builder (text/number/
      // rating/photo questions), scheduled recurring onto a client's week.
      async createForm(data) {
        const id = newDocId("forms");
        const form = { id, name: "New Check-in", description: "", questions: [], createdAt: Date.now(), ...data };
        try {
          await setDoc(doc(firestore, "forms", id), form);
        } catch (err) {
          throw new Error("Couldn't create that form — " + (err.message || "please try again."));
        }
        return form;
      },
      async updateForm(id, data) {
        try {
          await updateDoc(doc(firestore, "forms", id), data);
        } catch (err) {
          throw new Error("Couldn't save that form — " + (err.message || "please try again."));
        }
      },
      deleteForm(id) {
        deleteDoc(doc(firestore, "forms", id)).catch(console.error);
        Object.values(db.formSchedules)
          .flat()
          .filter((s) => s.formId === id)
          .forEach((s) => deleteDoc(doc(firestore, "formSchedules", s.id)).catch(console.error));
      },

      // Recurring weekly form schedules per client — same mental model as a
      // program day recurring on the client's rotation, but for check-ins.
      scheduleForm(clientId, formId, dayOfWeek) {
        const id = newDocId("formSchedules");
        const schedule = { id, clientId, formId, dayOfWeek, active: true, createdAt: Date.now() };
        setDoc(doc(firestore, "formSchedules", id), schedule).catch(console.error);
        return schedule;
      },
      unscheduleForm(clientId, scheduleId) {
        deleteDoc(doc(firestore, "formSchedules", scheduleId)).catch(console.error);
      },
      toggleFormSchedule(clientId, scheduleId) {
        const schedules = db.formSchedules[clientId] || [];
        const current = schedules.find((s) => s.id === scheduleId);
        if (!current) return;
        updateDoc(doc(firestore, "formSchedules", scheduleId), { active: !current.active }).catch(console.error);
      },

      // Free-form client tags, shown on the Summary tab.
      addClientTag(clientId, label) {
        const trimmed = label.trim();
        if (!trimmed) return;
        const existing = db.clientTags[clientId] || [];
        if (existing.some((t) => t.toLowerCase() === trimmed.toLowerCase())) return;
        setDoc(doc(firestore, "users", clientId), { clientTags: [...existing, trimmed] }, { merge: true }).catch(console.error);
      },
      removeClientTag(clientId, label) {
        const existing = db.clientTags[clientId] || [];
        setDoc(doc(firestore, "users", clientId), { clientTags: existing.filter((t) => t !== label) }, { merge: true }).catch(console.error);
      },

      // Private trainer notes on a client's Summary — coach-only, never shown to the client.
      // workoutLogId, when given, ties this note to one specific completed
      // workout (Trainerize calls this "This Workout's Note") rather than
      // it just being a general note about the client.
      addClientNote(clientId, text, workoutLogId) {
        const trimmed = text.trim();
        if (!trimmed) return null;
        const id = newDocId("clientNotes");
        const note = {
          id,
          clientId,
          text: trimmed,
          date: Date.now(),
          ...(workoutLogId ? { workoutLogId } : {}),
        };
        setDoc(doc(firestore, "clientNotes", id), note).catch(console.error);
        return note;
      },
      updateClientNote(noteId, text) {
        updateDoc(doc(firestore, "clientNotes", noteId), { text: text.trim() }).catch(console.error);
      },
      deleteClientNote(clientId, noteId) {
        deleteDoc(doc(firestore, "clientNotes", noteId)).catch(console.error);
      },

      // APEX-detected context a coach has explicitly approved from a
      // freeform note (see detectNoteContext in lib/apexInsights.js) —
      // structured enough for the insight engine to reference, but only
      // ever created here, from a coach's own click. Nothing writes this
      // collection automatically.
      addClientContext(clientId, category, text, noteId) {
        const trimmed = (text || "").trim();
        if (!trimmed) return;
        const id = newDocId("clientContext");
        setDoc(doc(firestore, "clientContext", id), {
          id,
          clientId,
          category,
          text: trimmed,
          createdAt: Date.now(),
          ...(noteId ? { noteId } : {}),
        }).catch(console.error);
      },
      deleteClientContext(clientId, contextId) {
        deleteDoc(doc(firestore, "clientContext", contextId)).catch(console.error);
      },

      // Server-side LLM call (see functions/index.js) that replaces the
      // local keyword heuristic in lib/apexInsights.js's detectNoteContext
      // with real language understanding — same return shape either way
      // ({ items: [{category, suggestion}] }), so callers don't need to
      // know which one actually ran. Falls back to the local heuristic on
      // any failure (network issue, or simply that the coach hasn't set
      // the ANTHROPIC_API_KEY secret yet) rather than surfacing an error
      // for what's an optional, advisory suggestion anyway.
      async analyzeNoteContext(text) {
        try {
          const result = await httpsCallable(functions, "analyzeNoteContext")({ text });
          return result.data?.items || [];
        } catch (err) {
          console.warn("analyzeNoteContext Cloud Function unavailable, using local heuristic:", err.message);
          return detectNoteContext(text);
        }
      },

      // Same fallback pattern as analyzeNoteContext above, but for
      // rephrasing an already-fired insight rule's reasons into one
      // sentence — the rule's own static `suggestion` string is the
      // fallback, so an insight is never left without one.
      async phraseApexSuggestion(title, reasons, fallback) {
        try {
          const result = await httpsCallable(functions, "phraseApexSuggestion")({ title, reasons });
          return result.data?.suggestion || fallback;
        } catch (err) {
          console.warn("phraseApexSuggestion Cloud Function unavailable, using static suggestion:", err.message);
          return fallback;
        }
      },

      // The Nutrition tab's "AI Nutrition Help" assistant. Fully local —
      // matches the client's message (a restaurant name, a calorie
      // target, "high protein dinner", etc.) against a built-in fast-food
      // menu database and the app's own 400+ real meal library, ranked
      // against their actual remaining calories/macros for today. No
      // network call, no API key, so it can never depend on anything
      // outside this app being configured.
      async nutritionAiHelp(message, context, history, excludeNames) {
        void history; // kept in the signature for API-shape compatibility with callers
        // Dynamically imported — this module carries the 536KB
        // FITNESS_MEALS_AU meal library plus its own built-in fast-food
        // menu data, needed only when a client actually opens "AI
        // Nutrition Help", never on a normal app launch.
        const { getLocalNutritionSuggestion } = await import("./restaurantNutrition");
        return getLocalNutritionSuggestion(message, context, excludeNames);
      },

      // Finishes a WHOOP OAuth connect — the client was just sent to
      // WHOOP's own sign-in page and came back with a `code` in the URL
      // (see the redirect flow in ClientApp.jsx). The actual token
      // exchange only happens server-side (functions/index.js) since it
      // needs the WHOOP client secret, which must never reach the browser.
      async connectWhoop(code, redirectUri) {
        try {
          await httpsCallable(functions, "whoopConnect")({ code, redirectUri });
        } catch (err) {
          throw new Error(err.message || "Couldn't connect WHOOP — please try again.");
        }
      },

      async disconnectWhoop() {
        try {
          await httpsCallable(functions, "whoopDisconnect")();
        } catch (err) {
          throw new Error(err.message || "Couldn't disconnect WHOOP — please try again.");
        }
      },

      // The coach's automated welcome message template (text + optional PDF),
      // auto-sent when a client activates their account.
      async updateWelcomeMessage(patch) {
        const next = { ...(db.welcomeMessage || DEFAULT_WELCOME_MESSAGE), ...patch };
        try {
          await setDoc(doc(firestore, "settings", "welcomeMessage"), next);
        } catch (err) {
          throw new Error("Couldn't save — " + (err.message || "please try again."));
        }
      },

      // Coach-customizable branding — login background photo + app logo.
      // Public/pre-auth read (see the watchDoc above), coach-only write.
      //
      // This used to rebuild the whole doc from local `db.appDesign` and
      // setDoc it with no merge — a lost-update race. Saving any one design
      // field (say, a new logo) while the local copy of another field (say,
      // clientDarkMode) was even briefly stale silently reverted that other
      // field for every client, with nothing on screen to suggest why.
      // merge:true against Firestore's own current doc removes the race
      // entirely — no need to know or resend fields this call isn't touching.
      async updateAppDesign(patch) {
        try {
          await setDoc(doc(firestore, "settings", "appDesign"), patch, { merge: true });
        } catch (err) {
          throw new Error("Couldn't save — " + (err.message || "please try again."));
        }
      },

      // Client-submitted check-in responses.
      submitFormResponse(clientId, { formId, scheduleId, answers }) {
        const id = newDocId("formResponses");
        const response = { id, clientId, formId, scheduleId, date: Date.now(), answers, read: false };
        setDoc(doc(firestore, "formResponses", id), response)
          .then(() => pushNotify("checkin", {}))
          .catch((err) => {
            logClientError(clientId, "Submit check-in", err.message || "unknown error");
            console.error(err);
          });
        return response;
      },
      markFormResponseRead(id) {
        updateDoc(doc(firestore, "formResponses", id), { read: true }).catch(console.error);
      },

      // Coach video feedback (#219). Called ONLY by Publish, after the
      // finished video is uploaded — recording and editing never write
      // anything here. The doc id is fixed per draft, so a retried publish
      // overwrites the same doc instead of making a second one. The client
      // is told once per publish/replacement, after the doc is saved.
      async saveVideoFeedback(feedback, { notify } = {}) {
        try {
          await setDoc(doc(firestore, "videoFeedback", feedback.id), feedback, { merge: true });
        } catch (err) {
          throw new Error("Couldn't save the feedback — " + (err.message || "please try again."));
        }
        if (notify) pushNotify("videoFeedback", { id: feedback.id, update: notify === "updated" });
      },
      async updateVideoFeedbackSummary(id, summary) {
        try {
          await updateDoc(doc(firestore, "videoFeedback", id), { summary, updatedAt: Date.now() });
        } catch (err) {
          throw new Error("Couldn't save — " + (err.message || "please try again."));
        }
      },
      async deleteVideoFeedback(id) {
        try {
          await deleteDoc(doc(firestore, "videoFeedback", id));
        } catch (err) {
          throw new Error("Couldn't delete — " + (err.message || "please try again."));
        }
      },
      // The client's own "watched" mark — the only field rules let them change.
      markVideoFeedbackViewed(id) {
        updateDoc(doc(firestore, "videoFeedback", id), { viewedAt: Date.now() }).catch(console.error);
      },
      // Once a coach has seen a client-side save failure there's nothing
      // further to act on — removed rather than left to pile up forever.
      dismissErrorLog(id) {
        deleteDoc(doc(firestore, "errorLogs", id)).catch(console.error);
      },
    };
    return a;
  }, [db, raw, hasCoach]);

  // #354: unfinished chat uploads belong to the signed-in account; they're
  // restored (and finished ones sent) at sign-in, stopped at sign-out.
  // Loaded only once someone is signed in, never on the launch path.
  const uploadUid = authUser?.uid || null;
  const sendMessageForUploads = actions.sendMessage;
  useEffect(() => {
    let cancelled = false;
    if (!uploadUid) {
      if (uploadsLoaded) uploadsLoaded.then((m) => m.chatUploads.attach({ uid: null })).catch(() => {});
      return;
    }
    const t = setTimeout(() => {
      uploadsLoaded = uploadsLoaded || optionalImport(() => import("./uploads/chatUploads"));
      uploadsLoaded
        .then((m) => {
          if (!cancelled) m.chatUploads.attach({ uid: uploadUid, send: sendMessageForUploads });
        })
        .catch(() => {
          uploadsLoaded = null;
        });
    }, 1500);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [uploadUid, sendMessageForUploads]);

  const value = {
    db,
    session,
    currentUser,
    realUser: profile,
    viewingAsClient: !!viewAsClientId,
    startViewAsClient: (clientId, date, returnTo) => {
      setViewAsClientId(clientId);
      try {
        if (returnTo && profile?.id) localStorage.setItem(VIEW_AS_RETURN_KEY, JSON.stringify({ coachUid: profile.id, ...returnTo }));
        else localStorage.removeItem(VIEW_AS_RETURN_KEY);
      } catch {}
      writeViewAs(profile?.id ? { coachUid: profile.id, clientId } : null);
      setPendingCoachDate(date || null);
    },
    stopViewAsClient: () => {
      setViewAsClientId(null);
      writeViewAs(null);
      setPendingCoachDate(null);
    },
    pendingCoachDate,
    clearPendingCoachDate: () => setPendingCoachDate(null),
    hasCoach,
    authReady,
    sessionLoading,
    // #356: loading that can't finish by itself (shown by App.jsx's loading screen).
    sessionProblem: authUser && !profile ? profileProblem : null,
    dbReady,
    usersReady,
    ...actions,
  };
  return <AppCtx.Provider value={value}>{children}</AppCtx.Provider>;
}

export function useApp() {
  const ctx = useContext(AppCtx);
  if (!ctx) throw new Error("useApp must be used within AppProvider");
  return ctx;
}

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

// Train Solo's own soloPrograms/{id} doc is public-read (the customer
// catalogue needs to load before purchase — see firestore.rules), so the
// full phases/days/exercises array must never live on it: that would let
// anyone read a program's entire content for free, bypassing the
// Week-1-preview-only design. createSoloProgram/updateSoloProgram below
// instead write the full phases to the separately-gated
// soloProgramContent/{id} doc, and derive this small, genuinely public
// slice — the exact same "first two real exercises of Day 1" the Program
// Details screen already shows as its preview, plus the aggregate total
// week count (a program's length isn't sensitive) — onto the public doc
// itself.
export function computeWeekOnePreview(phases) {
  const day1 = (phases || [])[0]?.days?.[0];
  const totalWeeks = (phases || []).reduce((sum, p) => sum + (p.durationWeeks || 0), 0);
  // Phase names + lengths only (no days/exercises) — enough to show a
  // program's weekly structure on the pre-purchase details screen without
  // exposing any actual workout content.
  const phaseSummaries = (phases || []).map((p) => ({ name: p.name, durationWeeks: p.durationWeeks || 0 }));
  // The busiest week's session count — Train Solo only suggests a program
  // to customers who want at least that many sessions a week.
  const sessionsPerWeek = Math.max(0, ...(phases || []).map((p) => (p.days || []).length));
  if (!day1) return { totalWeeks, dayLabel: null, exercises: [], phaseSummaries, sessionsPerWeek };
  const exercises = (day1.exercises || []).filter((e) => !e.isRest).slice(0, 2);
  return { totalWeeks, dayLabel: day1.label, exercises, phaseSummaries, sessionsPerWeek };
}

// Flattens every program into an ordered list of "sessions" (days), each
// tagged with its program/phase context, so a client can rotate through them.
export function flattenSessions(program) {
  if (!program) return [];
  const out = [];
  for (const phase of programPhases(program)) {
    for (const d of phase.days) {
      out.push({ ...d, weekLabel: phase.name, programId: program.id, programName: program.name });
    }
  }
  return out;
}

// Picks which of a client's phases is "current" for a given date: the one
// whose date range contains it, else the most recently finished one, else
// the next upcoming one — so there's always a sensible program to show.
export function getCurrentPhase(phases, todayKey) {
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

// Whichever phase comes right after the current one on the timeline —
// positional (by sorted startDate), not gated on it starting strictly
// after the current phase's end date. A newly-added phase defaults its
// start date to today (see NewPhaseSheet), which is routinely still
// inside the current phase's date range; gating on "starts after current
// ends" made that common case invisible here even though it's clearly
// the next phase.
export function getNextPhase(phases, todayKey) {
  const current = getCurrentPhase(phases, todayKey);
  if (!current) return null;
  const sorted = [...(phases || [])].sort((a, b) => a.startDate.localeCompare(b.startDate));
  const idx = sorted.findIndex((p) => p.id === current.id);
  if (idx === -1) return null;
  return sorted[idx + 1] || null;
}

// True when a client genuinely needs their next training phase lined up
// soon: their current phase is the one actually running (or already
// over) — not one still waiting to start — has a real end date, that end
// date is 7 days away or less (including already past), AND nothing is
// already scheduled to pick up after it. Drives the automatic "Needs new
// phase" badge on the roster/client profile — not a manual tag, so it
// only ever shows for clients who genuinely need attention, not everyone
// the coach has simply added a note about.
export function needsNewPhaseSoon(currentPhase, nextPhase, todayKey) {
  if (!currentPhase?.endDate || nextPhase) return false;
  if (currentPhase.startDate > todayKey) return false; // hasn't started yet — not "current" in any real sense
  const daysLeft = Math.round((new Date(currentPhase.endDate).getTime() - new Date(todayKey).getTime()) / 86400000);
  return daysLeft <= 7;
}

export function estimate1RM(weight, reps) {
  if (!weight || !reps) return 0;
  return Math.round(weight * (1 + reps / 30) * 10) / 10;
}

// Most recent logged performance for a given exercise, newest log first.
export function getPreviousPerformance(logs, exerciseId) {
  for (const log of logs || []) {
    const entry = log.entries.find((e) => e.exerciseId === exerciseId);
    if (entry && entry.sets.length) return entry.sets[entry.sets.length - 1];
  }
  return null;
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
