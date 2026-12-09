// Uploads on their way, shown in the chat as the sender's own outgoing
// bubbles (#354): a preview straight away, then live status — preparing,
// percentage with MB / speed / time left (once there's enough to measure),
// waiting for a connection, retrying, paused, failed with Retry — and Pause /
// Resume / Cancel (Cancel asks first). The list comes from the upload
// manager, so leaving the chat (or the app) and coming back shows the same
// uploads, still going.
import React, { useMemo, useState } from "react";
import { useUploadJobs } from "../lib/uploads/uploadManager";
import { Pause, Play, X, RotateCw, FileText, Mic, Film, Image as ImageIcon } from "lucide-react";
import { MEASURE_BLUE } from "../theme";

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

function Preview({ manager, job, dark }) {
  const url = job.kind === "image" ? manager.previewUrl(job.id) : null;
  const box = `w-14 h-14 rounded-[10px] shrink-0 overflow-hidden flex items-center justify-center ${dark ? "bg-white/[0.08] text-white/70" : "bg-black/[0.06] text-black/60"}`;
  // #355: never a live <video> for a clip on its way — three of them
  // decoding at once (on top of the upload) whitened the iPhone page.
  // #360: a clip prepared by the iPhone app shows its own first frame.
  if (job.kind === "video" && job.poster) {
    return (
      <div className={box}>
        <img src={job.poster} alt="" className="w-full h-full object-cover" data-testid="upload-poster" />
      </div>
    );
  }
  if (url && job.kind === "image") {
    return (
      <div className={box}>
        <img src={url} alt="" className="w-full h-full object-cover" />
      </div>
    );
  }
  const Icon = job.kind === "audio" ? Mic : job.kind === "pdf" ? FileText : job.kind === "image" ? ImageIcon : Film;
  return (
    <div className={box}>
      <Icon size={20} />
    </div>
  );
}

export function UploadBubble({ manager, job, dark }) {
  const [confirmCancel, setConfirmCancel] = useState(false);
  const failed = job.status === "failed";
  const pct = job.size ? Math.min(1, job.bytesSent / job.size) : 0;
  const ink = dark ? "text-white" : "text-black";
  const muted = dark ? "text-white/55" : "text-black/50";
  const iconBtn = `w-8 h-8 rounded-full flex items-center justify-center ${dark ? "bg-white/[0.08] text-white" : "bg-black/[0.05] text-black"}`;
  const canPause = ["uploading", "queued", "waiting"].includes(job.status);
  return (
    <div className="flex justify-end my-1.5" data-testid="upload-bubble" data-status={job.status}>
      <div
        className={`w-[min(300px,85%)] rounded-[18px] p-2.5 border ${dark ? "border-white/[0.1] bg-white/[0.04]" : "border-black/[0.08] bg-black/[0.02]"}`}
        role="status"
        aria-live="polite"
      >
        <div className="flex items-center gap-2.5">
          <Preview manager={manager} job={job} dark={dark} />
          <div className="min-w-0 flex-1">
            <p className={`text-[13px] font-semibold truncate ${ink}`}>{job.kind === "audio" ? "Voice note" : job.name}</p>
            <p className={`text-[11.5px] leading-snug ${failed ? "text-red-500" : muted}`} data-testid="upload-status">
              {uploadStatusLine(job)}
            </p>
          </div>
        </div>
        {!failed && (
          <div className={`mt-2 h-1 rounded-full overflow-hidden ${dark ? "bg-white/[0.1]" : "bg-black/[0.08]"}`}>
            <div
              className={`h-full rounded-full transition-[width] duration-300 ${job.status === "preparing" ? "animate-pulse" : ""}`}
              style={{ width: `${Math.round((job.status === "preparing" ? (job.prepareProgress || 0.04) : pct) * 100)}%`, backgroundColor: MEASURE_BLUE }}
            />
          </div>
        )}
        {confirmCancel ? (
          <div className="mt-2 flex items-center justify-end gap-2 text-[12px] font-semibold">
            <span className={muted}>Cancel this upload?</span>
            <button type="button" className={`h-8 px-3 rounded-full ${dark ? "bg-white/[0.08] text-white" : "bg-black/[0.05] text-black"}`} onClick={() => setConfirmCancel(false)}>
              Keep it
            </button>
            <button type="button" className="h-8 px-3 rounded-full bg-red-500/15 text-red-500" onClick={() => manager.cancel(job.id)}>
              Cancel upload
            </button>
          </div>
        ) : (
          <div className="mt-2 flex items-center justify-end gap-1.5">
            {failed && !job.permanent && (
              <button type="button" className={`h-8 px-3 rounded-full flex items-center gap-1.5 text-[12px] font-semibold text-white`} style={{ backgroundColor: MEASURE_BLUE }} onClick={() => manager.retry(job.id)}>
                <RotateCw size={13} /> Retry
              </button>
            )}
            {job.status === "paused" && (
              <button type="button" className={iconBtn} aria-label="Resume upload" onClick={() => manager.resume(job.id)}>
                <Play size={14} />
              </button>
            )}
            {canPause && (
              <button type="button" className={iconBtn} aria-label="Pause upload" onClick={() => manager.pause(job.id)}>
                <Pause size={14} />
              </button>
            )}
            {job.status !== "sending" && (
              <button
                type="button"
                className={iconBtn}
                aria-label={failed && job.permanent ? "Remove" : "Cancel upload"}
                onClick={() => (failed && job.permanent ? manager.cancel(job.id) : setConfirmCancel(true))}
              >
                <X size={14} />
              </button>
            )}
          </div>
        )}
      </div>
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
