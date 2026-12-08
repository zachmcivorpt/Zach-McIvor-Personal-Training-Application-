// #349 (owner, 2026-12-08): after the iPhone's photo / file picker closes,
// WebKit can leave the page undrawn (white). The iPhone app wakes WebKit
// natively once its next build is installed; until then (and as a second
// nudge) the page asks itself to repaint the moment a file is picked —
// the same nudge the app's own wakeWebKit uses. Harmless everywhere else.
export function nudgeRepaint(root = typeof document !== "undefined" ? document.documentElement : null) {
  if (!root) return;
  try {
    const s = root.style;
    s.transform = "translateZ(0)";
    requestAnimationFrame(() => requestAnimationFrame(() => {
      s.transform = "";
    }));
  } catch {
    // never get in the way of the upload itself
  }
}

export function setupRepaintAfterPicker(doc = typeof document !== "undefined" ? document : null) {
  if (!doc) return;
  const onChange = (e) => {
    if (e.target?.type !== "file") return;
    nudgeRepaint(doc.documentElement);
    setTimeout(() => nudgeRepaint(doc.documentElement), 500);
    setTimeout(() => nudgeRepaint(doc.documentElement), 1500);
  };
  doc.addEventListener("change", onChange, true);
  return () => doc.removeEventListener("change", onChange, true);
}
