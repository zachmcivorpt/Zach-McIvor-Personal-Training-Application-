import React, { useState, useEffect, useLayoutEffect, useRef, useMemo, createContext, useContext } from "react";
import { useNavigate, Link } from "react-router-dom";
import {
  Home as HomeIcon,
  Dumbbell,
  Utensils,
  UtensilsCrossed,
  TrendingUp,
  TrendingDown,
  User,
  Play,
  Check,
  Edit3,
  ChevronRight,
  ChevronLeft,
  ChevronDown,
  Plus,
  Droplet,
  Moon,
  Activity,
  Footprints,
  Heart,
  Trophy,
  Users2,
  Search,
  Bell,
  Settings,
  Target,
  BarChart3,
  Camera,
  ScanLine,
  LogOut,
  Image as ImageIcon,
  X,
  Send,
  MessageCircle,
  Clock,
  ClipboardList,
  CalendarCheck,
  Star,
  FileText,
  Info,
  Repeat,
  ShoppingCart,
  Scale,
  Beef,
  GlassWater,
  Droplets,
  Sparkles,
  Trash2,
  BellRing,
  Calendar,
  Hand,
  Banana,
  ThermometerSun,
  Sun,
  Video,
  Percent,
  Lock,
  CheckCircle2,
  GripVertical,
  MoreVertical,
  Zap,
  Upload,
  Download,
  Flame,
  ArrowRight,
  StickyNote,
  Minus,
  Copy,
  BookmarkPlus,
  ListChecks,
} from "lucide-react";
import { enablePush, disablePush, pushSupported, isNativeApp } from "../lib/push";
import { chatUploads, useThreadUploadCount } from "../lib/uploads/chatUploads";
import { pickVideosNatively } from "../lib/uploads/nativeMedia";
import { useUploadSelect } from "../lib/uploads/uploadManager";
import { ThreadUploadQueue, uploadStatusLine } from "../components/UploadQueue";
import { chatViewport, chatPageStyle } from "./chatViewport";
import {
  LineChart,
  Line,
  AreaChart,
  Area,
  BarChart,
  Bar,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  ReferenceLine,
  Tooltip,
  ResponsiveContainer,
} from "recharts";
import { useApp, estimate1RM, getPreviousSets, getBestEverStats, getCurrentPhase } from "../lib/AppContext";
import { localDateKey } from "../lib/dateKey";
import { QUEUED, localFirst, onLocalWriteFailed } from "../lib/offlineWrite";
import { MessageComposerInput } from "../components/MessageComposerInput";
import { useTextEntryFocused } from "../lib/textEntryFocus";
import { ChatBubble, ChatComposer, ChatDayDivider, ChatImage, ChatVideo, NO_TEXT_SELECT, bubbleTone, chatRows, chatTime, isMediaOnly, useStickToBottom } from "../components/Chat";
import { WHOOP_CLIENT_ID } from "../lib/config";
import { db as firestore } from "../lib/firebase";
import { isMealPlanEnded } from "../lib/mealPlanEnd";
import { hasFoodLogged, buildFrequentFoods, baseFoodName, entryAmountLabel, entrySourceFood, sourceSnapshot } from "../lib/nutritionLog";
import { scheduleRestNotification, cancelRestNotification } from "../lib/restNotification";
import { watchBridgeAvailable, buildWatchWorkout, sendWorkoutToWatch, clearWatchWorkout, ackWatchAction, alreadyApplied, onWatchAction, applyWatchSet, sendWatchHome, WATCH_END_ACTIONS } from "../lib/watchBridge";
import { buildWatchHome } from "../lib/watchHome";
import { useVoiceRecorder, voiceNotesSupported, nativeMicAllowed } from "../lib/voiceNote";
import { VoiceRecordingBar, VoiceNotePlayer } from "../components/VoiceNote";
import { formCheckSet, formCheckMessageText, formCheckLabel, latestFormFeedback } from "../lib/formCheck";
import { appleHealthAvailable, isAppleHealthOn, connectAppleHealth, disconnectAppleHealth, useAppleHealthSync } from "../lib/appleHealth";
import { countExercises, estimateWorkoutMinutes, countWorkoutSets } from "../lib/workoutStats";
import {
  Card,
  Pill,
  ProgressBar,
  WaterCup,
  CardSurfaceContext,
  BottomSheet,
  Toast,
  FullScreenOverlay,
  NumberStepper,
  Logo,
  DangerButton,
  PrimaryButton,
  SecondaryButton,
  Field,
  TextInput,
  TextArea,
  Avatar,
  AvatarPicker,
  Tagline,
  ExerciseThumb,
  VideoPlayerSheet,
  DeleteAccountSheet,
  SessionIntelligenceCard,
} from "../components/ui";
import { MetricTile } from "../components/charts";
import { BG, MEASURE_BLUE, GOAL_GREEN, OVER_RED, BORDER_STRONG, SURFACE_RAISED, SURFACE, BORDER, CLIENT_DARK_BG, CLIENT_DARK_SURFACE, CLIENT_DARK_SURFACE_2, CLIENT_DARK_BORDER } from "../theme";
import {
  computeWeeklyVolume,
  computeWorkoutsSeries,
  computeE1RMHistory,
  computePersonalBests,
  computePRsInLastNDays,
  computeMonthlyConsistency,
  computePhaseCompletion,
  computeMonthlyVolume,
  computeAchievements,
  computePerformanceTimeline,
  trendDirection,
  closestWeighIn,
  suggestNextSet,
} from "../lib/trainingStats";
import { resolveNutritionTargets, MICRO_DV_ROWS } from "../lib/nutritionTargets";
import { hasEnteredSet, isPersistedSessionStale } from "../lib/sessionStaleness";
import { challengeStatus } from "../lib/challengeMetrics";
import { fileToCompressedDataUrl } from "../lib/image";
import { parseVideoUrl } from "../lib/video";
import { MICRO_FIELDS, getAllFoods, unitsFor, scaleFoodByUnit } from "../lib/foodDatabase";
import { diverseBestMatches, matchPct, eligibleForSlot } from "../lib/mealMatch";
import { matchesSearch } from "../lib/search";
import { ShoppingListSheet } from "../components/ShoppingListSheet";
import { PoseProgressSection, PoseSlots } from "./PosePhotos";
import { RestRing } from "../components/RestRing";
// Only a coach browsing as this client edits workouts here, so the editor
// (and the coach exercise screens it pulls in) loads when first opened,
// not with every client's app start (#126).
const WorkoutEditor = React.lazy(() => import("../coach/WorkoutEditor"));
// Train Solo's muscle map card, shown as-is on Progress (#216); loaded only there.
// Coach video feedback (#219): only loaded when Check-ins opens.
const ClientVideoFeedback = React.lazy(() => import("./VideoFeedbackClient"));
// Weekly review (#240): its own chunk, never on the launch path.
const WeeklyReviewsSection = React.lazy(() => import("./WeeklyReview"));
// Sunday 6pm to the end of Tuesday: when a new review can open by itself.
function reviewWindowOpen(now = new Date()) {
  const d = now.getDay();
  return (d === 0 && now.getHours() >= 18) || d === 1 || d === 2;
}
// Main goal on Progress (#248), lazy with Progress.
const ClientGoalCard = React.lazy(() => import("./ClientGoal"));
const MuscleMapCard = React.lazy(() => import("../solo/SoloMuscleMap").then((m) => ({ default: m.SoloMuscleMapCard })));
import { NutritionTargetsCard } from "../coach/NutritionTargetsCard";
import { planPhaseSwap } from "./phaseSwap";
import { SOLO_MARK_WHITE, SOLO_MARK_BLACK } from "../solo/soloMark";
import { ClientChromeContext, ClientTopBar, ClientTabBar, HomeGreeting, HomeWeekStrip, HomeWorkoutCard, HomeNutritionCard, HomeQuickTiles, HomeFocusBanner } from "./ClientLook";
import { clientLook, greetingFor, sessionStreak, weekFocus } from "./clientLook";
import { BarcodeScanSheet, PhotoEstimateSheet, CreateMealSheet, FoodQuantitySheet, QuickAddFoodSheet, NutritionPage } from "./NutritionFeatures";
import { AddFoodPage } from "./AddFoodPage";
import { TrainingBackdrop, TrainingPhaseCard, TrainingWorkoutRow, TrainingUpNextRow } from "./TrainingGlass";
import { trainingGlass } from "./trainingGlass";
import { buildCorrectedFood } from "../lib/barcodeLookup";
import { AFCD_FOODS } from "../lib/afcdFoods";
import {
  BODY_FAT_CONFIG,
  LEAN_MASS_CONFIG,
  BODY_MEASUREMENTS_CONFIG,
  buildBodyMetricEntries,
  LogBodyMetricSheet,
  BodyMetricHistoryScreen,
  BodyMetricCard,
  BodyMeasurementsListCard,
  ConsistencyHeatmap,
  HEALTH_METRICS_CONFIG,
  withHealthData,
} from "../components/ProgressWidgets";

// A short two-tone chime for when the rest timer hits zero — synthesized
// with the Web Audio API rather than an audio file, so it works offline in
// the PWA and needs no asset to ship. Silently no-ops if the browser
// blocks audio without a user gesture, or has no AudioContext at all.
let sharedAudioCtx = null;

// Browsers refuse to let an AudioContext produce sound unless it was
// created (or resumed) inside a real user gesture — a click/tap. The rest
// timer actually finishing is a setTimeout callback, not a gesture, so
// creating the AudioContext there gets silently blocked, no error thrown.
// Call this from the tap that STARTS the rest timer instead, so the
// context is already unlocked and running by the time it later expires.
function unlockTimerAudio() {
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    if (!sharedAudioCtx) sharedAudioCtx = new Ctx();
    if (sharedAudioCtx.state === "suspended") sharedAudioCtx.resume();
  } catch {
    // ignore
  }
}

function playTimerDing() {
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    if (!sharedAudioCtx) sharedAudioCtx = new Ctx();
    const ctx = sharedAudioCtx;
    // ctx.resume() here is a best-effort last resort, not the real fix —
    // by the time this fires (a setTimeout/setInterval tick, or a
    // visibilitychange callback), it's too late to count as a user gesture
    // on iOS Safari, so a context iOS already suspended can silently fail
    // to resume with no error thrown. The actual fix is armRestTimerAudio
    // below, wired to fire on every real tap during a session so the
    // context practically never gets the chance to go stale in the first
    // place.
    if (ctx.state === "suspended") ctx.resume();
    [880, 1175].forEach((freq, i) => {
      const start = ctx.currentTime + i * 0.16;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.65, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.35);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.38);
    });
    if (navigator.vibrate) navigator.vibrate([80, 40, 80]);
  } catch {
    // ignore — audio is a nice-to-have, never worth breaking the timer over
  }
}

// Keeps the shared AudioContext resumed by re-arming it on every real user
// tap for as long as a rest/row timer could be counting down — not just the
// one tap that started it. Without this, a client who locks their phone or
// backgrounds the app mid-rest (extremely common — that's the whole point
// of a rest timer) comes back to a context iOS silently suspended, and the
// ding never plays even though nothing errored.
function armRestTimerAudio() {
  unlockTimerAudio();
}

// Repeated float addition/subtraction on macro grams drifts into ugly
// values like 14.200000000000003 — round back to 1 decimal after every
// running-total update so it never has to be cleaned up at display time.
function round1(n) {
  return Math.round((n + Number.EPSILON) * 10) / 10;
}

const DEFAULT_NUTRITION = {
  calories: 0,
  protein: 0,
  carbs: 0,
  fat: 0,
  water: 0,
  satFat: 0,
  transFat: 0,
  fiber: 0,
  sugar: 0,
  sodium: 0,
  potassium: 0,
  calcium: 0,
  iron: 0,
  cholesterol: 0,
  vitaminC: 0,
  meals: {
    Breakfast: [],
    Lunch: [],
    Dinner: [],
    Snacks: [],
    "Pre-workout": [],
    "Post-workout": [],
  },
};
const COACH_SUGGESTIONS = [
  "What should I train today?",
  "I only have 30 minutes.",
  "Should I increase my bench weight?",
  "How's my progress looking?",
];

// Quick Tips — canned, rule-based answers to common TRAINING questions
// only, built only from real data already loaded in this session (today's
// session). This is NOT a live AI model — there's no backend to run one
// against, so it never invents specific numbers (lift history, recovery
// scores) it doesn't actually have. Nutrition questions are deliberately
// redirected to the AI Nutrition Help card in the Nutrition tab instead of
// answered here — that's the one place with real targets/macros/allergies
// to reason from; this helper has none of that context and shouldn't
// pretend to. Anything else it can't answer honestly points the client to
// messaging their coach instead.
const NUTRITION_KEYWORDS = ["snack", "protein", "carb", "calorie", "macro", "eat", "meal", "food", "diet", "hungry"];

function coachReply(prompt, ctx) {
  const p = prompt.toLowerCase();
  if (NUTRITION_KEYWORDS.some((k) => p.includes(k)))
    return "That's a nutrition question — try Fuel IQ in the Nutrition tab instead. It knows your real targets and what you've already eaten today, which this helper doesn't. This one's just for training.";
  if (p.includes("30 minutes") || p.includes("short"))
    return "With 30 minutes, try a condensed version of today's session — pick the 3 heaviest compound lifts and cut rest to 60 seconds. Message your coach if you'd like them to trim it for you.";
  if (p.includes("bench") || p.includes("weight") || p.includes("increase"))
    return "Check the Progress tab for your real lift history and e1RM trend — I don't have that pulled up here. If you're unsure whether to increase the weight, message your coach and they'll make the call.";
  if (p.includes("today") || p.includes("train"))
    return ctx.todaySession
      ? `Today's plan is ${ctx.todaySession.label} — ${countExercises(ctx.todaySession.exercises)} exercises. Head to the Training tab when you're ready to start.`
      : "You don't have a workout scheduled today — check the Training tab, or message your coach if that doesn't look right.";
  if (p.includes("progress"))
    return "Your real trends (volume, bodyweight, PRs) are on the Progress tab — I don't have them loaded in this chat.";
  return "I can only answer a few common training questions right now (today's workout, your progress, general training advice) — for nutrition, try Fuel IQ in the Nutrition tab; for anything else specific to you, message your coach directly.";
}

// Exported (no behavior change — pure function) for Train Solo's own
// workout summary screen; see src/solo/SoloWorkoutSummaryScreen.jsx.
export function estimateCalories(volume, durationMin) {
  return Math.round(volume * 0.05 + durationMin * 4);
}

function formatRest(seconds) {
  if (!seconds) return "0s";
  if (seconds < 60) return `${seconds}s`;
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return s ? `${m}m ${s}s` : `${m}m`;
}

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
// The client's own choice wins; with none, the coach's default.
export function resolveClientDark(pick, coachDefaultDark) {
  return pick ? pick === "dark" : coachDefaultDark === true;
}
// A client's own saved Light/Dark choice ("dark" | "light"), or null if
// they haven't picked one on this phone.
export function readClientThemePick(key) {
  try {
    const v = localStorage.getItem(key);
    return v === "dark" || v === "light" ? v : null;
  } catch {
    return null;
  }
}
export function useClientDark() {
  return useContext(ClientThemeContext);
}

// Calories shown as CONSUMED (default) or REMAINING (#340): one choice for
// Home's Nutrition card and the Nutrition tab, picked by each client in
// Profile > Calories and kept on this phone per person, like Appearance.
export const CalorieViewContext = createContext({ view: "consumed", setView: () => {} });
export function useCalorieView() {
  return useContext(CalorieViewContext);
}
export function readCalorieView(key) {
  try {
    return localStorage.getItem(key) === "remaining" ? "remaining" : "consumed";
  } catch {
    return "consumed";
  }
}
// The headline figure both cards show. Consumed: what's logged (red once
// over). Remaining: what's left, or how much over in red — never "0 left".
// `side` is the other figure, shown smaller.
export function calorieHeadline(view, value, target) {
  const st = calorieStatus(value, target);
  const eaten = Math.round(Number(value) || 0);
  if (view === "remaining") {
    return { ...st, figure: st.amount, label: st.over ? "CALORIES OVER" : "CALORIES REMAINING", side: { amount: eaten, word: "eaten", red: false } };
  }
  return { ...st, figure: eaten, label: "CALORIES CONSUMED", side: { amount: st.amount, word: st.over ? "over" : "left", red: st.over } };
}

/* ============================================================================
   HOME
============================================================================ */

// #299 (owner's reference): every quick tile is frosted glass — Scan Food
// too (it was solid black / white); `invert` is kept for callers but no
// longer fills the tile.
function NutritionQuickTile({ icon: Icon, label, onClick, dark, invert: _invert = false }) {
  const L = clientLook(dark);
  return (
    <button
      onClick={onClick}
      className="flex flex-col items-center justify-center gap-1.5 rounded-2xl py-3.5 active:scale-95 transition-transform"
      style={{ ...L.tile, color: L.ink }}
    >
      <Icon size={18} />
      <span className="text-[11px] font-semibold text-center leading-tight">{label}</span>
    </button>
  );
}

// Logo + divider + page name — the per-tab heading used on every main tab
// (Home/Training/Nutrition/Calendar/Progress/Profile), each passing its own
// label. `right` renders an optional control (e.g. Progress's graph icon)
// at the end of the same row.
// #248 (owner): every tab opens like Train Solo's (SoloPageHeader): the
// APEX mark centred and lit at the top, no visible page title (kept for
// screen readers), an optional line + right-hand action under it.
function TabHeader({ label, dark = false, right = null, sub = null }) {
  // #279 (owner's mock-up): every tab opens with the APEX mark + wordmark on
  // the left and the bell / profile buttons on the right (ClientTopBar); the
  // page title stays for screen readers.
  return (
    <div className="pb-0.5" data-testid="client-tab-header">
      <ClientTopBar dark={dark} />
      <h1 className="sr-only">{label}</h1>
      {(sub || right) && (
        <div className="px-4 mt-3 flex items-start justify-between gap-3">
          <div className="min-w-0">{sub}</div>
          {right}
        </div>
      )}
    </div>
  );
}

function Header({ user, onAvatarClick, notifCount = 0, onOpenNotifications }) {
  const dark = useClientDark();
  const hour = new Date().getHours();
  const greeting = hour < 12 ? "Good Morning" : hour < 18 ? "Good Afternoon" : "Good Evening";
  return (
    <div className="flex items-center justify-between px-2.5 pt-0 pb-0" data-testid="home-header-row">
      <div>
        {/* Smaller, like Train Solo (#248); the day itself is the heading under the week strip. */}
        <p className={`text-[15px] leading-tight font-semibold ${dark ? "text-white" : "text-black"}`} data-testid="home-greeting">
          {greeting.replace("Morning", "morning").replace("Afternoon", "afternoon").replace("Evening", "evening")}, {user.name.split(" ")[0]}
        </p>
      </div>
      {/* No bell or profile picture here (#254, owner): Profile is its own
          tab, like Train Solo. They also stood taller than the greeting and
          the weekly review's top line ran under them. */}
    </div>
  );
}

// Frosted-glass card surface for the client app's session/program cards —
// the same translucent fill + hairline border + blur Train Solo uses, in
// the client app's light or dark theme.
// #279: the same white / charcoal glass as the owner's mock-up (clientLook).
const CLIENT_GLASS_DARK = clientLook(true).card;
const CLIENT_GLASS_LIGHT = clientLook(false).card;
function clientGlass(dark) {
  return dark ? CLIENT_GLASS_DARK : CLIENT_GLASS_LIGHT;
}

export function TodayWorkoutCard({ todaySession, activeLog, onStart, onView, onDiscard, isToday = true, completedOnDate = false, isPastDate = false, dbReady = true, fullWidth = false, photo = false }) {
  const dark = useClientDark();
  // Always a rounded glass card with side margins now (`fullWidth` is kept
  // only so existing callers don't break).
  void fullWidth;
  const outerMargin = "mx-2.5";
  const outerRadius = "rounded-2xl";
  const muted20 = dark ? "text-white/20" : "text-black/20";
  const muted30 = dark ? "text-white/45" : "text-black/45";
  const muted70 = dark ? "text-white/70" : "text-black/70";
  const [confirmDiscard, setConfirmDiscard] = useState(false);

  if (!todaySession && photo === "bare") {
    return (
      <div className="mx-2.5 px-2.5 pt-[76px]">
        <p className="text-white text-xl font-semibold tracking-[-0.02em]">{dbReady ? "No workout scheduled" : "Loading your schedule…"}</p>
        {dbReady && <p className="text-white/70 text-[13px] mt-0.5">{isToday ? "Nothing's scheduled for today." : "Nothing's scheduled for this day."}</p>}
      </div>
    );
  }
  if (!todaySession) {
    return (
      <div className={`${outerMargin} ${outerRadius} p-8 text-center`} style={clientGlass(dark)}>
        <Dumbbell size={22} className={`${muted20} mx-auto mb-3`} />
        <p className={`${muted70} font-medium text-sm`}>{dbReady ? "No workout scheduled" : "Loading your schedule…"}</p>
        {dbReady && (
          <p className={`${muted30} text-xs mt-1`}>{isToday ? "Nothing's scheduled for today." : "Nothing's scheduled for this day."}</p>
        )}
      </div>
    );
  }
  const completedSets = isToday && activeLog ? Object.values(activeLog).flat().filter((s) => s.completed).length : 0;
  const totalSets = countWorkoutSets(todaySession.exercises);
  // completedOnDate (today's log is actually saved) is the source of truth
  // over a merely-truthy local activeLog — without the extra check, any
  // stray in-progress draft still sitting in state/localStorage after the
  // real save (e.g. a race on the write confirming) would keep showing
  // "RESUME WORKOUT" on a day that's genuinely done.
  const started = isToday && !!activeLog && !completedOnDate;
  const exCount = countExercises(todaySession.exercises);
  const estMin = estimateWorkoutMinutes(todaySession.exercises);
  const pillLabel = completedOnDate ? "COMPLETED" : isPastDate ? "MISSED" : todaySession.wod ? "WORKOUT OF THE DAY" : isToday ? "TODAY'S FOCUS" : "SCHEDULED";

  const primary = dark ? "text-white" : "text-black";
  if (photo) {
    // Home's version: the same session, actions and states on a black-and-
    // white gym photo with the text in white over a dark fade.
    const statusLabel = completedOnDate ? "Completed" : isPastDate ? "Missed" : todaySession.wod ? "Workout of the day" : isToday ? "Today's focus" : "Scheduled";
    const done = completedOnDate && !started;
    const bare = photo === "bare";
    const body = (
        <div className={bare ? "mx-2.5 px-1 pt-[76px] flex flex-col" : "relative flex flex-col min-h-[206px] p-3"}>
          <span
            className="self-start h-7 pl-1.5 pr-3 rounded-full flex items-center gap-1.5 text-xs font-semibold"
            style={{ backgroundColor: "rgba(255,255,255,0.14)", boxShadow: "inset 0 0 0 1px rgba(255,255,255,0.22)", backdropFilter: "blur(14px)", WebkitBackdropFilter: "blur(14px)" }}
          >
            <span className="w-[18px] h-[18px] rounded-full flex items-center justify-center" style={{ backgroundColor: done ? MEASURE_BLUE : "rgba(255,255,255,0.2)" }}>
              {done ? <Check size={10} strokeWidth={3.4} /> : <Dumbbell size={10} strokeWidth={2.4} />}
            </span>
            {statusLabel}
          </span>
          <div className={bare ? "mt-4" : "mt-auto pt-16 px-1 pb-0.5"}>
            <div className="flex items-end gap-3">
              <div className="flex-1 min-w-0">
                <h2 className={`${bare ? "text-xl" : "text-lg"} font-semibold tracking-[-0.02em] truncate`}>{todaySession.label}</h2>
                {(todaySession.muscleGroups || []).length > 0 && <p className="text-white/70 text-[13px] mt-0.5 truncate">{todaySession.muscleGroups.join(" & ")} Focus</p>}
                <p className="text-white/70 text-[13px] mt-0.5">
                  {exCount} exercise{exCount === 1 ? "" : "s"} · {estMin} minute{estMin === 1 ? "" : "s"}
                </p>
              </div>
              {done && (
                <button
                  onClick={onView}
                  className="h-[38px] pl-4 pr-3.5 rounded-xl bg-white/95 text-black text-[13px] font-semibold flex items-center gap-1 shrink-0 active:scale-[0.97] transition-transform"
                >
                  View <ChevronRight size={14} strokeWidth={2.4} />
                </button>
              )}
            </div>
            {started && (
              <div className="mt-3">
                <div className="flex justify-between text-xs text-white/70 mb-1.5">
                  <span>Progress</span>
                  <span>
                    {completedSets}/{totalSets} sets
                  </span>
                </div>
                <ProgressBar value={completedSets} max={totalSets} color={MEASURE_BLUE} trackClassName="bg-white/20" />
              </div>
            )}
            {!done && (
              <div className="flex gap-2 mt-3">
                <button
                  onClick={onStart}
                  className="flex-1 h-11 rounded-xl bg-white text-black text-[14px] font-semibold flex items-center justify-center gap-2 active:scale-[0.98] transition-transform"
                >
                  <Play size={14} fill="currentColor" />
                  {started ? "RESUME WORKOUT" : "START WORKOUT"}
                </button>
                <button
                  onClick={onView}
                  className="h-11 px-4 rounded-xl text-white text-sm font-semibold active:scale-[0.98] transition-transform"
                  style={{ backgroundColor: "rgba(255,255,255,0.14)", boxShadow: "inset 0 0 0 1px rgba(255,255,255,0.22)", backdropFilter: "blur(14px)", WebkitBackdropFilter: "blur(14px)" }}
                >
                  View
                </button>
              </div>
            )}
            {started && onDiscard && (
              <button
                onClick={() => {
                  if (confirmDiscard) {
                    onDiscard();
                    setConfirmDiscard(false);
                  } else {
                    setConfirmDiscard(true);
                  }
                }}
                className={`w-full text-center text-[11px] font-medium mt-2.5 ${confirmDiscard ? "text-white" : "text-white/60"}`}
              >
                {confirmDiscard ? "Tap again to discard these sets" : "Discard this workout"}
              </button>
            )}
          </div>
        </div>
    );
    // "bare": just the text and buttons, for a screen that already has the
    // photo behind it (Training > Today).
    if (bare) return <div className="text-white">{body}</div>;
    return (
      <div className={`${outerMargin} relative overflow-hidden rounded-[22px] bg-[#0d0d0e] text-white`} style={{ boxShadow: "0 22px 40px -24px rgba(0,0,0,0.55)" }}>
        <img src="/brand/gym-dark.jpg" alt="" className="absolute inset-0 w-full h-full object-cover" style={{ objectPosition: "50% 62%", filter: "brightness(0.85)" }} draggable={false} />
        <div className="absolute inset-0" style={{ background: "linear-gradient(180deg, rgba(0,0,0,0.25) 0%, rgba(0,0,0,0) 30%, rgba(0,0,0,0.15) 50%, rgba(0,0,0,0.8) 100%)" }} />
        {body}
      </div>
    );
  }
  return (
    <div className={`${outerMargin} ${outerRadius} p-5`} style={clientGlass(dark)}>
      <div>
        <div className="flex items-center justify-between mb-2.5">
          <span className="text-[11px] font-bold tracking-[0.14em]" style={{ color: MEASURE_BLUE }}>
            {pillLabel}
          </span>
          {completedOnDate && !started && <Check size={15} style={{ color: MEASURE_BLUE }} />}
        </div>
        <h2 className={`${primary} text-xl font-bold tracking-tight`}>{todaySession.label}</h2>
        {(todaySession.muscleGroups || []).length > 0 && <p className={`${muted70} text-[13px] mt-1`}>{todaySession.muscleGroups.join(" & ")} Focus</p>}
        <p className={`${muted30} text-[12px] mt-2.5 tracking-wide`}>
          {exCount} EXERCISE{exCount === 1 ? "" : "S"} · {estMin} MINUTE{estMin === 1 ? "" : "S"}
        </p>

        {started && (
          <div className="mt-4">
            <div className={`flex justify-between text-xs ${muted70} mb-1.5`}>
              <span>Progress</span>
              <span>
                {completedSets}/{totalSets} sets
              </span>
            </div>
            <ProgressBar value={completedSets} max={totalSets} color={MEASURE_BLUE} trackClassName={dark ? "bg-white/10" : "bg-black/8"} />
          </div>
        )}

        <div className="flex gap-2 mt-4">
          {(!completedOnDate || started) && (
            <button
              onClick={onStart}
              className={`flex-1 font-bold py-3.5 rounded-xl text-[14px] flex items-center justify-center gap-2 active:scale-[0.98] transition-transform ${
                dark ? "bg-white text-black" : "bg-black text-white"
              }`}
            >
              <Play size={15} fill="currentColor" />
              {started ? "RESUME WORKOUT" : "START WORKOUT"}
            </button>
          )}
          <button
            onClick={onView}
            className={`${primary} text-sm font-semibold px-4 rounded-xl border active:scale-[0.98] transition-transform ${
              dark ? "border-white/15 bg-white/5" : "border-black/10 bg-black/[0.03]"
            } ${completedOnDate && !started ? "flex-1 py-3.5" : ""}`}
          >
            View
          </button>
        </div>
        {/* No way to clear a stuck "Resume" state existed before this —
            exiting the live session screen (the X/Cancel button) only
            closed it, it never cleared the logged-so-far sets, so this
            card could get stuck showing "RESUME WORKOUT" with a stray set
            count indefinitely with nothing to do about it short of
            logging out. */}
        {started && onDiscard && (
          <button
            onClick={() => {
              if (confirmDiscard) {
                onDiscard();
                setConfirmDiscard(false);
              } else {
                setConfirmDiscard(true);
              }
            }}
            className={`w-full text-center text-[11px] font-medium mt-3 ${confirmDiscard ? primary : muted30}`}
          >
            {confirmDiscard ? "Tap again to discard these sets" : "Discard this workout"}
          </button>
        )}
      </div>
    </div>
  );
}

export function NutritionSummaryCard({ nutrition, targets, onLogFood, onLogWater, onGoToday, isToday = true }) {
  const dark = useClientDark();
  const logged = nutrition || DEFAULT_NUTRITION;
  const items = [
    { label: "CALORIES", value: Math.round(logged.calories), target: targets.calories, unit: "" },
    { label: "PROTEIN", value: round1(logged.protein), target: targets.protein, unit: "g" },
    { label: "CARBS", value: round1(logged.carbs), target: targets.carbs, unit: "g" },
    { label: "FAT", value: round1(logged.fat), target: targets.fat, unit: "g" },
  ];
  const border = dark ? "border-white/8" : "border-black/8";
  const primaryText = dark ? "text-white" : "text-black";
  const muted50 = dark ? "text-white/50" : "text-black/50";
  const muted70 = dark ? "text-white/70" : "text-black/70";
  const trackClass = dark ? "bg-white/8" : "bg-black/8";
  // A solid card (no glass/backdrop-filter) whose title stays the same
  // length on every day: iOS WebKit could leave a lengthened title
  // half-drawn over a backdrop-filter card (#111).
  const [cal, ...macros] = items;
  const { view: calView } = useCalorieView();
  const calStatus = calorieHeadline(calView, cal.value, cal.target);
  const outlineBtn = dark ? "border border-white/20 text-white" : "border border-black/15 text-black";
  return (
    <div
      className="mx-2.5 rounded-[20px] p-5"
      style={
        dark
          ? { backgroundColor: CLIENT_DARK_SURFACE, border: "1px solid rgba(255,255,255,0.08)" }
          : { backgroundColor: "#FFFFFF", border: "1px solid rgba(10,10,11,0.07)", boxShadow: "0 1px 2px rgba(10,10,11,0.04), 0 12px 28px -18px rgba(10,10,11,0.18)" }
      }
    >
      <div className="flex items-baseline justify-between gap-3">
        <h3 className={`text-[17px] font-semibold tracking-[-0.01em] ${primaryText}`}>Nutrition</h3>
        {isToday && <span className={`text-[13px] ${muted50}`}>Today</span>}
      </div>
      <div className={`mt-3 pt-4 border-t ${border}`}>
        <div className="flex items-baseline justify-between gap-3">
          <p className={`text-[22px] leading-none font-semibold tracking-[-0.02em] tabular-nums ${calView === "remaining" && calStatus.over ? "" : primaryText}`} style={calView === "remaining" && calStatus.over ? { color: OVER_RED } : undefined} data-testid="home-calories-figure">
            {calStatus.figure.toLocaleString()}
            <span className={`text-[13px] font-normal tracking-normal ${muted50}`}>{calView === "remaining" ? (calStatus.over ? " over · " : " left · ") : " / "}{Number(cal.target).toLocaleString()} kcal</span>
          </p>
          <p className={`text-[13px] tabular-nums shrink-0 ${calStatus.side.red ? "" : muted50}`} style={calStatus.side.red ? { color: OVER_RED } : undefined} data-testid="home-calories-side">
            <span className={`font-semibold ${calStatus.side.red ? "" : primaryText}`}>{calStatus.side.amount.toLocaleString()}</span> {calStatus.side.word}
          </p>
        </div>
        <div className="mt-3">
          <ProgressBar value={cal.value} max={cal.target} height={3} color={calStatus.color} trackClassName={trackClass} />
        </div>
        <div className="grid grid-cols-3 gap-4 mt-5">
          {macros.map((it) => (
            <div key={it.label} className="min-w-0">
              <p className={`text-xs ${muted50}`}>{it.label.charAt(0) + it.label.slice(1).toLowerCase()}</p>
              <p className={`text-[17px] font-semibold tracking-[-0.01em] tabular-nums mt-0.5 truncate ${primaryText}`}>
                {it.value}
                {it.unit}
                <span className={`text-xs font-normal ${muted50}`}> / {it.target}{it.unit}</span>
              </p>
              <div className="mt-2">
                <ProgressBar value={it.value} max={it.target} height={3} color={targetBarColor(it.value, it.target, { capped: it.label !== "PROTEIN" })} trackClassName={trackClass} />
              </div>
            </div>
          ))}
        </div>
      </div>
      <div className={`mt-5 pt-4 border-t ${border} flex items-center gap-3`}>
        <WaterCup value={logged.water} max={targets.water} size={28} dark={dark} />
        <div className="flex-1 min-w-0">
          <p className={`${muted50} text-xs`}>Water</p>
          <p className={`${muted70} text-sm tabular-nums`}>
            <span className={`font-semibold ${primaryText}`}>{logged.water}</span> / {targets.water} L
          </p>
        </div>
        {isToday && (
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              aria-label="Remove 250 ml"
              onClick={() => onLogWater(-0.25)}
              disabled={!(logged.water > 0)}
              className={`w-9 h-9 rounded-full flex items-center justify-center active:scale-90 transition-transform disabled:opacity-30 ${outlineBtn}`}
            >
              <Minus size={14} />
            </button>
            <button type="button" onClick={() => onLogWater(0.25)} className={`h-9 px-3 rounded-full text-xs font-semibold active:scale-90 transition-transform ${outlineBtn}`}>
              +250ml
            </button>
            <button
              type="button"
              onClick={() => onLogWater(0.5)}
              className={`h-9 px-3 rounded-full text-xs font-semibold active:scale-90 transition-transform ${dark ? "bg-white text-black" : "bg-black text-white"}`}
            >
              +500ml
            </button>
          </div>
        )}
      </div>
      {isToday ? (
        <button
          onClick={onLogFood}
          className={`w-full mt-4 h-12 rounded-xl text-sm font-semibold flex items-center justify-center gap-1.5 active:scale-[0.98] transition-transform ${dark ? "bg-white text-black" : "bg-black text-white"}`}
        >
          + LOG FOOD
        </button>
      ) : (
        onGoToday && (
          <button
            onClick={onGoToday}
            className={`w-full mt-4 h-12 rounded-xl text-sm font-semibold active:scale-[0.98] transition-transform ${outlineBtn}`}
          >
            LOG FOOD &amp; WATER FOR TODAY
          </button>
        )
      )}
    </div>
  );
}

function dateForOffset(offset) {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return d;
}

function DateStrip({ selectedOffset, onSelect }) {
  const dark = useClientDark();
  const offsets = useMemo(() => {
    const out = [];
    for (let i = -7; i <= 13; i++) out.push(i);
    return out;
  }, []);
  const stripRef = useRef(null);

  useEffect(() => {
    const el = stripRef.current?.querySelector('[data-offset="0"]');
    el?.scrollIntoView({ inline: "start", block: "nearest" });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="px-2.5">
      <div ref={stripRef} className={`flex gap-2 overflow-x-auto no-scrollbar pb-2 border-b ${dark ? "border-white/10" : "border-black/8"}`}>
        {offsets.map((offset) => {
          const d = dateForOffset(offset);
          const isToday = offset === 0;
          const isSelected = offset === selectedOffset;
          return (
            <button
              key={offset}
              data-offset={offset}
              onClick={() => onSelect(offset)}
              className="shrink-0 w-[calc((100%-48px)/7)] py-1 flex flex-col items-center gap-1.5"
            >
              <span
                className={`text-[11px] font-medium ${
                  isSelected ? (dark ? "text-white" : "text-black") : dark ? "text-white/40" : "text-black/40"
                }`}
              >
                {d.toLocaleDateString(undefined, { weekday: "short" })}
              </span>
              {/* Train Solo's strip (#248): the selected day ringed and lit, today in blue. */}
              <span
                data-selected={isSelected ? "true" : undefined}
                className="w-8 h-8 rounded-full flex items-center justify-center text-[15px] font-bold leading-none transition-colors"
                style={{
                  color: isToday ? MEASURE_BLUE : dark ? "#fff" : "#000",
                  border: `1.5px solid ${isSelected ? MEASURE_BLUE : "transparent"}`,
                  boxShadow: isSelected && dark ? "0 0 12px rgba(47,143,255,0.45)" : "none",
                }}
              >
                {d.getDate()}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

// Maps a coach-written habit label to a fitting icon by keyword — purely
// cosmetic (no data model change), so any habit still works, it just
// looks generic if nothing matches.
function habitIcon(label) {
  const l = label.toLowerCase();
  if (/\bstep|walk|run|jog|cardio\b/.test(l)) return Footprints;
  if (/\bprotein|steak|meat|chicken|meal\b/.test(l)) return Beef;
  if (/\bwater|hydrat|drink\b/.test(l)) return GlassWater;
  if (/\bsleep|bed|rest\b/.test(l)) return Moon;
  if (/\bstretch|mobility|yoga|recover\b/.test(l)) return Activity;
  return Sparkles;
}

function DailyHabitsCard({ habits, completedIds, onToggle, interactive = true, showToast }) {
  const dark = useClientDark();
  // Optimistic overrides, keyed by habit id, for taps whose Firestore write
  // hasn't confirmed yet — without this the checkbox only ever changes once
  // the realtime listener echoes the write back, so a slow connection (or a
  // write that silently failed) looked exactly like the tap doing nothing
  // at all. Cleared once the real completedIds reflects the write (success)
  // or the write throws (failure — reverts to whatever it was before).
  const [pending, setPending] = useState({});
  if (habits.length === 0) return null;
  const isDone = (h) => (h.id in pending ? pending[h.id] : completedIds.includes(h.id));
  const doneCount = habits.filter((h) => isDone(h)).length;

  async function handleToggle(h) {
    setPending((p) => ({ ...p, [h.id]: !isDone(h) }));
    try {
      await onToggle(h.id);
    } catch {
      // Reverts below either way; the caller is responsible for surfacing
      // a toast if it wants one.
    } finally {
      setPending((p) => {
        const { [h.id]: _dropped, ...rest } = p;
        return rest;
      });
    }
  }

  // The mock-up's Nutrition card build (#279): one glass card, icon +
  // title with the count on the right, a rule, then the habits.
  const L = clientLook(dark);
  return (
    <div className="mx-2.5 rounded-[22px] px-4 pt-3 pb-1.5" style={{ ...L.card, color: L.ink }} data-testid="home-daily-execution">
      <div className="flex items-center justify-between gap-3 pb-2 border-b" style={{ borderColor: L.line }}>
        <span className="flex items-center gap-2.5 text-[13px] font-semibold">
          <ListChecks size={17} /> Daily Execution
        </span>
        <span className="text-[11px] tabular-nums shrink-0" style={{ color: L.muted }}>
          <span className="font-semibold" style={{ color: L.ink }}>{doneCount}</span> / {habits.length}
        </span>
      </div>
      <div className="flex gap-1 mt-2.5">
        {habits.map((h) => (
          <span key={h.id} className="flex-1 h-[4px] rounded-full transition-colors" style={{ backgroundColor: isDone(h) ? L.ink : L.track }} />
        ))}
      </div>
      <div className="mt-2">
        {habits.map((h, i) => {
          const done = isDone(h);
          const Icon = habitIcon(h.label);
          return (
            <button
              type="button"
              key={h.id}
              onClick={() => (interactive ? handleToggle(h) : showToast?.("Jump to today to update habits"))}
              className={`w-full flex items-center gap-3 min-h-[44px] py-1.5 text-left ${i > 0 ? "border-t" : ""} ${interactive ? "active:opacity-70" : "opacity-60"} transition-opacity duration-150`}
              style={{ borderColor: L.line }}
            >
              <span className="w-7 h-7 rounded-full flex items-center justify-center shrink-0" style={{ backgroundColor: dark ? "rgba(255,255,255,0.06)" : "rgba(10,10,11,0.04)" }}>
                <Icon size={14} strokeWidth={1.8} />
              </span>
              <span className={`text-[12.5px] font-medium leading-snug flex-1 transition-colors ${done ? "line-through" : ""}`} style={{ color: done ? L.faint : L.ink }}>
                {h.label}
              </span>
              <span
                className={`w-[20px] h-[20px] rounded-full flex items-center justify-center shrink-0 transition-all duration-200 ${done ? "scale-100" : "scale-95"}`}
                style={done ? { backgroundColor: L.ink, color: L.onInk } : { border: `1.5px solid ${L.faint}` }}
              >
                {done && <Check size={13} strokeWidth={3.5} />}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function ActiveChallengesCard({ challenges, userId }) {
  const dark = useClientDark();
  const todayKey = localDateKey();
  const active = challenges.filter((c) => challengeStatus(c, todayKey) === "active");
  if (active.length === 0) return null;

  return (
    <div className="px-2.5 space-y-2.5">
      {active.map((c) => {
        const snapshot = c.leaderboardSnapshot || [];
        const mine = snapshot.find((r) => r.clientId === userId);
        return (
          <div
            key={c.id}
            className={`rounded-2xl p-4 border ${dark ? "border-white/8" : "border-black/8"}`}
            style={clientGlass(dark)}
          >
            <div className="flex items-center gap-3">
              <div className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 ${dark ? "bg-white/8" : "bg-black/8"}`}>
                <Trophy size={17} className={dark ? "text-white" : "text-black"} />
              </div>
              <div className="flex-1 min-w-0">
                <p className={`font-semibold text-sm truncate ${dark ? "text-white" : "text-black"}`}>{c.name}</p>
                {mine ? (
                  <p className={`text-xs mt-0.5 ${dark ? "text-white/45" : "text-black/45"}`}>
                    You're rank #{mine.rank} of {snapshot.length} · {mine.value}
                  </p>
                ) : (
                  <p className={`text-xs mt-0.5 ${dark ? "text-white/30" : "text-black/30"}`}>Leaderboard updates when your coach checks in</p>
                )}
              </div>
              {mine && mine.rank <= 3 && (
                <span className="text-lg shrink-0">{mine.rank === 1 ? "🥇" : mine.rank === 2 ? "🥈" : "🥉"}</span>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}

// The client-facing half of the coach's Groups tab — a client only ever
// sees the groups they're actually a member of (same shape/placement as
// ActiveChallengesCard above: a simple vertical stack, rendered nowhere at
// all if there's nothing to show). Creating a group, naming it, and
// managing membership stays a coach-only action; a client just reads and
// chats.
function ClientGroupsCard({ groups, onOpen }) {
  const dark = useClientDark();
  if (groups.length === 0) return null;

  return (
    <div className="px-2.5 space-y-2.5">
      {groups.map((g) => {
        const memberCount = (g.memberIds || []).length;
        return (
          <button
            key={g.id}
            onClick={() => onOpen(g.id)}
            className={`w-full flex items-center gap-3 rounded-2xl p-4 border text-left ${dark ? "border-white/8" : "border-black/8"}`}
            style={clientGlass(dark)}
          >
            <div className="w-10 h-10 rounded-full flex items-center justify-center shrink-0" style={{ backgroundColor: "rgba(47,143,255,0.15)" }}>
              <Users2 size={17} style={{ color: MEASURE_BLUE }} />
            </div>
            <div className="flex-1 min-w-0">
              <p className={`font-semibold text-sm truncate ${dark ? "text-white" : "text-black"}`}>{g.name}</p>
              <p className={`text-xs mt-0.5 ${dark ? "text-white/45" : "text-black/45"}`}>
                {memberCount} member{memberCount === 1 ? "" : "s"}
              </p>
            </div>
            <ChevronRight size={16} className={dark ? "text-white/30" : "text-black/30"} />
          </button>
        );
      })}
    </div>
  );
}

// Bolds "@everyone" and "@CoachFirstName" tokens that actually match a
// real candidate — a client can't read other clients' names (no `users`
// access outside their own doc), so unlike the coach's own view, this
// can't recognize a mention of a fellow member by name, only "everyone"
// and the coach. A plain "@" that doesn't match stays plain text.
function GroupMessageText({ text, candidates }) {
  const tokens = text.split(/(\s+)/);
  return (
    <p className="whitespace-pre-line">
      {tokens.map((tok, i) => {
        if (!tok.startsWith("@")) return <React.Fragment key={i}>{tok}</React.Fragment>;
        const word = tok.slice(1).replace(/[.,!?;:]+$/, "");
        const isMention = candidates.some((c) => c.toLowerCase() === word.toLowerCase());
        if (!isMention) return <React.Fragment key={i}>{tok}</React.Fragment>;
        return (
          <span key={i} className="font-bold" style={{ color: MEASURE_BLUE }}>
            {tok}
          </span>
        );
      })}
    </p>
  );
}

// The actual group chat — deliberately as close to the existing 1:1
// MessagesSheet as possible (same BottomSheet wrapper, same bubble/sticky-
// composer structure) rather than a new pattern, since the only real
// difference is more than one possible sender.
function GroupChatSheet({ open, group, messages, currentUserId, coachName, onClose, onSend }) {
  const dark = useClientDark();
  const [input, setInput] = useState("");
  const endRef = useRef(null);
  const mentionCandidates = useMemo(() => ["everyone", ...(coachName ? [coachName.split(" ")[0]] : [])], [coachName]);

  useEffect(() => {
    if (open) setTimeout(() => endRef.current?.scrollIntoView({ block: "end" }), 50);
  }, [open, messages.length]);

  function send() {
    if (!input.trim()) return;
    onSend(input);
    setInput("");
  }

  // If the group is deleted (or the client is removed from it) while this
  // sheet is open, `group` goes undefined on the next snapshot and the
  // early return below used to unmount the whole sheet — including
  // BottomSheet's own backdrop/close button — with nothing left to tap to
  // dismiss it, and the parent's openGroupId never got reset. Closing it
  // ourselves here keeps that in sync instead of leaving a dangling open id.
  useEffect(() => {
    if (open && !group) onClose();
  }, [open, group, onClose]);

  if (!group) return null;

  return (
    <BottomSheet dark={dark} open={open} onClose={onClose} title={group.name}>
      <div className="flex flex-col" style={{ minHeight: "50vh" }}>
        <div className="flex-1 overflow-y-auto space-y-2.5 pb-3">
          {messages.length === 0 && (
            <p className={`text-sm text-center py-10 ${dark ? "text-white/40" : "text-black/40"}`}>No messages yet — say hello to the group.</p>
          )}
          {messages.map((m) => {
            const mine = m.from === "client" && m.fromClientId === currentUserId;
            const senderName = m.from === "coach" ? coachName || "Coach" : m.fromName || "Member";
            return (
              <div key={m.id} className={`flex ${mine ? "justify-end" : "justify-start"}`}>
                <div className="max-w-[80%]">
                  {!mine && <p className={`text-[11px] font-medium mb-0.5 px-1 ${dark ? "text-white/40" : "text-black/40"}`}>{senderName}</p>}
                  <div
                    className={`rounded-2xl px-4 py-2.5 text-sm ${
                      mine ? (dark ? "bg-white text-black" : "bg-black text-white") : dark ? "bg-white/8 text-white/85" : "bg-black/8 text-black/85"
                    }`}
                  >
                    <GroupMessageText text={m.text} candidates={mentionCandidates} />
                    <p className={`text-[10px] mt-1 ${mine ? (dark ? "text-black/40" : "text-white/40") : dark ? "text-white/30" : "text-black/30"}`}>
                      {new Date(m.date).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}
                    </p>
                  </div>
                </div>
              </div>
            );
          })}
          <div ref={endRef} />
        </div>
        <div className="flex items-end gap-2 pt-2 sticky bottom-0" style={{ backgroundColor: dark ? CLIENT_DARK_SURFACE_2 : SURFACE_RAISED }}>
          <MessageComposerInput
            value={input}
            onChange={setInput}
            onSend={send}
            placeholder="Message the group..."
            className={
              dark
                ? "flex-1 min-w-0 bg-white/8 rounded-[22px] px-4 py-3 text-sm text-white outline-none placeholder:text-white"
                : "flex-1 min-w-0 bg-black/8 rounded-[22px] px-4 py-3 text-sm text-black outline-none placeholder:text-black"
            }
          />
          <button
            onClick={send}
            disabled={!input.trim()}
            className="w-11 h-11 rounded-full flex items-center justify-center shrink-0 disabled:opacity-40"
            style={{ backgroundColor: dark ? "#fff" : "#000" }}
          >
            <Send size={16} className={dark ? "text-black" : "text-white"} />
          </button>
        </div>
      </div>
    </BottomSheet>
  );
}

// Surfaces the push-notifications opt-in proactively on Home instead of
// leaving it buried in Profile settings — dismissed once enabled, or once
// the client explicitly closes it (both remembered per-device). Enabling
// still has to go through a real tap (browser permission APIs require a
// user gesture), so "automatic" here means "put in front of them," not a
// silent background enable, which no browser allows anyway.
// Floating button to message the coach — draggable (so it never permanently
// blocks something underneath) and dismissible (a small X, remembered per
// device). Uses raw pointer events rather than a plain onClick: a plain
// click near scrollable content can get silently cancelled by the browser
// in favor of a scroll gesture on mobile if the finger drifts even a
// couple of pixels, which is exactly what made this feel "unclickable" —
// tracking the gesture ourselves (and marking it touch-none) avoids that.
const CHAT_BUBBLE_SIZE = 56;
function CoachChatBubble({ coachUser, unreadCount, onOpen }) {
  const [hidden, setHidden] = useState(() => localStorage.getItem("chatBubbleHidden") === "1");

  if (hidden) return null;

  function dismiss(e) {
    e.stopPropagation();
    localStorage.setItem("chatBubbleHidden", "1");
    setHidden(true);
  }

  return (
    <div
      className="fixed z-[55] right-4"
      style={{ bottom: "calc(88px + env(safe-area-inset-bottom, 0px))", width: CHAT_BUBBLE_SIZE, height: CHAT_BUBBLE_SIZE, transform: "translateZ(0)" }}
    >
      <button onClick={onOpen} className="w-14 h-14 rounded-full shadow-lg" aria-label={`Message ${coachUser.name}`}>
        <div className="w-full h-full rounded-full overflow-hidden ring-2 ring-white bg-black pointer-events-none">
          {coachUser.avatarUrl ? (
            <img src={coachUser.avatarUrl} alt={coachUser.name} className="w-full h-full object-cover" />
          ) : (
            <img src="/brand/mark-white.png" alt={coachUser.name} className="w-full h-full object-contain p-3" />
          )}
        </div>
        {unreadCount > 0 && (
          <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full bg-red-500 text-white text-[9px] font-bold flex items-center justify-center ring-2 ring-white pointer-events-none">
            {unreadCount}
          </span>
        )}
      </button>
      <button
        onClick={dismiss}
        aria-label="Hide chat button"
        className="absolute -top-1 -left-1 w-4 h-4 rounded-full bg-black/60 text-white flex items-center justify-center ring-2 ring-white"
      >
        <X size={9} strokeWidth={3} />
      </button>
    </div>
  );
}

export function NotificationsPromptCard({ userId, showToast }) {
  const dark = useClientDark();
  const [supported, setSupported] = useState(false);
  // Namespaced per userId (same pattern as lastTabKey/activeSessionKey
  // below) — these used to be bare global keys, so on a shared device a
  // second client signing in after the first had enabled push saw this
  // card as already dismissed/enabled based on the FIRST client's choice,
  // with no way to tell the UI was lying about their own actual state.
  const [dismissed, setDismissed] = useState(() => localStorage.getItem(`pushPromptDismissed_${userId}`) === "1");
  const [enabled, setEnabled] = useState(() => !!localStorage.getItem(`pushToken_${userId}`));
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    // pushSupported() checks the browser Push API, which WKWebView never
    // has — it would resolve false here on every native install, hiding
    // this nudge entirely even for a client who hasn't granted the OS
    // permission yet. Native supports push too, just through a different
    // (OS-level) channel, so it counts as "supported" on its own terms.
    if (isNativeApp) {
      setSupported(true);
      return;
    }
    pushSupported().then(setSupported);
  }, []);

  if (!supported || dismissed || enabled) return null;

  function dismiss() {
    localStorage.setItem(`pushPromptDismissed_${userId}`, "1");
    setDismissed(true);
  }

  async function enable() {
    if (isNativeApp) {
      // Same reasoning as PushNotificationsSheet's toggle: native grants
      // this once via a one-time OS prompt, with no in-app re-prompt, so
      // enablePush()'s browser-only path can never succeed here.
      window.location.href = "app-settings:";
      return;
    }
    setBusy(true);
    try {
      const token = await enablePush(userId);
      localStorage.setItem(`pushToken_${userId}`, token);
      setEnabled(true);
      showToast?.("Notifications turned on");
    } catch (err) {
      showToast?.(err.message, true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-2.5 flex items-center gap-3 rounded-[18px] px-4 py-2.5" style={clientLook(dark).card}>
      <BellRing size={15} className={`shrink-0 ${dark ? "text-white" : "text-black"}`} />
      <p className={`flex-1 text-[11px] font-medium ${dark ? "text-white/65" : "text-black/65"}`}>
        Turn on notifications so you never miss a message from your coach
      </p>
      <button
        onClick={enable}
        disabled={busy}
        className={`text-[11px] font-semibold h-7 px-2.5 rounded-full shrink-0 disabled:opacity-50 ${dark ? "bg-white text-black" : "bg-black text-white"}`}
      >
        {busy ? "…" : "Enable"}
      </button>
      <button
        onClick={dismiss}
        aria-label="Dismiss"
        className={`shrink-0 ${dark ? "text-white/25 hover:text-white/50" : "text-black/25 hover:text-black/50"}`}
      >
        <X size={16} />
      </button>
    </div>
  );
}

// Cardio logged for the day being viewed on Home — a client's cardio
// sessions (entries: [], cardio: {...}) previously only ever surfaced
// buried in the Workouts tab's history list.
// A logged cardio session on Home — swipe left to remove one logged by
// mistake (same swipe-to-delete as Nutrition's food entries; the row snaps
// back if the delete fails), tap to edit it.
export function CardioLogCard({ logs, onDelete, onUpdate }) {
  const dark = useClientDark();
  const [editing, setEditing] = useState(null);
  // A swipe ends in a click too — only a tap (finger barely moved) edits.
  const downXRef = useRef(null);
  if (!logs || logs.length === 0) return null;
  return (
    <div className="mx-2.5 px-1">
      {logs.map((log) => (
        <SwipeableRow key={log.id} rounded="rounded-none" onDelete={() => onDelete?.(log)}>
        <div
          role={onUpdate ? "button" : undefined}
          aria-label={onUpdate ? `Edit ${log.cardio.activityLabel}` : undefined}
          onPointerDownCapture={(e) => (downXRef.current = e.clientX)}
          onClick={(e) => {
            if (!onUpdate) return;
            if (downXRef.current != null && Math.abs(e.clientX - downXRef.current) > 8) return;
            setEditing(log);
          }}
          className={`flex items-center gap-3.5 py-3 border-b ${onUpdate ? "cursor-pointer" : ""} ${dark ? "border-white/10" : "border-black/8"}`}
          style={{ backgroundColor: dark ? CLIENT_DARK_BG : "#FFFFFF" }}
        >
          <div className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${dark ? "bg-white/[0.06]" : "bg-black/[0.04]"}`}>
            <Footprints size={18} style={{ color: MEASURE_BLUE }} />
          </div>
          <div className="flex-1 min-w-0">
            <p className={`text-[15px] font-semibold truncate ${dark ? "text-white" : "text-black"}`}>{log.cardio.activityLabel}</p>
            <p className={`text-[13px] mt-0.5 ${dark ? "text-white/55" : "text-black/55"}`}>
              {[
                log.cardio.durationMin ? `${log.cardio.durationMin} min` : null,
                log.cardio.distanceKm ? `${log.cardio.distanceKm} km` : null,
                log.cardio.caloriesBurned ? `${log.cardio.caloriesBurned} kcal` : null,
              ]
                .filter(Boolean)
                .join(" · ")}
            </p>
          </div>
          {onUpdate && <Edit3 size={15} className={`shrink-0 mr-1 ${dark ? "text-white/35" : "text-black/35"}`} />}
        </div>
        </SwipeableRow>
      ))}
      {(onDelete || onUpdate) && (
        <p className={`text-[11.5px] mt-2.5 ${dark ? "text-white/35" : "text-black/35"}`}>
          {onUpdate && onDelete ? "Tap a session to edit it · swipe left to remove it" : onUpdate ? "Tap a session to edit it" : "Swipe left on a session to remove it"}
        </p>
      )}
      {onUpdate && (
        <LogCardioSheet
          open={!!editing}
          initial={editing?.cardio}
          onClose={() => setEditing(null)}
          onSave={(cardio) => {
            const log = editing;
            setEditing(null);
            onUpdate(log, cardio);
          }}
        />
      )}
    </div>
  );
}

export function HomeScreen({
  user,
  workoutInProgress = false,
  runningSession = null,
  onDeleteCardio,
  onUpdateCardio,
  todaySession,
  activeLog,
  onStartWorkout,
  onDiscardWorkout,
  onViewWorkout,
  dayNutrition,
  targets,
  onLogFood,
  onLogWater,
  showToast,
  habits,
  completedHabitIds,
  onToggleHabit,
  onAvatarClick,
  dayOffset,
  onSelectDay,
  daySession,
  isToday,
  completedOnDate,
  dayHabitCompletedIds,
  exercisesById,
  bodyStatsDueToday,
  onLogWeight,
  notifCount,
  onOpenNotifications,
  challenges,
  userId,
  cardioLogs,
  onLogCardio,
  dbReady,
  groups,
  onOpenGroup,
  feedbackReady = null,
  onWatchFeedback,
  reviewData = null,
  onCheckIn,
  weekDot = () => null,
  phaseLabel = "",
  streak = null,
  focus = null,
  onOpenTab = () => {},
  onLogNutrition = null,
}) {
  const dark = useClientDark();
  const { view: calView } = useCalorieView();
  // #218: a past day on Home offers the same "Log a cardio session" as today's Training tab.
  const [cardioOpen, setCardioOpen] = useState(false);
  // #248 (owner): Home reads like Train Solo's My Training: centred logo,
  // a smaller greeting, the weekly review first, the week strip and the
  // day, the session, the body stats check-in, then nutrition.
  const [reviewOpen, setReviewOpen] = useState(false);
  // Mondays only (#249, owner), once there's a session to review.
  const hasReview = new Date().getDay() === 1 && (reviewData?.workoutLogs || []).length > 0;
  const selectedDate = dateForOffset(dayOffset);
  const dayHeading = `${isToday ? "Today" : dayOffset === 1 ? "Tomorrow" : dayOffset === -1 ? "Yesterday" : selectedDate.toLocaleDateString("en-AU", { weekday: "long" })}, ${ordinalDay(selectedDate.getDate())} ${selectedDate.toLocaleDateString("en-AU", { month: "long" })}`;
  const line = dark ? "rgba(255,255,255,0.1)" : "rgba(0,0,0,0.08)";
  return (
    <div className="pb-28 space-y-4">
      {/* #279 (owner's mock-up): the top bar, then the greeting and the day streak. */}
      <div data-testid="home-top">
        <TabHeader label="Home" dark={dark} />
      </div>
      <HomeGreeting dark={dark} greeting={greetingFor(new Date().getHours())} firstName={(user?.name || "").split(" ")[0]} streak={streak} onStreak={() => onOpenTab("progress")} />
      {hasReview && (
        <div className="px-2.5">
          <button
            type="button"
            onClick={() => setReviewOpen(true)}
            className="w-full flex items-center justify-between gap-3 py-2 border-y text-left"
            style={{ borderColor: line }}
            data-testid="home-weekly-review"
          >
            <span>
              <span className={`block text-[13px] font-semibold ${dark ? "text-white" : "text-black"}`}>Your weekly review</span>
              <span className={`block text-[11px] mt-0.5 ${dark ? "text-white/50" : "text-black/50"}`}>Your week, your progress and next week's focus</span>
            </span>
            <ChevronRight size={16} className={dark ? "text-white/30 shrink-0" : "text-black/30 shrink-0"} />
          </button>
          {reviewOpen && (
            <React.Suspense fallback={null}>
              <WeeklyReviewsSection uid={userId} data={reviewData} dark={dark} hideList openLatest onClosed={() => setReviewOpen(false)} onCheckIn={onCheckIn} />
            </React.Suspense>
          )}
        </div>
      )}
      <HomeWeekStrip dark={dark} dayOffset={dayOffset} onSelect={onSelectDay} heading={dayHeading} dotFor={weekDot} dateForOffset={dateForOffset} localDateKey={localDateKey} />
      {isToday && feedbackReady && (
        <button
          type="button"
          onClick={onWatchFeedback}
          data-testid="home-feedback-ready"
          className={`mx-2.5 w-[calc(100%-1.25rem)] flex items-center gap-3 rounded-2xl px-4 py-3 border text-left ${dark ? "border-white/8" : "border-black/8"}`}
          style={clientGlass(dark)}
        >
          <Play size={17} className="shrink-0" style={{ color: MEASURE_BLUE }} fill={MEASURE_BLUE} />
          <p className={`flex-1 text-[13px] font-medium ${dark ? "text-white/65" : "text-black/65"}`}>Your weekly feedback is ready</p>
          <span className="text-white text-xs font-bold px-3 py-2 rounded-lg shrink-0" style={{ backgroundColor: MEASURE_BLUE }}>
            WATCH
          </span>
        </button>
      )}
      {(() => {
        // #276: today's card is the workout in progress, whichever day it was for.
        const session = isToday && workoutInProgress && runningSession ? runningSession : daySession;
        const done = completedOnDate && !(isToday && workoutInProgress);
        const started = isToday && !!activeLog && !done;
        return (
          <HomeWorkoutCard
            session={session}
            exercises={session ? countExercises(session.exercises) : 0}
            minutes={session ? estimateWorkoutMinutes(session.exercises || []) : 0}
            label={done ? "Completed" : session === runningSession && runningSession?.date !== daySession?.date ? "Workout in progress" : isToday ? (session?.wod ? "Workout of the day" : "Today's workout") : dayOffset < 0 ? "Past workout" : "Upcoming workout"}
            started={started}
            done={done}
            canStart={isToday && !done}
            isPastDate={dayOffset < 0}
            onStart={onStartWorkout}
            onView={onViewWorkout}
            // #282 (owner): View Plan opens the program (Training → Your Program), not the workout.
            onViewPlan={() => onOpenTab("workouts")}
            onDiscard={onDiscardWorkout}
            dbReady={dbReady}
            dark={dark}
          />
        );
      })()}
      {isToday && bodyStatsDueToday && (
        // Train Solo's day-plan row (#248): the check-in right under the session.
        <div className="px-2.5">
          <button
            type="button"
            onClick={onLogWeight}
            className="w-full flex items-center gap-3 rounded-2xl px-4 py-3.5 text-left"
            style={clientGlass(dark)}
            data-testid="home-body-stats"
          >
            <Scale size={17} className="shrink-0" style={{ color: MEASURE_BLUE }} />
            <span className="min-w-0 flex-1">
              <span className={`block text-sm font-semibold ${dark ? "text-white" : "text-black"}`}>Body Stats Check-in</span>
              <span className={`block text-xs mt-0.5 ${dark ? "text-white/50" : "text-black/50"}`}>Log your weight and body stats.</span>
            </span>
            <ChevronRight size={16} className={dark ? "text-white/30 shrink-0" : "text-black/30 shrink-0"} />
          </button>
        </div>
      )}
      <HomeNutritionCard
        dark={dark}
        nutrition={dayNutrition || DEFAULT_NUTRITION}
        targets={targets}
        dayLabel={isToday ? "Today" : selectedDate.toLocaleDateString("en-AU", { weekday: "short", day: "numeric", month: "short" })}
        isToday={isToday}
        onOpenNutrition={onLogFood}
        onLogWater={onLogWater}
        overColor={OVER_RED}
        calView={calView}
      />
      <HomeQuickTiles
        dark={dark}
        onLogWorkout={() => onOpenTab("workouts")}
        onLogNutrition={onLogNutrition || onLogFood}
        onProgress={() => onOpenTab("progress")}
        onLogCardio={() => setCardioOpen(true)}
      />
      {/* #284 (owner): the week's focus shows on every day. */}
      {<HomeFocusBanner dark={dark} focus={focus} onOpen={() => onOpenTab(focus?.kind === "protein" ? "nutrition" : "workouts")} />}
      {isToday && <NotificationsPromptCard userId={userId} showToast={showToast} />}
      <CardioLogCard logs={cardioLogs} onDelete={onDeleteCardio} onUpdate={onUpdateCardio} />
      {/* #279/#284: the "Log Cardio" tile opens the sheet on every day (it
          replaced #218's past-day "Log a cardio session" row). */}
      {onLogCardio && (
          <LogCardioSheet
            open={cardioOpen}
            onClose={() => setCardioOpen(false)}
            onSave={(cardio) => {
              onLogCardio(cardio);
              setCardioOpen(false);
            }}
          />
      )}
      <DailyHabitsCard
        habits={habits}
        completedIds={isToday ? completedHabitIds : dayHabitCompletedIds}
        onToggle={onToggleHabit}
        interactive={isToday}
        showToast={showToast}
      />
      <ClientGroupsCard groups={groups} onOpen={onOpenGroup} />
      <ActiveChallengesCard challenges={challenges} userId={userId} />
    </div>
  );
}

// Train Solo's week strip (#256, owner: "exactly the same"), copied from
// SoloMyTrainingScreen's WeekStrip: the day heading with Today and the
// week arrows, then one glass box Monday to Sunday, the weekday letter,
// the chosen day ringed, a lit blue dot under a training day (a tick
// once it's done). The client app's own day offsets drive it.
const WEEK_GLASS = {
  dark: { bg: "rgba(28,28,30,0.55)", border: "rgba(255,255,255,0.1)", text: "#FFFFFF", faint: "rgba(255,255,255,0.35)" },
  light: { bg: "rgba(255,255,255,0.62)", border: "rgba(20,19,15,0.08)", text: "#14130F", faint: "rgba(20,19,15,0.35)" },
};
function ClientWeekStrip({ dayOffset, onSelect, heading, dotFor, dark }) {
  const t = WEEK_GLASS[dark ? "dark" : "light"];
  const glass = { backgroundColor: t.bg, border: `1px solid ${t.border}`, backdropFilter: "blur(18px)", WebkitBackdropFilter: "blur(18px)" };
  const selected = dateForOffset(dayOffset);
  const mondayOffset = dayOffset - ((selected.getDay() + 6) % 7);
  const offsets = Array.from({ length: 7 }, (_, i) => mondayOffset + i);
  const showToday = dayOffset !== 0;
  return (
    <div className="px-2.5" style={{ color: t.text }} data-testid="client-week-strip">
      <div className="flex items-center justify-between mb-1.5">
        <p className="text-[13px] font-semibold leading-tight" data-testid="home-day-heading">{heading}</p>
        <div className="flex items-center gap-1">
          {showToday && (
            <button type="button" onClick={() => onSelect(0)} className="text-[11px] font-semibold px-2.5 h-6 rounded-full" style={{ ...glass, color: MEASURE_BLUE }}>
              Today
            </button>
          )}
          <button type="button" aria-label="Previous week" onClick={() => onSelect(dayOffset - 7)} className="w-6 h-6 rounded-full flex items-center justify-center" style={glass}>
            <ChevronLeft size={12} />
          </button>
          <button type="button" aria-label="Next week" onClick={() => onSelect(dayOffset + 7)} className="w-6 h-6 rounded-full flex items-center justify-center" style={glass}>
            <ChevronRight size={12} />
          </button>
        </div>
      </div>
      <div className="rounded-2xl grid grid-cols-7 p-1.5" style={glass}>
        {offsets.map((offset) => {
          const d = dateForOffset(offset);
          const key = localDateKey(d);
          const dot = dotFor(key);
          const isSel = offset === dayOffset;
          const isToday = offset === 0;
          return (
            <button
              key={key}
              type="button"
              onClick={() => onSelect(offset)}
              aria-label={d.toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" })}
              aria-pressed={isSel}
              className="flex flex-col items-center py-1.5 rounded-xl"
            >
              <span className="text-[10px] font-bold uppercase" style={{ color: isToday ? MEASURE_BLUE : t.faint }}>
                {d.toLocaleDateString(undefined, { weekday: "narrow" })}
              </span>
              <span
                className="w-8 h-8 mt-0.5 rounded-full flex items-center justify-center text-[16px] font-extrabold tabular-nums"
                style={{
                  color: isToday && !isSel ? MEASURE_BLUE : t.text,
                  border: `1.5px solid ${isSel ? t.text : "transparent"}`,
                  boxShadow: isSel && dark ? "0 0 12px rgba(255,255,255,0.4)" : "none",
                }}
              >
                {d.getDate()}
              </span>
              <span className="h-3 mt-0.5 flex items-center" data-dot={dot || undefined}>
                {dot === "done" ? (
                  <CheckCircle2 size={10} color={MEASURE_BLUE} />
                ) : dot === "planned" ? (
                  <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: MEASURE_BLUE, boxShadow: `0 0 6px ${MEASURE_BLUE}` }} />
                ) : null}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

// Train Solo's session card (#256), copied from SoloMyTrainingScreen's
// SessionHero: the gym photo, the program/week in blue capitals, the
// session name large in capitals, the exercise count, and the lit ring
// Start. Same taps as the old card: Start / Resume, View when done or on
// another day.
function ClientSessionHero({ session, subtitle, activeLog, onStart, onDiscard, onView, isToday, completedOnDate, isPastDate, dbReady, dark }) {
  const t = WEEK_GLASS[dark ? "dark" : "light"];
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  if (!session) {
    return (
      <div className="mx-2.5 rounded-3xl px-5 py-8 text-center" style={{ backgroundColor: t.bg, border: `1px solid ${t.border}`, color: t.text }}>
        <p className="text-lg font-extrabold">{dbReady ? "Rest day" : "Loading your schedule…"}</p>
        {dbReady && <p className="text-sm mt-1" style={{ color: t.faint }}>Nothing scheduled — recover and come back fresh.</p>}
      </div>
    );
  }
  const light = !dark;
  const ink = light ? "#0A0A0B" : "#FFFFFF";
  const exercises = countExercises(session.exercises);
  const started = isToday && !!activeLog && !completedOnDate;
  const done = completedOnDate && !started;
  const canStart = isToday && !done;
  const onTap = canStart ? onStart : onView;
  return (
    <div className="mx-2.5">
      <button
        type="button"
        onClick={onTap}
        className="relative w-full overflow-hidden rounded-[26px] text-left"
        style={{ minHeight: 236, border: `1px solid ${done ? t.border : "rgba(47,143,255,0.45)"}`, color: ink }}
        data-testid="client-session-hero"
      >
        <img
          src="/brand/gym-dark.jpg"
          alt=""
          aria-hidden="true"
          className="absolute inset-0 w-full h-full object-cover"
          style={{ filter: light ? "grayscale(1) brightness(1.35) contrast(0.9)" : "grayscale(1) brightness(0.6) contrast(1.1)", opacity: light ? 0.55 : 1 }}
        />
        <span
          aria-hidden="true"
          className="absolute inset-0"
          style={{ background: light ? "linear-gradient(180deg, rgba(255,255,255,0.2) 0%, rgba(255,255,255,0.92) 78%)" : "linear-gradient(180deg, rgba(5,5,6,0.15) 0%, rgba(5,5,6,0.92) 78%)" }}
        />
        <span className="relative flex items-end justify-between gap-3 p-4 pt-24">
          <span className="min-w-0">
            {subtitle && (
              <span className="block text-[10px] font-bold uppercase tracking-[0.16em]" style={{ color: MEASURE_BLUE }}>
                {subtitle}
              </span>
            )}
            <span className="block text-[26px] font-extrabold uppercase leading-none mt-1.5 truncate">{session.label}</span>
            <span className="block text-[11px] font-bold uppercase tracking-[0.12em] mt-2" style={{ color: light ? "rgba(10,10,11,0.55)" : "rgba(255,255,255,0.6)" }}>
              {exercises > 0 ? `${exercises} exercise${exercises === 1 ? "" : "s"}` : ""}
            </span>
          </span>
          {done ? (
            <span className="flex items-center gap-1 text-xs font-bold uppercase tracking-[0.1em] shrink-0" style={{ color: MEASURE_BLUE }}>
              <CheckCircle2 size={15} /> Done
              <ChevronRight size={14} />
            </span>
          ) : canStart ? (
            <span className="relative w-[74px] h-[74px] shrink-0 flex flex-col items-center justify-center" style={{ filter: light ? "none" : "drop-shadow(0 0 10px rgba(255,255,255,0.5))" }}>
              <svg aria-hidden="true" viewBox="0 0 86 86" className="absolute inset-0 w-full h-full" style={{ color: ink }}>
                <circle cx="43" cy="43" r="38" fill="none" stroke="currentColor" strokeOpacity=".25" strokeWidth="1" />
                <path d="M43 5 A38 38 0 0 1 81 43" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
                <path d="M43 81 A38 38 0 0 1 5 43" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
                <circle cx="43" cy="43" r="30" fill="none" stroke="currentColor" strokeOpacity=".5" strokeWidth="1" strokeDasharray="2 5" />
              </svg>
              <Play size={14} fill="currentColor" />
              <span className="text-[8px] font-bold uppercase tracking-[0.14em] mt-1">{started ? "Resume" : "Start"}</span>
            </span>
          ) : (
            <span className="flex items-center gap-1 text-[11px] font-bold uppercase tracking-[0.12em] shrink-0" style={{ color: isPastDate ? t.faint : MEASURE_BLUE }}>
              {isPastDate ? "Missed" : "View"} <ChevronRight size={14} />
            </span>
          )}
        </span>
      </button>
      {started && onDiscard && (
        <button
          type="button"
          onClick={() => {
            if (confirmDiscard) {
              onDiscard();
              setConfirmDiscard(false);
            } else setConfirmDiscard(true);
          }}
          className="w-full text-center text-[11px] font-medium mt-2"
          style={{ color: t.faint }}
        >
          {confirmDiscard ? "Tap again to discard these sets" : "Discard this workout"}
        </button>
      )}
    </div>
  );
}

function ordinalDay(n) {
  const s = ["th", "st", "nd", "rd"];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}

/* ============================================================================
   WORKOUT PREVIEW + SESSION FLOW
============================================================================ */

function calGridDateKey(d) {
  return d.toISOString().slice(0, 10);
}

// A 6-week grid (Mon-first) covering the given UTC month, including the
// padding days from the previous/next month needed to fill whole weeks.
function buildCalGrid(year, month) {
  const first = new Date(Date.UTC(year, month, 1));
  const startOffset = (first.getUTCDay() + 6) % 7;
  const start = new Date(Date.UTC(year, month, 1 - startOffset));
  const weeks = [];
  let cursor = start;
  for (let w = 0; w < 6; w++) {
    const week = [];
    for (let d = 0; d < 7; d++) {
      week.push(cursor);
      cursor = new Date(cursor.getTime() + 86400000);
    }
    weeks.push(week);
  }
  return weeks;
}

// Lets whoever's looking at a still-scheduled (not yet completed) workout
// see which day it's sitting on and tap a different one to move it —
// replaces what used to be a purely decorative icon in the preview header.
function RescheduleSheet({ open, onClose, currentDate, onPick }) {
  const dark = useClientDark();
  const [viewYear, setViewYear] = useState(() => new Date().getUTCFullYear());
  const [viewMonth, setViewMonth] = useState(() => new Date().getUTCMonth());
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    const d = currentDate ? new Date(currentDate + "T00:00:00Z") : new Date();
    setViewYear(d.getUTCFullYear());
    setViewMonth(d.getUTCMonth());
  }, [open, currentDate]);

  const weeks = useMemo(() => buildCalGrid(viewYear, viewMonth), [viewYear, viewMonth]);
  const todayStr = localDateKey();

  function shiftMonth(delta) {
    const d = new Date(Date.UTC(viewYear, viewMonth + delta, 1));
    setViewYear(d.getUTCFullYear());
    setViewMonth(d.getUTCMonth());
  }

  async function pick(dateStr) {
    if (dateStr === currentDate || saving) return;
    setSaving(true);
    try {
      await onPick(dateStr);
    } finally {
      setSaving(false);
    }
  }

  return (
    <BottomSheet dark={dark} open={open} onClose={onClose} title="Change scheduled day">
      <div className="flex items-center justify-between mb-3">
        <button
          type="button"
          onClick={() => shiftMonth(-1)}
          className={dark ? "w-8 h-8 flex items-center justify-center rounded-lg bg-white/8 text-white/60" : "w-8 h-8 flex items-center justify-center rounded-lg bg-black/8 text-black/60"}
        >
          <ChevronLeft size={15} />
        </button>
        <p className={dark ? "text-white text-sm font-semibold" : "text-black text-sm font-semibold"}>
          {new Date(Date.UTC(viewYear, viewMonth, 1)).toLocaleDateString(undefined, { month: "long", year: "numeric", timeZone: "UTC" })}
        </p>
        <button
          type="button"
          onClick={() => shiftMonth(1)}
          className={dark ? "w-8 h-8 flex items-center justify-center rounded-lg bg-white/8 text-white/60" : "w-8 h-8 flex items-center justify-center rounded-lg bg-black/8 text-black/60"}
        >
          <ChevronRight size={15} />
        </button>
      </div>
      <div className="grid grid-cols-7 gap-1 mb-1">
        {["M", "T", "W", "T", "F", "S", "S"].map((l, i) => (
          <p key={i} className={dark ? "text-white/30 text-[10px] font-semibold text-center tracking-wide" : "text-black/30 text-[10px] font-semibold text-center tracking-wide"}>
            {l}
          </p>
        ))}
      </div>
      <div className="space-y-1 mb-2">
        {weeks.map((week, wi) => (
          <div key={wi} className="grid grid-cols-7 gap-1">
            {week.map((date) => {
              const dateStr = calGridDateKey(date);
              const inMonth = date.getUTCMonth() === viewMonth;
              const isToday = dateStr === todayStr;
              const isCurrent = dateStr === currentDate;
              return (
                <button
                  key={dateStr}
                  type="button"
                  disabled={saving}
                  onClick={() => pick(dateStr)}
                  className={`aspect-square rounded-full text-xs font-medium transition-colors disabled:opacity-50 ${
                    isCurrent
                      ? "bg-blue-600 text-white"
                      : isToday
                      ? dark
                        ? "border border-blue-400 text-white"
                        : "border border-blue-400 text-black"
                      : inMonth
                      ? dark
                        ? "text-white/70 hover:bg-white/10"
                        : "text-black/70 hover:bg-black/8"
                      : dark
                      ? "text-white/20"
                      : "text-black/20"
                  }`}
                >
                  {date.getUTCDate()}
                </button>
              );
            })}
          </div>
        ))}
      </div>
      <p className={dark ? "text-white/30 text-xs text-center" : "text-black/30 text-xs text-center"}>Tap a date to move this workout there.</p>
    </BottomSheet>
  );
}

// One cell of the floating stat card under the Workout Preview hero —
// a bold number with a small caps label, Apple-Fitness-summary style,
// instead of a row of filled pill badges competing with the photo below it.
function PreviewStat({ icon: Icon, value, label, dark, accent }) {
  return (
    <div className="flex-1 min-w-0 flex flex-col items-center justify-center gap-1 py-3 px-1.5">
      {Icon && value == null ? (
        <Icon size={16} className={accent ? "text-blue-500" : dark ? "text-white/80" : "text-black/70"} />
      ) : (
        <span className={`text-[15px] font-bold tabular-nums truncate ${accent ? "text-blue-500" : dark ? "text-white" : "text-black"}`}>{value}</span>
      )}
      <span className={dark ? "text-white/35 text-[9px] font-semibold tracking-wide uppercase" : "text-black/35 text-[9px] font-semibold tracking-wide uppercase"}>{label}</span>
    </div>
  );
}

export function WorkoutPreviewSheet({ session, exercisesById, logsForClient, canStart, onStart, onContinue, onClose, showToast }) {
  const dark = useClientDark();
  const { db, currentUser, addWorkoutComment, moveScheduledWorkout } = useApp();
  const [commentDraft, setCommentDraft] = useState("");
  const [menuOpen, setMenuOpen] = useState(false);
  const [detailExercise, setDetailExercise] = useState(null);
  const [rescheduleOpen, setRescheduleOpen] = useState(false);
  // Only a genuinely scheduled, not-yet-completed workout (one with its own
  // calendar date) can be moved — a plain program-day preview or an
  // already-completed session has nothing to reschedule.
  const canReschedule = !!session.id && !!session.date && !session.workoutLogId;
  const comments = session.workoutLogId
    ? (db.workoutComments[currentUser.id] || []).filter((c) => c.workoutLogId === session.workoutLogId)
    : [];
  const autoEntries = session.workoutLogId
    ? session.exercises.flatMap((e) => {
        const ex = exercisesById[e.exerciseId];
        return (e.actualSets || [])
          .filter((s) => s.isPR)
          .map((s, si) => ({
            id: `pr_${e.exerciseId}_${si}`,
            system: true,
            text: `New PR — ${ex?.name || "Exercise"}: ${s.reps}${s.weight > 0 ? ` × ${s.weight} kg` : ""}`,
          }));
      })
    : [];
  const commentTimeline = session.workoutLogId
    ? [...autoEntries, ...comments.map((c) => ({ ...c, system: false }))].sort((a, b) => (a.date || 0) - (b.date || 0))
    : [];

  const estMinutes = estimateWorkoutMinutes(session.exercises);
  // Once a workout's done, show how long it actually took (tracked live
  // during the session) rather than the pre-workout estimate — older logs
  // saved before this was tracked fall back to the estimate, so they don't
  // show a blank.
  const hasActualDuration = !!session.workoutLogId && session.durationMin != null;
  const displayMinutes = hasActualDuration ? session.durationMin : estMinutes;
  const totalVolume = session.workoutLogId
    ? session.exercises.reduce(
        (sum, e) => sum + (e.actualSets || []).reduce((s, set) => s + (set.weight || 0) * (set.reps || 0), 0),
        0
      )
    : 0;
  const prCount = session.workoutLogId
    ? session.exercises.reduce((sum, e) => sum + (e.actualSets || []).filter((s) => s.isPR).length, 0)
    : 0;

  return (
    <FullScreenOverlay>
      <div className={dark ? "fixed inset-0 z-[90] bg-black flex flex-col" : "fixed inset-0 z-[90] bg-white flex flex-col"}>
        <div className={dark ? "flex items-center justify-between px-5 pt-3.5 pb-2.5 shrink-0 border-b border-white/5" : "flex items-center justify-between px-5 pt-3.5 pb-2.5 shrink-0 border-b border-black/5"}>
          <button onClick={onClose} className={dark ? "text-white/60" : "text-black/60"}>
            <X size={20} />
          </button>
          <span className={dark ? "text-white/60 text-[13px] font-semibold" : "text-black/60 text-[13px] font-semibold"}>{session.weekLabel || "Workout Preview"}</span>
          {session.workoutLogId && onContinue ? (
            <div className="relative">
              <button
                type="button"
                onClick={() => setMenuOpen((v) => !v)}
                className={dark ? "w-8 h-8 -mr-1.5 flex items-center justify-center rounded-lg text-white/50" : "w-8 h-8 -mr-1.5 flex items-center justify-center rounded-lg text-black/50"}
              >
                <MoreVertical size={19} />
              </button>
              {menuOpen && (
                <div
                  className={dark ? "absolute right-0 top-9 z-20 w-44 bg-[#111] border border-white/10 rounded-xl shadow-2xl py-1.5 text-left" : "absolute right-0 top-9 z-20 w-44 bg-white border border-black/10 rounded-xl shadow-2xl py-1.5 text-left"}
                >
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      onContinue();
                    }}
                    className={dark ? "w-full flex items-center gap-2 px-3.5 py-2 text-[13px] font-medium text-white/80 hover:bg-white/5" : "w-full flex items-center gap-2 px-3.5 py-2 text-[13px] font-medium text-black/70 hover:bg-black/[0.04]"}
                  >
                    <Edit3 size={14} className={dark ? "text-white/40" : "text-black/40"} /> Edit Stats
                  </button>
                </div>
              )}
            </div>
          ) : canReschedule ? (
            <button
              type="button"
              onClick={() => setRescheduleOpen(true)}
              aria-label="Change scheduled day"
              title="Change scheduled day"
              className={dark ? "w-8 h-8 -mr-1.5 flex items-center justify-center rounded-lg text-white/60 hover:text-white hover:bg-white/8" : "w-8 h-8 -mr-1.5 flex items-center justify-center rounded-lg text-black/60 hover:text-black hover:bg-black/8"}
            >
              <Calendar size={18} />
            </button>
          ) : (
            <ClipboardList size={19} className={dark ? "text-white/25" : "text-black/25"} />
          )}
        </div>
        {menuOpen && <div className="fixed inset-0 z-10" onClick={() => setMenuOpen(false)} />}

        <div className="flex-1 overflow-y-auto pb-28">
          <div className="mx-5 mt-4 rounded-2xl p-5" style={clientGlass(dark)}>
            <div>
              <p className="text-[11px] font-bold tracking-[0.15em] uppercase mb-1.5" style={{ color: MEASURE_BLUE }}>
                {session.date
                  ? new Date(session.date + "T00:00:00").toLocaleDateString(undefined, { weekday: "long", month: "short", day: "numeric" })
                  : session.workoutLogId
                  ? "Completed"
                  : "Scheduled"}
              </p>
              <h1 className={`${dark ? "text-white" : "text-black"} text-[26px] font-extrabold tracking-tight uppercase leading-[1.1] truncate`}>{session.label}</h1>
              <p className={`${dark ? "text-white/50" : "text-black/50"} text-[11px] font-bold tracking-[0.1em] uppercase mt-1.5`}>
                Strength · {displayMinutes} Min
              </p>
            </div>
          </div>

          <div className="px-5 mt-5">
            <div className={`flex items-stretch border-y divide-x ${dark ? "border-white/10 divide-white/10" : "border-black/10 divide-black/10"}`}>
              <PreviewStat
                value={hasActualDuration ? `${displayMinutes}m` : `${displayMinutes}m`}
                label={hasActualDuration ? "Done In" : "Est. Time"}
                dark={dark}
              />
              <PreviewStat value={countExercises(session.exercises)} label="Exercises" dark={dark} />
              {session.workoutLogId ? (
                <PreviewStat value={`${Math.round(totalVolume).toLocaleString()}kg`} label="Volume" dark={dark} />
              ) : (
                <PreviewStat icon={BarChart3} label="Strength" dark={dark} />
              )}
              {session.workoutLogId && prCount > 0 && <PreviewStat value={prCount} label="PRs" dark={dark} accent />}
            </div>
          </div>

          <div className="px-5 pt-5">
          {session.instructions && (
            <div className="mb-4">
              <p className={dark ? "text-white/35 text-[11px] font-semibold tracking-wide mb-1.5" : "text-black/35 text-[11px] font-semibold tracking-wide mb-1.5"}>INSTRUCTIONS</p>
              <p className={dark ? "text-white/70 text-[13px] leading-relaxed whitespace-pre-line" : "text-black/70 text-[13px] leading-relaxed whitespace-pre-line"}>{session.instructions}</p>
            </div>
          )}

          {/* A Rest row has no exerciseId — excluded the same way
              countExercises() above already excludes it from the count,
              so it doesn't render as a blank "Unknown exercise" row. */}
          {sectionedExercises(session.exercises.filter((exMeta) => !exMeta.isRest)).map((group) => (
            <div key={group.key} className="mb-4">
              {group.showHeader && <p className={dark ? "text-white/40 text-[11px] font-bold tracking-wide mb-1.5" : "text-black/40 text-[11px] font-bold tracking-wide mb-1.5"}>{group.label.toUpperCase()}</p>}
              <div className={`-mx-5 border-y divide-y ${dark ? "border-white/10 divide-white/10" : "border-black/10 divide-black/10"}`}>
                {group.items.map(({ exMeta: e, i }) => {
                  const ex = exercisesById[e.exerciseId];
                  return (
                    <button
                      type="button"
                      key={i}
                      onClick={() => ex && setDetailExercise(ex)}
                      className="w-full flex items-center gap-3 text-left px-5 py-3.5"
                    >
                      <ExerciseThumb dark={dark} exercise={ex} width={64} height={64} rounded="rounded-lg" className="shrink-0" />
                      <span className={`text-[24px] font-light tabular-nums leading-none shrink-0 w-7 ${dark ? "text-white/45" : "text-black/60"}`}>
                        {String(i + 1).padStart(2, "0")}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <p className={`${dark ? "text-white" : "text-black"} font-semibold text-[12px] tracking-wide uppercase truncate`}>
                            {ex?.name || "Unknown exercise"}
                          </p>
                          {e.dropSet && (
                            <span className={`text-[8px] font-bold tracking-wide px-1.5 py-0.5 rounded shrink-0 border ${dark ? "border-white/20 text-white/50" : "border-black/15 text-black/45"}`}>
                              DROPSET
                            </span>
                          )}
                        </div>
                        {e.actualSets ? (
                          e.actualSets.length > 0 ? (
                            <p className="flex flex-wrap items-center gap-x-1 gap-y-0.5 mt-1 text-[11px] font-medium">
                              {e.actualSets.map((s, si) => (
                                <span
                                  key={si}
                                  className={`inline-flex items-center gap-0.5 ${
                                    s.isPR
                                      ? dark
                                        ? "text-blue-400 font-semibold"
                                        : "text-blue-600 font-semibold"
                                      : dark
                                      ? "text-white/50"
                                      : "text-black/45"
                                  }`}
                                >
                                  {s.isPR && <Trophy size={9} />}
                                  {s.reps} rep{s.reps === 1 ? "" : "s"}
                                  {s.weight > 0 ? ` × ${s.weight}kg` : ""}
                                  {si < e.actualSets.length - 1 ? "," : ""}
                                </span>
                              ))}
                            </p>
                          ) : (
                            <p className={dark ? "text-white/35 text-[11px] mt-1 italic" : "text-black/35 text-[11px] mt-1 italic"}>No sets logged</p>
                          )
                        ) : (
                          <p className={dark ? "text-white/45 text-[11px] font-medium mt-1" : "text-black/40 text-[11px] font-medium mt-1"}>
                            {e.targetSets} × {formatTargetReps(e)} · {formatRest(e.restSeconds ?? 90)} rest
                          </p>
                        )}
                        {e.note && <p className={dark ? "text-white/40 text-[11px] mt-1 italic" : "text-black/40 text-[11px] mt-1 italic"}>"{e.note}"</p>}
                      </div>
                      {e.notes && <ClipboardList size={14} className={dark ? "text-white/40 shrink-0" : "text-black/40 shrink-0"} />}
                      <ChevronRight size={14} className={dark ? "text-white/25 shrink-0" : "text-black/25 shrink-0"} />
                    </button>
                  );
                })}
              </div>
            </div>
          ))}

          {session.workoutLogId && (
            <div className="mb-5">
              <p className={dark ? "text-white/35 text-[11px] font-semibold tracking-wide mb-2 flex items-center gap-1.5" : "text-black/35 text-[11px] font-semibold tracking-wide mb-2 flex items-center gap-1.5"}>
                <MessageCircle size={12} /> COMMENTS
              </p>
              <div className="space-y-2">
                {commentTimeline.length === 0 && <p className={dark ? "text-white/30 text-[13px]" : "text-black/30 text-[13px]"}>No comments on this workout yet.</p>}
                {commentTimeline.map((item) =>
                  item.system ? (
                    <div key={item.id} className={dark ? "flex items-start gap-2 text-white/50 text-[12px]" : "flex items-start gap-2 text-black/50 text-[12px]"}>
                      <Trophy size={13} className="shrink-0 mt-0.5" style={{ color: GOAL_GREEN }} />
                      <p className="leading-snug">{item.text}</p>
                    </div>
                  ) : (
                    <div key={item.id} className={dark ? "bg-white/[0.03] border border-white/5 rounded-lg px-3 py-2" : "bg-black/[0.03] border border-black/5 rounded-lg px-3 py-2"}>
                      <p className={dark ? "text-white/60 text-[11px] font-semibold" : "text-black/60 text-[11px] font-semibold"}>
                        {item.authorName || (item.from === "coach" ? "Coach" : "You")}
                        <span className={dark ? "text-white/30 font-normal ml-1.5" : "text-black/30 font-normal ml-1.5"}>
                          {new Date(item.date).toLocaleDateString(undefined, { month: "short", day: "numeric" })}
                        </span>
                      </p>
                      <p className={dark ? "text-white text-[13px] mt-0.5 whitespace-pre-wrap" : "text-black text-[13px] mt-0.5 whitespace-pre-wrap"}>{item.text}</p>
                    </div>
                  )
                )}
              </div>
              <div className="flex items-center gap-2 mt-3">
                <TextInput dark={dark}
                  value={commentDraft}
                  onChange={(e) => setCommentDraft(e.target.value)}
                  placeholder="Add a comment for your coach…"
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && commentDraft.trim()) {
                      addWorkoutComment(currentUser.id, session.workoutLogId, "client", currentUser.name, commentDraft);
                      setCommentDraft("");
                    }
                  }}
                />
                <button
                  onClick={() => {
                    if (!commentDraft.trim()) return;
                    addWorkoutComment(currentUser.id, session.workoutLogId, "client", currentUser.name, commentDraft);
                    setCommentDraft("");
                  }}
                  disabled={!commentDraft.trim()}
                  className={dark ? "shrink-0 w-11 h-11 rounded-xl bg-white text-black flex items-center justify-center disabled:opacity-30" : "shrink-0 w-11 h-11 rounded-xl bg-black text-white flex items-center justify-center disabled:opacity-30"}
                >
                  <Send size={16} />
                </button>
              </div>
            </div>
          )}
          </div>
        </div>

        {canStart && (
          <div className="absolute bottom-6 left-0 right-0 flex justify-center px-5">
            <button
              onClick={onStart}
              className={dark ? "w-full border border-white/25 text-white font-bold text-[13px] tracking-[0.1em] uppercase py-4 rounded-full flex items-center justify-center gap-2 active:scale-[0.98] transition-transform backdrop-blur-sm" : "w-full bg-black text-white font-bold text-[13px] tracking-[0.1em] uppercase py-4 rounded-full shadow-lg flex items-center justify-center gap-2 active:scale-[0.98] transition-transform"}
            >
              Start Session
              <ArrowRight size={15} />
            </button>
          </div>
        )}

      </div>
      {detailExercise && (
        <ExerciseDetailSheet exercise={detailExercise} logsForClient={logsForClient} onClose={() => setDetailExercise(null)} />
      )}
      {canReschedule && (
        <RescheduleSheet
          open={rescheduleOpen}
          onClose={() => setRescheduleOpen(false)}
          currentDate={session.date}
          onPick={async (dateStr) => {
            try {
              await moveScheduledWorkout(currentUser.id, session.id, dateStr);
              setRescheduleOpen(false);
              onClose();
              showToast?.(
                `Moved to ${new Date(dateStr + "T00:00:00").toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" })}`
              );
            } catch (err) {
              showToast?.(err.message || "Couldn't move that workout — check your connection and try again", true);
            }
          }}
        />
      )}
    </FullScreenOverlay>
  );
}

const PRE_WORKOUT_REMINDERS = [
  { icon: GlassWater, title: "Got your water bottle?", body: "Sip through the session, not just at the end." },
  {
    icon: Banana,
    title: "Had your pre-workout carbs?",
    body: "A banana, a couple of rice cakes, or a spoon of honey 30–60 min out keeps energy steady.",
  },
  {
    icon: ThermometerSun,
    title: "Training somewhere hot, or a long session?",
    body: "Grab electrolytes too — plain water alone won't cut it.",
  },
];

function PreWorkoutReadySheet({ open, onClose, onReady }) {
  const dark = useClientDark();
  return (
    <BottomSheet dark={dark} open={open} onClose={onClose} title="Ready to train?">
      <div className="space-y-3">
        {PRE_WORKOUT_REMINDERS.map((r, i) => (
          <div key={i} className={dark ? "flex items-start gap-3 bg-white/[0.03] border border-white/8 rounded-xl px-3.5 py-3" : "flex items-start gap-3 bg-black/[0.03] border border-black/8 rounded-xl px-3.5 py-3"}>
            <r.icon size={18} className={dark ? "text-white/50 shrink-0 mt-0.5" : "text-black/50 shrink-0 mt-0.5"} />
            <div>
              <p className={dark ? "text-white text-sm font-semibold" : "text-black text-sm font-semibold"}>{r.title}</p>
              <p className={dark ? "text-white/45 text-[13px] mt-0.5 leading-snug" : "text-black/45 text-[13px] mt-0.5 leading-snug"}>{r.body}</p>
            </div>
          </div>
        ))}
        <button
          onClick={onReady}
          className={dark ? "w-full bg-white text-black font-bold py-3.5 rounded-xl flex items-center justify-center gap-2 active:scale-[0.98] transition-transform mt-1" : "w-full bg-black text-white font-bold py-3.5 rounded-xl flex items-center justify-center gap-2 active:scale-[0.98] transition-transform mt-1"}
        >
          <Play size={16} fill="white" /> LET'S GO
        </button>
      </div>
    </BottomSheet>
  );
}

// Exported (no behavior change — purely prop-driven, no useApp()) so Train
// Solo's own workout session screen can reuse it directly rather than
// duplicating it. See src/solo/SoloWorkoutSessionScreen.jsx.
// #328 (owner): the rest timer is Train Solo's lit ring on see-through glass
// (shared RestRing), in light and dark mode — no more solid black/white bar.
export function RestBar({ restTime, restTotal, onSkip, onAdd15 }) {
  const dark = useClientDark();
  return <RestRing dark={dark} restTime={restTime} restTotal={restTotal} onSkip={onSkip} onAdd15={onAdd15} />;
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

// onFormCheck: film or pick a video of a set for the coach (formCheck.js);
// formCheckStatus is that upload's progress/result; formFeedback is the
// coach's latest reply about this exercise.
function ExerciseBlock({ exMeta, exercise, rows, previousSets, onChangeField, onBlurKg, onAddSet, note, noteOpen, onToggleNote, onNoteChange, onNoteSave, swapInfo, onSwap, onStartRest, onOpenDetail, onFormCheck, formCheckStatus, onRetryFormCheck, formFeedback }) {
  const dark = useClientDark();
  // Warm-up exercises are collapsed by default — a session can have a dozen
  // of them and they rarely need more than a glance, so only the name/set
  // count show until the client taps the arrow to reveal the actual set
  // rows (and anything else logged against it).
  const isWarmup = (exMeta.section || "main") === "warmup";
  const [expanded, setExpanded] = useState(!isWarmup);
  const [notesExpanded, setNotesExpanded] = useState(false);
  const [noteStatus, setNoteStatus] = useState("idle"); // idle | saving | saved
  const noteSaveTimeout = useRef(null);
  const noteStatusResetRef = useRef(null);
  const coachNote = exMeta.notes || "";
  const isLongNote = coachNote.length > 90;

  // Time-based sets (a plank, a farmer's carry, anything prescribed in
  // seconds rather than reps) get a real countdown instead of a client
  // having to eyeball a phone clock and type the number in afterwards —
  // one row times at once, which matches how a set is actually performed.
  const [timerRowIndex, setTimerRowIndex] = useState(null);
  const [timerRemaining, setTimerRemaining] = useState(0);
  const timerTickRef = useRef(null);
  const targetSeconds = Number(exMeta.targetReps) || 30;
  // Timed exercises show only the timer (no Kg box), like Train Solo.
  const timedRows = exMeta.targetType === "time";

  // Remaining time is read from the phone's own clock (when the set ends),
  // not counted one tick at a time: ticks get delayed or dropped whenever
  // the phone is busy (a dropping/reconnecting connection, the app being
  // backgrounded), which made the countdown stall and lose seconds. Same
  // approach as the rest timer (restEndAtRef in WorkoutSession).
  const timerEndAtRef = useRef(0);
  useEffect(() => {
    if (timerRowIndex === null) return;
    const tick = () => setTimerRemaining(Math.max(0, Math.ceil((timerEndAtRef.current - performance.now()) / 1000)));
    const onVisible = () => document.visibilityState === "visible" && tick();
    timerTickRef.current = setInterval(tick, 250);
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", tick);
    return () => {
      clearInterval(timerTickRef.current);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", tick);
    };
  }, [timerRowIndex]);

  useEffect(() => {
    if (timerRowIndex === null || timerRemaining > 0) return;
    playTimerDing();
    onChangeField(timerRowIndex, "reps", String(targetSeconds));
    setTimeout(() => onBlurKg(timerRowIndex), 0);
    setTimerRowIndex(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [timerRowIndex, timerRemaining]);

  function startRowTimer(i) {
    unlockTimerAudio();
    timerEndAtRef.current = performance.now() + targetSeconds * 1000;
    setTimerRowIndex(i);
    setTimerRemaining(targetSeconds);
  }
  function stopRowTimer(i) {
    const left = Math.max(0, (timerEndAtRef.current - performance.now()) / 1000);
    const elapsed = Math.min(targetSeconds, Math.round(targetSeconds - left));
    setTimerRowIndex(null);
    onChangeField(i, "reps", String(Math.max(elapsed, 0)));
    setTimeout(() => onBlurKg(i), 0);
  }

  return (
    <div className={dark ? "pt-1 pb-5 px-1 border-b border-white/10 last:border-b-0" : "pt-1 pb-5 px-1 border-b border-black/10 last:border-b-0"}>
      <div className="flex items-center gap-3">
        <ExerciseThumb dark={dark} exercise={exercise} width={84} height={56} rounded="rounded-lg" className="shadow-sm" />
        <button type="button" onClick={() => onOpenDetail?.(exercise, exMeta)} className="min-w-0 flex-1 text-left">
          <div className="flex items-center gap-1.5">
            <p className={dark ? "text-white font-semibold text-[13px] leading-tight" : "text-black font-semibold text-[13px] leading-tight"}>{exercise.name}</p>
            {exMeta.groupType && (
              <span className={dark ? "bg-white/8 text-white/50 text-[9px] font-bold tracking-wide px-1.5 py-0.5 rounded shrink-0" : "bg-black/8 text-black/50 text-[9px] font-bold tracking-wide px-1.5 py-0.5 rounded shrink-0"}>
                {exMeta.groupType === "superset" ? "SUPERSET" : "CIRCUIT"}
              </span>
            )}
            {exMeta.dropSet && (
              <span className={dark ? "bg-orange-500/15 text-orange-400 text-[9px] font-bold tracking-wide px-1.5 py-0.5 rounded shrink-0" : "bg-orange-100 text-orange-600 text-[9px] font-bold tracking-wide px-1.5 py-0.5 rounded shrink-0"}>
                DROPSET
              </span>
            )}
          </div>
          <p className={dark ? "text-white/45 text-[11px] mt-0.5" : "text-black/45 text-[11px] mt-0.5"}>
            {exMeta.targetSets} sets × {formatTargetReps(exMeta)}
          </p>
        </button>
        <button
          onClick={() => {
            if (isWarmup) setExpanded(true);
            onSwap();
          }}
          className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 transition-colors ${
            swapInfo ? (dark ? "bg-white text-black" : "bg-black text-white") : dark ? "text-white/40" : "text-black/40"
          }`}
        >
          <Repeat size={17} />
        </button>
        <button
          onClick={() => {
            if (isWarmup) setExpanded(true);
            onToggleNote();
          }}
          className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 transition-colors ${
            noteOpen || note ? (dark ? "bg-white text-black" : "bg-black text-white") : dark ? "text-white/40" : "text-black/40"
          }`}
        >
          <ClipboardList size={17} />
        </button>
        {onFormCheck && (
          <button
            type="button"
            onClick={() => onFormCheck(rows)}
            disabled={formCheckStatus?.state === "uploading"}
            aria-label={`Send a form-check video of ${exercise.name}`}
            className={`w-8 h-10 flex flex-col items-center justify-center gap-0.5 shrink-0 transition-colors disabled:opacity-60 ${dark ? "text-white/40" : "text-black/40"}`}
          >
            {formCheckStatus?.state === "uploading" ? (
              <span className="text-[9px] font-bold tabular-nums">{Math.round((formCheckStatus.pct || 0) * 100)}%</span>
            ) : (
              <Video size={16} />
            )}
            <span className="text-[6.5px] font-bold tracking-wide uppercase leading-[1.1] text-center" aria-hidden="true">
              Form
              <br />
              check
            </span>
          </button>
        )}
        {isWarmup && (
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className={dark ? "w-8 h-8 rounded-full flex items-center justify-center shrink-0 text-white/40" : "w-8 h-8 rounded-full flex items-center justify-center shrink-0 text-black/40"}
          >
            <ChevronDown size={18} className={`transition-transform ${expanded ? "rotate-180" : ""}`} />
          </button>
        )}
      </div>

      {formCheckStatus?.state === "sent" && (
        <p className="mt-2 text-[11px] font-semibold" style={{ color: MEASURE_BLUE }}>
          Form check sent to your coach.
        </p>
      )}
      {formCheckStatus?.state === "uploading" && formCheckStatus.line && (
        <p className={`mt-2 text-[11px] ${dark ? "text-white/50" : "text-black/50"}`} data-testid="form-check-progress">
          Form check · {formCheckStatus.line}
        </p>
      )}
      {formCheckStatus?.state === "error" && (
        <p className="mt-2 text-[11px] text-red-500">
          {formCheckStatus.message}{" "}
          {onRetryFormCheck && (
            <button type="button" className="font-semibold underline" onClick={() => onRetryFormCheck(formCheckStatus.jobId, formCheckStatus.permanent)}>
              {formCheckStatus.permanent ? "Dismiss" : "Retry"}
            </button>
          )}
        </p>
      )}

      {expanded && formFeedback && (
        <div className={dark ? "mt-3 bg-white/[0.03] border border-white/10 rounded-xl px-3.5 py-2.5" : "mt-3 bg-black/[0.03] border border-black/10 rounded-xl px-3.5 py-2.5"}>
          <p className={dark ? "text-white/35 text-[10px] font-semibold tracking-wide mb-1" : "text-black/35 text-[10px] font-semibold tracking-wide mb-1"}>
            COACH'S FORM FEEDBACK · {new Date(formFeedback.date).toLocaleDateString(undefined, { day: "numeric", month: "short" })}
          </p>
          {formFeedback.text && <p className={`${dark ? "text-white/80" : "text-black/80"} text-[14px] leading-snug whitespace-pre-line`}>{formFeedback.text}</p>}
          {formFeedback.attachment?.type === "audio" && <VoiceNotePlayer attachment={formFeedback.attachment} dark={dark} />}
        </div>
      )}

      {expanded && swapInfo && (
        <div className={dark ? "mt-3 bg-white/[0.03] border border-white/10 rounded-xl px-3.5 py-2.5" : "mt-3 bg-black/[0.03] border border-black/10 rounded-xl px-3.5 py-2.5"}>
          <p className={dark ? "text-white/70 text-[13px] leading-snug" : "text-black/70 text-[13px] leading-snug"}>
            <span className="font-semibold">Swapped from {swapInfo.fromName}.</span> {swapInfo.reason}
          </p>
        </div>
      )}

      {expanded && coachNote && (
        <div className={dark ? "mt-3 bg-white/[0.03] border border-white/10 rounded-xl px-3.5 py-2.5" : "mt-3 bg-black/[0.03] border border-black/10 rounded-xl px-3.5 py-2.5"}>
          <p className={dark ? "text-white/35 text-[10px] font-semibold tracking-wide mb-1" : "text-black/35 text-[10px] font-semibold tracking-wide mb-1"}>COACH'S NOTES</p>
          <div className="flex items-start gap-2">
            <p className={`${dark ? "text-white/80" : "text-black/80"} text-[14px] leading-snug flex-1 ${!notesExpanded && isLongNote ? "line-clamp-2" : ""}`}>{coachNote}</p>
            {isLongNote && (
              <button
                onClick={() => setNotesExpanded((v) => !v)}
                className="text-[12px] font-semibold shrink-0"
                style={{ color: MEASURE_BLUE }}
              >
                {notesExpanded ? "See less" : "See more"}
              </button>
            )}
          </div>
        </div>
      )}

      {expanded && noteOpen && (
        <div className="mt-3">
          <textarea
            value={note}
            onChange={(e) => {
              const value = e.target.value;
              onNoteChange(value);
              setNoteStatus("saving");
              if (noteSaveTimeout.current) clearTimeout(noteSaveTimeout.current);
              if (noteStatusResetRef.current) clearTimeout(noteStatusResetRef.current);
              noteSaveTimeout.current = setTimeout(() => {
                onNoteSave?.(value);
                setNoteStatus("saved");
                noteStatusResetRef.current = setTimeout(() => setNoteStatus("idle"), 1500);
              }, 500);
            }}
            onBlur={() => {
              if (noteSaveTimeout.current) clearTimeout(noteSaveTimeout.current);
              onNoteSave?.(note);
              setNoteStatus("saved");
              if (noteStatusResetRef.current) clearTimeout(noteStatusResetRef.current);
              noteStatusResetRef.current = setTimeout(() => setNoteStatus("idle"), 1500);
            }}
            placeholder="Add your own note on this exercise…"
            rows={2}
            autoFocus
            className={dark ? "w-full bg-black border border-white/15 rounded-xl px-3.5 py-2.5 text-white text-[14px] outline-none focus:border-white/30 placeholder:text-white/25 resize-none" : "w-full bg-white border border-black/15 rounded-xl px-3.5 py-2.5 text-black text-[14px] outline-none focus:border-black/30 placeholder:text-black/25 resize-none"}
          />
          <p className="text-[11px] mt-1 px-0.5" style={{ color: noteStatus === "saved" ? "#16A34A" : dark ? "rgba(255,255,255,0.3)" : "rgba(10,10,11,0.3)" }}>
            {noteStatus === "saving" ? "Saving…" : noteStatus === "saved" ? "Saved ✓" : "Autosaves as you type"}
          </p>
        </div>
      )}

      {expanded && (
      <button
        type="button"
        onClick={() => onStartRest(exMeta)}
        className={dark ? "mt-3 w-full flex items-center gap-2 bg-white/[0.04] hover:bg-white/[0.07] rounded-full pl-3 pr-1.5 py-1.5 transition-colors" : "mt-3 w-full flex items-center gap-2 bg-black/[0.04] hover:bg-black/[0.07] rounded-full pl-3 pr-1.5 py-1.5 transition-colors"}
      >
        <Hand size={12} style={{ color: MEASURE_BLUE }} className="shrink-0" />
        <span className="text-[11px] font-medium flex-1 text-left" style={{ color: MEASURE_BLUE }}>
          Tap to start rest timer
        </span>
        <span
          className={dark ? "bg-black border border-white/10 text-[11px] font-semibold px-2.5 py-1 rounded-full shrink-0 flex items-center gap-1" : "bg-white border border-black/10 text-[11px] font-semibold px-2.5 py-1 rounded-full shrink-0 flex items-center gap-1"}
          style={{ color: MEASURE_BLUE }}
        >
          <Clock size={10} />
          {formatRest(exMeta.restSeconds ?? 90)}
        </span>
      </button>
      )}

      {expanded && (
      <div className="mt-3">
        <div className={`grid ${timedRows ? "grid-cols-[22px_1fr_136px]" : "grid-cols-[22px_1fr_64px_64px]"} gap-2 px-1 mb-1`}>
          <span className={dark ? "text-white/70 text-[9px] font-semibold" : "text-black/70 text-[9px] font-semibold"}>Set</span>
          <span className={dark ? "text-white/70 text-[9px] font-semibold" : "text-black/70 text-[9px] font-semibold"}>Previous</span>
          <span className={dark ? "text-white/70 text-[9px] font-semibold text-center leading-tight" : "text-black/70 text-[9px] font-semibold text-center leading-tight"}>
            {exMeta.targetType === "time" ? "Seconds" : "Reps"}
          </span>
          {!timedRows && <span className={dark ? "text-white/70 text-[9px] font-semibold text-center" : "text-black/70 text-[9px] font-semibold text-center"}>Kg</span>}
        </div>
        {rows.map((row, i) => {
          const prev = previousSets[i];
          const suggestion = suggestNextSet(prev, exMeta.targetReps);
          return (
            <div key={i} className={`grid ${timedRows ? "grid-cols-[22px_1fr_136px]" : "grid-cols-[22px_1fr_64px_64px]"} gap-2 items-center px-1 py-1`}>
              <span className={dark ? "text-white text-[12px] font-semibold" : "text-black text-[12px] font-semibold"}>{i + 1}</span>
              <div className="min-w-0">
                <button
                  type="button"
                  onClick={() => onOpenDetail?.(exercise, exMeta)}
                  className={dark ? "text-white/40 text-[11px] truncate text-left" : "text-black/40 text-[11px] truncate text-left"}
                >
                  {prev ? `${prev.reps} x ${prev.weight} kg` : "-"}
                </button>
                {suggestion && !row.weight && !row.reps && (
                  <button
                    type="button"
                    onClick={() => {
                      // Bodyweight/unweighted move (suggestion.weight is a
                      // real logged 0, not missing data) — leave Kg blank,
                      // same as a client doing this exercise normally would,
                      // rather than typing in a literal "0".
                      if (suggestion.weight > 0) onChangeField(i, "weight", String(suggestion.weight));
                      onChangeField(i, "reps", String(suggestion.reps));
                    }}
                    className="flex items-center gap-1 text-[10px] font-semibold mt-0.5"
                    style={{ color: MEASURE_BLUE }}
                  >
                    <TrendingUp size={10} className="shrink-0" />
                    <span className="truncate">Try {suggestion.reps}{suggestion.weight > 0 ? ` × ${suggestion.weight}kg` : " reps"}</span>
                  </button>
                )}
              </div>
              {exMeta.targetType === "time" ? (
                timerRowIndex === i ? (
                  <button
                    type="button"
                    onClick={() => stopRowTimer(i)}
                    className="w-full rounded-xl text-center text-[13px] font-semibold py-1.5 tabular-nums text-white"
                    style={{ backgroundColor: MEASURE_BLUE }}
                  >
                    {timerRemaining}s
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => startRowTimer(i)}
                    disabled={timerRowIndex !== null}
                    className={dark ? "w-full flex items-center justify-center gap-1 bg-black border border-white/15 rounded-xl text-white text-[11px] font-semibold py-1.5 outline-none disabled:opacity-40" : "w-full flex items-center justify-center gap-1 bg-white border border-black/15 rounded-xl text-black text-[11px] font-semibold py-1.5 outline-none disabled:opacity-40"}
                  >
                    {row.reps ? (
                      `${row.reps}s`
                    ) : (
                      <>
                        <Play size={10} fill="currentColor" /> {targetSeconds}s
                      </>
                    )}
                  </button>
                )
              ) : (
                <input
                  type="number"
                  inputMode="numeric"
                  value={row.reps}
                  onChange={(e) => onChangeField(i, "reps", e.target.value)}
                  onBlur={() => onBlurKg(i)}
                  className={dark ? "w-full bg-black border border-white/15 rounded-xl text-center text-white text-[13px] font-semibold py-1.5 outline-none focus:border-white/40" : "w-full bg-white border border-black/15 rounded-xl text-center text-black text-[13px] font-semibold py-1.5 outline-none focus:border-black/40"}
                />
              )}
              {!timedRows && (
                <input
                  type="number"
                  inputMode="decimal"
                  value={row.weight}
                  onChange={(e) => onChangeField(i, "weight", e.target.value)}
                  onBlur={() => onBlurKg(i)}
                  className={dark ? "w-full bg-black border border-white/15 rounded-xl text-center text-white text-[13px] font-semibold py-1.5 outline-none focus:border-white/40" : "w-full bg-white border border-black/15 rounded-xl text-center text-black text-[13px] font-semibold py-1.5 outline-none focus:border-black/40"}
                />
              )}
            </div>
          );
        })}
        <button onClick={onAddSet} className="flex items-center gap-1.5 mt-2 px-1" style={{ color: MEASURE_BLUE }}>
          <Plus size={12} className="border rounded-full p-0.5 box-content" style={{ borderColor: MEASURE_BLUE }} />
          <span className="text-[12px] font-semibold">Add new set</span>
        </button>
      </div>
      )}
    </div>
  );
}

export function SwapExerciseSheet({ exMeta, exercise, allExercises, onClose, onConfirm, onSwapInPhase }) {
  const dark = useClientDark();
  // #231: the coach in View as Client gets a full-screen picker (search at
  // the top, nothing for the keyboard to cover or show through) and then the
  // choice "Swap in training phase" / "This session only" — no reason step.
  const [phaseChoiceFor, setPhaseChoiceFor] = useState(null);
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState(null);
  const [reason, setReason] = useState("");
  const [sameMuscle, setSameMuscle] = useState(true);
  const [sameEquipment, setSameEquipment] = useState(false);

  useEffect(() => {
    if (exMeta) {
      setSearch("");
      setSelected(null);
      setReason("");
      setSameMuscle(true);
      setSameEquipment(false);
      setPhaseChoiceFor(null);
    }
  }, [exMeta]);

  if (!exMeta) return null;
  const primaryMuscle = exercise?.category || (exercise?.primaryMuscles || [])[0];
  const filtered = allExercises
    .filter((e) => e.id !== exMeta.exerciseId && matchesSearch(e.name, search))
    .filter((e) => !sameMuscle || !primaryMuscle || e.category === primaryMuscle)
    .filter((e) => !sameEquipment || !exercise?.equipment || e.equipment === exercise.equipment)
    .slice(0, 40);

  const filterChip = (on, label, toggle) => (
    <button
      type="button"
      onClick={toggle}
      className="px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors shrink-0"
      style={
        on
          ? { backgroundColor: MEASURE_BLUE, borderColor: MEASURE_BLUE, color: "#fff" }
          : { borderColor: dark ? "rgba(255,255,255,0.15)" : "rgba(0,0,0,0.15)", color: dark ? "rgba(255,255,255,0.5)" : "rgba(0,0,0,0.5)" }
      }
    >
      {label}
    </button>
  );

  if (onSwapInPhase) {
    const rowBorder = dark ? "border-white/10" : "border-black/8";
    return (
      <>
        <NutritionPage title={`Swap ${exercise?.name || "exercise"}`} onBack={onClose} dark={dark} z={100}>
          <div className="px-3 pt-3 pb-2 sticky top-0 z-10" style={{ backgroundColor: dark ? CLIENT_DARK_BG : BG }}>
            <div className={dark ? "flex items-center gap-2 bg-white/8 rounded-xl px-3 py-2.5" : "flex items-center gap-2 bg-black/[0.06] rounded-xl px-3 py-2.5"}>
              <Search size={16} className={dark ? "text-white/40" : "text-black/40"} />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search exercises"
                enterKeyHint="search"
                aria-label="Search exercises"
                className={dark ? "bg-transparent outline-none text-white text-[16px] flex-1 placeholder:text-white/30" : "bg-transparent outline-none text-black text-[16px] flex-1 placeholder:text-black/30"}
              />
              {search && (
                <button type="button" aria-label="Clear search" onClick={() => setSearch("")} className={dark ? "text-white/40" : "text-black/40"}>
                  <X size={16} />
                </button>
              )}
            </div>
            <div className="flex items-center gap-2 mt-2.5 overflow-x-auto no-scrollbar">
              {primaryMuscle && filterChip(sameMuscle, "Same muscle group", () => setSameMuscle((v) => !v))}
              {exercise?.equipment && filterChip(sameEquipment, "Same equipment", () => setSameEquipment((v) => !v))}
            </div>
          </div>
          <div className="px-3 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
            {filtered.map((e) => (
              <button
                key={e.id}
                type="button"
                onClick={() => {
                  if (typeof document !== "undefined") document.activeElement?.blur?.();
                  setPhaseChoiceFor(e);
                }}
                className={`w-full flex items-center gap-3 py-2.5 border-b text-left active:opacity-70 ${rowBorder}`}
              >
                <ExerciseThumb dark={dark} exercise={e} size={48} rounded="rounded-lg" className="shrink-0" />
                <div className="min-w-0 flex-1">
                  <p className={dark ? "text-white text-[15px] font-semibold truncate" : "text-black text-[15px] font-semibold truncate"}>{e.name}</p>
                  <p className={dark ? "text-white/40 text-xs mt-0.5" : "text-black/40 text-xs mt-0.5"}>{e.equipment}</p>
                </div>
                <ChevronRight size={16} className={dark ? "text-white/30 shrink-0" : "text-black/30 shrink-0"} />
              </button>
            ))}
            {filtered.length === 0 && (
              <p className={dark ? "text-white/30 text-sm text-center py-8" : "text-black/30 text-sm text-center py-8"}>No matching exercises.</p>
            )}
          </div>
        </NutritionPage>
        <BottomSheet dark={dark} open={!!phaseChoiceFor} onClose={() => setPhaseChoiceFor(null)} title="How do you want to swap?">
          {phaseChoiceFor && (
            <div style={{ color: dark ? "#fff" : "#000" }}>
              <p className={dark ? "text-white/50 text-sm mb-2" : "text-black/50 text-sm mb-2"}>
                {exercise?.name} → <span className="font-semibold">{phaseChoiceFor.name}</span>
              </p>
              <button
                type="button"
                onClick={() => {
                  const to = phaseChoiceFor;
                  setPhaseChoiceFor(null);
                  onSwapInPhase(exMeta.exerciseId, to);
                  onConfirm(to, "Changed in the program by your coach.");
                }}
                className={`w-full text-left py-3.5 border-b ${rowBorder}`}
              >
                <p className="text-[16px] font-semibold">Swap in training phase</p>
                <p className={dark ? "text-white/45 text-xs mt-0.5" : "text-black/45 text-xs mt-0.5"}>Updates the program from this day on</p>
              </button>
              <button
                type="button"
                onClick={() => {
                  const to = phaseChoiceFor;
                  setPhaseChoiceFor(null);
                  onConfirm(to, "");
                }}
                className="w-full text-left py-3.5"
              >
                <p className="text-[16px] font-semibold">This session only</p>
                <p className={dark ? "text-white/45 text-xs mt-0.5" : "text-black/45 text-xs mt-0.5"}>The program stays as it is</p>
              </button>
            </div>
          )}
        </BottomSheet>
      </>
    );
  }

  return (
    <BottomSheet dark={dark} open={!!exMeta} onClose={onClose} title={selected ? "Why the swap?" : `Swap ${exercise?.name || "exercise"}`}>
      {!selected ? (
        <div>
          <div className={dark ? "flex items-center gap-2 bg-white/8 rounded-xl px-3 py-2.5 mb-3" : "flex items-center gap-2 bg-black/8 rounded-xl px-3 py-2.5 mb-3"}>
            <Search size={16} className={dark ? "text-white/40" : "text-black/40"} />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search exercises"
              autoFocus
              className={dark ? "bg-transparent outline-none text-white text-sm flex-1 placeholder:text-white/30" : "bg-transparent outline-none text-black text-sm flex-1 placeholder:text-black/30"}
            />
          </div>
          <div className="flex items-center gap-2 mb-3">
            {primaryMuscle && (
              <button
                type="button"
                onClick={() => setSameMuscle((v) => !v)}
                className="px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors"
                style={
                  sameMuscle
                    ? { backgroundColor: MEASURE_BLUE, borderColor: MEASURE_BLUE, color: "#fff" }
                    : { borderColor: dark ? "rgba(255,255,255,0.15)" : "rgba(0,0,0,0.15)", color: dark ? "rgba(255,255,255,0.5)" : "rgba(0,0,0,0.5)" }
                }
              >
                Same muscle group
              </button>
            )}
            {exercise?.equipment && (
              <button
                type="button"
                onClick={() => setSameEquipment((v) => !v)}
                className="px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors"
                style={
                  sameEquipment
                    ? { backgroundColor: MEASURE_BLUE, borderColor: MEASURE_BLUE, color: "#fff" }
                    : { borderColor: dark ? "rgba(255,255,255,0.15)" : "rgba(0,0,0,0.15)", color: dark ? "rgba(255,255,255,0.5)" : "rgba(0,0,0,0.5)" }
                }
              >
                Same equipment
              </button>
            )}
          </div>
          <div className="space-y-1.5 max-h-80 overflow-y-auto">
            {filtered.map((e) => (
              <button
                key={e.id}
                onClick={() => setSelected(e)}
                className={dark ? "w-full flex items-center gap-3 p-2 rounded-xl active:scale-[0.98] active:bg-white/[0.06] transition-all" : "w-full flex items-center gap-3 p-2 rounded-xl active:scale-[0.98] active:bg-black/[0.04] transition-all"}
              >
                <ExerciseThumb dark={dark} exercise={e} size={48} rounded="rounded-lg" className="shrink-0" />
                <div className="min-w-0 flex-1 text-left">
                  <p className={dark ? "text-white text-sm font-bold truncate" : "text-black text-sm font-bold truncate"}>{e.name}</p>
                  <p className={dark ? "text-white/35 text-xs mt-0.5" : "text-black/35 text-xs mt-0.5"}>{e.equipment}</p>
                </div>
                <span
                  className={dark ? "w-5 h-5 rounded-full border-2 border-white/20 shrink-0" : "w-5 h-5 rounded-full border-2 border-black/15 shrink-0"}
                />
              </button>
            ))}
            {filtered.length === 0 && (
              <p className={dark ? "text-white/30 text-sm text-center py-6" : "text-black/30 text-sm text-center py-6"}>No matching exercises.</p>
            )}
          </div>
        </div>
      ) : (
        <div>
          <p className={dark ? "text-white/50 text-sm mb-3" : "text-black/50 text-sm mb-3"}>
            Swapping <span className={dark ? "font-semibold text-white" : "font-semibold text-black"}>{exercise?.name}</span> for{" "}
            <span className={dark ? "font-semibold text-white" : "font-semibold text-black"}>{selected.name}</span>. Let your coach know why — this note is required and
            visible to them.
          </p>
          <textarea
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            rows={3}
            autoFocus
            placeholder="e.g. Shoulder felt tight, swapped for a machine variation"
            className={dark ? "w-full bg-white/5 border border-white/10 rounded-2xl px-3.5 py-2.5 text-white text-sm outline-none placeholder:text-white/30 resize-none" : "w-full bg-black/5 border border-black/10 rounded-2xl px-3.5 py-2.5 text-black text-sm outline-none placeholder:text-black/30 resize-none"}
          />
          <div className="flex gap-2 mt-4">
            <SecondaryButton dark={dark} className="flex-1" onClick={() => setSelected(null)}>
              Back
            </SecondaryButton>
            <PrimaryButton dark={dark} className="flex-1" disabled={!reason.trim()} onClick={() => onConfirm(selected, reason.trim())}>
              Confirm Swap
            </PrimaryButton>
          </div>
        </div>
      )}
    </BottomSheet>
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

export function WorkoutSession({
  session: daySession,
  activeLog,
  setActiveLog,
  logsForClient,
  exercisesById,
  exerciseNotes,
  setExerciseNotes,
  allExercises,
  exerciseSwaps,
  setExerciseSwaps,
  extraExercises,
  setExtraExercises,
  onFinish,
  finishing,
  onExit,
  onDiscard,
  onSaveNote,
  clientId,
  onLiveUpdate,
  sessionNote,
  onChangeSessionNote,
  onSaveSessionNote,
  coachUser,
  unreadCount,
  onOpenMessages,
  thread,
  onSendFormCheck,
  onSwapInPhase,
}) {
  const dark = useClientDark();
  const [noteOpenFor, setNoteOpenFor] = useState(null);
  // Form-check videos (formCheck.js): which exercise the picker is for, and
  // each exercise's upload status ({ state: uploading|sent|error }).
  const formCheckInputRef = useRef(null);
  const formCheckTargetRef = useRef(null);
  // #354: the upload runs in the upload manager, so it keeps going (and
  // resumes after a reload) whatever this screen does; each exercise shows
  // its latest form-check job's status.
  // "Sent" only for videos sent from this workout screen (as before): a
  // finished job from an earlier workout never shows here.
  const [formChecksSince] = useState(() => Date.now());
  // #355: a string worked out from the form-check jobs only, so this screen
  // re-renders when a form check moves — never on a chat upload's ticks.
  const formCheckKey = useUploadSelect(chatUploads, (all) => {
    const out = {};
    for (const j of all) {
      const exId = j.meta?.formCheckExerciseId;
      if (!exId || j.clientId !== clientId) continue;
      if (j.status === "done" && j.createdAt < formChecksSince) continue;
      const state = j.status === "done" ? "sent" : j.status === "failed" ? "error" : "uploading";
      out[exId] = {
        state,
        pct: j.size ? j.bytesSent / j.size : 0,
        message: j.status === "failed" ? j.error || "Couldn't send that video — please try again." : null,
        line: uploadStatusLine(j),
        jobId: j.id,
        permanent: !!j.permanent,
      };
    }
    return JSON.stringify(out);
  });
  const formCheckStatus = useMemo(() => JSON.parse(formCheckKey), [formCheckKey]);

  function startFormCheck(exMeta, exerciseName, rows) {
    const target = { exerciseId: exMeta.exerciseId, exerciseName, ...formCheckSet(rows) };
    formCheckTargetRef.current = target;
    // #360: in the iPhone app, Apple's library + the phone's own compression.
    if (
      onSendFormCheck &&
      pickVideosNatively({
        manager: chatUploads,
        clientId,
        from: "client",
        limit: 1,
        text: formCheckMessageText(target),
        attachmentExtra: { formCheck: target },
        meta: { formCheckExerciseId: target.exerciseId },
      })
    )
      return;
    formCheckInputRef.current?.click();
  }

  function handleFormCheckFile(e) {
    const file = e.target.files?.[0];
    e.target.value = "";
    const target = formCheckTargetRef.current;
    if (!file || !target) return;
    // View as Client never sends as the client (as before).
    if (!onSendFormCheck) return;
    chatUploads.enqueue({
      kind: "video",
      clientId,
      from: "client",
      file,
      text: formCheckMessageText(target),
      attachmentExtra: { formCheck: target },
      meta: { formCheckExerciseId: target.exerciseId },
    });
  }
  const [swapFor, setSwapFor] = useState(null); // the original exMeta currently being swapped
  const [addExerciseOpen, setAddExerciseOpen] = useState(false);
  const [detailExercise, setDetailExercise] = useState(null); // exercise object shown in the full-screen detail sheet
  const [sessionNoteOpen, setSessionNoteOpen] = useState(false);
  // Cancel with sets entered asks: Save for later / Discard / Keep going
  // (#309) — never leaves an unfinished workout running (and on the Watch)
  // without the client choosing to keep it.
  const [leaveOpen, setLeaveOpen] = useState(false);
  const [confirmLeaveDiscard, setConfirmLeaveDiscard] = useState(false);
  // `finishing` (a prop, backed by useState in the parent) only disables
  // the Complete Workout button once React commits that update — two
  // click dispatches landing in the same task (a touchend/click
  // double-fire for one physical tap) both read the stale "not finishing"
  // render and both call onFinish, firing finishWorkout() twice
  // concurrently. A ref flips synchronously, so the second dispatch in
  // the same beat is dropped before either commit happens — same pattern
  // as the nutrition double-log fixes (addBusyRef/confirmingRef) for the
  // identical race.
  const finishingRef = useRef(false);
  const [resting, setResting] = useState(false);
  const [restTime, setRestTime] = useState(90);
  const [restTotal, setRestTotal] = useState(90);
  const [restLabel, setRestLabel] = useState("");
  const timerRef = useRef(null);
  // The real elapsed-time moment rest ends, not a tick count — a phone
  // backgrounds this tab the moment a client switches apps or locks the
  // screen, and mobile browsers throttle/suspend setInterval while
  // backgrounded, so counting down "one tick per second" silently stalls
  // and loses however long they were away. Deriving remaining time from
  // performance.now() vs this deadline on every tick (and immediately on
  // return) means the timer is always correct regardless of how many
  // ticks the browser actually let through.
  //
  // performance.now() specifically, not Date.now(): Date.now() reads the
  // system wall clock, which phones routinely resync (NTP, timezone/DST)
  // — often right as a backgrounded app wakes back up. A resync landing
  // while this was computed from Date.now() made the "paused" (backgrounded,
  // nothing visibly changing) timer jump to an unrelated, seemingly random
  // value the instant the screen came back, with no actual bug in the
  // countdown logic itself — just the wrong clock source. performance.now()
  // is monotonic: immune to the system clock being adjusted, only ever
  // reflecting real elapsed time.
  const restEndAtRef = useRef(null);

  // The lock-screen "Rest's up" alert (iPhone app) only stays pending while
  // resting — Skip, the timer ending, or leaving the session cancels it.
  useEffect(() => {
    if (!resting) cancelRestNotification();
  }, [resting]);
  useEffect(() => () => cancelRestNotification(), []);

  useEffect(() => {
    if (!resting) return;
    const tick = () => {
      const remaining = Math.max(0, Math.round((restEndAtRef.current - performance.now()) / 1000));
      setRestTime(remaining);
      if (remaining <= 0) {
        setResting(false);
        playTimerDing();
      }
    };
    tick();
    timerRef.current = setInterval(tick, 1000);
    return () => clearInterval(timerRef.current);
  }, [resting]);

  // Catch up instantly the moment the client comes back — otherwise they'd
  // see the stale pre-background number for up to another second until the
  // next interval tick, or (worse) not realize rest already finished while
  // they were away since nothing fired the ding for them.
  //
  // visibilitychange alone isn't enough on the native iOS app: WKWebView
  // doesn't reliably update document.visibilityState when the WHOLE APP
  // (not a browser tab) is backgrounded/foregrounded via the home button
  // or app switcher — there's no page to hide, just the native window
  // losing/regaining focus — so that event can go an entire app session
  // without ever actually firing there, and this catch-up silently never
  // ran. The display then only self-corrected once the throttled
  // setInterval eventually ticked again on its own, which is exactly what
  // looked like "freezing" before it caught up and resumed counting down.
  // window's own focus event is one WKWebView does fire reliably for
  // this — see the session-duration tracker lower in this file
  // (sessionActiveMsRef's sync()), which already uses visibilitychange +
  // window blur/focus together for exactly this reason.
  useEffect(() => {
    function onVisible() {
      if (!resting) return;
      // The tap/unlock that just brought the tab back to "visible" is as
      // close to a real user gesture as this handler ever gets — re-arm
      // right here, before checking whether rest already finished while
      // the client was away, since that's exactly the moment iOS is most
      // likely to have suspended the shared context.
      armRestTimerAudio();
      const remaining = Math.max(0, Math.round((restEndAtRef.current - performance.now()) / 1000));
      setRestTime(remaining);
      if (remaining <= 0) {
        setResting(false);
        playTimerDing();
      }
    }
    function onVisibilityChange() {
      if (document.visibilityState === "visible") onVisible();
    }
    document.addEventListener("visibilitychange", onVisibilityChange);
    window.addEventListener("focus", onVisible);
    return () => {
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("focus", onVisible);
    };
  }, [resting]);

  // Re-arms the shared AudioContext on every real tap anywhere in the
  // session, not just the one tap that started a given rest period — a
  // client who taps around (adjusting a weight, scrolling) while resting
  // keeps the context alive the whole time, so by the time the ding
  // actually needs to fire, iOS has had far fewer chances to have quietly
  // suspended it in the background.
  useEffect(() => {
    document.addEventListener("pointerdown", armRestTimerAudio);
    return () => document.removeEventListener("pointerdown", armRestTimerAudio);
  }, []);

  // Mirrors the parent's `finishing` state back into the ref once a save
  // actually finishes (succeeds and this screen is about to unmount
  // anyway, or fails and control genuinely comes back) — so a failed save
  // can always be retried with a fresh tap, never permanently locked out.
  useEffect(() => {
    if (!finishing) finishingRef.current = false;
  }, [finishing]);

  function handleFinish() {
    if (finishingRef.current) return;
    finishingRef.current = true;
    onFinish?.();
  }

  // The exercises actually being performed this session — the original
  // plan (with any swapped exercises substituted in), plus anything the
  // client inserted mid-session that wasn't in the plan at all.
  const exercisesForSession = useMemo(
    () =>
      daySession.exercises
        // A Rest row (WorkoutEditor.jsx's emptyRest()) has no exerciseId at
        // all — it's a timer placeholder between exercises, not something
        // to log sets against. This list feeds the live set-logging UI
        // directly, so it must never include one: with no exerciseId to
        // resolve, it rendered as a blank "Unknown exercise" card with no
        // sets/reps and nothing to log.
        .filter((exMeta) => !exMeta.isRest)
        .map((exMeta) => {
          const swap = exerciseSwaps[exMeta.exerciseId];
          if (!swap) return exMeta;
          return { ...exMeta, exerciseId: swap.toExerciseId, originalExerciseId: exMeta.exerciseId };
        })
        .concat(extraExercises || []),
    [daySession, exerciseSwaps, extraExercises]
  );

  function addExtraExercise(exercise) {
    setExtraExercises((prev) => [
      ...(prev || []),
      { exerciseId: exercise.id, targetSets: 3, targetReps: 10, targetType: "reps", targetRIR: 2, restSeconds: 90, section: "main" },
    ]);
    setAddExerciseOpen(false);
  }

  function confirmSwap(newExercise, reason) {
    const original = swapFor;
    setExerciseSwaps((prev) => ({
      ...prev,
      [original.exerciseId]: {
        toExerciseId: newExercise.id,
        toName: newExercise.name,
        fromName: exercisesById[original.exerciseId]?.name || "the planned exercise",
        reason,
      },
    }));
    setSwapFor(null);
  }

  function rowsFor(exMeta) {
    const existing = activeLog[exMeta.exerciseId] || [];
    const count = Math.max(exMeta.targetSets, existing.length);
    const out = [];
    for (let i = 0; i < count; i++) {
      out.push(existing[i] || { setNumber: i + 1, weight: "", reps: "", completed: false });
    }
    return out;
  }

  function setField(exerciseId, idx, field, value) {
    setActiveLog((prev) => {
      const arr = [...(prev[exerciseId] || [])];
      while (arr.length <= idx) arr.push({ setNumber: arr.length + 1, weight: "", reps: "", completed: false });
      arr[idx] = { ...arr[idx], [field]: value };
      return { ...prev, [exerciseId]: arr };
    });
  }

  function addSet(exMeta) {
    setActiveLog((prev) => {
      const arr = [...(prev[exMeta.exerciseId] || [])];
      while (arr.length < exMeta.targetSets) arr.push({ setNumber: arr.length + 1, weight: "", reps: "", completed: false });
      arr.push({ setNumber: arr.length + 1, weight: "", reps: "", completed: false });
      return { ...prev, [exMeta.exerciseId]: arr };
    });
  }

  // `logOverride`: the log a Watch set was just written into (#189) — this
  // render's `activeLog` doesn't have it yet.
  function handleBlurKg(exMeta, idx, logOverride) {
    const arr = (logOverride || activeLog)[exMeta.exerciseId] || [];
    const row = arr[idx];
    if (!row) return;
    const reps = parseInt(row.reps, 10);
    if (!reps || isNaN(reps)) return;
    // Weight is legitimately blank/0 for a bodyweight exercise — only reps
    // are required to mark a set complete and check it for a PR. Requiring
    // weight too used to silently skip completion (and PR detection
    // entirely) for every unweighted exercise.
    const weight = row.weight === "" || row.weight == null ? 0 : parseFloat(row.weight);
    if (isNaN(weight)) return;

    // Judged against the true all-time best for this exercise, not just
    // whatever was logged last session — otherwise a weak set could "PR"
    // simply by beating a previous session that was itself below a peak
    // set weeks earlier. No prior best at all (first time ever logging
    // this exercise) counts as a PR too — matching the Progress tab's own
    // Personal Bests card, which treats the first logged set the same way.
    const { bestScore, bestSet, maxWeight } = getBestEverStats(logsForClient, exMeta.exerciseId);
    const score = weight > 0 ? estimate1RM(weight, reps) : reps;

    // getBestEverStats only sees SAVED logs — it has no idea about sets
    // already completed earlier in this same, still-unsaved session. Real
    // bug this fixes: logging progressively heavier sets of one exercise
    // (85kg, 90kg, 95kg) each individually beat the stale saved record, so
    // every one got flagged a PR instead of just the session's actual
    // best set — inflating the in-session trophy count, the finished-
    // workout PR tally, and (since `isPR` is saved verbatim on finish) the
    // 30-day PR count on the Performance Timeline permanently. Folding in
    // every other completed set of this exercise from the current session
    // means only the genuine best-so-far set, saved history included,
    // earns the badge.
    let sessionBestScore = 0;
    let sessionMaxWeight = 0;
    arr.forEach((s, i) => {
      if (i === idx || !s.completed) return;
      const sReps = parseInt(s.reps, 10);
      if (!sReps || isNaN(sReps)) return;
      const sWeight = s.weight === "" || s.weight == null ? 0 : parseFloat(s.weight);
      if (isNaN(sWeight)) return;
      const sScore = sWeight > 0 ? estimate1RM(sWeight, sReps) : sReps;
      if (sScore > sessionBestScore) sessionBestScore = sScore;
      if (sWeight > sessionMaxWeight) sessionMaxWeight = sWeight;
    });
    const hasAnyPriorBest = !!bestSet || sessionBestScore > 0 || sessionMaxWeight > 0;
    const isPR = !hasAnyPriorBest || weight > Math.max(maxWeight, sessionMaxWeight) || score > Math.max(bestScore, sessionBestScore);

    setActiveLog((prev) => {
      const nextSets = [...(prev[exMeta.exerciseId] || [])];
      nextSets[idx] = { ...nextSets[idx], completed: true, isPR };
      const next = { ...prev, [exMeta.exerciseId]: nextSets };
      // Mirrors this set into liveSessions the instant it's marked done —
      // the coach's CoachClientDetail listener is already real-time, so
      // this is the one write that makes a remote session watchable live.
      onLiveUpdate?.(clientId, { label: daySession.label, activeLog: next });
      return next;
    });
  }

  function handleStartRest(exMeta, fromWatch = false) {
    if (!fromWatch) unlockTimerAudio();
    const rest = exMeta.restSeconds ?? 90;
    restEndAtRef.current = performance.now() + rest * 1000;
    setRestTime(rest);
    setRestTotal(rest);
    setRestLabel(exercisesById[exMeta.exerciseId]?.name || "");
    setResting(true);
    scheduleRestNotification(rest, exercisesById[exMeta.exerciseId]?.name);
  }

  // Apple Watch (#189): the Watch shows this workout and logs sets into it
  // through the iPhone app; every Watch action is applied here exactly as a
  // tap on the phone would be. Handled through a ref so the listener always
  // sees this render's log and exercises.
  const watchActionRef = useRef(null);
  watchActionRef.current = (action) => {
    if (action.type === "requestState") return;
    if (alreadyApplied(action.id)) {
      ackWatchAction(action.id);
      return;
    }
    // End workout from the Watch (#307): Complete / Save for later / Cancel,
    // exactly as this screen's own buttons. Run a moment later so a set the
    // Watch logged just before has reached activeLog first.
    if (WATCH_END_ACTIONS.includes(action.type)) {
      ackWatchAction(action.id);
      const type = action.type;
      setTimeout(() => watchEndRef.current?.(type), 400);
      return;
    }
    const exMeta = action.exerciseId ? exercisesForSession.find((e) => e.exerciseId === action.exerciseId) : null;
    if (action.type === "logSet" && exMeta) {
      const applied = applyWatchSet(activeLog, exMeta.exerciseId, action.setIndex, action);
      if (applied) {
        setActiveLog(applied.log);
        handleBlurKg(exMeta, applied.index, applied.log);
      }
    } else if (action.type === "addSet" && exMeta) {
      addSet(exMeta);
    } else if (action.type === "startRest" && exMeta) {
      handleStartRest(exMeta, true);
    } else if (action.type === "skipRest") {
      setResting(false);
    } else if (action.type === "extendRest") {
      if (resting && restEndAtRef.current) addRest15();
    }
    ackWatchAction(action.id);
  };
  useEffect(() => onWatchAction((action) => watchActionRef.current?.(action)), []);
  // The latest render's handlers, for the Watch's end actions (#307).
  const watchEndRef = useRef(null);
  watchEndRef.current = (type) => {
    if (type === "finishWorkout") handleFinish();
    else if (type === "discardWorkout") onDiscard?.();
    else if (type === "saveForLater") saveForLater();
  };
  // The workout stays on the phone (Resume on Home); the Watch goes home.
  function saveForLater() {
    onExit?.();
    clearWatchWorkout("saved");
  }
  // +15s on the rest timer — the phone's button and the Watch's (#310).
  function addRest15() {
    restEndAtRef.current += 15000;
    setRestTime((t) => t + 15);
    setRestTotal((t) => t + 15);
    scheduleRestNotification((restEndAtRef.current - performance.now()) / 1000, restLabel);
  }
  function handleCancel() {
    if (onDiscard && hasEnteredSet(activeLog)) {
      setConfirmLeaveDiscard(false);
      setLeaveOpen(true);
    } else onExit?.();
  }
  const enteredSetCount = Object.values(activeLog || {}).reduce(
    (n, sets) => n + (sets || []).filter((x) => x && x.reps !== "" && x.reps != null).length,
    0
  );

  useEffect(() => {
    if (!watchBridgeAvailable()) return;
    const restMsLeft = resting && restEndAtRef.current ? restEndAtRef.current - performance.now() : 0;
    sendWorkoutToWatch(
      buildWatchWorkout({
        sessionId: daySession.workoutLogId || `${daySession.id || ""}:${daySession.label || ""}`,
        label: daySession.label,
        // The phone's own order (#308): by section, as the screen shows them.
        exercises: sectionedExercises(exercisesForSession).flatMap((group) => group.items.map(({ exMeta }) => exMeta)).map((exMeta) => ({
          id: exMeta.exerciseId,
          name: exercisesById[exMeta.exerciseId]?.name,
          target: `${exMeta.targetSets} × ${formatTargetReps(exMeta)}`,
          timed: exMeta.targetType === "time",
          // The phone's section headings, shown on the Watch too (#310).
          section: exMeta.section || "main",
          restSeconds: exMeta.restSeconds ?? 90,
          rows: rowsFor(exMeta),
          previousSets: getPreviousSets(logsForClient, exMeta.exerciseId),
        })),
        rest: restMsLeft > 0 ? { endsAt: Date.now() + restMsLeft, total: restTotal, label: restLabel } : null,
      })
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeLog, exercisesForSession, resting, restTotal, restLabel, exercisesById, logsForClient]);

  return (
    <FullScreenOverlay>
      <div className={dark ? "fixed inset-0 z-[90] bg-black flex flex-col" : "fixed inset-0 z-[90] bg-white flex flex-col"}>
        <div className={dark ? "flex items-center justify-between px-5 pt-6 pb-3 shrink-0 border-b border-white/5" : "flex items-center justify-between px-5 pt-6 pb-3 shrink-0 border-b border-black/5"}>
          <div className="w-[70px]" />
          <h1 className={dark ? "text-white font-bold text-[17px] truncate px-2" : "text-black font-bold text-[17px] truncate px-2"}>{daySession.label}</h1>
          <div className="flex items-center gap-3">
            <button
              onClick={() => setSessionNoteOpen(true)}
              aria-label={sessionNote ? "Edit session note" : "Add a session note"}
              className={`relative ${dark ? "text-white/60" : "text-black/60"}`}
            >
              <StickyNote size={18} fill={sessionNote ? (dark ? "#FFFFFF33" : "#00000022") : "none"} />
              {sessionNote && (
                <span
                  className="absolute -top-0.5 -right-0.5 w-1.5 h-1.5 rounded-full"
                  style={{ backgroundColor: MEASURE_BLUE }}
                />
              )}
            </button>
            <button
              onClick={handleCancel}
              disabled={finishing}
              className={
                finishing
                  ? dark
                    ? "text-white/25 text-sm font-medium"
                    : "text-black/25 text-sm font-medium"
                  : dark
                    ? "text-white/60 text-sm font-medium"
                    : "text-black/60 text-sm font-medium"
              }
            >
              Cancel
            </button>
          </div>
        </div>
        <div className="flex-1 overflow-y-auto px-2.5 py-4 space-y-5 pb-28">
          <SessionIntelligenceCard exercises={exercisesForSession} exercisesById={exercisesById} logsForClient={logsForClient} dark={dark} />
          {sectionedExercises(exercisesForSession).map((group) => (
            <div key={group.key}>
              {group.showHeader && (
                <p className={dark ? "text-white text-[15px] font-extrabold tracking-wide mb-2.5 mt-2 pb-1.5 border-b border-white/15" : "text-black text-[15px] font-extrabold tracking-wide mb-2.5 mt-2 pb-1.5 border-b border-black/15"}>{group.label.toUpperCase()}</p>
              )}
              <div className="space-y-4">
                {group.items.map(({ exMeta, i }) => {
                  const exercise = exercisesById[exMeta.exerciseId] || { id: exMeta.exerciseId, name: "Unknown exercise" };
                  const swap = exMeta.originalExerciseId ? exerciseSwaps[exMeta.originalExerciseId] : null;
                  return (
                    <ExerciseBlock
                      key={(exMeta.originalExerciseId || exMeta.exerciseId) + i}
                      exMeta={exMeta}
                      exercise={exercise}
                      rows={rowsFor(exMeta)}
                      previousSets={getPreviousSets(logsForClient, exMeta.exerciseId)}
                      onChangeField={(idx, field, value) => setField(exMeta.exerciseId, idx, field, value)}
                      onBlurKg={(idx) => handleBlurKg(exMeta, idx)}
                      onAddSet={() => addSet(exMeta)}
                      note={exerciseNotes[exMeta.exerciseId] || ""}
                      noteOpen={noteOpenFor === exMeta.exerciseId}
                      onToggleNote={() => setNoteOpenFor((cur) => (cur === exMeta.exerciseId ? null : exMeta.exerciseId))}
                      onNoteChange={(value) => setExerciseNotes((prev) => ({ ...prev, [exMeta.exerciseId]: value }))}
                      onNoteSave={(value) => onSaveNote?.(exMeta.exerciseId, value)}
                      swapInfo={swap}
                      onSwap={() => setSwapFor({ exerciseId: exMeta.originalExerciseId || exMeta.exerciseId })}
                      onStartRest={handleStartRest}
                      onOpenDetail={(ex) => setDetailExercise(ex)}
                      onFormCheck={onSendFormCheck && nativeMicAllowed() ? (rows) => startFormCheck(exMeta, exercise.name, rows) : undefined}
                      formCheckStatus={formCheckStatus[exMeta.exerciseId]}
                      onRetryFormCheck={(jobId, permanent) => (permanent ? chatUploads.cancel(jobId) : chatUploads.retry(jobId))}
                      formFeedback={latestFormFeedback(thread, exMeta.exerciseId)}
                    />
                  );
                })}
              </div>
            </div>
          ))}
          <input ref={formCheckInputRef} type="file" accept="video/*" onChange={handleFormCheckFile} className="hidden" />
          <button
            type="button"
            onClick={() => setAddExerciseOpen(true)}
            className={dark ? "w-full flex items-center justify-center gap-2 text-white font-semibold text-sm py-3" : "w-full flex items-center justify-center gap-2 text-black font-semibold text-sm py-3"}
          >
            <Plus size={16} />
            Add Exercise
          </button>
          <PrimaryButton dark={dark} className="w-full" onClick={handleFinish} disabled={finishing}>
            {finishing ? "Saving…" : "Complete Workout"}
          </PrimaryButton>
        </div>

        <SwapExerciseSheet
          exMeta={swapFor}
          exercise={swapFor ? exercisesById[swapFor.exerciseId] : null}
          allExercises={allExercises}
          onClose={() => setSwapFor(null)}
          onConfirm={confirmSwap}
          onSwapInPhase={onSwapInPhase}
        />

        <AddExerciseSheet
          open={addExerciseOpen}
          allExercises={allExercises}
          excludeIds={new Set(exercisesForSession.map((e) => e.exerciseId))}
          onClose={() => setAddExerciseOpen(false)}
          onConfirm={addExtraExercise}
        />

        {detailExercise && (
          <ExerciseDetailSheet exercise={detailExercise} logsForClient={logsForClient} onClose={() => setDetailExercise(null)} />
        )}

        {resting && (
          <RestBar
            restTime={restTime}
            restTotal={restTotal}
            onAdd15={addRest15}
            onSkip={() => setResting(false)}
          />
        )}

        <BottomSheet dark={dark} open={leaveOpen} onClose={() => setLeaveOpen(false)} title="Leave this workout?">
          <p className={dark ? "text-white/60 text-sm mb-5" : "text-black/60 text-sm mb-5"}>
            You've logged {enteredSetCount} set{enteredSetCount === 1 ? "" : "s"}. Save it to finish later, or discard it.
          </p>
          <PrimaryButton
            dark={dark}
            className="w-full mb-2.5"
            onClick={() => {
              setLeaveOpen(false);
              saveForLater();
            }}
          >
            SAVE FOR LATER
          </PrimaryButton>
          <button
            onClick={() => {
              if (confirmLeaveDiscard) {
                setLeaveOpen(false);
                onDiscard?.();
              } else setConfirmLeaveDiscard(true);
            }}
            className="w-full py-3 rounded-full text-sm font-bold tracking-wide text-white"
            style={{ backgroundColor: OVER_RED }}
          >
            {confirmLeaveDiscard ? `TAP AGAIN TO DISCARD ${enteredSetCount} SET${enteredSetCount === 1 ? "" : "S"}` : "DISCARD WORKOUT"}
          </button>
          <button
            onClick={() => setLeaveOpen(false)}
            className={dark ? "w-full py-3 mt-1 text-sm font-medium text-white/60" : "w-full py-3 mt-1 text-sm font-medium text-black/60"}
          >
            Keep going
          </button>
        </BottomSheet>

        {sessionNoteOpen && (
          <SessionNoteScreen
            note={sessionNote}
            onChange={onChangeSessionNote}
            onSave={onSaveSessionNote}
            onClose={() => setSessionNoteOpen(false)}
            logsForClient={logsForClient}
            currentLogId={daySession.workoutLogId}
          />
        )}

        {/* Same CoachChatBubble used everywhere else in the app, just
            mounted here too — WorkoutSession's own root is an opaque
            full-screen overlay (z-[90]) that otherwise completely covers
            the app-level bubble (z-[55]) for the whole session, even
            though that instance is still mounted underneath. Rendering it
            as a child here puts it in this screen's own stacking context
            instead, on top of the session content. ClientApp suppresses
            its own top-level copy while a session is active so there's
            only ever one bubble in the DOM. */}
        {coachUser && <CoachChatBubble coachUser={coachUser} unreadCount={unreadCount} onOpen={onOpenMessages} />}
      </div>
    </FullScreenOverlay>
  );
}

// One note for the whole session (e.g. "felt flat today", "knee a bit sore
// on squats") rather than tied to a specific exercise — same autosave
// pattern as an exercise note, just scoped to the workout as a whole.
// "Other Notes" below it surfaces past sessions' notes for context, same
// idea as Trainerize's in-session Notes screen.
function SessionNoteScreen({ note, onChange, onSave, onClose, logsForClient, currentLogId }) {
  const dark = useClientDark();
  const [editing, setEditing] = useState(false);
  const [status, setStatus] = useState("idle");
  const saveTimeout = useRef(null);
  const statusResetRef = useRef(null);

  const otherNotes = useMemo(
    () =>
      (logsForClient || [])
        .filter((l) => l.sessionNote && l.id !== currentLogId)
        .sort((a, b) => b.date - a.date),
    [logsForClient, currentLogId]
  );

  function handleChange(value) {
    onChange(value);
    setStatus("saving");
    if (saveTimeout.current) clearTimeout(saveTimeout.current);
    if (statusResetRef.current) clearTimeout(statusResetRef.current);
    saveTimeout.current = setTimeout(() => {
      onSave?.(value);
      setStatus("saved");
      statusResetRef.current = setTimeout(() => setStatus("idle"), 1500);
    }, 500);
  }

  function finishEditing() {
    if (saveTimeout.current) clearTimeout(saveTimeout.current);
    onSave?.(note || "");
    setStatus("idle");
    setEditing(false);
  }

  return (
    <FullScreenOverlay>
      <div className={dark ? "fixed inset-0 z-[115] bg-black flex flex-col overflow-y-auto" : "fixed inset-0 z-[115] bg-white flex flex-col overflow-y-auto"}>
        <div className="flex items-center justify-between px-5 pt-6 pb-3 shrink-0">
          <button onClick={editing ? finishEditing : onClose} className={dark ? "text-white/60 -ml-1" : "text-black/60 -ml-1"}>
            {editing ? <ChevronLeft size={24} /> : <X size={22} />}
          </button>
          <h1 className={dark ? "text-white font-bold text-[17px]" : "text-black font-bold text-[17px]"}>Notes</h1>
          <div className="w-[24px]" />
        </div>

        <div className="px-5 pb-10">
          <p className={dark ? "text-white/40 text-xs font-semibold tracking-wide mb-2 mt-2" : "text-black/40 text-xs font-semibold tracking-wide mb-2 mt-2"}>
            THIS WORKOUT'S NOTE
          </p>

          {editing ? (
            <div>
              <textarea
                value={note || ""}
                onChange={(e) => handleChange(e.target.value)}
                placeholder="Add a note about this workout…"
                rows={5}
                autoFocus
                className={dark ? "w-full bg-black border border-white/15 rounded-xl px-3.5 py-2.5 text-white text-[14px] outline-none focus:border-white/30 placeholder:text-white/25 resize-none" : "w-full bg-white border border-black/15 rounded-xl px-3.5 py-2.5 text-black text-[14px] outline-none focus:border-black/30 placeholder:text-black/25 resize-none"}
              />
              <p className="text-[11px] mt-1.5 px-0.5" style={{ color: status === "saved" ? "#16A34A" : dark ? "rgba(255,255,255,0.3)" : "rgba(10,10,11,0.3)" }}>
                {status === "saving" ? "Saving…" : status === "saved" ? "Saved ✓" : "Autosaves as you type — only visible to your coach"}
              </p>
              <PrimaryButton dark={dark} className="w-full mt-4" onClick={finishEditing}>
                Done
              </PrimaryButton>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setEditing(true)}
              className={dark ? "w-full flex items-start gap-3 py-3 border-b border-white/8 text-left" : "w-full flex items-start gap-3 py-3 border-b border-black/8 text-left"}
            >
              <div className={dark ? "w-9 h-9 rounded-lg bg-white/8 flex items-center justify-center shrink-0" : "w-9 h-9 rounded-lg bg-black/5 flex items-center justify-center shrink-0"}>
                <StickyNote size={16} style={{ color: MEASURE_BLUE }} />
              </div>
              {note ? (
                <p className={dark ? "text-white/85 text-sm leading-relaxed pt-1.5" : "text-black/85 text-sm leading-relaxed pt-1.5"}>{note}</p>
              ) : (
                <p className={dark ? "text-white/35 text-sm leading-relaxed pt-1.5" : "text-black/35 text-sm leading-relaxed pt-1.5"}>
                  Tap here to add a note about this workout. It's only visible to your coach.
                </p>
              )}
            </button>
          )}

          {!editing && otherNotes.length > 0 && (
            <>
              <p className={dark ? "text-white/40 text-xs font-semibold tracking-wide mb-2 mt-7" : "text-black/40 text-xs font-semibold tracking-wide mb-2 mt-7"}>
                OTHER NOTES
              </p>
              <div>
                {otherNotes.map((log) => (
                  <div key={log.id} className={dark ? "flex items-start gap-3 py-3 border-b border-white/8" : "flex items-start gap-3 py-3 border-b border-black/8"}>
                    <div className={dark ? "w-9 h-9 rounded-lg bg-white/8 flex items-center justify-center shrink-0" : "w-9 h-9 rounded-lg bg-black/5 flex items-center justify-center shrink-0"}>
                      <StickyNote size={16} className={dark ? "text-white/40" : "text-black/40"} />
                    </div>
                    <div className="min-w-0">
                      <p className={dark ? "text-white/40 text-xs font-medium" : "text-black/40 text-xs font-medium"}>{log.dayLabel || "Workout"}</p>
                      <p className={dark ? "text-white/85 text-sm leading-relaxed mt-0.5 line-clamp-2" : "text-black/85 text-sm leading-relaxed mt-0.5 line-clamp-2"}>{log.sessionNote}</p>
                      <p className={dark ? "text-white/30 text-[11px] mt-1" : "text-black/30 text-[11px] mt-1"}>
                        Added {new Date(log.date).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" })}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      </div>
    </FullScreenOverlay>
  );
}

function WorkoutSummary({
  daySession,
  activeLog,
  durationMin = 0,
  durationSec = 0,
  proteinTarget = 0,
  proteinSoFar = 0,
  onDone,
}) {
  const dark = useClientDark();
  const allSets = Object.values(activeLog).flat();
  const totalVolume = allSets.reduce((a, s) => a + s.weight * s.reps, 0);
  const totalSets = allSets.length;
  const prCount = allSets.filter((s) => s.isPR).length;
  const calories = estimateCalories(totalVolume, durationMin);
  const proteinRemaining = Math.max(0, Math.round(proteinTarget - proteinSoFar));

  return (
    <FullScreenOverlay>
      <div className={dark ? "fixed inset-0 z-[90] bg-black flex flex-col items-center justify-center px-6 text-center overflow-y-auto py-10" : "fixed inset-0 z-[90] bg-white flex flex-col items-center justify-center px-6 text-center overflow-y-auto py-10"}>
        <Logo variant="mark" tone="black" className="h-8 w-auto opacity-70 mb-1.5" />
        <Tagline tone="white" className="mb-6" />
        <div className={dark ? "w-20 h-20 rounded-full bg-white/10 border border-white/15 flex items-center justify-center mb-5" : "w-20 h-20 rounded-full bg-black/10 border border-black/15 flex items-center justify-center mb-5"}>
          <Check size={36} className={dark ? "text-white" : "text-black"} strokeWidth={3} />
        </div>
        <p className={dark ? "text-white/40 text-xs tracking-widest font-semibold" : "text-black/40 text-xs tracking-widest font-semibold"}>WORKOUT COMPLETE</p>
        <h2 className={dark ? "text-white text-3xl font-bold mt-1" : "text-black text-3xl font-bold mt-1"}>{daySession.label}</h2>
        <p className={dark ? "text-white text-4xl font-bold tabular-nums mt-6" : "text-black text-4xl font-bold tabular-nums mt-6"}>
          {durationMin}:{String(durationSec).padStart(2, "0")}
        </p>

        <div className="grid grid-cols-2 gap-3 w-full max-w-sm mt-6">
          <div className={dark ? "bg-[#1C1C1C] rounded-2xl p-4 border border-white/8" : "bg-[#F7F7F8] rounded-2xl p-4 border border-black/5"}>
            <p className={dark ? "text-white text-xl font-bold" : "text-black text-xl font-bold"}>{totalSets}</p>
            <p className={dark ? "text-white/40 text-xs mt-0.5" : "text-black/40 text-xs mt-0.5"}>Sets completed</p>
          </div>
          <div className={dark ? "bg-[#1C1C1C] rounded-2xl p-4 border border-white/8" : "bg-[#F7F7F8] rounded-2xl p-4 border border-black/5"}>
            <p className={dark ? "text-white text-xl font-bold" : "text-black text-xl font-bold"}>{totalVolume.toLocaleString()} kg</p>
            <p className={dark ? "text-white/40 text-xs mt-0.5" : "text-black/40 text-xs mt-0.5"}>Total volume</p>
          </div>
          <div className={dark ? "bg-[#1C1C1C] rounded-2xl p-4 border border-white/8" : "bg-[#F7F7F8] rounded-2xl p-4 border border-black/5"}>
            <p className={dark ? "text-white text-xl font-bold" : "text-black text-xl font-bold"}>{calories}</p>
            <p className={dark ? "text-white/40 text-xs mt-0.5" : "text-black/40 text-xs mt-0.5"}>Calories burned</p>
          </div>
          <div className={dark ? "bg-[#1C1C1C] rounded-2xl p-4 border border-white/8" : "bg-[#F7F7F8] rounded-2xl p-4 border border-black/5"}>
            <p className={dark ? "text-xl font-bold text-white" : "text-xl font-bold text-black"}>{prCount} new</p>
            <p className={dark ? "text-white/40 text-xs mt-0.5" : "text-black/40 text-xs mt-0.5"}>Personal records</p>
          </div>
        </div>

        <div className={dark ? "w-full max-w-sm mt-6 flex items-start gap-3 bg-white/[0.03] border border-white/8 rounded-xl px-3.5 py-3 text-left" : "w-full max-w-sm mt-6 flex items-start gap-3 bg-black/[0.03] border border-black/8 rounded-xl px-3.5 py-3 text-left"}>
          <Utensils size={18} className={dark ? "text-white/50 shrink-0 mt-0.5" : "text-black/50 shrink-0 mt-0.5"} />
          <div>
            <p className={dark ? "text-white/40 text-[10px] font-bold tracking-widest" : "text-black/40 text-[10px] font-bold tracking-widest"}>NEXT OBJECTIVE</p>
            <p className={dark ? "text-white text-sm font-semibold mt-0.5" : "text-black text-sm font-semibold mt-0.5"}>
              {proteinRemaining > 0 ? `Hit your protein target — ${proteinRemaining}g to go today.` : "Protein target hit — now prioritize recovery."}
            </p>
            <p className={dark ? "text-white/45 text-[13px] mt-0.5 leading-snug" : "text-black/45 text-[13px] mt-0.5 leading-snug"}>Refuel, hydrate, and get good sleep tonight to lock in today's session.</p>
          </div>
        </div>

        <button onClick={onDone} className={dark ? "w-full max-w-sm mt-4 bg-white text-black font-bold py-4 rounded-2xl" : "w-full max-w-sm mt-4 bg-black text-white font-bold py-4 rounded-2xl"}>
          DONE
        </button>
      </div>
    </FullScreenOverlay>
  );
}

/* ============================================================================
   WORKOUTS TAB
============================================================================ */

const CARDIO_ACTIVITIES = [
  { id: "running", label: "Running", icon: Footprints },
  { id: "cycling", label: "Cycling", icon: Activity },
  { id: "swimming", label: "Swimming", icon: Droplet },
  { id: "walking", label: "Walking", icon: Footprints },
  { id: "rowing", label: "Rowing", icon: Activity },
  { id: "hiking", label: "Hiking", icon: Footprints },
  { id: "other", label: "Other", icon: Sparkles },
];

// `initial` (an already-logged session's cardio) opens it for editing.
function LogCardioSheet({ open, onClose, onSave, initial }) {
  const dark = useClientDark();
  const [activityId, setActivityId] = useState("running");
  const [duration, setDuration] = useState(30);
  const [distance, setDistance] = useState(0);
  const [caloriesBurned, setCaloriesBurned] = useState(0);

  useEffect(() => {
    if (open) {
      setActivityId(CARDIO_ACTIVITIES.some((a) => a.id === initial?.activityId) ? initial.activityId : "running");
      setDuration(initial ? Number(initial.durationMin) || 0 : 30);
      setDistance(initial ? Number(initial.distanceKm) || 0 : 0);
      setCaloriesBurned(initial ? Number(initial.caloriesBurned) || 0 : 0);
    }
  }, [open, initial]);

  function save() {
    const activity = CARDIO_ACTIVITIES.find((a) => a.id === activityId);
    onSave({
      activityId,
      activityLabel: activity.label,
      durationMin: duration,
      distanceKm: distance,
      caloriesBurned: caloriesBurned > 0 ? caloriesBurned : null,
    });
  }

  return (
    <BottomSheet dark={dark} open={open} onClose={onClose} title={initial ? "Edit Activity" : "Log Activity"}>
      <p className={dark ? "text-white/40 text-xs tracking-wide mb-2" : "text-black/40 text-xs tracking-wide mb-2"}>ACTIVITY</p>
      <div className="grid grid-cols-3 gap-2 mb-5">
        {CARDIO_ACTIVITIES.map((a) => {
          const Icon = a.icon;
          const active = activityId === a.id;
          return (
            <button
              key={a.id}
              onClick={() => setActivityId(a.id)}
              className={`flex flex-col items-center gap-1.5 py-3 rounded-xl text-xs font-medium transition-colors ${
                active ? (dark ? "bg-white text-black" : "bg-black text-white") : dark ? "bg-white/5 text-white/60" : "bg-black/5 text-black/60"
              }`}
            >
              <Icon size={17} />
              {a.label}
            </button>
          );
        })}
      </div>

      <div className="grid grid-cols-2 gap-3 mb-3">
        <NumberStepper dark={dark} label="DURATION (MIN)" value={duration} setValue={setDuration} step={5} min={0} />
        <NumberStepper dark={dark} label="DISTANCE (KM)" value={distance} setValue={setDistance} step={0.5} min={0} />
      </div>
      <div className="mb-5">
        <NumberStepper dark={dark} label="CALORIES BURNED (OPTIONAL)" value={caloriesBurned} setValue={setCaloriesBurned} step={25} min={0} />
      </div>

      <PrimaryButton dark={dark} className="w-full" disabled={duration <= 0} onClick={save}>
        <Check size={16} /> {initial ? "SAVE CHANGES" : "LOG ACTIVITY"}
      </PrimaryButton>
    </BottomSheet>
  );
}


function ClientPhaseHistorySheet({ open, onClose, phases, currentId, selectedId, onSelect }) {
  const dark = useClientDark();
  return (
    <BottomSheet dark={dark} open={open} onClose={onClose} title="Training Phases">
      {phases.length === 0 ? (
        <p className={dark ? "text-white/30 text-sm text-center py-6" : "text-black/30 text-sm text-center py-6"}>No phases yet.</p>
      ) : (
        <div className="space-y-1.5">
          {phases.map((p) => (
            <button
              key={p.id}
              onClick={() => onSelect(p.id)}
              className={`w-full text-left px-4 py-3 rounded-xl transition-colors ${
                p.id === selectedId ? (dark ? "bg-white/8" : "bg-black/8") : dark ? "hover:bg-white/[0.03]" : "hover:bg-black/[0.03]"
              }`}
            >
              <div className="flex items-center gap-2">
                <p className={dark ? "text-white text-sm font-medium flex-1 truncate" : "text-black text-sm font-medium flex-1 truncate"}>{p.name}</p>
                {p.id === currentId && (
                  <span className={dark ? "text-[10px] font-bold text-black bg-white px-2 py-0.5 rounded-full shrink-0" : "text-[10px] font-bold text-white bg-black px-2 py-0.5 rounded-full shrink-0"}>CURRENT</span>
                )}
              </div>
              <p className={dark ? "text-white/35 text-xs mt-0.5" : "text-black/35 text-xs mt-0.5"}>
                {new Date(p.startDate).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })}
                {p.endDate
                  ? ` – ${new Date(p.endDate).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })}`
                  : ""}
              </p>
            </button>
          ))}
        </div>
      )}
    </BottomSheet>
  );
}

// Read-only mirror of the coach's own Training Program view — same phase
// (name/dates/description) + workout-list structure, just without any
// edit/add/schedule controls, which stay coach-only.
function ClientProgramTab({ header = null, onPreviewDay, showToast, todayLabel = null }) {
  const dark = useClientDark();
  const { db, currentUser, viewingAsClient, updateClientPhase } = useApp();
  const phases = (db.clientPhases || {})[currentUser.id] || [];
  const logsForPhase = db.workoutLogs[currentUser.id] || [];
  const scheduledForPhase = (db.scheduledWorkouts || {})[currentUser.id] || [];
  const sorted = [...phases].sort((a, b) => a.startDate.localeCompare(b.startDate));
  const todayStr = localDateKey();
  const current = getCurrentPhase(phases, todayStr);
  const [selectedId, setSelectedId] = useState(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [libraryPickerOpen, setLibraryPickerOpen] = useState(false);
  const [editingWorkout, setEditingWorkout] = useState(null); // { dayIndex, day }

  if (phases.length === 0) {
    return (
      <div className="flex flex-col gap-3.5">
        {header}
        <p className={`mx-2.5 px-1 text-[13px] ${dark ? "text-white/70" : "text-black/60"}`}>No training program set up yet — your coach will assign one soon.</p>
      </div>
    );
  }

  const phase = phases.find((p) => p.id === selectedId) || current || sorted[sorted.length - 1];
  const days = phase?.weeks?.[0]?.days || [];

  const completion = computePhaseCompletion(logsForPhase, scheduledForPhase, phase.startDate, phase.endDate);

  // Add/Import only matter to the coach browsing "as" this client — a real
  // client's program stays coach-managed, same as everywhere else in the app.
  function addWorkout() {
    if (!phase) return;
    const newDay = { id: `d_${Date.now()}`, label: `Workout ${days.length + 1}`, muscleGroups: [], exercises: [] };
    setEditingWorkout({ dayIndex: days.length, day: newDay });
  }

  function addWorkoutFromLibrary(masterWorkout) {
    if (!phase) return;
    const copiedExercises = JSON.parse(JSON.stringify(masterWorkout.exercises || [])).map((ex) => ({
      ...ex,
      addedAt: Date.now(),
    }));
    const newDay = {
      id: `d_${Date.now()}`,
      label: masterWorkout.label,
      muscleGroups: masterWorkout.muscleGroups || [],
      exercises: copiedExercises,
      instructions: masterWorkout.instructions || "",
    };
    setEditingWorkout({ dayIndex: days.length, day: newDay });
    setLibraryPickerOpen(false);
  }

  async function saveWorkout(day) {
    if (!phase || !editingWorkout) return;
    const isNewDay = editingWorkout.dayIndex >= days.length;
    const nextDays = [...days];
    if (!isNewDay) nextDays[editingWorkout.dayIndex] = day;
    else nextDays.push(day);
    try {
      await localFirst(updateClientPhase(currentUser.id, phase.id, { weeks: [{ ...(phase.weeks?.[0] || { id: "w1", label: "Week 1" }), days: nextDays }] }), { label: "workout" });
      setEditingWorkout(null);
      showToast?.("Workout saved");
    } catch (err) {
      showToast?.(err.message || "Couldn't save that workout — check your connection and try again", true);
    }
  }

  // The next few scheduled workouts after today, straight from the
  // client's calendar.
  const upNext = scheduledForPhase
    .filter((w) => w.date > todayStr)
    .sort((x, y) => x.date.localeCompare(y.date))
    .slice(0, 3);

  return (
    <div className="flex flex-col gap-4">
      {header}
      <TrainingPhaseCard phase={phase} isCurrent={phase.id === current?.id} completion={completion} todayKey={todayStr} onPhases={() => setHistoryOpen(true)} dark={dark} />

      <section aria-label="Workouts in this phase" className="mx-2.5 rounded-[22px] px-4 pt-3 pb-2 flex flex-col" style={clientLook(dark).card} data-testid="training-phase-workouts">
        <div className="flex items-baseline justify-between pb-2 border-b" style={{ borderColor: clientLook(dark).line }}>
          <h3 className={`text-[13px] font-semibold ${dark ? "text-white" : "text-black"}`}>Workouts in this phase</h3>
          {days.length > 0 && <span className={`text-[10px] font-semibold tabular-nums ${dark ? "text-white/60" : "text-black/55"}`}>{String(days.length).padStart(2, "0")}</span>}
        </div>
        {days.length === 0 ? (
          <p className={`text-[12px] py-4 ${dark ? "text-white/50" : "text-black/50"}`}>No workouts added to this phase yet.</p>
        ) : (
          days.map((d, i) => <TrainingWorkoutRow key={d.id || i} index={i} day={d} isToday={!!todayLabel && phase.id === current?.id && d.label === todayLabel} onClick={() => onPreviewDay(d)} dark={dark} />)
        )}
        {viewingAsClient && (
          <div className="grid grid-cols-2 gap-2 pt-0.5">
            <button onClick={addWorkout} className={`h-10 rounded-[14px] border border-dashed flex items-center justify-center gap-1.5 text-[10px] font-semibold tracking-[0.12em] ${dark ? "border-white/30 text-white" : "border-black/25 text-black"}`}>
              <Plus size={14} /> ADD WORKOUT
            </button>
            <button onClick={() => setLibraryPickerOpen(true)} className={`h-10 rounded-[14px] border border-dashed flex items-center justify-center gap-1.5 text-[10px] font-semibold tracking-[0.12em] ${dark ? "border-white/30 text-white" : "border-black/25 text-black"}`}>
              <Upload size={14} /> IMPORT
            </button>
          </div>
        )}
      </section>

      {upNext.length > 0 && (
        <section aria-label="Up next" className="mx-2.5 rounded-[22px] px-4 pt-3 pb-2 flex flex-col" style={clientLook(dark).card} data-testid="training-up-next">
          <div className="flex items-baseline justify-between pb-2 border-b" style={{ borderColor: clientLook(dark).line }}>
            <h3 className={`text-[13px] font-semibold ${dark ? "text-white" : "text-black"}`}>Up next</h3>
            <span className={`text-[10px] font-medium ${dark ? "text-white/50" : "text-black/45"}`}>From your calendar</span>
          </div>
          {upNext.map((w) => (
            <TrainingUpNextRow key={w.id || w.date} workout={w} onClick={() => onPreviewDay(w)} dark={dark} />
          ))}
        </section>
      )}

      <ClientPhaseHistorySheet
        open={historyOpen}
        onClose={() => setHistoryOpen(false)}
        phases={sorted}
        currentId={current?.id}
        selectedId={phase.id}
        onSelect={(id) => {
          setSelectedId(id);
          setHistoryOpen(false);
        }}
      />

      {viewingAsClient && (
        <>
          {editingWorkout && (
            <React.Suspense fallback={null}>
            <WorkoutEditor
              open
              day={editingWorkout.day}
              exercises={db.exercises}
              onClose={() => setEditingWorkout(null)}
              onSave={saveWorkout}
              showToast={showToast}
            />
            </React.Suspense>
          )}
          <BottomSheet dark={dark} open={libraryPickerOpen} onClose={() => setLibraryPickerOpen(false)} title="Add from Workout Library">
            {(db.masterWorkouts || []).length === 0 ? (
              <p className={`text-sm text-center py-6 ${dark ? "text-white/40" : "text-black/30"}`}>No workout templates yet — build some in Library → Workouts.</p>
            ) : (
              <div className="space-y-2 max-h-[60vh] overflow-y-auto">
                {(db.masterWorkouts || []).map((w) => (
                  <button
                    key={w.id}
                    onClick={() => addWorkoutFromLibrary(w)}
                    className={`w-full flex items-center gap-3 border rounded-xl px-3.5 py-3 text-left transition-colors ${dark ? "bg-white/[0.04] border-white/10" : "bg-black/[0.03] hover:bg-black/[0.06] border-black/8"}`}
                  >
                    <div className="w-9 h-9 rounded-lg bg-blue-50 border border-blue-100 flex items-center justify-center shrink-0">
                      <Dumbbell size={15} className="text-blue-500" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className={`font-semibold text-sm truncate ${dark ? "text-white" : "text-black"}`}>{w.label}</p>
                      <p className={`text-xs truncate ${dark ? "text-white/45" : "text-black/35"}`}>
                        {countExercises(w.exercises)} exercise{countExercises(w.exercises) === 1 ? "" : "s"}
                        {w.muscleGroups?.length ? ` · ${w.muscleGroups.join(", ")}` : ""}
                      </p>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </BottomSheet>
        </>
      )}
    </div>
  );
}

// One tappable row in the Training tab's open lists (icon, label, chevron).
function TrainingActionRow({ icon: Icon, label, onClick, accent = false }) {
  // Glass icon tile (#271).
  const dark = useClientDark();
  return (
    <button
      type="button"
      onClick={onClick}
      className={`w-full flex items-center gap-3.5 min-h-[60px] py-2 text-left border-b active:opacity-70 transition-opacity ${dark ? "border-white/[0.14]" : "border-black/10"}`}
    >
      <span className="w-11 h-11 rounded-xl flex items-center justify-center shrink-0" style={trainingGlass(dark)}>
        <Icon size={18} className={accent ? (dark ? "text-blue-400" : "text-blue-600") : dark ? "text-white/80" : "text-black/80"} />
      </span>
      <span className={`flex-1 text-[14px] font-semibold ${accent ? (dark ? "text-blue-400" : "text-blue-600") : dark ? "text-white" : "text-black"}`}>{label}</span>
      <ChevronRight size={16} className={dark ? "text-white/30 shrink-0" : "text-black/30 shrink-0"} />
    </button>
  );
}

export function WorkoutsScreen({ runningSession = null, todaySession: scheduledToday, todayScheduledEntry, scheduledWorkoutsByDate, activeLog, completedOnDate, onStart, onDiscardWorkout, onViewWorkout, onPreviewWorkout, logsForClient, exercisesById, onLogCardio, dbReady, showToast }) {
  const dark = useClientDark();
  // #276: Today shows the workout in progress, whichever day it was for.
  const todaySession = runningSession || scheduledToday;
  const { db, currentUser, viewingAsClient, saveScheduledWorkout, deleteScheduledWorkoutById } = useApp();
  const [cardioOpen, setCardioOpen] = useState(false);
  // Coach-only (View as Client): build a one-off "workout of the day" or
  // edit/move today's scheduled workout. Saved as an ordinary scheduled
  // workout on the client's calendar, so starting it, logging sets, PBs,
  // history and calendar drag/move all behave exactly like any other day.
  const [wodPickerOpen, setWodPickerOpen] = useState(false);
  const [wodEditing, setWodEditing] = useState(null); // { day, previousId } while the editor is open
  const [wodRemoveOpen, setWodRemoveOpen] = useState(false);
  const todayStr = localDateKey();

  function startWod(template) {
    const exercisesCopy = template ? JSON.parse(JSON.stringify(template.exercises || [])).map((ex) => ({ ...ex, addedAt: Date.now() })) : [];
    setWodEditing({
      previousId: null,
      day: {
        id: `wod_${Date.now()}`,
        date: todayStr,
        label: template?.label || "Workout of the Day",
        muscleGroups: template?.muscleGroups || [],
        instructions: template?.instructions || "",
        exercises: exercisesCopy,
        wod: true,
      },
    });
    setWodPickerOpen(false);
  }

  function editScheduled(entry) {
    setWodEditing({
      previousId: entry.id,
      day: {
        id: entry.id,
        date: entry.date,
        label: entry.label,
        muscleGroups: entry.muscleGroups || [],
        instructions: entry.instructions || "",
        exercises: entry.exercises || [],
        wod: !!entry.wod,
      },
    });
  }

  // Warns before a save would replace a different workout already on that
  // date — each calendar day holds one scheduled workout per client.
  function dateHint(date) {
    if (!date || !wodEditing) return "";
    const existing = scheduledWorkoutsByDate?.[date];
    if (!existing || existing.id === wodEditing.previousId) return "";
    return `This will replace "${existing.label}" already scheduled for this date.`;
  }

  async function saveWod(day) {
    try {
      await saveScheduledWorkout(currentUser.id, {
        previousId: wodEditing?.previousId || null,
        date: day.date,
        label: day.label,
        muscleGroups: day.muscleGroups,
        exercises: day.exercises,
        instructions: day.instructions,
        wod: day.wod,
      });
      const moved = wodEditing?.previousId && day.date !== wodEditing.day.date;
      setWodEditing(null);
      showToast?.(
        moved
          ? `Moved to ${new Date(day.date + "T00:00:00").toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" })}`
          : day.date === todayStr
          ? "Workout saved for today"
          : `Workout saved for ${new Date(day.date + "T00:00:00").toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" })}`
      );
    } catch (err) {
      // Editor stays open (wodEditing untouched) so nothing built is lost.
      showToast?.(err.message || "Couldn't save that workout — check your connection and try again", true);
    }
  }

  const canEditToday = viewingAsClient && todayScheduledEntry && !completedOnDate;
  // #279 (owner): no Today tab any more — Training is "Your Program" only,
  // built like Home: the top bar, a Home-style heading, the program. Log a
  // cardio session and View as Client's coach actions sit under it.
  const L = clientLook(dark);
  const header = (
    <div>
      <TabHeader label="Your Program" dark={dark} />
      <div className="px-2.5 mt-1" data-testid="training-heading">
        <p className="text-[9px] font-semibold tracking-[0.22em] uppercase" style={{ color: L.ink }}>
          Training
        </p>
        <p className="text-[22px] leading-tight font-bold tracking-[-0.03em]" style={{ color: L.ink }}>
          Your Program
        </p>
      </div>
    </div>
  );
  return (
    <TrainingBackdrop dark={dark}>
    <div className="pb-28 flex flex-col gap-4">
      <ClientProgramTab header={header} onPreviewDay={onPreviewWorkout} showToast={showToast} todayLabel={todaySession?.label || null} />
      <div className="mx-2.5 rounded-[22px] px-4" style={{ ...L.card, color: L.ink }} data-testid="training-actions">
        {canEditToday && (
          <>
            <TrainingActionRow icon={Edit3} label="Edit / move today's workout" onClick={() => editScheduled(todayScheduledEntry)} />
            <TrainingActionRow icon={X} label="Remove today's workout" onClick={() => setWodRemoveOpen(true)} />
          </>
        )}
        {viewingAsClient && <TrainingActionRow icon={Plus} label="Create workout of the day" accent onClick={() => setWodPickerOpen(true)} />}
        <TrainingActionRow icon={Footprints} label="Log a cardio session" onClick={() => setCardioOpen(true)} />
      </div>

      {viewingAsClient && (
        <>
          <BottomSheet dark={dark} open={wodPickerOpen} onClose={() => setWodPickerOpen(false)} title="Workout of the Day">
            <div className="space-y-2 max-h-[65vh] overflow-y-auto">
              <button
                onClick={() => startWod(null)}
                className={`w-full flex items-center gap-3 border rounded-xl px-2.5 py-3 text-left transition-colors ${dark ? "bg-blue-500/10 border-blue-400/30" : "bg-blue-50 hover:bg-blue-100 border-blue-100"}`}
              >
                <div className="w-9 h-9 rounded-lg bg-blue-600 flex items-center justify-center shrink-0">
                  <Plus size={16} className="text-white" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className={`font-semibold text-sm ${dark ? "text-white" : "text-black"}`}>Build from scratch</p>
                  <p className={`text-xs ${dark ? "text-white/50" : "text-black/40"}`}>Pick exercises, sets and reps</p>
                </div>
              </button>
              {(db.masterWorkouts || []).length > 0 && (
                <p className={`text-[11px] font-semibold tracking-wide pt-2 px-1 ${dark ? "text-white/50" : "text-black/40"}`}>OR START FROM YOUR LIBRARY</p>
              )}
              {(db.masterWorkouts || []).map((w) => (
                <button
                  key={w.id}
                  onClick={() => startWod(w)}
                  className={`w-full flex items-center gap-3 border rounded-xl px-2.5 py-3 text-left transition-colors ${dark ? "bg-white/[0.04] border-white/10" : "bg-black/[0.03] hover:bg-black/[0.06] border-black/8"}`}
                >
                  <div className="w-9 h-9 rounded-lg bg-blue-50 border border-blue-100 flex items-center justify-center shrink-0">
                    <Dumbbell size={15} className="text-blue-500" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className={`font-semibold text-sm truncate ${dark ? "text-white" : "text-black"}`}>{w.label}</p>
                    <p className={`text-xs truncate ${dark ? "text-white/45" : "text-black/35"}`}>
                      {countExercises(w.exercises)} exercise{countExercises(w.exercises) === 1 ? "" : "s"}
                      {w.muscleGroups?.length ? ` · ${w.muscleGroups.join(", ")}` : ""}
                    </p>
                  </div>
                </button>
              ))}
            </div>
          </BottomSheet>

          {wodEditing && (
            <React.Suspense fallback={null}>
            <WorkoutEditor
              open
              day={wodEditing.day}
              exercises={db.exercises}
              onClose={() => setWodEditing(null)}
              onSave={saveWod}
              showToast={showToast}
              showDate
              dateHint={dateHint}
            />
            </React.Suspense>
          )}

          <BottomSheet dark={dark} open={wodRemoveOpen} onClose={() => setWodRemoveOpen(false)} title="Remove today's workout?">
            <div className="space-y-4">
              <p className={`text-sm leading-snug ${dark ? "text-white/65" : "text-black/60"}`}>
                Takes {todayScheduledEntry?.label ? `"${todayScheduledEntry.label}"` : "this workout"} off {currentUser.name?.split(" ")[0] || "the client"}'s calendar for today. Logged sessions and PBs aren't affected.
              </p>
              <div className="flex gap-3">
                <button
                  onClick={() => {
                    if (todayScheduledEntry) deleteScheduledWorkoutById(todayScheduledEntry.id);
                    setWodRemoveOpen(false);
                    showToast?.("Workout removed");
                  }}
                  className="flex-1 bg-red-600 text-white text-sm font-semibold py-3 rounded-xl"
                >
                  Remove
                </button>
                <button onClick={() => setWodRemoveOpen(false)} className={`flex-1 text-sm font-semibold py-3 rounded-xl ${dark ? "bg-white/10 text-white/80" : "bg-black/8 text-black/70"}`}>
                  Cancel
                </button>
              </div>
            </div>
          </BottomSheet>
        </>
      )}

      <LogCardioSheet
        open={cardioOpen}
        onClose={() => setCardioOpen(false)}
        onSave={(cardio) => {
          onLogCardio(cardio);
          setCardioOpen(false);
        }}
      />
    </div>
    </TrainingBackdrop>
  );
}

/* ============================================================================
   NUTRITION TAB
============================================================================ */

// Swipe (or drag) a row left past the threshold to delete it — reveals a red
// trash affordance underneath as it moves. Works with touch and mouse alike
// since it's built on pointer events.
export function SwipeableRow({ onDelete, children, rounded = "rounded-lg" }) {
  const dark = useClientDark();
  const [dragX, setDragX] = useState(0);
  const [dragging, setDragging] = useState(false);
  // Swiping already moves the row off-screen before the delete it triggers
  // has actually confirmed — the whole point is for it to feel instant.
  // But `onDelete` is a real network write that can fail (offline,
  // contention, a rejected transaction), and nothing used to resync this
  // row's position with that outcome: a failed delete left it permanently
  // swiped away — blank, taking up space, impossible to tell apart from a
  // frozen app — while the underlying entry was still right there in the
  // data. `deleting` blocks a second swipe from firing mid-delete; on a
  // rejection, the row snaps back into view instead of staying stuck.
  const [deleting, setDeleting] = useState(false);
  const startXRef = useRef(0);
  const startYRef = useRef(0);
  const widthRef = useRef(0);
  const rowRef = useRef(null);
  // "pending" between pointerdown and the first real movement: only a
  // clear sideways drag becomes a swipe. Capturing the pointer straight on
  // pointerdown (as this used to) retargets the tap's click to this row,
  // so a button inside it — a logged food to edit, a saved meal's + —
  // never received a plain tap.
  const gestureRef = useRef(null); // null | "pending" | "swipe" | "scroll"
  const suppressClickRef = useRef(false);
  // The row's live position, readable synchronously — the end of a swipe
  // must decide delete-or-snap-back from where the row actually is, not
  // from whatever `dragX` the last render happened to close over.
  const dragXRef = useRef(0);
  const endCleanupRef = useRef(null);

  function moveTo(x) {
    dragXRef.current = x;
    setDragX(x);
  }

  // Pointer capture can throw on iOS for a touch pointer (and isn't
  // needed for correctness — the window listeners below are what
  // guarantee the swipe ends). A throw mid-handler is what could leave a
  // row stuck half-swiped, red showing, neither deleted nor snapped back.
  function safeCapture(el, id, on) {
    try {
      if (on) el?.setPointerCapture?.(id);
      else if (el?.hasPointerCapture?.(id)) el.releasePointerCapture(id);
    } catch {
      // ignore
    }
  }

  function finishSwipe() {
    if (gestureRef.current !== "swipe") return;
    gestureRef.current = null;
    endCleanupRef.current?.();
    endCleanupRef.current = null;
    // The click that follows the end of a swipe isn't a tap on the row.
    suppressClickRef.current = true;
    setDragging(false);
    if (dragXRef.current < -(widthRef.current * 0.35)) {
      moveTo(-widthRef.current);
      setDeleting(true);
      setTimeout(() => {
        Promise.resolve(onDelete())
          .catch(() => {
            moveTo(0);
            setDeleting(false);
          });
        // No `finally` resetting `deleting` on success: the row's parent
        // list shrinking (the real data updating) is what removes this
        // component from the DOM entirely in that case — there's nothing
        // left to re-enable.
      }, 150);
    } else {
      moveTo(0);
    }
  }

  // However the finger lifts — over this row, over the sheet, after iOS
  // takes the gesture over (pointercancel) or only as a touch event — the
  // swipe always ends. Listening on the row alone missed some of those on
  // iOS, leaving the row stuck where the finger left it.
  function listenForEnd() {
    const end = () => finishSwipe();
    const events = ["pointerup", "pointercancel", "touchend", "touchcancel"];
    events.forEach((t) => window.addEventListener(t, end, true));
    endCleanupRef.current = () => events.forEach((t) => window.removeEventListener(t, end, true));
  }
  useEffect(() => () => endCleanupRef.current?.(), []);

  function onPointerDown(e) {
    if (deleting) return;
    startXRef.current = e.clientX;
    startYRef.current = e.clientY;
    widthRef.current = rowRef.current?.offsetWidth || 300;
    gestureRef.current = "pending";
    suppressClickRef.current = false;
  }
  function onPointerMove(e) {
    const dx = e.clientX - startXRef.current;
    if (gestureRef.current === "pending") {
      const dy = (e.clientY ?? startYRef.current) - startYRef.current;
      if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
      if (Math.abs(dx) <= Math.abs(dy)) {
        gestureRef.current = "scroll";
        return;
      }
      gestureRef.current = "swipe";
      setDragging(true);
      listenForEnd();
      // Without capture, a translating row can slide out from under a
      // touch that hasn't moved on screen, firing a premature pointerleave
      // that cancels the drag — capture keeps this element getting the
      // events regardless of where the row itself has moved to.
      safeCapture(e.currentTarget, e.pointerId, true);
    }
    if (gestureRef.current !== "swipe") return;
    moveTo(Math.min(0, Math.max(dx, -widthRef.current)));
  }
  function onPointerUp(e) {
    safeCapture(e.currentTarget, e.pointerId, false);
    if (gestureRef.current !== "swipe") {
      gestureRef.current = null;
      return;
    }
    finishSwipe();
  }

  return (
    <div ref={rowRef} className={`relative overflow-hidden ${rounded}`}>
      <div className={`absolute inset-0 bg-red-500 ${rounded} flex items-center justify-end pr-3`}>
        <Trash2 size={14} className="text-white" />
      </div>
      <div
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onClickCapture={(e) => {
          // Swallows the click that ends a swipe, and — belt and braces —
          // a tap on a row that's somehow been left part-way open just
          // closes it, rather than acting on what's underneath.
          if (suppressClickRef.current || (!deleting && dragXRef.current !== 0)) {
            suppressClickRef.current = false;
            e.stopPropagation();
            e.preventDefault();
            if (!deleting && dragXRef.current !== 0) moveTo(0);
          }
        }}
        style={{ transform: `translateX(${dragX}px)`, transition: dragging ? "none" : "transform 200ms ease" }}
        className={dark ? "relative bg-black touch-pan-y select-none" : "relative bg-white touch-pan-y select-none"}
      >
        {children}
      </div>
    </div>
  );
}

// Lets a client swap an assigned meal for an alternative with similar
// calories/macros themselves, instead of having to message the coach —
// same best-fit matching the coach's Auto-Build uses, scoped to this one
// meal's own macros as the target so the replacement is a close match.
function SwapMealSheet({ open, onClose, meal, alternatives, onPick }) {
  const dark = useClientDark();
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[130] bg-black/40 flex items-end sm:items-center sm:justify-center" onClick={onClose}>
      <div className={dark ? "bg-black rounded-t-3xl sm:rounded-3xl w-full sm:max-w-md max-h-[75vh] flex flex-col" : "bg-white rounded-t-3xl sm:rounded-3xl w-full sm:max-w-md max-h-[75vh] flex flex-col"} onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between px-5 pt-5 pb-1 shrink-0">
          <p className={dark ? "text-white font-semibold truncate pr-3" : "text-black font-semibold truncate pr-3"}>Swap "{meal?.name}"</p>
          <button onClick={onClose} className={dark ? "text-white/50 shrink-0" : "text-black/50 shrink-0"}>
            <X size={20} />
          </button>
        </div>
        <p className={dark ? "text-white/40 text-xs px-5 pb-3" : "text-black/40 text-xs px-5 pb-3"}>Similar options from your Meal Library, closest match first</p>
        <div className="flex-1 overflow-y-auto px-5 pb-5 space-y-1.5">
          {alternatives.length === 0 ? (
            <p className={dark ? "text-white/30 text-sm text-center py-8" : "text-black/30 text-sm text-center py-8"}>No similar alternatives available right now.</p>
          ) : (
            alternatives.map(({ meal: alt, score }) => (
              <button
                key={alt.id}
                onClick={() => onPick(alt.id)}
                className={dark ? "w-full flex items-center justify-between gap-2 bg-white/[0.03] rounded-xl px-3.5 py-2.5 text-left" : "w-full flex items-center justify-between gap-2 bg-black/[0.03] rounded-xl px-3.5 py-2.5 text-left"}
              >
                <div className="min-w-0">
                  <p className={dark ? "text-white text-sm font-medium truncate" : "text-black text-sm font-medium truncate"}>{alt.name}</p>
                  <p className={dark ? "text-white/40 text-xs" : "text-black/40 text-xs"}>
                    {alt.cals} kcal · P{alt.protein} C{alt.carbs} F{alt.fat}
                  </p>
                </div>
                <span className={dark ? "text-[10px] font-bold px-1.5 py-0.5 rounded-full shrink-0 bg-white/5 text-white/50" : "text-[10px] font-bold px-1.5 py-0.5 rounded-full shrink-0 bg-black/5 text-black/50"}>{matchPct(score)}% match</span>
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
}

// Tapping a meal in "My Meal Guide" opens this instead of logging it
// immediately — shows the full ingredient breakdown and how-to-prepare
// notes, with logging as an explicit action from here (or via the quick
// "+" on the row itself).
function PlanMealDetailSheet({ open, onClose, meal, slot, onLog }) {
  const dark = useClientDark();
  const { db } = useApp();
  if (!open || !meal) return null;
  // The public settings/coachProfile mirror (same source the chat bubble
  // uses) — real byline, never a placeholder name.
  const coachName = db.coachProfile?.name || null;
  return (
    <FullScreenOverlay>
      <div className={dark ? "fixed inset-0 z-[130] bg-black flex flex-col overflow-y-auto" : "fixed inset-0 z-[130] bg-white flex flex-col overflow-y-auto"}>
        <div className="relative shrink-0">
          {meal.photoUrl ? (
            <img src={meal.photoUrl} alt="" className="w-full h-64 object-cover" />
          ) : (
            <div className={dark ? "w-full h-64 bg-white/8 flex items-center justify-center" : "w-full h-64 bg-black/[0.05] flex items-center justify-center"}>
              <UtensilsCrossed size={40} className={dark ? "text-white/15" : "text-black/10"} />
            </div>
          )}
          <button
            onClick={onClose}
            className="absolute top-5 left-4 w-9 h-9 rounded-lg bg-black/50 flex items-center justify-center text-white"
          >
            <ChevronLeft size={20} />
          </button>
        </div>

        <div className="px-5 pt-5 pb-6">
          <p className="text-blue-500 text-[11px] font-bold tracking-wide uppercase">{slot}</p>
          <h2 className={dark ? "text-white text-xl font-bold mt-1" : "text-black text-xl font-bold mt-1"}>{meal.name}</h2>
          {coachName && <p className={dark ? "text-white/40 text-xs mt-1" : "text-black/40 text-xs mt-1"}>Picked by {coachName}</p>}

          <div className={dark ? "grid grid-cols-4 gap-2 bg-white/[0.04] border border-white/8 rounded-lg p-3.5 mt-4" : "grid grid-cols-4 gap-2 bg-black/[0.02] border border-black/8 rounded-lg p-3.5 mt-4"}>
            {[
              ["Cals", meal.cals],
              ["Protein", `${meal.protein}g`],
              ["Carbs", `${meal.carbs}g`],
              ["Fat", `${meal.fat}g`],
            ].map(([l, v]) => (
              <div key={l} className="text-center">
                <p className={dark ? "text-white font-bold text-sm" : "text-black font-bold text-sm"}>{v}</p>
                <p className={dark ? "text-white/40 text-[10px] mt-0.5" : "text-black/40 text-[10px] mt-0.5"}>{l}</p>
              </div>
            ))}
          </div>

          <div className="mt-5">
            <p className={dark ? "text-white/35 text-[11px] font-bold tracking-wide mb-2" : "text-black/35 text-[11px] font-bold tracking-wide mb-2"}>INGREDIENTS</p>
            {meal.ingredients?.length > 0 ? (
              <div className="space-y-1.5">
                {meal.ingredients.map((ing, i) => {
                  // Ingredient names carry their exact amount as a trailing
                  // "(150g)"/"(1 cup)" suffix (baked in when the ingredient was
                  // picked via the food-quantity picker) — split it out into its
                  // own non-truncating badge so a long food name can never push
                  // the amount off-screen.
                  const m = /^(.*)\s\(([^()]+)\)$/.exec(ing.name || "");
                  const baseName = m ? m[1] : ing.name;
                  const qtyLabel = m ? m[2] : null;
                  return (
                    <div key={i} className={dark ? "flex items-center justify-between bg-white/[0.04] border border-white/8 rounded-lg px-3 py-2.5" : "flex items-center justify-between bg-black/[0.02] border border-black/8 rounded-lg px-3 py-2.5"}>
                      <p className={dark ? "text-white text-sm truncate pr-2" : "text-black text-sm truncate pr-2"}>{baseName}</p>
                      <div className="flex items-center gap-2 shrink-0">
                        {qtyLabel && (
                          <span className={dark ? "text-white/50 text-xs font-semibold bg-white/8 rounded-md px-2 py-0.5" : "text-black/50 text-xs font-semibold bg-black/8 rounded-md px-2 py-0.5"}>
                            {qtyLabel}
                          </span>
                        )}
                        <p className={dark ? "text-white/40 text-xs" : "text-black/40 text-xs"}>{ing.cals} kcal</p>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className={dark ? "text-white/30 text-sm" : "text-black/30 text-sm"}>No ingredients added for this meal.</p>
            )}
          </div>

          <div className="mt-5">
            <p className={dark ? "text-white/35 text-[11px] font-bold tracking-wide mb-2" : "text-black/35 text-[11px] font-bold tracking-wide mb-2"}>HOW TO PREPARE</p>
            {meal.instructions ? (
              <p className={dark ? "text-white/70 text-sm whitespace-pre-line leading-relaxed" : "text-black/70 text-sm whitespace-pre-line leading-relaxed"}>{meal.instructions}</p>
            ) : (
              <p className={dark ? "text-white/30 text-sm" : "text-black/30 text-sm"}>No preparation notes added for this meal.</p>
            )}
          </div>

          <PrimaryButton dark={dark} className="w-full mt-6" onClick={() => onLog(meal, slot)}>
            <Plus size={16} /> LOG THIS MEAL
          </PrimaryButton>
        </div>
      </div>
    </FullScreenOverlay>
  );
}

// Each macro gets its own accent instead of a flat blue-everywhere look —
// deliberately no yellow/amber anywhere in this app, so protein gets violet
// rather than the usual gold.
const MACRO_COLORS = { protein: "#8B5CF6", carbs: "#22B8CF", fat: "#F97316" };

// Blue while under target, green once the target's hit, red once it's
// overshot by more than 10% — protein is exempt from red since going over
// protein isn't a problem the way going over calories/carbs/fat is.
// Calories: once the day goes over target at all, show how much over (not
// "0 left") and turn it red (#114).
export function calorieStatus(value, target) {
  const diff = Math.round((Number(target) || 0) - (Number(value) || 0));
  const over = target > 0 && diff < 0;
  return { over, amount: Math.abs(diff), color: over ? OVER_RED : target > 0 && diff === 0 ? GOAL_GREEN : MEASURE_BLUE };
}

function targetBarColor(value, target, { capped = true } = {}) {
  if (!target || target <= 0) return MEASURE_BLUE;
  if (capped && value > target * 1.1) return OVER_RED;
  if (value >= target) return GOAL_GREEN;
  return MEASURE_BLUE;
}

// Nutrition Detail's goal rows (#327): the same figures, colours and
// left/over maths as Home and the Nutrition tab — calories through
// calorieStatus, macros rounded to 0.1 g like the cards, past target shown
// as "over" (never "0g left").
export function nutritionDetailRows(nutrition, targets) {
  const n = nutrition || {};
  const t = targets || {};
  const cal = calorieStatus(n.calories, t.calories);
  const rows = [{ key: "calories", label: "Calories", value: Math.round(Number(n.calories) || 0), target: Number(t.calories) || 0, unit: "", over: cal.over, amount: cal.amount, color: cal.color }];
  [
    ["protein", "Protein", false],
    ["carbs", "Carbs", true],
    ["fat", "Fat", true],
  ].forEach(([key, label, capped]) => {
    const value = round1(Number(n[key]) || 0);
    const target = Number(t[key]) || 0;
    const diff = round1(target - value);
    const over = target > 0 && diff < 0;
    rows.push({ key, label, value, target, unit: "g", over, amount: Math.abs(diff), color: over && capped ? OVER_RED : targetBarColor(value, target, { capped }) });
  });
  return rows;
}

// The macro split by energy (4/4/9 kcal per g), as whole percentages that
// always add up to 100 (largest remainder), from the same rounded grams the
// cards show.
export function macroEnergySplit(nutrition) {
  const n = nutrition || {};
  const parts = [
    { name: "Protein", value: round1(Number(n.protein) || 0) * 4, color: MACRO_COLORS.protein },
    { name: "Carbs", value: round1(Number(n.carbs) || 0) * 4, color: MACRO_COLORS.carbs },
    { name: "Fat", value: round1(Number(n.fat) || 0) * 9, color: MACRO_COLORS.fat },
  ].filter((p) => p.value > 0);
  const total = parts.reduce((a, p) => a + p.value, 0);
  if (total <= 0) return [];
  const raw = parts.map((p) => (p.value / total) * 100);
  const pcts = raw.map(Math.floor);
  let left = 100 - pcts.reduce((a, b) => a + b, 0);
  raw
    .map((r, i) => ({ i, rem: r - Math.floor(r) }))
    .sort((a, b) => b.rem - a.rem)
    .forEach(({ i }) => {
      if (left > 0) {
        pcts[i] += 1;
        left -= 1;
      }
    });
  return parts.map((p, i) => ({ ...p, pct: pcts[i] }));
}

// Percentage callout drawn just outside the donut with its own short leader
// line — Recharts' hover tooltip alone doesn't help on a touch device, so
// the split needs to be readable at a glance without tapping a slice.
const DONUT_RADIAN = Math.PI / 180;
function renderDonutPercentLabel({ cx, cy, midAngle, outerRadius, percent }, dark) {
  if (percent < 0.01) return null;
  const cos = Math.cos(-DONUT_RADIAN * midAngle);
  const sin = Math.sin(-DONUT_RADIAN * midAngle);
  const sx = cx + outerRadius * cos;
  const sy = cy + outerRadius * sin;
  const mx = cx + (outerRadius + 14) * cos;
  const my = cy + (outerRadius + 14) * sin;
  const ex = mx + (cos >= 0 ? 1 : -1) * 10;
  const lineColor = dark ? "rgba(255,255,255,0.25)" : "rgba(10,10,11,0.25)";
  return (
    <g>
      <path d={`M${sx},${sy}L${mx},${my}L${ex},${my}`} stroke={lineColor} fill="none" />
      <text
        x={ex + (cos >= 0 ? 4 : -4)}
        y={my}
        textAnchor={cos >= 0 ? "start" : "end"}
        dominantBaseline="central"
        fill={dark ? "#FFFFFF" : "#0A0A0B"}
        fontSize={12}
        fontWeight={700}
      >
        {Math.round(percent * 100)}%
      </text>
    </g>
  );
}

export function NutritionDetailSheet({ open, onClose, nutrition, targets }) {
  const dark = useClientDark();
  if (!open) return null;
  const L = clientLook(dark);
  // #327: every figure is the one Home and the Nutrition tab show for the
  // same day (nutritionDetailRows), and the donut's centre is the day's
  // logged calories, never a separate 4/4/9 estimate that disagreed with it.
  const macroRows = nutritionDetailRows(nutrition, targets);
  const split = macroEnergySplit(nutrition);
  const loggedKcal = Math.round(Number(nutrition?.calories) || 0);
  const glass = { ...clientGlass(dark), borderRadius: 22 };
  const label = dark ? "text-white/45 text-[10px] font-bold tracking-[0.16em]" : "text-black/40 text-[10px] font-bold tracking-[0.16em]";
  const ink = dark ? "text-white" : "text-black";
  const muted = dark ? "text-white/55" : "text-black/50";
  const microRows = MICRO_DV_ROWS;

  return (
    <FullScreenOverlay>
      <div className="fixed inset-0 z-[95] flex flex-col" style={{ backgroundColor: L.page, backgroundImage: `radial-gradient(70% 35% at 85% 8%, ${dark ? "rgba(59,130,246,0.16)" : "rgba(59,130,246,0.10)"}, transparent 70%), ${L.pageImage}` }}>
        <div className={`flex items-center justify-between px-2.5 pt-6 pb-3 shrink-0 border-b ${dark ? "border-white/5" : "border-black/5"}`}>
          <button onClick={onClose} aria-label="Close" className={dark ? "text-white/60" : "text-black/60"}>
            <X size={20} />
          </button>
          <span className={`${ink} font-semibold tracking-[0.04em] text-[15px]`}>NUTRITION DETAIL</span>
          <div className="w-5" />
        </div>

        <div className="flex-1 overflow-y-auto px-2.5 py-5 space-y-3" style={{ overscrollBehavior: "contain" }}>
          <div className="p-5" style={glass} data-testid="nutrition-detail-goal">
            <p className={`${label} mb-4`}>NUTRITION GOAL</p>
            <div className="space-y-4">
              {macroRows.map((m) => (
                <div key={m.key} data-testid={`nd-${m.key}`}>
                  <div className="flex items-baseline justify-between mb-1.5">
                    <span className={`${muted} text-[13px]`}>
                      {m.label}{" "}
                      <span className={`${ink} font-semibold tabular-nums`}>
                        {m.key === "calories" ? m.value.toLocaleString() : m.value}
                        {m.unit}
                      </span>
                      <span className={`${muted} tabular-nums`}> / {m.key === "calories" ? m.target.toLocaleString() : m.target}{m.unit}</span>
                    </span>
                    <span className="text-[13px] font-semibold tabular-nums" style={{ color: m.over ? OVER_RED : m.color }}>
                      {m.key === "calories" ? m.amount.toLocaleString() : m.amount}
                      {m.unit} {m.over ? "over" : "left"}
                    </span>
                  </div>
                  <ProgressBar trackClassName={dark ? "bg-white/12" : "bg-black/8"} value={m.value} max={m.target} height={5} color={m.color} />
                </div>
              ))}
            </div>
          </div>

          <div className="p-5" style={glass}>
            <p className={`${label} mb-4`}>MACRO DISTRIBUTION</p>
            {split.length === 0 ? (
              <p className={`${muted} text-sm text-center py-10`}>Log a meal to see your macro split.</p>
            ) : (
              <>
                <div className="flex items-center justify-between gap-2 mb-2">
                  {split.map((d) => (
                    <div key={d.name} className="flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: d.color, boxShadow: `0 0 8px ${d.color}` }} />
                      <span className={`${muted} text-xs`}>
                        {d.name} <span className={`${ink} font-semibold tabular-nums`}>{d.pct}%</span>
                      </span>
                    </div>
                  ))}
                </div>
                <div className="relative h-64">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart margin={{ top: 16, right: 36, bottom: 16, left: 36 }}>
                      <Pie
                        data={split}
                        dataKey="value"
                        innerRadius="62%"
                        outerRadius="78%"
                        paddingAngle={3}
                        cornerRadius={6}
                        stroke="none"
                        isAnimationActive={false}
                        labelLine={false}
                        label={(props) => renderDonutPercentLabel({ ...props, percent: (props.payload?.pct ?? props.pct ?? Math.round(props.percent * 100)) / 100 }, dark)}
                      >
                        {split.map((d) => (
                          <Cell key={d.name} fill={d.color} />
                        ))}
                      </Pie>
                    </PieChart>
                  </ResponsiveContainer>
                  <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                    <span className={`${ink} text-[30px] leading-none font-semibold tabular-nums tracking-[-0.02em]`} data-testid="nd-donut-kcal">{loggedKcal.toLocaleString()}</span>
                    <span className={`${label} mt-1.5`}>KCAL LOGGED</span>
                  </div>
                </div>
              </>
            )}
          </div>

          <div className="p-5" style={glass}>
            <p className={`${label} mb-2`}>OTHER NUTRIENTS TODAY</p>
            <div>
              {microRows.map((r, i) => {
                const value = round1(nutrition[r.key] || 0);
                const over = r.dv != null && r.kind === "limit" && value > r.dv;
                return (
                  <div key={r.key} className={`flex items-center justify-between py-2.5 ${i > 0 ? (dark ? "border-t border-white/8" : "border-t border-black/6") : ""}`}>
                    <span className={`${dark ? "text-white/70" : "text-black/70"} text-sm`}>{r.label}</span>
                    <div className="text-right">
                      <span className={`font-medium text-sm tabular-nums ${over ? "" : ink}`} style={over ? { color: OVER_RED } : undefined}>
                        {value}
                        {r.unit}
                      </span>
                      <span className={`${dark ? "text-white/30" : "text-black/30"} text-xs ml-1`}>{r.dv != null ? `/ ${r.dv}${r.unit} ${r.kind === "limit" ? "limit" : "DV"}` : r.note}</span>
                    </div>
                  </div>
                );
              })}
            </div>
            <p className={`${dark ? "text-white/25" : "text-black/30"} text-[11px] mt-3`}>
              Reflects only foods with detailed nutrition info attached — a scanned barcode carries this automatically; anything else needs it filled in manually. Reference amounts are general adult Daily Values (FDA), not a target personalized to you.
            </p>
          </div>
        </div>
      </div>
    </FullScreenOverlay>
  );
}

const NUTRITION_GRAPH_PERIODS = [
  { key: "week", label: "7 Days", days: 7 },
  { key: "fortnight", label: "14 Days", days: 14 },
  { key: "month", label: "30 Days", days: 30 },
];
const NUTRITION_GRAPH_METRICS = [
  { key: "calories", label: "Calories", unit: "" },
  { key: "protein", label: "Protein", unit: "g" },
  { key: "carbs", label: "Carbs", unit: "g" },
  { key: "fat", label: "Fat", unit: "g" },
];

// Day-by-day history of one macro against the client's own goal — the
// "YOUR CALORIE TARGET" card and NutritionDetailSheet above only ever show
// a single day; this is the trend-over-time view (opened via the small
// graph icon on the Nutrition tab's date-nav row). A day with nothing
// logged renders as no bar (value 0) rather than drawing a 0-calorie day,
// and the average line only ever factors in days that actually have a log.
// The reference's own goal-declaration header, sitting above the graph —
// always shows the client's TARGET (not today's progress — the "YOUR
// CALORIE TARGET" card on the main tab already covers that), with one
// segmented bar showing how calories split across the three macros by
// proportion. Three shades of the app's own blue instead of a
// green/teal/orange set, matching the coach-side equivalent. Display
// only — a client doesn't edit their own targets, only their coach does.
function NutritionGoalSummaryCard({ targets, dark, onEditTargets }) {
  // Use the coach's own set percentages directly (resolveNutritionTargets
  // already carries them) rather than re-deriving from the rounded gram
  // values — avoids drifting a point or two off what was actually set.
  const proteinPct = targets.proteinPct || 0;
  const carbsPct = targets.carbsPct || 0;
  const fatPct = targets.fatPct || 0;
  const total = proteinPct + carbsPct + fatPct;

  return (
    <div className="relative overflow-hidden rounded-2xl" style={clientGlass(dark)}
    >
      <div className="absolute top-0 left-0 right-0 h-px" style={{ background: `linear-gradient(90deg, transparent, ${MEASURE_BLUE}, transparent)` }} />
      <div className="absolute bottom-0 left-0 right-0 h-px" style={{ background: `linear-gradient(90deg, transparent, ${MEASURE_BLUE}, transparent)` }} />
      <div className="relative p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <div className={dark ? "w-9 h-9 rounded-full border border-white/15 flex items-center justify-center shrink-0" : "w-9 h-9 rounded-full border border-black/15 flex items-center justify-center shrink-0"}>
              <Flame size={16} className={dark ? "text-white/50" : "text-black/50"} />
            </div>
            <p className={dark ? "text-white font-semibold text-[16px] leading-snug" : "text-black font-semibold text-[16px] leading-snug"}>
              Eat {Math.round(targets.calories || 0)} Calories per day, with the following macro split
            </p>
          </div>
          {/* Only a coach in "View as Client" mode gets this — a client
              never edits their own targets, only their coach does. */}
          {onEditTargets && (
            <button
              onClick={onEditTargets}
              aria-label="Edit calories & macros"
              className={dark ? "text-white/30 hover:text-white/60 shrink-0 mt-1" : "text-black/30 hover:text-black/60 shrink-0 mt-1"}
            >
              <MoreVertical size={16} />
            </button>
          )}
        </div>
        {total > 0 && (
          <>
            <div className="flex h-1.5 rounded-full overflow-hidden mt-4">
              <div style={{ width: `${proteinPct}%`, backgroundColor: MEASURE_BLUE }} />
              <div style={{ width: `${carbsPct}%`, backgroundColor: "#1D4ED8" }} />
              <div style={{ width: `${fatPct}%`, backgroundColor: "#7DB7FF" }} />
            </div>
            <div className="flex justify-between mt-2">
              <span className={dark ? "text-white/40 text-xs" : "text-black/40 text-xs"}>
                Protein Goal <span className={dark ? "text-white font-semibold" : "text-black font-semibold"}>{proteinPct}%</span>
              </span>
              <span className={dark ? "text-white/40 text-xs" : "text-black/40 text-xs"}>
                Carbs Goal <span className={dark ? "text-white font-semibold" : "text-black font-semibold"}>{carbsPct}%</span>
              </span>
              <span className={dark ? "text-white/40 text-xs" : "text-black/40 text-xs"}>
                Fat Goal <span className={dark ? "text-white font-semibold" : "text-black font-semibold"}>{fatPct}%</span>
              </span>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

function NutritionGraphScreen({ open, onClose, nutritionByDateKey, targets, showToast }) {
  const dark = useClientDark();
  const { currentUser, viewingAsClient } = useApp();
  const [periodKey, setPeriodKey] = useState("fortnight");
  const [metricKey, setMetricKey] = useState("calories");
  const [targetsOpen, setTargetsOpen] = useState(false);
  if (!open) return null;

  const period = NUTRITION_GRAPH_PERIODS.find((p) => p.key === periodKey);
  const metric = NUTRITION_GRAPH_METRICS.find((m) => m.key === metricKey);
  const targetValue = Math.round(targets[metricKey] || 0);

  const series = [];
  for (let i = period.days - 1; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    const entry = nutritionByDateKey[localDateKey(d)];
    series.push({
      date: d.toLocaleDateString(undefined, { weekday: "narrow" }),
      value: entry ? Math.round(entry[metricKey] || 0) : 0,
      logged: hasFoodLogged(entry),
    });
  }
  const loggedValues = series.filter((d) => d.logged).map((d) => d.value);
  const average = loggedValues.length ? Math.round(loggedValues.reduce((a, b) => a + b, 0) / loggedValues.length) : null;

  return (
    <FullScreenOverlay>
      <div className={dark ? "fixed inset-0 z-[95] bg-black flex flex-col" : "fixed inset-0 z-[95] bg-white flex flex-col"}>
        <div className={dark ? "flex items-center justify-between px-2.5 pt-6 pb-3 shrink-0 border-b border-white/5" : "flex items-center justify-between px-2.5 pt-6 pb-3 shrink-0 border-b border-black/5"}>
          <button onClick={onClose} className={dark ? "text-white/60" : "text-black/60"}>
            <X size={20} />
          </button>
          <span className={dark ? "text-white font-semibold" : "text-black font-semibold"}>Nutrition Graph</span>
          <div className="w-5" />
        </div>

        <div className="flex-1 overflow-y-auto px-2.5 py-5 space-y-4">
          <NutritionGoalSummaryCard
            targets={targets}
            dark={dark}
            onEditTargets={viewingAsClient ? () => setTargetsOpen(true) : undefined}
          />
          <div className="relative overflow-hidden rounded-2xl" style={clientGlass(dark)}>
            {/* Thin blue gradient line top and bottom — no glow, no corner
                brackets, just the lines. */}
            <div className="absolute top-0 left-0 right-0 h-px" style={{ background: `linear-gradient(90deg, transparent, ${MEASURE_BLUE}, transparent)` }} />
            <div className="absolute bottom-0 left-0 right-0 h-px" style={{ background: `linear-gradient(90deg, transparent, ${MEASURE_BLUE}, transparent)` }} />

            <div className="relative p-5">
            <div className="flex items-center justify-between flex-wrap gap-2 mb-3">
              <p className={dark ? "text-white/35 text-[11px] font-bold tracking-wide" : "text-black/35 text-[11px] font-bold tracking-wide"}>
                {period.label.toUpperCase()} HISTORY
              </p>
              <div className="flex gap-1.5">
                {NUTRITION_GRAPH_PERIODS.map((p) => (
                  <button
                    key={p.key}
                    onClick={() => setPeriodKey(p.key)}
                    className={`px-2.5 py-1 rounded-full text-[11px] font-semibold ${
                      periodKey === p.key ? "text-white" : dark ? "bg-white/8 text-white/50" : "bg-black/6 text-black/50"
                    }`}
                    style={periodKey === p.key ? { backgroundColor: MEASURE_BLUE } : undefined}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex gap-1.5 mb-4">
              {NUTRITION_GRAPH_METRICS.map((m) => (
                <button
                  key={m.key}
                  onClick={() => setMetricKey(m.key)}
                  className={`flex-1 px-2 py-1.5 rounded-full text-[11px] font-semibold ${
                    metricKey === m.key ? "text-white" : dark ? "bg-white/8 text-white/50" : "bg-black/6 text-black/50"
                  }`}
                  style={metricKey === m.key ? { backgroundColor: MEASURE_BLUE } : undefined}
                >
                  {m.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-4 text-xs mb-2">
              <p className={dark ? "text-white/40 flex items-center gap-1.5" : "text-black/40 flex items-center gap-1.5"}>
                <span className="inline-block w-3 h-0" style={{ borderTop: `1.5px solid ${MEASURE_BLUE}` }} />
                Goal: <span className={dark ? "text-white font-semibold" : "text-black font-semibold"}>{targetValue > 0 ? `${targetValue}${metric.unit}` : "Not set"}</span>
              </p>
              {average != null && (
                <p className={dark ? "text-white/40 flex items-center gap-1.5" : "text-black/40 flex items-center gap-1.5"}>
                  <span className={dark ? "inline-block w-3 h-0 border-t border-dashed border-white/40" : "inline-block w-3 h-0 border-t border-dashed border-black/40"} />
                  Average: <span className={dark ? "text-white font-semibold" : "text-black font-semibold"}>{average}{metric.unit}</span>
                </p>
              )}
            </div>

            <div className="h-48 -ml-2">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={series} margin={{ top: 6, right: 8, left: 0, bottom: 0 }}>
                  <CartesianGrid vertical={false} stroke={dark ? "rgba(255,255,255,0.06)" : "rgba(10,10,11,0.06)"} />
                  <XAxis dataKey="date" tick={axisStyleFor(dark)} axisLine={false} tickLine={false} />
                  <YAxis tick={axisStyleFor(dark)} axisLine={false} tickLine={false} width={34} />
                  {targetValue > 0 && <ReferenceLine y={targetValue} stroke={MEASURE_BLUE} strokeWidth={1.5} />}
                  {average != null && <ReferenceLine y={average} stroke={dark ? "rgba(255,255,255,0.35)" : "rgba(10,10,11,0.35)"} strokeDasharray="4 4" />}
                  <Bar dataKey="value" radius={[3, 3, 0, 0]} isAnimationActive={false}>
                    {series.map((d, i) => (
                      <Cell key={i} fill={d.logged ? MEASURE_BLUE : dark ? "rgba(255,255,255,0.08)" : "rgba(10,10,11,0.07)"} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
            </div>
          </div>
        </div>
      </div>

      {viewingAsClient && (
        <NutritionTargetsCard client={currentUser} showToast={showToast} open={targetsOpen} onClose={() => setTargetsOpen(false)} saveLocalFirst />
      )}
    </FullScreenOverlay>
  );
}

// Rough, time-of-day guess for which meal slot an AI-suggested food should
// log into — there's no slot info in a freeform "what should I eat"
// question, so this is just a sensible default rather than forcing the
// client to pick one before they can tap "Add to food log".
function guessMealForNow() {
  const h = new Date().getHours();
  if (h < 11) return "Breakfast";
  if (h < 15) return "Lunch";
  if (h < 21) return "Dinner";
  return "Snacks";
}

// The Nutrition tab's "AI Nutrition Help" assistant — understands THIS
// client's own real targets and today's actual progress (never a generic
// assumption) and can drop a suggested food straight into the existing
// food-logging flow via onAddFood, so there's no second logging system
// here. Backed entirely by src/lib/restaurantNutrition.js — a local,
// deterministic matcher (restaurant menu database + this app's own meal
// library), not an external AI call, so it works instantly with no setup.
export function AiNutritionHelpCard({ targets, todayNutrition, nutritionProfile, onAddFood, dark }) {
  const { nutritionAiHelp } = useApp();
  // One entry per question asked — not a flat chat log — so each answer
  // can be dismissed or refreshed (different suggestions for the same
  // question) on its own without the whole thread just growing forever.
  const [exchanges, setExchanges] = useState([]); // { id, query, reply, suggestions, shownNames, loading, error }
  const [input, setInput] = useState("");
  const [detailSuggestion, setDetailSuggestion] = useState(null);
  // The detail sheet's own "ADD TO LOG" needs the same suggestionKey the
  // inline chip uses, so it can be guarded by the same addedSuggestionKeys
  // set below rather than only relying on the sheet closing in time.
  const [detailSuggestionKey, setDetailSuggestionKey] = useState(null);
  // Keyed by `${exchangeId}-${index}` — this inline chip (unlike the
  // detail sheet's own "Add to Log" button, which closes immediately) had
  // nothing stopping a fast double-tap from calling addSuggestion twice,
  // double-logging the same suggestion to today's food diary.
  const [addedSuggestionKeys, setAddedSuggestionKeys] = useState(() => new Set());
  // addedSuggestionKeys alone doesn't actually close that race: it's
  // useState, which only takes effect on the next render, so two taps
  // landing before React commits that update both read the same stale
  // "not yet added" Set and both pass. A ref flips synchronously, so the
  // second tap in the same beat is dropped even before any re-render —
  // same fix NutritionScreen's guardedAdd/addBusyRef already applies to
  // every other direct-add path; this card called onAddFood straight
  // through instead of going via guardedAdd, so it never got that guard.
  const addSuggestionBusyRef = useRef(false);
  const sending = exchanges.some((e) => e.loading);
  const inputRef = useRef(null);

  const QUICK_PROMPTS = ["Not sure what to eat", "Eating out", "KFC", "McDonald's", "Hungry Jack's", "Subway", "Grill'd", "High protein dinner"];

  // "Macro Match" needs a restaurant name to actually do anything, so
  // unlike the other chips it pre-fills the input and hands focus back
  // instead of sending immediately — the client finishes the sentence.
  function startMacroMatch() {
    setInput("Macro match at ");
    inputRef.current?.focus();
    const len = "Macro match at ".length;
    requestAnimationFrame(() => inputRef.current?.setSelectionRange(len, len));
  }

  function buildContext() {
    const caloriesConsumed = Math.round(todayNutrition.calories || 0);
    const proteinConsumed = round1(todayNutrition.protein || 0);
    const carbsConsumed = round1(todayNutrition.carbs || 0);
    const fatConsumed = round1(todayNutrition.fat || 0);
    const mealsLoggedToday = Object.entries(todayNutrition.meals || {}).flatMap(([meal, items]) =>
      (items || []).map((f) => ({ meal, name: f.name, calories: f.cals, protein: f.protein, carbs: f.carbs, fat: f.fat }))
    );
    return {
      calorieTarget: targets.calories,
      caloriesConsumed,
      caloriesRemaining: Math.max(0, targets.calories - caloriesConsumed),
      proteinTarget: targets.protein,
      proteinConsumed,
      proteinRemaining: Math.max(0, round1(targets.protein - proteinConsumed)),
      carbsTarget: targets.carbs,
      carbsConsumed,
      carbsRemaining: Math.max(0, round1(targets.carbs - carbsConsumed)),
      fatTarget: targets.fat,
      fatConsumed,
      fatRemaining: Math.max(0, round1(targets.fat - fatConsumed)),
      mealsLoggedToday,
      dietaryPreferences: nutritionProfile.dietaryStyle || [],
      allergies: nutritionProfile.allergies || "",
      goal: nutritionProfile.mainChallenge || "",
    };
  }

  async function sendMessage(text) {
    const trimmed = (text ?? input).trim();
    if (!trimmed || sending) return;
    setInput("");
    const id = `ex-${Date.now()}`;
    setExchanges((prev) => [...prev, { id, query: trimmed, reply: "", suggestions: [], shownNames: [], loading: true, error: false }]);
    try {
      const { reply, suggestions } = await nutritionAiHelp(trimmed, buildContext(), [], []);
      setExchanges((prev) => prev.map((e) => (e.id === id ? { ...e, reply, suggestions, shownNames: suggestions.map((s) => s.name), loading: false } : e)));
    } catch (err) {
      setExchanges((prev) =>
        prev.map((e) =>
          e.id === id
            ? { ...e, reply: err.message || "I couldn't get the nutrition information for that option right now. Try another food or enter the meal manually.", loading: false, error: true }
            : e
        )
      );
    }
  }

  // Re-rolls just this exchange's suggestions to a fresh batch (never
  // repeating what's already been shown for the same question) instead
  // of starting a whole new question — "give me other options" without
  // the thread growing.
  async function refreshSuggestions(id) {
    const exchange = exchanges.find((e) => e.id === id);
    if (!exchange || exchange.loading) return;
    setExchanges((prev) => prev.map((e) => (e.id === id ? { ...e, loading: true } : e)));
    try {
      const { reply, suggestions } = await nutritionAiHelp(exchange.query, buildContext(), [], exchange.shownNames);
      setExchanges((prev) =>
        prev.map((e) => (e.id === id ? { ...e, reply, suggestions, shownNames: [...e.shownNames, ...suggestions.map((s) => s.name)], loading: false } : e))
      );
    } catch {
      setExchanges((prev) => prev.map((e) => (e.id === id ? { ...e, loading: false } : e)));
    }
  }

  function dismissExchange(id) {
    setExchanges((prev) => prev.filter((e) => e.id !== id));
  }

  function addSuggestion(s, key) {
    if (addSuggestionBusyRef.current) return;
    if (key && addedSuggestionKeys.has(key)) return;
    addSuggestionBusyRef.current = true;
    if (key) setAddedSuggestionKeys((prev) => new Set(prev).add(key));
    // Derived from the suggestion's own stable key rather than Date.now()
    // — the ref above already stops a genuine double-tap from issuing a
    // second call at all, but a stable per-action id (reused instead of
    // freshly generated) is what lets addFood's own id check recognize a
    // retried/duplicate submission of the *same* logical action and no-op
    // on it, rather than relying solely on this one guard.
    const logId = key ? `ai-${key}` : `ai-${Date.now()}`;
    // No toast of its own here: addFood confirms once the save actually
    // lands ("… added to Lunch", naming the meal it went to — which can be
    // changed by tapping the entry), or shows the error if it didn't. This
    // used to announce "Added" before the save had finished, so a failed
    // save showed "Added" and then an error.
    Promise.resolve(onAddFood(guessMealForNow(), { id: logId, name: s.name, cals: s.calories, protein: s.protein, carbs: s.carbs, fat: s.fat }, logId)).finally(
      () => {
        addSuggestionBusyRef.current = false;
      }
    );
  }

  return (
    <>
    {/* Follows the app's own light/dark toggle like every other screen —
        just styled as a distinct, full-bleed "mission control" panel
        (the parent wrapper carries no horizontal padding) rather than
        another inset card, so it still reads as the flagship feature. */}
    <div className="relative overflow-hidden" style={{ backgroundColor: dark ? CLIENT_DARK_BG : SURFACE_RAISED }}>
      <div className="absolute top-0 left-0 right-0 h-px" style={{ background: `linear-gradient(90deg, transparent, ${MEASURE_BLUE}, transparent)` }} />
      <div
        className="absolute -top-24 left-1/2 -translate-x-1/2 w-72 h-72 rounded-full pointer-events-none"
        style={{ background: `radial-gradient(circle, ${MEASURE_BLUE}${dark ? "26" : "14"} 0%, transparent 70%)`, filter: "blur(10px)" }}
      />
      {/* HUD-style corner brackets — restrained, not decorative clutter */}
      <div className="absolute top-3 left-3 w-3 h-3 border-t border-l pointer-events-none" style={{ borderColor: `${MEASURE_BLUE}55` }} />
      <div className="absolute bottom-3 right-3 w-3 h-3 border-b border-r pointer-events-none" style={{ borderColor: `${MEASURE_BLUE}55` }} />

      <div className="relative px-5 sm:px-8 py-6 max-w-3xl mx-auto">
        <div className="mb-1.5">
          <p className={dark ? "text-white font-extrabold text-base tracking-[0.08em]" : "text-black font-extrabold text-base tracking-[0.08em]"}>FUEL IQ</p>
          <p className="text-[10px] font-bold tracking-[0.15em] uppercase" style={{ color: MEASURE_BLUE }}>
            Real-time meal targeting
          </p>
        </div>
        <p className={dark ? "text-white/45 text-xs mb-4 max-w-md" : "text-black/45 text-xs mb-4 max-w-md"}>
          Not sure what to eat, or eating out? Get a real fit for today's targets — no maths required.
        </p>

        {exchanges.length === 0 ? (
          <p className={dark ? "text-white/60 text-[13px] leading-snug mb-4 max-w-md" : "text-black/60 text-[13px] leading-snug mb-4 max-w-md"}>
            Tell me what you're thinking about eating — or tap "Not sure what to eat" or "Eating out" below — and I'll fit it to what you've got left today.
          </p>
        ) : (
          <div className="space-y-3 mb-4">
            {exchanges.map((e) => (
              <div
                key={e.id}
                className="rounded-xl p-3 relative border"
                style={{ backgroundColor: dark ? "rgba(255,255,255,0.035)" : "rgba(0,0,0,0.025)", borderColor: dark ? "rgba(255,255,255,0.08)" : "rgba(0,0,0,0.08)" }}
              >
                <button
                  onClick={() => dismissExchange(e.id)}
                  aria-label="Dismiss"
                  className={dark ? "absolute top-1.5 right-1.5 w-6 h-6 rounded-full flex items-center justify-center text-white/30 active:bg-white/10" : "absolute top-1.5 right-1.5 w-6 h-6 rounded-full flex items-center justify-center text-black/30 active:bg-black/10"}
                >
                  <X size={13} />
                </button>
                <p className={dark ? "text-white/90 text-[13px] font-semibold pr-7" : "text-black/90 text-[13px] font-semibold pr-7"}>{e.query}</p>
                {e.loading ? (
                  <p className={dark ? "text-white/30 text-xs italic mt-1" : "text-black/30 text-xs italic mt-1"}>Thinking…</p>
                ) : (
                  <div className="mt-1">
                    <p
                      className={`text-[13px] leading-snug whitespace-pre-wrap pr-7 ${
                        e.error ? (dark ? "text-white/40 italic" : "text-black/40 italic") : dark ? "text-white/75" : "text-black/75"
                      }`}
                    >
                      {e.reply}
                    </p>
                    {e.suggestions?.length > 0 && (
                      <div className="mt-2 space-y-2">
                        {e.suggestions.map((s, j) => {
                          const suggestionKey = `${e.id}-${j}`;
                          const added = addedSuggestionKeys.has(suggestionKey);
                          return (
                          <button
                            key={j}
                            onClick={() => {
                              setDetailSuggestion(s);
                              setDetailSuggestionKey(suggestionKey);
                            }}
                            className="w-full text-left rounded-xl border px-3 py-2.5 flex items-center justify-between gap-3 active:opacity-70 transition-opacity"
                            style={{ borderColor: dark ? "rgba(255,255,255,0.1)" : "rgba(0,0,0,0.08)", backgroundColor: dark ? CLIENT_DARK_SURFACE_2 : "#fff" }}
                          >
                            <div className="min-w-0">
                              <p className={dark ? "text-white text-[13px] font-semibold truncate" : "text-black text-[13px] font-semibold truncate"}>{s.name}</p>
                              <p className={dark ? "text-white/40 text-[11px] mt-0.5" : "text-black/40 text-[11px] mt-0.5"}>
                                ~{s.calories} kcal · ~{s.protein}g protein · ~{s.carbs}g carbs · ~{s.fat}g fat
                                {s.contents?.length > 0 ? ` · ${s.contents.length} items` : ""}
                              </p>
                            </div>
                            <span
                              onClick={(ev) => {
                                ev.stopPropagation();
                                addSuggestion(s, suggestionKey);
                              }}
                              className={`shrink-0 text-[11px] font-bold px-3 py-1.5 rounded-full border-[1.5px] whitespace-nowrap ${added ? "" : "active:scale-95 transition-transform"}`}
                              style={
                                added
                                  ? { borderColor: dark ? "rgba(255,255,255,0.15)" : "rgba(0,0,0,0.12)", color: dark ? "rgba(255,255,255,0.35)" : "rgba(0,0,0,0.35)" }
                                  : { borderColor: MEASURE_BLUE, color: MEASURE_BLUE }
                              }
                            >
                              {added ? "ADDED ✓" : "ADD TO LOG"}
                            </span>
                          </button>
                          );
                        })}
                        <button
                          onClick={() => refreshSuggestions(e.id)}
                          className={dark ? "flex items-center gap-1.5 text-[11px] font-semibold text-white/50 active:text-white/80 mt-0.5" : "flex items-center gap-1.5 text-[11px] font-semibold text-black/45 active:text-black/80 mt-0.5"}
                        >
                          <Repeat size={11} />
                          Show different options
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}

        <div className="flex items-center gap-2">
          <input
            ref={inputRef}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") sendMessage();
            }}
            placeholder="What are you eating?"
            className={
              dark
                ? "flex-1 min-w-0 bg-white/[0.06] border border-white/10 text-white placeholder-white/30 text-[13px] rounded-xl px-3.5 py-2.5 outline-none focus:border-[#2F8FFF] transition-colors"
                : "flex-1 min-w-0 bg-black/[0.04] border border-black/10 text-black placeholder-black/30 text-[13px] rounded-xl px-3.5 py-2.5 outline-none focus:border-[#2F8FFF] transition-colors"
            }
          />
          <button
            onClick={() => sendMessage()}
            disabled={!input.trim() || sending}
            className="shrink-0 w-10 h-10 rounded-xl flex items-center justify-center active:scale-90 transition-transform disabled:opacity-30"
            style={{ backgroundColor: MEASURE_BLUE, boxShadow: `0 0 16px ${MEASURE_BLUE}40` }}
          >
            <Send size={15} className="text-white" />
          </button>
        </div>

        <div className="flex flex-wrap gap-1.5 mt-2.5">
          <button
            onClick={startMacroMatch}
            disabled={sending}
            className="flex items-center gap-1 text-[11px] font-bold px-2.5 py-1 rounded-full disabled:opacity-40"
            style={{ backgroundColor: MEASURE_BLUE, color: "#fff" }}
          >
            <Target size={11} />
            Macro Match
          </button>
          {QUICK_PROMPTS.map((p) => (
            <button
              key={p}
              onClick={() => sendMessage(p)}
              disabled={sending}
              className={
                dark
                  ? "text-[11px] font-medium px-2.5 py-1 rounded-full bg-white/[0.06] border border-white/10 text-white/65 disabled:opacity-40 active:bg-white/[0.12] transition-colors"
                  : "text-[11px] font-medium px-2.5 py-1 rounded-full bg-black/[0.04] border border-black/10 text-black/60 disabled:opacity-40 active:bg-black/[0.08] transition-colors"
              }
            >
              {p}
            </button>
          ))}
        </div>
      </div>
    </div>

    <BottomSheet
      dark={dark}
      open={!!detailSuggestion}
      onClose={() => {
        setDetailSuggestion(null);
        setDetailSuggestionKey(null);
      }}
      title={detailSuggestion?.name || ""}
    >
      {detailSuggestion && (
        <div>
          <div className={dark ? "grid grid-cols-4 gap-2 bg-white/[0.04] border border-white/8 rounded-lg p-3.5" : "grid grid-cols-4 gap-2 bg-black/[0.02] border border-black/8 rounded-lg p-3.5"}>
            {[
              ["Cals", `~${detailSuggestion.calories}`],
              ["Protein", `~${detailSuggestion.protein}g`],
              ["Carbs", `~${detailSuggestion.carbs}g`],
              ["Fat", `~${detailSuggestion.fat}g`],
            ].map(([l, v]) => (
              <div key={l} className="text-center">
                <p className={dark ? "text-white font-bold text-sm" : "text-black font-bold text-sm"}>{v}</p>
                <p className={dark ? "text-white/40 text-[10px] mt-0.5" : "text-black/40 text-[10px] mt-0.5"}>{l}</p>
              </div>
            ))}
          </div>

          {detailSuggestion.contents?.length > 0 ? (
            <div className="mt-4">
              <p className={dark ? "text-white/35 text-[11px] font-bold tracking-wide mb-2" : "text-black/35 text-[11px] font-bold tracking-wide mb-2"}>
                {detailSuggestion.instructions ? "INGREDIENTS" : "WHAT'S IN IT"}
              </p>
              <div className="space-y-1.5">
                {detailSuggestion.contents.map((c, i) => (
                  <div
                    key={i}
                    className={dark ? "flex items-center justify-between bg-white/[0.04] border border-white/8 rounded-lg px-3 py-2.5" : "flex items-center justify-between bg-black/[0.02] border border-black/8 rounded-lg px-3 py-2.5"}
                  >
                    <p className={dark ? "text-white text-sm truncate pr-2" : "text-black text-sm truncate pr-2"}>{c.name}</p>
                    <p className={dark ? "text-white/40 text-xs shrink-0" : "text-black/40 text-xs shrink-0"}>
                      ~{c.calories} kcal · {c.protein}g P · {c.carbs}g C · {c.fat}g F
                    </p>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <p className={dark ? "text-white/30 text-sm mt-4" : "text-black/30 text-sm mt-4"}>A single item — no breakdown needed.</p>
          )}

          {detailSuggestion.instructions ? (
            <div className="mt-4">
              <div className="flex items-center gap-2 mb-2">
                <div
                  className="w-6 h-6 rounded-lg flex items-center justify-center shrink-0"
                  style={{ backgroundColor: dark ? "rgba(255,255,255,0.08)" : "rgba(0,0,0,0.05)" }}
                >
                  <UtensilsCrossed size={12} style={{ color: MEASURE_BLUE }} />
                </div>
                <p className={dark ? "text-white/35 text-[11px] font-bold tracking-wide" : "text-black/35 text-[11px] font-bold tracking-wide"}>HOW TO COOK IT</p>
              </div>
              <ol className="space-y-2">
                {detailSuggestion.instructions
                  .split(/\n+/)
                  .map((step) => step.trim())
                  .filter(Boolean)
                  .map((step, i) => (
                    <li
                      key={i}
                      className={dark ? "flex gap-2.5 bg-white/[0.04] border border-white/8 rounded-lg px-3 py-2.5" : "flex gap-2.5 bg-black/[0.02] border border-black/8 rounded-lg px-3 py-2.5"}
                    >
                      <span className={dark ? "text-white/30 text-xs font-bold shrink-0 w-4 text-right" : "text-black/30 text-xs font-bold shrink-0 w-4 text-right"}>{i + 1}</span>
                      <span className={dark ? "text-white/75 text-[13px] leading-snug" : "text-black/75 text-[13px] leading-snug"}>{step.replace(/^\d+\.\s*/, "")}</span>
                    </li>
                  ))}
              </ol>
            </div>
          ) : null}

          <p className={dark ? "text-white/30 text-[11px] mt-4 leading-snug" : "text-black/30 text-[11px] mt-4 leading-snug"}>
            Figures are approximate published values — actual nutrition can vary slightly by location and recipe updates.
          </p>

          <PrimaryButton
            dark={dark}
            className="w-full mt-5"
            onClick={() => {
              addSuggestion(detailSuggestion, detailSuggestionKey);
              setDetailSuggestion(null);
              setDetailSuggestionKey(null);
            }}
          >
            <Plus size={16} /> ADD TO LOG
          </PrimaryButton>
        </div>
      )}
    </BottomSheet>
    </>
  );
}

export function NutritionScreen({
  nutritionByDateKey,
  targets,
  onAddFood,
  onAddFoods,
  onUpdateFood,
  onRemoveFood,
  onAddWater,
  savedMeals,
  onCreateSavedMeal,
  onUpdateSavedMeal,
  onDeleteSavedMeal,
  recentFoods,
  showToast,
}) {
  const dark = useClientDark();
  const { db, currentUser, swapMealPlanMeal, createFood } = useApp();
  const [navOffset, setNavOffset] = useState(0); // 0 = today, 1 = yesterday, 2 = day before, ...
  const viewDateKey = useMemo(() => {
    if (navOffset === 0) return localDateKey();
    const d = new Date();
    d.setDate(d.getDate() - navOffset);
    return localDateKey(d);
  }, [navOffset]);
  const nutrition = nutritionByDateKey[viewDateKey] || DEFAULT_NUTRITION;
  const { view: calView } = useCalorieView();
  const calStatus = calorieHeadline(calView, nutrition.calories, targets.calories);
  // AI Nutrition Help always reasons about TODAY's actual progress, not
  // whichever day the date-nav above happens to be browsing — asking "what
  // should I eat" while looking back at yesterday's log must never get
  // answered against yesterday's already-closed-out numbers.
  const todayNutrition = nutritionByDateKey[localDateKey()] || DEFAULT_NUTRITION;
  const navLabel = useMemo(() => {
    if (navOffset === 0) return "Today";
    if (navOffset === 1) return "Yesterday";
    const d = new Date();
    d.setDate(d.getDate() - navOffset);
    return d.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" });
  }, [navOffset, viewDateKey]);
  // The full-screen Add Food page (AddFoodPage.jsx) — every food is logged
  // from there, into `activeMeal`, and it stays open between adds.
  const [addPageOpen, setAddPageOpen] = useState(false);
  const [activeMeal, setActiveMeal] = useState("Breakfast");
  // What's been logged since the Add Food page opened — its running tally.
  const [sessionAdds, setSessionAdds] = useState([]);
  const [detailMeal, setDetailMeal] = useState(null);
  const [waterSheetOpen, setWaterSheetOpen] = useState(false);
  const [barcodeOpen, setBarcodeOpen] = useState(false);
  const [photoOpen, setPhotoOpen] = useState(false);
  const [quickAddOpen, setQuickAddOpen] = useState(false);
  const [createMealOpen, setCreateMealOpen] = useState(false);
  const [mealPrefill, setMealPrefill] = useState(null);
  // A saved meal being edited in CreateMealSheet (null = creating a new one).
  const [editingSavedMealId, setEditingSavedMealId] = useState(null);
  // The food page: `{ food, initialUnitId, initialQty, edit?: { meal, entry } }`.
  const [pendingFood, setPendingFood] = useState(null);
  // The meal the food page logs to (its own Meal picker) — starts as the
  // Add Food page's meal, or the entry's own meal when editing.
  const [pendingMeal, setPendingMeal] = useState("Breakfast");
  const [nutritionDetailOpen, setNutritionDetailOpen] = useState(false);
  const [graphOpen, setGraphOpen] = useState(false);
  const [tab, setTab] = useState("today"); // "today" | "plan"
  const aiHelpRef = useRef(null);

  const mealCategories = ["Breakfast", "Lunch", "Dinner", "Snacks", "Pre-workout", "Post-workout"];
  // Coach-added and barcode-discovered foods (db.customFoods) are searched
  // alongside the static built-in database — they're what "save to food
  // library" from a barcode scan/manual entry is actually for.
  const allFoods = useMemo(() => getAllFoods(db.customFoods), [db.customFoods]);
  const libraryById = useMemo(() => Object.fromEntries([...AFCD_FOODS, ...allFoods].map((f) => [f.id, f])), [allFoods]);
  // ClientApp passes buildFrequentFoods rows; plain entries are accepted too.
  const frequentFoods = useMemo(
    () => (recentFoods || []).map((r) => (r && r.entry ? r : { key: (r.baseFoodId || baseFoodName(r) || r.id || "").toString().toLowerCase(), name: baseFoodName(r), entry: r, count: 1 })),
    [recentFoods]
  );
  const historyCounts = useMemo(() => new Map(frequentFoods.map((r) => [r.key, r.count])), [frequentFoods]);

  // Every meal logged in the two weeks before the day being viewed — what
  // "Copy meal" offers, newest first.
  const previousMeals = useMemo(() => {
    const out = [];
    const [y, m, d] = viewDateKey.split("-").map(Number);
    for (let i = 1; i <= 14; i++) {
      const day = new Date(y, m - 1, d - i);
      const key = localDateKey(day);
      const log = nutritionByDateKey[key];
      if (!log?.meals) continue;
      const label = navOffset + i === 1 ? "Yesterday" : day.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" });
      mealCategories.forEach((mealName) => {
        const items = log.meals[mealName] || [];
        if (items.length) out.push({ dateKey: key, label, meal: mealName, items, cals: items.reduce((a, f) => a + (Number(f.cals) || 0), 0) });
      });
    }
    return out;
    // mealCategories is a fixed list.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nutritionByDateKey, viewDateKey, navOffset]);

  // A plain ref, not state: these direct-add paths (saved meals, photo
  // meals, copied meals) fire straight through with no food page in
  // between, so there's no disabled-button render to rely on for a
  // double-tap guard — a ref flips synchronously, so a second tap in the
  // same beat is dropped before any re-render. (The Add Food page's own +
  // buttons also guard per row.)
  const addBusyRef = useRef(false);
  function guardedAdd(food, meal = activeMeal, dateKey = viewDateKey) {
    if (addBusyRef.current) return Promise.resolve();
    addBusyRef.current = true;
    return Promise.resolve(onAddFood(meal, food, dateKey))
      .then(() => noteAdded(food))
      .catch(() => {})
      .finally(() => {
        addBusyRef.current = false;
      });
  }

  function noteAdded(...foods) {
    if (addPageOpen) setSessionAdds((list) => [...list, ...foods.map((f) => ({ name: f.name, cals: Number(f.cals) || 0 }))]);
  }

  function openAddPage(meal) {
    setActiveMeal(meal);
    setSessionAdds([]);
    setAddPageOpen(true);
  }

  // Logs straight from a row's + on the Add Food page: a recent food at the
  // amount it was last logged, or a search result at its default serving.
  // Rejects on failure so the row shows it didn't go through.
  function quickLog(food, { asDefault } = {}) {
    let entry;
    if (asDefault) {
      const unit = unitsFor(food)[0];
      entry = { ...scaleFoodByUnit(food, unit.id, food.defaultQty || 100), src: sourceSnapshot(food) };
    } else {
      // Strip the old entry's id — addFood gives every new entry its own.
      const { id: _oldId, ...rest } = food;
      entry = rest;
    }
    return Promise.resolve(onAddFood(activeMeal, entry, viewDateKey)).then(() => noteAdded(entry));
  }

  // Opens the food page for a database food, or (`entry`) for a food the
  // client has logged before, at the amount they last had.
  function openFood(food, { entry } = {}) {
    if (entry) {
      const resolved = entrySourceFood(entry, libraryById);
      setPendingMeal(activeMeal);
      setPendingFood({ food: resolved.food, initialUnitId: resolved.unitId, initialQty: resolved.qty });
      return;
    }
    setPendingMeal(activeMeal);
    setPendingFood({ food });
  }

  // Tapping an entry already in the log opens the same food page to change
  // its amount or meal (or delete it) — no more delete-and-log-again.
  function openEntryEditor(meal, entry) {
    const resolved = entrySourceFood(entry, libraryById);
    setPendingMeal(meal);
    setPendingFood({ food: resolved.food, initialUnitId: resolved.unitId, initialQty: resolved.qty, edit: { meal, entry } });
  }

  function saveMealFromEstimate(estimate) {
    onCreateSavedMeal({
      name: estimate.name,
      ingredients: estimate.ingredients,
      cals: estimate.cals,
      protein: estimate.protein,
      carbs: estimate.carbs,
      fat: estimate.fat,
      photoUrl: estimate.photoUrl,
    });
    showToast(`Saved "${estimate.name}" to My Meals`);
    setPhotoOpen(false);
  }

  function scrollToAiHelp() {
    aiHelpRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function savedMealEntry(meal) {
    return { id: meal.id, baseFoodId: meal.id, name: meal.name, cals: meal.cals, protein: meal.protein, carbs: meal.carbs, fat: meal.fat, ...(meal.photoUrl ? { photoUrl: meal.photoUrl } : {}) };
  }

  function logSavedMeal(meal, category) {
    return guardedAdd(savedMealEntry(meal), category || activeMeal);
  }

  // Copies a previously logged meal's foods into a meal on the day being
  // viewed, in one save.
  function copyMeal(items, toMeal, dateKey = viewDateKey) {
    if (addBusyRef.current) return Promise.resolve();
    addBusyRef.current = true;
    const foods = items.map(({ id: _oldId, ...rest }) => rest);
    return Promise.resolve(onAddFoods(toMeal, foods, dateKey, { toast: `Copied ${foods.length} item${foods.length === 1 ? "" : "s"} into ${toMeal}` }))
      .then(() => noteAdded(...foods))
      .finally(() => {
        addBusyRef.current = false;
      });
  }

  function yesterdayItemsFor(meal) {
    const [y, m, d] = viewDateKey.split("-").map(Number);
    const log = nutritionByDateKey[localDateKey(new Date(y, m - 1, d - 1))];
    return log?.meals?.[meal] || [];
  }

  // A guide whose last week is over is no longer shown (mealPlanEnd.js).
  const assignedMealPlan = (db.mealPlans[currentUser.id] || [])[0] || null;
  const mealPlan = assignedMealPlan && !isMealPlanEnded(assignedMealPlan) ? assignedMealPlan : null;
  const mealsById = Object.fromEntries((db.masterMeals || []).map((m) => [m.id, m]));
  // Plans built before the week-structure existed have no weekIndex on
  // their days — fall back to grouping them into blocks of 7 by position
  // so "Week X of Y" still works for older plans.
  const planWeeksCount = mealPlan
    ? Math.max(...mealPlan.days.map((d, i) => (d.weekIndex ?? Math.floor(i / 7)))) + 1
    : 1;
  const planCurrentWeek = (() => {
    if (!mealPlan?.startDate) return 0;
    const diffDays = Math.floor((Date.now() - new Date(mealPlan.startDate + "T00:00:00").getTime()) / 86400000);
    return Math.max(0, Math.min(planWeeksCount - 1, Math.floor(diffDays / 7)));
  })();
  const [selectedWeek, setSelectedWeek] = useState(null);
  const activeWeek = selectedWeek != null ? selectedWeek : planCurrentWeek;
  const daysInActiveWeek = mealPlan
    ? mealPlan.days.filter((d, i) => (d.weekIndex ?? Math.floor(i / 7)) === activeWeek)
    : [];
  const [mealPlanDayId, setMealPlanDayId] = useState(null);
  const mealPlanDay = mealPlan ? daysInActiveWeek.find((d) => d.id === mealPlanDayId) || daysInActiveWeek[0] : null;
  const [swapping, setSwapping] = useState(null); // { slot, index, meal } | null
  const [planMealDetail, setPlanMealDetail] = useState(null); // { meal, slot } | null
  const [shoppingListOpen, setShoppingListOpen] = useState(false);
  const swapAlternatives = useMemo(() => {
    if (!swapping || !mealPlanDay) return [];
    const usedIds = new Set(Object.values(mealPlanDay.meals || {}).flat());
    const pool = (db.masterMeals || []).filter(
      (m) => m.id !== swapping.meal.id && !usedIds.has(m.id) && eligibleForSlot(m, swapping.slot)
    );
    return diverseBestMatches(
      pool,
      { calories: swapping.meal.cals, protein: swapping.meal.protein, carbs: swapping.meal.carbs, fat: swapping.meal.fat },
      8,
      1
    );
  }, [swapping, mealPlanDay, db.masterMeals]);

  function confirmSwap(newMealId) {
    if (!swapping || !mealPlanDay) return;
    swapMealPlanMeal(currentUser.id, mealPlanDay.id, swapping.slot, swapping.index, newMealId);
    showToast("Meal swapped");
    setSwapping(null);
  }

  return (
    <div className="pb-28">
      <TabHeader label="Nutrition" dark={dark} />

      {/* Clear of the logo (#260, owner). */}
      <div className="flex gap-2 px-2.5 mt-3 mb-4" data-testid="nutrition-tab-switch">
        {[
          { key: "today", label: "Today" },
          { key: "plan", label: "My Meal Guide" },
        ].map((t) => (
          <button
            key={t.key}
            onClick={() => setTab(t.key)}
            className="flex-1 px-4 py-2 rounded-xl text-sm font-medium text-center"
            style={
              // #299 (owner's reference): the chosen side is solid black (a lit
              // rim in dark mode), the other frosted glass.
              tab === t.key
                ? dark
                  ? { backgroundColor: "#000000", color: "#FFFFFF", border: "1px solid rgba(255,255,255,0.22)", boxShadow: "inset 0 1px 0 rgba(255,255,255,0.14)" }
                  : { backgroundColor: "#0A0A0B", color: "#FFFFFF", border: "1px solid #0A0A0B" }
                : { ...clientLook(dark).tile, color: dark ? "rgba(255,255,255,0.75)" : "rgba(10,10,11,0.6)" }
            }
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === "today" && (
      <div className="px-2.5 mb-1 flex items-center justify-between gap-2">
        <div className="inline-flex items-center rounded-xl" style={clientLook(dark).tile}>
          <button
            onClick={() => setNavOffset((o) => o + 1)}
            className={dark ? "w-8 h-8 flex items-center justify-center shrink-0 text-white/70 active:scale-90 transition-transform" : "w-8 h-8 flex items-center justify-center shrink-0 text-black/60 active:scale-90 transition-transform"}
          >
            <ChevronLeft size={15} />
          </button>
          <span className={dark ? "flex items-center justify-center gap-1.5 px-1 min-w-[100px] text-white text-[13px] font-bold" : "flex items-center justify-center gap-1.5 px-1 min-w-[100px] text-black text-[13px] font-bold"}>
            <Calendar size={12} className="text-blue-500" />
            {navLabel}
          </span>
          <button
            onClick={() => setNavOffset((o) => Math.max(0, o - 1))}
            disabled={navOffset === 0}
            className={`w-8 h-8 flex items-center justify-center shrink-0 active:scale-90 transition-transform ${
              navOffset === 0 ? "opacity-25 pointer-events-none" : dark ? "text-white/70" : "text-black/60"
            }`}
          >
            <ChevronRight size={15} />
          </button>
        </div>
        <button
          onClick={() => setGraphOpen(true)}
          aria-label="View nutrition history graph"
          className={dark ? "w-9 h-9 rounded-xl flex items-center justify-center shrink-0 text-white/80 active:scale-90 transition-transform" : "w-9 h-9 rounded-xl flex items-center justify-center shrink-0 text-black/70 active:scale-90 transition-transform"}
          style={clientLook(dark).tile}
        >
          <BarChart3 size={15} />
        </button>
      </div>
      )}

      {tab === "today" && (
      <>
      <div className="px-2.5 mt-3">
        <div
          onClick={() => setNutritionDetailOpen(true)}
          className="relative overflow-hidden rounded-2xl p-4 cursor-pointer active:scale-[0.98] transition-transform"
          style={clientGlass(dark)}
        >
            <div className="relative">
            <p className={`${dark ? "text-white/50" : "text-black/45"} text-[11px] font-bold tracking-[0.12em] mb-2`}>{calStatus.label}</p>
            <div className="flex items-baseline gap-2">
              <span className={`${calStatus.over ? "" : dark ? "text-white" : "text-black"} text-[28px] leading-none font-bold tabular-nums`} style={calStatus.over ? { color: OVER_RED } : undefined} data-testid="nutrition-calories-figure">
                {calStatus.figure.toLocaleString()}
              </span>
              <span className={`${dark ? "text-white/40" : "text-black/40"} text-sm`}>of {targets.calories.toLocaleString()} kcal</span>
              <span className={`ml-auto text-[13px] tabular-nums ${calStatus.side.red ? "" : dark ? "text-white/50" : "text-black/45"}`} style={calStatus.side.red ? { color: OVER_RED } : undefined} data-testid="nutrition-calories-side">
                <span className="font-semibold">{calStatus.side.amount.toLocaleString()}</span> {calStatus.side.word}
              </span>
            </div>
            <div className="mt-2.5">
              <ProgressBar trackClassName={dark ? "bg-white/15" : "bg-black/8"}
                value={nutrition.calories}
                max={targets.calories}
                color={calStatus.color}
              />
            </div>
            <div className={`grid grid-cols-3 divide-x ${dark ? "divide-white/10" : "divide-black/8"} mt-4`}>
              {[
                { l: "Protein", v: round1(nutrition.protein), t: targets.protein, capped: false },
                { l: "Carbs", v: round1(nutrition.carbs), t: targets.carbs, capped: true },
                { l: "Fat", v: round1(nutrition.fat), t: targets.fat, capped: true },
              ].map((m) => {
                const pct = m.t > 0 ? Math.min(100, Math.round((m.v / m.t) * 100)) : 0;
                return (
                  <div key={m.l} className="px-2.5 first:pl-0 last:pr-0">
                    <p className={`${dark ? "text-white/50" : "text-black/45"} text-[10px] font-bold tracking-[0.1em]`}>{m.l.toUpperCase()}</p>
                    <p className="mt-1">
                      <span className={`${dark ? "text-white" : "text-black"} text-[15px] font-bold`}>{m.v}</span>
                      <span className={`${dark ? "text-white/40" : "text-black/40"} text-xs`}> / {m.t}g</span>
                    </p>
                    <div className="flex items-center gap-1.5 mt-1.5">
                      <div className="flex-1">
                        <ProgressBar trackClassName={dark ? "bg-white/15" : "bg-black/8"} value={m.v} max={m.t} height={5} color={targetBarColor(m.v, m.t, { capped: m.capped })} />
                      </div>
                      <span className={`${dark ? "text-white/40" : "text-black/40"} text-[10px] shrink-0`}>{pct}%</span>
                    </div>
                  </div>
                );
              })}
            </div>
            </div>
        </div>
      </div>

      <div className="px-2.5 mt-4 grid grid-cols-3 gap-2">
        <NutritionQuickTile
          dark={dark}
          invert
          icon={ScanLine}
          label="Scan Food"
          onClick={() => {
            // Straight to the camera; the food page that follows has a Meal
            // picker, preset to the meal for this time of day.
            setActiveMeal(guessMealForNow());
            setBarcodeOpen(true);
          }}
        />
        <NutritionQuickTile
          dark={dark}
          icon={Search}
          label="Search Food"
          onClick={() => openAddPage(guessMealForNow())}
        />
        {/* Fuel IQ and the AiNutritionHelpCard below are the same feature —
            this tile just jumps to it. The dashboard no longer shows a
            separate "AI Food Help" tile for the same feature, but
            scrollToAiHelp/AiNutritionHelpCard itself is untouched. */}
        <NutritionQuickTile dark={dark} icon={Flame} label="Fuel IQ" onClick={scrollToAiHelp} />
      </div>
      </>
      )}

      {tab === "plan" && mealPlan && mealPlanDay && (
        <div className="space-y-4">
          <div className="relative">
            <div className="absolute top-0 left-0 right-0 h-px" style={{ background: `linear-gradient(90deg, transparent, ${MEASURE_BLUE}, transparent)` }} />
            <div className="absolute bottom-0 left-0 right-0 h-px" style={{ background: `linear-gradient(90deg, transparent, ${MEASURE_BLUE}, transparent)` }} />
            <div className="flex items-center justify-between gap-3 px-2.5 py-4">
              <div className="min-w-0">
                <span className="inline-block text-[10px] font-bold tracking-wide px-2 py-0.5 rounded-full text-white mb-1.5" style={{ backgroundColor: MEASURE_BLUE }}>
                  {planWeeksCount === 1 ? "1-WEEK GUIDE" : `WEEK ${activeWeek + 1} OF ${planWeeksCount}`}
                </span>
                <h2 className={dark ? "text-white text-xl font-bold tracking-tight" : "text-black text-xl font-bold tracking-tight"}>My Meal Guide</h2>
                <p className={dark ? "text-white/45 text-xs mt-1" : "text-black/45 text-xs mt-1"}>Built by your coach — tap any meal to log it now</p>
              </div>
              <button
                onClick={() => setShoppingListOpen(true)}
                className={dark ? "flex items-center gap-1.5 bg-white/8 text-white text-[11px] font-bold tracking-wide px-2.5 py-1.5 rounded-full shrink-0 active:scale-[0.96] transition-transform" : "flex items-center gap-1.5 bg-black/8 text-black text-[11px] font-bold tracking-wide px-2.5 py-1.5 rounded-full shrink-0 active:scale-[0.96] transition-transform"}
              >
                <ShoppingCart size={12} /> LIST
              </button>
            </div>
          </div>

          <div className="px-2.5 space-y-4">
            {(planWeeksCount > 1 || daysInActiveWeek.length > 1) && (
              <div className="space-y-2">
                {planWeeksCount > 1 && (
                  <div className="flex items-center gap-2 overflow-x-auto">
                    {Array.from({ length: planWeeksCount }, (_, w) => w).map((w) => (
                      <button
                        key={w}
                        onClick={() => {
                          setSelectedWeek(w);
                          setMealPlanDayId(null);
                        }}
                        className={`shrink-0 px-3.5 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                          w === activeWeek ? "bg-blue-500 text-white" : dark ? "bg-white/5 text-white/50" : "bg-black/5 text-black/50"
                        }`}
                      >
                        Week {w + 1}
                      </button>
                    ))}
                  </div>
                )}
                {daysInActiveWeek.length > 1 && (
                  <div className="flex items-center gap-2 overflow-x-auto">
                    {daysInActiveWeek.map((d) => (
                      <button
                        key={d.id}
                        onClick={() => setMealPlanDayId(d.id)}
                        className={`shrink-0 px-3.5 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                          d.id === mealPlanDay.id ? "bg-black text-white" : dark ? "bg-white/8 text-white/60" : "bg-black/8 text-black/60"
                        } ${dark && d.id === mealPlanDay.id ? "!bg-white !text-black" : ""}`}
                      >
                        {d.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {(() => {
              const dayMeals = ["Breakfast", "Lunch", "Dinner", "Snacks"].flatMap((slot) =>
                (mealPlanDay.meals?.[slot] || []).map((mealId, i) => ({ slot, mealId, i, m: mealsById[mealId] })).filter((x) => x.m)
              );
              const dayTotals = dayMeals.reduce(
                (a, { m }) => ({
                  cals: a.cals + (m.cals || 0),
                  protein: a.protein + (m.protein || 0),
                  carbs: a.carbs + (m.carbs || 0),
                  fat: a.fat + (m.fat || 0),
                }),
                { cals: 0, protein: 0, carbs: 0, fat: 0 }
              );
              return (
                <>
                  <Card dark={dark} className="!py-3.5 shadow-sm">
                    <p className={dark ? "text-white/40 text-[11px] font-bold tracking-wide mb-2.5" : "text-black/40 text-[11px] font-bold tracking-wide mb-2.5"}>
                      {mealPlanDay.label?.toUpperCase() || "THIS DAY"} · PLAN TOTALS
                    </p>
                    <div className="grid grid-cols-4 gap-2">
                      {[
                        ["Cals", Math.round(dayTotals.cals), ""],
                        ["Protein", round1(dayTotals.protein), "g"],
                        ["Carbs", round1(dayTotals.carbs), "g"],
                        ["Fat", round1(dayTotals.fat), "g"],
                      ].map(([l, v, u]) => (
                        <div key={l} className="text-center">
                          <p className={dark ? "text-white font-bold text-sm" : "text-black font-bold text-sm"}>
                            {v}
                            {u}
                          </p>
                          <p className={dark ? "text-white/40 text-[10px] mt-0.5" : "text-black/40 text-[10px] mt-0.5"}>{l}</p>
                        </div>
                      ))}
                    </div>
                  </Card>

                  {dayMeals.length === 0 ? (
                    <p className={dark ? "text-white/30 text-sm text-center py-8" : "text-black/30 text-sm text-center py-8"}>No meals set for this day.</p>
                  ) : (
                    ["Breakfast", "Lunch", "Dinner", "Snacks"].map((slot) => {
                      const items = dayMeals.filter((x) => x.slot === slot);
                      if (items.length === 0) return null;
                      return (
                        <div key={slot}>
                          <p className={dark ? "text-white/35 text-[11px] font-bold tracking-wide mb-2 ml-1" : "text-black/35 text-[11px] font-bold tracking-wide mb-2 ml-1"}>{slot.toUpperCase()}</p>
                          <div className="space-y-3">
                            {items.map(({ mealId, i, m }) => (
                              <div key={`${mealId}_${i}`} className={dark ? "bg-white/[0.04] border border-white/8 rounded-2xl overflow-hidden shadow-sm" : "bg-black/[0.02] border border-black/8 rounded-2xl overflow-hidden shadow-sm"}>
                                <div className="relative">
                                  {m.photoUrl ? (
                                    <img src={m.photoUrl} alt="" className="w-full h-40 object-cover" />
                                  ) : (
                                    <div className={dark ? "w-full h-40 bg-white/8 flex items-center justify-center" : "w-full h-40 bg-black/[0.06] flex items-center justify-center"}>
                                      <UtensilsCrossed size={28} className={dark ? "text-white/20" : "text-black/15"} />
                                    </div>
                                  )}
                                  <div className="absolute top-2.5 right-2.5 flex gap-1.5">
                                    <button onClick={() => logSavedMeal(m, slot)} title="Log this meal now" className="w-8 h-8 rounded-lg bg-black/55 flex items-center justify-center text-white">
                                      <Plus size={14} />
                                    </button>
                                    <button onClick={() => setSwapping({ slot, index: i, meal: m })} title="Swap for a similar meal" className="w-8 h-8 rounded-lg bg-black/55 flex items-center justify-center text-white">
                                      <Repeat size={14} />
                                    </button>
                                  </div>
                                </div>
                                <button onClick={() => setPlanMealDetail({ meal: m, slot })} className="block w-full text-left px-3.5 py-3">
                                  <p className={dark ? "text-white text-sm font-semibold" : "text-black text-sm font-semibold"}>{m.name}</p>
                                  <p className={dark ? "text-white/40 text-xs mt-1" : "text-black/40 text-xs mt-1"}>
                                    {m.cals} kcal · P{m.protein} C{m.carbs} F{m.fat}
                                  </p>
                                </button>
                              </div>
                            ))}
                          </div>
                        </div>
                      );
                    })
                  )}
                </>
              );
            })()}
          </div>
        </div>
      )}

      {tab === "plan" && !mealPlan && (
        <div className="px-2.5">
          <Card dark={dark}>
            <div className="flex flex-col items-center text-center py-10 px-4">
              <div className={dark ? "w-14 h-14 rounded-2xl bg-white/8 flex items-center justify-center mb-4" : "w-14 h-14 rounded-2xl bg-black/5 flex items-center justify-center mb-4"}>
                <UtensilsCrossed size={22} className={dark ? "text-white/40" : "text-black/30"} />
              </div>
              <p className={dark ? "text-white font-semibold" : "text-black font-semibold"}>No meal guide yet</p>
              <p className={dark ? "text-white/40 text-sm mt-1.5" : "text-black/40 text-sm mt-1.5"}>Your coach hasn't built you a meal guide yet — check back soon.</p>
              <p className={dark ? "text-white/30 text-xs mt-4 max-w-xs" : "text-black/30 text-xs mt-4 max-w-xs"}>
                Want a custom meal plan and grocery list built around your goals? Message your coach about upgrading your plan.
              </p>
            </div>
          </Card>
        </div>
      )}

      {tab === "today" && (
      <div className="px-2.5 mt-7">
        <h2 className={dark ? "text-white text-lg font-bold mb-3" : "text-black text-lg font-bold mb-3"}>{navOffset === 0 ? "Today's Meals" : `${navLabel}'s Meals`}</h2>
        <div
          className={dark ? "rounded-2xl divide-y divide-white/8" : "rounded-2xl divide-y divide-black/8"}
          style={clientGlass(dark)}
        >
          {mealCategories.map((meal) => {
            const items = nutrition.meals[meal] || [];
            const totalCals = Math.round(items.reduce((a, f) => a + (Number(f.cals) || 0), 0));
            // An empty meal that was logged the day before offers that
            // same meal back in one tap — the commonest repeat there is.
            const yesterdayItems = items.length === 0 ? yesterdayItemsFor(meal) : [];
            return (
              <div key={meal} className="flex items-center gap-3 px-4 py-3.5">
                <div className="flex-1 min-w-0">
                  <button onClick={() => setDetailMeal(meal)} className="w-full min-w-0 text-left">
                    <p className={dark ? "text-white font-semibold" : "text-black font-semibold"}>{meal}</p>
                    <p className={dark ? "text-white/40 text-xs mt-0.5" : "text-black/40 text-xs mt-0.5"}>
                      {items.length === 0 ? "No items logged" : `${totalCals} kcal · ${items.length} item${items.length === 1 ? "" : "s"}`}
                    </p>
                  </button>
                  {yesterdayItems.length > 0 && (
                    <button
                      onClick={() => copyMeal(yesterdayItems, meal).catch(() => {})}
                      className="mt-1.5 inline-flex items-center gap-1 text-xs font-semibold active:opacity-60"
                      style={{ color: MEASURE_BLUE }}
                    >
                      <Copy size={12} /> Same as {navOffset === 0 ? "yesterday" : "the day before"} · {Math.round(yesterdayItems.reduce((a, f) => a + (Number(f.cals) || 0), 0))} kcal
                    </button>
                  )}
                </div>
                <button
                  onClick={() => openAddPage(meal)}
                  aria-label={`Add food to ${meal}`}
                  className="shrink-0 w-8 h-8 rounded-full flex items-center justify-center active:scale-90 transition-transform"
                  style={{ backgroundColor: MEASURE_BLUE, color: "#fff" }}
                >
                  <Plus size={16} />
                </button>
                <button onClick={() => setDetailMeal(meal)} aria-label={`View ${meal}`} className="shrink-0">
                  <ChevronRight size={15} className={dark ? "text-white/25" : "text-black/25"} />
                </button>
              </div>
            );
          })}
        </div>
      </div>
      )}

      {tab === "today" && (
      <div className="px-2.5 mt-4">
        <Card dark={dark} className="!py-3 shadow-sm">
          <div className="flex items-center gap-3">
            <WaterCup value={nutrition.water} max={targets.water} size={32} dark={dark} />
            <div className="flex-1 min-w-0">
              <p className={dark ? "text-white text-sm font-semibold flex items-center gap-1.5" : "text-black text-sm font-semibold flex items-center gap-1.5"}>
                {nutrition.water >= targets.water ? (
                  <Droplets size={13} className={dark ? "text-white" : "text-black"} />
                ) : (
                  <GlassWater size={13} className={dark ? "text-white/60" : "text-black/60"} />
                )}{" "}
                Water
              </p>
              <p className={dark ? "text-white/50 text-xs mt-0.5" : "text-black/50 text-xs mt-0.5"}>
                <span className={dark ? "text-white font-semibold" : "text-black font-semibold"}>{nutrition.water}L</span> / {targets.water}L
              </p>
            </div>
          </div>
          <div className="flex gap-1.5 mt-2.5">
            <button
              aria-label="Remove 250 ml"
              onClick={() => onAddWater(-0.25, viewDateKey)}
              disabled={!(nutrition.water > 0)}
              className={dark ? "w-10 flex items-center justify-center bg-white/8 text-white rounded-lg active:scale-90 transition-transform duration-150 disabled:opacity-30" : "w-10 flex items-center justify-center bg-black/8 text-black rounded-lg active:scale-90 transition-transform duration-150 disabled:opacity-30"}
            >
              <Minus size={13} />
            </button>
            <button
              onClick={() => onAddWater(0.25, viewDateKey)}
              className={dark ? "flex-1 bg-white/8 text-white text-xs font-semibold py-1.5 rounded-lg active:scale-90 transition-transform duration-150" : "flex-1 bg-black/8 text-black text-xs font-semibold py-1.5 rounded-lg active:scale-90 transition-transform duration-150"}
            >
              +250ml
            </button>
            <button
              onClick={() => onAddWater(0.5, viewDateKey)}
              className={dark ? "flex-1 bg-white/8 text-white text-xs font-semibold py-1.5 rounded-lg active:scale-90 transition-transform duration-150" : "flex-1 bg-black/8 text-black text-xs font-semibold py-1.5 rounded-lg active:scale-90 transition-transform duration-150"}
            >
              +500ml
            </button>
            <button
              onClick={() => setWaterSheetOpen(true)}
              className={dark ? "flex-1 bg-white/8 text-white text-xs font-semibold py-1.5 rounded-lg active:scale-[0.97] transition-transform" : "flex-1 bg-black/8 text-black text-xs font-semibold py-1.5 rounded-lg active:scale-[0.97] transition-transform"}
            >
              Custom
            </button>
          </div>
        </Card>
      </div>
      )}

      {tab === "today" && (
        <div className={dark ? "mx-2.5 mt-4 flex items-center gap-3 rounded-2xl border border-white/10 px-4 py-3" : "mx-2.5 mt-4 flex items-center gap-3 rounded-2xl border border-black/10 px-4 py-3"}>
          <Target size={16} style={{ color: MEASURE_BLUE }} className="shrink-0" />
          <div className="min-w-0">
            <p className={dark ? "text-white text-xs font-semibold" : "text-black text-xs font-semibold"}>Hit your targets. Build better habits.</p>
            <p className={dark ? "text-white/40 text-[11px] mt-0.5" : "text-black/40 text-[11px] mt-0.5"}>Fuel your performance, day by day.</p>
          </div>
        </div>
      )}

      {tab === "today" && (
        <div className="mt-5" ref={aiHelpRef}>
          <AiNutritionHelpCard
            targets={targets}
            todayNutrition={todayNutrition}
            nutritionProfile={currentUser.nutritionProfile || {}}
            onAddFood={(meal, food, logId) => onAddFood(meal, food, localDateKey(), logId)?.catch(() => {})}
            showToast={showToast}
            dark={dark}
          />
        </div>
      )}

      <BottomSheet dark={dark} open={!!detailMeal} onClose={() => setDetailMeal(null)} title={detailMeal || ""}>
        {detailMeal &&
          (() => {
            const items = nutrition.meals[detailMeal] || [];
            const totals = items.reduce(
              (a, f) => ({ cals: a.cals + f.cals, protein: a.protein + f.protein, carbs: a.carbs + f.carbs, fat: a.fat + f.fat }),
              { cals: 0, protein: 0, carbs: 0, fat: 0 }
            );
            return (
              <div>
                <div className={dark ? "bg-white/8 rounded-2xl p-3.5 grid grid-cols-4 gap-2 mb-4" : "bg-black/8 rounded-2xl p-3.5 grid grid-cols-4 gap-2 mb-4"}>
                  {[
                    ["Cals", Math.round(totals.cals)],
                    ["Protein", `${round1(totals.protein)}g`],
                    ["Carbs", `${round1(totals.carbs)}g`],
                    ["Fat", `${round1(totals.fat)}g`],
                  ].map(([l, v]) => (
                    <div key={l} className="text-center">
                      <p className={dark ? "text-white font-bold text-sm" : "text-black font-bold text-sm"}>{v}</p>
                      <p className={dark ? "text-white/40 text-[10px] mt-0.5" : "text-black/40 text-[10px] mt-0.5"}>{l}</p>
                    </div>
                  ))}
                </div>

                {items.length === 0 ? (
                  <p className={dark ? "text-white/30 text-sm text-center py-4" : "text-black/30 text-sm text-center py-4"}>No items logged yet</p>
                ) : (
                  <div className="space-y-2 mb-2">
                    {items.map((f) => {
                      const amount = entryAmountLabel(f);
                      return (
                        <SwipeableRow key={f.id} onDelete={() => onRemoveFood(detailMeal, f.id, viewDateKey)}>
                          <button
                            onClick={() => openEntryEditor(detailMeal, f)}
                            aria-label={`Edit ${f.name}`}
                            className={dark ? "w-full text-left flex items-center gap-3 bg-white/[0.02] border border-white/5 rounded-xl px-3 py-2.5 active:opacity-70" : "w-full text-left flex items-center gap-3 bg-black/[0.02] border border-black/5 rounded-xl px-3 py-2.5 active:opacity-70"}
                          >
                            {f.photoUrl ? (
                              <img src={f.photoUrl} alt="" className="w-10 h-10 rounded-lg object-cover shrink-0" />
                            ) : (
                              <div className={dark ? "w-10 h-10 rounded-lg bg-white/8 flex items-center justify-center shrink-0" : "w-10 h-10 rounded-lg bg-black/8 flex items-center justify-center shrink-0"}>
                                <UtensilsCrossed size={16} className={dark ? "text-white/30" : "text-black/30"} />
                              </div>
                            )}
                            <div className="min-w-0 flex-1">
                              <p className={dark ? "text-white text-sm font-semibold truncate" : "text-black text-sm font-semibold truncate"}>{baseFoodName(f)}</p>
                              <p className={dark ? "text-white/40 text-[11px] mt-0.5 truncate" : "text-black/40 text-[11px] mt-0.5 truncate"}>
                                {amount ? `${amount} · ` : ""}
                                {round1(f.protein)}g P · {round1(f.carbs)}g C · {round1(f.fat)}g F
                              </p>
                            </div>
                            <span className={dark ? "text-white font-semibold text-sm shrink-0" : "text-black font-semibold text-sm shrink-0"}>{f.cals}</span>
                          </button>
                        </SwipeableRow>
                      );
                    })}
                    <p className={dark ? "text-white/25 text-[10px] text-center pt-0.5" : "text-black/25 text-[10px] text-center pt-0.5"}>Tap an item to change it · swipe left to remove it</p>
                  </div>
                )}

                <div className="flex gap-2 mt-3">
                  <button
                    onClick={() => {
                      const meal = detailMeal;
                      setDetailMeal(null);
                      openAddPage(meal);
                    }}
                    className={dark ? "flex-1 bg-white/5 text-white/70 text-sm font-medium py-2.5 rounded-xl flex items-center justify-center gap-1.5" : "flex-1 bg-black/5 text-black/70 text-sm font-medium py-2.5 rounded-xl flex items-center justify-center gap-1.5"}
                  >
                    <Plus size={14} /> Add food
                  </button>
                  {items.length > 0 && (
                    <button
                      onClick={() => {
                        // Turns a meal logged once into a reusable My Meal,
                        // instead of rebuilding it ingredient by ingredient.
                        setEditingSavedMealId(null);
                        setMealPrefill({ name: detailMeal, ingredients: items.map((f) => ({ ...f })) });
                        setDetailMeal(null);
                        setCreateMealOpen(true);
                      }}
                      className={dark ? "flex-1 bg-white/5 text-white/70 text-sm font-medium py-2.5 rounded-xl flex items-center justify-center gap-1.5" : "flex-1 bg-black/5 text-black/70 text-sm font-medium py-2.5 rounded-xl flex items-center justify-center gap-1.5"}
                    >
                      <BookmarkPlus size={14} /> Save as meal
                    </button>
                  )}
                </div>
                {items.length > 0 && navOffset > 0 && (
                  <button
                    onClick={() => {
                      const meal = detailMeal;
                      copyMeal(items, meal, localDateKey())
                        .then(() => setDetailMeal(null))
                        .catch(() => {});
                    }}
                    className="w-full mt-2 text-sm font-semibold py-2.5 rounded-xl flex items-center justify-center gap-1.5 text-white active:scale-[0.98] transition-transform"
                    style={{ backgroundColor: MEASURE_BLUE }}
                  >
                    <Copy size={14} /> Copy to today's {detailMeal}
                  </button>
                )}
              </div>
            );
          })()}
      </BottomSheet>

      <AddFoodPage
        open={addPageOpen}
        onClose={() => setAddPageOpen(false)}
        dark={dark}
        meal={activeMeal}
        meals={mealCategories}
        onMealChange={setActiveMeal}
        dateLabel={navOffset === 0 ? null : navLabel}
        foods={allFoods}
        afcdFoods={AFCD_FOODS}
        frequentFoods={frequentFoods}
        historyCounts={historyCounts}
        savedMeals={savedMeals}
        previousMeals={previousMeals}
        addedItems={sessionAdds}
        onQuickLog={quickLog}
        onOpenFood={openFood}
        onLogSavedMeal={(m) => logSavedMeal(m)}
        onEditSavedMeal={(m) => {
          setEditingSavedMealId(m.id);
          setMealPrefill(m);
          setCreateMealOpen(true);
        }}
        onCreateMeal={() => {
          setEditingSavedMealId(null);
          setMealPrefill(null);
          setCreateMealOpen(true);
        }}
        onCopyMeal={(p) => copyMeal(p.items, activeMeal)}
        onScan={() => setBarcodeOpen(true)}
        onPhotoMeal={() => setPhotoOpen(true)}
        onQuickAdd={() => setQuickAddOpen(true)}
        renderSavedMealRow={(meal, children) => (
          <SwipeableRow key={meal.id} onDelete={() => onDeleteSavedMeal(meal.id)} rounded="rounded-2xl">
            <div className="rounded-2xl" style={clientGlass(dark)}>
              {children}
            </div>
          </SwipeableRow>
        )}
      />

      <FoodQuantitySheet
        dark={dark}
        layout="page"
        food={pendingFood?.food || null}
        initialUnitId={pendingFood?.initialUnitId}
        initialQty={pendingFood?.initialQty}
        meal={pendingMeal}
        meals={mealCategories}
        onMealChange={setPendingMeal}
        pageTitle={pendingFood?.edit ? "Edit Entry" : "Add Food"}
        confirmLabel={pendingFood?.edit ? "Save" : "Log"}
        onClose={() => setPendingFood(null)}
        onDelete={
          pendingFood?.edit
            ? async () => {
                const { meal, entry } = pendingFood.edit;
                await onRemoveFood(meal, entry.id, viewDateKey);
                setPendingFood(null);
              }
            : undefined
        }
        onConfirm={async (scaled, logId) => {
          const food = pendingFood?.food;
          const entry = food && !food.servingOnly ? { ...scaled, src: sourceSnapshot(food) } : scaled;
          if (pendingFood?.edit) {
            const { meal, entry: old } = pendingFood.edit;
            // Keeps what the old entry was (a saved meal's photo, etc.).
            const merged = old.photoUrl && !entry.photoUrl ? { ...entry, photoUrl: old.photoUrl } : entry;
            await onUpdateFood(meal, old.id, pendingMeal, merged, viewDateKey);
            setPendingFood(null);
            return;
          }
          // Only closes on a confirmed save — closing first made a slow save
          // look identical to one that silently did nothing, which is what
          // sent a client back to scan the same item again and log it
          // twice. On failure this stays open (addFood's own toast says
          // why) so retrying doesn't need a second scan.
          await onAddFood(pendingMeal, entry, viewDateKey, logId);
          noteAdded(entry);
          setPendingFood(null);
        }}
        onSaveCorrection={
          createFood
            ? (corrected) => setPendingFood((p) => (p ? { ...p, food: createFood(buildCorrectedFood(p.food, corrected)) } : p))
            : undefined
        }
      />

      <BottomSheet dark={dark} open={waterSheetOpen} onClose={() => setWaterSheetOpen(false)} title="Log Water">
        <div className="grid grid-cols-3 gap-2">
          {[0.1, 0.2, 0.33, 0.5, 0.75, 1.0].map((v) => (
            <button
              key={v}
              onClick={() => {
                onAddWater(v, viewDateKey);
                setWaterSheetOpen(false);
              }}
              className={dark ? "bg-white/8 rounded-xl py-4 text-white font-semibold" : "bg-black/8 rounded-xl py-4 text-black font-semibold"}
            >
              {v * 1000}ml
            </button>
          ))}
        </div>
      </BottomSheet>

      <BarcodeScanSheet
        dark={dark}
        open={barcodeOpen}
        onClose={() => setBarcodeOpen(false)}
        onAdd={(food) => {
          setBarcodeOpen(false);
          setPendingMeal(activeMeal);
          setPendingFood({ food });
        }}
      />
      <QuickAddFoodSheet
        dark={dark}
        open={quickAddOpen}
        onClose={() => setQuickAddOpen(false)}
        onAdd={(food) => {
          setQuickAddOpen(false);
          // Same next step as picking a food from search or a barcode scan
          // — the quantity sheet opens defaulted to the serving size just
          // entered, and lets it be scaled up or down before logging.
          setPendingMeal(activeMeal);
          setPendingFood({ food });
        }}
      />
      <PhotoEstimateSheet
        dark={dark}
        open={photoOpen}
        onClose={() => setPhotoOpen(false)}
        onAdd={(estimate) => {
          setPhotoOpen(false);
          guardedAdd({
            id: `photo_${Date.now()}`,
            name: estimate.name,
            cals: estimate.cals,
            protein: estimate.protein,
            carbs: estimate.carbs,
            fat: estimate.fat,
            photoUrl: estimate.photoUrl,
          });
        }}
        onSaveAsMeal={saveMealFromEstimate}
      />
      <CreateMealSheet
        dark={dark}
        open={createMealOpen}
        onClose={() => setCreateMealOpen(false)}
        prefill={mealPrefill}
        title={editingSavedMealId ? "Edit Meal" : "Create Meal"}
        onSave={(meal) => {
          if (editingSavedMealId) {
            onUpdateSavedMeal(editingSavedMealId, meal);
            showToast(`Updated "${meal.name}"`);
          } else {
            onCreateSavedMeal(meal);
            showToast(`Saved "${meal.name}" to My Meals`);
          }
          setEditingSavedMealId(null);
          setCreateMealOpen(false);
        }}
      />

      <SwapMealSheet
        open={!!swapping}
        onClose={() => setSwapping(null)}
        meal={swapping?.meal}
        alternatives={swapAlternatives}
        onPick={confirmSwap}
      />

      <PlanMealDetailSheet
        open={!!planMealDetail}
        onClose={() => setPlanMealDetail(null)}
        meal={planMealDetail?.meal}
        slot={planMealDetail?.slot}
        onLog={(m, slot) => {
          logSavedMeal(m, slot);
          setPlanMealDetail(null);
        }}
      />

      <ShoppingListSheet
        dark={dark}
        open={shoppingListOpen}
        onClose={() => setShoppingListOpen(false)}
        plan={mealPlan}
        mealsById={mealsById}
        clientName={currentUser.name}
      />

      <NutritionDetailSheet
        open={nutritionDetailOpen}
        onClose={() => setNutritionDetailOpen(false)}
        nutrition={nutrition}
        targets={targets}
      />

      <NutritionGraphScreen
        open={graphOpen}
        onClose={() => setGraphOpen(false)}
        nutritionByDateKey={nutritionByDateKey}
        targets={targets}
        showToast={showToast}
      />
    </div>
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

// The most recent day with any synced WHOOP data — read-only, since this
// is pulled in automatically from the client's own WHOOP account rather
// than something to type in here (see onAddPhoto-style LogBodyMetricSheet
// for the manual version of this pattern). Nothing renders until there's
// at least one day of synced data, so a client who hasn't connected WHOOP
// sees no trace of this card.
function WhoopCard({ bodyMetrics, dark }) {
  const latest = useMemo(() => {
    return [...(bodyMetrics || [])]
      .filter((m) => m.whoopRecoveryScore != null || m.whoopStrain != null || m.whoopSleepPerformance != null)
      .sort((a, b) => b.date.localeCompare(a.date))[0];
  }, [bodyMetrics]);

  if (!latest) return null;

  const recoveryColor =
    latest.whoopRecoveryScore == null
      ? dark
        ? "text-white/40"
        : "text-black/40"
      : latest.whoopRecoveryScore >= 67
      ? "text-emerald-500"
      : latest.whoopRecoveryScore >= 34
      ? "text-orange-500"
      : "text-red-500";

  return (
    <Card dark={dark}>
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-2">
          <Heart size={15} className={dark ? "text-white/50" : "text-black/50"} />
          <p className={dark ? "text-white font-semibold" : "text-black font-semibold"}>WHOOP</p>
        </div>
        <p className={dark ? "text-white/30 text-xs" : "text-black/30 text-xs"}>
          {new Date(`${latest.date}T00:00:00`).toLocaleDateString(undefined, { month: "short", day: "numeric" })}
        </p>
      </div>
      <div className="grid grid-cols-3 gap-3">
        <div>
          <p className={`text-xl font-bold tabular-nums ${recoveryColor}`}>
            {latest.whoopRecoveryScore != null ? `${latest.whoopRecoveryScore}%` : "—"}
          </p>
          <p className={dark ? "text-white/40 text-[11px] mt-0.5" : "text-black/40 text-[11px] mt-0.5"}>Recovery</p>
        </div>
        <div>
          <p className={dark ? "text-white text-xl font-bold tabular-nums" : "text-black text-xl font-bold tabular-nums"}>
            {latest.whoopStrain != null ? latest.whoopStrain.toFixed(1) : "—"}
          </p>
          <p className={dark ? "text-white/40 text-[11px] mt-0.5" : "text-black/40 text-[11px] mt-0.5"}>Strain</p>
        </div>
        <div>
          <p className={dark ? "text-white text-xl font-bold tabular-nums" : "text-black text-xl font-bold tabular-nums"}>
            {latest.whoopSleepPerformance != null ? `${Math.round(latest.whoopSleepPerformance)}%` : "—"}
          </p>
          <p className={dark ? "text-white/40 text-[11px] mt-0.5" : "text-black/40 text-[11px] mt-0.5"}>Sleep</p>
        </div>
      </div>
    </Card>
  );
}

// A whole body-stats check-in in one sheet: weight, body fat, lean mass,
// tape measurements and progress photos, all on one date, instead of a
// separate "+" on each Progress card. Only what's filled in is saved, each
// through the same log call its own card uses.
export function BodyStatsCheckInSheet({ open, onClose, onSave, lastValues, busy }) {
  const dark = useClientDark();
  const [dateKey, setDateKey] = useState(() => localDateKey());
  const [values, setValues] = useState({});
  const [showMeasurements, setShowMeasurements] = useState(false);
  // #326: photos picked as Front / Side / Back (the same guide as Progress
  // Photos): [{ file, pose }]; previews made per file.
  const [files, setFiles] = useState([]);
  const previews = useMemo(() => files.map((f) => ({ ...f, url: URL.createObjectURL(f.file) })), [files]);
  useEffect(() => () => previews.forEach((p) => URL.revokeObjectURL(p.url)), [previews]);

  useEffect(() => {
    if (open) {
      setDateKey(localDateKey());
      setValues({});
      setShowMeasurements(false);
      setFiles([]);
    }
  }, [open]);

  const entered = Object.entries(values).filter(([, v]) => v !== "");
  const invalid = entered.some(([, v]) => isNaN(Number(v)) || Number(v) <= 0);
  const canSave = !!dateKey && !invalid && (entered.length > 0 || files.length > 0) && !busy;

  function input(cfg) {
    const last = lastValues?.[cfg.key];
    return (
      <Field key={cfg.key} dark={dark} label={`${cfg.label.toUpperCase()} (${cfg.unit.toUpperCase()})`}>
        <TextInput
          dark={dark}
          type="number"
          inputMode="decimal"
          value={values[cfg.key] ?? ""}
          onChange={(e) => setValues((v) => ({ ...v, [cfg.key]: e.target.value }))}
          placeholder={last != null ? `Last: ${last}` : cfg.placeholder}
        />
      </Field>
    );
  }

  function save() {
    const metrics = {};
    let weight = null;
    for (const [k, v] of entered) {
      if (k === "weight") weight = Number(v);
      else metrics[k] = Number(v);
    }
    onSave({ dateKey, weight, metrics, files });
  }

  return (
    <BottomSheet dark={dark} open={open} onClose={onClose} title="Log Body Stats">
      <Field dark={dark} label="DATE">
        <TextInput dark={dark} type="date" value={dateKey} max={localDateKey()} onChange={(e) => setDateKey(e.target.value)} />
      </Field>
      <div className="mt-3 space-y-3">
        {input({ key: "weight", label: "Weight", unit: "kg", placeholder: "e.g. 82.4" })}
        <div className="grid grid-cols-2 gap-3">
          {input(BODY_FAT_CONFIG)}
          {input(LEAN_MASS_CONFIG)}
        </div>
      </div>
      {invalid && <p className="text-red-500 text-xs mt-1.5">Enter numbers greater than 0</p>}

      {showMeasurements ? (
        <div className="grid grid-cols-2 gap-3 mt-3">{BODY_MEASUREMENTS_CONFIG.map(input)}</div>
      ) : (
        <button
          type="button"
          onClick={() => setShowMeasurements(true)}
          className={`w-full mt-3 py-2.5 rounded-xl text-xs font-semibold border border-dashed ${dark ? "border-white/15 text-white/60" : "border-black/15 text-black/60"}`}
        >
          + Add measurements (neck, chest, waist, arms…)
        </button>
      )}

      <p className={`text-xs tracking-wide mt-5 mb-2 ${dark ? "text-white/40" : "text-black/40"}`}>PROGRESS PHOTOS</p>
      <PoseSlots
        items={previews}
        dark={dark}
        onAdd={(picked, pose) => setFiles((f) => [...f, ...picked.map((file) => ({ file, pose }))])}
        onRemove={(item) => setFiles((f) => f.filter((x) => x.file !== item.file))}
      />

      <PrimaryButton dark={dark} className="w-full mt-5" disabled={!canSave} onClick={save}>
        <Check size={16} /> {busy ? "Uploading…" : "SAVE CHECK-IN"}
      </PrimaryButton>
    </BottomSheet>
  );
}

export function ProgressScreen({ userId, photos, onAddPhoto, onDeletePhoto, weighIns, onLogWeight, onDeleteWeighIn, logsForClient, exercisesById, bodyMetrics, onLogBodyMetric, onDeleteBodyMetric, scheduledWorkouts, autoOpenWeighInKey, reviewData = null, checkInDue = false, onOpenCheckIns, goal = null, onSaveGoal = null }) {
  const dark = useClientDark();
  const [uploading, setUploading] = useState(false);
  const [openMetric, setOpenMetric] = useState(null);
  const [weightHistoryOpen, setWeightHistoryOpen] = useState(false);
  const [quickLogOpen, setQuickLogOpen] = useState(false);
  const [checkInOpen, setCheckInOpen] = useState(false);
  const [logMetricConfig, setLogMetricConfig] = useState(null);
  const [historyMetricConfig, setHistoryMetricConfig] = useState(null);

  // "Body stats check-in due today" jumps straight here from Home/the
  // notification bell — landing on the tab isn't the ask, opening the
  // check-in sheet itself is. autoOpenWeighInKey increments each time that
  // happens, so a repeat tap re-opens it even if the client dismissed it.
  useEffect(() => {
    if (autoOpenWeighInKey) setCheckInOpen(true);
  }, [autoOpenWeighInKey]);

  const bodyMetricEntries = useMemo(
    () => buildBodyMetricEntries(bodyMetrics, [...BODY_METRICS_CONFIG, ...HEALTH_METRICS_CONFIG, BODY_FAT_CONFIG, LEAN_MASS_CONFIG, ...BODY_MEASUREMENTS_CONFIG]),
    [bodyMetrics]
  );

  const weeklyVolume = useMemo(() => computeWeeklyVolume(logsForClient), [logsForClient]);
  const personalBests = useMemo(() => computePersonalBests(logsForClient, exercisesById), [logsForClient, exercisesById]);
  const achievements = useMemo(
    () => computeAchievements(logsForClient, weighIns, exercisesById),
    [logsForClient, weighIns, exercisesById]
  );
  const timeline = useMemo(
    () => computePerformanceTimeline(logsForClient, weighIns, exercisesById, 30, scheduledWorkouts),
    [logsForClient, weighIns, exercisesById, scheduledWorkouts]
  );
  const monthlyVolume = useMemo(() => computeMonthlyVolume(logsForClient), [logsForClient]);
  const prevMonthlyVolume = useMemo(() => computeMonthlyVolume(logsForClient, 1), [logsForClient]);
  const monthlyConsistency = useMemo(
    () => computeMonthlyConsistency(logsForClient, scheduledWorkouts),
    [logsForClient, scheduledWorkouts]
  );

  const tiles = useMemo(() => {
    const workoutsSeries = computeWorkoutsSeries(logsForClient);
    // #290: one streak for the app — the same figure as Home's card.
    const streak = sessionStreak({ logs: logsForClient, scheduled: scheduledWorkouts, exercisesById, todayKey: localDateKey() });
    return [
      { key: "workouts", label: "Workouts Completed", unit: "", decimals: 0, series: workoutsSeries, latest: logsForClient.length, date: "all-time" },
      {
        key: "streak",
        label: "Current Streak",
        unit: "",
        decimals: 0,
        series: null,
        latest: streak,
        date: streak === 1 ? "session in a row" : "sessions in a row",
      },
      {
        key: "prs",
        label: "Personal Bests",
        unit: "",
        decimals: 0,
        series: null,
        latest: computePRsInLastNDays(logsForClient, 30),
        date: "this month",
      },
      {
        key: "consistency",
        label: "Training Consistency",
        unit: "",
        decimals: 0,
        series: null,
        latest: monthlyConsistency.pct != null ? `${monthlyConsistency.pct}%` : "—",
        date:
          monthlyConsistency.pct != null ? `${monthlyConsistency.completed} of ${monthlyConsistency.expected} this month` : "this month",
      },
    ];
  }, [logsForClient, scheduledWorkouts, monthlyConsistency, exercisesById]);

  const latestWeighIn = weighIns[weighIns.length - 1];
  const firstWeighIn = weighIns[0];
  const weightChange = latestWeighIn && firstWeighIn ? Math.round((latestWeighIn.weight - firstWeighIn.weight) * 10) / 10 : null;
  const weightChartData = weighIns.map((w) => ({
    date: new Date(w.date).toLocaleDateString(undefined, { month: "short", day: "numeric" }),
    value: w.weight,
  }));

  // files is an array — any number of photos can be added in one go, all
  // backdated to the same chosen date, instead of one file at a time
  // always stamped "now" (the same backdate-friendly pattern as weigh-ins).
  // files: File[] (all `pose`), or [{ file, pose }] from the check-in sheet.
  async function handleAddPhoto(files, dateKey, pose) {
    setUploading(true);
    try {
      for (const item of files) {
        try {
          const dataUrl = await fileToCompressedDataUrl(item.file || item);
          onAddPhoto(userId, dataUrl, "", dateKey, item.pose || pose);
        } catch {
          // skip a bad file in the batch — keep going with the rest
        }
      }
    } finally {
      setUploading(false);
    }
  }

  // Every box on Progress is frosted glass (the app-wide Card surface): in
  // light mode the tab sits on the off-white SURFACE so the glass reads,
  // the way Train Solo's Progress does.
  return (
    <div className="pb-28 min-h-screen" style={dark ? undefined : { backgroundColor: SURFACE }}>
      <TabHeader label="Progress" dark={dark} />

      {/* Train Solo's Progress order (#248): main goal, then the muscle map,
          then the performance timeline. */}
      <div className="px-2.5 space-y-4 mb-4">
        {onSaveGoal && (
          <React.Suspense fallback={null}>
            <ClientGoalCard
              goal={goal}
              logs={logsForClient}
              weighIns={weighIns}
              bodyMetrics={bodyMetrics}
              exercises={Object.values(exercisesById || {})}
              dark={dark}
              onSave={onSaveGoal}
              onLogWeight={(w) => onLogWeight?.(w)}
            />
          </React.Suspense>
        )}
        {/* Right under the goal (#252, owner). */}
        <button
          data-testid="progress-log-stats"
          type="button"
          onClick={() => setCheckInOpen(true)}
          className={`w-full flex items-center justify-center gap-2 rounded-2xl py-3 text-[13px] font-semibold active:scale-[0.98] transition-transform ${dark ? "text-white" : "text-black"}`}
          style={clientGlass(dark)}
        >
          <Scale size={15} style={{ color: MEASURE_BLUE }} /> Log body stats & photos
        </button>
        <React.Suspense fallback={null}>
          <MuscleMapCard logs={logsForClient} exercisesById={exercisesById} dark={dark} />
        </React.Suspense>
      </div>

      {/* The shared timeline paints its own solid band; here it sits in a
          glass card instead (index.css's .solo-glass-inner clears the fill). */}
      <div className="mx-2.5 mt-1 rounded-2xl overflow-hidden solo-glass-inner" style={clientGlass(dark)}>
        <PerformanceTimelineCard timeline={timeline} monthlyVolume={monthlyVolume} prevMonthlyVolume={prevMonthlyVolume} />
      </div>

      <div className="px-2.5 space-y-4 mt-4">

        <WhoopCard bodyMetrics={bodyMetrics} dark={dark} />

        <div>
          <p className={dark ? "text-white font-semibold mb-3" : "text-black font-semibold mb-3"}>My Progress</p>
          <div className="grid grid-cols-2 gap-3">
            {tiles.map((t) => (
              <MetricTile dark={dark}
                key={t.key}
                label={t.label}
                date={t.date}
                value={typeof t.latest === "number" ? `${t.latest.toFixed(t.decimals)}${t.unit}` : `${t.latest}`}
                series={t.series}
                onClick={() => setOpenMetric(t)}
              />
            ))}
          </div>
        </div>


        <Card dark={dark}>
          <p className={dark ? "text-white font-semibold mb-3" : "text-black font-semibold mb-3"}>Strength Personal Bests</p>
          <div className="space-y-2.5">
            {personalBests.map((s) => (
              <div key={s.name} className="flex items-center justify-between">
                <span className={dark ? "text-white/70 text-sm flex items-center gap-2" : "text-black/70 text-sm flex items-center gap-2"}>
                  <Trophy size={14} className={s.value ? (dark ? "text-white" : "text-black") : dark ? "text-white/25" : "text-black/25"} /> {s.name}
                </span>
                <span className={s.value ? (dark ? "text-white text-sm font-semibold" : "text-black text-sm font-semibold") : dark ? "text-white/30 text-xs" : "text-black/30 text-xs"}>
                  {s.value || "Not yet logged"}
                </span>
              </div>
            ))}
          </div>
        </Card>

        <ConsistencyHeatmap logs={logsForClient} scheduledWorkouts={scheduledWorkouts} dark={dark} />

        <PhotosSection poses photos={photos} onAdd={handleAddPhoto} onDelete={(id) => onDeletePhoto(userId, id)} busy={uploading} weighIns={weighIns} />

        <Card dark={dark}>
          <div className="flex items-center justify-between">
            <div>
              <p className={dark ? "text-white font-semibold" : "text-black font-semibold"}>Body Weight</p>
              <p className={dark ? "text-white/40 text-xs mt-0.5" : "text-black/40 text-xs mt-0.5"}>
                {weighIns.length === 0
                  ? "No weigh-ins logged yet"
                  : weighIns.length === 1
                  ? `${latestWeighIn.weight} kg · first log`
                  : `${latestWeighIn.weight} kg · ${weightChange > 0 ? "up" : weightChange < 0 ? "down" : "steady"} ${Math.abs(
                      weightChange
                    )}kg since your first log`}
              </p>
            </div>
            <button
              onClick={() => setQuickLogOpen(true)}
              className={dark ? "w-8 h-8 rounded-full bg-white/8 flex items-center justify-center text-white shrink-0" : "w-8 h-8 rounded-full bg-black/8 flex items-center justify-center text-black shrink-0"}
            >
              <Plus size={15} />
            </button>
          </div>
          {weighIns.length >= 2 ? (
            <button onClick={() => setWeightHistoryOpen(true)} className="w-full h-40 mt-3 -ml-4 block">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={weightChartData}>
                  <defs>
                    <linearGradient id="wGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor={MEASURE_BLUE} stopOpacity={0.3} />
                      <stop offset="100%" stopColor={MEASURE_BLUE} stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <XAxis dataKey="date" tick={axisStyleFor(dark)} axisLine={false} tickLine={false} />
                  <YAxis domain={["dataMin - 1", "dataMax + 1"]} tick={axisStyleFor(dark)} axisLine={false} tickLine={false} width={30} />
                  <Tooltip contentStyle={{
                          background: dark ? "#1C1C1C" : "#FFFFFF",
                          border: dark ? "1px solid rgba(255,255,255,0.1)" : "1px solid rgba(10,10,11,0.1)",
                          borderRadius: 12,
                          fontSize: 12,
                          color: dark ? "#FFFFFF" : "#0A0A0B",
                        }} />
                  <Area type="monotone" dataKey="value" stroke={MEASURE_BLUE} strokeWidth={2} fill="url(#wGrad)" />
                </AreaChart>
              </ResponsiveContainer>
            </button>
          ) : (
            <button
              onClick={() => setWeightHistoryOpen(true)}
              className={dark ? "w-full mt-3 text-center text-white/30 text-xs py-6 border border-dashed border-white/10 rounded-xl" : "w-full mt-3 text-center text-black/30 text-xs py-6 border border-dashed border-black/10 rounded-xl"}
            >
              {weighIns.length === 0 ? "Log a weight to start your history" : "Log another weigh-in to see a trend"}
            </button>
          )}
        </Card>

        <div className="grid grid-cols-2 gap-3">
          <BodyMetricCard
            dark={dark}
            config={BODY_FAT_CONFIG}
            entries={bodyMetricEntries.bodyFatPct}
            onLog={setLogMetricConfig}
            onOpenHistory={setHistoryMetricConfig}
          />
          <BodyMetricCard
            dark={dark}
            config={LEAN_MASS_CONFIG}
            entries={bodyMetricEntries.leanMassKg}
            onLog={setLogMetricConfig}
            onOpenHistory={setHistoryMetricConfig}
          />
        </div>

        <BodyMeasurementsListCard dark={dark} entriesByKey={bodyMetricEntries} onOpenHistory={setHistoryMetricConfig} onLog={setLogMetricConfig} />

        {[...BODY_METRICS_CONFIG, ...withHealthData(bodyMetricEntries)].map((cfg) => (
          <BodyMetricCard
            dark={dark}
            key={cfg.key}
            config={cfg}
            entries={bodyMetricEntries[cfg.key]}
            onLog={setLogMetricConfig}
            onOpenHistory={setHistoryMetricConfig}
          />
        ))}

        {weeklyVolume.length >= 2 ? (
          <ChartCard
            title="Weekly Training Volume"
            subtitle={`${weeklyVolume[weeklyVolume.length - 1].volume.toLocaleString()} kg this week`}
          >
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={weeklyVolume}>
                <XAxis dataKey="week" tick={axisStyleFor(dark)} axisLine={false} tickLine={false} />
                <YAxis tick={axisStyleFor(dark)} axisLine={false} tickLine={false} width={34} />
                <Tooltip contentStyle={{
                          background: dark ? "#1C1C1C" : "#FFFFFF",
                          border: dark ? "1px solid rgba(255,255,255,0.1)" : "1px solid rgba(10,10,11,0.1)",
                          borderRadius: 12,
                          fontSize: 12,
                          color: dark ? "#FFFFFF" : "#0A0A0B",
                        }} />
                <Bar dataKey="volume" fill={MEASURE_BLUE} radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </ChartCard>
        ) : (
          <Card dark={dark}>
            <p className={dark ? "text-white font-semibold" : "text-black font-semibold"}>Weekly Training Volume</p>
            <p className={dark ? "text-white/30 text-sm mt-2" : "text-black/30 text-sm mt-2"}>Complete a few more weeks of logged workouts to see your volume trend.</p>
          </Card>
        )}

        <Card dark={dark}>
          <p className={dark ? "text-white font-semibold mb-3" : "text-black font-semibold mb-3"}>Achievements</p>
          {achievements.length === 0 ? (
            <p className={dark ? "text-white/30 text-sm" : "text-black/30 text-sm"}>Complete workouts to start unlocking milestones here.</p>
          ) : (
            <div className="grid grid-cols-2 gap-3">
              {achievements.map((a) => (
                <div key={a.id} className={dark ? "bg-white/5 rounded-xl p-3 flex items-center gap-2.5" : "bg-black/5 rounded-xl p-3 flex items-center gap-2.5"}>
                  <span className="text-xl grayscale">{a.icon}</span>
                  <span className={dark ? "text-white/70 text-xs font-medium" : "text-black/70 text-xs font-medium"}>{a.label}</span>
                </div>
              ))}
            </div>
          )}
        </Card>

        {/* Weekly reviews (#240): the last thing on Progress. */}
        {reviewData && (
          <React.Suspense fallback={null}>
            <WeeklyReviewsSection uid={userId} data={reviewData} dark={dark} checkInDue={checkInDue} onCheckIn={onOpenCheckIns} />
          </React.Suspense>
        )}
      </div>

      <MetricDetailSheet metric={openMetric} onClose={() => setOpenMetric(null)} />
      {weightHistoryOpen && (
        <WeightHistoryScreen weighIns={weighIns} onClose={() => setWeightHistoryOpen(false)} onLog={onLogWeight} onDelete={onDeleteWeighIn} />
      )}
      <BodyStatsCheckInSheet
        open={checkInOpen}
        onClose={() => setCheckInOpen(false)}
        busy={uploading}
        lastValues={{
          weight: latestWeighIn?.weight,
          ...Object.fromEntries(
            [BODY_FAT_CONFIG, LEAN_MASS_CONFIG, ...BODY_MEASUREMENTS_CONFIG].map((c) => [c.key, bodyMetricEntries[c.key]?.[bodyMetricEntries[c.key].length - 1]?.value])
          ),
        }}
        onSave={({ dateKey, weight, metrics, files }) => {
          setCheckInOpen(false);
          if (weight) onLogWeight(weight, dateKey);
          Object.entries(metrics).forEach(([key, value]) => onLogBodyMetric(key, value, dateKey));
          if (files.length) handleAddPhoto(files, dateKey);
        }}
      />
      <LogWeightSheet
        open={quickLogOpen}
        onClose={() => setQuickLogOpen(false)}
        lastWeight={latestWeighIn?.weight}
        onSave={(w, dateKey) => {
          onLogWeight(w, dateKey);
          setQuickLogOpen(false);
        }}
      />

      {historyMetricConfig && (
        <BodyMetricHistoryScreen
          dark={dark}
          config={historyMetricConfig}
          entries={bodyMetricEntries[historyMetricConfig.key]}
          onClose={() => setHistoryMetricConfig(null)}
          onLog={(v, dateKey) => onLogBodyMetric(historyMetricConfig.key, v, dateKey)}
          onDelete={(dateKey) => onDeleteBodyMetric(dateKey, historyMetricConfig.key)}
        />
      )}
      <LogBodyMetricSheet
        dark={dark}
        open={!!logMetricConfig}
        config={logMetricConfig}
        lastValue={logMetricConfig ? bodyMetricEntries[logMetricConfig.key]?.[bodyMetricEntries[logMetricConfig.key].length - 1]?.value : null}
        onClose={() => setLogMetricConfig(null)}
        onSave={(v, dateKey) => {
          onLogBodyMetric(logMetricConfig.key, v, dateKey);
          setLogMetricConfig(null);
        }}
      />
    </div>
  );
}

/* ============================================================================
   NOTIFICATIONS + PREFERENCES
============================================================================ */

const EQUIPMENT_OPTIONS = [
  "Barbell",
  "Dumbbells",
  "Kettlebells",
  "Resistance Bands",
  "Pull-up Bar",
  "Bench",
  "Cardio Machine",
  "Full Gym Access",
  "Bodyweight Only",
];
const DAY_OPTIONS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const SESSION_LENGTH_OPTIONS = ["30 min", "45 min", "60 min", "75 min", "90+ min"];
const DIET_OPTIONS = ["No restrictions", "Vegetarian", "Vegan", "Halal", "Kosher", "Dairy-free", "Gluten-free", "Low-carb / Keto"];

function Chip({ active, onClick, children }) {
  const dark = useClientDark();
  return (
    <button
      type="button"
      onClick={onClick}
      className={`px-3 py-2 rounded-full text-xs font-semibold border ${
        active
          ? dark
            ? "bg-white text-black border-white"
            : "bg-black text-white border-black"
          : dark
          ? "bg-white/5 text-white/60 border-transparent"
          : "bg-black/5 text-black/60 border-transparent"
      }`}
    >
      {children}
    </button>
  );
}

const PREF_TITLES = {
  goals: "Goals",
  equipment: "Equipment",
  training: "Training preferences",
  nutrition: "Nutrition preferences",
};

function PreferencesSheet({ section, open, onClose, user }) {
  const dark = useClientDark();
  const { updateUser, notifyCoach } = useApp();
  const prefs = user.preferences || {};
  const [goals, setGoals] = useState(prefs.goals || "");
  const [equipment, setEquipment] = useState(prefs.equipment || []);
  const [trainingDays, setTrainingDays] = useState(prefs.trainingDays || []);
  const [sessionLength, setSessionLength] = useState(prefs.sessionLength || "");
  const [trainingNotes, setTrainingNotes] = useState(prefs.trainingNotes || "");
  const [dietType, setDietType] = useState(prefs.dietType || "");
  const [nutritionNotes, setNutritionNotes] = useState(prefs.nutritionNotes || "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!open) return;
    setGoals(prefs.goals || "");
    setEquipment(prefs.equipment || []);
    setTrainingDays(prefs.trainingDays || []);
    setSessionLength(prefs.sessionLength || "");
    setTrainingNotes(prefs.trainingNotes || "");
    setDietType(prefs.dietType || "");
    setNutritionNotes(prefs.nutritionNotes || "");
    setError("");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, section]);

  function toggle(list, setList, val) {
    setList(list.includes(val) ? list.filter((v) => v !== val) : [...list, val]);
  }

  async function save() {
    setSaving(true);
    setError("");
    const nextPrefs = { ...prefs, goals, equipment, trainingDays, sessionLength, trainingNotes, dietType, nutritionNotes };
    try {
      await localFirst(updateUser(user.id, { preferences: nextPrefs }));
      notifyCoach(user.id, user.name, "preference_update", `${user.name.split(" ")[0]} updated their ${(PREF_TITLES[section] || "").toLowerCase()}.`);
      onClose();
    } catch (err) {
      setError(err.message || "Couldn't save — please try again.");
    } finally {
      setSaving(false);
    }
  }

  if (!section) return null;

  return (
    <BottomSheet dark={dark} open={open} onClose={onClose} title={PREF_TITLES[section] || ""}>
      <div className="space-y-4">
        {section === "goals" && (
          <Field dark={dark} label="YOUR GOALS" hint="Shared with your coach">
            <TextArea dark={dark} rows={4} value={goals} onChange={(e) => setGoals(e.target.value)} placeholder="e.g. Build muscle, lose fat, improve strength on my main lifts..." />
          </Field>
        )}
        {section === "equipment" && (
          <div>
            <p className={dark ? "text-white/40 text-xs tracking-wide mb-2" : "text-black/40 text-xs tracking-wide mb-2"}>WHAT DO YOU HAVE ACCESS TO?</p>
            <div className="flex flex-wrap gap-2">
              {EQUIPMENT_OPTIONS.map((opt) => (
                <Chip key={opt} active={equipment.includes(opt)} onClick={() => toggle(equipment, setEquipment, opt)}>
                  {opt}
                </Chip>
              ))}
            </div>
          </div>
        )}
        {section === "training" && (
          <>
            <div>
              <p className={dark ? "text-white/40 text-xs tracking-wide mb-2" : "text-black/40 text-xs tracking-wide mb-2"}>PREFERRED TRAINING DAYS</p>
              <div className="flex flex-wrap gap-2">
                {DAY_OPTIONS.map((d) => (
                  <Chip key={d} active={trainingDays.includes(d)} onClick={() => toggle(trainingDays, setTrainingDays, d)}>
                    {d}
                  </Chip>
                ))}
              </div>
            </div>
            <div>
              <p className={dark ? "text-white/40 text-xs tracking-wide mb-2" : "text-black/40 text-xs tracking-wide mb-2"}>PREFERRED SESSION LENGTH</p>
              <div className="flex flex-wrap gap-2">
                {SESSION_LENGTH_OPTIONS.map((s) => (
                  <Chip key={s} active={sessionLength === s} onClick={() => setSessionLength(sessionLength === s ? "" : s)}>
                    {s}
                  </Chip>
                ))}
              </div>
            </div>
            <Field dark={dark} label="ANYTHING ELSE?" hint="Injuries, limitations, preferred exercises...">
              <TextArea dark={dark} rows={3} value={trainingNotes} onChange={(e) => setTrainingNotes(e.target.value)} placeholder="e.g. Bad left knee, avoid deep squats..." />
            </Field>
          </>
        )}
        {section === "nutrition" && (
          <>
            <div>
              <p className={dark ? "text-white/40 text-xs tracking-wide mb-2" : "text-black/40 text-xs tracking-wide mb-2"}>DIET TYPE</p>
              <div className="flex flex-wrap gap-2">
                {DIET_OPTIONS.map((d) => (
                  <Chip key={d} active={dietType === d} onClick={() => setDietType(dietType === d ? "" : d)}>
                    {d}
                  </Chip>
                ))}
              </div>
            </div>
            <Field dark={dark} label="ALLERGIES / DISLIKES" hint="Anything you can't or won't eat">
              <TextArea dark={dark} rows={2} value={nutritionNotes} onChange={(e) => setNutritionNotes(e.target.value)} placeholder="e.g. Allergic to peanuts, don't like fish..." />
            </Field>
          </>
        )}
        {error && <p className="text-red-500 text-xs">{error}</p>}
      </div>
      <button onClick={save} disabled={saving} className={dark ? "w-full mt-6 bg-white text-black font-bold py-4 rounded-2xl disabled:opacity-40" : "w-full mt-6 bg-black text-white font-bold py-4 rounded-2xl disabled:opacity-40"}>
        {saving ? "SAVING…" : "SAVE"}
      </button>
    </BottomSheet>
  );
}

// Kicks off the WHOOP OAuth flow — a full-page redirect to WHOOP's own
// sign-in (not a popup, which the native app's WKWebView wrapper would
// just hand off to Safari anyway — see ViewController.swift). A random
// `state` is stashed in sessionStorage before leaving so the redirect
// handler in ClientApp (below) can confirm the `code` that comes back is
// really from a flow this tab started, not a forged callback URL.
function startWhoopConnect() {
  const state = Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
  const redirectUri = `${window.location.origin}/app`;
  sessionStorage.setItem("whoopOAuthState", state);
  sessionStorage.setItem("whoopRedirectUri", redirectUri);
  const params = new URLSearchParams({
    response_type: "code",
    client_id: WHOOP_CLIENT_ID,
    redirect_uri: redirectUri,
    scope: "read:recovery read:cycles read:sleep read:profile offline",
    state,
  });
  window.location.href = `https://api.prod.whoop.com/oauth/oauth2/auth?${params.toString()}`;
}

function ConnectedDevicesSheet({ open, onClose, connected, showToast, userId }) {
  const dark = useClientDark();
  const { disconnectWhoop } = useApp();
  const [busy, setBusy] = useState(false);
  const whoopSetUp = WHOOP_CLIENT_ID !== "not-configured-yet";
  // Apple Health — only in the iPhone app (src/lib/appleHealth.js).
  const healthAvailable = appleHealthAvailable();
  const [healthOn, setHealthOn] = useState(() => isAppleHealthOn("coached", userId));
  const [healthBusy, setHealthBusy] = useState(false);

  async function toggleHealth() {
    if (healthOn) {
      disconnectAppleHealth("coached", userId);
      setHealthOn(false);
      showToast?.("Apple Health disconnected");
      return;
    }
    setHealthBusy(true);
    try {
      await connectAppleHealth("coached", userId);
      setHealthOn(true);
      showToast?.("Apple Health connected");
    } catch (err) {
      showToast?.(err.message || "Couldn't connect Apple Health — please try again", true);
    } finally {
      setHealthBusy(false);
    }
  }

  async function disconnect() {
    setBusy(true);
    try {
      await disconnectWhoop();
      showToast?.("WHOOP disconnected");
    } catch (err) {
      showToast?.(err.message || "Couldn't disconnect — check your connection and try again", true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <BottomSheet dark={dark} open={open} onClose={onClose} title="Connected devices">
      <div className={dark ? "flex items-center gap-3 bg-white/5 border border-white/8 rounded-xl px-4 py-3.5" : "flex items-center gap-3 bg-black/[0.03] border border-black/8 rounded-xl px-4 py-3.5"}>
        <div className="w-10 h-10 rounded-full bg-black flex items-center justify-center shrink-0">
          <Heart size={18} className="text-white" />
        </div>
        <div className="flex-1 min-w-0">
          <p className={dark ? "text-white font-semibold text-sm" : "text-black font-semibold text-sm"}>WHOOP</p>
          <p className={dark ? "text-white/40 text-xs mt-0.5" : "text-black/40 text-xs mt-0.5"}>
            {connected ? "Connected — recovery, strain & sleep sync automatically" : "Sync recovery, strain & sleep automatically"}
          </p>
        </div>
        {connected ? (
          <button
            onClick={disconnect}
            disabled={busy}
            className="bg-red-50 border border-red-100 text-red-600 text-xs font-semibold px-3 py-2 rounded-lg shrink-0 disabled:opacity-50"
          >
            {busy ? "…" : "Disconnect"}
          </button>
        ) : (
          <button
            onClick={() => (whoopSetUp ? startWhoopConnect() : showToast?.("WHOOP isn't set up yet — ask your coach"))}
            className="bg-black text-white text-xs font-semibold px-3 py-2 rounded-lg shrink-0"
          >
            Connect
          </button>
        )}
      </div>
      {healthAvailable && (
        <div className={dark ? "flex items-center gap-3 bg-white/5 border border-white/8 rounded-xl px-4 py-3.5 mt-3" : "flex items-center gap-3 bg-black/[0.03] border border-black/8 rounded-xl px-4 py-3.5 mt-3"}>
          <div className="w-10 h-10 rounded-full bg-black flex items-center justify-center shrink-0">
            <Activity size={18} className="text-white" />
          </div>
          <div className="flex-1 min-w-0">
            <p className={dark ? "text-white font-semibold text-sm" : "text-black font-semibold text-sm"}>Apple Health</p>
            <p className={dark ? "text-white/40 text-xs mt-0.5" : "text-black/40 text-xs mt-0.5"}>
              {healthOn ? "Connected — steps, sleep, resting heart rate & weight sync automatically" : "Sync steps, sleep, resting heart rate & weight"}
            </p>
          </div>
          <button
            onClick={toggleHealth}
            disabled={healthBusy}
            className={
              healthOn
                ? "bg-red-50 border border-red-100 text-red-600 text-xs font-semibold px-3 py-2 rounded-lg shrink-0 disabled:opacity-50"
                : "bg-black text-white text-xs font-semibold px-3 py-2 rounded-lg shrink-0 disabled:opacity-50"
            }
          >
            {healthBusy ? "…" : healthOn ? "Disconnect" : "Connect"}
          </button>
        </div>
      )}
      <p className={dark ? "text-white/30 text-xs mt-4 text-center" : "text-black/30 text-xs mt-4 text-center"}>
        {healthAvailable
          ? "Garmin syncing isn't built yet — on the roadmap for a future update."
          : typeof window !== "undefined" && window.webkit?.messageHandlers?.apexTheme
          ? "Apple Health is coming in the next app update. Garmin syncing isn't built yet — on the roadmap."
          : "Apple Health connects in the APEX iPhone app. Garmin syncing isn't built yet — on the roadmap for a future update."}
      </p>
    </BottomSheet>
  );
}

export function PushNotificationsSheet({ open, onClose, showToast, userId }) {
  const dark = useClientDark();
  // Namespaced per userId — see NotificationsPromptCard's comment above
  // for why a bare "pushToken" key leaks one client's enabled state (and
  // active token) onto the next client who signs in on the same device.
  const [enabled, setEnabled] = useState(() => !!localStorage.getItem(`pushToken_${userId}`));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function toggle() {
    setError("");
    if (!enabled && isNativeApp) {
      // On native, push is granted/denied once via the OS permission
      // prompt on first launch — there's no in-app re-prompt, and the
      // one thing a tap here could otherwise do is call enablePush()'s
      // browser-only Push API path, which always throws "not supported"
      // inside WKWebView regardless of the real permission state. Send
      // the client to the one place that actually controls this instead.
      window.location.href = "app-settings:";
      return;
    }
    setBusy(true);
    try {
      if (enabled) {
        await disablePush(userId, localStorage.getItem(`pushToken_${userId}`));
        localStorage.removeItem(`pushToken_${userId}`);
        setEnabled(false);
        showToast("Push notifications turned off");
      } else {
        const token = await enablePush(userId);
        localStorage.setItem(`pushToken_${userId}`, token);
        setEnabled(true);
        showToast("Push notifications enabled");
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <BottomSheet dark={dark} open={open} onClose={onClose} title="Push Notifications">
      <p className={dark ? "text-white/50 text-sm mb-4" : "text-black/50 text-sm mb-4"}>
        Get notified on this device when your coach messages you or reviews a check-in — even when the app is closed.
      </p>
      <div className={dark ? "flex items-center justify-between bg-white/5 rounded-xl px-4 py-3.5" : "flex items-center justify-between bg-black/5 rounded-xl px-4 py-3.5"}>
        <span className={dark ? "text-white font-medium text-sm" : "text-black font-medium text-sm"}>{enabled ? "Enabled on this device" : "Turn on"}</span>
        <button
          onClick={toggle}
          disabled={busy}
          className={`w-11 h-6 rounded-full relative transition-colors shrink-0 ${enabled ? "bg-blue-500" : dark ? "bg-white/15" : "bg-black/15"}`}
          aria-label={enabled ? "Turn off push notifications" : isNativeApp ? "Open iOS Settings to turn on push notifications" : "Turn on push notifications"}
        >
          <span className={`absolute top-0.5 w-5 h-5 rounded-full bg-white shadow transition-all ${enabled ? "left-[22px]" : "left-0.5"}`} />
        </button>
      </div>
      {!enabled && isNativeApp && (
        <p className={dark ? "text-white/40 text-xs mt-3" : "text-black/40 text-xs mt-3"}>
          Controlled by iOS, not this app — tap the switch to open Settings → Notifications and turn it on there.
        </p>
      )}
      {error && <p className="text-red-600 text-sm bg-red-50 border border-red-100 rounded-xl px-3.5 py-2.5 mt-3">{error}</p>}
      <p className={dark ? "text-white/30 text-[11px] mt-3" : "text-black/30 text-[11px] mt-3"}>This is per-device — turn it on separately on each phone or browser you use.</p>
    </BottomSheet>
  );
}

function NotificationRow({ icon: Icon, title, subtitle, onClick }) {
  const dark = useClientDark();
  return (
    <button onClick={onClick} className={dark ? "w-full text-left flex items-center gap-3 bg-white/5 rounded-xl px-3.5 py-3" : "w-full text-left flex items-center gap-3 bg-black/5 rounded-xl px-3.5 py-3"}>
      <div className={dark ? "w-9 h-9 rounded-lg bg-black flex items-center justify-center shrink-0" : "w-9 h-9 rounded-lg bg-white flex items-center justify-center shrink-0"}>
        <Icon size={16} className={dark ? "text-white/70" : "text-black/70"} />
      </div>
      <div className="flex-1 min-w-0">
        <p className={dark ? "text-white text-sm font-semibold" : "text-black text-sm font-semibold"}>{title}</p>
        <p className={dark ? "text-white/40 text-xs mt-0.5 truncate" : "text-black/40 text-xs mt-0.5 truncate"}>{subtitle}</p>
      </div>
      <ChevronRight size={16} className={dark ? "text-white/25 shrink-0" : "text-black/25 shrink-0"} />
    </button>
  );
}

function NotificationsCenterSheet({ open, onClose, items }) {
  const dark = useClientDark();
  return (
    <BottomSheet dark={dark} open={open} onClose={onClose} title="Notifications">
      {items.length === 0 ? (
        <p className={dark ? "text-white/40 text-sm text-center py-8" : "text-black/40 text-sm text-center py-8"}>You're all caught up.</p>
      ) : (
        <div className="space-y-2">
          {items.map((it, i) => (
            <NotificationRow key={i} icon={it.icon} title={it.title} subtitle={it.subtitle} onClick={it.onClick} />
          ))}
        </div>
      )}
    </BottomSheet>
  );
}

/* ============================================================================
   PROFILE TAB
============================================================================ */

// Profile > Calories (#340): Consumed / Remaining for Home and Nutrition.
function CalorieViewSwitch({ dark, joined }) {
  const { view, setView } = useCalorieView();
  return (
    <div className={`flex items-center justify-between py-3 mb-5 ${joined ? "-mt-5 border-b" : "border-y"} ${dark ? "border-white/10" : "border-black/8"}`}>
      <span className="text-sm font-semibold">Calories</span>
      <span className="flex gap-1.5" role="group" aria-label="Calories">
        {[["Consumed", "consumed"], ["Remaining", "remaining"]].map(([label, value]) => (
          <button
            key={value}
            type="button"
            aria-pressed={view === value}
            onClick={() => view !== value && setView(value)}
            className="h-7 px-3 rounded-full text-[10px] font-extrabold uppercase tracking-[0.1em]"
            style={
              view === value
                ? { backgroundColor: dark ? "#fff" : "#14130F", color: dark ? "#0A0A0B" : "#fff" }
                : { border: `1px solid ${dark ? "rgba(255,255,255,0.1)" : "rgba(20,19,15,0.08)"}`, color: dark ? "rgba(255,255,255,0.55)" : "rgba(20,19,15,0.55)" }
            }
          >
            {label}
          </button>
        ))}
      </span>
    </div>
  );
}

export function ProfileScreen({
  user,
  onLogout,
  coachOpen,
  setCoachOpen,
  messagesOpen,
  setMessagesOpen,
  unreadCount,
  onAvatarChange,
  logsForClient,
  scheduledWorkouts,
  onOpenNotifications,
  notifCount,
  showToast,
  dueCheckInsCount,
  onOpenCheckIns,
  onToggleTheme,
}) {
  const dark = useClientDark();
  const { deleteMyAccount, viewingAsClient } = useApp();
  const [prefSection, setPrefSection] = useState(null);
  const [devicesOpen, setDevicesOpen] = useState(false);
  const [pushOpen, setPushOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  // CoachChatBubble's own dismiss ("X") button sets this flag but has no
  // corresponding way to clear it anywhere — once set on a device, the
  // floating chat bubble is gone for good, with no in-app recovery path.
  // Surfacing a one-time "restore" row here (this localStorage key is the
  // ONLY place in the codebase that reads or writes it) fixes that without
  // touching the bubble's own dismiss behavior.
  const [bubbleHidden, setBubbleHidden] = useState(() => localStorage.getItem("chatBubbleHidden") === "1");
  const rows = [
    { label: "Goals", icon: Target, onClick: () => setPrefSection("goals") },
    { label: "Equipment", icon: Dumbbell, onClick: () => setPrefSection("equipment") },
    { label: "Training preferences", icon: Settings, onClick: () => setPrefSection("training") },
    { label: "Nutrition preferences", icon: Utensils, onClick: () => setPrefSection("nutrition") },
    { label: "Notifications", icon: Bell, onClick: onOpenNotifications },
    { label: "Push Notifications", icon: BellRing, onClick: () => setPushOpen(true) },
    ...(onToggleTheme ? [{ label: "Appearance", value: dark ? "Dark" : "Light", icon: Moon, onClick: onToggleTheme }] : []),
    // Both of these act on the real signed-in Firebase Auth account, never
    // the client being impersonated — connecting WHOOP or deleting while
    // "viewing as" a client would silently hit the coach's own account
    // instead (WHOOP tokens would land on the coach's user doc; deleting
    // would re-authenticate with the coach's own password and permanently
    // delete the coach's account, not the client's). Hidden entirely during
    // impersonation rather than left reachable with a confusing result.
    ...(viewingAsClient ? [] : [{ label: "Connected devices", icon: Heart, onClick: () => setDevicesOpen(true) }]),
  ];
  return (
    <div className="pb-28">
      {/* Train Solo's Profile (#255, owner): ringed picture, the name large,
          their own totals, Black / White, then the rows in glass lists. */}
      <TabHeader
        label="Profile"
        dark={dark}
        right={
          onToggleTheme ? (
            <button type="button" onClick={onToggleTheme} aria-label={dark ? "Switch to white" : "Switch to black"} className="w-9 h-9 -my-1 rounded-full flex items-center justify-center shrink-0" style={clientGlass(dark)}>
              {dark ? <Sun size={15} className="text-white" /> : <Moon size={15} className="text-black" />}
            </button>
          ) : null
        }
      />
      <div className={`px-2.5 ${dark ? "text-white" : "text-black"}`} data-testid="client-profile">
        <div className="flex flex-col items-center text-center pt-2 pb-5">
          <span className="relative w-[104px] h-[104px] flex items-center justify-center" style={{ filter: dark ? "drop-shadow(0 0 12px rgba(255,255,255,0.45))" : "none" }}>
            <svg aria-hidden="true" viewBox="0 0 86 86" className="absolute inset-0 w-full h-full pointer-events-none">
              <circle cx="43" cy="43" r="38" fill="none" stroke="currentColor" strokeOpacity=".25" strokeWidth="1" />
              <path d="M43 5 A38 38 0 0 1 81 43" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
              <path d="M43 81 A38 38 0 0 1 5 43" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
            </svg>
            <AvatarPicker dark={dark} name={user.name} url={user.avatarUrl} size={72} onChange={onAvatarChange} />
          </span>
          <p className="text-[22px] font-extrabold uppercase tracking-[0.02em] mt-3 leading-tight" data-testid="client-profile-name">{user.name}</p>
          <p className={`text-xs mt-1 ${dark ? "text-white/55" : "text-black/55"}`}>
            {user.fitnessLevel || "Beginner"} · {user.username || user.email}
          </p>
        </div>
        <div className="grid grid-cols-2 gap-2 mb-4">
          <div className="rounded-2xl px-4 py-3" style={clientGlass(dark)}>
            <p className="text-[26px] font-bold leading-none tabular-nums" data-testid="client-profile-sessions">{(logsForClient || []).length}</p>
            <p className={`text-[10px] font-bold uppercase tracking-[0.12em] mt-1.5 ${dark ? "text-white/55" : "text-black/55"}`}>Sessions logged</p>
          </div>
          <div className="rounded-2xl px-4 py-3" style={clientGlass(dark)}>
            <p className="text-[26px] font-bold leading-none tabular-nums" data-testid="client-profile-kg">
              {Math.round(
                (logsForClient || []).reduce((a, l) => a + (l.entries || []).reduce((b, e) => b + (e.sets || []).reduce((c, st) => c + (Number(st.weight) || 0) * (Number(st.reps) || 0), 0), 0), 0)
              ).toLocaleString("en-AU")}
            </p>
            <p className={`text-[10px] font-bold uppercase tracking-[0.12em] mt-1.5 ${dark ? "text-white/55" : "text-black/55"}`}>Kg lifted</p>
          </div>
        </div>
        {onToggleTheme && (
          <div className={`flex items-center justify-between py-3 mb-5 border-y ${dark ? "border-white/10" : "border-black/8"}`}>
            <span className="text-sm font-semibold">Appearance</span>
            <span className="flex gap-1.5" role="group" aria-label="Appearance">
              {[["Black", true], ["White", false]].map(([label, isDark]) => (
                <button
                  key={label}
                  type="button"
                  aria-pressed={dark === isDark}
                  onClick={() => dark !== isDark && onToggleTheme()}
                  className="h-7 px-3 rounded-full text-[10px] font-extrabold uppercase tracking-[0.1em]"
                  style={
                    dark === isDark
                      ? { backgroundColor: dark ? "#fff" : "#14130F", color: dark ? "#0A0A0B" : "#fff" }
                      : { border: `1px solid ${dark ? "rgba(255,255,255,0.1)" : "rgba(20,19,15,0.08)"}`, color: dark ? "rgba(255,255,255,0.55)" : "rgba(20,19,15,0.55)" }
                  }
                >
                  {label}
                </button>
              ))}
            </span>
          </div>
        )}

        <CalorieViewSwitch dark={dark} joined={!!onToggleTheme} />

        <p className={`text-[11px] font-bold tracking-wide uppercase mb-2.5 ${dark ? "text-white/35" : "text-black/35"}`}>Your coach</p>
        <div className="rounded-2xl overflow-hidden mb-5" style={clientGlass(dark)}>
          {[
            { label: "Messages", sub: "Chat directly with your coach", icon: MessageCircle, badge: unreadCount, onClick: () => setMessagesOpen(true) },
            { label: "Check-ins", sub: dueCheckInsCount > 0 ? `${dueCheckInsCount} due now` : "Fill out forms from your coach", icon: CalendarCheck, badge: dueCheckInsCount, onClick: onOpenCheckIns },
            { label: "Quick Tips", sub: "Canned answers to common training questions", icon: Activity, onClick: () => setCoachOpen(true) },
            ...(bubbleHidden
              ? [
                  {
                    label: "Show chat bubble",
                    sub: "You previously hid the floating chat button",
                    icon: MessageCircle,
                    onClick: () => {
                      localStorage.removeItem("chatBubbleHidden");
                      setBubbleHidden(false);
                      showToast("Chat bubble restored");
                    },
                  },
                ]
              : []),
          ].map((r, i) => (
            <button
              key={r.label}
              type="button"
              onClick={r.onClick}
              className={`w-full flex items-center gap-3 px-4 py-3.5 text-left ${i > 0 ? (dark ? "border-t border-white/10" : "border-t border-black/8") : ""}`}
            >
              <r.icon size={17} className={`shrink-0 ${dark ? "text-white/70" : "text-black/70"}`} />
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-semibold">{r.label}</span>
                <span className={`block text-xs mt-0.5 truncate ${dark ? "text-white/55" : "text-black/55"}`}>{r.sub}</span>
              </span>
              {r.badge > 0 && (
                <span className="min-w-[18px] h-[18px] px-1 rounded-full text-[10px] font-bold flex items-center justify-center text-white" style={{ backgroundColor: MEASURE_BLUE }}>
                  {r.badge}
                </span>
              )}
              <ChevronRight size={16} className={dark ? "text-white/30 shrink-0" : "text-black/30 shrink-0"} />
            </button>
          ))}
        </div>

        <p className={`text-[11px] font-bold tracking-wide uppercase mb-2.5 ${dark ? "text-white/35" : "text-black/35"}`}>Settings</p>
        <div className="rounded-2xl overflow-hidden" style={clientGlass(dark)}>
          {rows.filter((r) => r.label !== "Appearance").map((r, i) => (
            <button
              key={r.label}
              onClick={r.onClick}
              className={`w-full flex items-center gap-3 px-4 py-3.5 text-left ${i > 0 ? (dark ? "border-t border-white/10" : "border-t border-black/8") : ""}`}
            >
              <r.icon size={17} className={`shrink-0 ${dark ? "text-white/70" : "text-black/70"}`} />
              <span className="text-sm font-semibold flex-1">{r.label}</span>
              {r.label === "Notifications" && notifCount > 0 && (
                <span className="min-w-[18px] h-[18px] px-1 rounded-full text-[10px] font-bold flex items-center justify-center text-white" style={{ backgroundColor: MEASURE_BLUE }}>
                  {notifCount}
                </span>
              )}
              <ChevronRight size={16} className={dark ? "text-white/30 shrink-0" : "text-black/30 shrink-0"} />
            </button>
          ))}
        </div>
      </div>

      <div className="px-2.5 mt-4">
        <button onClick={onLogout} className={dark ? "w-full flex items-center justify-center gap-2 bg-white/5 border border-white/10 text-white/70 font-semibold py-3.5 rounded-2xl" : "w-full flex items-center justify-center gap-2 bg-black/5 border border-black/10 text-black/70 font-semibold py-3.5 rounded-2xl"}>
          <LogOut size={15} /> Sign out
        </button>
      </div>

      <div className="px-2.5 mt-3 flex items-center justify-center gap-4">
        <Link to="/legal/privacy-policy" className={dark ? "text-white/30 text-xs font-medium" : "text-black/30 text-xs font-medium"}>
          Privacy Policy
        </Link>
        <Link to="/legal/terms-of-service" className={dark ? "text-white/30 text-xs font-medium" : "text-black/30 text-xs font-medium"}>
          Terms of Service
        </Link>
        {!viewingAsClient && (
          <button onClick={() => setDeleteOpen(true)} className="text-red-500/70 text-xs font-medium">
            Delete account
          </button>
        )}
      </div>

      <div className="flex justify-center mt-8">
        <Tagline tone="white" />
      </div>

      <PreferencesSheet section={prefSection} open={!!prefSection} onClose={() => setPrefSection(null)} user={user} />
      {!viewingAsClient && (
        <ConnectedDevicesSheet open={devicesOpen} onClose={() => setDevicesOpen(false)} connected={!!user.whoopConnected} showToast={showToast} userId={user.id} />
      )}
      <PushNotificationsSheet open={pushOpen} onClose={() => setPushOpen(false)} showToast={showToast} userId={user.id} />
      <DeleteAccountSheet
        open={!viewingAsClient && deleteOpen}
        onClose={() => setDeleteOpen(false)}
        dark={dark}
        warning="This permanently deletes your account, training history, nutrition logs, progress photos and messages. Your coach will no longer be able to see your profile. This can't be undone."
        onConfirm={async (password) => {
          await deleteMyAccount(password);
        }}
      />
    </div>
  );
}

function CoachSheet({ open, onClose, ctx }) {
  const dark = useClientDark();
  const [messages, setMessages] = useState([
    {
      role: "coach",
      text: `Hey ${ctx.user.name.split(" ")[0]} — this is a quick-answer training helper, not a live AI. It can handle a handful of common training questions using your real numbers where it has them. For nutrition, use Fuel IQ in the Nutrition tab instead; for anything else specific to you, message your coach directly.`,
    },
  ]);
  const [input, setInput] = useState("");

  function send(text) {
    if (!text.trim()) return;
    const userMsg = { role: "user", text };
    const reply = { role: "coach", text: coachReply(text, ctx) };
    setMessages((m) => [...m, userMsg, reply]);
    setInput("");
  }

  return (
    <BottomSheet dark={dark} open={open} onClose={onClose} title="Quick Tips">
      <div className="space-y-3 mb-4 max-h-[45vh] overflow-y-auto">
        {messages.map((m, i) => (
          <div key={i} className={`flex ${m.role === "user" ? "justify-end" : "justify-start"}`}>
            <div
              className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-sm whitespace-pre-line ${
                m.role === "user" ? (dark ? "bg-white text-black" : "bg-black text-white") : dark ? "bg-white/8 text-white/85" : "bg-black/8 text-black/85"
              }`}
            >
              {m.text}
            </div>
          </div>
        ))}
      </div>
      <div className="flex flex-wrap gap-2 mb-3">
        {COACH_SUGGESTIONS.map((s) => (
          <button key={s} onClick={() => send(s)} className={dark ? "text-xs bg-white/8 text-white/60 px-3 py-1.5 rounded-full" : "text-xs bg-black/8 text-black/60 px-3 py-1.5 rounded-full"}>
            {s}
          </button>
        ))}
      </div>
      <div className="flex gap-2">
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && send(input)}
          placeholder="Ask your coach..."
          className={dark ? "flex-1 min-w-0 bg-white/8 rounded-full px-4 py-3 text-sm text-white outline-none placeholder:text-white/30" : "flex-1 min-w-0 bg-black/8 rounded-full px-4 py-3 text-sm text-black outline-none placeholder:text-black/30"}
        />
        <button onClick={() => send(input)} className={dark ? "w-11 h-11 rounded-full bg-white flex items-center justify-center shrink-0" : "w-11 h-11 rounded-full bg-black flex items-center justify-center shrink-0"}>
          <ChevronRight size={18} className={dark ? "text-black" : "text-white"} />
        </button>
      </div>
    </BottomSheet>
  );
}


const SWIPE_CLOSE_PX = 110; // #323: drag the chat down this far to close it

// #322 / #357: where the chat sits (chatViewport.js). In the iPhone app it's
// pinned with CSS (the app shrinks its web view for the keyboard itself);
// in Safari it follows the visible area above the keyboard, ignoring
// readings that can't be right. Re-read whenever anything could have moved
// it — including after a file is picked (iOS's library resizes things while
// the page is paused).
function useVisibleViewport() {
  const [v, setV] = useState(() => chatViewport());
  useEffect(() => {
    const vv = window.visualViewport;
    const timers = [];
    const on = () => setV(chatViewport());
    const later = () => {
      on();
      for (const ms of [150, 500, 1200]) timers.push(setTimeout(on, ms));
    };
    vv?.addEventListener("resize", on);
    vv?.addEventListener("scroll", on);
    window.addEventListener("resize", on);
    window.addEventListener("focus", later);
    window.addEventListener("pageshow", later);
    document.addEventListener("visibilitychange", later);
    document.addEventListener("change", later, true);
    return () => {
      timers.forEach(clearTimeout);
      vv?.removeEventListener("resize", on);
      vv?.removeEventListener("scroll", on);
      window.removeEventListener("resize", on);
      window.removeEventListener("focus", later);
      window.removeEventListener("pageshow", later);
      document.removeEventListener("visibilitychange", later);
      document.removeEventListener("change", later, true);
    };
  }, []);
  return v;
}

export function MessagesSheet({ open, onClose, user, thread, onSend, coachName }) {
  const dark = useClientDark();
  const { reactToMessage } = useApp();
  const [input, setInput] = useState("");
  const [uploadError, setUploadError] = useState("");
  // #354: attachments go through the upload manager (keeps going if the
  // chat is closed, resumes after a reload, several at once).
  const uploadCount = useThreadUploadCount(user.id, "client");
  // Voice notes: the mic takes the Send button's place while the box is empty.
  const recorder = useVoiceRecorder();
  const canRecord = voiceNotesSupported();

  function queue(kind, file, opts = {}) {
    setUploadError("");
    chatUploads.enqueue({ kind, clientId: user.id, from: "client", file, ...opts });
  }
  async function sendVoiceNote() {
    const recording = await recorder.stop();
    if (!recording) return;
    queue("audio", recording.blob, { durationSec: recording.durationSec });
  }
  const videoInputRef = useRef(null);
  const pdfInputRef = useRef(null);
  const imageInputRef = useRef(null);
  const endRef = useRef(null);
  const swipeRef = useRef(null);
  const typing = useTextEntryFocused();
  // #321: scrolls the message list itself (scrollIntoView put the newest
  // messages UNDER the message box after every send).
  const listRef = useRef(null);
  const pageRef = useRef(null);
  const pullRef = useRef(null);
  const stickToBottom = useStickToBottom(listRef, [open, thread.length, uploadCount]);
  const viewport = useVisibleViewport();
  // Opening the chat always starts at the newest message.
  useEffect(() => {
    if (!open) return;
    stickToBottom();
    const t = setTimeout(stickToBottom, 150);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  function send() {
    if (!input.trim()) return;
    onSend(input);
    setInput("");
    stickToBottom();
  }

  const pickFile = (kind) => (e) => {
    const files = [...(e.target.files || [])];
    e.target.value = "";
    files.forEach((file) => queue(kind, file));
    stickToBottom();
  };
  const handleVideoFile = pickFile("video");
  // #360: in the iPhone app videos come from Apple's library and are shrunk
  // on the phone (MediaBridge.swift) — never WebKit's file input.
  function pickVideo() {
    const opened = pickVideosNatively({
      manager: chatUploads,
      clientId: user.id,
      from: "client",
      onPicked: () => {
        setUploadError("");
        stickToBottom();
      },
    });
    if (!opened) videoInputRef.current?.click();
  }
  const handlePdfFile = pickFile("pdf");
  const handleImageFile = pickFile("image");

  if (!open) return null;
  const pageBg = dark ? CLIENT_DARK_BG : "#FFFFFF";
  const line = dark ? CLIENT_DARK_BORDER : BORDER;
  return (
    // #322 (owner): a full-screen chat page like Instagram's, not a pop-up
    // sheet — header at the top, messages in between, the message box right
    // at the bottom of the screen. Fixed to what's actually visible
    // (useVisibleViewport) so it sits on the keyboard; the list's
    // overscroll is contained, so dragging never shows white beyond it.
    <FullScreenOverlay>
      {/* #323: the iPhone keyboard has see-through margins; the chat's own
          colour runs on under it, so the page behind never shows through. */}
      <div aria-hidden="true" data-testid="client-chat-underlay" className="fixed left-0 right-0 top-0 z-[109]" style={{ bottom: "-100vh", backgroundColor: pageBg }} />
      <div
        ref={pageRef}
        className="fixed left-0 right-0 z-[110] flex flex-col"
        style={{ ...chatPageStyle(viewport), backgroundColor: pageBg }}
        data-testid="client-chat"
        // #323: swipe down to close — from the header, or from the messages
        // when they're already at the top (never while the keyboard is up:
        // that drag puts the keyboard away instead).
        onTouchStart={(e) => {
          const y = e.touches[0]?.clientY;
          const fromHeader = !!e.target.closest?.("[data-chat-header]");
          const listAtTop = (listRef.current?.scrollTop || 0) <= 0;
          const typingNow = document.activeElement?.tagName === "TEXTAREA";
          pullRef.current = y != null && !typingNow && (fromHeader || listAtTop) ? { y0: y, dy: 0 } : null;
        }}
        onTouchMove={(e) => {
          const p = pullRef.current;
          const y = e.touches[0]?.clientY;
          if (!p || y == null) return;
          p.dy = Math.max(0, y - p.y0);
          if (pageRef.current) pageRef.current.style.transform = p.dy ? `translateY(${p.dy}px)` : "";
        }}
        onTouchEnd={() => {
          const p = pullRef.current;
          pullRef.current = null;
          if (!p) return;
          if (p.dy > SWIPE_CLOSE_PX) {
            onClose();
            return;
          }
          if (pageRef.current) {
            pageRef.current.style.transition = "transform 0.2s ease-out";
            pageRef.current.style.transform = "";
            setTimeout(() => {
              if (pageRef.current) pageRef.current.style.transition = "";
            }, 220);
          }
        }}
        onTouchCancel={() => {
          pullRef.current = null;
          if (pageRef.current) pageRef.current.style.transform = "";
        }}
      >
        <div data-chat-header className="shrink-0 relative flex items-center gap-2 px-2 pb-2 border-b pt-[calc(0.5rem+env(safe-area-inset-top))]" style={{ borderColor: line }}>
          <div aria-hidden="true" className={`absolute left-1/2 -translate-x-1/2 bottom-1 w-9 h-1 rounded-full ${dark ? "bg-white/15" : "bg-black/12"}`} />
          <button type="button" onClick={onClose} aria-label="Back" className={`w-10 h-10 flex items-center justify-center rounded-full ${dark ? "text-white" : "text-black"}`}>
            <ChevronLeft size={24} />
          </button>
          <p className={`flex-1 min-w-0 truncate font-semibold text-[16px] ${dark ? "text-white" : "text-black"}`}>{coachName || "Messages"}</p>
        </div>
      <div
        ref={listRef}
        className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-4 pb-3"
        style={{ ...NO_TEXT_SELECT, WebkitOverflowScrolling: "touch" }}
        // #320: drag the messages down to put the keyboard away (as on the
        // coach side, #319).
        onTouchStart={(e) => {
          swipeRef.current = e.touches[0]?.clientY ?? null;
        }}
        onTouchMove={(e) => {
          const y0 = swipeRef.current;
          const y = e.touches[0]?.clientY;
          if (y0 == null || y == null || y - y0 < 24) return;
          swipeRef.current = null;
          const el = document.activeElement;
          if (el && el.tagName === "TEXTAREA") el.blur();
        }}
      >
        {thread.length === 0 && (
          <ChatBubble mine={false} first last dark={dark}>
            <p className="whitespace-pre-line">{`Hey, this is your 24/7 coach — ${coachName || "your coach"} will respond within due time. Ask any questions any time!`}</p>
          </ChatBubble>
        )}
        {chatRows(thread, (m) => m.from === "client").map((row) => {
          if (row.type === "day") return <ChatDayDivider key={row.key} label={row.label} dark={dark} />;
          const { m, mine, first, last } = row;
          const tone = bubbleTone(mine, dark);
          return (
            <ChatBubble
              key={row.key}
              mine={mine}
              first={first}
              last={last}
              dark={dark}
              time={chatTime(m.date)}
              reactions={m.reactions}
              myReaction={m.reactions?.client}
              onReact={(emoji) => reactToMessage(m.id, "client", emoji)}
              media={isMediaOnly(m)}
            >
              {m.replyTo && <p className={`text-[11px] font-semibold mb-1 ${tone.muted}`}>Re: your form check · {m.replyTo.exerciseName}</p>}
              {m.text && !m.attachment?.formCheck && <p className="whitespace-pre-line break-words">{m.text}</p>}
              {m.attachment?.formCheck && <p className={`text-[10px] font-bold tracking-[0.1em] uppercase ${tone.muted}`}>Form check · {formCheckLabel(m.attachment.formCheck)}</p>}
              {m.attachment && m.attachment.type === "audio" ? (
                // On the blue bubble, mine + dark={false} gives white labels.
                <VoiceNotePlayer attachment={m.attachment} mine={mine} dark={mine ? false : dark} />
              ) : m.attachment && m.attachment.type === "video" ? (
                <ChatVideo url={m.attachment.url} aspect={m.attachment.aspect} poster={m.attachment.poster} className={`${isMediaOnly(m) ? "block rounded-[16px] w-[240px]" : "mt-2 rounded-xl w-[220px]"} max-w-full overflow-hidden bg-black`} />
              ) : m.attachment && m.attachment.type === "image" ? (
                <a href={m.attachment.url} target="_blank" rel="noopener noreferrer" className={isMediaOnly(m) ? "block" : "block mt-2"}>
                  <ChatImage url={m.attachment.url} aspect={m.attachment.aspect} alt={m.attachment.name || "Photo"} className={`max-w-full ${isMediaOnly(m) ? "w-[240px] rounded-[16px]" : "w-[220px] rounded-xl"}`} />
                </a>
              ) : (
                m.attachment && (
                  <a href={m.attachment.url} target="_blank" rel="noopener noreferrer" className={`mt-2 flex items-center gap-2 rounded-xl px-3 py-2 ${tone.chip}`}>
                    <FileText size={14} className="shrink-0" />
                    <span className="text-xs font-medium truncate">{m.attachment.name}</span>
                  </a>
                )
              )}
            </ChatBubble>
          );
        })}
        <ThreadUploadQueue manager={chatUploads} clientId={user.id} from="client" dark={dark} />
        <div ref={endRef} />
      </div>
      <div
        // #321/#322: right at the bottom — while typing it sits on the
        // keyboard; otherwise only what the home bar needs (less 14px, like
        // the tab bar), never the full inset plus padding.
        className={`shrink-0 px-3 pt-2 ${typing ? "pb-2" : "pb-[max(calc(env(safe-area-inset-bottom)-14px),8px)]"} border-t`}
        style={{ backgroundColor: pageBg, borderColor: line }}
        data-testid="client-chat-bar"
      >
        {(uploadError || recorder.error) && (
          <div className="mb-2 flex items-center justify-between gap-2 bg-red-50 border border-red-100 text-red-700 text-xs px-3 py-2 rounded-lg">
            <span>{uploadError || recorder.error}</span>
            <button
              onClick={() => {
                setUploadError("");
                recorder.clearError();
              }}
              aria-label="Dismiss"
            >
              <X size={13} />
            </button>
          </div>
        )}
        <input ref={videoInputRef} type="file" accept="video/*" multiple onChange={handleVideoFile} className="hidden" />
        <input ref={pdfInputRef} type="file" accept="application/pdf" onChange={handlePdfFile} className="hidden" />
        <input ref={imageInputRef} type="file" accept="image/*" multiple onChange={handleImageFile} className="hidden" />
        {recorder.state === "recording" ? (
          <VoiceRecordingBar seconds={recorder.seconds} onCancel={recorder.cancel} onSend={sendVoiceNote} dark={dark} />
        ) : (
          <ChatComposer
            dark={dark}
            value={input}
            onChange={setInput}
            onSend={send}
            placeholder="Message your coach..."
            onPickPhoto={() => imageInputRef.current?.click()}
            onPickVideo={pickVideo}
            videoLabel="Form check"
            onPickPdf={() => pdfInputRef.current?.click()}
            canRecord={canRecord}
            onRecord={recorder.start}
            recordDisabled={recorder.state !== "idle"}
            keepFocus
            inputMaxHeight={220}
          />
        )}
      </div>
      </div>
    </FullScreenOverlay>
  );
}

/* ============================================================================
   CHECK-INS
============================================================================ */

const CHECK_IN_PERIOD_MS = 7 * 24 * 60 * 60 * 1000;

// Due once every 7 days since the client's last submission — a rolling
// window rather than "since the most recent occurrence of the scheduled
// weekday". Anchoring to the exact weekday meant a client who submitted a
// few days early (before that weekday came back around) would see it flip
// back to due the moment the scheduled day arrived, even though they'd
// already filled out that week's check-in days earlier.
function isCheckInDue(schedule, responses) {
  const lastResponse = responses.find((r) => r.scheduleId === schedule.id);
  return !lastResponse || Date.now() - lastResponse.date >= CHECK_IN_PERIOD_MS;
}

function FillCheckInSheet({ schedule, form, open, onClose, onSubmit }) {
  const dark = useClientDark();
  const [answers, setAnswers] = useState({});
  const [uploading, setUploading] = useState(null);
  const [photoError, setPhotoError] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (open) {
      setAnswers({});
      setSubmitting(false);
    }
  }, [open, form?.id]);

  if (!form) return null;

  function set(qId, value) {
    setAnswers((a) => ({ ...a, [qId]: value }));
  }

  async function handlePhoto(qId, file) {
    if (!file) return;
    setPhotoError(null);
    setUploading(qId);
    try {
      const dataUrl = await fileToCompressedDataUrl(file);
      set(qId, dataUrl);
    } catch {
      // A corrupt file or anything else that isn't actually a readable
      // image (accept="image/*" on the input is only an OS-level hint,
      // not an enforced filter) used to leave this stuck on "Uploading…"
      // forever with no catch — the question never got answered and, if
      // required, silently blocked submitting the whole check-in with no
      // way out short of closing the sheet and losing every other answer.
      setPhotoError("Couldn't use that photo — try a different file.");
    } finally {
      setUploading(null);
    }
  }

  const canSubmit = form.questions.every((q) => !q.required || (answers[q.id] !== undefined && answers[q.id] !== ""));

  return (
    <BottomSheet dark={dark} open={open} onClose={onClose} title={form.name}>
      {form.description && <p className={dark ? "text-white/50 text-sm mb-4" : "text-black/50 text-sm mb-4"}>{form.description}</p>}
      <div className="space-y-4">
        {form.questions.map((q) => (
          <div key={q.id}>
            <p className={dark ? "text-white/40 text-xs tracking-wide mb-1.5" : "text-black/40 text-xs tracking-wide mb-1.5"}>
              {q.label || "Untitled question"} {q.required && <span className={dark ? "text-white/25" : "text-black/25"}>*</span>}
            </p>
            {q.type === "text" && (
              <textarea
                value={answers[q.id] || ""}
                onChange={(e) => set(q.id, e.target.value)}
                rows={2}
                className={dark ? "w-full bg-white/5 border border-white/10 rounded-xl px-3.5 py-2.5 text-sm text-white outline-none placeholder:text-white/25 resize-none" : "w-full bg-black/5 border border-black/10 rounded-xl px-3.5 py-2.5 text-sm text-black outline-none placeholder:text-black/25 resize-none"}
              />
            )}
            {q.type === "number" && (
              <input
                type="number"
                value={answers[q.id] || ""}
                onChange={(e) => set(q.id, e.target.value)}
                className={dark ? "w-full bg-white/5 border border-white/10 rounded-xl px-3.5 py-2.5 text-sm text-white outline-none" : "w-full bg-black/5 border border-black/10 rounded-xl px-3.5 py-2.5 text-sm text-black outline-none"}
              />
            )}
            {q.type === "rating" && (
              <div className="flex gap-2">
                {[1, 2, 3, 4, 5].map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => set(q.id, n)}
                    className={`flex-1 flex items-center justify-center py-2.5 rounded-xl ${
                      n <= (answers[q.id] || 0) ? (dark ? "bg-white" : "bg-black") : dark ? "bg-white/5" : "bg-black/5"
                    }`}
                  >
                    <Star
                      size={16}
                      className={n <= (answers[q.id] || 0) ? (dark ? "text-black" : "text-white") : dark ? "text-white/30" : "text-black/30"}
                      fill={n <= (answers[q.id] || 0) ? (dark ? "black" : "white") : "none"}
                    />
                  </button>
                ))}
              </div>
            )}
            {q.type === "choice" && (
              <div className="flex flex-col gap-1.5">
                {(q.options || []).map((opt) => (
                  <button
                    key={opt}
                    type="button"
                    onClick={() => set(q.id, opt)}
                    className={`w-full text-left px-3.5 py-2.5 rounded-xl text-sm font-medium border ${
                      answers[q.id] === opt
                        ? dark
                          ? "bg-white text-black border-white"
                          : "bg-black text-white border-black"
                        : dark
                        ? "bg-white/5 text-white/70 border-transparent"
                        : "bg-black/5 text-black/70 border-transparent"
                    }`}
                  >
                    {opt}
                  </button>
                ))}
              </div>
            )}
            {q.type === "photo" && (
              <div>
                {answers[q.id] ? (
                  <div className="relative">
                    <img src={answers[q.id]} alt="" className="w-full rounded-xl max-h-56 object-cover" />
                    <button
                      onClick={() => set(q.id, "")}
                      className="absolute top-2 right-2 w-7 h-7 rounded-full bg-black/60 flex items-center justify-center text-white"
                    >
                      <X size={14} />
                    </button>
                  </div>
                ) : (
                  <label className={dark ? "w-full flex flex-col items-center justify-center gap-1.5 bg-white/5 border border-dashed border-white/15 rounded-xl py-6 cursor-pointer" : "w-full flex flex-col items-center justify-center gap-1.5 bg-black/5 border border-dashed border-black/15 rounded-xl py-6 cursor-pointer"}>
                    <Camera size={18} className={dark ? "text-white/40" : "text-black/40"} />
                    <span className={dark ? "text-white/40 text-xs" : "text-black/40 text-xs"}>{uploading === q.id ? "Uploading…" : "Add a photo"}</span>
                    <input type="file" accept="image/*" className="hidden" onChange={(e) => handlePhoto(q.id, e.target.files?.[0])} />
                  </label>
                )}
                {photoError && uploading === null && !answers[q.id] && (
                  <p className="text-red-500 text-xs mt-1.5">{photoError}</p>
                )}
              </div>
            )}
          </div>
        ))}
      </div>
      <button
        onClick={() => {
          // Nothing stopped two click events landing before the sheet
          // actually unmounts (its own closing is driven by the parent
          // clearing `form`, which doesn't happen synchronously) — a fast
          // double-tap could call onSubmit twice, creating two separate
          // formResponses docs for the same check-in.
          if (submitting) return;
          setSubmitting(true);
          onSubmit(answers);
        }}
        disabled={!canSubmit || submitting}
        className={dark ? "w-full mt-6 bg-white text-black font-bold py-4 rounded-2xl flex items-center justify-center gap-2 disabled:opacity-30" : "w-full mt-6 bg-black text-white font-bold py-4 rounded-2xl flex items-center justify-center gap-2 disabled:opacity-30"}
      >
        <Check size={18} strokeWidth={3} /> SUBMIT CHECK-IN
      </button>
    </BottomSheet>
  );
}

function CheckInCard({ schedule, form, due, onFill }) {
  const dark = useClientDark();
  if (!form) return null;
  return (
    <div className={dark ? "flex items-center gap-3 bg-black border border-white/8 rounded-2xl px-4 py-3.5" : "flex items-center gap-3 bg-white border border-black/8 rounded-2xl px-4 py-3.5"}>
      <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${due ? (dark ? "bg-white" : "bg-black") : dark ? "bg-white/6" : "bg-black/6"}`}>
        <CalendarCheck size={17} className={due ? (dark ? "text-black" : "text-white") : dark ? "text-white/40" : "text-black/40"} />
      </div>
      <div className="flex-1 min-w-0">
        <p className={dark ? "text-white font-semibold text-sm truncate" : "text-black font-semibold text-sm truncate"}>{form.name}</p>
        <p className={dark ? "text-white/40 text-xs mt-0.5" : "text-black/40 text-xs mt-0.5"}>Every {DAY_LABELS[schedule.dayOfWeek]}</p>
      </div>
      {due ? (
        <button onClick={onFill} className={dark ? "bg-white text-black text-xs font-bold px-3.5 py-2 rounded-lg shrink-0" : "bg-black text-white text-xs font-bold px-3.5 py-2 rounded-lg shrink-0"}>
          Fill out
        </button>
      ) : (
        <span className={dark ? "text-white/30 text-xs shrink-0" : "text-black/30 text-xs shrink-0"}>Done</span>
      )}
    </div>
  );
}

function CheckInsScreen({ userId, showToast, openFeedbackId = null, onFeedbackOpened }) {
  const dark = useClientDark();
  const { db, submitFormResponse } = useApp();
  const [filling, setFilling] = useState(null); // schedule object

  const schedules = ((db.formSchedules || {})[userId] || []).filter((s) => s.active);
  const responses = (db.formResponses || {})[userId] || [];
  const formsById = Object.fromEntries((db.forms || []).map((f) => [f.id, f]));

  const due = schedules.filter((s) => isCheckInDue(s, responses));
  const upcoming = schedules.filter((s) => !isCheckInDue(s, responses));

  function submit(answers) {
    submitFormResponse(userId, { formId: filling.formId, scheduleId: filling.id, answers });
    showToast("Check-in submitted");
    setFilling(null);
  }

  return (
    <div className="pb-28 space-y-4">
      <TabHeader label="Check-ins" dark={dark} />
      <p className={dark ? "text-white/40 text-sm px-2.5 -mt-1 mb-1" : "text-black/40 text-sm px-2.5 -mt-1 mb-1"}>Scheduled by your coach</p>
      {((db.videoFeedback || {})[userId] || []).length > 0 && (
        <React.Suspense fallback={null}>
          <ClientVideoFeedback userId={userId} dark={dark} autoOpenId={openFeedbackId} onAutoOpened={onFeedbackOpened} />
        </React.Suspense>
      )}

      {schedules.length === 0 ? (
        <Card dark={dark} className="mx-2.5 text-center py-10">
          <CalendarCheck size={26} className={dark ? "text-white/25 mx-auto mb-3" : "text-black/25 mx-auto mb-3"} />
          <p className={dark ? "text-white font-semibold" : "text-black font-semibold"}>No check-ins scheduled</p>
          <p className={dark ? "text-white/40 text-sm mt-1" : "text-black/40 text-sm mt-1"}>Your coach hasn't scheduled any check-ins yet.</p>
        </Card>
      ) : (
        <>
          {due.length > 0 && (
            <div className="px-2.5 space-y-2.5">
              <p className={dark ? "text-white/40 text-xs tracking-wide font-semibold" : "text-black/40 text-xs tracking-wide font-semibold"}>DUE NOW</p>
              {due.map((s) => (
                <CheckInCard key={s.id} schedule={s} form={formsById[s.formId]} due onFill={() => setFilling(s)} />
              ))}
            </div>
          )}
          {upcoming.length > 0 && (
            <div className="px-2.5 space-y-2.5">
              <p className={dark ? "text-white/40 text-xs tracking-wide font-semibold mt-2" : "text-black/40 text-xs tracking-wide font-semibold mt-2"}>UPCOMING</p>
              {upcoming.map((s) => (
                <CheckInCard key={s.id} schedule={s} form={formsById[s.formId]} due={false} />
              ))}
            </div>
          )}
        </>
      )}

      {responses.length > 0 && (
        <div className="px-2.5">
          <p className={dark ? "text-white/40 text-xs tracking-wide font-semibold mt-2 mb-2.5" : "text-black/40 text-xs tracking-wide font-semibold mt-2 mb-2.5"}>HISTORY</p>
          <Card className={dark ? "!p-0 divide-y divide-white/5 overflow-hidden" : "!p-0 divide-y divide-black/5 overflow-hidden"}>
            {responses.slice(0, 10).map((r) => (
              <div key={r.id} className="flex items-center justify-between px-4 py-3">
                <span className={dark ? "text-white/70 text-sm font-medium" : "text-black/70 text-sm font-medium"}>{formsById[r.formId]?.name || "Check-in"}</span>
                <span className={dark ? "text-white/35 text-xs" : "text-black/35 text-xs"}>{new Date(r.date).toLocaleDateString(undefined, { month: "short", day: "numeric" })}</span>
              </div>
            ))}
          </Card>
        </div>
      )}

      <FillCheckInSheet schedule={filling} form={filling ? formsById[filling.formId] : null} open={!!filling} onClose={() => setFilling(null)} onSubmit={submit} />
    </div>
  );
}

// One event on a given day — a big tappable (if applicable) card: a status
// dot on the left, title + a plain-English one-liner, a chevron if there's
// somewhere to go. Matches the density of a real day-planner app instead of
// a cramped multi-item row.
// `onDelete` gets ignored whenever `draggable` is true — a still-pending
// item being drag-rescheduled (coach browsing "as client") already owns the
// pointer gesture on this exact card, and layering a second, competing
// swipe-to-delete gesture on the same element would fight it. Every other
// card (which for a real client is *every* card, since dragging is coach-only)
// gets the swipe.
export function CalendarEventCard({ dot, done, title, subtitle, onClick, draggable, onPointerDown, onPointerMove, onPointerUp, dragging, onDelete }) {
  const dark = useClientDark();
  const [swipeX, setSwipeX] = useState(0);
  const [swiping, setSwiping] = useState(false);
  const swipeStartRef = useRef(0);
  const widthRef = useRef(0);
  const rowRef = useRef(null);
  // The drag gesture lives entirely on its own handle (touchAction: none,
  // rendered below) — the card body itself no longer competes for the
  // same touch, so swipe-to-delete works on a draggable card too, not
  // just non-draggable ones.
  const canSwipe = !!onDelete;

  function swipePointerDown(e) {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    swipeStartRef.current = e.clientX;
    widthRef.current = rowRef.current?.offsetWidth || 300;
    setSwiping(true);
    e.currentTarget.setPointerCapture?.(e.pointerId);
  }
  function swipePointerMove(e) {
    if (!swiping) return;
    const dx = e.clientX - swipeStartRef.current;
    setSwipeX(Math.min(0, Math.max(dx, -widthRef.current)));
  }
  function swipePointerUp(e) {
    if (!swiping) return;
    setSwiping(false);
    e.currentTarget.releasePointerCapture?.(e.pointerId);
    if (swipeX < -(widthRef.current * 0.35)) {
      setSwipeX(-widthRef.current);
      setTimeout(onDelete, 150);
    } else {
      setSwipeX(0);
    }
  }

  const Wrapper = onClick ? "button" : "div";
  const card = (
    <Wrapper
      onClick={onClick}
      onPointerDown={canSwipe ? swipePointerDown : undefined}
      onPointerMove={canSwipe ? swipePointerMove : undefined}
      onPointerUp={canSwipe ? swipePointerUp : undefined}
      onPointerCancel={canSwipe ? swipePointerUp : undefined}
      className={`w-full flex items-center gap-3 rounded-2xl px-4 py-3.5 text-left transition-all duration-150 ${dragging ? "opacity-30 scale-[0.97]" : ""}`}
      style={{
        // Train Solo's calendar card (#248): glass, one blue tick circle.
        ...clientGlass(dark),
        ...(canSwipe ? { touchAction: "pan-y", transform: `translateX(${swipeX}px)`, transition: swiping ? "none" : "transform 200ms ease" } : {}),
      }}
      data-done={done ? "true" : undefined}
    >
      <span
        className="w-5 h-5 rounded-full shrink-0 flex items-center justify-center"
        style={{ border: `2px solid ${MEASURE_BLUE}`, backgroundColor: done ? MEASURE_BLUE : "transparent" }}
      >
        {done && <Check size={11} color="#fff" strokeWidth={3} />}
      </span>
      <div className="flex-1 min-w-0">
        <p
          className={dark ? "text-white font-semibold text-sm truncate" : "text-black font-semibold text-sm truncate"}
          style={{ textDecoration: done ? "line-through" : "none", opacity: done ? 0.6 : 1 }}
        >
          {title}
        </p>
        {subtitle && <p className={dark ? "text-white/50 text-xs mt-0.5 truncate" : "text-black/50 text-xs mt-0.5 truncate"}>{subtitle}</p>}
      </div>
      {/* A dedicated grab handle, not the whole card, owns the drag gesture
          (touchAction: none, text-selection disabled) — the card body
          stays natively scrollable AND its text stays normally selectable,
          so starting an ordinary scroll swipe (or long-pressing the title
          to copy it) anywhere on a draggable card just does that, like any
          other card, instead of getting swallowed by the drag logic. Sized
          to a full 44px tap target (Apple's own minimum) since a small
          handle is fiddly to land a thumb on precisely. */}
      {draggable ? (
        <span
          onClick={(e) => e.stopPropagation()}
          onPointerDown={(e) => {
            e.stopPropagation();
            onPointerDown(e);
          }}
          onPointerMove={(e) => {
            e.stopPropagation();
            onPointerMove(e);
          }}
          onPointerUp={(e) => {
            e.stopPropagation();
            onPointerUp(e);
          }}
          onPointerCancel={(e) => {
            e.stopPropagation();
            onPointerUp(e);
          }}
          className={dark ? "w-11 h-11 -mr-2.5 shrink-0 flex items-center justify-center text-white/40 cursor-grab active:cursor-grabbing select-none" : "w-11 h-11 -mr-2.5 shrink-0 flex items-center justify-center text-black/40 cursor-grab active:cursor-grabbing select-none"}
          style={{ touchAction: "none", WebkitUserSelect: "none", WebkitTouchCallout: "none" }}
        >
          <GripVertical size={20} />
        </span>
      ) : (
        onClick && <ChevronRight size={18} className={dark ? "text-white/25 shrink-0" : "text-black/25 shrink-0"} />
      )}
    </Wrapper>
  );

  if (!canSwipe) return card;

  return (
    <div ref={rowRef} className="relative overflow-hidden rounded-2xl">
      {/* #250: the cards are see-through glass (#248), so the red delete
          layer only exists while the card is being swiped — otherwise it
          showed through and every card looked pink. */}
      {(swiping || swipeX !== 0) && (
        <div className="absolute inset-0 bg-red-500 rounded-2xl flex items-center justify-end pr-4" data-testid="calendar-delete-layer">
          <Trash2 size={16} className="text-white" />
        </div>
      )}
      {card}
    </div>
  );
}

// Shown instead of the whole app when the coach has paused this client's
// access (e.g. an unresolved payment) — everything about their program,
// history and progress stays intact server-side, they just can't browse it
// until the coach lifts the pause. Messaging stays open so they can sort it
// out directly rather than being locked out with no way to reach the coach.
function AccessPausedScreen({ onMessageCoach, onLogout }) {
  const dark = useClientDark();
  return (
    <div className="flex flex-col items-center justify-center text-center px-6" style={{ minHeight: "70vh" }}>
      <div className="w-14 h-14 rounded-full bg-red-50 flex items-center justify-center mb-4">
        <Lock size={24} className="text-red-600" />
      </div>
      <p className={dark ? "text-white font-bold text-lg mb-1.5" : "text-black font-bold text-lg mb-1.5"}>Access paused</p>
      <p className={dark ? "text-white/50 text-sm max-w-xs mb-6" : "text-black/50 text-sm max-w-xs mb-6"}>
        Your coach has temporarily paused your access to your program and profile. Message them to sort it out.
      </p>
      <button onClick={onMessageCoach} className={dark ? "bg-white text-black text-sm font-bold px-5 py-3 rounded-xl w-full max-w-xs mb-2.5" : "bg-black text-white text-sm font-bold px-5 py-3 rounded-xl w-full max-w-xs mb-2.5"}>
        Message your coach
      </button>
      <button onClick={onLogout} className={dark ? "text-white/40 hover:text-white/60 text-sm font-medium py-2" : "text-black/40 hover:text-black/60 text-sm font-medium py-2"}>
        Log out
      </button>
    </div>
  );
}

// A continuously scrollable agenda — only days with something on them get a
// card (an empty stretch just doesn't take up space), grouped under a bold
// date header with a divider, closer to a real day-planner than a packed
// month grid. Opens centered on today and grows further back/forward as the
// client scrolls near either edge; a "Today" button jumps straight back.
export function ClientCalendarScreen({
  scheduledWorkoutsListByDate,
  logsForClient,
  habits,
  habitLogForClient,
  bodyStatsSchedules,
  weighIns,
  formSchedules,
  forms,
  onPreviewWorkout,
  canEdit,
  onMoveItem,
  onDeleteScheduledWorkout,
  onDeleteWorkoutLog,
  onDeleteBodyStatsSchedule,
  onDeleteWeighIn,
}) {
  const dark = useClientDark();
  const [daysBack, setDaysBack] = useState(30);
  const [daysForward, setDaysForward] = useState(60);
  const scrollRef = useRef(null);
  const todayRef = useRef(null);
  const scrolledToToday = useRef(false);
  // Drag-to-reschedule — available both to the client themselves and to
  // the coach browsing as them (see `canEdit`).
  // Built on Pointer Events (not the HTML5 drag-and-drop API) because that
  // API is mouse-only — it never fires from a touch gesture at all, which
  // is exactly why this didn't work on a phone. Pointer Events cover mouse
  // and touch identically, so the same code drives both: press and hold
  // briefly (so an ordinary tap/scroll isn't mistaken for a drag), then
  // move to the target day and release.
  const [dragItem, setDragItem] = useState(null); // { date, type: "workout" | "bodystats", label, workoutId }
  const [dragOverDate, setDragOverDate] = useState(null);
  const [dragPos, setDragPos] = useState(null); // { x, y } — pointer position at drag start; live position is driven imperatively (see ghostRef below), not via state
  const pressRef = useRef(null); // { timer, startX, startY, date, type, label, fired }
  // Lets a drag reach days scrolled off-screen: holding near the top/bottom
  // edge of the scrollable list while dragging keeps auto-scrolling that
  // direction, and the drop target keeps re-evaluating under the finger
  // even while it's held still (a plain pointermove-only recheck would go
  // stale the moment content scrolls out from under a stationary finger).
  const scrollSpeedRef = useRef(0);
  const autoScrollRafRef = useRef(null);
  const lastPointerRef = useRef({ x: 0, y: 0 });
  // A completed drag still ends in a native "click" on the same element
  // (pointer capture keeps the up-event's target pinned to it regardless of
  // where the finger ended up) — without this flag that click immediately
  // re-opened the workout/day right after dropping it.
  const suppressClickRef = useRef(false);
  // The ghost's position is written directly to the DOM from this same rAF
  // loop instead of through setState on every pointermove — pointermove can
  // fire much faster than this screen can usefully re-render, and doing a
  // DOM hit-test + setState on every single event made the drag feel
  // laggy. See the same fix (with the fuller writeup) in WorkoutEditor.jsx.
  const ghostRef = useRef(null);
  const dragOverDateRef = useRef(null);

  useLayoutEffect(() => {
    if (ghostRef.current && dragPos) {
      ghostRef.current.style.left = `${dragPos.x}px`;
      ghostRef.current.style.top = `${dragPos.y}px`;
    }
  }, [dragPos]);

  function recheckDragOverDate() {
    const { x, y } = lastPointerRef.current;
    const target = document.elementFromPoint(x, y);
    const dayEl = target?.closest("[data-date]");
    const overDate = dayEl?.getAttribute("data-date") || null;
    const next = overDate && overDate !== pressRef.current?.date ? overDate : null;
    if (next !== dragOverDateRef.current) {
      dragOverDateRef.current = next;
      setDragOverDate(next);
    }
  }

  function autoScrollTick() {
    const { x, y } = lastPointerRef.current;
    if (ghostRef.current) {
      ghostRef.current.style.left = `${x}px`;
      ghostRef.current.style.top = `${y}px`;
    }
    const el = scrollRef.current;
    if (el && scrollSpeedRef.current !== 0) el.scrollTop += scrollSpeedRef.current;
    recheckDragOverDate();
    autoScrollRafRef.current = requestAnimationFrame(autoScrollTick);
  }

  function updateAutoScroll(clientY) {
    const el = scrollRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const edge = 70;
    let speed = 0;
    if (clientY < rect.top + edge) speed = -(Math.round((rect.top + edge - clientY) / 3) + 3);
    else if (clientY > rect.bottom - edge) speed = Math.round((clientY - (rect.bottom - edge)) / 3) + 3;
    scrollSpeedRef.current = speed;
  }

  // Runs for the whole duration of a drag (not just while auto-scrolling),
  // so the ghost keeps tracking the finger and the drop target keeps
  // re-evaluating every frame regardless of whether the list is scrolling.
  function startDragLoop() {
    if (autoScrollRafRef.current) return;
    autoScrollRafRef.current = requestAnimationFrame(autoScrollTick);
  }
  function stopAutoScroll() {
    scrollSpeedRef.current = 0;
    if (autoScrollRafRef.current) {
      cancelAnimationFrame(autoScrollRafRef.current);
      autoScrollRafRef.current = null;
    }
    dragOverDateRef.current = null;
  }

  // Safety net: if a drag is ever left stuck active — most plausibly
  // because iOS intercepted the touch sequence for its own UI mid-gesture
  // and never delivered the pointerup/pointercancel this was waiting for
  // — the very next tap anywhere on the page clears it. A genuinely
  // still-in-progress drag never produces a fresh pointerdown of its own
  // (only pointermove/up/cancel do), so this can't interrupt a real one;
  // it only recovers a lost one.
  useEffect(() => {
    if (!dragItem) return;
    function recover() {
      setDragItem(null);
      setDragOverDate(null);
      setDragPos(null);
      pressRef.current = null;
      stopAutoScroll();
    }
    document.addEventListener("pointerdown", recover, true);
    return () => document.removeEventListener("pointerdown", recover, true);
  }, [dragItem]);

  function cardPointerDown(e, date, type, label, workoutId) {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    const startX = e.clientX;
    const startY = e.clientY;
    const el = e.currentTarget;
    const pointerId = e.pointerId;
    const timer = setTimeout(() => {
      if (!pressRef.current) return;
      pressRef.current.fired = true;
      lastPointerRef.current = { x: startX, y: startY };
      setDragItem({ date, type, label, workoutId });
      setDragPos({ x: startX, y: startY });
      try {
        el.setPointerCapture(pointerId);
      } catch {}
      if (navigator.vibrate) navigator.vibrate(10);
      startDragLoop();
    }, 220);
    pressRef.current = { timer, startX, startY, date, type, label, workoutId, fired: false };
  }

  function cardPointerMove(e) {
    const p = pressRef.current;
    if (!p) return;
    if (!p.fired) {
      // Moved before the long-press fired — this is a scroll, not a drag.
      if (Math.hypot(e.clientX - p.startX, e.clientY - p.startY) > 14) {
        clearTimeout(p.timer);
        pressRef.current = null;
      }
      return;
    }
    lastPointerRef.current = { x: e.clientX, y: e.clientY };
    updateAutoScroll(e.clientY);
  }

  function cardPointerUp() {
    const p = pressRef.current;
    if (p?.fired) {
      suppressClickRef.current = true;
      const overDate = dragOverDateRef.current;
      if (overDate && overDate !== p.date) {
        onMoveItem(p.type, p.date, overDate, p.workoutId);
      }
    }
    if (p?.timer) clearTimeout(p.timer);
    pressRef.current = null;
    setDragItem(null);
    setDragOverDate(null);
    setDragPos(null);
    stopAutoScroll();
  }

  // Wrap a card's real onClick so the click the browser fires right after a
  // completed drag gets swallowed once instead of opening whatever's under
  // the pointer at drop time.
  function guardedClick(fn) {
    return () => {
      if (suppressClickRef.current) {
        suppressClickRef.current = false;
        return;
      }
      fn();
    };
  }

  // Every log per date — two sessions on one day (Pull + Push) both show.
  // A log's own scheduledDate (set when an overdue day's workout is
  // finished late) takes priority over its actual completion date, so it
  // lands on the day it was FOR rather than the day it happened to be
  // finished — otherwise a Monday session done on Thursday would only ever
  // appear under Thursday, leaving Monday's card stuck on "Start Workout"
  // even though it's genuinely done.
  const logsByDate = useMemo(() => {
    const map = {};
    logsForClient.forEach((l) => {
      const key = l.scheduledDate || localDateKey(l.date);
      (map[key] = map[key] || []).push(l);
    });
    return map;
  }, [logsForClient]);
  const weighInDates = useMemo(() => new Set(weighIns.map((w) => localDateKey(w.date))), [weighIns]);
  const weighInsByDate = useMemo(() => {
    const map = {};
    weighIns.forEach((w) => {
      const key = localDateKey(w.date);
      if (!map[key]) map[key] = w;
    });
    return map;
  }, [weighIns]);
  const activeFormSchedules = useMemo(() => (formSchedules || []).filter((s) => s.active), [formSchedules]);
  const formsById = useMemo(() => Object.fromEntries((forms || []).map((f) => [f.id, f])), [forms]);

  const todayStr = localDateKey();

  const days = useMemo(() => {
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    start.setDate(start.getDate() - daysBack);
    const list = [];
    for (let i = 0; i <= daysBack + daysForward; i++) {
      const d = new Date(start);
      d.setDate(start.getDate() + i);
      const dateStr = localDateKey(d);
      const scheduledList = scheduledWorkoutsListByDate[dateStr] || [];
      const dayLogs = logsByDate[dateStr] || [];
      const dayHabits = habits.filter((h) => {
        const createdKey = localDateKey(h.createdAt);
        if (dateStr < createdKey) return false;
        if (h.endsAt && dateStr > localDateKey(h.endsAt)) return false;
        return true;
      });
      const checkinsToday = activeFormSchedules.filter((s) => s.dayOfWeek === d.getDay());
      const bodyStatsToday = (bodyStatsSchedules || []).some((b) => b.date === dateStr);
      const hasContent = scheduledList.length > 0 || dayLogs.length > 0 || dayHabits.length > 0 || checkinsToday.length > 0 || bodyStatsToday;
      // #289: empty days are skipped again. Listing every day (#287) made the
      // calendar jump about and show wrong days on an iPhone (owner); until
      // that is understood and tested on a device, only days with something
      // on them (and today) are listed.
      if (!hasContent && dateStr !== todayStr) continue;
      list.push({ date: d, dateStr, scheduledList, dayLogs, dayHabits, checkinsToday, bodyStatsToday, hasContent });
    }
    return list;
  }, [daysBack, daysForward, scheduledWorkoutsListByDate, logsByDate, habits, activeFormSchedules, bodyStatsSchedules, todayStr]);

  useEffect(() => {
    return () => {
      if (autoScrollRafRef.current) cancelAnimationFrame(autoScrollRafRef.current);
    };
  }, []);

  useEffect(() => {
    if (scrolledToToday.current) return;
    const t = setTimeout(() => {
      todayRef.current?.scrollIntoView({ block: "start" });
      scrolledToToday.current = true;
    }, 50);
    return () => clearTimeout(t);
  }, [days]);

  // Loading more days near the top means the list grows FROM ABOVE — new
  // day blocks get inserted before everything currently on screen. With no
  // compensation the browser leaves scrollTop untouched, so the page the
  // client was actually looking at gets shoved down out of view and
  // whatever's now at that same pixel offset (much older days) appears in
  // its place — reads exactly like the visible content "got removed".
  // Capturing scrollHeight right before the prepend and re-adding the
  // difference once the new days are in the DOM keeps the same content
  // pinned under the finger/viewport.
  const prependAdjustRef = useRef(null);

  function handleScroll(e) {
    const el = e.target;
    if (el.scrollTop < 400) {
      setDaysBack((d) => {
        if (d >= 365) return d;
        prependAdjustRef.current = el.scrollHeight;
        return d + 30;
      });
    }
    if (el.scrollHeight - el.scrollTop - el.clientHeight < 400) setDaysForward((d) => Math.min(d + 30, 365));
  }

  useLayoutEffect(() => {
    if (prependAdjustRef.current == null) return;
    const el = scrollRef.current;
    if (el) {
      const delta = el.scrollHeight - prependAdjustRef.current;
      if (delta > 0) el.scrollTop += delta;
    }
    prependAdjustRef.current = null;
  }, [days]);

  function jumpToToday() {
    todayRef.current?.scrollIntoView({ block: "start", behavior: "smooth" });
  }

  return (
    <div className="flex flex-col h-full">
      <div className="shrink-0">
        {/* Train Solo's calendar header (#248). */}
        <TabHeader
          label="Calendar"
          dark={dark}
          sub={<p className={dark ? "text-white/50 text-xs" : "text-black/50 text-xs"}>Hold a workout and drag it to another day to move it.</p>}
          right={
            <button onClick={jumpToToday} className={dark ? "text-white/50 text-sm font-semibold shrink-0 pt-1" : "text-black/50 text-sm font-semibold shrink-0 pt-1"}>
              Today
            </button>
          }
        />
      </div>
      <div ref={scrollRef} onScroll={handleScroll} className="flex-1 overflow-y-auto px-2.5 pb-6" style={{ maxHeight: "calc(100vh - 180px)" }}>
        {days.map(({ date: d, dateStr, scheduledList, dayLogs, dayHabits, checkinsToday, bodyStatsToday, hasContent }, i) => {
          const isToday = dateStr === todayStr;
          const doneHabitIds = habitLogForClient[dateStr] || [];
          const habitsDone = dayHabits.filter((h) => doneHabitIds.includes(h.id)).length;
          const bodyStatsDone = weighInDates.has(dateStr);

          // A log only counts as completing one of THIS day's own scheduled
          // workouts when its label matches — a catch-up log for a
          // different, overdue day landing on this date must not mark this
          // day's own (still-undone) workout as done, hide its drag handle,
          // or get silently merged into its card. The client decides what
          // to do with the leftover scheduled item themselves (drag or
          // delete). The standalone "completed" card below only shows when
          // the log doesn't match ANY scheduled item on this day.
          const scheduledLabels = new Set(scheduledList.map((s) => s.label));
          const unmatchedLogs = dayLogs.filter((l) => !scheduledLabels.has(l.dayLabel));
          const canDragBodyStats = canEdit && !!bodyStatsToday && !bodyStatsDone;
          const isDropTarget = canEdit && dragItem && dragItem.date !== dateStr;

          return (
            <div
              key={dateStr}
              data-date={dateStr}
              ref={isToday ? todayRef : null}
              className={`${i > 0 ? "mt-6" : ""} rounded-2xl transition-colors duration-150`}
              style={isDropTarget && dragOverDate === dateStr ? { boxShadow: `0 0 0 2px ${MEASURE_BLUE}`, backgroundColor: `${MEASURE_BLUE}14` } : undefined}
            >
              {/* Train Solo's day header (#248): the date as a large figure, today ringed and lit. */}
              <div className="flex items-center gap-3 mb-2" data-testid="calendar-day-header">
                <span
                  className="w-10 h-10 rounded-full flex items-center justify-center text-[17px] font-extrabold tabular-nums shrink-0"
                  style={{
                    color: isToday ? MEASURE_BLUE : dark ? "#fff" : "#000",
                    border: `1.5px solid ${isToday ? MEASURE_BLUE : "transparent"}`,
                    boxShadow: isToday && dark ? `0 0 12px ${MEASURE_BLUE}66` : "none",
                  }}
                >
                  {d.getDate()}
                </span>
                <p className="font-bold text-[12px] uppercase tracking-[0.12em]" style={{ color: isToday ? MEASURE_BLUE : dark ? "rgba(255,255,255,0.5)" : "rgba(0,0,0,0.5)" }}>
                  {isToday ? "Today, " : ""}
                  {d.toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" })}
                </p>
              </div>
              <div className={dark ? "border-b border-white/10 mb-3" : "border-b border-black/10 mb-3"} />
              <div className="space-y-2.5">
                {scheduledList.map((scheduled) => {
                  const logMatchesScheduled = dayLogs.some((l) => l.dayLabel === scheduled.label);
                  const canDragWorkout = canEdit && !logMatchesScheduled;
                  return (
                    <CalendarEventCard
                      key={scheduled.id}
                      dot={{ border: "border-blue-500", bg: "bg-blue-500" }}
                      done={logMatchesScheduled}
                      title={scheduled.label}
                      subtitle={
                        canDragWorkout
                          ? "Drag to a different day to reschedule."
                          : logMatchesScheduled
                          ? "Workout completed."
                          : "Complete your scheduled workout."
                      }
                      onClick={guardedClick(() =>
                        onPreviewWorkout({
                          id: scheduled.id,
                          date: scheduled.date,
                          label: scheduled.label,
                          muscleGroups: scheduled.muscleGroups || [],
                          exercises: scheduled.exercises,
                          instructions: scheduled.instructions || "",
                        })
                      )}
                      draggable={canDragWorkout}
                      dragging={dragItem?.workoutId === scheduled.id}
                      onPointerDown={(e) => cardPointerDown(e, dateStr, "workout", scheduled.label, scheduled.id)}
                      onPointerMove={cardPointerMove}
                      onPointerUp={cardPointerUp}
                      onDelete={canEdit ? () => onDeleteScheduledWorkout(scheduled.id) : undefined}
                    />
                  );
                })}
                {unmatchedLogs.map((log) => (
                  <CalendarEventCard
                    key={log.id}
                    dot={{ border: "border-emerald-500", bg: "bg-emerald-500" }}
                    done
                    title={log.dayLabel}
                    subtitle="Completed."
                    onDelete={canEdit ? () => onDeleteWorkoutLog(log.id) : undefined}
                  />
                ))}
                {dayHabits.map((h) => (
                  <CalendarEventCard
                    key={h.id}
                    dot={{ border: "border-teal-500", bg: "bg-teal-500" }}
                    done={doneHabitIds.includes(h.id)}
                    title={h.label}
                    subtitle={doneHabitIds.includes(h.id) ? "Done." : "Daily habit."}
                  />
                ))}
                {checkinsToday.map((s) => (
                  <CalendarEventCard
                    key={s.id}
                    dot={{ border: "border-purple-500", bg: "bg-purple-500" }}
                    done={false}
                    title={formsById[s.formId]?.name || "Check-in"}
                    subtitle="Check-in due."
                  />
                ))}
                {bodyStatsToday && (
                  <CalendarEventCard
                    dot={{ border: "border-orange-500", bg: "bg-orange-500" }}
                    done={bodyStatsDone}
                    title="Body Stats Check-in"
                    subtitle={
                      canDragBodyStats
                        ? "Drag to a different day to reschedule."
                        : bodyStatsDone
                        ? "Logged."
                        : "Log your weight & stats today."
                    }
                    draggable={canDragBodyStats}
                    dragging={dragItem?.date === dateStr && dragItem?.type === "bodystats"}
                    onPointerDown={(e) => cardPointerDown(e, dateStr, "bodystats", "Body Stats Check-in")}
                    onPointerMove={cardPointerMove}
                    onPointerUp={cardPointerUp}
                    onDelete={
                      canEdit ? () => (bodyStatsDone ? onDeleteWeighIn(weighInsByDate[dateStr]?.id) : onDeleteBodyStatsSchedule(dateStr)) : undefined
                    }
                  />
                )}
                {!hasContent && (
                  <p className={dark ? "text-white/35 text-[13px] px-1" : "text-black/35 text-[13px] px-1"} data-testid="calendar-rest-day">Rest day</p>
                )}
              </div>
            </div>
          );
        })}
      </div>
      {/* Floating "ghost" that tracks the finger/cursor once a drag has
          started — without this the dragged card just sits there dimmed,
          which reads as unresponsive rather than as an active drag.
          pointer-events-none so it never blocks the elementFromPoint()
          lookup that finds the day underneath it. */}
      {dragItem && dragPos && (
        <div
          ref={ghostRef}
          className={dark ? "fixed z-[200] pointer-events-none flex items-center gap-2 bg-white text-black text-sm font-semibold px-4 py-2.5 rounded-xl shadow-2xl" : "fixed z-[200] pointer-events-none flex items-center gap-2 bg-black text-white text-sm font-semibold px-4 py-2.5 rounded-xl shadow-2xl"}
          style={{ transform: "translate(-50%, -130%)" }}
        >
          {dragItem.label}
        </div>
      )}
    </div>
  );
}

/* ============================================================================
   APP SHELL
============================================================================ */

// Switching bottom-nav tabs used to just swap content instantly — a hard
// cut with none of the softness a native app has. Fading the new tab in on
// every switch (remounts fresh per `tabKey`, so no crossfade bookkeeping
// needed) smooths that one transition every single tab change goes through.
function TabFade({ tabKey, children }) {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    setVisible(false);
    const raf = requestAnimationFrame(() => setVisible(true));
    return () => cancelAnimationFrame(raf);
  }, [tabKey]);
  return <div className={`transition-opacity duration-200 ease-out ${visible ? "opacity-100" : "opacity-0"}`}>{children}</div>;
}

const TABS = [
  { id: "home", label: "Home", icon: HomeIcon },
  { id: "workouts", label: "Training", icon: Dumbbell },
  { id: "nutrition", label: "Nutrition", icon: Utensils },
  { id: "calendar", label: "Calendar", icon: Calendar },
  { id: "progress", label: "Progress", icon: TrendingUp },
  { id: "profile", label: "Profile", icon: User },
];

const DAY_LABELS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

// Persisted across a full close/reopen (not just backgrounding, where React
// state survives on its own) — a client mid-workout who fully quits the PWA
// should land right back in that same session, and everyone should land on
// whichever tab they were last looking at, instead of always back on Home.
function lastTabKey(userId) {
  return `clientLastTab_${userId}`;
}
function activeSessionKey(userId) {
  return `clientActiveSession_${userId}`;
}
function loadLastTab(userId) {
  try {
    return localStorage.getItem(lastTabKey(userId)) || "home";
  } catch {
    return "home";
  }
}
function loadActiveSession(userId) {
  try {
    const raw = localStorage.getItem(activeSessionKey(userId));
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

// One shared empty list, so a client with no logs/messages yet doesn't hand
// every memo and effect below a brand-new [] on each render (which made
// them all recompute every time anything on screen changed) — #126.
const EMPTY_LIST = [];

// The strip at the very top of the phone (the App Store build's native
// status-bar background, and the browser's theme-color) follows the
// client's own light/dark choice (#277). It stayed white in dark mode:
// only the coach console and Train Solo ever told the phone to go dark.
// NativeStatusBarSync (App.jsx) skips /app for this, as it does /solo.
export function useClientStatusBar(dark) {
  useEffect(() => {
    const meta = document.querySelector('meta[name="theme-color"]');
    const original = meta?.getAttribute("content");
    return () => {
      if (meta && original != null) meta.setAttribute("content", original);
      document.body.style.backgroundColor = "";
    };
  }, []);
  useEffect(() => {
    try {
      window.webkit?.messageHandlers?.apexTheme?.postMessage({ dark: !!dark, edgeToEdge: false });
    } catch {}
    // #279: the top of the new page (light streak / near-black).
    const colour = clientLook(dark).page; // #283: white in light mode
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", colour);
    document.body.style.backgroundColor = colour;
  }, [dark]);
}

export default function ClientApp() {
  const {
    currentUser,
    db,
    logWorkout,
    setNutritionForDate,
    logout,
    sendMessage,
    sendGroupMessage,
    addProgressPhoto,
    deleteProgressPhoto,
    createSavedMeal,
    updateSavedMeal,
    deleteSavedMeal,
    toggleHabitToday,
    updateUser,
    logWeight,
    deleteWeighIn,
    deleteWorkoutLog,
    updateWorkoutLogEntries,
    logBodyMetric,
    deleteBodyMetric,
    saveExerciseNote,
    clearExerciseNotes,
    saveSessionNote,
    clearSessionNote,
    viewingAsClient,
    stopViewAsClient,
    pendingCoachDate,
    clearPendingCoachDate,
    deleteScheduledWorkoutById,
    moveScheduledWorkout,
    scheduleBodyStatsCheckin,
    unscheduleBodyStatsCheckin,
    connectWhoop,
    updateLiveSession,
    clearLiveSession,
    dbReady,
    updateClientPhase,
    saveScheduledWorkout,
  } = useApp();
  // Light/Dark: the client's own choice (Profile > Appearance), kept on
  // this phone per person like Train Solo's; until they choose, the
  // coach's default from Design Settings applies.
  const themeKey = `clientTheme_${currentUser?.id}`;
  const [themePick, setThemePick] = useState(null); // { key, value } once chosen this session
  const storedPick = themePick?.key === themeKey ? themePick.value : readClientThemePick(themeKey);
  const dark = resolveClientDark(storedPick, db.appDesign?.clientDarkMode);
  useClientStatusBar(dark);
  const calViewKey = `clientCalorieView_${currentUser?.id}`;
  const [calViewPick, setCalViewPick] = useState(null);
  const calView = calViewPick?.key === calViewKey ? calViewPick.value : readCalorieView(calViewKey);
  const calorieViewValue = useMemo(
    () => ({
      view: calView,
      setView: (value) => {
        try {
          localStorage.setItem(calViewKey, value);
        } catch {}
        setCalViewPick({ key: calViewKey, value });
      },
    }),
    [calView, calViewKey]
  );
  function chooseClientTheme(nextDark) {
    const value = nextDark ? "dark" : "light";
    try {
      localStorage.setItem(themeKey, value);
    } catch {}
    setThemePick({ key: themeKey, value });
  }
  const navigate = useNavigate();
  // A session left open (backgrounded, or the tab/app closed before the
  // client explicitly finished or canceled it) persists across reloads so
  // a returning client lands back inside it — but only within the SAME
  // calendar day. Without this check, once a new day began, today's
  // fresh, never-started session silently inherited yesterday's (or
  // older) leftover sets/swaps: "RESUME WORKOUT" with a stray set count
  // on a workout the client genuinely never touched today, or — since
  // sessionOpen itself was also restored as true — the app could drop
  // the client straight into that old day's live logging screen on
  // their very next launch.
  const rawPersistedSession = loadActiveSession(currentUser.id);
  const persistedSessionIsStale = isPersistedSessionStale(rawPersistedSession, localDateKey());
  if (persistedSessionIsStale) {
    try {
      localStorage.removeItem(activeSessionKey(currentUser.id));
    } catch {}
  }
  const persistedSession = persistedSessionIsStale ? null : rawPersistedSession;
  const [tab, setTab] = useState(() => loadLastTab(currentUser.id));
  const [activeLog, setActiveLog] = useState(persistedSession?.activeLog || null); // {exerciseId: [sets]} while a session is open
  // No session (finished, discarded, never started): the Apple Watch shows
  // "Start on iPhone" and the iPhone app drops any Watch actions still
  // waiting for this page (#189).
  // Why it ended goes with it: the Watch saves its Apple Health workout
  // after Finish and throws it away after Discard (#262).
  const watchEndReasonRef = useRef(null);
  useEffect(() => {
    if (!activeLog) {
      clearWatchWorkout(watchEndReasonRef.current);
      watchEndReasonRef.current = null;
    }
  }, [activeLog]);
  // Which session is actually being run right now — defaults to todaySession
  // (the Home/Training-tab "Start" flow never passes one explicitly) but lets
  // the calendar hand in a DIFFERENT day's workout (e.g. running Friday's
  // plan on a Saturday), so starting isn't locked to whatever's scheduled
  // for today specifically.
  const [runningSession, setRunningSession] = useState(persistedSession?.runningSession || null);
  // {exerciseId: note} — the client's own notes, separate from the coach's.
  // Seeded from any notes saved (and not yet cleared by a finished workout)
  // from a previous session, so a note isn't lost if the app is closed
  // before the workout is finished.
  const [exerciseNotes, setExerciseNotes] = useState(() => persistedSession?.exerciseNotes || currentUser.draftExerciseNotes || {});
  // One note covering the whole session, separate from per-exercise notes —
  // same seed-from-draft-then-clear-on-finish pattern as exerciseNotes above.
  const [sessionNote, setSessionNote] = useState(() => persistedSession?.sessionNote || currentUser.draftSessionNote || "");
  const [exerciseSwaps, setExerciseSwaps] = useState(persistedSession?.exerciseSwaps || {}); // {originalExerciseId: {toExerciseId, toName, fromName, reason}}
  const [extraExercises, setExtraExercises] = useState(persistedSession?.extraExercises || []); // exMeta objects the client inserted mid-session, not part of the original plan
  // Set when the client re-opened an already-completed workout (e.g. they
  // accidentally hit Save mid-session) to keep logging — finishWorkout()
  // updates this existing log's entries instead of creating a new one.
  const [editingLogId, setEditingLogId] = useState(persistedSession?.editingLogId || null);
  const [finishingWorkout, setFinishingWorkout] = useState(false);
  const [sessionOpen, setSessionOpen] = useState(persistedSession?.sessionOpen || false);
  const [preStartOpen, setPreStartOpen] = useState(false);
  const [previewSession, setPreviewSession] = useState(null);
  const [previewCanStart, setPreviewCanStart] = useState(false);
  const [previewIsTodayLog, setPreviewIsTodayLog] = useState(false);
  const [summaryOpen, setSummaryOpen] = useState(false);
  const [summaryData, setSummaryData] = useState(null);
  const [toast, setToast] = useState({ show: false, message: "" });
  const [coachOpen, setCoachOpen] = useState(false);
  const [messagesOpen, setMessagesOpen] = useState(false);
  const [openGroupId, setOpenGroupId] = useState(null);
  // Persisted on the user doc (messagesSeenCount), same pattern as
  // mealPlanSeenAt below — plain local state here reset to 0 on every
  // mount/reload, so the unread badge (and the "N new messages"
  // notification item) showed the FULL historical coach-message count as
  // unread again after every refresh, even for messages already read.
  const [seenMessageCount, setSeenMessageCount] = useState(currentUser.messagesSeenCount || 0);
  const [dayOffset, setDayOffset] = useState(0); // days from today, selected on the Home calendar strip
  const [notifOpen, setNotifOpen] = useState(false);
  const [autoOpenWeighIn, setAutoOpenWeighIn] = useState(0);
  // Home's "Log Nutrition" tile opens the Add Food page straight away (#279).
  // Apple Health (iPhone app only) — never while a coach is viewing as
  // this client, so the coach's own phone can't sync into their records.
  useAppleHealthSync("coached", { db: firestore, metrics: "bodyMetrics", weighIns: "weighIns", owner: "clientId", uid: currentUser.id }, !viewingAsClient);

  // Finishes a WHOOP OAuth connect — WHOOP just redirected the whole page
  // back here with ?code=...&state=... after the client signed in on
  // WHOOP's own site (see startWhoopConnect in ConnectedDevicesSheet).
  // The `state` round-trips through sessionStorage so a stray/forged
  // callback URL (anyone could craft one with a fake `code`) is ignored
  // rather than acted on. Runs once on mount — by the time any of this
  // app's own navigation happens, the query string is already gone.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const code = params.get("code");
    const state = params.get("state");
    if (!code || !state) return;
    const expectedState = sessionStorage.getItem("whoopOAuthState");
    const redirectUri = sessionStorage.getItem("whoopRedirectUri");
    sessionStorage.removeItem("whoopOAuthState");
    sessionStorage.removeItem("whoopRedirectUri");
    // Always strip the OAuth params from the URL, even on a mismatch —
    // leaving a `code` sitting in the address bar is a replay risk, and a
    // mismatched state means this isn't a flow worth retrying anyway.
    window.history.replaceState(null, "", window.location.pathname);
    if (state !== expectedState || !redirectUri) return;
    connectWhoop(code, redirectUri)
      .then(() => showToast("WHOOP connected"))
      .catch((err) => showToast(err.message || "Couldn't connect WHOOP — please try again", true));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Tracks only the time actually spent IN the session — the workout
  // screen open and the tab in the foreground — not wall-clock time since
  // the workout was first started. Exiting to another tab, backgrounding
  // the app, or closing it entirely all pause the clock; reopening the
  // session resumes it. Without this, a client who starts a workout,
  // closes the app, and finishes it hours later would rack up hours of
  // "duration" and a wildly inflated calories-burned estimate.
  const sessionActiveMsRef = useRef(persistedSession?.activeMs || 0); // accumulated active ms, not counting the current still-running segment
  // performance.now(), not Date.now() — the moment the current active
  // segment began, or null while paused. Date.now() reads the system wall
  // clock, which can jump (NTP resync, timezone/DST change) without any
  // real time having passed, especially right as a backgrounded app wakes
  // back up — exactly when this is read again, in resumeActiveSegment and
  // the elapsed-ms calculation below. That jump either inflated or
  // corrupted the accumulated duration with no actual bug in the
  // pause/resume logic itself. performance.now() is monotonic: immune to
  // the system clock being adjusted, only ever reflecting real elapsed
  // time — same reasoning as the rest timer's restEndAtRef above.
  const segmentStartRef = useRef(null);
  const [activeMsTick, setActiveMsTick] = useState(0); // bumped on every pause so the persist effect below picks up the fresh total

  function pauseActiveSegment() {
    if (segmentStartRef.current != null) {
      sessionActiveMsRef.current += performance.now() - segmentStartRef.current;
      segmentStartRef.current = null;
      setActiveMsTick((n) => n + 1);
    }
  }
  function resumeActiveSegment() {
    if (segmentStartRef.current == null) segmentStartRef.current = performance.now();
  }

  // The session is only "active" while its screen is open AND the tab is
  // actually in the foreground — resume/pause the clock as either changes.
  useEffect(() => {
    function sync() {
      if (sessionOpen && document.visibilityState === "visible") resumeActiveSegment();
      else pauseActiveSegment();
    }
    sync();
    document.addEventListener("visibilitychange", sync);
    window.addEventListener("blur", sync);
    window.addEventListener("focus", sync);
    return () => {
      document.removeEventListener("visibilitychange", sync);
      window.removeEventListener("blur", sync);
      window.removeEventListener("focus", sync);
    };
  }, [sessionOpen]);

  // Mirror tab + any in-progress workout to localStorage so fully closing
  // and reopening the PWA (not just backgrounding it, where React state
  // survives on its own) lands back on the same tab and, if a workout was
  // underway, right back inside that session instead of at Home.
  useEffect(() => {
    try {
      localStorage.setItem(lastTabKey(currentUser.id), tab);
    } catch {}
  }, [currentUser.id, tab]);

  // Always-current snapshot of everything the active-session write below
  // needs — kept on a ref (updated every render, no effect) so the
  // visibility/pagehide flush below can read the latest values synchronously
  // from inside an event handler without waiting for an effect to re-run.
  const sessionSnapshotRef = useRef(null);
  sessionSnapshotRef.current = { runningSession, activeLog, exerciseNotes, sessionNote, exerciseSwaps, extraExercises, sessionOpen, editingLogId };
  // The day this workout was started (#274): what decides whether a saved
  // session is still current after a reload — never the day it was
  // scheduled for (a catch-up session, or one started from the Program
  // tab, which has no date, was thrown away on every reload).
  const sessionStartedOnRef = useRef(persistedSession ? persistedSession.startedOn || localDateKey() : null);

  function flushActiveSession() {
    try {
      const snap = sessionSnapshotRef.current;
      if (snap.runningSession && (snap.sessionOpen || snap.activeLog)) {
        localStorage.setItem(
          activeSessionKey(currentUser.id),
          JSON.stringify({ ...snap, activeMs: sessionActiveMsRef.current, startedOn: sessionStartedOnRef.current || localDateKey(), savedAt: Date.now() })
        );
      } else {
        localStorage.removeItem(activeSessionKey(currentUser.id));
      }
    } catch {}
  }

  useEffect(() => {
    flushActiveSession();
  }, [currentUser.id, runningSession, activeLog, exerciseNotes, sessionNote, exerciseSwaps, extraExercises, sessionOpen, editingLogId, activeMsTick]);

  // Belt-and-suspenders flush for the exact moment the app is backgrounded —
  // the native iOS wrapper is a bare WKWebView with no app-level state
  // restoration of its own, so a backgrounded session that gets fully
  // killed by iOS (common under memory pressure) relies entirely on
  // whatever's already on disk. The effect above writes on every state
  // change, but there's a real gap between React committing a state update
  // and its effect actually running (effects are deferred, not synchronous
  // with the render) — if the OS suspends the JS context inside that gap,
  // whatever triggered that very last write never lands. visibilitychange
  // (going to "hidden") and pagehide both fire synchronously, before
  // backgrounding completes, giving one last chance to flush the current
  // state immediately rather than trusting the deferred effect to have
  // already run.
  useEffect(() => {
    function onHide() {
      if (document.visibilityState === "hidden") flushActiveSession();
    }
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("pagehide", flushActiveSession);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("pagehide", flushActiveSession);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentUser.id]);

  // An installed PWA is routinely left open (backgrounded, phone locked)
  // across a real calendar-day rollover without ever fully closing — so
  // "today" as far as this component's memoized values are concerned can
  // silently freeze at whatever date it was when last interacted with,
  // showing yesterday's stats even though the device's clock has moved on.
  // Bumping this on every resume forces those date-keyed values to
  // recompute against the actual current date instead of a stale one.
  const [dateTick, setDateTick] = useState(0);
  useEffect(() => {
    function refresh() {
      if (document.visibilityState === "visible") setDateTick((n) => n + 1);
    }
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("focus", refresh);
    return () => {
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener("focus", refresh);
    };
  }, []);

  // Coming back to the app after a while lands Home on today again — a day
  // picked on the date strip otherwise stayed selected indefinitely, and
  // with it the Nutrition card's water/food logging (today-only) stayed
  // hidden.
  useEffect(() => {
    let hiddenAt = null;
    function onVisibility() {
      if (document.visibilityState === "hidden") hiddenAt = Date.now();
      else if (hiddenAt && Date.now() - hiddenAt > 5 * 60 * 1000) setDayOffset(0);
    }
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, []);

  const thread = db.messages[currentUser.id] || EMPTY_LIST;
  const photos = db.progressPhotos[currentUser.id] || [];
  const weighIns = (db.weighIns || {})[currentUser.id] || EMPTY_LIST;
  const bodyMetricsForClient = (db.bodyMetrics || {})[currentUser.id] || EMPTY_LIST;
  const unreadCount = Math.max(0, thread.filter((m) => m.from === "coach").length - seenMessageCount);
  // A real client's `users` listener only ever includes their own doc (see
  // AppContext), so the coach's name/avatar for the chat bubble comes from
  // the public settings/coachProfile mirror instead.
  const coachUser = db.coachProfile?.name ? db.coachProfile : null;
  const checkInResponses = (db.formResponses || {})[currentUser.id] || [];
  const dueCheckInsCount = ((db.formSchedules || {})[currentUser.id] || []).filter(
    (s) => s.active && isCheckInDue(s, checkInResponses)
  ).length;
  // Coach video feedback the client hasn't opened yet (#219).
  const unwatchedFeedback = ((db.videoFeedback || {})[currentUser.id] || EMPTY_LIST).find((f) => !f.viewedAt) || null;
  const [openFeedbackId, setOpenFeedbackId] = useState(null);
  const clearOpenFeedback = React.useCallback(() => setOpenFeedbackId(null), []);
  function watchFeedback(id) {
    setOpenFeedbackId(id);
    setTab("checkins");
  }
  const scheduledWorkoutsForClient = (db.scheduledWorkouts || {})[currentUser.id] || EMPTY_LIST;
  // The client's own data for the weekly review (#240).
  const clientPhasesForReview = (db.clientPhases || {})[currentUser.id] || EMPTY_LIST;
  const scheduledWorkoutsByDate = useMemo(
    () => Object.fromEntries(scheduledWorkoutsForClient.map((w) => [w.date, w])),
    [scheduledWorkoutsForClient]
  );
  // Array form — a day can now hold more than one scheduled workout (e.g.
  // one dragged onto a day that already had its own), so the calendar
  // screen needs every entry for a date, not just one. Home/session
  // resolution above keeps using the single-value map for simplicity.
  const scheduledWorkoutsListByDate = useMemo(() => {
    const map = {};
    scheduledWorkoutsForClient.forEach((w) => {
      if (!map[w.date]) map[w.date] = [];
      map[w.date].push(w);
    });
    return map;
  }, [scheduledWorkoutsForClient]);
  const bodyStatsSchedulesForClient = (db.bodyStatsSchedules || {})[currentUser.id] || [];
  function scheduledToSession(entry) {
    return entry
      ? {
          id: entry.id,
          date: entry.date,
          label: entry.label,
          muscleGroups: entry.muscleGroups || [],
          exercises: entry.exercises,
          instructions: entry.instructions || "",
          ...(entry.wod ? { wod: true } : {}),
        }
      : null;
  }
  // A workout done late (e.g. Sunday's session finished Monday) is logged
  // with today's timestamp, not Sunday's — logWorkout always stamps the
  // actual moment it was completed, which is correct for the log itself.
  // When that log's own day matches what's actually scheduled for this
  // date, show the real completed sets/PRs (Trainerize-style) instead of
  // the plain prescription. But if this date still has its OWN different
  // workout scheduled (the client did a different, overdue day's session
  // instead), leave that scheduled workout showing as-is rather than
  // replacing it with the catch-up session — the client decides whether
  // to remove it (swipe on the calendar), not the app.
  // The completed-log view of one specific log — its OWN label and sets.
  function logToSession(log, scheduled = null) {
    return {
      label: log.dayLabel || "Workout",
      muscleGroups: scheduled?.muscleGroups || [],
      instructions: scheduled?.instructions || "",
      workoutLogId: log.id,
      durationMin: log.durationMin,
      sessionNote: log.sessionNote || "",
      exercises: (log.entries || []).map((e) => ({
        exerciseId: e.exerciseId,
        targetSets: (e.sets || []).length,
        actualSets: e.sets || [],
        note: e.note || "",
      })),
    };
  }
  // A log's scheduledDate (the day it actually fulfills, stamped when the
  // workout was started — see finishWorkout) is the authoritative match
  // when present: it's how an overdue day finished late still flips THAT
  // day to completed instead of only ever showing up under the day it was
  // actually pressed "finish" on. Logs saved before this existed (or any
  // ad hoc workout with nothing scheduled) have no scheduledDate, so they
  // fall back to matching on their own completion date + label.
  function logFulfillsDate(log, dateKey, scheduled) {
    if (log.scheduledDate) return log.scheduledDate === dateKey;
    return localDateKey(log.date) === dateKey && (!scheduled || scheduled.label === log.dayLabel);
  }
  function sessionForDate(dateKey, logs) {
    const scheduled = scheduledWorkoutsByDate[dateKey];
    // With two sessions logged on one day (e.g. Pull Day + Push Day), the
    // first log found isn't necessarily the scheduled day's own — look for
    // the one whose label actually matches before falling back.
    const completedLog = logs.find((l) => !l.cardio && logFulfillsDate(l, dateKey, scheduled));
    if (completedLog) return logToSession(completedLog, scheduled);
    return scheduledToSession(scheduled);
  }
  // "Completed" for a date means a log exists AND it's actually that
  // date's own scheduled workout (or nothing was scheduled) — not just
  // any log landing on that date, so a catch-up completion of a
  // different, overdue day doesn't mark today's own workout done.
  function isDateActuallyCompleted(dateKey, logs) {
    const scheduled = scheduledWorkoutsByDate[dateKey];
    return logs.some((l) => !l.cardio && logFulfillsDate(l, dateKey, scheduled));
  }
  const todayDateKey = localDateKey();
  const exercisesById = useMemo(() => Object.fromEntries(db.exercises.map((e) => [e.id, e])), [db.exercises]);
  const logsForClient = db.workoutLogs[currentUser.id] || EMPTY_LIST;
  const completedToday = isDateActuallyCompleted(todayDateKey, logsForClient);
  const todaySession = completedToday ? sessionForDate(todayDateKey, logsForClient) : scheduledToSession(scheduledWorkoutsByDate[todayDateKey]);
  // The Apple Watch home screen (#307): today's session + this week, only
  // once data has loaded (never a 0 that jumps), never in View as Client.
  const watchHomeJson = useMemo(() => {
    if (!dbReady || viewingAsClient || !watchBridgeAvailable()) return null;
    return JSON.stringify(
      buildWatchHome({
        todayKey: todayDateKey,
        todaySession,
        completedToday,
        scheduledKeys: Object.keys(scheduledWorkoutsByDate),
        isDone: (key) => isDateActuallyCompleted(key, logsForClient),
      })
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dbReady, viewingAsClient, todayDateKey, completedToday, todaySession?.label, todaySession?.exercises, scheduledWorkoutsByDate, logsForClient]);
  useEffect(() => {
    if (watchHomeJson) sendWatchHome(JSON.parse(watchHomeJson));
  }, [watchHomeJson]);
  const nutritionLogsForClient = db.nutritionLogs[currentUser.id] || EMPTY_LIST;
  // #279 Home: the day streak and this week's focus, from the client's own logs.
  // #290: the same streak as Progress's "Current Streak" (sessionStreak).
  const homeStreak = useMemo(
    () => (dbReady ? sessionStreak({ logs: logsForClient, scheduled: scheduledWorkoutsForClient, exercisesById, todayKey: todayDateKey }) : null),
    [dbReady, logsForClient, scheduledWorkoutsForClient, exercisesById, todayDateKey]
  );
  const nutritionByDateKey = useMemo(
    () => Object.fromEntries(nutritionLogsForClient.map((n) => [n.date, n])),
    [nutritionLogsForClient]
  );
  const nutrition = nutritionByDateKey[todayDateKey] || DEFAULT_NUTRITION;
  // The foods this client actually eats, most-logged first (grouped by
  // the food itself, not its amount — see nutritionLog.js), surfaced on the
  // Add Food page for one-tap re-logging.
  const recentFoods = useMemo(() => buildFrequentFoods(nutritionLogsForClient), [nutritionLogsForClient]);
  const targets = useMemo(() => resolveNutritionTargets(currentUser.nutritionTargets), [currentUser.nutritionTargets]);
  const weeklyReviewData = useMemo(
    () => ({
      workoutLogs: logsForClient,
      scheduledWorkouts: scheduledWorkoutsForClient,
      nutritionLogs: nutritionLogsForClient,
      bodyMetrics: bodyMetricsForClient,
      weighIns,
      targets,
      exercisesById,
      phases: clientPhasesForReview,
    }),
    [logsForClient, scheduledWorkoutsForClient, nutritionLogsForClient, bodyMetricsForClient, weighIns, targets, exercisesById, clientPhasesForReview]
  );
  // Each client's own personal "My Meals" list — not shared with other
  // clients, so a meal one client builds doesn't show up in anyone else's.
  const savedMeals = (db.savedMeals || {})[currentUser.id] || [];
  const habits = ((db.habits || {})[currentUser.id] || []).filter((h) => !h.endsAt || h.endsAt >= Date.now());
  const todayKey = todayDateKey;
  const completedHabitIds = ((db.habitLog || {})[currentUser.id] || {})[todayKey] || [];
  const bodyStatsDueToday = bodyStatsSchedulesForClient.some((s) => s.date === todayDateKey) && !weighIns.some((w) => localDateKey(w.date) === todayDateKey);
  const assignedMealPlan = (db.mealPlans[currentUser.id] || [])[0] || null;
  const mealPlan = assignedMealPlan && !isMealPlanEnded(assignedMealPlan) ? assignedMealPlan : null;

  const isToday = dayOffset === 0;
  const selectedDateKey = useMemo(() => {
    const d = new Date();
    d.setDate(d.getDate() + dayOffset);
    return localDateKey(d);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dayOffset, dateTick]);
  const dayHabitCompletedIds = isToday ? completedHabitIds : ((db.habitLog || {})[currentUser.id] || {})[selectedDateKey] || [];
  const completedOnDate = isDateActuallyCompleted(selectedDateKey, logsForClient);
  const daySession = completedOnDate ? sessionForDate(selectedDateKey, logsForClient) : scheduledToSession(scheduledWorkoutsByDate[selectedDateKey]);
  const dayNutrition = isToday ? nutrition : nutritionByDateKey[selectedDateKey] || null;
  const cardioLogsForSelectedDate = useMemo(
    () => logsForClient.filter((l) => l.cardio && localDateKey(l.date) === selectedDateKey),
    [logsForClient, selectedDateKey]
  );

  const notificationItems = useMemo(() => {
    const items = [];
    if (unreadCount > 0) {
      items.push({
        icon: MessageCircle,
        title: `${unreadCount} new message${unreadCount === 1 ? "" : "s"}`,
        subtitle: "From your coach",
        onClick: () => {
          setNotifOpen(false);
          openMessages();
        },
      });
    }
    if (todaySession && !completedOnDate) {
      items.push({
        icon: Dumbbell,
        title: "Workout scheduled today",
        subtitle: todaySession.label,
        onClick: () => {
          setNotifOpen(false);
          setTab("workouts");
        },
      });
    }
    if (unwatchedFeedback) {
      items.push({
        icon: Video,
        title: "Your weekly feedback is ready",
        subtitle: "A video from your coach",
        onClick: () => {
          setNotifOpen(false);
          watchFeedback(unwatchedFeedback.id);
        },
      });
    }
    if (dueCheckInsCount > 0) {
      items.push({
        icon: CalendarCheck,
        title: `${dueCheckInsCount} check-in${dueCheckInsCount === 1 ? "" : "s"} due`,
        subtitle: "Fill them out for your coach",
        onClick: () => {
          setNotifOpen(false);
          setTab("checkins");
        },
      });
    }
    if (bodyStatsDueToday) {
      items.push({
        icon: Scale,
        title: "Body stats check-in due today",
        subtitle: "Log your weight to keep your graph current",
        onClick: () => {
          setNotifOpen(false);
          setTab("progress");
          setAutoOpenWeighIn((n) => n + 1);
        },
      });
    }
    // Fires whenever the coach saves a newer meal guide than the one this
    // client last acknowledged — mealPlanSeenAt is a real Firestore field
    // (not session-local state) so it survives a full close/reopen and
    // stays correct across devices, unlike the message-unread count above.
    if (mealPlan?.updatedAt && mealPlan.updatedAt > (currentUser.mealPlanSeenAt || 0)) {
      items.push({
        icon: Utensils,
        title: "Your meal guide was updated",
        subtitle: "Your coach has refreshed your meal plan",
        onClick: () => {
          setNotifOpen(false);
          updateUser(currentUser.id, { mealPlanSeenAt: mealPlan.updatedAt });
          setTab("nutrition");
        },
      });
    }
    return items;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [unreadCount, thread, todaySession, completedOnDate, dueCheckInsCount, bodyStatsDueToday, mealPlan, currentUser.id, currentUser.mealPlanSeenAt, unwatchedFeedback]);

  // A save failure used to show as the exact same fleeting green-check
  // toast as a success — easy to miss mid-workout, and worse, easy to
  // misread as confirmation that something DID save when it didn't. A
  // client reported exactly this: food they'd entered sometimes wasn't
  // actually recorded, with no obvious sign anything had gone wrong.
  // isError renders red with a distinct icon (Toast component) and stays
  // up noticeably longer than a routine success confirmation — and since
  // this is the same showToast every nested sheet/component already
  // receives (as a prop or closure), no new prop needs threading through
  // the app to reach it from an error's catch block.
  function showToast(message, isError = false) {
    setToast({ show: true, message, tone: isError ? "error" : "success" });
    setTimeout(() => setToast({ show: false, message: "" }), isError ? 4500 : 1800);
  }

  // Saves return as soon as they're on the phone (localFirst, #126); if the
  // server later refuses one, say so instead of letting it vanish quietly.
  useEffect(
    () =>
      onLocalWriteFailed((err, label) => {
        const what = label === "nutrition" ? "your food log" : label === "workout" ? "your workout" : "that change";
        showToast(`Couldn't sync ${what} — ${err?.message || "please try again"}`, true);
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );

  function startWorkout(session = todaySession) {
    // #276: a workout in progress is NEVER replaced or wiped by a Start /
    // Resume tap anywhere (Home's card handed in a fresh copy of the day's
    // session, so `session !== todaySession` cleared every logged set).
    // Only Complete or Discard ends it; any start reopens it.
    if (reopenWorkoutInProgress(session)) return;
    if (!session) return;
    // Starting a different day's workout than whatever's currently tracked
    // (e.g. picking Friday's plan from the calendar while today's session
    // is still sitting half-logged) must not inherit those leftover sets —
    // they're keyed by exerciseId, and the two days can easily share
    // exercises, so stale numbers would silently show up as already logged.
    if (session !== todaySession) setActiveLog(null);
    setEditingLogId(null);
    sessionStartedOnRef.current = localDateKey();
    setRunningSession(session);
    setPreStartOpen(true);
  }

  // #276: the open workout (any day's, started from anywhere) wins over
  // every Start / Resume / Continue: it's reopened as it is.
  function reopenWorkoutInProgress(session) {
    // #301: in progress = at least one set entered. One opened and left
    // with nothing in it was never started; a new Start replaces it.
    if (!runningSession || !hasEnteredSet(activeLog)) return false;
    setPreStartOpen(false);
    setSessionOpen(true);
    if (session?.label && session.label !== runningSession.label) showToast(`Finish or discard ${runningSession.label || "your workout"} first`);
    return true;
  }

  // Re-opens a workout that's already been logged today (most often an
  // accidental tap on Save mid-session) so the client can keep adding sets
  // or fix numbers instead of being locked out for the rest of the day.
  // Rebuilds the full prescription (target sets/reps/rest) from today's
  // original scheduled entry — the completed-log view only carries what was
  // actually done, not the plan — and pre-fills activeLog with whatever was
  // already logged so nothing already entered is lost. finishWorkout() sees
  // editingLogId set and updates this same log instead of creating a new one.
  function continueCompletedWorkout(session, dateKey = todayDateKey) {
    if (reopenWorkoutInProgress(session)) return; // #276
    if (!session?.workoutLogId) return;
    // scheduledWorkoutsByDate only ever keeps ONE entry per date (last one
    // wins), so on a day with more than one scheduled workout it can easily
    // resolve to a DIFFERENT workout than the one actually being continued —
    // silently building a prescription with the wrong (or missing) exercises.
    // Search every entry scheduled that day and only trust one whose label
    // actually matches what was completed.
    const thatDaysScheduled = scheduledWorkoutsListByDate[dateKey] || [];
    const scheduled = thatDaysScheduled.find((w) => w.label === session.label);
    const prescription = scheduled ? scheduledToSession(scheduled) : session;
    setActiveLog(Object.fromEntries(session.exercises.map((e) => [e.exerciseId, e.actualSets || []])));
    setExerciseNotes(Object.fromEntries(session.exercises.filter((e) => e.note).map((e) => [e.exerciseId, e.note])));
    setSessionNote(session.sessionNote || "");
    setExerciseSwaps({});
    setExtraExercises([]);
    setEditingLogId(session.workoutLogId);
    sessionActiveMsRef.current = 0;
    sessionStartedOnRef.current = localDateKey();
    setRunningSession(prescription);
    setSessionOpen(true);
  }

  // A coach can jump straight into logging or editing a specific day's
  // session for this client from their own calendar — see
  // DayDetailSheet's "Log/Edit Session" button, which calls
  // startViewAsClient(clientId, date) and lets RequireRole's own role-based
  // redirect bring them here. That just stashes the date; this consumes it
  // the moment this client's app is actually on screen, so the coach lands
  // straight in the workout instead of landing on Home and having to find
  // that same day again themselves.
  useEffect(() => {
    if (!pendingCoachDate) return;
    // Either a bare date (older call sites) or { date, logId, label } —
    // the exact workout the coach tapped on their calendar.
    const target = typeof pendingCoachDate === "string" ? { date: pendingCoachDate } : pendingCoachDate;
    const dateKey = target.date;
    clearPendingCoachDate();
    // "Edit" on a specific completed session: re-open THAT log, under its
    // own name — never whatever else happens to be scheduled that day.
    if (target.logId) {
      const log = logsForClient.find((l) => l.id === target.logId);
      if (log && !log.cardio) {
        const scheduled = (scheduledWorkoutsListByDate[dateKey] || []).find((w) => w.label === log.dayLabel) || null;
        continueCompletedWorkout(logToSession(log, scheduled), dateKey);
        return;
      }
    }
    // "Log" on a specific scheduled workout: start exactly that one.
    if (target.label) {
      const scheduled = (scheduledWorkoutsListByDate[dateKey] || []).find((w) => w.label === target.label);
      if (scheduled) {
        startWorkout(scheduledToSession(scheduled));
        return;
      }
    }
    const session = sessionForDate(dateKey, logsForClient);
    if (!session) {
      setTab("calendar");
      return;
    }
    if (isDateActuallyCompleted(dateKey, logsForClient)) {
      continueCompletedWorkout(session, dateKey);
    } else {
      startWorkout(session);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingCoachDate]);

  // Self-heals a runningSession that's shaped like a completed log (only
  // whatever exercises had sets logged, e.g. 2 of a 7-exercise day) instead
  // of the full prescription — a leftover shape from before
  // continueCompletedWorkout existed. Without this, that stale localStorage
  // snapshot keeps coming back looking "stuck" with most of the workout
  // missing every time the app is reopened, no matter what's deployed,
  // until Discard is used. This rebuilds the full exercise list and carries
  // over whatever was already logged, so leaving and returning to a session
  // keeps all the data intact instead of requiring a manual reset.
  useEffect(() => {
    if (!runningSession?.workoutLogId || editingLogId === runningSession.workoutLogId) return;
    const log = logsForClient.find((l) => l.id === runningSession.workoutLogId);
    const dateKey = log ? localDateKey(log.date) : todayDateKey;
    const scheduled = (scheduledWorkoutsListByDate[dateKey] || []).find((w) => w.label === runningSession.label);
    if (!scheduled) return;
    setActiveLog((prev) => ({
      ...Object.fromEntries(runningSession.exercises.map((e) => [e.exerciseId, e.actualSets || []])),
      ...(prev || {}),
    }));
    setExerciseNotes((prev) => ({
      ...Object.fromEntries(runningSession.exercises.filter((e) => e.note).map((e) => [e.exerciseId, e.note])),
      ...(prev || {}),
    }));
    setEditingLogId(runningSession.workoutLogId);
    setRunningSession(scheduledToSession(scheduled));
  }, [runningSession, editingLogId, logsForClient, scheduledWorkoutsListByDate, todayDateKey]);

  function beginSession() {
    setActiveLog((prev) => {
      if (!prev) sessionActiveMsRef.current = 0;
      return prev || {};
    });
    setSessionOpen(true);
    const session = runningSession || todaySession;
    updateLiveSession(currentUser.id, { label: session?.label || "Workout", startedAt: Date.now(), activeLog: {} });
  }

  async function finishWorkout() {
    const session = runningSession || todaySession;
    if (!session || finishingWorkout) return;
    pauseActiveSegment(); // stop the clock the instant Finish is hit, before reading the total
    const elapsedMs = sessionActiveMsRef.current;
    const durationMin = Math.floor(elapsedMs / 60000);
    const durationSec = Math.floor((elapsedMs % 60000) / 1000);
    const raw = activeLog || {};
    const cleanedLog = {};
    Object.entries(raw).forEach(([exerciseId, sets]) => {
      // Only reps are required to count a set as logged — weight is
      // legitimately blank for a bodyweight exercise (push-ups, planks,
      // unweighted pull-ups) or a reps-only target. Requiring both used to
      // silently drop the entire exercise from the saved log the moment
      // weight was left empty, even though the workout-completed event
      // still fired — the exercise just vanished from the client's own log
      // while the coach's activity feed still showed the session as done.
      const cleaned = (sets || [])
        .filter((s) => s.reps !== "" && s.reps != null && !isNaN(Number(s.reps)))
        .map((s, i) => ({
          setNumber: i + 1,
          weight: s.weight !== "" && s.weight != null && !isNaN(Number(s.weight)) ? Number(s.weight) : 0,
          reps: Number(s.reps),
          completed: true,
          isPR: !!s.isPR,
        }));
      if (cleaned.length) cleanedLog[exerciseId] = cleaned;
    });
    const swapByToId = Object.fromEntries(
      Object.entries(exerciseSwaps).map(([fromId, s]) => [s.toExerciseId, { swappedFrom: fromId, swappedFromName: s.fromName, swapReason: s.reason }])
    );
    // exerciseNotes seeds itself from the client's Firestore draft notes on
    // every fresh app load (so an in-progress note survives a refresh) —
    // without restricting to exercises actually in THIS session, a note
    // left on an exercise from a completely different, unrelated workout
    // (never cleared because nothing used to clear it — see
    // clearExerciseNotes below) would resurface as a bogus "no sets
    // logged" entry in today's log.
    const sessionExerciseIds = new Set([
      ...(session.exercises || []).map((e) => e.exerciseId),
      ...Object.values(exerciseSwaps).map((s) => s.toExerciseId),
      ...extraExercises.map((e) => e.exerciseId),
    ]);
    // An exercise only ends up in cleanedLog if it has at least one
    // completed set — but a client can leave a note (e.g. "skipped, knee
    // felt off") on an exercise they never logged sets for at all. Build
    // the saved entries from the union of both, so a note-only exercise
    // still gets an entry (with an empty sets array) instead of the note
    // silently vanishing because nothing else referenced that exercise.
    const notedExerciseIds = Object.keys(exerciseNotes).filter(
      (id) => (exerciseNotes[id] || "").trim() && sessionExerciseIds.has(id)
    );
    const allExerciseIds = new Set([...Object.keys(cleanedLog), ...notedExerciseIds]);
    const entries = Array.from(allExerciseIds).map((exerciseId) => ({
      exerciseId,
      sets: cleanedLog[exerciseId] || [],
      note: exerciseNotes[exerciseId] || "",
      ...(swapByToId[exerciseId] || {}),
    }));

    setFinishingWorkout(true);
    let saveStatus;
    try {
      if (editingLogId) {
        // Re-opened an already-completed workout to fix a stat — the
        // original duration (the real time actually spent training) still
        // stands, so it's left untouched here rather than overwritten with
        // however long this quick edit took.
        saveStatus = await updateWorkoutLogEntries(editingLogId, entries, { sessionNote: sessionNote.trim() }, { localFirst: true });
      } else {
        // session.date (present for anything started from a specific
        // scheduled day — today's own, or an overdue day picked up late from
        // the calendar) ties this log to the day it actually fulfills, so
        // finishing an overdue workout today still flips THAT day to
        // completed rather than only ever showing up under today's date.
        saveStatus = await logWorkout(currentUser.id, {
          dayLabel: session.label,
          entries,
          durationMin,
          sessionNote: sessionNote.trim(),
          ...(session.date ? { scheduledDate: session.date } : {}),
        });
      }
    } catch (err) {
      // The write failed (offline, denied, etc) — leave the session, its
      // sets and the elapsed clock exactly as they were so nothing logged
      // is lost; the client can just hit Finish again once reconnected,
      // instead of the whole workout silently vanishing.
      setFinishingWorkout(false);
      showToast(err.message || "Couldn't save your workout — check your connection and try again", true);
      return;
    }

    sessionActiveMsRef.current = 0;
    clearExerciseNotes(currentUser.id, Array.from(allExerciseIds));
    clearSessionNote(currentUser.id);
    setSummaryData({ daySession: session, activeLog: cleanedLog, durationMin, durationSec });
    watchEndReasonRef.current = "finished";
    setActiveLog(null);
    setExerciseNotes({});
    setSessionNote("");
    setExerciseSwaps({});
    setExtraExercises([]);
    setEditingLogId(null);
    setSessionOpen(false);
    setSummaryOpen(true);
    setRunningSession(null);
    clearLiveSession(currentUser.id);
    setFinishingWorkout(false);
    if (saveStatus === "queued") showToast("No signal — your workout is saved on your phone and will send when you're back online.");
  }

  // Lets a client (or a coach who finds a client stuck on this) clear an
  // in-progress session without finishing it — no sets are saved anywhere.
  // Exiting the live session screen (its X/Cancel) never did this; it only
  // closed the screen, leaving activeLog/runningSession (and the
  // persisted localStorage snapshot built from them) exactly as they
  // were, so the home card could get stuck on "RESUME WORKOUT" with a
  // stray set count with no way to clear it short of logging out.
  function discardActiveSession() {
    clearExerciseNotes(currentUser.id, Object.keys(exerciseNotes));
    clearSessionNote(currentUser.id);
    watchEndReasonRef.current = "discarded";
    setActiveLog(null);
    setExerciseNotes({});
    setSessionNote("");
    setExerciseSwaps({});
    setExtraExercises([]);
    setEditingLogId(null);
    setSessionOpen(false);
    setRunningSession(null);
    clearLiveSession(currentUser.id);
    showToast("Workout progress discarded");
  }

  function openPreview(session, canStart, isTodayLog = false) {
    if (!session) return;
    setPreviewSession(session);
    setPreviewCanStart(canStart);
    setPreviewIsTodayLog(isTodayLog);
  }

  // A fresh id for every logged entry. It used to be bucketed to the
  // minute (food + meal + day + minute) so a retried save reconciled to
  // one entry — but that also silently dropped a deliberate second add of
  // the same food to the same meal within that minute while still saying
  // "added". Retries are covered without it: each tap/sheet carries its
  // own id through its own retries (FoodQuantitySheet's logIdRef,
  // Fuel IQ's suggestion key), the add buttons ignore a second tap while
  // a save is running, and an offline save now resolves straight away
  // ("saved on your phone") instead of leaving the client to tap again.
  function newEntryId(food) {
    return `${food?.baseFoodId || food?.id || "food"}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
  }

  // One entry's macros (and any micronutrients it carries) added to, or
  // taken off (sign -1), a day's running totals — never below zero, the
  // same clamping removeFood has always applied.
  function applyEntryTotals(day, entry, sign) {
    const micros = {};
    MICRO_FIELDS.forEach((key) => {
      micros[key] = Math.max(0, round1((day[key] || 0) + sign * (Number(entry[key]) || 0)));
    });
    return {
      calories: Math.max(0, Math.round((day.calories || 0) + sign * (Number(entry.cals) || 0))),
      protein: Math.max(0, round1((day.protein || 0) + sign * (Number(entry.protein) || 0))),
      carbs: Math.max(0, round1((day.carbs || 0) + sign * (Number(entry.carbs) || 0))),
      fat: Math.max(0, round1((day.fat || 0) + sign * (Number(entry.fat) || 0))),
      ...micros,
    };
  }

  function savedToast(result, text) {
    showToast(result === QUEUED ? `${text} — saved on your phone, it'll sync when you're back online` : text);
  }

  // Logs several foods into one meal in a single save (copying a previous
  // meal, or a saved meal's foods) — one write, so a copied breakfast
  // can't half-land. `logIds` lets a caller reuse its own ids so a retry
  // of the same action reconciles instead of adding twice.
  function addFoods(meal, foods, dateKey = todayDateKey, { logIds, toast } = {}) {
    const entries = foods.map((food, i) => ({ ...food, id: logIds?.[i] || newEntryId(food) }));
    return setNutritionForDate(currentUser.id, dateKey, (n) => {
      let day = n || DEFAULT_NUTRITION;
      // base.meals[meal] can be missing on an older doc saved before this
      // category existed (e.g. Pre-workout/Post-workout added later).
      const existing = day.meals?.[meal] || [];
      // Reconcile by id instead of blindly appending: an entry already
      // saved (the same logical add reaching here a second time) is
      // already reflected in the day's totals — never count it twice.
      const fresh = entries.filter((e) => !existing.some((f) => f.id === e.id));
      if (fresh.length === 0) return day;
      fresh.forEach((e) => {
        day = { ...day, ...applyEntryTotals(day, e, 1) };
      });
      return { ...day, meals: { ...day.meals, [meal]: [...existing, ...fresh] } };
    })
      .then((result) => {
        savedToast(result, toast || (entries.length === 1 ? `${entries[0].name} added to ${meal}` : `${entries.length} foods added to ${meal}`));
        return result;
      })
      .catch((err) => {
        showToast(err.message || "Couldn't save — check your connection and try again", true);
        // Re-thrown so a caller that waits on this (the food page's Log
        // button, a row's + button) can tell the save failed and let the
        // client retry instead of assuming it worked; fire-and-forget
        // callers swallow it themselves.
        throw err;
      });
  }

  function addFood(meal, food, dateKey = todayDateKey, logId) {
    return addFoods(meal, [food], dateKey, { logIds: logId ? [logId] : undefined });
  }

  // Changes a logged entry in place — a new amount, and/or moved to a
  // different meal — instead of deleting it and logging it again. Keeps
  // the entry's id, so a retried save just re-applies the same change.
  function updateFood(fromMeal, entryId, toMeal, food, dateKey = todayDateKey) {
    return setNutritionForDate(currentUser.id, dateKey, (n) => {
      const base = n || DEFAULT_NUTRITION;
      const items = base.meals?.[fromMeal] || [];
      const old = items.find((f) => f.id === entryId);
      if (!old) throw new Error("That entry is no longer in your log");
      const entry = { ...food, id: entryId };
      let day = { ...base, ...applyEntryTotals(base, old, -1) };
      day = { ...day, ...applyEntryTotals(day, entry, 1) };
      const meals = { ...base.meals };
      if (toMeal === fromMeal) {
        meals[fromMeal] = items.map((f) => (f.id === entryId ? entry : f));
      } else {
        meals[fromMeal] = items.filter((f) => f.id !== entryId);
        meals[toMeal] = [...(meals[toMeal] || []), entry];
      }
      return { ...day, meals };
    })
      .then((result) => {
        savedToast(result, toMeal === fromMeal ? "Entry updated" : `Moved to ${toMeal}`);
        return result;
      })
      .catch((err) => {
        showToast(err.message || "Couldn't save — check your connection and try again", true);
        throw err;
      });
  }

  function removeFood(meal, entryId, dateKey = todayDateKey) {
    // Returned (not fire-and-forget) so a caller that renders an optimistic
    // "it's gone" state before the write confirms — SwipeableRow swiping a
    // row off-screen immediately, well before this Firestore transaction
    // actually settles — can tell whether it genuinely succeeded and undo
    // its own animation if not. Without this, a failed delete (network
    // blip, contention) left the row permanently swiped away with nothing
    // to put it back: the entry was still in the data, but visually gone,
    // which is exactly the "swiped it, froze, still shows doubled up"
    // production report this fixes.
    return setNutritionForDate(currentUser.id, dateKey, (n) => {
      const base = n || DEFAULT_NUTRITION;
      const items = base.meals[meal] || [];
      const entry = items.find((f) => f.id === entryId);
      if (!entry) return base;
      const micros = {};
      MICRO_FIELDS.forEach((key) => {
        micros[key] = Math.max(0, round1((base[key] || 0) - (Number(entry[key]) || 0)));
      });
      return {
        ...base,
        calories: Math.max(0, Math.round(base.calories - entry.cals)),
        protein: Math.max(0, round1(base.protein - entry.protein)),
        carbs: Math.max(0, round1(base.carbs - entry.carbs)),
        fat: Math.max(0, round1(base.fat - entry.fat)),
        ...micros,
        meals: { ...base.meals, [meal]: items.filter((f) => f.id !== entryId) },
      };
    })
      .then(() => showToast("Entry removed"))
      .catch((err) => {
        showToast(err.message || "Couldn't remove — check your connection and try again", true);
        throw err;
      });
  }

  function addWater(liters, dateKey = todayDateKey) {
    setNutritionForDate(currentUser.id, dateKey, (n) => {
      const base = n || DEFAULT_NUTRITION;
      // An older nutritionLogs doc saved before `water` was tracked (or
      // any doc missing the field for another reason) has `base.water ===
      // undefined` — unguarded, `undefined + liters` is NaN, silently
      // corrupting that day's total (and every later add, since NaN + x is
      // always NaN) rather than just treating the missing field as 0, the
      // same guard addFood/removeFood already apply to every other field.
      // Never below 0 — the remove (−250ml) button can't take a day negative.
      return { ...base, water: Math.max(0, Math.round(((base.water || 0) + liters) * 100) / 100) };
    })
      .then(() => showToast(liters >= 0 ? `+${Math.round(liters * 1000)}ml logged` : `${Math.round(-liters * 1000)}ml removed`))
      .catch((err) => showToast(err.message || "Couldn't save — check your connection and try again", true));
  }

  async function doLogout() {
    // If a coach is browsing as this client, "log out" here must only end
    // the impersonation — actually signing out would kill their own real
    // session too.
    if (viewingAsClient) {
      stopViewAsClient();
      navigate("/coach");
      return;
    }
    // This device's push token is tied to whichever account enabled it —
    // left registered, the NEXT client who signs in on this same device
    // would keep this one's push notifications arriving here too (wrong
    // person's messages/check-in reviews), since nothing else ever clears
    // it. Best-effort: logout must still proceed even if this fails.
    const myPushToken = localStorage.getItem(`pushToken_${currentUser.id}`);
    if (myPushToken) {
      try {
        await disablePush(currentUser.id, myPushToken);
      } catch {
        // ignore — logging out matters more than this cleanup succeeding
      }
      localStorage.removeItem(`pushToken_${currentUser.id}`);
    }
    // Navigating before Firebase has actually finished signing out left
    // `currentUser` briefly stale on the screen underneath — LoginScreen's
    // own "already signed in, bounce to /app" redirect could then fire
    // against that stale value, or a same-moment service worker update
    // reload could catch the auth state mid-clear, landing on a blank
    // screen instead of the sign-in screen. Awaiting it first guarantees
    // the session is actually gone before anything navigates.
    await logout();
    navigate("/login", { replace: true });
  }

  function openMessages() {
    const count = thread.filter((m) => m.from === "coach").length;
    setSeenMessageCount(count);
    // Best-effort — same pattern as mealPlanSeenAt just below: if this
    // write fails, the badge is just wrong again until the next open,
    // never worth blocking on or surfacing an error for.
    updateUser(currentUser.id, { messagesSeenCount: count }).catch(() => {});
    setMessagesOpen(true);
  }

  // Drag a scheduled workout or body stats check-in from one day to
  // another on the client's own calendar — available to the client
  // themselves and to the coach browsing as them (see `canEdit` on
  // ClientCalendarScreen). Dropping a workout onto a day that already has one
  // (or more) never removes/overwrites what's already there — both just
  // coexist on that day afterward. Removing anything is only ever done by
  // explicit swipe-delete, never as a side effect of a drag.
  function moveScheduledItem(type, fromDate, toDate, workoutId) {
    if (fromDate === toDate) return;
    if (type === "bodystats") {
      if (!bodyStatsSchedulesForClient.some((s) => s.date === fromDate)) return;
      scheduleBodyStatsCheckin(currentUser.id, { startDate: toDate, weeks: 1 });
      unscheduleBodyStatsCheckin(currentUser.id, fromDate);
      showToast("Check-in rescheduled");
      return;
    }
    if (!workoutId) return;
    moveScheduledWorkout(currentUser.id, workoutId, toDate)
      .then(() => showToast("Workout rescheduled"))
      .catch((err) => showToast(err.message || "Couldn't move that workout", true));
  }

  return (
    <ClientThemeContext.Provider value={dark}>
    <CalorieViewContext.Provider value={calorieViewValue}>
    <CardSurfaceContext.Provider value={dark ? CLIENT_GLASS_DARK : CLIENT_GLASS_LIGHT}>
    <ClientChromeContext.Provider value={{ notifCount: notificationItems.length, onOpenNotifications: () => setNotifOpen(true), onOpenProfile: () => setTab("profile") }}>
    {/* #279: the owner's mock-up page — soft grey with a light streak (light), near-black (dark). */}
    <div className="w-full h-full min-h-screen font-sans flex justify-center" style={{ backgroundColor: clientLook(dark).page, backgroundImage: clientLook(dark).pageImage, backgroundAttachment: "fixed" }} data-testid="client-page">
      <div className="w-full max-w-md relative">
        {viewingAsClient && (
          <div className="sticky top-0 z-[70] bg-blue-600 text-white flex items-center justify-between gap-2 px-4 py-2 pt-safe">
            <span className="text-xs font-semibold truncate">Viewing as {currentUser.name}</span>
            <button
              onClick={() => {
                stopViewAsClient();
                navigate("/coach");
              }}
              className="flex items-center gap-1 bg-white/15 hover:bg-white/25 text-white text-xs font-bold px-2.5 py-1 rounded-lg shrink-0"
            >
              <ChevronLeft size={12} /> Exit
            </button>
          </div>
        )}
        {/* Every tab (including Check-ins) now renders its own logo +
            divider + page-name TabHeader, so no shared bar is mounted
            above the tab switch any more. */}
        {currentUser.accessPaused && !viewingAsClient ? (
          <AccessPausedScreen onMessageCoach={openMessages} onLogout={doLogout} />
        ) : (
        <>
        <TabFade tabKey={tab}>
        {tab === "home" && (
          <HomeScreen
            user={currentUser}
            onDeleteCardio={(log) =>
              localFirst(deleteWorkoutLog(log.id), { label: "workout" })
                .then(() => showToast(`${log.cardio?.activityLabel || "Cardio session"} removed`))
                .catch((err) => {
                  showToast(err.message || "Couldn't remove — check your connection and try again", true);
                  throw err;
                })
            }
            onUpdateCardio={(log, cardio) =>
              updateWorkoutLogEntries(log.id, log.entries || [], { cardio, dayLabel: `${cardio.activityLabel} (Cardio)` }, { localFirst: true })
                .then(() => showToast(`${cardio.activityLabel} updated`))
                .catch((err) => showToast(err.message || "Couldn't save your changes — check your connection and try again", true))
            }
            todaySession={todaySession}
            activeLog={activeLog}
            onStartWorkout={() => startWorkout(daySession)}
            workoutInProgress={!!(runningSession && hasEnteredSet(activeLog))}
            runningSession={runningSession}
            onDiscardWorkout={discardActiveSession}
            onViewWorkout={() => openPreview(daySession, !completedOnDate, isToday && completedOnDate)}
            dayNutrition={dayNutrition}
            targets={targets}
            onLogFood={() => setTab("nutrition")}
            onLogWater={(liters = 0.25) => addWater(liters)}
            showToast={showToast}
            habits={habits}
            completedHabitIds={completedHabitIds}
            onToggleHabit={(habitId) =>
              toggleHabitToday(currentUser.id, habitId).catch((err) => showToast?.(err.message || "Couldn't save — check your connection", true))
            }
            onAvatarClick={() => setTab("profile")}
            dayOffset={dayOffset}
            onSelectDay={setDayOffset}
            daySession={daySession}
            isToday={isToday}
            completedOnDate={completedOnDate}
            dayHabitCompletedIds={dayHabitCompletedIds}
            exercisesById={exercisesById}
            bodyStatsDueToday={bodyStatsDueToday}
            onLogWeight={() => {
              setTab("progress");
              setAutoOpenWeighIn((n) => n + 1);
            }}
            notifCount={notificationItems.length}
            onOpenNotifications={() => setNotifOpen(true)}
            challenges={db.challenges || []}
            userId={currentUser.id}
            cardioLogs={cardioLogsForSelectedDate}
            onLogCardio={(cardio) => {
              // #218: logged on the day shown, at midday (as backdated weigh-ins);
              // #284: a future day shown logs it now — never a log in the future.
              const [y, m, d] = selectedDateKey.split("-").map(Number);
              logWorkout(currentUser.id, { dayLabel: `${cardio.activityLabel} (Cardio)`, entries: [], cardio, date: selectedDateKey > todayDateKey ? Date.now() : new Date(y, m - 1, d, 12, 0, 0).getTime() })
                .then(() => showToast(`${cardio.activityLabel} logged`))
                .catch((err) => showToast(err.message || "Couldn't save — check your connection and try again", true));
            }}
            dbReady={dbReady}
            groups={db.groups || []}
            onOpenGroup={setOpenGroupId}
            feedbackReady={unwatchedFeedback}
            onWatchFeedback={() => unwatchedFeedback && watchFeedback(unwatchedFeedback.id)}
            weekDot={(key) => (isDateActuallyCompleted(key, logsForClient) ? "done" : scheduledWorkoutsByDate[key] ? "planned" : null)}
            streak={homeStreak}
            focus={dbReady ? weekFocus({
              nutritionLogs: nutritionLogsForClient,
              proteinTarget: currentUser.nutritionTargets?.calories ? targets.protein : 0,
              scheduledKeys: Object.keys(scheduledWorkoutsByDate),
              doneKeys: new Set(Object.keys(scheduledWorkoutsByDate).filter((k) => isDateActuallyCompleted(k, logsForClient))),
              todayKey: todayDateKey,
            }) : null}
            onOpenTab={setTab}
            // #291 (owner): Log Nutrition opens the main Nutrition tab, not Add Food.
            onLogNutrition={() => setTab("nutrition")}
            phaseLabel={(() => {
              const ph = getCurrentPhase(clientPhasesForReview, localDateKey(new Date()));
              if (!ph) return "";
              const wk = ph.startDate ? Math.floor((Date.now() - new Date(`${ph.startDate}T00:00:00`).getTime()) / (7 * 86400000)) + 1 : null;
              return wk && wk > 0 ? `${ph.name} · Week ${wk}` : ph.name;
            })()}
            reviewData={weeklyReviewData}
            onCheckIn={() => setTab("checkins")}
          />
        )}
        {tab === "workouts" && (
          <WorkoutsScreen
            todaySession={todaySession}
            todayScheduledEntry={scheduledWorkoutsByDate[todayDateKey] || null}
            scheduledWorkoutsByDate={scheduledWorkoutsByDate}
            activeLog={activeLog}
            completedOnDate={completedToday && !(runningSession && hasEnteredSet(activeLog))}
            runningSession={runningSession && hasEnteredSet(activeLog) ? runningSession : null}
            onStart={() => startWorkout()}
            onDiscardWorkout={discardActiveSession}
            onViewWorkout={() => openPreview(todaySession, !completedToday, completedToday)}
            onPreviewWorkout={(day) => openPreview(day, true)}
            logsForClient={logsForClient}
            exercisesById={exercisesById}
            onLogCardio={(cardio) => {
              logWorkout(currentUser.id, { dayLabel: `${cardio.activityLabel} (Cardio)`, entries: [], cardio })
                .then(() => showToast(`${cardio.activityLabel} logged`))
                .catch((err) => showToast(err.message || "Couldn't save — check your connection and try again", true));
            }}
            dbReady={dbReady}
            showToast={showToast}
          />
        )}
        {tab === "nutrition" && (
          <NutritionScreen
            nutritionByDateKey={nutritionByDateKey}
            targets={targets}
            onAddFood={addFood}
            onAddFoods={addFoods}
            onUpdateFood={updateFood}
            onRemoveFood={removeFood}
            onAddWater={addWater}
            savedMeals={savedMeals}
            onCreateSavedMeal={(meal) => createSavedMeal(currentUser.id, meal)}
            onUpdateSavedMeal={(mealId, meal) => updateSavedMeal(currentUser.id, mealId, meal)}
            onDeleteSavedMeal={(mealId) => deleteSavedMeal(currentUser.id, mealId)}
            recentFoods={recentFoods}
            showToast={showToast}
          />
        )}
        {tab === "checkins" && <CheckInsScreen userId={currentUser.id} showToast={showToast} openFeedbackId={openFeedbackId} onFeedbackOpened={clearOpenFeedback} />}
        {/* The new weekly review opens by itself once, Sunday 6pm to Tuesday
            (#240): the push's tap only opens the app. Never for a coach in
            View as Client, and only once their data has loaded. */}
        {dbReady && !viewingAsClient && reviewWindowOpen() && (
          <React.Suspense fallback={null}>
            <WeeklyReviewsSection uid={currentUser.id} data={weeklyReviewData} dark={dark} autoOpen hideList checkInDue={dueCheckInsCount > 0} onCheckIn={() => setTab("checkins")} />
          </React.Suspense>
        )}
        {tab === "calendar" && (
          <ClientCalendarScreen
            scheduledWorkoutsListByDate={scheduledWorkoutsListByDate}
            logsForClient={logsForClient}
            habits={habits}
            habitLogForClient={(db.habitLog || {})[currentUser.id] || {}}
            bodyStatsSchedules={bodyStatsSchedulesForClient}
            weighIns={weighIns}
            formSchedules={(db.formSchedules || {})[currentUser.id] || []}
            forms={db.forms || []}
            onPreviewWorkout={(day) => openPreview(day, true)}
            canEdit={true}
            onMoveItem={moveScheduledItem}
            onDeleteScheduledWorkout={(workoutId) => {
              deleteScheduledWorkoutById(workoutId);
              showToast("Workout removed");
            }}
            onDeleteWorkoutLog={(logId) => {
              deleteWorkoutLog(logId);
              showToast("Removed from history");
            }}
            onDeleteBodyStatsSchedule={(dateStr) => {
              unscheduleBodyStatsCheckin(currentUser.id, dateStr);
              showToast("Check-in removed");
            }}
            onDeleteWeighIn={(weighInId) => {
              if (!weighInId) return;
              localFirst(deleteWeighIn(currentUser.id, weighInId))
                .then(() => showToast("Weigh-in removed"))
                .catch((err) => showToast(err.message || "Couldn't remove — check your connection and try again", true));
            }}
          />
        )}
        {tab === "progress" && (
          <ProgressScreen
            userId={currentUser.id}
            photos={photos}
            onAddPhoto={(clientId, dataUrl, caption, dateKey, pose) =>
              localFirst(addProgressPhoto(clientId, dataUrl, caption, dateKey, pose))
                .then(() => showToast("Photo saved"))
                .catch((err) => showToast(err.message || "Couldn't save that photo — check your connection and try again", true))
            }
            onDeletePhoto={(clientId, photoId) =>
              localFirst(deleteProgressPhoto(clientId, photoId))
                .then(() => showToast("Photo removed"))
                .catch((err) => showToast(err.message || "Couldn't remove that photo — check your connection and try again", true))
            }
            weighIns={weighIns}
            onLogWeight={(w, dateKey) =>
              localFirst(logWeight(currentUser.id, w, dateKey))
                .then(() => showToast("Weigh-in saved"))
                .catch((err) => showToast(err.message || "Couldn't save — check your connection and try again", true))
            }
            onDeleteWeighIn={(id) =>
              localFirst(deleteWeighIn(currentUser.id, id))
                .then(() => showToast("Weigh-in removed"))
                .catch((err) => showToast(err.message || "Couldn't remove — check your connection and try again", true))
            }
            logsForClient={logsForClient}
            exercisesById={exercisesById}
            bodyMetrics={bodyMetricsForClient}
            onLogBodyMetric={(field, value, dateKey) => logBodyMetric(currentUser.id, dateKey || todayDateKey, field, value)}
            onDeleteBodyMetric={(dateKey, field) => deleteBodyMetric(currentUser.id, dateKey, field)}
            scheduledWorkouts={scheduledWorkoutsForClient}
            autoOpenWeighInKey={autoOpenWeighIn}
            goal={currentUser.goal || null}
            onSaveGoal={(g) =>
              localFirst(updateUser(currentUser.id, { goal: g }))
                .then(() => showToast("Goal saved"))
                .catch((err) => showToast(err.message || "Couldn't save — check your connection and try again", true))
            }
            reviewData={weeklyReviewData}
            checkInDue={dueCheckInsCount > 0}
            onOpenCheckIns={() => setTab("checkins")}
          />
        )}
        {tab === "profile" && (
          <ProfileScreen
            user={currentUser}
            onLogout={doLogout}
            coachOpen={coachOpen}
            setCoachOpen={setCoachOpen}
            messagesOpen={messagesOpen}
            setMessagesOpen={openMessages}
            unreadCount={unreadCount}
            onAvatarChange={(dataUrl) => updateUser(currentUser.id, { avatarUrl: dataUrl })}
            logsForClient={logsForClient}
            scheduledWorkouts={scheduledWorkoutsForClient}
            onOpenNotifications={() => setNotifOpen(true)}
            notifCount={notificationItems.length}
            showToast={showToast}
            dueCheckInsCount={dueCheckInsCount}
            onOpenCheckIns={() => setTab("checkins")}
            onToggleTheme={() => chooseClientTheme(!dark)}
          />
        )}
        </TabFade>

        {/* Suppressed while an active workout session is open — WorkoutSession
            mounts its own copy of this same bubble inside its own overlay so
            it's actually visible above the session's opaque background;
            without this check both copies would be mounted at once. */}
        {coachUser && !messagesOpen && !(sessionOpen && activeLog && (runningSession || todaySession)) && (
          <CoachChatBubble coachUser={coachUser} unreadCount={unreadCount} onOpen={openMessages} />
        )}

        {/* #279 (owner's mock-up): a floating glass tab bar, sentence-case
            labels, the current tab solid black (white in dark) with a dot.
            Its own GPU layer so it stays pinned while scrolling in the
            iPhone app; close to the bottom of the phone (#278). */}
        <ClientTabBar dark={dark} tabs={TABS} tab={tab} onSelect={setTab} badgeFor={(id) => id === "profile" && dueCheckInsCount > 0} />
        </>
        )}

        {sessionOpen && activeLog && (runningSession || todaySession) && (
          <WorkoutSession
            session={runningSession || todaySession}
            activeLog={activeLog}
            setActiveLog={setActiveLog}
            logsForClient={logsForClient}
            exercisesById={exercisesById}
            exerciseNotes={exerciseNotes}
            setExerciseNotes={setExerciseNotes}
            allExercises={db.exercises}
            exerciseSwaps={exerciseSwaps}
            setExerciseSwaps={setExerciseSwaps}
            extraExercises={extraExercises}
            setExtraExercises={setExtraExercises}
            onFinish={finishWorkout}
            onDiscard={discardActiveSession}
            finishing={finishingWorkout}
            onExit={() => {
              setSessionOpen(false);
              clearLiveSession(currentUser.id);
              // #301: left with no set entered = never started; clear it so
              // it can't sit on Home as "in progress" over today's workout.
              if (!hasEnteredSet(activeLog)) {
                watchEndReasonRef.current = "discarded";
                setActiveLog(null);
                setExerciseSwaps({});
                setExtraExercises([]);
                setEditingLogId(null);
                setRunningSession(null);
              }
            }}
            onSaveNote={(exerciseId, value) => saveExerciseNote(currentUser.id, exerciseId, value)}
            clientId={currentUser.id}
            onLiveUpdate={updateLiveSession}
            sessionNote={sessionNote}
            onChangeSessionNote={setSessionNote}
            onSaveSessionNote={(value) => saveSessionNote(currentUser.id, value)}
            coachUser={coachUser}
            unreadCount={unreadCount}
            onOpenMessages={openMessages}
            thread={thread}
            onSendFormCheck={viewingAsClient ? undefined : (text, attachment) => sendMessage(currentUser.id, "client", text, attachment)}
            onSwapInPhase={
              viewingAsClient
                ? (fromId, toExercise) => {
                    // #231: the coach swaps it in the program too, from this session's day on.
                    const s = runningSession || todaySession;
                    const plan = planPhaseSwap({
                      phases: (db.clientPhases || {})[currentUser.id] || [],
                      scheduled: scheduledWorkoutsForClient,
                      dateKey: s?.date || localDateKey(),
                      label: s?.label,
                      fromId,
                      toId: toExercise.id,
                    });
                    if (!plan) {
                      showToast("Swapped for this session — it isn't in the current phase", true);
                      return;
                    }
                    Promise.all([
                      plan.weeks ? updateClientPhase(currentUser.id, plan.phaseId, { weeks: plan.weeks }) : null,
                      ...plan.scheduled.map((w) => saveScheduledWorkout(currentUser.id, { ...w, previousId: w.id })),
                    ])
                      .then(() => showToast(`${toExercise.name} is now in the program`))
                      .catch((err) => showToast(err.message || "Couldn't update the program — check your connection and try again", true));
                  }
                : undefined
            }
          />
        )}
        {summaryOpen && summaryData && (
          <WorkoutSummary
            daySession={summaryData.daySession}
            activeLog={summaryData.activeLog}
            durationMin={summaryData.durationMin}
            durationSec={summaryData.durationSec}
            proteinTarget={targets.protein}
            proteinSoFar={nutrition.protein}
            onDone={() => setSummaryOpen(false)}
          />
        )}
        <PreWorkoutReadySheet
          open={preStartOpen}
          onClose={() => setPreStartOpen(false)}
          onReady={() => {
            setPreStartOpen(false);
            beginSession();
          }}
        />
        {previewSession && (
          <WorkoutPreviewSheet
            session={previewSession}
            exercisesById={exercisesById}
            logsForClient={logsForClient}
            canStart={previewCanStart}
            showToast={showToast}
            onClose={() => setPreviewSession(null)}
            onStart={() => {
              const session = previewSession;
              setPreviewSession(null);
              startWorkout(session);
            }}
            onContinue={
              previewIsTodayLog
                ? () => {
                    const session = previewSession;
                    setPreviewSession(null);
                    continueCompletedWorkout(session);
                  }
                : undefined
            }
          />
        )}

        <CoachSheet open={coachOpen} onClose={() => setCoachOpen(false)} ctx={{ user: currentUser, todaySession }} />
        <MessagesSheet
          open={messagesOpen}
          onClose={() => setMessagesOpen(false)}
          user={currentUser}
          thread={thread}
          onSend={(text, attachment) => sendMessage(currentUser.id, "client", text, attachment)}
          coachName={coachUser?.name}
        />
        <GroupChatSheet
          open={!!openGroupId}
          group={(db.groups || []).find((g) => g.id === openGroupId)}
          messages={db.groupMessages[openGroupId] || []}
          currentUserId={currentUser.id}
          coachName={coachUser?.name}
          onClose={() => setOpenGroupId(null)}
          onSend={(text) => sendGroupMessage(openGroupId, text, currentUser.id, currentUser.name)}
        />
        <NotificationsCenterSheet open={notifOpen} onClose={() => setNotifOpen(false)} items={notificationItems} />
        <Toast dark={dark} message={toast.message} show={toast.show} tone={toast.tone} />
      </div>
    </div>
    </ClientChromeContext.Provider>
    </CardSurfaceContext.Provider>
    </CalorieViewContext.Provider>
    </ClientThemeContext.Provider>
  );
}
