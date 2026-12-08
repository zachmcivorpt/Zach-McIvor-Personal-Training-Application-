// @vitest-environment jsdom
// #354: storage.js uploads (coach video feedback, design images) —
// (1) time the app spends in the background never counts as a stall (iOS
//     freezes timers; the first tick back cancelled a healthy upload);
// (2) a feedback video upload resumes across a reload from the session
//     kept on the phone, instead of starting again from 0.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { createFakeStorage } from "./uploads/fakeStorageServer";

const KB = 1024;
const task = vi.hoisted(() => ({ cancel: null, onErr: null }));

describe("background is never a stall (#354)", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
    Object.defineProperty(document, "hidden", { configurable: true, value: false });
  });

  it("an upload left running while the app was in another app for 10 minutes is not cancelled on return", async () => {
    vi.doMock("./firebase", () => ({ storage: {}, auth: {}, db: {} }));
    vi.doMock("./image", () => ({ compressImageFile: async (f) => f }));
    vi.doMock("firebase/storage", () => ({
      ref: (_s, path) => ({ path }),
      getDownloadURL: async () => "https://x/i.jpg",
      deleteObject: async () => {},
      uploadBytesResumable: () => {
        task.cancel = vi.fn(() => task.onErr?.({ code: "storage/canceled" }));
        return {
          cancel: task.cancel,
          on(_e, _p, err) {
            task.onErr = err;
          },
          snapshot: {},
        };
      },
    }));
    const { uploadDesignImage } = await import("./storage");
    const p = uploadDesignImage("logo", new File(["x"], "logo.png", { type: "image/png" }));
    p.catch(() => {});
    Object.defineProperty(document, "hidden", { configurable: true, value: true });
    await vi.advanceTimersByTimeAsync(10 * 60 * 1000); // in another app
    Object.defineProperty(document, "hidden", { configurable: true, value: false });
    document.dispatchEvent(new Event("visibilitychange"));
    await vi.advanceTimersByTimeAsync(4000);
    expect(task.cancel).not.toHaveBeenCalled();
    // a real stall on screen is still caught
    await vi.advanceTimersByTimeAsync(46000);
    expect(task.cancel).toHaveBeenCalled();
    await expect(p).rejects.toThrow(/timed out/);
  });
});

describe("coach video feedback upload resumes across a reload (#354)", () => {
  beforeEach(() => {
    vi.resetModules();
    localStorage.clear();
  });

  it("a dropped Publish carries on from what the server has", async () => {
    const fake = createFakeStorage();
    vi.stubGlobal("XMLHttpRequest", fake.FakeXHR);
    vi.doMock("./firebase", () => ({
      storage: { app: { options: { storageBucket: "bkt", appId: "app" } } },
      auth: { currentUser: { getIdToken: async () => "tok" } },
      db: {},
    }));
    vi.doMock("firebase/storage", () => ({ ref: () => ({}), getDownloadURL: async () => "x", deleteObject: async () => {}, uploadBytesResumable: () => ({}) }));
    const { resumableUploadToPath } = await import("./storage");
    const data = new Uint8Array(3 * 1024 * KB).map((_, i) => i % 251);
    const file = new File([data], "vf.mp4", { type: "video/mp4" });
    const path = "coachVideoFeedback/client-a/vf1_v1.mp4";
    // the phone drops every attempt part-way, then the coach gives up (reload)
    for (let i = 0; i < 3; i++) fake.server.plan.push({ on: "upload", kind: "network", partial: 0.5 });
    await expect(resumableUploadToPath(path, file, "Video", null, { contentType: "video/mp4" }, { maxFailsWithoutProgress: 1, sleep: async () => {} })).rejects.toThrow(
      /carry on from where it stopped/
    );
    const saved = JSON.parse(localStorage.getItem(`apexResumable:${path}`));
    expect(saved.uploadUrl).toMatch(/session\/1$/);
    const had = fake.server.sessions.get(saved.uploadUrl).received;
    expect(had).toBeGreaterThan(0);
    // reopened: Publish again
    vi.resetModules();
    const again = await import("./storage");
    fake.server.log.length = 0;
    const out = await again.resumableUploadToPath(path, file, "Video", null, { contentType: "video/mp4" }, { sleep: async () => {} });
    expect(out.url).toContain("token=tok-1");
    expect(fake.server.log[0].cmd).toBe("query");
    expect(Number(fake.server.log[1].offset)).toBe(had); // not 0
    expect(fake.server.log.some((l) => l.cmd === "start")).toBe(false);
    expect(localStorage.getItem(`apexResumable:${path}`)).toBeNull();
    const got = fake.assembled(saved.uploadUrl);
    expect(got.length).toBe(data.length);
    expect(Buffer.compare(Buffer.from(got), Buffer.from(data))).toBe(0);
    vi.unstubAllGlobals();
  });
});
