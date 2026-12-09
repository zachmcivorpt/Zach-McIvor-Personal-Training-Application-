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
  it("#372 replaces #356's near-screen players: no player in the thread at all until tapped", () => {
    const { container } = render(<ChatVideo url="https://x/a.mp4" />);
    fire(true); // on screen: still only a picture (no IntersectionObserver used any more)
    expect(container.querySelector("video")).toBeNull();
    expect(container.querySelector('[aria-label="Play video"]')).not.toBeNull();
  });

  it("both chats render clips through ChatVideo, never a bare <video>", () => {
    for (const f of ["src/client/ClientApp.jsx", "src/coach/CoachMessages.jsx"]) {
      const src = readFileSync(f, "utf8");
      expect(src).toMatch(/<ChatVideo url=/);
      expect(src).not.toMatch(/<video src=\{`\$\{(m\.)?attachment\.url\}#t=0\.001`\}/);
    }
  });
});
