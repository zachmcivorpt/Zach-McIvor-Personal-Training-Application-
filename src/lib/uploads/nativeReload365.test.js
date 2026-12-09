// #365: a video uploaded to 100% then vanished from the thread. A native
// clip's job (#363) was never kept on the phone, so a page reload at the end
// of the upload lost it before the message was written. It is now kept (as
// its small reference, never the clip) and a reload finishes the send.
import { describe, it, expect } from "vitest";
import { createUploadManager } from "./uploadManager";
import { memoryUploadStore } from "./uploadStore";
import { createNativeMediaReceiver } from "./nativeMedia";

const flush = async (n = 80) => {
  for (let i = 0; i < n; i++) await Promise.resolve();
};
const prepare = async (kind, clientId, f, { stamp }) => ({ blob: f, type: kind, label: "Video", name: f.name, path: `messageVideos/${clientId}/${stamp}_${f.name}`, metadata: { contentType: f.type } });
const win = () => {
  const posts = [];
  return { posts, File, Blob, webkit: { messageHandlers: { apexMedia: { postMessage: (b) => posts.push(b) } } } };
};

function pickAndReady(m, w) {
  const r = createNativeMediaReceiver(w);
  r.pick({ manager: m, clientId: "client-a", from: "client" });
  r.event({ type: "picked", requestId: w.posts[0].requestId, ids: ["nv1"] });
  r.event({ type: "ready", id: "nv1", name: "video-nv1.mp4", mime: "video/mp4", size: 40 * 1024 * 1024 });
}

describe("native video survives a reload (#365)", () => {
  it("uploaded, then the page reloads before the message is written: the reload sends it once", async () => {
    const store = memoryUploadStore();
    const a = createUploadManager({ store, prepare, upload: async () => ({ url: "https://x/v.mp4" }), createObjectURL: () => null, revokeObjectURL: () => {} });
    a.attach({ uid: "client-a" }); // no sender yet: the page "dies" before the message goes
    pickAndReady(a, win());
    await flush();
    const saved = await store.list("client-a");
    expect(saved).toHaveLength(1);
    expect(saved[0].attachment.url).toBe("https://x/v.mp4");

    const sent = [];
    const b = createUploadManager({ store, prepare, upload: async () => ({ url: "never" }), createObjectURL: () => null, revokeObjectURL: () => {} });
    await b.attach({ uid: "client-a", send: (...x) => sent.push(x) });
    await flush();
    expect(sent).toHaveLength(1);
    expect(sent[0][3]).toMatchObject({ url: "https://x/v.mp4", type: "video" });
    expect(sent[0][4].id).toBe(`up_${saved[0].id}`);
  });

  it("reload mid-upload: the job comes back and uploads the phone's file again (by reference)", async () => {
    const store = memoryUploadStore();
    const a = createUploadManager({ store, prepare, upload: () => new Promise(() => {}), createObjectURL: () => null, revokeObjectURL: () => {} });
    a.attach({ uid: "client-a", send: () => {} });
    pickAndReady(a, win());
    await flush();
    const uploads = [];
    const sent = [];
    const b = createUploadManager({
      store,
      prepare,
      upload: async ({ blob }) => {
        uploads.push(blob);
        return { url: "https://x/v2.mp4" };
      },
      createObjectURL: () => null,
      revokeObjectURL: () => {},
    });
    await b.attach({ uid: "client-a", send: (...x) => sent.push(x) });
    await flush();
    expect(uploads).toHaveLength(1);
    expect(uploads[0]).toMatchObject({ nativeRef: true, nativeId: "nv1" });
    expect(sent).toHaveLength(1);
  });
});
