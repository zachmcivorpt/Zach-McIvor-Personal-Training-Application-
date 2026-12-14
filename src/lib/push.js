// Web Push registration via Firebase Cloud Messaging. Additive and
// self-contained — nothing else in the app needs to change to use this;
// a screen just imports enableSoloPush and calls it from a
// button tap (they must run from a real user gesture, per the browser
// Notification permission API).
import { getMessaging, getToken, isSupported } from "firebase/messaging";
import { firebaseApp, soloDb } from "./firebase";
import { doc, updateDoc, arrayUnion, arrayRemove } from "firebase/firestore";
import { VAPID_KEY } from "./config";

// Registered at a distinct, non-root scope so it coexists with the PWA's
// own precache service worker (which stays registered at "/") instead of
// fighting it for control of the same scope — this is Firebase's own
// documented pattern for apps that already have another service worker.
const SW_SCOPE = "/firebase-cloud-messaging-push-scope";

async function pushSupported() {
  if (typeof window === "undefined" || !("Notification" in window) || !("serviceWorker" in navigator)) return false;
  try {
    return await isSupported();
  } catch {
    return false;
  }
}

// Permission + service worker + device token — the browser half of
// enableSoloPush.
async function requestWebPushToken() {
  if (VAPID_KEY.includes("PASTE_YOUR")) {
    throw new Error("Push notifications aren't set up yet on this app — see PUSH_NOTIFICATIONS_SETUP.txt.");
  }
  if (!(await pushSupported())) {
    throw new Error("Push notifications aren't supported on this device or browser.");
  }
  const permission = await Notification.requestPermission();
  if (permission !== "granted") {
    throw new Error("Notification permission wasn't granted — enable it in your browser/device settings and try again.");
  }
  const registration = await navigator.serviceWorker.register("/firebase-messaging-sw.js", { scope: SW_SCOPE });
  const messaging = getMessaging(firebaseApp);
  const token = await getToken(messaging, { vapidKey: VAPID_KEY, serviceWorkerRegistration: registration });
  if (!token) throw new Error("Couldn't get a notification token — please try again.");
  return token;
}

// Train Solo's equivalents: a Solo customer's tokens live on their own
// soloUsers/{uid} doc (never Coaching's users/{uid}), which is where the
// soloWeeklyCheckInReminder Cloud Function reads them from.
// The device's token is also remembered per Solo uid, so signing out can
// take it back off that account (removeSoloPushToken) — otherwise a phone
// keeps getting a signed-out customer's reminders.
const soloTokenKey = (uid) => `soloPushToken_${uid}`;

export async function enableSoloPush(uid) {
  const token = await requestWebPushToken();
  await updateDoc(doc(soloDb, "soloUsers", uid), { fcmTokens: arrayUnion(token) });
  try {
    localStorage.setItem(soloTokenKey(uid), token);
  } catch {}
  return token;
}

export async function saveSoloNativeFcmToken(uid, token) {
  if (!uid || !token) return;
  try {
    localStorage.setItem(soloTokenKey(uid), token);
  } catch {}
  await updateDoc(doc(soloDb, "soloUsers", uid), { fcmTokens: arrayUnion(token) }).catch(() => {});
}

export function hasSoloPushToken(uid) {
  try {
    return !!localStorage.getItem(soloTokenKey(uid));
  } catch {
    return false;
  }
}

export async function removeSoloPushToken(uid) {
  let token = null;
  try {
    token = localStorage.getItem(soloTokenKey(uid));
    localStorage.removeItem(soloTokenKey(uid));
  } catch {}
  if (!token) return;
  await updateDoc(doc(soloDb, "soloUsers", uid), { fcmTokens: arrayRemove(token) }).catch(() => {});
}
