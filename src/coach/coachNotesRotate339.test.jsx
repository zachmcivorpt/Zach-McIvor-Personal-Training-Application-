// @vitest-environment jsdom
// #339 (weekly audit 2026-12-06): Coach's notes move between the phone spot
// (under Today) and the iPad spot (under the tiles, #338). Crossing 768px —
// e.g. turning an iPhone sideways — while typing must keep the unsaved text.
import { act } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

const updateUser = vi.fn(async () => {});
const users = [{ id: "coach", role: "coach", name: "Zachary McIvor", coachNotes: "Weekly body stats" }];
vi.mock("../lib/AppContext", () => ({
  useApp: () => ({
    db: { users, challenges: [], clientPhases: {}, errorLogs: [], exercises: [], formResponses: {}, forms: [], mealPlans: {}, messages: {}, nutritionLogs: {}, scheduledWorkouts: {}, weighIns: {}, workoutLogs: {}, bodyMetrics: {}, clientContext: {}, clientNotes: {}, notifications: [] },
    currentUser: users[0],
    sendMessage: vi.fn(),
    markFormResponseRead: vi.fn(),
    updateUser,
    broadcastWorkout: vi.fn(),
    phraseApexSuggestion: vi.fn(),
    dismissErrorLog: vi.fn(),
  }),
}));
vi.mock("./CoachClientDetail", () => ({ WorkoutLogCard: () => null }));
vi.mock("./WorkoutEditor", () => ({ default: () => null }));

let wide = false;
const listeners = new Set();
window.matchMedia = (q) => ({
  get matches() {
    return q.includes("min-width: 768px") ? wide : false;
  },
  addEventListener: (_e, fn) => listeners.add(fn),
  removeEventListener: (_e, fn) => listeners.delete(fn),
});
afterEach(() => cleanup());

describe("Coach's notes survive a rotation (#339)", () => {
  it("unsaved text stays when the box moves from the phone spot to the iPad spot and back", async () => {
    const { default: CoachDashboard } = await import("./CoachDashboard");
    render(<CoachDashboard onNavigate={vi.fn()} onOpenClient={vi.fn()} showToast={vi.fn()} />);
    fireEvent.change(screen.getByDisplayValue("Weekly body stats"), { target: { value: "Weekly body stats + call Sam" } });
    act(() => {
      wide = true;
      listeners.forEach((fn) => fn());
    });
    expect(screen.getByDisplayValue("Weekly body stats + call Sam")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Save" }).disabled).toBe(false);
    act(() => {
      wide = false;
      listeners.forEach((fn) => fn());
    });
    expect(screen.getByDisplayValue("Weekly body stats + call Sam")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(updateUser).toHaveBeenCalledWith("coach", { coachNotes: "Weekly body stats + call Sam" });
  });
});
