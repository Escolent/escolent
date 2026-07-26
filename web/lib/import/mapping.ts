// Small, pure helpers for the mapping step (`/import/[batchId]/map`) — kept
// separate from the Server Action itself so they can be unit-tested without
// a database.
import { STUDENT_TARGET_FIELDS, type MappedStudentRow, type StudentTargetField } from "./confidence";

/** trim -> lowercase -> collapse every run of non-alphanumeric characters
 * into a single "_". Shared by every tier of column-header matching
 * (mapping-proposer.ts's exact/alias/fuzzy tiers all start from this same
 * normalized shape) so "First Name", "first-name", and "FIRST_NAME" are
 * always the same string by the time any tier looks at them. */
export function normalizeHeader(header: string): string {
  return header.trim().toLowerCase().replace(/[^a-z0-9]+/g, "_");
}

/** Tier 1 (exact match) core, generalized over any entity's target-field
 * list — added for the guardian slice, which needs the exact same "is the
 * header literally one of my target field names" check against its OWN
 * (narrower) field list. `guessTargetField` below is now a thin wrapper over
 * this for students, so there is one implementation, not two copies. */
export function guessTargetFieldGeneric<TField extends string>(
  header: string,
  candidateFields: readonly TField[],
): TField | "" {
  const normalized = normalizeHeader(header);
  const match = candidateFields.find((f) => f === normalized);
  return match ?? "";
}

/** A defaultValue guess for the mapping dropdown — if a CSV header is
 * literally (up to case/punctuation) one of the `students` target field
 * names, pre-select it rather than making a human re-pick something
 * obvious. This is exactly what happens for `export_students_csv.py`'s own
 * output (its headers ARE the target field names), and costs nothing when
 * it doesn't match (falls back to "Don't import this column").
 *
 * This is Tier 1 (exact match) only — kept as its own pure primitive,
 * unchanged in behavior, because `mapping-proposer.ts`'s tiered proposer
 * calls this directly rather than duplicating it. Every existing test of
 * this function (including a non-matching header like "homeroom teacher"
 * correctly returning "") stays valid: alias/fuzzy matching lives entirely
 * in the proposer, not here. */
export function guessTargetField(header: string): StudentTargetField | "" {
  return guessTargetFieldGeneric(header, STUDENT_TARGET_FIELDS);
}

/** The header -> target-field assignment part of `buildMappedRow`, with no
 * opinion on `source_system` fallback — generalized so the guardian slice
 * (whose `source_system` fallback behaves identically, just over a
 * different field list) can reuse this instead of re-deriving it. */
export function buildMappedRowGeneric<TField extends string>(
  raw: Record<string, string>,
  headerToTarget: Partial<Record<string, TField | "">>,
): Partial<Record<TField, string>> {
  const mapped: Partial<Record<TField, string>> = {};
  for (const [header, target] of Object.entries(headerToTarget)) {
    if (!target) continue;
    mapped[target as TField] = raw[header] ?? "";
  }
  return mapped;
}

/**
 * Builds one row's `mapped` object from its raw CSV cells plus the
 * header -> target-field mapping chosen on the mapping screen.
 *
 * `source_system` fallback (explicitly called out in the build spec): if
 * the CSV itself supplies a per-row source_system value, that value wins —
 * a real legacy export can genuinely contain rows from more than one
 * upstream system (e.g. a merged file). The batch-level "where is this
 * file from?" field the user typed at upload time is only a DEFAULT for
 * rows where the file itself left that column blank or unmapped.
 */
export function buildMappedRow(
  raw: Record<string, string>,
  headerToTarget: Partial<Record<string, StudentTargetField | "">>,
  batchSourceSystem: string,
): MappedStudentRow {
  const mapped: MappedStudentRow = buildMappedRowGeneric(raw, headerToTarget);
  if (!mapped.source_system || mapped.source_system.trim() === "") {
    mapped.source_system = batchSourceSystem;
  }
  return mapped;
}

/** Empty-string -> null, matching what a real column should hold ("this
 * cell was blank" is NULL, not the empty string) — used at INSERT time for
 * every optional `students` column. Deliberately does NOT trim: only
 * first_name/last_name get a disclosed auto-trim (confidence.ts); every
 * other field is stored exactly as mapped, blank-or-not. */
export function toNullable(value: string | undefined): string | null {
  if (value === undefined) return null;
  return value.trim() === "" ? null : value;
}
