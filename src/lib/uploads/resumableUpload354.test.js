// #354: the resumable transport against a fake Firebase Storage server —
// every break resumes from the bytes the server really has, never from 0.
import { describe, it, expect, vi } from "vitest";
import { runResumableUpload, nextChunkSize, CHUNK_UNIT, downloadUrlFor, classifyStatus } from "./resumableUpload";
import { createFakeStorage } from "./fakeStorageServer";

const KB = 1024;
function fileOf(bytes, type = "video/mp4", name = "clip.mp4") {
  const data = new Uint8Array(bytes);
  for (let i = 0; i < bytes; i++) data[i] = (i * 31 + 7) % 251;
  return { data, blob: new Blob([data], { type }), name };
}
// Byte-for-byte (toEqual on megabytes is very slow).
const same = (a, b) => a.length === b.length && Buffer.compare(Buffer.from(a), Buffer.from(b)) === 0;
const base = (fake, blob, extra = {}) => ({
  bucket: "bkt",
  appId: "app-1",
  path: "messageVideos/client-a/123_clip.mp4",
  blob,
  metadata: { contentType: "video/mp4", cacheControl: "public, max-age=31536000, immutable" },
  getToken: async () => "tok",
  chunkSize: CHUNK_UNIT,
  XHR: fake.FakeXHR,
  ...extra,
});

describe("runResumableUpload (#354)", () => {
  it("uploads in chunks with the SDK's headers and metadata, and builds the download URL", async () => {
    const fake = createFakeStorage();
    const { data, blob } = fileOf(900 * KB);
    let session = null;
    const progress = [];
    const { resource } = await runResumableUpload(base(fake, blob, { onSession: (u) => (session = u), onProgress: (c, t) => progress.push([c, t]) }));
    expect(session).toMatch(/session\/1$/);
    const s = fake.server.sessions.get(session);
    expect(s.startHeaders["X-Goog-Upload-Protocol"]).toBe("resumable");
    expect(s.startHeaders.Authorization).toBe("Firebase tok");
    expect(s.startHeaders["X-Firebase-GMPID"]).toBe("app-1");
    expect(s.meta).toMatchObject({ name: "messageVideos/client-a/123_clip.mp4", contentType: "video/mp4", cacheControl: "public, max-age=31536000, immutable" });
    expect(same(fake.assembled(session), data)).toBe(true);
    expect(progress.at(-1)).toEqual([900 * KB, 900 * KB]);
    expect(downloadUrlFor("bkt", "messageVideos/client-a/123_clip.mp4", resource)).toBe(
      "https://firebasestorage.googleapis.com/v0/b/bkt/o/messageVideos%2Fclient-a%2F123_clip.mp4?alt=media&token=tok-1"
    );
  });

  it("a dropped connection mid-chunk resumes from what the server kept (query), not from 0", async () => {
    const fake = createFakeStorage();
    const { data, blob } = fileOf(2 * 1024 * KB);
    let session = null;
    fake.server.plan.push({ on: "upload", kind: "network", partial: 0.75 });
    // first chunk is 1MB here; the server keeps 3 of its 4 units
    await expect(runResumableUpload(base(fake, blob, { chunkSize: 1024 * KB, onSession: (u) => (session = u) }))).rejects.toMatchObject({ uploadErrorKind: "network" });
    expect(fake.server.sessions.get(session).received).toBe(768 * KB);
    // "reopen the app": a new call with the saved session
    fake.server.log.length = 0;
    await runResumableUpload(base(fake, blob, { chunkSize: 1024 * KB, session: { uploadUrl: session } }));
    expect(fake.server.log[0].cmd).toBe("query");
    expect(Number(fake.server.log[1].offset)).toBe(768 * KB); // carried on at 768 KB
    expect(fake.server.log.some((l) => l.cmd === "start")).toBe(false); // same session
    expect(same(fake.assembled(session), data)).toBe(true);
  });

  it("an expired session starts a new one at the same path", async () => {
    const fake = createFakeStorage();
    const { data, blob } = fileOf(300 * KB);
    let session = null;
    await runResumableUpload(base(fake, blob, { session: { uploadUrl: "https://upload.example/session/gone" }, onSession: (u) => (session = u) }));
    expect(session).toMatch(/session\/1$/);
    expect(same(fake.assembled(session), data)).toBe(true);
  });

  it("a finished session found after a reload returns without re-uploading", async () => {
    const fake = createFakeStorage();
    const { blob } = fileOf(300 * KB);
    let session = null;
    await runResumableUpload(base(fake, blob, { onSession: (u) => (session = u) }));
    fake.server.log.length = 0;
    const out = await runResumableUpload(base(fake, blob, { session: { uploadUrl: session } }));
    expect(out.alreadyFinal).toBe(true);
    expect(fake.server.log.map((l) => l.cmd)).toEqual(["query"]);
  });

  it("an expired sign-in token mid-upload is refreshed and the upload carries on", async () => {
    const fake = createFakeStorage();
    const { data, blob } = fileOf(600 * KB);
    let session = null;
    const getToken = vi.fn(async (force) => (force ? "fresh" : "old"));
    fake.server.plan.push({ on: "upload", kind: "status", status: 401 });
    await runResumableUpload(base(fake, blob, { getToken, onSession: (u) => (session = u) }));
    expect(getToken).toHaveBeenCalledWith(true);
    expect(fake.server.tokenSeen.at(-1)).toBe("Firebase fresh");
    expect(same(fake.assembled(session), data)).toBe(true);
  });

  it("classifies refusals: 402 quota, 403 rules, 5xx retryable, missing session URL = protocol", async () => {
    for (const [status, kind] of [
      [402, "quota"],
      [403, "forbidden"],
      [503, "server"],
      [400, "bad"],
    ]) {
      const fake = createFakeStorage();
      fake.server.plan.push({ on: "start", kind: "status", status });
      await expect(runResumableUpload(base(fake, fileOf(10 * KB).blob))).rejects.toMatchObject({ uploadErrorKind: kind });
    }
    const fake = createFakeStorage();
    fake.server.plan.push({ on: "start", kind: "status", status: 200, headers: {} });
    await expect(runResumableUpload(base(fake, fileOf(10 * KB).blob))).rejects.toMatchObject({ uploadErrorKind: "protocol" });
    expect(classifyStatus(0)).toBe("network");
  });

  it("an abort (pause / cancel / stall) stops the request", async () => {
    const fake = createFakeStorage();
    const controller = new AbortController();
    const p = runResumableUpload(base(fake, fileOf(2048 * KB).blob, { signal: controller.signal, onProgress: () => controller.abort() }));
    await expect(p).rejects.toMatchObject({ uploadErrorKind: "aborted" });
  });

  it("chunk sizes stay whole 256 KB units between 256 KB and 64 MB", () => {
    let c = 2 * 1024 * KB;
    c = nextChunkSize(c, { ok: true, ms: 1000 });
    expect(c).toBe(4 * 1024 * KB);
    c = nextChunkSize(c, { ok: false });
    expect(c).toBe(2 * 1024 * KB);
    expect(nextChunkSize(CHUNK_UNIT, { ok: false })).toBe(CHUNK_UNIT);
    expect(nextChunkSize(64 * 1024 * KB, { ok: true, ms: 100 })).toBe(64 * 1024 * KB);
    expect(nextChunkSize(CHUNK_UNIT * 3, { ok: false }) % CHUNK_UNIT).toBe(0);
  });
});
