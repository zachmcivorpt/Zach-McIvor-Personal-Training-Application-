// #329 (weekly audit 2026-11-29): "days apart" between two progress photos
// counts calendar days, never a rounded time gap.
import { describe, expect, it } from "vitest";
import { comparisonFigures } from "./progressPhotos";

const at = (m, d, h) => ({ date: new Date(2026, m - 1, d, h).getTime() });

describe("progress photo days apart (#329)", () => {
  it("9pm one day → 8am the next is 1 day, not 0", () => {
    expect(comparisonFigures(at(9, 1, 21), at(9, 2, 8), () => null).days).toBe(1);
  });
  it("evening → morning over 12 weeks is 84 days, not 83", () => {
    expect(comparisonFigures(at(9, 1, 21), at(11, 24, 8), () => null).days).toBe(84);
  });
  it("same day is 0 and order doesn't matter", () => {
    expect(comparisonFigures(at(9, 1, 7), at(9, 1, 22), () => null).days).toBe(0);
    expect(comparisonFigures(at(11, 24, 8), at(9, 1, 21), () => null).days).toBe(84);
  });
});
