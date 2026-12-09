// Resumable uploads to Firebase Storage that survive a reload (#354).
//
// The Firebase SDK's uploadBytesResumable resumes only inside one page
// load: its session URL is private, so a closed app, a rebuilt iPhone web
// view or a reload started every video again from 0 bytes. This speaks the
// SAME protocol the SDK uses (firebasestorage.googleapis.com v0,
// "X-Goog-Upload-Protocol: resumable" — see @firebase/storage
// createResumableUpload / getResumableUploadStatus / continueResumableUpload)
// with the same headers, so storage.rules, metadata and download tokens are
// exactly what the SDK would produce. The difference: the session URL is
// handed back (`onSession`) so the caller can keep it, and after any break
// the server is ASKED how many bytes it really has ("query") and the upload
// continues from there — never from a guess.
//
// Errors are classified for the caller (the upload manager decides retry /
// back-off / fail): every thrown error carries `uploadErrorKind`:
//   "network"   – no answer (offline, Wi-Fi ↔ mobile switch, timeout): retry
//   "auth"      – 401: refresh the sign-in token, retry
//   "expired"   – the session is gone (404/410): start a new session
//   "server"    – 5xx / 408 / 429: retry with back-off
//   "aborted"   – we stopped it (pause, cancel, stall watchdog)
//   "quota"     – 402: the APEX project refused (billing) — not retryable
//   "forbidden" – 403: storage.rules refused (size / type / owner)
//   "protocol"  – the answer wasn't the resumable protocol: the caller may
//                 fall back to the SDK's own upload
//   "bad"       – any other 4xx: not retryable
import { SDK_VERSION } from "firebase/app";

export const STORAGE_HOST = "https://firebasestorage.googleapis.com/v0";
// Every chunk but the last must be a multiple of this (the protocol's rule).
export const CHUNK_UNIT = 256 * 1024;
export const MIN_CHUNK = CHUNK_UNIT;
// #355: big chunks — every chunk is a round trip that stalls the upload
// for a moment, so a 30MB clip goes in 1–3 requests, not 15. A dropped
// chunk still loses nothing the server kept (it keeps whole 256KB units
// and "query" says how many).
export const START_CHUNK = 8 * 1024 * 1024;
export const MAX_CHUNK = 64 * 1024 * 1024;
export const enc = encodeURIComponent;

export function uploadError(kind, message, extra = {}) {
  const err = new Error(message);
  err.uploadErrorKind = kind;
  Object.assign(err, extra);
  return err;
}

export function classifyStatus(status) {
  if (status === 0) return "network";
  if (status === 401) return "auth";
  if (status === 402) return "quota";
  if (status === 403) return "forbidden";
  if (status === 404 || status === 410) return "expired";
  if (status === 408 || status === 429 || status >= 500) return "server";
  return "bad";
}

// One XHR (fetch has no upload progress). Resolves for ANY HTTP answer;
// rejects only when there was no answer (network) or it was aborted.
export function xhrRequest({ method = "POST", url, headers = {}, body = null, onUploadProgress, signal, timeoutMs = 0, XHR }) {
  const Ctor = XHR || globalThis.XMLHttpRequest;
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(uploadError("aborted", "Upload stopped."));
    const xhr = new Ctor();
    xhr.open(method, url, true);
    for (const [k, v] of Object.entries(headers)) if (v != null) xhr.setRequestHeader(k, String(v));
    if (timeoutMs) xhr.timeout = timeoutMs;
    if (onUploadProgress && xhr.upload) {
      xhr.upload.onprogress = (e) => onUploadProgress(e.loaded || 0);
    }
    const onAbort = () => {
      try {
        xhr.abort();
      } catch {
        /* already finished */
      }
    };
    signal?.addEventListener?.("abort", onAbort, { once: true });
    const done = () => signal?.removeEventListener?.("abort", onAbort);
    xhr.onload = () => {
      done();
      resolve({
        status: xhr.status,
        text: xhr.responseText || "",
        header: (name) => {
          try {
            return xhr.getResponseHeader(name);
          } catch {
            return null;
          }
        },
      });
    };
    xhr.onerror = () => {
      done();
      reject(uploadError("network", "No connection."));
    };
    xhr.ontimeout = () => {
      done();
      reject(uploadError("network", "The connection timed out."));
    };
    xhr.onabort = () => {
      done();
      reject(uploadError("aborted", "Upload stopped."));
    };
    xhr.send(body);
  });
}

export function baseHeaders(token, appId) {
  return {
    ...(token ? { Authorization: `Firebase ${token}` } : {}),
    "X-Firebase-Storage-Version": `webjs/${SDK_VERSION}`,
    ...(appId ? { "X-Firebase-GMPID": appId } : {}),
  };
}

export function failFromResponse(res, what) {
  const kind = classifyStatus(res.status);
  return uploadError(kind, `${what} failed (${res.status}).`, { status: res.status, serverResponse: res.text });
}

// The metadata body, as the SDK writes it (only writable fields; JSON drops undefined).
export function resumableMetadataBody(path, blob, metadata = {}) {
  return JSON.stringify({
    name: path,
    contentType: metadata.contentType || blob.type || "application/octet-stream",
    cacheControl: metadata.cacheControl,
    contentDisposition: metadata.contentDisposition,
    contentEncoding: metadata.contentEncoding,
    contentLanguage: metadata.contentLanguage,
    metadata: metadata.customMetadata,
  });
}

export async function startSession({ bucket, path, blob, metadata, token, appId, signal, XHR }) {
  const contentType = metadata?.contentType || blob.type || "application/octet-stream";
  const res = await xhrRequest({
    url: `${STORAGE_HOST}/b/${enc(bucket)}/o?name=${enc(path)}`,
    headers: {
      ...baseHeaders(token, appId),
      "X-Goog-Upload-Protocol": "resumable",
      "X-Goog-Upload-Command": "start",
      "X-Goog-Upload-Header-Content-Length": blob.size,
      "X-Goog-Upload-Header-Content-Type": contentType,
      "Content-Type": "application/json; charset=utf-8",
    },
    body: resumableMetadataBody(path, blob, metadata),
    signal,
    timeoutMs: 30000,
    XHR,
  });
  if (res.status !== 200 && res.status !== 201) throw failFromResponse(res, "Starting the upload");
  const url = res.header("X-Goog-Upload-URL");
  const status = res.header("X-Goog-Upload-Status");
  if (!url || (status && status !== "active")) throw uploadError("protocol", "The upload service didn't start a resumable session.");
  return url;
}

// How many bytes the server really has, and whether it's already finished.
export async function querySession({ uploadUrl, token, appId, signal, XHR }) {
  const res = await xhrRequest({
    url: uploadUrl,
    headers: { ...baseHeaders(token, appId), "X-Goog-Upload-Command": "query" },
    signal,
    timeoutMs: 30000,
    XHR,
  });
  if (res.status !== 200 && res.status !== 201) throw failFromResponse(res, "Checking the upload");
  const status = res.header("X-Goog-Upload-Status");
  if (status === "cancelled") throw uploadError("expired", "The upload session was cancelled.");
  const received = Number(res.header("X-Goog-Upload-Size-Received"));
  if (!status || !Number.isFinite(received)) throw uploadError("protocol", "The upload service didn't say how much it has.");
  return { received, final: status === "final", resource: status === "final" ? parseJson(res.text) : null };
}

export async function cancelSession({ uploadUrl, token, appId, XHR }) {
  if (!uploadUrl) return;
  try {
    await xhrRequest({ url: uploadUrl, headers: { ...baseHeaders(token, appId), "X-Goog-Upload-Command": "cancel" }, timeoutMs: 15000, XHR });
  } catch {
    // best effort: an unused session expires by itself
  }
}

export function parseJson(text) {
  try {
    return text ? JSON.parse(text) : null;
  } catch {
    return null;
  }
}

// Next chunk size: grow after a quick chunk, shrink after a failure; always
// a multiple of CHUNK_UNIT between MIN_CHUNK and MAX_CHUNK.
export function nextChunkSize(current, { ok, ms }) {
  let next = current;
  if (!ok) next = Math.floor(current / 2);
  else if (ms < 10000) next = current * 2;
  else if (ms > 40000) next = Math.floor(current / 2);
  next = Math.max(MIN_CHUNK, Math.min(MAX_CHUNK, next));
  return Math.floor(next / CHUNK_UNIT) * CHUNK_UNIT;
}

export function downloadUrlFor(bucket, path, resource) {
  const tokens = typeof resource?.downloadTokens === "string" ? resource.downloadTokens.split(",").filter(Boolean) : [];
  if (!tokens.length) return null;
  return `${STORAGE_HOST}/b/${enc(bucket)}/o/${enc(path)}?alt=media&token=${enc(tokens[0])}`;
}

// The whole upload from wherever the server is. `session.uploadUrl` (if
// any) is resumed; a new one is reported through onSession. onProgress gets
// (bytesConfirmed, totalBytes, bytesInFlight). Resolves with the finished
// object's resource (bucket, name, downloadTokens…) — or { resource: null,
// alreadyFinal: true } when a reload found the server had finished but the
// answer was lost (the caller then asks for the download URL).
export async function runResumableUpload({
  bucket,
  path,
  blob,
  metadata,
  getToken,
  appId,
  session = {},
  onSession,
  onProgress,
  signal,
  chunkSize: startChunk = START_CHUNK,
  XHR,
  now = () => Date.now(),
}) {
  let token = await getToken(false);
  let uploadUrl = session.uploadUrl || null;
  let offset = 0;
  const size = blob.size;

  if (uploadUrl) {
    try {
      const q = await querySession({ uploadUrl, token, appId, signal, XHR });
      if (q.final) return { resource: q.resource, alreadyFinal: !q.resource };
      offset = q.received;
    } catch (err) {
      if (err.uploadErrorKind !== "expired") throw err;
      uploadUrl = null; // gone: start a new session (same path, so no duplicate object)
    }
  }
  if (!uploadUrl) {
    uploadUrl = await startSession({ bucket, path, blob, metadata, token, appId, signal, XHR });
    offset = 0;
    onSession?.(uploadUrl);
  }
  onProgress?.(offset, size, 0);

  let chunk = Math.max(MIN_CHUNK, Math.floor(startChunk / CHUNK_UNIT) * CHUNK_UNIT);
  for (;;) {
    const bytesLeft = size - offset;
    const n = Math.min(bytesLeft, chunk);
    const last = n === bytesLeft;
    const command = n === 0 ? "finalize" : last ? "upload, finalize" : "upload";
    const started = now();
    let res;
    try {
      res = await xhrRequest({
        url: uploadUrl,
        headers: { ...baseHeaders(token, appId), "X-Goog-Upload-Command": command, "X-Goog-Upload-Offset": offset },
        body: blob.slice(offset, offset + n),
        onUploadProgress: (loaded) => onProgress?.(offset, size, Math.min(loaded, n)),
        signal,
        XHR,
      });
    } catch (err) {
      err.chunkSize = nextChunkSize(chunk, { ok: false });
      throw err;
    }
    if (res.status === 401) {
      // Signed-in token expired mid-upload: refresh once and redo this chunk
      // from what the server has (it may have taken part of it).
      token = await getToken(true);
      const q = await querySession({ uploadUrl, token, appId, signal, XHR });
      if (q.final) return { resource: q.resource, alreadyFinal: !q.resource };
      offset = q.received;
      continue;
    }
    if (res.status !== 200 && res.status !== 201) {
      const err = failFromResponse(res, "Uploading");
      err.chunkSize = nextChunkSize(chunk, { ok: false });
      throw err;
    }
    const status = res.header("X-Goog-Upload-Status");
    if (status === "final") {
      onProgress?.(size, size, 0);
      return { resource: parseJson(res.text), alreadyFinal: false };
    }
    if (status !== "active") throw uploadError("protocol", "Unexpected upload answer.");
    offset += n;
    onProgress?.(offset, size, 0);
    chunk = nextChunkSize(chunk, { ok: true, ms: now() - started });
  }
}
