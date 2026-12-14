// Bridge for the iOS App Store build only. That build is a bare WKWebView
// (ios/ApexCoach/ViewController.swift) with no Push API support, so its
// AppDelegate gets an APNs/FCM token natively and hands it to this app the
// only way it can: calling a global function on `window` after evaluating
// JS in the webview. This file just needs to exist and be imported once
// (see main.jsx) so that function is there by the time native calls it.
//
// On every other build (regular browser, Android TWA) this module does
// nothing — nobody ever calls window.__apexNativePush.setToken.
import { onAuthStateChanged } from "firebase/auth";
import { saveSoloNativeFcmToken } from "./push";
import { soloAuth } from "./firebase";

// Train Solo signs in on its own auth instance (soloAuth). The device's
// latest token is kept and saved onto the Solo account whenever one is
// signed in (Coaching's own token path was removed with Coaching, #375).
let currentSoloUid = null;
let latestToken = null;

onAuthStateChanged(soloAuth, (user) => {
  currentSoloUid = user?.uid || null;
  if (currentSoloUid && latestToken) saveSoloNativeFcmToken(currentSoloUid, latestToken);
});

if (typeof window !== "undefined") {
  window.__apexNativePush = {
    setToken(token) {
      if (!token) return;
      latestToken = token;
      if (currentSoloUid) saveSoloNativeFcmToken(currentSoloUid, token);
    },
  };
}
