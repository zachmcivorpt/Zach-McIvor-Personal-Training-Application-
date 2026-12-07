import React, { useEffect, useMemo, useRef, useState } from "react";
import { useApp, programPhases } from "../lib/AppContext";
import { newId } from "../lib/id";
import { Field, TextInput, TextArea, Select, PrimaryButton, BottomSheet, ExerciseThumb } from "../components/ui";
import { ClipboardList, Plus, Trash2, Download, Copy, Library, Search, MoreVertical, Pencil, ChevronLeft, ArrowUp, ArrowDown } from "lucide-react";
import { STARTER_PROGRAMS } from "../lib/starterPrograms";
import { countExercises, estimateWorkoutMinutes } from "../lib/workoutStats";
import WorkoutEditor from "./WorkoutEditor";
import { StatFigures, Disclosure, PhaseAccordionRow } from "./programDashboardUI";
import { MEASURE_BLUE, CLIENT_DARK_SURFACE_2, CLIENT_DARK_BORDER, OVER_RED } from "../theme";
import { GLASS, GLASS_BLUE } from "./darkUI";
import { ApexMarkSvg } from "../components/LoginHero";

function NewProgramSheet({ open, onClose, onCreate }) {
  const [name, setName] = useState("");
  const [level, setLevel] = useState("Beginner");
  const [description, setDescription] = useState("");

  function reset() {
    setName("");
    setLevel("Beginner");
    setDescription("");
  }

  function submit(e) {
    e.preventDefault();
    if (!name.trim()) return;
    onCreate({ name: name.trim(), level, description, phases: [] });
    reset();
  }

  return (
    <BottomSheet
      open={open}
      onClose={() => {
        reset();
        onClose();
      }}
      title="New Program"
    >
      <form onSubmit={submit} className="space-y-4">
        <Field label="PROGRAM NAME">
          <TextInput value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Push / Pull / Legs" />
        </Field>
        <Field label="LEVEL">
          <Select value={level} onChange={(e) => setLevel(e.target.value)}>
            <option>Beginner</option>
            <option>Intermediate</option>
            <option>Advanced</option>
          </Select>
        </Field>
        <Field label="DESCRIPTION">
          <TextArea rows={2} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="What this program is for, who it suits..." />
        </Field>
        <PrimaryButton type="submit" className="w-full" disabled={!name.trim()}>
          <Plus size={16} /> CREATE PROGRAM
        </PrimaryButton>
      </form>
    </BottomSheet>
  );
}

// Pick a destination program + phase to copy one or more workouts into —
// the toolbar's / row's "Copy to..." action.
function CopyWorkoutSheet({ open, onClose, programs, onCopy }) {
  const [targetProgramId, setTargetProgramId] = useState("");
  const [targetPhaseId, setTargetPhaseId] = useState("");
  const targetProgram = programs.find((p) => p.id === targetProgramId);
  const targetPhases = targetProgram ? programPhases(targetProgram) : [];

  function submit() {
    if (!targetProgramId || !targetPhaseId) return;
    onCopy(targetProgramId, targetPhaseId);
    setTargetProgramId("");
    setTargetPhaseId("");
  }

  return (
    <BottomSheet
      open={open}
      onClose={() => {
        setTargetProgramId("");
        setTargetPhaseId("");
        onClose();
      }}
      title="Copy to..."
    >
      <div className="space-y-4">
        <Field label="PROGRAM">
          <Select
            value={targetProgramId}
            onChange={(e) => {
              setTargetProgramId(e.target.value);
              setTargetPhaseId("");
            }}
          >
            <option value="">Choose a program...</option>
            {programs.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </Select>
        </Field>
        {targetProgram && (
          <Field label="PHASE">
            <Select value={targetPhaseId} onChange={(e) => setTargetPhaseId(e.target.value)}>
              <option value="">Choose a phase...</option>
              {targetPhases.map((ph) => (
                <option key={ph.id} value={ph.id}>
                  {ph.name}
                </option>
              ))}
            </Select>
          </Field>
        )}
        <PrimaryButton className="w-full" disabled={!targetProgramId || !targetPhaseId} onClick={submit}>
          Copy here
        </PrimaryButton>
      </div>
    </BottomSheet>
  );
}

// Generic "⋯" popover for an item's secondary/rarer actions (Import,
// Delete, Duplicate) — pulling these out of the main toolbar keeps only
// the one or two things worth looking at on first glance at a glance,
// instead of every possible action competing for attention at once.
function OverflowMenu({ items, label = "More actions" }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    if (!open) return;
    function onDocClick(e) {
      if (ref.current && !ref.current.contains(e.target)) setOpen(false);
    }
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, [open]);

  return (
    <div ref={ref} className="relative shrink-0">
      <button
        onClick={() => setOpen((o) => !o)}
        className="w-8 h-8 flex items-center justify-center text-white hover:text-white rounded-lg hover:bg-white/10 transition-colors"
        aria-label={label}
      >
        <MoreVertical size={15} />
      </button>
      {open && (
        <div
          className="absolute right-0 top-full mt-1 z-20 border rounded-xl shadow-lg py-1 w-44"
          style={{ backgroundColor: CLIENT_DARK_SURFACE_2, borderColor: CLIENT_DARK_BORDER }}
        >
          {items.map((it, i) => (
            <button
              key={i}
              onClick={() => {
                setOpen(false);
                it.onClick();
              }}
              disabled={it.disabled}
              className={`w-full flex items-center gap-2 px-3 py-2 text-xs text-left disabled:opacity-30 transition-colors ${
                it.danger ? "hover:bg-red-500/10" : "text-white hover:bg-white/10"
              }`}
              style={it.danger ? { color: OVER_RED } : undefined}
            >
              <it.icon size={13} /> {it.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

// One shared confirm step for every destructive action on this screen
// (delete program / phase / all programs) — replaces three separate
// inline Cancel/Confirm button-swaps that used to sit permanently in the
// layout, pushing everything else around whenever one was open.
function ConfirmSheet({ open, onClose, title, body, confirmLabel = "Delete", onConfirm }) {
  return (
    <BottomSheet open={open} onClose={onClose} title={title}>
      <p className="text-black/50 text-sm mb-5">{body}</p>
      <div className="flex gap-2">
        <button onClick={onClose} className="flex-1 bg-black/8 text-black text-sm font-semibold py-2.5 rounded-xl">
          Cancel
        </button>
        <button
          onClick={() => {
            onConfirm();
            onClose();
          }}
          className="flex-1 bg-red-500 text-white text-sm font-semibold py-2.5 rounded-xl"
        >
          {confirmLabel}
        </button>
      </div>
    </BottomSheet>
  );
}

// Edit a program's name/level/description in one place — replaces the old
// always-editable inline fields (which cluttered the header with a live
// text input, a level dropdown and a description textarea all the time)
// with a single pencil icon that opens this sheet on demand.
function EditProgramSheet({ open, onClose, program, onSave }) {
  const [name, setName] = useState("");
  const [level, setLevel] = useState("Beginner");
  const [description, setDescription] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open && program) {
      setName(program.name || "");
      setLevel(program.level || "Beginner");
      setDescription(program.description || "");
    }
  }, [open, program?.id]);

  async function submit(e) {
    e.preventDefault();
    if (!name.trim()) return;
    setSaving(true);
    try {
      await onSave({ name: name.trim(), level, description });
    } finally {
      setSaving(false);
    }
  }

  return (
    <BottomSheet open={open} onClose={onClose} title="Edit Program">
      <form onSubmit={submit} className="space-y-4">
        <Field label="PROGRAM NAME">
          <TextInput value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Push / Pull / Legs" />
        </Field>
        <Field label="LEVEL">
          <Select value={level} onChange={(e) => setLevel(e.target.value)}>
            <option>Beginner</option>
            <option>Intermediate</option>
            <option>Advanced</option>
          </Select>
        </Field>
        <Field label="DESCRIPTION">
          <TextArea rows={3} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="What this program is for, who it suits..." />
        </Field>
        <PrimaryButton type="submit" className="w-full" disabled={!name.trim() || saving}>
          {saving ? "SAVING…" : "SAVE CHANGES"}
        </PrimaryButton>
      </form>
    </BottomSheet>
  );
}

// Same idea for a phase's name/duration — replaces the inline name input
// and +/- weeks stepper with a pencil icon that opens this sheet.
function EditPhaseSheet({ open, onClose, phase, onSave }) {
  const [name, setName] = useState("");
  const [weeks, setWeeks] = useState(4);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open && phase) {
      setName(phase.name || "");
      setWeeks(phase.durationWeeks || 4);
    }
  }, [open, phase?.id]);

  async function submit(e) {
    e.preventDefault();
    if (!name.trim()) return;
    setSaving(true);
    try {
      await onSave({ name: name.trim(), durationWeeks: weeks });
    } finally {
      setSaving(false);
    }
  }

  return (
    <BottomSheet open={open} onClose={onClose} title="Edit Phase">
      <form onSubmit={submit} className="space-y-4">
        <Field label="PHASE NAME">
          <TextInput value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Foundation" />
        </Field>
        <Field group label="DURATION">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setWeeks((w) => Math.max(1, w - 1))}
              className="w-9 h-9 flex items-center justify-center rounded-lg bg-black/5 text-black/60 text-lg font-semibold"
              aria-label="Decrease duration"
            >
              −
            </button>
            <span className="text-black text-sm font-semibold w-20 text-center">
              {weeks} week{weeks === 1 ? "" : "s"}
            </span>
            <button
              type="button"
              onClick={() => setWeeks((w) => w + 1)}
              className="w-9 h-9 flex items-center justify-center rounded-lg bg-black/5 text-black/60 text-lg font-semibold"
              aria-label="Increase duration"
            >
              +
            </button>
          </div>
        </Field>
        <PrimaryButton type="submit" className="w-full" disabled={!name.trim() || saving}>
          {saving ? "SAVING…" : "SAVE CHANGES"}
        </PrimaryButton>
      </form>
    </BottomSheet>
  );
}

// One row in the Workouts table — thumbnail, name (tap to edit), a quick
// duration/exercise-count/muscle-group summary, and a Copy to / Delete /
// Duplicate menu. The checkbox only appears once "Select" mode is on, so a
// normal glance at the list isn't competing with a column of checkboxes.
function WorkoutRow({ day, exercisesById, selectMode, selected, onToggleSelect, onOpen, onCopy, onDuplicate, onDelete }) {
  const exs = day.exercises || [];
  const firstReal = exs.find((e) => !e.isRest);
  const firstEx = firstReal ? exercisesById[firstReal.exerciseId] : null;

  return (
    <div className="flex items-center gap-3 py-3 transition-colors">
      {selectMode && (
        <input
          type="checkbox"
          checked={selected}
          onChange={onToggleSelect}
          className="w-4 h-4 shrink-0"
          style={{ accentColor: MEASURE_BLUE }}
          aria-label={`Select ${day.label}`}
        />
      )}
      <button onClick={selectMode ? onToggleSelect : onOpen} className="shrink-0" aria-label={`Open ${day.label}`}>
        <ExerciseThumb exercise={firstEx} size={40} rounded="rounded-lg" dark />
      </button>
      <button onClick={selectMode ? onToggleSelect : onOpen} className="flex-1 min-w-0 text-left">
        <p className="text-white font-semibold text-sm truncate hover:underline">{day.label}</p>
        <p className="text-white/45 text-xs truncate mt-0.5">
          est. {estimateWorkoutMinutes(exs)} min · {countExercises(exs)} exercise{countExercises(exs) === 1 ? "" : "s"}
        </p>
        {day.muscleGroups?.length > 0 && <p className="text-white/35 text-[11px] truncate mt-0.5">{day.muscleGroups.join(", ")}</p>}
      </button>
      {!selectMode && (
        <OverflowMenu
          label={`${day.label} actions`}
          items={[
            { icon: Copy, label: "Copy to...", onClick: onCopy },
            { icon: Copy, label: "Duplicate", onClick: onDuplicate },
            { icon: Trash2, label: "Delete", onClick: onDelete, danger: true },
          ]}
        />
      )}
    </div>
  );
}

// The selected phase's session list. Only "New" and "Import" sit in the
// toolbar by default — multi-select (for bulk Copy to / Delete) is behind
// a "Select" toggle instead of four buttons and a permanent checkbox
// column sitting there whether or not anything's actually selected.
function PhaseWorkouts({ days, exercisesById, onOpenNew, onOpenFromLibrary, onEditDay, onDuplicateDay, onDeleteDays, onCopyDays }) {
  const [selectMode, setSelectMode] = useState(false);
  const [selected, setSelected] = useState(() => new Set());
  const [search, setSearch] = useState("");

  function exitSelectMode() {
    setSelectMode(false);
    setSelected(new Set());
  }
  function toggle(i) {
    setSelected((s) => {
      const next = new Set(s);
      if (next.has(i)) next.delete(i);
      else next.add(i);
      return next;
    });
  }
  function toggleAll(indices) {
    setSelected((s) => (indices.length > 0 && indices.every((i) => s.has(i)) ? new Set() : new Set(indices)));
  }

  const filtered = days.map((d, i) => ({ d, i })).filter(({ d }) => d.label.toLowerCase().includes(search.toLowerCase()));
  const filteredIndices = filtered.map(({ i }) => i);
  const allChecked = filteredIndices.length > 0 && filteredIndices.every((i) => selected.has(i));

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between mb-3 gap-x-2 gap-y-2.5">
        <p className="text-white/45 text-[11px] font-bold tracking-[0.14em] uppercase">Workouts{days.length > 0 && ` · ${days.length}`}</p>
        {!selectMode ? (
          <div className="flex items-center gap-1.5">
            <button onClick={onOpenNew} className="flex items-center gap-1.5 text-white text-xs font-bold px-3 py-1.5 rounded-lg transition-opacity hover:opacity-90" style={GLASS_BLUE}>
              <Plus size={13} /> New
            </button>
            <button onClick={onOpenFromLibrary} className="flex items-center gap-1.5 bg-white/10 hover:bg-white/15 text-white text-xs font-semibold px-3 py-1.5 rounded-lg transition-colors">
              <Library size={13} /> Import
            </button>
            {days.length > 0 && (
              <button onClick={() => setSelectMode(true)} className="text-white hover:text-white text-xs font-semibold px-1">
                Select
              </button>
            )}
          </div>
        ) : (
          <button onClick={exitSelectMode} className="text-white hover:text-white text-xs font-semibold px-1">
            Cancel
          </button>
        )}
      </div>

      {selectMode && (
        <div
          className="flex items-center justify-between gap-2 bg-white/[0.04] border rounded-xl px-3.5 py-2.5 mb-3"
          style={{ borderColor: CLIENT_DARK_BORDER }}
        >
          <label className="flex items-center gap-2 text-white text-xs font-semibold">
            <input
              type="checkbox"
              checked={allChecked}
              onChange={() => toggleAll(filteredIndices)}
              className="w-4 h-4 shrink-0"
              style={{ accentColor: MEASURE_BLUE }}
              aria-label="Select all workouts"
            />
            {selected.size > 0 ? `${selected.size} selected` : "Select all"}
          </label>
          <div className="flex items-center gap-3 shrink-0">
            <button
              onClick={() => onCopyDays([...selected])}
              disabled={selected.size === 0}
              className="flex items-center gap-1 text-white hover:text-white text-xs font-semibold disabled:opacity-30"
            >
              <Copy size={12} /> Copy to
            </button>
            <button
              onClick={() => {
                onDeleteDays([...selected]);
                exitSelectMode();
              }}
              disabled={selected.size === 0}
              className="flex items-center gap-1 text-xs font-semibold disabled:opacity-30 hover:brightness-125"
              style={{ color: OVER_RED }}
            >
              <Trash2 size={12} /> Delete
            </button>
          </div>
        </div>
      )}

      {days.length > 3 && (
        <div className="flex items-center gap-2 bg-white/[0.04] rounded-lg px-3 py-2 mb-1">
          <Search size={13} className="text-white/50 shrink-0" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search workouts"
            className="bg-transparent outline-none text-white text-xs flex-1 placeholder:text-white/40"
          />
        </div>
      )}

      {days.length === 0 ? (
        <div className="border border-dashed rounded-2xl py-10 text-center" style={{ borderColor: "rgba(255,255,255,0.14)" }}>
          <p className="text-white text-sm">No workouts in this phase yet.</p>
        </div>
      ) : filtered.length === 0 ? (
        <p className="text-white text-sm text-center py-6">No workouts match "{search}".</p>
      ) : (
        <div className="divide-y divide-white/[0.07]">
          {filtered.map(({ d, i }) => (
            <WorkoutRow
              key={d.id || i}
              day={d}
              exercisesById={exercisesById}
              selectMode={selectMode}
              selected={selected.has(i)}
              onToggleSelect={() => toggle(i)}
              onOpen={() => onEditDay(i)}
              onCopy={() => onCopyDays([i])}
              onDuplicate={() => onDuplicateDay(i)}
              onDelete={() => onDeleteDays([i])}
            />
          ))}
        </div>
      )}
    </div>
  );
}

const LEVEL_FILTERS = ["All", "Beginner", "Intermediate", "Advanced"];

// Library → Programs as cards (#213): black glass cards with a glassy white
// APEX mark, level · weeks, a phase bar and the program's figures.
function ProgramCardsGrid({ programs, onOpen, onNew, menu }) {
  const [level, setLevel] = useState("All");
  const [query, setQuery] = useState("");
  const shown = programs.filter(
    (p) =>
      (level === "All" || (p.level || "").toLowerCase() === level.toLowerCase()) &&
      (!query.trim() || (p.name || "").toLowerCase().includes(query.trim().toLowerCase()))
  );
  return (
    <div data-testid="program-cards">
      <div className="flex flex-wrap items-center gap-2 mb-3">
        <div className="flex gap-1.5 overflow-x-auto no-scrollbar" role="tablist" aria-label="Filter by level">
          {LEVEL_FILTERS.map((l) => (
            <button
              key={l}
              role="tab"
              aria-selected={level === l}
              onClick={() => setLevel(l)}
              className={`shrink-0 px-3 py-1.5 rounded-full text-[11px] font-bold tracking-[0.06em] uppercase ${level === l ? "text-black" : "text-white"}`}
              style={level === l ? { background: "rgba(255,255,255,0.92)" } : GLASS}
            >
              {l}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-1.5 ml-auto w-full sm:w-auto">
          <label className="flex items-center gap-2 h-9 px-3 rounded-xl flex-1 sm:w-56" style={GLASS}>
            <Search size={14} className="text-white/60 shrink-0" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search programs"
              aria-label="Search programs"
              className="bg-transparent outline-none text-white text-sm w-full placeholder:text-white/45"
            />
          </label>
          <button
            onClick={onNew}
            className="flex items-center gap-1.5 h-9 px-3.5 rounded-xl text-white text-xs font-bold tracking-[0.04em] whitespace-nowrap"
            style={GLASS_BLUE}
          >
            <Plus size={14} /> NEW PROGRAM
          </button>
          {menu}
        </div>
      </div>
      {programs.length === 0 ? (
        <p className="text-white text-sm text-center py-10">No programs yet.</p>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {shown.map((p) => {
            const ph = programPhases(p);
            const weeks = ph.reduce((a, x) => a + (x.durationWeeks || 0), 0);
            const sessions = ph.reduce((a, x) => a + (x.days?.length || 0), 0);
            return (
              <button
                key={p.id}
                onClick={() => onOpen(p.id)}
                data-testid="program-card"
                className="cg-program-card relative h-40 rounded-2xl overflow-hidden text-left active:scale-[0.98] transition-transform"
                style={{ ...GLASS, background: "linear-gradient(160deg, rgba(255,255,255,0.045), rgba(0,0,0,0.55) 60%)" }}
              >
                {/* Glassy white APEX mark on black (owner, #213). */}
                <div
                  className="cg-program-mark absolute -right-3 -top-2 pointer-events-none"
                  aria-hidden="true"
                  style={{ WebkitMaskImage: "linear-gradient(200deg, #000 30%, rgba(0,0,0,0.35))", maskImage: "linear-gradient(200deg, #000 30%, rgba(0,0,0,0.35))" }}
                >
                  <ApexMarkSvg width={150} opacity={0.32} />
                </div>
                <div className="absolute left-4 right-4 bottom-3.5">
                  <p className="text-white/55 text-[10px] font-bold tracking-[0.14em] uppercase">
                    {[p.level, weeks ? `${weeks} wk${weeks === 1 ? "" : "s"}` : null].filter(Boolean).join(" · ") || "Program"}
                  </p>
                  <p className="text-white text-[15px] font-bold leading-snug mt-1 line-clamp-2">{p.name}</p>
                  {ph.length > 0 && (
                    <div className="flex gap-0.5 mt-2" aria-hidden="true">
                      {ph.map((x) => (
                        <span key={x.id} className="h-1 flex-1 rounded-full" style={{ background: "rgba(47,143,255,0.6)" }} />
                      ))}
                    </div>
                  )}
                  <p className="text-white/55 text-[11px] mt-1.5">
                    {ph.length} phase{ph.length === 1 ? "" : "s"} · {sessions} session{sessions === 1 ? "" : "s"}
                  </p>
                </div>
              </button>
            );
          })}
          <button
            onClick={onNew}
            className="h-40 rounded-2xl flex items-center justify-center gap-1.5 text-xs font-bold tracking-[0.06em]"
            style={{ border: "1px dashed rgba(47,143,255,0.45)", color: "#7FB8FF" }}
          >
            <Plus size={14} /> NEW PROGRAM
          </button>
        </div>
      )}
      {programs.length > 0 && shown.length === 0 && <p className="text-white/60 text-sm text-center py-6">No programs match.</p>}
    </div>
  );
}

export default function CoachPrograms({ showToast }) {
  const { db, createProgram, updateProgram, deleteProgram } = useApp();
  const [selectedId, setSelectedId] = useState(null);
  const [selectedPhaseId, setSelectedPhaseId] = useState(null);
  const [newProgramOpen, setNewProgramOpen] = useState(false);
  const [confirmDeleteProgram, setConfirmDeleteProgram] = useState(false);
  const [confirmDeletePhase, setConfirmDeletePhase] = useState(false);
  const [confirmDeleteAll, setConfirmDeleteAll] = useState(false);
  const [importing, setImporting] = useState(false);
  const [editingWorkout, setEditingWorkout] = useState(null); // { phaseIndex, dayIndex, day } | null
  const [libraryPickerOpen, setLibraryPickerOpen] = useState(false);
  const [copyIndices, setCopyIndices] = useState(null); // array of day indices being copied, or null
  const [editProgramOpen, setEditProgramOpen] = useState(false);
  const [editPhaseOpen, setEditPhaseOpen] = useState(false);
  // Mobile only — desktop always shows the program list and the detail
  // panel side by side, but on a phone that's the exact clutter this
  // screen kept getting flagged for. Mobile now browses a plain list
  // first (matching Library's other tabs) and only shows one program's
  // detail at a time, with a way back to the list.
  const [mobileView, setMobileView] = useState("list"); // "list" | "detail"
  // Whether the selected phase's dropdown is open (it opens by default).
  const [phaseOpen, setPhaseOpen] = useState(true);

  const exercises = db.exercises;
  const exercisesById = useMemo(() => Object.fromEntries(exercises.map((e) => [e.id, e])), [exercises]);
  const masterWorkouts = db.masterWorkouts || [];

  const programs = db.programs;
  const selected = programs.find((p) => p.id === selectedId) || programs[0] || null;
  const phases = programPhases(selected);
  const selectedPhase = phases.find((p) => p.id === selectedPhaseId) || phases[0] || null;
  const phaseIndex = selectedPhase ? phases.findIndex((p) => p.id === selectedPhase.id) : -1;

  function selectProgram(id) {
    setSelectedId(id);
    setSelectedPhaseId(null);
    setPhaseOpen(true);
    setConfirmDeletePhase(false);
  }
  function selectPhase(id) {
    setSelectedPhaseId(id);
    setConfirmDeletePhase(false);
  }

  function savePhases(next) {
    if (!selected) return;
    return updateProgram(selected.id, { phases: next });
  }

  async function saveProgramEdits(data) {
    if (!selected) return;
    try {
      await updateProgram(selected.id, data);
      setEditProgramOpen(false);
      showToast("Program saved");
    } catch (err) {
      showToast(err.message || "Couldn't save — check your connection and try again");
    }
  }

  async function savePhaseEdits(data) {
    if (phaseIndex < 0) return;
    try {
      await savePhases(phases.map((p, idx) => (idx === phaseIndex ? { ...p, ...data } : p)));
      setEditPhaseOpen(false);
      showToast("Phase saved");
    } catch (err) {
      showToast(err.message || "Couldn't save — check your connection and try again");
    }
  }

  function addPhase() {
    if (!selected) return;
    const newPhase = { id: newId("ph"), name: `Phase ${phases.length + 1}`, durationWeeks: 4, days: [] };
    savePhases([...phases, newPhase]);
    setSelectedPhaseId(newPhase.id);
    showToast("Phase added");
  }
  // `idx` defaults to the selected phase; the phase list below passes its
  // own row. The copy's workouts get fresh ids so they never share one
  // with the phase they came from.
  function duplicatePhase(idx = phaseIndex) {
    if (idx < 0 || !phases[idx]) return;
    const clone = JSON.parse(JSON.stringify(phases[idx]));
    const copy = { ...clone, id: newId("ph"), name: `${phases[idx].name} (copy)`, days: (clone.days || []).map((d) => ({ ...d, id: newId("d") })) };
    const next = [...phases];
    next.splice(idx + 1, 0, copy);
    savePhases(next);
    setSelectedPhaseId(copy.id);
    showToast("Phase duplicated");
  }
  function movePhase(idx, dir) {
    const to = idx + dir;
    if (to < 0 || to >= phases.length) return;
    const next = [...phases];
    [next[idx], next[to]] = [next[to], next[idx]];
    savePhases(next);
    showToast(dir < 0 ? "Phase moved up" : "Phase moved down");
  }
  function deletePhase() {
    if (phaseIndex < 0) return;
    savePhases(phases.filter((_, idx) => idx !== phaseIndex));
    setSelectedPhaseId(null);
    setConfirmDeletePhase(false);
    showToast("Phase deleted");
  }

  function openNewWorkout() {
    if (!selectedPhase) return;
    const days = selectedPhase.days || [];
    const newDay = { id: newId("d"), label: `Workout ${days.length + 1}`, muscleGroups: [], exercises: [] };
    setEditingWorkout({ phaseIndex, dayIndex: days.length, day: newDay });
  }
  function openWorkoutFromLibrary(masterWorkout) {
    if (!selectedPhase) return;
    const copiedExercises = JSON.parse(JSON.stringify(masterWorkout.exercises || [])).map((ex) => ({ ...ex, addedAt: Date.now() }));
    const newDay = {
      id: newId("d"),
      label: masterWorkout.label,
      muscleGroups: masterWorkout.muscleGroups || [],
      exercises: copiedExercises,
      instructions: masterWorkout.instructions || "",
    };
    setEditingWorkout({ phaseIndex, dayIndex: (selectedPhase.days || []).length, day: newDay });
    setLibraryPickerOpen(false);
  }
  function editDay(i) {
    if (!selectedPhase) return;
    setEditingWorkout({ phaseIndex, dayIndex: i, day: selectedPhase.days[i] });
  }
  // Awaited and wrapped in try/catch — this used to fire the Firestore
  // write, close the editor, and show "Workout saved" all before the write
  // resolved, so a failure (offline, a permissions hiccup) was completely
  // invisible: the coach saw success and the exercises they'd just dragged
  // in were never actually persisted. On failure the editor now stays open
  // with the work intact instead of silently losing it.
  async function saveWorkout(day) {
    if (!editingWorkout) return;
    const { phaseIndex: pi, dayIndex: di } = editingWorkout;
    const nextPhases = phases.map((p, idx) => {
      if (idx !== pi) return p;
      const days = [...(p.days || [])];
      if (di < days.length) days[di] = day;
      else days.push(day);
      return { ...p, days };
    });
    try {
      await savePhases(nextPhases);
    } catch (err) {
      showToast(err.message || "Couldn't save that workout — check your connection and try again");
      return;
    }
    setEditingWorkout(null);
    showToast("Workout saved");
  }
  function duplicateDay(i) {
    if (!selectedPhase) return;
    const clone = { ...JSON.parse(JSON.stringify(selectedPhase.days[i])), id: newId("d"), label: `${selectedPhase.days[i].label} (copy)` };
    const days = [...selectedPhase.days];
    days.splice(i + 1, 0, clone);
    savePhases(phases.map((p, idx) => (idx === phaseIndex ? { ...p, days } : p)));
    showToast("Workout duplicated");
  }
  function deleteDays(indices) {
    if (!selectedPhase || indices.length === 0) return;
    const toDelete = new Set(indices);
    const days = selectedPhase.days.filter((_, idx) => !toDelete.has(idx));
    savePhases(phases.map((p, idx) => (idx === phaseIndex ? { ...p, days } : p)));
    showToast(indices.length === 1 ? "Workout deleted" : `${indices.length} workouts deleted`);
  }
  function copyDaysTo(indices, targetProgramId, targetPhaseId) {
    if (!selectedPhase) return;
    const daysToCopy = indices
      .map((i) => JSON.parse(JSON.stringify(selectedPhase.days[i])))
      .map((d) => ({ ...d, id: newId("d") }));
    const targetProgram = programs.find((p) => p.id === targetProgramId);
    if (!targetProgram) return;
    const targetPhases = programPhases(targetProgram);
    const nextTargetPhases = targetPhases.map((p) => (p.id === targetPhaseId ? { ...p, days: [...(p.days || []), ...daysToCopy] } : p));
    updateProgram(targetProgramId, { phases: nextTargetPhases });
    showToast(`Copied to ${targetProgram.name}`);
  }

  async function handleCreateProgram(data) {
    setNewProgramOpen(false);
    try {
      const created = await createProgram(data);
      selectProgram(created.id);
      setMobileView("detail");
      showToast("Program created");
    } catch (err) {
      showToast(err.message || "Couldn't create that program");
    }
  }

  function handleDeleteProgram() {
    if (!selected) return;
    deleteProgram(selected.id);
    selectProgram(null);
    setMobileView("list");
    setConfirmDeleteProgram(false);
    showToast("Program deleted");
  }

  function deleteAllPrograms() {
    programs.forEach((p) => deleteProgram(p.id));
    selectProgram(null);
    setConfirmDeleteAll(false);
    showToast(`Deleted ${programs.length} program${programs.length === 1 ? "" : "s"}`);
  }

  async function importStarterTemplates() {
    setImporting(true);
    const existingNames = new Set(programs.map((p) => p.name));
    const toImport = STARTER_PROGRAMS.filter((p) => !existingNames.has(p.name));
    let created = 0;
    try {
      for (const template of toImport) {
        await createProgram(template);
        created++;
      }
      if (created === 0) {
        showToast("All starter templates are already in your library");
      } else {
        showToast(`Imported ${created} starter template${created === 1 ? "" : "s"}`);
      }
    } catch (err) {
      showToast(err.message || "Import stopped — something went wrong");
    } finally {
      setImporting(false);
    }
  }

  return (
    <div className="w-full pb-8">
      <p className="text-white text-sm mb-4 md:mb-0">{programs.length} total · reusable phase-based programs for a client's training</p>

      {/* #213 (owner, mock-up B): every size browses the programs as cards
          first — black cards with a glassy white APEX mark — and a tapped
          program opens its detail full width, with Back to the cards. */}
      <div>
        {mobileView === "list" && (
          <ProgramCardsGrid
            programs={programs}
            onOpen={(id) => {
              selectProgram(id);
              setMobileView("detail");
            }}
            onNew={() => setNewProgramOpen(true)}
            menu={
              <OverflowMenu
                label="More program actions"
                items={[
                  { icon: Download, label: importing ? "Importing…" : "Import starters", onClick: importStarterTemplates, disabled: importing },
                  ...(programs.length > 0
                    ? [{ icon: Trash2, label: "Delete all programs", onClick: () => setConfirmDeleteAll(true), danger: true }]
                    : []),
                ]}
              />
            }
          />
        )}

        {/* right: selected phase's summary + workouts table — shared by
            desktop (always visible) and mobile (only once a program's
            been tapped from the list above) */}
        <div className={`${mobileView === "detail" ? "block" : "hidden"} min-w-0 py-4 md:py-6`} data-testid="program-detail">
          <button
            onClick={() => setMobileView("list")}
            className="flex items-center gap-1 text-white hover:text-white text-sm font-semibold mb-4"
          >
            <ChevronLeft size={16} /> All programs
          </button>
          {!selected ? (
            <div className="flex flex-col items-center justify-center h-full text-center py-16">
              <ClipboardList size={28} className="text-white mb-3" />
              <p className="text-white text-sm">No program selected yet.</p>
              <button
                onClick={() => setNewProgramOpen(true)}
                className="mt-4 bg-white text-black text-sm font-bold px-4 py-2.5 rounded-xl transition-opacity hover:opacity-90"
              >
                + New program
              </button>
            </div>
          ) : (
            <>
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <p className="text-white/45 text-[11px] font-bold tracking-[0.14em] mb-1.5">PROGRAM{selected.level ? ` · ${selected.level.toUpperCase()}` : ""}</p>
                  <h2 className="text-white text-lg md:text-xl font-bold leading-snug break-words">{selected.name}</h2>
                </div>
                <div className="flex items-center gap-1.5 shrink-0 pt-4">
                  <button
                    onClick={() => setEditProgramOpen(true)}
                    aria-label="Edit program"
                    title="Edit program"
                    className="w-8 h-8 flex items-center justify-center text-white hover:text-white rounded-lg hover:bg-white/10 transition-colors"
                  >
                    <Pencil size={15} />
                  </button>
                  <OverflowMenu
                    label="More program actions"
                    items={[{ icon: Trash2, label: "Delete program", onClick: () => setConfirmDeleteProgram(true), danger: true }]}
                  />
                </div>
              </div>

              <StatFigures
                items={[
                  { label: "Phases", value: phases.length },
                  { label: "Weeks", value: phases.reduce((a, p) => a + (p.durationWeeks || 0), 0) },
                  { label: "Sessions", value: phases.reduce((a, p) => a + (p.days || []).length, 0) },
                ]}
              />

              {selected.description && (
                <div className="-mt-5 mb-5">
                  <Disclosure key={selected.id} title="About" summary={selected.description}>
                    <p className="text-white/80 text-sm leading-relaxed">{selected.description}</p>
                  </Disclosure>
                </div>
              )}

              {!selectedPhase ? (
                <div className="border border-dashed rounded-2xl py-10 text-center" style={{ borderColor: "rgba(255,255,255,0.14)" }}>
                  <p className="text-white text-sm">No phases in this program yet.</p>
                  <button
                    onClick={addPhase}
                    className="mt-4 bg-white text-black text-sm font-bold px-4 py-2.5 rounded-xl transition-opacity hover:opacity-90"
                  >
                    + Add phase
                  </button>
                </div>
              ) : (
                <>
                  {/* Every phase as a dropdown, in order — open one to see and edit its sessions. */}
                  <div className="flex items-center justify-between gap-2 mb-2.5">
                    <p className="text-white text-[11px] font-bold tracking-[0.14em]">PHASES</p>
                    <button onClick={addPhase} className="flex items-center gap-1 text-white text-xs font-bold px-2.5 py-1.5 rounded-lg hover:bg-white/10">
                      <Plus size={13} /> Add phase
                    </button>
                  </div>
                  <div className="space-y-2">
                    {phases.map((ph, idx) => {
                      const open = ph.id === selectedPhase.id && phaseOpen;
                      const count = (ph.days || []).length;
                      return (
                        <PhaseAccordionRow
                          key={ph.id}
                          index={idx}
                          name={ph.name}
                          meta={`${ph.durationWeeks} wk${ph.durationWeeks === 1 ? "" : "s"} · ${count} session${count === 1 ? "" : "s"}`}
                          open={open}
                          onToggle={() => {
                            if (ph.id === selectedPhase.id) setPhaseOpen((o) => !o);
                            else {
                              selectPhase(ph.id);
                              setPhaseOpen(true);
                            }
                          }}
                          menu={
                            <OverflowMenu
                              label={`${ph.name} actions`}
                              items={[
                                {
                                  icon: Pencil,
                                  label: "Edit name & weeks",
                                  onClick: () => {
                                    selectPhase(ph.id);
                                    setEditPhaseOpen(true);
                                  },
                                },
                                { icon: Copy, label: "Duplicate", onClick: () => duplicatePhase(idx) },
                                ...(idx > 0 ? [{ icon: ArrowUp, label: "Move up", onClick: () => movePhase(idx, -1) }] : []),
                                ...(idx < phases.length - 1 ? [{ icon: ArrowDown, label: "Move down", onClick: () => movePhase(idx, 1) }] : []),
                                {
                                  icon: Trash2,
                                  label: "Delete phase",
                                  danger: true,
                                  onClick: () => {
                                    selectPhase(ph.id);
                                    setConfirmDeletePhase(true);
                                  },
                                },
                              ]}
                            />
                          }
                        >
                          {open && (
                            <PhaseWorkouts
                              days={selectedPhase.days || []}
                              exercisesById={exercisesById}
                              onOpenNew={openNewWorkout}
                              onOpenFromLibrary={() => setLibraryPickerOpen(true)}
                              onEditDay={editDay}
                              onDuplicateDay={duplicateDay}
                              onDeleteDays={deleteDays}
                              onCopyDays={(indices) => setCopyIndices(indices)}
                            />
                          )}
                        </PhaseAccordionRow>
                      );
                    })}
                  </div>
                </>
              )}
            </>
          )}
        </div>
      </div>

      <NewProgramSheet open={newProgramOpen} onClose={() => setNewProgramOpen(false)} onCreate={handleCreateProgram} />

      <BottomSheet open={libraryPickerOpen} onClose={() => setLibraryPickerOpen(false)} title="Add from Workout Library">
        {masterWorkouts.length === 0 ? (
          <p className="text-black/30 text-sm text-center py-6">No workout templates yet — build some in Library → Workouts.</p>
        ) : (
          <div className="space-y-2 max-h-[60vh] overflow-y-auto">
            {masterWorkouts.map((w) => (
              <button
                key={w.id}
                onClick={() => openWorkoutFromLibrary(w)}
                className="w-full flex items-center gap-3 bg-black/[0.03] hover:bg-black/[0.06] border border-black/8 rounded-xl px-3.5 py-3 text-left transition-colors"
              >
                <ExerciseThumb exercise={exercisesById[w.exercises?.find((e) => !e.isRest)?.exerciseId]} size={36} rounded="rounded-lg" />
                <div className="min-w-0 flex-1">
                  <p className="text-black font-semibold text-sm truncate">{w.label}</p>
                  <p className="text-black/35 text-xs truncate">
                    {countExercises(w.exercises)} exercise{countExercises(w.exercises) === 1 ? "" : "s"}
                    {w.muscleGroups?.length ? ` · ${w.muscleGroups.join(", ")}` : ""}
                  </p>
                </div>
              </button>
            ))}
          </div>
        )}
      </BottomSheet>

      <CopyWorkoutSheet
        open={!!copyIndices}
        onClose={() => setCopyIndices(null)}
        programs={programs}
        onCopy={(targetProgramId, targetPhaseId) => {
          copyDaysTo(copyIndices, targetProgramId, targetPhaseId);
          setCopyIndices(null);
        }}
      />

      <EditProgramSheet open={editProgramOpen} onClose={() => setEditProgramOpen(false)} program={selected} onSave={saveProgramEdits} />
      <EditPhaseSheet open={editPhaseOpen} onClose={() => setEditPhaseOpen(false)} phase={selectedPhase} onSave={savePhaseEdits} />

      <ConfirmSheet
        open={confirmDeleteAll}
        onClose={() => setConfirmDeleteAll(false)}
        title="Delete all programs?"
        body={`This permanently removes all ${programs.length} program${programs.length === 1 ? "" : "s"} and every phase/workout inside them. This can't be undone.`}
        confirmLabel="Delete all"
        onConfirm={deleteAllPrograms}
      />
      <ConfirmSheet
        open={confirmDeleteProgram}
        onClose={() => setConfirmDeleteProgram(false)}
        title="Delete this program?"
        body={`"${selected?.name}" and every phase/workout inside it will be permanently deleted. This can't be undone.`}
        confirmLabel="Delete program"
        onConfirm={handleDeleteProgram}
      />
      <ConfirmSheet
        open={confirmDeletePhase}
        onClose={() => setConfirmDeletePhase(false)}
        title="Delete this phase?"
        body={`"${selectedPhase?.name}" and every workout inside it will be permanently deleted. This can't be undone.`}
        confirmLabel="Delete phase"
        onConfirm={deletePhase}
      />

      {editingWorkout && (
        <WorkoutEditor
          open={!!editingWorkout}
          day={editingWorkout.day}
          exercises={exercises}
          onClose={() => setEditingWorkout(null)}
          onSave={saveWorkout}
          showToast={showToast}
        />
      )}
    </div>
  );
}
