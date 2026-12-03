import React, { useEffect, useRef, useState } from "react";
// Safari/iOS has never shipped the native BarcodeDetector API (confirmed
// against WebKit's own bug tracker and caniuse — still disabled behind a
// flag as of the current Safari release, having actually regressed
// further in iOS 18) and there's no indication that will change soon. On
// a device that's an Apple App Store app, that's not an edge case, it's
// most real users: without this, every one of them was silently falling
// back to html5-qrcode's bundled zxing-js decoder (a years-old, lightly
// maintained pure-JS port) no matter what the camera/region config below
// did, which is the actual reason a clear, real supermarket barcode
// (glossy/curved packaging in particular) can still fail to be read even
// after fixing the scan-region crop.
//
// This import installs a real `window.BarcodeDetector` using zxing-wasm —
// an actively maintained WebAssembly build of the genuine ZXing-C++
// engine, not a JS reimplementation — but only on a browser that doesn't
// already have one, so Chrome/Android keeps using its faster native
// hardware-accelerated decoder untouched. html5-qrcode's own
// `useBarCodeDetectorIfSupported` option (already enabled below) checks
// exactly this global, so this one import is what makes Safari/iOS use
// the same fast, boxless, native-BarcodeDetector code path Android
// already had — no change needed to the scanning logic itself. The one
// trade-off: the ~2-3MB WASM binary loads from jsDelivr's CDN on first
// real scan (not on app load), not bundled in this app's own build.
//
// Both are loaded only when the scanner opens (loadScannerLib below), not
// imported up here: this file sits on the coach console's and client
// app's launch path, and html5-qrcode alone was over a megabyte of the
// JavaScript every cold open had to load and run before showing anything.
let scannerLibPromise = null;
function loadScannerLib() {
  if (!scannerLibPromise) {
    scannerLibPromise = import("barcode-detector/polyfill")
      .then(() => import("html5-qrcode"))
      .catch((err) => {
        // Let the next open try again (e.g. it failed with no signal).
        scannerLibPromise = null;
        throw err;
      });
  }
  return scannerLibPromise;
}
import { Camera, X, Check, Plus, Minus, Trash2, UtensilsCrossed, ScanLine, Flashlight, FlashlightOff, ArrowLeft, ShieldCheck } from "lucide-react";
import { Card, BottomSheet, FullScreenOverlay, Field, TextInput, TextArea, PrimaryButton, SecondaryButton, DangerButton } from "../components/ui";
import { scaleFoodByUnit, unitsFor, UNIT_DEFS, MICRO_FIELDS_G, MICRO_FIELDS_MG, getAllFoods, isLiquidFood } from "../lib/foodDatabase";
import { lookupBarcode, isVariableWeightBarcode, stableBarcodeKey, detectBarcodeFormat, pickBestFoodForBarcode, buildCorrectedFood } from "../lib/barcodeLookup";
import { parseScannedCode, isVariableMeasureGtin } from "../lib/gs1";
import { fileToCompressedDataUrl } from "../lib/image";
import { useApp } from "../lib/AppContext";
import { matchesSearch } from "../lib/search";
import { scaleServings } from "../lib/nutritionLog";
import { MEASURE_BLUE, BG, BORDER, CLIENT_DARK_BG, CLIENT_DARK_BORDER } from "../theme";

// Ingredient macros already carry their own rounding, but summing several
// of them (each already rounded to 1dp) drifts into floating-point noise
// like 15.899999999999999 — round the running total too, not just each
// input, so every macro stat shown to a coach or client is clean to 1dp.
function round1(n) {
  return Math.round(n * 10) / 10;
}

// A servings-only food (a saved meal, a Fuel IQ pick, an older entry with
// no gram weight — see nutritionLog.js entrySourceFood) can only be scaled
// as a whole, so it gets this one unit instead of grams.
const SERVING_UNIT = { id: "serving", label: "serving", pluralLabel: "servings", grams: 1 };

/* ============================================================================
   FULL-SCREEN NUTRITION PAGES — the Add Food page and the food detail page
   share this shell: a fixed page over the app (body scroll locked by
   FullScreenOverlay, its own list scroll contained so a drag never moves
   the screen behind it), a back arrow / title / action header, and a
   swipe-right-from-the-left-edge to go back like a native page.
============================================================================ */

function useEdgeSwipeBack(onBack, disabled) {
  const [dx, setDx] = useState(0);
  const start = useRef(null);
  function onTouchStart(e) {
    const t = e.touches[0];
    start.current = !disabled && t && t.clientX <= 28 ? { x: t.clientX, y: t.clientY, horizontal: null } : null;
  }
  function onTouchMove(e) {
    const s0 = start.current;
    const t = e.touches[0];
    if (!s0 || !t) return;
    const ddx = t.clientX - s0.x;
    const ddy = t.clientY - s0.y;
    if (s0.horizontal === null && (Math.abs(ddx) > 8 || Math.abs(ddy) > 8)) s0.horizontal = Math.abs(ddx) > Math.abs(ddy);
    if (s0.horizontal) setDx(Math.max(0, ddx));
  }
  function onTouchEnd() {
    const s0 = start.current;
    start.current = null;
    if (s0?.horizontal && dx > 90) onBack();
    setDx(0);
  }
  return { dx, handlers: { onTouchStart, onTouchMove, onTouchEnd, onTouchCancel: onTouchEnd } };
}

export function NutritionPage({ title, onBack, action, footer, children, dark = false, z = 100, backDisabled = false, scrollRef }) {
  const { dx, handlers } = useEdgeSwipeBack(onBack, backDisabled);
  return (
    <FullScreenOverlay>
      <div
        className="fixed inset-0 flex flex-col overscroll-none"
        style={{
          zIndex: z,
          backgroundColor: dark ? CLIENT_DARK_BG : BG,
          transform: dx ? `translateX(${dx}px)` : undefined,
          transition: dx ? "none" : "transform 0.22s ease-out",
        }}
        {...handlers}
      >
        <div
          className="shrink-0 flex items-center justify-between gap-2 px-2 pt-[max(1.25rem,env(safe-area-inset-top))] pb-2 border-b"
          style={{ borderColor: dark ? CLIENT_DARK_BORDER : BORDER }}
        >
          <button
            onClick={onBack}
            disabled={backDisabled}
            aria-label="Back"
            className={`w-10 h-10 rounded-full flex items-center justify-center active:scale-90 transition-transform disabled:opacity-30 ${dark ? "text-white" : "text-black"}`}
          >
            <ArrowLeft size={22} />
          </button>
          <div className="flex-1 min-w-0 flex justify-center">{typeof title === "string" ? <span className={`font-semibold text-[17px] truncate ${dark ? "text-white" : "text-black"}`}>{title}</span> : title}</div>
          <div className="min-w-10 flex justify-end">{action || <span className="w-10" />}</div>
        </div>
        <div ref={scrollRef} className="flex-1 overflow-y-auto overscroll-contain" style={{ WebkitOverflowScrolling: "touch" }}>
          {children}
        </div>
        {footer}
      </div>
    </FullScreenOverlay>
  );
}

// Calories with the protein/carbs/fat split as one ring — the share of
// calories each macro supplies, in shades of the single accent.
const MACRO_SHADES = [1, 0.55, 0.25];
export function MacroRing({ cals, protein, carbs, fat, dark = false, size = 92 }) {
  const parts = [(Number(protein) || 0) * 4, (Number(carbs) || 0) * 4, (Number(fat) || 0) * 9];
  const total = parts.reduce((a, b) => a + b, 0);
  const r = size / 2 - 7;
  const c = 2 * Math.PI * r;
  let offset = 0;
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={7} stroke={dark ? "rgba(255,255,255,0.08)" : "rgba(0,0,0,0.06)"} />
        {total > 0 &&
          parts.map((p, i) => {
            const len = (p / total) * c;
            const el = (
              <circle
                key={i}
                cx={size / 2}
                cy={size / 2}
                r={r}
                fill="none"
                strokeWidth={7}
                stroke={MEASURE_BLUE}
                strokeOpacity={MACRO_SHADES[i]}
                strokeDasharray={`${Math.max(0, len - 1.5)} ${c}`}
                strokeDashoffset={-offset}
              />
            );
            offset += len;
            return el;
          })}
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className={`text-[24px] leading-none font-bold tabular-nums ${dark ? "text-white" : "text-black"}`}>{Math.round(Number(cals) || 0)}</span>
        <span className={`text-[11px] mt-0.5 ${dark ? "text-white/45" : "text-black/45"}`}>kcal</span>
      </div>
    </div>
  );
}

export function macroSplit({ protein, carbs, fat }) {
  const p = (Number(protein) || 0) * 4;
  const c = (Number(carbs) || 0) * 4;
  const f = (Number(fat) || 0) * 9;
  const t = p + c + f;
  if (!t) return { protein: 0, carbs: 0, fat: 0 };
  const pp = Math.round((p / t) * 100);
  const cp = Math.round((c / t) * 100);
  return { protein: pp, carbs: cp, fat: Math.max(0, 100 - pp - cp) };
}

/* ============================================================================
   FOOD QUANTITY PICKER — pick how many grams of a food-database item was
   eaten, scaling its per-100g macros live. Shared by every place a food gets
   picked from the database (main food log, photo-meal builder, saved meals).
============================================================================ */

// A unit's display label, pluralised when the quantity isn't exactly 1 (g/ml
// stay unpluralised — "150g", never "150gs").
function unitLabel(unit, qty) {
  if (unit.id === "g" || unit.id === "ml") return unit.label;
  return qty === 1 ? unit.label : unit.pluralLabel || `${unit.label}s`;
}

function presetsFor(food, unit) {
  if (unit.id === "g" || unit.id === "ml") {
    const base = food.defaultQty || 100;
    return [Math.round(base / 2), base, base * 2].filter((v, i, arr) => v > 0 && arr.indexOf(v) === i);
  }
  if (unit.id === "cup") return [0.5, 1, 1.5, 2];
  return [1, 2, 3, 4];
}

// `layout="page"` renders it as the full-screen food page (the main food
// log and editing a logged entry) instead of a bottom sheet; the builders
// (photo meal, create meal) keep the sheet. `meal`/`meals`/`onMealChange`
// add a Meal picker, `initialUnitId`/`initialQty` open it at an amount
// already chosen (editing an entry, re-logging a recent food), and
// `onDelete` adds a Delete entry button.
export function FoodQuantitySheet({
  food,
  onClose,
  onConfirm,
  onSaveCorrection,
  dark = false,
  layout = "sheet",
  meal,
  meals,
  onMealChange,
  initialUnitId,
  initialQty,
  confirmLabel,
  pageTitle = "Add Food",
  onDelete,
}) {
  const [unitId, setUnitId] = useState("g");
  const [qty, setQty] = useState(100);
  // onConfirm can be a real Firestore write (barcode scan / quick add /
  // search -> nutrition log) that's slow on a bad connection. Without this,
  // tapping ADD gave no feedback until the sheet happened to close, which
  // on a slow save looked exactly like the tap did nothing — leading to a
  // second scan-and-confirm of the same item, and a second, fully genuine
  // add landing in the log once the first one finally went through too.
  const [saving, setSaving] = useState(false);
  // `saving` alone doesn't actually close the race it was meant to close:
  // it's useState, which only takes effect on React's next render, so two
  // click dispatches landing in the same task (a touchend/click double-
  // fire for one physical tap) both read saving === false from the same
  // stale render and both call onConfirm — producing two genuine,
  // separately-committed log entries for one tap (the same bug class
  // already fixed for ClientApp.jsx's addSuggestion/addFood). A ref flips
  // synchronously, independent of any commit, so the second dispatch in
  // the same beat is dropped even before React re-renders.
  const confirmingRef = useRef(false);
  // One id per opening of this sheet, reused by every retry of ADD while
  // it stays open (a failed save keeps it open), so a retry reconciles to
  // the same entry via addFood's id check (ClientApp.jsx). It used to be
  // bucketed to the minute so a close-and-reopen also reconciled — but
  // that silently dropped a deliberate second add of the same food within
  // the minute. Closing mid-save is blocked below, and an offline save now
  // resolves at once ("saved on your phone"), so a reopen is a new add.
  const logIdRef = useRef(null);
  const [deleting, setDeleting] = useState(false);
  // Only ever shown for a scanned product whose data failed validation —
  // lets the client type in the real numbers off the pack instead of
  // closing this sheet and starting over in search/manual entry, which was
  // previously the only way to react to a flagged scan.
  const [correcting, setCorrecting] = useState(false);
  const [draft, setDraft] = useState({ cals: "", protein: "", carbs: "", fat: "" });

  const units = food ? (food.servingOnly ? [SERVING_UNIT] : unitsFor(food)) : [];

  useEffect(() => {
    if (food) {
      const list = food.servingOnly ? [SERVING_UNIT] : unitsFor(food);
      const startUnit = list.find((u) => u.id === initialUnitId) || list[0];
      // unitsFor()'s own first entry IS this food's correct base unit —
      // "ml" for a liquid, "g" otherwise — never hardcoded. Defaulting
      // to a bare "g" regardless of food type (the actual production
      // bug) meant a liquid's quantity sheet opened on a unit that
      // doesn't even exist in its own unit list: nothing in the "How
      // much did you have?" row matched, so the resolved unit silently
      // fell back to plain UNIT_DEFS.g elsewhere in this component too —
      // mislabeling the quantity shown ("600g" for a 600ml drink) and,
      // worse, once an extra unit like tbsp existed in the list, there
      // was nothing anchoring the fallback to the food's own base unit
      // instead of whatever button a stale state value happened to
      // still reference.
      setUnitId(startUnit.id);
      const isBase = startUnit.id === "g" || startUnit.id === "ml";
      setQty(initialQty != null && initialQty > 0 && (startUnit.id === initialUnitId || (isBase && !initialUnitId)) ? initialQty : food.servingOnly ? 1 : isBase ? food.defaultQty || 100 : 1);
      setSaving(false);
      setDeleting(false);
      confirmingRef.current = false;
      logIdRef.current = `${food.id}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
      setCorrecting(false);
      setDraft({ cals: String(food.cals ?? ""), protein: String(food.protein ?? ""), carbs: String(food.carbs ?? ""), fat: String(food.fat ?? "") });
    }
    // initialUnitId/initialQty always arrive together with a new `food`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [food]);

  if (!food) return null;

  function saveCorrection() {
    if (draft.cals === "" || Number.isNaN(Number(draft.cals))) return;
    onSaveCorrection({
      cals: draft.cals,
      protein: draft.protein === "" ? 0 : draft.protein,
      carbs: draft.carbs === "" ? 0 : draft.carbs,
      fat: draft.fat === "" ? 0 : draft.fat,
    });
    setCorrecting(false);
  }

  async function confirm() {
    if (confirmingRef.current) return;
    confirmingRef.current = true;
    setSaving(true);
    try {
      await onConfirm(scaled, logIdRef.current);
    } catch {
      // A rejected save leaves the sheet open (onConfirm's own caller
      // already shows an error toast explaining why) so retrying doesn't
      // require backing out and re-scanning — just re-enable the button
      // below rather than leaving it stuck, or letting this become an
      // unhandled rejection.
    } finally {
      confirmingRef.current = false;
      setSaving(false);
    }
  }

  // Falls back to this food's own base unit (units[0] — "ml" for a
  // liquid, "g" otherwise), never a hardcoded UNIT_DEFS.g, so a stale
  // unitId can't silently mislabel a liquid's quantity as grams.
  const unit = units.find((u) => u.id === unitId) || units[0] || UNIT_DEFS.g;
  const step = unit.id === "g" || unit.id === "ml" ? 10 : unit.id === "cup" || unit.id === "serving" ? 0.25 : 1;
  const presets = food.servingOnly ? [0.5, 1, 1.5, 2] : presetsFor(food, unit);
  const scaled = food.servingOnly ? scaleServings(food, qty) : scaleFoodByUnit(food, unitId, qty);

  async function remove() {
    if (deleting || saving) return;
    setDeleting(true);
    try {
      await onDelete();
    } catch {
      setDeleting(false);
    }
  }

  function selectUnit(id) {
    setUnitId(id);
    setQty(id === "g" || id === "ml" ? food.defaultQty || 100 : 1);
  }

  const noticesBlock = (
    <>
      {(food.fromBarcode || food.fromAFCD) && (
        <div className={dark ? "flex items-center gap-3 bg-white/[0.03] border border-white/8 rounded-2xl p-3 mb-4" : "flex items-center gap-3 bg-black/[0.03] border border-black/8 rounded-2xl p-3 mb-4"}>
          {/* Information-first: a scanned product's own catalog photo is
              decorative, not needed to log it accurately, so this always
              shows the plain scan icon rather than food/product imagery. */}
          <div className={dark ? "w-14 h-14 rounded-xl bg-white/8 flex items-center justify-center shrink-0" : "w-14 h-14 rounded-xl bg-black/8 flex items-center justify-center shrink-0"}>
            <ScanLine size={20} className={dark ? "text-white/25" : "text-black/25"} />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5">
              {food.brand && <p className={dark ? "text-white/40 text-[11px] truncate" : "text-black/40 text-[11px] truncate"}>{food.brand}</p>}
              {/* High confidence stays out of the way (a small green tick);
                  anything less than that gets a visible but calm nudge to
                  double-check — never a loud warning for data that's
                  merely incomplete rather than wrong (that's what the
                  red "doesn't add up" banner below is for). AFCD foods
                  carry no scan confidence score (there's no scan, no
                  barcode match to score) — `correctedByUser` is still the
                  signal that this exact entry was label-verified by a
                  client, same green tick either way. */}
              {(food.verificationLevel === "VERIFIED" || food.verificationLevel === "LIKELY" || (food.fromAFCD && food.correctedByUser)) && (
                <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold shrink-0" style={{ color: "#22C55E" }}>
                  <Check size={10} /> Verified
                </span>
              )}
              {(food.verificationLevel === "REVIEW" || food.verificationLevel === "UNVERIFIED") && !food.nutritionSuspect && (
                <span className={dark ? "text-[10px] font-semibold shrink-0 text-white/35" : "text-[10px] font-semibold shrink-0 text-black/35"}>⚠ Check nutrition</span>
              )}
            </div>
            <p className={dark ? "text-white/50 text-xs mt-0.5" : "text-black/50 text-xs mt-0.5"}>
              {food.fromAFCD
                ? "From the Australian Food Composition Database — not what you meant? Close this and search or enter it manually instead."
                : "Matched from the barcode database — not what you scanned? Close this and search or enter it manually instead."}
            </p>
          </div>
        </div>
      )}
      {food.nutritionSuspect && !correcting && (
        <div className={dark ? "bg-[#EF4444]/10 border border-[#EF4444]/25 rounded-2xl p-3 mb-4" : "bg-red-50 border border-red-100 rounded-2xl p-3 mb-4"}>
          <p className={dark ? "text-[#EF4444] text-xs font-semibold" : "text-red-700 text-xs font-semibold"}>Double-check this against the label</p>
          <p className={dark ? "text-white/50 text-[11px] mt-0.5" : "text-black/50 text-[11px] mt-0.5"}>
            The scanned data doesn't add up cleanly ({food.nutritionSuspectReason}) — the source listing may be wrong or mismatched. Check it against the pack before adding.
          </p>
          {onSaveCorrection && (
            <button
              onClick={() => setCorrecting(true)}
              className={dark ? "text-[#EF4444] text-[11px] font-semibold mt-2 underline" : "text-red-700 text-[11px] font-semibold mt-2 underline"}
            >
              Enter the correct numbers from the label
            </button>
          )}
        </div>
      )}
      {!food.nutritionSuspect && food.missingNutritionFields?.length > 0 && !correcting && (
        <div className={dark ? "bg-[#EF4444]/10 border border-[#EF4444]/25 rounded-2xl p-3 mb-4" : "bg-red-50 border border-red-100 rounded-2xl p-3 mb-4"}>
          <p className={dark ? "text-[#EF4444] text-xs font-semibold" : "text-red-700 text-xs font-semibold"}>
            Missing {food.missingNutritionFields.join(", ")} data
          </p>
          <p className={dark ? "text-white/50 text-[11px] mt-0.5" : "text-black/50 text-[11px] mt-0.5"}>
            The source listing doesn't have a value for this — it's shown as 0 below, not a real figure from the label. Check the pack before adding.
          </p>
          {onSaveCorrection && (
            <button
              onClick={() => setCorrecting(true)}
              className={dark ? "text-[#EF4444] text-[11px] font-semibold mt-2 underline" : "text-red-700 text-[11px] font-semibold mt-2 underline"}
            >
              Enter the correct numbers from the label
            </button>
          )}
        </div>
      )}
      {correcting && (
        <div className={dark ? "bg-white/[0.03] border border-white/8 rounded-2xl p-3 mb-4" : "bg-black/[0.03] border border-black/8 rounded-2xl p-3 mb-4"}>
          <p className={dark ? "text-white/60 text-xs font-semibold mb-2" : "text-black/60 text-xs font-semibold mb-2"}>
            Enter the values from the label (per 100{isLiquidFood(food) ? "ml" : "g"})
          </p>
          <div className="grid grid-cols-4 gap-1.5">
            {["cals", "protein", "carbs", "fat"].map((k) => (
              <input
                key={k}
                type="number"
                value={draft[k]}
                onChange={(e) => setDraft((d) => ({ ...d, [k]: e.target.value }))}
                placeholder={k}
                className={dark ? "bg-white/5 rounded-lg text-center text-white text-xs py-2 outline-none placeholder:text-white/25 placeholder:capitalize" : "bg-black/5 rounded-lg text-center text-black text-xs py-2 outline-none placeholder:text-black/25 placeholder:capitalize"}
              />
            ))}
          </div>
          <div className="flex gap-2 mt-2.5">
            <SecondaryButton dark={dark} className="flex-1 !py-2" onClick={() => setCorrecting(false)}>
              Cancel
            </SecondaryButton>
            <PrimaryButton dark={dark} className="flex-1 !py-2" onClick={saveCorrection} disabled={draft.cals === ""}>
              Save correction
            </PrimaryButton>
          </div>
        </div>
      )}
      {food.servingSizeUnverified && (
        <div className={dark ? "bg-white/[0.03] border border-white/8 rounded-2xl p-3 mb-4" : "bg-black/[0.03] border border-black/8 rounded-2xl p-3 mb-4"}>
          <p className={dark ? "text-white/60 text-xs font-semibold" : "text-black/60 text-xs font-semibold"}>Serving size not on the label</p>
          <p className={dark ? "text-white/40 text-[11px] mt-0.5" : "text-black/40 text-[11px] mt-0.5"}>
            This product didn't have a serving size on record — the quantity below is just a starting point, not a real figure from the pack. Check the label and adjust it before adding.
          </p>
        </div>
      )}
    </>
  );

  if (layout === "page") {
    const split = macroSplit(scaled);
    const busy = saving || deleting;
    const label = confirmLabel || "Log";
    const rowLabel = dark ? "text-white text-[15px]" : "text-black text-[15px]";
    const divider = { borderColor: dark ? CLIENT_DARK_BORDER : BORDER };
    const chip = (active) =>
      `shrink-0 px-3.5 py-2 rounded-full text-[13px] font-semibold transition-colors active:scale-95 ${
        active ? "text-white" : dark ? "bg-white/8 text-white/60" : "bg-black/[0.05] text-black/60"
      }`;
    return (
      <NutritionPage
        dark={dark}
        // Above bottom sheets (110), below the app toast (120) so a save
        // error is still visible over it.
        z={118}
        title={pageTitle}
        // Same reasoning as the sheet's swallowed onClose below: no backing
        // out from under a save that's still running.
        onBack={busy ? () => {} : onClose}
        backDisabled={busy}
        action={
          <button
            onClick={confirm}
            disabled={qty <= 0 || busy}
            className="px-3 h-10 text-[17px] font-semibold disabled:opacity-40"
            style={{ color: MEASURE_BLUE }}
          >
            {saving ? "Saving…" : label}
          </button>
        }
        footer={
          <div className="shrink-0 px-3 pt-2 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
            <PrimaryButton dark={dark} className="w-full" disabled={qty <= 0 || busy} onClick={confirm}>
              <Check size={16} /> {saving ? "SAVING…" : label.toUpperCase()}
            </PrimaryButton>
          </div>
        }
      >
        <div className="px-4 pt-5 pb-4">
          <div className="flex items-start gap-2">
            <h1 className={`text-[26px] leading-tight font-bold tracking-tight ${dark ? "text-white" : "text-black"}`}>{food.name}</h1>
            {(food.verificationLevel === "VERIFIED" || food.verificationLevel === "LIKELY" || food.correctedByUser) && (
              <ShieldCheck size={22} className="shrink-0 mt-1" style={{ color: MEASURE_BLUE }} aria-label="Verified" />
            )}
          </div>
          {food.brand && <p className={dark ? "text-white/45 text-sm mt-1" : "text-black/45 text-sm mt-1"}>{food.brand}</p>}
        </div>
        <div className="px-3">{noticesBlock}</div>
        <div className="border-t" style={divider}>
          {units.length > 1 && (
            <div className="px-4 py-3.5 border-b" style={divider}>
              <p className={rowLabel}>Serving size</p>
              <div className="flex gap-1.5 mt-2.5 overflow-x-auto -mx-4 px-4 no-scrollbar">
                {units.map((u) => (
                  <button key={u.id} onClick={() => selectUnit(u.id)} className={chip(unitId === u.id)} style={unitId === u.id ? { backgroundColor: MEASURE_BLUE } : undefined}>
                    {u.id === "piece" ? `1 ${u.label}` : unitLabel(u, 2)}
                  </button>
                ))}
              </div>
            </div>
          )}
          <div className="px-4 py-3.5 border-b" style={divider}>
            <div className="flex items-center justify-between gap-3">
              <p className={rowLabel}>{food.servingOnly ? "Number of servings" : "Amount"}</p>
              <div className="flex items-center gap-2">
                <button
                  aria-label="Less"
                  onClick={() => setQty((q) => Math.max(0, Math.round((q - step) * 100) / 100))}
                  className={dark ? "w-9 h-9 rounded-full bg-white/8 flex items-center justify-center text-white active:scale-90 transition-transform" : "w-9 h-9 rounded-full bg-black/[0.05] flex items-center justify-center text-black active:scale-90 transition-transform"}
                >
                  <Minus size={15} />
                </button>
                <div className="text-center w-20">
                  <input
                    type="number"
                    inputMode="decimal"
                    step={step}
                    value={qty}
                    aria-label="Amount"
                    onChange={(e) => setQty(Math.max(0, +e.target.value))}
                    className={`w-full text-center text-[22px] font-bold outline-none bg-transparent tabular-nums ${dark ? "text-white" : "text-black"}`}
                  />
                  <p className={dark ? "text-white/40 text-[11px] -mt-0.5" : "text-black/40 text-[11px] -mt-0.5"}>{unitLabel(unit, qty)}</p>
                </div>
                <button
                  aria-label="More"
                  onClick={() => setQty((q) => Math.round((q + step) * 100) / 100)}
                  className={dark ? "w-9 h-9 rounded-full bg-white/8 flex items-center justify-center text-white active:scale-90 transition-transform" : "w-9 h-9 rounded-full bg-black/[0.05] flex items-center justify-center text-black active:scale-90 transition-transform"}
                >
                  <Plus size={15} />
                </button>
              </div>
            </div>
            <div className="flex gap-1.5 mt-3 overflow-x-auto -mx-4 px-4 no-scrollbar">
              {presets.map((v) => (
                <button key={v} onClick={() => setQty(v)} className={chip(qty === v)} style={qty === v ? { backgroundColor: MEASURE_BLUE } : undefined}>
                  {v}
                  {unit.id === "g" || unit.id === "ml" ? unit.label : ` ${unitLabel(unit, v)}`}
                </button>
              ))}
            </div>
          </div>
          {meals && onMealChange && (
            <div className="px-4 py-3.5 border-b" style={divider}>
              <p className={rowLabel}>Meal</p>
              <div className="flex gap-1.5 mt-2.5 overflow-x-auto -mx-4 px-4 no-scrollbar">
                {meals.map((m) => (
                  <button key={m} onClick={() => onMealChange(m)} className={chip(meal === m)} style={meal === m ? { backgroundColor: MEASURE_BLUE } : undefined}>
                    {m}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
        <div className="flex items-center gap-4 px-4 py-6">
          <MacroRing cals={scaled.cals} protein={scaled.protein} carbs={scaled.carbs} fat={scaled.fat} dark={dark} />
          <div className="flex-1 grid grid-cols-3 gap-1">
            {[
              ["Protein", scaled.protein, split.protein, MACRO_SHADES[0]],
              ["Carbs", scaled.carbs, split.carbs, MACRO_SHADES[1]],
              ["Fat", scaled.fat, split.fat, MACRO_SHADES[2]],
            ].map(([l, v, pct, shade]) => (
              <div key={l} className="text-center">
                <p className="text-[11px] font-semibold tabular-nums" style={{ color: MEASURE_BLUE, opacity: Math.max(0.55, shade) }}>
                  {pct}%
                </p>
                <p className={`text-[19px] font-bold tabular-nums leading-tight mt-0.5 ${dark ? "text-white" : "text-black"}`}>{v}g</p>
                <p className={dark ? "text-white/45 text-[11px]" : "text-black/45 text-[11px]"}>{l}</p>
              </div>
            ))}
          </div>
        </div>
        {onDelete && (
          <div className="px-4 pb-8">
            <button
              onClick={remove}
              disabled={busy}
              className="w-full py-3 text-[15px] font-semibold text-[#EF4444] disabled:opacity-40 border-t"
              style={divider}
            >
              {deleting ? "Removing…" : "Delete entry"}
            </button>
          </div>
        )}
      </NutritionPage>
    );
  }

  return (
    // While a save is in flight, both the X button and the backdrop tap
    // normally call onClose straight through — that's how a client could
    // dismiss this sheet a beat after tapping ADD (before anything visibly
    // happened) and go rescan, while the save that was already running
    // kept going in the background and landed a second, genuine entry a
    // moment later. Swallowing onClose while saving forces them to wait
    // for the ADD button's own outcome instead of being able to bail out
    // from under it.
    <BottomSheet dark={dark} open={!!food} onClose={saving ? () => {} : onClose} title={food.name} keyboardSafeScroll>
      {noticesBlock}
      <p className={dark ? "text-white/40 text-xs text-center mb-4" : "text-black/40 text-xs text-center mb-4"}>How much did you have?</p>

      {units.length > 1 && (
        <div className="flex flex-wrap justify-center gap-1.5 mb-5">
          {units.map((u) => (
            <button
              key={u.id}
              onClick={() => selectUnit(u.id)}
              className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition-colors ${
                unitId === u.id ? (dark ? "bg-white text-black" : "bg-black text-white") : dark ? "bg-white/8 text-white/50" : "bg-black/8 text-black/50"
              }`}
            >
              {unitLabel(u, 2)}
            </button>
          ))}
        </div>
      )}

      <div className="flex items-center justify-center gap-4 mb-5">
        <button
          onClick={() => setQty((q) => Math.max(0, Math.round((q - step) * 100) / 100))}
          className={dark ? "w-11 h-11 rounded-full bg-white/8 flex items-center justify-center text-white shrink-0 active:scale-90 transition-transform" : "w-11 h-11 rounded-full bg-black/8 flex items-center justify-center text-black shrink-0 active:scale-90 transition-transform"}
        >
          <Minus size={16} />
        </button>
        <div className="text-center w-28">
          <input
            type="number"
            step={step}
            value={qty}
            onChange={(e) => setQty(Math.max(0, +e.target.value))}
            className={dark ? "w-full text-center text-3xl font-bold text-white outline-none bg-transparent" : "w-full text-center text-3xl font-bold text-black outline-none bg-transparent"}
          />
          <p className={dark ? "text-white/40 text-xs mt-0.5 tracking-wide uppercase" : "text-black/40 text-xs mt-0.5 tracking-wide uppercase"}>{unitLabel(unit, qty)}</p>
        </div>
        <button
          onClick={() => setQty((q) => Math.round((q + step) * 100) / 100)}
          className={dark ? "w-11 h-11 rounded-full bg-white/8 flex items-center justify-center text-white shrink-0 active:scale-90 transition-transform" : "w-11 h-11 rounded-full bg-black/8 flex items-center justify-center text-black shrink-0 active:scale-90 transition-transform"}
        >
          <Plus size={16} />
        </button>
      </div>

      <div className="flex flex-wrap justify-center gap-2 mb-5">
        {presets.map((v) => (
          <button
            key={v}
            onClick={() => setQty(v)}
            className={`px-3.5 py-1.5 rounded-full text-xs font-semibold ${
              qty === v ? (dark ? "bg-white text-black" : "bg-black text-white") : dark ? "bg-white/8 text-white/60" : "bg-black/8 text-black/60"
            }`}
          >
            {v}
            {unit.id === "g" || unit.id === "ml" ? unit.label : ` ${unitLabel(unit, v)}`}
          </button>
        ))}
      </div>

      <div className={dark ? "bg-white/8 rounded-2xl p-3.5 grid grid-cols-4 gap-2 mb-5" : "bg-black/8 rounded-2xl p-3.5 grid grid-cols-4 gap-2 mb-5"}>
        {[
          ["Cals", scaled.cals],
          ["Protein", `${scaled.protein}g`],
          ["Carbs", `${scaled.carbs}g`],
          ["Fat", `${scaled.fat}g`],
        ].map(([l, v]) => (
          <div key={l} className="text-center">
            <p className={dark ? "text-white font-bold text-sm" : "text-black font-bold text-sm"}>{v}</p>
            <p className={dark ? "text-white/40 text-[10px] mt-0.5" : "text-black/40 text-[10px] mt-0.5"}>{l}</p>
          </div>
        ))}
      </div>

      <PrimaryButton dark={dark} className="w-full" disabled={qty <= 0 || saving} onClick={confirm}>
        <Check size={16} /> {saving ? "ADDING…" : "ADD"}
      </PrimaryButton>
    </BottomSheet>
  );
}

/* ============================================================================
   BARCODE SCANNER — real camera + a live decode against Open Food Facts
============================================================================ */

// Product barcode formats only (skips QR/DataMatrix/etc. detection work,
// which speeds up recognition) and opts into the browser's native
// BarcodeDetector API where available — much faster and more reliable
// than the JS-only decoder html5-qrcode falls back to otherwise.
const barcodeFormats = (Html5QrcodeSupportedFormats) => [
  Html5QrcodeSupportedFormats.EAN_13,
  Html5QrcodeSupportedFormats.EAN_8,
  Html5QrcodeSupportedFormats.UPC_A,
  Html5QrcodeSupportedFormats.UPC_E,
  Html5QrcodeSupportedFormats.CODE_128,
  Html5QrcodeSupportedFormats.CODE_39,
  Html5QrcodeSupportedFormats.ITF,
  // GS1 2D codes, which are replacing barcodes on fresh meat first: a QR
  // ("GS1 Digital Link") or Data Matrix carrying the product number and,
  // on weighed packs, the net weight (src/lib/gs1.js).
  Html5QrcodeSupportedFormats.QR_CODE,
  Html5QrcodeSupportedFormats.DATA_MATRIX,
];

// Browsers/devices surface a camera failure in wildly inconsistent shapes
// (a structured MediaStream error name, a plain string, an Error with a
// differently-cased message) — check every signal we can rather than one
// brittle substring match, and give an actionable message per real cause
// instead of one catch-all "couldn't start the camera".
function classifyCameraError(err) {
  // html5-qrcode rejects with a plain string in several cases (not an Error
  // object), so `err` itself — not just `err.message` — is a real signal.
  const name = err?.name || "";
  const raw = String(err?.message || err || "");
  const msg = raw.toLowerCase();
  if (name === "NotAllowedError" || msg.includes("permission") || msg.includes("denied")) {
    return { text: "Camera permission denied — allow camera access for this app in your browser/device settings, then try again.", raw };
  }
  if (name === "NotFoundError" || msg.includes("notfound") || msg.includes("no camera")) {
    return { text: "No camera found on this device.", raw };
  }
  if (name === "NotReadableError" || name === "TrackStartError" || msg.includes("notreadable") || msg.includes("trackstart") || msg.includes("in use")) {
    return { text: "Your camera seems to be in use by another app — close other camera apps or tabs and try again.", raw };
  }
  if (name === "OverconstrainedError" || msg.includes("overconstrained") || msg.includes("constraint")) {
    return { text: "This device's camera doesn't support the requested mode.", raw };
  }
  if (msg.includes("mediadevices not supported") || msg.includes("streaming not supported")) {
    return {
      text:
        "This browser can't access the camera here. If you opened this from the app icon on your home screen, try opening the site directly in Safari/Chrome instead — camera access inside installed PWAs is unreliable on some iOS versions.",
      raw,
    };
  }
  return { text: "Couldn't start the camera. Try closing and reopening this screen.", raw };
}

// Html5Qrcode.stop() is NOT an async function — on its unhappy path (no
// active scan session) it does a bare synchronous `throw`, not a rejected
// promise. A `.catch()` chained onto that call never attaches, because the
// throw happens before stop() returns anything to chain onto — it has to be
// a real try/catch. This one helper is used everywhere we stop a scanner so
// that fact only has to be remembered once.
async function safeStop(instance) {
  if (!instance) return;
  try {
    await instance.stop();
  } catch {
    // Already stopped/never started — nothing to do.
  }
}

// A cached barcode result is trusted for this long before it's treated
// as worth a quiet refresh — long enough that normal use never feels
// slower (every scan of an already-known barcode still adds instantly
// off the cache), short enough that a product reformulation or a label
// correction upstream on Open Food Facts doesn't sit stale indefinitely.
const CACHE_STALE_MS = 90 * 24 * 60 * 60 * 1000; // 90 days

// Must match BARCODE_DEBUG_FLAG in src/coach/CoachMore.jsx (the toggle
// lives there, not duplicated here as an import — this file is used by
// the client app, that one's coach-only, and the two don't otherwise
// share any dependency in either direction).
const BARCODE_DEBUG_FLAG = "apex_barcode_scan_debug";

export function BarcodeScanSheet({ open, onClose, onAdd, dark = false }) {
  const { db, createFood, updateFood, findCustomFoodByBarcode } = useApp();
  const [status, setStatus] = useState("scanning"); // scanning | detected | looking-up | error | not-found
  const [detectedCode, setDetectedCode] = useState("");
  const [error, setError] = useState("");
  const [errorDetail, setErrorDetail] = useState("");
  const [scanKey, setScanKey] = useState(0);
  const [manual, setManual] = useState({ name: "", cals: "", protein: "", carbs: "", fat: "" });
  const [codeEntryOpen, setCodeEntryOpen] = useState(false);
  const [manualCode, setManualCode] = useState("");
  const [torchSupported, setTorchSupported] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [debugInfo, setDebugInfo] = useState(null); // live scan diagnostics — only populated/shown when BARCODE_DEBUG_FLAG is set
  const debugEnabled = (() => {
    try {
      return localStorage.getItem(BARCODE_DEBUG_FLAG) === "1";
    } catch {
      return false;
    }
  })();
  // Net weight read from a weighed pack's GS1 QR / Data Matrix code — the
  // amount the food page opens at for this scan only (never saved onto
  // the library food, since the next pack weighs something else).
  const packWeightRef = useRef(null);
  const [scanHint, setScanHint] = useState("");
  function withPackWeight(food) {
    const g = packWeightRef.current;
    return g && food && !isLiquidFood(food) ? { ...food, defaultQty: g } : food;
  }
  const lookedUpCodeRef = useRef(""); // the digits actually resolved — tagged onto a food saved to the library so the next scan/entry of the same barcode is instant
  const scannerRef = useRef(null);
  // Mirrors this scan session's openedAt/detectedAt out of the scanning
  // effect below so resolveCode — a sibling function, not part of that
  // effect — can compute and log the full detection/lookup/total latency
  // breakdown Phase 16 of a real audit calls for, instead of guessing.
  const scanTimingRef = useRef({ openedAt: null, detectedAt: null });
  const elId = "barcode-scanner-region";
  // Same check used to decide the scan region below — when true, detection
  // runs on the full camera frame (see the big comment in the effect), so
  // html5-qrcode never draws its own shaded aiming box. This purely
  // cosmetic overlay replaces it so the person still has a guide to line
  // the barcode up against, without that box being what actually limits
  // detection.
  // The polyfill installs BarcodeDetector where it's missing, so this turns
  // true once the scanner code has loaded (see the effect below).
  const [hasNativeDetector, setHasNativeDetector] = useState(() => typeof window !== "undefined" && "BarcodeDetector" in window);
  // Set true the instant this sheet closes (or unmounts) — a scan's lookup
  // is a network round-trip that can easily still be in flight when the
  // client backs out, and without this, that lookup finishing late would
  // still call onAdd() and pop the quantity sheet back open on a screen
  // the client already left, looking like the scan "did nothing" and then
  // randomly surfaced a food to confirm out of nowhere.
  const closedRef = useRef(true);

  function toggleTorch() {
    if (!scannerRef.current) return;
    const next = !torchOn;
    scannerRef.current
      .applyVideoConstraints({ advanced: [{ torch: next }] })
      .then(() => setTorchOn(next))
      .catch(() => {
        // Some devices report torch support but reject the constraint at
        // apply-time anyway — leave the toggle where it was rather than
        // showing it "on" when nothing actually lit up.
      });
  }

  // Runs a barcode (scanned or typed) through the food library first —
  // a barcode saved to the library on a previous "not found" pass should
  // resolve instantly next time, without ever hitting Open Food Facts —
  // then falls back to the real network lookup.
  // A typed code: the digits of a barcode, or a pasted GS1 link.
  function resolveTyped(text) {
    const parsed = parseScannedCode(text);
    packWeightRef.current = parsed.kind === "gs1" ? parsed.netWeightGrams : null;
    resolveCode(parsed.kind === "gs1" ? parsed.gtin : text);
  }

  async function resolveCode(code) {
    const digits = String(code).replace(/\D/g, "");
    // Real latency breakdown, logged at every terminal outcome — not a
    // guess. detectionLatencyMs is how long the camera took to find a
    // trustworthy barcode at all; lookupLatencyMs is purely the product
    // lookup (cache or network); totalLatencyMs is what the person
    // actually experienced start to finish (POINT -> PRODUCT).
    const { openedAt, detectedAt } = scanTimingRef.current;
    const detectionLatencyMs = openedAt != null && detectedAt != null ? Math.round(detectedAt - openedAt) : null;
    function logOutcome(outcome, extra) {
      const lookupLatencyMs = Math.round(performance.now() - (detectedAt ?? performance.now()));
      const totalLatencyMs = openedAt != null ? Math.round(performance.now() - openedAt) : null;
      // eslint-disable-next-line no-console
      console.debug("[barcode-scan-perf]", { outcome, code: digits, detectionLatencyMs, lookupLatencyMs, totalLatencyMs, ...extra });
    }
    // A deli/meat/produce scale barcode bakes that day's price or weight
    // into the code itself — the SAME item comes out as a different full
    // barcode every time it's weighed. Cache and re-look-up by just its
    // stable store-item-code portion instead, or every purchase of the
    // exact same product would miss the library and demand a fresh manual
    // entry forever. A normal product barcode is unaffected — its "stable
    // key" is just the whole code.
    const cacheKey = stableBarcodeKey(digits);
    lookedUpCodeRef.current = cacheKey;
    setCodeEntryOpen(false);
    setStatus("looking-up");
    const lookupDebugStartedAt = performance.now();
    if (debugEnabled) {
      setDebugInfo((d) => ({ ...d, lookup: "looking-up" }));
    }
    // More than one customFoods doc can share a barcode — a client's own
    // correction (buildCorrectedFood) is always a fresh create, never an
    // update, so the original scanned entry and a correction for it can
    // coexist. Always resolve to the best one, never just the first one
    // this device's local array happens to list.
    const known = pickBestFoodForBarcode((db.customFoods || []).filter((f) => f.barcode === cacheKey));
    if (known) {
      logOutcome("cache-hit", { verificationLevel: known.verificationLevel, confidenceScore: known.confidenceScore });
      if (debugEnabled) {
        setDebugInfo((d) => ({
          ...d,
          lookup: `found (local library cache) · ${Math.round(performance.now() - lookupDebugStartedAt)}ms · verification ${known.verificationLevel || "n/a"}${
            known.confidenceScore != null ? ` · confidence ${known.confidenceScore}` : ""
          }`,
        }));
      }
      if (closedRef.current) return;
      onAdd(withPackWeight({ ...known, per: known.per ?? 100, defaultQty: known.defaultQty ?? 100 }));
      // A user's own correction is never silently refreshed over — it's
      // the most trustworthy thing on record for this barcode (a human
      // read it off the real pack) and a later automated re-fetch
      // overwriting it quietly would undo the whole point of learning
      // from it. Anything else (an original Open Food Facts result) past
      // CACHE_STALE_MS gets a silent background re-check so the add the
      // client is already doing stays instant either way — if the
      // product's listing changed upstream, the saved entry catches up
      // next time without ever blocking this scan on it.
      //
      // customFoods' own security rules (firestore.rules) only grant
      // update/delete to a coach — any signed-in user can create one, but
      // the shared library itself is coach-write-only by design, so one
      // client's device can't corrupt what every other client reads. That
      // means this refresh silently no-ops (caught below) for the
      // overwhelmingly common case of a client scanning on their own
      // account; it only actually writes back when triggered from a
      // coach's own auth context (e.g. coaching a client via "View as
      // Client"). That's the rule working as intended, not a bug in this
      // feature — a client-writable shared library would be a real
      // integrity regression, so this isn't loosened to "fix" it.
      if (!known.correctedByUser && (!known.verifiedAt || Date.now() - known.verifiedAt > CACHE_STALE_MS) && !isVariableWeightBarcode(digits)) {
        lookupBarcode(cacheKey)
          .then((fresh) => {
            const { id: _offId, ...freshData } = fresh;
            updateFood(known.id, { ...freshData, barcode: cacheKey, verifiedAt: Date.now() });
          })
          .catch(() => {
            // Still not found / still no nutrition on a refresh — leave the
            // existing cached entry exactly as it is rather than clobbering
            // a working result with a failed re-check.
          });
      }
      return;
    }
    if (isVariableMeasureGtin(digits)) {
      // A weighed pack's GS1 QR / Data Matrix (meat, deli): a stable
      // product number, so — like the scale-label case below — it's added
      // once from the label and remembered for every later pack of it,
      // but it will never be in Open Food Facts.
      logOutcome("variable-measure-skip-network");
      if (closedRef.current) return;
      setError(
        `Code scanned: ${digits}${packWeightRef.current ? ` · pack weight ${packWeightRef.current}g` : ""}\nThis is a weighed pack (meat, deli). Add its nutrition per 100g from the label once below — next time anyone scans this product it fills in by itself.`
      );
      setErrorDetail("");
      setManual({ name: "", cals: "", protein: "", carbs: "", fat: "" });
      setStatus("not-found");
      return;
    }
    if (isVariableWeightBarcode(digits)) {
      // This exact code will never be a real Open Food Facts product —
      // it's store-specific and different every time it's printed — so
      // skip the network round-trip that can only ever come back empty
      // and go straight to manual entry, saved under the stable key above
      // so this same deli item is a one-time entry, not a repeat chore.
      logOutcome("variable-weight-skip-network");
      if (debugEnabled) {
        setDebugInfo((d) => ({ ...d, lookup: "skipped network lookup — variable-weight (deli/scale) barcode" }));
      }
      if (closedRef.current) return;
      setError(
        `Barcode scanned: ${digits}\nThis looks like an in-store scale label (deli/meat/produce) — add its nutrition once below and it'll be remembered next time you scan this item.`
      );
      setErrorDetail("");
      setManual({ name: "", cals: "", protein: "", carbs: "", fat: "" });
      setStatus("not-found");
      return;
    }
    const lookupStartedAt = performance.now();
    try {
      const food = await lookupBarcode(digits);
      logOutcome("network-hit", { verificationLevel: food.verificationLevel, confidenceScore: food.confidenceScore });
      if (debugEnabled) {
        setDebugInfo((d) => ({
          ...d,
          lookup: `found (network) · ${Math.round(performance.now() - lookupStartedAt)}ms · verification ${food.verificationLevel || "n/a"}${
            food.confidenceScore != null ? ` · confidence ${food.confidenceScore}` : ""
          }`,
        }));
      }
      // Save every successful lookup into the shared food library — permanently,
      // for every client, not just the manual-entry fallback for a "not found"
      // scan — otherwise a real, fully-resolved product (found on Open Food
      // Facts) was only ever used for this one log entry and never became
      // searchable by name for anyone else, defeating the point of a shared
      // library. This write happens even if the client backed out of the
      // scanner before the lookup finished (closedRef.current) — the library
      // gain shouldn't depend on them staying on this screen. Strip OFF's own
      // `off_<code>` id first so createFood mints a real Firestore id instead
      // of writing under a mismatched one.
      const { id: _offId, ...foodData } = food;
      // A fresh (not locally-cached) check right before creating — closes
      // most of the window where another client scanning this exact
      // barcode moments earlier already landed a library entry that
      // hasn't synced down to this device's own cache yet. Catches what
      // the db.customFoods cache check above the whole scan can't: that
      // check only ever sees what this device already knew when the scan
      // started, not what happened while the network lookup was in flight.
      const existing = await findCustomFoodByBarcode(cacheKey);
      const saved = existing ? { ...existing, per: existing.per ?? 100, defaultQty: existing.defaultQty ?? 100 } : createFood({ ...foodData, barcode: cacheKey, verifiedAt: Date.now() });
      if (closedRef.current) return;
      onAdd(withPackWeight(saved));
    } catch (err) {
      logOutcome(err.notFound ? "not-found" : "lookup-error", { notFound: !!err.notFound });
      if (debugEnabled) {
        setDebugInfo((d) => ({
          ...d,
          lookup: `${err.notFound ? "barcode valid, no product found" : "lookup error"} · ${Math.round(performance.now() - lookupStartedAt)}ms · ${err.message || ""}`,
        }));
      }
      if (closedRef.current) return;
      setError(err.message);
      setErrorDetail("");
      setManual({ name: err.productName || "", cals: "", protein: "", carbs: "", fat: "" });
      setStatus(err.notFound ? "not-found" : "error");
    }
  }

  useEffect(() => {
    if (!open) return;
    closedRef.current = false;
    setScanHint("");
    packWeightRef.current = null;
    setStatus("scanning");
    setError("");
    setErrorDetail("");
    setTorchSupported(false);
    setTorchOn(false);

    // Fail fast with a specific, actionable message when the browser has no
    // camera API at all here (most commonly: opened from the home-screen
    // PWA icon on an iOS version that doesn't support it there) instead of
    // burning through three doomed start() attempts first.
    if (!navigator.mediaDevices?.getUserMedia) {
      const classified = classifyCameraError("navigator.mediaDevices not supported");
      setError(classified.text);
      setErrorDetail(classified.raw);
      setStatus("error");
      return;
    }

    let cancelled = false;
    let stopped = false;
    let activeScanner = null; // the instance that actually succeeded, if any

    // Dev-only timing/frame instrumentation (console always; the on-screen
    // overlay below only when BARCODE_DEBUG_FLAG is on). openedAt is
    // captured once per sheet-open, not per camera-constraint retry, so it
    // reflects what the person actually experienced end to end.
    const perf = { openedAt: performance.now(), cameraReadyAt: null, detectedAt: null, framesProcessed: 0 };
    scanTimingRef.current = { openedAt: perf.openedAt, detectedAt: null };
    function logPerf(outcome, extra) {
      const t = (ms) => (ms == null ? null : Math.round(ms - perf.openedAt));
      // eslint-disable-next-line no-console
      console.debug("[barcode-scan-perf]", {
        outcome,
        cameraReadyMs: t(perf.cameraReadyAt),
        detectedMs: t(perf.detectedAt),
        framesProcessed: perf.framesProcessed,
        ...extra,
      });
    }
    if (debugEnabled) {
      setDebugInfo({
        camera: "not-ready",
        decoder: "loading",
        formats: "loading",
        framesProcessed: 0,
        lastDetection: null,
        lastFormatCheck: null,
        lookup: "idle",
      });
    }

    async function onDecoded(scannedText) {
      if (stopped) return;
      // A QR / Data Matrix code: a GS1 one names the product (and a weighed
      // pack's weight); any other QR code is just a website link, which
      // can't identify the food — say so and keep scanning.
      const parsed = parseScannedCode(scannedText);
      if (parsed.kind === "url") {
        setScanHint("That QR code is a website link, not the product. Scan the barcode, or the other code on the pack.");
        return;
      }
      packWeightRef.current = parsed.kind === "gs1" ? parsed.netWeightGrams : null;
      const decodedText = parsed.kind === "gs1" ? parsed.gtin : scannedText;
      const detectedDigits = decodedText.replace(/\D/g, "");
      // Reject a decode the checksum itself proves is wrong BEFORE locking
      // the scan session to it, instead of accepting every raw detection
      // blindly. A barcode whose length matches a real GTIN format
      // (EAN-8/UPC-A/EAN-13) but whose check digit doesn't match is strong
      // evidence of a genuine misread (motion blur, a reflection off glossy
      // packaging catching one digit wrong) — not a real product that
      // happens to be missing from the database. Silently ignoring it and
      // continuing to scan is the "LOW CONFIDENCE -> ignore" behaviour;
      // locking onto it would instead dead-end the person on a "not found"
      // screen for a barcode that was never real. A format this function
      // can't check (CODE_128/CODE_39/ITF, or an unrecognised length)
      // reports `valid: null` ("can't confirm either way") and is never
      // rejected here — only a *confirmed* failure is.
      const formatCheck = detectBarcodeFormat(detectedDigits);
      if (formatCheck.valid === false) {
        logPerf("rejected-bad-checksum", { code: detectedDigits, format: formatCheck.format });
        if (debugEnabled) {
          setDebugInfo((d) => ({
            ...d,
            lastDetection: detectedDigits,
            lastFormatCheck: `${formatCheck.format} · check digit FAIL — ignored, still scanning`,
          }));
        }
        return; // camera keeps running, foreverScan schedules the next frame itself
      }
      stopped = true;
      perf.detectedAt = performance.now();
      scanTimingRef.current.detectedAt = perf.detectedAt;
      logPerf("detected", { code: detectedDigits, format: formatCheck.format });
      if (debugEnabled) {
        setDebugInfo((d) => ({
          ...d,
          lastDetection: detectedDigits,
          lastFormatCheck: `${formatCheck.format} · check digit ${formatCheck.valid === true ? "PASS" : "n/a"}`,
          detectedMs: Math.round(perf.detectedAt - perf.openedAt),
        }));
      }
      await safeStop(activeScanner);
      // Instant feedback that the decode itself succeeded — one React
      // paint, not a timed pause. The lookup starts in the very same tick
      // (resolveCode is called directly below, not deferred behind a
      // setTimeout) — a fixed delay here would be dead time added to every
      // single scan for no reason, exactly what a fast scanner can't afford.
      setDetectedCode(detectedDigits);
      setStatus("detected");
      if (!cancelled) resolveCode(decodedText);
    }

    // THE fix for "detects slowly or not at all": html5-qrcode's `qrbox`
    // isn't a visual-only guide — it's a hard crop. The library draws
    // *only* that rectangle of the video frame onto the canvas it hands to
    // the decoder (native BarcodeDetector or the zxing-js fallback); any
    // barcode outside it is never even looked at, no matter how long you
    // hold the camera still (confirmed by reading html5-qrcode's own
    // source, not assumed). A barcode on a curved tub, printed small, or
    // simply not dead-centre in frame was being silently skipped — that's
    // a miss, not a slow detection, and it's exactly the "ice cream tub"
    // failure case. Scanning the full frame instead is what MyFitnessPal
    // and most commercial scanners actually do; the on-screen box is
    // purely a user-aiming aid there, decoupled from what gets scanned.
    //
    // The browser's native BarcodeDetector (used automatically via
    // useBarCodeDetectorIfSupported below) decodes a frame in single-digit
    // milliseconds — hardware-accelerated, not a JS loop — so scanning the
    // full frame on it costs nothing noticeable. The zxing-js JS fallback
    // (older/unsupported browsers) is real CPU work per pixel, so going
    // full-frame there risks dropping fps on a low-end device; it gets a
    // generously larger box than before instead of true full-frame, a
    // real reliability/performance trade rather than a blind copy-paste.
    const scanConfigFor = (nativeDetector) => ({
      fps: 30,
      disableFlip: true,
      ...(nativeDetector
        ? {}
        : {
            qrbox: (viewfinderWidth, viewfinderHeight) => {
              const width = Math.round(viewfinderWidth * 0.95);
              const height = Math.round(Math.min(viewfinderHeight * 0.8, width * 0.7));
              return { width, height };
            },
          }),
    });
    const noop = () => {
      // per-frame "no code found yet" callback — expected, just tallied
      // for the dev perf log so a slow/failing scan shows exactly how
      // many frames were actually looked at before giving up or hitting.
      perf.framesProcessed += 1;
      // Every frame would be excessive re-rendering for a debug overlay
      // nobody but a dev enables — a few updates a second is plenty to see
      // it's alive and counting, without turning the overlay itself into
      // scanner-slowing overhead.
      if (debugEnabled && perf.framesProcessed % 5 === 0) {
        setDebugInfo((d) => ({ ...d, framesProcessed: perf.framesProcessed }));
      }
    };

    // Prefer the rear camera, but a device that rejects that constraint
    // (some laptops/tablets, odd Android camera stacks) shouldn't just
    // dead-end — fall back to whatever camera the browser will give us
    // before giving up and showing an error. Each attempt gets its own
    // fresh Html5Qrcode instance — reusing one instance across retries
    // could leave its internal state machine mid-transition from the
    // failed attempt and made every retry fail with an unrelated
    // "already under transition" error instead of a real camera error.
    // The first attempt asks for a sharper feed (1920x1080) than before —
    // more resolution for the decoder to read a small/distant barcode off
    // of — falling back to the old 1280x720 ask, then no constraint at all,
    // so a device that can't deliver 1080p still ends up scanning instead
    // of failing outright.
    // `advanced` constraints are "best effort" per spec — a browser that
    // doesn't understand one of these keys just ignores that entry rather
    // than failing the whole getUserMedia call, so this is safe to ask for
    // unconditionally rather than feature-detecting it first. Continuous
    // autofocus matters a lot for a barcode held at an arbitrary distance
    // (a tub pulled out of the fridge, not a flat card held at a fixed
    // spot) — without it, some devices default to a fixed focus plane that
    // never resolves a barcode held closer or farther than that. Continuous
    // exposure/white-balance matter just as much for real supermarket
    // conditions this app is actually used in — bright overhead strip
    // lighting, dim fridge/freezer aisles, glossy or foil packaging
    // throwing a hard reflection — a camera locked to whatever exposure it
    // happened to start with won't adapt as the product or lighting
    // changes mid-scan the way a continuous mode does.
    const CONTINUOUS_CAMERA_ADVANCED = [{ focusMode: "continuous", exposureMode: "continuous", whiteBalanceMode: "continuous" }];
    const constraintAttempts = [
      { facingMode: "environment", width: { ideal: 1920 }, height: { ideal: 1080 }, advanced: CONTINUOUS_CAMERA_ADVANCED },
      { facingMode: "environment", width: { ideal: 1280 }, height: { ideal: 720 }, advanced: CONTINUOUS_CAMERA_ADVANCED },
      { facingMode: "environment" },
      {},
    ];

    (async () => {
      let lib;
      try {
        lib = await loadScannerLib();
      } catch (err) {
        if (cancelled) return;
        logPerf("scanner-load-failed", { reason: String(err?.message || err) });
        setError("Couldn't load the scanner. Check your connection and try again.");
        setErrorDetail(String(err?.message || err));
        setStatus("error");
        return;
      }
      if (cancelled) return;
      const { Html5Qrcode, Html5QrcodeSupportedFormats } = lib;
      const formats = barcodeFormats(Html5QrcodeSupportedFormats);
      const nativeDetector = "BarcodeDetector" in window;
      setHasNativeDetector(nativeDetector);
      if (debugEnabled) {
        setDebugInfo((d) => ({
          ...d,
          decoder: nativeDetector ? "BarcodeDetector (native or polyfilled)" : "zxing-js fallback",
          formats: formats.map((f) => Object.keys(Html5QrcodeSupportedFormats).find((k) => Html5QrcodeSupportedFormats[k] === f)).join(", "),
        }));
      }
      const scanConfig = scanConfigFor(nativeDetector);
      let lastErr = null;
      for (const constraints of constraintAttempts) {
        if (cancelled) return;
        const instance = new Html5Qrcode(elId, {
          verbose: false,
          formatsToSupport: formats,
          useBarCodeDetectorIfSupported: true,
        });
        try {
          await instance.start(constraints, scanConfig, onDecoded, noop);
          if (cancelled) {
            // The sheet closed while this attempt was still resolving —
            // shut down the camera we just opened instead of leaking it.
            safeStop(instance).finally(() => instance.clear());
            return;
          }
          perf.cameraReadyAt = performance.now();
          if (debugEnabled) {
            setDebugInfo((d) => ({ ...d, camera: "ready", cameraReadyMs: Math.round(perf.cameraReadyAt - perf.openedAt) }));
          }
          activeScanner = instance;
          scannerRef.current = instance;
          // Torch support varies by device/browser and isn't knowable ahead
          // of a running track — only offer the toggle when this camera
          // actually reports it, rather than showing a button that does
          // nothing on devices/browsers that don't support it (most
          // laptops, some iOS Safari versions).
          try {
            if (instance.getRunningTrackCapabilities?.().torch) setTorchSupported(true);
          } catch {
            // capability check itself isn't universally supported — treat as unsupported
          }
          return;
        } catch (err) {
          lastErr = err;
          try {
            await instance.clear();
          } catch {
            // never got as far as rendering anything — nothing to clear
          }
        }
      }
      if (!cancelled) {
        const classified = classifyCameraError(lastErr);
        logPerf("camera-failed", { reason: classified.raw });
        if (debugEnabled) {
          setDebugInfo((d) => ({ ...d, camera: `failed — ${classified.raw}` }));
        }
        setError(classified.text);
        setErrorDetail(classified.raw);
        setStatus("error");
      }
    })();

    return () => {
      cancelled = true;
      closedRef.current = true;
      // onDecoded may already have stopped (and be mid-lookup on) this exact
      // instance — that's the crash this used to hit: stop() throws
      // synchronously when called on an already-stopped scanner, and that
      // throw happened during cleanup with nothing to catch it. Only stop
      // it here if this cleanup is the first thing to do so.
      const alreadyStopped = stopped;
      stopped = true;
      if (activeScanner && !alreadyStopped) {
        safeStop(activeScanner).finally(() => activeScanner.clear());
      }
      // Belt-and-braces: on some browsers Html5Qrcode's own stop()/clear()
      // doesn't fully release the camera hardware (the recording indicator
      // stays on), which keeps decoding frames — real, continuous CPU/GPU
      // work — running invisibly in the background for the rest of the
      // session. That's exactly the kind of load that can make the rest of
      // the app feel like it's silently not responding to state updates
      // until something (backgrounding the tab, for one) forces the
      // browser to actually free the camera. Explicitly stopping any
      // leftover tracks on the scan region's <video> closes that gap.
      const region = document.getElementById(elId);
      const video = region?.querySelector("video");
      const stream = video?.srcObject;
      if (stream?.getTracks) {
        stream.getTracks().forEach((track) => track.stop());
      }
      if (video) video.srcObject = null;
      setStatus("scanning");
    };
  }, [open, scanKey]);

  function scanAgain() {
    setScanKey((k) => k + 1);
  }

  function addManual() {
    if (!manual.name.trim() || manual.cals === "") return;
    // Clamped to zero — this entry is saved to the SHARED food library
    // (every client can find and log it by name), so a typo like a
    // leading "-" can't quietly push every future day it's logged on
    // below zero or corrupt the library with a nonsensical value.
    const data = {
      name: manual.name.trim(),
      cals: Math.max(0, Math.round(Number(manual.cals) || 0)),
      protein: Math.max(0, Number(manual.protein) || 0),
      carbs: Math.max(0, Number(manual.carbs) || 0),
      fat: Math.max(0, Number(manual.fat) || 0),
      per: 100,
      defaultQty: 100,
    };
    // Always saved to the shared food library — same as Quick Add — so a
    // barcode that comes up empty (or scanned data that didn't add up)
    // only ever needs a manual entry once. Typed straight off the real
    // pack by a person beats anything a crowd-sourced database returned,
    // so this is marked VERIFIED outright rather than inheriting
    // whatever uncertain score the original scan carried — the next
    // time this exact barcode is scanned, resolveCode's cache check
    // below returns this corrected entry before any network lookup ever
    // runs, so the correction sticks for every future scan of it.
    const withBarcode = lookedUpCodeRef.current
      ? { ...data, barcode: lookedUpCodeRef.current, verificationLevel: "VERIFIED", confidenceScore: 100, correctedByUser: true, verifiedAt: Date.now() }
      : data;
    onAdd(withPackWeight(createFood(withBarcode)));
  }

  if (!open) return null;

  return (
    <FullScreenOverlay>
      <div className={dark ? "fixed inset-0 z-[135] bg-black flex flex-col overflow-y-auto" : "fixed inset-0 z-[135] bg-white flex flex-col overflow-y-auto"}>
        <div className="flex items-center justify-between px-5 pt-6 pb-3">
          <span className={dark ? "text-white font-semibold" : "text-black font-semibold"}>Scan Barcode</span>
          <button onClick={onClose} className={dark ? "w-9 h-9 flex items-center justify-center text-white/60" : "w-9 h-9 flex items-center justify-center text-black/60"}>
            <X size={20} />
          </button>
        </div>

        {/* Always mounted (just hidden outside "scanning") — html5-qrcode
            looks this element up by id the instant the effect below runs,
            and that must never race a render that's still showing the
            error/not-found screen from a previous attempt. */}
        <div className={status === "scanning" ? "" : "hidden"}>
          <div className="px-5 relative">
            <div id={elId} className={dark ? "w-full rounded-2xl overflow-hidden bg-black" : "w-full rounded-2xl overflow-hidden bg-white"} />
            {hasNativeDetector && (
              // Purely a visual aiming aid — detection itself runs on the
              // full frame (see the effect above), not just this box, so a
              // barcode slightly outside it still gets picked up. No
              // shading/clipping trick here on purpose — this sits as a
              // sibling of the html5-qrcode-managed #elId div (which that
              // library clears/rewrites directly), so it stays a simple,
              // self-contained border rather than anything that needs to
              // be clipped against the camera feed itself.
              <div className="pointer-events-none absolute inset-5 flex items-center justify-center">
                <div className="w-[95%] aspect-[2/1] max-h-[80%] rounded-xl border-2 border-white/80" />
              </div>
            )}
            {torchSupported && (
              <button
                onClick={toggleTorch}
                className={`absolute top-3 right-8 w-10 h-10 rounded-full flex items-center justify-center ${
                  torchOn ? "bg-white text-black" : "bg-black/50 text-white"
                }`}
                aria-label="Toggle flashlight"
              >
                {torchOn ? <Flashlight size={18} /> : <FlashlightOff size={18} />}
              </button>
            )}
          </div>
          <p className={dark ? "text-white/40 text-sm text-center mt-4 px-8" : "text-black/40 text-sm text-center mt-4 px-8"}>Point your camera at the barcode or QR code</p>
          {scanHint && (
            <p className="text-sm text-center mt-2 px-8" style={{ color: MEASURE_BLUE }} role="status">
              {scanHint}
            </p>
          )}

          {/* Dev-only diagnostics — never shown unless BARCODE_DEBUG_FLAG is
              set on this device (toggle lives in Coach → More). Exists to
              answer, on an actual real-world failed scan, exactly where the
              pipeline stalled (camera, detection, verification, or lookup)
              without guessing. */}
          {debugEnabled && debugInfo && (
            <div className="px-5 mt-3">
              <div className="rounded-xl px-3.5 py-3 font-mono" style={{ backgroundColor: "rgba(255,80,80,0.08)", border: "1px solid rgba(255,80,80,0.3)" }}>
                <p className={dark ? "text-white/50 text-[10px] font-sans font-semibold mb-1.5 tracking-wide" : "text-black/50 text-[10px] font-sans font-semibold mb-1.5 tracking-wide"}>
                  SCAN DIAGNOSTICS (dev only)
                </p>
                {[
                  ["camera", debugInfo.camera],
                  ["cameraReadyMs", debugInfo.cameraReadyMs],
                  ["decoder", debugInfo.decoder],
                  ["formats", debugInfo.formats],
                  ["framesProcessed", debugInfo.framesProcessed],
                  ["lastDetection", debugInfo.lastDetection],
                  ["lastFormatCheck", debugInfo.lastFormatCheck],
                  ["detectedMs", debugInfo.detectedMs],
                  ["lookup", debugInfo.lookup],
                ].map(([k, v]) => (
                  <p key={k} className={dark ? "text-white/80 text-[10.5px] leading-[1.6]" : "text-black/80 text-[10.5px] leading-[1.6]"}>
                    <span className={dark ? "text-white/40" : "text-black/40"}>{k}:</span> {v == null ? "—" : String(v)}
                  </p>
                ))}
              </div>
            </div>
          )}

          <div className="px-5 mt-4">
            {!codeEntryOpen ? (
              <button onClick={() => setCodeEntryOpen(true)} className={dark ? "w-full text-center text-white/40 text-sm font-medium py-2 underline underline-offset-2" : "w-full text-center text-black/40 text-sm font-medium py-2 underline underline-offset-2"}>
                Not scanning? Type the barcode number instead
              </button>
            ) : (
              <div className="flex gap-2">
                <input
                  type="text"
                  inputMode="numeric"
                  autoFocus
                  value={manualCode}
                  onChange={(e) => setManualCode(e.target.value.replace(/[^\d]/g, ""))}
                  placeholder="Barcode digits"
                  className={dark ? "flex-1 bg-white/5 rounded-xl px-3.5 py-2.5 text-white text-sm outline-none placeholder:text-white/30" : "flex-1 bg-black/5 rounded-xl px-3.5 py-2.5 text-black text-sm outline-none placeholder:text-black/30"}
                />
                <SecondaryButton dark={dark} onClick={() => manualCode.trim() && resolveTyped(manualCode)} disabled={!manualCode.trim()} className="px-4">
                  Look up
                </SecondaryButton>
              </div>
            )}
          </div>
        </div>

        {status === "detected" && (
          <div className="flex-1 flex flex-col items-center justify-center">
            <div className={dark ? "w-14 h-14 rounded-full bg-white flex items-center justify-center mb-4" : "w-14 h-14 rounded-full bg-black flex items-center justify-center mb-4"}>
              <Check size={26} className={dark ? "text-black" : "text-white"} />
            </div>
            <p className={dark ? "text-white font-semibold text-sm" : "text-black font-semibold text-sm"}>Barcode detected</p>
            {detectedCode && <p className={dark ? "text-white/40 text-xs font-mono mt-1" : "text-black/40 text-xs font-mono mt-1"}>{detectedCode}</p>}
          </div>
        )}

        {status === "looking-up" && (
          <div className="flex-1 flex flex-col items-center justify-center">
            <div className={dark ? "w-10 h-10 border-2 border-white/20 border-t-black rounded-full animate-spin mb-4" : "w-10 h-10 border-2 border-black/20 border-t-black rounded-full animate-spin mb-4"} />
            <p className={dark ? "text-white/50 text-sm" : "text-black/50 text-sm"}>Looking up product...</p>
          </div>
        )}

        {status === "error" && (
          <div className="flex-1 flex flex-col items-center justify-center px-8 text-center">
            <p className={dark ? "text-white font-semibold mb-2" : "text-black font-semibold mb-2"}>Couldn't complete that scan</p>
            <p className={dark ? "text-white/40 text-sm mb-3" : "text-black/40 text-sm mb-3"}>{error}</p>
            {errorDetail && (
              <p className={dark ? "text-white/25 text-[11px] font-mono break-all bg-white/[0.03] rounded-lg px-3 py-2" : "text-black/25 text-[11px] font-mono break-all bg-black/[0.03] rounded-lg px-3 py-2"}>{errorDetail}</p>
            )}
            <div className="flex gap-2 mt-6">
              <SecondaryButton dark={dark} onClick={scanAgain} className="px-6">
                Try again
              </SecondaryButton>
              <SecondaryButton dark={dark} onClick={onClose} className="px-6">
                Close
              </SecondaryButton>
            </div>
            <div className={dark ? "w-full mt-6 pt-6 border-t border-white/8" : "w-full mt-6 pt-6 border-t border-black/8"}>
              <p className={dark ? "text-white/30 text-xs mb-2.5" : "text-black/30 text-xs mb-2.5"}>Camera not working? Type the barcode number printed under it:</p>
              <div className="flex gap-2">
                <input
                  type="text"
                  inputMode="numeric"
                  value={manualCode}
                  onChange={(e) => setManualCode(e.target.value.replace(/[^\d]/g, ""))}
                  placeholder="Barcode digits"
                  className={dark ? "flex-1 bg-white/5 rounded-xl px-3.5 py-2.5 text-white text-sm outline-none placeholder:text-white/30" : "flex-1 bg-black/5 rounded-xl px-3.5 py-2.5 text-black text-sm outline-none placeholder:text-black/30"}
                />
                <SecondaryButton dark={dark} onClick={() => manualCode.trim() && resolveTyped(manualCode)} disabled={!manualCode.trim()} className="px-4">
                  Look up
                </SecondaryButton>
              </div>
            </div>
          </div>
        )}

        {status === "not-found" && (
          <div className="flex-1 px-5 pb-6">
            <p className={dark ? "text-white/50 text-sm text-center mb-5 whitespace-pre-line" : "text-black/50 text-sm text-center mb-5 whitespace-pre-line"}>{error}</p>
            <p className={dark ? "text-white/30 text-xs tracking-wide mb-2" : "text-black/30 text-xs tracking-wide mb-2"}>ADD IT MANUALLY — PER 100G</p>
            <div className="space-y-2.5">
              <TextInput dark={dark}
                value={manual.name}
                onChange={(e) => setManual((m) => ({ ...m, name: e.target.value }))}
                placeholder="Product name"
              />
              <div className="grid grid-cols-4 gap-1.5">
                {["cals", "protein", "carbs", "fat"].map((k) => (
                  <input
                    key={k}
                    type="number"
                    inputMode="decimal"
                    value={manual[k]}
                    onChange={(e) => setManual((m) => ({ ...m, [k]: e.target.value }))}
                    placeholder={k}
                    className={dark ? "bg-white/5 rounded-lg text-center text-white text-xs py-2.5 outline-none placeholder:text-white/25 placeholder:capitalize" : "bg-black/5 rounded-lg text-center text-black text-xs py-2.5 outline-none placeholder:text-black/25 placeholder:capitalize"}
                  />
                ))}
              </div>
            </div>
            <p className={dark ? "text-white/30 text-[11px] mt-3" : "text-black/30 text-[11px] mt-3"}>Saved to the food library automatically — instant next time.</p>
            <PrimaryButton dark={dark} className="w-full mt-4" disabled={!manual.name.trim() || manual.cals === ""} onClick={addManual}>
              <Check size={16} /> ADD
            </PrimaryButton>
            <button onClick={scanAgain} className={dark ? "w-full text-center text-white/40 text-sm font-medium py-3" : "w-full text-center text-black/40 text-sm font-medium py-3"}>
              Scan a different item
            </button>
          </div>
        )}
      </div>
    </FullScreenOverlay>
  );
}

/* ============================================================================
   QUICK ADD — log a single food by typing its name and calories/macros
   directly, for anything not in the database and not worth a full barcode
   scan (a restaurant meal, a homemade dish). Mirrors the barcode sheet's
   manual-entry fallback, but reachable straight from "Add to <meal>"
   instead of only after a failed scan.
============================================================================ */

const MICRO_LABELS = {
  satFat: "Saturated Fat",
  transFat: "Trans Fat",
  fiber: "Fiber",
  sugar: "Sugar",
  sodium: "Sodium",
  potassium: "Potassium",
  calcium: "Calcium",
  iron: "Iron",
  cholesterol: "Cholesterol",
  vitaminC: "Vitamin C",
};

const EMPTY_QUICK_ADD = {
  name: "",
  per: "100",
  cals: "",
  protein: "",
  carbs: "",
  fat: "",
  satFat: "",
  transFat: "",
  fiber: "",
  sugar: "",
  sodium: "",
  potassium: "",
  calcium: "",
  iron: "",
  cholesterol: "",
  vitaminC: "",
};

export function QuickAddFoodSheet({ open, onClose, onAdd, dark = false }) {
  const { createFood } = useApp();
  const [manual, setManual] = useState(EMPTY_QUICK_ADD);
  const [moreOpen, setMoreOpen] = useState(false);
  // createFood() is a fire-and-forget Firestore write (returns immediately,
  // before the doc is actually saved) — a real double-tap on "Log it"
  // before this sheet closes called submit() twice, each creating its own
  // customFoods doc for the same food. A plain ref (not state) catches the
  // second tap in the same beat, before React would ever get a chance to
  // disable the button via a re-render — same pattern as ClientApp.jsx's
  // addBusyRef guard for the direct-add paths.
  const submittingRef = useRef(false);

  useEffect(() => {
    if (open) {
      setManual(EMPTY_QUICK_ADD);
      setMoreOpen(false);
      submittingRef.current = false;
    }
  }, [open]);

  function submit() {
    if (!manual.name.trim() || manual.cals === "") return;
    if (submittingRef.current) return;
    submittingRef.current = true;
    // The macros typed in are for whatever serving size is entered here —
    // not always 100g. Saving `per` as that same size means logging this
    // food again later (at that size, or scaled up/down) stays accurate,
    // instead of silently treating a 250g serving's macros as if they were
    // per 100g and scaling everything wrong from there.
    const per = Math.round(Number(manual.per)) || 100;
    // Clamped to zero — same reasoning as the barcode "add manually"
    // path: this is saved to the SHARED food library, so a stray "-" or
    // an absurd value can't corrupt it for every client who finds it.
    const data = {
      name: manual.name.trim(),
      cals: Math.max(0, Math.round(Number(manual.cals) || 0)),
      protein: Math.max(0, Number(manual.protein) || 0),
      carbs: Math.max(0, Number(manual.carbs) || 0),
      fat: Math.max(0, Number(manual.fat) || 0),
      per,
      defaultQty: per,
    };
    // A micronutrient field is only ever included when the coach/client
    // actually typed something in — an untouched field means "unknown", not
    // "zero", same distinction the barcode-scan path makes.
    [...MICRO_FIELDS_G, ...MICRO_FIELDS_MG].forEach((key) => {
      if (manual[key] !== "") data[key] = Math.max(0, Number(manual[key]) || 0);
    });
    // Always saved to the shared food library — a food only needs to be
    // typed in once, then it's searchable by every client from here on.
    onAdd(createFood(data));
  }

  return (
    <BottomSheet dark={dark} open={open} onClose={onClose} title="Quick Add" keyboardSafeScroll>
      <p className={dark ? "text-white/30 text-xs tracking-wide mb-2" : "text-black/30 text-xs tracking-wide mb-2"}>LOG A FOOD BY NAME</p>
      <div className="space-y-2.5">
        <TextInput dark={dark}
          value={manual.name}
          onChange={(e) => setManual((m) => ({ ...m, name: e.target.value }))}
          placeholder="e.g. Honey Chicken Sushi Roll"
        />
        <label className="block">
          <span className={dark ? "text-white/30 text-[10px] tracking-wide" : "text-black/30 text-[10px] tracking-wide"}>
            SERVING SIZE THE MACROS BELOW ARE FOR
          </span>
          <div className="flex items-center gap-2 mt-1">
            <input
              type="number"
              inputMode="decimal"
              value={manual.per}
              onChange={(e) => setManual((m) => ({ ...m, per: e.target.value }))}
              placeholder="100"
              className={dark ? "w-24 bg-white/5 rounded-lg text-center text-white text-xs py-2.5 outline-none placeholder:text-white/25" : "w-24 bg-black/5 rounded-lg text-center text-black text-xs py-2.5 outline-none placeholder:text-black/25"}
            />
            <span className={dark ? "text-white/40 text-xs" : "text-black/40 text-xs"}>grams</span>
          </div>
        </label>
        <div className="grid grid-cols-4 gap-1.5">
          {["cals", "protein", "carbs", "fat"].map((k) => (
            <input
              key={k}
              type="number"
              inputMode="decimal"
              value={manual[k]}
              onChange={(e) => setManual((m) => ({ ...m, [k]: e.target.value }))}
              placeholder={k}
              className={dark ? "bg-white/5 rounded-lg text-center text-white text-xs py-2.5 outline-none placeholder:text-white/25 placeholder:capitalize" : "bg-black/5 rounded-lg text-center text-black text-xs py-2.5 outline-none placeholder:text-black/25 placeholder:capitalize"}
            />
          ))}
        </div>
        <p className={dark ? "text-white/25 text-[11px]" : "text-black/25 text-[11px]"}>
          e.g. if the pack says 450 kcal per 250g serving, set serving size to 250 and calories to 450 — logging more or less will scale automatically.
        </p>
      </div>

      <button
        onClick={() => setMoreOpen((v) => !v)}
        className={dark ? "text-white/40 text-xs font-semibold mt-3" : "text-black/40 text-xs font-semibold mt-3"}
      >
        {moreOpen ? "− Hide micronutrients" : "+ Add micronutrients (optional)"}
      </button>
      {moreOpen && (
        <div className="grid grid-cols-2 gap-2 mt-2.5">
          {[...MICRO_FIELDS_G, ...MICRO_FIELDS_MG].map((key) => (
            <label key={key} className="block">
              <span className={dark ? "text-white/30 text-[10px]" : "text-black/30 text-[10px]"}>
                {MICRO_LABELS[key]} ({MICRO_FIELDS_G.includes(key) ? "g" : "mg"})
              </span>
              <input
                type="number"
                inputMode="decimal"
                value={manual[key]}
                onChange={(e) => setManual((m) => ({ ...m, [key]: e.target.value }))}
                placeholder="0"
                className={dark ? "w-full bg-white/5 rounded-lg text-white text-xs py-2 px-2.5 mt-0.5 outline-none placeholder:text-white/20" : "w-full bg-black/5 rounded-lg text-black text-xs py-2 px-2.5 mt-0.5 outline-none placeholder:text-black/20"}
              />
            </label>
          ))}
        </div>
      )}

      <p className={dark ? "text-white/30 text-[11px] mt-3" : "text-black/30 text-[11px] mt-3"}>Saved to the food library automatically — searchable by name next time.</p>
      <PrimaryButton dark={dark} className="w-full mt-4" disabled={!manual.name.trim() || manual.cals === ""} onClick={submit}>
        <Check size={16} /> Log it
      </PrimaryButton>
    </BottomSheet>
  );
}

/* ============================================================================
   PHOTO MEAL — attach a reference photo, then build the meal by hand.
   There's no safe way to run real food-photo recognition from a public
   static site (it would mean shipping an API key in the client bundle), so
   this keeps the photo purely as a personal reference image and lets the
   client enter ingredients/macros themselves — same builder as Create Meal.
============================================================================ */

export function PhotoEstimateSheet({ open, onClose, onAdd, onSaveAsMeal, dark = false }) {
  const { db, createFood } = useApp();
  const [status, setStatus] = useState("pick"); // pick | build
  const [photoUrl, setPhotoUrl] = useState(null);
  const [name, setName] = useState("");
  const [ingredients, setIngredients] = useState([]);
  const [search, setSearch] = useState("");
  const [manualOpen, setManualOpen] = useState(false);
  const [manual, setManual] = useState({ name: "", cals: 0, protein: 0, carbs: 0, fat: 0 });
  const [pendingFood, setPendingFood] = useState(null);
  const [barcodeOpen, setBarcodeOpen] = useState(false);
  const fileRef = useRef(null);
  // "ADD TO TODAY" goes through ClientApp.jsx's guardedAdd (already
  // double-tap safe). "ALSO SAVE AS A MEAL" calls onSaveAsMeal directly —
  // its own fire-and-forget Firestore write had no equivalent guard, so a
  // real double-tap there could create two saved-meal docs for the same
  // photo estimate.
  const savingMealRef = useRef(false);

  useEffect(() => {
    if (open) {
      setStatus("pick");
      setPhotoUrl(null);
      setName("");
      setIngredients([]);
      setSearch("");
      setManualOpen(false);
      setBarcodeOpen(false);
      savingMealRef.current = false;
    }
  }, [open]);

  async function handleFile(e) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    try {
      const dataUrl = await fileToCompressedDataUrl(file, 900, 0.78);
      setPhotoUrl(dataUrl);
    } catch {
      // bad file — still let them log the meal, just without a photo
    }
    setStatus("build");
  }

  const rawTotals = ingredients.reduce(
    (a, i) => ({ cals: a.cals + i.cals, protein: a.protein + i.protein, carbs: a.carbs + i.carbs, fat: a.fat + i.fat }),
    { cals: 0, protein: 0, carbs: 0, fat: 0 }
  );
  const totals = { cals: Math.round(rawTotals.cals), protein: round1(rawTotals.protein), carbs: round1(rawTotals.carbs), fat: round1(rawTotals.fat) };

  // Same merge as NutritionScreen's own `allFoods` (ClientApp.jsx) — without
  // this, a barcode-discovered or coach-added customFoods entry (including
  // a client's own label correction) was invisible here even though it's
  // already searchable everywhere else, so building a meal silently fell
  // back to typing it in again from scratch.
  const allFoods = getAllFoods(db.customFoods);
  const filtered = allFoods.filter((f) => matchesSearch(f.name, search));

  function addIngredient(food) {
    setIngredients((list) => [...list, { ...food, id: `ing_${Math.random().toString(36).slice(2, 8)}` }]);
    setSearch("");
  }

  function addManual() {
    if (!manual.name.trim()) return;
    addIngredient({ ...manual });
    setManual({ name: "", cals: 0, protein: 0, carbs: 0, fat: 0 });
    setManualOpen(false);
  }

  function removeIngredient(id) {
    setIngredients((list) => list.filter((i) => i.id !== id));
  }

  function buildResult() {
    return { name: name.trim() || "Meal photo", ingredients, photoUrl, ...totals };
  }

  return (
    <BottomSheet dark={dark} open={open} onClose={onClose} title="Photo Meal" keyboardSafeScroll>
      {status === "pick" && (
        <div>
          <input ref={fileRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={handleFile} />
          <button
            onClick={() => fileRef.current?.click()}
            className={dark ? "w-full flex flex-col items-center gap-3 bg-white/5 border border-dashed border-white/15 rounded-2xl py-10" : "w-full flex flex-col items-center gap-3 bg-black/5 border border-dashed border-black/15 rounded-2xl py-10"}
          >
            <Camera size={28} className={dark ? "text-white/40" : "text-black/40"} />
            <span className={dark ? "text-white/60 text-sm font-medium" : "text-black/60 text-sm font-medium"}>Take or choose a photo of your meal</span>
          </button>
          <div className={dark ? "flex items-start gap-2 mt-4 bg-white/[0.03] rounded-xl p-3" : "flex items-start gap-2 mt-4 bg-black/[0.03] rounded-xl p-3"}>
            <UtensilsCrossed size={14} className={dark ? "text-white/30 shrink-0 mt-0.5" : "text-black/30 shrink-0 mt-0.5"} />
            <p className={dark ? "text-white/30 text-[11px] leading-relaxed" : "text-black/30 text-[11px] leading-relaxed"}>
              This doesn't read the photo — it's kept with the meal as a reference. Add what's in it below (search, scan or type it in) and APEX totals the macros.
            </p>
          </div>
        </div>
      )}

      {status === "build" && (
        <div>
          {photoUrl && <img src={photoUrl} alt="Your meal" className="w-full h-40 object-cover rounded-2xl mb-4" />}

          <Field dark={dark} label="MEAL NAME">
            <TextInput dark={dark} value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Lunch" />
          </Field>

          {ingredients.length > 0 && (
            <div className="mt-4 space-y-1.5">
              {ingredients.map((ing) => (
                <div key={ing.id} className={dark ? "flex items-center justify-between bg-white/5 rounded-xl px-3.5 py-2.5" : "flex items-center justify-between bg-black/5 rounded-xl px-3.5 py-2.5"}>
                  <div>
                    <p className={dark ? "text-white text-sm font-medium" : "text-black text-sm font-medium"}>{ing.name}</p>
                    <p className={dark ? "text-white/40 text-xs" : "text-black/40 text-xs"}>
                      {ing.cals} kcal · P{ing.protein} C{ing.carbs} F{ing.fat}
                    </p>
                  </div>
                  <button onClick={() => removeIngredient(ing.id)} className={dark ? "w-7 h-7 flex items-center justify-center text-white/30" : "w-7 h-7 flex items-center justify-center text-black/30"}>
                    <Trash2 size={14} />
                  </button>
                </div>
              ))}
            </div>
          )}

          <div className={dark ? "bg-white/8 rounded-2xl p-3.5 grid grid-cols-4 gap-2 mt-4" : "bg-black/8 rounded-2xl p-3.5 grid grid-cols-4 gap-2 mt-4"}>
            {[
              ["Cals", totals.cals],
              ["Protein", `${totals.protein}g`],
              ["Carbs", `${totals.carbs}g`],
              ["Fat", `${totals.fat}g`],
            ].map(([l, v]) => (
              <div key={l} className="text-center">
                <p className={dark ? "text-white font-bold text-sm" : "text-black font-bold text-sm"}>{v}</p>
                <p className={dark ? "text-white/40 text-[10px] mt-0.5" : "text-black/40 text-[10px] mt-0.5"}>{l}</p>
              </div>
            ))}
          </div>

          <div className="mt-5">
            <p className={dark ? "text-white/40 text-xs tracking-wide mb-2" : "text-black/40 text-xs tracking-wide mb-2"}>ADD INGREDIENT</p>
            <div className={dark ? "flex items-center gap-2 bg-white/8 rounded-xl px-3 py-2.5 mb-2" : "flex items-center gap-2 bg-black/8 rounded-xl px-3 py-2.5 mb-2"}>
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search foods"
                className={dark ? "bg-transparent outline-none text-white text-sm flex-1 placeholder:text-white/30" : "bg-transparent outline-none text-black text-sm flex-1 placeholder:text-black/30"}
              />
            </div>
            {search && (
              <div className="space-y-1 mb-2 max-h-40 overflow-y-auto">
                {filtered.map((f) => (
                  <button
                    key={f.id}
                    onClick={() => {
                      setPendingFood(f);
                      setSearch("");
                    }}
                    className={dark ? "w-full flex items-center justify-between py-2.5 border-b border-white/5 last:border-0" : "w-full flex items-center justify-between py-2.5 border-b border-black/5 last:border-0"}
                  >
                    <span className={dark ? "text-white text-sm" : "text-black text-sm"}>{f.name}</span>
                    <span className={dark ? "text-white/40 text-xs" : "text-black/40 text-xs"}>{f.cals} kcal / 100g</span>
                  </button>
                ))}
              </div>
            )}

            {!manualOpen ? (
              <div className="flex gap-2">
                <button
                  onClick={() => setBarcodeOpen(true)}
                  className={dark ? "flex-1 flex items-center justify-center gap-1.5 text-white/50 text-xs font-medium py-2.5 rounded-xl bg-white/[0.03]" : "flex-1 flex items-center justify-center gap-1.5 text-black/50 text-xs font-medium py-2.5 rounded-xl bg-black/[0.03]"}
                >
                  <ScanLine size={14} /> Scan barcode
                </button>
                <button
                  onClick={() => setManualOpen(true)}
                  className={dark ? "flex-1 flex items-center justify-center gap-1.5 text-white/50 text-xs font-medium py-2.5 rounded-xl bg-white/[0.03]" : "flex-1 flex items-center justify-center gap-1.5 text-black/50 text-xs font-medium py-2.5 rounded-xl bg-black/[0.03]"}
                >
                  <Plus size={13} /> Add manually
                </button>
              </div>
            ) : (
              <div className={dark ? "bg-white/[0.03] rounded-xl p-3 space-y-2" : "bg-black/[0.03] rounded-xl p-3 space-y-2"}>
                <TextInput dark={dark}
                  value={manual.name}
                  onChange={(e) => setManual((m) => ({ ...m, name: e.target.value }))}
                  placeholder="Ingredient name"
                  className="text-sm"
                />
                <div className="grid grid-cols-4 gap-1.5">
                  {["cals", "protein", "carbs", "fat"].map((k) => (
                    <input
                      key={k}
                      type="number"
                      value={manual[k]}
                      onChange={(e) => setManual((m) => ({ ...m, [k]: +e.target.value }))}
                      placeholder={k}
                      className={dark ? "bg-white/5 rounded-lg text-center text-white text-xs py-2 outline-none placeholder:text-white/25 placeholder:capitalize" : "bg-black/5 rounded-lg text-center text-black text-xs py-2 outline-none placeholder:text-black/25 placeholder:capitalize"}
                    />
                  ))}
                </div>
                <div className="flex gap-2">
                  <SecondaryButton dark={dark} className="flex-1 !py-2" onClick={() => setManualOpen(false)}>
                    Cancel
                  </SecondaryButton>
                  <PrimaryButton dark={dark} className="flex-1 !py-2" onClick={addManual}>
                    Add
                  </PrimaryButton>
                </div>
              </div>
            )}
          </div>

          <PrimaryButton dark={dark} className="w-full mt-5" disabled={ingredients.length === 0} onClick={() => onAdd(buildResult())}>
            <Check size={16} /> ADD TO TODAY
          </PrimaryButton>
          {onSaveAsMeal && (
            <SecondaryButton dark={dark}
              className="w-full mt-2.5"
              disabled={!name.trim() || ingredients.length === 0}
              onClick={() => {
                if (savingMealRef.current) return;
                savingMealRef.current = true;
                onSaveAsMeal(buildResult());
              }}
            >
              <UtensilsCrossed size={15} /> ALSO SAVE AS A MEAL
            </SecondaryButton>
          )}
        </div>
      )}

      <FoodQuantitySheet
        food={pendingFood}
        onClose={() => setPendingFood(null)}
        onConfirm={(scaled) => {
          addIngredient(scaled);
          setPendingFood(null);
        }}
        onSaveCorrection={(corrected) => setPendingFood((f) => (f ? createFood(buildCorrectedFood(f, corrected)) : f))}
      />
      <BarcodeScanSheet
        open={barcodeOpen}
        onClose={() => setBarcodeOpen(false)}
        onAdd={(food) => {
          setBarcodeOpen(false);
          setPendingFood(food);
        }}
      />
    </BottomSheet>
  );
}

/* ============================================================================
   CREATE MEAL — build a reusable meal from ingredients, save it
============================================================================ */

const MEAL_TYPE_OPTIONS = ["Breakfast", "Lunch", "Dinner", "Snacks"];

export function CreateMealSheet({ open, onClose, onSave, prefill, showMealTypes = false, dark = false, title = "Create Meal" }) {
  const { db, createFood } = useApp();
  const [name, setName] = useState("");
  const [ingredients, setIngredients] = useState([]);
  const [mealTypes, setMealTypes] = useState([]);
  const [instructions, setInstructions] = useState("");
  const [search, setSearch] = useState("");
  const [manualOpen, setManualOpen] = useState(false);
  const [manual, setManual] = useState({ name: "", cals: 0, protein: 0, carbs: 0, fat: 0 });
  const [pendingFood, setPendingFood] = useState(null);
  const [barcodeOpen, setBarcodeOpen] = useState(false);
  // Same reasoning as QuickAddFoodSheet's submittingRef: onSave's own
  // Firestore write is fire-and-forget, so a real double-tap on "Save"
  // before the sheet closes could create two saved-meal docs for the
  // same meal. A plain ref catches the second tap in the same beat.
  const savingRef = useRef(false);

  useEffect(() => {
    if (open) {
      setName(prefill?.name || "");
      setIngredients(prefill?.ingredients?.map((i) => ({ ...i, id: i.id || `ing_${Math.random().toString(36).slice(2, 8)}` })) || []);
      setMealTypes(prefill?.mealTypes || []);
      setInstructions(prefill?.instructions || "");
      setSearch("");
      setManualOpen(false);
      setBarcodeOpen(false);
      savingRef.current = false;
    }
  }, [open, prefill]);

  function toggleMealType(type) {
    setMealTypes((list) => (list.includes(type) ? list.filter((t) => t !== type) : [...list, type]));
  }

  const rawTotals = ingredients.reduce(
    (a, i) => ({ cals: a.cals + i.cals, protein: a.protein + i.protein, carbs: a.carbs + i.carbs, fat: a.fat + i.fat }),
    { cals: 0, protein: 0, carbs: 0, fat: 0 }
  );
  const totals = { cals: Math.round(rawTotals.cals), protein: round1(rawTotals.protein), carbs: round1(rawTotals.carbs), fat: round1(rawTotals.fat) };

  // Same merge as NutritionScreen's own `allFoods` (ClientApp.jsx) — without
  // this, a barcode-discovered or coach-added customFoods entry (including
  // a client's own label correction) was invisible here even though it's
  // already searchable everywhere else, so building a meal silently fell
  // back to typing it in again from scratch.
  const allFoods = getAllFoods(db.customFoods);
  const filtered = allFoods.filter((f) => matchesSearch(f.name, search));

  function addIngredient(food) {
    setIngredients((list) => [...list, { ...food, id: `ing_${Math.random().toString(36).slice(2, 8)}` }]);
    setSearch("");
  }

  function addManual() {
    if (!manual.name.trim()) return;
    addIngredient({ ...manual });
    setManual({ name: "", cals: 0, protein: 0, carbs: 0, fat: 0 });
    setManualOpen(false);
  }

  function removeIngredient(id) {
    setIngredients((list) => list.filter((i) => i.id !== id));
  }

  function save() {
    if (!name.trim() || ingredients.length === 0) return;
    if (savingRef.current) return;
    savingRef.current = true;
    onSave({ name: name.trim(), ingredients, mealTypes, instructions: instructions.trim(), ...totals });
  }

  const muted40 = dark ? "text-white/40" : "text-black/40";
  const muted30 = dark ? "text-white/30" : "text-black/30";
  const primaryText = dark ? "text-white" : "text-black";
  const rowBg = dark ? "bg-white/8" : "bg-black/5";
  const totalsBg = dark ? "bg-white/8" : "bg-black/8";
  const faintBg = dark ? "bg-white/[0.06]" : "bg-black/[0.03]";
  const faintButtonText = dark ? "text-white/50" : "text-black/50";
  const rowInputBg = dark ? "bg-white/8" : "bg-black/5";
  const dividerBorder = dark ? "border-white/8" : "border-black/5";

  return (
    <BottomSheet open={open} onClose={onClose} title={title} dark={dark} keyboardSafeScroll>
      <Field label="MEAL NAME" dark={dark}>
        <TextInput dark={dark} value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. My go-to breakfast" />
      </Field>

      {showMealTypes && (
        <Field
          group
          label="WHEN SHOULD THIS BE SUGGESTED?"
          hint="Used by Auto-Build to only suggest this meal for the right slot. Leave all unchecked to allow any time."
          dark={dark}
        >
          <div className="flex flex-wrap gap-2">
            {MEAL_TYPE_OPTIONS.map((type) => {
              const active = mealTypes.includes(type);
              return (
                <button
                  key={type}
                  type="button"
                  onClick={() => toggleMealType(type)}
                  className={`px-3 py-1.5 rounded-full text-xs font-semibold transition-colors ${
                    active ? (dark ? "bg-white text-black" : "bg-black text-white") : `${rowBg} ${muted40}`
                  }`}
                >
                  {type}
                </button>
              );
            })}
          </div>
        </Field>
      )}

      <Field label="HOW TO PREPARE (OPTIONAL)" hint="Shown to the client when they tap this meal in their plan" dark={dark}>
        <TextArea
          dark={dark}
          rows={4}
          value={instructions}
          onChange={(e) => setInstructions(e.target.value)}
          placeholder={"1. Cook the chicken breast until done...\n2. ..."}
        />
      </Field>

      {ingredients.length > 0 && (
        <div className="mt-4 space-y-1.5">
          {ingredients.map((ing) => (
            <div key={ing.id} className={`flex items-center justify-between ${rowBg} rounded-xl px-3.5 py-2.5`}>
              <div>
                <p className={`${primaryText} text-sm font-medium`}>{ing.name}</p>
                <p className={`${muted40} text-xs`}>
                  {ing.cals} kcal · P{ing.protein} C{ing.carbs} F{ing.fat}
                </p>
              </div>
              <button onClick={() => removeIngredient(ing.id)} className={`w-7 h-7 flex items-center justify-center ${muted30}`}>
                <Trash2 size={14} />
              </button>
            </div>
          ))}
        </div>
      )}

      <div className={`${totalsBg} rounded-2xl p-3.5 grid grid-cols-4 gap-2 mt-4`}>
        {[
          ["Cals", totals.cals],
          ["Protein", `${totals.protein}g`],
          ["Carbs", `${totals.carbs}g`],
          ["Fat", `${totals.fat}g`],
        ].map(([l, v]) => (
          <div key={l} className="text-center">
            <p className={`${primaryText} font-bold text-sm`}>{v}</p>
            <p className={`${muted40} text-[10px] mt-0.5`}>{l}</p>
          </div>
        ))}
      </div>

      <div className="mt-5">
        <p className={`${muted40} text-xs tracking-wide mb-2`}>ADD INGREDIENT</p>
        <div className={`flex items-center gap-2 ${totalsBg} rounded-xl px-3 py-2.5 mb-2`}>
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search foods"
            className={`bg-transparent outline-none ${primaryText} text-sm flex-1 ${dark ? "placeholder:text-white/30" : "placeholder:text-black/30"}`}
          />
        </div>
        {search && (
          <div className="space-y-1 mb-2 max-h-40 overflow-y-auto">
            {filtered.map((f) => (
              <button
                key={f.id}
                onClick={() => {
                  setPendingFood(f);
                  setSearch("");
                }}
                className={`w-full flex items-center justify-between py-2.5 border-b ${dividerBorder} last:border-0`}
              >
                <span className={`${primaryText} text-sm`}>{f.name}</span>
                <span className={`${muted40} text-xs`}>{f.cals} kcal / 100g</span>
              </button>
            ))}
          </div>
        )}

        {!manualOpen ? (
          <div className="flex gap-2">
            <button
              onClick={() => setBarcodeOpen(true)}
              className={`flex-1 flex items-center justify-center gap-1.5 ${faintButtonText} text-xs font-medium py-2.5 rounded-xl ${faintBg}`}
            >
              <ScanLine size={14} /> Scan barcode
            </button>
            <button
              onClick={() => setManualOpen(true)}
              className={`flex-1 flex items-center justify-center gap-1.5 ${faintButtonText} text-xs font-medium py-2.5 rounded-xl ${faintBg}`}
            >
              <Plus size={13} /> Add manually
            </button>
          </div>
        ) : (
          <div className={`${faintBg} rounded-xl p-3 space-y-2`}>
            <TextInput
              dark={dark}
              value={manual.name}
              onChange={(e) => setManual((m) => ({ ...m, name: e.target.value }))}
              placeholder="Ingredient name"
              className="text-sm"
            />
            <div className="grid grid-cols-4 gap-1.5">
              {["cals", "protein", "carbs", "fat"].map((k) => (
                <input
                  key={k}
                  type="number"
                  value={manual[k]}
                  onChange={(e) => setManual((m) => ({ ...m, [k]: +e.target.value }))}
                  placeholder={k}
                  className={`${rowInputBg} rounded-lg text-center ${primaryText} text-xs py-2 outline-none ${
                    dark ? "placeholder:text-white/25" : "placeholder:text-black/25"
                  } placeholder:capitalize`}
                />
              ))}
            </div>
            <div className="flex gap-2">
              <SecondaryButton dark={dark} className="flex-1 !py-2" onClick={() => setManualOpen(false)}>
                Cancel
              </SecondaryButton>
              <PrimaryButton dark={dark} className="flex-1 !py-2" onClick={addManual}>
                Add
              </PrimaryButton>
            </div>
          </div>
        )}
      </div>

      <PrimaryButton dark={dark} className="w-full mt-5" disabled={!name.trim() || ingredients.length === 0} onClick={save}>
        <Check size={16} /> SAVE MEAL
      </PrimaryButton>

      <FoodQuantitySheet
        food={pendingFood}
        onClose={() => setPendingFood(null)}
        onConfirm={(scaled) => {
          addIngredient(scaled);
          setPendingFood(null);
        }}
        onSaveCorrection={(corrected) => setPendingFood((f) => (f ? createFood(buildCorrectedFood(f, corrected)) : f))}
      />
      <BarcodeScanSheet
        open={barcodeOpen}
        onClose={() => setBarcodeOpen(false)}
        onAdd={(food) => {
          setBarcodeOpen(false);
          setPendingFood(food);
        }}
      />
    </BottomSheet>
  );
}

/* ============================================================================
   SAVED MEALS — the client's personal meal library, one-tap logging
============================================================================ */

export function SavedMealsSection({ meals, onCreateNew, onLog, onDelete, dark = false }) {
  const [logging, setLogging] = useState(null); // meal being logged (choosing category)
  const [confirmDelete, setConfirmDelete] = useState(null);
  const categories = ["Breakfast", "Lunch", "Dinner", "Snacks", "Pre-workout", "Post-workout"];

  return (
    <Card dark={dark}>
      <div className="flex items-center justify-between mb-3">
        <p className={dark ? "text-white font-semibold" : "text-black font-semibold"}>My Meals</p>
        <button onClick={onCreateNew} className={dark ? "text-white/60 text-xs font-semibold flex items-center gap-1" : "text-black/60 text-xs font-semibold flex items-center gap-1"}>
          <Plus size={13} /> New
        </button>
      </div>

      {meals.length === 0 ? (
        <p className={dark ? "text-white/30 text-sm" : "text-black/30 text-sm"}>Save meals you eat often for one-tap logging.</p>
      ) : (
        <div className="space-y-2">
          {meals.map((m) => (
            <div key={m.id} className={dark ? "flex items-center gap-3 bg-white/5 rounded-xl px-3.5 py-2.5" : "flex items-center gap-3 bg-black/5 rounded-xl px-3.5 py-2.5"}>
              {m.photoUrl && (
                <img src={m.photoUrl} alt="" className="w-10 h-10 rounded-lg object-cover shrink-0" />
              )}
              <div className="flex-1 min-w-0" onClick={() => setConfirmDelete(m)}>
                <p className={dark ? "text-white text-sm font-medium truncate" : "text-black text-sm font-medium truncate"}>{m.name}</p>
                <p className={dark ? "text-white/40 text-xs" : "text-black/40 text-xs"}>
                  {m.cals} kcal · P{m.protein} C{m.carbs} F{m.fat}
                </p>
              </div>
              <button
                onClick={() => setLogging(m)}
                className={dark ? "w-8 h-8 shrink-0 rounded-full bg-white text-black flex items-center justify-center" : "w-8 h-8 shrink-0 rounded-full bg-black text-white flex items-center justify-center"}
              >
                <Plus size={16} />
              </button>
            </div>
          ))}
        </div>
      )}

      <BottomSheet dark={dark} open={!!logging} onClose={() => setLogging(null)} title={`Log "${logging?.name}"`}>
        <p className={dark ? "text-white/40 text-sm mb-4" : "text-black/40 text-sm mb-4"}>Add to which meal today?</p>
        <div className="grid grid-cols-2 gap-2">
          {categories.map((c) => (
            <button
              key={c}
              onClick={() => {
                onLog(logging, c);
                setLogging(null);
              }}
              className={dark ? "bg-white/8 text-white text-sm font-semibold py-3.5 rounded-xl" : "bg-black/8 text-black text-sm font-semibold py-3.5 rounded-xl"}
            >
              {c}
            </button>
          ))}
        </div>
      </BottomSheet>

      <BottomSheet dark={dark} open={!!confirmDelete} onClose={() => setConfirmDelete(null)} title={confirmDelete?.name}>
        {confirmDelete && (
          <div>
            <div className="space-y-1.5 mb-4">
              {confirmDelete.ingredients.map((ing, i) => (
                <div key={i} className="flex justify-between text-sm">
                  <span className={dark ? "text-white/70" : "text-black/70"}>{ing.name}</span>
                  <span className={dark ? "text-white/40" : "text-black/40"}>{ing.cals} kcal</span>
                </div>
              ))}
            </div>
            <DangerButton dark={dark}
              className="w-full"
              onClick={() => {
                onDelete(confirmDelete.id);
                setConfirmDelete(null);
              }}
            >
              <Trash2 size={14} /> Delete this meal
            </DangerButton>
          </div>
        )}
      </BottomSheet>
    </Card>
  );
}
