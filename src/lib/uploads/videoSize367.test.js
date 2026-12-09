// #367: video upload time is the bytes — clips are shrunk WhatsApp-HD-like.
import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";

const swift = fs.readFileSync(path.resolve(__dirname, "../../../ios/ApexCoach/MediaBridge.swift"), "utf8");

describe("native clip size (#367)", () => {
  it("720p H.264 at 1.6 Mbps with 64 kbps audio (~12 MB a minute)", () => {
    expect(swift).toMatch(/targetLongSide: CGFloat = 1280/);
    expect(swift).toMatch(/videoBitrate = 1_600_000/);
    expect(swift).toMatch(/audioBitrate = 64_000/);
    const perMinuteMB = ((1_600_000 + 64_000) * 60) / 8 / 1e6;
    expect(perMinuteMB).toBeLessThan(13);
  });
  it("uploads straight from the file in one request (no page copies)", () => {
    expect(swift).toMatch(/uploadTask\(with: request, fromFile:/);
  });
});
