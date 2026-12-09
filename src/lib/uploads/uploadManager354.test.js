// #354: the upload manager — nothing silently dropped, no duplicate
// messages, recovers from offline / drops / background / reloads.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { createUploadManager, STALL_MS, MAX_FAILS_WITHOUT_PROGRESS, MAX_CONCURRENT, backoffMs, rateAndEta } from "./uploadManager";
import { memoryUploadStore } from "./uploadStore";
import { uploadError } from "./resumableUpload";

// Settles every pending promise step (timers are fake; only back-off
// timers are advanced, by hand).
const flush = async (n = 40) => {
  for (let i = 0; i < n; i++) await Promise.resolve();
};
const file = (name = "clip.mp4", size = 1000, type = "video/mp4") => {
  const f = new File([new Uint8Array(size)], name, { type, lastModified: 42 });
  return f;
};

// A controllable upload: each call is an "attempt" the test resolves / fails.
function harness(over = {}) {
  const store = over.store || memoryUploadStore();
  const attempts = [];
  const sent = [];
  const env = { online: true, visible: true, t: 1_000_000 };
  const upload = vi.fn(
    (args) =>
      new Promise((resolve, reject) => {
        const a = { args, resolve, reject };
        args.signal.addEventListener("abort", () => reject(uploadError("aborted", "stopped")));
        attempts.push(a);
      })
  );
  const cancelRemote = vi.fn(async () => {});
  const onQuota = vi.fn();
  const m = createUploadManager({
    store,
    prepare: async (kind, clientId, f, { stamp }) => {
      if (f.name === "bad.mov") throw new Error("That video is 900MB — please keep it under 200MB.");
      return { blob: f, type: kind, label: "Video", name: f.name, path: `messageVideos/${clientId}/${stamp}_${f.name}`, metadata: { contentType: f.type } };
    },
    upload,
    cancelRemote,
    onQuota,
    quotaMessage: () => "Uploads aren't working on our side right now — it's not your phone.",
    now: () => env.t,
    isOnline: () => env.online,
    isVisible: () => env.visible,
    createObjectURL: () => "blob:preview",
    revokeObjectURL: () => {},
    ...over,
  });
  m.attach({ uid: "client-a", send: (...a) => sent.push(a) });
  return { m, store, attempts, sent, env, upload, cancelRemote, onQuota };
}

const status = (m, id) => m.get(id)?.status;

describe("upload manager (#354)", () => {
  beforeEach(() => vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] }));
  afterEach(() => vi.useRealTimers());

  it("shows the upload at once, uploads, sends ONE message with a fixed id, then clears the phone's copy", async () => {
    const h = harness();
    await flush();
    const id = h.m.enqueue({ kind: "video", clientId: "client-a", from: "client", file: file() });
    expect(status(h.m, id)).toBe("preparing");
    expect(h.m.previewUrl(id)).toBe("blob:preview"); // preview before upload
    await flush();
    expect(status(h.m, id)).toBe("uploading");
    expect(h.store.map.get(id).blob).toBeTruthy(); // kept on the phone while it goes
    h.attempts[0].args.onProgress(500, 1000, 0);
    expect(h.m.get(id).bytesSent).toBe(500);
    h.attempts[0].resolve({ url: "https://x/v.mp4" });
    await flush();
    expect(status(h.m, id)).toBe("done");
    expect(h.sent).toHaveLength(1);
    const [clientId, from, text, attachment, extra] = h.sent[0];
    expect([clientId, from, text]).toEqual(["client-a", "client", ""]);
    expect(attachment).toMatchObject({ url: "https://x/v.mp4", type: "video", name: "clip.mp4" });
    expect(extra.id).toBe(`up_${id}`);
    expect(typeof extra.date).toBe("number");
    expect(h.store.map.has(id)).toBe(false);
  });

  it("a double-picked / double-fired file is ONE upload and ONE message", async () => {
    const h = harness();
    await flush();
    const a = h.m.enqueue({ kind: "video", clientId: "client-a", from: "client", file: file() });
    const b = h.m.enqueue({ kind: "video", clientId: "client-a", from: "client", file: file() });
    expect(b).toBe(a);
    await flush();
    expect(h.upload).toHaveBeenCalledTimes(1);
    h.attempts[0].resolve({ url: "u" });
    await flush();
    expect(h.sent).toHaveLength(1);
  });

  it("no connection: waits (never fails), then carries on by itself when back online", async () => {
    const h = harness();
    await flush();
    h.env.online = false;
    const id = h.m.enqueue({ kind: "video", clientId: "client-a", from: "client", file: file() });
    await flush();
    expect(status(h.m, id)).toBe("waiting");
    expect(h.m.get(id).waitingFor).toBe("network");
    expect(h.upload).not.toHaveBeenCalled();
    h.env.online = true;
    h.m.onOnline();
    await flush();
    expect(status(h.m, id)).toBe("uploading");
    h.attempts[0].resolve({ url: "u" });
    await flush();
    expect(status(h.m, id)).toBe("done");
  });

  it("a dropped connection retries with back-off and keeps the session (resumes, not restarts)", async () => {
    const h = harness();
    await flush();
    const id = h.m.enqueue({ kind: "video", clientId: "client-a", from: "client", file: file() });
    await flush();
    h.attempts[0].args.onSession("https://upload/s1");
    h.attempts[0].args.onProgress(400, 1000, 0);
    h.attempts[0].reject(uploadError("network", "No connection."));
    await flush();
    expect(status(h.m, id)).toBe("waiting");
    expect(h.m.get(id).waitingFor).toBe("retry");
    vi.advanceTimersByTime(backoffMs(1));
    await flush();
    expect(h.attempts).toHaveLength(2);
    expect(h.attempts[1].args.session.uploadUrl).toBe("https://upload/s1");
    h.attempts[1].resolve({ url: "u" });
    await flush();
    expect(h.sent).toHaveLength(1);
  });

  it("only repeated failures with no progress at all end in 'failed' — the file is kept and Retry carries on", async () => {
    const h = harness();
    await flush();
    const id = h.m.enqueue({ kind: "video", clientId: "client-a", from: "client", file: file() });
    await flush();
    for (let i = 0; i < MAX_FAILS_WITHOUT_PROGRESS; i++) {
      h.attempts.at(-1).reject(uploadError("server", "503"));
      await flush();
      if (i < MAX_FAILS_WITHOUT_PROGRESS - 1) {
        expect(status(h.m, id)).toBe("waiting");
        vi.advanceTimersByTime(30000);
        await flush();
      }
    }
    expect(status(h.m, id)).toBe("failed");
    expect(h.m.get(id).error).toMatch(/Retry/);
    expect(h.store.map.get(id).blob).toBeTruthy();
    h.m.retry(id);
    await flush();
    h.attempts.at(-1).resolve({ url: "u" });
    await flush();
    expect(h.sent).toHaveLength(1);
  });

  it("pause stops the request; resume continues the same session", async () => {
    const h = harness();
    await flush();
    const id = h.m.enqueue({ kind: "video", clientId: "client-a", from: "client", file: file() });
    await flush();
    h.attempts[0].args.onSession("https://upload/s9");
    h.m.pause(id);
    await flush();
    expect(status(h.m, id)).toBe("paused");
    expect(h.attempts[0].args.signal.aborted).toBe(true);
    h.m.resume(id);
    await flush();
    expect(h.attempts[1].args.session.uploadUrl).toBe("https://upload/s9");
    h.attempts[1].resolve({ url: "u" });
    await flush();
    expect(status(h.m, id)).toBe("done");
  });

  it("cancel removes it everywhere and sends nothing", async () => {
    const h = harness();
    await flush();
    const id = h.m.enqueue({ kind: "video", clientId: "client-a", from: "client", file: file() });
    await flush();
    h.attempts[0].args.onSession("https://upload/s2");
    h.m.cancel(id);
    await flush();
    expect(h.m.get(id)).toBeNull();
    expect(h.store.map.has(id)).toBe(false);
    expect(h.cancelRemote).toHaveBeenCalled();
    expect(h.sent).toHaveLength(0);
  });

  it("several at once (#355): ONE video at a time at full speed, a photo goes alongside, the next video starts as soon as one is sent", async () => {
    const h = harness();
    await flush();
    const ids = [1, 2, 3].map((n) => h.m.enqueue({ kind: "video", clientId: "client-a", from: "client", file: file(`c${n}.mp4`) }));
    const photo = h.m.enqueue({ kind: "image", clientId: "client-a", from: "client", file: new File([new Uint8Array(50)], "p.jpg", { type: "image/jpeg" }) });
    await flush();
    expect(ids.map((id) => status(h.m, id))).toEqual(["uploading", "queued", "queued"]);
    expect(status(h.m, photo)).toBe("uploading");
    expect(MAX_CONCURRENT).toBe(2);
    h.attempts[0].resolve({ url: "u1" });
    await flush();
    expect(ids.map((id) => status(h.m, id))).toEqual(["done", "uploading", "queued"]);
  });

  it("#355: the upload starts without waiting for the phone copy of the file", async () => {
    let releaseWrite;
    const base = memoryUploadStore();
    const store = { ...base, put: (r) => (r.blob ? new Promise((res) => (releaseWrite = () => res(base.put(r)))) : base.put(r)) };
    const h = harness({ store });
    await flush();
    const id = h.m.enqueue({ kind: "video", clientId: "client-a", from: "client", file: file() });
    await flush();
    expect(status(h.m, id)).toBe("uploading"); // the phone write is still pending
    expect(releaseWrite).toBeTypeOf("function");
    h.attempts[0].resolve({ url: "u" });
    await flush();
    releaseWrite();
    await flush();
    // sent before its phone copy landed: never written back (no re-send at next sign-in)
    expect((await base.list("client-a")).length).toBe(0);
  });

  it("a closed app / reload: the next open restores the job from the phone and resumes its session", async () => {
    const store = memoryUploadStore();
    const h1 = harness({ store });
    await flush();
    const id = h1.m.enqueue({ kind: "video", clientId: "client-a", from: "client", file: file(), text: "", extra: { replyTo: { exerciseId: "e1" } } });
    await flush();
    h1.attempts[0].args.onSession("https://upload/s3");
    h1.attempts[0].args.onProgress(600, 1000, 0);
    // the app is killed here: a brand-new manager reads the phone's copy
    const h2 = harness({ store });
    await flush();
    expect(status(h2.m, id)).toBe("uploading");
    expect(h2.m.get(id).restored).toBe(true);
    expect(h2.attempts[0].args.session.uploadUrl).toBe("https://upload/s3");
    expect(h2.attempts[0].args.blob.size).toBe(1000);
    h2.attempts[0].resolve({ url: "u" });
    await flush();
    expect(h2.sent).toHaveLength(1);
    expect(h2.sent[0][4]).toMatchObject({ replyTo: { exerciseId: "e1" }, id: `up_${id}` });
    expect(store.map.size).toBe(0);
  });

  it("uploaded but the app closed before the message: the next open sends it once, without uploading again", async () => {
    const store = memoryUploadStore();
    await store.put({ id: "j1", uid: "client-a", kind: "video", clientId: "client-a", from: "client", text: "", status: "sending", createdAt: 5, messageDate: 99, attachment: { url: "u", type: "video", name: "clip.mp4" }, blob: new Blob(["x"]) });
    const h = harness({ store });
    await flush();
    expect(h.upload).not.toHaveBeenCalled();
    expect(h.sent).toHaveLength(1);
    expect(h.sent[0][4]).toEqual({ id: "up_j1", date: 99 });
  });

  it("another account's saved uploads are never restored", async () => {
    const store = memoryUploadStore();
    await store.put({ id: "j2", uid: "someone-else", kind: "video", clientId: "x", from: "client", status: "queued", createdAt: 1, blob: new Blob(["x"]) });
    const h = harness({ store });
    await flush();
    expect(h.m.getSnapshot()).toHaveLength(0);
  });

  it("time in the background never counts as a stall; a real stall on screen reconnects (not fails)", async () => {
    const h = harness();
    await flush();
    const id = h.m.enqueue({ kind: "video", clientId: "client-a", from: "client", file: file() });
    await flush();
    h.env.visible = false;
    h.env.t += 10 * 60 * 1000; // ten minutes in another app
    h.m.tick();
    h.env.visible = true;
    h.m.onVisible();
    h.m.tick();
    expect(h.attempts[0].args.signal.aborted).toBe(false);
    h.env.t += STALL_MS + 1;
    h.m.tick();
    expect(h.attempts[0].args.signal.aborted).toBe(true);
    await flush();
    expect(status(h.m, id)).toBe("waiting"); // retries, never "failed"
  });

  it("refusals that can't succeed fail with a clear message; quota tells the coach", async () => {
    const h = harness();
    await flush();
    const id = h.m.enqueue({ kind: "video", clientId: "client-a", from: "client", file: file() });
    await flush();
    h.attempts[0].reject(uploadError("quota", "402"));
    await flush();
    expect(status(h.m, id)).toBe("failed");
    expect(h.m.get(id).error).toMatch(/not your phone/);
    expect(h.onQuota).toHaveBeenCalled();
    const bad = h.m.enqueue({ kind: "video", clientId: "client-a", from: "client", file: file("bad.mov") });
    await flush();
    expect(h.m.get(bad)).toMatchObject({ status: "failed", permanent: true });
    expect(h.m.get(bad).error).toMatch(/under 200MB/);
  });

  it("sign-out stops uploads but keeps them on the phone; the same account's next sign-in resumes", async () => {
    const store = memoryUploadStore();
    const h = harness({ store });
    await flush();
    const id = h.m.enqueue({ kind: "video", clientId: "client-a", from: "client", file: file() });
    await flush();
    h.m.detach();
    expect(h.m.getSnapshot()).toHaveLength(0);
    expect(store.map.has(id)).toBe(true);
    h.m.attach({ uid: "client-a", send: () => {} });
    await flush();
    expect(status(h.m, id)).toBe("uploading");
  });

  it("speed and time left only once there's enough to measure", () => {
    expect(rateAndEta([{ t: 0, b: 0 }], 0, 100, 0)).toEqual({ speed: null, eta: null });
    expect(rateAndEta([{ t: 0, b: 0 }, { t: 2000, b: 2000 }], 2000, 12000, 2000)).toEqual({ speed: 1000, eta: 10 });
  });
});
