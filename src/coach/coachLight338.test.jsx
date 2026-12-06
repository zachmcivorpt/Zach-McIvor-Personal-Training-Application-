// @vitest-environment jsdom
// #338 (owner, 2026-12-06): the coach console has a Light / Dark switch.
// Dark stays exactly as it was (the default, every token's fallback is the
// old dark value); Light is kept on this phone and only applies while the
// console is open. Coach's notes run full width under the tiles from iPad up.
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { GLASS, GLASS_BLUE, SHEET_GLASS, JARVIS_BACKDROP } from "./darkUI";
import { HUD_GLASS, HUD_RULE } from "./OverviewHud";
import { GLASS_HEADING_STYLE } from "../components/GlassMark";
import { COACH_THEME_KEY, coachLightSaved } from "./coachTheme";

vi.mock("react-router-dom", () => ({ useNavigate: () => vi.fn() }));
vi.mock("../lib/push", () => ({ disablePush: vi.fn() }));
vi.mock("../lib/AppContext", () => ({
  peekViewAsReturn: () => null,
  clearViewAsReturn: () => {},
  useApp: () => ({
    currentUser: { id: "coach", name: "Zach McIvor", role: "coach" },
    logout: vi.fn(),
    markNotificationRead: vi.fn(),
    markAllNotificationsRead: vi.fn(),
    db: { users: [], messages: {}, notifications: [] },
  }),
}));
for (const [file, name] of [
  ["./CoachDashboard", "Overview screen"],
  ["./CoachClients", "Clients screen"],
  ["./CoachLibrary", "Library screen"],
  ["./CoachMessages", "Messages screen"],
  ["./CoachChallenges", "Challenges screen"],
  ["./CoachGroups", "Groups screen"],
  ["./CoachMore", "Settings screen"],
  ["./CoachTrainSolo", "Train Solo screen"],
]) {
  vi.doMock(file, () => ({ default: () => <div>{name}</div> }));
}

afterEach(() => {
  cleanup();
  localStorage.clear();
  document.documentElement.classList.remove("coach-light");
});

const fallback = (v) => String(v).replace(/^var\(--[\w-]+, /, "").replace(/\)$/, "");

describe("coach Light / Dark (#338)", () => {
  it("every token's fallback is the exact dark value it was before", () => {
    expect(fallback(GLASS.background)).toBe("rgba(255,255,255,0.045)");
    expect(fallback(GLASS.border)).toBe("1px solid rgba(255,255,255,0.09)");
    expect(fallback(GLASS_BLUE.background)).toBe("rgba(47,143,255,0.08)");
    expect(fallback(SHEET_GLASS.backgroundColor)).toBe("rgba(8,9,12,0.38)");
    expect(fallback(JARVIS_BACKDROP.backgroundColor)).toBe("#050506");
    expect(fallback(HUD_RULE)).toBe("rgba(255,255,255,0.22)");
    expect(HUD_GLASS.background).toContain("rgba(255,255,255,0.13)");
    expect(GLASS_HEADING_STYLE.backgroundImage).toContain("#FFFFFF 0%, #E6EEF9 45%, #9DB3CF 100%");
  });

  it("opens dark by default; the switch turns Light on, saves it on the phone, and back", async () => {
    const { default: CoachShell } = await import("./CoachShell");
    render(<CoachShell />);
    expect(document.documentElement.classList.contains("coach-light")).toBe(false);
    fireEvent.click(screen.getByTestId("coach-theme-toggle"));
    expect(document.documentElement.classList.contains("coach-light")).toBe(true);
    expect(localStorage.getItem(COACH_THEME_KEY)).toBe("light");
    expect(coachLightSaved()).toBe(true);
    fireEvent.click(screen.getByTestId("coach-theme-toggle"));
    expect(document.documentElement.classList.contains("coach-light")).toBe(false);
    expect(localStorage.getItem(COACH_THEME_KEY)).toBe("dark");
  });

  it("Light is only for the console: closing it takes the look off", async () => {
    localStorage.setItem(COACH_THEME_KEY, "light");
    const { default: CoachShell } = await import("./CoachShell");
    const { unmount } = render(<CoachShell />);
    expect(document.documentElement.classList.contains("coach-light")).toBe(true);
    unmount();
    expect(document.documentElement.classList.contains("coach-light")).toBe(false);
  });
});
