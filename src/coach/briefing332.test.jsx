// @vitest-environment jsdom
// #332 (owner): Overview's Briefing button — a Jarvis-style spoken rundown of
// the roster's recent activity and today. Figures worked out by hand from the
// fixture below; the real Overview renders it, reads it aloud from the tap,
// and every row opens the client's page.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { buildBriefing, awaitingReply } from "./briefing";

const TODAY = "2026-12-03"; // a Thursday
const at = (key, h, m = 0) => {
  const [y, mo, d] = key.split("-").map(Number);
  return new Date(y, mo - 1, d, h, m).getTime();
};
const NOW = at(TODAY, 9);
const food = (date) => ({ date, calories: 800, protein: 60, meals: { Breakfast: [{ id: "x", name: "Oats" }] } });

const alex = { id: "a", role: "client", status: "active", name: "Alex Hart" };
const bo = { id: "b", role: "client", status: "active", name: "Bo Lee", coachMessagesSeenAt: at(TODAY, 8) };
const cy = { id: "c", role: "client", status: "active", name: "Cy Moss" };

function fixture() {
  return {
    users: [{ id: "coach", role: "coach", name: "Zach McIvor" }, alex, bo, cy],
    challenges: [], errorLogs: [], exercises: [], mealPlans: {}, bodyMetrics: {}, clientContext: {}, clientNotes: {}, notifications: [], clientPhases: {},
    forms: [{ id: "f1", name: "Weekly check-in" }],
    formResponses: { c: [{ id: "r1", formId: "f1", date: at(TODAY, 7), read: false }, { id: "r0", formId: "f1", date: at("2026-11-26", 7), read: true }] },
    scheduledWorkouts: {
      // Mon 30 Nov done, Tue 1 Dec missed, today due
      a: [{ date: "2026-11-30", label: "Upper" }, { date: "2026-12-01", label: "Lower" }, { date: TODAY, label: "Push" }],
      // today done
      b: [{ date: TODAY, label: "Legs" }],
    },
    workoutLogs: {
      a: [{ id: "l1", date: at("2026-11-30", 18), dayLabel: "Upper", entries: [] }],
      b: [
        { id: "l3", date: at(TODAY, 7), dayLabel: "Legs", entries: [{ sets: [{ isPR: true }, { isPR: true }, {}] }] },
        { id: "l2", date: at("2026-12-02", 19), cardio: { activityLabel: "Run", durationMin: 30 }, entries: [] },
      ],
      c: [{ id: "old", date: at("2026-11-20", 7), dayLabel: "Full body", entries: [] }], // outside 24 h
    },
    nutritionLogs: { a: [food(TODAY)], b: [{ date: TODAY, water: 1, meals: { Breakfast: [] } }] }, // water alone isn't logged
    weighIns: { c: [{ date: at("2026-11-26", 7), weight: 82 }, { date: at(TODAY, 6), weight: 81.4 }] },
    messages: {
      a: [{ from: "coach", text: "Hi", date: at(TODAY, 5) }, { from: "client", text: "Can we swap Friday?", date: at(TODAY, 6) }],
      b: [{ from: "client", text: "Done!", date: at(TODAY, 7, 30) }], // before the coach last opened it
      c: [{ from: "coach", text: "Nice", date: at(TODAY, 6) }],
    },
  };
}

describe("buildBriefing (#332)", () => {
  it("adds up today, the last 24 hours, the inbox and the week — checked by hand", () => {
    const db = fixture();
    const b = buildBriefing({ clients: [alex, bo, cy], db, todayKey: TODAY, now: NOW, exercisesById: {}, attention: [], coachName: "Zach" });
    // Today: Alex's Push due, Bo's Legs done → 1/2, not-done first
    expect(b.today.sessions.map((s) => [s.client.id, s.done])).toEqual([["a", false], ["b", true]]);
    expect(b.today.sessionsDone).toBe(1);
    // Food: only Alex (Bo's water-only day doesn't count)
    expect(b.today.foodLogged.map((c) => c.id)).toEqual(["a"]);
    expect(b.today.foodNotLogged.map((c) => c.id)).toEqual(["b", "c"]);
    // Last 24 h (since 9am yesterday): Bo's Legs with 2 PBs, Bo's 7pm run, Cy's weigh-in −0.6
    expect(b.last24.workouts.map((w) => [w.client.id, w.prs])).toEqual([["b", 2]]);
    expect(b.last24.prs).toBe(2);
    expect(b.last24.cardio.map((c) => c.label)).toEqual(["Run"]);
    expect(b.last24.weighIns[0]).toMatchObject({ weight: 81.4, change: -0.6 });
    // Inbox: Alex's unanswered message; Bo's was before coachMessagesSeenAt; Cy's unread check-in
    expect(b.inbox.messages.map((m) => [m.client.id, m.text])).toEqual([["a", "Can we swap Friday?"]]);
    expect(b.inbox.checkins.map((c) => [c.client.id, c.name])).toEqual([["c", "Weekly check-in"]]);
    // Week (Mon 30 Nov–): Alex Mon done + Tue missed = 1/2 so far; Bo today done = 1/1 → 2/3
    expect(b.week).toMatchObject({ done: 2, soFar: 3 });
    expect(b.week.missed.map((m) => [m.client.id, m.label])).toEqual([["a", "Lower"]]);
    // Spoken
    const s = b.script.join(" ");
    expect(s).toMatch(/^Good morning, Zach\. Here's your briefing for Thursday,? 3 December\./);
    expect(s).toContain("You have 3 active clients.");
    expect(s).toContain("Today, 2 sessions are scheduled. 1 done so far.");
    expect(s).toContain("1 of 3 clients have logged food today.");
    expect(s).toContain("In the last 24 hours: 1 workout completed, 2 new personal bests, 1 cardio session and 1 weigh-in.");
    expect(s).toContain("Personal bests from Bo.");
    expect(s).toContain("You have 1 message waiting for a reply and 1 check-in to review.");
    expect(s).toContain("This week, 2 of 3 sessions due so far are done, with 1 missed session.");
    expect(s).toContain("Nothing needs your attention right now.");
  });

  it("a brand-new roster with nothing logged says so, never invents a figure", () => {
    const b = buildBriefing({ clients: [cy], db: { workoutLogs: {}, scheduledWorkouts: {}, nutritionLogs: {}, messages: {}, weighIns: {} }, todayKey: TODAY, now: NOW, exercisesById: {} });
    const s = b.script.join(" ");
    expect(s).toContain("No training sessions are scheduled today.");
    expect(s).toContain("The last 24 hours have been quiet");
    expect(s).toContain("Your inbox is clear.");
    expect(s).not.toMatch(/This week/);
    expect(b.week).toMatchObject({ done: 0, soFar: 0 });
  });

  it("names at most three attention items aloud", () => {
    const attention = ["Gone quiet", "Missed session", "Not tracking nutrition", "Bodyweight change"].map((title, i) => ({ id: String(i), client: alex, title }));
    const b = buildBriefing({ clients: [alex], db: fixture(), todayKey: TODAY, now: NOW, exercisesById: {}, attention });
    expect(b.script.join(" ")).toContain("Needs your attention: Alex, gone quiet; Alex, missed session; Alex, not tracking nutrition; and 1 more.");
  });

  it("uses the Overview's own awaiting-reply gate", () => {
    expect(awaitingReply(bo, [{ from: "client", date: at(TODAY, 7) }])).toBe(false);
    expect(awaitingReply(bo, [{ from: "client", date: at(TODAY, 8, 1) }])).toBe(true);
    expect(awaitingReply(alex, [{ from: "coach", date: 1 }])).toBe(false);
  });
});

// ---- the real Overview ----
let mockDb;
vi.mock("../lib/AppContext", () => ({
  useApp: () => ({ db: mockDb, currentUser: { id: "coach", role: "coach", name: "Zach McIvor" }, dbReady: true, usersReady: true, sendMessage: vi.fn(), markFormResponseRead: vi.fn(), updateUser: vi.fn(), broadcastWorkout: vi.fn(), phraseApexSuggestion: vi.fn(), dismissErrorLog: vi.fn() }),
}));
vi.mock("./CoachClientDetail", () => ({ WorkoutLogCard: () => null }));
vi.mock("./WorkoutEditor", () => ({ default: () => null }));

const spoken = [];
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  mockDb = fixture();
  spoken.length = 0;
  localStorage.clear();
  window.SpeechSynthesisUtterance = function (text) {
    this.text = text;
  };
  window.speechSynthesis = { speak: (u) => spoken.push(u.text), cancel: vi.fn(), getVoices: () => [] };
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("Overview Briefing button (#332)", () => {
  it("opens the briefing full screen, reads it aloud from the tap, and rows open the client", async () => {
    const { default: CoachDashboard } = await import("./CoachDashboard");
    const onOpenClient = vi.fn();
    render(<CoachDashboard onNavigate={vi.fn()} onOpenClient={onOpenClient} showToast={vi.fn()} />);
    expect(screen.queryByTestId("coach-briefing")).toBeNull();
    fireEvent.click(screen.getByTestId("briefing-button"));
    const page = screen.getByTestId("coach-briefing");
    expect(page.parentElement).toBe(document.body); // portalled over the console bars
    expect(spoken[0]).toMatch(/^Good morning, Zach\./);
    expect(spoken).toContain("You have 3 active clients.");
    // Figures: 1/2 sessions, 1/3 food, 2 in the inbox
    expect(within(screen.getByTestId("briefing-figures")).getByText("1/2")).toBeTruthy();
    expect(within(screen.getByTestId("briefing-figures")).getByText("1/3")).toBeTruthy();
    expect(within(screen.getByTestId("briefing-figures")).getByText("2")).toBeTruthy();
    // Stop turns the voice off and is remembered
    fireEvent.click(screen.getByTestId("briefing-voice"));
    expect(window.speechSynthesis.cancel).toHaveBeenCalled();
    expect(localStorage.getItem("apexBriefingVoice")).toBe("off");
    // A check-in row opens the client's Check-ins tab and closes the briefing
    fireEvent.click(within(screen.getByTestId("briefing-inbox")).getByText("Cy Moss"));
    expect(onOpenClient).toHaveBeenCalledWith("c", { tab: "checkins" });
    expect(screen.queryByTestId("coach-briefing")).toBeNull();
    // Voice off is remembered: reopening stays quiet
    spoken.length = 0;
    fireEvent.click(screen.getByTestId("briefing-button"));
    expect(screen.getByTestId("coach-briefing")).toBeTruthy();
    expect(spoken).toEqual([]);
    fireEvent.click(screen.getByLabelText("Close briefing"));
    expect(screen.queryByTestId("coach-briefing")).toBeNull();
  });
});

describe("briefing voice (#332)", () => {
  it("prefers an Enhanced / Premium English voice, then Australian, then British", async () => {
    const { pickVoice } = await import("./briefingVoice");
    const v = (name, lang) => ({ name, lang });
    expect(pickVoice([v("Samantha", "en-US"), v("Karen", "en-AU"), v("Daniel", "en-GB")]).name).toBe("Karen");
    expect(pickVoice([v("Karen", "en-AU"), v("Daniel (Enhanced)", "en-GB")]).name).toBe("Daniel (Enhanced)");
    expect(pickVoice([v("Lee (Premium)", "en-AU"), v("Karen (Enhanced)", "en-AU")]).name).toBe("Lee (Premium)");
    expect(pickVoice([v("Thomas", "fr-FR")])).toBeNull();
  });
});
