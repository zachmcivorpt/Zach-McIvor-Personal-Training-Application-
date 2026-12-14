// Firebase Storage — the one place this app needs real file storage rather
// than a small base64 blob inline in a Firestore doc (the welcome-message
// PDF and profile photos stay base64 since they're capped small; a
// form-check video or a real client-facing PDF is routinely too big for
// Firestore's 1MB-per-document limit).
import { ref, uploadBytesResumable, getDownloadURL } from "firebase/storage";
import { storage } from "./firebase";

// 10MB
const MAX_DESIGN_IMAGE_BYTES = 8 * 1024 * 1024; 
// Firebase's own error text for the two most common setup gaps ("storage/
// unknown" and "storage/unauthorized") is a cryptic server-response dump
// that gives a client no idea what actually went wrong or what to do about
// it — both almost always mean Storage itself was never turned on for this
// project, or STORAGE_RULES.txt was never published. Translate them into
// something actionable instead of the raw SDK message.
function friendlyStorageError(err, kind) {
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
    return "Storage is full — contact your coach.";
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

function uploadToPath(path, file, type, kind, onProgress, metadata) {
  return new Promise((resolve, reject) => {
    const task = uploadBytesResumable(ref(storage, path), file, metadata);
    let settled = false;
    let timedOut = false;
    let lastProgressAt = Date.now();

    const stallCheck = setInterval(() => {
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
        clearInterval(stallCheck);
        reject(new Error(timedOut ? "Upload timed out — check your connection and try again." : friendlyStorageError(err, kind)));
      },
      async () => {
        if (settled) return;
        settled = true;
        clearInterval(stallCheck);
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


