// #357: where the client's full-screen chat sits.
//
// The chat page used to be placed from window.visualViewport (top + height)
// over a full-screen backing in the chat's colour (#322/#323). Picking a
// video opens iOS's photo library over the page: the keyboard hides and
// comes back and the web view is resized while WebKit is paused, so the
// numbers read then can be stale or nonsense (a height of 0, a top past the
// screen). The chat page went off screen or flat and only the white backing
// was left: a white screen, in the client chat only (the only screen placed
// this way).
//
// - The iPhone app shrinks its whole web view for the keyboard (native), so
//   the visible area IS the page: the chat is pinned with plain CSS (top 0,
//   bottom 0) and never reads a number. null = pin with CSS.
// - Browsers (Safari) still follow the visual viewport for the keyboard, but
//   a reading that can't be right falls back to the full page.
export const MIN_VISIBLE_PX = 200;

export function inIphoneApp(win) {
  try {
    return !!win?.webkit?.messageHandlers?.apexTheme;
  } catch {
    return false;
  }
}

export function chatViewport(win = typeof window !== "undefined" ? window : null) {
  if (!win || inIphoneApp(win)) return null;
  const vv = win.visualViewport;
  const inner = win.innerHeight;
  if (!vv || !(inner > 0)) return null;
  const top = vv.offsetTop;
  const height = vv.height;
  const sane = height >= MIN_VISIBLE_PX && top >= 0 && top + height <= inner + 2;
  return sane ? { top, height } : null;
}

// Style for the chat page: CSS pinning when there's no trustworthy reading.
export function chatPageStyle(v) {
  return v ? { top: v.top, height: v.height } : { top: 0, bottom: 0 };
}
