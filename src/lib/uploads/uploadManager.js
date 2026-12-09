// The one place chat attachments are uploaded (#354) — coach and client,
// videos, photos, PDFs, voice notes and form-check videos.
//
// Why: each chat screen used to await its own upload in component state.
// Closing the chat lost the progress, a reload / closed app / rebuilt iPhone
// web view lost the video, a moment in another app cancelled it (the stall
// timer counted the time iOS had the page frozen), one dropped connection
// threw the whole upload away, and only one file could go at a time.
//
// How it works:
//   enqueue() → "preparing" (compress / fast start, storage.js
//   prepareMessageAttachment) → saved on the phone (uploadStore: the file +
//   the job) → "queued" → "uploading" (resumableUpload.js, chunked; the
//   session URL is saved, so after anything the server is asked how much it
//   has and the upload continues from there) → "sending" (the message is
//   written with a FIXED id and date, `up_<jobId>`, so a repeat can never
//   make a second message) → "done" (removed from the phone).
//   No connection → "waiting" until the phone is back online; other
//   recoverable failures retry by themselves with back-off; only a refusal
//   that can't succeed (too big, wrong type, rules, project quota) or
//   repeated failures with no progress at all end in "failed", which keeps
//   the file so Retry needs nothing re-picked. Nothing is ever dropped
//   silently: a job leaves only by being sent or by the person cancelling.
//   Pause / Resume / Cancel per job; 2 at a time.
import { useSyncExternalStore } from "react";

export const MAX_CONCURRENT = 2;
export const STALL_MS = 45000; // no bytes for this long while on screen + online → reconnect
export const MAX_FAILS_WITHOUT_PROGRESS = 8;
const PERSIST_MAX_BYTES = 250 * 1024 * 1024;
const PROGRESS_SAVE_MS = 4000;
const ACTIVE = new Set(["preparing", "queued", "uploading", "waiting", "sending", "paused"]);

export function backoffMs(attempt) {
  return Math.min(30000, 1000 * 2 ** Math.max(0, attempt - 1));
}

export function friendlyUploadMessage(err, label = "Upload") {
  switch (err?.uploadErrorKind) {
    case "quota":
      return null; // the caller uses STORAGE_REFUSED_MESSAGE
    case "forbidden":
      return `${label} was refused — it may be too large or not the right kind of file.`;
    case "bad":
    case "protocol":
      return `${label} couldn't be sent — please try again.`;
    default:
      return "Couldn't reach the server — check your connection. Tap Retry to carry on from where it stopped.";
  }
}

// Bytes/second over the last ~8 seconds of samples, and seconds left.
export function rateAndEta(samples, sent, total, now) {
  const recent = samples.filter((s) => now - s.t <= 8000);
  if (recent.length < 2) return { speed: null, eta: null };
  const first = recent[0];
  const last = recent[recent.length - 1];
  const dt = (last.t - first.t) / 1000;
  if (dt < 1.5) return { speed: null, eta: null };
  const speed = (last.b - first.b) / dt;
  if (!(speed > 0)) return { speed: null, eta: null };
  return { speed, eta: Math.max(0, Math.round((total - sent) / speed)) };
}

export function createUploadManager(deps) {
  const {
    store, // { put, remove, list }
    prepare, // (kind, clientId, file, opts) → prepared
    upload, // ({ job, blob, session, onSession, onProgress, signal, getToken }) → { url }
    cancelRemote = async () => {},
    onQuota = () => {},
    makePoster = null, // #372: (file) → first-frame data URL, for videos picked in a browser
    onRestored = () => {}, // #370: after this account's uploads came back from the phone
    prepareDelayMs = 0, // #355: no wait — the upload starts the moment a file is ready
    quotaMessage = "Uploads aren't working right now.",
    now = () => Date.now(),
    setTimer = (fn, ms) => setTimeout(fn, ms),
    clearTimer = (t) => clearTimeout(t),
    isOnline = () => (typeof navigator === "undefined" ? true : navigator.onLine !== false),
    isVisible = () => (typeof document === "undefined" ? true : !document.hidden),
    makeId = () => `${now().toString(36)}${Math.random().toString(36).slice(2, 8)}`,
    createObjectURL = (b) => (typeof URL !== "undefined" && URL.createObjectURL ? URL.createObjectURL(b) : null),
    revokeObjectURL = (u) => {
      try {
        if (u && typeof URL !== "undefined") URL.revokeObjectURL(u);
      } catch {
        /* ignore */
      }
    },
  } = deps;

  const jobs = new Map(); // id → public job (immutable snapshots)
  const run = new Map(); // id → runtime { blob, controller, samples, timer, lastProgressAt, lastSavedAt }
  const listeners = new Set();
  let snapshot = [];
  let uid = null;
  let sender = null;
  let restoredFor = null;

  function emit() {
    snapshot = [...jobs.values()].sort((a, b) => a.createdAt - b.createdAt);
    listeners.forEach((l) => l());
  }
  function rt(id) {
    if (!run.has(id)) run.set(id, { samples: [], lastProgressAt: now(), lastSavedAt: 0 });
    return run.get(id);
  }
  function set(id, patch, { quiet = false } = {}) {
    const prev = jobs.get(id);
    if (!prev) return null;
    const next = { ...prev, ...patch };
    jobs.set(id, next);
    if (!quiet) emit();
    return next;
  }
  // #355: progress redraws the screen at most ~3 times a second (the upload
  // fires progress every few ms; redrawing on each kept the phone busy).
  let lastProgressEmit = 0;
  function progressEmit(t) {
    if (t - lastProgressEmit < 300) return false;
    lastProgressEmit = t;
    return true;
  }
  function record(job) {
    // What goes on the phone (no runtime fields; the blob is written once).
    const { previewUrl, speed, eta, ...rest } = job;
    return rest;
  }
  // #355: the file itself is written to the phone one at a time (three
  // videos picked together were three big writes at once).
  let blobWrites = Promise.resolve();
  function persist(job, blob) {
    if (!job || job.ephemeral) return Promise.resolve();
    if (!blob) return Promise.resolve(store.put(record(job))).catch(() => {});
    // Written from the job as it is THEN: a job already sent or cancelled
    // is never put back on the phone (it would be re-sent at next sign-in).
    blobWrites = blobWrites.then(() => {
      const cur = jobs.get(job.id);
      if (!cur || cur.ephemeral || cur.status === "done" || cur.status === "canceled") return null;
      return Promise.resolve(store.put({ ...record(cur), blob }))
        .catch(() => {})
        .then(() => {
          // Sent or cancelled while the write ran: take it back off.
          const after = jobs.get(job.id);
          if (!after || after.status === "done" || after.status === "canceled") return Promise.resolve(store.remove(job.id)).catch(() => {});
          return null;
        });
    });
    return blobWrites;
  }

  function activeCount() {
    let n = 0;
    for (const j of jobs.values()) if (j.status === "uploading") n++;
    return n;
  }

  // #355: files are prepared one at a time (fast start / compression of
  // three videos at once held three clips' work in memory together).
  let prepChain = Promise.resolve();

  // #355: one VIDEO at a time (a photo / voice note can go alongside):
  // two big clips at once halved each one's speed and doubled the memory.
  function videoUploading() {
    for (const j of jobs.values()) if (j.status === "uploading" && j.kind === "video") return true;
    return false;
  }
  function pump() {
    if (!uid) return;
    for (const j of snapshot) {
      if (activeCount() >= MAX_CONCURRENT) break;
      if (j.status !== "queued") continue;
      if (j.kind === "video" && videoUploading()) continue;
      start(j.id);
    }
  }

  async function prepareJob(id, file, opts) {
    try {
      const job = jobs.get(id);
      const prepared = await prepare(job.kind, job.clientId, file, {
        durationSec: opts.durationSec,
        // Time + the job's own random part: two files picked in the same
        // millisecond never share a path (one would overwrite the other).
        stamp: `${job.createdAt}-${String(job.id).slice(-6)}`,
        onProgress: (f) => jobs.get(id)?.status === "preparing" && set(id, { prepareProgress: f }),
      });
      if (!jobs.has(id) || jobs.get(id).status === "canceled") return;
      const r = rt(id);
      r.blob = prepared.blob;
      // #372: a browser-picked video gets its first frame for the message
      // (the iPhone app's picks already have one). Never waited for.
      if (job.kind === "video" && !job.poster && makePoster && !prepared.blob?.nativeRef) {
        r.posterWait = Promise.resolve()
          .then(() => makePoster(prepared.blob))
          .then((poster) => {
            const cur = jobs.get(id);
            if (poster && cur && !cur.attachment && !cur.poster) set(id, { poster }, { quiet: true });
          })
          .catch(() => {});
      }
      const next = set(id, {
        status: "queued",
        path: prepared.path,
        metadata: prepared.metadata,
        type: prepared.type,
        label: prepared.label,
        name: prepared.name,
        size: prepared.blob.size,
        attachmentExtra: { ...(prepared.attachmentExtra || {}), ...(job.attachmentExtra || {}) },
        // #363: a native file reference is never written to the phone's
        // IndexedDB (it isn't a file; the phone holds it).
        // #365: a native file reference (#363) IS kept on the phone — it's a
        // few bytes (id / size / type), not the clip — so a page reload at
        // 100% still sends the message, and a reload mid-upload carries on
        // from the phone's file (or says it's gone): never a video that
        // silently disappears from the thread.
        ephemeral: !prepared.blob.nativeRef && prepared.blob.size > PERSIST_MAX_BYTES,
        nativeId: prepared.blob.nativeId || null,
      });
      // #355: the upload never waits for the phone copy — it's saved
      // alongside (pump runs in finally, straight away).
      persist(next, prepared.blob);
    } catch (err) {
      if (!jobs.has(id)) return;
      // A file that can't be sent (wrong type, too big): nothing to retry.
      set(id, { status: "failed", permanent: true, error: err?.message || "That file couldn't be prepared." });
    } finally {
      pump();
    }
  }

  async function start(id) {
    const job = jobs.get(id);
    const r = rt(id);
    if (!job || !r.blob) return;
    if (!isOnline()) {
      set(id, { status: "waiting", waitingFor: "network" });
      return;
    }
    const controller = new AbortController();
    r.controller = controller;
    r.lastProgressAt = now();
    r.samples = [{ t: now(), b: job.bytesSent || 0 }];
    set(id, { status: "uploading", waitingFor: null, error: null });
    let madeProgress = false;
    try {
      const result = await upload({
        job,
        blob: r.blob,
        session: { uploadUrl: job.uploadUrl || null },
        signal: controller.signal,
        onSession: (uploadUrl) => {
          const next = set(id, { uploadUrl });
          persist(next);
        },
        onProgress: (confirmed, total, inFlight = 0) => {
          if (controller.signal.aborted) return;
          const t = now();
          const sent = Math.min(total, confirmed + inFlight);
          const prev = jobs.get(id);
          if (sent > (prev?.bytesSent || 0) || confirmed > (prev?.confirmed || 0)) {
            r.lastProgressAt = t;
            madeProgress = true;
          }
          r.samples.push({ t, b: sent });
          if (r.samples.length > 40) r.samples.shift();
          const { speed, eta } = rateAndEta(r.samples, sent, total, t);
          const next = set(id, { bytesSent: sent, confirmed, size: total, speed, eta }, { quiet: !progressEmit(t) });
          if (t - r.lastSavedAt > PROGRESS_SAVE_MS) {
            r.lastSavedAt = t;
            persist(next);
          }
        },
      });
      r.controller = null;
      // #372: a quick upload waits a moment (≤ 3 s) for the browser-made picture.
      if (r.posterWait) {
        await Promise.race([r.posterWait, new Promise((res) => setTimer(res, 3000))]);
        r.posterWait = null;
        if (!jobs.has(id) || jobs.get(id).status === "canceled") return;
      }
      const cur = jobs.get(id);
      // #371: the photo / clip's shape (from its own preview) goes on the
      // message, so every chat sizes it right from the first frame.
      const attachment = { url: result.url, name: cur.name, type: cur.type, ...(cur.aspect ? { aspect: cur.aspect } : {}), ...(cur.kind === "video" && typeof cur.poster === "string" && cur.poster.startsWith("data:image/") && cur.poster.length < 80000 ? { poster: cur.poster } : {}), ...(cur.attachmentExtra || {}) };
      const next = set(id, { status: "sending", attachment, bytesSent: jobs.get(id).size, speed: null, eta: 0, fails: 0, messageDate: now() });
      await persist(next);
      deliver(id);
    } catch (err) {
      r.controller = null;
      const cur = jobs.get(id);
      if (!cur) return;
      if (cur.status === "paused" || cur.status === "canceled") return; // stopped on purpose
      const kind = err?.uploadErrorKind;
      if (kind === "quota") {
        onQuota(cur.label || "Video");
        set(id, { status: "failed", error: typeof quotaMessage === "function" ? quotaMessage() : quotaMessage, speed: null, eta: null });
      } else if (kind === "forbidden" || kind === "bad") {
        set(id, { status: "failed", error: friendlyUploadMessage(err, cur.label || "Upload"), speed: null, eta: null });
      } else if (kind === "expired") {
        // The session is gone: start a new one at once (same path → same object).
        const next = set(id, { status: "queued", uploadUrl: null, bytesSent: 0, confirmed: 0 });
        persist(next);
      } else {
        const fails = madeProgress ? 1 : (cur.fails || 0) + 1;
        if (fails >= MAX_FAILS_WITHOUT_PROGRESS) {
          set(id, { status: "failed", fails, error: friendlyUploadMessage(err, cur.label), speed: null, eta: null });
        } else if (!isOnline()) {
          set(id, { status: "waiting", waitingFor: "network", fails, speed: null, eta: null });
        } else {
          const wait = backoffMs(fails);
          set(id, { status: "waiting", waitingFor: "retry", retryAt: now() + wait, fails, speed: null, eta: null });
          const r2 = rt(id);
          clearTimer(r2.timer);
          r2.timer = setTimer(() => {
            if (jobs.get(id)?.status === "waiting") {
              set(id, { status: "queued" });
              pump();
            }
          }, wait);
        }
      }
    } finally {
      pump();
    }
  }

  function deliver(id) {
    const job = jobs.get(id);
    if (!job || job.status !== "sending" || !sender) return;
    try {
      // Fixed id + date: a repeat after a crash rewrites the same message.
      sender(job.clientId, job.from, job.text || "", job.attachment, { ...(job.extra || {}), id: `up_${job.id}`, date: job.messageDate || job.createdAt });
    } catch (err) {
      set(id, { status: "failed", error: err?.message || "Couldn't send the message — tap Retry." });
      return;
    }
    set(id, { status: "done", doneAt: now() });
    Promise.resolve(store.remove(id)).catch(() => {});
    const r = run.get(id);
    if (r) {
      r.blob = null;
      revokeObjectURL(r.previewUrl);
      r.previewUrl = null;
    }
  }

  // Stall watchdog + reconnect, driven by the page (see attachGlobalEvents).
  function tick() {
    const t = now();
    for (const j of jobs.values()) {
      if (j.status !== "uploading") continue;
      const r = rt(j.id);
      if (!isVisible() || !isOnline()) {
        r.lastProgressAt = t; // time frozen in the background never counts
        continue;
      }
      if (t - r.lastProgressAt > STALL_MS) {
        r.lastProgressAt = t;
        // Abort only this attempt: the job is still "uploading", so the
        // catch treats it as a dropped connection and resumes from what the
        // server has (pause / cancel set their status before aborting).
        r.controller?.abort();
      }
    }
  }

  function onOnline() {
    for (const j of jobs.values()) {
      if (j.status === "waiting") {
        const r = rt(j.id);
        clearTimer(r.timer);
        set(j.id, { status: "queued", fails: 0 });
      }
      if (j.status === "uploading") rt(j.id).lastProgressAt = now();
    }
    pump();
  }

  function onVisible() {
    for (const j of jobs.values()) if (j.status === "uploading") rt(j.id).lastProgressAt = now();
    if (isOnline()) onOnline();
  }

  const api = {
    subscribe(l) {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    getSnapshot() {
      return snapshot;
    },
    get(id) {
      return jobs.get(id) || null;
    },
    previewUrl(id) {
      const r = run.get(id);
      const j = jobs.get(id);
      if (!r?.blob || !j) return null;
      if (r.blob?.nativeRef) return null; // #363: no bytes in the page; the bubble uses the thumbnail
      if (!r.previewUrl) r.previewUrl = createObjectURL(r.blob);
      return r.previewUrl;
    },

    // Signed in (or out: uid null). Restores this account's unfinished
    // uploads from the phone and sends any that finished uploading.
    async attach({ uid: nextUid, send }) {
      sender = send || sender;
      if (nextUid === uid) return;
      if (uid && nextUid !== uid) api.detach();
      uid = nextUid || null;
      if (!uid) return;
      // Anything picked in the moment before sign-in was confirmed is this account's.
      for (const j of jobs.values()) {
        if (!j.uid && j.pending) {
          const n = set(j.id, { uid }, { quiet: true });
          if (n?.nativeId) persist(n, { nativePending: true, nativeId: n.nativeId });
        }
        if (!j.uid && !j.pending) persist(set(j.id, { uid }), j.status === "queued" ? run.get(j.id)?.blob : null);
      }
      pump();
      if (restoredFor === uid) return;
      restoredFor = uid;
      let saved = [];
      try {
        saved = (await store.list(uid)) || [];
      } catch {
        saved = [];
      }
      if (uid !== nextUid) return;
      for (const rec of saved) {
        if (jobs.has(rec.id)) continue;
        const { blob, ...job } = rec;
        if (job.status === "done" || job.status === "canceled") {
          Promise.resolve(store.remove(job.id)).catch(() => {});
          continue;
        }
        if (job.attachment) {
          jobs.set(job.id, { ...job, status: "sending" });
          continue;
        }
        if (job.pending && job.nativeId && job.status !== "failed") {
          // #370: still being prepared by the iPhone app when the page was
          // replaced — the phone hands it over again ("resync").
          jobs.set(job.id, { ...job, status: "preparing", restored: true });
          continue;
        }
        if (!blob) {
          // The file itself wasn't kept (store refused it): say so, never drop it silently.
          jobs.set(job.id, { ...job, status: "failed", permanent: true, error: "This upload was interrupted and the file is no longer on this phone — please choose it again." });
          continue;
        }
        rt(job.id).blob = blob;
        const resumed = job.status === "paused" ? "paused" : job.status === "failed" && job.permanent ? "failed" : "queued";
        jobs.set(job.id, { ...job, status: resumed, speed: null, eta: null, fails: 0, restored: true });
      }
      emit();
      try {
        onRestored();
      } catch {
        /* never stops the restore */
      }
      for (const j of [...jobs.values()]) if (j.status === "sending") deliver(j.id);
      pump();
    },

    // Signed out: stop (not delete) this account's uploads; they resume at
    // its next sign-in on this phone.
    detach() {
      for (const [id, r] of run) {
        r.controller?.abort();
        clearTimer(r.timer);
        revokeObjectURL(r.previewUrl);
        run.delete(id);
      }
      jobs.clear();
      uid = null;
      restoredFor = null;
      emit();
    },

    // → job id (an identical file already on its way returns that job).
    enqueue({ kind, clientId, from, file, text = "", extra, attachmentExtra, durationSec, meta }) {
      if (!file) return null;
      const key = [clientId, from, kind, file.name || "", file.size, file.lastModified || ""].join("|");
      for (const j of jobs.values()) {
        if (j.dedupeKey === key && j.status !== "done" && j.status !== "canceled" && kind !== "audio") return j.id;
      }
      const id = makeId();
      const createdAt = now();
      jobs.set(id, {
        id,
        uid,
        kind,
        clientId,
        from,
        text,
        extra: extra || null,
        attachmentExtra: attachmentExtra || null,
        meta: meta || null,
        dedupeKey: key,
        name: file.name || (kind === "audio" ? "Voice note" : "File"),
        size: file.size,
        bytesSent: 0,
        confirmed: 0,
        status: "preparing",
        createdAt,
      });
      rt(id).blob = file; // the preview shows straight away
      emit();
      const settle = () => (prepareDelayMs > 0 ? new Promise((r) => setTimer(r, prepareDelayMs)) : null);
      prepChain = prepChain
        .then(settle)
        .then(() => (jobs.has(id) ? prepareJob(id, file, { durationSec }) : null))
        .catch(() => {});
      return id;
    },

    // #360: a video the iPhone app is still preparing natively (picked in
    // Apple's library, shrunk on the phone). The bubble shows at once with
    // its thumbnail (`poster`); the file follows through providePending.
    // #370: kept on the phone at once (no file — the iPhone app has it, by
    // `nativeId`), so a replaced page still shows it and gets it back.
    enqueuePending({ kind = "video", clientId, from, name = "Video", text = "", extra, attachmentExtra, meta, nativeId }) {
      const id = makeId();
      jobs.set(id, {
        id,
        uid,
        kind,
        clientId,
        from,
        text,
        extra: extra || null,
        attachmentExtra: attachmentExtra || null,
        meta: meta || null,
        pending: true,
        nativeId: nativeId || null,
        name,
        size: 0,
        bytesSent: 0,
        confirmed: 0,
        status: "preparing",
        prepareProgress: 0,
        createdAt: now(),
      });
      emit();
      // A small marker stands in for the file (stores keep a job only with one).
      if (nativeId && uid) persist(jobs.get(id), { nativePending: true, nativeId });
      return id;
    },
    updatePending(id, { poster, durationSec, prepareProgress } = {}) {
      const j = jobs.get(id);
      if (!j || !j.pending) return;
      const patch = {};
      if (poster) patch.poster = poster;
      if (durationSec > 0) patch.durationSec = durationSec;
      if (prepareProgress != null) patch.prepareProgress = Math.max(j.prepareProgress || 0, Math.min(0.99, prepareProgress));
      const next = set(id, patch, { quiet: prepareProgress != null && poster == null && !progressEmit(now()) });
      if (poster && next?.nativeId && uid) persist(next);
    },
    // → false when the job is gone (cancelled): the sender stops.
    providePending(id, file) {
      const j = jobs.get(id);
      if (!j || !j.pending || j.status === "canceled") return false;
      const next = set(id, { pending: false, ephemeral: false, nativeId: file.nativeId || null, name: file.name || j.name, size: file.size, dedupeKey: [j.clientId, j.from, j.kind, file.name || "", file.size].join("|") });
      rt(id).blob = file;
      prepChain = prepChain.then(() => (jobs.has(id) ? prepareJob(id, file, { durationSec: next.durationSec }) : null)).catch(() => {});
      return true;
    },
    failPending(id, message) {
      const j = jobs.get(id);
      if (!j || !j.pending) return;
      persist(set(id, { status: "failed", permanent: true, error: message || "That video couldn't be prepared — please choose it again." }));
    },
    isPending(id) {
      return !!jobs.get(id)?.pending;
    },
    // #371: the shape of the photo / clip, read from its preview.
    setAspect(id, aspect) {
      const j = jobs.get(id);
      const a = Number(aspect);
      if (!j || !Number.isFinite(a) || a <= 0 || j.attachment) return;
      const rounded = Math.round(a * 1000) / 1000;
      if (j.aspect === rounded) return;
      set(id, { aspect: rounded }, { quiet: true });
    },
    // #370: the job waiting for this iPhone-app clip (after a page replace).
    pendingForNative(nativeId) {
      if (!nativeId) return null;
      for (const j of jobs.values()) if (j.pending && j.nativeId === nativeId && j.status !== "canceled") return j.id;
      return null;
    },
    pendingNativeIds() {
      const out = [];
      for (const j of jobs.values()) if (j.pending && j.nativeId && j.status === "preparing") out.push({ jobId: j.id, nativeId: j.nativeId });
      return out;
    },

    pause(id) {
      const j = jobs.get(id);
      if (!j || !["uploading", "queued", "waiting"].includes(j.status)) return;
      const r = rt(id);
      clearTimer(r.timer);
      const next = set(id, { status: "paused", speed: null, eta: null });
      r.controller?.abort();
      persist(next);
      pump();
    },
    resume(id) {
      const j = jobs.get(id);
      if (!j || j.status !== "paused") return;
      set(id, { status: "queued", fails: 0 });
      pump();
    },
    retry(id) {
      const j = jobs.get(id);
      if (!j) return;
      if (j.status === "failed" && j.permanent) return;
      if (j.status === "failed" && j.attachment) {
        set(id, { status: "sending", error: null });
        deliver(id);
        return;
      }
      if (j.status !== "failed" && j.status !== "waiting") return;
      clearTimer(rt(id).timer);
      set(id, { status: "queued", fails: 0, error: null });
      pump();
    },
    cancel(id) {
      const j = jobs.get(id);
      if (!j || j.status === "done") return;
      const r = rt(id);
      clearTimer(r.timer);
      jobs.set(id, { ...j, status: "canceled" });
      r.controller?.abort();
      if ((j.uploadUrl && !j.attachment) || j.nativeId) cancelRemote(j);
      revokeObjectURL(r.previewUrl);
      run.delete(id);
      jobs.delete(id);
      emit();
      Promise.resolve(store.remove(id)).catch(() => {});
      pump();
    },
    // Clear a finished / permanently failed row from the list.
    dismiss(id) {
      const j = jobs.get(id);
      if (!j || ACTIVE.has(j.status)) return;
      api.cancel(id);
    },

    tick,
    onOnline,
    onVisible,
  };
  return api;
}

// React: the whole list (stable between changes), or a filtered view.
export function useUploadJobs(manager) {
  return useSyncExternalStore(manager.subscribe, manager.getSnapshot, manager.getSnapshot);
}

// #355: subscribe to ONE value worked out from the jobs (a count, a key
// string). The screen re-renders only when that value changes, never on
// every progress tick of an upload it doesn't show. `select` must return a
// string / number / boolean.
export function useUploadSelect(manager, select) {
  const get = () => select(manager.getSnapshot());
  return useSyncExternalStore(manager.subscribe, get, get);
}

export function isActiveUpload(job) {
  return !!job && ACTIVE.has(job.status);
}
