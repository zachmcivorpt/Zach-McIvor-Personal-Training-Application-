// @vitest-environment jsdom
// #338 (owner): on iPad and up Coach's notes run the full width of the page
// right under the four tiles; on phones they stay under Today (#227).
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";

const now = Date.now();
const users = [
  { id: "coach", role: "coach", name: "Zachary McIvor", coachNotes: "Weekly body stats" },
  ...["Rusuri Abey", "Jess Taylor"].map((n, i) => ({ id: "c" + i, role: "client", status: "active", name: n, createdAt: now - 40 * 86400000 })),
];
vi.mock("../lib/AppContext", () => ({
  useApp: () => ({
    db: { users, challenges: [], clientPhases: {}, errorLogs: [], exercises: [], formResponses: {}, forms: [], mealPlans: {}, messages: {}, nutritionLogs: {}, scheduledWorkouts: {}, weighIns: {}, workoutLogs: {}, bodyMetrics: {}, clientContext: {}, clientNotes: {}, notifications: [] },
    currentUser: users[0],
    sendMessage: vi.fn(),
    markFormResponseRead: vi.fn(),
    updateUser: vi.fn(),
    broadcastWorkout: vi.fn(),
    phraseApexSuggestion: vi.fn(),
    dismissErrorLog: vi.fn(),
  }),
}));
vi.mock("./CoachClientDetail", () => ({ WorkoutLogCard: () => null }));
vi.mock("./WorkoutEditor", () => ({ default: () => null }));

function setWidth(wide) {
  window.matchMedia = (q) => ({ matches: q.includes("min-width: 768px") ? wide : false, addEventListener: () => {}, removeEventListener: () => {} });
}
afterEach(() => cleanup());

describe("Coach's notes placement (#338)", () => {
  it("iPad and up: full width straight after the tiles, before Today", async () => {
    setWidth(true);
    const { default: CoachDashboard } = await import("./CoachDashboard");
    render(<CoachDashboard onNavigate={vi.fn()} onOpenClient={vi.fn()} showToast={vi.fn()} />);
    const notes = screen.getByTestId("coach-notes");
    const tiles = screen.getByTestId("hud-telemetry");
    const today = document.getElementById("hud-ops");
    expect(tiles.compareDocumentPosition(notes) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(notes.compareDocumentPosition(today) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getAllByTestId("coach-notes")).toHaveLength(1);
  });
  it("phones: under Today, as before", async () => {
    setWidth(false);
    const { default: CoachDashboard } = await import("./CoachDashboard");
    render(<CoachDashboard onNavigate={vi.fn()} onOpenClient={vi.fn()} showToast={vi.fn()} />);
    const notes = screen.getByTestId("coach-notes");
    const today = document.getElementById("hud-ops");
    expect(today.compareDocumentPosition(notes) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});
