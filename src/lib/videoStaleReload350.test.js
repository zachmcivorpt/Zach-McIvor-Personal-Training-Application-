// @vitest-environment jsdom
//
// Register #350: picking a video loads the compressor (mediabunny) on demand.
// In the iPhone app's saved copy of an older release that file is gone, and
// index.html's stale-copy guard reloaded the whole app under the person — a
// white page and the upload lost. Optional loads must never reload the page;
// the clip is sent as it is instead.
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const loader = vi.hoisted(() => ({ fail: true, calls: 0 }));
vi.mock("./optionalImport", async (orig) => {
  const real = await orig();
  return {
    ...real,
    loadMediabunny: () => {
      loader.calls++;
      return loader.fail ? Promise.reject(new Error("404")) : Promise.resolve({});
    },
  };
});

import { optionalImport } from "./optionalImport";
import { maybeCompressVideo, ensureFastStart } from "./videoCompress";

const html = readFileSync("index.html", "utf8");
const guard = html.match(/<script>\s*(\(function \(\) \{\s*var KEY = "apexStaleCopyReload"[\s\S]*?\}\)\(\);)\s*<\/script>/)[1];

describe("stale-copy guard and optional loads (#350)", () => {
  let reload;
  beforeEach(() => {
    sessionStorage.clear();
    window.__apexQuietLoads = 0;
    reload = vi.fn();
    Object.defineProperty(window, "location", { configurable: true, value: { ...window.location, reload } });
    new Function(guard)();
  });

  it("a missing file during an optional load never reloads the page", () => {
    window.__apexQuietLoads = 1;
    const ev = new Event("vite:preloadError", { cancelable: true });
    window.dispatchEvent(ev);
    const s = document.createElement("link");
    s.href = "https://example.com/assets/mediabunny-OLD.js";
    document.head.appendChild(s);
    s.dispatchEvent(new Event("error"));
    expect(reload).not.toHaveBeenCalled();
    // Not prevented: Vite rejects the import, so the caller can carry on.
    expect(ev.defaultPrevented).toBe(false);
  });

  it("a lazy screen's missing code still reloads (#121 unchanged)", () => {
    window.__apexQuietLoads = 0;
    const ev = new Event("vite:preloadError", { cancelable: true });
    window.dispatchEvent(ev);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("optionalImport marks the load while it runs and rejects when nothing loaded", async () => {
    let during;
    await optionalImport(async () => {
      during = window.__apexQuietLoads;
      return { ok: true };
    });
    expect(during).toBe(1);
    expect(window.__apexQuietLoads).toBe(0);
    await expect(optionalImport(async () => undefined)).rejects.toThrow();
    await expect(optionalImport(() => Promise.reject(new Error("404")))).rejects.toThrow("404");
    expect(window.__apexQuietLoads).toBe(0);
  });
});

describe("video upload when the compressor can't load (#350)", () => {
  beforeEach(() => {
    loader.fail = true;
    loader.calls = 0;
    window.VideoEncoder = class {};
    window.VideoDecoder = class {};
    window.MediaRecorder = class {
      static isTypeSupported() {
        return true;
      }
    };
  });
  afterEach(() => {
    delete window.VideoEncoder;
    delete window.VideoDecoder;
    delete window.MediaRecorder;
  });

  it("sends the original clip straight away, not the slow playback re-record", async () => {
    const file = new File([new Uint8Array(9 * 1024 * 1024)], "clip.mov", { type: "video/quicktime" });
    const created = vi.spyOn(document, "createElement");
    const out = await maybeCompressVideo(file);
    expect(loader.calls).toBe(1);
    expect(out).toBe(file);
    expect(created).not.toHaveBeenCalledWith("video");
    created.mockRestore();
  });

  it("fast start never needs the compressor (#352: moves the index by reference)", async () => {
    // mdat before moov
    const box = (type, len) => {
      const b = new Uint8Array(len);
      new DataView(b.buffer).setUint32(0, len);
      b.set([...type].map((c) => c.charCodeAt(0)), 4);
      return b;
    };
    const file = new File([box("ftyp", 16), box("mdat", 32), box("moov", 16)], "a.mp4", { type: "video/mp4" });
    const out = await ensureFastStart(file);
    expect(out.size).toBe(file.size);
    expect(out.type).toBe("video/mp4");
    expect(loader.calls).toBe(0);
  });
});
