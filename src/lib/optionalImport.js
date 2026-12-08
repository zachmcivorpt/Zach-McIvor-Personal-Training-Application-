// #350 (owner, 2026-12-08): the iPhone app opens the copy of the site saved
// on the phone. After a release, that copy's code files are gone from the
// server, and index.html's stale-copy guard reloads the page when one fails
// to load. That is right for a screen that can't show without its code — but
// a load made in the middle of an action (the video compressor, loaded the
// moment a video is picked) reloaded the whole app under the person: a white
// page, and the upload gone.
//
// optionalImport(() => import("x")) marks the load as optional while it runs
// (window.__apexQuietLoads, read by the guard), so a missing file only makes
// the promise reject. The caller carries on without it.
export async function optionalImport(load) {
  const w = typeof window !== "undefined" ? window : null;
  if (w) w.__apexQuietLoads = (w.__apexQuietLoads || 0) + 1;
  try {
    const mod = await load();
    // Vite resolves undefined when a preloadError was prevented.
    if (!mod) throw new Error("Optional module did not load");
    return mod;
  } finally {
    if (w) w.__apexQuietLoads = Math.max(0, (w.__apexQuietLoads || 1) - 1);
  }
}

// The video tools (compression, fast start). Shared so both wait on one load.
export function loadMediabunny() {
  return optionalImport(() => import("mediabunny"));
}
