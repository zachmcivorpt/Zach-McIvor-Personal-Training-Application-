// The app's one upload manager for chat attachments (#354), wired to
// Firebase. See uploadManager.js for the life of a job.
import { useMemo } from "react";
import { ref, uploadBytesResumable, getDownloadURL } from "firebase/storage";
import { storage, auth } from "../firebase";
import { prepareMessageAttachment, reportStorageRefused, STORAGE_REFUSED_MESSAGE } from "../storage";
import { createUploadManager, useUploadJobs, useUploadSelect } from "./uploadManager";
import { runResumableUpload, cancelSession, downloadUrlFor, uploadError, parseJson, baseHeaders, resumableMetadataBody, STORAGE_HOST, enc } from "./resumableUpload";
import { runNativeUpload } from "./nativeUpload";
import { nativeMediaReceiver } from "./nativeMedia";
import { idbUploadStore } from "./uploadStore";
import { videoPosterFrom } from "./videoPoster";

function bucketAndApp() {
  const o = storage?.app?.options || {};
  return { bucket: o.storageBucket, appId: o.appId };
}

async function getToken(force) {
  const u = auth?.currentUser;
  if (!u) throw uploadError("network", "Waiting for sign-in.");
  return u.getIdToken(force);
}

function sdkErrorKind(err) {
  const code = err?.code || "";
  if (code === "storage/canceled") return "aborted";
  if (code === "storage/quota-exceeded") return "quota";
  if (code === "storage/unauthorized") return "forbidden";
  if (code === "storage/unauthenticated") return "auth";
  if (code === "storage/invalid-argument" || code === "storage/invalid-format") return "bad";
  return "network";
}

// Fallback only: if the resumable protocol answer isn't what we expect, the
// SDK's own upload sends the same file to the same path (it resumes inside
// this page load, not across a reload).
function sdkUpload({ job, blob, signal, onProgress }) {
  return new Promise((resolve, reject) => {
    const task = uploadBytesResumable(ref(storage, job.path), blob, job.metadata);
    signal?.addEventListener?.("abort", () => task.cancel(), { once: true });
    task.on(
      "state_changed",
      (s) => onProgress(s.bytesTransferred, s.totalBytes, 0),
      (err) => reject(uploadError(sdkErrorKind(err), err?.message || "Upload failed.")),
      async () => {
        try {
          resolve({ url: await getDownloadURL(task.snapshot.ref) });
        } catch (err) {
          reject(uploadError(sdkErrorKind(err), err?.message || "Upload failed."));
        }
      }
    );
  });
}

// Set once the resumable answer wasn't the protocol we speak: from then on
// this page load uses the SDK's upload (never a dead end).
let protocolBroken = false;

async function firebaseUpload({ job, blob, session, onSession, onProgress, signal }) {
  const { bucket, appId } = bucketAndApp();
  if (blob?.nativeRef) {
    const native = nativeMediaReceiver();
    // #368: uploaded by the phone while it was being shrunk, to this path.
    if (bucket && blob.streamedPath && blob.streamedPath === job.path) {
      const url = downloadUrlFor(bucket, job.path, parseJson(blob.streamedBody));
      if (url) {
        onProgress?.(blob.size, blob.size, 0);
        native?.release(blob.nativeId);
        return { url };
      }
    }
    // #363: the iPhone app uploads its own file; the page only steers.
    if (!native) throw uploadError("bad", "That video is no longer on the phone — please choose it again.");
    const { resource } = await runNativeUpload({ native, bucket, appId, path: job.path, ref: blob, metadata: job.metadata, getToken, session, onSession, onProgress, signal });
    const url = downloadUrlFor(bucket, job.path, resource) || (await getDownloadURL(ref(storage, job.path)));
    native.release(blob.nativeId);
    return { url };
  }
  if (!bucket || protocolBroken) return sdkUpload({ job, blob, signal, onProgress });
  try {
    const { resource } = await runResumableUpload({ bucket, appId, path: job.path, blob, metadata: job.metadata, getToken, session, onSession, onProgress, signal });
    const url = downloadUrlFor(bucket, job.path, resource) || (await getDownloadURL(ref(storage, job.path)));
    return { url };
  } catch (err) {
    if (err?.uploadErrorKind !== "protocol") throw err;
    protocolBroken = true;
    return sdkUpload({ job, blob, signal, onProgress });
  }
}

// #368: the phone uploads a picked clip WHILE shrinking it. Its upload
// starts at the same path and with the same metadata the job will have
// (prepareMessageAttachment: stamp = createdAt-<id tail>, name video-<id>.mp4),
// so the finished upload is the job's own file.
export const STREAM_METADATA = { contentType: "video/mp4", cacheControl: "public, max-age=31536000, immutable" };
export async function nativeStreamParams(job, nativeId, { bucket, appId } = bucketAndApp(), token) {
  if (!job || !bucket || protocolBroken) return null;
  const name = `video-${nativeId}.mp4`;
  const stamp = `${job.createdAt}-${String(job.id).slice(-6)}`;
  const path = `messageVideos/${job.clientId}/${stamp}_${name}`;
  const t = token || (await getToken(false));
  return {
    startUrl: `${STORAGE_HOST}/b/${enc(bucket)}/o?name=${enc(path)}`,
    path,
    headers: baseHeaders(t, appId),
    metadata: resumableMetadataBody(path, { type: "video/mp4" }, STREAM_METADATA),
  };
}

export const chatUploads = createUploadManager({
  store: idbUploadStore,
  // Arrow wrappers: nothing from storage.js is read until an upload starts.
  prepare: (...args) => prepareMessageAttachment(...args),
  upload: firebaseUpload,
  cancelRemote: async (job) => {
    if (job.nativeId) {
      const native = nativeMediaReceiver();
      if (job.pending) native?.cancel(job.nativeId);
      else native?.release(job.nativeId);
    }
    if (!job.uploadUrl) return;
    try {
      const { appId } = bucketAndApp();
      await cancelSession({ uploadUrl: job.uploadUrl, token: await getToken(false), appId });
    } catch {
      /* the session expires by itself */
    }
  },
  onQuota: (label) => reportStorageRefused(label),
  // #370: after a page replace, the iPhone app hands back its clips.
  onRestored: () => nativeMediaReceiver()?.resync(chatUploads),
  // #372: browser-picked videos get a first-frame picture for the chat.
  makePoster: (file) => videoPosterFrom(file),
  quotaMessage: () => STORAGE_REFUSED_MESSAGE,
});

// Page events: reconnect when the phone is back online or the app is back
// on screen; the stall watchdog runs every 2 s (it never counts time the
// app spent in the background).
if (typeof window !== "undefined") {
  nativeMediaReceiver()?.setStreamProvider(({ jobId, nativeId, manager }) => {
    if (manager !== chatUploads) return null;
    const job = chatUploads.get(jobId);
    return job ? nativeStreamParams(job, nativeId) : null;
  });
  // #369: tell the iPhone app while any upload is unfinished, so its
  // white-page checks never replace the page under it (that lost the video).
  let lastActive = -1;
  chatUploads.subscribe(() => {
    const active = (chatUploads.getSnapshot() || []).filter((j) => !["done", "canceled", "failed"].includes(j.status)).length;
    if (active === lastActive) return;
    lastActive = active;
    try {
      window.webkit?.messageHandlers?.apexMedia?.postMessage({ action: "pageUploads", active });
    } catch {
      /* older app build */
    }
  });
  window.addEventListener("online", () => chatUploads.onOnline());
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) chatUploads.onVisible();
  });
  window.addEventListener("pageshow", () => chatUploads.onVisible());
  setInterval(() => chatUploads.tick(), 2000);
}

// One thread's unfinished uploads, oldest first (done ones drop out: the
// real message has replaced them).
export function useThreadUploads(clientId, from) {
  const all = useUploadJobs(chatUploads);
  return useMemo(() => all.filter((j) => isThreadUpload(j, clientId, from)), [all, clientId, from]);
}

// #355: how many uploads the thread shows — a number, so the chat screen
// re-renders when one is added / finishes, not on every progress tick (the
// bubbles subscribe themselves, ThreadUploadQueue).
export function isThreadUpload(j, clientId, from) {
  return j.clientId === clientId && j.from === from && j.status !== "done";
}
export function useThreadUploadCount(clientId, from) {
  return useUploadSelect(chatUploads, (all) => all.reduce((n, j) => n + (isThreadUpload(j, clientId, from) ? 1 : 0), 0));
}

// Every job (form-check status reads the latest one per exercise).
export function useAllUploads() {
  return useUploadJobs(chatUploads);
}
