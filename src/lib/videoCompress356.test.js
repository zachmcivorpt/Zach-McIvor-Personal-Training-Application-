// #356: a clip already near the target bitrate is sent as it is — never
// re-encoded end to end only for the result to be thrown away.
import { describe, expect, it } from "vitest";
import { worthCompressing } from "./videoCompress";

describe("worthCompressing (#356)", () => {
  it("skips clips at or near 2 Mbps, compresses heavy phone clips, tries when the length is unknown", () => {
    const MB = 1024 * 1024;
    expect(worthCompressing(15 * MB, 60)).toBe(false); // ~2.1 Mbps
    expect(worthCompressing(100 * MB, 60)).toBe(true); // ~14 Mbps phone clip
    expect(worthCompressing(30 * MB, 0)).toBe(true);
    expect(worthCompressing(30 * MB, NaN)).toBe(true);
  });
});
