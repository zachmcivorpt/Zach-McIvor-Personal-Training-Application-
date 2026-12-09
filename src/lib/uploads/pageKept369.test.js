// @vitest-environment jsdom
// #369: videos vanished mid-upload — the iPhone app's white-page checks
// replaced the page (a brand-new web view) while it was busy uploading.
import { describe, it, expect, vi } from "vitest";
import fs from "node:fs";
import path from "node:path";

vi.mock("../firebase", () => ({
  storage: { app: { options: { storageBucket: "bkt", appId: "app-1" } } },
  auth: { currentUser: { getIdToken: async () => "tok" } },
}));

const vc = fs.readFileSync(path.resolve(__dirname, "../../../ios/ApexCoach/ViewController.swift"), "utf8");
const mb = fs.readFileSync(path.resolve(__dirname, "../../../ios/ApexCoach/MediaBridge.swift"), "utf8");

describe("the page is never replaced under an upload (#369)", () => {
  it("every white-page check goes through replacePageUnlessUploading", () => {
    const alive = vc.slice(vc.indexOf("@objc private func checkPageAlive()"), vc.indexOf("private func pageLooksBlank("));
    expect(alive).not.toMatch(/rebuildWebView\(\)/);
    expect(alive.match(/replacePageUnlessUploading\(\)/g)).toHaveLength(2);
    const heal = vc.slice(vc.indexOf("private func healWhiteScreen()"), vc.indexOf("private func replacePageUnlessUploading()"));
    expect(heal).not.toMatch(/self\.rebuildWebView\(\)/);
    const guard = vc.slice(vc.indexOf("private func replacePageUnlessUploading()"), vc.indexOf("static func isWhite"));
    expect(guard).toMatch(/MediaBridge\.shared\.busy/);
    expect(guard).toMatch(/wakeWebKit\(\)/);
  });
  it("the app counts preparing, uploading and unsent native clips, and the page's own uploads", () => {
    expect(mb).toMatch(/preparing > 0 \|\| pageUploads > 0 \|\| !uploads\.isEmpty \|\| !streamers\.isEmpty \|\| !readyFiles\.isEmpty/);
    expect(mb).toMatch(/action == "pageUploads"/);
  });
  it("the page tells the app how many uploads are unfinished", async () => {
    const posts = [];
    window.webkit = { messageHandlers: { apexMedia: { postMessage: (b) => posts.push(b) } } };
    const { chatUploads } = await import("./chatUploads");
    await chatUploads.attach({ uid: "c1", send: () => {} });
    chatUploads.enqueuePending({ clientId: "c1", from: "client" });
    expect(posts.filter((p) => p.action === "pageUploads").at(-1)).toEqual({ action: "pageUploads", active: 1 });
    delete window.webkit;
  });
});
