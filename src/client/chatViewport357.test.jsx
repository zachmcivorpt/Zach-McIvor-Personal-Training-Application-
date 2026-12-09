// @vitest-environment jsdom
// #357: the white screen in the client chat when sending a video. The chat
// page was placed from the visual viewport over a full-screen backing in the
// chat's colour; while iOS's photo library is up the keyboard hides/returns
// and the page is paused, so the reading taken then could be nonsense and
// the chat went off screen — only the white backing showed.
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { chatViewport, chatPageStyle } from "./chatViewport";

const win = (vv, extra = {}) => ({ innerHeight: 844, visualViewport: vv, ...extra });

describe("chatViewport (#357)", () => {
  it("the iPhone app is always pinned with CSS — never a number", () => {
    const app = win({ offsetTop: 900, height: 0 }, { webkit: { messageHandlers: { apexTheme: {} } } });
    expect(chatViewport(app)).toBeNull();
    expect(chatPageStyle(null)).toEqual({ top: 0, bottom: 0 });
    // even a perfectly sane reading is ignored in the app
    expect(chatViewport(win({ offsetTop: 0, height: 500 }, { webkit: { messageHandlers: { apexTheme: {} } } }))).toBeNull();
  });
  it("Safari follows the area above the keyboard, but never an impossible reading", () => {
    expect(chatViewport(win({ offsetTop: 0, height: 500 }))).toEqual({ top: 0, height: 500 });
    expect(chatViewport(win({ offsetTop: 0, height: 0 }))).toBeNull(); // flat
    expect(chatViewport(win({ offsetTop: 0, height: 120 }))).toBeNull(); // too small to be a screen
    expect(chatViewport(win({ offsetTop: 700, height: 500 }))).toBeNull(); // off the page
    expect(chatViewport(win({ offsetTop: -40, height: 500 }))).toBeNull();
    expect(chatViewport(win(null))).toBeNull();
  });
});

vi.mock("../lib/AppContext", () => ({ useApp: () => ({ reactToMessage: vi.fn(), db: {} }) }));

describe("client chat on screen after a video pick (#357)", () => {
  afterEach(() => {
    cleanup();
    delete window.visualViewport;
    delete window.webkit;
  });
  it("a nonsense reading while the photo library is up never moves the chat off screen", async () => {
    window.webkit = { messageHandlers: { apexTheme: { postMessage() {} } } };
    window.visualViewport = Object.assign(new EventTarget(), { offsetTop: 0, height: 844 });
    const { MessagesSheet } = await import("./ClientApp");
    render(<MessagesSheet open onClose={() => {}} user={{ id: "c1" }} thread={[]} onSend={() => {}} coachName="Zach" />);
    const page = screen.getByTestId("client-chat");
    // iOS reports garbage while the picker is up, then the file arrives
    window.visualViewport.height = 0;
    window.visualViewport.offsetTop = 2000;
    act(() => window.visualViewport.dispatchEvent(new Event("resize")));
    fireEvent.change(document.body);
    expect(page.style.top).toBe("0px");
    expect(page.style.bottom).toBe("0px");
    expect(page.style.height).toBe("");
  });
});
