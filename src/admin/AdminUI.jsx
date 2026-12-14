// The admin console's glass parts (#377). Every colour comes from the
// current Black / White theme (adminTheme.js); nothing here is used by
// Train Solo's member screens.
import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, Minus, MoreHorizontal, Plus, X } from "lucide-react";
import { glass, useAdminTheme } from "./adminTheme";

export function Panel({ children, className = "", style, padded = true, as: Tag = "div", ...rest }) {
  const t = useAdminTheme();
  return (
    <Tag className={`rounded-[22px] ${padded ? "p-5 md:p-6" : ""} ${className}`} style={glass(t, style)} {...rest}>
      {children}
    </Tag>
  );
}

export function Eyebrow({ children, className = "", style }) {
  const t = useAdminTheme();
  return (
    <p className={`text-[10.5px] font-semibold tracking-[0.2em] uppercase ${className}`} style={{ color: t.faint, ...style }}>
      {children}
    </p>
  );
}

// A large, confident figure with its label underneath.
export function Figure({ value, label, size = "lg", accent = false }) {
  const t = useAdminTheme();
  const cls = size === "xl" ? "text-[40px] md:text-[48px]" : size === "sm" ? "text-xl" : "text-[28px] md:text-[32px]";
  return (
    <div className="min-w-0">
      <p className={`${cls} font-semibold leading-none tabular-nums tracking-tight whitespace-nowrap`} style={{ color: accent ? t.accent : t.text }}>
        {value}
      </p>
      <p className="text-[10.5px] font-semibold tracking-[0.18em] uppercase mt-2" style={{ color: t.faint }}>
        {label}
      </p>
    </div>
  );
}

export function StatusPill({ live, label }) {
  const t = useAdminTheme();
  return (
    <span
      className="inline-flex items-center gap-1.5 text-[10px] font-bold tracking-[0.14em] uppercase px-2 py-1 rounded-full shrink-0"
      style={{
        backgroundColor: live ? t.accentSoft : t.pill,
        color: live ? t.accent : t.muted,
      }}
    >
      <span
        className="w-1.5 h-1.5 rounded-full"
        style={{
          backgroundColor: live ? t.accent : t.faint,
          boxShadow: live ? `0 0 8px ${t.accent}` : "none",
        }}
      />
      {label || (live ? "Live" : "Draft")}
    </span>
  );
}

// Buttons: "primary" is the inverse block (white on Black, black on White),
// "ghost" a quiet glass button, "danger" red text on a faint red.
export function Btn({ variant = "ghost", size = "md", icon: Icon, children, className = "", style, ...rest }) {
  const t = useAdminTheme();
  const pad = size === "sm" ? "h-8 px-3 text-xs" : size === "lg" ? "h-12 px-5 text-sm" : "h-10 px-4 text-[13px]";
  const look =
    variant === "primary"
      ? {
          backgroundColor: t.inverseBg,
          color: t.inverseText,
          boxShadow: t.dark ? "0 8px 24px -12px rgba(255,255,255,0.45)" : "0 8px 24px -12px rgba(11,12,16,0.5)",
        }
      : variant === "danger"
        ? { backgroundColor: t.dangerSoft, color: t.danger }
        : variant === "accent"
          ? {
              backgroundColor: t.accent,
              color: "#FFFFFF",
              boxShadow: "0 8px 24px -10px rgba(47,143,255,0.65)",
            }
          : { backgroundColor: t.pill, color: t.text };
  return (
    <button
      type="button"
      className={`inline-flex items-center justify-center gap-2 rounded-xl font-semibold tracking-wide transition-all active:scale-[0.98] disabled:opacity-35 disabled:active:scale-100 hover:brightness-110 ${pad} ${className}`}
      style={{ ...look, ...style }}
      {...rest}
    >
      {Icon && <Icon size={size === "sm" ? 14 : 16} strokeWidth={2} />}
      {children}
    </button>
  );
}

export function IconBtn({ icon: Icon, label, onClick, active = false, danger = false, size = 34 }) {
  const t = useAdminTheme();
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      className="inline-flex items-center justify-center rounded-xl transition-colors shrink-0"
      style={{
        width: size,
        height: size,
        color: danger ? t.danger : active ? t.text : t.muted,
        backgroundColor: active ? t.pill : "transparent",
      }}
      onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = danger ? t.dangerSoft : t.hover)}
      onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = active ? t.pill : "transparent")}
    >
      <Icon size={16} />
    </button>
  );
}

// A segmented control with one sliding lit pill.
export function Segmented({ options, value, onChange, size = "md", className = "", ariaLabel }) {
  const t = useAdminTheme();
  const idx = Math.max(
    0,
    options.findIndex((o) => o.value === value)
  );
  const h = size === "sm" ? "h-8 text-xs" : "h-10 text-[13px]";
  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className={`relative inline-grid p-1 rounded-xl ${className}`}
      style={{
        gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))`,
        backgroundColor: t.insetBg,
        border: `1px solid ${t.insetBorder}`,
      }}
    >
      <span
        aria-hidden
        className="absolute top-1 bottom-1 rounded-[9px] transition-transform duration-300 ease-out"
        style={{
          left: 4,
          width: `calc((100% - 8px) / ${options.length})`,
          transform: `translateX(${idx * 100}%)`,
          background: t.dark ? "linear-gradient(180deg, rgba(255,255,255,0.16), rgba(255,255,255,0.08))" : "#FFFFFF",
          boxShadow: t.dark ? "inset 0 1px 0 rgba(255,255,255,0.18), 0 6px 16px -8px rgba(0,0,0,0.8)" : "0 1px 2px rgba(11,12,16,0.08), 0 6px 16px -8px rgba(11,12,16,0.25)",
        }}
      />
      {options.map((o) => {
        const on = o.value === value;
        const Icon = o.icon;
        return (
          <button
            key={o.value}
            type="button"
            role="tab"
            aria-selected={on}
            onClick={() => onChange(o.value)}
            className={`relative z-[1] flex items-center justify-center gap-1.5 px-3 font-semibold whitespace-nowrap transition-colors ${h}`}
            style={{ color: on ? t.text : t.muted }}
          >
            {Icon && <Icon size={14} />}
            {o.label}
            {o.count != null && (
              <span className="tabular-nums" style={{ color: t.faint }}>
                {o.count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

export function FieldLabel({ children, hint, htmlFor }) {
  const t = useAdminTheme();
  return (
    <div className="mb-2">
      <label htmlFor={htmlFor} className="block text-[10.5px] font-semibold tracking-[0.18em] uppercase" style={{ color: t.muted }}>
        {children}
      </label>
      {hint && (
        <p className="text-xs mt-1 leading-relaxed" style={{ color: t.faint }}>
          {hint}
        </p>
      )}
    </div>
  );
}

function useInputStyle() {
  const t = useAdminTheme();
  return {
    base: {
      backgroundColor: t.insetBg,
      border: `1px solid ${t.insetBorder}`,
      color: t.text,
    },
    onFocus: (e) => (e.currentTarget.style.borderColor = t.focus),
    onBlur: (e) => (e.currentTarget.style.borderColor = t.insetBorder),
  };
}

export function Input({ prefix, className = "", style, ...props }) {
  const t = useAdminTheme();
  const s = useInputStyle();
  if (prefix) {
    return (
      <div className={`flex items-center rounded-xl h-11 overflow-hidden ${className}`} style={s.base}>
        <span className="pl-3.5 pr-1 text-sm font-semibold" style={{ color: t.faint }}>
          {prefix}
        </span>
        <input {...props} className="flex-1 min-w-0 h-full bg-transparent pr-3.5 text-sm outline-none placeholder:opacity-40" style={{ color: t.text }} />
      </div>
    );
  }
  return (
    <input
      {...props}
      onFocus={s.onFocus}
      onBlur={s.onBlur}
      className={`w-full h-11 rounded-xl px-3.5 text-sm outline-none transition-colors placeholder:opacity-40 ${className}`}
      style={{ ...s.base, ...style }}
    />
  );
}

export function TextArea({ className = "", ...props }) {
  const s = useInputStyle();
  return (
    <textarea
      {...props}
      onFocus={s.onFocus}
      onBlur={s.onBlur}
      className={`w-full rounded-xl px-3.5 py-3 text-sm outline-none resize-none leading-relaxed transition-colors placeholder:opacity-40 ${className}`}
      style={s.base}
    />
  );
}

export function SelectInput({ children, className = "", ...props }) {
  const s = useInputStyle();
  return (
    <select {...props} className={`w-full h-11 rounded-xl px-3 text-sm outline-none ${className}`} style={s.base}>
      {children}
    </select>
  );
}

// A toggleable chip (categories, goals …).
export function Chip({ on, onClick, children }) {
  const t = useAdminTheme();
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={on}
      className="inline-flex items-center gap-1.5 h-8 px-3 rounded-full text-xs font-semibold transition-all"
      style={
        on
          ? { backgroundColor: t.inverseBg, color: t.inverseText }
          : {
              backgroundColor: t.insetBg,
              color: t.muted,
              border: `1px solid ${t.insetBorder}`,
            }
      }
    >
      {on && <Check size={12} strokeWidth={3} />}
      {children}
    </button>
  );
}

export function Stepper({ value, onChange, min = 1, max = 52, unit = "wk" }) {
  const t = useAdminTheme();
  return (
    <div
      className="inline-flex items-center rounded-xl h-11"
      style={{
        backgroundColor: t.insetBg,
        border: `1px solid ${t.insetBorder}`,
      }}
    >
      <button type="button" aria-label="Fewer" onClick={() => onChange(Math.max(min, value - 1))} className="w-10 h-full flex items-center justify-center" style={{ color: t.muted }}>
        <Minus size={14} />
      </button>
      <span className="min-w-[64px] text-center text-sm font-semibold tabular-nums" style={{ color: t.text }}>
        {value} {unit}
        {value === 1 ? "" : "s"}
      </span>
      <button type="button" aria-label="More" onClick={() => onChange(Math.min(max, value + 1))} className="w-10 h-full flex items-center justify-center" style={{ color: t.muted }}>
        <Plus size={14} />
      </button>
    </div>
  );
}

// A thin segmented meter: one segment per check, lit when done.
export function ReadinessMeter({ done, total, className = "" }) {
  const t = useAdminTheme();
  return (
    <div className={`flex gap-1 ${className}`} aria-label={`${done} of ${total} ready`}>
      {Array.from({ length: total }, (_, i) => (
        <span
          key={i}
          className="h-1 flex-1 rounded-full transition-colors"
          style={{
            backgroundColor: i < done ? t.accent : t.pill,
            boxShadow: i < done ? "0 0 6px rgba(47,143,255,0.6)" : "none",
          }}
        />
      ))}
    </div>
  );
}

// A centred glass dialog (confirmations). Portalled so it covers the shell.
export function Dialog({ open, onClose, title, children, footer, width = 440 }) {
  const t = useAdminTheme();
  const titleId = useId();
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => e.key === "Escape" && onClose?.();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);
  if (!open || typeof document === "undefined") return null;
  return createPortal(
    <div data-admin-ui="" className="fixed inset-0 z-[120] flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-labelledby={titleId}>
      <div
        className="absolute inset-0"
        style={{
          backgroundColor: t.scrim,
          backdropFilter: "blur(6px)",
          WebkitBackdropFilter: "blur(6px)",
        }}
        onClick={onClose}
      />
      <div
        className="relative w-full rounded-[24px] p-6"
        style={glass(t, {
          maxWidth: width,
          background: t.dark ? "linear-gradient(180deg, rgba(30,31,36,0.92), rgba(16,17,20,0.92))" : "linear-gradient(180deg, rgba(255,255,255,0.97), rgba(250,250,252,0.94))",
          color: t.text,
        })}
      >
        <div className="flex items-start justify-between gap-3 mb-3">
          <h2 id={titleId} className="text-lg font-semibold leading-snug">
            {title}
          </h2>
          <IconBtn icon={X} label="Close" onClick={onClose} />
        </div>
        <div className="text-sm leading-relaxed" style={{ color: t.muted }}>
          {children}
        </div>
        {footer && <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 mt-6">{footer}</div>}
      </div>
    </div>,
    document.body
  );
}

export function ConfirmDialog({ open, onClose, title, body, confirmLabel = "Delete", onConfirm }) {
  const [busy, setBusy] = useState(false);
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={title}
      footer={
        <>
          <Btn onClick={onClose}>Cancel</Btn>
          <Btn
            variant="danger"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              try {
                await onConfirm();
                onClose();
              } finally {
                setBusy(false);
              }
            }}
          >
            {confirmLabel}
          </Btn>
        </>
      }
    >
      {body}
    </Dialog>
  );
}

// A small "⋯" menu for row actions.
// Under the button, or above it when there's no room below.
function placeBelow(button, count) {
  const r = button.getBoundingClientRect();
  const below = r.bottom + 6 + count * 40 + 12 <= window.innerHeight - 8;
  return { right: Math.max(8, window.innerWidth - r.right), ...(below ? { top: r.bottom + 6 } : { bottom: window.innerHeight - r.top + 6 }) };
}

export function Menu({ label, items, icon: Icon = MoreHorizontal }) {
  const t = useAdminTheme();
  const [pos, setPos] = useState(null); // where the open menu sits, or null
  const ref = useRef(null);
  const menuRef = useRef(null);
  const open = !!pos;
  useEffect(() => {
    if (!open) return undefined;
    const close = (e) => !ref.current?.contains(e.target) && !menuRef.current?.contains(e.target) && setPos(null);
    // The menu follows its button when the page scrolls or resizes.
    const follow = () => ref.current && setPos(placeBelow(ref.current, items.length));
    document.addEventListener("pointerdown", close);
    window.addEventListener("resize", follow);
    document.addEventListener("scroll", follow, true);
    return () => {
      document.removeEventListener("pointerdown", close);
      window.removeEventListener("resize", follow);
      document.removeEventListener("scroll", follow, true);
    };
  }, [open, items.length]);
  // Drawn on <body> at the button's place (#377): inside a glass card it was
  // painted under the next card (each blurred card stacks on its own), so
  // the lower items of a closed phase's menu couldn't be tapped.
  function toggle() {
    setPos(open ? null : placeBelow(ref.current, items.length));
  }
  return (
    <div ref={ref} className="relative">
      <IconBtn icon={Icon} label={label} onClick={toggle} active={open} />
      {open &&
        createPortal(
          <div
            ref={menuRef}
            data-admin-ui=""
            role="menu"
            className="fixed z-[130] min-w-[190px] py-1.5 rounded-2xl"
            style={glass(t, {
              ...pos,
              background: t.dark ? "rgba(24,25,29,0.96)" : "rgba(255,255,255,0.97)",
            })}
          >
            {items.map((it) => (
              <button
                key={it.label}
                role="menuitem"
                type="button"
                onClick={() => {
                  setPos(null);
                  it.onClick();
                }}
                className="w-full flex items-center gap-2.5 px-3.5 py-2.5 text-[13px] font-medium text-left transition-colors"
                style={{ color: it.danger ? t.danger : t.text }}
                onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = t.hover)}
                onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = "transparent")}
              >
                {it.icon && <it.icon size={15} />}
                {it.label}
              </button>
            ))}
          </div>,
          document.body
        )}
    </div>
  );
}
