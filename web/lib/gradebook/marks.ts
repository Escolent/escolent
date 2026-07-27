// Escolent gradebook — pure mark-validation and summary maths. No Supabase
// import, no `fetch`, nothing async (same discipline as
// web/lib/import/confidence.ts) — a mark is a human-owned fact about a
// child's record, so the rule that decides whether it can be saved must be
// something we can unit-test exhaustively, not something buried in a Server
// Action only exercised end-to-end.
//
// Zero AI here, on purpose (design spec §7 / plan §0): entering a grade is
// deliberately not a generative feature. This whole file is arithmetic and
// string parsing.

export interface MarkValidationOk {
  ok: true;
  /** `null` means "left blank" — a first-class allowed state, distinct from
   * the numeric value `0` (design spec §1: "a blank is a first-class state,
   * not zero"). Never write a validated blank as 0. */
  value: number | null;
}

export interface MarkValidationError {
  ok: false;
  error: string;
}

export type MarkValidationResult = MarkValidationOk | MarkValidationError;

/**
 * Validates one student's raw typed mark against an assessment's max score.
 * `pointsPossible` is `null` for an assessment with no declared maximum (a
 * symbolic-only assessment, or one where a max was never set) — in that case
 * any non-negative number is accepted, since there is nothing to check it
 * against.
 */
export function validateMark(raw: string, pointsPossible: number | null): MarkValidationResult {
  const trimmed = raw.trim();

  // Blank is allowed and is NOT the same as zero — a teacher who hasn't
  // reached this student yet leaves the field empty, and that must stay
  // distinguishable from "this student scored zero."
  if (trimmed === "") {
    return { ok: true, value: null };
  }

  const value = Number(trimmed);
  if (!Number.isFinite(value)) {
    return { ok: false, error: "Enter a number, or leave it blank." };
  }

  if (value < 0) {
    return { ok: false, error: "A mark can't be negative." };
  }

  if (pointsPossible !== null && value > pointsPossible) {
    return { ok: false, error: `That's above the maximum of ${pointsPossible}.` };
  }

  return { ok: true, value };
}

export interface MarkForStorage {
  score: number | null;
  gradeLabel: string | null;
}

export type MarkStorageResult = { ok: true; value: MarkForStorage } | MarkValidationError;

/**
 * Decides HOW one student's raw typed value should be stored, given whether
 * this assessment has a declared numeric maximum. This is the actual
 * decision the mark-entry Server Action writes to the database from, so it
 * is a pure function in its own right, not just a thin wrapper the action
 * inlines — a bug here writes the wrong thing to a child's record.
 *
 * - `pointsPossible` set -> this is a NUMERIC assessment: validate through
 *   `validateMark` and store the result as `score` (`gradeLabel` stays
 *   null).
 * - `pointsPossible` null -> this is a SYMBOLIC assessment (an IEB/Cambridge
 *   level, a letter grade): the raw text IS the mark, free-text per
 *   ADR-009's v1.00 acceptance (a controlled list is a later refinement) —
 *   it is never run through the numeric `validateMark` check, which would
 *   incorrectly reject a value like "Level 4" or "Distinction" as
 *   non-numeric.
 */
export function resolveMarkForStorage(raw: string, pointsPossible: number | null): MarkStorageResult {
  if (pointsPossible !== null) {
    const result = validateMark(raw, pointsPossible);
    if (!result.ok) return result;
    return { ok: true, value: { score: result.value, gradeLabel: null } };
  }
  const trimmed = raw.trim();
  return { ok: true, value: { score: null, gradeLabel: trimmed === "" ? null : trimmed } };
}

/** A submission is 'final' the moment it carries any mark at all — manual
 * gradebook entry has no separate draft/approval step (Decision A: a mark is
 * a human-owned fact, not AI-authored content moving through the
 * teacher-in-the-loop state machine). Blank stays 'ungraded'. */
export function deriveGradeStatus(mark: MarkForStorage): "ungraded" | "final" {
  return mark.score !== null || mark.gradeLabel !== null ? "final" : "ungraded";
}

export interface EntryCount {
  entered: number;
  total: number;
  blank: number;
}

/** Powers the "24 of 30 entered · 6 blank" live counter on the mark-entry
 * screen (Screen 3). `marks` is one entry per enrolled student, in whatever
 * order the caller has them — `null` means blank, matching `validateMark`'s
 * own `value: null` shape, so a caller can feed this straight from a row of
 * validated inputs without re-deriving "is this blank" a second way. */
export function countEntry(marks: (number | null)[]): EntryCount {
  const total = marks.length;
  const entered = marks.filter((m) => m !== null).length;
  return { entered, total, blank: total - entered };
}

/** Simple mean of the non-blank scores in a class, rounded to 1 decimal
 * place — the Screen 2 "Class avg" row. `null` (not `0`, not `NaN`) when
 * nobody has a mark yet, so the caller can render "—" rather than a
 * misleading "0.0". */
export function classAverage(scores: (number | null)[]): number | null {
  const present = scores.filter((s): s is number => s !== null);
  if (present.length === 0) return null;
  const sum = present.reduce((total, s) => total + s, 0);
  return Math.round((sum / present.length) * 10) / 10;
}

export interface CategorySummary {
  /** Relative weight (e.g. 0.4 for "40%") — any positive number works, since
   * weights are renormalized across only the categories that have marks
   * (see below); they don't need to sum to 1 or 100 on their own. */
  weight: number;
  /** This category's own average (e.g. already computed by `classAverage`,
   * or a per-student percentage) — `null` means no marks in this category
   * yet, which excludes it from the weighted sum entirely rather than
   * silently treating it as a zero that would drag the summary down. */
  average: number | null;
}

/**
 * The Standard-tier "computed term grade" (design spec Proposal C — "Standard
 * calculates"): a weighted average across assessment categories (tests 40% /
 * homework 20% / exam 40%, etc.), where any category with no marks yet is
 * left OUT of the sum and the remaining categories' weights are renormalized
 * against each other — a class that hasn't sat its exam yet still gets a
 * meaningful in-progress summary from tests + homework alone, rather than
 * the exam's absent 40% silently counting as a zero.
 *
 * Returns `null` if no category has any marks at all.
 *
 * ⚑ NOTE for the Architect (flagged, not silently decided): this function is
 * built now per the approved plan ("tier gate is entitlement, not schema"),
 * but this codebase has NO subscription-tier/entitlement system yet — no
 * `schools.tier` column, no gating table. The Screen 2/4 UI that calls this
 * therefore shows the computed average/summary to EVERY school
 * unconditionally in this v1 build, not just a "Standard" tier — because
 * there is nothing in the schema today to gate it against. Wiring an actual
 * Core-vs-Standard gate is future work for whoever builds the entitlement
 * layer, not invented here as a side effect of Gradebook.
 */
export function weightedTermSummary(categories: CategorySummary[]): number | null {
  const scored = categories.filter((c): c is CategorySummary & { average: number } => c.average !== null && c.weight > 0);
  const totalWeight = scored.reduce((sum, c) => sum + c.weight, 0);
  if (totalWeight === 0) return null;
  const weightedSum = scored.reduce((sum, c) => sum + c.weight * c.average, 0);
  return Math.round((weightedSum / totalWeight) * 10) / 10;
}
