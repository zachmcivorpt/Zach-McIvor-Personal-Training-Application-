// @vitest-environment jsdom
// #347 (owner, 2026-12-08): in the iPhone app, after iOS's "preparing"
// circle finished, the page went white. iOS has already converted the clip;
// re-encoding it again in the page kept the page too busy to answer the
// app's "are you drawn?" check, so the app swapped in a fresh (white) web
// view mid-upload. In the iPhone app a clip under the limit is sent as is.
import { beforeEach, describe, expect, it, vi } from "vitest";

const st = vi.hoisted(() => ({ inApp: true, compress: 0, put: [] }));
vi.mock("./firebase", () => ({ storage: {}, db: {}, auth: { currentUser: { uid: "c1" } } }));
vi.mock("firebase/auth", () => ({ onAuthStateChanged: () => () => {} }));
vi.mock("firebase/firestore", () => ({ collection: vi.fn(), doc: vi.fn(() => ({ id: "x" })), setDoc: vi.fn(() => Promise.resolve()) }));
vi.mock("./image", () => ({ compressImageFile: vi.fn() }));
vi.mock("../solo/appShell", () => ({ inIosApp: () => st.inApp }));
vi.mock("./videoCompress", () => ({
  maybeCompressVideo: async () => {
    st.compress++;
    const out = new File(["y"], "c.mp4", { type: "video/mp4" });
    Object.defineProperty(out, "size", { value: 20 * 1024 * 1024 });
    return out;
  },
  ensureFastStart: async (f) => f,
}));
vi.mock("firebase/storage", () => ({
  ref: (_s, path) => ({ path }),
  getDownloadURL: async () => "https://x/v.mp4",
  deleteObject: vi.fn(),
  uploadBytesResumable: (r, file) => {
    st.put.push(file.size);
    return { cancel() {}, on(_e, _p, _err, done) { setTimeout(done, 0); }, snapshot: { ref: r } };
  },
}));

const clip = (mb) => {
  const f = new File(["x"], "trim.mp4", { type: "video/mp4" });
  Object.defineProperty(f, "size", { value: mb * 1024 * 1024 });
  return f;
};

beforeEach(() => {
  st.compress = 0;
  st.put.length = 0;
});

describe("#347 iPhone app sends iOS's prepared clip without re-encoding it", () => {
  it("in the iPhone app a clip under the limit uploads as it is", async () => {
    st.inApp = true;
    const { uploadMessageVideo } = await import("./storage");
    await uploadMessageVideo("c1", clip(90));
    expect(st.compress).toBe(0);
    expect(st.put).toEqual([90 * 1024 * 1024]);
  });
  it("only a clip still over the limit is shrunk in the app", async () => {
    st.inApp = true;
    const { uploadMessageVideo } = await import("./storage");
    await uploadMessageVideo("c1", clip(400));
    expect(st.compress).toBe(1);
  });
  it("browsers keep compressing as before", async () => {
    st.inApp = false;
    const { uploadMessageVideo } = await import("./storage");
    await uploadMessageVideo("c1", clip(90));
    expect(st.compress).toBe(1);
  });
});
