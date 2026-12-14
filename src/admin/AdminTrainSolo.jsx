import React, { useMemo, useState } from "react";
import { useAdmin } from "./AdminContext";
import { Field, TextInput, PrimaryButton, BottomSheet } from "../components/ui";
import { Plus, GripVertical, Archive, ArchiveRestore, Check } from "lucide-react";
import { MEASURE_BLUE, CLIENT_DARK_SURFACE, CLIENT_DARK_SURFACE_2, CLIENT_DARK_BORDER, OVER_RED } from "../theme";
import { SOLO_ACCENT_PALETTE } from "../solo/SoloThemeContext";
import { PLANS, TIER_LABELS, formatPlanPrice } from "../solo/soloAccess";
import { visiblePrograms } from "../solo/recommendations";

function CategorySheet({ open, onClose, initialName, onSave, title }) {
  const [name, setName] = useState("");
  const [saving, setSaving] = useState(false);

  React.useEffect(() => {
    if (open) setName(initialName || "");
  }, [open, initialName]);

  async function submit(e) {
    e.preventDefault();
    if (!name.trim()) return;
    setSaving(true);
    try {
      await onSave(name.trim());
      onClose();
    } finally {
      setSaving(false);
    }
  }

  return (
    <BottomSheet open={open} onClose={onClose} title={title}>
      <form onSubmit={submit} className="space-y-4">
        <Field label="CATEGORY NAME">
          <TextInput value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Fat Loss Programs" autoFocus />
        </Field>
        <PrimaryButton type="submit" className="w-full" disabled={!name.trim() || saving}>
          {saving ? "SAVING…" : "SAVE"}
        </PrimaryButton>
      </form>
    </BottomSheet>
  );
}

function CategoryRow({ category, publishedCount, onMoveUp, onMoveDown, canMoveUp, canMoveDown, onRename, onArchiveToggle }) {
  const archived = !!category.archived;
  return (
    <div
      className="flex items-center gap-3 border rounded-xl px-3.5 py-3"
      style={{
        borderColor: CLIENT_DARK_BORDER,
        backgroundColor: CLIENT_DARK_SURFACE,
        opacity: archived ? 0.6 : 1,
      }}
    >
      <GripVertical size={14} className="text-white/30 shrink-0" />
      <div className="flex-1 min-w-0">
        <p className="text-white text-sm font-semibold truncate">{category.name}</p>
        <p className="text-white text-xs mt-0.5">
          {publishedCount} published program{publishedCount === 1 ? "" : "s"}
          {publishedCount === 0 && !archived && " — hidden from customers until one is published here"}
        </p>
      </div>
      <div className="flex items-center gap-1 shrink-0">
        <button
          onClick={onMoveUp}
          disabled={!canMoveUp}
          aria-label={`Move ${category.name} up in order`}
          className="w-7 h-7 flex items-center justify-center text-white disabled:opacity-20 hover:text-white rounded hover:bg-white/10"
        >
          ↑
        </button>
        <button
          onClick={onMoveDown}
          disabled={!canMoveDown}
          aria-label={`Move ${category.name} down in order`}
          className="w-7 h-7 flex items-center justify-center text-white disabled:opacity-20 hover:text-white rounded hover:bg-white/10"
        >
          ↓
        </button>
        <button onClick={onRename} className="text-xs font-semibold px-2.5 py-1.5 rounded-lg border text-white hover:bg-white/10" style={{ borderColor: CLIENT_DARK_BORDER }}>
          Rename
        </button>
        <button onClick={onArchiveToggle} className="text-xs font-semibold px-2 py-1.5 rounded-lg text-white hover:text-white hover:bg-white/10">
          {archived ? (
            <span className="flex items-center gap-1">
              <ArchiveRestore size={12} /> Restore
            </span>
          ) : (
            <span className="flex items-center gap-1">
              <Archive size={12} /> Archive
            </span>
          )}
        </button>
      </div>
    </div>
  );
}

export function AdminSoloCategories({ showToast }) {
  const { db, createSoloCategory, updateSoloCategory, setSoloCategoryArchived, reorderSoloCategories } = useAdmin();
  const [newOpen, setNewOpen] = useState(false);
  const [renaming, setRenaming] = useState(null); // category | null

  const categories = db.soloProgramCategories || [];
  const active = useMemo(() => categories.filter((c) => !c.archived).sort((a, b) => (a.order ?? 0) - (b.order ?? 0)), [categories]);
  const archived = useMemo(() => categories.filter((c) => c.archived), [categories]);
  const publishedCountFor = (categoryId) => (db.soloPrograms || []).filter((p) => p.status === "published" && (p.categoryIds || []).includes(categoryId)).length;

  async function handleCreate(name) {
    try {
      await createSoloCategory(name);
      showToast("Category added");
    } catch (err) {
      showToast(err.message || "Couldn't add that category");
    }
  }

  async function handleRename(name) {
    if (!renaming) return;
    try {
      await updateSoloCategory(renaming.id, { name });
      showToast("Category renamed");
    } catch (err) {
      showToast(err.message || "Couldn't rename that category");
    }
  }

  function move(category, direction) {
    const idx = active.findIndex((c) => c.id === category.id);
    const swapWith = idx + direction;
    if (swapWith < 0 || swapWith >= active.length) return;
    const next = [...active];
    [next[idx], next[swapWith]] = [next[swapWith], next[idx]];
    reorderSoloCategories(next.map((c) => c.id));
  }

  function toggleArchive(category) {
    setSoloCategoryArchived(category.id, !category.archived);
    showToast(category.archived ? "Category restored" : "Category archived");
  }

  return (
    <div className="max-w-2xl">
      <p className="text-white text-sm mb-4">
        How your Solo catalogue is organised for customers. Reorder with ↑/↓ — this is the exact order categories appear in the app. A category with no published programs is hidden automatically;
        customers never see an empty section.
      </p>

      <div className="space-y-2">
        {active.length === 0 && <p className="text-white text-sm py-6 text-center">No categories yet.</p>}
        {active.map((c, i) => (
          <CategoryRow
            key={c.id}
            category={c}
            publishedCount={publishedCountFor(c.id)}
            canMoveUp={i > 0}
            canMoveDown={i < active.length - 1}
            onMoveUp={() => move(c, -1)}
            onMoveDown={() => move(c, 1)}
            onRename={() => setRenaming(c)}
            onArchiveToggle={() => toggleArchive(c)}
          />
        ))}
      </div>

      <button
        onClick={() => setNewOpen(true)}
        className="mt-3 w-full flex items-center justify-center gap-1.5 border border-dashed rounded-xl py-3 text-sm font-semibold text-white hover:bg-white/5 transition-colors"
        style={{ borderColor: "rgba(255,255,255,0.25)" }}
      >
        <Plus size={14} /> New category
      </button>

      <div
        className="mt-6 rounded-xl p-4 border"
        style={{
          backgroundColor: CLIENT_DARK_SURFACE_2,
          borderColor: CLIENT_DARK_BORDER,
        }}
      >
        <p className="text-white text-xs font-bold mb-1">Archived categories</p>
        {archived.length === 0 ? (
          <p className="text-white text-xs">None yet — archiving keeps a category's programs intact, it just stops showing the category itself to customers or as an option in the Program Builder.</p>
        ) : (
          <div className="space-y-2 mt-2">
            {archived.map((c) => (
              <CategoryRow
                key={c.id}
                category={c}
                publishedCount={publishedCountFor(c.id)}
                canMoveUp={false}
                canMoveDown={false}
                onMoveUp={() => {}}
                onMoveDown={() => {}}
                onRename={() => setRenaming(c)}
                onArchiveToggle={() => toggleArchive(c)}
              />
            ))}
          </div>
        )}
      </div>

      <CategorySheet open={newOpen} onClose={() => setNewOpen(false)} title="New category" onSave={handleCreate} />
      <CategorySheet open={!!renaming} onClose={() => setRenaming(null)} title="Rename category" initialName={renaming?.name} onSave={handleRename} />
    </div>
  );
}

// =====================================================================
// Branding
// =====================================================================

// Train Solo's one admin-configurable branding setting: an accent colour
// for the customer app (used instead of the fixed MEASURE_BLUE in a
// handful of Solo customer screens — see SoloThemeContext.jsx). The logo
// is deliberately NOT configurable here: Train Solo's customer screens
// always show the real APEX mountain mark, never a per-admin choice —
// that's the agreed design, not an oversight.
export function AdminSoloBranding({ showToast }) {
  const { db, updateSoloBranding } = useAdmin();
  const current = db.soloBranding?.accent || "blue";

  function pick(value) {
    updateSoloBranding({ accent: value });
    showToast("Branding updated");
  }

  return (
    <div className="max-w-xl">
      <div
        className="rounded-xl p-4 mb-5"
        style={{
          backgroundColor: "rgba(47,143,255,0.08)",
          border: "1px solid rgba(47,143,255,0.2)",
        }}
      >
        <p className="text-white text-sm leading-relaxed">These settings apply to the Train Solo app's accent colour only. They do not change the APEX logo or the login screen.</p>
      </div>

      <p className="text-white text-[11px] font-bold tracking-wide uppercase mb-1">Solo logo</p>
      <p className="text-white text-xs mb-4">Always the existing APEX mark — the same one shown on the login screens. This isn't configurable for Train Solo.</p>

      <p className="text-white text-[11px] font-bold tracking-wide uppercase mb-2">Solo accent colour</p>
      <p className="text-white text-xs mb-3">Used for highlights and callouts across the Train Solo customer app (buttons, progress, safety notices). Never affects the logo itself.</p>
      <div className="flex gap-3">
        {Object.entries(SOLO_ACCENT_PALETTE).map(([key, hex]) => (
          <button
            key={key}
            type="button"
            onClick={() => pick(key)}
            aria-label={key}
            className="w-10 h-10 rounded-full flex items-center justify-center"
            style={{
              backgroundColor: hex,
              border: current === key ? "2px solid #fff" : "2px solid transparent",
              boxShadow: current === key ? "0 0 0 2px rgba(255,255,255,0.3)" : "none",
            }}
          >
            {current === key && <Check size={16} color="#fff" strokeWidth={3} />}
          </button>
        ))}
      </div>
    </div>
  );
}

// Subscriptions (ROADMAP.txt step 2): the launch switch and test accounts.
// Until it's on, Train Solo works exactly as before (programs bought one at
// a time, everything else free). Test accounts see the tiers early — for
// trying it on TestFlight with sandbox purchases.
const LAUNCH_TARGET_PROGRAMS = 5;
export function AdminSoloSubscriptions({ showToast }) {
  const { db, setSoloMonetisationLive, setSoloTestAccount } = useAdmin();
  const settings = db.soloMonetisation || {};
  const live = settings.live === true;
  const published = visiblePrograms(db.soloPrograms || [], db.soloProgramCategories || []).length;
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function changeTester(addr, add) {
    setBusy(true);
    setError("");
    try {
      await setSoloTestAccount(addr, add);
      if (add) setEmail("");
      showToast(add ? "Test account added" : "Test account removed");
    } catch (err) {
      setError(err?.message || "Couldn't update test accounts.");
    } finally {
      setBusy(false);
    }
  }

  async function setLive(next) {
    setBusy(true);
    try {
      await setSoloMonetisationLive(next);
      setConfirmOpen(false);
      showToast(next ? "Subscriptions are live" : "Subscriptions turned off");
    } finally {
      setBusy(false);
    }
  }

  const row = "flex items-center justify-between gap-3 py-3 border-t";
  return (
    <div className="max-w-xl">
      <p className="text-white text-[11px] font-bold tracking-wide uppercase mb-1">Status</p>
      <div className="flex items-center justify-between gap-4 mb-1">
        <p className="text-white text-2xl font-bold">{live ? "Live" : "Not live"}</p>
        <button
          type="button"
          onClick={() => (live ? setLive(false) : setConfirmOpen(true))}
          disabled={busy}
          className="text-sm font-semibold px-4 py-2 rounded-full disabled:opacity-50"
          style={live ? { border: `1px solid ${CLIENT_DARK_BORDER}`, color: "#fff" } : { backgroundColor: MEASURE_BLUE, color: "#fff" }}
        >
          {live ? "Turn off" : "Go live"}
        </button>
      </div>
      <p className="text-white/60 text-xs leading-relaxed mb-6">
        {live
          ? "Free / Plus / All Access apply to every Train Solo customer. Single programs are no longer sold; programs customers already bought stay theirs."
          : "Train Solo works as before: programs are bought one at a time and everything else is free. Test accounts below already see the tiers."}
      </p>

      <p className="text-white text-[11px] font-bold tracking-wide uppercase mb-1">Catalogue</p>
      <p className="text-white text-2xl font-bold">
        {published} <span className="text-sm font-semibold text-white/55">of {LAUNCH_TARGET_PROGRAMS} programs for launch</span>
      </p>
      <p className="text-white/60 text-xs mb-6">Published programs in a visible category. Goal after launch: 10.</p>

      <p className="text-white text-[11px] font-bold tracking-wide uppercase mb-2">Prices</p>
      <div className="mb-6">
        {Object.entries(PLANS).map(([key, plan]) => (
          <div key={key} className={row} style={{ borderColor: CLIENT_DARK_BORDER }}>
            <span className="text-white text-sm">
              {TIER_LABELS[plan.tier]} · {plan.interval === "year" ? "yearly" : "monthly"}
            </span>
            <span className="text-white text-sm font-semibold tabular-nums">
              {formatPlanPrice(plan)}
              {plan.trialDays ? <span className="text-white/55 font-normal"> · {plan.trialDays}-day trial</span> : null}
            </span>
          </div>
        ))}
        <p className="text-white/50 text-[11px] mt-2">Website prices. In the iPhone app Apple charges the matching App Store prices set in App Store Connect.</p>
      </div>

      <p className="text-white text-[11px] font-bold tracking-wide uppercase mb-1">Test accounts</p>
      <p className="text-white/60 text-xs mb-3">Train Solo accounts that see the tiers before launch. Use them with TestFlight (sandbox purchases are free).</p>
      <div className="flex gap-2 mb-2">
        <input
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="customer@example.com"
          className="flex-1 min-w-0 rounded-lg px-3 py-2 text-sm text-white bg-transparent outline-none"
          style={{ border: `1px solid ${CLIENT_DARK_BORDER}` }}
        />
        <button
          type="button"
          disabled={busy || !email.trim()}
          onClick={() => changeTester(email, true)}
          className="text-sm font-semibold px-4 rounded-lg text-white disabled:opacity-40"
          style={{ backgroundColor: MEASURE_BLUE }}
        >
          Add
        </button>
      </div>
      {error && (
        <p className="text-xs mb-2" style={{ color: OVER_RED }}>
          {error}
        </p>
      )}
      {(settings.testEmails || []).map((addr) => (
        <div key={addr} className={row} style={{ borderColor: CLIENT_DARK_BORDER }}>
          <span className="text-white text-sm truncate">{addr}</span>
          <button type="button" disabled={busy} onClick={() => changeTester(addr, false)} className="text-xs font-semibold text-white/60">
            Remove
          </button>
        </div>
      ))}

      <BottomSheet open={confirmOpen} onClose={() => setConfirmOpen(false)} title="Go live with subscriptions?" dark>
        <div className="text-white text-sm space-y-2 mb-5">
          <p>Every Train Solo customer moves to Free / Plus / All Access, and single programs stop being sold. Before you do this:</p>
          <ul className="list-disc pl-5 space-y-1 text-white/70">
            <li>APEX 1.0.4 (in-app purchases) is approved and out on the App Store.</li>
            <li>Plus and All Access buy, renew and cancel correctly on a test account (TestFlight and the website).</li>
            <li>
              At least {LAUNCH_TARGET_PROGRAMS} programs are published ({published} now).
            </li>
          </ul>
        </div>
        <PrimaryButton dark className="w-full" onClick={() => setLive(true)} disabled={busy}>
          {busy ? "TURNING ON…" : "GO LIVE"}
        </PrimaryButton>
      </BottomSheet>
    </div>
  );
}
