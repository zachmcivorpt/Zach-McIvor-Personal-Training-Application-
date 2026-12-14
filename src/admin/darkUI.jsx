import { createContext } from "react";

// The /admin console's dark glass (#375, from the old console's #208 look):
// translucent panels with a hairline border and blur over a dark backdrop.
// Admin-only. A DarkPanel inside <AdminGlass> renders as glass.
const AdminGlassContext = createContext(false);
export function AdminGlass({ children }) {
  return <AdminGlassContext.Provider value={true}>{children}</AdminGlassContext.Provider>;
}

// Every token below reads a CSS variable whose fallback is the dark value
// (the variables are no longer set anywhere, so the fallback is what shows).
export const GLASS = {
  background: "var(--cg-glass-bg, rgba(255,255,255,0.045))",
  border: "var(--cg-glass-border, 1px solid rgba(255,255,255,0.09))",
  backdropFilter: "var(--cg-glass-blur, blur(18px))",
  WebkitBackdropFilter: "var(--cg-glass-blur, blur(18px))",
  boxShadow: "var(--cg-glass-shadow, inset 0 1px 0 rgba(255,255,255,0.06))",
};

// The page behind the glass: near-black, a soft blue glow top-right and
// bottom-left, and a faint 40px grid.
export const JARVIS_BACKDROP = {
  backgroundColor: "var(--cg-page, #050506)",
  backgroundImage:
    "var(--cg-page-image, radial-gradient(55% 35% at 85% 0%, rgba(47,143,255,0.06), transparent 70%), radial-gradient(45% 30% at 0% 100%, rgba(47,143,255,0.035), transparent 70%), linear-gradient(rgba(255,255,255,0.018) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.018) 1px, transparent 1px))",
  backgroundSize: "var(--cg-page-size, 100% 100%, 100% 100%, 40px 40px, 40px 40px)",
};

