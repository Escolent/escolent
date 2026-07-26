// Escolent migration agent — the guardian confidence-rule engine.
// Mirrors confidence.ts's checkRow shape and discipline exactly (100%
// rule-based, pure functions, no Supabase/fetch/async) EXCEPT for one thing
// that genuinely cannot be pure: whether this row's student resolved. That
// answer comes from a real database read (guardian-resolution.ts), so this
// file never queries anything itself — the caller runs the resolution query
// ONCE per batch and passes each row's already-computed StudentResolution in
// via `ctx`, keeping this file exactly as unit-testable, DB-free as the
// student engine.
//
// This file exists because confidence.ts explicitly scoped this mess out:
// "TBD"/"#REF!" placeholders are called out BY NAME in that file's header
// comment as "a guardian/staff/class-field problem, not a student-column
// one" — no rule for them was ever written anywhere until now. Duplicate
// near-clone guardians (same name, contact info off by a digit or two) are
// the other mess category `students`-side `possible_duplicate` doesn't
// cover: it groups on (last_name, dob), and guardians have no dob at all.
import {
  hasCasingAnomaly,
  type ConfidenceFlagBase,
  type FlagSeverity,
} from "./confidence";
import type { GuardianTargetField, MappedGuardianRow } from "./guardian-fields";
import type { StudentResolution } from "./guardian-resolution";

export type GuardianConfidenceFlag = ConfidenceFlagBase<GuardianTargetField>;

/** Another row in the SAME batch, for the possible-duplicate-guardian check
 * — deliberately narrow (just what that one check needs), same precedent as
 * confidence.ts's own DuplicateCandidate. */
export interface GuardianDuplicateCandidate {
  firstName: string;
  lastName: string;
  externalId: string;
}

export interface GuardianRowContext {
  /** Every OTHER row in this same batch/review pass — used only for the
   * possible_duplicate_guardian check. */
  siblings: GuardianDuplicateCandidate[];
  /** This row's `student_external_id`, already resolved (or not) via
   * guardian-resolution.ts's `resolveStudentsForBatch`. `null` means the
   * field itself is blank — handled separately as `missing_required`, not
   * routed through resolution at all (there is nothing to resolve). */
  studentResolution: StudentResolution | null;
}

export interface CheckGuardianRowResult {
  flags: GuardianConfidenceFlag[];
  /** `mapped`, with auto-fixes applied (trimmed first/last name, placeholder
   * contact values blanked out) — mirrors confidence.ts's `cleaned`. */
  cleaned: MappedGuardianRow;
  confidence: number;
  status: "mapped" | "quarantined";
}

const FLAG_PENALTY = 0.15;

// Placeholder tokens a real school's spreadsheet actually contains instead
// of an honest blank — verified against docs/SYNTHETIC-DATA.md's own mess
// taxonomy ("a placeholder instead of an honest blank — 'N/A', '-',
// 'unknown'") and the generator's BLANK_PLACEHOLDERS list. "#ref!" added:
// a broken spreadsheet formula reference is exactly the kind of "TBD"/
// "#REF!"-shaped mess confidence.ts's header comment named by example.
const PLACEHOLDER_VALUES = new Set(["n/a", "-", "unknown", "tbd", "#ref!"]);

function isPlaceholder(value: string): boolean {
  return PLACEHOLDER_VALUES.has(value.trim().toLowerCase());
}

/** Blank-or-placeholder -> true. Used for the missing_contact check, which
 * must not be fooled by a literal "N/A" into thinking a real value exists. */
function isEffectivelyBlank(value: string | undefined): boolean {
  if (value === undefined) return true;
  const trimmed = value.trim();
  return trimmed === "" || isPlaceholder(trimmed);
}

function normalizeNameKey(firstName: string, lastName: string): string {
  return `${firstName.trim().toLowerCase()}::${lastName.trim().toLowerCase()}`;
}

export function checkGuardianRow(mapped: MappedGuardianRow, ctx: GuardianRowContext): CheckGuardianRowResult {
  const flags: GuardianConfidenceFlag[] = [];

  const rawFirst = mapped.first_name ?? "";
  const rawLast = mapped.last_name ?? "";
  const trimmedFirst = rawFirst.trim();
  const trimmedLast = rawLast.trim();
  const rawStudentExternalId = mapped.student_external_id ?? "";
  const trimmedStudentExternalId = rawStudentExternalId.trim();

  // --- Missing required fields (hard block) ---------------------------------
  if (trimmedFirst === "") {
    flags.push({
      category: "missing_required",
      severity: "flag",
      field: "first_name",
      blocksCommit: true,
      message: "First name is missing — this row can't be imported until it has one.",
    });
  }
  if (trimmedLast === "") {
    flags.push({
      category: "missing_required",
      severity: "flag",
      field: "last_name",
      blocksCommit: true,
      message: "Last name is missing — this row can't be imported until it has one.",
    });
  }
  if (trimmedStudentExternalId === "") {
    flags.push({
      category: "missing_required",
      severity: "flag",
      field: "student_external_id",
      blocksCommit: true,
      message: "No student ID given — a guardian can't be linked to a student without one.",
    });
  }

  // --- Whitespace (auto-fixed, disclosed) -----------------------------------
  if (trimmedFirst !== "" && rawFirst !== trimmedFirst) {
    flags.push({
      category: "whitespace",
      severity: "auto-fixed",
      field: "first_name",
      message: "Trimmed extra spaces from the first name.",
    });
  }
  if (trimmedLast !== "" && rawLast !== trimmedLast) {
    flags.push({
      category: "whitespace",
      severity: "auto-fixed",
      field: "last_name",
      message: "Trimmed extra spaces from the last name.",
    });
  }

  // --- Name-casing anomaly ---------------------------------------------------
  if (hasCasingAnomaly(rawFirst)) {
    flags.push({
      category: "name_casing",
      severity: "flag",
      field: "first_name",
      message: "First name appears to be ALL CAPS or all lowercase — check it's not a data-entry artifact.",
    });
  }
  if (hasCasingAnomaly(rawLast)) {
    flags.push({
      category: "name_casing",
      severity: "flag",
      field: "last_name",
      message: "Last name appears to be ALL CAPS or all lowercase — check it's not a data-entry artifact.",
    });
  }

  // --- Placeholder contact values (auto-fixed, disclosed) --------------------
  // "TBD"/"#REF!"/"N/A"/"-"/"unknown" typed where a real email or phone
  // should be — confidence.ts's own header comment named this exact mess as
  // out of scope for the students engine. Treated as a blank, not an error:
  // a guardian with no contact info on file is common and legitimate (see
  // missing_contact below); the auto-fix is just refusing to store the
  // literal word "unknown" as if it were a real email address.
  let email = mapped.email;
  if (email !== undefined && email.trim() !== "" && isPlaceholder(email)) {
    flags.push({
      category: "placeholder_value",
      severity: "auto-fixed",
      field: "email",
      message: `Replaced the placeholder "${email.trim()}" in the email field with a blank.`,
    });
    email = "";
  }
  let phone = mapped.phone;
  if (phone !== undefined && phone.trim() !== "" && isPlaceholder(phone)) {
    flags.push({
      category: "placeholder_value",
      severity: "auto-fixed",
      field: "phone",
      message: `Replaced the placeholder "${phone.trim()}" in the phone field with a blank.`,
    });
    phone = "";
  }

  // --- Missing contact info (flag, not a block) ------------------------------
  // A guardian with genuinely no email or phone on file is real and common
  // (docs/SYNTHETIC-DATA.md: "guardian records with a missing email or
  // phone") — worth a human's attention, not a reason to refuse the import.
  if (isEffectivelyBlank(mapped.email) && isEffectivelyBlank(mapped.phone)) {
    flags.push({
      category: "missing_contact",
      severity: "flag",
      message: "This guardian has no email or phone on file — the school has no way to reach them directly.",
    });
  }

  // --- Possible duplicate guardian --------------------------------------------
  // Fires when another row in this batch has the SAME (first_name,
  // last_name) but a DIFFERENT external_id (or either is blank) — the exact
  // shape of the near-clone duplicates the synthetic generator seeds (same
  // name, contact info off by a digit or a "+.NN" suffix, external_id
  // cleared on the clone). Deliberately does NOT fire for two rows that
  // share the SAME non-blank external_id: that is the expected, legitimate
  // shape of one household guardian repeated across multiple children's
  // rows (this CSV's own granularity — one row per guardian-student link),
  // not a duplicate at all.
  if (trimmedFirst !== "" && trimmedLast !== "") {
    const key = normalizeNameKey(rawFirst, rawLast);
    const guardianExternalId = (mapped.external_id ?? "").trim();
    const matches = ctx.siblings.filter((s) => normalizeNameKey(s.firstName, s.lastName) === key);
    const sameGuardianRecord =
      guardianExternalId !== "" && matches.some((m) => m.externalId.trim() === guardianExternalId);
    const differentRecordSameName = matches.some((m) => m.externalId.trim() !== guardianExternalId);
    if (matches.length > 0 && !sameGuardianRecord && differentRecordSameName) {
      flags.push({
        category: "possible_duplicate_guardian",
        severity: "flag",
        message:
          "Another row has the same guardian name but a different (or missing) external ID — this may be the same person entered twice.",
      });
    }
  }

  // --- Student resolution (hard block; the genuinely new mechanism) ---------
  // Only evaluated when a student_external_id was actually supplied — a
  // blank one is already covered by missing_required above, and shouldn't
  // ALSO produce a confusing second flag saying the (nonexistent) value
  // didn't resolve.
  if (trimmedStudentExternalId !== "" && ctx.studentResolution) {
    if (ctx.studentResolution.status === "not_found") {
      flags.push({
        category: "unresolved_student",
        severity: "flag",
        field: "student_external_id",
        blocksCommit: true,
        message: `No student with external ID "${trimmedStudentExternalId}" has been imported yet — import the student first, or fix this row's student ID.`,
      });
    } else if (ctx.studentResolution.status === "ambiguous") {
      flags.push({
        category: "ambiguous_student",
        severity: "flag",
        field: "student_external_id",
        blocksCommit: true,
        message: `More than one student matches external ID "${trimmedStudentExternalId}" — this needs a human to disambiguate.`,
      });
    }
  }

  const flagCount = flags.filter((f) => f.severity === "flag").length;
  const confidence = Math.max(0, Math.round((1 - flagCount * FLAG_PENALTY) * 1000) / 1000);
  const status: CheckGuardianRowResult["status"] = flagCount > 0 ? "quarantined" : "mapped";

  const cleaned: MappedGuardianRow = {
    ...mapped,
    ...(trimmedFirst !== "" ? { first_name: trimmedFirst } : {}),
    ...(trimmedLast !== "" ? { last_name: trimmedLast } : {}),
    ...(email !== undefined ? { email } : {}),
    ...(phone !== undefined ? { phone } : {}),
  };

  return { flags, cleaned, confidence, status };
}

/** Same contract as confidence.ts's flagsToErrorText — newline-joined plain
 * English, null (not "") when nothing fired. Kept as its own function
 * (rather than importing the student one) only because TypeScript's
 * structural typing already makes the two signatures incompatible enough
 * (StudentTargetField vs GuardianTargetField in `field`) that sharing it
 * would need the same generic treatment as ConfidenceFlagBase — not worth it
 * for a three-line function. */
export function guardianFlagsToErrorText(flags: GuardianConfidenceFlag[]): string | null {
  if (flags.length === 0) return null;
  return flags.map((f) => f.message).join("\n");
}

// Re-exported so callers (map/actions.ts, review UI) needing FlagSeverity for
// guardian flags don't need a second import path to confidence.ts.
export type { FlagSeverity };
