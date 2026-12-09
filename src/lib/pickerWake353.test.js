// #353 (owner, 2026-12-08): the photo library picker is a sheet the web view
// presents from ViewController; like Apple's sheets (#166) it can leave
// WebKit's drawing frozen — a white page. The iPhone app wakes WebKit when
// any sheet it presented closes: a wake only, never a reload or a new web
// view (the video upload is running on the page).
import { describe, expect, it } from "vitest";
import { readFileSync } from "fs";
import { resolve } from "path";

const swift = readFileSync(resolve(__dirname, "../../ios/ApexCoach/ViewController.swift"), "utf8");
const body = swift.slice(swift.indexOf("override func dismiss(animated flag: Bool"), swift.indexOf("// Makes WebKit draw the page again after Apple's sheet"));

describe("#353 wake WebKit after the photo / file picker", () => {
  it("wakes WebKit when a sheet presented from the app closes, after the caller's completion", () => {
    expect(body).toMatch(/super\.dismiss\(animated: flag\)/);
    expect(body).toMatch(/completion\?\(\)/);
    expect(body).toMatch(/wakeWebKit\(\)/);
    expect(body).toMatch(/\[0\.5, 1\.5\]/);
  });

  it("never reloads or replaces the web view (the upload keeps running), and leaves the purchase flow alone", () => {
    expect(body).not.toMatch(/rebuildWebView|reattachWebView|loadSite|reload/);
    expect(body).toMatch(/guard purchaseCover == nil, !purchaseSheetOpen/);
  });

  it("the page itself is not nudged on file picks (#351: no transform on <html>)", () => {
    const main = readFileSync(resolve(__dirname, "../main.jsx"), "utf8");
    expect(main).not.toMatch(/setupRepaintAfterPicker/);
  });
});

describe("#358 the wake runs however the photo library closes", () => {
  it("every sheet presented from the app is watched until it's gone, then WebKit is woken (wake only)", () => {
    const watch = swift.slice(swift.indexOf("override func present(_ viewControllerToPresent"), swift.indexOf("// Makes WebKit draw the page again after Apple's sheet"));
    expect(watch).toMatch(/super\.present\(viewControllerToPresent, animated: flag, completion: completion\)/);
    expect(watch).toMatch(/presentedViewController == nil/);
    expect(watch).toMatch(/self\.wakeAfterSheet\(\)/);
    expect(watch).toMatch(/RunLoop\.main\.add\(timer, forMode: \.common\)/);
    expect(watch).not.toMatch(/rebuildWebView|reattachWebView|loadSite|reload\(/);
  });
});

describe("#362 the wake never runs without a sheet, and once per close", () => {
  it("dismiss wakes only if a sheet was presented; repeat wakes within 2 s are dropped", () => {
    expect(body).toMatch(/let hadSheet = presentedViewController != nil/);
    expect(body).toMatch(/if hadSheet \{ self\?\.wakeAfterSheet\(\) \}/);
    expect(body).toMatch(/timeIntervalSince\(last\) < 2/);
  });
});
