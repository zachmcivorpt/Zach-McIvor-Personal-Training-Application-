// @vitest-environment jsdom
//
// #377: the admin Overview counts everything from the console's own data
// (programs, their content, the exercise library) — checked by hand here.
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

vi.mock("../lib/AppContext", () => ({ programPhases: (content) => content?.phases || [] }));
vi.mock("./AdminContext", () => ({
  useAdmin: () => ({
    db: {
      exercises: [{ id: "e1" }, { id: "e2" }, { id: "e3" }],
      soloProgramCategories: [{ id: "c1", name: "Strength", order: 0 }],
      soloPrograms: [
        { id: "p1", name: "Live One", status: "published", categoryIds: ["c1"], priceCents: 100 },
        { id: "p2", name: "Half Built", status: "draft", categoryIds: [] },
      ],
      soloProgramContent: [
        { id: "p1", phases: [{ id: "a", durationWeeks: 4, days: [{ id: "1" }, { id: "2" }] }] },
        { id: "p2", phases: [{ id: "b", durationWeeks: 2, days: [{ id: "3" }] }] },
      ],
      soloMonetisation: { live: false },
    },
  }),
}));
afterEach(cleanup);

function figure(label) {
  return screen.getByText(label).previousElementSibling.textContent;
}

describe("admin Overview (#377)", () => {
  it("counts live programs, drafts, workouts and exercises", async () => {
    const { default: AdminOverview } = await import("./AdminOverview");
    render(<AdminOverview onOpenProgram={() => {}} onNewProgram={() => {}} onGoto={() => {}} now={new Date(2026, 11, 14, 9)} />);
    expect(figure("Live programs")).toBe("1");
    expect(figure("Drafts")).toBe("1");
    expect(figure("Workouts built")).toBe("3");
    expect(figure("Exercises")).toBe("3");
    expect(screen.getByText("Good morning.")).toBeTruthy();
  });

  it("a draft opens straight in the studio; New program starts one", async () => {
    const { default: AdminOverview } = await import("./AdminOverview");
    const onOpenProgram = vi.fn();
    const onNewProgram = vi.fn();
    render(<AdminOverview onOpenProgram={onOpenProgram} onNewProgram={onNewProgram} onGoto={() => {}} />);
    fireEvent.click(screen.getByText("Half Built"));
    expect(onOpenProgram).toHaveBeenCalledWith("p2");
    fireEvent.click(screen.getByRole("button", { name: "New program" }));
    expect(onNewProgram).toHaveBeenCalled();
  });
});
