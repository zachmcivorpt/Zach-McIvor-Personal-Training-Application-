// #372: the first frame of a video picked in a browser (the coach console,
// Safari), so its chat message shows a picture like an iPhone-app pick
// (which gets its thumbnail natively). Small JPEG data URL (≤ 360 px, kept
// under 80 KB), made once while the file uploads; the player used for it is
// emptied straight after. Never blocks or fails the upload: null on any
// trouble or after 6 s.
export function videoPosterFrom(blob, { maxSide = 360, timeoutMs = 6000, doc = typeof document === "undefined" ? null : document } = {}) {
  if (!doc || !blob || typeof URL === "undefined" || !URL.createObjectURL) return Promise.resolve(null);
  return new Promise((resolve) => {
    let url = null;
    let v = null;
    let done = false;
    const finish = (out) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      try {
        if (v) {
          v.removeAttribute("src");
          v.load?.();
        }
        if (url) URL.revokeObjectURL(url);
      } catch {
        /* ignore */
      }
      resolve(out);
    };
    const timer = setTimeout(() => finish(null), timeoutMs);
    try {
      url = URL.createObjectURL(blob);
      v = doc.createElement("video");
      v.muted = true;
      v.playsInline = true;
      v.preload = "auto";
      v.onerror = () => finish(null);
      v.onloadeddata = () => {
        try {
          v.currentTime = Math.min(0.1, (v.duration || 1) / 2);
        } catch {
          finish(null);
        }
      };
      v.onseeked = () => {
        try {
          const w = v.videoWidth;
          const h = v.videoHeight;
          if (!w || !h) return finish(null);
          const scale = Math.min(1, maxSide / Math.max(w, h));
          const c = doc.createElement("canvas");
          c.width = Math.max(1, Math.round(w * scale));
          c.height = Math.max(1, Math.round(h * scale));
          c.getContext("2d").drawImage(v, 0, 0, c.width, c.height);
          const data = c.toDataURL("image/jpeg", 0.7);
          finish(data && data.startsWith("data:image/jpeg") && data.length < 80000 ? data : null);
        } catch {
          finish(null);
        }
      };
      v.src = url;
    } catch {
      finish(null);
    }
  });
}
