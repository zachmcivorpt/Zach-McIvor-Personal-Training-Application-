// @vitest-environment jsdom
//
// The iOS App Store build's status bar strip. The native WKWebView wrapper
// (ios/ApexCoach/ViewController.swift) leaves the strip above the page as its
// own background colour; NativeStatusBarSync posts which colour the screen
// needs over window.webkit.messageHandlers.apexTheme on every route change.
// `edgeToEdge` extends the web view up behind the status bar for the start
// screen's full-bleed photo only. Train Solo posts its own theme.
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { NativeStatusBarSync } from "./App";

afterEach(() => {
  cleanup();
  delete window.webkit;
});

function renderAt(path) {
  const postMessage = vi.fn();
  window.webkit = { messageHandlers: { apexTheme: { postMessage } } };
  render(
    <MemoryRouter initialEntries={[path]}>
      <NativeStatusBarSync />
    </MemoryRouter>
  );
  return postMessage;
}

describe("NativeStatusBarSync", () => {
  it("posts edgeToEdge:true on the start screen — the full-bleed photo", () => {
    expect(renderAt("/start")).toHaveBeenCalledWith({ dark: true, edgeToEdge: true });
  });

  it("the admin console (#375) gets a dark strip, pinned below the safe area", () => {
    document.head.innerHTML = '<meta name="theme-color" content="#FFFFFF">';
    expect(renderAt("/admin")).toHaveBeenCalledWith({ dark: true, edgeToEdge: false });
    expect(document.querySelector('meta[name="theme-color"]').getAttribute("content")).toBe("#090909");
  });

  it("legal pages get a light strip", () => {
    expect(renderAt("/legal/privacy-policy")).toHaveBeenCalledWith({ dark: false, edgeToEdge: false });
  });

  it("leaves Train Solo routes to SoloThemeProvider, which follows the Solo light/dark toggle", () => {
    expect(renderAt("/solo/home")).not.toHaveBeenCalled();
  });

  it("clears a stale pre-painted page colour once off '/'", () => {
    document.documentElement.style.backgroundColor = "#090909";
    renderAt("/start");
    expect(document.documentElement.style.backgroundColor).toBe("");
  });

  it("does not throw in a regular browser with no window.webkit", () => {
    expect(() =>
      render(
        <MemoryRouter initialEntries={["/start"]}>
          <NativeStatusBarSync />
        </MemoryRouter>
      )
    ).not.toThrow();
  });
});
