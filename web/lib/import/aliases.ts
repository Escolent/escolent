// Escolent migration agent — Tier 2 of column-header matching: a static
// synonym dictionary for common real-world legacy-SIS header variants that
// aren't literally one of the `students` target field names (see
// `mapping.ts`'s `guessTargetField` for Tier 1, the exact-match primitive
// this builds on top of, not replaces).
//
// Every alias token below is stored ALREADY NORMALIZED (the same shape
// `normalizeHeader` in `mapping.ts` produces: trim -> lowercase ->
// punctuation-to-underscore), so a lookup is a plain exact membership test,
// not a second round of string munging. `aliasMatch` takes the caller's
// already-normalized header for the same reason.
import { STUDENT_TARGET_FIELDS, type StudentTargetField } from "./confidence";

export const FIELD_ALIASES: Record<StudentTargetField, readonly string[]> = {
  first_name: ["given_name", "givenname", "forename", "first", "fname", "student_first_name"],
  last_name: ["surname", "family_name", "familyname", "last", "lname", "student_last_name"],
  preferred_name: ["nickname", "known_as", "goes_by", "preferred", "nick_name"],
  // "d_o_b_" (trailing underscore) is deliberate, not a typo: `normalizeHeader`
  // turns a trailing-period header like the very common "D.O.B." into
  // "d_o_b_" (the last "." normalizes to a trailing "_"), which "d_o_b"
  // alone would miss. normalizeHeader itself is intentionally NOT changed
  // to strip edge underscores — that would alter guessTargetField's
  // existing, tested behavior; handling it here at the alias level doesn't.
  dob: ["date_of_birth", "birthdate", "birth_date", "birthday", "d_o_b", "d_o_b_", "dateofbirth"],
  gender: ["sex"],
  external_id: [
    "student_id",
    "studentid",
    "student_number",
    "admission_number",
    "adm_no",
    "adm_number",
    "sis_id",
    "id_number",
  ],
  enrollment_status: ["status", "enrolment_status", "enrollment", "enrolment"],
  admission_date: ["date_of_admission", "admission", "start_date", "enrolled_on", "enrolment_date", "join_date"],
  // A CSV rarely carries its own "which system did this come from" column —
  // that's usually supplied once at upload time (see `buildMappedRow`'s
  // batch-level fallback in mapping.ts) rather than mapped per-column. No
  // aliases is the honest default, not an oversight.
  source_system: [],
};

/**
 * Exact lookup of an already-normalized header against the alias table,
 * restricted to `candidateFields` — so a future guardian (or other entity)
 * mapper can reuse this same table/function with its own narrower field
 * list, without ever risking a cross-entity mismatch (e.g. a guardian
 * mapper being offered `dob`, a field guardians don't have).
 *
 * Returns null on no match — never guesses.
 */
export function aliasMatch(
  normalizedHeader: string,
  candidateFields: readonly StudentTargetField[] = STUDENT_TARGET_FIELDS,
): StudentTargetField | null {
  for (const field of candidateFields) {
    if (FIELD_ALIASES[field].includes(normalizedHeader)) {
      return field;
    }
  }
  return null;
}
