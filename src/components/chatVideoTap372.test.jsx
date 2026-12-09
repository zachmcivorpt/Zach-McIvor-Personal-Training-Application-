// @vitest-environment jsdom
// #372 (owner: "make sure it works" — every video after the first gave a
// blank screen): a sent clip's player sat in the chat while the phone shrank
// the next clip, running out the phone's video memory, and WebKit stopped
// drawing the page. Chat videos are now a picture + play button; a player
// exists only after a tap, and only one at a time.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { ChatVideo, _resetMediaAspects } from "./Chat";
import { createUploadManager } from "../lib/uploads/uploadManager";
import { memoryUploadStore } from "../lib/uploads/uploadStore";

beforeEach(() => {
  localStorage.clear();
  _resetMediaAspects();
  window.HTMLMediaElement.prototype.play = vi.fn(() => Promise.resolve());
});
afterEach(cleanup);

describe("chat videos are pictures until tapped (#372)", () => {
  it("a thread of clips holds no media player at all; the first frame comes from the message", () => {
    const { container } = render(
      <>
        <ChatVideo url="https://x/1.mp4" poster="data:image/jpeg;base64,AAA" aspect={0.5625} />
        <ChatVideo url="https://x/2.mp4" />
        <ChatVideo url="https://x/3.mp4" poster="data:image/jpeg;base64,BBB" />
      </>
    );
    expect(container.querySelectorAll("video")).toHaveLength(0);
    const posters = container.querySelectorAll('[data-testid="chat-video-poster"]');
    expect(posters).toHaveLength(2);
    expect(posters[0].getAttribute("src")).toBe("data:image/jpeg;base64,AAA");
  });

  it("a tap makes the player and plays it in the tap; the box keeps its size", () => {
    const { container } = render(<ChatVideo url="https://x/1.mp4" aspect={0.5625} />);
    const box = container.querySelector('[data-testid="chat-video"]');
    fireEvent.click(container.querySelector('[aria-label="Play video"]'));
    const v = container.querySelector("video");
    expect(v.getAttribute("src")).toBe("https://x/1.mp4");
    expect(v.play).toHaveBeenCalledTimes(1);
    expect(box.style.aspectRatio).toBe("0.5625 / 1");
  });

  it("only one player at a time: starting another puts the first back to its picture", () => {
    const { container } = render(
      <>
        <ChatVideo url="https://x/1.mp4" />
        <ChatVideo url="https://x/2.mp4" />
      </>
    );
    const buttons = container.querySelectorAll('[aria-label="Play video"]');
    fireEvent.click(buttons[0]);
    expect(container.querySelectorAll("video")).toHaveLength(1);
    fireEvent.click(container.querySelectorAll('[aria-label="Play video"]')[0]);
    const vids = container.querySelectorAll("video");
    expect(vids).toHaveLength(1);
    expect(vids[0].getAttribute("src")).toBe("https://x/2.mp4");
  });

  it("the picked clip's thumbnail goes onto the message (small data URL only)", async () => {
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
    m.updatePending(id, { poster: "data:image/jpeg;base64,THUMB" });
    m.providePending(id, { nativeRef: true, nativeId: "nv1", name: "video-nv1.mp4", type: "video/mp4", size: 10 });
    for (let i = 0; i < 80; i++) await Promise.resolve();
    expect(sent[0][3]).toMatchObject({ url: "https://x/v.mp4", poster: "data:image/jpeg;base64,THUMB" });
  });

  it("a video picked in a browser gets its first frame on the message too (never waited for)", async () => {
    const sent = [];
    const m = createUploadManager({
      store: memoryUploadStore(),
      prepare: async (kind, clientId, f, { stamp }) => ({ blob: f, type: kind, label: "Video", name: f.name, path: `p/${stamp}`, metadata: {} }),
      upload: async () => ({ url: "https://x/w.mp4" }),
      makePoster: async () => "data:image/jpeg;base64,WEB",
      createObjectURL: () => null,
      revokeObjectURL: () => {},
    });
    await m.attach({ uid: "c", send: (...a) => sent.push(a) });
    m.enqueue({ kind: "video", clientId: "c", from: "coach", file: new File(["x"], "clip.mp4", { type: "video/mp4" }) });
    for (let i = 0; i < 120; i++) await Promise.resolve();
    expect(sent[0][3]).toMatchObject({ url: "https://x/w.mp4", poster: "data:image/jpeg;base64,WEB" });
  });

  it("the player is made inside the tap itself (flushSync), so iOS lets it play", () => {
    const src = readFileSync("src/components/Chat.jsx", "utf8");
    expect(src).toMatch(/flushSync\(\(\) => setPlaying\(true\)\)/);
    expect(readFileSync("src/lib/uploads/chatUploads.js", "utf8")).toMatch(/makePoster: \(file\) => videoPosterFrom\(file\)/);
  });
});
