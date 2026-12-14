// @vitest-environment jsdom
//
// #375: the coach and client apps are gone; the owner keeps a separate
// admin console for Train Solo programs, at a secret address only (#376 —
// here a test address; the real one exists only as a hash in adminPath.js). Only an admin account
// (users/{uid}.role, server-set) gets in; anyone else who signs in there is
// signed straight back out. Old coach / client / activation paths lead to
// the start screen, never into the admin console.
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";

const fb = vi.hoisted(() => ({
  authListener: null,
  profile: null, // users/{uid} doc data for the signed-in user
  signIn: null,
  signOut: null,
}));

vi.mock("../lib/firebase", () => ({ auth: { name: "[DEFAULT]" }, db: {}, functions: {}, soloDb: {} }));
vi.mock("firebase/auth", () => ({
  onAuthStateChanged: (_auth, cb) => {
    fb.authListener = cb;
    return () => {};
  },
  signInWithEmailAndPassword: (...args) => fb.signIn(...args),
  signOut: (...args) => fb.signOut(...args),
}));
vi.mock("firebase/firestore", () => ({
  collection: (_db, name) => ({ name }),
  doc: (_db, name, id) => ({ path: `${name}/${id}` }),
  getDoc: async () => ({ exists: () => !!fb.profile, data: () => fb.profile }),
  onSnapshot: (ref, next) => {
    if (ref.path?.startsWith("users/")) next({ exists: () => !!fb.profile, id: ref.path.slice(6), data: () => fb.profile });
    else if (ref.path) next({ exists: () => false, data: () => null });
    else next({ docs: [] });
    return () => {};
  },
  setDoc: vi.fn(),
  updateDoc: vi.fn(),
  deleteDoc: vi.fn(),
  writeBatch: () => ({ update: vi.fn(), set: vi.fn(), commit: async () => {} }),
}));
vi.mock("firebase/functions", () => ({ httpsCallable: () => async () => ({ data: {} }) }));
vi.mock("./AdminTrainSolo", () => ({
  AdminSoloCategories: () => <p>ADMIN_CATEGORIES</p>,
  AdminSoloBranding: () => <p>ADMIN_BRANDING</p>,
  AdminSoloSubscriptions: () => <p>ADMIN_SUBSCRIPTIONS</p>,
}));
vi.mock("./ProgramStudio", () => ({ default: ({ openId }) => <p>ADMIN_PROGRAMS {openId || ""}</p> }));
vi.mock("./AdminOverview", () => ({ default: ({ onOpenProgram }) => <button onClick={() => onOpenProgram("p1")}>ADMIN_OVERVIEW</button> }));
vi.mock("./AdminExercises", () => ({ default: () => <p>ADMIN_EXERCISES</p> }));
vi.mock("../solo/SoloRoutes", () => ({ default: () => <p>SOLO_ROUTES</p> }));

const ADMIN = "/testadminaddress0000000001";
vi.mock("./adminPath", async (importOriginal) => {
  const real = await importOriginal();
  const { createHash } = await import("node:crypto");
  const hash = createHash("sha256").update("testadminaddress0000000001").digest("hex");
  return { ...real, ADMIN_PATH_HASH: hash, isAdminPath: (p) => real.isAdminPath(p, hash) };
});

function Where() {
  return <p data-testid="where">{useLocation().pathname}</p>;
}
async function renderAt(path) {
  const { Routed } = await import("../App");
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routed />
      <Where />
    </MemoryRouter>
  );
}
// The console is lazy-loaded: wait for it to start listening first.
async function signInAs(uid) {
  await waitFor(() => expect(fb.authListener).toBeTruthy());
  await act(async () => fb.authListener(uid ? { uid } : null));
}

beforeEach(() => {
  localStorage.clear();
  fb.authListener = null;
  fb.profile = null;
  fb.signIn = vi.fn(async () => ({ user: { uid: "u1" } }));
  fb.signOut = vi.fn(async () => {
    fb.authListener?.(null);
  });
});
afterEach(cleanup);

describe("admin console access (#375)", () => {
  it("signed out: the secret address shows the admin sign-in, not the console, and stays put", async () => {
    await renderAt(ADMIN);
    await signInAs(null);
    expect(await screen.findByTestId("admin-login")).toBeTruthy();
    expect(screen.getByTestId("where").textContent).toBe(ADMIN);
    expect(screen.queryByText("ADMIN_OVERVIEW")).toBe(null);
  });

  it("a non-admin account (e.g. a Train Solo member or former client) is signed back out", async () => {
    await renderAt(ADMIN);
    await signInAs(null);
    fb.profile = { role: "client" };
    fireEvent.change(screen.getByLabelText("Email"), { target: { value: "member@example.com" } });
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "secret1" } });
    fireEvent.submit(screen.getByTestId("admin-login"));
    expect((await screen.findByRole("alert")).textContent).toMatch(/doesn't have admin access/);
    expect(fb.signOut).toHaveBeenCalled();
    expect(screen.queryByTestId("admin-shell")).toBe(null);
  });

  it("an account with no users doc at all is refused too", async () => {
    await renderAt(ADMIN);
    await signInAs(null);
    fb.profile = null;
    fireEvent.change(screen.getByLabelText("Email"), { target: { value: "x@example.com" } });
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "secret1" } });
    fireEvent.submit(screen.getByTestId("admin-login"));
    expect((await screen.findByRole("alert")).textContent).toMatch(/doesn't have admin access/);
    expect(fb.signOut).toHaveBeenCalled();
  });

  it("the admin account gets the console: Train Solo programs, their catalogue and the exercise library, nothing else", async () => {
    fb.profile = { role: "coach", name: "Owner" };
    await renderAt(ADMIN);
    await signInAs("u1");
    expect(await screen.findByTestId("admin-shell")).toBeTruthy();
    expect(screen.getByText("ADMIN_OVERVIEW")).toBeTruthy();
    for (const [nav, page] of [
      ["Programs", "ADMIN_PROGRAMS"],
      ["Categories", "ADMIN_CATEGORIES"],
      ["Exercises", "ADMIN_EXERCISES"],
      ["Branding", "ADMIN_BRANDING"],
      ["Subscriptions", "ADMIN_SUBSCRIPTIONS"],
    ]) {
      fireEvent.click(screen.getAllByRole("button", { name: nav })[0]);
      expect(screen.getByText(new RegExp(page))).toBeTruthy();
    }
    for (const gone of [/Clients/, /Messages/, /Groups/, /Challenges/, /Check-ins/]) expect(screen.queryByRole("button", { name: gone })).toBe(null);
  });

  it("Overview opens a program straight in the program studio (#377)", async () => {
    fb.profile = { role: "coach" };
    await renderAt(ADMIN);
    await signInAs("u1");
    fireEvent.click(await screen.findByText("ADMIN_OVERVIEW"));
    expect(screen.getByText("ADMIN_PROGRAMS p1")).toBeTruthy();
  });

  it("signing out from the console returns to the admin sign-in", async () => {
    fb.profile = { role: "coach" };
    await renderAt(ADMIN);
    await signInAs("u1");
    fireEvent.click((await screen.findAllByRole("button", { name: "Sign out" }))[0]);
    expect(await screen.findByTestId("admin-login")).toBeTruthy();
    expect(screen.getByTestId("where").textContent).toBe(ADMIN);
  });
});

describe("the admin console is hidden (#376)", () => {
  for (const path of ["/admin", "/admin/login", "/administrator", "/testadminaddress0000000002", "/testadminaddress0000000001/extra"]) {
    it(`${path} is an ordinary unknown page: start screen, no admin sign-in`, async () => {
      await renderAt(path);
      await waitFor(() => expect(screen.getByTestId("where").textContent).toBe("/start"));
      expect(screen.queryByTestId("admin-login")).toBe(null);
    });
  }

  it("the admin page asks search engines not to list it", async () => {
    await renderAt(ADMIN);
    await signInAs(null);
    await screen.findByTestId("admin-login");
    expect(document.querySelector('meta[name="robots"]')?.getAttribute("content")).toMatch(/noindex/);
  });

  it("the admin page paints the iPhone strip in its own colour: Black by default", async () => {
    const postMessage = vi.fn();
    window.webkit = { messageHandlers: { apexTheme: { postMessage } } };
    await renderAt(ADMIN);
    await signInAs(null);
    await screen.findByTestId("admin-login");
    expect(postMessage).toHaveBeenLastCalledWith({ dark: true, edgeToEdge: false });
    delete window.webkit;
  });
});

describe("Black / White (#377)", () => {
  it("White is picked on the sign-in or in the console, kept on the device, and drives the strip", async () => {
    const postMessage = vi.fn();
    window.webkit = { messageHandlers: { apexTheme: { postMessage } } };
    fb.profile = { role: "coach" };
    await renderAt(ADMIN);
    await signInAs("u1");
    await screen.findByTestId("admin-shell");
    expect(document.documentElement.classList.contains("admin-dark")).toBe(true);
    fireEvent.click(screen.getAllByRole("tab", { name: /White/ })[0]);
    expect(localStorage.getItem("apexAdminTheme")).toBe("light");
    expect(document.documentElement.classList.contains("admin-light")).toBe(true);
    expect(document.documentElement.classList.contains("admin-dark")).toBe(false);
    expect(postMessage).toHaveBeenLastCalledWith({ dark: false, edgeToEdge: false });
    delete window.webkit;
  });

  it("a saved White opens White, and leaving the console takes the admin classes off the page", async () => {
    localStorage.setItem("apexAdminTheme", "light");
    await renderAt(ADMIN);
    await signInAs(null);
    await screen.findByTestId("admin-login");
    expect(document.documentElement.classList.contains("admin-light")).toBe(true);
    cleanup();
    expect(document.documentElement.classList.contains("admin-light")).toBe(false);
    expect(document.documentElement.classList.contains("admin-dark")).toBe(false);
  });
});

describe("old coach / client paths (#375)", () => {
  for (const path of ["/coach", "/coach/clients", "/app", "/app/home", "/activate"]) {
    it(`${path} goes to the start screen, never the admin console`, async () => {
      await renderAt(path);
      await waitFor(() => expect(screen.getByTestId("where").textContent).toBe("/start"));
      expect(screen.queryByTestId("admin-login")).toBe(null);
    });
  }

  it("a Train Solo member's phone still opens Train Solo from an old path", async () => {
    localStorage.setItem("apexSoloSignedIn", "1");
    await renderAt("/coach");
    await waitFor(() => expect(screen.getByTestId("where").textContent).toBe("/solo/home"));
  });

  it("/login (the start screen's old Coaching link) opens Train Solo's sign-in", async () => {
    await renderAt("/login");
    await waitFor(() => expect(screen.getByTestId("where").textContent).toBe("/solo/login"));
  });
});
