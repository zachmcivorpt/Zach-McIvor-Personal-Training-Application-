// @vitest-environment jsdom
//
// Register #102: finishing a coached workout with no signal. Firestore's
// setDoc only settles when the server answers — offline, never — so
// awaiting it left "Finish" spinning forever. logWorkout must now come back
// within seconds as "queued" (kept on the phone, sent later).
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render } from "@testing-library/react";
import { AppProvider, useApp } from "./AppContext";

vi.mock("./firebase", () => ({ auth: {}, db: {}, functions: {} }));
vi.mock("firebase/functions", () => ({ httpsCallable: vi.fn(() => vi.fn()) }));
vi.mock("firebase/auth", () => ({
  onAuthStateChanged: (_auth, cb) => {
    cb(null);
    return () => {};
  },
  signInWithEmailAndPassword: vi.fn(),
  createUserWithEmailAndPassword: vi.fn(),
  signOut: vi.fn(),
  sendPasswordResetEmail: vi.fn(),
  EmailAuthProvider: { credential: vi.fn() },
  reauthenticateWithCredential: vi.fn(),
  verifyBeforeUpdateEmail: vi.fn(),
}));
vi.mock("firebase/firestore", () => ({
  collection: (_db, name) => ({ collection: name }),
  doc: (...args) => ({ path: args.slice(1).join("/") }),
  setDoc: vi.fn(() => new Promise(() => {})), // no signal: the server never answers
  updateDoc: vi.fn(() => new Promise(() => {})),
  deleteDoc: vi.fn(() => Promise.resolve()),
  getDoc: vi.fn(() => Promise.resolve({ exists: () => false })),
  getDocs: vi.fn(() => Promise.resolve({ docs: [] })),
  query: (ref) => ref,
  where: vi.fn(),
  documentId: vi.fn(),
  onSnapshot: () => () => {},
  writeBatch: vi.fn(),
  deleteField: vi.fn(),
  runTransaction: vi.fn(),
  arrayRemove: vi.fn(),
}));

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

let api;
function Probe() {
  api = useApp();
  return null;
}

describe("coached app: finishing a workout offline", () => {
  // Local-first since #126: finishing never waits for the server at all.
  it("logWorkout returns at once while the server hasn't answered (saved online)", async () => {
    render(<AppProvider><Probe /></AppProvider>);
    let result = "still waiting";
    api.logWorkout("c1", { dayLabel: "Push", entries: [], durationMin: 40 }).then((r) => (result = r));
    await act(async () => {});
    expect(result).toBe("saved");
  });

  it("logWorkout comes back queued instead of waiting forever when the phone has no signal", async () => {
    vi.spyOn(window.navigator, "onLine", "get").mockReturnValue(false);
    render(<AppProvider><Probe /></AppProvider>);
    let result = "still waiting";
    api.logWorkout("c1", { dayLabel: "Push", entries: [], durationMin: 40 }).then((r) => (result = r));
    await act(async () => {});
    expect(result).toBe("queued");
  });

  it("the client app's edit of a logged workout returns at once too", async () => {
    render(<AppProvider><Probe /></AppProvider>);
    let result = "still waiting";
    api.updateWorkoutLogEntries("log1", [], { sessionNote: "" }, { localFirst: true }).then((r) => (result = r));
    await act(async () => {});
    expect(result).toBe("saved");
  });

  it("an edit to a logged workout comes back queued too", async () => {
    vi.useFakeTimers();
    render(<AppProvider><Probe /></AppProvider>);
    let result = "still waiting";
    api.updateWorkoutLogEntries("log1", [], { sessionNote: "" }).then((r) => (result = r));
    await act(async () => vi.advanceTimersByTime(5000));
    expect(result).toBe("queued");
  });

  // #354: an upload's message is written with the upload manager's fixed id
  // and date, so a repeat after a crash rewrites the same message.
  it("sendMessage uses a fixed id and date when the upload manager gives one", async () => {
    const fs = await import("firebase/firestore");
    render(<AppProvider><Probe /></AppProvider>);
    fs.setDoc.mockClear();
    api.sendMessage("c1", "client", "", { type: "video", url: "u" }, { id: "up_job1", date: 1234, replyTo: { exerciseId: "e1" } });
    const [ref, msg] = fs.setDoc.mock.calls[0];
    expect(ref.path).toBe("messages/up_job1");
    expect(msg).toEqual({ id: "up_job1", clientId: "c1", from: "client", text: "", date: 1234, attachment: { type: "video", url: "u" }, replyTo: { exerciseId: "e1" } });
    // ordinary messages are unchanged
    api.sendMessage("c1", "client", "hi");
    expect(fs.setDoc.mock.calls[1][1].id).not.toBe("up_job1");
  });
});
