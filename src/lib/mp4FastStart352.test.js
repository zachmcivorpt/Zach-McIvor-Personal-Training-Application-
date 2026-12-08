// #352: a second video from the iPhone photo library turned the app white.
// iPhone clips have their index (moov) at the end; the page re-packaged the
// whole clip in memory to fix that (or re-encoded it), and the web view ran
// out of memory. Fast start now moves only the index, by reference, and an
// iOS clip isn't re-encoded again.
import { describe, expect, it, vi } from "vitest";
import * as mb from "mediabunny";
import { fastStartByReference, topLevelBoxes } from "./mp4FastStart";

// A real MP4 / MOV with its index at the END (as an iPhone exports it):
// 30 frames of distinct bytes, written by mediabunny without fast start.
async function realClip(Format = mb.Mp4OutputFormat, type = "video/mp4", name = "IMG_1.MOV") {
  const output = new mb.Output({ format: new Format({ fastStart: false }), target: new mb.BufferTarget() });
  const source = new mb.EncodedVideoPacketSource("vp9");
  output.addVideoTrack(source, { frameRate: 30 });
  await output.start();
  for (let i = 0; i < 30; i++) {
    const data = new Uint8Array(500 + i * 37).map((_, k) => (k * 31 + i * 7) & 255);
    await source.add(new mb.EncodedPacket(data, i % 10 === 0 ? "key" : "delta", i / 30, 1 / 30), i === 0 ? { decoderConfig: { codec: "vp09.00.10.08", codedWidth: 640, codedHeight: 360 } } : undefined);
  }
  await output.finalize();
  return new File([output.target.buffer], name, { type });
}

async function framesOf(file) {
  const input = new mb.Input({ source: new mb.BlobSource(file), formats: mb.ALL_FORMATS });
  const track = await input.getPrimaryVideoTrack();
  const sink = new mb.EncodedPacketSink(track);
  const frames = [];
  for await (const p of sink.packets()) frames.push({ t: p.timestamp, key: p.type, data: Array.from(p.data) });
  input.dispose?.();
  return frames;
}

describe("fast start by reference (#352)", () => {
  for (const [label, Format, type] of [
    ["MP4", mb.Mp4OutputFormat, "video/mp4"],
    ["MOV (iPhone)", mb.MovOutputFormat, "video/quicktime"],
  ]) {
    it(`${label}: index moved to the front, every frame's bytes unchanged`, async () => {
      const clip = await realClip(Format, type);
      const before = await topLevelBoxes(clip);
      expect(before.findIndex((b) => b.type === "moov")).toBeGreaterThan(before.findIndex((b) => b.type === "mdat"));

      const out = await fastStartByReference(clip);
      expect(out).not.toBeNull();
      expect(out.size).toBe(clip.size); // nothing added, nothing re-encoded
      expect(out.type).toBe("video/mp4");
      const after = await topLevelBoxes(out);
      expect(after.findIndex((b) => b.type === "moov")).toBeLessThan(after.findIndex((b) => b.type === "mdat"));

      const want = await framesOf(clip);
      const got = await framesOf(out);
      expect(got.length).toBe(30);
      expect(got).toEqual(want);
    });
  }

  it("never reads the video data — only box headers and the index", async () => {
    const clip = await realClip();
    const boxes = await topLevelBoxes(clip);
    const moov = boxes.find((b) => b.type === "moov");
    const real = Blob.prototype.arrayBuffer;
    let bytesRead = 0;
    const spy = vi.spyOn(Blob.prototype, "arrayBuffer").mockImplementation(function () {
      bytesRead += this.size;
      return real.call(this);
    });
    const out = await fastStartByReference(clip);
    spy.mockRestore();
    expect(out).not.toBeNull();
    // Only the index plus a 16-byte header per top-level box — never the
    // video data, which goes into the new File as references.
    expect(bytesRead).toBeLessThanOrEqual(moov.end - moov.start + boxes.length * 16);
    expect(bytesRead).toBeLessThan(clip.size / 2);
  });

  it("leaves a clip that already starts fast, a fragmented one, or a non-MP4 alone", async () => {
    const fast = new mb.Output({ format: new mb.Mp4OutputFormat({ fastStart: "in-memory" }), target: new mb.BufferTarget() });
    const src = new mb.EncodedVideoPacketSource("vp9");
    fast.addVideoTrack(src);
    await fast.start();
    await src.add(new mb.EncodedPacket(new Uint8Array(100), "key", 0, 1 / 30), { decoderConfig: { codec: "vp09.00.10.08", codedWidth: 64, codedHeight: 64 } });
    await fast.finalize();
    expect(await fastStartByReference(new File([fast.target.buffer], "a.mp4", { type: "video/mp4" }))).toBeNull();
    expect(await fastStartByReference(new File([new Uint8Array(64)], "a.webm", { type: "video/webm" }))).toBeNull();
    expect(await fastStartByReference(new File([new Uint8Array([0, 0, 0, 3, 1, 2, 3])], "bad.mp4", { type: "video/mp4" }))).toBeNull();
  });
});

describe("iOS clips are sent as iOS prepared them (#352)", () => {
  it("detects the iPhone app, iPhone/iPad Safari and iPadOS; not desktop or Android", async () => {
    const { iosPreparesVideos } = await import("./videoCompress");
    expect(iosPreparesVideos({ webkit: { messageHandlers: { apexTheme: {} } }, navigator: {} })).toBe(true);
    expect(iosPreparesVideos({ navigator: { userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15" } })).toBe(true);
    expect(iosPreparesVideos({ navigator: { userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15", maxTouchPoints: 5 } })).toBe(true);
    expect(iosPreparesVideos({ navigator: { userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15", maxTouchPoints: 0 } })).toBe(false);
    expect(iosPreparesVideos({ navigator: { userAgent: "Mozilla/5.0 (Linux; Android 14) Chrome/130" } })).toBe(false);
  });
});
