import { useCallback, useEffect, useState } from "react";
import { Dumbbell, LayoutGrid, LogOut, Moon, Palette, Rows3, Sparkles, Sun, Tags } from "lucide-react";
import { Toast, CardSurfaceContext } from "../components/ui";
import { ApexMarkSvg } from "../components/LoginHero";
import { AdminProvider, useAdmin } from "./AdminContext";
import { ADMIN_THEMES, AdminThemeContext, glass, pageBackdrop, readAdminTheme, useAdminTheme, useAdminThemeState } from "./adminTheme";
import { Eyebrow, Segmented } from "./AdminUI";
import AdminOverview from "./AdminOverview";
import ProgramsPage from "./ProgramStudio";
import { AdminSoloBranding, AdminSoloCategories, AdminSoloSubscriptions } from "./AdminTrainSolo";
import AdminExercises from "./AdminExercises";

// The APEX admin console (#375): the owner's own, separate login for
// creating, editing, organising and publishing Train Solo programs.
// Reached only at its secret address (#376, adminPath.js) — no Train Solo
// screen links here — and every write it makes is refused by firestore.rules
// for anyone but an admin. Sign-in and the console share that one address, so
// the address bar never shows anything but it.
// #377: futuristic glass in Black or White (adminTheme.js), a sidebar, an
// Overview and the step-by-step program studio (ProgramStudio.jsx).
export default function AdminApp() {
  useAdminPageChrome();
  const [themeName, setThemeName] = useAdminThemeState();
  const t = ADMIN_THEMES[themeName];
  return (
    <AdminThemeContext.Provider value={t}>
      <AdminProvider>
        <AdminGate themeName={themeName} setThemeName={setThemeName} />
      </AdminProvider>
    </AdminThemeContext.Provider>
  );
}

// Keep search engines off the page and title it plainly. The iPhone strip
// and theme colour follow the chosen look (useAdminThemeState).
function useAdminPageChrome() {
  useEffect(() => {
    try {
      window.webkit?.messageHandlers?.apexTheme?.postMessage({
        dark: ADMIN_THEMES[readAdminTheme()].dark,
        edgeToEdge: false,
      });
    } catch {}
    const theme = document.querySelector('meta[name="theme-color"]');
    const before = theme?.getAttribute("content");
    const robots = document.createElement("meta");
    robots.name = "robots";
    robots.content = "noindex, nofollow";
    document.head.appendChild(robots);
    const title = document.title;
    document.title = "APEX";
    return () => {
      robots.remove();
      document.title = title;
      if (theme && before != null) theme.setAttribute("content", before);
    };
  }, []);
}

// The vector APEX mark: drawn white, shown in ink on White.
function Mark({ width = 30 }) {
  const t = useAdminTheme();
  return (
    <span style={{ display: "inline-block", filter: t.dark ? "none" : "invert(1)" }}>
      <ApexMarkSvg width={width} glow={t.dark} />
    </span>
  );
}

function Splash() {
  const t = useAdminTheme();
  return (
    // data-apex-loading: a loading frame, never taken for a blank page by the
    // iPhone app's screen check.
    <div data-apex-loading="" className="w-full h-screen flex items-center justify-center" style={pageBackdrop(t)}>
      <span className="opacity-30 animate-pulse">
        <Mark width={40} />
      </span>
    </div>
  );
}

function AdminGate({ themeName, setThemeName }) {
  const { sessionLoading, isAdmin } = useAdmin();
  if (sessionLoading) return <Splash />;
  return isAdmin ? <AdminShell themeName={themeName} setThemeName={setThemeName} /> : <AdminLogin themeName={themeName} setThemeName={setThemeName} />;
}

function ThemeSwitch({ themeName, setThemeName, className = "" }) {
  return (
    <Segmented
      ariaLabel="Theme"
      size="sm"
      className={className}
      value={themeName}
      onChange={setThemeName}
      options={[
        { value: "dark", label: "Black", icon: Moon },
        { value: "light", label: "White", icon: Sun },
      ]}
    />
  );
}

export function AdminLogin({ themeName = "dark", setThemeName = () => {} }) {
  const t = useAdminTheme();
  const { login } = useAdmin();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    if (busy) return;
    setError("");
    setBusy(true);
    try {
      await login(email, password);
    } catch (err) {
      setError(err.message || "Couldn't sign in.");
    } finally {
      setBusy(false);
    }
  }

  const field = {
    backgroundColor: t.insetBg,
    border: `1px solid ${t.insetBorder}`,
    color: t.text,
  };
  const label = "block text-[10.5px] font-semibold tracking-[0.18em] uppercase mb-2";
  return (
    <div className="w-full min-h-screen flex flex-col items-center justify-center px-6 pt-safe" style={pageBackdrop(t)}>
      <form onSubmit={submit} className="w-full max-w-[380px] rounded-[28px] p-7 md:p-8" style={glass(t)} data-testid="admin-login">
        <div className="flex flex-col items-center gap-2 mb-7">
          <Mark width={46} />
          <Eyebrow className="mt-3">Admin console</Eyebrow>
          <h1 className="text-[22px] font-semibold tracking-tight" style={{ color: t.text }}>
            Sign in
          </h1>
          <p className="text-xs text-center" style={{ color: t.muted }}>
            Train Solo program management. Admin accounts only.
          </p>
        </div>
        <div className="space-y-4">
          <label className="block">
            <span className={label} style={{ color: t.faint }}>
              Email
            </span>
            <input
              type="email"
              autoComplete="username"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              className="w-full h-11 rounded-xl px-3.5 text-sm outline-none"
              style={field}
            />
          </label>
          <label className="block">
            <span className={label} style={{ color: t.faint }}>
              Password
            </span>
            <input
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              className="w-full h-11 rounded-xl px-3.5 text-sm outline-none"
              style={field}
            />
          </label>
          {error && (
            <p role="alert" className="text-sm" style={{ color: t.danger }}>
              {error}
            </p>
          )}
          <button
            type="submit"
            disabled={busy}
            className="w-full h-12 rounded-xl text-[13px] font-bold tracking-[0.14em] transition-all active:scale-[0.98] disabled:opacity-50"
            style={{ backgroundColor: t.inverseBg, color: t.inverseText }}
          >
            {busy ? "SIGNING IN…" : "SIGN IN"}
          </button>
        </div>
      </form>
      <ThemeSwitch themeName={themeName} setThemeName={setThemeName} className="mt-6" />
    </div>
  );
}

const NAV = [
  { id: "overview", label: "Overview", icon: Sparkles },
  { id: "programs", label: "Programs", icon: LayoutGrid },
  { id: "categories", label: "Categories", icon: Tags },
  { id: "exercises", label: "Exercises", icon: Dumbbell },
  { id: "branding", label: "Branding", icon: Palette },
  { id: "subscriptions", label: "Subscriptions", icon: Rows3 },
];

// Page headers for the screens kept from the first console.
const PAGE_INTRO = {
  categories: ["Catalogue", "Categories", "The shelves members browse in Catalogue."],
  exercises: ["Library", "Exercises", "Every exercise Train Solo's programs and members' own sessions use."],
  branding: ["Look", "Branding", "Train Solo's accent colour."],
  subscriptions: ["Membership", "Subscriptions", "Free, Plus and All Access — and the switch that turns them on."],
};

function NavButton({ item, active, onClick, compact = false }) {
  const t = useAdminTheme();
  const Icon = item.icon;
  return (
    <button
      type="button"
      onClick={onClick}
      aria-current={active ? "page" : undefined}
      className={`relative flex items-center gap-3 rounded-xl font-semibold transition-colors shrink-0 ${compact ? "h-9 px-3 text-[13px] gap-2" : "h-11 px-3.5 text-[13.5px] w-full"}`}
      style={{
        color: active ? t.text : t.muted,
        background: active ? (t.dark ? "linear-gradient(90deg, rgba(255,255,255,0.11), rgba(255,255,255,0.03))" : "#FFFFFF") : "transparent",
        boxShadow: active ? (t.dark ? "inset 0 1px 0 rgba(255,255,255,0.10)" : "0 1px 2px rgba(11,12,16,0.06), 0 8px 18px -10px rgba(11,12,16,0.25)") : "none",
      }}
    >
      {active && !compact && (
        <span
          aria-hidden
          className="absolute left-0 top-2.5 bottom-2.5 w-[3px] rounded-full"
          style={{
            backgroundColor: t.accent,
            boxShadow: `0 0 10px ${t.accent}`,
          }}
        />
      )}
      <Icon size={16} style={{ color: active ? t.accent : "currentColor" }} />
      {item.label}
    </button>
  );
}

function SignOutButton() {
  const t = useAdminTheme();
  const { logout } = useAdmin();
  return (
    <button
      type="button"
      onClick={() => logout()}
      aria-label="Sign out"
      title="Sign out"
      className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0"
      style={{ backgroundColor: t.pill, color: t.text }}
    >
      <LogOut size={14} />
    </button>
  );
}

// The older screens' cards stay Black glass: on White, index.css turns the
// whole .admin-legacy block (and their sheets) light.
const LEGACY_CARD = glass(ADMIN_THEMES.dark);

function AdminShell({ themeName, setThemeName }) {
  const t = useAdminTheme();
  const { currentUser } = useAdmin();
  const [page, setPage] = useState("overview");
  const [openProgram, setOpenProgram] = useState(null);
  const [toast, setToast] = useState({ show: false, message: "" });
  function showToast(message) {
    setToast({ show: true, message });
    setTimeout(() => setToast({ show: false, message: "" }), 1800);
  }
  const openFromOverview = useCallback((id) => {
    setOpenProgram(id);
    setPage("programs");
  }, []);
  const clearOpen = useCallback(() => setOpenProgram(null), []);
  const intro = PAGE_INTRO[page];

  // Pinned to the viewport with only the content scrolling, so the bars stay
  // put in the iPhone app's web view.
  return (
    <CardSurfaceContext.Provider value={LEGACY_CARD}>
      <div className="w-full h-full font-sans flex fixed inset-0 overflow-hidden" style={pageBackdrop(t)} data-testid="admin-shell">
        {/* Sidebar — tablets and up */}
        <aside className="hidden md:flex w-[244px] shrink-0 flex-col p-3 pt-[max(0.75rem,env(safe-area-inset-top))]">
          <div className="flex-1 flex flex-col rounded-[24px] p-3" style={glass(t, { background: t.railBg })}>
            <div className="flex items-center gap-2.5 px-2 pt-2 pb-6">
              <Mark width={28} />
              <div className="leading-tight">
                <p className="text-[13px] font-bold tracking-[0.18em]" style={{ color: t.text }}>
                  APEX
                </p>
                <p className="text-[10px] font-semibold tracking-[0.22em]" style={{ color: t.faint }}>
                  ADMIN
                </p>
              </div>
            </div>
            <nav className="space-y-1">
              {NAV.map((item) => (
                <NavButton key={item.id} item={item} active={page === item.id} onClick={() => setPage(item.id)} />
              ))}
            </nav>
            <div className="mt-auto pt-4 space-y-3">
              <ThemeSwitch themeName={themeName} setThemeName={setThemeName} className="w-full" />
              <div className="flex items-center gap-2 px-1">
                <span className="flex-1 min-w-0 text-[11.5px] truncate" style={{ color: t.muted }}>
                  {currentUser?.email || currentUser?.name}
                </span>
                <SignOutButton />
              </div>
            </div>
          </div>
        </aside>

        <div className="flex-1 min-w-0 flex flex-col">
          {/* Top bar — phones */}
          <div className="md:hidden shrink-0 pt-safe" style={{ borderBottom: `1px solid ${t.line}` }}>
            <div className="flex items-center gap-2.5 px-4 pt-3 pb-2">
              <Mark width={24} />
              <span className="text-[11px] font-bold tracking-[0.2em]" style={{ color: t.text }}>
                ADMIN
              </span>
              <div className="ml-auto flex items-center gap-2">
                <ThemeSwitch themeName={themeName} setThemeName={setThemeName} />
                <SignOutButton />
              </div>
            </div>
            <nav className="flex gap-1 overflow-x-auto px-3 pb-2.5 no-scrollbar">
              {NAV.map((item) => (
                <NavButton key={item.id} compact item={item} active={page === item.id} onClick={() => setPage(item.id)} />
              ))}
            </nav>
          </div>

          <main className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden overscroll-contain pb-[calc(2rem+env(safe-area-inset-bottom))]">
            <div className="max-w-[1180px] mx-auto px-4 md:px-8 pt-5 md:pt-9">
              {page === "overview" && <AdminOverview onOpenProgram={openFromOverview} onNewProgram={() => openFromOverview("new")} onGoto={setPage} />}
              {page === "programs" && <ProgramsPage showToast={showToast} openId={openProgram} onOpenHandled={clearOpen} />}
              {intro && (
                <>
                  <div className="mb-6">
                    <Eyebrow>{intro[0]}</Eyebrow>
                    <h1 className="text-[28px] md:text-[34px] font-semibold tracking-tight mt-2" style={{ color: t.text }}>
                      {intro[1]}
                    </h1>
                    <p className="text-sm mt-1" style={{ color: t.muted }}>
                      {intro[2]}
                    </p>
                  </div>
                  <div className="admin-legacy">
                    {page === "categories" && <AdminSoloCategories showToast={showToast} />}
                    {page === "exercises" && (
                      <div className="-mx-4 md:-mx-8">
                        <AdminExercises showToast={showToast} compact />
                      </div>
                    )}
                    {page === "branding" && <AdminSoloBranding showToast={showToast} />}
                    {page === "subscriptions" && <AdminSoloSubscriptions showToast={showToast} />}
                  </div>
                </>
              )}
            </div>
          </main>
        </div>
        <Toast message={toast.message} show={toast.show} dark />
      </div>
    </CardSurfaceContext.Provider>
  );
}
