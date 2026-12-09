// #364: the white screen still came back after #363. The iPhone app now
// watches what's really on screen and heals a white page by itself.
import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";

const swift = fs.readFileSync(path.resolve(__dirname, "../../ios/ApexCoach/ViewController.swift"), "utf8");

describe("white-screen watch (#364)", () => {
  it("starts with the app and checks the real screen every 1.5 s", () => {
    expect(swift).toMatch(/loadSite\(\)\s*\n\s*startWhiteWatch\(\)/);
    expect(swift).toMatch(/Timer\(timeInterval: 1\.5, repeats: true\)/);
    expect(swift).toMatch(/func whiteWatchTick\(\)[\s\S]*?screenPicture\(\)/);
  });
  it("only acts on all-white twice in a row, never on a loading screen, a sheet or a purchase", () => {
    const tick = swift.slice(swift.indexOf("private func whiteWatchTick()"), swift.indexOf("private func healWhiteScreen()"));
    expect(tick).toMatch(/whiteStrikes >= 2/);
    expect(tick).toMatch(/isOneColour\(cg\)/); // any flat colour since #370 (dark mode blank is black)
    expect(tick).toMatch(/data-apex-loading/);
    expect(tick).toMatch(/presentedViewController == nil/);
    expect(tick).toMatch(/purchaseCover == nil, !purchaseSheetOpen/);
  });
  it("heals: wake + re-attach, then a fresh web view on the same page at most once per 30 s", () => {
    const heal = swift.slice(swift.indexOf("private func healWhiteScreen()"), swift.indexOf("static func isWhite"));
    expect(heal).toMatch(/wakeWebKit\(\)[\s\S]*reattachWebView\(\)/);
    expect(heal).toMatch(/< 30/);
    expect(heal).toMatch(/rebuildWebView\(\)/);
  });
});
