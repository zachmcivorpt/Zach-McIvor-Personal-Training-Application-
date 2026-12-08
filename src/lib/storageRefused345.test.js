// #345 (owner, 2026-12-08): a client uploading videos was told "Storage is
// full — contact your coach." That's Firebase's cloud storage refusing uploads
// for the whole project (billing lapsed), never the client's phone. The
// message now says so, and the coach is told once (errorLogs → Overview).
import { beforeEach, describe, expect, it, vi } from "vitest";

const fb = vi.hoisted(() => ({ writes: [] }));
vi.mock("./firebase", () => ({ storage: {}, db: {}, auth: { currentUser: { uid: "client1" } } }));
vi.mock("firebase/storage", () => ({ ref: vi.fn(), uploadBytesResumable: vi.fn(), getDownloadURL: vi.fn(), deleteObject: vi.fn() }));
vi.mock("firebase/firestore", () => ({
  collection: vi.fn(() => ({})),
  doc: vi.fn((_db, _c, id) => ({ id: id || "log1" })),
  setDoc: vi.fn((ref, data) => {
    fb.writes.push(data);
    return Promise.resolve();
  }),
}));
vi.mock("./videoCompress", () => ({ maybeCompressVideo: vi.fn(), ensureFastStart: vi.fn() }));
vi.mock("./image", () => ({ compressImageFile: vi.fn() }));

import { friendlyStorageError, STORAGE_REFUSED_MESSAGE, _resetStorageRefusedForTest } from "./storage";

beforeEach(() => {
  fb.writes.length = 0;
  _resetStorageRefusedForTest();
});

describe("#345 cloud storage refusing uploads", () => {
  it("never says 'Storage is full' — it's on APEX's side, not the phone", () => {
    const msg = friendlyStorageError({ code: "storage/quota-exceeded" }, "Video");
    expect(msg).toBe(STORAGE_REFUSED_MESSAGE);
    expect(msg).not.toMatch(/storage is full/i);
    expect(msg).toMatch(/not your phone/);
  });

  it("tells the coach once (Client-Side Errors), not on every retry", () => {
    friendlyStorageError({ code: "storage/quota-exceeded" }, "Video");
    friendlyStorageError({ code: "storage/quota-exceeded" }, "Video");
    expect(fb.writes).toHaveLength(1);
    expect(fb.writes[0]).toMatchObject({ clientId: "client1", action: "Video upload" });
    expect(fb.writes[0].message).toMatch(/billing/);
  });

  it("other errors are unchanged and report nothing", () => {
    expect(friendlyStorageError({ code: "storage/canceled" }, "Video")).toBe("Upload canceled.");
    expect(fb.writes).toHaveLength(0);
  });
});
