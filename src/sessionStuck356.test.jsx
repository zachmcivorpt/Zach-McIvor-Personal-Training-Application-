// @vitest-environment jsdom
// #356: the loading screen can never be the last thing on screen. A failed
// profile read, a sign-in that never finishes or a screen's code that never
// arrives used to leave the pale loading screen up for good (the iPhone app
// leaves loading screens alone), so only force-quitting got out.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { readFileSync } from "node:fs";
import { LOADING_STALL_MS, STALL_RELOAD_KEY, mayAutoReload, stuckMessage } from "./lib/loadingStall";

let mockUseApp;
vi.mock("./lib/AppContext", () => ({ useApp: () => mockUseApp(), PROFILE_CACHE_KEY: "apexProfileCache" }));
vi.mock("./coach/CoachShell", () => ({ default: () => <div>COACH_SHELL</div> }));
vi.mock("./client/ClientApp", () => ({ default: () => <div>CLIENT_APP</div> }));
vi.mock("./solo/SoloRoutes", () => ({ default: () => <div>SOLO_ROUTES</div> }));

const reload = vi.fn();
beforeEach(() => {
  vi.useFakeTimers();
  sessionStorage.clear();
  reload.mockClear();
  Object.defineProperty(window, "location", { value: { ...window.location, reload }, writable: true, configurable: true });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

async function renderAt(path) {
  const { Routed } = await import("./App");
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routed />
    </MemoryRouter>
  );
}

describe("#356 never stuck on the loading screen", () => {
  it("a failed profile read shows the recovery screen (after one automatic reload), with Try again and Sign out", async () => {
    const logout = vi.fn(async () => {});
    mockUseApp = () => ({ db: {}, currentUser: null, sessionLoading: true, authReady: true, sessionProblem: "error", logout });
    await renderAt("/app");
    // first time: one automatic reload
    expect(reload).toHaveBeenCalledTimes(1);
    cleanup();
    // the reload didn't help (same tab session): the screen, no second reload
    await renderAt("/app");
    expect(reload).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("session-stuck").textContent).toMatch(/couldn't load your account/);
    expect(screen.getByTestId("session-stuck").hasAttribute("data-apex-loading")).toBe(false);
    fireEvent.click(screen.getByText("Sign out"));
    expect(logout).toHaveBeenCalled();
    fireEvent.click(screen.getByText("Try again"));
    expect(reload).toHaveBeenCalledTimes(2);
  });

  it("sign-in that never finishes: loading for LOADING_STALL_MS, then a reload, never forever", async () => {
    mockUseApp = () => ({ db: {}, currentUser: null, sessionLoading: true, authReady: false, sessionProblem: null });
    await renderAt("/coach");
    expect(document.querySelector("[data-apex-loading]")).toBeTruthy();
    act(() => vi.advanceTimersByTime(LOADING_STALL_MS - 1));
    expect(reload).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(1));
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("a missing account is never reloaded — it says so and offers Sign out", async () => {
    mockUseApp = () => ({ db: {}, currentUser: null, sessionLoading: true, authReady: true, sessionProblem: "missing", logout: async () => {} });
    await renderAt("/");
    act(() => vi.advanceTimersByTime(LOADING_STALL_MS));
    expect(reload).not.toHaveBeenCalled();
    expect(screen.getByTestId("session-stuck").textContent).toMatch(/couldn't find your account/);
  });

  it("helpers: one automatic reload per 2 minutes, never offline", () => {
    const store = new Map();
    const storage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) };
    expect(mayAutoReload({ now: 1000, storage })).toBe(true);
    expect(store.get(STALL_RELOAD_KEY)).toBe("1000");
    expect(mayAutoReload({ now: 60_000, storage })).toBe(false);
    expect(mayAutoReload({ now: 1000 + 2 * 60 * 1000, storage })).toBe(true);
    expect(mayAutoReload({ now: 9e9, storage, online: false })).toBe(false);
    expect(stuckMessage({ online: false }).title).toBe("No connection");
  });

  it("the profile listener has an error handler and reports a server-confirmed missing account", () => {
    const src = readFileSync("src/lib/AppContext.jsx", "utf8");
    expect(src).toMatch(/onSnapshot\(\s*doc\(firestore, "users", authUser\.uid\),[\s\S]*?setProfileProblem\("error"\)/);
    expect(src).toMatch(/setProfileProblem\(next \|\| snap\.metadata\?\.fromCache \? null : "missing"\)/);
  });
});
