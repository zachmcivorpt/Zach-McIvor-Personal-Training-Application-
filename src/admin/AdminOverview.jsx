// The admin console's first page (#377): where the catalogue stands and
// what to pick up next. Every figure is counted from the console's own
// data (programs, their content, categories, the exercise library and the
// subscriptions switch) — nothing is stored or estimated.
import { useMemo } from "react";
import { ArrowRight, Plus } from "lucide-react";
import { programPhases } from "../lib/AppContext";
import { useAdmin } from "./AdminContext";
import { useAdminTheme } from "./adminTheme";
import { programReadiness, programStats } from "./programReadiness";
import { Btn, Eyebrow, Figure, Panel, ReadinessMeter, StatusPill } from "./AdminUI";

function greeting(now) {
  const h = now.getHours();
  return h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
}

export default function AdminOverview({ onOpenProgram, onNewProgram, onGoto, now = new Date() }) {
  const t = useAdminTheme();
  const { db } = useAdmin();
  const categories = useMemo(() => (db.soloProgramCategories || []).filter((c) => !c.archived).sort((a, b) => (a.order ?? 0) - (b.order ?? 0)), [db.soloProgramCategories]);
  const categoriesById = useMemo(() => Object.fromEntries((db.soloProgramCategories || []).map((c) => [c.id, c])), [db.soloProgramCategories]);
  const rows = useMemo(() => {
    const content = Object.fromEntries((db.soloProgramContent || []).map((c) => [c.id, c]));
    return (db.soloPrograms || []).map((p) => {
      const phases = programPhases(content[p.id]);
      return {
        program: p,
        stats: programStats(phases),
        readiness: programReadiness(p, phases, categoriesById),
      };
    });
  }, [db.soloPrograms, db.soloProgramContent, categoriesById]);

  const live = rows.filter((r) => r.program.status === "published");
  const drafts = rows.filter((r) => r.program.status !== "published").sort((a, b) => b.readiness.done - a.readiness.done);
  const workouts = rows.reduce((a, r) => a + r.stats.workouts, 0);
  const monetisationLive = !!db.soloMonetisation?.live;
  const perCategory = categories.map((c) => ({
    ...c,
    count: live.filter((r) => (r.program.categoryIds || []).includes(c.id)).length,
  }));
  const maxCount = Math.max(1, ...perCategory.map((c) => c.count));
  const dateLabel = now.toLocaleDateString("en-AU", {
    weekday: "long",
    day: "numeric",
    month: "long",
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-end gap-5 md:justify-between">
        <div>
          <Eyebrow>{dateLabel}</Eyebrow>
          <h1 className="text-[30px] md:text-[40px] font-semibold tracking-tight leading-tight mt-2" style={{ color: t.text }}>
            {greeting(now)}.
          </h1>
          <p className="text-sm mt-1" style={{ color: t.muted }}>
            {live.length} program{live.length === 1 ? "" : "s"} live in Train Solo{drafts.length ? `, ${drafts.length} in progress` : ""}.
          </p>
        </div>
        <Btn variant="primary" size="lg" icon={Plus} onClick={onNewProgram}>
          New program
        </Btn>
      </div>

      <Panel>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-6">
          <Figure size="xl" value={live.length} label="Live programs" accent />
          <Figure size="xl" value={drafts.length} label="Drafts" />
          <Figure size="xl" value={workouts} label="Workouts built" />
          <Figure size="xl" value={(db.exercises || []).length} label="Exercises" />
        </div>
      </Panel>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <Panel>
          <div className="flex items-center justify-between mb-4">
            <Eyebrow>Continue building</Eyebrow>
            <button type="button" onClick={() => onGoto("programs")} className="text-xs font-semibold inline-flex items-center gap-1" style={{ color: t.muted }}>
              All programs <ArrowRight size={13} />
            </button>
          </div>
          {drafts.length === 0 ? (
            <p className="text-sm py-6" style={{ color: t.muted }}>
              No drafts — every program is live.
            </p>
          ) : (
            <ul className="space-y-1">
              {drafts.slice(0, 6).map(({ program, stats, readiness }) => (
                <li key={program.id}>
                  <button
                    type="button"
                    onClick={() => onOpenProgram(program.id)}
                    className="w-full text-left rounded-2xl px-3 py-3 -mx-3 transition-colors"
                    onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = t.hover)}
                    onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = "transparent")}
                  >
                    <div className="flex items-center gap-3">
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-semibold truncate" style={{ color: t.text }}>
                          {program.name}
                        </p>
                        <p className="text-xs mt-0.5 truncate" style={{ color: t.faint }}>
                          {stats.weeks} wk{stats.weeks === 1 ? "" : "s"} · {stats.workouts} workout{stats.workouts === 1 ? "" : "s"} · {readiness.canPublish ? "ready to publish" : readiness.firstMissing.fix.split(" — ")[0].toLowerCase()}
                        </p>
                      </div>
                      <span className="text-xs tabular-nums font-semibold" style={{ color: t.muted }}>
                        {readiness.done}/{readiness.total}
                      </span>
                    </div>
                    <ReadinessMeter done={readiness.done} total={readiness.total} className="mt-2.5" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Panel>

        <div className="space-y-6">
          <Panel>
            <div className="flex items-center justify-between mb-4">
              <Eyebrow>Catalogue</Eyebrow>
              <button type="button" onClick={() => onGoto("categories")} className="text-xs font-semibold inline-flex items-center gap-1" style={{ color: t.muted }}>
                Categories <ArrowRight size={13} />
              </button>
            </div>
            {perCategory.length === 0 ? (
              <p className="text-sm" style={{ color: t.muted }}>
                No categories yet.
              </p>
            ) : (
              <ul className="space-y-3">
                {perCategory.map((c) => (
                  <li key={c.id}>
                    <div className="flex items-center justify-between text-[13px] mb-1.5">
                      <span style={{ color: t.text }}>{c.name}</span>
                      <span className="tabular-nums" style={{ color: t.muted }}>
                        {c.count} live
                      </span>
                    </div>
                    <div className="h-1 rounded-full overflow-hidden" style={{ backgroundColor: t.pill }}>
                      <div
                        className="h-full rounded-full"
                        style={{
                          width: `${(c.count / maxCount) * 100}%`,
                          backgroundColor: t.accent,
                          boxShadow: "0 0 8px rgba(47,143,255,0.6)",
                        }}
                      />
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
          <Panel>
            <div className="flex items-center justify-between mb-3">
              <Eyebrow>Subscriptions</Eyebrow>
              <StatusPill live={monetisationLive} label={monetisationLive ? "Live" : "Not live"} />
            </div>
            <p className="text-sm" style={{ color: t.muted }}>
              {monetisationLive ? "Free, Plus and All Access are on for every member." : "Plans are switched off; members buy single programs."}
            </p>
            <Btn size="sm" className="mt-4" onClick={() => onGoto("subscriptions")}>
              Manage <ArrowRight size={13} />
            </Btn>
          </Panel>
        </div>
      </div>
    </div>
  );
}
