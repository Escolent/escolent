// Escolent gradebook — the provenance badge/editability decision, shared by
// every screen that renders an assessment column/row (Screen 2's grid,
// Screen 4's per-student list). One place decides "what does a teacher see,
// and can they edit it inline" so the grid and the mobile lists can never
// silently disagree with each other.
//
// `assignments.source_system` (Decision A pt 1): null/'manual' = entered
// directly in gradebook; 'google_classroom' = synced, one-way, read-only
// here (ADR-009). Any other value is treated as "From an assignment" —
// forward-compatible with a future LMS-lite-authored assignment that DOES
// collect submissions but isn't a Google Classroom sync, without needing a
// schema change to add a badge for it later.

export type ProvenanceLabel = "Entered here" | "Google Classroom" | "From an assignment";

export function provenanceLabel(sourceSystem: string | null): ProvenanceLabel {
  if (sourceSystem === "google_classroom") return "Google Classroom";
  if (sourceSystem === null || sourceSystem === "manual") return "Entered here";
  return "From an assignment";
}

/** Whether a mark under this assignment may be typed/edited inline in
 * gradebook. Google-Classroom-synced assignments are one-way imports
 * (ADR-009) — editing them here would be a lie about where the data lives. */
export function isEditableProvenance(sourceSystem: string | null): boolean {
  return sourceSystem !== "google_classroom";
}
