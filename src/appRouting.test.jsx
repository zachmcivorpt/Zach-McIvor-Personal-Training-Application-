// @vitest-environment jsdom
//
// App routing after #375 (coach and client apps removed): signed-out
// visitors land on /start, a Train Solo member's phone goes straight to
// Train Solo, Train Solo's own routes are reachable, and the admin console
// lives only at a secret address (#376). Renders the real Routed() tree at different
// starting paths and asserts on which screen actually lands.
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { Routed } from "./App";

// Heavy lazy-loaded trees — stubbed so these tests exercise routing only.
vi.mock("./solo/SoloRoutes", () => ({ default: () => <div>SOLO_ROUTES</div> }));
vi.mock("./admin/AdminApp", () => ({ default: () => <div>ADMIN_APP</div> }));
vi.mock("./solo/useSoloLoginBackground", () => ({ useSoloLoginBackground: () => ({}) }));

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.restoreAllMocks();
});

function renderAt(path) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routed />
    </MemoryRouter>
  );
}

describe("App routing — signed-out visitors", () => {
  it("/ redirects a signed-out visitor to /start", async () => {
    renderAt("/");
    // #207: the first page comes first; its arrow opens the chooser.
    fireEvent.click(await screen.findByLabelText("Get started"));
    expect(await screen.findByText("Train Solo")).toBeTruthy();
  });

  it("an unknown path also redirects a signed-out visitor to /start", async () => {
    renderAt("/some/unknown/path");
    expect(await screen.findByLabelText("Get started")).toBeTruthy();
  });

  it("the removed coach and client paths land on /start too (#375)", async () => {
    for (const path of ["/coach", "/app", "/activate"]) {
      renderAt(path);
      expect(await screen.findByLabelText("Get started")).toBeTruthy();
      cleanup();
    }
  });
});

describe("App routing — Train Solo routes are reachable and isolated", () => {
  it("/solo/* renders the Train Solo route tree", async () => {
    renderAt("/solo/register");
    expect(await screen.findByText("SOLO_ROUTES")).toBeTruthy();
  });

  it("a Train Solo member's phone opens Train Solo from /", async () => {
    localStorage.setItem("apexSoloSignedIn", "1");
    renderAt("/");
    expect(await screen.findByText("SOLO_ROUTES")).toBeTruthy();
  });
});

describe("App routing — admin console (#375)", () => {
  it("/admin no longer opens the admin console (#376: secret address only)", async () => {
    renderAt("/admin");
    await new Promise((r) => setTimeout(r, 50));
    expect(screen.queryByText("ADMIN_APP")).toBe(null);
  });

  it("Train Solo's start screen never links to the admin console", async () => {
    renderAt("/start?step=choose");
    await screen.findByText("Train Solo");
    const hrefs = [...document.querySelectorAll("a")].map((a) => a.getAttribute("href"));
    expect(hrefs.some((h) => (h || "").startsWith("/admin"))).toBe(false);
  });
});
