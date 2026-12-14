// #377: what a program still needs before it can go live — the same three
// rules the console always enforced, worked out from the program only.
import { describe, expect, it } from "vitest";
import { programReadiness, programStats } from "./programReadiness";
import { detailsPayload } from "./ProgramStudio";

const phases = [
  { id: "a", durationWeeks: 4, days: [{ id: "d1" }, { id: "d2" }] },
  { id: "b", durationWeeks: 2, days: [{ id: "d3" }] },
];
const cats = { c1: { id: "c1" }, old: { id: "old", archived: true } };

describe("programStats", () => {
  it("counts phases, weeks and workouts by hand", () => {
    expect(programStats(phases)).toEqual({ phases: 2, weeks: 6, workouts: 3, perWeek: 2 });
    expect(programStats([])).toEqual({ phases: 0, weeks: 0, workouts: 0, perWeek: 0 });
    expect(programStats(undefined).weeks).toBe(0);
  });
});

describe("programReadiness", () => {
  it("a paid program needs a workout, a price and a live category", () => {
    const r = programReadiness({ priceCents: 0, categoryIds: ["c1"] }, phases, cats);
    expect(r.canPublish).toBe(true); // A$0 is a price that was set
    expect(programReadiness({ categoryIds: ["c1"] }, phases, cats).firstMissing.id).toBe("price");
    expect(programReadiness({ priceCents: 100, categoryIds: ["old"] }, phases, cats).firstMissing.id).toBe("category");
    expect(programReadiness({ priceCents: 100, categoryIds: ["gone"] }, phases, cats).canPublish).toBe(false);
    expect(programReadiness({ priceCents: 100, categoryIds: ["c1"] }, [{ id: "x", days: [] }], cats).firstMissing.id).toBe("workout");
  });

  it("a recovery add-on needs only a workout", () => {
    expect(programReadiness({ kind: "recovery" }, phases, {}).canPublish).toBe(true);
    expect(programReadiness({ kind: "recovery" }, [], {}).firstMissing.step).toBe("structure");
  });

  it("description and artwork are counted but never block publishing", () => {
    const bare = programReadiness({ priceCents: 100, categoryIds: ["c1"] }, phases, cats);
    expect([bare.done, bare.total, bare.canPublish]).toEqual([3, 5, true]);
    const full = programReadiness({ priceCents: 100, categoryIds: ["c1"], description: " Strong ", artworkUrl: "x" }, phases, cats);
    expect(full.done).toBe(5);
  });
});

describe("detailsPayload", () => {
  const base = { name: "  Big Lifts ", kind: "program", level: "Beginner", priceAud: "49.99", description: " d ", categoryIds: ["c1"], audience: [], goals: [], style: "", environments: [] };
  it("saves the same fields as before: price in cents, trimmed name, no style as null", () => {
    const p = detailsPayload(base);
    expect(p.name).toBe("Big Lifts");
    expect(p.priceCents).toBe(4999);
    expect(p.style).toBe(null);
    expect(Object.keys(p).sort()).toEqual(["audience", "categoryIds", "description", "environments", "goals", "kind", "level", "name", "priceCents", "style"]);
  });
  it("a recovery add-on is always free; a negative or junk price is unset", () => {
    expect(detailsPayload({ ...base, kind: "recovery" }).priceCents).toBe(0);
    expect(detailsPayload({ ...base, priceAud: "-5" }).priceCents).toBe(null);
    expect(detailsPayload({ ...base, priceAud: "abc" }).priceCents).toBe(null);
  });
  it("an empty price stays unset (so it can't be published by accident)", () => {
    expect(detailsPayload({ ...base, priceAud: "" }).priceCents ?? null).toBe(null);
  });
});
