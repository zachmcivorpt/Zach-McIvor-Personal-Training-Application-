// The admin console's two looks (#377, owner: "futuristic glass morphism,
// black and white options"): Black (default) and White, picked in the
// sidebar and kept on this device only (`apexAdminTheme`). Every new admin
// screen reads its colours from these tokens (useAdminTheme), never a bare
// hex; the older screens (categories, branding, subscriptions, exercises,
// the workout editor) are mapped by the html.admin-light / html.admin-dark
// rules in index.css, set only while the console is open.
import { createContext, useContext, useEffect, useState } from "react";

export const ADMIN_THEME_KEY = "apexAdminTheme";
const BLUE = "#2F8FFF";

const GRID = (c) => `linear-gradient(${c} 1px, transparent 1px), linear-gradient(90deg, ${c} 1px, transparent 1px)`;

export const ADMIN_THEMES = {
  dark: {
    name: "dark",
    dark: true,
    page: "#050506",
    pageImage: `radial-gradient(60% 45% at 88% -8%, rgba(47,143,255,0.13), transparent 70%), radial-gradient(50% 40% at -8% 108%, rgba(47,143,255,0.08), transparent 70%), radial-gradient(40% 30% at 50% 50%, rgba(255,255,255,0.025), transparent 70%), ${GRID("rgba(255,255,255,0.025)")}`,
    pageSize: "100% 100%, 100% 100%, 100% 100%, 48px 48px, 48px 48px",
    text: "#F5F6F8",
    muted: "rgba(245,246,248,0.58)",
    faint: "rgba(245,246,248,0.34)",
    line: "rgba(255,255,255,0.08)",
    glassBg: "linear-gradient(180deg, rgba(255,255,255,0.075) 0%, rgba(255,255,255,0.028) 100%)",
    glassBorder: "1px solid rgba(255,255,255,0.10)",
    glassShadow: "inset 0 1px 0 rgba(255,255,255,0.10), 0 28px 56px -32px rgba(0,0,0,0.95)",
    glassBlur: "blur(24px) saturate(160%)",
    railBg: "linear-gradient(180deg, rgba(255,255,255,0.05) 0%, rgba(255,255,255,0.018) 100%)",
    insetBg: "rgba(255,255,255,0.045)",
    insetBorder: "rgba(255,255,255,0.10)",
    focus: "rgba(255,255,255,0.42)",
    hover: "rgba(255,255,255,0.06)",
    pill: "rgba(255,255,255,0.10)",
    inverseBg: "#FFFFFF",
    inverseText: "#0A0A0B",
    accent: BLUE,
    accentSoft: "rgba(47,143,255,0.16)",
    accentGlow: "0 0 0 1px rgba(47,143,255,0.55), 0 0 22px rgba(47,143,255,0.35)",
    danger: "#FF5A52",
    dangerSoft: "rgba(255,90,82,0.12)",
    coverBg: "radial-gradient(80% 90% at 80% 0%, rgba(47,143,255,0.28), transparent 70%), linear-gradient(160deg, #1A1C22 0%, #0B0C0F 100%)",
    scrim: "rgba(0,0,0,0.6)",
    strip: "#050506",
  },
  light: {
    name: "light",
    dark: false,
    page: "#FFFFFF",
    pageImage: `radial-gradient(60% 45% at 92% -6%, rgba(150,156,170,0.22), transparent 70%), radial-gradient(55% 42% at -6% 60%, rgba(150,156,170,0.16), transparent 70%), radial-gradient(50% 38% at 80% 105%, rgba(47,143,255,0.07), transparent 70%), ${GRID("rgba(11,12,16,0.03)")}`,
    pageSize: "100% 100%, 100% 100%, 100% 100%, 48px 48px, 48px 48px",
    text: "#0B0C10",
    muted: "rgba(11,12,16,0.56)",
    faint: "rgba(11,12,16,0.36)",
    line: "rgba(11,12,16,0.08)",
    glassBg: "linear-gradient(180deg, rgba(255,255,255,0.86) 0%, rgba(255,255,255,0.55) 100%)",
    glassBorder: "1px solid rgba(255,255,255,0.95)",
    glassShadow: "0 0 0 0.5px rgba(11,12,16,0.08), 0 20px 44px -24px rgba(16,18,24,0.30), inset 0 1px 0 #FFFFFF",
    glassBlur: "blur(24px) saturate(180%)",
    railBg: "linear-gradient(180deg, rgba(255,255,255,0.80) 0%, rgba(255,255,255,0.55) 100%)",
    insetBg: "rgba(11,12,16,0.035)",
    insetBorder: "rgba(11,12,16,0.09)",
    focus: "rgba(11,12,16,0.40)",
    hover: "rgba(11,12,16,0.045)",
    pill: "rgba(11,12,16,0.07)",
    inverseBg: "#0B0C10",
    inverseText: "#FFFFFF",
    accent: BLUE,
    accentSoft: "rgba(47,143,255,0.12)",
    accentGlow: "0 0 0 1px rgba(47,143,255,0.5), 0 0 18px rgba(47,143,255,0.22)",
    danger: "#E5342B",
    dangerSoft: "rgba(229,52,43,0.08)",
    coverBg: "radial-gradient(80% 90% at 80% 0%, rgba(47,143,255,0.22), transparent 70%), linear-gradient(160deg, #20232B 0%, #0B0C10 100%)",
    scrim: "rgba(240,241,244,0.6)",
    strip: "#FFFFFF",
  },
};

export function readAdminTheme() {
  try {
    return localStorage.getItem(ADMIN_THEME_KEY) === "light" ? "light" : "dark";
  } catch {
    return "dark";
  }
}

// The chosen look, saved on the device, and the html class the older
// screens' CSS keys off (removed when the console closes, so nothing else
// in the app is ever restyled).
export function useAdminThemeState() {
  const [name, setName] = useState(readAdminTheme);
  useEffect(() => {
    try {
      localStorage.setItem(ADMIN_THEME_KEY, name);
    } catch {}
    const root = document.documentElement;
    root.classList.toggle("admin-light", name === "light");
    root.classList.toggle("admin-dark", name !== "light");
    const t = ADMIN_THEMES[name];
    const meta = document.querySelector('meta[name="theme-color"]');
    meta?.setAttribute("content", t.strip);
    try {
      window.webkit?.messageHandlers?.apexTheme?.postMessage({
        dark: t.dark,
        edgeToEdge: false,
      });
    } catch {}
  }, [name]);
  useEffect(
    () => () => {
      document.documentElement.classList.remove("admin-light", "admin-dark");
    },
    []
  );
  return [name, setName];
}

export const AdminThemeContext = createContext(ADMIN_THEMES.dark);
export const useAdminTheme = () => useContext(AdminThemeContext);

// One frosted-glass surface, the same everywhere in the console.
export function glass(t, extra) {
  return {
    background: t.glassBg,
    border: t.glassBorder,
    boxShadow: t.glassShadow,
    backdropFilter: t.glassBlur,
    WebkitBackdropFilter: t.glassBlur,
    ...extra,
  };
}

export function pageBackdrop(t) {
  return {
    backgroundColor: t.page,
    backgroundImage: t.pageImage,
    backgroundSize: t.pageSize,
    color: t.text,
  };
}
