// @vitest-environment jsdom
// #368: Instagram-style — the phone uploads a clip WHILE it's being shrunk.
// The page hands over the upload's start at pick time; the finished upload
// must be the job's own file (same path / metadata), sent as one message.
import { describe, it, expect, vi } from "vitest";
import fs from "node:fs";
import path from "node:path";

vi.mock("../firebase", () => ({
  storage: { app: { options: { storageBucket: "bkt", appId: "app-1" } } },
  auth: { currentUser: { getIdToken: async () => "tok" } },
}));
vi.mock("../storage", async () => {
  const real = await vi.importActual("../storage");
  return { ...real, reportStorageRefused: () => {} };
});

const flush = async (n = 120) => {
  for (let i = 0; i < n; i++) await Promise.resolve();
};

describe("upload while shrinking (#368)", () => {
  it("the stream starts at the exact path and metadata the job uses, and the streamed clip is sent without a second upload", async () => {
    const posts = [];
    window.webkit = { messageHandlers: { apexMedia: { postMessage: (b) => posts.push(b) } } };
    const { chatUploads } = await import("./chatUploads");
    const { pickVideosNatively } = await import("./nativeMedia");
    const sent = [];
    await chatUploads.attach({ uid: "client-a", send: (...a) => sent.push(a) });

    expect(pickVideosNatively({ manager: chatUploads, clientId: "client-a", from: "client" })).toBe(true);
    window.__apexNativeMedia.event({ type: "picked", requestId: posts.find((p) => p.action === "pickVideos").requestId, ids: ["nvabc"] });
    await flush();
    const stream = posts.find((p) => p.action === "stream");
    expect(stream).toBeTruthy();
    expect(stream.id).toBe("nvabc");
    expect(stream.path).toMatch(/^messageVideos\/client-a\/\d+-[\w-]{1,6}_video-nvabc\.mp4$/);
    expect(stream.startUrl).toBe(`https://firebasestorage.googleapis.com/v0/b/bkt/o?name=${encodeURIComponent(stream.path)}`);
    expect(stream.headers.Authorization).toBe("Firebase tok");
    expect(JSON.parse(stream.metadata)).toMatchObject({ name: stream.path, contentType: "video/mp4", cacheControl: "public, max-age=31536000, immutable" });

    window.__apexNativeMedia.event({
      type: "streamed",
      id: "nvabc",
      name: "video-nvabc.mp4",
      mime: "video/mp4",
      size: 12_000_000,
      path: stream.path,
      body: JSON.stringify({ name: stream.path, downloadTokens: "tok-9" }),
    });
    for (let i = 0; i < 20 && !sent.length; i++) await flush();
    expect(sent).toHaveLength(1);
    expect(sent[0][3].url).toBe(`https://firebasestorage.googleapis.com/v0/b/bkt/o/${encodeURIComponent(stream.path)}?alt=media&token=tok-9`);
    expect(sent[0][3].type).toBe("video");
    // No second upload was asked of the phone; its file is released.
    expect(posts.some((p) => p.action === "upload")).toBe(false);
    expect(posts.some((p) => p.action === "release" && p.id === "nvabc")).toBe(true);
    delete window.webkit;
  });

  it("the iPhone app writes fragmented MP4 piece by piece and uploads while encoding, falling back to the normal upload", () => {
    const swift = fs.readFileSync(path.resolve(__dirname, "../../../ios/ApexCoach/MediaBridge.swift"), "utf8");
    expect(swift).toMatch(/outputFileTypeProfile = \.mpeg4AppleHLS/);
    expect(swift).toMatch(/didOutputSegmentData/);
    expect(swift).toMatch(/"type": "streamed"/);
    expect(swift).toMatch(/self\.announceReady\(id: id, file: file\) \/\/ the normal upload instead/);
    expect(swift).toMatch(/"mehd"|0x6d; mehd\[5\] = 0x65/); // the clip's length written into the index
  });
});
