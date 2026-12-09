// #363: a video the iPhone app prepared is uploaded BY THE PHONE, straight
// from its file — the page never holds the clip (that ran the web page out
// of memory and iOS killed it: the white screen). The page steers the
// Firebase Storage resumable protocol exactly as runResumableUpload does
// (start / query from the page — small requests; the one big "upload,
// finalize" request from the phone, from `offset` to the end), so paths,
// metadata, storage.rules and download tokens are unchanged, and a break
// carries on from what the server says it has.
import { startSession, querySession, baseHeaders, failFromResponse, parseJson, uploadError } from "./resumableUpload";

export async function runNativeUpload({ native, bucket, appId, path, ref, metadata, getToken, session = {}, onSession, onProgress, signal, XHR }) {
  const size = ref.size;
  // startSession reads only size / type from what it's given.
  const sizeOnly = { size, type: ref.type };
  let token = await getToken(false);
  let uploadUrl = session.uploadUrl || null;
  let offset = 0;
  if (uploadUrl) {
    try {
      const q = await querySession({ uploadUrl, token, appId, signal, XHR });
      if (q.final) return { resource: q.resource, alreadyFinal: !q.resource };
      offset = q.received;
    } catch (err) {
      if (err.uploadErrorKind !== "expired") throw err;
      uploadUrl = null;
    }
  }
  if (!uploadUrl) {
    uploadUrl = await startSession({ bucket, path, blob: sizeOnly, metadata, token, appId, signal, XHR });
    offset = 0;
    onSession?.(uploadUrl);
  }
  for (let authRetries = 0; ; authRetries++) {
    onProgress?.(offset, size, 0);
    const from = offset;
    const res = await native.upload({
      nativeId: ref.nativeId,
      url: uploadUrl,
      headers: { ...baseHeaders(token, appId), "X-Goog-Upload-Command": "upload, finalize", "X-Goog-Upload-Offset": from },
      offset: from,
      onProgress: (sent) => onProgress?.(from, size, Math.min(sent, size - from)),
      signal,
    });
    if (res.status === 401 && authRetries < 2) {
      token = await getToken(true);
      const q = await querySession({ uploadUrl, token, appId, signal, XHR });
      if (q.final) return { resource: q.resource, alreadyFinal: !q.resource };
      offset = q.received;
      continue;
    }
    if (res.status !== 200 && res.status !== 201) throw failFromResponse(res, "Uploading");
    if (res.uploadStatus && res.uploadStatus !== "final") throw uploadError("protocol", "Unexpected upload answer.");
    onProgress?.(size, size, 0);
    return { resource: parseJson(res.text), alreadyFinal: false };
  }
}
