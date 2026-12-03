// @vitest-environment jsdom
// #332 (owner): Overview's Briefing button — a Jarvis-style spoken rundown of
// the roster's recent activity and today. Figures worked out by hand from the
// fixture below; the real Overview renders it, reads it aloud from the tap,
// and every row opens the client's page.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { buildBriefing, awaitingReply, spokenNames, joinNames } from "./briefing";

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
    // Spoken (#332 owner: names and what each needs, never headcounts)
    expect(b.script).toEqual([
      "Hey King, here's your overview for today.",
      "Bo has completed Legs.",
      "Alex is yet to complete Push.",
      "Alex messaged you and is waiting on a reply.",
      "Cy sent in a check-in to review.",
      "Bo set 2 new personal bests in Legs.",
      "Cy weighed in at 81.4 kilos, down 0.6.",
      "That's everything.",
    ]);
    expect(b.script.join(" ")).not.toMatch(/active client|of \d+ clients/);
  });

  it("a quiet day says so, never invents a figure", () => {
    const b = buildBriefing({ clients: [cy], db: { workoutLogs: {}, scheduledWorkouts: {}, nutritionLogs: {}, messages: {}, weighIns: {} }, todayKey: TODAY, now: NOW, exercisesById: {} });
    expect(b.script).toEqual(["Hey King, here's your overview for today.", "No sessions are scheduled today.", "All quiet. Nothing needs you right now."]);
    expect(b.week).toMatchObject({ done: 0, soFar: 0 });
  });

  it("groups names, and says who's worth a check-in from the alert's own figures", () => {
    const kate = { id: "k", name: "Kate Moss" };
    const john = { id: "j", name: "John Smith" };
    const geoff = { id: "g", name: "Geoff Ray" };
    const db = { workoutLogs: {}, nutritionLogs: {}, messages: {}, weighIns: {}, scheduledWorkouts: { k: [{ date: TODAY, label: "Upper" }], j: [{ date: TODAY, label: "Push" }], g: [{ date: TODAY, label: "Legs" }] } };
    db.workoutLogs.k = [{ date: at(TODAY, 7), dayLabel: "Upper", entries: [] }];
    const attention = [
      { id: "1", client: geoff, kind: "nutrition", title: "Not tracking nutrition", days: 4 },
      { id: "2", client: john, kind: "missed", title: "Missed session", label: "Pull", daysAgo: 1 },
      { id: "3", client: kate, kind: "phase", title: "Program phase ending" },
      { id: "4", client: john, kind: "quiet", title: "Gone quiet", days: 6 },
      { id: "5", client: kate, kind: "insight", title: "Bodyweight change", delta: -2.1, days: 14 },
      { id: "6", client: geoff, kind: "mealPlan", title: "Meal guide ended" },
      { id: "7", client: kate, kind: "apex", title: "Potential recovery issue" },
    ];
    const b = buildBriefing({ clients: [kate, john, geoff], db, todayKey: TODAY, now: NOW, exercisesById: {}, attention, coachName: "Zach" });
    expect(b.script).toEqual([
      "Hey King, here's your overview for today.",
      "Kate has completed Upper.",
      "Geoff and John are yet to complete their sessions.",
      "Geoff hasn't logged nutrition in 4 days. Worth a check-in.",
      "John missed Pull yesterday. Worth a follow-up.",
      "Kate's program phase is ending soon. Set up their next one.",
      "John hasn't trained in 6 days and has gone quiet. Worth a check-in.",
      "Kate's bodyweight is down 2.1 kilos over 14 days.",
      "Geoff's meal guide has ended. Build their next one.",
      "1 more on screen.",
      "That's everything.",
    ]);
  });

  it("uses full names when two clients share a first name", () => {
    const nameOf = spokenNames([{ id: "1", name: "John Smith" }, { id: "2", name: "John Ray" }, { id: "3", name: "Kate Moss" }]);
    expect(nameOf({ name: "John Ray" })).toBe("John Ray");
    expect(nameOf({ name: "Kate Moss" })).toBe("Kate");
    expect(joinNames(["Kate", "John", "Geoff"])).toBe("Kate, John and Geoff");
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

describe("Overview HUD: the briefing lives on Overview (#332, #333)", () => {
  it("the core speaks the briefing from the tap, shows no words, and tapping again stops it", async () => {
    const { default: CoachDashboard } = await import("./CoachDashboard");
    render(<CoachDashboard onNavigate={vi.fn()} onOpenClient={vi.fn()} showToast={vi.fn()} />);
    const core = screen.getByTestId("briefing-button");
    expect(screen.queryByTestId("coach-briefing")).toBeNull(); // no separate page any more
    expect(core.getAttribute("aria-label")).toBe("Play your briefing");
    fireEvent.click(core);
    expect(spoken[0]).toBe("Hey King, here's your overview for today.");
    expect(spoken).toContain("Alex is yet to complete Push.");
    expect(core.getAttribute("data-speaking")).toBe("true");
    expect(screen.getByTestId("voice-strip")).toBeTruthy();
    // the words are heard, never shown
    expect(document.body.textContent).not.toContain("here's your overview for today");
    expect(document.body.textContent).not.toContain("is yet to complete Push");
    fireEvent.click(core);
    expect(window.speechSynthesis.cancel).toHaveBeenCalled();
    expect(core.getAttribute("data-speaking")).toBe("false");
    expect(screen.queryByTestId("voice-strip")).toBeNull();
  });

  it("the core's rings and the readouts are today's data", async () => {
    const { default: CoachDashboard } = await import("./CoachDashboard");
    render(<CoachDashboard onNavigate={vi.fn()} onOpenClient={vi.fn()} showToast={vi.fn()} />);
    // 2 sessions today, 1 done → 2 segments, 1 lit
    const ring = screen.getByTestId("hud-session-ring");
    expect(ring.querySelectorAll("path").length).toBe(2);
    expect(ring.querySelectorAll('[data-lit="true"]').length).toBe(1);
    expect(screen.getByTestId("hud-food-arc")).toBeTruthy(); // 1 of 3 logged food
    expect(screen.getByTestId("readout-sessions").textContent).toMatch(/^1\/2Sessions today/);
    expect(screen.getByTestId("readout-food").textContent).toMatch(/^1\/3Logged food/);
    expect(screen.getByTestId("hud-summary").textContent).toMatch(/1 session yet to complete · 2 waiting on you/);
    // #334: four readouts — no "Need you", no Challenges; "needs attention" wording
    expect(screen.getByTestId("hud-telemetry").children.length).toBe(4);
    expect(screen.queryByTestId("readout-attention")).toBeNull();
    expect(screen.getByTestId("hud-telemetry").textContent).not.toMatch(/Need you|Challenges/);
  });

  it("Coach's notes: HUD frame, live save status, private footer (#334)", async () => {
    const { default: CoachDashboard } = await import("./CoachDashboard");
    render(<CoachDashboard onNavigate={vi.fn()} onOpenClient={vi.fn()} showToast={vi.fn()} />);
    const notes = screen.getByTestId("coach-notes");
    expect(within(notes).getByTestId("notes-status").textContent).toBe("Saved");
    expect(within(notes).getByText(/Private · only you can see this/)).toBeTruthy();
    expect(within(notes).getByText("0 lines")).toBeTruthy();
    fireEvent.change(within(notes).getByRole("textbox"), { target: { value: "Call Sam\nOrder bands" } });
    expect(within(notes).getByTestId("notes-status").textContent).toBe("Unsaved");
    expect(within(notes).getByText("2 lines")).toBeTruthy();
    expect(within(notes).getByRole("button", { name: "Save" }).disabled).toBe(false);
  });

  it("Today lists sessions and who's waiting, by name, and each row opens the right place", async () => {
    const { default: CoachDashboard } = await import("./CoachDashboard");
    const onOpenClient = vi.fn();
    const onNavigate = vi.fn();
    render(<CoachDashboard onNavigate={onNavigate} onOpenClient={onOpenClient} showToast={vi.fn()} />);
    const ops = screen.getByTestId("today-ops");
    const sessions = within(ops).getAllByTestId("ops-session");
    expect(sessions.map((r) => r.textContent)).toEqual(["Alex Hart — Yet to completePush", "Bo Lee — DoneLegs"]);
    fireEvent.click(sessions[0]);
    expect(onOpenClient).toHaveBeenCalledWith("a", { tab: "training" });
    fireEvent.click(within(ops).getByTestId("ops-checkin"));
    expect(onOpenClient).toHaveBeenCalledWith("c", { tab: "checkins" });
    fireEvent.click(within(ops).getByTestId("ops-message"));
    expect(onNavigate).toHaveBeenCalledWith("messages");
    expect(within(ops).getByTestId("ops-food").textContent).toMatch(/Bo Lee, Cy Moss/);
  });
});

describe("briefing voice (#332)", () => {
  it("a soft, clear female voice: female first, then the most natural quality (#337)", async () => {
    const { pickVoice } = await import("./briefingVoice");
    const v = (name, lang) => ({ name, lang });
    // female beats male whatever the quality
    expect(pickVoice([v("Daniel (Enhanced)", "en-GB"), v("Karen", "en-AU")]).name).toBe("Karen");
    // among females, the natural (Premium / Enhanced) voice beats the compact one
    expect(pickVoice([v("Karen", "en-AU"), v("Serena (Premium)", "en-GB"), v("Kate (Enhanced)", "en-GB")]).name).toBe("Serena (Premium)");
    expect(pickVoice([v("Karen", "en-AU"), v("Microsoft Natasha Online (Natural) - English (Australia)", "en-AU")]).name).toMatch(/Natasha/);
    // same quality: Australian first
    expect(pickVoice([v("Serena (Enhanced)", "en-GB"), v("Karen (Enhanced)", "en-AU")]).name).toBe("Karen (Enhanced)");
    expect(pickVoice([v("Thomas", "fr-FR")])).toBeNull();
  });
});
