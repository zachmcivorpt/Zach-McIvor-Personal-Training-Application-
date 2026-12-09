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
//
// #363 (the white screen came back): from build 1.0.7 the phone keeps the
// prepared file and says "ready" — the page gets a small reference
// (`nativeRef`), never the clip's bytes, and the upload request itself is
// made by the phone from the file (nativeUpload). Putting the whole clip in
// the page's memory (the pieces, then the File) got the page killed by iOS:
// white screen. The pieces path stays only for 1.0.6, which has no "ready".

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
  const uploads = new Map(); // uploadId → { resolve, reject, onProgress }
  let seq = 0;
  // #368: gives the phone the upload's start (Firebase resumable) for each
  // picked clip, so it uploads WHILE shrinking. Set by chatUploads.
  let streamProvider = null;
  // #370: upload managers this page uses, to find a restored job by its clip.
  const managers = new Set();
  let resyncAnswered = true;

  function failMissing(known) {
    for (const manager of managers) {
      for (const { jobId, nativeId } of manager.pendingNativeIds?.() || []) {
        if (!known.has(nativeId)) manager.failPending(jobId, "That video was interrupted — please choose it again.");
      }
    }
  }

  // An event for a clip this page didn't pick (the app replaced the page
  // while it was being prepared): the restored job waiting for it.
  function adopt(id) {
    for (const manager of managers) {
      const jobId = manager.pendingForNative?.(id);
      if (jobId) {
        const item = { manager, jobId, parts: [], received: 0 };
        items.set(id, item);
        return item;
      }
    }
    return null;
  }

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
        managers.add(req.manager);
        const jobIds = (e.ids || []).map((id) => {
          const jobId = req.manager.enqueuePending({
            nativeId: id,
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
          if (streamProvider) {
            Promise.resolve()
              .then(() => streamProvider({ jobId, nativeId: id, manager: req.manager }))
              .then((p) => {
                if (p && req.manager.isPending(jobId)) post(win, { action: "stream", id, ...p });
              })
              .catch(() => {});
          }
          return jobId;
        });
        req.onPicked?.(jobIds);
        return;
      }
      if (e.type === "known") {
        // #370: the phone's answer to "resync" — a restored clip it no longer
        // has (the app was closed) can't arrive: say so, never spin forever.
        resyncAnswered = true;
        failMissing(new Set(e.ids || []));
        return;
      }
      if (e.type === "cancelled") {
        requests.delete(e.requestId);
        return;
      }
      if (e.type === "uploadProgress" || e.type === "uploaded" || e.type === "uploadFailed") {
        const up = uploads.get(e.uploadId);
        if (!up) return;
        if (e.type === "uploadProgress") {
          up.onProgress?.(Math.max(0, Number(e.sent) || 0));
          return;
        }
        uploads.delete(e.uploadId);
        if (e.type === "uploaded") up.resolve({ status: Number(e.status) || 0, uploadStatus: e.uploadStatus || "", text: e.body || "" });
        else up.reject(nativeUploadError(e));
        return;
      }
      const item = items.get(e.id) || adopt(e.id);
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
      } else if (e.type === "streamed") {
        // #368: already uploaded while it was shrunk — the job only has to
        // turn it into a message (checked against its own path first).
        items.delete(e.id);
        const ref = { ...nativeFileRef(e), streamedPath: e.path || null, streamedBody: e.body || "" };
        if (!item.manager.providePending(item.jobId, ref)) post(win, { action: "release", id: e.id });
      } else if (e.type === "ready") {
        // #363: the file stays on the phone; the job gets its reference.
        items.delete(e.id);
        const ref = nativeFileRef(e);
        if (!item.manager.providePending(item.jobId, ref)) post(win, { action: "release", id: e.id });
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
        // #363: each piece becomes a Blob at once (WebKit keeps Blob data
        // out of the page), so the page never holds the clip twice (1.0.6).
        const BlobCtor = win.Blob || Blob;
        item.parts.push(new BlobCtor([decodeBase64(data || "", win)]));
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

    // #363: one resumable-protocol request made by the phone from its file.
    // → { status, uploadStatus, text } (any HTTP answer); rejects with an
    // uploadErrorKind ("network" / "aborted" / "gone") when there was none.
    upload({ nativeId, url, headers, offset = 0, onProgress, signal }) {
      return new Promise((resolve, reject) => {
        if (signal?.aborted) return reject(kindError("aborted", "Upload stopped."));
        const uploadId = `u${Date.now().toString(36)}${++seq}`;
        uploads.set(uploadId, {
          onProgress,
          resolve: (v) => {
            signal?.removeEventListener?.("abort", onAbort);
            resolve(v);
          },
          reject: (err) => {
            signal?.removeEventListener?.("abort", onAbort);
            reject(err);
          },
        });
        function onAbort() {
          if (!uploads.has(uploadId)) return;
          uploads.delete(uploadId);
          post(win, { action: "stopUpload", uploadId });
          reject(kindError("aborted", "Upload stopped."));
        }
        signal?.addEventListener?.("abort", onAbort, { once: true });
        const sent = post(win, { action: "upload", id: nativeId, uploadId, url, headers: stringHeaders(headers), offset });
        if (!sent) {
          uploads.delete(uploadId);
          reject(kindError("network", "The phone couldn't start the upload."));
        }
      });
    },

    setStreamProvider(fn) {
      streamProvider = typeof fn === "function" ? fn : null;
    },

    release(nativeId) {
      if (nativeId) post(win, { action: "release", id: nativeId });
    },

    // Stops a clip the phone is still preparing (its bubble was cancelled).
    cancel(nativeId) {
      if (!nativeId) return;
      items.delete(nativeId);
      post(win, { action: "cancel", id: nativeId });
    },

    // #370: a fresh page (the app replaced a blank one) asks the phone for
    // every clip again: "known" ids, then each finished clip's last word.
    resync(manager) {
      if (manager) managers.add(manager);
      if (!manager?.pendingNativeIds?.().length) {
        post(win, { action: "resync" });
        return;
      }
      // An app build without "resync" never answers: its clips can't come back.
      resyncAnswered = false;
      post(win, { action: "resync" });
      (win.setTimeout || setTimeout)(() => {
        if (!resyncAnswered) failMissing(new Set());
      }, 8000);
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

function kindError(kind, message) {
  const err = new Error(message);
  err.uploadErrorKind = kind;
  return err;
}

function nativeUploadError(e) {
  if (e.aborted) return kindError("aborted", "Upload stopped.");
  // The file is no longer on the phone (app closed): it can't be retried.
  if (e.gone) return kindError("bad", e.message || "That video is no longer on the phone — please choose it again.");
  return kindError("network", e.message || "No connection.");
}

function stringHeaders(h = {}) {
  const out = {};
  for (const [k, v] of Object.entries(h)) if (v != null) out[k] = String(v);
  return out;
}

// What the upload manager holds for a native file: its size / type / name,
// never its bytes. Not a Blob — nothing may read or slice it in the page.
export function nativeFileRef(e) {
  return {
    nativeRef: true,
    nativeId: e.id,
    name: e.name || "video.mp4",
    type: e.mime || "video/mp4",
    size: Math.max(0, Number(e.size) || 0),
  };
}

export function isNativeFileRef(b) {
  return !!b?.nativeRef;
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

// #363: the receiver for this page (installed for any native pick).
export function nativeMediaReceiver(win = typeof window === "undefined" ? null : window) {
  if (!nativeMediaAvailable(win)) return null;
  return receiverFor(win);
}
