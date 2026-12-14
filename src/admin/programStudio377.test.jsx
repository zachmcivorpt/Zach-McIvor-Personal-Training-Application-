// @vitest-environment jsdom
//
// #377 the admin program studio: a program opens on its Structure step,
// every phase is listed on a timeline and can be opened, duplicated (with
// fresh ids — day ids key members' logs) and reordered; publishing follows
// the same rules as before (a workout, a price, a category), and jumps to
// the step that's missing something instead of a dead end.
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";

vi.setConfig({ testTimeout: 20000 });

const updateSoloProgram = vi.fn(() => Promise.resolve());
const createSoloProgram = vi.fn(() => Promise.resolve("new1"));
const phases = [
  { id: "ph1", name: "Foundation", durationWeeks: 4, days: [{ id: "d1", label: "Upper A", exercises: [] }] },
  {
    id: "ph2",
    name: "Build",
    durationWeeks: 3,
    days: [
      { id: "d2", label: "Lower B", exercises: [] },
      { id: "d3", label: "Full", exercises: [] },
    ],
  },
];
const state = vi.hoisted(() => ({ program: null }));
vi.mock("../lib/AppContext", () => ({
  programPhases: (content) => content?.phases || [],
}));
vi.mock("./AdminContext", () => ({
  computeWeekOnePreview: () => ({ sessionsPerWeek: 0 }),
  useAdmin: () => ({
    db: {
      exercises: [],
      soloProgramCategories: [{ id: "c1", name: "Strength", order: 0 }],
      soloPrograms: [state.program],
      soloProgramContent: [{ id: "p1", phases }],
      soloBranding: {},
    },
    createSoloProgram,
    updateSoloProgram,
    deleteSoloProgram: vi.fn(),
    createExercise: vi.fn(),
  }),
}));
vi.mock("../lib/storage", () => ({ uploadSoloProgramArtwork: vi.fn() }));

beforeEach(() => {
  updateSoloProgram.mockClear();
  createSoloProgram.mockClear();
  state.program = { id: "p1", name: "Test Program", status: "draft", level: "Beginner", categoryIds: [], weekOnePreview: { sessionsPerWeek: 1 } };
});
afterEach(cleanup);

const toasts = [];
async function openProgram() {
  const { default: ProgramsPage } = await import("./ProgramStudio");
  render(<ProgramsPage showToast={(m) => toasts.push(m)} />);
  fireEvent.click(screen.getByRole("button", { name: "Open Test Program" }));
}

describe("program grid (#377)", () => {
  it("shows each program as a card with its weeks, workouts and what it still needs", async () => {
    const { default: ProgramsPage } = await import("./ProgramStudio");
    render(<ProgramsPage showToast={() => {}} />);
    const card = screen.getByRole("button", { name: "Open Test Program" });
    expect(within(card).getByText("Draft")).toBeTruthy();
    expect(card.textContent).toContain("7 wks");
    expect(card.textContent).toContain("3 workouts");
    expect(within(card).getByText("Set a price in Details")).toBeTruthy();
  });

  it("search finds programs by name, and says so when nothing matches", async () => {
    const { default: ProgramsPage } = await import("./ProgramStudio");
    render(<ProgramsPage showToast={() => {}} />);
    fireEvent.change(screen.getByLabelText("Search programs"), { target: { value: "zzz" } });
    expect(screen.queryByRole("button", { name: "Open Test Program" })).toBeNull();
    fireEvent.change(screen.getByLabelText("Search programs"), { target: { value: "test" } });
    expect(screen.getByRole("button", { name: "Open Test Program" })).toBeTruthy();
  });
});

describe("program studio structure (#377)", () => {
  it("opens on Structure with every phase on the timeline and the first one open", async () => {
    await openProgram();
    expect(screen.getByRole("button", { name: /Structure/, current: "step" })).toBeTruthy();
    const timeline = screen.getByLabelText("Phases timeline");
    expect(within(timeline).getByText("Foundation")).toBeTruthy();
    expect(within(timeline).getByText("Build")).toBeTruthy();
    expect(screen.getByText("Upper A")).toBeTruthy();
    expect(screen.getByText("3 wks · 2 workouts")).toBeTruthy();
  });

  it("opening another phase shows that phase's workouts", async () => {
    await openProgram();
    fireEvent.click(screen.getByRole("button", { name: "Open Build" }));
    expect(screen.getByText("Lower B")).toBeTruthy();
    expect(screen.queryByText("Upper A")).toBeNull();
  });

  it("duplicates a phase right after itself with fresh phase and workout ids", async () => {
    await openProgram();
    fireEvent.click(screen.getByRole("button", { name: "Foundation actions" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Duplicate" }));
    const saved = updateSoloProgram.mock.calls[0][1].phases;
    expect(saved.map((p) => p.name)).toEqual(["Foundation", "Foundation (copy)", "Build"]);
    expect(saved[1].id).not.toBe("ph1");
    expect(saved[1].days[0].label).toBe("Upper A");
    expect(saved[1].days[0].id).not.toBe("d1");
  });

  it("moves a phase up", async () => {
    await openProgram();
    fireEvent.click(screen.getByRole("button", { name: "Build actions" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Move up" }));
    expect(updateSoloProgram.mock.calls[0][1].phases.map((p) => p.id)).toEqual(["ph2", "ph1"]);
  });

  it("duplicates a workout with a fresh id, right after the original", async () => {
    await openProgram();
    fireEvent.click(screen.getByRole("button", { name: "Upper A actions" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Duplicate" }));
    const days = updateSoloProgram.mock.calls[0][1].phases[0].days;
    expect(days.map((d) => d.label)).toEqual(["Upper A", "Upper A (copy)"]);
    expect(days[1].id).not.toBe("d1");
  });

  it("deleting a phase asks first and only then saves", async () => {
    await openProgram();
    fireEvent.click(screen.getByRole("button", { name: "Build actions" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Delete phase" }));
    expect(updateSoloProgram).not.toHaveBeenCalled();
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Delete phase" }));
    expect(updateSoloProgram.mock.calls[0][1].phases.map((p) => p.id)).toEqual(["ph1"]);
  });
});

describe("publishing (#377 — same rules as before)", () => {
  it("a draft with no price is not published: it jumps to Details instead", async () => {
    await openProgram();
    fireEvent.click(screen.getByRole("button", { name: "Publish" }));
    expect(updateSoloProgram).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: /Details/, current: "step" })).toBeTruthy();
  });

  it("a draft with a workout, price and category publishes", async () => {
    state.program = { ...state.program, priceCents: 4999, categoryIds: ["c1"] };
    await openProgram();
    fireEvent.click(screen.getByRole("button", { name: "Publish" }));
    expect(updateSoloProgram).toHaveBeenCalledWith("p1", { status: "published" });
  });
});
