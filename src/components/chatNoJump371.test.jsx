// @vitest-environment jsdom
// #371 (owner: "NO GLITCHES in chat when opening at all"): photos and videos
// sized themselves only once loaded, so the list grew and the chat jumped;
// and the chat was pinned to the newest message only after the first paint.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { ChatImage, ChatVideo, _resetMediaAspects } from "./Chat";
import { createUploadManager } from "../lib/uploads/uploadManager";
import { memoryUploadStore } from "../lib/uploads/uploadStore";

beforeEach(() => {
  localStorage.clear();
  _resetMediaAspects();
});
afterEach(cleanup);

const box = (c, id) => c.querySelector(`[data-testid="${id}"]`).style.aspectRatio;

describe("chat media never resize while the chat is open (#371)", () => {
  it("a video uses the shape saved on its message from the first frame", () => {
    const { container } = render(<ChatVideo url="https://x/p.mp4" aspect={0.5625} />);
    expect(box(container, "chat-video")).toBe("0.5625 / 1");
  });

  it("a photo sits in a fixed box: loading it never changes the box, only the next open", () => {
    const { container } = render(<ChatImage url="https://x/a.jpg" />);
    expect(box(container, "chat-image")).toBe("0.75 / 1");
    const img = container.querySelector("img");
    Object.defineProperty(img, "naturalWidth", { value: 1600 });
    Object.defineProperty(img, "naturalHeight", { value: 1200 });
    fireEvent.load(img);
    expect(box(container, "chat-image")).toBe("0.75 / 1");
    cleanup();
    const again = render(<ChatImage url="https://x/a.jpg" />);
    expect(box(again.container, "chat-image")).toBe(`${4 / 3} / 1`);
  });

  it("an upload's shape goes onto the sent message", async () => {
    const sent = [];
    const m = createUploadManager({
      store: memoryUploadStore(),
      prepare: async (kind, clientId, f, { stamp }) => ({ blob: f, type: kind, label: "Video", name: f.name, path: `p/${stamp}`, metadata: {} }),
      upload: async () => ({ url: "https://x/v.mp4" }),
      createObjectURL: () => null,
      revokeObjectURL: () => {},
    });
    await m.attach({ uid: "c", send: (...a) => sent.push(a) });
    const id = m.enqueuePending({ clientId: "c", from: "client" });
    m.setAspect(id, 9 / 16);
    m.providePending(id, { nativeRef: true, nativeId: "nv1", name: "video-nv1.mp4", type: "video/mp4", size: 10 });
    for (let i = 0; i < 80; i++) await Promise.resolve();
    expect(sent).toHaveLength(1);
    expect(sent[0][3]).toMatchObject({ url: "https://x/v.mp4", aspect: 0.563 });
  });

  it("both chats use the fixed boxes; the chat is pinned before its first paint; the upload bubble matches the sent one", () => {
    for (const f of ["src/client/ClientApp.jsx", "src/coach/CoachMessages.jsx"]) {
      const src = readFileSync(f, "utf8");
      expect(src).toMatch(/<ChatVideo url=\{[^}]+\} aspect=/);
      expect(src).toMatch(/<ChatImage url=/);
    }
    const chat = readFileSync("src/components/Chat.jsx", "utf8");
    expect(chat).toMatch(/useLayoutEffect\(\(\) => \{\s*if \(!atBottomRef\.current\) return;\s*pin\(\);/);
    const queue = readFileSync("src/components/UploadQueue.jsx", "utf8");
    expect(queue).toMatch(/width: 240, aspectRatio/);
    expect(queue).toMatch(/manager\.setAspect\?\.\(job\.id, a\)/);
  });
});
