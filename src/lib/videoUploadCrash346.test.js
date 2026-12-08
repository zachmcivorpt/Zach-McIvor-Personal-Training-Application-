// @vitest-environment jsdom
// #346 (owner, 2026-12-08): uploading a video turned the iPhone app into a
// white page. Fast start re-packaged clips up to 250MB entirely in memory
// (file + the copy being built), which iOS's web view doesn't survive. Now
// only clips up to 40MB are re-packaged, and every video upload leaves a
// breadcrumb so a crash is reported to the coach on the next open.
import { beforeEach, describe, expect, it, vi } from "vitest";

const fb = vi.hoisted(() => ({ writes: [], put: [] }));
vi.mock("./firebase", () => ({ storage: {}, db: {}, auth: { currentUser: { uid: "c1" } } }));
vi.mock("firebase/auth", () => ({ onAuthStateChanged: () => () => {} }));
vi.mock("firebase/firestore", () => ({
  collection: vi.fn(() => ({})),
  doc: vi.fn((_db, _c, id) => ({ id: id || "log1" })),
  setDoc: vi.fn((_r, data) => {
    fb.writes.push(data);
    return Promise.resolve();
  }),
}));
vi.mock("./image", () => ({ compressImageFile: vi.fn() }));
vi.mock("firebase/storage", () => ({
  ref: (_s, path) => ({ path }),
  getDownloadURL: async () => "https://x/v.mp4",
  deleteObject: vi.fn(),
  uploadBytesResumable: (r, file) => {
    fb.put.push({ path: r.path, crumb: localStorage.getItem("apexVideoUploadInProgress"), size: file.size });
    return { cancel() {}, on(_e, _p, _err, done) { setTimeout(done, 0); }, snapshot: { ref: r } };
  },
}));

const clip = (mb, type = "video/quicktime") => {
  const f = new File(["x"], "IMG_1.MOV", { type });
  Object.defineProperty(f, "size", { value: mb * 1024 * 1024 });
  return f;
};

beforeEach(() => {
  fb.writes.length = 0;
  fb.put.length = 0;
  localStorage.clear();
});

describe("#346 a big video never crashes the iPhone app", () => {
  it("fast start never re-packages a clip over 40MB (it would sit twice in memory)", async () => {
    const vc = await import("./videoCompress");
    expect(vc.FASTSTART_MAX_BYTES).toBeLessThanOrEqual(40 * 1024 * 1024);
    const big = clip(120);
    const spy = vi.spyOn(big, "slice");
    expect(await vc.ensureFastStart(big)).toBe(big);
    expect(spy).not.toHaveBeenCalled(); // not even read
  });

  it("an upload leaves a breadcrumb while it runs and clears it when done", async () => {
    vi.doMock("./videoCompress", () => ({ maybeCompressVideo: async (f) => f, ensureFastStart: async (f) => f }));
    const { uploadMessageVideo, UPLOAD_CRUMB_KEY } = await import("./storage");
    await uploadMessageVideo("c1", clip(30, "video/mp4"));
    expect(JSON.parse(fb.put[0].crumb)).toMatchObject({ step: "upload", mb: 30 });
    expect(localStorage.getItem(UPLOAD_CRUMB_KEY)).toBeNull();
  });

  it("a crash mid-upload is reported to the coach once on the next open", async () => {
    const { reportCrashedUpload, UPLOAD_CRUMB_KEY } = await import("./storage");
    localStorage.setItem(UPLOAD_CRUMB_KEY, JSON.stringify({ step: "fast-start", mb: 240, type: "video/quicktime", at: 1 }));
    reportCrashedUpload({ uid: "c1" });
    reportCrashedUpload({ uid: "c1" });
    expect(fb.writes).toHaveLength(1);
    expect(fb.writes[0]).toMatchObject({ clientId: "c1", action: "Video upload" });
    expect(fb.writes[0].message).toMatch(/240MB video \(step: fast-start/);
  });
});
