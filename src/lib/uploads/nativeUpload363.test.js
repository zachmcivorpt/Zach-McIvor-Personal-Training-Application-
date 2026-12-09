// #363: the white screen came back — the whole clip was handed to the page
// in pieces (#360) and iOS killed the page. From 1.0.7 the phone keeps the
// file and uploads it itself; the page only steers the resumable protocol.
import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { createFakeStorage } from "./fakeStorageServer";
import { runNativeUpload } from "./nativeUpload";
import { createNativeMediaReceiver, nativeFileRef } from "./nativeMedia";
import { createUploadManager } from "./uploadManager";
import { memoryUploadStore } from "./uploadStore";
import { xhrRequest } from "./resumableUpload";

const KB = 1024;
const flush = async (n = 60) => {
  for (let i = 0; i < n; i++) await Promise.resolve();
};

// The phone: sends its own file with the headers the page gave, via the fake server.
function fakePhone(fake, data, faults = []) {
  const calls = [];
  return {
    calls,
    released: [],
    async upload({ nativeId, url, headers, offset, onProgress, signal }) {
      calls.push({ nativeId, offset, headers });
      const f = faults.shift();
      if (f === "drop") {
        const err = new Error("The network connection was lost.");
        err.uploadErrorKind = "network";
        throw err;
      }
      const res = await xhrRequest({ url, headers, body: new Blob([data.slice(offset)]), onUploadProgress: onProgress, signal, XHR: fake.FakeXHR });
      return { status: res.status, uploadStatus: res.header("X-Goog-Upload-Status") || "", text: res.text };
    },
    release(id) {
      this.released.push(id);
    },
  };
}

function bytes(n) {
  const d = new Uint8Array(n);
  for (let i = 0; i < n; i++) d[i] = (i * 7) % 251;
  return d;
}

const base = (fake, native, ref, extra = {}) => ({
  native,
  bucket: "bkt",
  appId: "app-1",
  path: "messageVideos/client-a/1_video-nvabc.mp4",
  ref,
  metadata: { contentType: "video/mp4", cacheControl: "public, max-age=31536000, immutable" },
  getToken: async () => "tok",
  XHR: fake.FakeXHR,
  ...extra,
});

describe("native upload (#363)", () => {
  it("the phone uploads its own file; the page sends no bytes and gets the download token", async () => {
    const fake = createFakeStorage();
    const data = bytes(900 * KB);
    const phone = fakePhone(fake, data);
    const ref = nativeFileRef({ id: "nvabc", name: "video-nvabc.mp4", mime: "video/mp4", size: data.length });
    let session = null;
    const { resource } = await runNativeUpload(base(fake, phone, ref, { onSession: (u) => (session = u) }));
    expect(resource.downloadTokens).toBe("tok-1,tok-2");
    expect(phone.calls).toHaveLength(1);
    expect(phone.calls[0]).toMatchObject({ nativeId: "nvabc", offset: 0 });
    expect(phone.calls[0].headers["X-Goog-Upload-Command"]).toBe("upload, finalize");
    expect(phone.calls[0].headers.Authorization).toBe("Firebase tok");
    const s = fake.server.sessions.get(session);
    expect(s.size).toBe(data.length);
    expect(s.meta).toMatchObject({ name: "messageVideos/client-a/1_video-nvabc.mp4", contentType: "video/mp4" });
    expect(Buffer.from(fake.assembled(session)).equals(Buffer.from(data))).toBe(true);
  });

  it("after a break it asks the server what it has and the phone sends only the rest", async () => {
    const fake = createFakeStorage();
    const data = bytes(1024 * KB);
    // First attempt: the server keeps half, then the connection drops.
    fake.server.plan.push({ on: "upload", kind: "network", partial: 0.5 });
    const phone = fakePhone(fake, data);
    const ref = nativeFileRef({ id: "nvabc", size: data.length });
    let session = null;
    await expect(runNativeUpload(base(fake, phone, ref, { onSession: (u) => (session = u) }))).rejects.toMatchObject({ uploadErrorKind: "network" });
    const kept = fake.server.sessions.get(session).received;
    expect(kept).toBeGreaterThan(0);
    await runNativeUpload(base(fake, phone, ref, { session: { uploadUrl: session } }));
    expect(phone.calls.at(-1).offset).toBe(kept);
    expect(Buffer.from(fake.assembled(session)).equals(Buffer.from(data))).toBe(true);
  });

  it("'ready' gives the upload manager a reference, never the bytes", async () => {
    const posts = [];
    const win = { File, Blob, atob: (s) => Buffer.from(s, "base64").toString("binary"), webkit: { messageHandlers: { apexMedia: { postMessage: (b) => posts.push(b) } } } };
    const store = memoryUploadStore();
    const uploaded = [];
    const sent = [];
    const m = createUploadManager({
      store,
      prepare: async (kind, clientId, f, { stamp }) => ({ blob: f, type: kind, label: "Video", name: f.name, path: `messageVideos/${clientId}/${stamp}_${f.name}`, metadata: { contentType: f.type } }),
      upload: async ({ blob }) => {
        uploaded.push(blob);
        return { url: "https://example.test/v.mp4" };
      },
      createObjectURL: () => {
        throw new Error("no object URL for a native file");
      },
      revokeObjectURL: () => {},
    });
    m.attach({ uid: "client-a", send: (...a) => sent.push(a) });
    const r = createNativeMediaReceiver(win);
    let jobIds = [];
    r.pick({ manager: m, clientId: "client-a", from: "client", onPicked: (ids) => (jobIds = ids) });
    r.event({ type: "picked", requestId: posts[0].requestId, ids: ["nv1"] });
    r.event({ type: "meta", id: "nv1", thumb: "data:image/jpeg;base64,AA", durationSec: 12 });
    r.event({ type: "ready", id: "nv1", name: "video-nv1.mp4", mime: "video/mp4", size: 50 * 1024 * 1024 });
    expect(m.previewUrl(jobIds[0])).toBe(null);
    await flush();
    expect(uploaded).toHaveLength(1);
    expect(uploaded[0]).toMatchObject({ nativeRef: true, nativeId: "nv1", size: 50 * 1024 * 1024, type: "video/mp4" });
    expect(uploaded[0] instanceof Blob).toBe(false);
    expect(sent).toHaveLength(1);
    // #365: kept on the phone as the reference only (a few bytes), never the clip.
    for (const rec of await store.list("client-a")) if (rec.blob) expect(rec.blob instanceof Blob).toBe(false);
  });

  it("the phone's upload request: progress, answer, stop", async () => {
    const posts = [];
    const win = { webkit: { messageHandlers: { apexMedia: { postMessage: (b) => posts.push(b) } } } };
    const r = createNativeMediaReceiver(win);
    const progress = [];
    const p = r.upload({ nativeId: "nv1", url: "https://u/s/1", headers: { "X-Goog-Upload-Offset": 0 }, offset: 0, onProgress: (n) => progress.push(n) });
    expect(posts[0]).toMatchObject({ action: "upload", id: "nv1", url: "https://u/s/1", offset: 0, headers: { "X-Goog-Upload-Offset": "0" } });
    r.event({ type: "uploadProgress", uploadId: posts[0].uploadId, sent: 1000 });
    r.event({ type: "uploaded", uploadId: posts[0].uploadId, status: 200, uploadStatus: "final", body: "{}" });
    await expect(p).resolves.toEqual({ status: 200, uploadStatus: "final", text: "{}" });
    expect(progress).toEqual([1000]);

    const ac = new AbortController();
    const p2 = r.upload({ nativeId: "nv1", url: "https://u/s/1", headers: {}, signal: ac.signal });
    ac.abort();
    await expect(p2).rejects.toMatchObject({ uploadErrorKind: "aborted" });
    expect(posts.at(-1)).toMatchObject({ action: "stopUpload", uploadId: posts[1].uploadId });

    const p3 = r.upload({ nativeId: "gone", url: "https://u/s/1", headers: {} });
    r.event({ type: "uploadFailed", uploadId: posts.at(-1).uploadId, gone: true, message: "gone" });
    await expect(p3).rejects.toMatchObject({ uploadErrorKind: "bad" });
  });

  it("the iPhone app keeps the file and uploads it with URLSession — never hands the clip to the page", () => {
    const swift = fs.readFileSync(path.resolve(__dirname, "../../../ios/ApexCoach/MediaBridge.swift"), "utf8");
    expect(swift).toMatch(/"type": "ready"/);
    expect(swift).toMatch(/uploadTask\(with: request, fromFile:/);
    expect(swift).not.toMatch(/__apexNativeMedia\.chunk\(/);
    expect(swift).not.toMatch(/base64EncodedString\(\)\s*\n?.*chunk/);
  });
});
