import React, { useState } from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import { Dumbbell, LogOut, Mountain } from "lucide-react";
import { Logo, Toast, Field, TextInput, PrimaryButton, CardSurfaceContext } from "../components/ui";
import { CLIENT_DARK_BG } from "../theme";
import { AdminProvider, useAdmin } from "./AdminContext";
import { AdminGlass, GLASS, JARVIS_BACKDROP } from "./darkUI";
import AdminTrainSolo from "./AdminTrainSolo";
import AdminExercises from "./AdminExercises";

// The APEX admin console (#375): the owner's own, separate login for
// creating, editing, organising and publishing Train Solo programs.
// Reached only at /admin — no Train Solo screen links here — and every
// write it makes is refused by firestore.rules for anyone but an admin.
export default function AdminApp() {
  return (
    <AdminProvider>
      <Routes>
        <Route path="login" element={<AdminLoginRoute />} />
        <Route path="*" element={<RequireAdmin />} />
      </Routes>
    </AdminProvider>
  );
}

function Splash() {
  return (
    // data-apex-loading: a loading frame, never taken for a blank page by the
    // iPhone app's screen check.
    <div data-apex-loading="" className="w-full h-screen flex items-center justify-center" style={{ backgroundColor: CLIENT_DARK_BG }}>
      <Logo variant="mark" tone="white" className="w-10 h-10 opacity-25 animate-pulse" />
    </div>
  );
}

function RequireAdmin() {
  const { sessionLoading, isAdmin } = useAdmin();
  if (sessionLoading) return <Splash />;
  if (!isAdmin) return <Navigate to="/admin/login" replace />;
  return <AdminShell />;
}

function AdminLoginRoute() {
  const { sessionLoading, isAdmin } = useAdmin();
  if (sessionLoading) return <Splash />;
  if (isAdmin) return <Navigate to="/admin" replace />;
  return <AdminLogin />;
}

export function AdminLogin() {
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

  return (
    <div className="w-full min-h-screen flex items-center justify-center px-6 pt-safe" style={JARVIS_BACKDROP}>
      <form onSubmit={submit} className="w-full max-w-sm space-y-5" data-testid="admin-login">
        <div className="flex flex-col items-center gap-3 mb-4">
          <Logo variant="mark" tone="white" className="h-12 w-auto" />
          <h1 className="text-white text-xl font-bold tracking-wide">APEX Admin</h1>
          <p className="text-white/50 text-xs text-center">Train Solo program management. Admin accounts only.</p>
        </div>
        <Field label="Email" dark>
          <TextInput type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required dark />
        </Field>
        <Field label="Password" dark>
          <TextInput type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required dark />
        </Field>
        {error && (
          <p role="alert" className="text-red-400 text-sm">
            {error}
          </p>
        )}
        <PrimaryButton type="submit" dark className="w-full" disabled={busy}>
          {busy ? "SIGNING IN…" : "SIGN IN"}
        </PrimaryButton>
      </form>
    </div>
  );
}

const TABS = [
  { id: "programs", label: "Train Solo", icon: Mountain },
  { id: "exercises", label: "Exercises", icon: Dumbbell },
];

function AdminShell() {
  const { currentUser, logout } = useAdmin();
  const [tab, setTab] = useState("programs");
  const [toast, setToast] = useState({ show: false, message: "" });
  function showToast(message) {
    setToast({ show: true, message });
    setTimeout(() => setToast({ show: false, message: "" }), 1800);
  }

  // Pinned to the viewport with only the content scrolling, so the bars stay
  // put in the iPhone app's web view.
  return (
    <AdminGlass>
      <CardSurfaceContext.Provider value={GLASS}>
        <div className="w-full h-full font-sans flex flex-col fixed inset-0 overflow-hidden" style={JARVIS_BACKDROP} data-testid="admin-shell">
          <div className="shrink-0 pt-safe border-b" style={{ borderColor: "rgba(255,255,255,0.07)", backgroundColor: "rgba(255,255,255,0.02)" }}>
            <div className="max-w-6xl mx-auto flex items-center gap-3 px-4 md:px-8 py-3">
              <Logo variant="mark" tone="white" className="h-8 w-auto" />
              <span className="text-white text-[11px] font-semibold tracking-[0.15em]">ADMIN</span>
              <nav className="flex items-center gap-1 ml-2">
                {TABS.map(({ id, label, icon: Icon }) => (
                  <button
                    key={id}
                    onClick={() => setTab(id)}
                    aria-current={tab === id ? "page" : undefined}
                    className="flex items-center gap-1.5 text-sm font-semibold px-3 py-2 rounded-lg transition-colors"
                    style={{ color: tab === id ? "#fff" : "rgba(255,255,255,0.55)", backgroundColor: tab === id ? "rgba(255,255,255,0.08)" : "transparent" }}
                  >
                    <Icon size={15} /> <span className="hidden sm:inline">{label}</span>
                  </button>
                ))}
              </nav>
              <div className="ml-auto flex items-center gap-3 min-w-0">
                <span className="hidden md:block text-white/60 text-xs truncate">{currentUser?.email || currentUser?.name}</span>
                <button
                  onClick={() => logout()}
                  aria-label="Sign out"
                  title="Sign out"
                  className="w-8 h-8 rounded-lg bg-white/8 hover:bg-white/15 flex items-center justify-center shrink-0 transition-colors"
                >
                  <LogOut size={14} className="text-white" />
                </button>
              </div>
            </div>
          </div>
          <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden overscroll-contain pt-5 pb-[env(safe-area-inset-bottom)]">
            {tab === "programs" && <AdminTrainSolo showToast={showToast} />}
            {tab === "exercises" && <AdminExercises showToast={showToast} />}
          </div>
          <Toast message={toast.message} show={toast.show} />
        </div>
      </CardSurfaceContext.Provider>
    </AdminGlass>
  );
}
