// #366: when iOS ends the page's process, reloading the same web view could
// stay white until a force-quit; webView.url is often gone by then.
import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";

const swift = fs.readFileSync(path.resolve(__dirname, "../../ios/ApexCoach/ViewController.swift"), "utf8");
const handler = swift.slice(swift.indexOf("func webViewWebContentProcessDidTerminate"), swift.indexOf("func webView(_ webView: WKWebView, didFailProvisionalNavigation"));

describe("page process ended (#366)", () => {
  it("opens a brand-new web view, never reloads the dead one (outside a purchase)", () => {
    expect(handler).toMatch(/rebuildWebView\(\)/);
    expect(handler).toMatch(/purchaseCover != nil \|\| purchaseSheetOpen/);
  });
  it("remembers the last page shown, so a lost URL doesn't open a white / wrong page", () => {
    expect(swift).toMatch(/wv\.observe\(\\\.url/);
    expect(swift).toMatch(/currentSitePage\(old\) \?\? lastGoodURL/);
  });
});
