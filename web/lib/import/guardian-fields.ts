// Escolent migration agent — the guardian slice's field vocabulary. Mirrors
// confidence.ts's STUDENT_TARGET_FIELDS/StudentTargetField/MappedStudentRow
// shape exactly, over the `guardians` + `student_guardians` columns a CSV
// row can map onto, per the approved plan's CSV granularity: ONE ROW PER
// GUARDIAN-STUDENT LINK (a "contacts" export). A household guardian with two
// children appears as two rows sharing the same `external_id` — that
// repetition is what lets the commit step's guardian self-dedup (see
// review/actions.ts's commitGuardianRow) create the guardian record once and
// add N links, rather than N guardian records.
export const GUARDIAN_TARGET_FIELDS = [
  "external_id",
  "source_system",
  "first_name",
  "last_name",
  "email",
  "phone",
  // The cross-entity resolution key — see guardian-resolution.ts. This is
  // the ONE field with no analog on the students side: it names WHICH
  // already-imported student this row's guardian belongs to, by that
  // student's OWN external_id (not a guardian concept, but this row's link
  // to one).
  "student_external_id",
  "relationship",
  "is_primary",
] as const;

export type GuardianTargetField = (typeof GUARDIAN_TARGET_FIELDS)[number];

// The three targets the mapping step refuses to proceed without.
// first_name/last_name are NOT NULL on `guardians` with no default (exactly
// like students). student_external_id isn't a NOT NULL DB column — it's not
// a guardian column at all, it lives only in `mapped` — but a guardian row
// with nothing to resolve a student from can never produce a
// `student_guardians` link, which is the entire point of importing a
// guardian, so leaving it unmapped is blocked here for the same reason a
// student row can't be missing a name.
export const GUARDIAN_REQUIRED_FIELDS: GuardianTargetField[] = ["first_name", "last_name", "student_external_id"];

// A CSV row, after the mapping step, keyed by TARGET field name. Same
// three-state shape as MappedStudentRow (raw string / empty string / never
// mapped) — see that type's own comment in confidence.ts for why.
export type MappedGuardianRow = Partial<Record<GuardianTargetField, string>>;
