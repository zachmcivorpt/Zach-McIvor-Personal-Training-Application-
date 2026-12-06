// Coach Overview HUD (#333, owner: "Jarvis, Tony Stark futuristic
// engineering type overview page" — the briefing lives ON Overview, no
// separate page). Parts:
//   HudCore     — the arc-reactor core around the APEX mark. Its rings ARE
//                 today's data (outer: today's sessions, one segment each,
//                 lit when done; middle: share of clients who logged food
//                 today). Tapping it speaks the briefing; tap again stops.
//   VoiceStrip  — while it speaks: a live waveform and one segment per
//                 sentence (no words on screen — owner, #332).
//   HudReadout  — a telemetry figure with corner brackets (glass, blue
//                 accent only).
//   TodayOps    — today's sessions and who's waiting on the coach, by name.
//   HudClock    — live time for the status line.
// Every figure is passed in from CoachDashboard (buildBriefing / the
// Overview's own counts) — nothing here works anything out.
import React, { useCallback, useEffect, useState } from "react";
import { ChevronRight } from "lucide-react";
import { BevelGlassMark } from "../components/GlassMark";
import { MEASURE_BLUE, GOAL_GREEN, OVER_RED } from "../theme";
import { speakBriefing, stopBriefing, warmVoices } from "./briefingVoice";

const BLUE_SOFT = "rgba(47,143,255,0.35)";
const DIM = "var(--cg-dim, rgba(255,255,255,0.10))";
export const HUD_RULE = "var(--cg-rule, rgba(255,255,255,0.22))";

// One glass for every HUD box (readouts, Coach's notes — #335, owner: "glass
// morphism and match everything else", never a solid block): see-through
// fill with a top-down sheen, a lit top rim, a soft shadow, heavy blur.
export const HUD_GLASS = {
  background: "var(--cg-hud-bg, linear-gradient(165deg, rgba(255,255,255,0.13) 0%, rgba(255,255,255,0.045) 34%, rgba(255,255,255,0.02) 70%, rgba(140,190,255,0.05) 100%))",
  border: "var(--cg-hud-border, 1px solid rgba(255,255,255,0.14))",
  borderRadius: 16,
  boxShadow: "var(--cg-hud-shadow, inset 0 1px 0 rgba(255,255,255,0.22), inset 0 -1px 0 rgba(255,255,255,0.04), 0 16px 40px rgba(0,0,0,0.45))",
  backdropFilter: "blur(26px) saturate(180%)",
  WebkitBackdropFilter: "blur(26px) saturate(180%)",
};

// A soft blue light behind a glass box, so the blur has something to bend
// (glass on plain black reads as a solid block).
export function HudGlow({ className = "" }) {
  return (
    <span
      aria-hidden="true"
      className={`absolute pointer-events-none ${className}`}
      style={{ background: "var(--cg-hud-glow, radial-gradient(closest-side, rgba(47,143,255,0.22), rgba(47,143,255,0.07) 55%, transparent))", filter: "blur(18px)" }}
    />
  );
}
const ROW_RULE = "var(--cg-row-rule, rgba(255,255,255,0.08))";

// ---- voice -----------------------------------------------------------------
// Speech state for the briefing. `start` must run inside the tap's handler.
export function useBriefingVoice() {
  const [line, setLine] = useState(-1);
  const [speaking, setSpeaking] = useState(false);
  const stop = useCallback(() => {
    stopBriefing();
    setSpeaking(false);
    setLine(-1);
  }, []);
  const start = useCallback((lines) => {
    const ok = speakBriefing(lines, {
      onLine: (i) => setLine(i),
      onEnd: () => {
        setSpeaking(false);
        setLine(-1);
      },
    });
    setSpeaking(ok);
    if (ok) setLine(0);
    return ok;
  }, []);
  useEffect(() => {
    warmVoices();
    return () => stopBriefing();
  }, []);
  return { line, speaking, start, stop };
}

// ---- live clock ------------------------------------------------------------
export function HudClock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 15000);
    return () => clearInterval(t);
  }, []);
  return (
    <span className="tabular-nums" data-testid="hud-clock">
      {now.toLocaleTimeString("en-AU", { hour: "2-digit", minute: "2-digit", hour12: false })}
    </span>
  );
}

// ---- arc geometry ----------------------------------------------------------
const C = 100; // viewBox centre (0–200)
function polar(r, deg) {
  const a = ((deg - 90) * Math.PI) / 180;
  return [C + r * Math.cos(a), C + r * Math.sin(a)];
}
function arcPath(r, from, to) {
  const [x1, y1] = polar(r, from);
  const [x2, y2] = polar(r, to);
  const large = to - from > 180 ? 1 : 0;
  return `M ${x1.toFixed(2)} ${y1.toFixed(2)} A ${r} ${r} 0 ${large} 1 ${x2.toFixed(2)} ${y2.toFixed(2)}`;
}

// Outer ring: one segment per session scheduled today, lit when done.
// No sessions → one quiet, unbroken ring.
function SessionRing({ total, done }) {
  if (!total) return <circle cx={C} cy={C} r={94} fill="none" stroke={DIM} strokeWidth="2" />;
  const gap = total > 1 ? Math.min(8, 120 / total) : 0;
  const span = 360 / total;
  return (
    <g data-testid="hud-session-ring">
      {Array.from({ length: total }, (_, i) => {
        const lit = i < done;
        const from = i * span + gap / 2;
        const to = total === 1 ? 359.99 : (i + 1) * span - gap / 2;
        return (
          <path
            key={i}
            d={arcPath(94, from, to)}
            fill="none"
            stroke={lit ? MEASURE_BLUE : DIM}
            strokeWidth={lit ? 3.5 : 2.5}
            strokeLinecap="round"
            data-lit={lit ? "true" : "false"}
            style={lit ? { filter: "drop-shadow(0 0 4px rgba(47,143,255,0.9))" } : undefined}
          />
        );
      })}
    </g>
  );
}

export function HudCore({ sessionsTotal, sessionsDone, foodShare, speaking, ready, onToggle, attentionCount }) {
  const foodDeg = Math.max(0, Math.min(1, foodShare || 0)) * 359.99;
  return (
    <button
      type="button"
      onClick={onToggle}
      disabled={!ready}
      aria-label={speaking ? "Stop your briefing" : "Play your briefing"}
      aria-pressed={speaking}
      className="hud-core group relative block w-[136px] sm:w-[232px] xl:w-[264px] aspect-square rounded-full disabled:opacity-60 active:scale-[0.98] transition-transform"
      data-testid="briefing-button"
      data-speaking={speaking ? "true" : "false"}
    >
      {/* soft core glow */}
      <span
        aria-hidden="true"
        className="absolute inset-[18%] rounded-full transition-opacity duration-500"
        style={{ background: "radial-gradient(circle, rgba(47,143,255,0.28), rgba(47,143,255,0.05) 55%, transparent 72%)", opacity: speaking ? 1 : 0.55 }}
      />
      <svg viewBox="0 0 200 200" className="absolute inset-0 w-full h-full overflow-visible" aria-hidden="true">
        <SessionRing total={sessionsTotal} done={sessionsDone} />
        {/* middle ring: share of clients who logged food today */}
        <circle cx={C} cy={C} r={82} fill="none" stroke={DIM} strokeWidth="1.5" />
        {foodDeg > 0 && <path d={arcPath(82, 0, foodDeg)} fill="none" stroke={BLUE_SOFT} strokeWidth="2.5" strokeLinecap="round" data-testid="hud-food-arc" />}
        {/* turning tick ring — faster while it speaks */}
        <g className={speaking ? "apex-hud-spin-fast" : "apex-hud-spin"} style={{ transformOrigin: "100px 100px" }}>
          {Array.from({ length: 60 }, (_, i) => {
            const [x1, y1] = polar(72, i * 6);
            const [x2, y2] = polar(i % 5 === 0 ? 66 : 69, i * 6);
            return <line key={i} x1={x1} y1={y1} x2={x2} y2={y2} stroke={i % 5 === 0 ? "rgba(255,255,255,0.35)" : "rgba(255,255,255,0.14)"} strokeWidth="0.8" />;
          })}
        </g>
        {/* counter-turning dashed ring */}
        <g className={speaking ? "apex-hud-spin-rev-fast" : "apex-hud-spin-rev"} style={{ transformOrigin: "100px 100px" }}>
          <circle cx={C} cy={C} r={60} fill="none" stroke={speaking ? MEASURE_BLUE : "rgba(47,143,255,0.45)"} strokeWidth="0.8" strokeDasharray="2 5" />
        </g>
        {/* attention pips at the top: one per item (max 12), red */}
        {Array.from({ length: Math.min(12, attentionCount || 0) }, (_, i) => {
          const deg = (i - (Math.min(12, attentionCount) - 1) / 2) * 5;
          const [x, y] = polar(100.5, deg);
          return <circle key={i} cx={x} cy={y} r="1.4" fill={OVER_RED} />;
        })}
      </svg>
      {/* the APEX mark at the centre (scaled with the core) */}
      <span className="absolute inset-0 flex items-center justify-center pointer-events-none" role="img" aria-label="APEX" data-testid="overview-mark">
        <span className="scale-[0.5] sm:scale-[0.85] xl:scale-100">
          <BevelGlassMark size={120} />
        </span>
      </span>
    </button>
  );
}

// ---- voice strip -----------------------------------------------------------
export function VoiceStrip({ speaking, line, total, onStop }) {
  if (!speaking) return null;
  return (
    <div className="flex items-center gap-3" data-testid="voice-strip" role="status" aria-label="Briefing playing">
      <div className="flex items-end gap-[3px] h-5 shrink-0" aria-hidden="true">
        {Array.from({ length: 9 }, (_, i) => (
          <span key={i} className="apex-hud-wave w-[3px] rounded-full" style={{ backgroundColor: MEASURE_BLUE, animationDelay: `${(i % 5) * 0.11}s`, height: "100%" }} />
        ))}
      </div>
      <div className="flex-1 flex gap-1 min-w-0" aria-hidden="true">
        {Array.from({ length: total }, (_, i) => (
          <span key={i} className="h-[3px] flex-1 rounded-full transition-colors duration-300" style={{ backgroundColor: i < line ? "rgba(47,143,255,0.55)" : i === line ? MEASURE_BLUE : DIM, boxShadow: i === line ? "0 0 6px rgba(47,143,255,0.9)" : "none" }} />
        ))}
      </div>
      <button type="button" onClick={onStop} className="text-[11px] font-bold tracking-[0.14em] shrink-0" style={{ color: MEASURE_BLUE }}>
        STOP
      </button>
    </div>
  );
}

// ---- telemetry readout (rounded HUD glass, #335) -----------------------------------------------------
export function HudReadout({ value, unit, label, onClick, tone, testId }) {
  const color = tone === "red" ? OVER_RED : tone === "green" ? GOAL_GREEN : "var(--cg-ink, #fff)";
  return (
    <button
      type="button"
      onClick={onClick}
      className="relative flex flex-col justify-start items-start text-left px-3.5 py-3 active:scale-[0.97] transition-transform min-w-0"
      style={HUD_GLASS}
      data-testid={testId}
    >
      <span className="block text-[24px] sm:text-[28px] font-semibold tracking-[-0.03em] leading-none tabular-nums" style={{ color }}>
        {value}
        {unit && <span className="text-white/40 text-[15px] sm:text-[17px] font-medium">{unit}</span>}
      </span>
      <span className="block text-[10.5px] font-semibold tracking-[0.12em] uppercase text-white/55 leading-snug mt-2">{label}</span>
    </button>
  );
}

// ---- section heading (HUD) -------------------------------------------------
export function HudHead({ title, meta, code }) {
  return (
    <div className="flex items-baseline justify-between gap-3 mb-2.5">
      <h2 className="text-white text-[17px] font-semibold tracking-[-0.01em] flex items-baseline gap-2">
        {code && <span className="text-[10px] font-bold tracking-[0.18em] tabular-nums" style={{ color: MEASURE_BLUE }}>{code}</span>}
        {title}
      </h2>
      {meta && <span className="text-white/50 text-[12px] tracking-[0.06em] uppercase truncate">{meta}</span>}
    </div>
  );
}

// ---- Today ops --------------------------------------------------------------
function OpsRow({ name, status, color, detail, onClick, testId }) {
  return (
    <button type="button" onClick={onClick} className="w-full flex items-center gap-3 py-2.5 text-left border-b active:opacity-60" style={{ borderColor: ROW_RULE }} data-testid={testId}>
      <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ backgroundColor: color, boxShadow: `0 0 6px ${color}` }} aria-hidden="true" />
      <span className="flex-1 min-w-0">
        <span className="block text-[14px] text-white truncate">
          <span className="font-semibold">{name}</span>
          <span style={{ color }}> — {status}</span>
        </span>
        {detail && <span className="block text-white/50 text-[12.5px] mt-0.5 truncate">{detail}</span>}
      </span>
      <ChevronRight size={15} className="text-white/25 shrink-0" />
    </button>
  );
}

const MAX_OPS = 8;
export function TodayOps({ briefing, ready, onOpenClient, onNavigate }) {
  if (!ready || !briefing) {
    return <p className="text-white/40 text-[13px] py-4">–</p>;
  }
  const { today, inbox } = briefing;
  const sessions = today.sessions;
  return (
    <div data-testid="today-ops">
      {sessions.length === 0 ? (
        <p className="text-white/55 text-[13px] py-3.5 border-b" style={{ borderColor: ROW_RULE }}>No sessions scheduled today.</p>
      ) : (
        sessions.slice(0, MAX_OPS).map((s) => (
          <OpsRow key={`s-${s.client.id}`} testId="ops-session" name={s.client.name} status={s.done ? "Done" : "Yet to complete"} color={s.done ? GOAL_GREEN : MEASURE_BLUE} detail={s.label} onClick={() => onOpenClient?.(s.client.id, { tab: "training" })} />
        ))
      )}
      {sessions.length > MAX_OPS && <p className="text-white/45 text-[12px] pt-2">+{sessions.length - MAX_OPS} more</p>}
      {inbox.messages.slice(0, MAX_OPS).map((m) => (
        <OpsRow key={`m-${m.client.id}`} testId="ops-message" name={m.client.name} status="Waiting on your reply" color={MEASURE_BLUE} detail={m.text ? `“${m.text}”` : null} onClick={() => onNavigate?.("messages")} />
      ))}
      {inbox.checkins.slice(0, MAX_OPS).map((c, i) => (
        <OpsRow key={`c-${c.client.id}-${i}`} testId="ops-checkin" name={c.client.name} status="Check-in to review" color={MEASURE_BLUE} detail={c.name} onClick={() => onOpenClient?.(c.client.id, { tab: "checkins" })} />
      ))}
      {briefing.clientCount > 0 && today.foodNotLogged.length > 0 && (
        <p className="text-white/50 text-[12.5px] pt-3 leading-relaxed" data-testid="ops-food">
          <span className="text-white/80 font-semibold">No food logged yet today: </span>
          {today.foodNotLogged.map((c) => c.name).join(", ")}
        </p>
      )}
    </div>
  );
}
