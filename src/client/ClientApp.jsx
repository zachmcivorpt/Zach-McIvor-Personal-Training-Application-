import { useState, useEffect, useRef, useMemo, createContext, useContext } from "react";
import { TrendingUp, TrendingDown, Play, Check, ChevronLeft, Plus, Moon, Footprints, Heart, Search, Image as ImageIcon, X, ClipboardList, Info, Scale } from "lucide-react";
import { LineChart, Line, AreaChart, Area, XAxis, YAxis, Tooltip, ResponsiveContainer } from "recharts";
import { estimate1RM } from "../lib/AppContext";
import { localDateKey } from "../lib/dateKey";
import { Card, Pill, BottomSheet, FullScreenOverlay, DangerButton, PrimaryButton, Field, TextInput, ExerciseThumb, VideoPlayerSheet } from "../components/ui";
import { MEASURE_BLUE } from "../theme";
import { computeE1RMHistory, trendDirection, closestWeighIn } from "../lib/trainingStats";
import { parseVideoUrl } from "../lib/video";
import { matchesSearch } from "../lib/search";
import { PoseProgressSection } from "./PosePhotos";


// A prescribed exercise is either a rep count, AMRAP, or a held/worked
// duration in seconds (e.g. a plank) — this renders whichever it is.
// Exported (no behavior change — pure function) for Train Solo's own
// workout session screen; see src/solo/SoloWorkoutSessionScreen.jsx.
export function formatTargetReps(exMeta) {
  if (exMeta.targetType === "time") return `${exMeta.targetReps || 30}s`;
  if (exMeta.targetReps === "AMRAP") return "AMRAP";
  if (exMeta.targetReps == null || exMeta.targetReps === "") return "Repetitions";
  return `${exMeta.targetReps} Repetitions`;
}

const SECTION_ORDER = [
  { key: "warmup", label: "Warm-up" },
  { key: "main", label: "Main Session" },
  { key: "cooldown", label: "Cool-down" },
];

// Groups a session's exercises into Warm-up / Main / Cool-down for display.
// Older sessions have no `section` tag on any exercise (everything defaults
// to "main") — in that case we skip the headers entirely so a plain
// program still renders as a plain list, not a lone "MAIN SESSION" title.
// Exported (no behavior change — this is a pure function) so Train Solo's
// own workout session screen can reuse the exact same grouping logic
// instead of duplicating it. See src/solo/SoloWorkoutSessionScreen.jsx.
export function sectionedExercises(list) {
  const withIndex = list.map((exMeta, i) => ({ exMeta, i }));
  const groups = SECTION_ORDER.map((s) => ({
    ...s,
    items: withIndex.filter(({ exMeta }) => (exMeta.section || "main") === s.key),
  })).filter((g) => g.items.length > 0);
  const showHeader = groups.length > 1;
  return groups.map((g) => ({ ...g, showHeader }));
}

/* ============================================================================
   THEME — the coach sets the client app's default (dark or light) in
   Design Settings (settings/appDesign.clientDarkMode); each client can
   override it for themselves in Profile > Appearance (saved on the phone,
   see readClientThemePick). Every themed
   component below reads it via useClientDark() rather than a prop, since
   plumbing one boolean through this many nested components would mean
   touching every function signature; a context avoids that while still
   updating instantly everywhere the moment the coach flips the switch.
============================================================================ */

export const ClientThemeContext = createContext(true);
export function useClientDark() {
  return useContext(ClientThemeContext);
}





// Tapping an exercise's name during a session opens this — its own demo
// video, instructions/cues, the client's personal best on it, and every
// past logged session that included it.
// Exported (no behavior change — purely prop-driven, no useApp()) so Train
// Solo's own workout session screen can reuse it directly rather than
// duplicating it. See src/solo/SoloWorkoutSessionScreen.jsx.
export function ExerciseDetailSheet({ exercise, logsForClient, onClose }) {
  const dark = useClientDark();
  const [videoOpen, setVideoOpen] = useState(false);
  const [notesExpanded, setNotesExpanded] = useState(false);

  const e1rmHistory = useMemo(
    () => (exercise ? computeE1RMHistory(logsForClient, exercise.id) : []),
    [logsForClient, exercise]
  );

  const history = useMemo(() => {
    if (!exercise) return [];
    const rows = [];
    (logsForClient || []).forEach((log) => {
      const entry = log.entries?.find((e) => e.exerciseId === exercise.id);
      if (entry && entry.sets?.length) rows.push({ date: log.date, dayLabel: log.dayLabel, sets: entry.sets });
    });
    return rows.sort((a, b) => b.date - a.date);
  }, [logsForClient, exercise]);

  const best = useMemo(() => {
    let top = null;
    history.forEach((h) =>
      h.sets.forEach((s) => {
        if (!s.weight || !s.reps) return;
        const score = estimate1RM(s.weight, s.reps);
        if (!top || score > top.score) top = { weight: s.weight, reps: s.reps, score };
      })
    );
    return top;
  }, [history]);

  if (!exercise) return null;
  const parsed = exercise.videoUrl ? parseVideoUrl(exercise.videoUrl) : null;
  const instructions = exercise.instructions || [];
  const isLongInstructions = instructions.length > 3;

  return (
    <FullScreenOverlay>
      <div className={dark ? "fixed inset-0 z-[115] bg-black flex flex-col overflow-y-auto" : "fixed inset-0 z-[115] bg-white flex flex-col overflow-y-auto"}>
        <div className="flex items-center justify-between px-5 pt-6 pb-3 shrink-0">
          <button onClick={onClose} className={dark ? "text-white/60 -ml-1.5" : "text-black/60 -ml-1.5"}>
            <ChevronLeft size={24} />
          </button>
          <ClipboardList size={19} className={dark ? "text-white/25" : "text-black/25"} />
        </div>

        {parsed && (
          <button
            type="button"
            onClick={() => setVideoOpen(true)}
            className="relative w-full aspect-video bg-black shrink-0 overflow-hidden"
          >
            {parsed.kind === "file" ? (
              <video src={parsed.src} muted playsInline preload="metadata" className="w-full h-full object-cover" />
            ) : parsed.thumbnail ? (
              <img src={parsed.thumbnail} alt="" className="w-full h-full object-cover" />
            ) : null}
            <span className="absolute top-3 right-3 flex items-center gap-1.5 bg-black/60 text-white text-xs font-bold px-3 py-1.5 rounded-full">
              <Play size={12} fill="white" /> FULL VIDEO
            </span>
          </button>
        )}

        <div className="px-5 py-5">
          <h1 className={dark ? "text-white text-2xl font-bold mb-3" : "text-black text-2xl font-bold mb-3"}>{exercise.name}</h1>

          {instructions.length > 0 && (
            <>
              <ol className={`space-y-2.5 ${dark ? "text-white/80" : "text-black/80"} text-[15px] leading-relaxed ${!notesExpanded && isLongInstructions ? "line-clamp-[9]" : ""}`}>
                {instructions.map((step, i) => (
                  <li key={i}>
                    {i + 1}. {step}
                  </li>
                ))}
              </ol>
              {isLongInstructions && (
                <button onClick={() => setNotesExpanded((v) => !v)} className="text-sm font-bold mt-1" style={{ color: MEASURE_BLUE }}>
                  {notesExpanded ? "Show Less" : "Show More"}
                </button>
              )}
            </>
          )}

          {exercise.formCues?.length > 0 && (
            <div className="flex flex-wrap gap-1.5 mt-4">
              {exercise.formCues.map((c, i) => (
                <Pill dark={dark} key={i} tone="outline">
                  {c}
                </Pill>
              ))}
            </div>
          )}
        </div>

        {best && (
          <div className={dark ? "px-5 py-4 bg-white/[0.03] border-y border-white/8 flex items-center justify-between" : "px-5 py-4 bg-black/[0.03] border-y border-black/8 flex items-center justify-between"}>
            <div>
              <p className={dark ? "text-white/40 text-xs tracking-wide" : "text-black/40 text-xs tracking-wide"}>PERSONAL BEST TO BEAT</p>
              <p className={dark ? "text-white font-bold mt-0.5" : "text-black font-bold mt-0.5"}>{best.reps} rep max</p>
            </div>
            <p className={dark ? "text-white text-2xl font-bold" : "text-black text-2xl font-bold"}>
              {best.weight}
              <span className="text-sm font-semibold">kg</span>
            </p>
          </div>
        )}

        {e1rmHistory.length >= 2 && (
          <div className="px-5 pt-5">
            <p className={dark ? "text-white/40 text-xs font-semibold tracking-wide mb-3" : "text-black/40 text-xs font-semibold tracking-wide mb-3"}>PROGRESSION</p>
            <div style={{ height: 140 }}>
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={e1rmHistory}>
                  <XAxis dataKey="date" tick={axisStyleFor(dark)} axisLine={false} tickLine={false} />
                  <YAxis domain={["dataMin - 5", "dataMax + 5"]} tick={axisStyleFor(dark)} axisLine={false} tickLine={false} width={30} />
                  <Tooltip
                    contentStyle={{
                          background: dark ? "#1C1C1C" : "#FFFFFF",
                          border: dark ? "1px solid rgba(255,255,255,0.1)" : "1px solid rgba(10,10,11,0.1)",
                          borderRadius: 12,
                          fontSize: 12,
                          color: dark ? "#FFFFFF" : "#0A0A0B",
                        }}
                    formatter={(v) => [`${v} kg`, "Est. 1RM"]}
                  />
                  <Line type="monotone" dataKey="value" stroke={MEASURE_BLUE} strokeWidth={2.5} dot={{ r: 3, fill: MEASURE_BLUE }} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>
        )}

        <div className="px-5 py-5">
          <p className={dark ? "text-white/40 text-xs font-semibold tracking-wide mb-3" : "text-black/40 text-xs font-semibold tracking-wide mb-3"}>HISTORY</p>
          {history.length === 0 ? (
            <p className={dark ? "text-white/30 text-sm" : "text-black/30 text-sm"}>No previous sessions logged for this exercise yet.</p>
          ) : (
            <div className="space-y-5">
              {history.map((h, i) => (
                <div key={i}>
                  <div className="flex items-center justify-between mb-1.5">
                    <p className={dark ? "text-white font-semibold text-sm" : "text-black font-semibold text-sm"}>{h.dayLabel}</p>
                    <p className={dark ? "text-white/40 text-xs" : "text-black/40 text-xs"}>
                      {new Date(h.date).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" })}
                    </p>
                  </div>
                  {h.sets.map((s, si) => (
                    <div key={si} className={dark ? "flex items-center justify-between text-sm py-1.5 border-b border-white/5 last:border-0" : "flex items-center justify-between text-sm py-1.5 border-b border-black/5 last:border-0"}>
                      <span className={dark ? "text-white/50" : "text-black/50"}>Set {s.setNumber}</span>
                      <span className={dark ? "text-white font-medium" : "text-black font-medium"}>
                        {s.reps} x {s.weight} kg
                      </span>
                    </div>
                  ))}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {videoOpen && <VideoPlayerSheet exerciseName={exercise.name} videoUrl={exercise.videoUrl} onClose={() => setVideoOpen(false)} />}
    </FullScreenOverlay>
  );
}

// Adds an extra exercise into the current session — distinct from swapping
// (which replaces a planned exercise and requires a reason for the coach):
// this is purely additive, for when a client wants to do something the
// program didn't prescribe, so no reason is needed, just a pick.
// Exported (no behavior change — purely prop-driven, no useApp()) so Train
// Solo's own workout session screen can reuse it directly rather than
// duplicating it. See src/solo/SoloWorkoutSessionScreen.jsx.
export function AddExerciseSheet({ open, allExercises, excludeIds, onClose, onConfirm }) {
  const dark = useClientDark();
  const [search, setSearch] = useState("");

  useEffect(() => {
    if (open) setSearch("");
  }, [open]);

  if (!open) return null;
  const filtered = allExercises.filter((e) => !excludeIds.has(e.id) && matchesSearch(e.name, search)).slice(0, 40);

  return (
    <BottomSheet dark={dark} open={open} onClose={onClose} title="Add Exercise">
      <div className={dark ? "flex items-center gap-2 bg-white/8 rounded-xl px-3 py-2.5 mb-3" : "flex items-center gap-2 bg-black/8 rounded-xl px-3 py-2.5 mb-3"}>
        <Search size={16} className={dark ? "text-white/40" : "text-black/40"} />
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search exercises"
          // No autoFocus (#138): the keyboard opening with the sheet hid
          // half the list. It opens when they tap Search.
          className={dark ? "bg-transparent outline-none text-white text-sm flex-1 placeholder:text-white/30" : "bg-transparent outline-none text-black text-sm flex-1 placeholder:text-black/30"}
        />
      </div>
      <div className="space-y-1.5 max-h-80 overflow-y-auto">
        {filtered.map((e) => (
          <button
            key={e.id}
            onClick={() => onConfirm(e)}
            className={dark ? "w-full flex items-center gap-3 p-2 rounded-xl active:scale-[0.98] active:bg-white/[0.06] transition-all" : "w-full flex items-center gap-3 p-2 rounded-xl active:scale-[0.98] active:bg-black/[0.04] transition-all"}
          >
            <ExerciseThumb dark={dark} exercise={e} size={48} rounded="rounded-lg" className="shrink-0" />
            <div className="min-w-0 flex-1 text-left">
              <p className={dark ? "text-white text-sm font-bold truncate" : "text-black text-sm font-bold truncate"}>{e.name}</p>
              <p className={dark ? "text-white/35 text-xs mt-0.5" : "text-black/35 text-xs mt-0.5"}>{e.equipment}</p>
            </div>
            <Plus size={16} className={dark ? "text-white/40 shrink-0" : "text-black/40 shrink-0"} />
          </button>
        ))}
        {filtered.length === 0 && (
          <p className={dark ? "text-white/30 text-sm text-center py-6" : "text-black/30 text-sm text-center py-6"}>No matching exercises.</p>
        )}
      </div>
    </BottomSheet>
  );
}




/* ============================================================================
   PROGRESS TAB
============================================================================ */

// Exported (no behavior change — purely prop-driven, no useApp()) so Train
// Solo's own Progress tab can reuse it directly rather than duplicating
// it. See src/solo/SoloProgressScreen.jsx.
export function ChartCard({ title, subtitle, children }) {
  const dark = useClientDark();
  return (
    <Card dark={dark}>
      <p className={dark ? "text-white font-semibold" : "text-black font-semibold"}>{title}</p>
      {subtitle && <p className={dark ? "text-white/40 text-xs mt-0.5" : "text-black/40 text-xs mt-0.5"}>{subtitle}</p>}
      <div className="h-40 mt-3 -ml-4">{children}</div>
    </Card>
  );
}

const axisStyleFor = (dark) => ({ fontSize: 11, fill: dark ? "rgba(255,255,255,0.35)" : "rgba(10,10,11,0.35)" });

// Exported (no behavior change — purely prop-driven, no useApp()) so Train
// Solo's own Progress tab can reuse it directly rather than duplicating
// it. See src/solo/SoloProgressScreen.jsx.
export function MetricDetailSheet({ metric, onClose }) {
  const dark = useClientDark();
  const [range, setRange] = useState("7D");
  if (!metric) return null;
  const n = range === "7D" ? 7 : 30;
  const data = (metric.series || []).slice(-n);
  const valueLabel = typeof metric.latest === "number" ? `${metric.latest.toFixed(metric.decimals)}${metric.unit}` : `${metric.latest}`;

  return (
    <FullScreenOverlay>
      <div className={dark ? "fixed inset-0 z-[95] bg-black flex flex-col" : "fixed inset-0 z-[95] bg-white flex flex-col"}>
        <div className={dark ? "flex items-center justify-between px-2.5 pt-6 pb-3 shrink-0 border-b border-white/5" : "flex items-center justify-between px-2.5 pt-6 pb-3 shrink-0 border-b border-black/5"}>
          <button onClick={onClose} className={dark ? "text-white/60" : "text-black/60"}>
            <X size={20} />
          </button>
          <span className={dark ? "text-white font-semibold" : "text-black font-semibold"}>{metric.label}</span>
          <div className="w-5" />
        </div>

        <div className="flex-1 overflow-y-auto px-2.5 py-5">
          <p className={dark ? "text-white text-3xl font-bold tabular-nums" : "text-black text-3xl font-bold tabular-nums"}>{valueLabel}</p>
          <p className={dark ? "text-white/40 text-xs mt-1" : "text-black/40 text-xs mt-1"}>Latest · {metric.date}</p>

          <div className="flex gap-2 mt-5">
            {["7D", "30D"].map((r) => (
              <button
                key={r}
                onClick={() => setRange(r)}
                className={`px-3.5 py-1.5 rounded-full text-xs font-semibold ${
                  range === r ? (dark ? "bg-white text-black" : "bg-black text-white") : dark ? "bg-white/8 text-white/50" : "bg-black/8 text-black/50"
                }`}
              >
                {r}
              </button>
            ))}
          </div>

          <div className="mt-5">
            {!metric.series ? (
              <p className={dark ? "text-white/30 text-sm text-center py-16" : "text-black/30 text-sm text-center py-16"}>No detailed history available for this metric.</p>
            ) : data.length < 2 ? (
              <p className={dark ? "text-white/30 text-sm text-center py-16" : "text-black/30 text-sm text-center py-16"}>Not enough history yet for this range.</p>
            ) : (
              <>
                <div className="h-64">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={data}>
                      <defs>
                        <linearGradient id="mdGrad" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor={MEASURE_BLUE} stopOpacity={0.3} />
                          <stop offset="100%" stopColor={MEASURE_BLUE} stopOpacity={0} />
                        </linearGradient>
                      </defs>
                      <XAxis dataKey="date" tick={axisStyleFor(dark)} axisLine={false} tickLine={false} />
                      <YAxis domain={["dataMin - 1", "dataMax + 1"]} tick={axisStyleFor(dark)} axisLine={false} tickLine={false} width={34} />
                      <Tooltip
                        contentStyle={{
                          background: dark ? "#1C1C1C" : "#FFFFFF",
                          border: dark ? "1px solid rgba(255,255,255,0.1)" : "1px solid rgba(10,10,11,0.1)",
                          borderRadius: 12,
                          fontSize: 12,
                          color: dark ? "#FFFFFF" : "#0A0A0B",
                        }}
                      />
                      <Area type="monotone" dataKey="value" stroke={MEASURE_BLUE} strokeWidth={2} fill="url(#mdGrad)" />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
                <p className={dark ? "text-white/30 text-[11px] text-center mt-4" : "text-black/30 text-[11px] text-center mt-4"}>Showing the last {data.length} recorded entries.</p>
              </>
            )}
          </div>
        </div>
      </div>
    </FullScreenOverlay>
  );
}

// onSave(weight, dateKey) — date defaults to today, can be set to any past
// day to backfill history (e.g. weigh-ins from a previous platform).
// Exported (no behavior change — purely prop-driven, no useApp()) so Train
// Solo's own Progress tab can reuse it directly rather than duplicating
// it. See src/solo/SoloProgressScreen.jsx.
export function LogWeightSheet({ open, onClose, onSave, lastWeight }) {
  const dark = useClientDark();
  const [weight, setWeight] = useState("");
  const [dateKey, setDateKey] = useState(() => localDateKey());

  useEffect(() => {
    if (open) {
      setWeight(lastWeight ? String(lastWeight) : "");
      setDateKey(localDateKey());
    }
  }, [open, lastWeight]);

  const parsed = Number(weight);
  const valid = weight !== "" && !isNaN(parsed) && parsed > 0;

  return (
    <BottomSheet dark={dark} open={open} onClose={onClose} title="Log Weight">
      <Field dark={dark} label="WEIGHT (KG)">
        <TextInput dark={dark}
          type="number"
          inputMode="decimal"
          value={weight}
          onChange={(e) => setWeight(e.target.value)}
          placeholder="e.g. 82.4"
          autoFocus
        />
      </Field>
      {weight !== "" && !valid && <p className="text-red-500 text-xs mt-1.5">Enter a weight greater than 0</p>}
      <div className="mt-3">
        <Field dark={dark} label="DATE">
          <TextInput dark={dark} type="date" value={dateKey} max={localDateKey()} onChange={(e) => setDateKey(e.target.value)} />
        </Field>
      </div>
      <PrimaryButton dark={dark}
        className="w-full mt-4"
        disabled={!valid || !dateKey}
        onClick={() => {
          onSave(parsed, dateKey);
          setWeight("");
        }}
      >
        <Check size={16} /> SAVE
      </PrimaryButton>
    </BottomSheet>
  );
}

// Exported (no behavior change — purely prop-driven, no useApp()) so Train
// Solo's own Progress tab can reuse it directly rather than duplicating
// it. See src/solo/SoloProgressScreen.jsx.
export function WeightHistoryScreen({ weighIns, onClose, onLog, onDelete }) {
  const dark = useClientDark();
  const [logOpen, setLogOpen] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);
  const chartData = weighIns.map((w) => ({
    date: new Date(w.date).toLocaleDateString(undefined, { month: "short", day: "numeric" }),
    value: w.weight,
  }));
  const latest = weighIns[weighIns.length - 1];
  const first = weighIns[0];
  const change = latest && first ? Math.round((latest.weight - first.weight) * 10) / 10 : null;

  return (
    <FullScreenOverlay>
      <div className={dark ? "fixed inset-0 z-[95] bg-black flex flex-col" : "fixed inset-0 z-[95] bg-white flex flex-col"}>
        <div className={dark ? "flex items-center justify-between px-2.5 pt-6 pb-3 shrink-0 border-b border-white/5" : "flex items-center justify-between px-2.5 pt-6 pb-3 shrink-0 border-b border-black/5"}>
          <button onClick={onClose} className={dark ? "text-white/60" : "text-black/60"}>
            <X size={20} />
          </button>
          <span className={dark ? "text-white font-semibold" : "text-black font-semibold"}>Body Weight</span>
          <button onClick={() => setLogOpen(true)} className={dark ? "text-white font-bold text-sm" : "text-black font-bold text-sm"}>
            + Log
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-2.5 py-5">
          {weighIns.length === 0 ? (
            <div className="py-16 text-center">
              <Scale size={28} className={dark ? "mx-auto text-white/15 mb-3" : "mx-auto text-black/15 mb-3"} />
              <p className={dark ? "text-white/40 text-sm mb-4" : "text-black/40 text-sm mb-4"}>No weigh-ins logged yet.</p>
              <PrimaryButton dark={dark} onClick={() => setLogOpen(true)} className="mx-auto">
                <Plus size={16} /> LOG YOUR FIRST WEIGHT
              </PrimaryButton>
            </div>
          ) : (
            <>
              <p className={dark ? "text-white text-3xl font-bold tabular-nums" : "text-black text-3xl font-bold tabular-nums"}>{latest.weight} kg</p>
              <p className={dark ? "text-white/40 text-xs mt-1" : "text-black/40 text-xs mt-1"}>
                {weighIns.length > 1 && change != null
                  ? `${change > 0 ? "up" : change < 0 ? "down" : "steady"} ${Math.abs(change)}kg since your first log`
                  : "Your first logged weigh-in"}
              </p>

              {weighIns.length >= 2 && (
                <div className="h-64 mt-5">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={chartData}>
                      <defs>
                        <linearGradient id="whGrad" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor={MEASURE_BLUE} stopOpacity={0.3} />
                          <stop offset="100%" stopColor={MEASURE_BLUE} stopOpacity={0} />
                        </linearGradient>
                      </defs>
                      <XAxis dataKey="date" tick={axisStyleFor(dark)} axisLine={false} tickLine={false} />
                      <YAxis domain={["dataMin - 1", "dataMax + 1"]} tick={axisStyleFor(dark)} axisLine={false} tickLine={false} width={34} />
                      <Tooltip
                        contentStyle={{
                          background: dark ? "#1C1C1C" : "#FFFFFF",
                          border: dark ? "1px solid rgba(255,255,255,0.1)" : "1px solid rgba(10,10,11,0.1)",
                          borderRadius: 12,
                          fontSize: 12,
                          color: dark ? "#FFFFFF" : "#0A0A0B",
                        }}
                      />
                      <Area type="monotone" dataKey="value" stroke={MEASURE_BLUE} strokeWidth={2} fill="url(#whGrad)" />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              )}

              <p className={dark ? "text-white/30 text-xs tracking-wide mt-6 mb-2" : "text-black/30 text-xs tracking-wide mt-6 mb-2"}>ALL ENTRIES · {weighIns.length}</p>
              <div className="space-y-1">
                {[...weighIns].reverse().map((w) => (
                  <div key={w.id} className={dark ? "flex items-center justify-between py-2.5 border-b border-white/5 last:border-0" : "flex items-center justify-between py-2.5 border-b border-black/5 last:border-0"}>
                    <span className={dark ? "text-white/50 text-sm" : "text-black/50 text-sm"}>
                      {new Date(w.date).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric", year: "numeric" })}
                    </span>
                    <div className="flex items-center gap-3">
                      <span className={dark ? "text-white font-semibold text-sm" : "text-black font-semibold text-sm"}>{w.weight} kg</span>
                      {confirmDeleteId === w.id ? (
                        <div className="flex items-center gap-1.5">
                          <button onClick={() => setConfirmDeleteId(null)} className={dark ? "text-white/40 text-xs font-semibold px-2 py-1" : "text-black/40 text-xs font-semibold px-2 py-1"}>
                            Cancel
                          </button>
                          <button
                            onClick={() => {
                              onDelete?.(w.id);
                              setConfirmDeleteId(null);
                            }}
                            className="text-red-600 text-xs font-bold px-2 py-1 bg-red-50 rounded-lg"
                          >
                            Delete
                          </button>
                        </div>
                      ) : (
                        <button onClick={() => setConfirmDeleteId(w.id)} className={dark ? "text-white/25 hover:text-red-500 p-1" : "text-black/25 hover:text-red-500 p-1"} aria-label="Delete this entry">
                          <X size={14} />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      </div>

      <LogWeightSheet
        open={logOpen}
        onClose={() => setLogOpen(false)}
        lastWeight={latest?.weight}
        onSave={(w, dateKey) => {
          onLog(w, dateKey);
          setLogOpen(false);
        }}
      />
    </FullScreenOverlay>
  );
}

// Date-first step for adding progress photos — picks a date (defaults to
// today, can be backdated like a weigh-in), then opens the native picker
// with `multiple` so any number of photos can be added in one go, all
// stamped to that same date, instead of one file at a time always dated
// "now".
function AddPhotoSheet({ open, onClose, onAdd, busy }) {
  const dark = useClientDark();
  const fileRef = useRef(null);
  const [dateKey, setDateKey] = useState(() => localDateKey());

  useEffect(() => {
    if (open) setDateKey(localDateKey());
  }, [open]);

  return (
    <BottomSheet dark={dark} open={open} onClose={onClose} title="Add Progress Photos">
      <Field dark={dark} label="DATE">
        <TextInput dark={dark} type="date" value={dateKey} max={localDateKey()} onChange={(e) => setDateKey(e.target.value)} />
      </Field>
      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        onChange={(e) => {
          const files = Array.from(e.target.files || []);
          if (files.length) {
            onAdd(files, dateKey);
            onClose();
          }
          e.target.value = "";
        }}
      />
      <PrimaryButton dark={dark} className="w-full mt-4" disabled={busy || !dateKey} onClick={() => fileRef.current?.click()}>
        <ImageIcon size={16} /> {busy ? "Uploading…" : "Choose Photos"}
      </PrimaryButton>
    </BottomSheet>
  );
}

// Exported (no behavior change — purely prop-driven, no useApp()) so Train
// Solo's own Progress tab can reuse it directly rather than duplicating
// it. See src/solo/SoloProgressScreen.jsx.
export function PhotosSection({ photos, onAdd, onDelete, busy, weighIns, poses = false }) {
  const dark = useClientDark();
  const [addOpen, setAddOpen] = useState(false);
  const [viewing, setViewing] = useState(null);
  // #325: the coached client adds Front / Side / Back with a guide for each;
  // Train Solo (no `poses`) keeps this section exactly as it was.
  if (poses) return <PoseProgressSection photos={photos} onAdd={onAdd} onDelete={onDelete} busy={busy} weighIns={weighIns} dark={dark} />;

  return (
    <Card dark={dark}>
      <div className="flex items-center justify-between mb-3">
        <p className={dark ? "text-white font-semibold" : "text-black font-semibold"}>Progress Photos</p>
        <ImageIcon size={16} className={dark ? "text-white/30" : "text-black/30"} />
      </div>
      <div className={dark ? "flex items-start gap-2 mb-3 bg-white/[0.03] rounded-xl p-3" : "flex items-start gap-2 mb-3 bg-black/[0.03] rounded-xl p-3"}>
        <Info size={14} className={dark ? "text-white/30 shrink-0 mt-0.5" : "text-black/30 shrink-0 mt-0.5"} />
        <p className={dark ? "text-white/40 text-[11px] leading-relaxed" : "text-black/40 text-[11px] leading-relaxed"}>
          For photos you can actually compare over time: take them first thing in the morning, in clear/consistent lighting, wearing the
          same clothes (or similar) as your very first set, from the same angles each time.
        </p>
      </div>
      <div className="grid grid-cols-3 gap-2">
        <button
          onClick={() => setAddOpen(true)}
          disabled={busy}
          className={dark ? "aspect-square rounded-xl border border-dashed border-white/15 bg-white/[0.03] flex flex-col items-center justify-center gap-1 text-white/40 disabled:opacity-40" : "aspect-square rounded-xl border border-dashed border-black/15 bg-black/[0.03] flex flex-col items-center justify-center gap-1 text-black/40 disabled:opacity-40"}
        >
          <Plus size={18} />
          <span className="text-[10px] font-medium">{busy ? "Uploading…" : "Add photo"}</span>
        </button>
        {photos.map((p) => (
          <button key={p.id} onClick={() => setViewing(p)} className={dark ? "relative aspect-square rounded-xl overflow-hidden bg-white/5" : "relative aspect-square rounded-xl overflow-hidden bg-black/5"}>
            <img src={p.url} alt="Progress" className="w-full h-full object-cover" />
            <span className="absolute bottom-0 inset-x-0 bg-gradient-to-t from-black/60 to-transparent text-white text-[10px] font-medium px-1.5 py-1 text-center">
              {new Date(p.date).toLocaleDateString(undefined, { month: "short", day: "numeric" })}
            </span>
          </button>
        ))}
      </div>
      {photos.length === 0 && <p className={dark ? "text-white/25 text-xs mt-3" : "text-black/25 text-xs mt-3"}>No photos yet — add one to start a visual timeline.</p>}

      <BottomSheet dark={dark} open={!!viewing} onClose={() => setViewing(null)} title={viewing ? new Date(viewing.date).toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" }) : ""}>
        {viewing && (
          <div>
            <img src={viewing.url} alt="Progress" className="w-full rounded-2xl mb-3" />
            {(() => {
              const w = closestWeighIn(weighIns, viewing.date);
              return w ? (
                <p className={dark ? "text-white/50 text-sm text-center mb-4" : "text-black/50 text-sm text-center mb-4"}>
                  {w.weight} kg around this time
                </p>
              ) : (
                <p className={dark ? "text-white/30 text-xs text-center mb-4" : "text-black/30 text-xs text-center mb-4"}>No weigh-in logged near this date.</p>
              );
            })()}
            <DangerButton dark={dark}
              className="w-full"
              onClick={() => {
                onDelete(viewing.id);
                setViewing(null);
              }}
            >
              <X size={14} /> Delete photo
            </DangerButton>
          </div>
        )}
      </BottomSheet>

      <AddPhotoSheet open={addOpen} onClose={() => setAddOpen(false)} onAdd={onAdd} busy={busy} />
    </Card>
  );
}

// Small up/down indicator next to a Performance Timeline value — direction
// only, no green/red judgment call, since "up" isn't universally good (e.g.
// bodyweight, depending on the client's goal).
function TrendArrow({ direction, dark }) {
  if (!direction) return null;
  const cls = dark ? "text-white/40 shrink-0" : "text-black/35 shrink-0";
  return direction === "up" ? <TrendingUp size={13} className={cls} /> : <TrendingDown size={13} className={cls} />;
}

// Clean 30-day snapshot — strength trend, bodyweight change, consistency,
// PRs — the "how's the last month actually gone" view, distinct from the
// tiles above it which are lifetime/this-week counters.
// Exported (no behavior change — purely prop-driven, no useApp()) so Train
// Solo's own Progress tab can reuse it directly rather than duplicating
// it. See src/solo/SoloProgressScreen.jsx.
export function PerformanceTimelineCard({ timeline, monthlyVolume, prevMonthlyVolume }) {
  const dark = useClientDark();
  const items = [
    {
      label: "Strength",
      sub: "avg. gain on main lifts",
      value: timeline.strengthChangePct != null ? `${timeline.strengthChangePct > 0 ? "+" : ""}${timeline.strengthChangePct}%` : "—",
      trend: timeline.strengthChangePct == null ? null : timeline.strengthChangePct > 0 ? "up" : timeline.strengthChangePct < 0 ? "down" : null,
    },
    {
      label: "Bodyweight",
      sub: "change over 30 days",
      value: timeline.bodyweightChange != null ? `${timeline.bodyweightChange > 0 ? "+" : ""}${timeline.bodyweightChange} kg` : "—",
      trend: timeline.bodyweightChange == null ? null : timeline.bodyweightChange > 0 ? "up" : timeline.bodyweightChange < 0 ? "down" : null,
    },
    {
      label: "Volume Lifted",
      sub: "this month",
      value: `${monthlyVolume.toLocaleString()} kg`,
      trend: prevMonthlyVolume > 0 ? trendDirection(monthlyVolume, prevMonthlyVolume) : null,
    },
    {
      label: "PRs set",
      sub: "new heaviest lifts",
      value: `${timeline.prCount}`,
      trend: trendDirection(timeline.prCount, timeline.prCountPrev),
    },
  ];
  return (
    <div className="p-5" style={{ backgroundColor: dark ? "#141414" : "#F7F7F8" }}>
      <p className={dark ? "text-white/40 text-[11px] font-semibold tracking-wide uppercase" : "text-black/40 text-[11px] font-semibold tracking-wide uppercase"}>Last {timeline.days} Days</p>
      <p className={dark ? "text-white font-bold text-lg mt-0.5" : "text-black font-bold text-lg mt-0.5"}>Performance Timeline</p>
      <p className={dark ? "text-white/35 text-xs mt-1 mb-4" : "text-black/35 text-xs mt-1 mb-4"}>A quick read on how you've been trending: getting stronger, showing up, hitting new bests.</p>
      <div className="grid grid-cols-2 gap-x-4 gap-y-4">
        {items.map((it) => (
          <div key={it.label}>
            <p className={dark ? "text-white text-xl font-bold tabular-nums flex items-center gap-1" : "text-black text-xl font-bold tabular-nums flex items-center gap-1"}>
              {it.value}
              <TrendArrow direction={it.trend} dark={dark} />
            </p>
            <p className={dark ? "text-white/40 text-[11px] mt-0.5" : "text-black/40 text-[11px] mt-0.5"}>
              {it.label} <span className={dark ? "text-white/25" : "text-black/25"}>· {it.sub}</span>
            </p>
          </div>
        ))}
      </div>
    </div>
  );
}

// Body Fat/Lean Mass configs, LogBodyMetricSheet, BodyMetricHistoryScreen,
// BodyMetricCard, and ConsistencyHeatmap now live in
// ../components/ProgressWidgets so the coach's web Progress tab can render
// the exact same graphs the client sees here (see CoachClientDetail.jsx).
// Exported (no behavior change — plain data, no useApp()) so Train Solo's
// own Progress tab can reuse it directly. See SoloProgressScreen.jsx.
export const BODY_METRICS_CONFIG = [
  { key: "steps", label: "Steps", unit: "", icon: Footprints, placeholder: "e.g. 8500" },
  { key: "sleepHours", label: "Sleep", unit: "hrs", icon: Moon, placeholder: "e.g. 7.5" },
  { key: "restingHeartRate", label: "Resting Heart Rate", unit: "bpm", icon: Heart, placeholder: "e.g. 58" },
];





