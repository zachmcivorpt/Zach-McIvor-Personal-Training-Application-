// Uploads on their way, shown in the chat as the sender's own outgoing
// bubbles (#354; redesigned #362: the media itself with a progress ring, one
// quiet status line, no file names): a preview straight away, then live status — preparing,
// percentage with MB / speed / time left (once there's enough to measure),
// waiting for a connection, retrying, paused, failed with Retry — and Pause /
// Resume / Cancel (Cancel asks first). The list comes from the upload
// manager, so leaving the chat (or the app) and coming back shows the same
// uploads, still going.
import React, { useMemo, useState } from "react";
import { useUploadJobs } from "../lib/uploads/uploadManager";
import { Pause, Play, X, RotateCw, FileText, Mic, Film, Image as ImageIcon } from "lucide-react";
import { MEASURE_BLUE } from "../theme";
import { clampMediaAspect, DEFAULT_MEDIA_ASPECT } from "./Chat";

export function formatBytes(n) {
  if (!(n >= 0)) return "–";
  if (n < 1024 * 1024) return `${Math.max(1, Math.round(n / 1024))} KB`;
  return `${(n / 1024 / 1024).toFixed(n < 10 * 1024 * 1024 ? 1 : 0)} MB`;
}

export function formatEta(sec) {
  if (sec == null || !Number.isFinite(sec)) return null;
  if (sec < 5) return "a few seconds left";
  if (sec < 60) return `${sec}s left`;
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return m >= 10 ? `${m} min left` : `${m}m ${String(s).padStart(2, "0")}s left`;
}

export function uploadStatusLine(job) {
  const noun = job.label || (job.kind === "video" ? "Video" : job.kind === "image" ? "Photo" : job.kind === "audio" ? "Voice note" : "File");
  switch (job.status) {
    case "preparing":
      return job.prepareProgress > 0 ? `Preparing ${noun.toLowerCase()} · ${Math.round(job.prepareProgress * 100)}%` : `Preparing ${noun.toLowerCase()}…`;
    case "queued":
      if (job.bytesSent > 0) return "Carrying on from where it stopped…";
      return job.kind === "video" ? "Next in line — starts when the one above is done" : "Waiting to upload…";
    case "uploading": {
      if (!(job.bytesSent > 0)) return "Starting upload…";
      const pct = job.size ? Math.floor((job.bytesSent / job.size) * 100) : 0;
      const bits = [`${pct}%`, `${formatBytes(job.bytesSent)} of ${formatBytes(job.size)}`];
      if (job.speed) bits.push(`${formatBytes(job.speed)}/s`);
      const eta = formatEta(job.eta);
      if (eta) bits.push(eta);
      return bits.join(" · ");
    }
    case "waiting":
      return job.waitingFor === "network" ? "No connection — it'll carry on by itself" : "Connection dropped — retrying…";
    case "paused":
      return `Paused at ${job.size ? Math.floor((job.bytesSent / job.size) * 100) : 0}%`;
    case "sending":
      return "Uploaded — sending…";
    case "failed":
      return job.error || "Upload failed.";
    default:
      return "";
  }
}

// #362 (owner: "looks cheap and messy"): the bubble's own short status —
// one quiet line under the media, never file names, MB counts and speeds.
export function bubbleStatus(job) {
  const noun = job.kind === "video" ? "video" : job.kind === "image" ? "photo" : job.kind === "audio" ? "voice note" : "file";
  const pct = job.size ? Math.floor((job.bytesSent / job.size) * 100) : 0;
  switch (job.status) {
    case "preparing":
      return job.prepareProgress > 0 ? `Preparing ${noun} · ${Math.round(job.prepareProgress * 100)}%` : `Preparing ${noun}…`;
    case "queued":
      if (job.bytesSent > 0) return "Resuming…";
      return job.kind === "video" ? "Next in line" : "Waiting…";
    case "uploading": {
      if (!(job.bytesSent > 0)) return "Sending…";
      const eta = formatEta(job.eta);
      return `${pct}% · ${eta || `${formatBytes(job.size)}`}`;
    }
    case "waiting":
      return job.waitingFor === "network" ? "Waiting for connection" : "Reconnecting…";
    case "paused":
      return `Paused · ${pct}%`;
    case "sending":
      return "Sending…";
    case "failed":
      return job.error || "Couldn't send.";
    default:
      return "";
  }
}

function jobFraction(job) {
  if (job.status === "preparing") return job.prepareProgress || 0;
  if (job.status === "sending") return 1;
  return job.size ? Math.min(1, job.bytesSent / job.size) : 0;
}

// The progress ring over the media: a white arc on a faint track, an
// indeterminate spinning arc while preparing / starting.
function Ring({ fraction, spinning, size = 56, children }) {
  const r = (size - 6) / 2;
  const c = 2 * Math.PI * r;
  const shown = spinning ? 0.28 : Math.max(0.02, fraction);
  return (
    <span className="relative inline-flex items-center justify-center" style={{ width: size, height: size }}>
      <span className="absolute inset-0 rounded-full" style={{ background: "rgba(0,0,0,0.38)", backdropFilter: "blur(10px)", WebkitBackdropFilter: "blur(10px)" }} />
      <svg width={size} height={size} className={`absolute inset-0 ${spinning ? "animate-spin" : ""}`} style={{ transform: spinning ? undefined : "rotate(-90deg)", animationDuration: "1.1s" }} aria-hidden>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgba(255,255,255,0.22)" strokeWidth="3" />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke="#FFFFFF"
          strokeWidth="3"
          strokeLinecap="round"
          strokeDasharray={`${c * shown} ${c}`}
          style={{ transition: spinning ? undefined : "stroke-dasharray 300ms ease" }}
        />
      </svg>
      <span className="relative text-white flex items-center justify-center">{children}</span>
    </span>
  );
}

// The picture under the ring: the clip's first frame (iPhone app), a
// photo's own preview, else a plain dark tile.
function MediaTile({ manager, job, children }) {
  // #371: the same box the sent message will use (240 wide, the preview's
  // own shape, clamped the same way) — sending never resizes the bubble.
  const [aspect, setAspect] = useState(job.aspect || null);
  const src = job.kind === "video" ? job.poster || null : manager.previewUrl(job.id);
  const ratio = clampMediaAspect(aspect) || DEFAULT_MEDIA_ASPECT;
  return (
    <div className="relative overflow-hidden rounded-[20px] bg-[#1c1c1e] max-w-full" style={{ width: 240, aspectRatio: String(ratio) }}>
      {src ? (
        <img
          src={src}
          alt=""
          className="absolute inset-0 w-full h-full object-cover"
          data-testid={job.kind === "video" ? "upload-poster" : "upload-preview"}
          onLoad={(e) => {
            const i = e.currentTarget;
            if (!i.naturalHeight) return;
            const a = i.naturalWidth / i.naturalHeight;
            setAspect(a);
            manager.setAspect?.(job.id, a);
          }}
        />
      ) : (
        <span className="absolute inset-0 flex items-center justify-center text-white/25">
          <Film size={34} />
        </span>
      )}
      <span className="absolute inset-0" style={{ background: "linear-gradient(180deg, rgba(0,0,0,0.10), rgba(0,0,0,0.38))" }} />
      {children}
    </div>
  );
}

export function UploadBubble({ manager, job, dark }) {
  const [confirmCancel, setConfirmCancel] = useState(false);
  const failed = job.status === "failed";
  const paused = job.status === "paused";
  const media = job.kind === "video" || job.kind === "image";
  const spinning = job.status === "preparing" ? !(job.prepareProgress > 0) : job.status === "sending" || (job.status === "uploading" && !(job.bytesSent > 0)) || job.status === "waiting";
  const muted = dark ? "text-white/45" : "text-black/40";
  const canPause = ["uploading", "queued", "waiting"].includes(job.status);
  const canCancel = job.status !== "sending";

  // What the ring does when tapped: retry a failure, resume a pause, else cancel.
  let center;
  if (failed && !job.permanent) {
    center = (
      <button type="button" aria-label="Retry upload" className="w-full h-full flex items-center justify-center" onClick={() => manager.retry(job.id)}>
        <RotateCw size={20} />
      </button>
    );
  } else if (failed) {
    center = (
      <button type="button" aria-label="Remove" className="w-full h-full flex items-center justify-center" onClick={() => manager.cancel(job.id)}>
        <X size={20} />
      </button>
    );
  } else if (paused) {
    center = (
      <button type="button" aria-label="Resume upload" className="w-full h-full flex items-center justify-center" onClick={() => manager.resume(job.id)}>
        <Play size={18} fill="currentColor" />
      </button>
    );
  } else if (canCancel) {
    center = (
      <button type="button" aria-label="Cancel upload" className="w-full h-full flex items-center justify-center" onClick={() => setConfirmCancel(true)}>
        <X size={18} strokeWidth={2.5} />
      </button>
    );
  }

  const ring = (size) => (
    <Ring fraction={jobFraction(job)} spinning={spinning && !failed && !paused} size={size}>
      <span className="flex items-center justify-center" style={{ width: size, height: size }}>
        {center}
      </span>
    </Ring>
  );

  const confirm = confirmCancel && (
    <div className={`flex items-center gap-1.5 text-[12px] font-semibold ${media ? "absolute inset-x-0 bottom-0 p-2.5 justify-center" : "mt-2 justify-end"}`} style={media ? { background: "linear-gradient(180deg, transparent, rgba(0,0,0,0.65))" } : undefined}>
      <span className={media ? "text-white/85 mr-1" : "text-white/85 mr-1"}>Cancel this upload?</span>
      <button type="button" className="h-7 px-3 rounded-full bg-white/20 text-white" onClick={() => setConfirmCancel(false)}>
        Keep it
      </button>
      <button type="button" className="h-7 px-3 rounded-full bg-red-500 text-white" onClick={() => manager.cancel(job.id)}>
        Cancel upload
      </button>
    </div>
  );

  const statusRow = (
    <div className={`mt-1 flex items-center gap-2 text-[11px] ${media ? "justify-end pr-1" : ""}`}>
      <span className={failed ? "text-red-500" : muted} data-testid="upload-status">
        {bubbleStatus(job)}
      </span>
      {canPause && (
        <button type="button" aria-label="Pause upload" className={`font-semibold ${dark ? "text-white/70" : "text-black/60"}`} onClick={() => manager.pause(job.id)}>
          <Pause size={11} className="inline -mt-px" /> Pause
        </button>
      )}
    </div>
  );

  if (media) {
    return (
      <div className="flex flex-col items-end my-1.5" data-testid="upload-bubble" data-status={job.status} role="status" aria-live="polite">
        <MediaTile manager={manager} job={job}>
          <span className={`absolute inset-0 flex items-center justify-center ${failed ? "bg-black/35" : ""}`}>{ring(56)}</span>
          {confirm}
        </MediaTile>
        {statusRow}
      </div>
    );
  }

  const Icon = job.kind === "audio" ? Mic : job.kind === "pdf" ? FileText : ImageIcon;
  return (
    <div className="flex flex-col items-end my-1.5" data-testid="upload-bubble" data-status={job.status} role="status" aria-live="polite">
      <div className="max-w-[78%] rounded-[20px] px-3 py-2.5 text-white" style={{ backgroundColor: MEASURE_BLUE }}>
        <div className="flex items-center gap-2.5">
          <span className="relative w-9 h-9 shrink-0 rounded-full bg-white/20 flex items-center justify-center">
            <Icon size={16} />
          </span>
          <div className="min-w-0">
            <p className="text-[14px] font-semibold truncate">{job.kind === "audio" ? "Voice note" : job.name}</p>
            <div className="h-[3px] mt-1.5 w-40 rounded-full bg-white/25 overflow-hidden">
              <div className="h-full rounded-full bg-white transition-[width] duration-300" style={{ width: `${Math.round(jobFraction(job) * 100)}%` }} />
            </div>
          </div>
          {center && <span className="w-8 h-8 rounded-full bg-white/20 flex items-center justify-center shrink-0">{center}</span>}
        </div>
        {confirm}
      </div>
      <div className="pr-1">{statusRow}</div>
    </div>
  );
}

export default function UploadQueue({ manager, jobs, dark }) {
  if (!jobs?.length) return null;
  return (
    <div data-testid="upload-queue">
      {jobs.map((job) => (
        <UploadBubble key={job.id} manager={manager} job={job} dark={dark} />
      ))}
    </div>
  );
}

// #355: the thread's uploads, subscribed HERE — so only these bubbles
// re-render as an upload moves, never the whole chat (every message and
// video player) several times a second.
export function ThreadUploadQueue({ manager, clientId, from, dark }) {
  const all = useUploadJobs(manager);
  const jobs = useMemo(() => all.filter((j) => j.clientId === clientId && j.from === from && j.status !== "done"), [all, clientId, from]);
  return <UploadQueue manager={manager} jobs={jobs} dark={dark} />;
}
