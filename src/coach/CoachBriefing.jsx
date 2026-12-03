// Coach Overview → Briefing (#332, owner: "a Jarvis type situation"). The
// Briefing button on Overview's hero opens this full-screen page: a spoken
// rundown (device speech, briefingVoice.js) with the transcript lit line by
// line, three large figures, then open sections under thin rules — Today,
// Last 24 hours, Inbox, This week, Needs attention. Every row opens the
// client's page on the tab that matters. Every figure comes from
// buildBriefing (briefing.js). Portalled like the client page (#217) so it
// covers the console's bars on iPhone.
import React, { useCallback, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { X, Volume2, VolumeX, ChevronRight } from "lucide-react";
import { JARVIS_BACKDROP, GlassButton, GLASS } from "./darkUI";
import { BevelGlassMark, GLASS_HEADING_STYLE } from "../components/GlassMark";
import { MEASURE_BLUE, GOAL_GREEN, OVER_RED } from "../theme";
import { speakBriefing, stopBriefing, voiceSupported, setVoiceEnabled, warmVoices } from "./briefingVoice";

const RULE = "rgba(255,255,255,0.22)";
const ROW_RULE = "rgba(255,255,255,0.08)";
const MAX_ROWS = 8;
// Red only where something was missed; endings and insights are blue.
const ATTENTION_RED = new Set(["missed", "quiet", "nutrition"]);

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

function timeShort(ts) {
  return new Date(ts).toLocaleTimeString("en-AU", { hour: "numeric", minute: "2-digit" });
}

function Section({ title, meta, children, testId }) {
  return (
    <section className="mt-8" data-testid={testId}>
      <div className="flex items-baseline justify-between gap-3 mb-2.5">
        <h2 className="text-white text-[17px] font-semibold tracking-[-0.01em]">{title}</h2>
        {meta != null && <span className="text-white/50 text-[13px] truncate">{meta}</span>}
      </div>
      <div className="border-t" style={{ borderColor: RULE }}>
        {children}
      </div>
    </section>
  );
}

function Row({ name, status, statusColor, detail, onClick }) {
  return (
    <button type="button" onClick={onClick} className="w-full flex items-center gap-3 py-3 text-left border-b active:opacity-60" style={{ borderColor: ROW_RULE }}>
      <div className="flex-1 min-w-0">
        <p className="text-[14px] text-white truncate">
          <span className="font-semibold">{name}</span>
          {status && (
            <span style={{ color: statusColor || "rgba(255,255,255,0.6)" }}>
              {" "}
              — {status}
            </span>
          )}
        </p>
        {detail && <p className="text-white/55 text-[12.5px] mt-0.5 truncate">{detail}</p>}
      </div>
      <ChevronRight size={16} className="text-white/30 shrink-0" />
    </button>
  );
}

function Empty({ children }) {
  return <p className="text-white/55 text-[13px] py-3.5">{children}</p>;
}

function More({ count }) {
  return count > 0 ? <p className="text-white/45 text-[12px] pt-2.5">+{count} more</p> : null;
}

function Figure({ value, label, onClick }) {
  return (
    <button type="button" onClick={onClick} className="flex-1 min-w-0 text-left px-3 first:pl-0 border-l first:border-l-0" style={{ borderColor: ROW_RULE }}>
      <span className="block text-[34px] sm:text-[44px] font-semibold tracking-[-0.04em] leading-none tabular-nums" style={GLASS_HEADING_STYLE}>
        {value}
      </span>
      <span className="block text-white/60 text-[11.5px] leading-snug mt-1.5">{label}</span>
    </button>
  );
}

export default function CoachBriefing({ open, briefing, voice, onClose, onOpenClient, onNavigate }) {
  // Esc closes on desktop; leaving always stops the voice.
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open || !briefing || typeof document === "undefined") return null;
  const { today, inbox, last24, week, attention, script } = briefing;
  const go = (clientId, tab) => {
    voice.stop();
    onClose();
    onOpenClient?.(clientId, tab ? { tab } : undefined);
  };
  const inboxCount = inbox.messages.length + inbox.checkins.length;
  const canSpeak = voiceSupported();
  const toggleVoice = () => {
    if (voice.speaking) {
      voice.stop();
      setVoiceEnabled(false);
    } else {
      setVoiceEnabled(true);
      voice.start(script);
    }
  };
  const recentRows = [
    ...last24.workouts.map((w) => ({ key: `w-${w.client.id}-${w.date}`, date: w.date, name: w.client.name, status: `completed ${w.label}`, color: GOAL_GREEN, detail: `${timeShort(w.date)}${w.prs ? ` · ${w.prs} new PB${w.prs === 1 ? "" : "s"}` : ""}`, open: () => go(w.client.id, "training") })),
    ...last24.cardio.map((c) => ({ key: `c-${c.client.id}-${c.date}`, date: c.date, name: c.client.name, status: `logged ${c.label}`, color: MEASURE_BLUE, detail: `${timeShort(c.date)}${c.minutes ? ` · ${c.minutes} min` : ""}`, open: () => go(c.client.id, "training") })),
    ...last24.weighIns.map((w) => ({ key: `b-${w.client.id}-${w.date}`, date: w.date, name: w.client.name, status: `weighed in ${w.weight} kg`, color: MEASURE_BLUE, detail: `${timeShort(w.date)}${w.change != null && w.change !== 0 ? ` · ${w.change > 0 ? "+" : ""}${w.change} kg since last` : ""}`, open: () => go(w.client.id, "progress") })),
  ].sort((a, b) => b.date - a.date);

  return createPortal(
    <div className="fixed inset-0 z-[85] flex flex-col text-white" style={JARVIS_BACKDROP} role="dialog" aria-modal="true" aria-label="Your briefing" data-testid="coach-briefing">
      <div className="relative shrink-0 flex items-center justify-between gap-3 px-4 md:px-8 pb-2 pt-[calc(0.6rem+env(safe-area-inset-top))]">
        <button type="button" onClick={() => { voice.stop(); onClose(); }} aria-label="Close briefing" className="w-10 h-10 rounded-full flex items-center justify-center" style={GLASS}>
          <X size={18} />
        </button>
        {canSpeak && (
          <GlassButton tone={voice.speaking ? "blue" : undefined} onClick={toggleVoice} data-testid="briefing-voice">
            {voice.speaking ? <VolumeX size={14} /> : <Volume2 size={14} />}
            {voice.speaking ? "STOP" : "LISTEN"}
          </GlassButton>
        )}
      </div>

      <div className="flex-1 overflow-y-auto overscroll-contain">
        <div className="max-w-3xl mx-auto px-4 md:px-8 pb-[calc(2.5rem+env(safe-area-inset-bottom))]">
          {/* Header: the lit mark (it pulses while the briefing is read). */}
          <div className="relative flex items-center gap-4 pt-2">
            <div className="relative shrink-0 w-[76px] h-[76px] flex items-center justify-center">
              <span
                className={`absolute inset-0 rounded-full ${voice.speaking ? "animate-pulse" : ""}`}
                style={{ boxShadow: `0 0 0 1.5px ${voice.speaking ? MEASURE_BLUE : "rgba(255,255,255,0.18)"}, 0 0 ${voice.speaking ? 28 : 10}px rgba(47,143,255,${voice.speaking ? 0.55 : 0.15})` }}
                aria-hidden="true"
              />
              <BevelGlassMark size={52} />
            </div>
            <div className="min-w-0">
              <p className="text-white/50 text-[11px] font-bold tracking-[0.16em] uppercase">APEX briefing</p>
              <h1 className="text-[22px] sm:text-[28px] font-semibold tracking-[-0.02em] leading-tight mt-0.5" style={GLASS_HEADING_STYLE}>
                {briefing.dateLabel}
              </h1>
            </div>
          </div>

          {/* The spoken rundown, lit line by line as it's read. */}
          <p className="mt-5 text-[15px] sm:text-[16px] leading-relaxed" data-testid="briefing-script">
            {script.map((s, i) => (
              <span key={i} className="transition-colors duration-300" style={{ color: voice.speaking ? (i === voice.line ? "#fff" : "rgba(255,255,255,0.38)") : "rgba(255,255,255,0.82)" }}>
                {s}{" "}
              </span>
            ))}
          </p>

          <div className="flex mt-7 pt-5 border-t" style={{ borderColor: RULE }} data-testid="briefing-figures">
            <Figure value={today.sessions.length ? `${today.sessionsDone}/${today.sessions.length}` : "0"} label="sessions done today" />
            <Figure value={`${today.foodLogged.length}/${briefing.clientCount}`} label="logged food today" />
            <Figure value={inboxCount} label="to reply or review" />
          </div>

          <Section title="Today" meta={today.sessions.length ? `${today.sessions.length} scheduled` : null} testId="briefing-today">
            {today.sessions.length === 0 ? (
              <Empty>No training sessions scheduled today.</Empty>
            ) : (
              today.sessions.slice(0, MAX_ROWS).map((s) => (
                <Row key={s.client.id} name={s.client.name} status={s.done ? "Done" : "Due today"} statusColor={s.done ? GOAL_GREEN : MEASURE_BLUE} detail={s.label} onClick={() => go(s.client.id, "training")} />
              ))
            )}
            <More count={today.sessions.length - MAX_ROWS} />
            {today.foodNotLogged.length > 0 && briefing.clientCount > 0 && (
              <p className="text-white/55 text-[12.5px] pt-3 leading-relaxed">
                <span className="text-white/80 font-semibold">No food logged yet: </span>
                {today.foodNotLogged.map((c) => c.name).join(", ")}
              </p>
            )}
          </Section>

          <Section title="Last 24 hours" meta={recentRows.length ? String(recentRows.length) : null} testId="briefing-recent">
            {recentRows.length === 0 ? <Empty>Quiet — nothing logged in the last 24 hours.</Empty> : recentRows.slice(0, MAX_ROWS).map((r) => <Row key={r.key} name={r.name} status={r.status} statusColor={r.color} detail={r.detail} onClick={r.open} />)}
            <More count={recentRows.length - MAX_ROWS} />
          </Section>

          <Section title="Inbox" meta={inboxCount ? String(inboxCount) : null} testId="briefing-inbox">
            {inboxCount === 0 && <Empty>All caught up — no messages or check-ins waiting.</Empty>}
            {inbox.messages.slice(0, MAX_ROWS).map((m) => (
              <Row
                key={`m-${m.client.id}`}
                name={m.client.name}
                status="Message"
                statusColor={MEASURE_BLUE}
                detail={m.text ? `“${m.text}”` : null}
                onClick={() => {
                  voice.stop();
                  onClose();
                  onNavigate?.("messages");
                }}
              />
            ))}
            <More count={inbox.messages.length - MAX_ROWS} />
            {inbox.checkins.slice(0, MAX_ROWS).map((c, i) => (
              <Row key={`f-${c.client.id}-${i}`} name={c.client.name} status="Check-in to review" statusColor={MEASURE_BLUE} detail={c.name} onClick={() => go(c.client.id, "checkins")} />
            ))}
            <More count={inbox.checkins.length - MAX_ROWS} />
          </Section>

          <Section title="This week" meta={week.soFar ? `${week.done}/${week.soFar} done so far` : null} testId="briefing-week">
            {week.missed.length === 0 ? (
              <Empty>{week.soFar ? "No missed sessions this week." : "Nothing due yet this week."}</Empty>
            ) : (
              week.missed.slice(0, MAX_ROWS).map((m, i) => <Row key={`x-${m.client.id}-${i}`} name={m.client.name} status="Missed session" statusColor={OVER_RED} detail={m.label} onClick={() => go(m.client.id, "training")} />)
            )}
            <More count={week.missed.length - MAX_ROWS} />
          </Section>

          <Section title="Needs attention" meta={attention.length ? String(attention.length) : null} testId="briefing-attention">
            {attention.length === 0 ? (
              <Empty>Nothing needs your attention right now.</Empty>
            ) : (
              attention.slice(0, MAX_ROWS).map((a) => <Row key={a.id} name={a.client.name} status={a.title} statusColor={ATTENTION_RED.has(a.kind) ? OVER_RED : MEASURE_BLUE} detail={a.detail} onClick={() => go(a.client.id, a.tab)} />)
            )}
            <More count={attention.length - MAX_ROWS} />
          </Section>
        </div>
      </div>
    </div>,
    document.body
  );
}
