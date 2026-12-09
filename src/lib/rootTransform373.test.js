// @vitest-environment jsdom
// #373 — the blank screen after the second video. The iPhone app's wake-up
// (`wakeWebKit`) set `transform: translateZ(0)` on <html> and cleared it two
// animation frames later; an undrawn page runs no frames, so it stayed. A
// transform on <html> becomes the frame for every `position: fixed` screen:
// the full-screen chat was laid out against the whole page and pushed off
// the screen (measured in Chromium: 1,331 px up). #351 had removed the same
// nudge from the page for the same symptom; the native copy was left in.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { setupRootTransformGuard } from "./rootTransformGuard";

const swift = readFileSync(resolve(__dirname, "../../ios/ApexCoach/ViewController.swift"), "utf8");
const flush = () => new Promise((r) => setTimeout(r, 0));

describe("never a transform left on <html> (#373)", () => {
  it("the app's wake-up no longer puts a transform on <html> (only clears one)", () => {
    const wake = swift.slice(swift.indexOf("private func wakeWebKit()"), swift.indexOf("private func manageSheetDidFinish()"));
    expect(wake).not.toMatch(/translateZ/);
    expect(wake).not.toMatch(/transform='/);
    expect(wake).toMatch(/removeProperty\('transform'\)/);
    expect(swift).not.toMatch(/documentElement\.style;s\.transform/);
  });

  it("the page clears a transform someone leaves on <html> (older app builds), on a timer — no frames needed", async () => {
    const timers = [];
    const stop = setupRootTransformGuard(document, { setTimer: (fn) => timers.push(fn) });
    // exactly what builds up to 1.0.6 run after the photo library closes; the
    // two animation frames that would clear it never come on an undrawn page
    document.documentElement.style.transform = "translateZ(0)";
    await flush();
    expect(timers).toHaveLength(1);
    timers[0]();
    expect(document.documentElement.style.transform).toBe("");
    stop();
  });

  it("is installed at start-up", () => {
    const main = readFileSync(resolve(__dirname, "../main.jsx"), "utf8");
    expect(main).toMatch(/setupRootTransformGuard\(\)/);
  });
});
