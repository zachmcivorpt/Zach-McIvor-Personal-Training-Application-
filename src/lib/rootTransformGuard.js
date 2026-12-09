// #373: a `transform` on <html> must never stay. The iPhone app's wake-up
// after the photo library (`wakeWebKit`, builds up to 1.0.6) set
// `transform: translateZ(0)` on <html> and cleared it two animation frames
// later — but a page WebKit has stopped drawing runs no animation frames, so
// the transform stayed. A transform on <html> makes it the frame for every
// `position: fixed` screen: the full-screen chat was re-laid out against the
// whole page and pushed off the screen (measured: 1,331 px up) — the blank
// screen after picking the second video. The same nudge from the page (#349)
// did the same and was removed in #351. This clears any transform on <html>
// on a timer (timers run when frames don't) and is installed once at start.
export function setupRootTransformGuard(doc = typeof document === "undefined" ? null : document, { delayMs = 60, setTimer = (fn, ms) => setTimeout(fn, ms) } = {}) {
  const root = doc?.documentElement;
  if (!root || typeof MutationObserver === "undefined") return () => {};
  let pending = false;
  const clear = () => {
    pending = false;
    if (root.style.transform) root.style.removeProperty("transform");
  };
  const mo = new MutationObserver(() => {
    if (!root.style.transform || pending) return;
    pending = true;
    setTimer(clear, delayMs);
  });
  mo.observe(root, { attributes: true, attributeFilter: ["style"] });
  if (root.style.transform) {
    pending = true;
    setTimer(clear, delayMs);
  }
  return () => mo.disconnect();
}
