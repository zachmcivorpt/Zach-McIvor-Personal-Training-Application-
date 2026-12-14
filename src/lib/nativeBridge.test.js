// @vitest-environment jsdom
//
// The native push token goes onto the signed-in Train Solo account only
// (its own soloAuth). Coaching's token path was removed with Coaching (#375).
import { beforeEach, describe, expect, it, vi } from "vitest";

const authStateCallbacks = [];
vi.mock("firebase/auth", () => ({
  onAuthStateChanged: (_auth, cb) => {
    authStateCallbacks.push(cb);
    return () => {};
  },
}));

const saveSoloNativeFcmToken = vi.fn();
vi.mock("./push", () => ({ saveSoloNativeFcmToken }));
vi.mock("./firebase", () => ({ soloAuth: {} }));

describe("nativeBridge push token", () => {
  beforeEach(() => {
    vi.resetModules();
    authStateCallbacks.length = 0;
    saveSoloNativeFcmToken.mockClear();
  });

  it("ignores an empty/missing token", async () => {
    await import("./nativeBridge.js");
    authStateCallbacks[0]({ uid: "solo-1" });
    window.__apexNativePush.setToken(null);
    window.__apexNativePush.setToken("");
    expect(saveSoloNativeFcmToken).not.toHaveBeenCalled();
  });

  it("saves the device token onto a signed-in Train Solo account, held until one signs in", async () => {
    await import("./nativeBridge.js");
    window.__apexNativePush.setToken("tok-solo");
    expect(saveSoloNativeFcmToken).not.toHaveBeenCalled();
    authStateCallbacks[0]({ uid: "solo-1" });
    expect(saveSoloNativeFcmToken).toHaveBeenCalledWith("solo-1", "tok-solo");
    authStateCallbacks[0](null);
    saveSoloNativeFcmToken.mockClear();
    window.__apexNativePush.setToken("tok-2");
    expect(saveSoloNativeFcmToken).not.toHaveBeenCalled();
  });
});
