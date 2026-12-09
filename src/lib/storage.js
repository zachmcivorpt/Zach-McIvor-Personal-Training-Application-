// Firebase Storage — the one place this app needs real file storage rather
// than a small base64 blob inline in a Firestore doc (the welcome-message
// PDF and profile photos stay base64 since they're capped small; a
// form-check video or a real client-facing PDF is routinely too big for
// Firestore's 1MB-per-document limit).
import { ref, uploadBytesResumable, getDownloadURL, deleteObject } from "firebase/storage";
import { storage, auth, db as firestore } from "./firebase";
import { doc, setDoc, collection } from "firebase/firestore";
import { maybeCompressVideo, ensureFastStart, iosPreparesVideos } from "./videoCompress";
import { compressImageFile } from "./image";
import { runResumableUpload, downloadUrlFor } from "./uploads/resumableUpload";

const MAX_VIDEO_BYTES = 200 * 1024 * 1024; // 200MB uploaded — a compressed 2-minute clip is ~30MB
const MAX_PDF_BYTES = 20 * 1024 * 1024; // 20MB
const MAX_MESSAGE_IMAGE_BYTES = 10 * 1024 * 1024; // 10MB
const MAX_AUDIO_BYTES = 20 * 1024 * 1024; // 20MB — a 2-minute note is well under 2MB
const MAX_DESIGN_IMAGE_BYTES = 8 * 1024 * 1024; // 8MB
// A background video autoplays for every single visitor on every visit to
// the login screen — capped well below the message-video limit so it
// doesn't turn "sign in" into a slow, data-heavy download on someone's
// phone. 25MB is still generous for a short, muted, looping clip.
const MAX_LOGIN_BG_VIDEO_BYTES = 25 * 1024 * 1024; // 25MB
const DESIGN_CACHE = { cacheControl: "public, max-age=31536000, immutable" };

// Firebase's own error text for the two most common setup gaps ("storage/
// unknown" and "storage/unauthorized") is a cryptic server-response dump
// that gives a client no idea what actually went wrong or what to do about
// it — both almost always mean Storage itself was never turned on for this
// project, or STORAGE_RULES.txt was never published. Translate them into
// something actionable instead of the raw SDK message.
// #345 (owner, 2026-12-08): "storage/quota-exceeded" is Firebase's cloud
// storage refusing uploads for the whole APEX project (its billing / Blaze
// plan lapsed) — never the client's phone, and nothing a client can fix.
// The old "Storage is full — contact your coach." made clients think their
// phone or account was full. Say plainly it's on our side, and tell the
// coach straight away (Overview → Client-Side Errors), once per open.
export const STORAGE_REFUSED_MESSAGE =
  "Uploads aren't working on our side right now — it's not your phone. Your coach has been told; please try again later.";
let storageRefusedReported = false;
export function reportStorageRefused(kind, user = auth.currentUser) {
  if (storageRefusedReported || !user?.uid) return;
  storageRefusedReported = true;
  try {
    const id = doc(collection(firestore, "errorLogs")).id;
    setDoc(doc(firestore, "errorLogs", id), {
      id,
      clientId: user.uid,
      action: `${kind} upload`,
      message: "APEX's cloud storage refused the upload (quota exceeded) — check the Firebase project's billing (Blaze plan).",
      createdAt: Date.now(),
    }).catch(() => {});
  } catch {
    // never let reporting get in the way of the error the person sees
  }
}
export function _resetStorageRefusedForTest() {
  storageRefusedReported = false;
}

export function friendlyStorageError(err, kind) {
  const code = err?.code || "";
  if (code === "storage/unknown") {
    return `${kind} upload isn't set up yet — Firebase Storage needs to be turned on for this project (see STORAGE_RULES.txt for the steps), then try again.`;
  }
  if (code === "storage/unauthorized") {
    return `${kind} upload was blocked — the Storage security rules need to be published (see STORAGE_RULES.txt), then try again.`;
  }
  if (code === "storage/canceled") {
    return "Upload canceled.";
  }
  if (code === "storage/quota-exceeded") {
    reportStorageRefused(kind);
    return STORAGE_REFUSED_MESSAGE;
  }
  return err?.message || "Upload failed — check your connection and try again.";
}

// Firebase's resumable upload retries recoverable network errors with its
// own backoff and no hard ceiling — on a flaky connection (exactly the
// case for a client sending a photo from their phone) it can sit retrying
// silently for minutes with no progress and no error, which just looks
// like the app hung: the attach buttons stay disabled (see MessagesSheet's
// `disabled={uploadPct !== null}`) with nothing telling the client what's
// wrong or how to recover. Cancel and surface a clear, actionable error if
// no progress at all lands within STALL_TIMEOUT_MS instead of waiting on
// Firebase's own retry loop indefinitely.
const STALL_TIMEOUT_MS = 45000;

// #354: the stall clock only runs while the page is on screen and online.
// iOS freezes a backgrounded app's timers; on coming back the first tick
// saw "no progress for minutes" and cancelled a healthy upload that iOS
// had simply paused — every video sent while switching apps for a moment
// failed. Time hidden or offline never counts as a stall.
export function stallClockPaused(doc = typeof document !== "undefined" ? document : null, nav = typeof navigator !== "undefined" ? navigator : null) {
  return !!(doc?.hidden || (nav && nav.onLine === false));
}

function uploadToPath(path, file, type, kind, onProgress, metadata) {
  return new Promise((resolve, reject) => {
    const task = uploadBytesResumable(ref(storage, path), file, metadata);
    let settled = false;
    let timedOut = false;
    let lastProgressAt = Date.now();
    const onVisible = () => {
      lastProgressAt = Date.now();
    };
    if (typeof document !== "undefined") document.addEventListener("visibilitychange", onVisible);
    if (typeof window !== "undefined") window.addEventListener("online", onVisible);
    const cleanup = () => {
      clearInterval(stallCheck);
      if (typeof document !== "undefined") document.removeEventListener("visibilitychange", onVisible);
      if (typeof window !== "undefined") window.removeEventListener("online", onVisible);
    };

    const stallCheck = setInterval(() => {
      if (stallClockPaused()) {
        lastProgressAt = Date.now();
        return;
      }
      if (Date.now() - lastProgressAt > STALL_TIMEOUT_MS) {
        timedOut = true;
        task.cancel();
      }
    }, 2000);

    task.on(
      "state_changed",
      (snap) => {
        lastProgressAt = Date.now();
        onProgress?.(snap.totalBytes ? snap.bytesTransferred / snap.totalBytes : 0);
      },
      (err) => {
        if (settled) return;
        settled = true;
        cleanup();
        reject(new Error(timedOut ? "Upload timed out — check your connection and try again." : friendlyStorageError(err, kind)));
      },
      async () => {
        if (settled) return;
        settled = true;
        cleanup();
        try {
          const url = await getDownloadURL(task.snapshot.ref);
          resolve({ url, name: file.name, type });
        } catch (err) {
          reject(new Error(friendlyStorageError(err, kind)));
        }
      }
    );
  });
}

// #354: every chat attachment is PREPARED here (checked, compressed /
// fast-started, given its Storage path and metadata) and then uploaded by
// the upload manager (src/lib/uploads/uploadManager.js), which resumes
// across reloads. The paths and metadata are exactly what they always were
// (messageVideos/{clientId}/…, same cacheControl), so storage.rules,
// playback and old messages are unchanged. `stamp` names the file (the
// manager passes its job's own time so a retry reuses the same path and
// never makes a second object).
export async function prepareMessageAttachment(kind, clientId, file, { onProgress, durationSec, stamp = Date.now() } = {}) {
  if (kind === "video") {
    if (!file?.type?.startsWith("video/")) throw new Error("Please choose a video file.");
    // Large phone-camera clips get downscaled/recompressed client-side first
    // so there are fewer bytes to actually push over the network — the real
    // lever on upload time. Falls straight back to the original file if
    // compression isn't applicable or fails for any reason. The size limit
    // applies to what's uploaded, so a long clip that compresses under it
    // (a 2-minute iPhone clip is often 300MB+ before) still goes.
    // #352: an iPhone / iPad clip is sent as iOS prepared it (already
    // compressed by the photo library) — no second re-encode in the page.
    // Only one still over the upload limit is shrunk, as before.
    // #363: a clip the iPhone app prepared and keeps (`nativeRef`) is sent
    // as it is — already 720p with the index at the front; its bytes never
    // come into the page.
    const sendAsPrepared = file?.nativeRef || (iosPreparesVideos() && file.size <= MAX_VIDEO_BYTES);
    let upload = sendAsPrepared ? file : await maybeCompressVideo(file, onProgress);
    const compressed = upload !== file;
    // Not re-encoded: put the index at the front so it plays straight away
    // instead of after a full download (#129).
    if (!compressed && !upload.nativeRef) upload = await ensureFastStart(upload);
    if (upload.size > MAX_VIDEO_BYTES) {
      throw new Error(`That video is ${(upload.size / 1024 / 1024).toFixed(0)}MB — please keep it under ${MAX_VIDEO_BYTES / 1024 / 1024}MB.`);
    }
    return {
      blob: upload,
      type: "video",
      label: "Video",
      name: upload.name || file.name || "video.mp4",
      path: `messageVideos/${clientId}/${stamp}_${upload.name || file.name || "video.mp4"}`,
      // Each upload has its own path and never changes, so phones and
      // browsers may keep it: watching it again doesn't download it again.
      metadata: { contentType: upload.type || "video/mp4", cacheControl: "public, max-age=31536000, immutable" },
      compressed,
    };
  }
  if (kind === "audio") {
    const type = (file?.type || "").split(";")[0];
    if (!type.startsWith("audio/")) throw new Error("That recording couldn't be saved — please try again.");
    if (file.size > MAX_AUDIO_BYTES) throw new Error("That voice note is too long — please keep it under 2 minutes.");
    const ext = type === "audio/webm" ? "webm" : "m4a";
    return {
      blob: file,
      type: "audio",
      label: "Voice note",
      name: "Voice note",
      path: `messageAudio/${clientId}/${stamp}_voice.${ext}`,
      metadata: { contentType: type },
      attachmentExtra: { name: "Voice note", durationSec: Math.max(1, Math.round(durationSec || 0)) },
    };
  }
  if (kind === "image") {
    if (!file?.type?.startsWith("image/")) throw new Error("Please choose an image file.");
    if (file.size > MAX_MESSAGE_IMAGE_BYTES) {
      throw new Error(`That image is ${(file.size / 1024 / 1024).toFixed(1)}MB — please keep it under ${MAX_MESSAGE_IMAGE_BYTES / 1024 / 1024}MB.`);
    }
    // Downscaled client-side first, same reasoning as the video path —
    // fewer bytes to push over the network is the real lever on both upload
    // time (sender) and every later download time (recipient opening the
    // thread), and a chat photo never needs more than ~1600px wide anyway.
    const upload = await compressImageFile(file);
    return {
      blob: upload,
      type: "image",
      label: "Image",
      name: upload.name || file.name,
      path: `messageImages/${clientId}/${stamp}_${upload.name || file.name}`,
      metadata: { contentType: upload.type || file.type },
    };
  }
  if (kind === "pdf") {
    if (file?.type !== "application/pdf") throw new Error("Please choose a PDF file.");
    if (file.size > MAX_PDF_BYTES) {
      throw new Error(`That PDF is ${(file.size / 1024 / 1024).toFixed(1)}MB — please keep it under ${MAX_PDF_BYTES / 1024 / 1024}MB.`);
    }
    return {
      blob: file,
      type: "pdf",
      label: "PDF",
      name: file.name,
      path: `messageDocs/${clientId}/${stamp}_${file.name}`,
      metadata: { contentType: "application/pdf" },
    };
  }
  throw new Error("That file type can't be sent.");
}

// In-page uploads of a prepared attachment (the SDK's own resumable upload,
// resumes inside one page load only). The chat uses the upload manager;
// these stay for callers that want a single awaited upload.
async function uploadPrepared(prepared, onProgress) {
  const scale = prepared.compressed ? (f) => 0.3 + f * 0.7 : (f) => f;
  const att = await uploadToPath(prepared.path, prepared.blob, prepared.type, prepared.label, (f) => onProgress?.(scale(f)), prepared.metadata);
  return { ...att, ...(prepared.attachmentExtra || {}) };
}

// Uploads a video to messageVideos/{clientId}/... and resolves with an
// attachment object ready to pass straight into sendMessage(). onProgress
// is called with a 0..1 fraction as the upload streams.
export async function uploadMessageVideo(clientId, file, onProgress) {
  return uploadPrepared(await prepareMessageAttachment("video", clientId, file, { onProgress }), onProgress);
}

// A recorded voice note (src/lib/voiceNote.js) — Safari records audio/mp4,
// Chrome audio/webm. The attachment carries its length for the player.
export async function uploadMessageAudio(clientId, blob, durationSec, onProgress) {
  return uploadPrepared(await prepareMessageAttachment("audio", clientId, blob, { durationSec }), onProgress);
}

// A photo attached to a regular message (a meal, an injury, gym setup,
// etc.) — same reasoning as video/PDF: a real Storage upload rather than
// base64 so it isn't squeezed by Firestore's 1MB document cap.
export async function uploadMessageImage(clientId, file, onProgress) {
  return uploadPrepared(await prepareMessageAttachment("image", clientId, file), onProgress);
}

// Same idea for a PDF attached to a regular message (a program summary, an
// invoice, a form, etc.) — unlike the welcome-message PDF this isn't capped
// at ~650KB, since it goes through real Storage rather than sitting inline
// in a Firestore document.
export function uploadMessagePdf(clientId, file, onProgress) {
  return prepareMessageAttachment("pdf", clientId, file).then((p) => uploadPrepared(p, onProgress));
}

// Coach-only branding images (login background photo, app logo) — a real
// object upload rather than base64 in Firestore, since a photographic
// background in particular is routinely well over what fits comfortably in
// a Firestore document. `kind` is just a filename prefix ("login-bg" /
// "logo") so the two don't collide in the design/ folder.
export function uploadDesignImage(kind, file, onProgress) {
  if (!file.type.startsWith("image/")) {
    return Promise.reject(new Error("Please choose an image file."));
  }
  if (file.size > MAX_DESIGN_IMAGE_BYTES) {
    return Promise.reject(
      new Error(`That image is ${(file.size / 1024 / 1024).toFixed(1)}MB — please keep it under ${MAX_DESIGN_IMAGE_BYTES / 1024 / 1024}MB.`)
    );
  }
  // Every design upload gets its own timestamped path, so it can be cached
  // on the device for good instead of Storage's default of re-checking on
  // every launch (what made the logo appear a couple of seconds late).
  return uploadToPath(`design/${kind}_${Date.now()}_${file.name}`, file, "image", "Image", onProgress, DESIGN_CACHE);
}

// The login background specifically also accepts a short video (autoplayed
// muted + looped behind the sign-in form) — a separate, tighter size cap
// than a still image, since it downloads on every visit.
export function uploadLoginBackground(file, onProgress) {
  const isVideo = file.type.startsWith("video/");
  const isImage = file.type.startsWith("image/");
  if (!isVideo && !isImage) {
    return Promise.reject(new Error("Please choose an image or video file."));
  }
  if (isVideo && file.size > MAX_LOGIN_BG_VIDEO_BYTES) {
    return Promise.reject(
      new Error(`That video is ${(file.size / 1024 / 1024).toFixed(0)}MB — please keep a login background video under ${MAX_LOGIN_BG_VIDEO_BYTES / 1024 / 1024}MB.`)
    );
  }
  if (isImage && file.size > MAX_DESIGN_IMAGE_BYTES) {
    return Promise.reject(
      new Error(`That image is ${(file.size / 1024 / 1024).toFixed(1)}MB — please keep it under ${MAX_DESIGN_IMAGE_BYTES / 1024 / 1024}MB.`)
    );
  }
  return uploadToPath(`design/login-bg_${Date.now()}_${file.name}`, file, isVideo ? "video" : "image", isVideo ? "Video" : "Image", onProgress);
}

// Train Solo program cover artwork — coach-only, same size cap as a design
// image. Keyed by programId so re-uploading a program's artwork is easy to
// trace back to its program, same spirit as messageVideos/{clientId}/...
export function uploadSoloProgramArtwork(programId, file, onProgress) {
  if (!file.type.startsWith("image/")) {
    return Promise.reject(new Error("Please choose an image file."));
  }
  if (file.size > MAX_DESIGN_IMAGE_BYTES) {
    return Promise.reject(
      new Error(`That image is ${(file.size / 1024 / 1024).toFixed(1)}MB — please keep it under ${MAX_DESIGN_IMAGE_BYTES / 1024 / 1024}MB.`)
    );
  }
  return uploadToPath(`soloProgramArt/${programId}_${Date.now()}_${file.name}`, file, "image", "Image", onProgress);
}

// Coach video feedback (#219). Only the FINISHED video and its thumbnail
// are ever uploaded, and only when the coach presses Publish — recording
// and editing stay on the coach's device (src/lib/videoFeedback/). The
// path carries the client's id so storage.rules can let only that client
// (and the coach) read it.
export const MAX_FEEDBACK_VIDEO_BYTES = 600 * 1024 * 1024; // keep in step with storage.rules
export async function uploadFeedbackVideo(clientId, feedbackId, version, file, onProgress) {
  if (!/^video\//.test(file?.type || "")) throw new Error("The finished video couldn't be read.");
  if (file.size > MAX_FEEDBACK_VIDEO_BYTES) {
    throw new Error(`The finished video is ${(file.size / 1024 / 1024).toFixed(0)}MB — please keep it under ${MAX_FEEDBACK_VIDEO_BYTES / 1024 / 1024}MB (trim it shorter).`);
  }
  const ext = file.type.includes("webm") ? "webm" : "mp4";
  const path = `coachVideoFeedback/${clientId}/${feedbackId}_${version}.${ext}`;
  // #354: resumable across a reload — a Publish retried after the coach's
  // phone dropped, slept or reloaded carries on from the bytes the server
  // already has (the path is fixed per render version) instead of from 0.
  const { url } = await resumableUploadToPath(path, file, "Video", onProgress, {
    contentType: file.type,
    cacheControl: "private, max-age=31536000, immutable",
  });
  return { url, path };
}

export async function uploadFeedbackPoster(clientId, feedbackId, version, blob) {
  if (!blob) return { url: null, path: null };
  const path = `coachVideoFeedback/${clientId}/${feedbackId}_${version}_poster.jpg`;
  const { url } = await uploadToPath(path, blob, "image", "Image", null, {
    contentType: "image/jpeg",
    cacheControl: "private, max-age=31536000, immutable",
  });
  return { url, path };
}

// #354: one awaited upload that resumes across reloads. The resumable
// session for `path` is kept on the phone (localStorage) until it finishes;
// a dropped connection, a stall (45 s with no bytes while on screen and
// online) or a server hiccup reconnects and continues from what the server
// has, with back-off. Falls back to the SDK upload if the protocol answer
// isn't what we expect. Rejects with a friendly message after repeated
// failures that made no progress at all (the session stays for a retry).
const SESSION_KEY = (path) => `apexResumable:${path}`;
function readSession(path) {
  try {
    const v = JSON.parse(localStorage.getItem(SESSION_KEY(path)) || "null");
    return v && Date.now() - (v.at || 0) < 6 * 24 * 3600 * 1000 ? v : null;
  } catch {
    return null;
  }
}
function writeSession(path, uploadUrl) {
  try {
    if (uploadUrl) localStorage.setItem(SESSION_KEY(path), JSON.stringify({ uploadUrl, at: Date.now() }));
    else localStorage.removeItem(SESSION_KEY(path));
  } catch {
    /* no storage: resumes inside this page load only */
  }
}

export async function resumableUploadToPath(path, file, kind, onProgress, metadata, { maxFailsWithoutProgress = 6, sleep = (ms) => new Promise((r) => setTimeout(r, ms)) } = {}) {
  const opts = storage?.app?.options || {};
  if (!opts.storageBucket || typeof XMLHttpRequest === "undefined") return uploadToPath(path, file, "video", kind, onProgress, metadata);
  const getToken = async (force) => {
    const u = auth.currentUser;
    if (!u) throw Object.assign(new Error("Signed out."), { uploadErrorKind: "auth" });
    return u.getIdToken(force);
  };
  let fails = 0;
  for (;;) {
    const controller = new AbortController();
    let lastProgressAt = Date.now();
    let best = -1;
    let progressed = false;
    const onVisible = () => {
      lastProgressAt = Date.now();
    };
    if (typeof document !== "undefined") document.addEventListener("visibilitychange", onVisible);
    const watchdog = setInterval(() => {
      if (stallClockPaused()) return onVisible();
      if (Date.now() - lastProgressAt > STALL_TIMEOUT_MS) controller.abort();
    }, 2000);
    try {
      const { resource } = await runResumableUpload({
        bucket: opts.storageBucket,
        appId: opts.appId,
        path,
        blob: file,
        metadata,
        getToken,
        session: { uploadUrl: readSession(path)?.uploadUrl },
        onSession: (url) => writeSession(path, url),
        signal: controller.signal,
        onProgress: (confirmed, total, inFlight) => {
          const sent = confirmed + (inFlight || 0);
          if (sent > best) {
            if (best >= 0) progressed = true;
            best = sent;
            lastProgressAt = Date.now();
          }
          onProgress?.(total ? Math.min(1, sent / total) : 0);
        },
      });
      writeSession(path, null);
      const url = downloadUrlFor(opts.storageBucket, path, resource) || (await getDownloadURL(ref(storage, path)));
      return { url, name: file.name, type: "video" };
    } catch (err) {
      const k = err?.uploadErrorKind;
      if (k === "protocol") return uploadToPath(path, file, "video", kind, onProgress, metadata);
      if (k === "quota") throw new Error(friendlyStorageError({ code: "storage/quota-exceeded" }, kind));
      if (k === "forbidden") throw new Error(friendlyStorageError({ code: "storage/unauthorized" }, kind));
      if (k === "expired") writeSession(path, null);
      else if (k === "bad" || (k === "auth" && !auth.currentUser)) throw new Error(`${kind} upload failed — please try again.`);
      fails = progressed ? 1 : fails + 1;
      if (fails >= maxFailsWithoutProgress) throw new Error("Upload paused — check your connection, then try again. It will carry on from where it stopped.");
      await sleep(Math.min(30000, 1000 * 2 ** (fails - 1)));
    } finally {
      clearInterval(watchdog);
      if (typeof document !== "undefined") document.removeEventListener("visibilitychange", onVisible);
    }
  }
}

// Best-effort: an old version's files after a replacement, or a deleted
// feedback's files. A failure leaves an orphaned file, never breaks the UI.
export async function deleteStoragePath(path) {
  if (!path) return;
  try {
    await deleteObject(ref(storage, path));
  } catch (err) {
    if (err?.code !== "storage/object-not-found") console.warn("deleteStoragePath failed:", path, err?.code || err);
  }
}
