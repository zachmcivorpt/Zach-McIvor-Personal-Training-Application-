// @vitest-environment jsdom
// #349 (owner, 2026-12-08): white page on the iPhone right after picking a
// video. The picker sheet can freeze WebKit's drawing (like Apple's sheets,
// #166). The native app wakes WebKit when any sheet it presented closes; the
// page also nudges a repaint the moment a file is picked.
import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "fs";
import { resolve } from "path";
import { setupRepaintAfterPicker } from "./repaintAfterPicker";

describe("#349 repaint after the photo / file picker", () => {
  it("picking a file nudges a repaint now and again later; other inputs don't", () => {
    vi.useFakeTimers();
    const raf = vi.spyOn(window, "requestAnimationFrame").mockImplementation((cb) => cb());
    const off = setupRepaintAfterPicker(document);
    const file = document.createElement("input");
    file.type = "file";
    const text = document.createElement("input");
    document.body.append(file, text);
    text.dispatchEvent(new Event("change", { bubbles: true }));
    expect(raf).not.toHaveBeenCalled();
    file.dispatchEvent(new Event("change", { bubbles: true }));
    vi.advanceTimersByTime(2000);
    expect(raf).toHaveBeenCalledTimes(6); // 3 nudges × 2 frames
    expect(document.documentElement.style.transform).toBe("");
    off();
    raf.mockRestore();
    vi.useRealTimers();
  });

  it("main.jsx sets it up at startup", () => {
    expect(readFileSync(resolve(__dirname, "../main.jsx"), "utf8")).toMatch(/setupRepaintAfterPicker\(\)/);
  });

  it("the iPhone app wakes WebKit when a sheet it presented closes — never reloads", () => {
    const swift = readFileSync(resolve(__dirname, "../../ios/ApexCoach/ViewController.swift"), "utf8");
    const body = swift.slice(swift.indexOf("override func dismiss(animated flag: Bool"), swift.indexOf("// Makes WebKit draw the page again after Apple's sheet"));
    expect(body).toMatch(/super\.dismiss\(animated: flag\)/);
    expect(body).toMatch(/completion\?\(\)/);
    expect(body).toMatch(/wakeWebKit\(\)/);
    expect(body).not.toMatch(/rebuildWebView|reattachWebView|loadSite|reload/);
    expect(body).toMatch(/guard purchaseCover == nil, !purchaseSheetOpen/);
  });
});
