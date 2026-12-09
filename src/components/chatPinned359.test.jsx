// @vitest-environment jsdom
// #359: the chat "glitched up" — something in the list grew after it was
// drawn (a video learning its real portrait shape, a photo decoding, an
// upload bubble changing) and nothing put the reader back at the bottom.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render } from "@testing-library/react";
import React, { useRef } from "react";
import { useStickToBottom } from "./Chat";

let observers;
beforeEach(() => {
  observers = [];
  globalThis.ResizeObserver = class {
    constructor(cb) {
      this.cb = cb;
      this.targets = [];
      observers.push(this);
    }
    observe(t) {
      this.targets.push(t);
    }
    disconnect() {
      this.targets = [];
    }
  };
  vi.spyOn(window, "requestAnimationFrame").mockImplementation((fn) => {
    fn();
    return 1;
  });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  delete globalThis.ResizeObserver;
});

function List({ n }) {
  const ref = useRef(null);
  useStickToBottom(ref, [n]);
  return (
    <div ref={ref} data-testid="list">
      {Array.from({ length: n }, (_, i) => (
        <div key={i}>row {i}</div>
      ))}
    </div>
  );
}

function setGeometry(el, { scrollHeight, clientHeight }) {
  Object.defineProperty(el, "scrollHeight", { value: scrollHeight, configurable: true });
  Object.defineProperty(el, "clientHeight", { value: clientHeight, configurable: true });
}

describe("chat stays pinned when the content grows (#359)", () => {
  it("a row growing later (a video's real shape) keeps the reader at the bottom", () => {
    const { getByTestId } = render(<List n={3} />);
    const list = getByTestId("list");
    expect(observers.at(-1).targets).toHaveLength(3); // every row watched
    setGeometry(list, { scrollHeight: 2000, clientHeight: 600 });
    list.scrollTop = 1400; // at the bottom
    act(() => list.dispatchEvent(new Event("scroll")));
    // a portrait video loads: the list grows by 400px
    setGeometry(list, { scrollHeight: 2400, clientHeight: 600 });
    act(() => observers.at(-1).cb([]));
    expect(list.scrollTop).toBe(2400);
  });

  it("never pulls a reader who scrolled up back down", () => {
    const { getByTestId } = render(<List n={3} />);
    const list = getByTestId("list");
    setGeometry(list, { scrollHeight: 2000, clientHeight: 600 });
    list.scrollTop = 300; // reading older messages
    act(() => list.dispatchEvent(new Event("scroll")));
    setGeometry(list, { scrollHeight: 2400, clientHeight: 600 });
    act(() => observers.at(-1).cb([]));
    expect(list.scrollTop).toBe(300);
  });

  it("new rows are watched too", async () => {
    const { rerender } = render(<List n={2} />);
    rerender(<List n={4} />);
    await act(async () => {}); // MutationObserver callback
    expect(observers.at(-1).targets).toHaveLength(4);
  });
});
