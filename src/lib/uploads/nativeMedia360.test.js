// #360: chat videos in the iPhone app are picked and shrunk natively
// (MediaBridge.swift) and handed to the page in pieces — never WebKit's file
// input (white page after the library closed; slow in-page preparation).
import { describe, it, expect, vi } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { createUploadManager } from "./uploadManager";
import { memoryUploadStore } from "./uploadStore";
import { nativeMediaAvailable, pickVideosNatively, createNativeMediaReceiver } from "./nativeMedia";

const flush = async (n = 40) => {
  for (let i = 0; i < n; i++) await Promise.resolve();
};

function fakeWin() {
  const posts = [];
  return {
    posts,
    atob: (s) => Buffer.from(s, "base64").toString("binary"),
    File,
    webkit: { messageHandlers: { apexMedia: { postMessage: (b) => posts.push(b) } } },
  };
}

function manager() {
  const sent = [];
  const prepared = [];
  const uploads = [];
  const m = createUploadManager({
    store: memoryUploadStore(),
    prepare: async (kind, clientId, f, { stamp }) => {
      prepared.push(f);
      return { blob: f, type: kind, label: "Video", name: f.name, path: `messageVideos/${clientId}/${stamp}_${f.name}`, metadata: { contentType: f.type } };
    },
    upload: async ({ blob }) => {
      uploads.push(blob);
      return { url: "https://example.test/v.mp4" };
    },
    createObjectURL: () => "blob:x",
    revokeObjectURL: () => {},
  });
  m.attach({ uid: "client-a", send: (...a) => sent.push(a) });
  return { m, sent, prepared, uploads };
}

const b64 = (bytes) => Buffer.from(bytes).toString("base64");

describe("native video picking (#360)", () => {
  it("falls back to the file input when the app has no media bridge", () => {
    expect(nativeMediaAvailable({})).toBe(false);
    expect(pickVideosNatively({ manager: {}, clientId: "c", from: "client" }, {})).toBe(false);
    expect(nativeMediaAvailable(fakeWin())).toBe(true);
  });

  it("bubbles show at once with the thumbnail, then the phone's file is uploaded and sent once", async () => {
    const win = fakeWin();
    const { m, sent, prepared, uploads } = manager();
    const r = createNativeMediaReceiver(win);
    const picked = vi.fn();
    expect(r.pick({ manager: m, clientId: "client-a", from: "client", onPicked: picked })).toBe(true);
    expect(win.posts[0]).toMatchObject({ action: "pickVideos", limit: 5 });
    const requestId = win.posts[0].requestId;

    r.event({ type: "picked", requestId, ids: ["nv1", "nv2"] });
    expect(picked).toHaveBeenCalledTimes(1);
    const jobs = m.getSnapshot();
    expect(jobs).toHaveLength(2);
    expect(jobs.every((j) => j.status === "preparing" && j.kind === "video")).toBe(true);

    r.event({ type: "meta", id: "nv1", thumb: "data:image/jpeg;base64,AAAA", durationSec: 12.4 });
    r.event({ type: "progress", id: "nv1", fraction: 0.5 });
    const j1 = m.get(jobs[0].id);
    expect(j1.poster).toBe("data:image/jpeg;base64,AAAA");
    expect(j1.prepareProgress).toBeCloseTo(0.45);

    const bytes = Uint8Array.from({ length: 10 }, (_, i) => i + 1);
    expect(r.chunk("nv1", 0, 2, b64(bytes.slice(0, 6)), "video-nv1.mp4", "video/mp4", 10)).toBe(true);
    expect(m.get(jobs[0].id).status).toBe("preparing");
    expect(r.chunk("nv1", 1, 2, b64(bytes.slice(6)), "video-nv1.mp4", "video/mp4", 10)).toBe(true);
    await flush();
    expect(prepared).toHaveLength(1);
    expect(prepared[0].name).toBe("video-nv1.mp4");
    expect(prepared[0].type).toBe("video/mp4");
    expect(new Uint8Array(await prepared[0].arrayBuffer())).toEqual(bytes);
    expect(uploads).toHaveLength(1);
    expect(sent).toHaveLength(1);
    expect(sent[0][3].url).toBe("https://example.test/v.mp4");
    expect(sent[0][4].id).toBe(`up_${jobs[0].id}`);
    // The second clip is still being prepared by the phone, untouched.
    expect(m.get(jobs[1].id).status).toBe("preparing");
  });

  it("a cancelled bubble tells the phone to stop and refuses its pieces", () => {
    const win = fakeWin();
    const { m } = manager();
    const r = createNativeMediaReceiver(win);
    r.pick({ manager: m, clientId: "client-a", from: "client" });
    r.event({ type: "picked", requestId: win.posts[0].requestId, ids: ["nv1"] });
    m.cancel(m.getSnapshot()[0].id);
    r.event({ type: "progress", id: "nv1", fraction: 0.3 });
    expect(win.posts.at(-1)).toEqual({ action: "cancel", id: "nv1" });
    expect(r.chunk("nv1", 0, 1, b64([1, 2]), "v.mp4", "video/mp4", 2)).toBe(false);
  });

  it("a clip the phone couldn't prepare is shown as failed, never dropped silently", () => {
    const win = fakeWin();
    const { m } = manager();
    const r = createNativeMediaReceiver(win);
    r.pick({ manager: m, clientId: "client-a", from: "client" });
    r.event({ type: "picked", requestId: win.posts[0].requestId, ids: ["nv1"] });
    r.event({ type: "failed", id: "nv1", message: "That video couldn't be opened — please try again." });
    const j = m.getSnapshot()[0];
    expect(j.status).toBe("failed");
    expect(j.error).toMatch(/couldn't be opened/);
  });

  it("pieces out of order or a short file fail instead of sending a broken video", () => {
    const win = fakeWin();
    const { m } = manager();
    const r = createNativeMediaReceiver(win);
    r.pick({ manager: m, clientId: "client-a", from: "client" });
    r.event({ type: "picked", requestId: win.posts[0].requestId, ids: ["nv1", "nv2"] });
    expect(r.chunk("nv1", 1, 2, b64([1]), "v.mp4", "video/mp4", 2)).toBe(false);
    expect(r.chunk("nv2", 0, 1, b64([1]), "v.mp4", "video/mp4", 5)).toBe(false);
    expect(m.getSnapshot().map((j) => j.status)).toEqual(["failed", "failed"]);
  });

  it("a library answer for a page that didn't ask (reloaded) is cancelled on the phone", () => {
    const win = fakeWin();
    const r = createNativeMediaReceiver(win);
    r.event({ type: "picked", requestId: "old", ids: ["nv9"] });
    expect(win.posts).toEqual([{ action: "cancel", id: "nv9" }]);
  });
});

describe("iPhone app media bridge (#360)", () => {
  const ios = (f) => fs.readFileSync(path.resolve(__dirname, "../../../ios/ApexCoach", f), "utf8");
  it("picks with Apple's PHPicker and shrinks on the phone's video hardware, index at the front", () => {
    const swift = ios("MediaBridge.swift");
    expect(swift).toMatch(/PHPickerViewController\(configuration:/);
    expect(swift).toMatch(/config\.filter = \.videos/);
    expect(swift).toMatch(/preferredAssetRepresentationMode = \.current/);
    expect(swift).toMatch(/AVAssetExportPreset960x540/);
    expect(swift).toMatch(/shouldOptimizeForNetworkUse = true/);
    // Closed through ViewController so WebKit is woken (#353).
    expect(swift).toMatch(/presenter\.dismiss\(animated: true/);
    // Never a reload or a new web view from here (an upload may be running).
    expect(swift).not.toMatch(/\.reload\(|rebuildWebView|loadSite/);
  });
  it("ViewController registers, routes, and removes the apexMedia handler", () => {
    const vc = ios("ViewController.swift");
    expect(vc).toMatch(/add\(self, name: "apexMedia"\)/);
    expect(vc).toMatch(/message\.name == "apexMedia"[\s\S]{0,120}MediaBridge\.shared\.handle\(body\)/);
    expect(vc).toMatch(/removeScriptMessageHandler\(forName: "apexMedia"\)/);
    expect(vc).toMatch(/MediaBridge\.shared\.webView = wv/);
    expect(vc).toMatch(/MediaBridge\.shared\.presenter = self/);
  });
  it("client chat, coach chat and form checks use the native picker when the app has it", () => {
    const src = (f) => fs.readFileSync(path.resolve(__dirname, "../..", f), "utf8");
    const client = src("client/ClientApp.jsx");
    expect(client).toMatch(/onPickVideo=\{pickVideo\}\s*\n\s*videoLabel="Form check"/);
    expect((client.match(/pickVideosNatively\(/g) || []).length).toBeGreaterThanOrEqual(2);
    expect(src("coach/CoachMessages.jsx")).toMatch(/onPickVideo=\{pickVideo\}/);
  });
});
