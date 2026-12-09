// @vitest-environment jsdom
// #356: a chat video player exists only while it's near the screen, so a
// long thread of clips never holds a media player per clip in the page's
// memory (the iPhone killed the page: white screen). A playing clip is
// never unloaded; the black box keeps the clip's own shape.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { act, cleanup, fireEvent, render } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { ChatVideo } from "./Chat";

let observers = [];
beforeEach(() => {
  observers = [];
  globalThis.IntersectionObserver = class {
    constructor(cb, opts) {
      this.cb = cb;
      this.opts = opts;
      observers.push(this);
    }
    observe() {}
    disconnect() {}
  };
});
afterEach(() => {
  cleanup();
  delete globalThis.IntersectionObserver;
});
const fire = (isIntersecting) => act(() => observers.forEach((o) => o.cb([{ isIntersecting }])));

describe("ChatVideo (#356)", () => {
  it("no player until near the screen; unloaded again when it leaves paused; kept while playing", () => {
    const { container } = render(<ChatVideo url="https://x/a.mp4" />);
    expect(container.querySelector("video")).toBeNull();
    expect(observers[0].opts.rootMargin).toBe("600px 0px");
    fire(true);
    const v = container.querySelector("video");
    expect(v.getAttribute("src")).toBe("https://x/a.mp4#t=0.001");
    expect(v.getAttribute("preload")).toBe("metadata");
    // its shape is remembered for the placeholder
    Object.defineProperty(v, "videoWidth", { value: 1080 });
    Object.defineProperty(v, "videoHeight", { value: 1920 });
    fireEvent.loadedMetadata(v);
    // playing: never unloaded
    Object.defineProperty(v, "paused", { value: false, configurable: true });
    fire(false);
    expect(container.querySelector("video")).toBe(v);
    Object.defineProperty(v, "paused", { value: true, configurable: true });
    fire(false);
    expect(container.querySelector("video")).toBeNull();
    // #371: the box never changes while the chat is open (no jump) …
    expect(container.querySelector('[data-testid="chat-video"]').style.aspectRatio).toBe("0.75 / 1");
    // … the clip's shape is kept for the next open.
    cleanup();
    const again = render(<ChatVideo url="https://x/a.mp4" />);
    expect(again.container.querySelector('[data-testid="chat-video"]').style.aspectRatio).toBe(`${1080 / 1920} / 1`);
  });

  it("both chats render clips through ChatVideo, never a bare <video>", () => {
    for (const f of ["src/client/ClientApp.jsx", "src/coach/CoachMessages.jsx"]) {
      const src = readFileSync(f, "utf8");
      expect(src).toMatch(/<ChatVideo url=/);
      expect(src).not.toMatch(/<video src=\{`\$\{(m\.)?attachment\.url\}#t=0\.001`\}/);
    }
  });
});
