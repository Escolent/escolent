// Escolent migration agent — the confidence-rule engine.
//
// This is deliberately 100% rule-based: no AI call, no Anthropic spend. It
// is the first thing that runs against a school's messy CSV, and its whole
// job is to answer one question per row: "can a human trust this enough to
// commit it straight to the student record, or does it need a human's own
// eyes first?" That answer becomes `import_rows.status`
// ('mapped' = clean, 'quarantined' = needs a look) and a `confidence` score
// (1.000 minus a fixed penalty per real issue, floored at 0 — kept for
// sorting/transparency, not as the actual gate).
//
// Every rule here maps to mess that is VERIFIED to actually occur on the
// `students` table columns in the real synthetic-data generator (see
// docs/SYNTHETIC-DATA.md and the real export at /tmp/meridian_export.csv) —
// this file does not invent rules for mess that only occurs on other
// tables (e.g. "TBD"/"#REF!" placeholders are a guardian/staff/class-field
// problem, not a student-column one, so there is no rule for them here).
//
// This whole file is a small set of PURE functions — no Supabase import, no
// `fetch`, nothing async. That is what makes it unit-testable on its own
// (see confidence.test.ts) independent of a live database, and it is also
// what "AI-native, not CRUD-with-AI" looks like at this budget: a rule
// engine like this is the right tool for "is this data plausible", and
// saving the AI gateway for genuinely judgment-requiring, unstructured work
// (report-card prose) is the actual cost discipline, not a consolation
// prize.

// ---------------------------------------------------------------------------
// The `students` fields a CSV column can be mapped onto.
// ---------------------------------------------------------------------------

export const STUDENT_TARGET_FIELDS = [
  "external_id",
  "source_system",
  "first_name",
  "last_name",
  "preferred_name",
  "dob",
  "gender",
  "enrollment_status",
  "admission_date",
] as const;

export type StudentTargetField = (typeof STUDENT_TARGET_FIELDS)[number];

// The three targets the mapping step refuses to proceed without — each is a
// NOT NULL column on `students` with no default, so silently leaving one
// unmapped would either crash every row's insert or (worse) get defaulted
// to something fabricated. Blocking at the mapping step, in plain English,
// is the whole point (see the review-page "why was this blocked" copy).
export const REQUIRED_TARGET_FIELDS: StudentTargetField[] = ["first_name", "last_name", "enrollment_status"];

// A CSV row, after the mapping step, keyed by TARGET field name (not by the
// original CSV header). Every value is either a raw string straight from
// the CSV cell, an empty string (column existed but this row's cell was
// blank), or undefined (this target was never mapped to any column at all
// — enrollment_status can't reach this state because it's required, but
// e.g. `gender` genuinely can).
export type MappedStudentRow = Partial<Record<StudentTargetField, string>>;

// ---------------------------------------------------------------------------
// Flags
// ---------------------------------------------------------------------------

export type FlagSeverity = "auto-fixed" | "flag";

export type FlagCategory =
  | "missing_required"
  | "whitespace"
  | "name_casing"
  | "leaked_note"
  | "impossible_dob"
  | "admission_date_issue"
  | "possible_duplicate"
  // --- Guardian-only categories (guardian-confidence.ts) -------------------
  // Kept in this SAME shared union (rather than a separate type) so
  // FLAG_CATEGORY_LABELS and any UI that renders "what we found" by category
  // has one closed set to work against regardless of which entity a batch
  // is importing — see field-labels.ts.
  | "placeholder_value"
  | "missing_contact"
  | "possible_duplicate_guardian"
  | "unresolved_student"
  | "ambiguous_student";

/** Generic base for a confidence flag, parameterized by which entity's
 * target-field type `field` refers to. `ConfidenceFlag` below is just this
 * bound to `StudentTargetField` — every existing usage of `ConfidenceFlag`
 * keeps compiling and behaving identically. guardian-confidence.ts binds the
 * same base to `GuardianTargetField` instead of duplicating this shape. */
export interface ConfidenceFlagBase<TField extends string> {
  category: FlagCategory;
  severity: FlagSeverity;
  message: string;
  field?: TField;
  /**
   * True only for the one category per entity that isn't just "get a human
   * to look at it", it's "this literally cannot be inserted" (e.g.
   * first_name/last_name are NOT NULL on `students`/`guardians`). The
   * commit action re-checks this directly, on the CURRENT (possibly
   * just-edited) values, rather than trusting a status computed earlier —
   * see `web/app/(app)/import/[batchId]/review/actions.ts`.
   */
  blocksCommit?: boolean;
}

export type ConfidenceFlag = ConfidenceFlagBase<StudentTargetField>;

export interface DuplicateCandidate {
  // Deliberately NOT trimmed/normalized by the caller — see the comment on
  // `firstNameDiffers` below for why the raw value matters here.
  firstName: string;
  lastName: string;
  dob: string;
}

export interface CheckRowResult {
  flags: ConfidenceFlag[];
  /** `mapped`, with auto-fixes applied (currently: trimmed first/last name)
   * — this is what actually gets written to `import_rows.mapped` and later
   * used for the `students` INSERT. `raw` (the untouched original CSV row)
   * is a separate column and is never modified. */
  cleaned: MappedStudentRow;
  /** 1.000 minus 0.15 per `severity: 'flag'` (not `'auto-fixed'`), floored
   * at 0, rounded to 3dp to match `import_rows.confidence numeric(4,3)`. */
  confidence: number;
  /** The binary gate: ANY flag other than pure whitespace sends the row to
   * 'quarantined'. Zero flags, or whitespace-only, is 'mapped' (clean). */
  status: "mapped" | "quarantined";
}

const FLAG_PENALTY = 0.15;
const MS_PER_YEAR = 365.2425 * 24 * 60 * 60 * 1000;

function parseDate(value: string | undefined): Date | null {
  if (!value) return null;
  const trimmed = value.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return null;
  const d = new Date(`${trimmed}T00:00:00Z`);
  return Number.isNaN(d.getTime()) ? null : d;
}

function ageYears(from: Date, to: Date): number {
  return (to.getTime() - from.getTime()) / MS_PER_YEAR;
}

/** Exported (not just used internally) so guardian-confidence.ts can reuse
 * the exact same "does this look like ALL CAPS or all lowercase, not a
 * short/non-alphabetic token" rule for guardian first/last names, rather
 * than re-deriving it. */
export function hasCasingAnomaly(name: string): boolean {
  const trimmed = name.trim();
  if (trimmed.length <= 1) return false;
  if (!/[a-zA-Z]/.test(trimmed)) return false;
  const upper = trimmed.toUpperCase();
  const lower = trimmed.toLowerCase();
  if (upper === lower) return false; // no actual letters that vary by case
  return trimmed === upper || trimmed === lower;
}

/**
 * Whether two candidates' first names are the exact same literal value —
 * used only to pick which of two possible_duplicate MESSAGES to show, not
 * to decide whether the rule fires at all (see the comment on the
 * possible_duplicate check below for why "fires at all" no longer depends
 * on this).
 *
 * This deliberately compares the RAW (untrimmed) value, not a normalized
 * one: two rows that are identical apart from incidental whitespace are
 * still "the same name" for this distinction's purposes — the point of
 * this comparison is only "should the message say 'same name' or
 * 'different spelling'", and stray whitespace shouldn't change that answer.
 */
function sameLiteralFirstName(a: string, b: string): boolean {
  return a.trim() === b.trim();
}

function normalizeGroupKey(lastName: string, dob: string): string {
  return `${lastName.trim().toLowerCase()}::${dob.trim()}`;
}

export function checkRow(
  mapped: MappedStudentRow,
  siblings: DuplicateCandidate[],
  existingStudents: DuplicateCandidate[],
): CheckRowResult {
  const flags: ConfidenceFlag[] = [];

  const rawFirst = mapped.first_name ?? "";
  const rawLast = mapped.last_name ?? "";
  const trimmedFirst = rawFirst.trim();
  const trimmedLast = rawLast.trim();

  // --- Missing required field (hard block) ---------------------------------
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

  // --- Leaked note in last name ----------------------------------------------
  // Bounded, no lazy-unbounded scan: `students.last_name` is `text` with no
  // length limit, and an adversarial or garbage value (e.g. many `(` with
  // no closing `)`) against the ORIGINAL unbounded `/\(.+?\)/` was
  // quadratic — caught by adversarial review, not a hypothetical. `[^)]`
  // can't backtrack past a `)` it's already consumed, and the `{1,200}`
  // cap makes the worst case linear regardless of input size.
  const leakedNoteMatch = rawLast.match(/\([^)]{1,200}\)/);
  if (leakedNoteMatch) {
    flags.push({
      category: "leaked_note",
      severity: "flag",
      field: "last_name",
      message: `This looks like a note left in the name field, not part of the name itself (found "${leakedNoteMatch[0]}").`,
    });
  }

  // --- Impossible DOB ----------------------------------------------------
  const dob = parseDate(mapped.dob);
  const today = new Date();
  if (dob) {
    const age = ageYears(dob, today);
    const isCurrentlyEnrolling = mapped.enrollment_status === "enrolled" || mapped.enrollment_status === "applicant";
    const shiftedAge = age - 100; // "wrong century" — e.g. 1913 typed for 2013
    const isFuture = dob.getTime() > today.getTime();
    const isImplausiblyOldForEnrolled = isCurrentlyEnrolling && age > 30;
    const isWrongCentury = age > 60 && shiftedAge >= 3 && shiftedAge <= 20;
    if (isFuture || isImplausiblyOldForEnrolled || isWrongCentury) {
      flags.push({
        category: "impossible_dob",
        severity: "flag",
        field: "dob",
        message: "This date of birth looks implausible for a currently-enrolled student.",
      });
    }
  }

  // --- Admission date issue ------------------------------------------------
  const admissionDate = parseDate(mapped.admission_date);
  if (admissionDate) {
    const isFuture = admissionDate.getTime() > today.getTime();
    let isInconsistentWithDob = false;
    if (dob) {
      if (admissionDate.getTime() < dob.getTime()) {
        isInconsistentWithDob = true;
      } else {
        const ageAtAdmission = ageYears(dob, admissionDate);
        if (ageAtAdmission < 2 || ageAtAdmission > 19) {
          isInconsistentWithDob = true;
        }
      }
    }
    if (isFuture || isInconsistentWithDob) {
      flags.push({
        category: "admission_date_issue",
        severity: "flag",
        field: "admission_date",
        message: "This admission date doesn't line up with the student's date of birth.",
      });
    }
  }

  // --- Possible duplicate ---------------------------------------------------
  // Fires on ANY shared last_name + dob, regardless of whether first_name
  // matches or differs — covers both real shapes this needs to catch:
  // (a) the same person re-typed with a different spelling (Jon/John,
  // Katherine/Catherine), and (b) the same person entered twice with
  // IDENTICAL name spelling, differing only in something like a missing
  // external_id. (b) is not a hypothetical: it's the actual, empirically
  // verified shape of every real near-duplicate pair in the Meridian
  // International Academy export this feature was built to demo against —
  // an earlier version of this rule required the first name to literally
  // differ, which meant it fired zero times on that real file's real
  // duplicates. Caught by actually running the flow against real data, not
  // assumed correct from the spec's one illustrative example.
  if (trimmedLast !== "" && mapped.dob) {
    const key = normalizeGroupKey(rawLast, mapped.dob);
    const matchesKey = (c: DuplicateCandidate) => normalizeGroupKey(c.lastName, c.dob) === key;
    const matches = [...siblings, ...existingStudents].filter(matchesKey);
    if (matches.length > 0) {
      const sameName = matches.some((c) => sameLiteralFirstName(rawFirst, c.firstName));
      flags.push({
        category: "possible_duplicate",
        severity: "flag",
        message: sameName
          ? "Another row has the exact same name and date of birth — this may be the same student entered twice."
          : "This looks like it might be the same student as another row, with the name spelled differently.",
      });
    }
  }

  const blockingOrFlagCount = flags.filter((f) => f.severity === "flag").length;
  const confidence = Math.max(0, Math.round((1 - blockingOrFlagCount * FLAG_PENALTY) * 1000) / 1000);
  const status: CheckRowResult["status"] = blockingOrFlagCount > 0 ? "quarantined" : "mapped";

  const cleaned: MappedStudentRow = {
    ...mapped,
    ...(trimmedFirst !== "" ? { first_name: trimmedFirst } : {}),
    ...(trimmedLast !== "" ? { last_name: trimmedLast } : {}),
  };

  return { flags, cleaned, confidence, status };
}

/** Newline-joined plain-English text for `import_rows.error` — every flag
 * that fired, auto-fixed or not, so nothing is silently dropped from the
 * historical record. Returns null (not "") when nothing fired, matching
 * the nullable `error` column. */
export function flagsToErrorText(flags: ConfidenceFlag[]): string | null {
  if (flags.length === 0) return null;
  return flags.map((f) => f.message).join("\n");
}
