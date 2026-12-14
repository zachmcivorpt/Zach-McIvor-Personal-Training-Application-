// What a Train Solo program still needs before it can go live (#377). The
// same rules togglePublish has always enforced (a workout, a price, a
// category — a recovery add-on needs neither price nor category), plus the
// optional finishing touches, worked out from the program and its content
// only — never stored.
export function programStats(phases) {
  const list = phases || [];
  return {
    phases: list.length,
    weeks: list.reduce((a, p) => a + (p.durationWeeks || 0), 0),
    workouts: list.reduce((a, p) => a + (p.days || []).length, 0),
    perWeek: Math.max(0, ...list.map((p) => (p.days || []).length)),
  };
}

export function programReadiness(program, phases, categoriesById = {}) {
  const recovery = program?.kind === "recovery";
  const hasWorkout = (phases || []).some((p) => (p.days || []).length > 0);
  const hasPrice = recovery || program?.priceCents != null;
  const hasCategory = recovery || (program?.categoryIds || []).some((id) => categoriesById[id] && !categoriesById[id].archived);
  const required = [
    {
      id: "workout",
      label: "At least one workout",
      done: hasWorkout,
      step: "structure",
      fix: "Add a workout in Structure",
    },
    {
      id: "price",
      label: recovery ? "Free recovery add-on" : "A price",
      done: hasPrice,
      step: "details",
      fix: "Set a price in Details",
    },
    {
      id: "category",
      label: recovery ? "Shown under Recovery add-ons" : "In a catalogue category",
      done: hasCategory,
      step: "details",
      fix: "Pick a category in Details — without one it appears nowhere in the catalogue",
    },
  ];
  const optional = [
    {
      id: "description",
      label: "A description",
      done: !!(program?.description || "").trim(),
      step: "details",
    },
    {
      id: "artwork",
      label: "Cover artwork",
      done: !!program?.artworkUrl,
      step: "cover",
    },
  ];
  const requiredDone = required.filter((c) => c.done).length;
  return {
    required,
    optional,
    canPublish: requiredDone === required.length,
    done: requiredDone + optional.filter((c) => c.done).length,
    total: required.length + optional.length,
    firstMissing: required.find((c) => !c.done) || null,
  };
}
