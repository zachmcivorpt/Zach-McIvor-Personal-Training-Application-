import React, { useEffect, useRef, useState } from "react";
import { useTextEntryFocused } from "../lib/textEntryFocus";
import { useNavigate } from "react-router-dom";
import { useApp, peekViewAsReturn, clearViewAsReturn } from "../lib/AppContext";
import { disablePush } from "../lib/push";
import { Logo, Toast, Avatar, BottomSheet, CardSurfaceContext } from "../components/ui";
import { CoachGlass, GLASS, GLASS_BLUE, JARVIS_BACKDROP } from "./darkUI";
import { MEASURE_BLUE } from "../theme";
import { LayoutDashboard, Users, Users2, MessageCircle, Library, Settings, LogOut, Bell, SlidersHorizontal, Trophy, Dumbbell, Mountain, Sun, Moon } from "lucide-react";
import { useCoachTheme } from "./coachTheme";
import CoachDashboard from "./CoachDashboard";
import CoachClients from "./CoachClients";
import CoachLibrary from "./CoachLibrary";
import CoachMessages from "./CoachMessages";
import CoachChallenges from "./CoachChallenges";
import CoachGroups from "./CoachGroups";
import CoachMore from "./CoachMore";
import CoachTrainSolo from "./CoachTrainSolo";

const MAIN_MENU = [
  { id: "dashboard", label: "Overview", icon: LayoutDashboard },
  { id: "messages", label: "Messages", icon: MessageCircle },
  { id: "clients", label: "Clients", icon: Users },
  { id: "groups", label: "Groups", icon: Users2 },
  { id: "library", label: "Library", icon: Library },
  { id: "challenges", label: "Challenges", icon: Trophy },
  // Train Solo is its own independent, coach-free product (see
  // src/lib/SoloAppContext.jsx) — kept as a distinct top-level tab rather
  // than nested under Library so it never reads as part of Coaching's own
  // program-assignment workflow, which this does not touch.
  { id: "trainsolo", label: "Train Solo", icon: Mountain },
];

const OTHER_MENU = [{ id: "more", label: "Settings", icon: Settings }];

function timeAgo(ts) {
  const diff = Date.now() - ts;
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return `${days}d ago`;
}

function NotificationIcon({ type }) {
  if (type === "preference_update") return <SlidersHorizontal size={15} className="text-blue-500" />;
  if (type === "workout_request") return <Dumbbell size={15} className="text-blue-500" />;
  return <Bell size={15} className="text-blue-500" />;
}

function NotificationsPanel({ open, onClose, notifications, onMarkRead, onMarkAllRead }) {
  const unreadCount = notifications.filter((n) => !n.read).length;
  return (
    <BottomSheet open={open} onClose={onClose} title="Notifications">
      {notifications.length > 0 && unreadCount > 0 && (
        <button onClick={onMarkAllRead} className="text-blue-600 text-xs font-semibold mb-3">
          Mark all as read
        </button>
      )}
      {notifications.length === 0 ? (
        <p className="text-black/40 text-sm text-center py-8">No notifications yet.</p>
      ) : (
        <div className="space-y-2">
          {notifications.map((n) => (
            <button
              key={n.id}
              onClick={() => !n.read && onMarkRead(n.id)}
              className={`w-full text-left flex items-start gap-3 rounded-xl px-3.5 py-3 border ${
                n.read ? "border-black/5 bg-white" : "border-blue-100 bg-blue-50/50"
              }`}
            >
              <div className="w-8 h-8 rounded-lg bg-blue-50 border border-blue-100 flex items-center justify-center shrink-0 mt-0.5">
                <NotificationIcon type={n.type} />
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-black text-sm font-semibold">{n.clientName || "A client"}</p>
                <p className="text-black/60 text-xs mt-0.5">{n.message}</p>
                <p className="text-black/30 text-[11px] mt-1">{timeAgo(n.createdAt)}</p>
              </div>
              {!n.read && <span className="w-2 h-2 rounded-full bg-blue-500 shrink-0 mt-1.5" />}
            </button>
          ))}
        </div>
      )}
    </BottomSheet>
  );
}

// The tab bar sits low (#217, owner: "flush on the bottom"): the icons use
// some of the home-indicator margin instead of floating above all of it.
const TAB_BAR_BOTTOM = "max(calc(env(safe-area-inset-bottom) - 14px), 4px)";

// #343 (owner): Light mode shows the same APEX logo as dark, inverted to ink.
const COACH_LIGHT_LOGO = { filter: "invert(1) hue-rotate(180deg)" };

export default function CoachShell() {
  const { currentUser, logout, db, markNotificationRead, markAllNotificationsRead } = useApp();
  const navigate = useNavigate();
  // Back from View as Client (#247): straight to the client page (and tab)
  // the coach left from, never a fresh Overview.
  const [viewAsReturn] = useState(() => peekViewAsReturn(currentUser?.id));
  const [tab, setTab] = useState(viewAsReturn?.clientId || viewAsReturn?.tab === "clients" ? "clients" : "dashboard");
  const typing = useTextEntryFocused();
  // #338: Light / Dark (dark by default, kept on this phone).
  const [light, toggleTheme] = useCoachTheme();
  const ThemeIcon = light ? Moon : Sun;
  const themeLabel = light ? "Switch to dark" : "Switch to light";
  const [clientSearch, setClientSearch] = useState("");
  const [toast, setToast] = useState({ show: false, message: "" });
  const [notifOpen, setNotifOpen] = useState(false);
  // Set when something outside the Clients tab (e.g. "Review Client" on an
  // APEX Insight) needs to jump straight into one specific client's detail
  // view rather than just landing on the roster list.
  const [pendingClientId, setPendingClientId] = useState(viewAsReturn?.clientId || null);
  // Mirrors CoachClients.jsx's own openClient(id, action) — set when a
  // caller outside the Clients tab (e.g. Recent Activity's "body stats
  // logged" row) needs to land on one specific sub-tab, like Progress,
  // instead of always landing on Summary.
  const [pendingClientAction, setPendingClientAction] = useState(viewAsReturn?.clientTab ? { tab: viewAsReturn.clientTab } : null);
  useEffect(() => {
    if (viewAsReturn) clearViewAsReturn();
  }, [viewAsReturn]);
  // The client app's code loads in the background once the console is idle
  // (#247), so View as Client opens without a loading screen.
  useEffect(() => {
    const load = () => import("../client/ClientApp").catch(() => {});
    if (typeof window !== "undefined" && "requestIdleCallback" in window) {
      const id = window.requestIdleCallback(load, { timeout: 4000 });
      return () => window.cancelIdleCallback?.(id);
    }
    const t = setTimeout(load, 2500);
    return () => clearTimeout(t);
  }, []);

  function openClient(clientId, action = null) {
    setPendingClientId(clientId);
    setPendingClientAction(action);
    setTab("clients");
  }

  // Same idea for jumping straight into one of Library's sub-tabs (e.g.
  // the Overview "Build a program template" quick action) — Programs now
  // lives inside Library rather than as its own top-level tab.
  const [pendingLibraryTab, setPendingLibraryTab] = useState(null);

  function openLibrary(subTab) {
    setPendingLibraryTab(subTab);
    setTab("library");
  }

  const notifications = db.notifications || [];
  const unreadNotifCount = notifications.filter((n) => !n.read).length;

  function showToast(message) {
    setToast({ show: true, message });
    setTimeout(() => setToast({ show: false, message: "" }), 1800);
  }

  async function doLogout() {
    // Mirrors the client app's doLogout: this device's push token is tied
    // to whichever account enabled it — left registered, the next coach
    // (or client) who signs in on this same device would keep this
    // coach's push notifications arriving here too, since nothing else
    // ever clears it. Best-effort: logout must still proceed even if this
    // fails.
    const myPushToken = localStorage.getItem(`pushToken_${currentUser.id}`);
    if (myPushToken) {
      try {
        await disablePush(currentUser.id, myPushToken);
      } catch {
        // ignore — logging out matters more than this cleanup succeeding
      }
      localStorage.removeItem(`pushToken_${currentUser.id}`);
    }
    // See the client app's doLogout for why this is awaited before
    // navigating — navigating first could race a same-moment service
    // worker update reload against an auth state that hadn't actually
    // cleared yet, landing on a blank screen instead of sign-in.
    await logout();
    navigate("/login", { replace: true });
  }

  const activeClients = db.users.filter((u) => u.role === "client" && u.status === "active");
  const unreadMessages = activeClients.some((c) => {
    const thread = db.messages[c.id] || [];
    const last = thread[thread.length - 1];
    // Mirrors the roster's "awaiting reply" badge — clears once the coach
    // has actually opened that client's thread, not only once they reply.
    return last && last.from === "client" && last.date > (c.coachMessagesSeenAt || 0);
  });

  // Every tab opens at its top (#190): the one scrolling area is shared by
  // all tabs, so a long Overview scrolled down used to open Clients halfway
  // down the list.
  const mainRef = useRef(null);
  useEffect(() => {
    if (mainRef.current) mainRef.current.scrollTop = 0;
  }, [tab]);

  // iPad (md–xl, 768–1279px) gets a slim icon rail instead of the full
  // 256px sidebar (#190), so Clients, Messages and the rest keep their
  // width; laptops/desktops (xl+) keep the full sidebar.
  function NavButton({ item }) {
    const Icon = item.icon;
    const active = tab === item.id;
    return (
      <button
        onClick={() => setTab(item.id)}
        aria-label={item.label}
        aria-current={active ? "page" : undefined}
        className={`relative w-full flex flex-col xl:flex-row items-center gap-1 xl:gap-3 px-1 xl:px-3.5 py-2 xl:py-2.5 rounded-lg text-[10px] xl:text-sm transition-colors duration-150 active:scale-[0.97] ${
          active ? "text-white font-bold" : "text-white/75 font-medium hover:bg-white/8 hover:text-white"
        }`}
        style={active ? GLASS_BLUE : { border: "1px solid transparent" }}
      >
        <Icon size={17} strokeWidth={active ? 2.4 : 2} />
        <span className="xl:flex-1 text-center xl:text-left leading-tight truncate max-w-full">{item.label}</span>
        {item.id === "messages" && unreadMessages && <span className="absolute top-1.5 right-2 xl:static w-2 h-2 rounded-full bg-blue-400" />}
      </button>
    );
  }

  // Root is pinned to the viewport (fixed inset-0) instead of letting the
  // document/body scroll. In the iOS App Store build's bare WKWebView, a
  // scrollable document causes "fixed" bars (bottom tab bar, mobile top
  // bar) to visibly drift with the scroll gesture instead of staying
  // glued to the screen — translateZ(0) alone (below) wasn't enough,
  // since the root cause is the body itself being the thing that
  // scrolls. Only the "main content" div below now scrolls internally,
  // so the bars never need to track anything.
  return (
    <CoachGlass>
    <CardSurfaceContext.Provider value={GLASS}>
    <div className="coach-shell w-full coach-full-height font-sans flex fixed inset-0 overflow-hidden" style={JARVIS_BACKDROP} data-testid="coach-shell-jarvis">
      {/* desktop sidebar (xl+) / icon rail (iPad, md–xl) — glass over the
          Jarvis backdrop (#212) */}
      <div className="dark-chrome hidden md:flex w-20 xl:w-64 shrink-0 h-full sticky top-0 flex-col pt-safe border-r" style={light ? { backgroundColor: "rgba(255,255,255,0.45)", borderColor: "rgba(11,12,16,0.07)", backdropFilter: "blur(26px) saturate(190%)", WebkitBackdropFilter: "blur(26px) saturate(190%)" } : { backgroundColor: "rgba(255,255,255,0.02)", borderColor: "rgba(255,255,255,0.07)" }}>
        <div className="px-5 pt-7 pb-6 flex justify-center xl:justify-start">
          <Logo variant="mark" tone="white" className="h-8 xl:h-10 w-auto" style={light ? COACH_LIGHT_LOGO : undefined} />
        </div>

        <div className="flex-1 overflow-y-auto overscroll-contain px-2 xl:px-4">
          <p className="hidden xl:block text-white text-[10px] font-semibold tracking-[0.15em] px-3.5 mb-2">MAIN MENU</p>
          <div className="space-y-1">
            {MAIN_MENU.map((item) => (
              <NavButton key={item.id} item={item} />
            ))}
          </div>

          <p className="hidden xl:block text-white text-[10px] font-semibold tracking-[0.15em] px-3.5 mt-6 mb-2">OTHER</p>
          <div className="xl:hidden mx-3 my-3 border-t border-white/10" />
          <div className="space-y-1">
            {OTHER_MENU.map((item) => (
              <NavButton key={item.id} item={item} />
            ))}
          </div>
        </div>

        <div className="m-2 xl:m-3 p-2 xl:p-3 pb-[max(0.5rem,env(safe-area-inset-bottom))] xl:pb-3 rounded-lg bg-white/[0.04] border border-white/8 flex flex-col xl:flex-row items-center gap-2 xl:gap-2.5">
          <Avatar name={currentUser?.name} url={currentUser?.avatarUrl} size={36} onClick={() => setTab("more")} />
          <div className="hidden xl:block flex-1 min-w-0">
            <p className="text-white text-sm font-semibold truncate">{currentUser?.name}</p>
            <p className="text-white text-[11px] truncate">Coach</p>
          </div>
          <button onClick={toggleTheme} aria-label={themeLabel} data-testid="coach-theme-toggle-side" className="w-8 h-8 rounded-lg bg-white/8 hover:bg-white/15 flex items-center justify-center shrink-0 transition-colors" title={themeLabel}>
            <ThemeIcon size={14} className="text-white" />
          </button>
          <button onClick={() => setNotifOpen(true)} className="w-8 h-8 rounded-lg bg-white/8 hover:bg-white/15 flex items-center justify-center shrink-0 relative transition-colors" title="Notifications">
            <Bell size={14} className="text-white" />
            {unreadNotifCount > 0 && (
              <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-blue-500 text-white text-[9px] font-bold flex items-center justify-center">
                {unreadNotifCount}
              </span>
            )}
          </button>
          <button onClick={doLogout} className="w-8 h-8 rounded-lg bg-white/8 hover:bg-white/15 flex items-center justify-center shrink-0 transition-colors" title="Sign out">
            <LogOut size={14} className="text-white" />
          </button>
        </div>
      </div>

      {/* mobile top bar */}
      {/* Promoted to its own GPU compositing layer (translateZ(0)) — without
          it, a fixed-position bar in the iOS App Store build's bare WKWebView
          visibly lags behind during a fast scroll instead of staying pinned,
          since WebKit otherwise repaints it as part of the normal scroll
          pipeline rather than compositing it independently every frame. */}
      <div
        className="dark-chrome md:hidden fixed top-0 left-0 right-0 z-40 bg-[#0A0A0C]/90 backdrop-blur-md border-b border-white/[0.06] pt-safe"
        style={{ transform: "translateZ(0)" }}
      >
        <div className="flex items-center justify-between px-4 py-3">
          <Logo variant="mark" tone="white" className="h-8 w-auto" style={light ? COACH_LIGHT_LOGO : undefined} />
          <div className="flex items-center gap-2">
            <button
              onClick={toggleTheme}
              aria-label={themeLabel}
              data-testid="coach-theme-toggle"
              className="w-9 h-9 rounded-full flex items-center justify-center text-white active:scale-95 transition-transform"
              style={{ backgroundColor: light ? "rgba(255,255,255,0.7)" : "rgba(255,255,255,0.06)", border: light ? "1px solid rgba(11,12,16,0.1)" : "1px solid rgba(255,255,255,0.14)", backdropFilter: "blur(14px)", WebkitBackdropFilter: "blur(14px)" }}
            >
              <ThemeIcon size={16} strokeWidth={1.8} />
            </button>
            <button
              onClick={() => setNotifOpen(true)}
              aria-label="Notifications"
              className="w-9 h-9 rounded-full flex items-center justify-center text-white relative active:scale-95 transition-transform"
              style={{ backgroundColor: light ? "rgba(255,255,255,0.7)" : "rgba(255,255,255,0.06)", border: light ? "1px solid rgba(11,12,16,0.1)" : "1px solid rgba(255,255,255,0.14)", backdropFilter: "blur(14px)", WebkitBackdropFilter: "blur(14px)" }}
            >
              <Bell size={16} strokeWidth={1.8} />
              {unreadNotifCount > 0 && (
                <span className="absolute top-[7px] right-[8px] w-[7px] h-[7px] rounded-full bg-[#2F8FFF]" style={{ boxShadow: `0 0 0 1.5px ${light ? "#FFFFFF" : "#0A0A0C"}` }} />
              )}
            </button>
            <Avatar
              name={currentUser?.name}
              url={currentUser?.avatarUrl}
              size={34}
              onClick={() => setTab("more")}
              className="ring-1 ring-white/20 ring-offset-2 ring-offset-[#0A0A0C]"
            />
          </div>
        </div>
      </div>

      {/* main content — the only thing that scrolls now (see root comment
          above); overflow-y-auto also gives this flex item an automatic
          min-height of 0 per the flexbox spec, so it's clipped/scrollable
          instead of growing the (now non-scrolling) root to fit it. */}
      <div
        ref={mainRef}
        className="flex-1 min-w-0 pt-[calc(3.5rem+env(safe-area-inset-top))] pb-[calc(3.5rem+env(safe-area-inset-bottom))] md:pt-[env(safe-area-inset-top)] md:pb-[env(safe-area-inset-bottom)] overflow-y-auto overflow-x-hidden overscroll-contain [-webkit-overflow-scrolling:touch]"
      >
        {/* Centred on very wide screens (#190); keyed so each tab fades in. */}
        <div key={tab} className="coach-tab-in mx-auto w-full max-w-[1440px]">
        {tab === "dashboard" && (
          <CoachDashboard onNavigate={setTab} onOpenClient={openClient} onOpenLibrary={openLibrary} showToast={showToast} />
        )}
        {tab === "clients" && (
          <CoachClients
            showToast={showToast}
            search={clientSearch}
            setSearch={setClientSearch}
            openClientId={pendingClientId}
            openClientAction={pendingClientAction}
            onOpenClientHandled={() => {
              setPendingClientId(null);
              setPendingClientAction(null);
            }}
          />
        )}
        {tab === "library" && (
          <CoachLibrary showToast={showToast} openTab={pendingLibraryTab} onOpenTabHandled={() => setPendingLibraryTab(null)} />
        )}
        {tab === "challenges" && <CoachChallenges showToast={showToast} />}
        {tab === "groups" && <CoachGroups showToast={showToast} />}
        {tab === "trainsolo" && <CoachTrainSolo showToast={showToast} />}
        {tab === "messages" && <CoachMessages />}
        {tab === "more" && <CoachMore onNavigate={setTab} onLogout={doLogout} showToast={showToast} />}
        </div>
      </div>

      {/* mobile bottom tab bar — see the top bar above for why translateZ(0) */}
      {/* Hidden while typing (keyboard up), so it never sits between a
          message box and the keyboard (#127). */}
      <div className={`dark-chrome md:hidden fixed bottom-0 left-0 right-0 z-40 flex justify-center ${typing ? "hidden" : ""}`} style={{ transform: "translateZ(0)" }}>
        <div className="w-full bg-[#0A0A0C]/97 backdrop-blur flex px-1 border-t border-white/[0.06]" style={{ paddingBottom: TAB_BAR_BOTTOM }} data-testid="coach-tab-bar">
          {MAIN_MENU.map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button key={item.id} onClick={() => setTab(item.id)} aria-label={item.label} aria-current={active ? "page" : undefined} className="flex-1 min-w-0 flex flex-col items-center gap-1 py-2.5 relative active:opacity-60 transition-opacity">
                {active && <span className="absolute top-0 left-1/2 -translate-x-1/2 w-5 h-[2px] rounded-full" style={{ backgroundColor: MEASURE_BLUE }} />}
                <Icon size={19} className={active ? "text-white" : "text-white"} strokeWidth={active ? 2.4 : 2} />
                <span className={`text-[9px] font-medium leading-none truncate max-w-full px-0.5 ${active ? "text-white" : "text-white"}`}>
                  {item.label}
                </span>
                {item.id === "messages" && unreadMessages && (
                  <span className="absolute top-1.5 right-[calc(50%-14px)] w-1.5 h-1.5 rounded-full bg-blue-400" />
                )}
              </button>
            );
          })}
        </div>
      </div>

      <Toast message={toast.message} show={toast.show} />
      <NotificationsPanel
        open={notifOpen}
        onClose={() => setNotifOpen(false)}
        notifications={notifications}
        onMarkRead={markNotificationRead}
        onMarkAllRead={markAllNotificationsRead}
      />
    </div>
    </CardSurfaceContext.Provider>
    </CoachGlass>
  );
}
