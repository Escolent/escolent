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
import { GUARDIAN_TARGET_FIELDS, type GuardianTargetField } from "./guardian-fields";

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
 * Exact lookup of an already-normalized header against ANY alias table,
 * restricted to `candidateFields` — the generic core `aliasMatch` (below)
 * and `guardianAliasMatch` both call, so there is one implementation of
 * "look up this normalized header in this field's alias list" rather than
 * two copies. Returns null on no match — never guesses.
 */
export function aliasMatchGeneric<TField extends string>(
  normalizedHeader: string,
  candidateFields: readonly TField[],
  aliasTable: Record<TField, readonly string[]>,
): TField | null {
  for (const field of candidateFields) {
    if (aliasTable[field].includes(normalizedHeader)) {
      return field;
    }
  }
  return null;
}

/**
 * Exact lookup of an already-normalized header against the STUDENT alias
 * table, restricted to `candidateFields` — so a future guardian (or other
 * entity) mapper can reuse the generic core above with its own narrower
 * field list, without ever risking a cross-entity mismatch (e.g. a guardian
 * mapper being offered `dob`, a field guardians don't have).
 *
 * Returns null on no match — never guesses.
 */
export function aliasMatch(
  normalizedHeader: string,
  candidateFields: readonly StudentTargetField[] = STUDENT_TARGET_FIELDS,
): StudentTargetField | null {
  return aliasMatchGeneric(normalizedHeader, candidateFields, FIELD_ALIASES);
}

// ---------------------------------------------------------------------------
// Guardian alias table — the guardian slice's Tier 2. Same discipline as
// FIELD_ALIASES: every token already normalized (trim -> lowercase ->
// punctuation-to-underscore), so a lookup is a plain membership test.
// ---------------------------------------------------------------------------

export const GUARDIAN_FIELD_ALIASES: Record<GuardianTargetField, readonly string[]> = {
  first_name: ["given_name", "givenname", "forename", "first", "fname", "guardian_first_name", "parent_first_name"],
  last_name: ["surname", "family_name", "familyname", "last", "lname", "guardian_last_name", "parent_last_name"],
  email: ["email_address", "e_mail", "guardian_email", "parent_email", "contact_email"],
  phone: ["mobile", "cell", "cell_phone", "contact_number", "tel", "telephone", "phone_number", "guardian_phone"],
  external_id: ["guardian_id", "guardianid", "contact_id", "parent_id", "id_number"],
  // The one field with no students-side analog — see guardian-fields.ts.
  // Aliased against the SAME tokens `external_id` uses on the student side
  // (student_id, admission_number, ...) because that is literally what this
  // column means here: the student's own external id, not the guardian's.
  student_external_id: [
    "student_id",
    "studentid",
    "child_id",
    "pupil_id",
    "student_number",
    "admission_number",
    "adm_no",
    "sis_id",
  ],
  relationship: ["relation", "rel", "relationship_to_student", "guardian_relationship"],
  is_primary: ["primary", "primary_contact", "is_primary_contact", "main_contact"],
  // Same reasoning as the student table's source_system: a CSV rarely
  // carries its own "which system" column per row.
  source_system: [],
};

/**
 * `aliasMatch`'s guardian counterpart — see that function's own doc comment.
 */
export function guardianAliasMatch(
  normalizedHeader: string,
  candidateFields: readonly GuardianTargetField[] = GUARDIAN_TARGET_FIELDS,
): GuardianTargetField | null {
  return aliasMatchGeneric(normalizedHeader, candidateFields, GUARDIAN_FIELD_ALIASES);
}
