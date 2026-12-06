// #338 (owner, 2026-12-06): the coach console has a Light / Dark switch.
// Dark is exactly as it was (the default). Light is white frosted glass:
// every coach colour token (GLASS, GLASS_BLUE, SHEET_GLASS, JARVIS_BACKDROP,
// HUD_GLASS, GLASS_HEADING_STYLE …) reads a CSS variable whose fallback IS
// the dark value, and `html.coach-light` (index.css) sets the light ones and
// maps the console's white text / white tints to ink. The choice is kept on
// this phone (like the client app's Appearance), never on the account.
import { useCallback, useEffect, useState } from "react";

export const COACH_THEME_KEY = "apexCoachTheme";
export const COACH_LIGHT_BG = "#FFFFFF";
export const COACH_DARK_BG = "#090909";

export function coachLightSaved(storage = typeof localStorage !== "undefined" ? localStorage : null) {
  try {
    return storage?.getItem(COACH_THEME_KEY) === "light";
  } catch {
    return false;
  }
}

function saveCoachLight(light) {
  try {
    localStorage.setItem(COACH_THEME_KEY, light ? "light" : "dark");
  } catch {
    /* private mode: the switch still works for this visit */
  }
}

// The page, the iPhone's top strip and theme-color follow the switch while
// the console is open; the class comes off when it closes (View as Client,
// sign out) so nothing else in the app is ever restyled.
export function applyCoachTheme(light) {
  if (typeof document === "undefined") return;
  document.documentElement.classList.toggle("coach-light", light);
  document.documentElement.style.backgroundColor = light ? COACH_LIGHT_BG : COACH_DARK_BG;
  try {
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", light ? COACH_LIGHT_BG : COACH_DARK_BG);
  } catch {
    /* no meta tag */
  }
  try {
    window.webkit?.messageHandlers?.apexTheme?.postMessage({ dark: !light, edgeToEdge: false });
  } catch {
    /* not in the iPhone app */
  }
}

export function useCoachTheme() {
  const [light, setLight] = useState(() => coachLightSaved());
  useEffect(() => {
    applyCoachTheme(light);
  }, [light]);
  useEffect(
    () => () => {
      if (typeof document !== "undefined") document.documentElement.classList.remove("coach-light");
    },
    []
  );
  const toggle = useCallback(() => {
    setLight((was) => {
      saveCoachLight(!was);
      return !was;
    });
  }, []);
  return [light, toggle];
}
