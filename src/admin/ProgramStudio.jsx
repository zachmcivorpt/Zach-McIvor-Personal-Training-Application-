// Train Solo programs in the admin console (#377, owner: "more advanced,
// more flow, easier to design programs"). The list is a grid of glass
// program cards with their readiness; a program opens in a four-step studio
// — Details → Structure → Cover → Publish — with a live summary (catalogue
// card preview, figures, what's still missing) alongside. Every rule is the
// one the console always had (publish needs a workout, a price and a
// category; duplicated phases get fresh ids; recovery add-ons mirror their
// phases onto the public doc); only the layout and flow are new.
import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Check, Copy, Dumbbell, ImagePlus, Layers, MoreHorizontal, Pencil, Plus, Rocket, Search, Trash2, Undo2, X } from "lucide-react";
import { programPhases } from "../lib/AppContext";
import { newId } from "../lib/id";
import { uploadSoloProgramArtwork } from "../lib/storage";
import { countExercises, estimateWorkoutMinutes } from "../lib/workoutStats";
import { ApexMarkSvg } from "../components/LoginHero";
import { GOAL_OPTIONS, STYLE_OPTIONS, ENVIRONMENT_OPTIONS, LEVEL_OPTIONS, AUDIENCE_OPTIONS } from "../solo/programAttributes";
import { formatAudPrice } from "../solo/recommendations";
import { useAdmin, computeWeekOnePreview } from "./AdminContext";
import { glass, useAdminTheme } from "./adminTheme";
import { programReadiness, programStats } from "./programReadiness";
import { Btn, Chip, ConfirmDialog, Eyebrow, FieldLabel, Figure, Input, Menu, Panel, ReadinessMeter, Segmented, SelectInput, StatusPill, Stepper, TextArea } from "./AdminUI";
import WorkoutEditor from "./WorkoutEditor";

const STEPS = [
  { id: "details", label: "Details" },
  { id: "structure", label: "Structure" },
  { id: "cover", label: "Cover" },
  { id: "publish", label: "Publish" },
];

function useProgramData() {
  const { db } = useAdmin();
  const categories = useMemo(() => db.soloProgramCategories || [], [db.soloProgramCategories]);
  const categoriesById = useMemo(() => Object.fromEntries(categories.map((c) => [c.id, c])), [categories]);
  const contentById = useMemo(() => Object.fromEntries((db.soloProgramContent || []).map((c) => [c.id, c])), [db.soloProgramContent]);
  return {
    programs: db.soloPrograms || [],
    categories,
    categoriesById,
    contentById,
    exercises: db.exercises || [],
  };
}

function categoryNames(program, categoriesById) {
  if (program?.kind === "recovery") return "Recovery add-on";
  return (
    (program?.categoryIds || [])
      .map((id) => categoriesById[id]?.name)
      .filter(Boolean)
      .join(", ") || "No category"
  );
}

function priceLabel(program) {
  if (program?.kind === "recovery") return "Free";
  return program?.priceCents != null ? formatAudPrice(program.priceCents) : "—";
}

// =====================================================================
// Page: list ↔ studio
// =====================================================================

export default function ProgramsPage({ showToast, openId = null, onOpenHandled }) {
  const { updateSoloProgram } = useAdmin();
  const { programs, contentById } = useProgramData();
  // null = the list; "new" = a new program; otherwise a program id.
  const [current, setCurrent] = useState(null);
  const [startStep, setStartStep] = useState("details");

  useEffect(() => {
    if (!openId) return;
    setCurrent(openId);
    setStartStep("structure");
    onOpenHandled?.();
  }, [openId, onOpenHandled]);

  // One-off backfill: programs saved before weekOnePreview carried
  // sessionsPerWeek get it filled in from their content.
  const backfilledRef = useRef(new Set());
  useEffect(() => {
    for (const program of programs) {
      if (typeof program.weekOnePreview?.sessionsPerWeek === "number" || backfilledRef.current.has(program.id)) continue;
      const content = contentById[program.id];
      if (!content) continue;
      backfilledRef.current.add(program.id);
      updateSoloProgram(program.id, {
        weekOnePreview: computeWeekOnePreview(programPhases(content)),
      }).catch(() => backfilledRef.current.delete(program.id));
    }
  }, [programs, contentById, updateSoloProgram]);

  const open = current === "new" || programs.some((p) => p.id === current);
  if (open) {
    return (
      <ProgramStudio
        key={current}
        programId={current === "new" ? null : current}
        initialStep={current === "new" ? "details" : startStep}
        onBack={() => setCurrent(null)}
        onCreated={(id) => {
          setStartStep("structure");
          setCurrent(id);
        }}
        showToast={showToast}
      />
    );
  }
  return (
    <ProgramGrid
      onOpen={(id) => {
        setStartStep("structure");
        setCurrent(id);
      }}
      onNew={() => setCurrent("new")}
    />
  );
}

// =====================================================================
// The grid
// =====================================================================

function ProgramGrid({ onOpen, onNew }) {
  const t = useAdminTheme();
  const { programs, categoriesById, contentById } = useProgramData();
  const [filter, setFilter] = useState("all");
  const [query, setQuery] = useState("");

  const rows = useMemo(
    () =>
      programs.map((p) => {
        const phases = programPhases(contentById[p.id]);
        return {
          program: p,
          stats: programStats(phases),
          readiness: programReadiness(p, phases, categoriesById),
        };
      }),
    [programs, contentById, categoriesById]
  );
  const counts = {
    all: rows.length,
    live: rows.filter((r) => r.program.status === "published").length,
    draft: rows.filter((r) => r.program.status !== "published").length,
    recovery: rows.filter((r) => r.program.kind === "recovery").length,
  };
  const q = query.trim().toLowerCase();
  const shown = rows
    .filter((r) => (filter === "live" ? r.program.status === "published" : filter === "draft" ? r.program.status !== "published" : filter === "recovery" ? r.program.kind === "recovery" : true))
    .filter((r) => !q || `${r.program.name} ${categoryNames(r.program, categoriesById)} ${r.program.level || ""}`.toLowerCase().includes(q));

  return (
    <div>
      <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between mb-6">
        <div className="flex flex-wrap gap-x-10 gap-y-4">
          <Figure value={counts.live} label="Live" accent />
          <Figure value={counts.draft} label="Drafts" />
          <Figure value={rows.reduce((a, r) => a + r.stats.workouts, 0)} label="Workouts built" />
        </div>
        <Btn variant="primary" size="lg" icon={Plus} onClick={onNew}>
          New program
        </Btn>
      </div>

      <div className="flex flex-col sm:flex-row gap-3 mb-5">
        <div className="overflow-x-auto -mx-1 px-1">
          <Segmented
            ariaLabel="Filter programs"
            value={filter}
            onChange={setFilter}
            options={[
              { value: "all", label: "All", count: counts.all },
              { value: "live", label: "Live", count: counts.live },
              { value: "draft", label: "Drafts", count: counts.draft },
              { value: "recovery", label: "Recovery", count: counts.recovery },
            ]}
          />
        </div>
        <div className="relative flex-1 sm:max-w-xs sm:ml-auto">
          <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" style={{ color: t.faint }} />
          <Input aria-label="Search programs" placeholder="Search programs" value={query} onChange={(e) => setQuery(e.target.value)} style={{ paddingLeft: 40 }} />
        </div>
      </div>

      {programs.length === 0 ? (
        <Panel className="text-center py-14">
          <div className="flex justify-center mb-4 opacity-80">
            <ApexMarkSvg width={44} glow={false} />
          </div>
          <p className="text-lg font-semibold">Build your first program</p>
          <p className="text-sm mt-1 mb-6" style={{ color: t.muted }}>
            Details, phases and workouts, a cover, then publish — one step at a time.
          </p>
          <Btn variant="primary" icon={Plus} onClick={onNew}>
            New program
          </Btn>
        </Panel>
      ) : shown.length === 0 ? (
        <p className="text-sm py-12 text-center" style={{ color: t.muted }}>
          Nothing matches.
        </p>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {shown.map((r) => (
            <ProgramCard key={r.program.id} {...r} categoriesById={categoriesById} onOpen={() => onOpen(r.program.id)} />
          ))}
          <button
            type="button"
            onClick={onNew}
            className="rounded-[22px] min-h-[260px] flex flex-col items-center justify-center gap-3 transition-colors"
            style={{ border: `1.5px dashed ${t.insetBorder}`, color: t.muted }}
            onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = t.hover)}
            onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = "transparent")}
          >
            <span className="w-11 h-11 rounded-full flex items-center justify-center" style={{ backgroundColor: t.pill }}>
              <Plus size={18} />
            </span>
            <span className="text-sm font-semibold">New program</span>
          </button>
        </div>
      )}
    </div>
  );
}

function Cover({ program, height = 132, children }) {
  const t = useAdminTheme();
  return (
    <div className="relative overflow-hidden" style={{ height, background: t.coverBg }}>
      {program?.artworkUrl ? (
        <img src={program.artworkUrl} alt="" className="absolute inset-0 w-full h-full object-cover" />
      ) : (
        <div className="absolute inset-0 flex items-center justify-center opacity-90">
          <ApexMarkSvg width={Math.round(height * 0.32)} />
        </div>
      )}
      <div
        className="absolute inset-0"
        style={{
          background: "linear-gradient(180deg, rgba(0,0,0,0) 40%, rgba(0,0,0,0.55) 100%)",
        }}
      />
      {children}
    </div>
  );
}

function ProgramCard({ program, stats, readiness, categoriesById, onOpen }) {
  const t = useAdminTheme();
  const live = program.status === "published";
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label={`Open ${program.name}`}
      className="text-left rounded-[22px] overflow-hidden transition-transform duration-200 hover:-translate-y-0.5"
      style={glass(t)}
    >
      <Cover program={program}>
        <div className="absolute top-3 left-3">
          <StatusPill live={live} />
        </div>
        {program.kind === "recovery" && (
          <span className="absolute top-3 right-3 text-[10px] font-bold tracking-[0.14em] uppercase px-2 py-1 rounded-full" style={{ backgroundColor: "rgba(0,0,0,0.45)", color: "#fff" }}>
            Recovery
          </span>
        )}
      </Cover>
      <div className="p-4">
        <p className="text-[10.5px] font-semibold tracking-[0.18em] uppercase truncate" style={{ color: t.faint }}>
          {[program.level, categoryNames(program, categoriesById)].filter(Boolean).join(" · ")}
        </p>
        <p className="text-base font-semibold mt-1 leading-snug line-clamp-2" style={{ color: t.text }}>
          {program.name}
        </p>
        <div className="flex items-center gap-4 mt-3 text-xs tabular-nums" style={{ color: t.muted }}>
          <span>
            <b style={{ color: t.text }}>{stats.weeks}</b> wk{stats.weeks === 1 ? "" : "s"}
          </span>
          <span>
            <b style={{ color: t.text }}>{stats.workouts}</b> workout{stats.workouts === 1 ? "" : "s"}
          </span>
          <span className="ml-auto font-semibold" style={{ color: t.text }}>
            {priceLabel(program)}
          </span>
        </div>
        <div className="mt-4">
          <ReadinessMeter done={readiness.done} total={readiness.total} />
          <p className="text-[11px] mt-2" style={{ color: readiness.canPublish ? t.muted : t.faint }}>
            {live ? "In the catalogue" : readiness.canPublish ? "Ready to publish" : readiness.firstMissing.fix.split(" — ")[0]}
          </p>
        </div>
      </div>
    </button>
  );
}

// =====================================================================
// The studio
// =====================================================================

function ProgramStudio({ programId, initialStep, onBack, onCreated, showToast }) {
  const t = useAdminTheme();
  const { createSoloProgram, updateSoloProgram, deleteSoloProgram } = useAdmin();
  const { programs, categories, categoriesById, contentById, exercises } = useProgramData();
  const program = programs.find((p) => p.id === programId) || null;
  const phases = programPhases(contentById[programId]);
  const isNew = !program;
  const [step, setStep] = useState(isNew ? "details" : initialStep);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const readiness = programReadiness(program, phases, categoriesById);
  const live = program?.status === "published";

  const stepDone = {
    details: !!program && readiness.required.filter((c) => c.step === "details").every((c) => c.done),
    structure: readiness.required.find((c) => c.id === "workout").done,
    cover: !!program?.artworkUrl,
    publish: live,
  };

  async function saveDetails(data, next) {
    try {
      if (isNew) {
        const created = await createSoloProgram(data);
        showToast("Program created");
        onCreated(created.id);
        return;
      }
      await updateSoloProgram(program.id, {
        ...data,
        recoveryPhases: data.kind === "recovery" ? phases : null,
      });
      showToast("Details saved");
      if (next) setStep("structure");
    } catch (err) {
      showToast(err.message || "Couldn't save — check your connection and try again");
    }
  }

  async function togglePublish() {
    if (!program) return;
    if (!live && !readiness.canPublish) {
      showToast(readiness.firstMissing.fix);
      setStep(readiness.firstMissing.step);
      return;
    }
    await updateSoloProgram(program.id, {
      status: live ? "draft" : "published",
    });
    showToast(live ? "Moved back to draft" : "Published");
  }

  async function handleDelete() {
    await deleteSoloProgram(program.id);
    showToast("Program deleted");
    onBack();
  }

  return (
    <div>
      {/* header */}
      <div className="flex items-center gap-3 mb-4">
        <Btn size="sm" icon={ArrowLeft} onClick={onBack}>
          All programs
        </Btn>
        <div className="ml-auto flex items-center gap-2">
          {program && (
            <>
              <Btn size="sm" variant={live ? "ghost" : "accent"} icon={live ? Undo2 : Rocket} onClick={togglePublish}>
                {live ? "Unpublish" : "Publish"}
              </Btn>
              <Menu
                label="Program actions"
                icon={MoreHorizontal}
                items={[
                  {
                    icon: Trash2,
                    label: "Delete program",
                    danger: true,
                    onClick: () => setConfirmDelete(true),
                  },
                ]}
              />
            </>
          )}
        </div>
      </div>
      <div className="mb-6">
        <div className="flex items-center gap-2.5 mb-2">
          <Eyebrow>{isNew ? "New program" : `${program.kind === "recovery" ? "Recovery add-on" : "Program"}${program.level ? ` · ${program.level}` : ""}`}</Eyebrow>
          {program && <StatusPill live={live} />}
        </div>
        <h1 className="text-[26px] md:text-[34px] font-semibold tracking-tight leading-tight break-words" style={{ color: t.text }}>
          {program?.name || "Untitled program"}
        </h1>
      </div>

      {/* step bar */}
      <nav aria-label="Program steps" className="grid grid-cols-4 gap-1.5 md:gap-2 mb-6">
        {STEPS.map((s, i) => {
          const on = s.id === step;
          const locked = isNew && s.id !== "details";
          return (
            <button
              key={s.id}
              type="button"
              disabled={locked}
              aria-current={on ? "step" : undefined}
              onClick={() => setStep(s.id)}
              className="relative text-left rounded-2xl px-3 py-2.5 md:px-4 md:py-3 transition-all disabled:opacity-40"
              style={
                on
                  ? glass(t, { boxShadow: `${t.glassShadow}, ${t.accentGlow}` })
                  : {
                      backgroundColor: t.insetBg,
                      border: `1px solid ${t.insetBorder}`,
                    }
              }
            >
              <span className="flex flex-col sm:flex-row items-start sm:items-center gap-1.5 sm:gap-2">
                <span
                  className="w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold tabular-nums shrink-0"
                  style={
                    stepDone[s.id]
                      ? { backgroundColor: t.accent, color: "#fff" }
                      : {
                          backgroundColor: t.pill,
                          color: on ? t.text : t.faint,
                        }
                  }
                >
                  {stepDone[s.id] ? <Check size={11} strokeWidth={3} /> : i + 1}
                </span>
                <span className="text-[12px] md:text-[13px] font-semibold truncate max-w-full" style={{ color: on ? t.text : t.muted }}>
                  {s.label}
                </span>
              </span>
            </button>
          );
        })}
      </nav>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px] items-start">
        <div className="min-w-0">
          {step === "details" && <DetailsStep key={program?.id || "new"} program={program} categories={categories} isNew={isNew} onSave={saveDetails} />}
          {step === "structure" && program && <StructureStep program={program} phases={phases} exercises={exercises} showToast={showToast} onNext={() => setStep("cover")} />}
          {step === "cover" && program && <CoverStep program={program} showToast={showToast} onNext={() => setStep("publish")} />}
          {step === "publish" && program && <PublishStep program={program} readiness={readiness} onGoto={setStep} onToggle={togglePublish} onDelete={() => setConfirmDelete(true)} />}
        </div>
        <SummaryRail program={program} phases={phases} readiness={readiness} categoriesById={categoriesById} onGoto={(s) => !isNew && setStep(s)} />
      </div>

      <ConfirmDialog
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        title="Delete this program?"
        body={`"${program?.name}" and every phase and workout inside it will be permanently deleted. This can't be undone.`}
        confirmLabel="Delete program"
        onConfirm={handleDelete}
      />
    </div>
  );
}

// ---------------------------------------------------------------------
// Live summary
// ---------------------------------------------------------------------

function SummaryRail({ program, phases, readiness, categoriesById, onGoto }) {
  const t = useAdminTheme();
  const stats = programStats(phases);
  return (
    <aside className="space-y-4 lg:sticky lg:top-4" aria-label="Program summary">
      <Panel padded={false} className="overflow-hidden">
        <Cover program={program} height={150}>
          <div className="absolute left-4 right-4 bottom-3.5 text-white">
            <p className="text-[10px] font-semibold tracking-[0.18em] uppercase opacity-70">{program?.level || "Level"}</p>
            <p className="text-[17px] font-semibold leading-snug line-clamp-2">{program?.name || "Untitled program"}</p>
          </div>
        </Cover>
        <div className="grid grid-cols-3 gap-2 p-4">
          <Figure size="sm" value={stats.weeks} label="Weeks" />
          <Figure size="sm" value={stats.workouts} label="Workouts" />
          <Figure size="sm" value={priceLabel(program)} label="Price" />
        </div>
        <p className="px-4 pb-4 -mt-1 text-xs truncate" style={{ color: t.faint }}>
          {program ? categoryNames(program, categoriesById) : "Catalogue preview"}
        </p>
      </Panel>
      <Panel>
        <div className="flex items-center justify-between mb-3">
          <Eyebrow>Ready to publish</Eyebrow>
          <span className="text-xs font-semibold tabular-nums" style={{ color: t.muted }}>
            {program ? readiness.done : 0}/{readiness.total}
          </span>
        </div>
        <ReadinessMeter done={program ? readiness.done : 0} total={readiness.total} className="mb-4" />
        <ul className="space-y-1">
          {[...readiness.required, ...readiness.optional].map((c) => (
            <li key={c.id}>
              <button type="button" onClick={() => onGoto(c.step)} className="w-full flex items-center gap-2.5 py-1.5 text-left text-[13px]">
                <span className="w-4 h-4 rounded-full flex items-center justify-center shrink-0" style={c.done && program ? { backgroundColor: t.accent } : { border: `1.5px solid ${t.insetBorder}` }}>
                  {c.done && program && <Check size={10} strokeWidth={3.5} color="#fff" />}
                </span>
                <span style={{ color: c.done && program ? t.text : t.muted }}>{c.label}</span>
                {readiness.optional.includes(c) && (
                  <span className="ml-auto text-[10px] uppercase tracking-[0.14em]" style={{ color: t.faint }}>
                    Optional
                  </span>
                )}
              </button>
            </li>
          ))}
        </ul>
      </Panel>
    </aside>
  );
}

// ---------------------------------------------------------------------
// Step 1 — details
// ---------------------------------------------------------------------

function initialDetails(program) {
  return {
    name: program?.name || "",
    kind: program?.kind === "recovery" ? "recovery" : "program",
    level: program?.level || "Beginner",
    priceAud: program?.priceCents != null && program?.kind !== "recovery" ? (program.priceCents / 100).toFixed(2) : "",
    description: program?.description || "",
    categoryIds: program?.categoryIds || [],
    audience: program?.audience || [],
    goals: program?.goals || [],
    style: program?.style || "",
    environments: program?.environments || [],
  };
}

// The exact fields the program sheet always saved.
export function detailsPayload(f) {
  const recovery = f.kind === "recovery";
  const parsedPrice = parseFloat(f.priceAud);
  return {
    name: f.name.trim(),
    level: f.level,
    description: f.description,
    categoryIds: f.categoryIds,
    kind: f.kind,
    priceCents: recovery ? 0 : Number.isFinite(parsedPrice) && parsedPrice >= 0 ? Math.round(parsedPrice * 100) : null,
    goals: f.goals,
    style: f.style || null,
    environments: f.environments,
    audience: f.audience,
  };
}

function DetailsStep({ program, categories, isNew, onSave }) {
  const t = useAdminTheme();
  const [f, setF] = useState(() => initialDetails(program));
  const [saving, setSaving] = useState(false);
  const set = (k, v) => setF((prev) => ({ ...prev, [k]: v }));
  const toggle = (k, v) =>
    setF((prev) => ({
      ...prev,
      [k]: prev[k].includes(v) ? prev[k].filter((x) => x !== v) : [...prev[k], v],
    }));
  const recovery = f.kind === "recovery";
  const dirty = isNew || JSON.stringify(detailsPayload(f)) !== JSON.stringify(detailsPayload(initialDetails(program)));
  const selectable = categories.filter((c) => !c.archived);

  async function submit(next) {
    if (!f.name.trim() || saving) return;
    setSaving(true);
    try {
      await onSave(detailsPayload(f), next);
    } finally {
      setSaving(false);
    }
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        submit(true);
      }}
      className="space-y-4"
    >
      <Panel>
        <Eyebrow className="mb-5">The basics</Eyebrow>
        <div className="space-y-5">
          <div>
            <FieldLabel htmlFor="program-name">Program name</FieldLabel>
            <Input id="program-name" value={f.name} onChange={(e) => set("name", e.target.value)} placeholder="e.g. Strength Foundations" autoFocus={isNew} />
          </div>
          <div className="grid gap-5 md:grid-cols-2">
            <div>
              <FieldLabel>Type</FieldLabel>
              <Segmented
                className="w-full"
                ariaLabel="Program type"
                value={f.kind}
                onChange={(v) => set("kind", v)}
                options={[
                  { value: "program", label: "Paid program" },
                  { value: "recovery", label: "Recovery add-on" },
                ]}
              />
            </div>
            <div>
              <FieldLabel htmlFor="program-price" hint={recovery ? undefined : "Leave blank while drafting."}>
                Price
              </FieldLabel>
              {recovery ? (
                <p className="h-11 flex items-center text-sm font-semibold" style={{ color: t.text }}>
                  Free
                </p>
              ) : (
                <Input id="program-price" prefix="A$" type="number" min="0" step="0.01" inputMode="decimal" value={f.priceAud} onChange={(e) => set("priceAud", e.target.value)} placeholder="79.00" />
              )}
            </div>
          </div>
          <div>
            <FieldLabel>Level</FieldLabel>
            <div className="flex flex-wrap gap-2">
              {LEVEL_OPTIONS.map((lv) => (
                <Chip key={lv} on={f.level === lv} onClick={() => set("level", lv)}>
                  {lv}
                </Chip>
              ))}
            </div>
          </div>
          <div>
            <FieldLabel htmlFor="program-description">Description</FieldLabel>
            <TextArea id="program-description" rows={3} value={f.description} onChange={(e) => set("description", e.target.value)} placeholder="What this program is for, who it suits…" />
          </div>
        </div>
      </Panel>

      <Panel>
        <Eyebrow className="mb-5">Catalogue &amp; matching</Eyebrow>
        <div className="space-y-5">
          {!recovery && (
            <div>
              <FieldLabel hint="Without one it appears nowhere in the catalogue.">Categories</FieldLabel>
              <div className="flex flex-wrap gap-2">
                {selectable.length === 0 && (
                  <p className="text-xs" style={{ color: t.faint }}>
                    No categories yet — add one under Categories.
                  </p>
                )}
                {selectable.map((c) => (
                  <Chip key={c.id} on={f.categoryIds.includes(c.id)} onClick={() => toggle("categoryIds", c.id)}>
                    {c.name}
                  </Chip>
                ))}
              </div>
            </div>
          )}
          {!recovery && (
            <div>
              <FieldLabel hint="Only suggested to members whose answer matches. Pick both if it suits everyone.">Who it's for</FieldLabel>
              <div className="flex flex-wrap gap-2">
                {AUDIENCE_OPTIONS.map((o) => (
                  <Chip key={o.value} on={f.audience.includes(o.value)} onClick={() => toggle("audience", o.value)}>
                    {o.label}
                  </Chip>
                ))}
              </div>
            </div>
          )}
          <div>
            <FieldLabel hint="Used to suggest it to members with matching answers.">Goals it suits</FieldLabel>
            <div className="flex flex-wrap gap-2">
              {GOAL_OPTIONS.map((o) => (
                <Chip key={o.value} on={f.goals.includes(o.value)} onClick={() => toggle("goals", o.value)}>
                  {o.label}
                </Chip>
              ))}
            </div>
          </div>
          <div className="grid gap-5 md:grid-cols-2">
            <div>
              <FieldLabel htmlFor="program-style">Training style</FieldLabel>
              <SelectInput id="program-style" value={f.style} onChange={(e) => set("style", e.target.value)}>
                <option value="">Not set</option>
                {STYLE_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </SelectInput>
            </div>
          </div>
          <div>
            <FieldLabel>Training environments</FieldLabel>
            <div className="flex flex-wrap gap-2">
              {ENVIRONMENT_OPTIONS.map((o) => (
                <Chip key={o.value} on={f.environments.includes(o.value)} onClick={() => toggle("environments", o.value)}>
                  {o.label}
                </Chip>
              ))}
            </div>
          </div>
        </div>
      </Panel>

      <div className="sticky bottom-3 z-10">
        <div className="flex items-center gap-3 rounded-2xl p-2.5 pl-4" style={glass(t)}>
          <span className="text-xs font-medium truncate" style={{ color: dirty ? t.text : t.faint }}>
            {isNew ? "Creates a draft — nobody sees it until you publish." : dirty ? "Unsaved changes" : "All changes saved"}
          </span>
          <div className="ml-auto flex gap-2 shrink-0">
            {!isNew && (
              <Btn size="sm" disabled={!dirty || saving || !f.name.trim()} onClick={() => submit(false)}>
                Save
              </Btn>
            )}
            <Btn size="sm" variant="primary" type="submit" disabled={!f.name.trim() || saving}>
              {saving ? "Saving…" : isNew ? "Create & continue" : "Save & continue"}
              {!saving && <ArrowRight size={14} />}
            </Btn>
          </div>
        </div>
      </div>
    </form>
  );
}

// ---------------------------------------------------------------------
// Step 2 — structure (phases and workouts)
// ---------------------------------------------------------------------

function StructureStep({ program, phases, exercises, showToast, onNext }) {
  const t = useAdminTheme();
  const { updateSoloProgram } = useAdmin();
  const exercisesById = useMemo(() => Object.fromEntries(exercises.map((e) => [e.id, e])), [exercises]);
  const [selectedPhaseId, setSelectedPhaseId] = useState(null);
  const [editingPhaseId, setEditingPhaseId] = useState(null);
  const [confirm, setConfirm] = useState(null); // { kind: "phase" | "workout", idx }
  const [editingWorkout, setEditingWorkout] = useState(null);
  const selectedPhase = phases.find((p) => p.id === selectedPhaseId) || phases[0] || null;
  const phaseIndex = selectedPhase ? phases.findIndex((p) => p.id === selectedPhase.id) : -1;
  const stats = programStats(phases);

  // A recovery add-on is free, so its sessions are also mirrored onto the
  // public soloPrograms doc (recoveryPhases).
  function savePhases(next) {
    return updateSoloProgram(program.id, {
      phases: next,
      ...(program.kind === "recovery" && { recoveryPhases: next }),
    });
  }

  function addPhase() {
    const newPhase = {
      id: newId("ph"),
      name: `Phase ${phases.length + 1}`,
      durationWeeks: 4,
      days: [],
    };
    savePhases([...phases, newPhase]);
    setSelectedPhaseId(newPhase.id);
    setEditingPhaseId(newPhase.id);
    showToast("Phase added");
  }
  async function savePhaseEdits(idx, data) {
    await savePhases(phases.map((p, i) => (i === idx ? { ...p, ...data } : p)));
    setEditingPhaseId(null);
    showToast("Phase saved");
  }
  // A copy straight after the original, with fresh ids — day ids key
  // members' workout logs, so a copy must never share them.
  function duplicatePhase(idx) {
    const source = phases[idx];
    const copy = {
      ...source,
      id: newId("ph"),
      name: `${source.name} (copy)`,
      days: (source.days || []).map((d) => ({ ...d, id: newId("d") })),
    };
    savePhases([...phases.slice(0, idx + 1), copy, ...phases.slice(idx + 1)]);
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
  function deletePhase(idx) {
    savePhases(phases.filter((_, i) => i !== idx));
    setSelectedPhaseId(null);
    showToast("Phase deleted");
  }
  function openNewWorkout() {
    const days = selectedPhase.days || [];
    setEditingWorkout({
      phaseIndex,
      dayIndex: days.length,
      day: {
        id: newId("d"),
        label: `Workout ${days.length + 1}`,
        muscleGroups: [],
        exercises: [],
      },
    });
  }
  function duplicateWorkout(i) {
    const days = [...(selectedPhase.days || [])];
    const source = days[i];
    days.splice(i + 1, 0, {
      ...source,
      id: newId("d"),
      label: `${source.label} (copy)`,
    });
    savePhases(phases.map((p, idx) => (idx === phaseIndex ? { ...p, days } : p)));
    showToast("Workout duplicated");
  }
  function moveWorkout(i, dir) {
    const days = [...(selectedPhase.days || [])];
    const to = i + dir;
    if (to < 0 || to >= days.length) return;
    [days[i], days[to]] = [days[to], days[i]];
    savePhases(phases.map((p, idx) => (idx === phaseIndex ? { ...p, days } : p)));
  }
  async function saveWorkout(day) {
    const { phaseIndex: pi, dayIndex: di } = editingWorkout;
    const next = phases.map((p, idx) => {
      if (idx !== pi) return p;
      const days = [...(p.days || [])];
      if (di < days.length) days[di] = day;
      else days.push(day);
      return { ...p, days };
    });
    try {
      await savePhases(next);
    } catch (err) {
      showToast(err.message || "Couldn't save that workout — check your connection and try again");
      return;
    }
    setEditingWorkout(null);
    showToast("Workout saved");
  }
  function deleteDay(i) {
    const days = selectedPhase.days.filter((_, idx) => idx !== i);
    savePhases(phases.map((p, idx) => (idx === phaseIndex ? { ...p, days } : p)));
    showToast("Workout deleted");
  }

  return (
    <div className="space-y-4">
      <Panel>
        <div className="flex items-center justify-between gap-3 mb-4">
          <Eyebrow>Timeline</Eyebrow>
          <span className="text-xs tabular-nums" style={{ color: t.muted }}>
            {stats.phases} phase{stats.phases === 1 ? "" : "s"} · {stats.weeks} week{stats.weeks === 1 ? "" : "s"} · up to {stats.perWeek}/wk
          </span>
        </div>
        {phases.length === 0 ? (
          <div className="h-12 rounded-xl flex items-center justify-center text-xs" style={{ border: `1.5px dashed ${t.insetBorder}`, color: t.faint }}>
            No phases yet
          </div>
        ) : (
          <div className="flex gap-1.5" role="list" aria-label="Phases timeline">
            {phases.map((p, i) => {
              const on = p.id === selectedPhase?.id;
              return (
                <button
                  key={p.id}
                  role="listitem"
                  type="button"
                  onClick={() => setSelectedPhaseId(p.id)}
                  className="min-w-0 rounded-xl px-3 py-2.5 text-left transition-all"
                  style={{
                    flex: `${Math.max(1, p.durationWeeks || 1)} 1 0`,
                    backgroundColor: on ? t.accentSoft : t.insetBg,
                    border: `1px solid ${on ? t.accent : t.insetBorder}`,
                    boxShadow: on ? "0 0 18px rgba(47,143,255,0.25)" : "none",
                  }}
                >
                  <p className="text-[10px] font-bold tabular-nums tracking-[0.14em]" style={{ color: on ? t.accent : t.faint }}>
                    {String(i + 1).padStart(2, "0")}
                  </p>
                  <p className="text-xs font-semibold truncate mt-0.5" style={{ color: t.text }}>
                    {p.name}
                  </p>
                  <p className="text-[11px] tabular-nums" style={{ color: t.muted }}>
                    {p.durationWeeks} wk · {(p.days || []).length}×/wk
                  </p>
                </button>
              );
            })}
          </div>
        )}
      </Panel>

      {phases.map((p, idx) => {
        const open = p.id === selectedPhase?.id;
        const count = (p.days || []).length;
        return (
          <Panel
            key={p.id}
            padded={false}
            style={
              open
                ? {
                    boxShadow: `${t.glassShadow}, 0 0 0 1px rgba(47,143,255,0.35)`,
                  }
                : undefined
            }
          >
            <div className="flex items-center gap-3 pl-5 pr-3 py-4">
              <button
                type="button"
                onClick={() => setSelectedPhaseId(p.id)}
                aria-expanded={open}
                aria-label={`${open ? "Phase" : "Open"} ${p.name}`}
                className="flex-1 min-w-0 flex items-center gap-4 text-left"
              >
                <span className="text-2xl font-semibold tabular-nums tracking-tight shrink-0" style={{ color: open ? t.accent : t.faint }}>
                  {String(idx + 1).padStart(2, "0")}
                </span>
                <span className="min-w-0">
                  <span className="block text-[15px] font-semibold truncate" style={{ color: t.text }}>
                    {p.name}
                  </span>
                  <span className="block text-xs mt-0.5" style={{ color: t.muted }}>
                    {p.durationWeeks} wk{p.durationWeeks === 1 ? "" : "s"} · {count} workout{count === 1 ? "" : "s"}
                  </span>
                </span>
              </button>
              <Menu
                label={`${p.name} actions`}
                icon={MoreHorizontal}
                items={[
                  {
                    icon: Pencil,
                    label: "Rename & length",
                    onClick: () => {
                      setSelectedPhaseId(p.id);
                      setEditingPhaseId(p.id);
                    },
                  },
                  {
                    icon: Copy,
                    label: "Duplicate",
                    onClick: () => duplicatePhase(idx),
                  },
                  ...(idx > 0
                    ? [
                        {
                          icon: ArrowUp,
                          label: "Move up",
                          onClick: () => movePhase(idx, -1),
                        },
                      ]
                    : []),
                  ...(idx < phases.length - 1
                    ? [
                        {
                          icon: ArrowDown,
                          label: "Move down",
                          onClick: () => movePhase(idx, 1),
                        },
                      ]
                    : []),
                  {
                    icon: Trash2,
                    label: "Delete phase",
                    danger: true,
                    onClick: () => setConfirm({ kind: "phase", idx, name: p.name }),
                  },
                ]}
              />
            </div>
            {editingPhaseId === p.id && <PhaseEditor phase={p} onCancel={() => setEditingPhaseId(null)} onSave={(data) => savePhaseEdits(idx, data)} />}
            {open && (
              <div className="px-4 pb-4 md:px-5 md:pb-5">
                <div className="grid gap-3 sm:grid-cols-2">
                  {(p.days || []).map((d, i) => (
                    <WorkoutTile
                      key={d.id || i}
                      index={i}
                      day={d}
                      exercisesById={exercisesById}
                      onOpen={() =>
                        setEditingWorkout({
                          phaseIndex: idx,
                          dayIndex: i,
                          day: d,
                        })
                      }
                      menu={[
                        {
                          icon: Pencil,
                          label: "Edit workout",
                          onClick: () =>
                            setEditingWorkout({
                              phaseIndex: idx,
                              dayIndex: i,
                              day: d,
                            }),
                        },
                        {
                          icon: Copy,
                          label: "Duplicate",
                          onClick: () => duplicateWorkout(i),
                        },
                        ...(i > 0
                          ? [
                              {
                                icon: ArrowUp,
                                label: "Move earlier",
                                onClick: () => moveWorkout(i, -1),
                              },
                            ]
                          : []),
                        ...(i < count - 1
                          ? [
                              {
                                icon: ArrowDown,
                                label: "Move later",
                                onClick: () => moveWorkout(i, 1),
                              },
                            ]
                          : []),
                        {
                          icon: Trash2,
                          label: "Delete workout",
                          danger: true,
                          onClick: () =>
                            setConfirm({
                              kind: "workout",
                              idx: i,
                              name: d.label,
                            }),
                        },
                      ]}
                    />
                  ))}
                  <button
                    type="button"
                    onClick={openNewWorkout}
                    className="rounded-2xl min-h-[112px] flex items-center justify-center gap-2 text-sm font-semibold transition-colors"
                    style={{
                      border: `1.5px dashed ${t.insetBorder}`,
                      color: t.muted,
                    }}
                    onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = t.hover)}
                    onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = "transparent")}
                  >
                    <Plus size={16} /> Add workout
                  </button>
                </div>
              </div>
            )}
          </Panel>
        );
      })}

      <div className="flex flex-col sm:flex-row gap-3">
        <Btn icon={Layers} onClick={addPhase} className="flex-1" size="lg">
          Add phase
        </Btn>
        <Btn variant="primary" onClick={onNext} className="flex-1" size="lg">
          Next: cover <ArrowRight size={15} />
        </Btn>
      </div>

      <ConfirmDialog
        open={!!confirm}
        onClose={() => setConfirm(null)}
        title={confirm?.kind === "phase" ? "Delete this phase?" : "Delete this workout?"}
        body={
          confirm?.kind === "phase"
            ? `"${confirm?.name}" and every workout inside it will be permanently deleted. This can't be undone.`
            : `"${confirm?.name}" will be permanently deleted from this phase.`
        }
        confirmLabel={confirm?.kind === "phase" ? "Delete phase" : "Delete workout"}
        onConfirm={() => (confirm.kind === "phase" ? deletePhase(confirm.idx) : deleteDay(confirm.idx))}
      />

      {editingWorkout && <WorkoutEditor open day={editingWorkout.day} exercises={exercises} onClose={() => setEditingWorkout(null)} onSave={saveWorkout} showToast={showToast} />}
    </div>
  );
}

function PhaseEditor({ phase, onCancel, onSave }) {
  const t = useAdminTheme();
  const [name, setName] = useState(phase.name || "");
  const [weeks, setWeeks] = useState(phase.durationWeeks || 4);
  const [saving, setSaving] = useState(false);
  return (
    <form
      className="mx-4 mb-4 md:mx-5 rounded-2xl p-4 flex flex-col md:flex-row md:items-end gap-3"
      style={{
        backgroundColor: t.insetBg,
        border: `1px solid ${t.insetBorder}`,
      }}
      onSubmit={async (e) => {
        e.preventDefault();
        if (!name.trim()) return;
        setSaving(true);
        try {
          await onSave({ name: name.trim(), durationWeeks: weeks });
        } finally {
          setSaving(false);
        }
      }}
    >
      <div className="flex-1">
        <FieldLabel htmlFor={`phase-name-${phase.id}`}>Phase name</FieldLabel>
        <Input id={`phase-name-${phase.id}`} value={name} onChange={(e) => setName(e.target.value)} autoFocus />
      </div>
      <div>
        <FieldLabel>Length</FieldLabel>
        <Stepper value={weeks} onChange={setWeeks} />
      </div>
      <div className="flex gap-2">
        <Btn onClick={onCancel} icon={X}>
          Cancel
        </Btn>
        <Btn variant="primary" type="submit" disabled={!name.trim() || saving}>
          Save
        </Btn>
      </div>
    </form>
  );
}

function WorkoutTile({ index, day, exercisesById, onOpen, menu }) {
  const t = useAdminTheme();
  const exs = day.exercises || [];
  const n = countExercises(exs);
  const names = exs
    .filter((e) => !e.isRest)
    .slice(0, 3)
    .map((e) => exercisesById[e.exerciseId]?.name)
    .filter(Boolean);
  return (
    <div
      className="relative rounded-2xl p-4 min-h-[112px] flex flex-col transition-colors"
      style={{
        backgroundColor: t.insetBg,
        border: `1px solid ${t.insetBorder}`,
      }}
    >
      <div className="flex items-start gap-2">
        <button type="button" onClick={onOpen} className="flex-1 min-w-0 text-left" aria-label={`Open ${day.label}`}>
          <p className="text-[10px] font-bold tracking-[0.16em] uppercase" style={{ color: t.faint }}>
            Day {index + 1}
          </p>
          <p className="text-sm font-semibold mt-1 truncate" style={{ color: t.text }}>
            {day.label}
          </p>
        </button>
        <div className="-mt-1 -mr-1">
          <Menu label={`${day.label} actions`} icon={MoreHorizontal} items={menu} />
        </div>
      </div>
      <button type="button" onClick={onOpen} className="text-left mt-auto pt-3" tabIndex={-1}>
        <p className="text-xs truncate" style={{ color: t.muted }}>
          {names.length ? names.join(" · ") : "No exercises yet"}
        </p>
        <p className="flex items-center gap-3 text-[11px] mt-1.5 tabular-nums" style={{ color: t.faint }}>
          <span className="inline-flex items-center gap-1">
            <Dumbbell size={11} /> {n} exercise{n === 1 ? "" : "s"}
          </span>
          <span>est. {estimateWorkoutMinutes(exs)} min</span>
        </p>
      </button>
    </div>
  );
}

// ---------------------------------------------------------------------
// Step 3 — cover
// ---------------------------------------------------------------------

function CoverStep({ program, showToast, onNext }) {
  const t = useAdminTheme();
  const { updateSoloProgram } = useAdmin();
  const [uploading, setUploading] = useState(false);

  async function handleFile(e) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setUploading(true);
    try {
      const { url } = await uploadSoloProgramArtwork(program.id, file);
      await updateSoloProgram(program.id, { artworkUrl: url });
      showToast("Artwork updated");
    } catch (err) {
      showToast(err.message || "Couldn't upload that image");
    } finally {
      setUploading(false);
    }
  }

  return (
    <div className="space-y-4">
      <Panel padded={false} className="overflow-hidden">
        <Cover program={program} height={280}>
          <div className="absolute left-5 right-5 bottom-5 text-white">
            <p className="text-[10.5px] font-semibold tracking-[0.2em] uppercase opacity-70">{program.level}</p>
            <p className="text-2xl font-semibold leading-tight">{program.name}</p>
          </div>
        </Cover>
        <div className="p-5 flex flex-col sm:flex-row sm:items-center gap-3">
          <p className="text-sm flex-1" style={{ color: t.muted }}>
            {program.artworkUrl ? "Shown on the catalogue card and the program page." : "No artwork yet — members see the APEX mark on a dark cover until you add one."}
          </p>
          <label
            className="inline-flex items-center justify-center gap-2 h-10 px-4 rounded-xl text-[13px] font-semibold cursor-pointer shrink-0"
            style={{ backgroundColor: t.inverseBg, color: t.inverseText }}
          >
            <ImagePlus size={16} />
            {uploading ? "Uploading…" : program.artworkUrl ? "Replace artwork" : "Upload artwork"}
            <input type="file" accept="image/*" className="hidden" onChange={handleFile} disabled={uploading} />
          </label>
        </div>
      </Panel>
      <Btn variant="primary" size="lg" className="w-full" onClick={onNext}>
        Next: publish <ArrowRight size={15} />
      </Btn>
    </div>
  );
}

// ---------------------------------------------------------------------
// Step 4 — publish
// ---------------------------------------------------------------------

function PublishStep({ program, readiness, onGoto, onToggle, onDelete }) {
  const t = useAdminTheme();
  const live = program.status === "published";
  const [busy, setBusy] = useState(false);
  return (
    <div className="space-y-4">
      <Panel>
        <Eyebrow className="mb-4">Before it goes live</Eyebrow>
        <div className="divide-y" style={{ borderColor: t.line }}>
          {[...readiness.required, ...readiness.optional].map((c) => {
            const optional = readiness.optional.includes(c);
            return (
              <div key={c.id} className="flex items-center gap-3 py-3" style={{ borderColor: t.line }}>
                <span
                  className="w-7 h-7 rounded-full flex items-center justify-center shrink-0"
                  style={
                    c.done
                      ? {
                          backgroundColor: t.accent,
                          boxShadow: "0 0 12px rgba(47,143,255,0.5)",
                        }
                      : { border: `1.5px solid ${t.insetBorder}` }
                  }
                >
                  {c.done ? <Check size={14} strokeWidth={3} color="#fff" /> : <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: optional ? t.faint : t.danger }} />}
                </span>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-semibold" style={{ color: t.text }}>
                    {c.label}
                  </p>
                  <p className="text-xs" style={{ color: t.faint }}>
                    {c.done ? "Done" : optional ? "Recommended" : "Required"}
                  </p>
                </div>
                {!c.done && (
                  <Btn size="sm" onClick={() => onGoto(c.step)}>
                    Fix
                  </Btn>
                )}
              </div>
            );
          })}
        </div>
      </Panel>

      <Panel className="text-center">
        <div className="flex justify-center mb-3">
          <StatusPill live={live} label={live ? "Live in the catalogue" : "Draft — only you can see it"} />
        </div>
        <p className="text-sm mb-5 max-w-sm mx-auto" style={{ color: t.muted }}>
          {live
            ? "Members can find and buy it now. Moving it back to draft hides it from the catalogue; anyone who already owns it keeps it."
            : readiness.canPublish
              ? "Everything required is in place."
              : "Finish the required items above to publish."}
        </p>
        <Btn
          variant={live ? "ghost" : "accent"}
          size="lg"
          icon={live ? Undo2 : Rocket}
          disabled={busy || (!live && !readiness.canPublish)}
          className="w-full sm:w-auto sm:min-w-[220px]"
          onClick={async () => {
            setBusy(true);
            try {
              await onToggle();
            } finally {
              setBusy(false);
            }
          }}
        >
          {live ? "Move back to draft" : "Publish program"}
        </Btn>
      </Panel>

      <div
        className="rounded-[22px] p-5 flex flex-col sm:flex-row sm:items-center gap-3"
        style={{
          border: `1px solid ${t.dangerSoft}`,
          backgroundColor: t.dark ? "rgba(255,90,82,0.04)" : "rgba(229,52,43,0.03)",
        }}
      >
        <div className="flex-1">
          <p className="text-sm font-semibold" style={{ color: t.text }}>
            Delete program
          </p>
          <p className="text-xs mt-0.5" style={{ color: t.muted }}>
            Removes it and every phase and workout for good.
          </p>
        </div>
        <Btn variant="danger" icon={Trash2} onClick={onDelete}>
          Delete
        </Btn>
      </div>
    </div>
  );
}
