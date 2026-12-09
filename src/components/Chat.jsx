// Shared look for the coach ↔ client chat (coach console thread and the
// client app's Messages), REGRESSION_TESTS.md #128. Dark, restrained, one
// accent: your own messages are MEASURE_BLUE, theirs a quiet charcoal (or
// white on the client's light theme) with a hairline. Messages from the
// same person within a few minutes are grouped — tighter spacing, one
// time under the group — and each day starts with a small divider.
import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Plus, X, ArrowUp, Video, Paperclip, Image as ImageIcon } from "lucide-react";
import { flushSync } from "react-dom";
import { MEASURE_BLUE } from "../theme";
import { MessageComposerInput } from "./MessageComposerInput";
import { MicButton } from "./VoiceNote";

const GROUP_GAP_MS = 5 * 60 * 1000;

function dayKey(ms) {
  const d = new Date(ms);
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
}

export function dayLabel(ms, now = Date.now()) {
  const k = dayKey(ms);
  if (k === dayKey(now)) return "Today";
  if (k === dayKey(now - 86400000)) return "Yesterday";
  const d = new Date(ms);
  const sameYear = d.getFullYear() === new Date(now).getFullYear();
  return d.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short", ...(sameYear ? {} : { year: "numeric" }) });
}

// The thread as rows: a day divider before each new day, and each message
// marked first/last of its run (same sender, same day, < 5 min apart).
export function chatRows(thread, isMine, now = Date.now()) {
  const rows = [];
  thread.forEach((m, i) => {
    const prev = thread[i - 1];
    const next = thread[i + 1];
    const newDay = !prev || dayKey(prev.date) !== dayKey(m.date);
    if (newDay) rows.push({ type: "day", key: `day-${m.id}`, label: dayLabel(m.date, now) });
    const joinsPrev = !newDay && prev && prev.from === m.from && m.date - prev.date < GROUP_GAP_MS;
    const joinsNext = next && next.from === m.from && dayKey(next.date) === dayKey(m.date) && next.date - m.date < GROUP_GAP_MS;
    rows.push({ type: "msg", key: m.id, m, mine: isMine(m), first: !joinsPrev, last: !joinsNext });
  });
  return rows;
}

export function ChatDayDivider({ label, dark }) {
  return (
    <div className="flex justify-center pt-5 pb-2">
      <span className={`text-[10.5px] font-semibold tracking-[0.12em] uppercase ${dark ? "text-white/40" : "text-black/40"}`}>{label}</span>
    </div>
  );
}

// Bubble colours for the content inside (attachments, labels).
export function bubbleTone(mine, dark) {
  if (mine) return { text: "text-white", muted: "text-white/65", chip: "bg-white/15 text-white" };
  return dark ? { text: "text-white/90", muted: "text-white/45", chip: "bg-white/8 text-white" } : { text: "text-black/85", muted: "text-black/45", chip: "bg-black/5 text-black" };
}

// Emoji reactions (#130): press and hold a message (right-click on a
// computer) to pick one; tapping the same one again removes it. Each side
// has one reaction per message: reactions = { coach?: "👍", client?: "❤️" }.
export const REACTIONS = ["❤️", "👍", "😂", "😮", "💪", "🔥"];
const HOLD_MS = 450;

// Press-and-hold is for reactions, not text selection (#131). On iPhone a
// hold selects the nearest text and pops up Copy / Look Up / Translate —
// even text next to the bubble (the time, the message box below) when only
// the bubble opts out. So the whole message LIST opts out (spread this on
// it), and any selection that still slips through is cleared when the
// reaction bar opens.
export const NO_TEXT_SELECT = { WebkitUserSelect: "none", userSelect: "none", WebkitTouchCallout: "none" };

function clearSelection() {
  try {
    window.getSelection?.()?.removeAllRanges();
  } catch {}
}

function ReactionPicker({ mine, dark, current, onPick, onClose }) {
  return (
    <>
      <div className="fixed inset-0 z-[130]" onClick={onClose} onContextMenu={(e) => (e.preventDefault(), onClose())} />
      <div
        role="menu"
        aria-label="React"
        className={`absolute z-[131] bottom-full mb-1.5 ${mine ? "right-0" : "left-0"} flex gap-0.5 rounded-full px-1.5 py-1 shadow-lg`}
        style={dark ? { backgroundColor: "#1C1C1E", border: "1px solid rgba(255,255,255,0.1)" } : { backgroundColor: "#FFFFFF", border: "1px solid rgba(20,19,15,0.1)" }}
      >
        {REACTIONS.map((e) => (
          <button
            key={e}
            type="button"
            role="menuitem"
            aria-label={`React ${e}`}
            onClick={() => onPick(current === e ? null : e)}
            className="w-9 h-9 rounded-full text-[20px] leading-none flex items-center justify-center"
            style={current === e ? { backgroundColor: dark ? "rgba(255,255,255,0.14)" : "rgba(20,19,15,0.08)" } : undefined}
          >
            {e}
          </button>
        ))}
      </div>
    </>
  );
}

// Keeps a chat scrolled to its newest message (#321). Scrolls the given
// container itself (never scrollIntoView, which also scrolls the page and,
// in the client's sheet, put the newest messages under the pinned message
// box). Re-pins after a send, a new message, and when the keyboard opens or
// closes (the visible area resizes) — but only if the reader was already at
// the bottom (or just sent), so reading older messages is never interrupted.
export function useStickToBottom(containerRef, deps = []) {
  const atBottomRef = useRef(true);
  const pin = () => {
    const el = containerRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  };
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const onScroll = () => {
      atBottomRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
    };
    el.addEventListener("scroll", onScroll, { passive: true });
    const onResize = () => {
      if (atBottomRef.current) requestAnimationFrame(pin);
    };
    window.addEventListener("resize", onResize);
    window.visualViewport?.addEventListener("resize", onResize);
    return () => {
      el.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onResize);
      window.visualViewport?.removeEventListener("resize", onResize);
    };
  });
  // #359: anything in the list that changes size later — a video learning
  // its real (often tall, portrait) shape, a photo decoding, an upload bubble
  // changing — grew the list without re-pinning, so the chat sat part-way up
  // ("glitches up"). Every message row is watched; while the reader is at the
  // bottom, any change in size keeps them there.
  // (Set up once per list element: the list mounts only when the chat opens.)
  const watchRef = useRef(null);
  useEffect(() => {
    const el = containerRef.current;
    if (watchRef.current?.el === el) return;
    watchRef.current?.stop();
    watchRef.current = null;
    if (!el || typeof ResizeObserver === "undefined") return;
    let frame = 0;
    const ro = new ResizeObserver(() => {
      if (!atBottomRef.current) return;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(pin);
    });
    const watched = new Set();
    const sync = () => {
      for (const child of el.children) {
        if (!watched.has(child)) {
          watched.add(child);
          ro.observe(child);
        }
      }
    };
    sync();
    const mo = typeof MutationObserver !== "undefined" ? new MutationObserver(sync) : null;
    mo?.observe(el, { childList: true });
    watchRef.current = {
      el,
      stop: () => {
        cancelAnimationFrame(frame);
        ro.disconnect();
        mo?.disconnect();
      },
    };
  });
  useEffect(() => () => watchRef.current?.stop(), []);
  // #371: before the first paint (layout effect) — pinned after it, the
  // chat showed its oldest messages for a frame and then jumped down.
  useLayoutEffect(() => {
    if (!atBottomRef.current) return;
    pin();
    // Images/videos can grow the list after the first paint.
    const t = setTimeout(pin, 120);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  // Call on Send: the reader's own message always brings them to the bottom.
  return () => {
    atBottomRef.current = true;
    pin();
  };
}

// A photo or video sent with no text and no form-check / reply label
// (#319, #320): shown in a thin-framed bubble.
export function isMediaOnly(m) {
  const t = m?.attachment?.type;
  return (t === "video" || t === "image") && !m.text && !m.attachment?.formCheck && !m.replyTo;
}

// `media` (#319): a photo/video with no text sits in a thin frame (p-1), not a
// text bubble's padding, which drew a thick band around coach chat videos.
export function ChatBubble({ mine, first, last, dark, time, children, wide = false, reactions, myReaction, onReact, media = false }) {
  const [picking, setPicking] = useState(false);
  const hold = useRef(null);
  const start = useRef(null);
  const cancelHold = () => {
    clearTimeout(hold.current);
    hold.current = null;
  };
  const pressHandlers = onReact
    ? {
        onPointerDown: (e) => {
          start.current = { x: e.clientX, y: e.clientY };
          cancelHold();
          hold.current = setTimeout(() => {
            clearSelection();
            setPicking(true);
          }, HOLD_MS);
        },
        onPointerMove: (e) => {
          if (start.current && Math.hypot(e.clientX - start.current.x, e.clientY - start.current.y) > 10) cancelHold();
        },
        onPointerUp: cancelHold,
        onPointerLeave: cancelHold,
        onPointerCancel: cancelHold,
        onSelectStart: (e) => e.preventDefault(),
        onContextMenu: (e) => {
          e.preventDefault();
          cancelHold();
          clearSelection();
          setPicking(true);
        },
      }
    : {};
  const shown = Object.values(reactions || {}).filter(Boolean);
  const tail = mine ? (last ? "rounded-br-[6px]" : "") : last ? "rounded-bl-[6px]" : "";
  const join = mine ? (!first ? "rounded-tr-[6px]" : "") : !first ? "rounded-tl-[6px]" : "";
  const theirs = dark
    ? { backgroundColor: "rgba(255,255,255,0.07)", border: "1px solid rgba(255,255,255,0.06)" }
    : { backgroundColor: "#FFFFFF", border: "1px solid rgba(20,19,15,0.08)" };
  return (
    <div className={`flex flex-col ${mine ? "items-end" : "items-start"} ${first ? "mt-3" : "mt-[3px]"} ${shown.length && !(last && time) ? "mb-3" : ""}`}>
      <div className={`relative ${wide ? "max-w-[85%]" : "max-w-[78%]"}`}>
        <div
          {...pressHandlers}
          className={`rounded-[20px] ${tail} ${join} ${media ? "p-1" : "px-3.5 py-2.5"} text-[14.5px] leading-[1.4] ${bubbleTone(mine, dark).text}`}
          style={{ ...(mine ? { backgroundColor: MEASURE_BLUE } : theirs), ...(onReact ? { WebkitTouchCallout: "none", WebkitUserSelect: "none", userSelect: "none" } : null) }}
        >
          {children}
        </div>
        {shown.length > 0 && (
          <button
            type="button"
            onClick={() => onReact && setPicking(true)}
            aria-label={`Reactions ${shown.join(" ")}`}
            className={`absolute -bottom-3 ${mine ? "left-2" : "right-2"} flex items-center gap-0.5 rounded-full px-1.5 h-6 text-[13px] leading-none`}
            style={dark ? { backgroundColor: "#1C1C1E", border: "1px solid rgba(255,255,255,0.12)" } : { backgroundColor: "#FFFFFF", border: "1px solid rgba(20,19,15,0.1)" }}
          >
            {shown.map((e, i) => (
              <span key={i}>{e}</span>
            ))}
          </button>
        )}
        {picking && (
          <ReactionPicker
            mine={mine}
            dark={dark}
            current={myReaction}
            onClose={() => setPicking(false)}
            onPick={(e) => {
              setPicking(false);
              onReact(e);
            }}
          />
        )}
      </div>
      {last && time && <p className={`text-[10.5px] ${shown.length ? "mt-4" : "mt-1"} px-1 tabular-nums ${dark ? "text-white/35" : "text-black/35"}`}>{time}</p>}
    </div>
  );
}

export function chatTime(ms) {
  return new Date(ms).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
}

function uploadIndicator(uploadPct, dark) {
  if (uploadPct > 0) return <span className="text-[10px] font-bold tabular-nums">{Math.round(uploadPct * 100)}%</span>;
  return <span className={`w-4 h-4 border-2 rounded-full animate-spin ${dark ? "border-white/30 border-t-white" : "border-black/20 border-t-black"}`} />;
}

// The composer: one + for attachments (opens photo / video / PDF), the
// growing message box, and a round blue send (or the mic when empty).
// `keepFocus` (#319): tapping Send keeps the message box focused, so the
// keyboard stays up for the next message. `inputMaxHeight` lets a chat give
// paragraphs more room before the box scrolls.
export function ChatComposer({ value, onChange, onSend, placeholder, dark, uploadPct = null, onPickPhoto, onPickVideo, onPickPdf, videoLabel = "Video", canRecord, onRecord, recordDisabled, keepFocus = false, inputMaxHeight }) {
  const [attachOpen, setAttachOpen] = useState(false);
  const uploading = uploadPct !== null;
  const hasText = !!value.trim();
  const soft = dark ? "bg-white/[0.07] text-white" : "bg-black/[0.05] text-black";
  const pick = (fn) => () => {
    setAttachOpen(false);
    fn?.();
  };
  return (
    <div>
      {attachOpen && !uploading && (
        <div className="flex gap-2 mb-2.5">
          {[
            ["Photo", ImageIcon, onPickPhoto],
            [videoLabel, Video, onPickVideo],
            ["PDF", Paperclip, onPickPdf],
          ].map(([label, Icon, fn]) => (
            <button key={label} type="button" onClick={pick(fn)} className={`flex items-center gap-1.5 h-9 px-3.5 rounded-full text-[12.5px] font-semibold ${soft}`}>
              <Icon size={14} /> {label}
            </button>
          ))}
        </div>
      )}
      <div className="flex items-end gap-2">
        <button
          type="button"
          onClick={() => setAttachOpen((o) => !o)}
          disabled={uploading}
          aria-label={attachOpen ? "Close attachments" : "Add an attachment"}
          aria-expanded={attachOpen}
          className={`w-11 h-11 rounded-full flex items-center justify-center shrink-0 transition-colors ${soft}`}
        >
          {uploading ? uploadIndicator(uploadPct, dark) : attachOpen ? <X size={18} /> : <Plus size={19} />}
        </button>
        <MessageComposerInput
          value={value}
          onChange={onChange}
          onSend={onSend}
          placeholder={placeholder}
          maxHeight={inputMaxHeight}
          className={`flex-1 min-w-0 rounded-[22px] px-4 py-3 text-[14.5px] outline-none ${dark ? "bg-white/[0.07] text-white placeholder:text-white/35" : "bg-black/[0.05] text-black placeholder:text-black/35"}`}
        />
        {canRecord && !hasText ? (
          <MicButton onClick={onRecord} disabled={uploading || recordDisabled} dark={dark} />
        ) : (
          <button
            type="button"
            onClick={onSend}
            // Pressing a button normally takes focus from the text box and the
            // iPhone keyboard drops; keepFocus stops that (#319).
            onPointerDown={keepFocus ? (e) => e.preventDefault() : undefined}
            onMouseDown={keepFocus ? (e) => e.preventDefault() : undefined}
            disabled={!hasText}
            aria-label="Send"
            className="w-11 h-11 rounded-full flex items-center justify-center shrink-0 text-white transition-opacity disabled:opacity-35"
            style={{ backgroundColor: MEASURE_BLUE }}
          >
            <ArrowUp size={19} strokeWidth={2.4} />
          </button>
        )}
      </div>
    </div>
  );
}

// #356: a chat video player exists only while it's on (or near) the screen.
// Every <video> in the thread used to load at once — on the iPhone each is
// a media player in the page's own memory, and a long thread full of clips
// (plus new ones uploading) is what got the page killed: a white screen.
// Off screen it's a black box of the same size; a clip that's playing is
// never unloaded.
//
// #371 (owner: "NO GLITCHES in chat when opening at all"): every photo and
// video in a chat is a box whose shape is fixed on its first frame and never
// changes while the chat is open — the shape saved on the message
// (`attachment.aspect`, from the upload's own preview), else the one this
// phone learnt last time (`apexChatMediaAspects`), else portrait 3:4. A clip
// or photo learning its real shape only saves it for the next open; it
// never resizes the box (that grew the list and the chat jumped).
const ASPECT_KEY = "apexChatMediaAspects";
const ASPECT_MAX = 400;
export const DEFAULT_MEDIA_ASPECT = 0.75;

export function clampMediaAspect(a) {
  const n = Number(a);
  if (!Number.isFinite(n) || n <= 0) return null;
  return Math.min(1.6, Math.max(0.56, n));
}

let aspectCache = null;
function aspects() {
  if (aspectCache) return aspectCache;
  aspectCache = new Map();
  try {
    const raw = JSON.parse(globalThis.localStorage?.getItem(ASPECT_KEY) || "[]");
    if (Array.isArray(raw)) for (const [u, a] of raw) if (typeof u === "string" && clampMediaAspect(a)) aspectCache.set(u, clampMediaAspect(a));
  } catch {
    /* none saved */
  }
  return aspectCache;
}
let aspectSave = 0;
export function rememberMediaAspect(url, aspect) {
  const a = clampMediaAspect(aspect);
  if (!url || !a) return;
  const m = aspects();
  if (Math.abs((m.get(url) || 0) - a) < 0.005) return;
  m.delete(url);
  m.set(url, a);
  while (m.size > ASPECT_MAX) m.delete(m.keys().next().value);
  clearTimeout(aspectSave);
  aspectSave = setTimeout(() => {
    try {
      globalThis.localStorage?.setItem(ASPECT_KEY, JSON.stringify([...aspects()]));
    } catch {
      /* storage full: shapes are only a nicety */
    }
  }, 300);
}
export function mediaAspectFor(url, saved) {
  return clampMediaAspect(saved) || aspects().get(url) || DEFAULT_MEDIA_ASPECT;
}
// For tests.
export function _resetMediaAspects() {
  aspectCache = null;
}

// #372 (owner: "make sure it works" — every video after the first left a
// blank screen): a chat video is a still picture with a play button
// (WhatsApp-style), never a media player sitting in the thread. The first
// frame comes from the message (`attachment.poster`, the thumbnail the
// phone made when it was picked); older videos without one show a black
// tile. A player is made only when the person taps, and only ONE exists at
// a time: a sent clip's player in the page while the phone decoded and
// re-encoded the next clip ran the phone's video memory out — WebKit stopped
// drawing the page (the blank screen on every video after the first).
const PLAY_EVENT = "apex-chat-video-play";
let playSeq = 0;
export function ChatVideo({ url, aspect, poster, className = "" }) {
  // Fixed for as long as this bubble is on screen (#371).
  const [ratio] = useState(() => mediaAspectFor(url, aspect));
  const [playing, setPlaying] = useState(false);
  const idRef = useRef(0);
  if (!idRef.current) idRef.current = ++playSeq;
  useEffect(() => {
    if (!playing || typeof window === "undefined") return undefined;
    // Another clip started: this one goes back to its picture.
    const onOther = (e) => {
      if (e.detail !== idRef.current) setPlaying(false);
    };
    window.addEventListener(PLAY_EVENT, onOther);
    return () => window.removeEventListener(PLAY_EVENT, onOther);
  }, [playing]);
  const start = () => {
    if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent(PLAY_EVENT, { detail: idRef.current }));
    // Rendered now, inside the tap, so play() counts as the tap (iOS).
    flushSync(() => setPlaying(true));
  };
  return (
    <div className={`relative ${className}`} style={{ aspectRatio: String(ratio) }} data-testid="chat-video">
      {playing ? (
        <video
          ref={(v) => {
            // Started inside the tap (iOS plays sound only from a gesture).
            if (v && !v.dataset.started) {
              v.dataset.started = "1";
              try {
                v.play()?.catch?.(() => {});
              } catch {
                /* the controls are there to press play */
              }
            }
          }}
          src={url}
          controls
          playsInline
          preload="auto"
          className="absolute inset-0 block w-full h-full object-contain bg-black rounded-[inherit]"
          onLoadedMetadata={(e) => {
            const v = e.currentTarget;
            if (v.videoWidth && v.videoHeight) rememberMediaAspect(url, v.videoWidth / v.videoHeight);
          }}
        />
      ) : (
        <button type="button" aria-label="Play video" onClick={start} className="absolute inset-0 w-full h-full bg-black rounded-[inherit] overflow-hidden">
          {poster ? <img src={poster} alt="" draggable={false} className="absolute inset-0 w-full h-full object-cover" data-testid="chat-video-poster" /> : null}
          <span className="absolute inset-0 flex items-center justify-center">
            <span className="w-12 h-12 rounded-full flex items-center justify-center" style={{ background: "rgba(0,0,0,0.45)", border: "1.5px solid rgba(255,255,255,0.85)" }}>
              <Video size={20} className="text-white" />
            </span>
          </span>
        </button>
      )}
    </div>
  );
}

// #371: a chat photo in the same fixed box (cropped to fill it).
export function ChatImage({ url, aspect, alt = "Photo", className = "" }) {
  const [ratio] = useState(() => mediaAspectFor(url, aspect));
  return (
    <span className={`relative block overflow-hidden bg-black/10 ${className}`} style={{ aspectRatio: String(ratio) }} data-testid="chat-image">
      <img
        src={url}
        alt={alt}
        loading="eager"
        decoding="async"
        className="absolute inset-0 w-full h-full object-cover"
        onLoad={(e) => {
          const i = e.currentTarget;
          if (i.naturalWidth && i.naturalHeight) rememberMediaAspect(url, i.naturalWidth / i.naturalHeight);
        }}
      />
    </span>
  );
}
