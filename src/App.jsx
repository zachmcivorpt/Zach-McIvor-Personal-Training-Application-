import { lazy, Suspense, useEffect, useState } from "react";
import { BrowserRouter, Routes, Route, Navigate, useLocation } from "react-router-dom";
import { Logo } from "./components/ui";
import { CLIENT_DARK_BG } from "./theme";
import LegalPage from "./legal/LegalPage";
import StartScreen from "./solo/StartScreen";
import SoloLaunchScreen from "./solo/SoloLaunchScreen";
import { adminPathCandidate, isAdminPath } from "./admin/adminPath";

// SoloRoutes (Train Solo — its own SoloAppProvider/Firebase session, see
// src/lib/SoloAppContext.jsx) is lazy so the start screen opens without it.
// The admin console (#375) is lazy too: no Train Solo member ever downloads
// its code. It lives only at a secret address (#376, src/admin/adminPath.js).
const loadSoloRoutes = () => import("./solo/SoloRoutes");
const SoloRoutes = lazy(loadSoloRoutes);
const AdminApp = lazy(() => import("./admin/AdminApp"));

// Same key as SoloAppContext's SOLO_SIGNED_IN_KEY, read here without
// importing Train Solo's code into the main bundle.
function soloSignedInOnThisPhone() {
  try {
    return localStorage.getItem("apexSoloSignedIn") === "1";
  } catch {
    return false;
  }
}
// A Train Solo member's phone (#165): Train Solo's code starts downloading
// at startup, and "/" goes straight to Train Solo.
if (soloSignedInOnThisPhone() || (typeof location !== "undefined" && location.pathname.startsWith("/solo"))) loadSoloRoutes().catch(() => {});

function AdminLoadingScreen() {
  return (
    // data-apex-loading: the iPhone app waits for a real screen before
    // uncovering the page after a purchase (#161).
    <div data-apex-loading="" className="w-full h-screen flex items-center justify-center" style={{ backgroundColor: CLIENT_DARK_BG }}>
      <Logo variant="mark" tone="white" className="w-10 h-10 opacity-25 animate-pulse" />
    </div>
  );
}

// <Navigate> draws nothing for a frame; the launch screen under it keeps
// that frame from being empty (#165).
function ToSolo() {
  return (
    <>
      <SoloLaunchScreen />
      <Navigate to="/solo/home" replace />
    </>
  );
}

// Signed in to Train Solo (#161): back into Train Solo — what the iPhone app
// opens after a purchase or a cold launch. Signed out: the start screen.
function RootRedirect() {
  return soloSignedInOnThisPhone() ? <ToSolo /> : <Navigate to="/start" replace />;
}

// Every address no route claims (#376). Only the secret admin address —
// checked by its hash, never by name — opens the admin console; anything
// else (including /admin) goes where an unknown page always has.
function UnknownPath() {
  const { pathname } = useLocation();
  const candidate = adminPathCandidate(pathname);
  const [checked, setChecked] = useState({ pathname: null, admin: false });
  useEffect(() => {
    if (!candidate) return undefined;
    let live = true;
    isAdminPath(pathname).then((admin) => live && setChecked({ pathname, admin }));
    return () => {
      live = false;
    };
  }, [pathname, candidate]);
  if (!candidate) return <RootRedirect />;
  // A moment while the address is checked: the normal launch screen, so a
  // wrong guess looks like any other page.
  if (checked.pathname !== pathname) return <SoloLaunchScreen />;
  if (!checked.admin) return <RootRedirect />;
  return (
    <Suspense fallback={<AdminLoadingScreen />}>
      <AdminApp />
    </Suspense>
  );
}

// The iOS App Store build (ios/ApexCoach/ViewController.swift) wraps this
// whole app in a bare WKWebView pinned below the safe area — the strip
// above it (status bar + notch) is that view's own background colour, which
// doesn't follow the page by itself. This tells native which colour the
// current screen needs. A no-op everywhere else (regular browser, Android)
// since window.webkit only exists inside that WKWebView.
//
// `edgeToEdge` tells native to extend the web view's frame up past the
// status bar/notch, for the start screen's full-bleed photo (/start) only.
export function NativeStatusBarSync() {
  const location = useLocation();
  useEffect(() => {
    // A saved copy of an older index.html can paint "/" dark before the app
    // loads; clear it once the app is anywhere else.
    if (location.pathname !== "/") document.documentElement.style.backgroundColor = "";
    // Train Solo has its own light/dark toggle, so it posts its own theme
    // from SoloThemeProvider (src/solo/SoloThemeContext.jsx) instead.
    if (location.pathname.startsWith("/solo")) return;
    // The full-bleed photo screen gets a dark strip, so an App Store build
    // without the edge-to-edge frame shows black above the photo, not white.
    // The admin console paints its own dark strip (AdminApp, #376).
    const fullBleed = location.pathname === "/start";
    const dark = fullBleed;
    try {
      window.webkit?.messageHandlers?.apexTheme?.postMessage({ dark, edgeToEdge: fullBleed });
    } catch {}
    try {
      const meta = document.querySelector('meta[name="theme-color"]');
      if (meta) meta.setAttribute("content", dark ? "#090909" : "#FFFFFF");
    } catch {}
  }, [location.pathname]);
  return null;
}

// Exported so a test can render it inside its own MemoryRouter at a chosen
// path (the real App() default export mounts its own BrowserRouter).
export function Routed() {
  return (
    <>
      <NativeStatusBarSync />
      <Routes>
        <Route path="/start" element={<StartScreen />} />
        {/* The start screen's chooser still links to /login (#375: Train
            Solo's screens are left exactly as they were); it opens Train
            Solo's sign-in. */}
        <Route path="/login" element={<Navigate to="/solo/login" replace />} />
        <Route path="/privacy" element={<Navigate to="/legal/privacy-policy" replace />} />
        <Route path="/legal/:slug" element={<LegalPage />} />
        <Route
          path="/solo/*"
          element={
            <Suspense fallback={<SoloLaunchScreen />}>
              <SoloRoutes />
            </Suspense>
          }
        />
        <Route path="/" element={<RootRedirect />} />
        <Route path="*" element={<UnknownPath />} />
      </Routes>
    </>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <Routed />
    </BrowserRouter>
  );
}
