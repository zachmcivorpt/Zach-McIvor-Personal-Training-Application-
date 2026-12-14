// @vitest-environment node
//
// computePersonalBests (Train Solo's Strength Personal Bests). The coach's
// plateau detection (computePlateaus) went with the coach console (#375).
import { describe, expect, it } from "vitest";
import { computePersonalBests } from "./trainingStats";

describe("computePersonalBests alwaysShow", () => {
  it("defaults to the three big lifts; a caller can show more from day one", () => {
    expect(computePersonalBests([], {}).map((p) => p.name)).toEqual(["Bench Press", "Barbell Back Squat", "Deadlift"]);
    const extra = new Set(["Barbell Back Squat", "Deadlift", "Bench Press", "Pull-ups", "Dumbbell Shoulder Press", "Hip Thrust"]);
    expect(computePersonalBests([], {}, { alwaysShow: extra }).map((p) => p.name)).toEqual([
      "Bench Press",
      "Barbell Back Squat",
      "Deadlift",
      "Pull-ups",
      "Dumbbell Shoulder Press",
      "Hip Thrust",
    ]);
  });
});
