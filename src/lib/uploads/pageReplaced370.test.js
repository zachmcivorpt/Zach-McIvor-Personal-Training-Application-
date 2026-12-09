// #370 (owner 2026-12-09: "first upload worked perfectly and quick, then the
// second one after the photo library — blank screen"). The page stopped
// drawing after the library closed, and #369 forbade the app replacing it
// while a video was on its way: the blank page stayed for the whole upload.
// Now a fresh page picks every clip up again (the phone keeps each clip's
// last word and replays it on "resync"), so a blank page is always replaced.
import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { createUploadManager } from "./uploadManager";
import { memoryUploadStore } from "./uploadStore";
import { createNativeMediaReceiver } from "./nativeMedia";

const vc = fs.readFileSync(path.resolve(__dirname, "../../../ios/ApexCoach/ViewController.swift"), "utf8");
const mb = fs.readFileSync(path.resolve(__dirname, "../../../ios/ApexCoach/MediaBridge.swift"), "utf8");

const flush = async (n = 80) => {
  for (let i = 0; i < n; i++) await Promise.resolve();
};
const prepare = async (kind, clientId, f, { stamp }) => ({ blob: f, type: kind, label: "Video", name: f.name, path: `messageVideos/${clientId}/${stamp}_${f.name}`, metadata: { contentType: f.type } });
const win = () => {
  const posts = [];
  const timers = [];
  return { posts, timers, File, Blob, setTimeout: (fn) => timers.push(fn), webkit: { messageHandlers: { apexMedia: { postMessage: (b) => posts.push(b) } } } };
};
const manager = (store, extra = {}) => createUploadManager({ store, prepare, createObjectURL: () => null, revokeObjectURL: () => {}, ...extra });

describe("a fresh page picks the video up again (#370)", () => {
  it("replaced while the phone was still shrinking the clip: the new page shows it and sends it", async () => {
    const store = memoryUploadStore();
    const a = manager(store, { upload: () => new Promise(() => {}) });
    await a.attach({ uid: "client-a", send: () => {} });
    const w1 = win();
    const r1 = createNativeMediaReceiver(w1);
    r1.pick({ manager: a, clientId: "client-a", from: "client" });
    r1.event({ type: "picked", requestId: w1.posts[0].requestId, ids: ["nv1"] });
    await flush();
    // The page is replaced here. The phone finishes the clip while no page listens.
    const saved = await store.list("client-a");
    expect(saved).toHaveLength(1);
    expect(saved[0]).toMatchObject({ pending: true, nativeId: "nv1" });

    const w2 = win();
    const r2 = createNativeMediaReceiver(w2);
    const uploads = [];
    const sent = [];
    const b = manager(store, {
      upload: async ({ blob }) => {
        uploads.push(blob);
        return { url: "https://x/v.mp4" };
      },
      onRestored: () => r2.resync(b),
    });
    await b.attach({ uid: "client-a", send: (...x) => sent.push(x) });
    expect(b.getSnapshot().map((j) => j.status)).toEqual(["preparing"]);
    expect(w2.posts).toContainEqual({ action: "resync" });
    // The phone answers: it still has the clip, and it's ready.
    r2.event({ type: "known", ids: ["nv1"] });
    r2.event({ type: "ready", id: "nv1", name: "video-nv1.mp4", mime: "video/mp4", size: 1234 });
    await flush();
    expect(uploads).toHaveLength(1);
    expect(uploads[0]).toMatchObject({ nativeRef: true, nativeId: "nv1" });
    expect(sent).toHaveLength(1);
  });

  it("a clip the phone no longer has says so — never 'Preparing' for ever", async () => {
    const store = memoryUploadStore();
    const a = manager(store, { upload: () => new Promise(() => {}) });
    await a.attach({ uid: "client-a", send: () => {} });
    const w1 = win();
    const r1 = createNativeMediaReceiver(w1);
    r1.pick({ manager: a, clientId: "client-a", from: "client" });
    r1.event({ type: "picked", requestId: w1.posts[0].requestId, ids: ["nv1"] });
    await flush();
    const w2 = win();
    const r2 = createNativeMediaReceiver(w2);
    const b = manager(store, { upload: async () => ({ url: "x" }), onRestored: () => r2.resync(b) });
    await b.attach({ uid: "client-a", send: () => {} });
    r2.event({ type: "known", ids: [] });
    expect(b.getSnapshot()[0]).toMatchObject({ status: "failed", permanent: true });
  });

  it("an app build without resync: the restored clip fails after a wait", async () => {
    const store = memoryUploadStore();
    const a = manager(store, { upload: () => new Promise(() => {}) });
    await a.attach({ uid: "client-a", send: () => {} });
    const w1 = win();
    const r1 = createNativeMediaReceiver(w1);
    r1.pick({ manager: a, clientId: "client-a", from: "client" });
    r1.event({ type: "picked", requestId: w1.posts[0].requestId, ids: ["nv1"] });
    await flush();
    const w2 = win();
    const r2 = createNativeMediaReceiver(w2);
    const b = manager(store, { upload: async () => ({ url: "x" }), onRestored: () => r2.resync(b) });
    await b.attach({ uid: "client-a", send: () => {} });
    expect(w2.timers).toHaveLength(1);
    w2.timers[0]();
    expect(b.getSnapshot()[0].status).toBe("failed");
  });

  it("the phone keeps each clip's last word and replays it on resync; old page uploads stop", () => {
    expect(mb).toMatch(/action == "resync"/);
    const settle = mb.slice(mb.indexOf("private func settle("), mb.indexOf("private func resync()"));
    expect(settle).toMatch(/outcomes\[id\] = event/);
    const resync = mb.slice(mb.indexOf("private func resync()"), mb.indexOf("private func isCancelled("));
    expect(resync).toMatch(/"type": "known"/);
    expect(resync).toMatch(/replay\.forEach \{ send\(\$0\) \}/);
    expect(resync).toMatch(/oldTasks\.contains\(t\.taskIdentifier\)/);
    // ready / streamed / failed all go through settle.
    expect(mb).toMatch(/settle\(\["type": "ready"/);
    expect(mb).toMatch(/settle\(\["type": "failed"/);
    expect(mb).toMatch(/"type": "streamed"[\s\S]{0,200}\], file: file\)/);
  });

  it("a blank page in DARK mode (one flat black) is caught too, not only white", () => {
    const tick = vc.slice(vc.indexOf("private func whiteWatchTick()"), vc.indexOf("private func healWhiteScreen()"));
    expect(tick).toMatch(/isOneColour\(cg\)/);
    expect(tick).not.toMatch(/isWhite\(/);
    const heal = vc.slice(vc.indexOf("private func healWhiteScreen()"), vc.indexOf("private func replacePageUnlessUploading()"));
    expect(heal).not.toMatch(/isWhite\(/);
  });

  it("a page still blank under an upload is replaced after one more wake (never kept blank)", () => {
    const guard = vc.slice(vc.indexOf("private func replacePageUnlessUploading()"), vc.indexOf("static func isWhite"));
    expect(guard).toMatch(/wakeWebKit\(\)/);
    expect(guard).toMatch(/pageLooksBlank[\s\S]*self\.rebuildWebView\(\)/);
  });
});
