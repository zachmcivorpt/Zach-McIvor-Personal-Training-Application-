// #356: the app's loading screen can never be the last thing on screen.
//
// Signing in on a cold open waits on three things: Firebase Auth restoring
// the session (IndexedDB), the account's users/{uid} doc, and the screen's
// own code. Any of them can hang for good on an iPhone — WebKit's
// IndexedDB can stop answering after the page's process was killed (a
// memory kill while picking / uploading videos is the usual one), and a
// refused read ends its listener for good. The loading screen used to wait
// forever, and the iPhone app deliberately leaves loading screens alone
// (they carry data-apex-loading), so only force-quitting got out of it.
//
// Now: after LOADING_STALL_MS the page reloads itself ONCE (a fresh start
// usually gets IndexedDB answering again); if it's still stuck after that,
// or offline, the screen says what's wrong with Try again / Sign out.

export const LOADING_STALL_MS = 15_000;
export const STALL_RELOAD_KEY = "apexLoadStallReload";
// Another automatic reload only after this long (never a reload loop).
export const STALL_RELOAD_GAP_MS = 2 * 60 * 1000;

export function mayAutoReload({ now = Date.now(), storage, online = true, problem = null } = {}) {
  // Offline or a missing account: a reload can't fix it.
  if (!online || problem === "missing") return false;
  try {
    const last = Number(storage?.getItem(STALL_RELOAD_KEY) || 0);
    if (last && now - last < STALL_RELOAD_GAP_MS) return false;
    storage?.setItem(STALL_RELOAD_KEY, String(now));
    return true;
  } catch {
    return false;
  }
}

export function stuckMessage({ online = true, problem = null } = {}) {
  if (!online) return { title: "No connection", body: "APEX will carry on by itself as soon as you're back online." };
  if (problem === "missing") return { title: "We couldn't find your account", body: "Sign out and sign in again. If it keeps happening, message your coach." };
  if (problem === "error") return { title: "We couldn't load your account", body: "Your data is safe. Try again — if it keeps happening, sign out and back in." };
  return { title: "This is taking longer than usual", body: "Your data is safe. Try again to reload APEX." };
}
