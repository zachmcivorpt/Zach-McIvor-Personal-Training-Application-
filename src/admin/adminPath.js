// The admin console's address is secret (#376, owner: "this admin login
// shouldn't be available for users to see"). It isn't /admin and it isn't
// written anywhere in the code — only its SHA-256 is, so reading the app's
// JavaScript doesn't reveal it. A visit to any other address (including
// /admin) is treated like any unknown page: start screen, or Train Solo on a
// member's phone. This only hides the door; the lock is still the admin
// role check in AdminContext and firestore.rules / storage.rules.
//
// To change the address: pick a new random lowercase slug (20+ characters,
// letters and digits), put its SHA-256 hex here, and tell the owner.
// Shell: printf %s "<slug>" | sha256sum
export const ADMIN_PATH_HASH = "2bb4a97dd9b51a8a892769a26e94f27ba8a3ea473464a0e687e0d2cfa28125bf";

// Only a single path segment of this shape can be the admin address, so
// every ordinary page is decided at once without hashing.
const CANDIDATE = /^\/([a-z0-9]{20,64})\/?$/;
export function adminPathCandidate(pathname) {
  return CANDIDATE.exec(pathname || "")?.[1] || null;
}

async function sha256Hex(text) {
  const bytes = new TextEncoder().encode(text);
  const digest = await globalThis.crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

// true only for the secret address. Never throws (no Web Crypto → false).
export async function isAdminPath(pathname, hash = ADMIN_PATH_HASH) {
  const slug = adminPathCandidate(pathname);
  if (!slug) return false;
  try {
    return (await sha256Hex(slug)) === hash;
  } catch {
    return false;
  }
}
