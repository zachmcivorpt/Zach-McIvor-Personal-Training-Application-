// #360: chat videos in the iPhone app are picked and shrunk natively
// (ios/ApexCoach/MediaBridge.swift) — Apple's photo library, the phone's own
// video hardware, like Trainerize's "Preparing video for sending" — never
// through WebKit's file input (it left the page white after the library
// closed, and had the page read / re-encode the whole clip).
//
// Flow: pickVideosNatively() → the library → "picked" (a bubble per clip at
// once, status "Preparing video") → "meta" (thumbnail + length) → "progress"
// (the phone shrinking it) → the file in pieces (chunk) → the upload manager
// uploads it like any other video (#354 / #355). Older app builds without the
// bridge keep the <input type="file"> path.

const DEFAULT_LIMIT = 5;

export function nativeMediaAvailable(win = typeof window === "undefined" ? null : window) {
  return !!win?.webkit?.messageHandlers?.apexMedia;
}

function post(win, body) {
  try {
    win.webkit.messageHandlers.apexMedia.postMessage(body);
    return true;
  } catch {
    return false;
  }
}

function decodeBase64(b64, win) {
  const bin = (win.atob || atob)(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

// One receiver per page: requests waiting for the library, native id → job.
export function createNativeMediaReceiver(win = window) {
  const requests = new Map(); // requestId → { manager, clientId, from, text, extra, attachmentExtra, meta, onPicked }
  const items = new Map(); // native id → { manager, jobId, parts, received }
  let seq = 0;

  function jobGone(item) {
    return !item || !item.manager.isPending(item.jobId);
  }

  const receiver = {
    event(e) {
      if (!e || typeof e !== "object") return;
      if (e.type === "picked") {
        const req = requests.get(e.requestId);
        requests.delete(e.requestId);
        if (!req) {
          // A page that no longer asked (reloaded): tell the phone to stop.
          (e.ids || []).forEach((id) => post(win, { action: "cancel", id }));
          return;
        }
        const jobIds = (e.ids || []).map((id) => {
          const jobId = req.manager.enqueuePending({
            kind: "video",
            clientId: req.clientId,
            from: req.from,
            name: "Video",
            text: req.text,
            extra: req.extra,
            attachmentExtra: req.attachmentExtra,
            meta: req.meta,
          });
          items.set(id, { manager: req.manager, jobId, parts: [], received: 0 });
          return jobId;
        });
        req.onPicked?.(jobIds);
        return;
      }
      if (e.type === "cancelled") {
        requests.delete(e.requestId);
        return;
      }
      const item = items.get(e.id);
      if (!item) return;
      if (jobGone(item)) {
        items.delete(e.id);
        post(win, { action: "cancel", id: e.id });
        return;
      }
      if (e.type === "meta") {
        item.manager.updatePending(item.jobId, { poster: e.thumb || null, durationSec: e.durationSec });
      } else if (e.type === "progress") {
        // The phone's shrinking is most of the wait; handing it over is the rest.
        item.manager.updatePending(item.jobId, { prepareProgress: 0.9 * Math.max(0, Math.min(1, Number(e.fraction) || 0)) });
      } else if (e.type === "failed") {
        item.manager.failPending(item.jobId, e.message);
        items.delete(e.id);
      }
    },

    // → true to carry on, false to stop (cancelled / unknown).
    chunk(id, index, count, data, name, type, size) {
      const item = items.get(id);
      if (jobGone(item)) {
        items.delete(id);
        return false;
      }
      if (index !== item.received) {
        item.manager.failPending(item.jobId, "That video couldn't be prepared — please choose it again.");
        items.delete(id);
        return false;
      }
      try {
        item.parts.push(decodeBase64(data || "", win));
      } catch {
        item.manager.failPending(item.jobId, "That video couldn't be prepared — please choose it again.");
        items.delete(id);
        return false;
      }
      item.received += 1;
      if (item.received < count) {
        item.manager.updatePending(item.jobId, { prepareProgress: 0.9 + 0.1 * (item.received / count) });
        return true;
      }
      items.delete(id);
      const FileCtor = win.File || File;
      const file = new FileCtor(item.parts, name || "video.mp4", { type: type || "video/mp4" });
      item.parts = null;
      if (size > 0 && file.size !== size) {
        item.manager.failPending(item.jobId, "That video couldn't be prepared — please choose it again.");
        return false;
      }
      return item.manager.providePending(item.jobId, file);
    },

    // Opens the library. → false if the app can't (the caller uses <input>).
    pick({ manager, clientId, from, limit = DEFAULT_LIMIT, text, extra, attachmentExtra, meta, onPicked }) {
      const requestId = `r${Date.now().toString(36)}${++seq}`;
      requests.set(requestId, { manager, clientId, from, text, extra, attachmentExtra, meta, onPicked });
      if (!post(win, { action: "pickVideos", requestId, limit })) {
        requests.delete(requestId);
        return false;
      }
      return true;
    },
  };
  return receiver;
}

let installed = null;
function receiverFor(win) {
  if (!installed || installed.win !== win) {
    installed = { win, receiver: createNativeMediaReceiver(win) };
    win.__apexNativeMedia = installed.receiver;
  }
  return installed.receiver;
}

// → true if the iPhone app's library opened; false → use the file input.
export function pickVideosNatively(opts, win = typeof window === "undefined" ? null : window) {
  if (!nativeMediaAvailable(win)) return false;
  return receiverFor(win).pick(opts);
}
